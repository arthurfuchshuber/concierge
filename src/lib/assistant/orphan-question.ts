import type { AssistantMessage } from "@/lib/assistant-types";

/**
 * PERGUNTA SEM RESPOSTA (14/12/2026).
 *
 * Com o app fechado, o Worker pode encerrar o turno depois da janela de segundo plano (~30 s): a pergunta fica
 * gravada e a resposta nunca chega. A tela espera `INTERRUPTED_AFTER_MS` contados do envio da pergunta; passou
 * disso sem resposta, ela é tratada como interrompida e ganha o botão "Continuar resposta".
 */
export const INTERRUPTED_AFTER_MS = 45_000;

export type OrphanState =
  | { kind: "none" }
  | { kind: "waiting"; msLeft: number }
  | { kind: "interrupted"; message: AssistantMessage };

/** Estado da última mensagem da conversa, para quem não está com um envio em andamento nesta tela. */
export function orphanState(
  last: AssistantMessage | undefined,
  now: number,
  askInFlight: boolean,
): OrphanState {
  if (askInFlight || !last || last.role !== "user") return { kind: "none" };
  // O servidor viu o turno dar sinal há pouco: ainda está respondendo, mesmo que já tenha passado o prazo acima.
  if (last.turnStatus === "running") return { kind: "waiting", msLeft: 5_000 };
  const sentAt = Date.parse(last.createdAt);
  if (!Number.isFinite(sentAt)) return { kind: "interrupted", message: last };
  const age = now - sentAt;
  if (age < INTERRUPTED_AFTER_MS) return { kind: "waiting", msLeft: INTERRUPTED_AFTER_MS - age };
  return { kind: "interrupted", message: last };
}
