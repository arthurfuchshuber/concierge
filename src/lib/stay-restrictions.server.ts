/**
 * 8.16 — mínimo de noites e restrições por data: UMA leitura para as duas IAs. Quem chama passa o cliente: a IA do
 * painel usa o do usuário (o RLS decide o alcance) e a do hóspede, o do módulo de dados dela. Somente leitura.
 */
import {
  assessPeriod,
  buildDynamicRestrictions,
  buildOccupancy,
  DYNAMIC_READ_FAILED,
  DYNAMIC_STALE_AFTER_HOURS,
  parseStayRules,
  type CalendarRow,
  type DynamicRestrictionRow,
  type DynamicRestrictions,
  type PeriodAssessment,
  type RequestedPeriod,
  type StayRules,
} from "@/lib/guest-ai/calendar-occupancy";
import { CALENDAR_RESTRICTION_COLUMNS, cols, LISTING_STAY_RULE_COLUMNS } from "@/lib/guest-ai/data/projections";
import { effectiveListingSettings } from "@/lib/listing-writeback";

/** Só o encadeamento usado aqui (permite banco falso nos testes). */
export interface StayRulesDb {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from(table: string): any;
}

export type ListingRuleRow = {
  property_id: string | null;
  airbnb_listing_id: string | null;
  channex_channel_id?: string | null;
  sync_paused_at: string | null;
  not_found_at: string | null;
  availability_rule: unknown;
  live_availability_rules?: unknown;
};

/** Regras do anúncio ATIVO do imóvel (primeiro sem pausa nem "não encontrado"). Falha ⇒ `null` (desconhecida). */
export function rulesFrom(rows: readonly ListingRuleRow[], propertyId: string): { rules: StayRules | null; listingId: string | null; channelId: string | null } {
  const row = rows.find((r) => r.property_id === propertyId && !r.sync_paused_at && !r.not_found_at);
  // a mesma leitura do Dossiê: cópia do canal com a leitura ao vivo do Airbnb por cima
  const current = row
    ? effectiveListingSettings({ availability_rule: row.availability_rule, live_listing: { availability_rules: row.live_availability_rules } })
    : null;
  return { rules: current ? parseStayRules(current["availability_rule"]) : null, listingId: row?.airbnb_listing_id ?? null, channelId: row?.channex_channel_id ?? null };
}

/** Página da leitura do calendário dinâmico e teto de páginas (acima dele a leitura não se prova completa). */
export const DYNAMIC_PAGE_SIZE = 1000;
export const DYNAMIC_MAX_PAGES = 21; // 20 páginas cheias + a vazia que prova o fim

/**
 * Calendário DINÂMICO por data (M7.5.5): restrições de `channex_calendar_import` dos imóveis no intervalo, lidas por
 * paginação determinística até a página incompleta, mais a prova de sincronização viva de CADA imóvel. Leitura que
 * falha, ou que passa do teto sem se provar completa, marca os imóveis com `DYNAMIC_READ_FAILED`: o período nunca sai
 * confirmado (parecer do GPT, PR 442). Leitura bem-sucedida sem linhas = ausente (regra do anúncio).
 */
