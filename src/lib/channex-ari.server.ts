/**
 * Motor ARI (Availability, Rates & Restrictions) de saída para a Channex.
 *
 * Fluxo: alteração no calendário interno → diff (só o que mudou) → outbox
 * (deduplicada) → lote único por tipo → limitador 20 ARI/min → Channex,
 * com retry exponencial para 429/5xx/rede e log de cada tentativa.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */

const CHANNEX_BASE = "https://app.channex.io/api/v1";
const ARI_LIMIT_PER_MINUTE = 20;
const MAX_INLINE_ATTEMPTS = 3;
const MAX_OUTBOX_ATTEMPTS = 6;

import { readOrThrow } from "@/lib/db-read-retry.server";

async function db(): Promise<any> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- HTTP + logs

export type ChannexCall = {
  operation: string;
  method: "GET" | "POST" | "PUT";
  path: string;
  body?: unknown;
  isAri?: boolean;
  batchId?: string;
  /** Optional per-attempt deadline; existing callers keep their current behaviour. */
  timeoutMs?: number;
};

export type ChannexResult = {
  ok: boolean;
  status: number | null;
  json: any;
  taskId: string | null;
  retriable: boolean;
  error: string | null;
};

/** Espera por uma vaga no limite de 20 chamadas ARI por minuto (contado no banco, vale entre instâncias). */
async function acquireAriSlot(maxWaitMs = 25_000): Promise<boolean> {
  const sb = await db();
  const started = Date.now();
  for (;;) {
    const since = new Date(Date.now() - 60_000).toISOString();
    const { data } = await sb
      .from("channex_api_logs")
      .select("created_at")
      .eq("is_ari", true)
      .gte("created_at", since)
      .order("created_at", { ascending: true });
    const rows = (data ?? []) as Array<{ created_at: string }>;
    if (rows.length < ARI_LIMIT_PER_MINUTE) return true;
    const freeAt = new Date(rows[0]!.created_at).getTime() + 60_000;
    const wait = Math.max(250, freeAt - Date.now());
    if (Date.now() - started + wait > maxWaitMs) return false;
    await sleep(wait);
  }
}

export async function channexRequest(call: ChannexCall): Promise<ChannexResult> {
  const key = (process.env["CHANNEX_API_KEY"] ?? process.env["CHANNEX_STAGING_API_KEY"]);
  if (!key) return { ok: false, status: null, json: null, taskId: null, retriable: false, error: "Conexão com o Airbnb não configurada." };
  const sb = await db();
  let last: ChannexResult = { ok: false, status: null, json: null, taskId: null, retriable: true, error: null };

  for (let attempt = 1; attempt <= MAX_INLINE_ATTEMPTS; attempt++) {
    if (call.isAri && !(await acquireAriSlot())) {
      return { ...last, ok: false, retriable: true, error: "Limite local de 20 ARI/min atingido; reagendado." };
    }
    let status: number | null = null;
    let json: any = null;
    let error: string | null = null;
    let retryAfterMs = 0;
    try {
      const res = await fetch(`${CHANNEX_BASE}${call.path}`, {
        method: call.method,
        ...(call.timeoutMs ? { signal: AbortSignal.timeout(call.timeoutMs) } : {}),
        headers: { "user-api-key": key, "Content-Type": "application/json", Accept: "application/json" },
        ...(call.body !== undefined ? { body: JSON.stringify(call.body) } : {}),
      });
      status = res.status;
      const text = await res.text();
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = { raw: text.slice(0, 2000) };
      }
      if (!res.ok) error = `HTTP ${res.status}`;
      const ra = Number(res.headers.get("retry-after"));
      if (Number.isFinite(ra) && ra > 0) retryAfterMs = Math.min(ra * 1000, 10_000);
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
    const ok = status != null && status >= 200 && status < 300;
    const retriable = !ok && (status == null || status === 429 || status >= 500);
    const taskId = ok ? extractTaskId(json) : null;
    const backoff = retryAfterMs || 1000 * 2 ** (attempt - 1);
    const willRetry = retriable && attempt < MAX_INLINE_ATTEMPTS;

    await sb.from("channex_api_logs").insert({
      operation: call.operation,
      method: call.method,
      endpoint: call.path,
      is_ari: !!call.isAri,
      batch_id: call.batchId ?? null,
      attempt,
      http_status: status,
      request: (call.body ?? null) as never,
      response: json as never,
      task_id: taskId,
      error,
      next_retry_at: willRetry ? new Date(Date.now() + backoff).toISOString() : null,
    });

    last = { ok, status, json, taskId, retriable, error };
    if (ok || !retriable) return last;
    if (willRetry) await sleep(backoff);
  }
  return last;
}

