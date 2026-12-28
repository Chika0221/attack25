import { FORMATS, checkMediaRef, isFormat, uploadId } from "../shared/media.mjs";
import {
  ANSWER_MAX,
  NAME_MAX,
  PANEL_COUNT,
  PLAYER_COLORS,
  QUESTION_MAX,
  createBoard,
  getErasablePanels,
  getFlippablePanels,
  getPlaceablePanels,
} from "../shared/rules.mjs";
import { MediaStage } from "./stage.mjs";

/** 満席のとき、これ以上切断している席は新しい参加者に譲る */
export const SEAT_RELEASE_MS = 30_000;
export const HISTORY_MAX = 50;

/** @typedef {import("../shared/types").AttackPhase} AttackPhase */
/** @typedef {import("../shared/types").GameState} GameState */
/** @typedef {import("../shared/types").BuzzedPlayer} BuzzedPlayer */
/** @typedef {{ id: string, token: string, name: string, color: number, socketId: string | null, disconnectedAt: number }} Player */
/** @typedef {{ board: number[], attackPhase: AttackPhase, attackUsed: boolean, lastPlaced: number | null, erasedPanels: number[] }} Snapshot */

const OK = Object.freeze({ success: true });
/** @param {string} message */
const fail = (message) => ({ success: false, message });

/** @param {unknown} v @returns {v is Record<string, unknown>} */
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
/** @param {unknown} v */
const isPanelIndex = (v) => Number.isInteger(v) && v >= 0 && v < PANEL_COUNT;
/** @param {unknown} v */
const isToken = (v) => typeof v === "string" && /^[0-9a-f]{32}$/.test(v);
/** @param {string} name */
const nameKey = (name) => name.normalize("NFKC").toLowerCase();

/**
 * ゲーム状態の本体。通信やタイマーは持たず、入力はすべて信用しない。
 */
export class Game {
  /**
   * @param {{ now?: () => number, assetKind?: (id: string) => import("../shared/types").AssetKind | null }} [options]
   *   assetKind は、アップロード済み素材の種類を返す。なければ null
   */
  constructor({ now, assetKind = () => null } = {}) {
    this.assetKind = assetKind;
    /** 隠し絵・映像・音楽の進み具合 */
    this.stage = new MediaStage({ now });
    this.board = createBoard();
    /** @type {Player[]} */
    this.players = [];
    /** @type {BuzzedPlayer | null} */
    this.buzzed = null;
    this.buzzSeq = 0;
    /** この問題で誤答した席の色 @type {Set<number>} */
    this.lockedColors = new Set();
    this.questionText = "";
    this.answerText = "";
    this.showAnswer = false;
    /** @type {AttackPhase} */
    this.attackPhase = "off";
    this.attackUsed = false;
    /** @type {number | null} */
    this.lastPlaced = null;
    /** アタックチャンスで消され、まだ取り直されていないマス。黄色い枠の表示用 @type {number[]} */
    this.erasedPanels = [];
    /** これからひっくり返すマス @type {number[]} */
    this.pendingFlips = [];
    /** @type {Snapshot[]} */
    this.history = [];
    this.nextPlayerId = 1;
  }

