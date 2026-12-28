import { randomBytes } from "node:crypto";
import { ASSETS_MAX_COUNT, ASSETS_TOTAL_BYTES, ASSET_MAX_BYTES } from "../shared/media.mjs";

const NAME_MAX = 100;
/** 形式の判定に使う先頭のバイト数 */
const HEAD_BYTES = 16;
const PATH = /^\/media\/([0-9a-f]{32})$/;

/** @typedef {import("../shared/types").AssetKind} AssetKind */
/** @typedef {{ id: string, name: string, kind: AssetKind, type: string, data: Buffer }} StoredAsset */

const MP4_BRANDS = ["isom", "iso2", "iso3", "iso4", "iso5", "iso6", "mp41", "mp42", "avc1", "M4V ", "MSNV", "dash"];

/**
 * 先頭のバイトから形式を決める。ファイル名や送られてきた Content-Type は信用しない。
 * @param {Buffer} head
 * @returns {{ kind: AssetKind, type: string } | null}
 */
export function sniff(head) {
  if (head.length < HEAD_BYTES) return null;
  /** @param {number} start @param {number} end */
  const text = (start, end) => head.toString("latin1", start, end);

  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return { kind: "image", type: "image/jpeg" };
  if (text(0, 8) === "\x89PNG\r\n\x1a\n") return { kind: "image", type: "image/png" };
  if (["GIF87a", "GIF89a"].includes(text(0, 6))) return { kind: "image", type: "image/gif" };
  if (text(0, 4) === "RIFF") {
    if (text(8, 12) === "WEBP") return { kind: "image", type: "image/webp" };
    if (text(8, 12) === "WAVE") return { kind: "audio", type: "audio/wav" };
    return null;
  }
  if (text(4, 8) === "ftyp") {
    const brand = text(8, 12);
    if (["avif", "avis"].includes(brand)) return { kind: "image", type: "image/avif" };
    if (["M4A ", "M4B "].includes(brand)) return { kind: "audio", type: "audio/mp4" };
    return MP4_BRANDS.includes(brand) ? { kind: "video", type: "video/mp4" } : null;
  }
  if (text(0, 4) === "\x1aE\xdf\xa3") return { kind: "video", type: "video/webm" };
  if (text(0, 4) === "OggS") return { kind: "audio", type: "audio/ogg" };
  if (text(0, 4) === "fLaC") return { kind: "audio", type: "audio/flac" };
  if (text(0, 3) === "ID3") return { kind: "audio", type: "audio/mpeg" };
  if (head[0] === 0xff && (head[1] & 0xf6) === 0xf0) return { kind: "audio", type: "audio/aac" };
  // MPEG音声のフレーム同期。レイヤー番号 00 は未使用
  if (head[0] === 0xff && (head[1] & 0xe0) === 0xe0 && (head[1] & 0x06) !== 0) {
    return { kind: "audio", type: "audio/mpeg" };
  }
  return null;
}

/**
 * Range ヘッダーを読む。範囲外は "invalid"、指定なしや複数範囲は null（全体を返す）。
 * @param {string | undefined} header
 * @param {number} size
 * @returns {{ start: number, end: number } | "invalid" | null}
 */
export function parseRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header ?? "");
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  return start < size && start <= end ? { start, end } : "invalid";
}

/** 別サイトのページから送られたものを断る @param {import("node:http").IncomingMessage} req */
function isSameOrigin(req) {
  const site = req.headers["sec-fetch-site"];
  if (site) return site === "same-origin";
  // http の LAN 運用では Sec-Fetch-Site が付かない
  try {
    return new URL(req.headers.origin ?? "").host === req.headers.host;
  } catch {
    return false;
  }
}

/** @param {unknown} header */
function fileName(header) {
  let name = "";
  try {
    name = decodeURIComponent(String(header ?? ""));
  } catch {
    // 読めない名前は、なかったことにする
  }
  return [...name.replace(/\p{C}/gu, "").trim()].slice(0, NAME_MAX).join("") || "名前なし";
}

/** @param {number} bytes */
const mb = (bytes) => `${Math.floor(bytes / 1024 / 1024)}MB`;

/** アップロードされた素材を、サーバーのメモリに一時保存する */
export class MediaStore {
  /** @param {{ maxBytes?: number, totalBytes?: number, maxCount?: number }} [limits] */
  constructor({ maxBytes = ASSET_MAX_BYTES, totalBytes = ASSETS_TOTAL_BYTES, maxCount = ASSETS_MAX_COUNT } = {}) {
    this.limits = { maxBytes, totalBytes, maxCount };
    /** @type {Map<string, StoredAsset>} */
    this.assets = new Map();
    /** 保存済みと受信中の合計 */
    this.usedBytes = 0;
    this.receiving = 0;
    /** 一覧が変わった時に呼ばれる */
    this.onChange = () => {};
  }

  list() {
    return [...this.assets.values()].map(({ id, name, kind, data }) => ({ id, name, kind, size: data.length }));
  }

  /** @param {string} id */
  kind(id) {
    return this.assets.get(id)?.kind ?? null;
  }

  /** @param {string} id */
  delete(id) {
    const asset = this.assets.get(id);
    if (!asset) return false;
    this.assets.delete(id);
    this.usedBytes -= asset.data.length;
    return true;
  }

