/**
 * M7.5.7.2 (DATE-CHANGE-GOVERNANCE) · A2: simulação do período novo de quem tem reserva ATIVA. Antes, com estadia na
 * conversa, a IA só via se as noites citadas estavam ocupadas; o mínimo de noites, as restrições de chegada/saída, o
 * horizonte e o mínimo do calendário dinâmico só eram avaliados em consulta sem estadia. Oráculo do parecer do GPT de
 * 17/12/2026: a própria reserva não conta como ocupação; período ocupado, abaixo do mínimo, com chegada/saída fechada
 * ou fora do horizonte nunca sai "livre"; falha de leitura ou leitura no teto ⇒ desconhecido; a simulação não é
 * aprovação. Regra da casa (Pilar 4.5, mantida pelo titular em 17/12): prazo de cancelamento encerrado = não dá para
 * alterar; o fato lembra a regra e a simulação não a substitui. Textos sintéticos, sem dado pessoal.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  assessDateChange,
  buildDynamicRestrictions,
  buildOccupancy,
  calendarFactValue,
  dateChangeFactValue,
  dateChangeShowsAvailability,
  extractRequestedPeriod,
  withHouseRule,
  type DynamicRestrictionRow,
  type StayRules,
} from "@/lib/guest-ai/calendar-occupancy";
import { DATE_CHANGE_READ_LIMIT, fetchPropertyOccupancy } from "@/lib/guest-ai/data/property-calendar.server";
import { calendarShowsAvailability } from "@/lib/guest-ai/validation/semantic-validator";
import { issue } from "@/lib/guest-ai/trust";
import type { ValidatedTurn } from "@/lib/guest-ai/types";
import { buildGuestContext } from "@/lib/guest-ai/context/builder.server";
import { fetchDossierKnowledge } from "@/lib/guest-ai/data/dossier.server";
import { IDS, makeDb } from "./helpers/fixtures";

const NOW = new Date("2026-12-17T03:00:00Z");
const TODAY = "2026-12-16";
const P = "studio-101";
const STAY = { checkin: "2026-12-20", checkout: "2026-12-23" };
const RULES: StayRules = { defaultMinNights: 2, seasonal: [], dayOfWeekMin: null, maxDaysNotice: 90 };
const per = (checkin: string, checkout: string) => ({ checkin, checkout, nights: Math.round((Date.parse(checkout) - Date.parse(checkin)) / 86_400_000) });
const res = (id: string, checkin: string, checkout: string, status = "confirmed") => ({ id, property_id: P, status, source: "airbnb", checkin_date: checkin, checkout_date: checkout });
const occOf = (rows: ReturnType<typeof res>[], today = TODAY) =>
  buildOccupancy(rows, { propertyId: P, today, windowStart: "2026-12-01", windowEnd: "2027-04-01", excludeReservationId: "r-own" });
const dyn = (from: string, n: number, over: (date: string) => Partial<DynamicRestrictionRow> = () => ({})): StayRules => ({
  ...RULES,
  dynamic: buildDynamicRestrictions(
    Array.from({ length: n }, (_, i) => {
      const date = new Date(Date.parse(`${from}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10);
      return { property_id: P, rate_plan_id: "rp1", date, min_stay: 2, closed_to_arrival: false, closed_to_departure: false, stop_sell: false, synced_at: "2026-12-17T02:00:00Z", ...over(date) };
    }),
    NOW,
  ),
});

describe("M7.5.7.2 A2 · avaliação pura do período novo", () => {
  it("a própria reserva não conta como ocupação: estender 20→23 para 20→25 com noites livres ⇒ cabe", () => {
    const d = assessDateChange(occOf([res("r-own", "2026-12-20", "2026-12-23")]), per("2026-12-20", "2026-12-25"), RULES, STAY);
    expect(d).toMatchObject({ status: "avaliado", ongoingStay: false, assessment: { bookable: "sim", allNightsFree: true } });
  });

  it("par contrastivo: com a própria reserva contada (sem exclusão) as noites 20–22 sairiam ocupadas", () => {
    const withOwn = buildOccupancy([res("r-own", "2026-12-20", "2026-12-23")], { propertyId: P, today: TODAY, windowStart: "2026-12-01", windowEnd: "2027-04-01" });
    expect(assessDateChange(withOwn, per("2026-12-20", "2026-12-25"), RULES, STAY)).toMatchObject({ assessment: { bookable: "nao", allNightsFree: false } });
  });

  it("período com noite de OUTRA reserva ⇒ nunca livre", () => {
    const d = assessDateChange(occOf([res("r-own", "2026-12-20", "2026-12-23"), res("r-x", "2026-12-24", "2026-12-27")]), per("2026-12-21", "2026-12-26"), RULES, STAY);
    expect(d).toMatchObject({ status: "avaliado", assessment: { bookable: "nao", allNightsFree: false } });
  });

  it("fronteira: outra reserva que SAI no dia da nova entrada ou ENTRA no dia da nova saída não ocupa noite do período", () => {
    const rows = [res("r-own", "2026-12-20", "2026-12-23"), res("r-a", "2026-12-17", "2026-12-21"), res("r-b", "2026-12-25", "2026-12-27")];
    expect(assessDateChange(occOf(rows), per("2026-12-21", "2026-12-25"), RULES, STAY)).toMatchObject({ assessment: { bookable: "sim" } });
    // contrastivo: um dia a mais em cada ponta já colide
    expect(assessDateChange(occOf(rows), per("2026-12-20", "2026-12-25"), RULES, STAY)).toMatchObject({ assessment: { bookable: "nao" } });
    expect(assessDateChange(occOf(rows), per("2026-12-21", "2026-12-26"), RULES, STAY)).toMatchObject({ assessment: { bookable: "nao" } });
  });

  it("só a reserva da conversa é desconsiderada: outra reserva do MESMO hóspede continua ocupando", () => {
    const sameGuest = { ...res("r-mesmo-hospede", "2026-12-23", "2026-12-26") };
    expect(assessDateChange(occOf([res("r-own", "2026-12-20", "2026-12-23"), sameGuest]), per("2026-12-20", "2026-12-25"), RULES, STAY)).toMatchObject({
      assessment: { bookable: "nao" },
    });
  });

  it("abaixo do mínimo de noites ⇒ nunca livre", () => {
    const d = assessDateChange(occOf([]), per("2026-12-28", "2026-12-29"), RULES, STAY);
    expect(d).toMatchObject({ assessment: { bookable: "nao", meetsMinNights: false, minNights: 2 } });
  });

  it("chegada fechada no calendário dinâmico ⇒ não cabe, com o motivo; saída fechada idem", () => {
    const cta = dyn("2026-12-10", 40, (date) => ({ closed_to_arrival: date === "2026-12-26" }));
    expect(assessDateChange(occOf([]), per("2026-12-26", "2026-12-29"), cta, STAY)).toMatchObject({ assessment: { bookable: "nao", calendarBlocks: ["fechado_para_chegada"] } });
    const ctd = dyn("2026-12-10", 40, (date) => ({ closed_to_departure: date === "2026-12-29" }));
    expect(assessDateChange(occOf([]), per("2026-12-26", "2026-12-29"), ctd, STAY)).toMatchObject({ assessment: { bookable: "nao", calendarBlocks: ["fechado_para_saida"] } });
  });

  it("mínimo do calendário dinâmico prevalece (3 noites no dia ⇒ 2 noites não cabem)", () => {
    const r = dyn("2026-12-10", 40, (date) => ({ min_stay: date === "2026-12-26" ? 3 : 2 }));
    expect(assessDateChange(occOf([]), per("2026-12-26", "2026-12-28"), r, STAY)).toMatchObject({ assessment: { bookable: "nao", minNights: 3, minNightsOrigin: "calendario_dinamico" } });
  });

  it("fora do horizonte de reserva do anúncio ⇒ não cabe", () => {
    expect(assessDateChange(occOf([]), per("2027-04-10", "2027-04-14"), RULES, STAY)).toMatchObject({ assessment: { bookable: "nao", withinBookingWindow: false } });
  });

  it("regra do anúncio desconhecida ⇒ desconhecido, nunca 'sim'", () => {
    expect(assessDateChange(occOf([]), per("2026-12-26", "2026-12-29"), null, STAY)).toMatchObject({ assessment: { bookable: "desconhecido" } });
  });

  it("estadia em curso que mantém a entrada: a entrada no passado não impede a avaliação; mudar a entrada para o passado impede", () => {
    const ongoing = { checkin: "2026-12-14", checkout: "2026-12-18" };
    const occ = buildOccupancy([res("r-own", "2026-12-14", "2026-12-18")], { propertyId: P, today: TODAY, windowStart: "2026-12-01", windowEnd: "2027-04-01", excludeReservationId: "r-own" });
    expect(assessDateChange(occ, per("2026-12-14", "2026-12-20"), RULES, ongoing)).toMatchObject({ status: "avaliado", ongoingStay: true, assessment: { bookable: "sim" } });
    expect(assessDateChange(occ, per("2026-12-12", "2026-12-20"), RULES, ongoing)).toMatchObject({ ongoingStay: false, assessment: { bookable: "nao" } });
  });

  it("mesmo período da estadia ou período já terminado ⇒ sem simulação", () => {
    expect(assessDateChange(occOf([]), per(STAY.checkin, STAY.checkout), RULES, STAY)).toBeNull();
    expect(assessDateChange(occOf([]), per("2026-12-10", "2026-12-12"), RULES, STAY)).toBeNull();
  });

  it("só com entrada E saída explícitas: uma data só não vira período de alteração", () => {
    expect(extractRequestedPeriod("dá para mudar do dia 21 ao dia 25?", TODAY, { requireBothEnds: true })).toMatchObject({ checkin: "2026-12-21", checkout: "2026-12-25" });
    expect(extractRequestedPeriod("posso ficar até dia 25?", TODAY, { requireBothEnds: true })).toBeNull();
    // contrastivo: sem a exigência, a mesma frase vira 1 noite a partir do dia 25 (leitura de consulta)
    expect(extractRequestedPeriod("posso ficar até dia 25?", TODAY)).toMatchObject({ checkin: "2026-12-25", nights: 1 });
  });
});

describe("M7.5.7.2 A2 · fato e autoridade", () => {
  it("cabe e prazo aberto ⇒ diz que é simulação, que o anfitrião decide, e não aprova nem confirma", () => {
    const d = withHouseRule(assessDateChange(occOf([]), per("2026-12-20", "2026-12-25"), RULES, STAY)!, "open");
    const f = dateChangeFactValue(d);
    expect(f).toMatchObject({ natureza: "simulacao_de_alteracao_da_reserva_atual", quem_decide: "o anfitriao, na plataforma", reservavel_neste_anuncio: "sim", alteracao_permitida_pela_regra_da_casa: "sim" });
    expect(String(f.observacao)).toContain("não aprova nem confirma");
    expect(dateChangeShowsAvailability(d)).toBe(true);
  });

  it("REGRA DA CASA (Pilar 4.5): prazo encerrado ⇒ alteração não é possível, mesmo com o calendário livre; nada de 'cabem'", () => {
    const d = withHouseRule(assessDateChange(occOf([]), per("2026-12-20", "2026-12-25"), RULES, STAY)!, "closed");
    expect(d).toMatchObject({ status: "avaliado", houseRule: "bloqueada", assessment: { bookable: "sim" } });
    const f = dateChangeFactValue(d);
    expect(f.alteracao_permitida_pela_regra_da_casa).toBe("nao");
    expect(String(f.regra_da_casa)).toContain("alterar as datas não é possível");
    expect(f.reservavel_neste_anuncio).toBeUndefined();
    expect(f.observacao).toBeUndefined();
    expect(JSON.stringify(f)).not.toContain("cabem;");
    expect(dateChangeShowsAvailability(d)).toBe(false);
    const base = { ...occOf([]), sameDayTurnovers: [], stay: null, mentionedDates: [] };
    expect(calendarShowsAvailability({ status: "available", ...base, dateChange: d } as never)).toBe(false);
  });

  it("prazo desconhecido ou regra não conferida ⇒ não libera dizer que dá para mudar", () => {
    const raw = assessDateChange(occOf([]), per("2026-12-20", "2026-12-25"), RULES, STAY)!;
    for (const d of [withHouseRule(raw, "unknown"), withHouseRule(raw, null), raw]) {
      expect(dateChangeShowsAvailability(d)).toBe(false);
      const f = dateChangeFactValue(d);
      expect(f.alteracao_permitida_pela_regra_da_casa).toBe("desconhecido");
      expect(String(f.observacao)).toContain("não diga que dá para mudar");
    }
  });

  it("não cabe ⇒ proíbe dizer que está livre, com o motivo", () => {
    const d = assessDateChange(occOf([]), per("2026-12-28", "2026-12-29"), RULES, STAY)!;
    const f = dateChangeFactValue(d);
    expect(f.reservavel_neste_anuncio).toBe("nao");
    expect(String(f.observacao)).toContain("não diga que estão livres");
  });

  it("desconhecido ⇒ nem livre nem 'não cabe'", () => {
    const f = dateChangeFactValue({ status: "desconhecido", ...per("2026-12-21", "2026-12-25") });
    expect(f).toMatchObject({ reservavel_neste_anuncio: "desconhecido", entrada: "2026-12-21", saida: "2026-12-25" });
    expect(String(f.observacao)).toContain("não diga que estão livres nem que não cabem");
    expect(f.regra_da_casa).toBeDefined();
  });

  it("vai no ctx:calendario_ocupacao e libera afirmação de disponibilidade só quando cabe (com a regra da casa permitindo)", () => {
    const base = { ...occOf([]), sameDayTurnovers: [], stay: null, mentionedDates: [] };
    const sim = withHouseRule(assessDateChange(occOf([]), per("2026-12-20", "2026-12-25"), RULES, STAY)!, "open");
    expect(calendarFactValue({ ...base, dateChange: sim }).alteracao_de_datas_simulada).toBeDefined();
    expect(calendarShowsAvailability({ status: "available", ...base, dateChange: sim } as never)).toBe(true);
    const nao = withHouseRule(assessDateChange(occOf([]), per("2026-12-28", "2026-12-29"), RULES, STAY)!, "open");
    expect(calendarShowsAvailability({ status: "available", ...base, dateChange: nao } as never)).toBe(false);
    expect(calendarShowsAvailability({ status: "available", ...base, dateChange: { status: "desconhecido", ...per("2026-12-21", "2026-12-25") } } as never)).toBe(false);
  });
});

/** Banco falso com os filtros do carregador; `failPeriod`/`fullPeriod` afetam só a leitura do período simulado. */
function fakeDb(tables: Record<string, Array<Record<string, unknown>>>, opts: { failPeriod?: boolean; fullPeriod?: boolean } = {}) {
  const calls: Array<{ table: string; ops: string[] }> = [];
  return {
    calls,
    db: {
      from(table: string) {
        const call = { table, ops: [] as string[] };
        calls.push(call);
        const f: Array<(r: Record<string, unknown>) => boolean> = [];
        const rows = () => (tables[table] ?? []).filter((r) => f.every((x) => x(r)));
        const isPeriod = () => table === "property_reservations" && call.ops.includes("lt:checkin_date");
        const q: Record<string, unknown> = {
          select: () => q,
          eq: (k: string, v: unknown) => (call.ops.push(`eq:${k}`), f.push((r) => r[k] === v), q),
          is: (k: string, v: unknown) => (f.push((r) => (r[k] ?? null) === v), q),
          in: (k: string, v: unknown[]) => (f.push((r) => v.includes(r[k])), q),
          gt: (k: string, v: string) => (f.push((r) => String(r[k]) > v), q),
          gte: (k: string, v: string) => (f.push((r) => String(r[k]) >= v), q),
          lt: (k: string, v: string) => (call.ops.push(`lt:${k}`), f.push((r) => String(r[k]) < v), q),
          lte: (k: string, v: string) => (f.push((r) => String(r[k]) <= v), q),
          order: () => q,
          limit: (n: number) => {
            if (isPeriod() && opts.failPeriod) return Promise.resolve({ data: null, error: { message: "x" } });
            if (isPeriod() && opts.fullPeriod) return Promise.resolve({ data: Array.from({ length: n }, () => res("r-z", "2030-01-01", "2030-01-02")), error: null });
            return Promise.resolve({ data: rows(), error: null });
          },
          range: () => Promise.resolve({ data: [], error: null }),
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
  reservationId: "r-own",
  guestName: null,
  messageCreatedAt: null,
}) as ValidatedTurn;

describe("M7.5.7.2 A2 · carregador com reserva ativa", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());
  const tables = (text: string, extra: ReturnType<typeof res>[] = [], ownStatus = "confirmed") => ({
    property_chat_messages: [{ id: "g1", conversation_id: "conv", role: "user", sender_type: "guest", is_internal_note: false, content: text }],
    property_reservations: [res("r-own", STAY.checkin, STAY.checkout, ownStatus), ...extra],
    property_listing_raw_data: [{ property_id: P, airbnb_listing_id: "111", channex_channel_id: "ch", sync_paused_at: null, not_found_at: null, availability_rule: { default_min_nights: 2, max_days_notice: 90 } }],
    properties: [{ id: P, name: "Studio 101", city: "Cidade", owner_id: "conta", owner_contact_id: "o1", archived_at: null, airbnb_listing_url: null }],
    channex_calendar_import: [],
  });

  it("pedido do dia 21 ao 25 com noites livres ⇒ simulação 'sim' ignorando a própria reserva; a consulta de reserva nova não é usada", async () => {
    const { db } = fakeDb(tables("Oi! Dá para mudar a minha reserva do dia 21 ao dia 25?"));
    const o = await fetchPropertyOccupancy(turn, { today: TODAY }, { db, prices: null });
    expect(o.dateChange).toMatchObject({ status: "avaliado", assessment: { checkin: "2026-12-21", checkout: "2026-12-25", bookable: "sim" } });
    expect(o.requested).toBeUndefined();
    expect(o.stay).toMatchObject({ checkin: STAY.checkin, checkout: STAY.checkout });
  });

  it("outra reserva no período ⇒ 'nao'", async () => {
    const { db } = fakeDb(tables("Dá para mudar do dia 21 ao dia 25?", [res("r-x", "2026-12-24", "2026-12-27")]));
    const o = await fetchPropertyOccupancy(turn, { today: TODAY }, { db, prices: null });
    expect(o.dateChange).toMatchObject({ status: "avaliado", assessment: { bookable: "nao" } });
  });

  it("falha na leitura do período ⇒ desconhecido (nunca livre)", async () => {
    const { db } = fakeDb(tables("Dá para mudar do dia 21 ao dia 25?"), { failPeriod: true });
    const o = await fetchPropertyOccupancy(turn, { today: TODAY }, { db, prices: null });
    expect(o.dateChange).toEqual({ status: "desconhecido", checkin: "2026-12-21", checkout: "2026-12-25", nights: 4 });
  });

  it("leitura do período no teto ⇒ desconhecido", async () => {
    const { db } = fakeDb(tables("Dá para mudar do dia 21 ao dia 25?"), { fullPeriod: true });
    const o = await fetchPropertyOccupancy(turn, { today: TODAY }, { db, prices: null });
    expect(DATE_CHANGE_READ_LIMIT).toBe(300);
    expect(o.dateChange).toMatchObject({ status: "desconhecido" });
  });

  it("reserva cancelada, uma data só ou as mesmas datas da estadia ⇒ sem simulação", async () => {
    for (const [text, status] of [
      ["Dá para mudar do dia 21 ao dia 25?", "cancelled"],
      ["Posso ficar até dia 25?", "confirmed"],
      ["Confirmando: de 20 a 23, certo?", "confirmed"],
    ] as const) {
      const { db } = fakeDb(tables(text, [], status));
      const o = await fetchPropertyOccupancy(turn, { today: TODAY }, { db, prices: null });
      expect(o.dateChange).toBeUndefined();
    }
  });
});

describe("M7.5.7.2 A2 · builder aplica a regra da casa a partir do prazo de cancelamento", () => {
  // reserva das fixtures: check-in 10/11 15:00 (Foz), checkout 12/11; turno em 05/11 (antes da janela)
  const guide = { surface: "guide_chat", conversationId: IDS.conv1, messageId: IDS.msg1 } as const;
  const sim = assessDateChange(occOf([], "2026-11-05"), per("2026-11-11", "2026-11-14"), RULES, { checkin: "2026-11-10", checkout: "2026-11-12" })!;
  const occ = { ...buildOccupancy([], { propertyId: IDS.prop1, today: "2026-11-05", windowStart: "2026-11-01", windowEnd: "2026-11-20" }), sameDayTurnovers: [], stay: null, mentionedDates: [], dateChange: sim };
  const run = async (terms: { category: string | null; isNonRefundable: boolean | null; bookedAt: string | null }) => {
    const ctx = await buildGuestContext(guide, {
      db: makeDb(),
      now: () => new Date("2026-11-05T12:00:00Z"),
      fetchDossierKnowledge: (turn, aud, d) => fetchDossierKnowledge(turn, aud, { ...d, buildPlaybook: () => [] }),
      fetchCancellationTerms: async () => ({ ...terms, nights: 2 }),
      fetchPropertyOccupancy: async () => occ as never,
    });
    const cal = (ctx as unknown as { calendar: unknown }).calendar as { status: string; dateChange?: unknown };
    return cal.status === "available" ? (cal.dateChange as Parameters<typeof dateChangeShowsAvailability>[0]) : null;
  };

  it("prazo aberto (flexível, 5 dias antes) ⇒ permitida", async () => {
    const d = await run({ category: "flexible", isNonRefundable: false, bookedAt: "2026-10-01T00:00:00Z" });
    expect(d).toMatchObject({ houseRule: "permitida" });
    expect(dateChangeShowsAvailability(d)).toBe(true);
  });

  it("prazo encerrado (não reembolsável, carência vencida) ⇒ bloqueada: o calendário livre não libera a alteração", async () => {
    const d = await run({ category: "non_refundable", isNonRefundable: true, bookedAt: "2026-10-01T00:00:00Z" });
    expect(d).toMatchObject({ houseRule: "bloqueada", assessment: { bookable: "sim" } });
    expect(dateChangeShowsAvailability(d)).toBe(false);
  });

  it("modalidade não comprovada ⇒ desconhecida", async () => {
    const d = await run({ category: null, isNonRefundable: null, bookedAt: null });
    expect(d).toMatchObject({ houseRule: "desconhecida" });
    expect(dateChangeShowsAvailability(d)).toBe(false);
  });
});
