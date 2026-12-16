/**
 * PRESERVAÇÃO DO DADO REAL CONTRA A MÁSCARA DA CHANNEX (04/12/2026). A primeira revisão de uma reserva nova chega com
 * `notes` e `raw_message` preenchidos (descritivo financeiro e a reserva do Airbnb); segundos depois, outra revisão
 * da MESMA reserva chega com esses campos em "***". Sem fusão, o upsert apagava o dado real (contra a regra "nenhum
 * campo da Channex se perde").
 *
 * Escopo restrito e deliberado: só os ramos `notes` e `raw_message` (em qualquer profundidade, inclusive dentro de
 * `attributes`). Dentro deles, valor novo mascarado ("***"), nulo, vazio ou ausente NUNCA substitui valor real já
 * guardado; valor novo real e diferente substitui. Fora deles a revisão nova vale como sempre (status, datas,
 * valores, quartos), porque lá nulo ou vazio pode ser mudança legítima. Puro.
 *
 * Destino do dado preservado: o bruto (`channex_raw_records`) e `property_reservations.raw_payload`, que já são
 * fontes da equipe; na reserva, o classificador (`buildReservationPlatformData`) continua mandando financeiro e
 * contato para `ota_reservation_restricted`, nunca para a IA.
 */
import { isMaskedText } from "@/lib/channex-schema-sentinel";

export const UNMASK_KEYS: ReadonlySet<string> = new Set(["notes", "raw_message"]);

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => v !== null && typeof v === "object" && !Array.isArray(v);

const UNSAFE_KEYS: ReadonlySet<string> = new Set(["__proto__", "constructor", "prototype"]);

/** Drop executable object keys, including fresh branches and retained historical values. */
function safePayload(value: unknown, key = ""): unknown {
  if (key === "raw_message" && typeof value === "string") {
    const parsed = asJsonObject(value);
    if (parsed) {
      const clean = safePayload(parsed);
      return clean === parsed ? value : JSON.stringify(clean);
    }
  }
  if (Array.isArray(value)) {
    const clean = value.map((item) => safePayload(item));
    return clean.every((item, i) => item === value[i]) ? value : clean;
  }
  if (!isObj(value)) return value;
  const out: Obj = {};
  let changed = false;
  for (const [k, v] of Object.entries(value)) {
    if (UNSAFE_KEYS.has(k)) { changed = true; continue; }
    const clean = safePayload(v, k);
    out[k] = clean;
    if (clean !== v) changed = true;
  }
  return changed ? out : value;
}

/** Sem dado útil: ausente, nulo, texto vazio, "***", lista ou objeto vazios. */
export function isBlankOrMasked(v: unknown): boolean {
  if (v === undefined || v === null) return true;
  if (typeof v === "string") return !v.trim() || isMaskedText(v);
  if (Array.isArray(v)) return v.length === 0;
  if (isObj(v)) return Object.keys(v).length === 0;
  return false;
}

/** `raw_message` chega como TEXTO JSON na revisão e como objeto no pedido de reserva: lê os dois. */
function asJsonObject(v: unknown): Obj | null {
  if (isObj(v)) return v;
  if (typeof v !== "string" || !v.trim().startsWith("{")) return null;
  try {
    const o = JSON.parse(v) as unknown;
    return isObj(o) ? o : null;
  } catch {
    /* silent — malformed JSON payload returns null */
    return null;
  }
}

function mergeValue(current: unknown, incoming: unknown, inScope: boolean): unknown {
  if (inScope) {
    if (isBlankOrMasked(incoming)) return isBlankOrMasked(current) ? incoming : current;
    const curObj = asJsonObject(current);
    const incObj = asJsonObject(incoming);
    if (curObj && incObj) {
      const merged = mergeObjects(curObj, incObj, true);
      // devolve no formato que chegou (texto JSON continua texto JSON)
      return typeof incoming === "string" ? JSON.stringify(merged) : merged;
    }
    if (Array.isArray(current) && Array.isArray(incoming) && current.length === incoming.length)
      return incoming.map((v, i) => mergeValue(current[i], v, true));
    return incoming;
  }
  if (isObj(current) && isObj(incoming)) return mergeObjects(current, incoming, false);
  return incoming;
}

function mergeObjects(current: Obj, incoming: Obj, inScope: boolean): Obj {
  const out: Obj = { ...incoming };
  for (const [k, v] of Object.entries(incoming)) out[k] = mergeValue(current[k], v, inScope || UNMASK_KEYS.has(k));
  // dentro do ramo protegido, chave que a máscara derrubou continua com o valor real
  for (const [k, v] of Object.entries(current)) {
    if (Object.prototype.hasOwnProperty.call(incoming, k)) continue;
    if ((inScope || UNMASK_KEYS.has(k)) && !isBlankOrMasked(v)) out[k] = v;
  }
  return out;
}

/**
 * Funde a revisão que chegou com o que já estava guardado, preservando o dado real de `notes`/`raw_message`.
 * Sem nada guardado, devolve a revisão como veio. Idempotente: fundir de novo não muda o resultado.
 */
export function mergeUnmaskedChannexPayload<T>(currentPayload: unknown, incomingPayload: T): T {
  const incoming = safePayload(incomingPayload);
  const current = safePayload(currentPayload);
  if (!isObj(current) || !isObj(incoming)) return incoming as T;
  return mergeObjects(current, incoming, false) as T;
}

/** A revisão traz `notes`/`raw_message` mascarados ou vazios (em qualquer envelope)? Só então vale ler o guardado. */
export function hasMaskedSensitive(payload: unknown, depth = 0): boolean {
  if (!isObj(payload) || depth > 4) return false;
  for (const [k, v] of Object.entries(payload)) {
    if (UNMASK_KEYS.has(k) && isBlankOrMasked(v)) return true;
    if (isObj(v) && hasMaskedSensitive(v, depth + 1)) return true;
  }
  return false;
}

/**
 * Leva `notes`/`raw_message` de outra fonte real da mesma reserva (o pedido de reserva `webhook:reservation_request`,
 * cujo `payload.bms` vem sem máscara) para o envelope da revisão (`attributes` ou topo), no formato da revisão.
 */
export function overlayFromSource(target: Obj, source: { notes?: unknown; raw_message?: unknown }): Obj {
  const inAttributes = isObj(target["attributes"]);
  const base = inAttributes ? (target["attributes"] as Obj) : target;
  const rmIsText = typeof base["raw_message"] === "string";
  const shaped: Obj = {};
  if (!isBlankOrMasked(source.notes)) shaped["notes"] = source.notes;
  if (!isBlankOrMasked(source.raw_message))
    shaped["raw_message"] = rmIsText && isObj(source.raw_message) ? JSON.stringify(source.raw_message) : source.raw_message;
  const current = inAttributes ? { ...target, attributes: shaped } : shaped;
  return mergeUnmaskedChannexPayload(current, target);
}
