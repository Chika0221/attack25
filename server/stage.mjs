import { COVER_COUNT, REVEAL_SECONDS } from "../shared/media.mjs";

/** 映像・音声として受け付ける最長の長さ（秒） */
const DURATION_MAX = 24 * 60 * 60;

/** @typedef {import("../shared/types").Format} Format */

function shuffledCovers() {
  const order = Array.from({ length: COVER_COUNT }, (_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

/**
 * 隠し絵・映像・音楽の進み具合。タイマーは持たず、tickDelay() と tick() を呼んでもらう。
 */
export class MediaStage {
  constructor({ now = Date.now } = {}) {
    this.now = now;
    this.seq = 0;
    this.runId = 0;
    this.revealSeconds = 3;
    this.set("text", null);
  }

  /** 問題を切り替える。動いていたものは必ず止まる @param {Format} format @param {string | null} ref */
  set(format, ref) {
    this.format = format;
    this.ref = ref;
    this.seq++;
    this.runId++;
    this.running = false;
    /** 早押しで止めたので、不正解なら続きから動かす */
    this.held = false;
    this.order = shuffledCovers();
    this.openCount = 0;
    /** 停止中の再生位置。再生中は startedAt の時点の位置（秒） */
    this.base = 0;
    this.startedAt = 0;
    /** @type {number | null} */
    this.duration = null;
  }

  /** @returns {import("../shared/types").MediaState | null} */
  view() {
    if (this.ref === null) return null;
    return {
      ref: this.ref,
      seq: this.seq,
      running: this.running,
      runId: this.runId,
      position: this.position(),
      opened: this.format === "hidden" ? this.order.slice(0, this.openCount) : [],
      revealSeconds: this.revealSeconds,
    };
  }

  get isClip() {
    return this.format === "video" || this.format === "music";
  }

  position() {
    if (!this.isClip || !this.running) return this.base;
    return Math.min(this.base + (this.now() - this.startedAt) / 1000, this.duration ?? Infinity);
  }

  play() {
    if (this.isClip) {
      if (this.running) return true;
      if (this.duration !== null && this.base >= this.duration) this.base = 0;
    } else if (this.format !== "hidden" || this.openCount >= COVER_COUNT) {
      return false;
    }
    if (this.running) return true;
    this.startedAt = this.now();
    this.running = true;
    this.held = false;
    this.runId++;
    return true;
  }

  pause() {
    this.held = false;
    if (!this.isClip && this.format !== "hidden") return false;
    if (!this.running) return true;
    this.base = this.position();
    this.running = false;
    this.runId++;
    return true;
  }

  /** 早押しで止める */
  hold() {
    const wasRunning = this.running;
    this.pause();
    this.held = wasRunning;
  }

  /** 早押しで止めていた場合だけ、続きから動かす */
  resumeHeld() {
    if (this.held) this.play();
  }

  /** 隠し絵では、先頭に戻して全部を覆い直すことだけができる @param {number} position */
  seek(position) {
    if (this.format === "hidden") {
      if (position !== 0) return false;
      this.pause();
      this.openCount = 0;
    } else if (this.isClip) {
      this.base = Math.min(Math.max(position, 0), this.duration ?? DURATION_MAX);
      this.startedAt = this.now();
    } else {
      return false;
    }
    this.runId++;
    return true;
  }

  revealAll() {
    if (this.format !== "hidden") return false;
    this.pause();
    this.openCount = COVER_COUNT;
    return true;
  }

  /** @param {unknown} seconds */
  setRevealSeconds(seconds) {
    if (!REVEAL_SECONDS.includes(/** @type {number} */ (seconds))) return false;
    this.revealSeconds = /** @type {number} */ (seconds);
    if (this.format === "hidden") this.runId++;
    return true;
  }

  /** ボード画面が読み取った長さを、最初の1回だけ採用する @param {unknown} duration */
  setDuration(duration) {
    if (!this.isClip || this.duration !== null || typeof duration !== "number") return;
    if (!(duration > 0 && duration <= DURATION_MAX)) return;
    const position = this.position();
    this.duration = duration;
    this.base = Math.min(position, duration);
    this.startedAt = this.now();
    this.runId++;
  }

  /** 次に tick() を呼ぶまでのミリ秒。不要なら null */
  tickDelay() {
    if (!this.running) return null;
    if (this.format === "hidden") return this.revealSeconds * 1000;
    return this.duration === null ? null : Math.max(0, (this.duration - this.position()) * 1000);
  }

  /** 覆いを1枚開ける。映像・音声なら、最後まで再生したので止める */
  tick() {
    if (!this.running) return;
    if (this.format === "hidden") {
      this.openCount++;
      if (this.openCount >= COVER_COUNT) this.pause();
    } else {
      this.pause();
      this.base = this.duration ?? this.base;
    }
  }
}
