import React from "react";
import type { BuzzedPlayer, PublicPlayer } from "../../../shared/types";
import { ADMIN_COLOR_CLASSES, COLOR_NAMES } from "../../lib/colors";

interface BuzzerManagerProps {
  players: PublicPlayer[];
  buzzed: BuzzedPlayer | null;
  activeColor: number;
  setActiveColor: (c: number) => void;
  forceMode: boolean;
  setForceMode: (m: boolean) => void;
  send: (event: string, payload?: object) => void;
}

export function BuzzerManager({ players, buzzed, activeColor, setActiveColor, forceMode, setForceMode, send }: BuzzerManagerProps) {
  const everyoneLockedOut = players.length > 0 && players.every((p) => p.lockedOut);

  const handleResetPlayers = () => {
    if (confirm("全てのプレイヤーを退出させ、早押し状態をリセットしますか？")) {
      send("resetPlayers");
    }
  };

  return (
    <div className="bg-white p-6 rounded-xl shadow-md border border-stone-200">
      <div className="flex justify-between items-center mb-4">
        <h2 className="text-xl font-bold">早押し・プレイヤー状態</h2>
        <button 
          onClick={handleResetPlayers} 
          className="text-sm text-red-600 hover:underline"
        >
          プレイヤーをリセット
        </button>
      </div>

      <ul className="mb-4 flex flex-wrap gap-2 text-sm">
        {players.map((p) => (
          <li key={p.id} className={`px-3 py-1 rounded font-bold ${ADMIN_COLOR_CLASSES[p.color]} ${p.connected ? "" : "opacity-50"}`}>
            {p.name}
            {!p.connected && "（切断中）"}
            {p.lockedOut && "（お休み）"}
          </li>
        ))}
        {players.length === 0 && <li className="text-stone-500">参加者はまだいません</li>}
      </ul>

      {buzzed ? (
        <div className="mb-6">
          <p className="text-2xl font-bold text-red-600 mb-2">解答者: {buzzed.name}{buzzed.correct && "（正解）"}</p>
          <div className="flex gap-2 mb-2">
            <button 
              onClick={() => send("correctAnswer")}
              disabled={buzzed.correct}
              className="disabled:opacity-40 px-6 py-3 bg-red-500 text-white font-bold rounded hover:bg-red-600 flex-1"
            >
              正解 (〇)
            </button>
            <button 
              onClick={() => send("wrongAnswer")}
              className="px-6 py-3 bg-blue-600 text-white font-bold rounded hover:bg-blue-700 flex-1"
            >
              不正解 (×)
            </button>
          </div>
          <button 
            onClick={() => send("resetBuzzer")}
            className="px-6 py-3 bg-stone-600 text-white font-bold rounded hover:bg-stone-700 w-full"
          >
            解答終了（待機状態に戻す）
          </button>
        </div>
      ) : (
        <p className="text-stone-500 mb-6">
          {everyoneLockedOut ? "全員が不正解です。次の問題へ進んでください" : "誰も押していません（待機中）"}
        </p>
      )}
      <button
        onClick={() => send("nextQuestion")}
        className="px-6 py-3 bg-crimson text-white font-bold rounded hover:bg-team-red w-full"
      >
        次の問題へ（全員のロック解除）
      </button>

      <hr className="my-6" />

      <h2 className="text-xl font-bold mb-4">操作する色を選択</h2>
      <div className="flex gap-2 mb-4">
        {[1, 2, 3, 4, 0].map((c) => (
          <button
            key={c}
            onClick={() => setActiveColor(c)}
            className={`w-16 h-16 rounded font-bold transition-all ${ADMIN_COLOR_CLASSES[c]} ${activeColor === c ? "ring-4 ring-orange-400 scale-110" : "opacity-70"}`}
          >
            {COLOR_NAMES[c]}
          </button>
        ))}
      </div>

      <label className="flex items-center gap-2 cursor-pointer mt-4 p-4 bg-stone-100 rounded">
        <input 
          type="checkbox" 
          checked={forceMode} 
          onChange={(e) => setForceMode(e.target.checked)} 
          className="w-5 h-5"
        />
        <span className="font-bold text-stone-700">強制上書きモード (挟む判定を無視)</span>
      </label>
    </div>
  );
}
