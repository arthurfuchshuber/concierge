/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Guarda 100% do que a Channex devolve, sem filtrar campos, em
 * `channex_raw_records` (uma linha por entidade, upsert idempotente).
 */
export type RawRecord = {
  entity_type: string;
  channex_id: string;
  payload: unknown;
  parent_id?: string | null;
  channex_property_id?: string | null;
  property_id?: string | null;
  source?: string;
};

export async function saveRawRecords(records: RawRecord[]): Promise<number> {
  const rows = records.filter((r) => r.channex_id).map((r) => ({ ...r }));
  if (!rows.length) return 0;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const now = new Date().toISOString();
  // Máscara da Channex (04/12/2026): revisão com `notes`/`raw_message` em "***" nunca apaga o dado real já guardado
  // da mesma entidade (`mergeUnmaskedChannexPayload`). Só lê o guardado quando a revisão chega mascarada.
  const { hasMaskedSensitive, mergeUnmaskedChannexPayload } = await import("@/lib/channex-unmask");
  const masked = rows.filter((r) => hasMaskedSensitive(r.payload));
  if (masked.length) {
    for (const type of new Set(masked.map((r) => r.entity_type))) {
      const ids = masked.filter((r) => r.entity_type === type).map((r) => String(r.channex_id));
      const { data } = await supabaseAdmin.from("channex_raw_records").select("channex_id, payload").eq("entity_type", type).in("channex_id", ids);
      const stored = new Map(((data ?? []) as Array<{ channex_id: string; payload: unknown }>).map((d) => [d.channex_id, d.payload]));
      for (const r of masked) if (r.entity_type === type && stored.has(String(r.channex_id))) r.payload = mergeUnmaskedChannexPayload(stored.get(String(r.channex_id)), r.payload);
    }
  }
  let saved = 0;
  for (let i = 0; i < rows.length; i += 200) {
    const chunk = rows.slice(i, i + 200).map((r) => ({
      entity_type: r.entity_type,
      channex_id: String(r.channex_id),
      parent_id: r.parent_id ?? null,
      channex_property_id: r.channex_property_id ?? null,
      property_id: r.property_id ?? null,
      payload: r.payload as never,
      source: r.source ?? "backfill",
      last_synced_at: now,
    }));
    const { error } = await supabaseAdmin.from("channex_raw_records").upsert(chunk as never, { onConflict: "entity_type,channex_id" });
    if (error) console.error("[channex-raw]", r0(chunk), error.message);
    else saved += chunk.length;
  }
  return saved;
}

const r0 = (c: any[]) => c[0]?.entity_type;

/** Propriedade Channex de uma entidade JSON:API, quando houver. */
export function channexPropertyOf(item: any): string | null {
  return (
    item?.relationships?.property?.data?.id ??
    item?.attributes?.property_id ??
    null
  );
}