function extractTaskId(json: any): string | null {
  const d = json?.data;
  if (Array.isArray(d)) return d.find((x: any) => x?.type === "task")?.id ?? null;
  return d?.type === "task" ? d.id : null;
}

// ---------------------------------------------------------------- Mapeamento

export type AriTarget = {
  propertyId: string;
  propertyTitle: string;
  currency: string;
  roomTypes: Array<{ id: string; title: string; countOfRooms: number }>;
  ratePlans: Array<{ id: string; title: string; roomTypeId: string; currency: string }>;
};

/** Camada de mapeamento: lê da própria Channex a propriedade, room types e rate plans (sem UUID fixo no código). */
export async function loadAriTargets(): Promise<AriTarget[]> {
  const props = await channexRequest({ operation: "mapping.properties", method: "GET", path: "/properties" });
  if (!props.ok) throw new Error(`Conexão com o Airbnb indisponível (${props.error}).`);
  const out: AriTarget[] = [];
  for (const p of props.json?.data ?? []) {
    const rts = await channexRequest({ operation: "mapping.room_types", method: "GET", path: `/room_types?filter[property_id]=${p.id}&pagination[limit]=100` });
    const rps = await channexRequest({ operation: "mapping.rate_plans", method: "GET", path: `/rate_plans?filter[property_id]=${p.id}&pagination[limit]=100` });
    out.push({
      propertyId: p.id,
      propertyTitle: p.attributes?.title ?? p.id,
      currency: p.attributes?.currency ?? "",
      roomTypes: (rts.json?.data ?? []).map((r: any) => ({ id: r.id, title: r.attributes?.title, countOfRooms: r.attributes?.count_of_rooms ?? 1 })),
      ratePlans: (rps.json?.data ?? []).map((r: any) => ({
        id: r.id,
        title: r.attributes?.title,
        roomTypeId: r.relationships?.room_type?.data?.id,
        currency: r.attributes?.currency,
      })),
    });
  }
  return out;
}

// ---------------------------------------------------------------- Datas

