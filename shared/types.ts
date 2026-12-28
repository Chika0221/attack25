export type AttackPhase = "off" | "placing" | "erasing";

export type Format = "text" | "hidden" | "image" | "video" | "music";
export type AssetKind = "image" | "video" | "audio";

export interface QuestionItem {
  question: string;
  answer: string;
  /** 省略時は文字問題 */
  type?: Format;
  /** "upload:ID" か URL */
  media?: string;
}

export interface MediaState {
  ref: string;
  /** 問題が変わるたびに増える番号 */
  seq: number;
  /** 覆いを開けている、または再生している */
  running: boolean;
  /** 開始・停止・頭出しのたびに増える番号 */
  runId: number;
  /** 映像・音声の再生位置（秒）。送信時点の値 */
  position: number;
  /** 隠し絵で開いた覆い */
  opened: number[];
  revealSeconds: number;
}

export type MediaStatus = "loading" | "ready" | "blocked" | "error";

export interface BoardScreen {
  id: number;
  /** 音を出す担当の画面 */
  sound: boolean;
  status: MediaStatus;
}

export interface Asset {
  id: string;
  name: string;
  kind: AssetKind;
  size: number;
}

export interface PublicPlayer {
  id: string;
  name: string;
  color: number;
  connected: boolean;
  /** この問題で誤答し、次の問題まで解答できない */
  lockedOut: boolean;
}

export interface BuzzedPlayer {
  id: string;
  name: string;
  color: number;
  /** 早押しごとに増える番号。同じ人の連続した早押しも区別できる */
  seq: number;
  /** 正解と判定済み */
  correct: boolean;
}

export interface GameState {
  role: "admin" | "board" | "viewer";
  board: number[];
  players: PublicPlayer[];
  buzzed: BuzzedPlayer | null;
  questionText: string;
  /** 司会者以外には、解答を表示するまで空文字が届く */
  answerText: string;
  showAnswer: boolean;
  format: Format;
  /** 参加者には常に null が届く */
  media: MediaState | null;
  /** 音を出す担当のボード画面の接続ID。参加者には届かない */
  soundBoard: string | null;
  /** 開いているボード画面。司会者にだけ届く */
  boards: BoardScreen[];
  /** アップロード済みの素材。司会者にだけ届く */
  assets: Asset[];
  attackPhase: AttackPhase;
  attackUsed: boolean;
  lastPlaced: number | null;
  /** アタックチャンスで消され、まだ取り直されていないマス */
  erasedPanels: number[];
  flipping: boolean;
  canUndo: boolean;
}

export type ActionResult = { success: true } | { success: false; message: string };

export type JoinResult =
  | { success: true; id: string; name: string; color: number }
  | { success: false; message: string; reason?: "inUse" | "notFound" };
