import React from "react";
import { PLAYER_COLORS } from "../../shared/rules.mjs";
import type { BuzzedPlayer, PublicPlayer } from "../../shared/types";
import { COLOR_NAMES, TEAM_CLASSES } from "../lib/colors";

const LONG_NAME = 8;

interface SeatsProps {
  board: number[];
  players: PublicPlayer[];
  buzzed: BuzzedPlayer | null;
}

/** 左から赤・緑・白・青の解答者席。名前、状態、取ったパネルの枚数を出す */
export function Seats({ board, players, buzzed }: SeatsProps) {
  return (
    <div className="seats">
      {PLAYER_COLORS.map((color) => {
        const player = players.find((p) => p.color === color);
        const isBuzzed = buzzed?.color === color;
        // 解答中に退出した人の名前も、判定が終わるまで残す
        const name = player?.name ?? (isBuzzed ? buzzed.name : null);
        const status =
          isBuzzed ? (buzzed.correct ? "正解！" : "解答中")
          : player?.connected === false ? "切断中"
          : player?.lockedOut ? "お休み"
          : null;
        const count = board.filter((c) => c === color).length;
        const out = !isBuzzed && status !== null;

        return (
          <div key={color} className={`seat ${isBuzzed ? "is-buzzed" : ""} ${out ? "is-out" : ""}`}>
            <div className={`desk ${TEAM_CLASSES[color]}`}>
              <div>
                <div className={`seat-name ${name && [...name].length > LONG_NAME ? "is-long" : ""}`}>
                  {name ?? COLOR_NAMES[color]}
                </div>
                {status && <div className="seat-state">{status}</div>}
              </div>
              <div className={`monitor ${count >= 10 ? "is-two-digit" : ""}`}>
                {count}
                <small>枚</small>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
