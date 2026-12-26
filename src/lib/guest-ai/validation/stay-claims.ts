/**
 * M7.5.20, parte 2 (25/12/2026): a IA DECLARA o que a resposta diz sobre as noites deste imóvel e o código CONFERE no
 * calendário. A leitura por palavras (`accusedClauses`) deixa de julgar sentido: ela só acusa, e a declaração, pedida na
 * nova tentativa que já existe, é o que pode desfazer a acusação.
 *
 * Ligada por padrão desde a M7.5.57 (26/12/2026, titular: corrigir toda trava que decide por palavra);
 * `GUEST_AI_STAY_CLAIMS=off` desliga. Só na nova tentativa que segue uma acusação; os outros turnos ficam idênticos.
 *
 * Regras:
 *  - só duas afirmações: `free` (disse que está livre, ofereceu ou sugeriu) e `occupied` (disse que não dá);
 *  - `free` exige TODAS as noites do período livres; uma ocupada barra, mesmo sem nenhuma acusação por palavras;
 *  - `occupied` só desfaz a acusação da noite que o calendário confirma, e com o trecho literal em que a resposta avisa,
 *    que precisa estar FORA das orações acusadas (a frase que oferece não serve de prova de que avisou);
 *  - declaração ausente, malformada ou falsa não isenta nada.
 * Só este imóvel: outra acomodação segue conferida pelo registro de unidades. Puro.
 */
import {
  accusedClauses,
  addDays,
  foldReply,
  type CollisionCalendar,
} from "@/lib/guest-ai/calendar-occupancy";

export const STAY_CLAIM_STATES = ["free", "occupied"] as const;
export type StayClaimState = (typeof STAY_CLAIM_STATES)[number];

/** Só `off` desliga: segredo ausente ou com valor estranho não devolve a decisão à leitura por palavras. */
export function stayClaimsEnabled(env: Record<string, string | undefined>): boolean {
  return (env["GUEST_AI_STAY_CLAIMS"] ?? "").trim().toLowerCase() !== "off";
}

export interface StayClaim {
  says: StayClaimState;
  /** AAAA-MM-DD; a noite de `checkout` não faz parte. */
  checkin: string;
  checkout: string;
  /** Trecho literal da resposta em que isso é dito. */
  quote: string;
}

export const STAY_CLAIM_LIMITS = {
  maxClaims: 6,
  maxNights: 31,
  quoteMinChars: 8,
  quoteMaxChars: 200,
} as const;

const KEYS: readonly string[] = ["says", "checkin", "checkout", "quote"];

const isDate = (v: unknown): v is string =>
  typeof v === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) &&
  new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;

/** Só a forma. Um item inválido invalida a lista inteira (`null`): declaração pela metade não isenta. */
export function parseStayClaims(raw: unknown): StayClaim[] | null {
  if (!Array.isArray(raw) || raw.length > STAY_CLAIM_LIMITS.maxClaims) return null;
  const out: StayClaim[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    const o = item as Record<string, unknown>;
    if (!Object.keys(o).every((k) => KEYS.includes(k))) return null; // chave ausente cai na conferência do valor
    const { says, checkin, checkout } = o;
    if (says !== "free" && says !== "occupied") return null;
    if (!isDate(checkin) || !isDate(checkout) || checkin >= checkout) return null;
    if (addDays(checkin, STAY_CLAIM_LIMITS.maxNights) < checkout) return null;
    const quote = typeof o.quote === "string" ? o.quote.trim() : "";
    if (
      quote.length < STAY_CLAIM_LIMITS.quoteMinChars ||
      quote.length > STAY_CLAIM_LIMITS.quoteMaxChars
    )
      return null;
    out.push({ says, checkin, checkout, quote });
  }
  return out;
}

export interface StayClaimsCheck {
  ok: boolean;
  /** Noites acusadas que nenhuma declaração válida explicou. */
  unexplained: string[];
  /** Noites de terceiro dentro de um período que a IA declarou livre. */
  offeredOccupied: string[];
  /** Noites acusadas que a declaração, conferida, desfez (vai ao rastro para acompanhar casos reais). */
  cleared: string[];
}

const flat = (s: string) => foldReply(s).replace(/\s+/g, " ").trim();

/** Noites de terceiro em [checkin, checkout). Mesma leitura da trava: reserva do próprio hóspede não conta. */
function takenNights(claim: StayClaim, occ: CollisionCalendar): string[] {
  const own = occ.ownConfirmedStay;
  const nights: string[] = [];
  for (let d = claim.checkin; d < claim.checkout; d = addDays(d, 1)) {
    if (d < occ.windowStart || d > occ.windowEnd) continue; // não consultada: nada se afirma
    if (own && own.checkin <= d && d < own.checkout) continue;
    if (occ.occupiedRanges.some((r) => !r.sameGuest && r.checkin <= d && d < r.checkout))
      nights.push(d);
  }
  return nights;
}

/**
 * `wholePeriod`: acusar também as noites do meio do período escrito. DESLIGADO no turno: na medição em sombra de
 * 25/12/2026 (654 respostas) só acusou respostas corretas. O período declarado `free` é conferido noite a noite sempre.
 *
 * Confere a resposta com a declaração. `claims: null` = ausente ou inválida. Sem calendário não há o que conferir. */
export function checkStayClaims(
  reply: string,
  claims: readonly StayClaim[] | null,
  occ: CollisionCalendar | null | undefined,
  { wholePeriod = false }: { wholePeriod?: boolean } = {},
): StayClaimsCheck {
  if (!occ) return { ok: true, unexplained: [], offeredOccupied: [], cleared: [] };
  const accused = accusedClauses(reply, occ, wholePeriod);
  const text = flat(reply);
  const accusedText = accused.map((a) => flat(a.clause));
  const list = claims ?? [];
  const offered = new Set(
    list.filter((c) => c.says === "free").flatMap((c) => takenNights(c, occ)),
  );
  const explained = new Set(
    list
      .filter((c) => {
        if (c.says !== "occupied") return false;
        const quote = flat(c.quote).replace(/[.!?;]+$/, "");
        return (
          text.includes(quote) && !accusedText.some((a) => a.includes(quote) || quote.includes(a))
        );
      })
      .flatMap((c) => takenNights(c, occ)),
  );
  const nights = [...new Set(accused.flatMap((a) => a.nights))].sort();
  const unexplained = nights.filter((n) => !explained.has(n));
  const offeredOccupied = [...offered].sort();
  return {
    ok: unexplained.length === 0 && offeredOccupied.length === 0,
    unexplained,
    offeredOccupied,
    cleared: nights.filter((n) => explained.has(n) && !offered.has(n)),
  };
}
