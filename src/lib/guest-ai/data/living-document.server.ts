/**
 * DOCUMENTO VIVO para a IA (Etapa 4, aprendizado contínuo) — LEITURA das entradas APROVADAS do imóvel do
 * turno validado, com projeção própria (`LIVING_DOCUMENT_COLUMNS`).
 *
 * - Imóvel SEMPRE do turno validado, nunca de parâmetro; só `status = approved` (pendente, recusado e
 *   revogado nunca chegam ao modelo).
 * - As mais recentes primeiro, até `LIVING_DOCUMENT_MAX`; normalização e travas em `normalizeLivingRows`.
 * - Enriquecimento: falha de leitura ⇒ `unavailable` (o bloco não entra), nunca derruba o turno. Só o
 *   cancelamento interrompe (`GuestAiAbortedError`).
 */
import type { ValidatedTurn } from "@/lib/guest-ai/types";
import { assertIssued } from "@/lib/guest-ai/trust";
import { LIVING_DOCUMENT_MAX, normalizeLivingRows, type LivingDocumentLoad } from "@/lib/guest-ai/learning/learning";
import { GuestAiAbortedError, abortableDb, getGuestAiDb, throwIfAborted, type GuestAiDb } from "./client.server";
import { BUILDING_FACT_COLUMNS, BUILDING_PROPERTY_COLUMNS, LIVING_DOCUMENT_COLUMNS, PROPERTY_CITY_COLUMNS, REGIONAL_SITUATION_COLUMNS, cols } from "./projections";
import { cityKey } from "@/lib/city-key";
import { BUILDING_FACT_EVENT, BUILDING_FACT_HOURS, BUILDING_FACT_MAX, BUILDING_FACT_OWN_SCOPE, buildingFactStatement, ownFactStatement, buildingFactsEnabled } from "@/lib/guest-ai/building-facts";
import { buildingKey } from "@/lib/guest-ai/property-complex";
import { isExternalRegional, regionalLivingStatement } from "@/lib/regional-situation";

export async function fetchLivingDocument(
  turn: ValidatedTurn,
  deps: { db?: GuestAiDb; signal?: AbortSignal } = {},
): Promise<LivingDocumentLoad> {
  assertIssued("turn", turn, "data_requires_validated_turn");
  throwIfAborted(deps.signal);
  try {
    const db = abortableDb(deps.db ?? (await getGuestAiDb()), deps.signal);
    const res = await db
      .from("guest_ai_learning_entries")
      .select(cols(LIVING_DOCUMENT_COLUMNS))
      .eq("property_id", turn.propertyId)
      .eq("status", "approved")
      .order("decided_at", { ascending: false })
      .limit(LIVING_DOCUMENT_MAX);
    throwIfAborted(deps.signal);
    if (res.error) return { status: "unavailable", reason: "lookup_failed" };
    const rows = Array.isArray(res.data) ? (res.data as unknown[]) : [];
    const items = normalizeLivingRows(turn.propertyId, rows);
    // SITUAÇÃO REGIONAL CONFIRMADA PELA EQUIPE (26/11/2026): a ativa da mesma conta e cidade entra no topo, com as
    // travas no próprio texto (nunca citar outros hóspedes/imóveis; "só aqui" ⇒ problema do imóvel). Falha ⇒ fora.
    try {
      const prop = await db.from("properties").select(cols(PROPERTY_CITY_COLUMNS)).eq("id", turn.propertyId).maybeSingle();
      throwIfAborted(deps.signal);
      const p = (prop.data ?? null) as { owner_id?: string | null; city?: string | null } | null;
      if (p?.owner_id && p.city) {
        const nowIso = new Date().toISOString();
        const reg = await db
          .from("guest_ai_regional_situations")
          .select(cols(REGIONAL_SITUATION_COLUMNS))
          .eq("owner_id", p.owner_id)
          .eq("status", "active")
          .lte("starts_at", nowIso)
          .order("starts_at", { ascending: false })
          .limit(5);
        throwIfAborted(deps.signal);
        const key = cityKey(p.city);
        const active = ((reg.data ?? []) as Array<Record<string, unknown>>).filter(
          (r) => cityKey(String(r["city"] ?? "")) === key && (!r["expires_at"] || String(r["expires_at"]) > nowIso),
        );
        for (const r of active.reverse()) {
          items.unshift({
            id: `regional:${String(r["id"])}`,
            category: "vizinhanca",
            statement: regionalLivingStatement({
              kind: String(r["kind"] ?? ""),
              city: String(r["city"] ?? ""),
              neighborhoods: String(r["neighborhoods"] ?? ""),
              aiText: String(r["ai_text"] ?? ""),
            }),
            source: isExternalRegional(String(r["ai_text"] ?? "")) ? "fonte_externa" : "team_instruction",
            approvedAt: (r["starts_at"] as string | null) ?? null,
          });
        }
      }
    } catch (e) {
      if (e instanceof GuestAiAbortedError) throw e;
    }
    if (buildingFactsEnabled()) {
      try {
        items.unshift(...(await buildingFacts(db, turn.propertyId, new Date(), deps.signal)));
      } catch (e) {
        if (e instanceof GuestAiAbortedError) throw e;
      }
    }
    return { status: "available", propertyId: turn.propertyId, items };
  } catch (e) {
    if (e instanceof GuestAiAbortedError) throw e;
    throwIfAborted(deps.signal);
    return { status: "unavailable", reason: "lookup_failed" };
  }
}

