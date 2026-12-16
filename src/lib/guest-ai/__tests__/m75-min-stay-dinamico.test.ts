/**
 * M7.5.5 · mínimo de noites do calendário DINÂMICO (caso T., Studio 101/103, registrado em 13/12/2026: a IA disse
 * "mínimo de 2 noites" e ofereceu "alinhar com a equipe" uma diária avulsa, quando o calendário do dia já tinha
 * `min_stay = 1`). Oráculo do parecer do GPT de 16/12: dinâmico válido prevalece; ausente ou desatualizado cai na
 * regra do anúncio, identificada; contraditório nunca vira regra escolhida em silêncio; `closed_to_arrival`,
 * `closed_to_departure` e `stop_sell` são sinais separados. Textos sintéticos, sem dado pessoal.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  assessPeriod,
  buildDynamicRestrictions,
  buildOccupancy,
  DYNAMIC_STALE_AFTER_HOURS,
  periodFactValue,
  resolveStayRestrictions,
  type DynamicRestrictionRow,
  type StayRules,
} from "@/lib/guest-ai/calendar-occupancy";
import { DYNAMIC_MAX_PAGES, DYNAMIC_PAGE_SIZE, fetchPropertyOccupancy } from "@/lib/guest-ai/data/property-calendar.server";
import { CALENDAR_RESTRICTION_COLUMNS } from "@/lib/guest-ai/data/projections";
import { issue } from "@/lib/guest-ai/trust";
import type { ValidatedTurn } from "@/lib/guest-ai/types";

const NOW = new Date("2026-12-16T22:00:00Z");
const TODAY = "2026-12-16";
const P = "studio-101";
const STATIC: StayRules = { defaultMinNights: 2, seasonal: [], dayOfWeekMin: null, maxDaysNotice: 365 };
const row = (date: string, over: Partial<DynamicRestrictionRow> = {}): DynamicRestrictionRow => ({
  property_id: P,
  rate_plan_id: "rp1",
  date,
  min_stay: 1,
  closed_to_arrival: false,
  closed_to_departure: false,
  stop_sell: false,
  synced_at: "2026-12-16T21:00:00Z",
  ...over,
});
const days = (from: string, n: number, over: Partial<DynamicRestrictionRow> = {}) =>
  Array.from({ length: n }, (_, i) => row(new Date(Date.parse(`${from}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10), over));
const withDyn = (rows: DynamicRestrictionRow[], now = NOW): StayRules => ({ ...STATIC, dynamic: buildDynamicRestrictions(rows, now) });
const occ = buildOccupancy([], { propertyId: P, today: TODAY, windowStart: TODAY, windowEnd: "2027-03-01" });
const one = (checkin: string, checkout: string) => ({ checkin, checkout, nights: Math.round((Date.parse(checkout) - Date.parse(checkin)) / 86_400_000) });

describe("M7.5.5 · oráculo do mínimo de noites dinâmico", () => {
  it("CASO T.: anúncio diz 2 noites, calendário do dia diz 1 ⇒ 1 noite é reservável, com origem e divergência registradas", () => {
    const a = assessPeriod(occ, one("2026-12-20", "2026-12-21"), withDyn(days("2026-12-18", 10)));
    expect(a).toMatchObject({ minNights: 1, meetsMinNights: true, bookable: "sim", minNightsOrigin: "calendario_dinamico", dynamicState: "valida", staticMinNights: 2 });
    const f = periodFactValue(a);
    expect(f.minimo_noites_na_chegada).toBe(1);
    expect(f.origem_do_minimo).toBe("calendário do anúncio para essa data");
    // par contrastivo: SEM o calendário dinâmico, a mesma noite fica abaixo do mínimo (comportamento antigo)
    expect(assessPeriod(occ, one("2026-12-20", "2026-12-21"), STATIC)).toMatchObject({ minNights: 2, bookable: "nao" });
  });

  it("dinâmico 2 com regra do anúncio 1 ⇒ vale 2 (o dinâmico prevalece nos dois sentidos)", () => {
    const rules = { ...withDyn(days("2026-12-18", 10, { min_stay: 2 })), defaultMinNights: 1 };
    expect(assessPeriod(occ, one("2026-12-20", "2026-12-21"), rules)).toMatchObject({ minNights: 2, bookable: "nao", staticMinNights: 1 });
    expect(assessPeriod(occ, one("2026-12-20", "2026-12-22"), rules)).toMatchObject({ minNights: 2, bookable: "sim" });
  });

  it("closed_to_arrival na chegada ⇒ não reservável, com o motivo", () => {
    const rows = days("2026-12-18", 10).map((r) => (r.date === "2026-12-20" ? { ...r, closed_to_arrival: true } : r));
    const a = assessPeriod(occ, one("2026-12-20", "2026-12-22"), withDyn(rows));
    expect(a.bookable).toBe("nao");
    expect(a.calendarBlocks).toEqual(["fechado_para_chegada"]);
    expect(periodFactValue(a).motivo_nao_reservavel).toBe("o anúncio não aceita chegada nessa data");
    // contrastivo: a mesma restrição num dia do MEIO não impede (só vale para a chegada)
    const mid = days("2026-12-18", 10).map((r) => (r.date === "2026-12-21" ? { ...r, closed_to_arrival: true } : r));
    expect(assessPeriod(occ, one("2026-12-20", "2026-12-22"), withDyn(mid)).bookable).toBe("sim");
  });

  it("closed_to_departure na saída ⇒ não reservável; stop_sell em qualquer noite ⇒ não reservável", () => {
    const ctd = days("2026-12-18", 10).map((r) => (r.date === "2026-12-22" ? { ...r, closed_to_departure: true } : r));
    expect(assessPeriod(occ, one("2026-12-20", "2026-12-22"), withDyn(ctd))).toMatchObject({ bookable: "nao", calendarBlocks: ["fechado_para_saida"] });
    const ss = days("2026-12-18", 10).map((r) => (r.date === "2026-12-21" ? { ...r, stop_sell: true } : r));
    expect(assessPeriod(occ, one("2026-12-20", "2026-12-23"), withDyn(ss))).toMatchObject({ bookable: "nao", calendarBlocks: ["venda_fechada"] });
    // stop_sell na noite da SAÍDA não é noite do período
    const ssOut = days("2026-12-18", 10).map((r) => (r.date === "2026-12-23" ? { ...r, stop_sell: true } : r));
    expect(assessPeriod(occ, one("2026-12-20", "2026-12-23"), withDyn(ssOut)).bookable).toBe("sim");
  });

  it("dinâmico ausente para a data ⇒ regra do anúncio, identificada", () => {
    const a = assessPeriod(occ, one("2027-01-10", "2027-01-11"), withDyn(days("2026-12-18", 10)));
    expect(a).toMatchObject({ minNights: 2, minNightsOrigin: "regra_do_anuncio", dynamicState: "ausente", bookable: "nao" });
    expect(periodFactValue(a).origem_do_minimo).toBe("regra geral do anúncio");
    // data presente mas sem mínimo no calendário ⇒ também cai na regra do anúncio
    const r = resolveStayRestrictions(withDyn(days("2026-12-18", 10, { min_stay: null })), one("2026-12-20", "2026-12-22"));
    expect(r).toMatchObject({ minNights: 2, minNightsOrigin: "regra_do_anuncio", dynamicState: "ausente" });
  });

  it("dinâmico desatualizado ⇒ não é apresentado como regra atual: mínimo do anúncio e nunca 'sim' confirmado", () => {
    const old = new Date(NOW.getTime() + (DYNAMIC_STALE_AFTER_HOURS + 1) * 3_600_000);
    const rules = withDyn(days("2026-12-18", 10), old);
    expect(rules.dynamic!.fresh).toBe(false);
    const a = assessPeriod({ ...occ }, one("2026-12-20", "2026-12-22"), rules);
    expect(a).toMatchObject({ minNights: 2, minNightsOrigin: "regra_do_anuncio", dynamicState: "desatualizada", bookable: "desconhecido" });
    expect(String(periodFactValue(a).regras_de_estadia_no_calendario)).toContain("sem sincronização recente");
  });

  it("planos de tarifa com mínimos diferentes na mesma data ⇒ contraditório: mínimo desconhecido, sem escolher em silêncio", () => {
    const rows = [...days("2026-12-18", 10), row("2026-12-20", { rate_plan_id: "rp2", min_stay: 3 })];
    const a = assessPeriod(occ, one("2026-12-20", "2026-12-22"), withDyn(rows));
    expect(a).toMatchObject({ minNights: null, meetsMinNights: null, bookable: "desconhecido", dynamicState: "contraditoria" });
    expect(String(periodFactValue(a).regras_de_estadia_no_calendario)).toContain("não afirme o mínimo");
    // planos IGUAIS não são contradição
    const same = [...days("2026-12-18", 10), row("2026-12-20", { rate_plan_id: "rp2" })];
    expect(assessPeriod(occ, one("2026-12-20", "2026-12-22"), withDyn(same)).dynamicState).toBe("valida");
  });

  it("divergência num sinal não apaga os outros: bloqueio de um plano continua valendo; sinal divergente impede confirmar", () => {
    // plano 2 diverge só no stop_sell de uma noite do meio: o período não pode sair "sim"
    const divSs = [...days("2026-12-18", 10), row("2026-12-21", { rate_plan_id: "rp2", stop_sell: true })];
    const a = assessPeriod(occ, one("2026-12-20", "2026-12-23"), withDyn(divSs));
    expect(a).toMatchObject({ minNights: 1, dynamicState: "valida", bookable: "desconhecido", divergentCalendarBlocks: ["venda_fechada"] });
    expect(String(periodFactValue(a).restricoes_incertas)).toContain("não confirme");
    // mínimo divergente na chegada + chegada FECHADA nos dois planos ⇒ o bloqueio comum continua valendo ("nao")
    const cta = [
      ...days("2026-12-18", 10).map((r) => (r.date === "2026-12-20" ? { ...r, closed_to_arrival: true } : r)),
      row("2026-12-20", { rate_plan_id: "rp2", min_stay: 3, closed_to_arrival: true }),
    ];
    expect(assessPeriod(occ, one("2026-12-20", "2026-12-23"), withDyn(cta))).toMatchObject({
      dynamicState: "contraditoria",
      minNights: null,
      bookable: "nao",
      calendarBlocks: ["fechado_para_chegada"],
    });
    // a plataforma já aceitou: divergência não rebaixa
    expect(assessPeriod(occ, one("2026-12-20", "2026-12-23"), withDyn(divSs), { platformAccepted: true }).bookable).toBe("sim");
  });

  it("fronteiras: mínimo é o da CHEGADA (noites seguintes com mínimos diferentes não contam), virada de mês e último dia sincronizado", () => {
    const rows = days("2026-12-28", 7).map((r, i) => ({ ...r, min_stay: i === 0 ? 3 : 1 }));
    expect(assessPeriod(occ, one("2026-12-28", "2026-12-30"), withDyn(rows))).toMatchObject({ minNights: 3, bookable: "nao" });
    expect(assessPeriod(occ, one("2026-12-29", "2027-01-02"), withDyn(rows))).toMatchObject({ minNights: 1, bookable: "sim" });
    // chegada no último dia sincronizado: a saída fica fora do calendário (sem sinal de saída, que não é inventado)
    expect(assessPeriod(occ, one("2027-01-03", "2027-01-05"), withDyn(rows))).toMatchObject({ minNights: 1, bookable: "sim", dynamicState: "valida" });
  });

  it("consulta do próprio Airbnb (a plataforma já aceitou as datas) continua com a palavra final", () => {
    const rows = days("2026-12-18", 10).map((r) => (r.date === "2026-12-20" ? { ...r, closed_to_arrival: true, min_stay: 5 } : r));
    expect(assessPeriod(occ, one("2026-12-20", "2026-12-22"), withDyn(rows), { platformAccepted: true })).toMatchObject({ bookable: "sim", platformAccepted: true });
  });

  it("noite ocupada no nosso calendário continua não reservável, mesmo com o dinâmico permitindo", () => {
    const busy = buildOccupancy([{ id: "x", property_id: P, status: "confirmed", checkin_date: "2026-12-20", checkout_date: "2026-12-21" }] as never, {
      propertyId: P,
      today: TODAY,
      windowStart: TODAY,
      windowEnd: "2027-03-01",
    });
    expect(assessPeriod(busy, one("2026-12-20", "2026-12-21"), withDyn(days("2026-12-18", 10))).bookable).toBe("nao");
  });
});

/** Banco falso com os filtros do carregador (eq, is, in, gt, gte, lt, lte, order, limit, maybeSingle). */
function fakeDb(tables: Record<string, Array<Record<string, unknown>>>, opts: { failAlive?: boolean; failRows?: boolean; maxRows?: number } = {}) {
  const calls: Array<{ table: string; select: string; range?: [number, number] }> = [];
  return {
    calls,
    db: {
      from(table: string) {
        const call: { table: string; select: string; range?: [number, number] } = { table, select: "" };
        calls.push(call);
        const f: Array<(r: Record<string, unknown>) => boolean> = [];
        const rows = () => (tables[table] ?? []).filter((r) => f.every((x) => x(r)));
        const q: Record<string, unknown> = {
          select: (c: string) => ((call.select = c), q),
          eq: (k: string, v: unknown) => (f.push((r) => r[k] === v), q),
          is: (k: string, v: unknown) => (f.push((r) => (r[k] ?? null) === v), q),
          in: (k: string, v: unknown[]) => (f.push((r) => v.includes(r[k])), q),
          gt: (k: string, v: string) => (f.push((r) => String(r[k]) > v), q),
          gte: (k: string, v: string) => (f.push((r) => String(r[k]) >= v), q),
          lt: (k: string, v: string) => (f.push((r) => String(r[k]) < v), q),
          lte: (k: string, v: string) => (f.push((r) => String(r[k]) <= v), q),
          order: () => q,
          limit: () =>
            Promise.resolve(table === "channex_calendar_import" && opts.failAlive ? { data: null, error: { message: "x" } } : { data: rows(), error: null }),
          range: (a: number, b: number) => (
            (call.range = [a, b]),
            Promise.resolve(opts.failRows ? { data: null, error: { message: "x" } } : { data: rows().slice(a, Math.min(b + 1, a + (opts.maxRows ?? Infinity))), error: null })
          ),
          maybeSingle: () => Promise.resolve({ data: rows()[0] ?? null, error: null }),
        };
        return q;
      },
    } as never,
  };
}
const turn = issue("turn", {
  surface: "airbnb",
  conversationId: "conv",
  messageId: "m",
  propertyId: P,
  tenantId: "conta",
  guestSessionId: "airbnb:1",
  conversationStatus: "ai",
  reservationId: null,
  guestName: null,
  messageCreatedAt: null,
}) as ValidatedTurn;
const RULE = { default_min_nights: 2, max_days_notice: 365 };

