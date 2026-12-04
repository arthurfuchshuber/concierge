/**
 * SCHEMA SENTINEL DA CHANNEX (PURO, 02/12/2026, diretiva do titular: "100% dos dados entram; qualquer campo que
 * deixar de vir ou vier mascarado alerta a equipe na hora; autocura em cadeia").
 *
 * Três peças puras, usadas pelo webhook, pelo backfill e pelos testes:
 *  1. `flattenPayload` — todo nó do payload vira um caminho (`a.b`, listas de objetos como `a[].b`) com o estado
 *     `filled` | `masked` ("***") | `empty` (null, "", [], {}). Só nomes e estados: nenhum valor sai daqui.
 *  2. `observeSchema` — confronta o retrato com o registro de caminhos já vistos (`channex_schema_registry`):
 *     devolve as linhas atualizadas, os caminhos INÉDITOS e os DESVIOS (drift) — caminho que vinha preenchido e
 *     agora veio mascarado, vazio ou ausente. Cada desvio é alertado uma vez; volta a valer quando o campo
 *     reaparece preenchido.
 *  3. `healMissing` — autocura: para cada caminho mascarado/ausente, procura o dado (a) nos nós irmãos do próprio
 *     payload (mesma chave em outro ramo ou apelido conhecido) e (b) no cadastro do anúncio (`raw_settings`). O que
 *     for recomposto sai marcado `healed: true` com a fonte anotada. Financeiro com `notes` mascaradas é recomposto
 *     pelo payload estruturado (`richReservationFields`).
 */
import { richReservationFields } from "@/lib/reservation-rich";

export type PathState = "filled" | "masked" | "empty";

const MAX_DEPTH = 6;
const MAX_PATHS = 2000;

export const isMaskedText = (s: string) => /[*•]/.test(s) && /^[*•x\s.-]*$/i.test(s.trim());

function stateOf(v: unknown): PathState {
  if (v === null || v === undefined) return "empty";
  if (typeof v === "string") {
    const t = v.trim();
    if (!t) return "empty";
    return isMaskedText(t) ? "masked" : "filled";
  }
  if (Array.isArray(v)) return v.length ? "filled" : "empty";
  if (typeof v === "object") return Object.keys(v as object).length ? "filled" : "empty";
  return "filled";
}

/** Todo nó do payload ⇒ caminho → estado. Listas de objetos unem os filhos em `chave[].filho` (o "melhor" estado vence). */
export function flattenPayload(payload: unknown): Map<string, PathState> {
  const out = new Map<string, PathState>();
  const rank: Record<PathState, number> = { filled: 2, masked: 1, empty: 0 };
  const put = (path: string, st: PathState) => {
    if (out.size >= MAX_PATHS && !out.has(path)) return;
    const prev = out.get(path);
    if (!prev || rank[st] > rank[prev]) out.set(path, st);
  };
  const walk = (v: unknown, path: string, depth: number) => {
    if (path) put(path, stateOf(v));
    if (depth >= MAX_DEPTH || !v || typeof v !== "object") return;
    if (Array.isArray(v)) {
      for (const item of v.slice(0, 50))
        if (item && typeof item === "object" && !Array.isArray(item)) walk(item, `${path}[]`, depth + 1);
      return;
    }
    for (const [k, child] of Object.entries(v as Record<string, unknown>)) {
      if (!/^[A-Za-z0-9_\-]{1,80}$/.test(k)) continue;
      // chaves dinâmicas (datas das diárias: "2026-12-03") viram um nó só, para o registro não crescer sem fim
      const key = /^\d{4}-\d{2}-\d{2}$/.test(k) ? "<data>" : /^\d+$/.test(k) ? "<n>" : k;
      walk(child, path ? `${path}.${key}`.replace(".[]", "[]") : key, depth + 1);
    }
  };
  // `[]` de listas: "rooms" + item ⇒ "rooms[]"; filhos ⇒ "rooms[].services"
  const fix = (m: Map<string, PathState>) => {
    const fixed = new Map<string, PathState>();
    for (const [p, s] of m) fixed.set(p.replace(/\.\[\]/g, "[]"), s);
    return fixed;
  };
  walk(payload && typeof payload === "object" && !Array.isArray(payload) ? expand(payload as Record<string, unknown>) : payload, "", 0);
  const res = fix(out);
  // o nó "lista[]" em si (cada item) não é um campo: some do retrato
  for (const p of [...res.keys()]) if (p.endsWith("[]")) res.delete(p);
  return res;
}

