import React from "react";
import { TEAM_CLASSES } from "../lib/colors";

export type BoardEffect =
  | { kind: "correct"; name: string; color: number }
  | { kind: "attackChance" };

/** 正解・アタックチャンスの時に、大画面へ数秒だけ重ねる演出 */
export function EffectOverlay({ effect }: { effect: BoardEffect }) {
  return (
    <div className="effect">
      {effect.kind === "correct" ? (
        <div key="correct" className={`effect-band ${TEAM_CLASSES[effect.color]}`}>
          <div className="effect-title">正解！</div>
          <div className="effect-name">{effect.name}</div>
        </div>
      ) : (
        <div key="attackChance" className="effect-band is-attack">
          <div className="effect-title">アタックチャンス！</div>
        </div>
      )}
    </div>
  );
}
