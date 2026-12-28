import assert from "node:assert/strict";
import test from "node:test";
import { parseQuestions } from "../shared/questions.mjs";
import { createBoard, getErasablePanels, getFlippablePanels, getPlaceablePanels } from "../shared/rules.mjs";

/** @param {Record<number, number>} panels 番号(1〜25) → 色 */
function boardOf(panels) {
  const board = createBoard();
  for (const [n, color] of Object.entries(panels)) board[Number(n) - 1] = color;
  return board;
}
const numbers = (indexes) => indexes.map((i) => i + 1).sort((a, b) => a - b);

test("最初の1枚は13番だけ", () => {
  assert.deepEqual(numbers(getPlaceablePanels(createBoard(), 1)), [13]);
});

test("挟めなければ、隣接する空きマスだけ", () => {
  assert.deepEqual(numbers(getPlaceablePanels(boardOf({ 13: 1 }), 2)), [7, 8, 9, 12, 14, 17, 18, 19]);
});

test("挟めるマスがあれば、そこだけ", () => {
  assert.deepEqual(numbers(getPlaceablePanels(boardOf({ 13: 1, 14: 2 }), 1)), [15]);
});

test("13番が空でも、他にパネルがあれば通常の規則", () => {
  assert.deepEqual(numbers(getPlaceablePanels(boardOf({ 1: 1 }), 2)), [2, 6, 7]);
});

test("複数方向・複数色をまとめて挟み、行の端をまたがない", () => {
  const board = boardOf({ 2: 2, 3: 3, 4: 1, 6: 4, 11: 1 });
  assert.deepEqual(numbers(getFlippablePanels(board, 0, 1)), [2, 3, 6]);
  assert.deepEqual(getFlippablePanels(boardOf({ 6: 2, 7: 1 }), 4, 1), []);
  assert.deepEqual(getFlippablePanels(boardOf({ 2: 2, 4: 1 }), 0, 1), []);
});

test("空は置けず、いま置いたマスは消せない", () => {
  assert.deepEqual(getPlaceablePanels(boardOf({ 13: 1 }), 0), []);
  assert.deepEqual(numbers(getErasablePanels(boardOf({ 13: 1, 14: 2 }), 13)), [13]);
});

test("問題リストは使える要素だけ残す", () => {
  assert.deepEqual(
    parseQuestions([{ question: "Q", answer: 2 }, { q: "短縮", a: 0 }, null, 1, "x", {}, { question: {} }]),
    { items: [{ question: "Q", answer: "2" }, { question: "短縮", answer: "0" }], skipped: 5 },
  );
  assert.equal(parseQuestions({ question: "Q" }), null);
});
