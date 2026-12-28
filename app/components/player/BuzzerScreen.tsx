import React from "react";
import { FORMATS } from "../../../shared/media.mjs";
import type { BuzzedPlayer, Format } from "../../../shared/types";
import { TEAM_CLASSES } from "../../lib/colors";

interface BuzzerScreenProps {
  name: string;
  myColor: number;
  panelCount: number;
  online: boolean;
  lockedOut: boolean;
  format: Format;
  buzzed: BuzzedPlayer | null;
  isMine: boolean;
  handleBuzz: () => void;
  leaveGame: () => void;
}

export function BuzzerScreen({ name, myColor, panelCount, online, lockedOut, format, buzzed, isMine, handleBuzz, leaveGame }: BuzzerScreenProps) {
  const disabled = !online || lockedOut || buzzed !== null;

  return (
    <div className={`studio ${TEAM_CLASSES[myColor]} min-h-dvh flex flex-col landscape:flex-row items-center justify-evenly gap-4 p-4 text-white`}>
      <div className="w-full max-w-sm landscape:w-2/5 flex flex-col gap-4">
        <button
          onClick={leaveGame}
          className="self-end px-4 py-2 bg-black/60 hover:bg-black/80 text-white rounded font-bold text-sm transition-colors border border-white/40"
        >
          退出する
        </button>

        <div className="desk flex items-center gap-4 p-4 border-2 border-gold shadow-xl">
          <div className="flex-1 min-w-0 text-xl font-black wrap-anywhere">{name}</div>
          <div className="monitor shrink-0 w-24 py-1 text-center text-5xl">
            {panelCount}
            <span className="ml-1 font-sans text-sm font-bold">枚</span>
          </div>
        </div>

        <div role="status" className="min-h-14 flex items-center justify-center text-center">
          {!online ? (
            <p className="text-lg font-bold text-yellow-200">接続が切れました。再接続しています...</p>
          ) : lockedOut ? (
            <p className="text-lg font-bold text-yellow-200">
              不正解のため、この問題はお休みです。次の問題をお待ちください。
            </p>
          ) : buzzed && !isMine ? (
            <p className="text-xl font-bold wrap-anywhere">
              {buzzed.correct ? `${buzzed.name} さんが正解！` : `${buzzed.name} さんが解答中！`}
            </p>
          ) : format !== "text" && !buzzed ? (
            <p className="text-lg font-bold text-[#ffe9b0]">{FORMATS[format].label}（大画面に注目！）</p>
          ) : null}
        </div>
      </div>

      <button
        onClick={handleBuzz}
        disabled={disabled}
        className={`buzzer touch-manipulation select-none ${isMine ? "is-mine" : ""}`}
      >
        {isMine ? (buzzed?.correct ? "正解！" : <>解答権<br />獲得！</>) : "BUZZ"}
      </button>
    </div>
  );
}
