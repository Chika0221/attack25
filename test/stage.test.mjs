import assert from "node:assert/strict";
import test from "node:test";
import { Game } from "../server/game.mjs";
import { COVER_COUNT, checkMediaRef } from "../shared/media.mjs";
import { parseQuestions } from "../shared/questions.mjs";

const token = (n) => String(n).padStart(32, "0");
const ok = (result) => assert.equal(result.success, true, result.message);
const ng = (result) => assert.equal(result.success, false);
const URL_A = "https://example.com/a";
const IMAGE_ID = "a".repeat(32);

function start(format, players = 2) {
  const clock = { now: 0 };
  const game = new Game({ now: () => clock.now, assetKind: (id) => (id === IMAGE_ID ? "image" : null) });
  for (let i = 1; i <= players; i++) ok(game.join(`s${i}`, { name: `P${i}`, token: token(i) }, 0));
  ok(game.updateQuestion({ questionText: "Q", answerText: "A", showAnswer: false, format, media: URL_A }));
  return { game, clock, stage: game.stage };
}

test("隠し絵は、早押しで止まり、不正解で続きから、正解で全部開く", () => {
  const { game, stage } = start("hidden");
  assert.equal(stage.tickDelay(), null);
  ok(game.playMedia());
  assert.equal(stage.tickDelay(), 3000);
  stage.tick();
  stage.tick();
  const opened = stage.view().opened;
  assert.equal(new Set(opened).size, 2);

  ok(game.buzz("s1"));
  assert.equal(stage.tickDelay(), null);
  stage.tick();
  ng(game.playMedia());
  assert.deepEqual(stage.view().opened, opened);

  ok(game.judgeWrong());
  assert.equal(stage.running, true);
  stage.tick();
  assert.deepEqual(stage.view().opened.slice(0, 2), opened);

  ok(game.buzz("s2"));
  ok(game.judgeCorrect());
  assert.equal(stage.view().opened.length, COVER_COUNT);
  assert.equal(stage.running, false);
});

test("隠し絵は、解答表示で全部開き、最後の1枚で止まり、覆い直せる", () => {
  const { game, stage } = start("hidden");
  ok(game.playMedia());
  for (let i = 0; i < COVER_COUNT; i++) stage.tick();
  assert.equal(stage.running, false);
  assert.deepEqual([...stage.view().opened].sort((a, b) => a - b), Array.from({ length: COVER_COUNT }, (_, i) => i));
  ng(game.playMedia());
  ok(game.seekMedia({ position: 0 }));
  assert.equal(stage.view().opened.length, 0);
  ok(game.updateQuestion({ showAnswer: true }));
  assert.equal(stage.view().opened.length, COVER_COUNT);
});

test("止まっていた時や、押せる人がいない時は、不正解でも動き出さない", () => {
  const idle = start("video");
  ok(idle.game.buzz("s1"));
  ok(idle.game.judgeWrong());
  assert.equal(idle.stage.running, false);

  const alone = start("video", 2);
  alone.game.disconnect("s2", 0);
  ok(alone.game.playMedia());
  ok(alone.game.buzz("s1"));
  ok(alone.game.judgeWrong());
  assert.equal(alone.stage.running, false);
});

test("映像と音楽は、止めた位置から再開し、頭出しと最後での停止ができる", () => {
  for (const format of ["video", "music"]) {
    const { game, clock, stage } = start(format);
    ok(game.playMedia());
    clock.now = 4000;
    assert.equal(stage.position(), 4);
    ok(game.buzz("s1"));
    clock.now = 9000;
    assert.equal(stage.position(), 4);
    ok(game.judgeWrong());
    clock.now = 10_000;
    assert.equal(stage.position(), 5);

    stage.setDuration(8);
    stage.setDuration(1);
    assert.equal(stage.tickDelay(), 3000);
    ok(game.seekMedia({ delta: -100 }));
    assert.equal(stage.position(), 0);
    clock.now = 18_000;
    stage.tick();
    assert.deepEqual([stage.running, stage.position()], [false, 8]);
    ok(game.playMedia());
    assert.equal(stage.position(), 0);
  }
});

