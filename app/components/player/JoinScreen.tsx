import React from "react";
import { NAME_MAX } from "../../../shared/rules.mjs";

interface JoinScreenProps {
  name: string;
  setName: (n: string) => void;
  joinGame: () => void;
  connected: boolean;
  notice: string;
}

export function JoinScreen({ name, setName, joinGame, connected, notice }: JoinScreenProps) {
  return (
    <div className="studio min-h-dvh flex items-center justify-center p-4">
      <div className="bg-[#fffaf0] text-stone-900 p-8 shadow-2xl w-full max-w-md border-y-4 border-gold">
        <h1 className="text-2xl font-black mb-6 text-center">参加者のお名前</h1>
        <input
          type="text"
          aria-label="参加者のお名前"
          className="w-full p-4 text-xl rounded-xl border-2 border-stone-400 bg-white text-stone-900 focus:border-crimson mb-6"
          maxLength={NAME_MAX}
          placeholder="例: 情報太郎"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button
          onClick={joinGame}
          disabled={!connected}
          className="disabled:opacity-50 w-full py-4 bg-crimson hover:bg-team-red text-white font-bold rounded-xl text-xl transition-colors shadow-lg"
        >
          {connected ? "参加する" : "接続中..."}
        </button>
        {notice && (
          <p role="alert" className="mt-6 text-center font-bold text-red-700">{notice}</p>
        )}
      </div>
    </div>
  );
}
