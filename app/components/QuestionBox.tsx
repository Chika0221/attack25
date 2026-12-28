import React, { useLayoutEffect, useRef } from "react";

const MAX_CQW = 3.2;
const MIN_CQW = 0.8;
const STEP_CQW = 0.1;

interface QuestionBoxProps {
  questionText: string;
  answerText: string;
  showAnswer: boolean;
  /** 画像・映像など。文章の下に出す */
  children?: React.ReactNode;
}

/** 素材と一緒に出す時、文章の枠を広げる長さ */
const WORDY = 120;

/** 盤面の横に出す問題と解答。枠に収まるまで文字を小さくする */
export function QuestionBox({ questionText, answerText, showAnswer, children }: QuestionBoxProps) {
  const layout =
    !children ? ""
    : questionText.length + (showAnswer ? answerText.length : 0) > WORDY ? "has-media is-wordy"
    : "has-media";
  const ref = useRef<HTMLDivElement>(null);

  // 枠も文字も cqw 基準なので、画面の大きさが変わっても測り直さなくてよい
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const overflows = () => el.scrollHeight > el.clientHeight;
    el.style.whiteSpace = "";
    let size = MAX_CQW;
    el.style.fontSize = `${size}cqw`;
    while (overflows() && size > MIN_CQW) {
      size -= STEP_CQW;
      el.style.fontSize = `${size}cqw`;
    }
    // 改行だらけの文章は、改行を詰めて収める
    if (overflows()) el.style.whiteSpace = "normal";
  }, [questionText, answerText, showAnswer, layout]);

  return (
    <div className={`telop ${layout}`}>
      <div ref={ref} className="telop-text">
        <h2 className="telop-tag">問題</h2>
        <p>{questionText}</p>
        {showAnswer && (
          <div className="telop-answer">
            <h2 className="telop-tag inline-block">解答</h2>
            <p>{answerText}</p>
          </div>
        )}
      </div>
      {children}
    </div>
  );
}
