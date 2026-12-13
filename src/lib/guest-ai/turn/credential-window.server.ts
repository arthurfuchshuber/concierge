/**
 * Fase 47 (trava de emergência falsa, GOVERNANCE Pilar 1.8): diz se a janela D9 de credenciais está ABERTA
 * para a conversa do turno. Fica fora do slot porque o slot não monta contexto (fronteira F2-A do data-boundary).
 * Não carrega credencial nenhuma (`credentials: "skip"`): só lê o resultado da política D9.
 * `true` = janela aberta e comprovada; `false` = fechada. Erro sobe para o chamador, que trata como não comprovada.
 */
import { buildGuestContext } from "@/lib/guest-ai/context/builder.server";
import type { GuestSurface } from "@/lib/guest-ai/types";

export async function isCredentialWindowOpen(req: {
  surface: GuestSurface;
  conversationId: string;
  messageId: string;
  expectedOwnerId?: string | null;
}): Promise<boolean> {
  const guest = await buildGuestContext(
    {
      surface: req.surface,
      conversationId: req.conversationId,
      messageId: req.messageId,
      expectedOwnerId: req.expectedOwnerId ?? null,
    },
    { credentials: "skip" },
  );
  return guest.access.policyResult.allowed === true;
}
