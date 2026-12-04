/**
 * SCHEMA SENTINEL DA CHANNEX — lado servidor (02/12/2026). Roda a cada revisão de reserva recebida pelo webhook,
 * ANTES da gravação dos fatos do Dossiê:
 *  - lê o registro de caminhos (`channex_schema_registry`), confronta com o retrato do payload (`observeSchema`) e
 *    grava os contadores;
 *  - CAMPO NOVO ⇒ log estruturado `[channex-sentinel] campo novo` + registro `discovery:reservation_field` (só o nome);
 *    o fato entra no Dossiê na mesma gravação (auto-descoberta de `reservation-dynamic-facts`);
 *  - DESVIO (vinha preenchido e veio mascarado/vazio/ausente) ⇒ `ai_alerts` crítico (`channex_schema_drift`) + push
 *    aos admins do SaaS com o nome do campo. Um alerta por campo até ele voltar a vir preenchido DE FORMA ESTÁVEL
 *    (histerese: 5 revisões seguidas e 24 h desde o alerta; reivindicado no banco: `alerted_at is null`, então dois
 *    webhooks simultâneos não alertam duas vezes);
 *  - devolve a lista de caminhos mascarados/vazios/ausentes para a AUTOCURA (`healMissing`).
 * Nunca lança: falha do sentinela não impede a gravação da reserva.
 */
import { flattenPayload, observeSchema, type Drift, type PathState, type SchemaEntry } from "@/lib/channex-schema-sentinel";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = any;

const DRIFT_LABEL: Record<Drift["kind"], string> = { masked: "passou a vir mascarado", empty: "passou a vir vazio", missing: "deixou de ser enviado" };

export async function loadSchemaRegistry(admin: Admin, source: string): Promise<Map<string, SchemaEntry>> {
  const map = new Map<string, SchemaEntry>();
  let from = 0;
  for (;;) {
    const { data, error } = await admin.from("channex_schema_registry").select("*").eq("source", source).range(from, from + 999);
    if (error) throw new Error(error.code ?? "registry");
    for (const r of (data ?? []) as SchemaEntry[]) map.set(r.path, r);
    if (!data || data.length < 1000) break;
    from += 1000;
  }
  return map;
}

export async function saveSchemaEntries(admin: Admin, entries: SchemaEntry[]): Promise<void> {
  let withStreak = true;
  for (let i = 0; i < entries.length; i += 500) {
    const rows = entries.slice(i, i + 500).map(({ alerted_at: _a, filled_streak, ...rest }) => ({ ...rest, filled_streak: filled_streak ?? 0 }));
    const up = (r: unknown[]) => admin.from("channex_schema_registry").upsert(r as never, { onConflict: "source,path" });
    let { error } = await up(withStreak ? rows : rows.map(({ filled_streak: _s, ...r }) => r));
    // Coluna da histerese ainda não criada (migration 20261204140000 pendente): grava sem ela.
    if (error && withStreak && /filled_streak/.test(`${error.message ?? ""} ${error.details ?? ""}`)) {
      withStreak = false;
      ({ error } = await up(rows.map(({ filled_streak: _s, ...r }) => r)));
    }
    if (error) throw new Error(error.code ?? "registry-upsert");
  }
  // `alerted_at` só é zerado quando `observeSchema` rearmou o campo (histerese: estável há 5 revisões e 24 h); a
  // marcação de alerta é feita só pela reivindicação.
  const cleared = entries.filter((e) => e.alerted_at === null && e.last_state === "filled").map((e) => e.path);
  for (let i = 0; i < cleared.length; i += 200)
    await admin.from("channex_schema_registry").update({ alerted_at: null } as never).eq("source", entries[0]!.source).in("path", cleared.slice(i, i + 200)).not("alerted_at", "is", null);
}

