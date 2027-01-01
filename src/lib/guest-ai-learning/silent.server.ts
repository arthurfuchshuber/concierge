/**
 * AUTO-APRENDIZADO SILENCIOSO · governança por exceção (10/11/2026) — servidor.
 *
 * - `learnFromTeamMessage`: depois que um atendente envia uma mensagem ao hóspede, varre o Documento Vivo do imóvel
 *   (reparo retroativo), grava no Dossiê o que tem campo próprio (02/12/2026, `dossier.server.ts`) e extrai fatos duradouros
 *   (Gemini Flash, ≤ US$ 0,005), propõe pela RPC de sempre e APROVA NA HORA em nome do atendente (governança por
 *   exceção, 10/11/2026: 100% automático, sem fila nem aprovação manual; quem discorda clica em Desfazer).
 *   Escopo cidade/conta ⇒ réplica aprovada nos imóveis do MESMO dono. Fato de estadia ⇒ não vira regra.
 * - `closeLearningForDeletedMessage`: mensagem da equipe apagada ⇒ os aprendizados que ela gerou (e as réplicas)
 *   saem do Documento Vivo na hora (aprovado ⇒ revogado; pendente ⇒ recusado).
 * - `setLearningScope` / `undoLearning`: ajustar escopo e desfazer (1 clique), com a mesma checagem de permissão.
 *
 * A gravação da decisão espelha a RPC `guest_ai_learning_review` (status, autor, instante, nota e evento no
 * histórico), feita pelo cliente de serviço porque a RPC exige a sessão do revisor e este caminho roda em
 * segundo plano. FAIL-CLOSED: só roda com `GUEST_AI_LEARNING_EXTRACTOR=on`. Nunca lança. Logs só com códigos.
 */
import { generateGuestLlm } from "@/lib/guest-ai/llm/gateway.server";
import type { LlmProvider } from "@/lib/guest-ai/llm/providers/types";
import { GUEST_AI_RESERVE_MODEL } from "@/lib/guest-ai/orchestrator/contracts";
import { proposeLearningCandidate, type ProposeResult } from "@/lib/guest-ai-learning.server";
import { fetchStoredTextGuard } from "@/lib/guest-ai/data/credentials.server";
import type { GuestAiDb } from "@/lib/guest-ai/data/client.server";
import type { LearningCandidateInput } from "@/lib/guest-ai/learning/learning";
import {
  buildTeamLearningPrompt,
  parseTeamLearningOutput,
  TEAM_LEARNING_MAX_LIVING,
  TEAM_LEARNING_MAX_OUTPUT_TOKENS,
  type TeamContextMessage,
} from "./team-learning";
import { planQualification, type LearningScope, type PropertyRef } from "./qualify";

export const SUPERSEDED_NOTE = "Deixou de valer: a equipe informou que mudou";
export const AUTO_APPROVED_NOTE = "Aprendido automaticamente da mensagem da equipe";
export const SOURCE_DELETED_NOTE = "Mensagem de origem apagada";
export const UNDO_NOTE = "Desfeito pela equipe";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Admin = { from(table: string): any; rpc(fn: string, args: Record<string, unknown>): any };

export interface SilentDeps {
  env?: Record<string, string | undefined>;
  admin?: Admin;
  provider?: LlmProvider;
  propose?: (c: LearningCandidateInput) => Promise<ProposeResult>;
  now?: () => Date;
  log?: (e: Record<string, unknown>) => void;
}

