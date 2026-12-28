// 盤面のルール。サーバーと画面の両方から使う純粋関数だけを置く。

export const SIZE = 5;
export const PANEL_COUNT = SIZE * SIZE;
/** 13番（中央）。最初の1枚はここにしか置けない */
export const CENTER_INDEX = 12;
export const PLAYER_COLORS = [1, 2, 3, 4];

export const NAME_MAX = 20;
export const QUESTION_MAX = 500;
export const ANSWER_MAX = 100;

// 8方向のベクトル (dx, dy)
const DIRECTIONS = [
  [-1, -1], [0, -1], [1, -1],
  [-1, 0], [1, 0],
  [-1, 1], [0, 1], [1, 1],
];

/** @returns {number[]} */
export function createBoard() {
  return Array(PANEL_COUNT).fill(0);
}

/**
 * index から (dx, dy) 方向に並ぶマスを、近い順に返す。
 * @param {number} index
 * @param {number} dx
 * @param {number} dy
 * @returns {number[]}
 */
function ray(index, dx, dy) {
  const result = [];
  let x = (index % SIZE) + dx;
  let y = Math.floor(index / SIZE) + dy;
  while (x >= 0 && x < SIZE && y >= 0 && y < SIZE) {
    result.push(y * SIZE + x);
    x += dx;
    y += dy;
  }
  return result;
}

/**
 * index に color を置いた時、ひっくり返るマスを返す。
 * @param {number[]} board
 * @param {number} index
 * @param {number} color
 * @returns {number[]}
 */
export function getFlippablePanels(board, index, color) {
  if (board[index] !== 0 || color === 0) return [];
  return DIRECTIONS.flatMap(([dx, dy]) => {
    const line = ray(index, dx, dy);
    // 最初に現れる「空きマスか自分の色」が自分の色なら、そこまでを挟める
    const end = line.findIndex((i) => board[i] === 0 || board[i] === color);
    return end > 0 && board[line[end]] === color ? line.slice(0, end) : [];
  });
}

/**
 * color を置けるマスを返す。
 * - 盤面が空なら13番だけ
 * - 挟めるマスがあれば、そこだけ
 * - なければ、既存のパネルに隣接する空きマスだけ
 * @param {number[]} board
 * @param {number} color
 * @returns {number[]}
 */
export function getPlaceablePanels(board, color) {
  if (!PLAYER_COLORS.includes(color)) return [];
  if (board.every((c) => c === 0)) return [CENTER_INDEX];

  const empty = board.flatMap((c, i) => (c === 0 ? [i] : []));
  const sandwiching = empty.filter((i) => getFlippablePanels(board, i, color).length > 0);
  if (sandwiching.length > 0) return sandwiching;

  return empty.filter((i) =>
    DIRECTIONS.some(([dx, dy]) => {
      const next = ray(i, dx, dy)[0];
      return next !== undefined && board[next] !== 0;
    }),
  );
}

/**
 * アタックチャンスで消せるマス（いま置いたマス以外の取得済みパネル）を返す。
 * @param {number[]} board
 * @param {number | null} lastPlaced
 * @returns {number[]}
 */
export function getErasablePanels(board, lastPlaced) {
  return board.flatMap((c, i) => (c !== 0 && i !== lastPlaced ? [i] : []));
}