const iso = (d: Date) => d.toISOString().slice(0, 10);
function addDays(s: string, n: number) {
  const d = new Date(`${s}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
}
function eachDate(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    out.push(d);
    if (out.length > 800) break;
  }
  return out;
}

// ---------------------------------------------------------------- Calendário + delta

export const RESTRICTION_FIELDS = ["rate", "min_stay", "max_stay", "stop_sell", "closed_to_arrival", "closed_to_departure"] as const;
type RestrictionField = (typeof RESTRICTION_FIELDS)[number];
export type CalendarFields = Partial<Record<RestrictionField, number | boolean | null>> & { availability?: number | null };

export type CalendarChange = {
  propertyId: string;
  roomTypeId: string;
  ratePlanId: string;
  dateFrom: string;
  dateTo: string;
  fields: CalendarFields;
};

type Row = { date: string } & Record<string, any>;

function channexValueFor(field: string, v: any): Record<string, unknown> {
  if (field === "rate") return { rate: Number(v).toFixed(2) };
  if (field === "min_stay") return { min_stay_arrival: Number(v) };
  if (field === "max_stay") return { max_stay: Number(v) };
  return { [field]: v };
}

/** Agrupa datas consecutivas com o mesmo conjunto de valores em intervalos. */
function toRanges(items: Array<{ date: string; values: Record<string, unknown> }>) {
  const sorted = [...items].sort((a, b) => a.date.localeCompare(b.date));
  const ranges: Array<{ from: string; to: string; values: Record<string, unknown> }> = [];
  for (const it of sorted) {
    const prev = ranges[ranges.length - 1];
    if (prev && addDays(prev.to, 1) === it.date && JSON.stringify(prev.values) === JSON.stringify(it.values)) prev.to = it.date;
    else ranges.push({ from: it.date, to: it.date, values: it.values });
  }
  return ranges;
}

/** Uma linha "sending" mais velha que isto foi interrompida no meio do envio e não prova entrega. */
const STALE_SENDING_MS = 10 * 60_000;

type OutboxEvidenceRow = { date_from: string; date_to: string; payload: unknown; status: string; created_at: string };

/**
 * Último valor de disponibilidade que a fila de fato levou (ou está levando) à Channex para cada data.
 * Vale a linha MAIS NOVA que cobre a data: `pending`/`sent` contam; `sending` só conta se for recente
 * (senão o envio foi interrompido e a linha ficou órfã). Sem linha válida = sem evidência (`undefined`).
 * Exportada para teste.
 */
export function lastQueuedAvailabilityByDate(rows: OutboxEvidenceRow[], dates: string[], now = Date.now()): Map<string, number | undefined> {
  const sorted = [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const out = new Map<string, number | undefined>();
  for (const date of dates) {
    const row = sorted.find((r) => r.date_from <= date && date <= r.date_to && r.status !== "superseded" && r.status !== "failed");
    if (!row) {
      out.set(date, undefined);
      continue;
    }
    const staleSending = row.status === "sending" && now - new Date(row.created_at).getTime() > STALE_SENDING_MS;
    const raw = (row.payload as { availability?: unknown } | null)?.availability;
    out.set(date, staleSending || raw === undefined || raw === null ? undefined : Number(raw));
  }
  return out;
}

/**
 * Aplica alterações ao calendário interno e enfileira SOMENTE o delta
 * (campos/datas cujo valor realmente mudou). Retorna quantos itens entraram na fila.
 *
 * ATOMICIDADE CACHE × FILA (06/12/2026, caso Casa Charmosa 09/12): o cache `channex_ari_calendar` era gravado
 * ANTES da fila. Uma requisição interrompida entre os dois deixava o cache com `availability = 0` sem nada na
 * fila; dali em diante `cur.availability !== v` dava falso e a data nunca mais era enviada (Airbnb aberto).
 * Agora: (1) cada alteração enfileira primeiro e só então grava o cache; (2) nas fontes de reconciliação
 * (`real_availability`, `full_sync`) a data também entra no delta quando o último valor levado pela fila
 * diverge do desejado (ou não há evidência de envio), mesmo com o cache "igual".
 */
export async function applyCalendarChanges(changes: CalendarChange[], userId: string | null, source = "delta") {
  const sb = await db();
  let enqueued = 0;

  for (const ch of changes) {
    const outboxItems: OutboxInput[] = [];
    const dates = eachDate(ch.dateFrom, ch.dateTo);
    const { data: existing, error: calError } = await sb
      .from("channex_ari_calendar")
      .select("*")
      .eq("rate_plan_id", ch.ratePlanId)
      .gte("date", ch.dateFrom)
      .lte("date", ch.dateTo);
    // Sem o calendário atual, o upsert abaixo gravaria nulo por cima de diária e restrições.
    if (calError) throw new Error(calError.message);
    const byDate = new Map<string, Row>(((existing ?? []) as Row[]).map((r) => [r.date, r]));

    // Evidência de entrega: o que a fila realmente levou para esta unidade nestas datas.
    let lastQueued = new Map<string, number | undefined>();
    const wantsAvail = ch.fields.availability !== undefined && ch.fields.availability !== null;
    if (wantsAvail && source === "real_availability") {
      const { data: queued, error: qErr } = await sb
        .from("channex_ari_outbox")
        .select("date_from, date_to, payload, status, created_at")
        .eq("kind", "availability")
        .eq("room_type_id", ch.roomTypeId)
        .in("status", ["pending", "sending", "sent"])
        .lte("date_from", ch.dateTo)
        .gte("date_to", ch.dateFrom)
        .order("created_at", { ascending: false })
        .limit(5000);
      if (qErr) throw new Error(qErr.message);
      lastQueued = lastQueuedAvailabilityByDate((queued ?? []) as OutboxEvidenceRow[], dates);
    }

    const upserts: Row[] = [];
    const availDeltas: Array<{ date: string; values: Record<string, unknown> }> = [];
    const restrDeltas: Array<{ date: string; values: Record<string, unknown> }> = [];

    for (const date of dates) {
      const cur: Row = byDate.get(date) ?? ({ date } as Row);
      const next: Row = {
        channex_property_id: ch.propertyId,
        room_type_id: ch.roomTypeId,
        rate_plan_id: ch.ratePlanId,
        date,
        availability: cur.availability ?? null,
        rate: cur.rate ?? null,
        min_stay: cur.min_stay ?? null,
        max_stay: cur.max_stay ?? null,
        stop_sell: cur.stop_sell ?? null,
        closed_to_arrival: cur.closed_to_arrival ?? null,
        closed_to_departure: cur.closed_to_departure ?? null,
        updated_at: new Date().toISOString(),
      };
      const rv: Record<string, unknown> = {};
      for (const f of RESTRICTION_FIELDS) {
        const v = ch.fields[f];
        if (v === undefined || v === null) continue;
        const same = f === "rate" ? Number(cur.rate) === Number(v) && cur.rate != null : cur[f] === v;
        next[f] = v;
        if (!same || source === "full_sync") Object.assign(rv, channexValueFor(f, v));
      }
      if (ch.fields.availability !== undefined && ch.fields.availability !== null) {
        const v = ch.fields.availability;
        next.availability = v;
        // Reconciliação: cache "igual" não basta se a fila nunca levou esse valor (full_sync já reenvia tudo).
        const divergentDelivery = source === "real_availability" && lastQueued.get(date) !== v;
        if (cur.availability !== v || source === "full_sync" || divergentDelivery) availDeltas.push({ date, values: { availability: v } });
      }
      if (Object.keys(rv).length) restrDeltas.push({ date, values: rv });
      upserts.push(next);
    }

    for (const r of toRanges(availDeltas))
      outboxItems.push({ kind: "availability", propertyId: ch.propertyId, roomTypeId: ch.roomTypeId, dateFrom: r.from, dateTo: r.to, values: r.values });
    for (const r of toRanges(restrDeltas))
      outboxItems.push({ kind: "restrictions", propertyId: ch.propertyId, ratePlanId: ch.ratePlanId, dateFrom: r.from, dateTo: r.to, values: r.values });

    // Fila PRIMEIRO: se falhar, lança e o cache fica como estava, então a próxima tentativa enxerga a divergência.
    await enqueueAri(outboxItems, source, userId);
    enqueued += outboxItems.length;
    if (upserts.length) {
      const { error } = await sb.from("channex_ari_calendar").upsert(upserts, { onConflict: "rate_plan_id,date" });
      if (error) throw new Error(error.message);
    }
  }

  return { enqueued };
}

// ---------------------------------------------------------------- Outbox

type OutboxInput = {
  kind: "availability" | "restrictions";
  propertyId: string;
  roomTypeId?: string;
  ratePlanId?: string;
  dateFrom: string;
  dateTo: string;
  values: Record<string, unknown>;
};

export async function enqueueAri(items: OutboxInput[], source: string, userId: string | null) {
  if (!items.length) return;
  const sb = await db();
  const rows = items.map((it) => {
    const target = it.kind === "availability" ? it.roomTypeId : it.ratePlanId;
    const dedupe = `${it.kind}:${target}:${it.dateFrom}:${it.dateTo}:${Object.keys(it.values).sort().join(",")}`;
    return {
      kind: it.kind,
      channex_property_id: it.propertyId,
      room_type_id: it.roomTypeId ?? null,
      rate_plan_id: it.ratePlanId ?? null,
      date_from: it.dateFrom,
      date_to: it.dateTo,
      payload: it.values,
      dedupe_key: dedupe,
      source,
      created_by: userId,
    };
  });
  // Idempotência: uma alteração pendente idêntica (mesmo alvo/intervalo/campos) é substituída pela mais nova.
  const keys = [...new Set(rows.map((r) => r.dedupe_key))];
  for (let i = 0; i < keys.length; i += 200) {
    await sb.from("channex_ari_outbox").update({ status: "superseded" }).eq("status", "pending").in("dedupe_key", keys.slice(i, i + 200));
  }
  const { error } = await sb.from("channex_ari_outbox").insert(rows);
  if (error) throw new Error(error.message);
}

export type FlushResult = { batches: Array<{ kind: string; items: number; ok: boolean; status: number | null; taskId: string | null; error: string | null; warnings: string | null }> };

/** Prazo de uma linha em "sending": passado isso sem desfecho, o envio foi interrompido (Worker encerrado, rede). */
const SENDING_LEASE_MS = 10 * 60_000;

type OutboxTargetRow = { id: string; kind: string; room_type_id: string | null; rate_plan_id: string | null; date_from: string; date_to: string; payload: Record<string, unknown> | null; created_at: string; status: string };
type OutboxPart = { from: string; to: string; values: Record<string, unknown> };

const targetOf = (r: { kind: string; room_type_id: string | null; rate_plan_id: string | null }) => (r.kind === "availability" ? r.room_type_id : r.rate_plan_id);

/** `o` é um evento vivo, mais novo que `r`, do mesmo tipo e alvo, com alguma data em comum. */
const isNewerOverlap = (o: OutboxTargetRow, r: OutboxTargetRow) =>
  o.id !== r.id &&
  o.kind === r.kind &&
  targetOf(o) === targetOf(r) &&
  o.created_at > r.created_at &&
  o.status !== "failed" &&
  o.status !== "superseded" &&
  o.date_from <= r.date_to &&
  r.date_from <= o.date_to;

/**
 * VALOR VELHO NUNCA PASSA POR CIMA DO NOVO (07/12 e 26/12/2026). O que ainda falta enviar de uma linha da fila,
 * comparado DATA A DATA e CAMPO A CAMPO: sai tudo o que um evento mais novo já levou, está levando ou vai levar
 * (`sent`, `sending`, `pending`); o resto continua. Lista vazia = linha inteira coberta. Vale para nova tentativa,
 * envio interrompido e primeiro envio. Pura, testada.
 */
export function uncoveredParts(row: OutboxTargetRow, others: OutboxTargetRow[]): OutboxPart[] {
  const newer = others.filter((o) => isNewerOverlap(o, row));
  const entries = Object.entries(row.payload ?? {});
  const left: Array<{ date: string; values: Record<string, unknown> }> = [];
  for (const date of eachDate(row.date_from, row.date_to)) {
    const covering = newer.filter((o) => o.date_from <= date && date <= o.date_to);
    const values = Object.fromEntries(entries.filter(([field]) => !covering.some((o) => field in (o.payload ?? {}))));
    if (Object.keys(values).length) left.push({ date, values });
  }
  return toRanges(left);
}

/** Eventos vivos mais novos que podem cobrir estas linhas. Paginado: a API corta em 1.000 linhas sem avisar. */
async function newerRows(sb: any, rows: OutboxTargetRow[], statuses: string[]): Promise<OutboxTargetRow[]> {
  const kind = rows[0]!.kind;
  const targets = [...new Set(rows.map(targetOf).filter(Boolean))];
  const min = (f: "date_from" | "created_at") => rows.reduce((m, r) => (r[f] < m ? r[f] : m), rows[0]![f]);
  const maxTo = rows.reduce((m, r) => (r.date_to > m ? r.date_to : m), rows[0]!.date_to);
  const out: OutboxTargetRow[] = [];
  for (let from = 0; ; from += 1000) {
    const page =
      (await readOrThrow<OutboxTargetRow[]>(
        () =>
          sb
            .from("channex_ari_outbox")
            .select("id, kind, room_type_id, rate_plan_id, date_from, date_to, payload, created_at, status")
            .eq("kind", kind)
            .in(kind === "availability" ? "room_type_id" : "rate_plan_id", targets)
            .in("status", statuses)
            .gt("created_at", min("created_at"))
            .lte("date_from", maxTo)
            .gte("date_to", min("date_from"))
            .order("created_at", { ascending: true })
            .order("id", { ascending: true })
            .range(from, from + 999),
        "os envios mais novos",
      )) ?? [];
    out.push(...page);
    if (page.length < 1000) return out;
  }
}

/**
 * ENVIO CRUZADO: enquanto a linha velha estava em voo (espera do limite, repetição interna), um evento mais novo pode
 * ter saído por outro envio e chegado ANTES dela. Repõe na fila o valor novo só nas datas e campos em comum, com o
 * `created_at` do evento original, para a ordem da fila continuar verdadeira.
 */
async function reassertNewer(sb: any, sent: Array<{ row: OutboxTargetRow; parts: OutboxPart[] }>): Promise<number> {
  const newer = await newerRows(sb, sent.map((s) => s.row), ["sending", "sent"]);
  const copies: Record<string, unknown>[] = [];
  const seen = new Set<string>();
  for (const { row, parts } of sent) {
    for (const o of newer.filter((n) => isNewerOverlap(n, row)) as any[]) {
      for (const p of parts) {
        const from = o.date_from > p.from ? o.date_from : p.from;
        const to = o.date_to < p.to ? o.date_to : p.to;
        const payload = Object.fromEntries(Object.entries(o.payload ?? {}).filter(([f]) => f in p.values));
        const fields = Object.keys(payload).sort().join(",");
        const key = `${o.id}:${from}:${to}:${fields}`;
        if (from > to || !fields || seen.has(key)) continue;
        seen.add(key);
        copies.push({
          kind: o.kind,
          channex_property_id: (row as any).channex_property_id,
          room_type_id: o.room_type_id,
          rate_plan_id: o.rate_plan_id,
          date_from: from,
          date_to: to,
          payload,
          dedupe_key: `${o.kind}:${targetOf(o)}:${from}:${to}:${fields}`,
          source: "reassert_newer",
          created_at: o.created_at,
        });
      }
    }
  }
  if (!copies.length) return 0;
  const { error } = await sb.from("channex_ari_outbox").insert(copies);
  if (error) throw new Error(error.message);
  return copies.length;
}

/** Uma reposição que falha mantém a linha em `sending`; passado este tempo desde a criação, vira alerta. */
const REASSERT_ALERT_MS = 60 * 60_000;

/**
 * REPOSIÇÃO QUE FALHOU (26/12/2026) não fica só no log. As linhas continuam em `sending`, que é a pendência durável: o
 * cron as retoma como envio interrompido e só segue adiante depois de repor o valor novo (`flushOnce`). Se nem esta
 * gravação passar, o prazo de `SENDING_LEASE_MS` leva ao mesmo lugar.
 */
async function holdForReassert(sb: any, rows: OutboxTargetRow[], e: unknown): Promise<void> {
  const error = e instanceof Error ? e.message : String(e);
  console.error("[channex] fila ARI: reposição do valor novo adiada", error);
  await sb
    .from("channex_ari_outbox")
    .update({ status: "sending", last_error: `reposição pendente: ${error}`.slice(0, 500), next_attempt_at: new Date(Date.now() + 60_000).toISOString() })
    .in("id", rows.map((r) => r.id));
  const { alertStuckSend } = await import("@/lib/ari-alert.server");
  for (const r of rows) {
    const since = Date.parse(r.created_at);
    if (Date.now() - since < REASSERT_ALERT_MS) continue;
    await alertStuckSend(sb, {
      key: `envio:${r.id}`,
      since,
      channexPropertyId: (r as any).channex_property_id,
      description: "Um valor antigo pode ter chegado ao Airbnb depois do valor novo. O sistema continua tentando repor o valor novo.",
      reason: error,
      metadata: { kind: r.kind, date_from: r.date_from, date_to: r.date_to },
    });
  }
}

/** Drena a outbox: 1 chamada por tipo (availability / restrictions) e propriedade com todos os itens pendentes. */
export async function flushAriOutbox(): Promise<FlushResult> {
  const first = await flushOnce();
  // Valor novo reposto depois de um envio cruzado: sai já, sem esperar o cron.
  if (!first.reasserted) return { batches: first.batches };
  const second = await flushOnce();
  return { batches: [...first.batches, ...second.batches] };
}

async function flushOnce(): Promise<FlushResult & { reasserted: number }> {
  const sb = await db();
  const result: FlushResult & { reasserted: number } = { batches: [], reasserted: 0 };
  const nowIso = new Date().toISOString();
  const pending = await readOrThrow<any[]>(
    () => sb.from("channex_ari_outbox").select("*").eq("status", "pending").lte("next_attempt_at", nowIso).order("created_at", { ascending: true }).limit(1000),
    "a fila de envios",
  );
  // Envios interrompidos: "sending" com o prazo vencido (e criado há mais que o prazo, para nunca pegar um envio
  // em andamento de versão anterior, que não marcava prazo).
  const stale = await readOrThrow<any[]>(
    () =>
      sb
        .from("channex_ari_outbox")
        .select("*")
        .eq("status", "sending")
        .lte("next_attempt_at", nowIso)
        .lte("created_at", new Date(Date.now() - SENDING_LEASE_MS).toISOString())
        .order("created_at", { ascending: true })
        .limit(200),
    "os envios interrompidos",
  );
  const rows = [...(stale ?? []), ...(pending ?? [])].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));

  // A Channex recusa (422) lotes com mais de uma propriedade: 1 chamada por tipo E por propriedade.
  const groups: Array<{ kind: "availability" | "restrictions"; items: any[] }> = [];
  for (const kind of ["availability", "restrictions"] as const) {
    const byProp = new Map<string, any[]>();
    for (const r of rows.filter((x) => x.kind === kind)) {
      const k = String(r.channex_property_id);
      byProp.set(k, [...(byProp.get(k) ?? []), r]);
    }
    for (const items of byProp.values()) groups.push({ kind, items });
  }

  // Um lote por propriedade da Channex: em paralelo (cada um é uma chamada independente).
  await Promise.all(groups.map(async ({ kind, items: groupItems }) => {
    const notSent = (items: number, error: string) => result.batches.push({ kind, items, ok: false, status: null, taskId: null, error, warnings: null });
    const batchId = crypto.randomUUID();
    // Reivindica só as linhas que ainda estão livres (outro envio simultâneo pode ter pego alguma) e marca o prazo
    // do envio: se este Worker cair no meio, o cron reenvia depois de `SENDING_LEASE_MS`.
    const { data: claimed, error: claimError } = await sb
      .from("channex_ari_outbox")
      .update({ status: "sending", batch_id: batchId, next_attempt_at: new Date(Date.now() + SENDING_LEASE_MS).toISOString() })
      .in("id", groupItems.map((r) => r.id))
      .in("status", ["pending", "sending"])
      .lte("next_attempt_at", nowIso)
      .select("id");
    if (claimError) {
      console.error("[channex] fila ARI: reserva das linhas falhou", claimError.message);
      notSent(groupItems.length, claimError.message);
      return;
    }
    const claimedIds = new Set(((claimed ?? []) as Array<{ id: string }>).map((r) => r.id));
    let mine = groupItems.filter((r) => claimedIds.has(r.id));
    if (!mine.length) return;

    // Envio interrompido, ou com a reposição pendente: o valor velho PODE ter chegado por último. Repõe o novo antes de
    // qualquer outra coisa; sem isso a linha seguiria como "já coberta" e o velho ficaria valendo.
    const interrupted = mine.filter((r) => r.status === "sending");
    if (interrupted.length) {
      try {
        result.reasserted += await reassertNewer(sb, interrupted.map((row) => ({ row, parts: [{ from: row.date_from, to: row.date_to, values: row.payload ?? {} }] })));
      } catch (e) {
        await holdForReassert(sb, interrupted, e);
        notSent(interrupted.length, "Reposição do valor novo pendente.");
        mine = mine.filter((r) => r.status !== "sending");
        if (!mine.length) return;
      }
    }

    // Só DEPOIS de reivindicar: o que chegou mais novo até aqui já vale. Sem essa leitura nada sai (falha fechada).
    let newer: OutboxTargetRow[];
    try {
      newer = await newerRows(sb, mine, ["pending", "sending", "sent"]);
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      console.error("[channex] fila ARI: envio adiado", error);
      await sb
        .from("channex_ari_outbox")
        .update({ status: "pending", last_error: error.slice(0, 500), next_attempt_at: new Date(Date.now() + 60_000).toISOString() })
        .in("id", mine.map((r) => r.id));
      notSent(mine.length, error);
      return;
    }
    const plan = mine.map((row) => ({ row, parts: uncoveredParts(row, newer) }));
    const covered = plan.filter((p) => !p.parts.length).map((p) => p.row.id);
    if (covered.length)
      await sb.from("channex_ari_outbox").update({ status: "superseded", last_error: "já coberto por evento mais novo" }).in("id", covered);
    const toSend = plan.filter((p) => p.parts.length);
    if (!toSend.length) return;
    const ids = toSend.map((p) => p.row.id);

    const values = toSend.flatMap(({ row, parts }) =>
      parts.map((p) => ({
        property_id: row.channex_property_id,
        ...(kind === "availability" ? { room_type_id: row.room_type_id } : { rate_plan_id: row.rate_plan_id }),
        date_from: p.from,
        date_to: p.to,
        ...p.values,
      })),
    );
    const sources = [...new Set(toSend.map((p) => p.row.source))].join("+");
    const res = await channexRequest({
      operation: `ari.${kind}.${sources}`,
      method: "POST",
      path: `/${kind}`,
      body: { values },
      isAri: true,
      batchId,
    });

    // Aceito, ou sem resposta clara (rede, 5xx: pode ter sido aplicado): confere se algo mais novo saiu no meio.
    if (res.ok || res.status === null || res.status >= 500) {
      try {
        result.reasserted += await reassertNewer(sb, toSend);
      } catch (e) {
        await holdForReassert(sb, toSend.map((p) => p.row), e);
        notSent(toSend.length, "Reposição do valor novo pendente.");
        return;
      }
    }

    if (res.ok) {
      await sb.from("channex_ari_outbox").update({ status: "sent", task_id: res.taskId, sent_at: new Date().toISOString(), last_error: null }).in("id", ids);
    } else {
      for (const { row: r, parts } of toSend) {
        const attempts = (r.attempts ?? 0) + 1;
        const giveUp = !res.retriable || attempts >= MAX_OUTBOX_ATTEMPTS;
        await sb
          .from("channex_ari_outbox")
          .update({
            status: giveUp ? "failed" : "pending",
            attempts,
            last_error: `${res.error ?? "erro"} ${JSON.stringify(res.json?.errors ?? "").slice(0, 500)}`,
            next_attempt_at: new Date(Date.now() + 30_000 * 2 ** attempts).toISOString(),
          })
          .eq("id", r.id);
        // Desistência: esquece o valor no calendário interno para o próximo diff reenviar (nunca fica "aplicado" sem
        // chegar à Channex). Só nas datas e campos que esta linha ainda levava.
        if (giveUp) {
          const field = kind === "availability" ? "room_type_id" : "rate_plan_id";
          for (const p of parts) {
            const reset = Object.fromEntries(Object.keys(p.values).map((k) => [k === "min_stay_arrival" ? "min_stay" : k, null]));
            await sb.from("channex_ari_calendar").update(reset).eq(field, targetOf(r)).gte("date", p.from).lte("date", p.to);
          }
        }
      }
    }
    result.batches.push({ kind, items: toSend.length, ok: res.ok, status: res.status, taskId: res.taskId, error: res.error, warnings: res.json?.meta?.warnings ? JSON.stringify(res.json.meta.warnings).slice(0, 1000) : null });
  }));
  return result;
}

// ---------------------------------------------------------------- Full sync

export type FullSyncInput = {
  propertyId: string;
  roomTypeId: string;
  ratePlanId: string;
  countOfRooms: number;
  baseRate: number;
  weekendRate: number;
  defaultMinStay: number;
};

/**
 * Full sync de 500 dias: materializa o estado (calendário interno; datas sem
 * valor usam tarifa base/fim de semana; disponibilidade descontando reservas
 * recebidas da Channex) e envia em 2 chamadas (availability + restrictions).
 */
export async function runFullSync(input: FullSyncInput, userId: string | null) {
  const sb = await db();
  const start = iso(new Date());
  const end = addDays(start, 499);

  // Fonte oficial única: resolve inclusive quartos gêmeos antes de ler ocupação.
  // Imóvel desconhecido nunca pode virar ocupação zero (risco de overbooking).
  const { imovelDoQuarto } = await import("@/lib/channex-webhook.server");
  const propertyId = await imovelDoQuarto(sb, input.roomTypeId, input.propertyId);
  if (!propertyId) throw new Error("Full sync abortado: imóvel interno do anúncio não identificado.");

  const { data: cal } = await sb.from("channex_ari_calendar").select("*").eq("rate_plan_id", input.ratePlanId).gte("date", start).lte("date", end);
  const byDate = new Map<string, Row>(((cal ?? []) as Row[]).map((r) => [r.date, r]));

  const { data: bookings, error: bookingError } = await sb
    .from("property_reservations")
    .select("checkin_date, checkout_date")
    .eq("property_id", propertyId)
    .eq("source", "channex")
    .eq("status", "confirmed")
    .gte("checkout_date", start);
  if (bookingError) throw new Error(`Full sync abortado: falha ao ler ocupação oficial: ${bookingError.message}`);
  const booked = new Map<string, number>();
  for (const b of (bookings ?? []) as any[]) {
    if (!b.checkin_date || !b.checkout_date) continue;
    for (let d = b.checkin_date; d < b.checkout_date; d = addDays(d, 1)) booked.set(d, (booked.get(d) ?? 0) + 1);
  }

  const avail: Array<{ date: string; values: Record<string, unknown> }> = [];
  const restr: Array<{ date: string; values: Record<string, unknown> }> = [];
  const upserts: Row[] = [];
  for (const date of eachDate(start, end)) {
    const cur: Row = byDate.get(date) ?? ({ date } as Row);
    const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
    const weekend = dow === 5 || dow === 6;
    const availability = cur.availability ?? Math.max(0, input.countOfRooms - (booked.get(date) ?? 0));
    const rate = cur.rate != null ? Number(cur.rate) : weekend ? input.weekendRate : input.baseRate;
    const row: Row = {
      channex_property_id: input.propertyId,
      room_type_id: input.roomTypeId,
      rate_plan_id: input.ratePlanId,
      date,
      availability,
      rate,
      min_stay: cur.min_stay ?? input.defaultMinStay,
      max_stay: cur.max_stay ?? 0,
      stop_sell: cur.stop_sell ?? false,
      closed_to_arrival: cur.closed_to_arrival ?? false,
      closed_to_departure: cur.closed_to_departure ?? false,
      updated_at: new Date().toISOString(),
    };
    upserts.push(row);
    avail.push({ date, values: { availability } });
    restr.push({
      date,
      values: {
        rate: rate.toFixed(2),
        min_stay_arrival: row.min_stay,
        max_stay: row.max_stay,
        stop_sell: row.stop_sell,
        closed_to_arrival: row.closed_to_arrival,
        closed_to_departure: row.closed_to_departure,
      },
    });
  }
  for (let i = 0; i < upserts.length; i += 250) {
    const { error } = await sb.from("channex_ari_calendar").upsert(upserts.slice(i, i + 250), { onConflict: "rate_plan_id,date" });
    if (error) throw new Error(error.message);
  }
  const items: OutboxInput[] = [
    ...toRanges(avail).map((r) => ({ kind: "availability" as const, propertyId: input.propertyId, roomTypeId: input.roomTypeId, dateFrom: r.from, dateTo: r.to, values: r.values })),
    ...toRanges(restr).map((r) => ({ kind: "restrictions" as const, propertyId: input.propertyId, ratePlanId: input.ratePlanId, dateFrom: r.from, dateTo: r.to, values: r.values })),
  ];
  await enqueueAri(items, "full_sync", userId);
  return { days: 500, from: start, to: end, ranges: items.length };
}

// ---------------------------------------------------------------- Booking ACK

/** Confirma (ACK) uma revisão de reserva. Idempotente: não reenvia se já confirmada. */
export async function ackBookingRevision(revisionId: string, bookingId: string | null) {
  const sb = await db();
  const { data: prev } = await sb.from("channex_booking_acks").select("status, attempts").eq("revision_id", revisionId).maybeSingle();
  if (prev?.status === "acked") return { ok: true, already: true };
  const res = await channexRequest({ operation: "booking.ack", method: "POST", path: `/booking_revisions/${revisionId}/ack` });
  await sb.from("channex_booking_acks").upsert(
    {
      revision_id: revisionId,
      booking_id: bookingId,
      status: res.ok ? "acked" : "failed",
      attempts: (prev?.attempts ?? 0) + 1,
      last_error: res.ok ? null : `${res.error} ${JSON.stringify(res.json ?? "").slice(0, 300)}`,
      acked_at: res.ok ? new Date().toISOString() : null,
    },
    { onConflict: "revision_id" },
  );
  return { ok: res.ok, already: false };
}
