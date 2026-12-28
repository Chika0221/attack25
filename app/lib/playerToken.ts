// 参加者本人を示す秘密のトークン。
// sessionStorage はタブごとの本人、localStorage はタブを閉じた後に戻るための控え。
const KEY = "attack25_player_token";

function access<T>(run: () => T): T | null {
  try {
    return run();
  } catch {
    return null; // ストレージが使えない環境では、再読み込み時の復帰だけを諦める
  }
}

export function createToken(): string {
  // randomUUID は http の LAN 運用では使えない
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** own は、このタブで参加したトークンかどうか */
export function loadToken(): { token: string; own: boolean } | null {
  const mine = access(() => sessionStorage.getItem(KEY));
  if (mine) return { token: mine, own: true };
  const saved = access(() => localStorage.getItem(KEY));
  return saved ? { token: saved, own: false } : null;
}

export function saveToken(token: string) {
  access(() => sessionStorage.setItem(KEY, token));
  access(() => localStorage.setItem(KEY, token));
}

/** このタブだけ忘れる（席は別の画面に引き継がれている） */
export function forgetTabToken() {
  access(() => sessionStorage.removeItem(KEY));
}

export function clearToken(token: string) {
  forgetTabToken();
  access(() => {
    if (localStorage.getItem(KEY) === token) localStorage.removeItem(KEY);
  });
}
