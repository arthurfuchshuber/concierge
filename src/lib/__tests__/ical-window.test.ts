/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ICAL_IMPORT_NOTE, isImportedWindowTail, realBlockPeriod } from "@/lib/ical-window";

const h = vi.hoisted(() => ({ settings: {} as any, created: [] as any[] }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: () => {
      const b: any = { select: () => b, update: () => b, eq: () => b, maybeSingle: async () => ({ data: { raw_settings: h.settings } }), then: (r: any) => Promise.resolve({ error: null }).then(r) };
      return b;
    },
  },
}));
vi.mock("@/lib/manual-blocks.server", () => ({ createManualBlock: async (i: any) => void h.created.push([i.from, i.to, i.note]), pushPropertyAvailability: async () => ({}) }));
vi.mock("@/lib/channex-full-connect.server", () => ({ seedUnitCalendar: async () => ({}) }));

const TODAY = "2026-10-19";
const day = (n: number, from = TODAY) => new Date(Date.parse(from) + n * 86_400_000).toISOString().slice(0, 10);
const p = (a: number, b: number) => ({ from: day(a), to: day(b) });

describe("realBlockPeriod: o fora da janela do Airbnb não é bloqueio", () => {
  it.each([90, 180, 270, 365])("período do dia %i até o fim do arquivo não é importado, mesmo sem saber a janela", (w) => {
    expect(realBlockPeriod(p(w, 366), TODAY, null)).toBeNull();
    expect(realBlockPeriod(p(w, 366), TODAY, w)).toBeNull();
  });
  it("bloqueio real dentro da janela fica inteiro", () => {
    expect(realBlockPeriod(p(10, 20), TODAY, 270)).toEqual(p(10, 20));
  });
  it("bloqueio real colado no fora da janela é cortado no fim da janela", () => {
    expect(realBlockPeriod(p(250, 366), TODAY, 270)).toEqual(p(250, 270));
  });
  it("bloqueio que termina antes do fim do arquivo é de alguém: nunca é descartado, ainda que a janela guardada seja menor", () => {
    expect(realBlockPeriod(p(300, 310), TODAY, 270)).toEqual(p(300, 310));
  });
  it("janela desconhecida e período longo: nada é presumido, entra inteiro", () => {
    expect(realBlockPeriod(p(200, 366), TODAY, null)).toEqual(p(200, 366));
  });
});

describe("isImportedWindowTail: registros antigos", () => {
  const row = { source: "manual", status: "blocked", raw_summary: ICAL_IMPORT_NOTE, checkin_date: day(270), checkout_date: day(366), created_at: `${TODAY}T22:25:24Z` };
  it("reconhece o importado do dia 270 ao 366", () => {
    expect(isImportedWindowTail(row)).toBe(true);
  });
  it.each([
    ["feito à mão no ConciergeIA", { raw_summary: "Reforma" }],
    ["importado, mas com outras datas", { checkin_date: day(30), checkout_date: day(40) }],
    ["importado e depois alterado", { checkout_date: day(300) }],
    ["liberado", { status: "cancelled" }],
    ["reserva de hóspede", { status: "confirmed" }],
  ])("bloqueio real nunca é confundido: %s", (_n, change) => {
    expect(isImportedWindowTail({ ...row, ...change })).toBe(false);
  });
});

describe("importIcalBlocks", () => {
  beforeEach(() => {
    h.created = [];
    h.settings = { availability_rule: { max_days_notice: 365 }, live_listing: { availability_rules: { max_days_notice: 270 } } };
    vi.useFakeTimers({ toFake: ["Date"], now: Date.parse(`${TODAY}T15:00:00Z`) });
    const ev = (a: number, b: number, s: string) => `BEGIN:VEVENT\r\nDTSTART;VALUE=DATE:${day(a).replace(/-/g, "")}\r\nDTEND;VALUE=DATE:${day(b).replace(/-/g, "")}\r\nSUMMARY:${s}\r\nEND:VEVENT\r\n`;
    const body = `BEGIN:VCALENDAR\r\n${ev(5, 8, "Reserved")}${ev(-2, 3, "Airbnb (Not available)")}${ev(20, 25, "Airbnb (Not available)")}${ev(260, 366, "Airbnb (Not available)")}END:VCALENDAR`;
    vi.stubGlobal("fetch", async () => new Response(body));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  it("importa os bloqueios reais e corta no fim da janela lida ao vivo", async () => {
    const { importIcalBlocks } = await import("@/lib/ical-blocks.server");
    expect(await importIcalBlocks("P", "https://www.airbnb.com.br/calendar/ical/1.ics?s=x", null)).toEqual({ imported: 3, skipped: 0 });
    expect(h.created).toEqual([
      [day(0), day(3), ICAL_IMPORT_NOTE],
      [day(20), day(25), ICAL_IMPORT_NOTE],
      [day(260), day(270), ICAL_IMPORT_NOTE],
    ]);
  });
});
