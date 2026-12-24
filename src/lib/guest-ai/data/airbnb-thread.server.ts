/**
 * F2-B · B3.1/B3.2 — Identificação da thread do Airbnb na conversa e erro de leitura do contexto.
 *
 * A thread vem SEMPRE do turno validado (`guest_session_id = 'airbnb:<thread>'`), nunca de parâmetro.
 */
import type { ValidatedTurn } from "@/lib/guest-ai/types";

export class GuestAiReadError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "GuestAiReadError";
  }
}

/** Thread Channex da conversa Airbnb (sessão `airbnb:<thread>`), ou `null` fora do Airbnb. */
export function threadIdOf(turn: ValidatedTurn): string | null {
  if (turn.surface !== "airbnb") return null;
  const m = /^airbnb:([A-Za-z0-9-]{8,80})$/.exec(turn.guestSessionId);
  return m ? m[1]! : null;
}