export interface SchemaEntry {
  source: string;
  path: string;
  first_seen_at: string;
  last_seen_at: string;
  filled_count: number;
  masked_count: number;
  empty_count: number;
  missing_count: number;
  last_state: PathState | "missing";
  last_filled_at: string | null;
  alerted_at: string | null;
  /** Vezes SEGUIDAS que o campo veio preenchido (zera em mascarado/vazio/ausente). Histerese do realerta. */
  filled_streak?: number;
}

export type DriftKind = "masked" | "empty" | "missing";
export interface Drift {
  path: string;
  kind: DriftKind;
  lastFilledAt: string | null;
}

/** Mínimo de vezes preenchido e proporção para considerar "vinha sempre": evita alarme por campo opcional. */
export const DRIFT_MIN_FILLED = 3;
export const DRIFT_MIN_RATIO = 0.8;

/**
 * HISTERESE DO REALERTA (04/12/2026). A Channex alterna: a primeira revisão de uma reserva nova chega com `notes` e
 * `raw_message` preenchidos e a seguinte, segundos depois, mascarada. Zerar `alerted_at` no primeiro "preenchido"
 * reabria o alerta a cada reserva nova (15 alertas de 3 campos em 2 dias). Agora o alerta só é rearmado quando o
 * campo volta ESTÁVEL: pelo menos `REARM_MIN_FILLED_STREAK` revisões seguidas preenchido E pelo menos
 * `REARM_MIN_HOURS` desde o alerta. Oscilação curta nunca gera alerta novo.
 */
export const REARM_MIN_FILLED_STREAK = 5;
export const REARM_MIN_HOURS = 24;

export function shouldRearm(alertedAt: string | null, streak: number, nowIso: string): boolean {
  if (!alertedAt) return true;
  const since = Date.parse(nowIso) - Date.parse(alertedAt);
  return streak >= REARM_MIN_FILLED_STREAK && Number.isFinite(since) && since >= REARM_MIN_HOURS * 3_600_000;
}

const parentOf = (path: string): string | null => {
  const i = path.lastIndexOf(".");
  if (i < 0) return null;
  const p = path.slice(0, i);
  return p.endsWith("[]") ? p.slice(0, -2) : p;
};

function historicallyFilled(e: SchemaEntry): boolean {
  const total = e.filled_count + e.masked_count + e.empty_count + e.missing_count;
  return e.filled_count >= DRIFT_MIN_FILLED && total > 0 && e.filled_count / total >= DRIFT_MIN_RATIO;
}

/**
 * Confronta um payload com o registro. `alerts: false` (backfill/semeadura) só aprende, nunca gera desvio.
 * Ausência só conta quando o PAI existe e está preenchido (lista vazia de serviços não acusa os filhos).
 */
