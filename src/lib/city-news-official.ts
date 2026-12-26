/**
 * M7.5.42: regra do cartão de evento da rotina de notícias (decisão do titular, 26/12: "Exigir data, local e fonte
 * oficial"). Funções puras: a chamada à IA e a leitura da página ficam em city-news.functions.ts; aqui só se confere
 * o que ela devolveu contra o conteúdo lido.
 */

/** Tipos de fonte que a leitura pode devolver. Só os quatro primeiros são oficiais; ampliar exige nova decisão do titular. */
export const OFFICIAL_SOURCE_KINDS = ["organizador", "local", "bilheteria", "prefeitura"] as const;
export const OTHER_SOURCE_KINDS = ["imprensa", "rede_social", "agregador", "outro"] as const;

export const SNIPPET_MIN_CHARS = 12;

/** Caixa, acento e espaços normalizados, para comparar cidade e trecho. */
export function normalizeText(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export type EventCandidate = { category?: string | null; hasSchedule?: boolean | null; startDate?: string | null; endDate?: string | null };

/** Todo item com data ou programação específica passa pela verificação, em qualquer categoria. */
export function needsEventVerification(it: EventCandidate): boolean {
  return (it.category ?? "").toLowerCase() === "evento" || it.hasSchedule === true || !!it.startDate || !!it.endDate;
}

export type EventExtraction = {
  startDate?: unknown;
  endDate?: unknown;
  venue?: unknown;
  city?: unknown;
  sourceKind?: unknown;
  snippet?: unknown;
};

export type EventEvidence =
  | { ok: true; startDate: string | null; endDate: string | null; venue: string }
  | { ok: false; reason: "sem_data" | "sem_local" | "cidade_ausente" | "cidade_diferente" | "fonte_nao_oficial" | "sem_trecho" | "trecho_inexistente" };

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** Aceita o evento só com data explícita, local, cidade igual à do cartão, fonte oficial e trecho literal da página. */
export function evaluateEventEvidence(x: EventExtraction, page: string, cityLabel: string, isoDate: RegExp): EventEvidence {
  const start = str(x.startDate);
  const end = str(x.endDate);
  const startDate = isoDate.test(start) ? start : null;
  const endDate = isoDate.test(end) ? end : null;
  if (!startDate && !endDate) return { ok: false, reason: "sem_data" };
  const venue = str(x.venue);
  if (!venue) return { ok: false, reason: "sem_local" };
  const city = normalizeText(str(x.city));
  if (!city) return { ok: false, reason: "cidade_ausente" };
  if (city !== normalizeText(cityLabel)) return { ok: false, reason: "cidade_diferente" };
  if (!(OFFICIAL_SOURCE_KINDS as readonly string[]).includes(str(x.sourceKind))) return { ok: false, reason: "fonte_nao_oficial" };
  const snippet = normalizeText(str(x.snippet));
  if (snippet.length < SNIPPET_MIN_CHARS) return { ok: false, reason: "sem_trecho" };
  if (!normalizeText(page).includes(snippet)) return { ok: false, reason: "trecho_inexistente" };
  return { ok: true, startDate, endDate, venue: venue.slice(0, 120) };
}
