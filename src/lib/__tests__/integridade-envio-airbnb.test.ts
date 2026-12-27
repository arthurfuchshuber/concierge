/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * INTEGRIDADE DO ENVIO AO AIRBNB (M3.39, 26/12/2026):
 *  - valor velho nunca passa por cima do novo, comparado data a data e campo a campo;
 *  - leitura que falha nunca abre data: só fecha o que se sabe fechado e agenda nova tentativa.
 */
type Row = Record<string, any>;
const h = vi.hoisted(() => ({
  tables: {} as Record<string, any[]>,
  /** Quantas leituras seguidas da tabela falham (Infinity = sempre). `when` restringe a uma operação. */
  fail: {} as Record<string, number>,
  failWhen: null as null | ((table: string, op: string, cols: string) => boolean),
  seq: 0,
  channel: null as any,
  /** Resposta direta da plataforma, quando difere da cópia guardada. */
  channelLive: null as any,
  channelFails: false,
}));

function builder(table: string) {
  let op = "select";
  let cols = "*";
  let payload: any = null;
  let single = false;
  let range: [number, number] | null = null;
  const filters: Array<(r: Row) => boolean> = [];
  const get = (r: Row, k: string) => (k.includes("->>") ? r[k.split("->>")[0]!]?.[k.split("->>")[1]!] : r[k]);
  const b: any = {
    select: (c = "*") => (op === "select" && (cols = c), b),
    insert: (p: any) => ((op = "insert"), (payload = Array.isArray(p) ? p : [p]), b),
    update: (p: any) => ((op = "update"), (payload = p), b),
    upsert: (p: any) => ((op = "upsert"), (payload = p), b),
    eq: (k: string, v: any) => (filters.push((r) => get(r, k) === v), b),
    is: () => b,
    not: () => b,
    in: (k: string, v: any[]) => (filters.push((r) => v.includes(r[k])), b),
    lte: (k: string, v: any) => (filters.push((r) => r[k] <= v), b),
    gte: (k: string, v: any) => (filters.push((r) => r[k] >= v), b),
    gt: (k: string, v: any) => (filters.push((r) => r[k] > v), b),
    order: () => b,
    limit: () => b,
    range: (a: number, z: number) => ((range = [a, z]), b),
    maybeSingle: () => ((single = true), b),
    then: (res: any, rej: any) => Promise.resolve(run()).then(res, rej),
  };
  function run() {
    const list = (h.tables[table] ??= []);
    if ((op === "select" && (h.fail[table] ?? 0) > 0) || h.failWhen?.(table, op, cols)) {
      if (op === "select") h.fail[table] = (h.fail[table] ?? 1) - 1;
      return { data: null, error: { message: "banco fora" } };
    }
    if (op === "insert") {
      if (payload.some((p: Row) => p.id && list.some((r) => r.id === p.id))) return { data: null, error: { code: "23505", message: "repetido" } };
      for (const p of payload) list.push({ id: `n${++h.seq}`, status: "pending", processado: false, tentativas: 0, attempts: 0, next_attempt_at: "2000-01-01T00:00:00.000Z", created_at: new Date().toISOString(), ...p });
      return { data: null, error: null };
    }
    if (op === "upsert") {
      for (const p of payload) {
        const cur = list.find((r) => r.rate_plan_id === p.rate_plan_id && r.date === p.date);
        if (cur) Object.assign(cur, p);
        else list.push({ ...p });
      }
      return { data: null, error: null };
    }
    // `apelido:coluna->>chave` no select, como a API devolve.
    const alias = (r: Row) => {
      const out = { ...r };
      for (const m of cols.matchAll(/(\w+):(\w+)->>(\w+)/g)) out[m[1]!] = r[m[2]!]?.[m[3]!] ?? null;
      return out;
    };
    let hit = list.filter((r) => filters.every((f) => f(r)));
    if (op === "update") hit.forEach((r) => Object.assign(r, payload));
    // Como a API: nunca mais de 1.000 linhas por leitura.
    hit = range ? hit.slice(range[0], range[1] + 1) : hit.slice(0, 1000);
    return { data: single ? (hit[0] ?? null) : hit.map(alias), error: null };
  }
  return b;
}
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: (t: string) => builder(t) } }));
vi.mock("@/lib/channex-channel-cache.server", () => ({
  getChannelCached: async () => {
    if (h.channelFails) throw new Error("canal fora");
    return { data: h.channel };
  },
  refreshChannel: async () => h.channelLive ?? h.channel,
}));

