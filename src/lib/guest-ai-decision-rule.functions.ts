import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import type { ScreenContext } from "@/lib/screen-routine";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// Consolidação da decisão humana (02/12/2026): "Pontual" não ensina nada; "Regra da IA" vira aprendizado do imóvel
// e, conforme o escopo, replica pelos imóveis (mesmo caminho de Instruir a IA e da tela de Aprendizados).
// Quem pode aprovar ativa na hora; os demais mandam para a fila de Aprendizados.

const Input = z.object({
  decisionId: z.string().uuid(),
  choice: z.enum(["once", "rule"]),
  scope: z.enum(["property", "multiple", "city", "account"]).optional(),
  propertyIds: z.array(z.string().uuid()).max(200).optional(),
});

export type { ConsolidateResponse } from "@/lib/guest-ai-decision-rule.server";
import type { ConsolidateResponse } from "@/lib/guest-ai-decision-rule.server";

export const parseConsolidateDecisionFn = (d: unknown) => Input.parse(d);
export const consolidateDecisionFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseConsolidateDecisionFn)
  .handler(async ({ data, context }) => runConsolidateDecisionFn(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (25/12/2026) chamar a MESMA rotina da tela. */
export const runConsolidateDecisionFn = createServerOnlyFn(async (data: ReturnType<typeof parseConsolidateDecisionFn>, context: ScreenContext): Promise<ConsolidateResponse> => {
    const { supabase, userId } = context;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = supabase as any;
    const { requireChatRespondForConversation } = await import("@/lib/handoff.functions");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const silent = await import("@/lib/guest-ai-learning/silent.server");
    const { proposeLearningCandidate } = await import("@/lib/guest-ai-learning.server");
    const { consolidateDecision } = await import("@/lib/guest-ai-decision-rule.server");
    return consolidateDecision(
      { ...data, userId },
      {
        db,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        admin: supabaseAdmin as any,
        requireChat: (conversationId) => requireChatRespondForConversation(supabase, userId, conversationId),
        canApprove: silent.canApprove,
        propose: (c) => proposeLearningCandidate(c),
        review: async (id) => {
          const { reviewLearningEntry } = await import("@/lib/guest-ai-learning/review-rpc.server");
          return reviewLearningEntry(context, { id, action: "approve", note: "Decisão da equipe salva como regra" }).then(() => true, () => false);
        },
        setScope: (i) => silent.setLearningScope(i),
        // reivindicação compartilhada (migration 20261202200000): o primeiro a tratar fecha o cartão para a equipe
        claim: async (choice, scope) => {
          const r = await supabaseAdmin.rpc("guest_ai_decision_consolidate" as never, { p_decision_id: data.decisionId, p_user: userId, p_choice: choice, p_scope: scope } as never);
          return r.error ? null : r.data === true;
        },
        release: async () => {
          await supabaseAdmin.rpc("guest_ai_decision_consolidation_release" as never, { p_decision_id: data.decisionId, p_user: userId } as never);
        },
      },
    );
  });