  /**
   * /media へのリクエストなら処理して true を返す。
   * @param {import("node:http").IncomingMessage} req
   * @param {import("node:http").ServerResponse} res
   */
  handle(req, res) {
    const path = (req.url ?? "").split("?")[0];
    if (path !== "/media" && !path.startsWith("/media/")) return false;
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");

    const id = PATH.exec(path)?.[1];
    if (path === "/media" && req.method === "POST") this.#receive(req, res);
    else if (id && (req.method === "GET" || req.method === "HEAD")) this.#serve(id, req, res);
    else this.#reject(req, res, 404, "見つかりません。");
    return true;
  }

  /** @param {string} id @param {import("node:http").IncomingMessage} req @param {import("node:http").ServerResponse} res */
  #serve(id, req, res) {
    const asset = this.assets.get(id);
    if (!asset) return this.#reject(req, res, 404, "この素材はサーバーに残っていません。");
    const size = asset.data.length;
    const range = parseRange(req.headers.range, size);
    res.setHeader("Accept-Ranges", "bytes");
    if (range === "invalid") {
      res.writeHead(416, { "Content-Range": `bytes */${size}` }).end();
      return;
    }
    const body = range ? asset.data.subarray(range.start, range.end + 1) : asset.data;
    if (range) res.setHeader("Content-Range", `bytes ${range.start}-${range.end}/${size}`);
    res.writeHead(range ? 206 : 200, {
      "Content-Type": asset.type,
      "Content-Length": body.length,
      "Cache-Control": "private, max-age=3600",
    });
    res.end(req.method === "HEAD" ? undefined : body);
  }

  /** @param {import("node:http").IncomingMessage} req @param {import("node:http").ServerResponse} res */
  #receive(req, res) {
    const { maxBytes, totalBytes, maxCount } = this.limits;
    const tooLarge = `1件${mb(maxBytes)}までです。小さくしてからアップロードしてください。`;
    const full = `素材の合計が上限（${mb(totalBytes)}）を超えます。不要な素材を削除してください。`;
    const declared = Number(req.headers["content-length"] ?? 0);

    if (!isSameOrigin(req)) return this.#reject(req, res, 403, "この画面からはアップロードできません。");
    if (this.assets.size + this.receiving >= maxCount) {
      return this.#reject(req, res, 409, `素材は${maxCount}件までです。不要な素材を削除してください。`);
    }
    if (declared > maxBytes) return this.#reject(req, res, 413, tooLarge);
    if (this.usedBytes + declared > totalBytes) return this.#reject(req, res, 409, full);

    /** @type {Buffer[]} */
    let chunks = [];
    let received = 0;
    let finished = false;
    /** @type {ReturnType<typeof sniff>} */
    let format = null;
    this.receiving++;

    // 受信を終える。保存しない場合は、使った容量を戻す
    const finish = (keep = false) => {
      if (finished) return false;
      finished = true;
      this.receiving--;
      if (!keep) {
        this.usedBytes -= received;
        chunks = [];
      }
      return true;
    };
    /** @param {number} status @param {string} message */
    const abort = (status, message) => {
      if (finish()) this.#reject(req, res, status, message);
    };
    const checkFormat = () => {
      format = sniff(Buffer.concat(chunks, Math.min(received, HEAD_BYTES)));
      if (!format) abort(415, "対応していない形式です。画像はJPEG・PNG・GIF・WebP・AVIF、映像はMP4・WebM、音声はMP3・M4A・AAC・WAV・OGG・FLACが使えます。");
    };

    req.on("data", (/** @type {Buffer} */ chunk) => {
      if (finished) return;
      received += chunk.length;
      this.usedBytes += chunk.length;
      chunks.push(chunk);
      if (received > maxBytes) return abort(413, tooLarge);
      if (this.usedBytes > totalBytes) return abort(409, full);
      if (!format && received >= HEAD_BYTES) checkFormat();
    });
    req.on("end", () => {
      if (!format) checkFormat();
      if (!format || !finish(true)) return;
      const id = randomBytes(16).toString("hex");
      const data = Buffer.concat(chunks, received);
      this.assets.set(id, { id, name: fileName(req.headers["x-file-name"]), ...format, data });
      this.#reply(res, 201, { success: true, id, kind: format.kind });
      this.onChange();
    });
    // 途中で切れた場合。正常に終わった後にも呼ばれるが、その時は何もしない
    req.on("close", () => finish());
    req.on("error", () => finish());
  }

  /**
   * 断る。まだ本文が送られてくる場合は、返事が届く時間だけ待って接続を切る。
   * @param {import("node:http").IncomingMessage} req
   * @param {import("node:http").ServerResponse} res
   * @param {number} status
   * @param {string} message
   */
  #reject(req, res, status, message) {
    if (req.method === "POST" && !req.complete) {
      res.setHeader("Connection", "close");
      req.resume();
      setTimeout(() => req.destroy(), 1000).unref();
    }
    this.#reply(res, status, { success: false, message });
  }

  /** @param {import("node:http").ServerResponse} res @param {number} status @param {object} body */
  #reply(res, status, body) {
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    res.end(JSON.stringify(body));
  }
}
