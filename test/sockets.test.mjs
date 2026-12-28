import assert from "node:assert/strict";
import { createServer } from "node:http";
import { setTimeout as sleep } from "node:timers/promises";
import test from "node:test";
import { Server } from "socket.io";
import { io as connect } from "socket.io-client";
import { attachGame } from "../server/sockets.mjs";

const FLIP_MS = 40;
const token = (n) => String(n).padStart(32, "0");

async function start(t) {
  const http = createServer();
  const io = new Server(http);
  attachGame(io, { flipIntervalMs: FLIP_MS });
  await new Promise((resolve) => http.listen(0, "127.0.0.1", resolve));
  const clients = [];
  t.after(async () => {
    clients.forEach((c) => c.close());
    await io.close();
  });
  return async () => {
    const socket = connect(`http://127.0.0.1:${http.address().port}`, { forceNew: true });
    clients.push(socket);
    socket.states = [];
    socket.on("gameState", (s) => socket.states.push(s));
    socket.send2 = (event, payload) => socket.timeout(1000).emitWithAck(event, payload);
    await new Promise((resolve) => socket.once("gameState", resolve));
    return socket;
  };
}

test("解答は、表示するまで司会者以外に一度も届かない", async (t) => {
  const open = await start(t);
  const [admin, viewer] = [await open(), await open()];
  await admin.send2("registerAdmin", {});
  await admin.send2("updateQuestion", { questionText: "Q", answerText: "秘密" });
  const late = await open();
  await sleep(50);
  assert.equal(admin.states.at(-1).answerText, "秘密");
  for (const c of [viewer, late]) assert.ok(!JSON.stringify(c.states).includes("秘密"));
  await admin.send2("updateQuestion", { showAnswer: true });
  await sleep(50);
  assert.equal(viewer.states.at(-1).answerText, "秘密");
});

test("再接続で同じ席に戻り、トークンは誰にも配信されない", async (t) => {
  const open = await start(t);
  const [viewer, player] = [await open(), await open()];
  const joined = await player.send2("join", { name: "A", token: token(7) });
  player.close();
  await sleep(50);
  assert.equal(viewer.states.at(-1).players[0].connected, false);
  const back = await open();
  const resumed = await back.send2("resume", { token: token(7), takeOver: true });
  assert.deepEqual(resumed, joined);
  assert.ok(!JSON.stringify(viewer.states).includes(token(7)));

  const other = await open();
  const replaced = new Promise((resolve) => back.once("sessionReplaced", resolve));
  assert.equal((await other.send2("resume", { token: token(7), takeOver: true })).success, true);
  await replaced;
});

test("反転は1枚ずつ進み、途中のリセットの後に復活しない", async (t) => {
  const open = await start(t);
  const admin = await open();
  await admin.send2("registerAdmin", {});
  for (const [index, color] of [[12, 1], [13, 2]]) {
    assert.equal((await admin.send2("placePanel", { index, color })).success, true);
  }
  await admin.send2("placePanel", { index: 14, color: 1 });
  await sleep(FLIP_MS * 3);
  assert.equal(admin.states.at(-1).board[13], 1);
  assert.equal(admin.states.at(-1).flipping, false);

  await admin.send2("undo", {});
  await admin.send2("placePanel", { index: 14, color: 1 });
  await admin.send2("resetBoard", {});
  await sleep(FLIP_MS * 3);
  assert.ok(admin.states.at(-1).board.every((c) => c === 0));
});

test("callbackの欠落や不正な引数でも落ちない", async (t) => {
  const open = await start(t);
  const c = await open();
  const events = ["registerAdmin", "join", "resume", "leave", "resetPlayers", "buzz", "resetBuzzer", "nextQuestion",
    "correctAnswer", "wrongAnswer", "updateQuestion", "placePanel", "erasePanel", "resetBoard", "undo",
    "startAttackChance", "cancelAttackChance"];
  for (const event of events) {
    c.emit(event);
    for (const bad of [null, 1, "x", [], { __proto__: null }, { index: {}, name: [], token: 1 }]) c.emit(event, bad);
    c.emit(event, null, "余分", { x: 1 });
  }
  const result = await c.send2("join", { name: "まだ動く", token: token(1) });
  assert.equal(result.success, true);
});
