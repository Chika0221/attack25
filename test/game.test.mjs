import assert from "node:assert/strict";
import test from "node:test";
import { Game, HISTORY_MAX, SEAT_RELEASE_MS } from "../server/game.mjs";

const token = (n) => String(n).padStart(32, "0");
const ok = (result) => assert.equal(result.success, true, result.message);
const ng = (result) => assert.equal(result.success, false);
const flipAll = (game) => { while (game.flipNext()); };
/** n は 1〜25 の番号 */
const place = (game, n, color, force = false) => game.placePanel({ index: n - 1, color, force });
const at = (game, n) => game.board[n - 1];

function gameWith(count) {
  const game = new Game();
  for (let i = 1; i <= count; i++) ok(game.join(`s${i}`, { name: `P${i}`, token: token(i) }, 0));
  return game;
}

test("4人まで色順に参加でき、同名と5人目は断る", () => {
  const game = gameWith(3);
  ng(game.join("x", { name: " ｐ1 ", token: token(9) }, 0));
  ok(game.join("s4", { name: "P4", token: token(4) }, 0));
  assert.deepEqual(game.players.map((p) => p.color), [1, 2, 3, 4]);
  ng(game.join("x", { name: "P5", token: token(5) }, 0));
});

test("切断しても席は残り、トークンで同じ色に戻る", () => {
  const game = gameWith(2);
  game.disconnect("s2", 0);
  assert.equal(game.view("viewer").players[1].connected, false);
  const result = game.resume("new", { token: token(2) });
  assert.deepEqual([result.success, result.color, result.replaced], [true, 2, null]);
  assert.equal(game.resume("y", { token: token(8) }).reason, "notFound");
});

test("使用中の席は、本人のタブだけが引き継げる", () => {
  const game = gameWith(1);
  assert.equal(game.resume("tab2", { token: token(1), takeOver: false }).reason, "inUse");
  assert.equal(game.resume("tab2", { token: token(1), takeOver: true }).replaced, "s1");
  // 古い接続の切断は、引き継いだ席に影響しない
  assert.equal(game.disconnect("s1", 0), false);
});

test("満席の時だけ、30秒以上切断している最も古い席を譲る", () => {
  const game = gameWith(4);
  game.disconnect("s3", 100);
  game.disconnect("s2", 200);
  ng(game.join("x", { name: "New", token: token(5) }, 100 + SEAT_RELEASE_MS - 1));
  const result = game.join("x", { name: "New", token: token(5) }, 200 + SEAT_RELEASE_MS);
  assert.equal(result.color, 3);
  ng(game.resume("s3b", { token: token(3) }));
});

test("解答中の席は譲らず、切断や退出でも名前と色を保つ", () => {
  const game = gameWith(4);
  ok(game.buzz("s1"));
  game.disconnect("s1", 0);
  ng(game.join("x", { name: "New", token: token(5) }, SEAT_RELEASE_MS * 2));
  assert.deepEqual([game.buzzed.name, game.buzzed.color], ["P1", 1]);

  const other = gameWith(1);
  ok(other.buzz("s1"));
  ok(other.leave("s1"));
  assert.equal(other.buzzed.name, "P1");
  assert.equal(other.join("x", { name: "New", token: token(5) }, 0).color, 2);
});

test("参加者だけが早押しでき、先着1人だけが解答権を得る", () => {
  const game = gameWith(2);
  ng(game.buzz("stranger"));
  ok(game.buzz("s2"));
  ng(game.buzz("s1"));
  assert.equal(game.buzzed.name, "P2");
});

test("誤答者だけが次の問題まで休みになる", () => {
  const game = gameWith(2);
  ng(game.judgeWrong());
  ok(game.buzz("s1"));
  ok(game.judgeWrong());
  ng(game.buzz("s1"));
  ok(game.buzz("s2"));
  ok(game.judgeWrong());
  assert.ok(game.view("viewer").players.every((p) => p.lockedOut));
  ok(game.updateQuestion({ questionText: "次", answerText: "A", showAnswer: false }));
  ok(game.buzz("s1"));
});

test("休みは、解答表示や同じ問題の再表示では解けず、クリアと次の問題で解ける", () => {
  for (const release of [
    (g) => g.updateQuestion({ questionText: "", answerText: "", showAnswer: false }),
    (g) => g.nextQuestion(),
  ]) {
    const game = gameWith(1);
    ok(game.updateQuestion({ questionText: "Q", answerText: "A" }));
    ok(game.buzz("s1"));
    ok(game.judgeWrong());
    ok(game.updateQuestion({ showAnswer: true }));
    ok(game.updateQuestion({ questionText: "Q", answerText: "A", showAnswer: false }));
    ok(game.resetBuzzer());
    ng(game.buzz("s1"));
    ok(release(game));
    ok(game.buzz("s1"));
  }
});

test("正解した問題を終えると、休みも解ける", () => {
  const game = gameWith(2);
  ok(game.buzz("s1"));
  ok(game.judgeWrong());
  ok(game.buzz("s2"));
  ok(game.judgeCorrect());
  ng(game.judgeCorrect());
  ok(game.resetBuzzer());
  ok(game.buzz("s1"));
});

test("解答は表示するまで司会者にだけ見える", () => {
  const game = new Game();
  ng(game.updateQuestion({ showAnswer: true }));
  ok(game.updateQuestion({ questionText: "Q", answerText: "秘密" }));
  assert.equal(game.view("viewer").answerText, "");
  assert.equal(game.view("admin").answerText, "秘密");
  ok(game.updateQuestion({ showAnswer: true }));
  assert.equal(game.view("viewer").answerText, "秘密");
});

