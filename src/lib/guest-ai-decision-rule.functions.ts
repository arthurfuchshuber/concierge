import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { DECISION_COLUMNS, type HumanDecisionRow } from "@/lib/guest-ai-decision";
import { decisionRuleStatement } from "@/lib/guest-ai-decision-rule";

// Consolidação da decisão humana (02/12/2026): "Pontual" não ensina nada; "Regra da IA" vira aprendizado do imóvel
// e, conforme o escopo, replica pelos imóveis (mesmo caminho de Instruir a IA e da tela de Aprendizados).
// Quem pode aprovar ativa na hora; os demais mandam para a fila de Aprendizados.

const Input = z.object({
  decisionId: z.string().uuid(),
  choice: z.enum(["once", "rule"]),
  scope: z.enum(["property", "multiple", "city", "account"]).optional(),
  propertyIds: z.array(z.string().uuid()).max(200).optional(),
});

export type ConsolidateResponse = { ok: boolean; message: string };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function audit(db: any, userId: string, decisionId: string, action: string, metadata: Record<string, unknown>) {
  try {
    await db.from("audit_logs").insert({ user_id: userId, action, entity_type: "guest_ai_human_decision", entity_id: decisionId, metadata });
  } catch {
    /* auditoria nunca derruba a ação */
  }
}

export const consolidateDecisionFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => Input.parse(d))
  .handler(async ({ data, context }): Promise<ConsolidateResponse> => {
    const { supabase, userId } = context;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = supabase as any;
    const { data: row } = await db.from("guest_ai_human_decisions").select(DECISION_COLUMNS).eq("id", data.decisionId).maybeSingle();
    if (!row?.conversation_id) return { ok: false, message: "Decisão não encontrada." };
    const d = row as HumanDecisionRow;
    const { requireChatRespondForConversation } = await import("@/lib/handoff.functions");
    await requireChatRespondForConversation(supabase, userId, String(d.conversation_id));

    // Reivindicação atômica no banco: o primeiro a tratar fecha o cartão para TODA a equipe. Migration ausente: segue
    // sem a trava compartilhada (o cartão só não some para os outros).
    const adminDb = (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as {
      rpc: (fn: string, a: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;
    };
    const claim = await adminDb.rpc("guest_ai_decision_consolidate", {
      p_decision_id: d.id,
      p_user: userId,
      p_choice: data.choice,
      p_scope: data.choice === "rule" ? (data.scope ?? "property") : null,
    });
    if (!claim.error && claim.data === false) return { ok: false, message: "Esta decisão já foi tratada por outra pessoa da equipe." };
    const release = async () => {
      if (!claim.error) await adminDb.rpc("guest_ai_decision_consolidation_release", { p_decision_id: d.id, p_user: userId });
    };

    if (data.choice === "once") {
      await audit(db, userId, d.id, "decision_consolidated_once", {});
      return { ok: true, message: "Mantido só para esta reserva." };
    }

    const statement = decisionRuleStatement({ ...d, options: Array.isArray(d.options) ? d.options : [] });
    if (!statement) {
      await release();
      return { ok: false, message: "Esta decisão não gera regra (a equipe assumiu a conversa)." };
    }
    const scope = data.scope ?? "property";

    const { data: origin } = await db.from("properties").select("id, owner_id, city").eq("id", d.property_id).maybeSingle();
    if (!origin?.owner_id) {
      await release();
      return { ok: false, message: "Imóvel não encontrado." };
    }

    const { createClient } = await import("@/integrations/supabase/client.server").then((m) => ({ createClient: () => m.supabaseAdmin }));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const admin = createClient() as any;
    const { canApprove } = await import("@/lib/guest-ai-learning/silent.server");
    const approve = await canApprove(admin, userId, origin.owner_id);
    const { proposeLearningCandidate } = await import("@/lib/guest-ai-learning.server");

    // multiple: só imóveis da mesma conta; os demais escopos partem do imóvel de origem e replicam pelo caminho oficial
    let targets = [origin.id as string];
    if (scope === "multiple") {
      const { data: owned } = await db.from("properties").select("id").in("id", data.propertyIds ?? []).eq("owner_id", origin.owner_id);
      targets = [...new Set([origin.id as string, ...((owned ?? []) as Array<{ id: string }>).map((p) => p.id)])];
    }

    let learned = 0;
    let pending = false;
    for (const pid of targets) {
      const res = await proposeLearningCandidate({
        propertyId: pid,
        category: "regras_da_casa",
        statement,
        evidence: { source: "team_instruction", propertyId: pid, refs: [`decision:${d.id}`, `by:${userId}`], closed: true },
      });
      if (!res.ok || !res.id) continue;
      if (!approve) {
        pending = true;
        continue;
      }
      const { error } = await supabase.rpc("guest_ai_learning_review", { p_id: res.id, p_action: "approve", p_note: "Decisão da equipe salva como regra" });
      if (error) pending = true;
      else {
        learned += 1;
        if ((scope === "city" || scope === "account") && pid === origin.id) {
          const { setLearningScope } = await import("@/lib/guest-ai-learning/silent.server");
          try {
            await setLearningScope({ entryId: res.id, userId, scope: scope === "city" ? "city" : "account" });
          } catch {
            pending = true;
          }
        }
      }
    }
    await audit(db, userId, d.id, "decision_saved_as_rule", { scope, properties: targets.length, learned, pending });
    if (!learned && !pending) await release();
    if (!learned && !pending) return { ok: false, message: "Não foi possível salvar a regra (já existe uma igual ou o texto foi recusado)." };
    return {
      ok: true,
      message: learned ? `Regra da IA ativa (${RULE_DONE[scope]}).` : "Regra enviada para aprovação em Aprendizados.",
    };
  });

const RULE_DONE = { property: "neste imóvel", multiple: "nos imóveis escolhidos", city: "em todos da cidade", account: "em toda a conta" } as const;
