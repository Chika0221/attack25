import { useEffect, useEffectEvent, useState } from "react";
import type { GameState } from "../../shared/types";
import { socket } from "./socketClient";

interface Options {
  role: GameState["role"];
  /** 接続・再接続のたびに呼ばれる */
  onConnect?: () => void;
  onState?: (state: GameState) => void;
  /** gameState 以外の通知 */
  events?: Record<string, (payload: never) => void>;
}

/** サーバーに接続し、最新のゲーム状態と接続状況を返す */
export function useGameState({ role, onConnect, onState, events }: Options) {
  const [state, setState] = useState<GameState | null>(null);
  const [connected, setConnected] = useState(false);

  const handleConnect = useEffectEvent(() => {
    setConnected(true);
    if (role === "admin") socket.emit("registerAdmin");
    if (role === "board") socket.emit("registerBoard", { sound: false });
    onConnect?.();
  });
  const handleState = useEffectEvent((next: GameState) => {
    // 画面の種類を登録する前に届く、一部が伏せられた状態は使わない
    if (next.role !== role) return;
    setState(next);
    onState?.(next);
  });
  const handleOther = useEffectEvent((event: string, payload: never) => {
    events?.[event]?.(payload);
  });

  useEffect(() => {
    const connect = () => handleConnect();
    const disconnect = () => setConnected(false);
    const update = (next: GameState) => handleState(next);
    const other = (event: string, ...args: unknown[]) => handleOther(event, args[0] as never);

    socket.on("connect", connect);
    socket.on("disconnect", disconnect);
    socket.on("gameState", update);
    socket.onAny(other);
    // 戻るボタン用にブラウザが残したページが、接続中のまま扱われないようにする
    const leave = () => socket.disconnect();
    const comeBack = (e: PageTransitionEvent) => {
      if (e.persisted) socket.connect();
    };
    window.addEventListener("pagehide", leave);
    window.addEventListener("pageshow", comeBack);
    socket.connect();
    return () => {
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("pageshow", comeBack);
      socket.off("connect", connect);
      socket.off("disconnect", disconnect);
      socket.off("gameState", update);
      socket.offAny(other);
      socket.disconnect();
    };
  }, []);

  return { state, connected };
}
