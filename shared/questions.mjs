import { checkMediaRef, isFormat } from "./media.mjs";
import { ANSWER_MAX, QUESTION_MAX } from "./rules.mjs";

/** @typedef {import("./types").QuestionItem} QuestionItem */

/** @param {unknown} value */
function toText(value) {
  return typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
}

/**
 * JSONから取り出した値を問題リストに整える。使えない要素は除き、その数を返す。
 * 配列でなければ null を返す。
 * @param {unknown} json
 * @returns {{ items: QuestionItem[], skipped: number } | null}
 */
export function parseQuestions(json) {
  if (!Array.isArray(json)) return null;
  /** @type {QuestionItem[]} */
  const items = [];
  for (const raw of json) {
    if (typeof raw !== "object" || raw === null) continue;
    const question = toText(raw.question ?? raw.q);
    const answer = toText(raw.answer ?? raw.a);
    if (!question || question.length > QUESTION_MAX || answer.length > ANSWER_MAX) continue;

    const type = raw.type ?? "text";
    const media = toText(raw.media);
    if (!isFormat(type)) continue;
    if (type === "text") {
      // 形式の書き忘れに気づけるよう、素材だけがある要素は読み込まない
      if (!media) items.push({ question, answer });
    } else if (checkMediaRef(media) === null) {
      items.push({ question, answer, type, media });
    }
  }
  return { items, skipped: json.length - items.length };
}
