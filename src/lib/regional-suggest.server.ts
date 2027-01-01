/**
 * SITUAÇÃO REGIONAL MARCADA SOZINHA (31/12/2026, pedido do titular; antes era só a sugestão do REG-D01). Duas
 * portas: a fala da equipe ao hóspede, e a busca na web que a IA do hóspede fez quando confirma o que ele relatou
 * (relato sozinho não marca). Encerra com fala clara da equipe ou confirmação atual de que terminou; o vencimento
 * não conta como normalização. Na dúvida, nada. A equipe segue podendo editar e encerrar na faixa da conversa.
 * Cada marcação, renovação e encerramento vira um evento com origem e fundamento. Segundo plano: nunca lança.
 */
import { cityKey } from "@/lib/city-key";
import type { RegionalReading, RegionalSource } from "@/lib/atendimento-ai.server";
import { BUILDING_FACT_EVENT, BUILDING_FACT_OWN_SCOPE, buildingFactsEnabled, unsafeBuildingFact } from "@/lib/guest-ai/building-facts";
import { REGIONAL_DEFAULT_NEIGHBORHOODS, REGIONAL_EXTERNAL_MARK, regionalExpiresAt } from "@/lib/regional-situation";

const AUTO_VALIDITY_HOURS = 6;
/** Depois que uma pessoa encerra ou dispensa, a fonte externa não remarca a cidade por este tempo. */
const PERSON_CLOSE_HOLD_MS = AUTO_VALIDITY_HOURS * 3_600_000;

interface Row {
  id: string;
  city: string;
  kind: string;
  ai_text: string;
  status: string;
  expires_at: string | null;
  source_conversation_id: string | null;
  created_by: string | null;
  ended_by: string | null;
  ended_at: string | null;
}

/** De onde veio a leitura: vai para o evento de auditoria. */
type Basis = { origin: "team_message"; messageId: string | null } | { origin: "external_search"; sources: string[]; dates: string[] };