import { flushAriOutbox, uncoveredParts } from "@/lib/channex-ari.server";
import { allSyncTargets, syncRealAvailability } from "@/lib/channex-mapping.server";
import { resyncDue, runAvailabilityResyncs, scheduleAvailabilityResync } from "@/lib/availability-resync.server";
import { SEND_STUCK_EVENT } from "@/lib/ari-alert.server";
import { seedUnitCalendar } from "@/lib/channex-full-connect.server";

const at = (min: number) => new Date(Date.parse("2026-12-01T00:00:00.000Z") + min * 60_000).toISOString();
const line = (id: string, min: number, from: string, to: string, availability: number, extra: Row = {}): any => ({
  id, kind: "availability", channex_property_id: "CP", room_type_id: "RT", rate_plan_id: null, date_from: from, date_to: to,
  payload: { availability }, status: "pending", attempts: 0, source: "real_availability", next_attempt_at: "2000-01-01T00:00:00.000Z", created_at: at(min), ...extra,
});
const outbox = () => h.tables["channex_ari_outbox"]!;
const byId = (id: string) => outbox().find((r) => r.id === id)!;

let sent: any[][] = [];
let ariStatus: number[] = [];
let onAri: null | (() => void) = null;
let bookings: any[] = [];
let bookingsFail = false;

