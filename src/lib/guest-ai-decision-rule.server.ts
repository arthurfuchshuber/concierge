// CONSOLIDAÇÃO DA DECISÃO HUMANA (02/12/2026) — núcleo do servidor, com dependências injetáveis (testável).
// "Pontual" não ensina nada (fica a trilha). "Regra da IA" vira aprendizado e, conforme o escopo, vale para: este
// imóvel, imóveis escolhidos da mesma conta, todos os da cidade (mesmo dono) ou a conta inteira (réplica pelo caminho
// oficial do aprendizado). Quem pode aprovar ativa na hora; os demais mandam para a fila de Aprendizados. Toda
// gravação de regra deixa `guest_ai_rule_promoted` em `audit_logs` (autor = a sessão).
// (Comentários de linha de propósito: bloco longo em `src/lib` entra na base do Assistente do Painel.)
import { DECISION_COLUMNS, type HumanDecisionRow } from "@/lib/guest-ai-decision";
import { writeAuditLog } from "@/lib/audit-log.server";
import { decisionRuleStatement, type RuleScope } from "@/lib/guest-ai-decision-rule";
import type { LearningCandidateInput } from "@/lib/guest-ai/learning/learning";

export type ConsolidateResponse = { ok: boolean; message: string };

export interface ConsolidateInput {
  decisionId: string;
  userId: string;
  choice: "once" | "rule";
  scope?: RuleScope;
  propertyIds?: string[];
}

export interface ConsolidateDeps {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any;
  requireChat: (conversationId: string) => Promise<unknown>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  canApprove: (admin: any, userId: string, ownerId: string | null) => Promise<boolean>;
  propose: (c: LearningCandidateInput) => Promise<{ ok: boolean; id?: string | null }>;
  /** Aprova o candidato na sessão do revisor (RPC oficial); `true` = aprovado. */
  review: (entryId: string) => Promise<boolean>;
  setScope: (i: { entryId: string; userId: string; scope: "city" | "account" }) => Promise<unknown>;
  /**
   * Reivindicação compartilhada no banco (`guest_ai_decision_consolidate`): `true` = é minha; `false` = outra pessoa
   * já tratou; `null` = trava indisponível (migration ausente) ⇒ segue sem ela. Ausente nos testes antigos ⇒ `null`.
   */
  claim?: (choice: "once" | "rule", scope: RuleScope | null) => Promise<boolean | null>;
  /** Libera a reivindicação quando a regra não pôde ser gravada. */
  release?: () => Promise<void>;
}

const RULE_DONE = { property: "neste imóvel", multiple: "nos imóveis escolhidos", city: "em todos da cidade", account: "em toda a conta" } as const;

/**
 * Trilha da consolidação (M7.5.10): grava pelo SERVICE ROLE (`admin`), depois que a ação já foi autorizada pela
 * sessão da pessoa. `audit_logs` não aceita INSERT da sessão (RLS só tem SELECT de admin) e o supabase-js devolve
 * `{ error }` sem lançar: com a sessão, a linha era recusada sempre, em silêncio. Melhor esforço: nunca derruba a ação.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function audit(admin: any, userId: string, decisionId: string, action: string, metadata: Record<string, unknown>) {
  await writeAuditLog("decisao-humana", { user_id: userId, action, table_name: "guest_ai_human_decision", record_id: decisionId, metadata }, admin);
}

export async function consolidateDecision(input: ConsolidateInput, deps: ConsolidateDeps): Promise<ConsolidateResponse> {
  const { db, userId } = { db: deps.db, userId: input.userId };
  const { data: row } = await db.from("guest_ai_human_decisions").select(DECISION_COLUMNS).eq("id", input.decisionId).maybeSingle();
  if (!row?.conversation_id) return { ok: false, message: "Decisão não encontrada." };
  const d = row as HumanDecisionRow;
  await deps.requireChat(String(d.conversation_id));

  const claim = deps.claim ? await deps.claim(input.choice, input.choice === "rule" ? (input.scope ?? "property") : null).catch(() => null) : null;
  if (claim === false) return { ok: false, message: "Esta decisão já foi tratada por outra pessoa da equipe." };
  const release = async () => {
    if (claim === true && deps.release) await deps.release().catch(() => undefined);
  };

  if (input.choice === "once") {
    await audit(deps.admin, userId, d.id, "decision_consolidated_once", { kind: d.kind });
    return { ok: true, message: "Mantido só para esta reserva." };
  }

  const statement = decisionRuleStatement({ ...d, options: Array.isArray(d.options) ? d.options : [] });
  if (!statement) {
    await release();
    return { ok: false, message: "Esta decisão não gera regra (a equipe assumiu a conversa)." };
  }
  const scope: RuleScope = input.scope ?? "property";

  const { data: origin } = await db.from("properties").select("id, owner_id, city").eq("id", d.property_id).maybeSingle();
  if (!origin?.owner_id) {
    await release();
    return { ok: false, message: "Imóvel não encontrado." };
  }
  const approve = await deps.canApprove(deps.admin, userId, origin.owner_id);

  // multiple: só imóveis da mesma conta; os demais escopos partem do imóvel de origem e replicam pelo caminho oficial
  let targets = [origin.id as string];
  if (scope === "multiple") {
    const { data: owned } = await db.from("properties").select("id").in("id", input.propertyIds ?? []).eq("owner_id", origin.owner_id);
    targets = [...new Set([origin.id as string, ...((owned ?? []) as Array<{ id: string }>).map((p) => p.id)])];
  }

  let learned = 0;
  let pending = false;
  for (const pid of targets) {
    const res = await deps.propose({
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
    if (!(await deps.review(res.id))) {
      pending = true;
      continue;
    }
    learned += 1;
    if ((scope === "city" || scope === "account") && pid === origin.id) {
      try {
        await deps.setScope({ entryId: res.id, userId, scope });
      } catch {
        pending = true;
      }
    }
  }
  await audit(deps.admin, userId, d.id, "guest_ai_rule_promoted", { kind: d.kind, scope, properties: targets.length, learned, pending });
  if (!learned && !pending) {
    await release();
    return { ok: false, message: "Não foi possível salvar a regra (já existe uma igual ou o texto foi recusado)." };
  }
  return { ok: true, message: learned ? `Regra da IA ativa (${RULE_DONE[scope]}).` : "Regra enviada para aprovação em Aprendizados." };
}