export function observeSchema(
  source: string,
  registry: ReadonlyMap<string, SchemaEntry>,
  snapshot: ReadonlyMap<string, PathState>,
  nowIso: string,
  opts: { alerts?: boolean } = {},
): { updates: SchemaEntry[]; newPaths: string[]; drift: Drift[] } {
  const alerts = opts.alerts !== false;
  const updates: SchemaEntry[] = [];
  const newPaths: string[] = [];
  const drift: Drift[] = [];
  for (const [path, st] of snapshot) {
    const prev = registry.get(path);
    if (!prev) {
      newPaths.push(path);
      updates.push({
        source,
        path,
        first_seen_at: nowIso,
        last_seen_at: nowIso,
        filled_count: st === "filled" ? 1 : 0,
        masked_count: st === "masked" ? 1 : 0,
        empty_count: st === "empty" ? 1 : 0,
        missing_count: 0,
        last_state: st,
        last_filled_at: st === "filled" ? nowIso : null,
        alerted_at: null,
        filled_streak: st === "filled" ? 1 : 0,
      });
      continue;
    }
    const next: SchemaEntry = {
      ...prev,
      last_seen_at: nowIso,
      filled_count: prev.filled_count + (st === "filled" ? 1 : 0),
      masked_count: prev.masked_count + (st === "masked" ? 1 : 0),
      empty_count: prev.empty_count + (st === "empty" ? 1 : 0),
      last_state: st,
      last_filled_at: st === "filled" ? nowIso : prev.last_filled_at,
      alerted_at: prev.alerted_at,
      filled_streak: st === "filled" ? (prev.filled_streak ?? 0) + 1 : 0,
    };
    if (st === "filled" && shouldRearm(prev.alerted_at, next.filled_streak ?? 0, nowIso)) next.alerted_at = null;
    // mascarado ("***") é sinal inequívoco: basta ter vindo preenchido algumas vezes; vazio exige o histórico.
    const driftNow = st === "masked" ? prev.filled_count >= DRIFT_MIN_FILLED : historicallyFilled(prev) && prev.last_state === "filled";
    if (st !== "filled" && driftNow && !prev.alerted_at && alerts) {
      drift.push({ path, kind: st, lastFilledAt: prev.last_filled_at });
      next.alerted_at = nowIso;
    }
    updates.push(next);
  }
  for (const [path, prev] of registry) {
    if (snapshot.has(path)) continue;
    const parent = parentOf(path);
    if (parent && snapshot.get(parent) !== "filled") continue;
    const next: SchemaEntry = { ...prev, missing_count: prev.missing_count + 1, last_state: "missing", filled_streak: 0 };
    if (historicallyFilled(prev) && !prev.alerted_at && alerts && prev.last_state === "filled") {
      drift.push({ path, kind: "missing", lastFilledAt: prev.last_filled_at });
      next.alerted_at = nowIso;
    }
    updates.push(next);
  }
  return { updates, newPaths, drift };
}

/* ───────────────────────────── AUTOCURA ───────────────────────────── */

export interface HealedValue {
  path: string;
  value: unknown;
  healed: true;
  healed_from: string;
}

/** Apelidos: onde o MESMO dado costuma aparecer em outro ramo do payload ou do anúncio. */
const ALIASES: Record<string, string[]> = {
  "customer.language": ["raw_message.reservation.guest_preferred_locale", "guest_preferred_locale", "locale", "language"],
  "customer.country": ["raw_message.reservation.guest_country", "country"],
  "customer.name": ["raw_message.reservation.guest_first_name", "guest_first_name", "first_name"],
  arrival_hour: ["raw_message.reservation.check_in_datetime", "check_in_datetime"],
  "meta.listing_id": ["raw_message.reservation.listing_id", "listing_id"],
  "meta.thread_id": ["raw_message.reservation.thread_id", "thread_id"],
  ota_reservation_code: ["raw_message.reservation.confirmation_code", "confirmation_code", "unique_id"],
};

/** `raw_message` chega como TEXTO JSON: abre para o retrato e para a varredura de irmãos. */
export function expand(payload: Record<string, unknown>): Record<string, unknown> {
  const rm = payload["raw_message"];
  if (typeof rm !== "string" || !rm.trim().startsWith("{")) return payload;
  try {
    return { ...payload, raw_message: JSON.parse(rm) as unknown };
  } catch {
    return payload;
  }
}

