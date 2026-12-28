import { uploadId } from "../shared/media.mjs";
import { Game } from "./game.mjs";
import { MediaStore } from "./media.mjs";

/** パネルを1枚ずつひっくり返す間隔 */
export const FLIP_INTERVAL_MS = 600;
const ADMIN_ROOM = "admin";
const BOARD_ROOM = "board";
const MEDIA_STATUSES = ["loading", "ready", "blocked", "error"];

/** @typedef {{ id: number, soundAt: number, seq: number, status: import("../shared/types").MediaStatus }} BoardEntry */

/**
 * Socket.IO のイベントをゲームにつなぐ。
 * @param {import("socket.io").Server} io
 * @param {{ flipIntervalMs?: number, now?: () => number, media?: MediaStore }} [options]
 */
export function attachGame(io, { flipIntervalMs = FLIP_INTERVAL_MS, now = Date.now, media = new MediaStore() } = {}) {
  const game = new Game({ now, assetKind: (id) => media.kind(id) });
  /** @type {NodeJS.Timeout | undefined} */
  let flipTimer;

  /** 開いているボード画面 @type {Map<string, BoardEntry>} */
  const boards = new Map();
  let boardCount = 0;
  let soundCount = 0;
  // 音が重ならないよう、最後に「音を有効にする」を押した1画面だけが音を出す
  const soundBoard = () => {
    const [id, entry] = [...boards].sort(([, a], [, b]) => b.soundAt - a.soundAt)[0] ?? [];
    return id && entry?.soundAt ? id : null;
  };

  /** @param {import("../shared/types").GameState["role"]} role */
  const view = (role) => {
    const sound = soundBoard();
    return {
      ...game.view(role),
      soundBoard: role === "viewer" ? null : sound,
      boards:
        role !== "admin" ? []
        : [...boards].map(([socketId, { id, seq, status }]) => ({
            id,
            sound: socketId === sound,
            status: seq === game.stage.seq ? status : "loading",
          })),
      assets: role === "admin" ? media.list() : [],
    };
  };

  const broadcast = () => {
    syncStage();
    io.to(ADMIN_ROOM).emit("gameState", view("admin"));
    io.to(BOARD_ROOM).except(ADMIN_ROOM).emit("gameState", view("board"));
    io.except([ADMIN_ROOM, BOARD_ROOM]).emit("gameState", view("viewer"));
  };
  media.onChange = broadcast;

  /** @type {NodeJS.Timeout | undefined} */
  let stageTimer;
  let stageRunId = -1;
  const armStage = () => {
    clearTimeout(stageTimer);
    const delay = game.stage.tickDelay();
    if (delay === null) return;
    stageTimer = setTimeout(() => {
      game.stage.tick();
      broadcast();
      armStage();
    }, delay);
  };
  // 開始・停止・問題の切り替えがあった時だけ、タイマーを組み直す
  const syncStage = () => {
    if (stageRunId === game.stage.runId) return;
    stageRunId = game.stage.runId;
    armStage();
  };

  // 盤面を操作するたびに呼び、反転の残りがある間だけタイマーを動かす
  const scheduleFlips = () => {
    clearTimeout(flipTimer);
    if (game.pendingFlips.length === 0) return;
    flipTimer = setTimeout(() => {
      game.flipNext();
      broadcast();
      scheduleFlips();
    }, flipIntervalMs);
  };

  io.on("connection", (socket) => {
    /**
     * どんな引数が届いても落ちないように包んで登録する。成功したら全員へ状態を送る。
     * @param {string} event
     * @param {(payload: unknown) => { success: boolean, message?: string }} action
     */
    const handle = (event, action) => {
      socket.on(event, (...args) => {
        const last = args.at(-1);
        const reply = typeof last === "function" ? last : () => {};
        const payload = typeof args[0] === "function" ? undefined : args[0];
        try {
          const result = action(payload);
          reply(result);
          if (result.success) broadcast();
        } catch (error) {
          console.error(`イベント処理に失敗しました: ${event}`, error);
          reply({ success: false, message: "サーバーでエラーが発生しました。" });
        }
      });
    };
    /** @param {string} event @param {(payload: unknown) => { success: boolean, message?: string }} action */
    const handleBoard = (event, action) =>
      handle(event, (payload) => {
        const result = action(payload);
        if (result.success) scheduleFlips();
        return result;
      });

    socket.emit("gameState", view("viewer"));

    // 認証ではない。解答を司会者画面にだけ送るための登録
    handle("registerAdmin", () => {
      socket.join(ADMIN_ROOM);
      return { success: true };
    });

    // ボード画面としての登録。sound が true なら、この画面が音を出す担当になる
    handle("registerBoard", (payload) => {
      socket.join(BOARD_ROOM);
      const entry = boards.get(socket.id) ?? { id: ++boardCount, soundAt: 0, seq: -1, status: "loading" };
      if (/** @type {{ sound?: unknown } | null} */ (payload)?.sound === true) entry.soundAt = ++soundCount;
      boards.set(socket.id, entry);
      return { success: true };
    });
    handle("mediaStatus", (payload) => {
      const entry = boards.get(socket.id);
      const { seq, status, duration } = /** @type {Record<string, any>} */ (payload ?? {});
      if (!entry || seq !== game.stage.seq || !MEDIA_STATUSES.includes(status)) {
        return { success: false, message: "素材の状態が正しくありません。" };
      }
      entry.seq = seq;
      entry.status = status;
      game.stage.setDuration(duration);
      return { success: true };
    });

    handle("join", (payload) => game.join(socket.id, payload, now()));
    handle("resume", (payload) => {
      const { replaced, ...result } = { replaced: null, ...game.resume(socket.id, payload) };
      if (replaced) io.to(replaced).emit("sessionReplaced");
      return result;
    });
    handle("leave", () => game.leave(socket.id));
    handle("resetPlayers", () => {
      const socketIds = game.players.flatMap((p) => p.socketId ?? []);
      const result = game.resetPlayers();
      if (socketIds.length > 0) io.to(socketIds).emit("forceLeave");
      return result;
    });

    handle("buzz", () => game.buzz(socket.id));
    handle("resetBuzzer", () => game.resetBuzzer());
    handle("nextQuestion", () => game.nextQuestion());
    handle("correctAnswer", () => {
      const result = game.judgeCorrect();
      if (result.success) io.emit("correctAnswer", { name: game.buzzed?.name, color: game.buzzed?.color });
      return result;
    });
    handle("wrongAnswer", () => {
      const result = game.judgeWrong();
      if (result.success) io.emit("wrongAnswer");
      return result;
    });
    handle("updateQuestion", (payload) => game.updateQuestion(payload));

    handle("playMedia", () => {
      if (game.stage.format === "music" && !soundBoard()) {
        return { success: false, message: "音を出すボード画面がありません。ボード画面で「音を有効にする」を押してください。" };
      }
      return game.playMedia();
    });
    handle("pauseMedia", () => game.pauseMedia());
    handle("seekMedia", (payload) => game.seekMedia(payload));
    handle("revealAll", () => game.revealAll());
    handle("setRevealSeconds", (payload) => game.setRevealSeconds(payload));
    handle("deleteAsset", (payload) => {
      const id = /** @type {{ id?: unknown } | null} */ (payload)?.id;
      if (typeof id !== "string") return { success: false, message: "素材の指定が正しくありません。" };
      if (game.stage.ref !== null && uploadId(game.stage.ref) === id) {
        return { success: false, message: "出題中の素材は削除できません。先に問題をクリアしてください。" };
      }
      return media.delete(id) ? { success: true } : { success: false, message: "素材は既に削除されています。" };
    });

    handleBoard("placePanel", (payload) => game.placePanel(payload));
    handleBoard("erasePanel", (payload) => game.erasePanel(payload));
    handleBoard("resetBoard", () => game.resetBoard());
    handleBoard("undo", () => game.undo());
    handle("startAttackChance", () => {
      const result = game.startAttackChance();
      if (result.success) io.emit("attackChance");
      return result;
    });
    handle("cancelAttackChance", () => game.cancelAttackChance());

    socket.on("disconnect", () => {
      const wasBoard = boards.delete(socket.id);
      if (game.disconnect(socket.id, now()) || wasBoard) broadcast();
    });
  });

  return game;
}
