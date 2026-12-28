"use client";

import { useEffect, useRef, useState } from "react";
import { createBoard } from "../shared/rules.mjs";
import { Board } from "./components/Board";
import { EffectOverlay, type BoardEffect } from "./components/EffectOverlay";
import { Header } from "./components/Header";
import { MediaPanel } from "./components/MediaPanel";
import { QuestionBox } from "./components/QuestionBox";
import { Seats } from "./components/Seats";
import { COLOR_SOUNDS } from "./lib/colors";
import { socket } from "./lib/socketClient";
import { useGameState } from "./lib/useGameState";
import "./stage.css";

const EFFECT_MS = 2500;

export default function BoardPage() {
  const [effect, setEffect] = useState<BoardEffect | null>(null);
  const effectTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // 最後に見た早押しの番号。null は、まだ状態を受け取っていないことを表す
  const lastBuzzSeq = useRef<number | null>(null);

  const showEffect = (next: BoardEffect) => {
    clearTimeout(effectTimer.current);
    setEffect(next);
    effectTimer.current = setTimeout(() => setEffect(null), EFFECT_MS);
  };
  useEffect(() => () => clearTimeout(effectTimer.current), []);

  const clip = useRef<HTMLVideoElement>(null);
  // このページで一度でも音を有効にしたか。再接続した時に、音の担当へ戻るために使う
  const soundEnabled = useRef(false);
  const [soundBoard, setSoundBoard] = useState<string | null>(null);
  const [soundBlocked, setSoundBlocked] = useState(false);

  // 音の担当が決まっていれば、その画面だけで鳴らす
  const playSound = (file: string, owner = soundBoard) => {
    if (owner && owner !== socket.id) return;
    new Audio(`/audios/${file}`).play().catch((e) => console.log("Audio play failed:", e));
  };

  const enableSound = () => {
    soundEnabled.current = true;
    setSoundBlocked(false);
    socket.emit("registerBoard", { sound: true });
    // ブラウザが再生を認めるよう、クリックの処理の中でも再生を試みる
    const element = clip.current;
    if (element && state?.media?.running) {
      element.muted = false;
      element.play().catch(() => setSoundBlocked(true));
    }
  };

  const { state } = useGameState({
    role: "board",
    onConnect: () => {
      if (soundEnabled.current) socket.emit("registerBoard", { sound: true });
    },
    onState: ({ buzzed, soundBoard: owner }) => {
      setSoundBoard(owner);
      // 新たに早押しされた場合のみ音を鳴らす（画面を開いた時点の解答者では鳴らさない）
      if (buzzed && lastBuzzSeq.current !== null && buzzed.seq !== lastBuzzSeq.current) {
        playSound(`${COLOR_SOUNDS[buzzed.color]}.wav`, owner);
      }
      lastBuzzSeq.current = buzzed?.seq ?? lastBuzzSeq.current ?? 0;
    },
    events: {
      wrongAnswer: () => playSound("but.mp3"),
      correctAnswer: ({ name, color }: { name: string; color: number }) =>
        showEffect({ kind: "correct", name, color }),
      attackChance: () => showEffect({ kind: "attackChance" }),
    },
  });

  const board = state?.board ?? createBoard();

  const buzzed = state?.buzzed ?? null;
  const hasQuestion = Boolean(state?.questionText);
  const media = state?.media ?? null;
  const ownsSound = soundBoard !== null && soundBoard === socket.id;

  return (
    <div className="studio w-full h-screen flex items-center justify-center overflow-hidden">
      <div className="stage">
        <Header
          buzzed={buzzed}
          attackPhase={state?.attackPhase ?? "off"}
          format={state?.format ?? "text"}
          soundButton={
            ownsSound && !soundBlocked ? null
            : soundBoard && !ownsSound ? "この画面で音を出す"
            : "音を有効にする"
          }
          enableSound={enableSound}
        />
        <Board board={board} erasedPanels={state?.erasedPanels ?? []} aside={hasQuestion} />
        {state && hasQuestion && (
          <QuestionBox
            questionText={state.questionText}
            answerText={state.answerText}
            showAnswer={state.showAnswer}
          >
            {media && (
              <MediaPanel
                key={media.seq}
                format={state.format}
                media={media}
                muted={!ownsSound}
                clipRef={clip}
                onStatus={(status, duration) => {
                  if (ownsSound) setSoundBlocked(status === "blocked");
                  socket.emit("mediaStatus", { seq: media.seq, status, duration });
                }}
              />
            )}
          </QuestionBox>
        )}
        <Seats board={board} players={state?.players ?? []} buzzed={buzzed} />
        {effect && <EffectOverlay effect={effect} />}
      </div>
    </div>
  );
}