const enabled = (env: Record<string, string | undefined>) => env["GUEST_AI_LEARNING_EXTRACTOR"] === "on";
const getAdmin = async (d: SilentDeps): Promise<Admin> =>
  d.admin ?? ((await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as Admin);

/** Mesma regra da RPC de revisão: dono da conta, admin do SaaS ou membro com `ai_train`. */
export async function canApprove(admin: Admin, userId: string, ownerId: string | null): Promise<boolean> {
  if (!userId || !ownerId) return false;
  if (userId === ownerId) return true;
  try {
    const { data: isAdmin } = await admin.rpc("has_role", { _user_id: userId, _role: "admin" });
    if (isAdmin === true) return true;
    const { data: perm } = await admin.rpc("has_member_permission", { _user_id: userId, _owner_id: ownerId, _permission: "ai_train" });
    return perm === true;
  } catch {
    return false;
  }
}

/** Grava a decisão como a RPC faria (só a partir do status esperado; corrida ⇒ nada muda). */
export async function decideAs(
  admin: Admin,
  entryId: string,
  from: "pending" | "approved",
  to: "approved" | "rejected" | "revoked",
  userId: string,
  note: string,
  now: Date,
): Promise<boolean> {
  const at = now.toISOString();
  const { data, error } = await admin
    .from("guest_ai_learning_entries")
    .update({ status: to, decided_by: userId, decided_at: at, decision_note: note.slice(0, 300) })
    .eq("id", entryId)
    .eq("status", from)
    .select("id");
  if (error || !Array.isArray(data) || data.length === 0) return false;
  const ev = await admin.from("guest_ai_learning_events").insert({ entry_id: entryId, status: to, actor: userId, note: note.slice(0, 300) });
  // a decisão (autor, instante e nota) já está na própria linha; a falha do histórico não pode sumir em silêncio
  if (ev?.error) console.error("[guest-ai-learning] evento de decisão não gravado", JSON.stringify({ entryId, status: to }));
  return true;
}

/** Fecha uma entrada no estado em que estiver: aprovada ⇒ revogada; pendente ⇒ recusada. */
async function closeEntry(admin: Admin, e: { id: string; status: string }, userId: string, note: string, now: Date) {
  if (e.status === "approved") return decideAs(admin, e.id, "approved", "revoked", userId, note, now);
  if (e.status === "pending") return decideAs(admin, e.id, "pending", "rejected", userId, note, now);
  return false;
}

type LiveEntry = { id: string; status: string };
/** Cópias ainda vivas (aprovadas ou pendentes) de uma entrada. Falha de leitura é erro, nunca "sem cópias". */
async function liveReplicas(admin: Admin, entryId: string): Promise<LiveEntry[]> {
  const { data, error } = await admin
    .from("guest_ai_learning_entries")
    .select("id, status")
    .contains("evidence_refs", [`replica:${entryId}`])
    .in("status", ["pending", "approved"]);
  if (error || !Array.isArray(data)) throw new Error("replica_read_failed");
  return data as LiveEntry[];
}

/** Fecha as cópias vivas e confere no banco que nenhuma sobrou; sobrou ⇒ erro. */
async function closeReplicas(admin: Admin, entryId: string, userId: string, note: string, now: Date): Promise<number> {
  let n = 0;
  for (const x of await liveReplicas(admin, entryId)) if (await closeEntry(admin, x, userId, note, now)) n += 1;
  if ((await liveReplicas(admin, entryId)).length) throw new Error("replica_close_failed");
  return n;
}

/**
 * Fecha uma entrada e as cópias dela (M7.5.21). As cópias saem ANTES: se alguma falhar, a original continua ativa e
 * visível em Aprendizados, com erro, e basta repetir. Depois da original vem uma 2ª varredura: pega a cópia criada por
 * uma ampliação simultânea. A cópia criada depois dela é fechada pela própria ampliação, que relê a original no fim
 * (`dropOrphanReplicas`). Assim, em qualquer ordem, não sobra cópia ativa sem a original.
 */
async function closeWithReplicas(admin: Admin, e: LiveEntry, userId: string, note: string, now: Date): Promise<number> {
  let n = await closeReplicas(admin, e.id, userId, note, now);
  if (await closeEntry(admin, e, userId, note, now)) n += 1;
  return n + (await closeReplicas(admin, e.id, userId, note, now));
}

/** A original pode ter sido desfeita enquanto as cópias eram criadas: sem original aprovada, nenhuma cópia fica. Falha de leitura é erro, nunca "desfeita". */
async function dropOrphanReplicas(admin: Admin, entryId: string, userId: string, now: Date): Promise<boolean> {
  const { data, error } = await admin.from("guest_ai_learning_entries").select("id, status").eq("id", entryId).maybeSingle();
  if (error) throw new Error("replica_read_failed");
  if (data?.status === "approved") return false;
  await closeReplicas(admin, entryId, userId, UNDO_NOTE, now);
  return true;
}

const propRef = (p: Record<string, unknown>): PropertyRef => ({
  id: String(p["id"]),
  ownerId: (p["owner_id"] as string | null) ?? null,
  city: (p["city"] as string | null) ?? null,
  archived: !!p["archived_at"],
});

/** Réplicas de uma entrada nos imóveis do escopo (mesmo dono). Devolve quantas ficaram aprovadas. */
async function replicate(
  admin: Admin,
  entry: { id: string; property_id: string; category: string; statement: string; source: string },
  scope: LearningScope,
  userId: string,
  approve: boolean,
  deps: SilentDeps,
): Promise<number> {
  if (scope === "property") return 0;
  const { data: origin } = await admin.from("properties").select("id, owner_id, city, archived_at").eq("id", entry.property_id).maybeSingle();
  if (!origin?.owner_id) return 0;
  const { data: rows } = await admin.from("properties").select("id, owner_id, city, archived_at").eq("owner_id", origin.owner_id).limit(500);
  const plan = planQualification({ scope, origin: propRef(origin) }, ((rows ?? []) as Array<Record<string, unknown>>).map(propRef));
  const propose = deps.propose ?? ((c: LearningCandidateInput) => proposeLearningCandidate(c, { db: admin }));
  let n = 0;
  for (const pid of plan.replicateTo) {
    const r = await propose({
      propertyId: pid,
      category: entry.category,
      statement: entry.statement,
      evidence: { source: entry.source as LearningCandidateInput["evidence"]["source"], propertyId: pid, refs: [`replica:${entry.id}`], closed: true },
    });
    if (r.ok && r.id && approve && (await decideAs(admin, r.id, "pending", "approved", userId, `Replicado de ${entry.id}`, (deps.now ?? (() => new Date()))()))) n += 1;
  }
  return n;
}

export interface TeamLearningResult {
  status: "off" | "skipped" | "failed" | "done";
  reason: string | null;
  /** Campos do Dossiê preenchidos ou substituídos pela mensagem (02/12/2026). */
  dossier: number;
  /** Entradas do Documento Vivo revogadas pelo reparo retroativo (valor cadastral). */
  repaired: number;
  approved: number;
  pending: number;
  replicated: number;
  ephemeral: number;
  refused: number;
  costUsd: number;
}

export interface TeamMessageInput {
  conversationId: string;
  /** Autor no ConciergeIA (painel). Mensagem do anfitrião vinda do canal (Airbnb) não tem: vale o dono do imóvel. */
  userId: string | null;
  content: string;
  /** Linha da mensagem, quando o chamador a conhece (id ou id externo do canal); senão, busca por conteúdo. */
  messageId?: string | null;
  externalId?: string | null;
  channel?: string | null;
}

/**
 * Após uma mensagem da equipe ao hóspede (não nota interna), em QUALQUER canal: painel (guia e Airbnb), anfitrião
 * escrevendo direto no app do Airbnb (via Channex) e, quando o envio voltar, WhatsApp. Nunca lança.
 */
export async function learnFromTeamMessage(input: TeamMessageInput, deps: SilentDeps = {}): Promise<TeamLearningResult> {
  const res: TeamLearningResult = { status: "done", reason: null, dossier: 0, repaired: 0, approved: 0, pending: 0, replicated: 0, ephemeral: 0, refused: 0, costUsd: 0 };
  const log = deps.log ?? ((e) => console.info("[guest-ai-learning:team]", JSON.stringify(e)));
  const end = (status: TeamLearningResult["status"], reason: string | null) => {
    res.status = status;
    res.reason = reason;
    log({ conv: input.conversationId, channel: input.channel ?? null, status, reason, dossier: res.dossier, repaired: res.repaired, approved: res.approved, pending: res.pending, replicated: res.replicated, ephemeral: res.ephemeral, refused: res.refused, costUsd: res.costUsd });
    return res;
  };
  try {
    if (!enabled(deps.env ?? process.env)) return { ...res, status: "off" };
    const admin = await getAdmin(deps);
    const { data: conv } = await admin.from("property_chat_conversations").select("id, property_id, guest_name").eq("id", input.conversationId).maybeSingle();
    if (!conv?.property_id) return end("skipped", "no_property");
    const propertyId = String(conv.property_id);
    const { data: prop } = await admin.from("properties").select("id, owner_id").eq("id", propertyId).maybeSingle();
    if (!prop) return end("skipped", "no_property");
    // autor: quem escreveu no painel; mensagem do anfitrião pelo canal ⇒ o dono do imóvel
    const actor = input.userId ?? ((prop.owner_id as string | null) ?? null);
    if (!actor) return end("skipped", "no_actor");

    // a mensagem que acabou de ser gravada (evidência) e a conversa recente (contexto)
    const { data: rows } = await admin
      .from("property_chat_messages")
      .select("id, role, sender_type, sender_user_id, content, is_internal_note, external_id, created_at")
      .eq("conversation_id", input.conversationId)
      .order("created_at", { ascending: false })
      .limit(12);
    const list = ((rows ?? []) as Array<Record<string, unknown>>).filter((r) => !r["is_internal_note"]);
    const mine =
      (input.messageId && list.find((r) => r["id"] === input.messageId)) ||
      (input.externalId && list.find((r) => r["external_id"] === input.externalId)) ||
      list.find((r) => r["sender_type"] === "human" && (input.userId == null || r["sender_user_id"] === input.userId) && r["content"] === input.content);
    if (!mine || mine["sender_type"] !== "human") return end("skipped", "message_not_found");
    const context: TeamContextMessage[] = list
      .filter((r) => r !== mine && typeof r["content"] === "string")
      .reverse()
      .map((r) => ({
        speaker: r["sender_type"] === "guest" ? "guest" : r["sender_type"] === "human" ? "team" : "ai",
        text: String(r["content"]),
      }));

    // CATÁLOGO DINÂMICO do Dossiê + Documento Vivo atual (reparo semântico na mesma leitura)
    const { loadDossierCatalog, applyDossierUpdates, retireLivingDuplicates } = await import("./dossier.server");
    const catalog = await loadDossierCatalog(admin, propertyId);
    const { data: livingRows } = await admin
      .from("guest_ai_learning_entries")
      .select("id, statement")
      .eq("property_id", propertyId)
      .eq("status", "approved")
      .order("decided_at", { ascending: false })
      .limit(TEAM_LEARNING_MAX_LIVING);
    const living = ((livingRows ?? []) as Array<{ id: string; statement: string }>).filter((e) => e && typeof e.statement === "string");
    // A mensagem da equipe vai inteira ao modelo: decisão do titular de 02/12/2026 (Dossiê dinâmico, Pilares 1.4 e 8).
    // A conversa anterior só vai conferida com o cadastro (M7.5.61); sem a conferência, vai a mensagem sozinha: o Dossiê
    // continua sendo preenchido e nenhum fato é gravado.
    const guard = await fetchStoredTextGuard(propertyId, { db: admin as unknown as GuestAiDb });
    const cleaned = guard?.clean(context);
    const prompt = buildTeamLearningPrompt(input.content, cleaned ? context.map((m, i) => ({ ...m, text: cleaned[i]! })) : [], { catalog, living });
    if (!prompt) return end("skipped", "too_short");

    // Sem teto próprio por chamada (decisão do titular, 02/12/2026): o custo vai ao livro e ao orçamento diário do
    // anúncio (origem `learning.team_message`, domínio guest_ai); recusa do orçamento ⇒ nada vai à rede.
    const llm = await generateGuestLlm(
      {
        purpose: "evaluation",
        model: GUEST_AI_RESERVE_MODEL,
        messages: prompt.messages,
        maxOutputTokens: TEAM_LEARNING_MAX_OUTPUT_TOKENS,
        reasoningEffort: "low",
        responseFormat: "json",
        traceId: `gt-${input.conversationId}`.slice(0, 80),
        cost: { origin: "learning.team_message", conversationId: input.conversationId, messageId: String(mine["id"]) },
      },
      { provider: deps.provider },
    );
    res.costUsd = llm.telemetry.costUsd;
    if (!llm.ok) return end("failed", `llm_${llm.error.code}`);
    const parsed = parseTeamLearningOutput(llm.json, catalog, prompt.livingAliases);
    res.ephemeral = parsed.ephemeral;
    res.refused = parsed.dropped;
    // DOSSIÊ SOBERANO: dado cadastral vai ao Dossiê e o fluxo desse fato termina aqui (nunca ao Documento Vivo)
    if (parsed.dossier.length || parsed.newFields.length) {
      const d = await applyDossierUpdates(admin, {
        propertyId,
        conversationId: input.conversationId,
        messageId: String(mine["id"]),
        userId: actor,
        updates: parsed.dossier,
        newFields: parsed.newFields,
        catalog,
        channel: input.channel ?? null,
      });
      res.dossier = d.changes.length;
      if (d.error) res.reason = `dossier_${d.error}`;
    }
    // REPARO RETROATIVO semântico (regra permanente do projeto): duplicata cadastral sai do Documento Vivo
    if (parsed.livingDuplicates.length) {
      res.repaired = (await retireLivingDuplicates(admin, { propertyId, userId: actor, duplicates: parsed.livingDuplicates, now: deps.now?.() })).revoked;
    }
    // M7.5.125: o que a mensagem mostra que deixou de valer sai de uso sozinho (a linha e a evidência ficam; dá para reaprovar)
    if (parsed.superseded.length === 0 && parsed.facts.length === 0) return end("done", res.reason);
    // só quem pode treinar a IA (titular ou membro com ai_train) aprova ou revoga em seu nome
    let canTrain = actor === String(prop.owner_id ?? "");
    if (!canTrain && prop.owner_id) {
      const { data: ok } = await admin.rpc("has_member_permission", { _user_id: actor, _owner_id: String(prop.owner_id), _permission: "ai_train" });
      canTrain = ok === true;
    }
    if (canTrain) {
      for (const id of parsed.superseded) {
        if (await decideAs(admin, id, "approved", "revoked", actor, SUPERSEDED_NOTE, (deps.now ?? (() => new Date()))())) res.repaired += 1;
      }
    }
    if (parsed.facts.length === 0) return end("done", res.reason);

    const propose = deps.propose ?? ((c: LearningCandidateInput) => proposeLearningCandidate(c, { db: admin }));
    const now = (deps.now ?? (() => new Date()))();
    // sem a permissão o fato fica pendente para revisão de quem tem
    for (const f of parsed.facts) {
      // o imóvel vem da conversa (banco), nunca do modelo; evidência = a mensagem da equipe
      const r = await propose({
        propertyId,
        category: f.category,
        statement: f.statement,
        evidence: { source: "incident_resolved", propertyId, refs: [String(mine["id"])], closed: true, ...(conv.guest_name ? { guestNames: [String(conv.guest_name)] } : {}) },
      });
      if (!r.ok) {
        res.refused += 1;
        continue;
      }
      if (!r.id) continue; // duplicata (já existe pendente/aprovado igual)
      if (canTrain && (await decideAs(admin, r.id, "pending", "approved", actor, AUTO_APPROVED_NOTE, now))) {
        res.approved += 1;
        let replicated = await replicate(
          admin,
          { id: r.id, property_id: propertyId, category: f.category, statement: f.statement, source: "incident_resolved" },
          f.scope,
          actor,
          true,
          deps,
        );
        // mensagem apagada ou Desfazer enquanto as cópias eram criadas ⇒ nenhuma cópia fica
        if (f.scope !== "property") {
          try {
            if (await dropOrphanReplicas(admin, r.id, actor, now)) replicated = 0;
          } catch {
            console.error("[guest-ai-learning] conferência das cópias não concluída", JSON.stringify({ entryId: r.id }));
          }
        }
        res.replicated += replicated;
      } else res.pending += 1;
    }
    return end("done", res.reason);
  } catch {
    return end("failed", "internal_error");
  }
}

/** Entradas vivas geradas por uma mensagem (as cópias saem junto, em `closeWithReplicas`). */
async function entriesFromMessage(admin: Admin, messageId: string): Promise<LiveEntry[]> {
  const { data: own } = await admin
    .from("guest_ai_learning_entries")
    .select("id, status")
    .contains("evidence_refs", [messageId])
    .in("status", ["pending", "approved"]);
  return ((own ?? []) as LiveEntry[]).filter((e) => e && e.id);
}

/** Mensagem da EQUIPE apagada ⇒ o que ela ensinou sai do Documento Vivo na hora. Nunca lança. */
export async function closeLearningForDeletedMessage(
  input: { messageId: string; userId: string },
  deps: SilentDeps = {},
): Promise<number> {
  try {
    const admin = await getAdmin(deps);
    const now = (deps.now ?? (() => new Date()))();
    let n = 0;
    for (const e of await entriesFromMessage(admin, input.messageId)) {
      try {
        n += await closeWithReplicas(admin, e, input.userId, SOURCE_DELETED_NOTE, now);
      } catch {
        console.error("[guest-ai-learning] aprendizado de mensagem apagada não foi fechado por completo", JSON.stringify({ entryId: e.id }));
      }
    }
    return n;
  } catch {
    return 0;
  }
}

/** Desfazer (1 clique): a entrada e as réplicas dela saem do Documento Vivo. Exige poder aprovar. */
export async function undoLearning(input: { entryId: string; userId: string }, deps: SilentDeps = {}): Promise<number> {
  const admin = await getAdmin(deps);
  const { data: e } = await admin.from("guest_ai_learning_entries").select("id, status, owner_id").eq("id", input.entryId).maybeSingle();
  if (!e) throw new Error("not_found");
  if (!(await canApprove(admin, input.userId, e.owner_id ?? null))) throw new Error("not_authorized");
  return closeWithReplicas(admin, e as LiveEntry, input.userId, UNDO_NOTE, (deps.now ?? (() => new Date()))());
}

/**
 * Decisão da tela de Aprendizados. Aprovar e recusar usam a RPC de revisão. Desfazer passa por `undoLearning`
 * (M7.5.21): a RPC revoga só a linha pedida e deixava ativas, e fora da lista, as cópias nos outros imóveis.
 */
export async function decideLearning(
  input: { entryId: string; userId: string; action: "approve" | "reject" | "revoke" },
  review: (action: "approve" | "reject") => Promise<string>,
  deps: SilentDeps = {},
): Promise<string> {
  if (input.action !== "revoke") return review(input.action);
  if ((await undoLearning({ entryId: input.entryId, userId: input.userId }, deps)) === 0) throw new Error("invalid_transition");
  return "revoked";
}

/** Ajustar escopo: imóvel ⇒ remove as réplicas; cidade/conta ⇒ réplica aprovada nos imóveis do escopo. */
export async function setLearningScope(
  input: { entryId: string; userId: string; scope: LearningScope },
  deps: SilentDeps = {},
): Promise<{ removed: number; replicated: number }> {
  const admin = await getAdmin(deps);
  const { data: e } = await admin
    .from("guest_ai_learning_entries")
    .select("id, status, owner_id, property_id, category, statement, source")
    .eq("id", input.entryId)
    .maybeSingle();
  if (!e) throw new Error("not_found");
  if (e.status !== "approved") throw new Error("invalid_transition");
  if (!(await canApprove(admin, input.userId, e.owner_id ?? null))) throw new Error("not_authorized");
  const now = (deps.now ?? (() => new Date()))();
  const removed = await closeReplicas(admin, String(e.id), input.userId, `Escopo ajustado: ${input.scope}`, now);
  const replicated = await replicate(admin, e, input.scope, input.userId, true, deps);
  if (input.scope !== "property" && (await dropOrphanReplicas(admin, String(e.id), input.userId, now))) throw new Error("invalid_transition");
  return { removed, replicated };
}

export const AUTO_LEARN_NOTE = "Aprendido automaticamente (governança por exceção)";

/**
 * Aprovação automática de um candidato recém-proposto pelo extrator de situações encerradas (checkout ou
 * atendimento resolvido): sem atendente na origem, a decisão fica em nome do DONO do imóvel. Nunca lança.
 */
export async function autoApproveForOwner(entryId: string, propertyId: string, deps: SilentDeps = {}): Promise<boolean> {
  try {
    const admin = await getAdmin(deps);
    const { data: prop } = await admin.from("properties").select("owner_id").eq("id", propertyId).maybeSingle();
    if (!prop?.owner_id) return false;
    return await decideAs(admin, entryId, "pending", "approved", String(prop.owner_id), AUTO_LEARN_NOTE, (deps.now ?? (() => new Date()))());
  } catch {
    return false;
  }
}
