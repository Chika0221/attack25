import React, { useState } from "react";
import { TEAM_CLASSES } from "../lib/colors";

interface BoardProps {
  board: number[];
  erasedPanels: number[];
  /** 問題を横に出すため、左へ寄せる */
  aside: boolean;
}

export function Board({ board, erasedPanels, aside }: BoardProps) {
  return (
    <div className={`board ${aside ? "is-aside" : ""}`}>
      {board.map((color, i) => (
        <Panel key={i} number={i + 1} color={color} erased={erasedPanels.includes(i)} />
      ))}
    </div>
  );
}

function Panel({ number, color, erased }: { number: number; color: number; erased: boolean }) {
  // 裏面に直前の色を残し、色が変わるたびに裏から表へめくる
  const [face, setFace] = useState({ color, previous: color, turns: 0 });
  if (color !== face.color) {
    setFace({ color, previous: face.color, turns: face.turns + 1 });
  }

  return (
    <div className="panel">
      <div key={face.turns} className={`panel-body ${face.turns > 0 ? "is-flipping" : ""}`}>
        <div className={`panel-face ${TEAM_CLASSES[face.color]}`}>{number}</div>
        <div aria-hidden className={`panel-face panel-back ${TEAM_CLASSES[face.previous]}`}>{number}</div>
      </div>
      {erased && <div className="panel-target" />}
    </div>
  );
}