function getPath(obj: unknown, path: string): unknown {
  let cur: unknown = obj;
  for (const part of path.split(".")) {
    if (cur === null || cur === undefined) return undefined;
    if (Array.isArray(cur)) cur = cur[0];
    if (!cur || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[part.replace(/\[\]$/, "")];
  }
  return Array.isArray(cur) && cur.length === 1 && typeof cur[0] !== "object" ? cur[0] : cur;
}

/** Primeiro valor preenchido com a chave `key` em qualquer ramo (exceto o próprio caminho). */
function findSameKey(obj: unknown, key: string, skip: string, prefix = "", depth = 0): { path: string; value: unknown } | null {
  if (!obj || typeof obj !== "object" || depth > MAX_DEPTH) return null;
  const entries = Array.isArray(obj) ? obj.map((v, i) => [String(i), v] as const) : Object.entries(obj as Record<string, unknown>);
  for (const [k, v] of entries) {
    const p = Array.isArray(obj) ? `${prefix}[]` : prefix ? `${prefix}.${k}` : k;
    if (!Array.isArray(obj) && k === key && p !== skip && stateOf(v) === "filled" && (typeof v !== "object" || v === null)) return { path: p, value: v };
  }
  for (const [k, v] of entries) {
    const p = Array.isArray(obj) ? `${prefix}[]` : prefix ? `${prefix}.${k}` : k;
    const hit = findSameKey(v, key, skip, p, depth + 1);
    if (hit) return hit;
  }
  return null;
}

/**
 * Cadeia de contingência para cada caminho mascarado/vazio/ausente:
 *  a) apelido conhecido no próprio payload → b) mesma chave em outro ramo do payload →
 *  c) apelido/mesma chave no cadastro do anúncio (`raw_settings`).
 * Notas mascaradas ⇒ financeiro recomposto pelo payload estruturado (`rooms[].services`, `meta`, `ota_commission`).
 */
export function healMissing(
  payload: Record<string, unknown> | null | undefined,
  paths: string[],
  listingSettings?: Record<string, unknown> | null,
): HealedValue[] {
  if (!payload || typeof payload !== "object") return [];
  const p = expand(payload);
  const out: HealedValue[] = [];
  const done = new Set<string>();
  for (const path of paths) {
    if (done.has(path)) continue;
    if (path === "notes") {
      const rich = richReservationFields(payload);
      // Só entra o que tem FONTE real no payload (nada de estimativa por diferença).
      const rooms = Array.isArray(payload["rooms"]) ? (payload["rooms"] as Array<Record<string, unknown>>) : [];
      const hasCleaning = rooms.some((r) =>
        (Array.isArray(r?.["services"]) ? (r["services"] as Array<Record<string, unknown>>) : []).some(
          (sv) => /^cleaning fee$/i.test(String(sv?.["type"] ?? "")) || /^cleaning fee$/i.test(String(sv?.["name"] ?? "")),
        ),
      );
      const hasDays = rooms.some((r) => r?.["days"] && typeof r["days"] === "object" && Object.keys(r["days"] as object).length > 0);
      const meta = payload["meta"] && typeof payload["meta"] === "object" ? (payload["meta"] as Record<string, unknown>) : {};
      const hasCommission = stateOf(payload["ota_commission"]) === "filled";
      const fin: Array<[string, number | null, boolean, string]> = [
        ["notes.cleaning_fee", rich.cleaning_fee, hasCleaning, "rooms[].services (Cleaning Fee)"],
        ["notes.cohost_payout", rich.cohost_payout, stateOf(meta["cohost_payout"]) === "filled", "meta.cohost_payout"],
        ["notes.listing_base_price", rich.listing_base_price, hasDays && hasCommission, "rooms[].days + ota_commission"],
        ["notes.listing_cancellation_host_fee", rich.channel_host_fee, hasCommission, "ota_commission"],
        ["notes.listing_cancellation_payout", rich.net_total, stateOf(payload["amount"]) === "filled", "amount"],
      ];
      for (const [fp, v, ok, from] of fin) if (v != null && ok) out.push({ path: fp, value: v, healed: true, healed_from: from });
      done.add(path);
      continue;
    }
    const last = path.split(/\.|\[\]\./).pop()!;
    let hit: { path: string; value: unknown } | null = null;
    for (const alias of ALIASES[path] ?? []) {
      const v = getPath(p, alias);
      if (stateOf(v) === "filled" && (typeof v !== "object" || v === null)) {
        hit = { path: alias, value: v };
        break;
      }
    }
    if (!hit) hit = findSameKey(p, last, path);
    if (!hit && listingSettings && typeof listingSettings === "object") {
      for (const alias of [path, ...(ALIASES[path] ?? [])]) {
        const v = getPath(listingSettings, alias);
        if (stateOf(v) === "filled" && (typeof v !== "object" || v === null)) {
          hit = { path: `anúncio.${alias}`, value: v };
          break;
        }
      }
      if (!hit) {
        const s = findSameKey(listingSettings, last, "");
        if (s) hit = { path: `anúncio.${s.path}`, value: s.value };
      }
    }
    if (hit) {
      out.push({ path, value: hit.value, healed: true, healed_from: hit.path });
      done.add(path);
    }
  }
  return out;
}