  /** @param {GameState["role"]} role @returns {Omit<GameState, "soundBoard" | "boards" | "assets">} */
  view(role) {
    return {
      role,
      board: [...this.board],
      players: this.players.map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        connected: p.socketId !== null,
        lockedOut: this.lockedColors.has(p.color),
      })),
      buzzed: this.buzzed && { ...this.buzzed },
      questionText: this.questionText,
      answerText: role === "admin" || this.showAnswer ? this.answerText : "",
      showAnswer: this.showAnswer,
      format: this.stage.format,
      media: role === "viewer" ? null : this.stage.view(),
      attackPhase: this.attackPhase,
      attackUsed: this.attackUsed,
      lastPlaced: this.lastPlaced,
      erasedPanels: [...this.erasedPanels],
      flipping: this.pendingFlips.length > 0,
      canUndo: this.history.length > 0,
    };
  }

  // ---- 参加者 ----

  /**
   * @param {string} socketId
   * @param {unknown} payload { name, token }
   * @param {number} now
   */
  join(socketId, payload, now) {
    if (!isObject(payload) || typeof payload.name !== "string" || !isToken(payload.token)) {
      return fail("参加情報が正しくありません。");
    }
    const token = /** @type {string} */ (payload.token);
    if (this.players.some((p) => p.socketId === socketId)) return fail("既に参加しています。");
    // 応答が届かず再送された場合は、同じ席に戻す
    if (this.players.some((p) => p.token === token)) return this.resume(socketId, { token, takeOver: true });

    const name = payload.name.replace(/[\p{Cc}\s]+/gu, " ").trim();
    if (!name) return fail("名前を入力してください。");
    if ([...name].length > NAME_MAX) return fail(`名前は${NAME_MAX}文字以内にしてください。`);

    // 解答中に退出した人の色は、判定が終わるまで空けておく
    const freeColor = PLAYER_COLORS.find(
      (c) => c !== this.buzzed?.color && !this.players.some((p) => p.color === c),
    );
    /** @type {Player | undefined} */
    let released;
    if (freeColor === undefined) {
      released = this.players
        .filter(
          (p) =>
            p.socketId === null &&
            p.id !== this.buzzed?.id &&
            now - p.disconnectedAt >= SEAT_RELEASE_MS,
        )
        .sort((a, b) => a.disconnectedAt - b.disconnectedAt)[0];
      if (!released) return fail("すでに満席のため、これ以上参加できません。");
    }
    if (this.players.some((p) => p !== released && nameKey(p.name) === nameKey(name))) {
      return fail("その名前は既に使われています。別の名前にしてください。");
    }

    if (released) {
      this.players = this.players.filter((p) => p !== released);
      this.lockedColors.delete(released.color);
    }
    const color = /** @type {number} */ (released?.color ?? freeColor);
    const player = { id: `p${this.nextPlayerId++}`, token, name, color, socketId, disconnectedAt: 0 };
    this.players.push(player);
    return { success: true, id: player.id, name, color };
  }

  /**
   * 保存済みトークンで元の席に戻る。replaced は、席を引き継がれた古い接続。
   * @param {string} socketId
   * @param {unknown} payload { token, takeOver }
   */
  resume(socketId, payload) {
    const player = isObject(payload) && this.players.find((p) => p.token === payload.token);
    if (!player) {
      return { ...fail("参加情報が見つかりません。もう一度参加してください。"), reason: "notFound" };
    }
    const replaced = player.socketId !== null && player.socketId !== socketId ? player.socketId : null;
    if (replaced && payload.takeOver !== true) {
      return { ...fail("この席は別の画面で使用中です。"), reason: "inUse" };
    }
    if (this.players.some((p) => p !== player && p.socketId === socketId)) {
      return fail("既に参加しています。");
    }
    player.socketId = socketId;
    return { success: true, id: player.id, name: player.name, color: player.color, replaced };
  }

  /** @param {string} socketId */
  leave(socketId) {
    const before = this.players.length;
    this.players = this.players.filter((p) => p.socketId !== socketId);
    return this.players.length < before ? OK : fail("参加していません。");
  }

  /** 席は残したまま切断中にする @param {string} socketId @param {number} now */
  disconnect(socketId, now) {
    const player = this.players.find((p) => p.socketId === socketId);
    if (!player) return false;
    player.socketId = null;
    player.disconnectedAt = now;
    return true;
  }

  resetPlayers() {
    this.players = [];
    this.buzzed = null;
    this.lockedColors.clear();
    return OK;
  }

  // ---- 早押し ----

  /** @param {string} socketId */
  buzz(socketId) {
    const player = this.players.find((p) => p.socketId === socketId);
    if (!player) return fail("参加していません。");
    if (this.buzzed) return fail("他の人が解答中です。");
    if (this.lockedColors.has(player.color)) return fail("この問題はもう解答できません。");
    const { id, name, color } = player;
    this.buzzed = { id, name, color, seq: ++this.buzzSeq, correct: false };
    this.stage.hold();
    return OK;
  }

  judgeCorrect() {
    if (!this.buzzed) return fail("解答者がいません。");
    if (this.buzzed.correct) return fail("既に正解と判定しています。");
    this.buzzed.correct = true;
    this.stage.revealAll();
    return OK;
  }

  /** 誤答者だけを休みにして、残りの人の早押しを再開する */
  judgeWrong() {
    if (!this.buzzed) return fail("解答者がいません。");
    this.lockedColors.add(this.buzzed.color);
    this.buzzed = null;
    if (this.players.some((p) => p.socketId !== null && !this.lockedColors.has(p.color))) {
      this.stage.resumeHeld();
    }
    return OK;
  }

  /** 判定せずに早押しだけ解除する。正解済みなら、その問題は終わりとみなす */
  resetBuzzer() {
    if (this.buzzed?.correct) return this.nextQuestion();
    this.buzzed = null;
    return OK;
  }

  nextQuestion() {
    this.stage.pause();
    this.buzzed = null;
    this.lockedColors.clear();
    return OK;
  }

  /** @param {unknown} payload { questionText?, answerText?, showAnswer?, format?, media? } */
  updateQuestion(payload) {
    if (!isObject(payload)) return fail("問題の形式が正しくありません。");
    const questionText = payload.questionText ?? this.questionText;
    const answerText = payload.answerText ?? this.answerText;
    const showAnswer = payload.showAnswer ?? this.showAnswer;
    if (typeof questionText !== "string" || typeof answerText !== "string" || typeof showAnswer !== "boolean") {
      return fail("問題の形式が正しくありません。");
    }
    if (questionText.length > QUESTION_MAX) return fail(`問題文は${QUESTION_MAX}文字以内にしてください。`);
    if (answerText.length > ANSWER_MAX) return fail(`解答は${ANSWER_MAX}文字以内にしてください。`);
    if (showAnswer && !questionText) return fail("先に問題を表示してください。");

    const format = questionText === "" ? "text" : (payload.format ?? this.stage.format);
    if (!isFormat(format)) return fail("クイズの形式が正しくありません。");
    const media = format === "text" ? null : (payload.media ?? this.stage.ref);
    if (media !== null) {
      const problem = this.#checkMedia(format, media);
      if (problem) return fail(problem);
    }

    // 「この曲は？」のように問題文が同じでも、素材が違えば別の問題
    const changed =
      questionText !== this.questionText || format !== this.stage.format || media !== this.stage.ref;
    if (changed) this.stage.set(format, /** @type {string | null} */ (media));
    if (showAnswer) this.stage.revealAll();

    if (questionText === "" && payload.questionText === "") {
      this.nextQuestion();
    } else if (changed) {
      // 読み上げ中に押した人がいるかもしれないので、判定前の早押しは残す
      this.lockedColors.clear();
      if (this.buzzed?.correct) this.buzzed = null;
    }
    this.questionText = questionText;
    this.answerText = answerText;
    this.showAnswer = showAnswer;
    return OK;
  }

  /** @param {keyof typeof FORMATS} format @param {unknown} media */
  #checkMedia(format, media) {
    const problem = checkMediaRef(media);
    if (problem) return problem;
    const id = uploadId(/** @type {string} */ (media));
    if (!id) return null;
    const kind = this.assetKind(id);
    if (!kind) return "この素材はサーバーに残っていません。もう一度アップロードして選び直してください。";
    return FORMATS[format].kinds.includes(kind) ? null : `この素材は${FORMATS[format].label}には使えません。`;
  }

  // ---- 隠し絵・映像・音楽の進行 ----

  playMedia() {
    if (this.buzzed && !this.buzzed.correct) return fail("解答中です。先に正解か不正解を判定してください。");
    return this.#stageResult(this.stage.play());
  }

  pauseMedia() {
    return this.#stageResult(this.stage.pause());
  }

  /** @param {unknown} payload { position } か { delta }（秒） */
  seekMedia(payload) {
    if (!isObject(payload)) return fail("再生位置が正しくありません。");
    const position = Number.isFinite(payload.delta)
      ? this.stage.position() + /** @type {number} */ (payload.delta)
      : payload.position;
    if (!Number.isFinite(position)) return fail("再生位置が正しくありません。");
    return this.#stageResult(this.stage.seek(/** @type {number} */ (position)));
  }

  revealAll() {
    return this.#stageResult(this.stage.revealAll());
  }

  /** @param {unknown} payload { seconds } */
  setRevealSeconds(payload) {
    return this.stage.setRevealSeconds(isObject(payload) ? payload.seconds : undefined)
      ? OK
      : fail("間隔が正しくありません。");
  }

  /** @param {boolean} done */
  #stageResult(done) {
    return done ? OK : fail("いまの問題では、その操作はできません。");
  }

  // ---- 盤面 ----

  /** 1手戻す用に、いまの状態を記録する。反転の途中なら、反転を終えた状態を記録する */
  #record() {
    while (this.pendingFlips.length > 0) this.flipNext();
    this.history.push({
      board: [...this.board],
      attackPhase: this.attackPhase,
      attackUsed: this.attackUsed,
      lastPlaced: this.lastPlaced,
      erasedPanels: this.erasedPanels,
    });
    if (this.history.length > HISTORY_MAX) this.history.shift();
  }

  /** @param {unknown} payload { index, color, force } */
  placePanel(payload) {
    if (!isObject(payload) || !isPanelIndex(payload.index)) return fail("パネルの番号が正しくありません。");
    const index = /** @type {number} */ (payload.index);
    const color = /** @type {number} */ (payload.color);
    const force = payload.force === true;
    if (color !== 0 && !PLAYER_COLORS.includes(color)) return fail("色が正しくありません。");
    if (this.pendingFlips.length > 0) return fail("パネルをひっくり返している途中です。");

    if (force) {
      if (this.board[index] === color) return OK;
      this.#record();
      this.#fill(index, color);
      return OK;
    }

    if (this.attackPhase === "erasing") return fail("先に、アタックチャンスで消すパネルを選んでください。");
    if (color === 0) return fail("空に戻すには、強制上書きモードを使ってください。");
    if (this.board[index] !== 0) return fail("既にパネルが置かれています。");
    if (!getPlaceablePanels(this.board, color).includes(index)) {
      return fail("ルール上、そのマスには置けません。枠が付いたマスを選んでください。");
    }

    this.#record();
    this.pendingFlips = getFlippablePanels(this.board, index, color);
    this.#fill(index, color);
    this.lastPlaced = index;
    if (this.pendingFlips.length === 0) this.#finishPlacement();
    return OK;
  }

  /** @param {number} index @param {number} color */
  #fill(index, color) {
    this.board[index] = color;
    if (color !== 0) this.erasedPanels = this.erasedPanels.filter((i) => i !== index);
  }

  /** 次の1枚をひっくり返す。@returns {boolean} まだ残りがあるか */
  flipNext() {
    const index = this.pendingFlips.shift();
    if (index === undefined || this.lastPlaced === null) return false;
    this.board[index] = this.board[this.lastPlaced];
    if (this.pendingFlips.length > 0) return true;
    this.#finishPlacement();
    return false;
  }

  #finishPlacement() {
    if (this.attackPhase !== "placing") return;
    const canErase = getErasablePanels(this.board, this.lastPlaced).length > 0;
    this.attackPhase = canErase ? "erasing" : "off";
    if (!canErase) this.attackUsed = true;
  }

  startAttackChance() {
    if (this.attackPhase !== "off") return fail("既にアタックチャンス中です。");
    if (this.pendingFlips.length > 0) return fail("パネルをひっくり返している途中です。");
    if (!this.board.includes(0)) return fail("空いているパネルがありません。");
    this.attackPhase = "placing";
    return OK;
  }

  cancelAttackChance() {
    if (this.attackPhase === "off") return fail("アタックチャンス中ではありません。");
    this.attackPhase = "off";
    return OK;
  }

  /** @param {unknown} payload { index } */
  erasePanel(payload) {
    if (this.attackPhase !== "erasing") return fail("いまはパネルを消せません。");
    if (!isObject(payload) || !isPanelIndex(payload.index)) return fail("パネルの番号が正しくありません。");
    const index = /** @type {number} */ (payload.index);
    if (!getErasablePanels(this.board, this.lastPlaced).includes(index)) {
      return fail("いま置いたパネルと空のマスは選べません。");
    }
    this.#record();
    this.board[index] = 0;
    this.erasedPanels = [...this.erasedPanels, index];
    this.attackPhase = "off";
    this.attackUsed = true;
    return OK;
  }

  resetBoard() {
    if (this.board.some((c) => c !== 0) || this.attackPhase !== "off") this.#record();
    this.pendingFlips = [];
    this.board = createBoard();
    this.attackPhase = "off";
    this.attackUsed = false;
    this.lastPlaced = null;
    this.erasedPanels = [];
    return OK;
  }

  undo() {
    const previous = this.history.pop();
    if (!previous) return fail("戻せる操作がありません。");
    this.pendingFlips = [];
    this.board = previous.board;
    this.attackPhase = previous.attackPhase;
    this.attackUsed = previous.attackUsed;
    this.lastPlaced = previous.lastPlaced;
    this.erasedPanels = previous.erasedPanels;
    return OK;
  }
}
