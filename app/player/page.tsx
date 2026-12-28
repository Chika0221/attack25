"use client";

import { useState } from "react";
import type { JoinResult } from "../../shared/types";
import { BuzzerScreen } from "../components/player/BuzzerScreen";
import { JoinScreen } from "../components/player/JoinScreen";
import { clearToken, createToken, forgetTabToken, loadToken, saveToken } from "../lib/playerToken";
import { socket } from "../lib/socketClient";
import { useGameState } from "../lib/useGameState";

interface Seat {
  id: string;
  name: string;
  color: number;
  token: string;
}

export default function PlayerPage() {
  const [name, setName] = useState("");
  const [seat, setSeat] = useState<Seat | null>(null);
  // 再接続した後、サーバーが本人と確認できるまでは押せないようにする
  const [seated, setSeated] = useState(false);
  const [notice, setNotice] = useState("");

  const enter = (token: string, result: Extract<JoinResult, { success: true }>) => {
    saveToken(token);
    setSeat({ id: result.id, name: result.name, color: result.color, token });
    setName(result.name);
    setSeated(true);
    setNotice("");
  };

  const exit = (message: string) => {
    setSeat(null);
    setSeated(false);
    setNotice(message);
  };

  const { state, connected } = useGameState({
    role: "viewer",
    onConnect: () => {
      setSeated(false);
      const saved = seat ? { token: seat.token, own: true } : loadToken();
      if (!saved) return;
      socket.emit("resume", { token: saved.token, takeOver: saved.own }, (result: JoinResult) => {
        if (result.success) {
          enter(saved.token, result);
        } else if (result.reason === "notFound") {
          clearToken(saved.token);
          exit(saved.own ? result.message : "");
        }
      });
    },
    events: {
      forceLeave: () => {
        if (seat) clearToken(seat.token);
        setName("");
        exit("ゲームがリセットされたため、退出しました。");
      },
      sessionReplaced: () => {
        forgetTabToken();
        exit("別の画面で参加を引き継いだため、この画面では退出しました。");
      },
    },
  });

  const handleBuzz = () => {
    // 切断中に押した分が、再接続後に遅れて届かないようにする
    socket.volatile.emit("buzz");
  };

  const joinGame = () => {
    if (!name.trim() || !socket.connected) return;
    // 参加の応答が届く前に切れても戻れるよう、先に保存しておく
    const token = createToken();
    saveToken(token);
    socket.emit("join", { name, token }, (result: JoinResult) => {
      if (result.success) {
        enter(token, result);
      } else {
        clearToken(token);
        setNotice(result.message);
      }
    });
  };

  const leaveGame = () => {
    if (!seat || !socket.connected) return;
    if (confirm("本当に退出しますか？")) {
      socket.emit("leave");
      clearToken(seat.token);
      setName("");
      exit("");
    }
  };

  if (!seat) {
    return (
      <JoinScreen
        name={name}
        setName={setName}
        joinGame={joinGame}
        connected={connected}
        notice={notice}
      />
    );
  }

  return (
    <BuzzerScreen
      name={seat.name}
      myColor={seat.color}
      panelCount={state?.board.filter((c) => c === seat.color).length ?? 0}
      online={connected && seated}
      lockedOut={state?.players.find((p) => p.id === seat.id)?.lockedOut ?? false}
      format={state?.format ?? "text"}
      buzzed={state?.buzzed ?? null}
      isMine={state?.buzzed?.id === seat.id}
      handleBuzz={handleBuzz}
      leaveGame={leaveGame}
    />
  );
}