test("配置ルールを強制し、強制上書きだけは例外", () => {
  const game = new Game();
  ng(place(game, 1, 1));
  ok(place(game, 13, 1));
  ng(place(game, 13, 2));
  ng(place(game, 1, 2));
  ng(place(game, 14, 0));
  ok(place(game, 1, 2, true));
  ok(place(game, 13, 0, true));
  assert.deepEqual([at(game, 1), at(game, 13)], [2, 0]);
});

/** 13:赤 14:緑 の盤面。赤が15に置くと14が返る */
function flipReady() {
  const game = new Game();
  ok(place(game, 13, 1));
  ok(place(game, 14, 2));
  return game;
}

test("反転中は次の配置を断り、1手戻すと配置前に戻る", () => {
  const game = flipReady();
  ok(place(game, 15, 1));
  assert.equal(at(game, 14), 2);
  ng(place(game, 9, 2));
  ng(place(game, 9, 2, true));
  ok(game.undo());
  assert.equal(game.flipNext(), false);
  assert.deepEqual([at(game, 13), at(game, 14), at(game, 15)], [1, 2, 0]);
});

test("反転中のリセットは残りを中止し、戻すと反転後の盤面になる", () => {
  const game = flipReady();
  ok(place(game, 15, 1));
  ok(game.resetBoard());
  assert.equal(game.flipNext(), false);
  assert.ok(game.board.every((c) => c === 0));
  ok(game.undo());
  assert.deepEqual([at(game, 13), at(game, 14), at(game, 15)], [1, 1, 1]);
});

test("アタックチャンスは、配置→反転→消去の順に進み、1手ずつ戻せる", () => {
  const game = flipReady();
  ng(game.erasePanel({ index: 12 }));
  ok(game.startAttackChance());
  ng(game.startAttackChance());
  ok(place(game, 15, 1));
  assert.equal(game.attackPhase, "placing");
  flipAll(game);
  assert.equal(game.attackPhase, "erasing");
  ng(place(game, 9, 1));
  ng(game.erasePanel({ index: 14 }));
  ng(game.erasePanel({ index: 0 }));
  ok(game.erasePanel({ index: 13 }));
  assert.deepEqual([at(game, 14), game.attackPhase, game.attackUsed], [0, "off", true]);

  ok(game.undo());
  assert.deepEqual([at(game, 14), game.attackPhase, game.attackUsed], [1, "erasing", false]);
  ok(game.undo());
  assert.deepEqual([at(game, 14), at(game, 15), game.attackPhase], [2, 0, "placing"]);
  ok(game.cancelAttackChance());
  assert.equal(game.attackPhase, "off");
});

test("消したマスの枠は、取り直し・1手戻す・盤面リセットで消える", () => {
  const erased = () => {
    const game = flipReady();
    ok(game.startAttackChance());
    ok(place(game, 15, 1));
    flipAll(game);
    ok(game.erasePanel({ index: 13 }));
    assert.deepEqual(game.view("viewer").erasedPanels, [13]);
    return game;
  };

  const retaken = erased();
  ok(place(retaken, 1, 2, true));
  assert.deepEqual(retaken.erasedPanels, [13]);
  ok(place(retaken, 14, 2, true));
  assert.deepEqual(retaken.erasedPanels, []);
  ok(retaken.undo());
  assert.deepEqual(retaken.erasedPanels, [13]);

  const undone = erased();
  ok(undone.undo());
  assert.deepEqual(undone.erasedPanels, []);

  const reset = erased();
  ok(reset.resetBoard());
  assert.deepEqual(reset.erasedPanels, []);
  ok(reset.undo());
  assert.deepEqual(reset.erasedPanels, [13]);
});

test("消せるパネルがなければ、アタックチャンスは配置だけで終わる", () => {
  const game = new Game();
  ok(game.startAttackChance());
  ok(place(game, 13, 1));
  assert.equal(game.attackPhase, "off");
});

test("履歴には上限がある", () => {
  const game = new Game();
  ng(game.undo());
  for (let i = 0; i < HISTORY_MAX + 10; i++) ok(place(game, 1, (i % 4) + 1, true));
  assert.equal(game.history.length, HISTORY_MAX);
});

test("不正な入力は断り、状態を変えない", () => {
  const game = flipReady();
  ok(game.join("s1", { name: "P1", token: token(1) }, 0));
  ok(game.startAttackChance());
  ok(place(game, 15, 1));
  flipAll(game);
  const before = JSON.stringify(game.view("admin"));
  const bad = [undefined, null, 1, "x", [], {}, { index: -1 }, { index: 25 }, { index: 1.5 }, { index: "1", color: 1 },
    { index: 0, color: 9, force: true }, { index: 0, color: "1", force: true }, { name: {}, token: token(2) },
    { name: "A", token: "short" }, { name: " \n", token: token(2) }, { name: "あ".repeat(21), token: token(2) },
    { questionText: 1 }, { answerText: {} }, { showAnswer: "yes" }, { questionText: "あ".repeat(501) }];
  for (const payload of bad) {
    game.placePanel(payload);
    game.erasePanel(payload);
    game.join("z", payload, 0);
    game.resume("z", payload);
    game.updateQuestion(payload);
  }
  assert.equal(JSON.stringify(game.view("admin")), before);
});
