import React from "react";
import { getErasablePanels, getPlaceablePanels } from "../../../shared/rules.mjs";
import type { AttackPhase } from "../../../shared/types";
import { ADMIN_COLOR_CLASSES, COLOR_NAMES } from "../../lib/colors";

/** 残りがこの枚数になったら、アタックチャンスを勧める */
const ATTACK_CHANCE_REMAINING = 5;

interface AdminPanelBoardProps {
  board: number[];
  attackPhase: AttackPhase;
  attackUsed: boolean;
  lastPlaced: number | null;
  /** アタックチャンスで消され、まだ取り直されていないマス */
  erasedPanels: number[];
  flipping: boolean;
  canUndo: boolean;
  activeColor: number;
  forceMode: boolean;
  send: (event: string, payload?: object) => void;
}

export function AdminPanelBoard({
  board, attackPhase, attackUsed, lastPlaced, erasedPanels, flipping, canUndo, activeColor, forceMode, send,
}: AdminPanelBoardProps) {
  const erasing = attackPhase === "erasing" && !forceMode;
  const remaining = board.filter((c) => c === 0).length;
  const recommended = attackPhase === "off" && !attackUsed && remaining === ATTACK_CHANCE_REMAINING;

  // 枠を付けて示す、いま選べるマス
  const selectable =
    forceMode || flipping ? []
    : erasing ? getErasablePanels(board, lastPlaced)
    : getPlaceablePanels(board, activeColor);

  const handlePanelClick = (index: number) => {
    if (erasing) send("erasePanel", { index });
    else send("placePanel", { index, color: activeColor, force: forceMode });
  };

  const handleClearBoard = () => {
    if (confirm("本当に盤面をすべてリセットしますか？")) send("resetBoard");
  };

  return (
    <div className="bg-white p-6 rounded-xl shadow-md border border-stone-200">
      <div className="flex justify-between items-center mb-4">
        <h2 className="text-xl font-bold">パネル操作</h2>
        <div className="flex items-center gap-4">
          <button
            onClick={() => send("undo")}
            disabled={!canUndo}
            className="px-3 py-1 bg-stone-600 text-white text-sm font-bold rounded hover:bg-stone-700 disabled:opacity-40"
          >
            1手戻す
          </button>
          <button onClick={handleClearBoard} className="text-sm text-red-600 hover:underline">
            盤面をリセット
          </button>
        </div>
      </div>
      <p className="text-sm text-stone-500 mb-4">
        {erasing ? (
          <span className="font-bold text-amber-700">消すパネルを選んでください</span>
        ) : (
          <>
            現在の色: <span className="font-bold">{COLOR_NAMES[activeColor]}</span>
            {flipping && "（ひっくり返しています...）"}
          </>
        )}
      </p>
      
      <div className="grid grid-cols-5 gap-1 w-full max-w-sm aspect-square bg-stone-800 p-2 rounded mx-auto">
        {board.map((color, i) => (
          <button
            key={i}
            onClick={() => handlePanelClick(i)}
            className={`relative flex items-center justify-center font-bold cursor-pointer text-xl hover:opacity-80 transition-opacity
              ${ADMIN_COLOR_CLASSES[color]}
              ${selectable.includes(i) ? "ring-4 ring-inset ring-orange-400" : ""}
            `}
          >
            {i + 1}
            {erasedPanels.includes(i) && (
              <span title="アタックチャンスで消したパネル" className="absolute inset-2 border-2 border-yellow-300 pointer-events-none" />
            )}
          </button>
        ))}
      </div>
      <p className="mt-2 text-center text-sm text-stone-500">
        {forceMode ? "強制上書きモード中は、どのマスも選べます" : "オレンジの枠が付いたマスを選べます"}
      </p>

      <div className={`mt-6 p-4 rounded ${recommended ? "bg-amber-100 ring-2 ring-amber-400" : "bg-stone-100"}`}>
        {recommended && (
          <p className="mb-2 font-bold text-amber-900">
            残り{ATTACK_CHANCE_REMAINING}枚です。アタックチャンスの時間です！
          </p>
        )}
        {attackPhase === "off" ? (
          <button
            onClick={() => send("startAttackChance")}
            disabled={flipping || remaining === 0}
            className="w-full px-6 py-3 bg-amber-400 text-stone-900 font-bold rounded hover:bg-amber-500 disabled:opacity-40"
          >
            アタックチャンスを開始
          </button>
        ) : (
          <>
            <p className="mb-2 font-bold">
              アタックチャンス中:{" "}
              {attackPhase === "placing" ? "正解者のパネルを置いてください" : "消すパネルを選んでください"}
            </p>
            <button
              onClick={() => send("cancelAttackChance")}
              className="w-full px-6 py-3 bg-stone-600 text-white font-bold rounded hover:bg-stone-700"
            >
              アタックチャンスを取り消す
            </button>
          </>
        )}
      </div>
    </div>
  );
}