/** Fatos recentes das unidades comprovadamente do mesmo prédio (mesma conta, endereço e bloco). */
async function buildingFacts(db: ReturnType<typeof abortableDb>, propertyId: string, now: Date, signal: AbortSignal | undefined) {
  const self = await db.from("properties").select(cols(BUILDING_PROPERTY_COLUMNS)).eq("id", propertyId).maybeSingle();
  throwIfAborted(signal);
  const own = (self.data ?? null) as { owner_id?: string | null; city?: string | null; address?: string | null } | null;
  const key = own?.owner_id ? buildingKey(own.address, own.city) : null;
  if (!own?.owner_id) return [];
  const res = await db
    .from("ai_system_events")
    .select(cols(BUILDING_FACT_COLUMNS))
    .eq("tenant_id", own.owner_id)
    .eq("event_type", BUILDING_FACT_EVENT)
    .gte("created_at", new Date(now.getTime() - BUILDING_FACT_HOURS * 3_600_000).toISOString())
    .order("created_at", { ascending: false })
    .limit(30);
  throwIfAborted(signal);
  const events = (Array.isArray(res.data) ? res.data : []) as Array<{ id: string; property_id: string | null; metadata: { kind?: unknown; text?: unknown; scope?: unknown } | null; created_at: string }>;
  const ids = [...new Set(events.flatMap((e) => (e.property_id ? [e.property_id] : [])))];
  if (!ids.length) return [];
  const props = await db.from("properties").select(cols(BUILDING_PROPERTY_COLUMNS)).in("id", ids);
  throwIfAborted(signal);
  const same = new Set(
    ((Array.isArray(props.data) ? props.data : []) as Array<{ id: string; owner_id: string; city: string | null; address: string | null }>)
      .filter((u) => u.owner_id === own.owner_id && !!key && buildingKey(u.address, u.city) === key)
      .map((u) => u.id),
  );
  return events
    .filter((e) => e.property_id && (e.metadata?.scope === BUILDING_FACT_OWN_SCOPE ? e.property_id === propertyId : same.has(e.property_id)) && typeof e.metadata?.kind === "string" && typeof e.metadata.text === "string")
    .slice(0, BUILDING_FACT_MAX)
    .map((e) => ({
      id: `predio:${e.id}`,
      category: "vizinhanca" as const,
      statement: (e.metadata!.scope === BUILDING_FACT_OWN_SCOPE ? ownFactStatement : buildingFactStatement)({ kind: e.metadata!.kind as string, text: e.metadata!.text as string, at: e.created_at }, now),
      source: "team_instruction" as const,
      approvedAt: e.created_at,
    }));
}
