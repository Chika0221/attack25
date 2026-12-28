// 色番号 0:空, 1:赤, 2:緑, 3:白, 4:青 に対応する表示。色の値は app/globals.css の --color-team-*
export const COLOR_NAMES = ["空", "赤", "緑", "白", "青"];

/** 早押し音のファイル名（public/audios） */
export const COLOR_SOUNDS = ["", "red", "green", "white", "blue"];

/** 席・パネル・早押しボタンに --team と --team-ink を渡すクラス（app/globals.css） */
export const TEAM_CLASSES = ["team-none", "team-red", "team-green", "team-white", "team-blue"];

/** 司会者画面のパネルと色ボタン */
export const ADMIN_COLOR_CLASSES = [
  "bg-team-none text-stone-300",
  "bg-team-red text-white",
  "bg-team-green text-white",
  "bg-team-white text-stone-900 border border-stone-400",
  "bg-team-blue text-white",
];
