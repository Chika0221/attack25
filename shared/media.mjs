// クイズの形式と、素材（画像・映像・音声）の指定方法。サーバーと画面の両方から使う。

/** 形式ごとの表示名と、使える素材の種類 */
export const FORMATS = {
  text: { label: "文字問題", kinds: [] },
  hidden: { label: "隠し絵クイズ", kinds: ["image"] },
  image: { label: "画像クイズ", kinds: ["image"] },
  video: { label: "映像クイズ", kinds: ["video"] },
  // 音声だけを使うので、映像ファイルでもよい
  music: { label: "音楽クイズ", kinds: ["audio", "video"] },
};

export const COVER_COUNT = 25;
export const REVEAL_SECONDS = [1, 2, 3, 5, 10];

const MB = 1024 * 1024;
export const ASSET_MAX_BYTES = 30 * MB;
export const ASSETS_TOTAL_BYTES = 120 * MB;
export const ASSETS_MAX_COUNT = 50;

const URL_MAX = 2000;
const UPLOAD_REF = /^upload:([0-9a-f]{32})$/;
/** 素材ファイルではなく、再生ページのURLになるサイト */
const PAGE_HOSTS = [
  "youtube.com", "youtu.be", "youtube-nocookie.com", "nicovideo.jp", "nico.ms", "vimeo.com",
  "tiktok.com", "spotify.com", "soundcloud.com", "music.apple.com", "drive.google.com",
];

/** @param {unknown} format @returns {format is keyof typeof FORMATS} */
export function isFormat(format) {
  return typeof format === "string" && Object.hasOwn(FORMATS, format);
}

/** アップロードした素材なら id を返す @param {string} ref @returns {string | null} */
export function uploadId(ref) {
  return UPLOAD_REF.exec(ref)?.[1] ?? null;
}

/** ボード画面が読み込む場所 @param {string} ref */
export function mediaSrc(ref) {
  const id = uploadId(ref);
  return id ? `/media/${id}` : ref;
}

/**
 * 素材の指定（upload:ID か URL）を確かめる。問題があれば理由を、なければ null を返す。
 * @param {unknown} ref
 * @returns {string | null}
 */
export function checkMediaRef(ref) {
  if (typeof ref !== "string" || !ref) return "素材を選ぶか、URLを入力してください。";
  if (uploadId(ref)) return null;
  if (ref.length > URL_MAX) return "素材のURLが長すぎます。";
  let url;
  try {
    url = new URL(ref);
  } catch {
    return "素材のURLが正しくありません。";
  }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) {
    return "素材のURLは https:// で始まるものだけ使えます。";
  }
  if (url.username || url.password) return "ユーザー名やパスワードを含むURLは使えません。";
  if (PAGE_HOSTS.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`))) {
    return "YouTubeなどのページのURLは使えません。画像・映像・音声ファイルそのもののURLを指定してください。";
  }
  return null;
}
