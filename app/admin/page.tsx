"use client";

import { useRef, useState } from "react";
import { createBoard } from "../../shared/rules.mjs";
import type { ActionResult } from "../../shared/types";
import { AdminPanelBoard } from "../components/admin/AdminPanelBoard";
import { BuzzerManager } from "../components/admin/BuzzerManager";
import { QuestionManager } from "../components/admin/QuestionManager";
import { socket } from "../lib/socketClient";
import { useGameState } from "../lib/useGameState";

export default function AdminPage() {
  // 現在操作中の色
  const [activeColor, setActiveColor] = useState<number>(1);
  // 強制上書きモード（オセロロジックを無視してそのマスだけ変える）
  const [forceMode, setForceMode] = useState<boolean>(false);
  const [notice, setNotice] = useState("");
  const lastBuzzSeq = useRef(0);

  const { state, connected } = useGameState({
    role: "admin",
    onState: ({ buzzed }) => {
      // 早押しが成立したら、操作する色を解答者に合わせる
      if (buzzed && buzzed.seq !== lastBuzzSeq.current) {
        lastBuzzSeq.current = buzzed.seq;
        setActiveColor(buzzed.color);
      }
    },
  });

  const send = (event: string, payload: object = {}) => {
    // 切断中の操作が、再接続後にまとめて届かないようにする
    if (!socket.connected) {
      setNotice("サーバーに接続していないため、操作できません。");
      return;
    }
    socket.emit(event, payload, (result: ActionResult) => {
      setNotice(result.success ? "" : result.message);
    });
  };

  return (
    <div className="min-h-screen bg-stone-200 text-stone-900 p-8">
      <h1 className="-mx-8 -mt-8 mb-8 px-8 py-4 bg-crimson border-b-4 border-gold text-2xl font-bold text-white">司会者コントロールパネル</h1>

      {(!connected || notice) && (
        <p role="alert" className="sticky top-2 z-10 mb-4 p-3 rounded bg-amber-100 border border-amber-400 font-bold text-amber-900">
          {connected ? notice : "サーバーに接続しています..."}
        </p>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <div className="flex flex-col">
          <BuzzerManager
            players={state?.players ?? []}
            buzzed={state?.buzzed ?? null}
            activeColor={activeColor}
            setActiveColor={setActiveColor}
            forceMode={forceMode}
            setForceMode={setForceMode}
            send={send}
          />
          <QuestionManager
            currentQuestionText={state?.questionText ?? ""}
            currentAnswerText={state?.answerText ?? ""}
            currentShowAnswer={state?.showAnswer ?? false}
            currentFormat={state?.format ?? "text"}
            media={state?.media ?? null}
            boards={state?.boards ?? []}
            assets={state?.assets ?? []}
            send={send}
          />
        </div>
        
        <AdminPanelBoard 
          board={state?.board ?? createBoard()}
          attackPhase={state?.attackPhase ?? "off"}
          attackUsed={state?.attackUsed ?? false}
          erasedPanels={state?.erasedPanels ?? []}
          lastPlaced={state?.lastPlaced ?? null}
          flipping={state?.flipping ?? false}
          canUndo={state?.canUndo ?? false}
          activeColor={activeColor}
          forceMode={forceMode}
          send={send}
        />
      </div>
    </div>
  );
}
