import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import type { ScreenContext } from "@/lib/screen-routine";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { OpenCaseItem } from "@/lib/guest-ai-incidents/closure.server";

/**
 * CHAMADOS DA CONVERSA (M7.5.17, etapa A) — só o servidor: nenhuma tela as chama ainda (o botão está
 * no board de mockups); a API do ConciergeIA já usa. Ver exige enxergar a conversa (RLS da sessão);
 * concluir exige `chat_respond`, como responder ao hóspede.
 */

export const parseListOpenCasesFn = (d: unknown) =>
  z.object({ conversationId: z.string().uuid() }).parse(d);
export const listOpenCasesFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseListOpenCasesFn)
  .handler(async ({ data, context }) => runListOpenCasesFn(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA chamar a MESMA rotina da tela. */
// prettier-ignore
export const runListOpenCasesFn = createServerOnlyFn(async (data: ReturnType<typeof parseListOpenCasesFn>, context: ScreenContext): Promise<OpenCaseItem[]> => {
    const { data: conv } = await context.supabase
      .from("property_chat_conversations")
      .select("id")
      .eq("id", data.conversationId)
      .maybeSingle();
    if (!conv) return [];
    const { getGuestAiDb } = await import("@/lib/guest-ai/data/client.server");
    const { listOpenCases } = await import("@/lib/guest-ai-incidents/closure.server");
    const items = await listOpenCases(await getGuestAiDb(), data.conversationId);
    if (!items) throw new Error("Não foi possível carregar os chamados desta conversa. Tente novamente.");
    return items;
});

export const parseConcludeCaseFn = (d: unknown) =>
  z
    .object({
      conversationId: z.string().uuid(),
      kind: z.enum(["incident", "decision", "problem"]),
      caseId: z.string().uuid(),
    })
    .parse(d);
export const concludeCaseFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseConcludeCaseFn)
  .handler(async ({ data, context }) => runConcludeCaseFn(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA chamar a MESMA rotina da tela. */
// prettier-ignore
export const runConcludeCaseFn = createServerOnlyFn(async (data: ReturnType<typeof parseConcludeCaseFn>, context: ScreenContext): Promise<{ already: boolean }> => {
    const { requireChatRespondForConversation } = await import("@/lib/handoff.functions");
    await requireChatRespondForConversation(context.supabase, context.userId, data.conversationId);
    const { getGuestAiDb } = await import("@/lib/guest-ai/data/client.server");
    const { concludeCase } = await import("@/lib/guest-ai-incidents/closure.server");
    const r = await concludeCase(
      {
        conversationId: data.conversationId,
        kind: data.kind,
        id: data.caseId,
        userId: context.userId,
      },
      { db: await getGuestAiDb() },
    );
    if (r === "failed") throw new Error("Não foi possível concluir o chamado. Tente novamente.");
    return { already: r === "already" };
});

export const parseDeclineClosureFn = (d: unknown) =>
  z
    .object({
      conversationId: z.string().uuid(),
      caseId: z.string().uuid(),
      proposalId: z.string().uuid(),
    })
    .parse(d);
export const declineClosureFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseDeclineClosureFn)
  .handler(async ({ data, context }) => runDeclineClosureFn(data, context));

/** "Ainda não" à proposta da IA: o chamado segue aberto. `stale` = a proposta já não vale (fala nova, chamado concluído). */
// prettier-ignore
export const runDeclineClosureFn = createServerOnlyFn(async (data: ReturnType<typeof parseDeclineClosureFn>, context: ScreenContext): Promise<{ stale: boolean }> => {
    const { requireChatRespondForConversation } = await import("@/lib/handoff.functions");
    await requireChatRespondForConversation(context.supabase, context.userId, data.conversationId);
    const { getGuestAiDb } = await import("@/lib/guest-ai/data/client.server");
    const { declineProposal } = await import("@/lib/guest-ai-incidents/closure-proposal.server");
    const r = await declineProposal(
      { conversationId: data.conversationId, incidentId: data.caseId, proposalId: data.proposalId, userId: context.userId },
      { db: await getGuestAiDb() },
    );
    if (r === "failed") throw new Error("Não foi possível registrar a resposta. Tente novamente.");
    return { stale: r === "stale" };
});
