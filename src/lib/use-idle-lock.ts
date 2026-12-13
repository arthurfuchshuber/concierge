import { useCallback, useEffect, useRef, useState } from "react";

// BLOQUEIO POR INATIVIDADE DO PAINEL (Fase 48, 13/12/2026).
// 20 min sem toque, tecla, clique ou rolagem ⇒ a tela fica bloqueada (a página continua montada por trás, então
// formulários e rascunhos não se perdem); 2 h sem toque ⇒ a sessão é encerrada. A última atividade é
// compartilhada entre abas (localStorage) e o bloqueio sobrevive a recarregar a página, para que um F5 não
// destranque a tela abandonada.

export const IDLE_LOCK_MS = 20 * 60 * 1000;
export const IDLE_SIGNOUT_MS = 2 * 60 * 60 * 1000;
export const IDLE_ACTIVITY_EVENTS = ["mousedown", "keydown", "touchstart", "scroll"] as const;
export const IDLE_LAST_ACTIVITY_KEY = "concierge:idle:last-activity";
export const IDLE_LOCKED_KEY = "concierge:idle:locked";
/** Gravação da última atividade no localStorage no máximo a cada 15 s (eventos de rolagem são muitos). */
const PERSIST_EVERY_MS = 15_000;

function readNumber(key: string): number | null {
  try {
    const v = Number(window.localStorage.getItem(key));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    /* silent — browser storage may be restricted */
    return null;
  }
}
function write(key: string, value: string | null) {
  try {
    if (value == null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    /* silent — browser storage may be restricted */
  }
}

export type IdleLockOptions = {
  /** Liga o monitoramento (só nas rotas do painel). */
  enabled?: boolean;
  lockAfterMs?: number;
  signOutAfterMs?: number;
  /** Chamado UMA vez ao passar do tempo máximo (o chamador faz `supabase.auth.signOut()`). */
  onSignOut?: () => void | Promise<void>;
  /** Intervalo da conferência (o relógio de fundo do navegador pode atrasar; a volta à aba confere na hora). */
  checkEveryMs?: number;
};

export function useIdleLock({
  enabled = true,
  lockAfterMs = IDLE_LOCK_MS,
  signOutAfterMs = IDLE_SIGNOUT_MS,
  onSignOut,
  checkEveryMs = 15_000,
}: IdleLockOptions = {}) {
  const [isLocked, setLocked] = useState<boolean>(() => {
    if (typeof window === "undefined" || !enabled) return false;
    return readNumber(IDLE_LOCKED_KEY) != null;
  });
  const lastRef = useRef<number>(Date.now());
  const lockedRef = useRef(isLocked);
  const persistedRef = useRef(0);
  const signedOutRef = useRef(false);
  const onSignOutRef = useRef(onSignOut);
  onSignOutRef.current = onSignOut;

  const evaluate = useCallback(() => {
    if (!enabled || signedOutRef.current) return;
    const shared = readNumber(IDLE_LAST_ACTIVITY_KEY);
    // Outra aba ativa conta como atividade (exceto com a tela já bloqueada aqui).
    if (!lockedRef.current && shared && shared > lastRef.current) lastRef.current = shared;
    const idle = Date.now() - lastRef.current;
    if (idle >= signOutAfterMs) {
      signedOutRef.current = true;
      write(IDLE_LOCKED_KEY, null);
      write(IDLE_LAST_ACTIVITY_KEY, null);
      void onSignOutRef.current?.();
      return;
    }
    if (idle >= lockAfterMs && !lockedRef.current) {
      lockedRef.current = true;
      write(IDLE_LOCKED_KEY, String(Date.now()));
      setLocked(true);
    }
  }, [enabled, lockAfterMs, signOutAfterMs]);

  useEffect(() => {
    if (!enabled) return;
    const onActivity = () => {
      // Com a tela bloqueada, tocar no fundo não destrava nem adia a saída automática.
      if (lockedRef.current) return;
      const now = Date.now();
      lastRef.current = now;
      if (now - persistedRef.current >= PERSIST_EVERY_MS) {
        persistedRef.current = now;
        write(IDLE_LAST_ACTIVITY_KEY, String(now));
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") evaluate();
    };
    for (const ev of IDLE_ACTIVITY_EVENTS) window.addEventListener(ev, onActivity, { passive: true, capture: true });
    document.addEventListener("visibilitychange", onVisible);
    const tick = window.setInterval(evaluate, checkEveryMs);
    return () => {
      for (const ev of IDLE_ACTIVITY_EVENTS) window.removeEventListener(ev, onActivity, { capture: true });
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(tick);
    };
  }, [enabled, evaluate, checkEveryMs]);

  /** Depois da senha confirmada: libera a tela e recomeça a contagem. */
  const unlock = useCallback(() => {
    const now = Date.now();
    lastRef.current = now;
    persistedRef.current = now;
    lockedRef.current = false;
    write(IDLE_LOCKED_KEY, null);
    write(IDLE_LAST_ACTIVITY_KEY, String(now));
    setLocked(false);
  }, []);

  /** Ao sair da conta: limpa o estado guardado para a próxima entrada começar destravada. */
  const reset = useCallback(() => {
    signedOutRef.current = true;
    lockedRef.current = false;
    write(IDLE_LOCKED_KEY, null);
    write(IDLE_LAST_ACTIVITY_KEY, null);
    setLocked(false);
  }, []);

  return { isLocked, unlock, reset };
}