test("問題の切り替え・クリア・次の問題で必ず止まる", () => {
  for (const stop of [
    (g) => g.updateQuestion({ questionText: "Q", format: "video", media: "https://example.com/b" }),
    (g) => g.updateQuestion({ questionText: "", answerText: "", showAnswer: false }),
    (g) => g.nextQuestion(),
  ]) {
    const { game, stage } = start("video");
    ok(game.playMedia());
    ok(stop(game));
    assert.equal(stage.tickDelay(), null);
    assert.equal(stage.running, false);
  }
  const { game } = start("video");
  ok(game.updateQuestion({ questionText: "" }));
  assert.deepEqual([game.view("board").media, game.view("board").format], [null, "text"]);
});

test("問題文が同じでも、素材が違えば休みが解ける。同じ素材なら進み具合を保つ", () => {
  const { game, stage } = start("hidden");
  ok(game.playMedia());
  stage.tick();
  ok(game.buzz("s1"));
  ok(game.judgeWrong());
  ok(game.updateQuestion({ questionText: "Q", format: "hidden", media: URL_A }));
  assert.equal(stage.view().opened.length, 1);
  ng(game.buzz("s1"));
  ok(game.updateQuestion({ questionText: "Q", format: "hidden", media: "https://example.com/b" }));
  ok(game.buzz("s1"));
});

test("素材は参加者に送らず、形式だけを送る", () => {
  const { game } = start("music");
  assert.ok(!JSON.stringify(game.view("viewer")).includes("example.com"));
  assert.equal(game.view("viewer").format, "music");
  assert.equal(game.view("board").media.ref, URL_A);
  assert.equal(game.view("board").answerText, "");
});

test("使えない形式・素材・操作は断り、状態を変えない", () => {
  const { game } = start("image");
  const before = JSON.stringify(game.view("admin"));
  for (const payload of [
    { format: "toString" }, { format: 1 }, { format: "video", media: `upload:${IMAGE_ID}` },
    { media: `upload:${"b".repeat(32)}` }, { media: 1 }, { media: "" }, { media: "javascript:alert(1)" },
  ]) ng(game.updateQuestion(payload));
  for (const payload of [undefined, null, {}, { position: "0" }, { position: NaN }, { delta: Infinity }, { position: 0 }]) {
    ng(game.seekMedia(payload));
  }
  for (const payload of [null, {}, { seconds: 0 }, { seconds: "3" }]) ng(game.setRevealSeconds(payload));
  ng(game.playMedia());
  ng(game.revealAll());
  assert.equal(JSON.stringify(game.view("admin")), before);
  ok(game.updateQuestion({ media: `upload:${IMAGE_ID}` }));
});

test("素材のURLは https のファイルだけ", () => {
  for (const good of [URL_A, "http://localhost:3000/a.png", "http://127.0.0.1/a.mp3", `upload:${IMAGE_ID}`]) {
    assert.equal(checkMediaRef(good), null, good);
  }
  for (const bad of [
    "http://example.com/a.png", "data:image/png;base64,AA", "blob:https://example.com/x", "/a.png", "upload:../x",
    "https://user:pass@example.com/a", "https://www.youtube.com/watch?v=x", "https://youtu.be/x",
    `https://example.com/${"a".repeat(2000)}`, null, {},
  ]) assert.notEqual(checkMediaRef(bad), null, String(bad));
});

test("問題リストは従来の形式も新しい形式も読める", () => {
  const { items, skipped } = parseQuestions([
    { q: "短縮", a: "A" },
    { question: "明示", answer: "A", type: "text" },
    { question: "絵", answer: "猫", type: "hidden", media: ` ${URL_A} ` },
    { q: "曲", a: "B", type: "music", media: `upload:${IMAGE_ID}` },
    { question: "素材なし", type: "image" },
    { question: "形式の書き忘れ", media: URL_A },
    { question: "未知の形式", type: "constructor", media: URL_A },
    { question: "ページ", type: "video", media: "https://youtu.be/x" },
  ]);
  assert.equal(skipped, 4);
  assert.deepEqual(items, [
    { question: "短縮", answer: "A" },
    { question: "明示", answer: "A" },
    { question: "絵", answer: "猫", type: "hidden", media: URL_A },
    { question: "曲", answer: "B", type: "music", media: `upload:${IMAGE_ID}` },
  ]);
});