describe("M7.5.5 · carregador lê o calendário dinâmico (projeção fechada)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());
  const tables = (syncedAt = NOW.toISOString()) => ({
    property_chat_messages: [{ id: "g1", conversation_id: "conv", role: "user", sender_type: "guest", is_internal_note: false, content: "Tem disponibilidade só para uma noite, de 20/12 a 21/12?" }],
    property_reservations: [],
    property_listing_raw_data: [{ property_id: P, airbnb_listing_id: "111", channex_channel_id: "ch", sync_paused_at: null, not_found_at: null, availability_rule: RULE }],
    properties: [{ id: P, name: "Studio 101", city: "Foz do Iguaçu", owner_id: "conta", owner_contact_id: "o1", archived_at: null, airbnb_listing_url: null }],
    channex_calendar_import: days("2026-12-01", 60).map((r) => ({ ...r, synced_at: syncedAt })),
  });

  it("CASO T. de ponta a ponta: consulta de 1 noite com mínimo dinâmico 1 ⇒ reservável neste imóvel", async () => {
    const today = TODAY;
    const { db, calls } = fakeDb(tables());
    const o = await fetchPropertyOccupancy(turn, { today }, { db, prices: null });
    expect(o.requested).toMatchObject({ checkin: "2026-12-20", checkout: "2026-12-21", minNights: 1, bookable: "sim", minNightsOrigin: "calendario_dinamico" });
    const dynCall = calls.find((c) => c.table === "channex_calendar_import" && c.select !== "property_id")!;
    expect(dynCall.select).toBe(CALENDAR_RESTRICTION_COLUMNS.join(", "));
    expect(dynCall.range).toEqual([0, DYNAMIC_PAGE_SIZE - 1]);
  });

  it("paginação: lê todas as páginas até a vazia (uma restrição na 2ª página continua valendo)", async () => {
    const t = tables();
    // 25 planos × 60 dias = 1.500 linhas (2 páginas); o plano de ordem mais alta fecha a venda da noite pedida
    const plans = Array.from({ length: 25 }, (_, i) => `rp${String(i).padStart(2, "0")}`);
    t.channex_calendar_import = plans.flatMap((rp) =>
      days("2026-12-01", 60).map((r) => ({ ...r, rate_plan_id: rp, synced_at: NOW.toISOString(), stop_sell: rp === "rp24" && r.date === "2026-12-20" })),
    );
    const { db, calls } = fakeDb(t);
    const o = await fetchPropertyOccupancy(turn, { today: TODAY }, { db, prices: null });
    expect(calls.filter((c) => c.range).map((c) => c.range![0])).toEqual([0, DYNAMIC_PAGE_SIZE, 1050]); // 25 planos × 42 dias da janela = 1.050 linhas + a página vazia;
    expect(o.requested).toMatchObject({ checkin: "2026-12-20", bookable: "desconhecido", divergentCalendarBlocks: ["venda_fechada"] });
  });

  it("limite de linhas do servidor menor que a página não é lido como fim (avança pelo recebido até a página vazia)", async () => {
    const t = tables();
    const plans = Array.from({ length: 25 }, (_, i) => `rp${String(i).padStart(2, "0")}`);
    t.channex_calendar_import = plans.flatMap((rp) =>
      days("2026-12-01", 60).map((r) => ({ ...r, rate_plan_id: rp, synced_at: NOW.toISOString(), stop_sell: rp === "rp24" && r.date === "2026-12-20" })),
    );
    const { db, calls } = fakeDb(t, { maxRows: 300 });
    const o = await fetchPropertyOccupancy(turn, { today: TODAY }, { db, prices: null });
    expect(calls.filter((c) => c.range).length).toBe(5); // 1.050 linhas em 300 + 300 + 300 + 150 e a vazia
    expect(o.requested).toMatchObject({ bookable: "desconhecido", divergentCalendarBlocks: ["venda_fechada"] });
  });

  it("sem prova de completude (passa do teto de páginas) ⇒ falha de leitura: nunca 'sim'", async () => {
    const t = tables();
    t.channex_calendar_import = Array.from({ length: DYNAMIC_PAGE_SIZE * DYNAMIC_MAX_PAGES }, (_, i) => ({
      ...row("2026-12-20", { rate_plan_id: `rp${i}` }),
      synced_at: NOW.toISOString(),
    }));
    const rule1 = { ...t.property_listing_raw_data[0]!, availability_rule: { default_min_nights: 1, max_days_notice: 365 } };
    t.property_listing_raw_data = [rule1];
    const { db } = fakeDb(t);
    const o = await fetchPropertyOccupancy(turn, { today: TODAY }, { db, prices: null });
    expect(o.requested).toMatchObject({ minNights: 1, bookable: "desconhecido", dynamicState: "falha_de_leitura", minNightsOrigin: "regra_do_anuncio" });
  });

  it("projeção do calendário dinâmico: só regras de estadia e horário (sem preço nem disponibilidade)", () => {
    expect([...CALENDAR_RESTRICTION_COLUMNS]).toEqual(["property_id", "rate_plan_id", "date", "min_stay", "closed_to_arrival", "closed_to_departure", "stop_sell", "synced_at"]);
    expect(CALENDAR_RESTRICTION_COLUMNS as readonly string[]).not.toContain("rate");
    expect(CALENDAR_RESTRICTION_COLUMNS as readonly string[]).not.toContain("availability");
  });

  it("falha de leitura (exceção, erro na página, erro na prova de vida) ⇒ regra do anúncio só como referência, nunca 'sim'", async () => {
    // regra do anúncio = 1 noite: SEM a correção, a falha viraria "sim" (o pedido cumpre o mínimo estático)
    const t = tables();
    t.property_listing_raw_data = [{ ...t.property_listing_raw_data[0]!, availability_rule: { default_min_nights: 1, max_days_notice: 365 } }];
    const { db } = fakeDb(t);
    const thrower = {
      from: (table: string) => (table === "channex_calendar_import" ? { select: () => { throw new Error("rls"); } } : (db as { from: (t: string) => unknown }).from(table)),
    } as never;
    const variants = [thrower, fakeDb(t, { failRows: true }).db, fakeDb(t, { failAlive: true }).db];
    for (const v of variants) {
      const o = await fetchPropertyOccupancy(turn, { today: TODAY }, { db: v, prices: null });
      expect(o.requested).toMatchObject({ minNights: 1, bookable: "desconhecido", dynamicState: "falha_de_leitura", minNightsOrigin: "regra_do_anuncio" });
      expect(String(periodFactValue(o.requested!).regras_de_estadia_no_calendario)).toContain("não confirme");
    }
    // contrastivo: leitura bem-sucedida e SEM linhas = ausente ⇒ a regra do anúncio confirma
    const empty = { ...t, channex_calendar_import: [] };
    const ok = await fetchPropertyOccupancy(turn, { today: TODAY }, { db: fakeDb(empty).db, prices: null });
    expect(ok.requested).toMatchObject({ minNights: 1, bookable: "sim" });
  });
});