/** Um alerta por campo (reivindicado no banco) e UM push por revisão, listando os campos afetados. */
async function raiseDrifts(admin: Admin, source: string, drifts: Drift[], ctx: { reservationId: string; propertyId: string | null; nowIso: string }) {
  const raised: Drift[] = [];
  for (const d of drifts) {
    const { data: claimed } = await admin
      .from("channex_schema_registry")
      .update({ alerted_at: ctx.nowIso } as never)
      .eq("source", source)
      .eq("path", d.path)
      .is("alerted_at", null)
      .select("path");
    if (!claimed || !(claimed as unknown[]).length) continue;
    raised.push(d);
    const detail = `O campo "${d.path}" da Channex ${DRIFT_LABEL[d.kind]}${d.lastFilledAt ? ` (último valor recebido em ${d.lastFilledAt.slice(0, 10)})` : ""}. A autocura tenta recompor o dado por outras fontes; confira se a integração precisa de ajuste.`;
    console.warn("[channex-sentinel] desvio", JSON.stringify({ source, path: d.path, kind: d.kind, reservation_id: ctx.reservationId }));
    await admin.from("ai_alerts").insert({
      kind: "channex_schema_drift",
      severity: "critical",
      title: `Channex: campo ${d.path} ${DRIFT_LABEL[d.kind]}`,
      detail,
      property_id: ctx.propertyId,
      metadata: { source, path: d.path, drift: d.kind, last_filled_at: d.lastFilledAt, reservation_id: ctx.reservationId },
    });
  }
  if (!raised.length) return 0;
  try {
    const { notifySaasAdmins } = await import("@/lib/saas-admin-push.server");
    const names = raised.map((d) => d.path);
    const body =
      names.length === 1
        ? `"${names[0]}" ${DRIFT_LABEL[raised[0]!.kind]}.`
        : `${names.length} campos deixaram de vir preenchidos: ${names.slice(0, 6).join(", ")}${names.length > 6 ? "…" : ""}.`;
    await notifySaasAdmins({ title: "⚠️ Channex: campo perdido", body, data: { tag: `channex_schema_drift:${ctx.reservationId}` } });
  } catch {
    console.error("[channex-sentinel] push");
  }
  return raised.length;
}

export interface SentinelResult {
  newPaths: string[];
  drift: Drift[];
  /** Caminhos sem dado útil nesta revisão (mascarados, vazios ou ausentes que costumavam vir): alvo da autocura. */
  toHeal: string[];
}

export async function runSchemaSentinel(
  admin: Admin,
  args: { source: string; payload: Record<string, unknown>; reservationId: string; propertyId: string | null; nowIso?: string; alerts?: boolean },
): Promise<SentinelResult> {
  const nowIso = args.nowIso ?? new Date().toISOString();
  const empty: SentinelResult = { newPaths: [], drift: [], toHeal: [] };
  try {
    const snapshot = flattenPayload(args.payload);
    const toHealFromSnapshot = [...snapshot].filter(([, st]: [string, PathState]) => st === "masked").map(([p]) => p);
    let registry: Map<string, SchemaEntry>;
    try {
      registry = await loadSchemaRegistry(admin, args.source);
    } catch {
      // tabela ainda não criada: só a autocura dos mascarados segue
      return { ...empty, toHeal: toHealFromSnapshot };
    }
    const { updates, newPaths, drift } = observeSchema(args.source, registry, snapshot, nowIso, { alerts: args.alerts !== false });
    await saveSchemaEntries(admin, updates);
    if (newPaths.length) {
      for (const p of newPaths) console.info("[channex-sentinel] campo novo", JSON.stringify({ source: args.source, path: p }));
      const { saveRawRecords } = await import("@/lib/channex-raw.server");
      await saveRawRecords(
        newPaths.map((p) => ({
          entity_type: "discovery:reservation_field",
          channex_id: `${args.source}:${p}`,
          payload: { source: args.source, key: p, last_reservation_id: args.reservationId, seen_at: nowIso, via: "sentinel" },
          source: "discovery",
        })) as never,
      ).catch(() => 0);
    }
    if (drift.length) await raiseDrifts(admin, args.source, drift, { reservationId: args.reservationId, propertyId: args.propertyId, nowIso });
    const missing = drift.filter((d) => d.kind !== "masked").map((d) => d.path);
    // ausentes que costumavam vir (mesmo já alertados antes) também entram na autocura
    const chronic = [...registry.values()]
      .filter((e) => !snapshot.has(e.path) && e.alerted_at && e.filled_count > 0)
      .map((e) => e.path);
    return { newPaths, drift, toHeal: [...new Set([...toHealFromSnapshot, ...missing, ...chronic])] };
  } catch {
    console.error("[channex-sentinel] falha");
    return empty;
  }
}
