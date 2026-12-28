import { useMemo, useSyncExternalStore } from "react";
import { parseQuestions } from "../../shared/questions.mjs";
import type { QuestionItem } from "../../shared/types";

const KEY = "attack25_questions";
const listeners = new Set<() => void>();

function readRaw(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function parse(raw: string | null): QuestionItem[] {
  if (!raw) return [];
  try {
    return parseQuestions(JSON.parse(raw))?.items ?? [];
  } catch {
    return [];
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export const loadQuestions = () => parse(readRaw());

/** 保存できなければ false を返す */
export function saveQuestions(list: QuestionItem[]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    return false;
  }
  listeners.forEach((listener) => listener());
  return true;
}

export function useQuestions(): QuestionItem[] {
  const raw = useSyncExternalStore(subscribe, readRaw, () => null);
  return useMemo(() => parse(raw), [raw]);
}