async function scope(conversationId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabaseAdmin as any;
  const { data: conv } = await db
    .from("property_chat_conversations")
    .select("id, property_id, properties:property_id(owner_id, city, address)")
    .eq("id", conversationId)
    .maybeSingle();
  const prop = (Array.isArray(conv?.properties) ? conv?.properties[0] : conv?.properties) as { owner_id?: string | null; city?: string | null; address?: string | null } | null;
  if (!prop?.owner_id || !prop.city) return null;
  const { data, error } = await db
    .from("guest_ai_regional_situations")
    .select("id, city, kind, ai_text, status, expires_at, source_conversation_id, created_by, ended_by, ended_at")
    .eq("owner_id", prop.owner_id)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) return null; // tabela ausente
  const key = cityKey(prop.city);
  const rows = ((data ?? []) as Row[]).filter((r) => cityKey(String(r.city)) === key);
  const now = new Date().toISOString();
  return {
    db,
    ownerId: prop.owner_id,
    city: prop.city,
    address: prop.address ?? null,
    propertyId: (conv?.property_id as string | null) ?? null,
    rows,
    active: rows.filter((r) => r.status === "active" && (!r.expires_at || String(r.expires_at) > now)),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function guestContextOf(db: any, conversationId: string): Promise<string> {
  const { data } = await db
    .from("property_chat_messages")
    .select("content")
    .eq("conversation_id", conversationId)
    .eq("sender_type", "guest")
    .order("created_at", { ascending: false })
    .limit(4);
  return ((data ?? []) as Array<{ content?: string | null }>).map((m) => String(m.content ?? "")).reverse().join("\n");
}

async function apply(s: NonNullable<Awaited<ReturnType<typeof scope>>>, conversationId: string, reading: RegionalReading, basis: Basis): Promise<void> {
  const now = new Date();
  const iso = now.toISOString();
  const table = () => s.db.from("guest_ai_regional_situations");
  const current = reading.marked === null ? null : s.active[reading.marked] ?? null;
  let id: string | null = current?.id ?? null;
  let event: "regional_marked" | "regional_renewed" | "regional_ended";

  if (reading.state === "ended") {
    if (!current) return;
    const { error } = await table().update({ status: "ended", ended_by: null, ended_at: iso, updated_at: iso }).eq("id", current.id);
    if (error) return;
    event = "regional_ended";
  } else if (current) {
    const renewed = regionalExpiresAt(now, AUTO_VALIDITY_HOURS);
    const expires = current.expires_at && String(current.expires_at) > renewed ? current.expires_at : renewed;
    // texto escrito por uma pessoa fica; a fala nova da equipe atualiza só o que a própria IA marcou
    const text = basis.origin === "team_message" && !current.created_by ? { ai_text: reading.aiText } : {};
    const { error } = await table().update({ ...text, expires_at: expires, updated_at: iso }).eq("id", current.id);
    if (error) return;
    event = "regional_renewed";
  } else {
    const row = {
      owner_id: s.ownerId,
      city: s.city,
      kind: reading.kind,
      neighborhoods: reading.neighborhoods ?? REGIONAL_DEFAULT_NEIGHBORHOODS,
      ai_text: basis.origin === "external_search" ? REGIONAL_EXTERNAL_MARK + reading.aiText : reading.aiText,
      status: "active",
      starts_at: iso,
      expires_at: regionalExpiresAt(now, AUTO_VALIDITY_HOURS),
      source_conversation_id: conversationId,
      source_message_id: basis.origin === "team_message" ? basis.messageId : null,
      updated_at: iso,
    };
    // sugestão antiga desta conversa vira a situação ativa
    const pending = s.rows.find((r) => r.status === "suggested" && r.source_conversation_id === conversationId);
    const res = pending ? await table().update(row).eq("id", pending.id).select("id").maybeSingle() : await table().insert(row).select("id").maybeSingle();
    if (res.error) return;
    id = (res.data as { id?: string } | null)?.id ?? null;
    event = "regional_marked";
  }

  const { logSystemEvent } = await import("@/lib/audit/events.server");
  await logSystemEvent(s.db, {
    tenantId: s.ownerId,
    actorType: "AI_AGENT",
    eventType: `guest_ai.${event}`,
    eventCategory: "AI_DECISION",
    entityType: "guest_ai_regional_situation",
    entityId: id,
    source: "guest_ai",
    conversationId,
    propertyId: s.propertyId,
    metadata: { ...basis, city: s.city, kind: current?.kind ?? reading.kind },
  });
}

export async function markRegionalFromTeamMessage(p: { conversationId: string; messageId: string | null; text: string }): Promise<void> {
  try {
    const length = p.text?.trim().length ?? 0;
    if (length < 4) return;
    const s = await scope(p.conversationId);
    // fala muito curta só importa quando há o que encerrar
    if (!s || (length < 12 && s.active.length === 0)) return;
    const { classifyRegional } = await import("@/lib/atendimento-ai.server");
    const reading = await classifyRegional({
      conversationId: p.conversationId,
      teamText: p.text,
      guestContext: await guestContextOf(s.db, p.conversationId),
      city: s.city,
      marked: s.active.map((r) => ({ kind: r.kind, aiText: r.ai_text })),
    });
    if (reading?.state === "building" || reading?.state === "property") await recordBuildingFact(s, p, reading);
    else if (reading) await apply(s, p.conversationId, reading, { origin: "team_message", messageId: p.messageId });
  } catch {
    /* silent — regional situation suggestion is non-blocking best effort */
  }
}

/** Fato do prédio não é situação da cidade: não entra na tabela regional nem na faixa; vive no registro de eventos. */
async function recordBuildingFact(s: NonNullable<Awaited<ReturnType<typeof scope>>>, p: { conversationId: string; messageId: string | null }, reading: RegionalReading): Promise<void> {
  if (!buildingFactsEnabled() || !s.propertyId || unsafeBuildingFact(`${reading.kind} ${reading.aiText}`)) return;
  const { logSystemEvent } = await import("@/lib/audit/events.server");
  await logSystemEvent(s.db, {
    tenantId: s.ownerId,
    actorType: "AI_AGENT",
    eventType: BUILDING_FACT_EVENT,
    eventCategory: "AI_DECISION",
    source: "guest_ai",
    conversationId: p.conversationId,
    propertyId: s.propertyId,
    metadata: { kind: reading.kind, text: reading.aiText, messageId: p.messageId, ...(reading.state === "property" ? { scope: BUILDING_FACT_OWN_SCOPE } : {}) },
  });
}

export interface RegionalSearch {
  /** Retorno de `search_web` como o modelo recebeu. */
  result: string;
  /** Endereços das fontes. */
  urls: readonly string[];
}

/** Só resultado com data serve de confirmação atual. */
function datedSources(searches: readonly RegionalSearch[]): RegionalSource[] {
  return searches.flatMap((q) => {
    try {
      const list = (JSON.parse(q.result) as { resultados?: unknown }).resultados;
      return Array.isArray(list) ? (list as RegionalSource[]).filter((r) => r?.titulo && r.data && r.data !== "sem_data") : [];
    } catch {
      return [];
    }
  });
}

/** A IA do hóspede pesquisou neste turno: a fonte confirma (ou encerra) uma situação da região? */
export async function markRegionalFromSearch(p: { conversationId: string; searches: readonly RegionalSearch[] }): Promise<void> {
  try {
    const sources = datedSources(p.searches);
    if (!sources.length) return;
    const s = await scope(p.conversationId);
    if (!s) return;
    const { classifyRegionalSources } = await import("@/lib/atendimento-ai.server");
    const now = new Date();
    const reading = await classifyRegionalSources({
      conversationId: p.conversationId,
      guestContext: await guestContextOf(s.db, p.conversationId),
      city: s.city,
      address: s.address,
      sources,
      now,
      marked: s.active.map((r) => ({ kind: r.kind, aiText: r.ai_text })),
    });
    if (!reading) return;
    const heldByPerson = s.rows.some((r) => r.ended_by && r.ended_at && now.getTime() - new Date(r.ended_at).getTime() < PERSON_CLOSE_HOLD_MS);
    if (reading.state === "active" && reading.marked === null && heldByPerson) return;
    await apply(s, p.conversationId, reading, { origin: "external_search", sources: p.searches.flatMap((q) => [...q.urls]).slice(0, 10), dates: sources.map((x) => x.data).slice(0, 10) });
  } catch {
    /* silent — regional situation marking is non-blocking best effort */
  }
}

/**
 * Conversa em que a resposta da IA se apoiou numa situação regional ativa (o item citado do Documento Vivo).
 * Alimenta o "usada em N conversas" da faixa com dado real; sem duplicar a mesma conversa. Nunca lança.
 */
export async function recordRegionalUse(p: { situationIds: string[]; conversationId: string }): Promise<void> {
  try {
    if (!p.situationIds.length) return;
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (db as any).rpc("guest_ai_regional_record_use", { p_ids: p.situationIds, p_conversation_id: p.conversationId });
  } catch {
    /* silent — regional situation usage recording is non-blocking best effort */
  }
}
