/**
 * M7.5.18 — ESPERA ADAPTATIVA DO AIRBNB (decisão do titular de 24/12/2026: adaptativa, teto 20 s, só Airbnb). Puro.
 *
 * O LOTE junta as mensagens seguidas do hóspede que serão respondidas juntas. Origem imutável dos prazos:
 * `first_lot_at` (chegada durável da 1ª mensagem do lote). Base = 12 s, teto absoluto = 20 s; o relógio nunca é
 * reiniciado por mensagem nova. No fim da base há UMA extensão, até o teto, e só por sinal ESTRUTURAL (nunca lê
 * o texto do hóspede):
 *  - S1: outra mensagem do hóspede chegou no último terço da base (indício de digitação em curso);
 *  - S2: a própria mensagem-gatilho demorou mais de 8 s para chegar (T_recebimento − `inserted_at` do Airbnb):
 *    outras podem estar em trânsito. Ausente, ilegível, negativo, futuro, acima de 600 s ou exatamente 8 s ⇒ falso.
 * O código só decide QUANDO gerar; o modelo continua decidindo O QUE dizer. O guia do hóspede não usa isto.
 */

export const LOT_BASE_MS = 12_000;
export const LOT_CEILING_MS = 20_000;
export const S1_LAST_THIRD_MS = LOT_BASE_MS - LOT_BASE_MS / 3; // 8 s
export const S2_DELAY_MS = 8_000;
export const S2_MAX_DELAY_MS = 600_000;

/** Atraso (ms) entre o envio no Airbnb e o recebimento durável, ou `null` se o carimbo não é confiável. */
export function measureWebhookDelayMs(insertedAt: unknown, receivedAtMs: number): number | null {
  if (typeof insertedAt !== "string" || insertedAt.trim() === "" || !Number.isFinite(receivedAtMs)) return null;
  // o Airbnb manda sem fuso ("2026-12-23T21:59:11.000000"): é UTC
  const raw = insertedAt.trim();
  const iso = /(?:Z|[+-]\d{2}:?\d{2})$/.test(raw) ? raw : `${raw}Z`;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  const d = receivedAtMs - t;
  if (d < 0) return null; // carimbo no futuro
  if (d > S2_MAX_DELAY_MS) return null;
  return d;
}

/** S2: atraso próprio da mensagem-gatilho estritamente acima de 8 s. */
export const isLateWebhook = (delayMs: number | null): boolean => delayMs !== null && delayMs > S2_DELAY_MS;

/** S1: alguma outra mensagem do hóspede chegou no último terço da base (de 8 s a 12 s após `first_lot_at`). */
export function arrivedInLastThird(firstLotMs: number, otherArrivalsMs: readonly number[]): boolean {
  const from = firstLotMs + S1_LAST_THIRD_MS;
  const to = firstLotMs + LOT_BASE_MS;
  return otherArrivalsMs.some((a) => Number.isFinite(a) && a >= from && a <= to);
}

export type WaitReason = "invalid_clock" | "base" | "extension_s1" | "extension_s2" | "extension_s1_s2" | "ceiling" | "already_extended";
export type WaitDecision =
  | { action: "wait"; untilMs: number; reason: WaitReason }
  | { action: "proceed"; reason: WaitReason };

export interface WaitInput {
  nowMs: number;
  firstLotMs: number;
  /** S1 já calculado sobre as chegadas do lote. */
  s1: boolean;
  /** S2 da mensagem-gatilho do worker atual. */
  s2: boolean;
  /** A única extensão já foi usada neste lote. */
  extended: boolean;
}

/**
 * Chamada em loop pelo worker: devolve até quando dormir ou que já pode gerar. Nunca passa de `first_lot_at + 20 s`,
 * nunca estende duas vezes e ignora quantas mensagens novas chegaram (isso é problema da versão do lote, não do relógio).
 */
export function decideWait(i: WaitInput): WaitDecision {
  // relógio inválido (NaN, infinito, ausente): nunca devolve prazo não finito nem segura a resposta; gera já
  if (!Number.isFinite(i.nowMs) || !Number.isFinite(i.firstLotMs)) return { action: "proceed", reason: "invalid_clock" };
  const base = i.firstLotMs + LOT_BASE_MS;
  const ceiling = i.firstLotMs + LOT_CEILING_MS;
  if (i.nowMs < base) return { action: "wait", untilMs: base, reason: "base" };
  if (i.nowMs >= ceiling) return { action: "proceed", reason: "ceiling" };
  if (i.extended) return i.nowMs < ceiling ? { action: "wait", untilMs: ceiling, reason: "already_extended" } : { action: "proceed", reason: "ceiling" };
  if (i.s1 || i.s2) {
    const reason: WaitReason = i.s1 && i.s2 ? "extension_s1_s2" : i.s1 ? "extension_s1" : "extension_s2";
    return { action: "wait", untilMs: ceiling, reason };
  }
  return { action: "proceed", reason: "base" };
}