beforeEach(() => {
  h.tables = { channex_ari_outbox: [], channex_ari_calendar: [], property_reservations: [], fila_webhooks_channex: [], channex_twin_links: [], channex_account_settings: [], property_listing_raw_data: [] };
  h.fail = {};
  h.failWhen = null;
  h.channelFails = false;
  h.channelLive = null;
  h.channel = { attributes: { rate_plans: [{ settings: { listing_id: "L", availability_rule: { max_days_notice: 90 } } }] } };
  sent = [];
  ariStatus = [];
  onAri = null;
  bookings = [];
  bookingsFail = false;
  vi.useFakeTimers({ toFake: ["setTimeout", "Date"], now: Date.parse("2026-12-26T15:00:00Z") });
  vi.stubEnv("CHANNEX_API_KEY", "teste");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", async (url: string, init?: any) => {
    if (init?.method === "POST") {
      const cb = onAri;
      onAri = null;
      cb?.();
      const status = ariStatus.shift() ?? 200;
      if (status === 200) sent.push(JSON.parse(init.body).values);
      return new Response("{}", { status });
    }
    if (url.includes("/bookings")) return bookingsFail ? new Response("{}", { status: 503 }) : new Response(JSON.stringify({ data: bookings }));
    // Unidade que já tem diária: a carga inicial leva só disponibilidade.
    return new Response(JSON.stringify({ data: { RP: { "2026-12-27": { rate: 200 } } } }));
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
async function run<T>(p: Promise<T>): Promise<T> {
  let done = false;
  const guarded = p.then((v) => ({ v }), (e) => ({ e }));
  void guarded.then(() => (done = true));
  while (!done) await vi.advanceTimersByTimeAsync(500);
  const r = (await guarded) as any;
  if ("e" in r) throw r.e;
  return r.v;
}

describe("uncoveredParts: data a data, campo a campo", () => {
  const old = line("a", 0, "2027-01-10", "2027-01-14", 1);
  it("envio novo de um dia tira só aquele dia", () => {
    expect(uncoveredParts(old, [line("b", 5, "2027-01-12", "2027-01-12", 0, { status: "sent" })])).toEqual([
      { from: "2027-01-10", to: "2027-01-11", values: { availability: 1 } },
      { from: "2027-01-13", to: "2027-01-14", values: { availability: 1 } },
    ]);
  });
  it.each(["pending", "sending", "sent"])("envio novo em '%s' cobre", (status) => {
    expect(uncoveredParts(old, [line("b", 5, "2027-01-01", "2027-01-31", 0, { status })])).toEqual([]);
  });
  it("não contam: falho, substituído, mais antigo, outra unidade, outras datas", () => {
    const others = [
      line("b", 5, "2027-01-10", "2027-01-14", 0, { status: "failed" }),
      line("c", 5, "2027-01-10", "2027-01-14", 0, { status: "superseded" }),
      line("d", -5, "2027-01-10", "2027-01-14", 0, { status: "sent" }),
      line("e", 5, "2027-01-10", "2027-01-14", 0, { status: "sent", room_type_id: "OUTRO" }),
      line("f", 5, "2027-01-15", "2027-01-20", 0, { status: "sent" }),
    ];
    expect(uncoveredParts(old, others)).toEqual([{ from: "2027-01-10", to: "2027-01-14", values: { availability: 1 } }]);
  });
  it("restrições: diária nova não apaga a estadia mínima antiga", () => {
    const r = { kind: "restrictions", room_type_id: null, rate_plan_id: "RP" };
    const a = line("a", 0, "2027-01-10", "2027-01-11", 0, { ...r, payload: { rate: "200.00", min_stay_arrival: 2 } });
    const b = line("b", 5, "2027-01-10", "2027-01-11", 0, { ...r, payload: { rate: "250.00" } });
    expect(uncoveredParts(a, [b])).toEqual([{ from: "2027-01-10", to: "2027-01-11", values: { min_stay_arrival: 2 } }]);
  });
});

describe("flushAriOutbox: valor velho nunca passa por cima do novo", () => {
  it("nova tentativa atrasada envia só as datas não cobertas", async () => {
    outbox().push(line("velha", 0, "2027-01-10", "2027-01-12", 1, { attempts: 2 }), line("nova", 5, "2027-01-11", "2027-01-11", 0, { status: "sent" }));
    await run(flushAriOutbox());
    expect(sent.flat().map((v) => [v.date_from, v.date_to, v.availability])).toEqual([["2027-01-10", "2027-01-10", 1], ["2027-01-12", "2027-01-12", 1]]);
    expect(byId("velha").status).toBe("sent");
  });
  it("linha toda coberta não sai e fica como substituída", async () => {
    outbox().push(line("velha", 0, "2027-01-11", "2027-01-11", 1, { attempts: 1 }), line("nova", 5, "2027-01-10", "2027-01-12", 0, { status: "sent" }));
    await run(flushAriOutbox());
    expect(sent).toEqual([]);
    expect(byId("velha").status).toBe("superseded");
  });
  it("vale o mesmo para envio interrompido ('sending' com prazo vencido)", async () => {
    outbox().push(line("velha", 0, "2027-01-10", "2027-01-11", 1, { status: "sending" }), line("nova", 5, "2027-01-11", "2027-01-11", 0, { status: "sent" }));
    await run(flushAriOutbox());
    // O velho pode ter chegado antes da interrupção: o dia coberto recebe de novo o valor novo, nunca o velho.
    expect(calls()).toEqual([["2027-01-10", "2027-01-10", 1], ["2027-01-11", "2027-01-11", 0]]);
  });
  it("sem nada mais novo, a nova tentativa sai inteira", async () => {
    outbox().push(line("a", 0, "2027-01-10", "2027-01-12", 1, { attempts: 3 }));
    await run(flushAriOutbox());
    expect(sent.flat()).toEqual([{ property_id: "CP", room_type_id: "RT", date_from: "2027-01-10", date_to: "2027-01-12", availability: 1 }]);
  });
  it("evento novo além das primeiras 1.000 linhas ainda é visto", async () => {
    outbox().push(line("velha", 0, "2027-01-10", "2027-01-10", 1));
    for (let i = 0; i < 1000; i++) outbox().push(line(`x${i}`, 1, "2027-01-10", "2027-01-10", 1, { status: "sent", kind: "availability", payload: { outro: 1 } }));
    outbox().push(line("nova", 5, "2027-01-10", "2027-01-10", 0, { status: "sent" }));
    await run(flushAriOutbox());
    expect(sent).toEqual([]);
  });
  it("se não dá para conferir os envios novos, nada sai e a linha volta para a fila sem gastar tentativa", async () => {
    outbox().push(line("a", 0, "2027-01-10", "2027-01-10", 1, { attempts: 2 }));
    h.failWhen = (t, op, cols) => t === "channex_ari_outbox" && op === "select" && cols.startsWith("id, kind");
    const r = await run(flushAriOutbox());
    expect(sent).toEqual([]);
    expect(r.batches[0]!.ok).toBe(false);
    expect(byId("a")).toMatchObject({ status: "pending", attempts: 2 });
  });
  it("evento novo que sai enquanto o velho está em voo é reposto por último, só nas datas em comum", async () => {
    outbox().push(line("velha", 0, "2027-01-10", "2027-01-11", 1));
    onAri = () => outbox().push(line("nova", 5, "2027-01-11", "2027-01-15", 0, { status: "sent" }));
    await run(flushAriOutbox());
    expect(sent.map((b) => b.map((v) => [v.date_from, v.date_to, v.availability]))).toEqual([[["2027-01-10", "2027-01-11", 1]], [["2027-01-11", "2027-01-11", 0]]]);
  });
  it("resposta 5xx também confere o envio cruzado; a velha volta sem as datas novas", async () => {
    outbox().push(line("velha", 0, "2027-01-10", "2027-01-11", 1));
    ariStatus = [503, 503, 503];
    onAri = () => outbox().push(line("nova", 5, "2027-01-11", "2027-01-11", 0, { status: "sending", next_attempt_at: "2099-01-01T00:00:00.000Z" }));
    await run(flushAriOutbox());
    expect(sent.flat().map((v) => [v.date_from, v.availability])).toEqual([["2027-01-11", 0]]);
    expect(byId("velha").status).toBe("pending");
  });
  describe("reposição do valor novo que falha não se perde", () => {
    // A leitura dos envios novos feita DEPOIS do envio filtra só 'sending' e 'sent': falha a partir da 2ª conferência.
    const failAfterFirstCheck = () => {
      let checks = 0;
      h.failWhen = (t, op, cols) => t === "channex_ari_outbox" && op === "select" && cols.startsWith("id, kind") && ++checks > 1;
    };
    it.each([
      ["disponibilidade", {}, { availability: 0 }, { availability: 1 }],
      ["diária", { kind: "restrictions", room_type_id: null, rate_plan_id: "RP" }, { rate: "250.00" }, { rate: "200.00" }],
    ])("%s: a linha fica pendente e o cron repõe o valor novo por último", async (_n, target, novo, velho) => {
      outbox().push(line("velha", 0, "2027-01-10", "2027-01-11", 1, { ...target, payload: velho }));
      onAri = () => outbox().push(line("nova", 5, "2027-01-11", "2027-01-11", 0, { ...target, payload: novo, status: "sent" }));
      failAfterFirstCheck();
      const r = await run(flushAriOutbox());
      expect(r.batches.some((b) => !b.ok)).toBe(true);
      expect(byId("velha").status).toBe("sending");
      expect(byId("velha").last_error).toContain("reposição pendente");
      // Banco ainda fora na volta seguinte: continua pendente, nada é dado como resolvido.
      h.failWhen = (t, op, cols) => t === "channex_ari_outbox" && op === "select" && cols.startsWith("id, kind");
      vi.setSystemTime(Date.now() + 61_000);
      await run(flushAriOutbox());
      expect(byId("velha").status).toBe("sending");
      expect(sent).toHaveLength(1);
      h.failWhen = null;
      vi.setSystemTime(Date.now() + 61_000);
      await run(flushAriOutbox());
      expect(byId("velha").status).toBe("sent");
      expect(sent.at(-1)).toEqual([expect.objectContaining({ date_from: "2027-01-11", date_to: "2027-01-11", ...novo })]);
      expect(outbox().filter((x) => x.status === "sending" || x.status === "pending")).toEqual([]);
    });
    it("gravação da reposição recusada também segura a linha, e vira um alerta só", async () => {
      outbox().push(line("velha", 0, "2027-01-10", "2027-01-10", 1));
      onAri = () => outbox().push(line("nova", 5, "2027-01-10", "2027-01-10", 0, { status: "sent" }));
      h.failWhen = (t, op) => t === "channex_ari_outbox" && op === "insert";
      await run(flushAriOutbox());
      vi.setSystemTime(Date.now() + 61_000);
      await run(flushAriOutbox());
      expect(byId("velha").status).toBe("sending");
      expect(h.tables["ai_system_events"]).toMatchObject([{ event_type: SEND_STUCK_EVENT, severity: "error" }]);
      h.failWhen = null;
      vi.setSystemTime(Date.now() + 61_000);
      await run(flushAriOutbox());
      expect(sent.at(-1)).toEqual([expect.objectContaining({ date_from: "2027-01-10", availability: 0 })]);
      expect(byId("velha").status).toBe("superseded");
    });
    it("envio interrompido no meio repõe o valor novo em vez de só se dar por coberto", async () => {
      outbox().push(line("velha", 0, "2027-01-10", "2027-01-10", 1, { status: "sending" }), line("nova", 5, "2027-01-10", "2027-01-10", 0, { status: "sent" }));
      await run(flushAriOutbox());
      expect(sent.flat().map((v) => [v.date_from, v.availability])).toEqual([["2027-01-10", 0]]);
      expect(byId("velha").status).toBe("superseded");
    });
  });
  it("recusa definitiva esquece no calendário só as datas que a linha ainda levava", async () => {
    for (const date of ["2027-01-10", "2027-01-11"]) h.tables["channex_ari_calendar"]!.push({ room_type_id: "RT", rate_plan_id: "RP", date, availability: 1 });
    outbox().push(line("velha", 0, "2027-01-10", "2027-01-11", 1), line("nova", 5, "2027-01-11", "2027-01-11", 1, { status: "sent" }));
    ariStatus = [422];
    await run(flushAriOutbox());
    expect(byId("velha").status).toBe("failed");
    expect(h.tables["channex_ari_calendar"]!.map((r) => r.availability)).toEqual([null, 1]);
  });
});

const T = { channelId: "C", listingId: "L", channexPropertyId: "CP", roomTypeId: "RT", ratePlanId: "RP", propertyId: "P" };
const calls = () => sent.flat().map((v) => [v.date_from, v.date_to, v.availability]);
const resyncs = () => h.tables["fila_webhooks_channex"]!;
const block = { property_id: "P", status: "blocked", source: "manual", checkin_date: "2027-01-10", checkout_date: "2027-01-12" };

describe("syncRealAvailability: leitura que falha nunca abre data", () => {
  it("com tudo lido: fecha bloqueio, reserva e além da janela; abre o resto", async () => {
    h.tables["property_reservations"]!.push(block);
    bookings = [{ attributes: { status: "new", rooms: [], arrival_date: "2027-01-20", departure_date: "2027-01-21" } }];
    const r = await run(syncRealAvailability(T, null));
    expect(r.ok).toBe(true);
    expect(calls()).toEqual([
      ["2026-12-26", "2027-01-09", 1], ["2027-01-10", "2027-01-11", 0], ["2027-01-12", "2027-01-19", 1],
      ["2027-01-20", "2027-01-20", 0], ["2027-01-21", "2027-03-26", 1], ["2027-03-27", "2027-12-26", 0],
    ]);
    expect(resyncs()).toEqual([]);
  });
  it("falha passageira do banco se resolve na própria chamada", async () => {
    h.tables["property_reservations"]!.push(block);
    h.fail["property_reservations"] = 2;
    expect((await run(syncRealAvailability(T, null))).ok).toBe(true);
    expect(calls()).toContainEqual(["2027-01-10", "2027-01-11", 0]);
  });
  it("banco fora: a reserva conhecida ainda fecha, nada abre e a nova tentativa fica agendada", async () => {
    h.fail["property_reservations"] = Infinity;
    bookings = [{ attributes: { status: "new", rooms: [], arrival_date: "2027-01-20", departure_date: "2027-01-22" } }];
    const r = await run(syncRealAvailability(T, null));
    expect(r.ok).toBe(false);
    expect(calls()).toEqual([["2027-01-20", "2027-01-21", 0], ["2027-03-27", "2027-12-26", 0]]);
    expect(resyncs()).toMatchObject([{ evento: "availability_resync", payload: { target: "unidade:CP" } }]);
  });
  it.each([["erro", () => (h.channelFails = true)], ["resposta vazia", () => (h.channel = null)]])("janela do anúncio ilegível (%s): só fecha", async (_n, broke) => {
    broke();
    h.tables["property_reservations"]!.push(block);
    expect((await run(syncRealAvailability(T, null))).ok).toBe(false);
    expect(calls()).toEqual([["2027-01-10", "2027-01-11", 0]]);
  });
  it("anúncio ainda sem mapeamento mantém a janela padrão de 270 dias", async () => {
    h.channel = { attributes: { rate_plans: [] } };
    expect(await run(syncRealAvailability(T, null))).toMatchObject({ ok: true, windowDays: 270 });
  });
  describe("janela: três situações diferentes quando o canal responde", () => {
    const other = { settings: { listing_id: "OUTRO", availability_rule: { max_days_notice: 90 } } };
    const known = { ...T, knownMapped: true };
    it("anúncio presente sem janela informada: legítimo, segue com 270 dias", async () => {
      h.channel = { attributes: { rate_plans: [{ settings: { listing_id: "L" } }] } };
      expect(await run(syncRealAvailability(known, null))).toMatchObject({ ok: true, windowDays: 270 });
      expect(calls()[0]![2]).toBe(1);
      expect(resyncs()).toEqual([]);
    });
    it("anúncio ausente e ainda não mapeado: a conexão em andamento não trava", async () => {
      h.channel = { attributes: { rate_plans: [other] } };
      expect(await run(syncRealAvailability(T, null))).toMatchObject({ ok: true, windowDays: 270 });
      expect(resyncs()).toEqual([]);
    });
    it("anúncio que o banco sabe mapeado e não veio: só fecha e agenda", async () => {
      h.channel = { attributes: { rate_plans: [other] } };
      h.tables["property_reservations"]!.push(block);
      expect((await run(syncRealAvailability(known, null))).ok).toBe(false);
      expect(calls()).toEqual([["2027-01-10", "2027-01-11", 0]]);
      expect(resyncs()).toHaveLength(1);
    });
    it("ausente só da cópia guardada: a leitura direta resolve, sem travar", async () => {
      h.channelLive = h.channel;
      h.channel = { attributes: { rate_plans: [other] } };
      expect(await run(syncRealAvailability(known, null))).toMatchObject({ ok: true, windowDays: 90 });
    });
    it("só o banco decide: sem anúncio nem par, nada é sincronizado; par de imóvel desativado segue travado", async () => {
      expect(await run(allSyncTargets())).toEqual([]);
      h.tables["property_listing_raw_data"]!.push({ property_id: "P", airbnb_listing_id: "A1", channex_channel_id: "C", sync_paused_at: "2026-12-26T00:00:00Z" });
      h.tables["channex_twin_links"]!.push({ status: "active", channel_id: "C", primary_listing_id: "A1", twin_listing_id: "A2" });
      expect((await run(allSyncTargets())).map((t) => t.listingId)).toEqual(["A1", "A2"]);
    });
    it("par gravado com a conta errada: vale a conta atual do anúncio principal, nos dois lados", async () => {
      h.tables["property_listing_raw_data"]!.push({ property_id: "P", airbnb_listing_id: "A1", channex_channel_id: "CERTO" });
      const pair = (n: string) => ({ status: "active", channel_id: "ERRADO", primary_listing_id: `${n}1`, twin_listing_id: `${n}2`, last_sync_at: "2026-10-11T00:00:00Z" });
      h.tables["channex_twin_links"]!.push(pair("A"), pair("B"));
      const all = await run(allSyncTargets());
      const channel = (id: string) => all.find((t) => t.listingId === id)!.channelId;
      expect(["A1", "A2", "B1", "B2"].map(channel)).toEqual(["CERTO", "CERTO", "ERRADO", "ERRADO"]);
    });
    it("a prova vem do banco: anúncio com leitura do canal ou par já sincronizado", async () => {
      const row = { owner_id: "O", channex_property_id: "CP", channex_room_type_id: "RT", channex_rate_plan_id: "RP", channex_channel_id: "C" };
      h.tables["channex_account_settings"]!.push({ owner_id: "O", operation_mode: "full" });
      h.tables["property_listing_raw_data"]!.push(
        { ...row, property_id: "P1", airbnb_listing_id: "L1", raw_settings: { listing_id: "L1" } },
        { ...row, property_id: "P2", airbnb_listing_id: "L2", raw_settings: { live_listing: {} } },
      );
      const pair = (n: string, last_sync_at: string | null) => ({ status: "active", channel_id: "C", primary_listing_id: `${n}1`, twin_listing_id: `${n}2`, last_sync_at });
      h.tables["channex_twin_links"]!.push(pair("A", "2026-10-11T00:00:00Z"), pair("B", null));
      const all = await run(allSyncTargets());
      const proof = (id: string) => all.find((t) => t.listingId === id)!.knownMapped ?? false;
      expect(["L1", "L2", "A1", "A2", "B1", "B2"].map(proof)).toEqual([true, false, true, true, false, false]);
    });
  });
  it("bloqueio que passa do fim da janela fecha as noites de dentro dela", async () => {
    h.tables["property_reservations"]!.push({ ...block, checkin_date: "2027-03-20", checkout_date: "2027-05-01" });
    await run(syncRealAvailability(T, null));
    expect(calls()).toEqual([["2026-12-26", "2027-03-19", 1], ["2027-03-20", "2027-12-26", 0]]);
  });
  it("o 'fora da janela' importado não fecha data, nem quando a janela alcança o fim dele", async () => {
    h.channel = { attributes: { rate_plans: [{ settings: { listing_id: "L", availability_rule: { max_days_notice: 270 } } }] } };
    h.tables["property_reservations"]!.push({ ...block, raw_summary: "Bloqueio importado do Airbnb (iCal)", created_at: "2026-10-19T22:25:24Z", checkin_date: "2027-07-16", checkout_date: "2027-10-20" });
    vi.setSystemTime(Date.parse("2027-01-24T15:00:00Z"));
    await run(syncRealAvailability(T, null));
    expect(calls()).toEqual([["2027-01-24", "2027-10-21", 1], ["2027-10-22", "2028-01-24", 0]]);
  });
  it("reservas da plataforma ilegíveis: nada sai e a nova tentativa fica agendada", async () => {
    bookingsFail = true;
    await expect(run(syncRealAvailability(T, null))).rejects.toThrow("503");
    expect(sent).toEqual([]);
    expect(resyncs()).toHaveLength(1);
  });
  it("lista de gêmeos ilegível lança, em vez de recalcular o principal sozinho", async () => {
    h.fail["channex_twin_links"] = Infinity;
    await expect(run(allSyncTargets())).rejects.toThrow("gêmeos");
  });
});

describe("seedUnitCalendar: falha fechada", () => {
  beforeEach(() => {
    h.tables["property_listing_raw_data"]!.push({ property_id: "P", channex_property_id: "CP", channex_room_type_id: "RT", channex_rate_plan_id: "RP", channex_channel_id: "C", airbnb_listing_id: "L", properties: {} });
  });
  it("lê tudo: envia com o bloqueio fechado", async () => {
    h.tables["property_reservations"]!.push(block);
    expect((await run(seedUnitCalendar("P"))).ok).toBe(true);
    expect(calls()).toContainEqual(["2027-01-10", "2027-01-11", 0]);
  });
  it.each([
    ["bloqueios", () => (h.fail["property_reservations"] = Infinity)],
    ["conexão", () => (h.fail["property_listing_raw_data"] = Infinity)],
    ["janela", () => (h.channelFails = true)],
  ])("%s ilegíveis: lança e nada é enviado", async (_n, broke) => {
    broke();
    await expect(run(seedUnitCalendar("P"))).rejects.toThrow("Falha ao ler");
    expect(outbox()).toEqual([]);
    expect(sent).toEqual([]);
  });
});

describe("nova tentativa do recálculo", () => {
  it("espera crescente: 1, 3, 7, 15 e 31 minutos, depois de 30 em 30", () => {
    const due = (n: number, min: number) => resyncDue(0, n, min * 60_000);
    expect([due(0, 0.9), due(0, 1), due(1, 2.9), due(1, 3), due(4, 31), due(5, 60), due(5, 61)]).toEqual([false, true, false, true, true, false, true]);
  });
  it("uma pendência por alvo", async () => {
    await scheduleAvailabilityResync({ channexPropertyId: "CP" }, "x");
    await scheduleAvailabilityResync({ channexPropertyId: "CP" }, "y");
    await scheduleAvailabilityResync({ propertyId: "P" }, "z");
    expect(resyncs().map((r) => r.payload.target)).toEqual(["unidade:CP", "imovel:P"]);
  });
  it("continua pendente enquanto falha e fecha quando o recálculo completa", async () => {
    h.tables["channex_account_settings"]!.push({ owner_id: "O", operation_mode: "full" });
    h.tables["property_listing_raw_data"]!.push({ owner_id: "O", property_id: "P", channex_property_id: "CP", channex_room_type_id: "RT", channex_rate_plan_id: "RP", channex_channel_id: "C", airbnb_listing_id: "L" });
    h.tables["property_reservations"]!.push(block);
    h.fail["property_reservations"] = Infinity;
    await run(syncRealAvailability(T, null));
    vi.setSystemTime(Date.now() + 61_000);
    expect(await run(runAvailabilityResyncs())).toEqual({ done: 0, failed: 1 });
    expect(resyncs()).toMatchObject([{ processado: false, tentativas: 1 }]);
    h.fail = {};
    vi.setSystemTime(Date.now() + 130_000);
    expect(await run(runAvailabilityResyncs())).toEqual({ done: 1, failed: 0 });
    expect(resyncs()).toMatchObject([{ processado: true, erro: null }]);
    expect(calls()).toContainEqual(["2027-01-10", "2027-01-11", 0]);
    expect(calls().some((c) => c[2] === 1)).toBe(true);
  });
  it("duas pendências do mesmo alvo: um recálculo, um alerta por dia e as duas encerradas", async () => {
    h.tables["channex_account_settings"]!.push({ owner_id: "O", operation_mode: "full" });
    h.tables["property_listing_raw_data"]!.push({ owner_id: "O", property_id: "P", channex_property_id: "CP", channex_room_type_id: "RT", channex_rate_plan_id: "RP", channex_channel_id: "C", airbnb_listing_id: "L" });
    const start = Date.now();
    for (const [id, sec] of [["a", 0], ["b", 1]] as const)
      resyncs().push({ id, evento: "availability_resync", payload: { target: "unidade:CP", target_unit: "CP" }, processado: false, tentativas: 4, created_at: new Date(start + sec * 1000).toISOString() });
    h.fail["property_reservations"] = Infinity;
    vi.setSystemTime(start + 32 * 60_000);
    expect(await run(runAvailabilityResyncs())).toEqual({ done: 0, failed: 1 });
    expect(resyncs()).toMatchObject([{ processado: false, tentativas: 5 }, { processado: false, tentativas: 5 }]);
    vi.setSystemTime(start + 62 * 60_000);
    expect(await run(runAvailabilityResyncs())).toEqual({ done: 0, failed: 1 });
    expect(h.tables["ai_system_events"]).toHaveLength(1);
    h.fail = {};
    vi.setSystemTime(start + 93 * 60_000);
    expect(await run(runAvailabilityResyncs())).toEqual({ done: 1, failed: 0 });
    expect(resyncs()).toMatchObject([{ processado: true, erro: null }, { processado: true, erro: null }]);
  });
  it("nunca é abandonada: depois de dias falhando segue pendente, com um alerta por dia, e ainda se resolve", async () => {
    h.tables["channex_account_settings"]!.push({ owner_id: "O", operation_mode: "full" });
    h.tables["property_listing_raw_data"]!.push({ owner_id: "O", property_id: "P", channex_property_id: "CP", channex_room_type_id: "RT", channex_rate_plan_id: "RP", channex_channel_id: "C", airbnb_listing_id: "L" });
    await scheduleAvailabilityResync({ channexPropertyId: "CP" }, "x");
    h.fail["property_reservations"] = Infinity;
    const events = () => h.tables["ai_system_events"] ?? [];
    const tick = async (min: number) => (vi.setSystemTime(Date.now() + min * 60_000), await run(runAvailabilityResyncs()));
    for (const min of [1, 2, 4, 8]) await tick(min + 0.1);
    expect(events()).toEqual([]);
    await tick(16.5);
    expect(events()).toMatchObject([{ event_type: SEND_STUCK_EVENT, property_id: "P", tenant_id: "O", result: "pending" }]);
    await tick(31);
    expect(events()).toHaveLength(1);
    await tick(72 * 60);
    expect(events()).toHaveLength(2);
    expect(resyncs()).toMatchObject([{ processado: false, tentativas: 7 }]);
    h.fail = {};
    expect(await tick(31)).toEqual({ done: 1, failed: 0 });
    expect(resyncs()).toMatchObject([{ processado: true }]);
  });
});
