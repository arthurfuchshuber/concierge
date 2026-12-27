/**
 * M7.5.24 · etapa 2 — CABER NO TETO SEM PERDER CONTEXTO À TOA (puro).
 *
 * Origem (24/12/2026): com o prompt acima do teto, a cadeia tirava tudo o que é acessório E cortava o histórico para as
 * últimas 40 mensagens, de uma vez. Numa conversa de 94 mensagens a IA respondeu sem ver a queixa nem o pedido.
 *
 * Agora sai uma coisa por vez, remedindo o prompt real a cada passo: eventos da cidade, dossiês candidatos, conversa da
 * reserva emendada e, só então, as mensagens mais antigas, no MENOR número que faz caber. Nunca saem as
 * `BUDGET_HISTORY_KEEP` mais recentes nem a mensagem que originou um chamado ou uma decisão aberta. Nada é resumido. O que saiu vai declarado no prompt (só o fato) e no rastro (só números).
 */
import type { ComposeResult } from "./composer";
import type { HistoryResult } from "./history";

/** Mensagens mais recentes que nunca saem do prompt. */
export const BUDGET_HISTORY_KEEP = 40;

export type DroppedPart = "eventos" | "alternativos" | "emendada";

/** Só números e códigos fechados, para o rastro da geração. */
export interface ContextFit {
  /** Mensagens da conversa carregadas, enviadas ao modelo e retiradas (as mais antigas). */
  loaded: number;
  sent: number;
  omitted: number;
  dropped: DroppedPart[];
  /** Caracteres do prompt antes de enxugar. */
  fullChars: number;
}

export interface FitParts<D, E> {
  history: HistoryResult;
  dossiers: D;
  cityEvents: E | null;
}

export function withoutLinkedStay(h: HistoryResult): HistoryResult {
  if (h.status !== "available" || h.linkedStay === undefined) return h;
  const { linkedStay: _drop, ...rest } = h;
  return rest;
}

/** Mensagens que podem sair: fora das `BUDGET_HISTORY_KEEP` mais recentes e sem ser a origem de um caso aberto. */
function removable(h: HistoryResult, pinned: ReadonlySet<string>): string[] {
  if (h.status !== "available") return [];
  return h.entries
    .slice(0, -BUDGET_HISTORY_KEEP)
    .map((e) => e.messageId)
    .filter((id) => !pinned.has(id));
}

/** Tira as `n` mensagens mais antigas entre as que podem sair e declara quantas saíram. */
export function omitOldest(
  h: HistoryResult,
  n: number,
  pinned: ReadonlySet<string> = new Set(),
): HistoryResult {
  const out = new Set(removable(h, pinned).slice(0, n));
  if (h.status !== "available" || out.size === 0) return h;
  const entries = h.entries.filter((e) => !out.has(e.messageId));
  // antiga que ficou antes da última retirada: há uma lacuna depois dela
  const lastOut = Math.max(...h.entries.map((e, i) => (out.has(e.messageId) ? i : -1)));
  const kept = h.entries.slice(0, lastOut).filter((e) => !out.has(e.messageId)).length;
  return { ...h, entries, omittedOlder: out.size, ...(kept ? { keptForCase: kept } : {}) };
}

/** Compõe; estourou ⇒ enxuga em etapas. `fit` é `null` quando o contexto inteiro coube. */
export function composeWithinBudget<D extends { candidates?: readonly unknown[] | null } | null, E>(
  full: FitParts<D, E>,
  compose: (p: FitParts<D, E>) => ComposeResult,
  /** Mensagens que originaram casos abertos: nunca saem. */
  pinned: ReadonlySet<string> = new Set(),
): { composed: ComposeResult; fit: ContextFit | null } {
  const first = compose(full);
  if (first.kind !== "over_budget") return { composed: first, fit: null };

  const loaded = full.history.status === "available" ? full.history.entries.length : 0;
  const dropped: DroppedPart[] = [];
  const done = (composed: ComposeResult, omitted = 0) => ({
    composed,
    // sem prompt montado, nada foi ao modelo
    fit: {
      loaded,
      sent: composed.kind === "prompt" ? loaded - omitted : 0,
      omitted,
      dropped,
      fullChars: first.metrics.totalChars,
    },
  });

  let parts = full;
  let composed: ComposeResult = first;
  const accessories: Array<[DroppedPart, boolean, () => FitParts<D, E>]> = [
    ["eventos", full.cityEvents !== null, () => ({ ...parts, cityEvents: null })],
    [
      "alternativos",
      !!full.dossiers?.candidates?.length,
      () => ({ ...parts, dossiers: { ...parts.dossiers, candidates: [] } }),
    ],
    [
      "emendada",
      full.history.status === "available" && full.history.linkedStay !== undefined,
      () => ({ ...parts, history: withoutLinkedStay(parts.history) }),
    ],
  ];
  for (const [name, present, drop] of accessories) {
    if (!present) continue;
    parts = drop();
    dropped.push(name);
    composed = compose(parts);
    if (composed.kind !== "over_budget") return done(composed);
  }

  // Menor número de mensagens antigas a retirar. Busca binária: o mesmo resultado de tirar uma a uma, em poucas medidas.
  const max = removable(parts.history, pinned).length;
  if (max <= 0) return done(composed);
  const composeWithout = (n: number) =>
    compose({ ...parts, history: omitOldest(parts.history, n, pinned) });
  let best = composeWithout(max);
  if (best.kind !== "prompt") return done(best, max);
  let low = 1;
  let high = max;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    const attempt = composeWithout(mid);
    if (attempt.kind === "prompt") {
      best = attempt;
      high = mid;
    } else low = mid + 1;
  }
  return done(best, high);
}