export async function loadDynamicRestrictions(
  db: StayRulesDb,
  propertyIds: readonly string[],
  from: string,
  to: string,
  now: Date,
): Promise<Map<string, DynamicRestrictions>> {
  const out = new Map<string, DynamicRestrictions>();
  if (propertyIds.length === 0) return out;
  const failAll = () => {
    for (const pid of propertyIds) out.set(pid, DYNAMIC_READ_FAILED);
    return out;
  };
  try {
    const cutoff = new Date(now.getTime() - DYNAMIC_STALE_AFTER_HOURS * 3_600_000).toISOString();
    // avança pelo número de linhas RECEBIDAS e só termina numa página vazia: um limite de linhas do servidor menor
    // que a página (max-rows do PostgREST) nunca é lido como fim. Ordem total = chave primária (rate_plan_id, date).
    const readAll = async (): Promise<DynamicRestrictionRow[] | null> => {
      const all: DynamicRestrictionRow[] = [];
      for (let page = 0; page < DYNAMIC_MAX_PAGES; page++) {
        const res = await db
          .from("channex_calendar_import")
          .select(cols(CALENDAR_RESTRICTION_COLUMNS))
          .in("property_id", propertyIds as string[])
          .gte("date", from)
          .lte("date", to)
          .order("property_id", { ascending: true })
          .order("date", { ascending: true })
          .order("rate_plan_id", { ascending: true })
          .range(all.length, all.length + DYNAMIC_PAGE_SIZE - 1);
        if (res.error || !Array.isArray(res.data)) return null;
        if (res.data.length === 0) return all;
        all.push(...(res.data as DynamicRestrictionRow[]));
      }
      return null; // passou do teto: não se prova completa
    };
    // prova de vida por imóvel (uma linha basta), sem disputar um limite comum entre imóveis
    const aliveOf = async (pid: string): Promise<boolean | null> => {
      const res = await db.from("channex_calendar_import").select("property_id").eq("property_id", pid).gte("synced_at", cutoff).limit(1);
      return res.error || !Array.isArray(res.data) ? null : res.data.length > 0;
    };
    const [rows, alive] = await Promise.all([readAll(), Promise.all(propertyIds.map(aliveOf))]);
    if (rows === null) return failAll();
    const byProp = new Map<string, DynamicRestrictionRow[]>();
    for (const r of rows) {
      if (!r.property_id) continue;
      const list = byProp.get(r.property_id) ?? [];
      list.push(r);
      byProp.set(r.property_id, list);
    }
    propertyIds.forEach((pid, i) => {
      const dyn = buildDynamicRestrictions(byProp.get(pid) ?? [], now);
      if (!dyn) return; // leitura completa sem linhas: ausente
      // sincronização viva = alguma gravação recente do imóvel (um valor antigo pode estar certo: não mudou)
      out.set(pid, alive[i] === null ? DYNAMIC_READ_FAILED : { ...dyn, fresh: alive[i] === true });
    });
  } catch {
    return failAll();
  }
  return out;
}

/** Regras do anúncio com o calendário dinâmico do intervalo (se houver). */
export function withDynamic(rules: StayRules | null, dyn: DynamicRestrictions | undefined): StayRules | null {
  return rules && dyn ? { ...rules, dynamic: dyn } : rules;
}

const LISTINGS_READ_LIMIT = 400;

/**
 * O período como UMA estadia, em vários imóveis, com a mesma avaliação que a IA do hóspede faz. `rows` são as ocupações
 * já lidas por quem chama. `null` = as regras do anúncio não foram lidas por inteiro: ninguém afirma o mínimo.
 */
export async function assessStayAcrossProperties(
  db: StayRulesDb,
  i: { propertyIds: readonly string[]; period: RequestedPeriod; rows: readonly CalendarRow[]; today: string; now: Date },
): Promise<Map<string, PeriodAssessment> | null> {
  const [listings, dynamic] = await Promise.all([
    db.from("property_listing_raw_data").select(cols(LISTING_STAY_RULE_COLUMNS)).in("property_id", i.propertyIds as string[]).limit(LISTINGS_READ_LIMIT),
    loadDynamicRestrictions(db, i.propertyIds, i.period.checkin, i.period.checkout, i.now),
  ]);
  if (listings.error || !Array.isArray(listings.data) || listings.data.length >= LISTINGS_READ_LIMIT) return null;
  return new Map(
    i.propertyIds.map((id) => {
      const rules = withDynamic(rulesFrom(listings.data as ListingRuleRow[], id).rules, dynamic.get(id));
      const occ = buildOccupancy(i.rows, { propertyId: id, today: i.today, windowStart: i.period.checkin, windowEnd: i.period.checkout });
      return [id, assessPeriod(occ, i.period, rules)] as const;
    }),
  );
}
