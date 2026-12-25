// M3.1: forma comum dos fatos do anúncio para as duas IAs. PURO: sem banco, rede, relógio global, prompt ou modelo.
// Aqui se diz o que o dado SIGNIFICA; não se autoriza nada (credencial = D9, valor cobrável = `authorized-values.ts`,
// data livre = calendário).

import { isSyncFresh } from "@/lib/listing-commercial-facts";
import { effectiveListingSettings } from "@/lib/listing-writeback";

/**
 * - `confirmed`: a fonte traz o valor, válido e atual;
 * - `absent`: leitura COMPLETA e válida, e o item não existe no anúncio;
 * - `unknown`: não deu para saber (leitura falhou, campo faltando, nulo ou inválido);
 * - `conflict`: a própria fonte se contradiz;
 * - `stale`: sincronização vencida, pausada, ou anúncio removido;
 * - `not_visible`: quem pergunta não tem acesso à fonte.
 * Só `confirmed` carrega `value`. Ausente e desconhecido nunca viram zero nem "não".
 */
export type FactState = "confirmed" | "absent" | "unknown" | "conflict" | "stale" | "not_visible";

type Provenance = {
  /** Caminho exato do dado na fonte. */
  source: string;
  /** Quando a FONTE foi sincronizada (`synced_at`), nunca a hora desta leitura. `null` = não se sabe. */
  observedAt: string | null;
  evidence: string[];
};

export type ContractFact<T> =
  | (Provenance & { state: "confirmed"; value: T })
  | (Provenance & {
      state: Exclude<FactState, "confirmed">;
      /** Só em listas: os itens que se provaram mesmo com a leitura incompleta. Nunca a lista inteira. */
      proven?: T;
    });

/** O que o carregador de cada IA leu do anúncio. Quem prova posse e acesso é o carregador, nunca este núcleo. */
export type ListingReading = {
  /** `property_listing_raw_data.raw_settings` (cópia do canal + `live_listing`). */
  rawSettings: unknown;
  /** `property_listing_raw_data.synced_at`. */
  syncedAt: string | null | undefined;
  /** Referência temporal explícita. */
  now: Date;
  syncPaused?: boolean;
  /** O anúncio não foi mais encontrado no Airbnb (`not_found_at`). */
  removed?: boolean;
  readFailed?: boolean;
  /** A pessoa não enxerga a fonte. Leitura vazia por permissão tem de chegar aqui, nunca como ausência. */
  notVisible?: boolean;
};

export type Block = "availability_rule" | "pricing_setting" | "booking_setting";
export type Obj = Record<string, unknown>;

export const asObj = (v: unknown): Obj | null =>
  v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : null;

const LIVE_BLOCK: Record<Block, string> = {
  availability_rule: "availability_rules",
  pricing_setting: "pricing_settings",
  booking_setting: "booking_settings",
};

type Blocked = { state: "unknown" | "stale" | "not_visible"; why: string };

/** Motivo que impede afirmar QUALQUER fato desta leitura. `null` = leitura utilizável. */
function blockedBy(r: ListingReading): Blocked | null {
  if (r.notVisible) return { state: "not_visible", why: "no_access" };
  if (r.readFailed) return { state: "unknown", why: "read_failed" };
  if (!asObj(r.rawSettings)) return { state: "unknown", why: "listing_missing" };
  if (r.removed) return { state: "stale", why: "listing_removed" };
  if (r.syncPaused) return { state: "stale", why: "sync_paused" };
  if (!isSyncFresh(r.syncedAt, r.now)) return { state: "stale", why: "sync_stale_or_invalid" };
  return null;
}

/** Resultado da interpretação de um valor PRESENTE e não nulo. */
export type Parsed<T> =
  | { ok: true; value: T; evidence?: string[] }
  | { ok: false; state: "absent" | "unknown" | "conflict"; why: string; proven?: T };

export type ListingView = {
  blocked: Blocked | null;
  /** Configurações vigentes: leitura ao vivo do Airbnb por cima da cópia do canal. */
  settings: Obj;
  observedAt: string | null;
  sourceOf: (block: Block, key: string) => string;
  /** Lê um campo. Ausente ou nulo ⇒ `unknown`; o resto é decidido por `parse`. */
  read: <T>(block: Block, key: string, parse: (v: unknown) => Parsed<T>) => ContractFact<T>;
};

export function listingView(r: ListingReading): ListingView {
  const blocked = blockedBy(r);
  const settings = effectiveListingSettings(r.rawSettings) as Obj;
  const live = asObj(asObj(r.rawSettings)?.["live_listing"]);
  const observedAt = r.syncedAt ?? null;
  const sourceOf = (block: Block, key: string) => {
    const liveBlock = asObj(live?.[LIVE_BLOCK[block]]);
    return liveBlock && key in liveBlock
      ? `raw_settings.live_listing.${LIVE_BLOCK[block]}.${key}`
      : `raw_settings.${block}.${key}`;
  };
  const read = <T>(
    block: Block,
    key: string,
    parse: (v: unknown) => Parsed<T>,
  ): ContractFact<T> => {
    const source = sourceOf(block, key);
    if (blocked) return { state: blocked.state, source, observedAt, evidence: [blocked.why] };
    const v = asObj(settings[block])?.[key];
    if (v === undefined)
      return { state: "unknown", source, observedAt, evidence: ["field_missing"] };
    if (v === null) return { state: "unknown", source, observedAt, evidence: ["field_null"] };
    const p = parse(v);
    if (p.ok)
      return {
        state: "confirmed",
        value: p.value,
        source,
        observedAt,
        evidence: p.evidence ?? ["field_valid"],
      };
    return {
      state: p.state,
      source,
      observedAt,
      evidence: [p.why],
      ...(p.proven !== undefined ? { proven: p.proven } : {}),
    };
  };
  return { blocked, settings, observedAt, sourceOf, read };
}

export const invalid = { ok: false, state: "unknown", why: "value_invalid" } as const;

/** Inteiro dentro do limite inferior; texto numérico não é aceito (a fonte entrega número). */
export const intFrom =
  (min: number) =>
  (v: unknown): Parsed<number> =>
    typeof v === "number" && Number.isInteger(v) && v >= min ? { ok: true, value: v } : invalid;