/** Código fechado para o rastro (`blocked_detail`): nenhum texto da conversa. */
export function contextFitCode(f: ContextFit): string {
  return `contexto_enxuto:carregadas=${f.loaded};enviadas=${f.sent};retiradas=${f.omitted};sem=${f.dropped.join("+") || "nada"};caracteres=${f.fullChars}`;
}

/** Rótulo curto de cada parte no rastro. Parte sem rótulo aparece como `outros`. */
const PART_LABEL: Readonly<Record<string, string>> = {
  system: "sis",
  context: "ctx",
  dossiers: "dos",
  living_document: "vivo",
  city_events: "eve",
  guest_profile: "perfil",
  linked_stay: "emend",
  history: "hist",
  sent_after: "apos",
  correction: "corr",
};

/** Campos do item da ficha que dizem procedência ou identidade, e se repetem de item a item. */
const REPEATED_KEYS: ReadonlySet<string> = new Set(["id", "tipo", "fonte", "temporal"]);

export interface DossierSize {
  dossiers: number;
  items: number;
  /** Caracteres de tudo o que informa: rótulos, valores, notas, datas, "também em", conflitos, resolvidos, desconhecidos. */
  text: number;
  /** Caracteres dos valores que se repetem (`REPEATED_KEYS`). O resto do bloco é nome de campo e pontuação. */
  repeated: number;
}

/** Mede as fichas como vão ao modelo, já saneadas. Só conta caracteres. */
export function measureDossiers(items: ReadonlyArray<Record<string, unknown>>): DossierSize {
  const size: DossierSize = { dossiers: items.length, items: 0, text: 0, repeated: 0 };
  const walk = (v: unknown, repeated: boolean): void => {
    if (v === null || v === undefined) return;
    if (Array.isArray(v)) return v.forEach((x) => walk(x, repeated));
    if (typeof v === "object") return Object.entries(v).forEach(([k, x]) => walk(x, REPEATED_KEYS.has(k)));
    size[repeated ? "repeated" : "text"] += String(v).length;
  };
  for (const it of items) {
    for (const list of [it["entradas"], it["manuais"]]) size.items += Array.isArray(list) ? list.length : 0;
    walk(it, false);
  }
  return size;
}

/** Só medição (custo da entrada): caracteres de cada parte do que foi ao modelo. Só números, nenhum texto. */
export function contextSizeCode(sections: ReadonlyArray<{ name: string; chars: number }>, dossier: DossierSize | null = null): string {
  const sizes = new Map<string, number>();
  for (const s of sections) {
    const label = PART_LABEL[s.name] ?? "outros";
    sizes.set(label, (sizes.get(label) ?? 0) + s.chars);
  }
  if (dossier) {
    sizes.set("dosn", dossier.dossiers);
    sizes.set("dositens", dossier.items);
    sizes.set("dostxt", dossier.text);
    sizes.set("dosrep", dossier.repeated);
  }
  return `tamanho:${[...sizes].map(([k, v]) => `${k}=${v}`).join(";")}`;
}

interface SentPrompt {
  system: string;
  user: string;
}

/**
 * Só medição: o começo da nova tentativa ficou idêntico ao da primeira? `igual`, `instrucoes` ou o bloco de dados onde
 * apareceu a primeira diferença. Separa o que é nosso do que é do provedor quando a leitura não é reaproveitada.
 */
export function prefixState(first: SentPrompt, next: SentPrompt): string {
  if (first.system !== next.system) return "instrucoes";
  if (next.user.startsWith(first.user)) return "igual";
  let i = 0;
  while (i < first.user.length && first.user[i] === next.user[i]) i += 1;
  // os blocos são nossos: `<` e `>` de qualquer dado vão codificados
  const open = [...first.user.slice(0, i).matchAll(/<(\/?)([a-z_]+)[^>]*>/g)].at(-1);
  return open && !open[1] ? open[2]! : "entre_blocos";
}
