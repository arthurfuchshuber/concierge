/**
 * M7.5.68: o servidor encerrou o atendimento no meio. Banco em memória com os filtros e a chave única dos eventos;
 * varredura, reserva, disparo, turno dos dois canais, barreira e aviso REAIS. Só geração, plano e push são falsos.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SweepGeneration, SweepMessage } from "../post-pause-sweep.server";

type Row = Record<string, unknown>;
const CONV = "a0000000-0000-4000-8000-00000000c0a1";
const PROP = "a0000000-0000-4000-8000-0000000000b1";
const OWNER = "a0000000-0000-4000-8000-0000000000a1";
const G1 = "a0000000-0000-4000-8000-0000000000d1";
const T0 = Date.parse("2026-12-26T20:05:00.000Z");
const at = (min: number) => new Date(T0 + min * 60_000).toISOString();

const h = vi.hoisted(() => ({
  t: {} as Record<string, Array<Record<string, unknown>>>,
  queue: [] as Array<Record<string, unknown>>,
  failRead: "",
  onRead: null as null | ((table: string, write: boolean) => void),
  failUpdate: false,
  failRelease: false,
  during: () => {},
  calls: 0,
  die: false,
  push: 0,
}));

function makeDb() {
  const from = (table: string) => {
    const preds: Array<(r: Row) => boolean> = [];
    let patch: Row | null = null;
    let inserted: Row | null = null;
    let conflict = false;
    let desc = false;
    const run = () => {
      if (inserted) return conflict ? { data: null, error: { code: "23505" } } : { data: [inserted], error: null };
      if (h.failRead === table && !patch) return { data: null, error: { message: "x" } };
      if (patch && h.failUpdate && patch["status"] === "needs_human") return { data: null, error: { message: "x" } };
      const hit = (h.t[table] ?? []).filter((r) => preds.every((p) => p(r)));
      if (patch) for (const r of hit) Object.assign(r, patch);
      const out = hit.map((r) => ({ ...r }));
      h.onRead?.(table, !!patch); // o que muda aqui já não está no que foi lido
      if (desc) out.sort((a, b) => String(b["created_at"]).localeCompare(String(a["created_at"])));
      return { data: out as Row[] | null, error: null as unknown };
    };
    const q: Row = {};
    const add = (p: (r: Row) => boolean) => (preds.push(p), q);
    const one = async () => {
      const r = run();
      return { data: r.data?.[0] ?? null, error: r.error };
    };
    const same = (a: unknown, b: unknown) => (a ?? null) === b;
    return Object.assign(q, {
      select: () => q,
      limit: () => q,
      range: () => q,
      not: () => q,
      or: () => q,
      like: (c: string, v: string) => add((r) => String(r[c]).startsWith(v.replace("%", ""))),
      order: () => ((desc = true), q),
      gte: (c: string, v: string) => add((r) => String(r[c]) >= v),
      lt: (c: string, v: string) => add((r) => String(r[c]) < v),
      eq: (c: string, v: unknown) => add((r) => r[c] === v),
      neq: (c: string, v: unknown) => add((r) => r[c] !== v),
      is: (c: string, v: unknown) => add((r) => same(r[c], v)),
      in: (c: string, v: unknown[]) => add((r) => v.includes(r[c])),
      update: (p: Row) => ((patch = p), q),
      insert: (r: Row) => {
        const rows = (h.t[table] ??= []);
        inserted = { id: `novo${rows.length}`, created_at: new Date().toISOString(), is_internal_note: false, ...r };
        conflict = rows.some((x) => x["id"] === inserted!["id"]);
        if (!conflict) rows.push(inserted);
        return q;
      },
      single: one,
      maybeSingle: one,
      then: (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve().then(run).then(ok, ko),
    });
  };
  const rpc = async (fn: string, a: Row) => {
    if (fn === "guest_ai_release_unsent_turn") {
      if (h.failRelease) return { data: null, error: { message: "x" } };
      h.t["guest_ai_turns"] = h.t["guest_ai_turns"]!.filter(
        (g) => g["state"] === "generating" || !(g["trigger_message_id"] === a["p_trigger_message_id"] && String(g["created_at"]) < String(a["p_before"])),
      );
      return { data: 1, error: null };
    }
    if (fn === "dispatch_guest_ai_turn") h.queue.push(a["p_turn"] as Row);
    return { data: 7, error: null };
  };
  return { from, rpc };
}
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: makeDb() }));
vi.mock("@/lib/plan-guard.server", () => ({
  assertFeature: async () => {},
  resolveOwnerPlanAdmin: async () => ({ features: { guestChat: true } }),
}));
vi.mock("@/lib/handoff.server", async (orig) => ({
  ...(await orig<Row>()),
  getPropertyNotifiableUsers: async () => ["u"],
  sendHandoffPush: async () => (h.push++, { sent: 1, failed: 0 }),
}));
vi.mock("@/lib/guest-push.server", () => ({ sendPushToGuest: async () => {} }));
vi.mock("@/lib/guest-ai/slot.server", () => ({
  NO_AI_HANDOFF_REASON: "sem IA",
  // o banco aceita uma geração por mensagem: quem chega depois recebe a que existe e se cala
  requestGuestAiReply: async (r: { messageId: string }) => {
    if (h.t["guest_ai_turns"]!.some((g) => g["trigger_message_id"] === r.messageId)) return { reply: "", handoff: false };
    h.calls++;
    const g = gen({ trigger_message_id: r.messageId, created_at: new Date().toISOString(), state: "generating", outcome_code: null });
    h.t["guest_ai_turns"]!.push(g);
    if (h.die) {
      Object.assign(g, { state: "generation_failed", outcome_code: "generation_timeout" });
      throw new Error("1102");
    }
    h.during();
    g["state"] = "available";
    return { reply: "Resposta da IA.", handoff: false };
  },
}));

const msg = (id: string, who: "guest" | "human" | "ai" | "system", min: number): Row & SweepMessage => ({
  id,
  conversation_id: CONV,
  role: who === "guest" ? "user" : "assistant",
  sender_type: who,
  content: `texto ${id}`,
  created_at: at(min),
  is_internal_note: false,
});
const gen = (extra: Row = {}): Row & SweepGeneration => ({
  conversation_id: CONV,
  property_id: PROP,
  surface: "airbnb",
  trigger_message_id: G1,
  created_at: at(0.1),
  state: "generation_failed",
  outcome_code: "generation_timeout",
  ...extra,
});
const conv = () => h.t["property_chat_conversations"]![0]!;
const events = (type: string) => (h.t["ai_system_events"] ?? []).filter((e) => e["event_type"] === type);
const sent = () => h.t["property_chat_messages"]!.filter((m) => m["sender_type"] === "ai").length;

function seed(surface: "airbnb" | "guide", o: { gens?: Row[]; messages?: Row[]; conv?: Row; listing?: Row } = {}) {
  h.t = {
    property_chat_conversations: [
      {
        id: CONV, property_id: PROP, status: "ai", assigned_to: null, guest_name: "H", ai_paused: false, paused_until: null,
        guest_session_id: surface === "airbnb" ? "airbnb:t1" : "aparelho-1", last_message_at: at(0), reservation_id: "r1", ...o.conv,
      },
    ],
    property_chat_messages: o.messages ?? [msg(G1, "guest", 0)],
    guest_ai_turns: o.gens ?? [gen()],
    ai_system_events: [],
    properties: [{ id: PROP, name: "Casa", owner_id: OWNER, published: true }],
    property_listing_raw_data: [{ property_id: PROP, airbnb_ai_enabled: true, airbnb_ai_toggled_at: at(-9999), ...o.listing }],
  };
}
async function sweep(min: number) {
  vi.setSystemTime(T0 + min * 60_000);
  const { runDeadTurnResume } = await import("../dead-turn-resume.server");
  return runDeadTurnResume({ db: makeDb(), env: {} });
}
/** Entrega o próximo disparo da fila ao turno real do canal. */
async function deliver(body = h.queue.shift()!) {
  if (body["surface"] === "guide_chat") {
    const g = await import("../guide-turn.server");
    return void (await g.runGuideResumeTurn(makeDb(), g.parseGuideResume(body)!).catch(() => {}));
  }
  const a = await import("../channex-messages.server");
  await a.runAirbnbAiTurn(makeDb(), a.parseAirbnbTurnPayload(body)!).catch(() => {});
}

beforeEach(() => {
  vi.useFakeTimers({ now: T0, toFake: ["Date"] });
  vi.stubEnv("CHANNEX_API_KEY", "chave-de-teste");
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ data: { id: "enviada" } }), { status: 200 }));
  Object.assign(h, { queue: [], failRead: "", onRead: null, failUpdate: false, failRelease: false, during: () => {}, calls: 0, die: false, push: 0 });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe.each(["airbnb", "guide"] as const)("turno morto · %s", (surface) => {
  it("o servidor encerrou o turno: a IA responde a mesma mensagem, uma vez só", async () => {
    seed(surface);
    expect(await sweep(5)).toMatchObject({ resumed: 1, failed: 0 });
    expect(await sweep(5)).toMatchObject({ resumed: 0 });
    expect(h.queue).toHaveLength(1);
    await deliver();
    expect(sent()).toBe(1);
    await sweep(15);
    expect([sent(), h.queue.length, h.push]).toEqual([1, 0, 0]);
  });

  it("duas varreduras ao mesmo tempo: só uma reserva a vez", async () => {
    seed(surface);
    vi.setSystemTime(T0 + 5 * 60_000);
    const { runDeadTurnResume } = await import("../dead-turn-resume.server");
    await Promise.all([runDeadTurnResume({ db: makeDb(), env: {} }), runDeadTurnResume({ db: makeDb(), env: {} })]);
    expect(h.queue).toHaveLength(1);
  });

  it("sem geração: espera o disparo que ainda pode estar na fila e só então retoma", async () => {
    seed(surface, { gens: [] });
    await sweep(5);
    expect(h.queue).toHaveLength(0);
    await sweep(6);
    expect(h.queue).toHaveLength(1);
  });

  it("disparo original que chega depois da retomada sai em silêncio", async () => {
    seed(surface, { gens: [] });
    await sweep(6);
    const original = { ...h.queue[0]! };
    await deliver();
    await deliver(original);
    expect([sent(), h.calls, h.push, conv()["status"]]).toEqual([1, 1, 0, "ai"]);
  });

  it("resposta original tardia durante a retomada: a barreira descarta a segunda", async () => {
    seed(surface);
    await sweep(5);
    h.during = () => void h.t["property_chat_messages"]!.push(msg("tardia", "ai", 5.1));
    await deliver();
    expect(sent()).toBe(1);
  });

  it("mensagem nova do hóspede durante a retomada: quem responde é o turno dela", async () => {
    seed(surface);
    await sweep(5);
    h.during = () => void h.t["property_chat_messages"]!.push(msg("g2", "guest", 5.1));
    await deliver();
    expect([sent(), h.push]).toEqual([0, 0]);
  });

  it("a equipe assumiu entre a reserva e o turno: a IA não fala", async () => {
    seed(surface);
    await sweep(5);
    Object.assign(conv(), { status: "assigned", assigned_to: "u" });
    await deliver();
    expect([sent(), h.push]).toEqual([0, 0]);
  });

  describe("a equipe age entre a leitura da varredura e a retomada", () => {
    /** Aplica a mudança logo depois da n-ésima leitura da conversa. */
    const afterRead = (n: number, change: Row | null) => {
      h.onRead = (table, write) => {
        if (table !== "property_chat_conversations" || write || --n > 0) return;
        h.onRead = null;
        if (change) Object.assign(conv(), change);
        else h.failRead = "property_chat_conversations";
      };
    };
    const VENCIDA = { ai_paused: true, paused_until: at(1) };
    const RENOVADA = { ai_paused: true, paused_until: at(15) };

    it.each([
      ["renova a pausa depois da varredura ler", 1],
      ["renova a pausa depois da releitura", 2],
    ])("%s: a pausa fica e a IA não fala", async (_n, reads) => {
      seed(surface, { conv: VENCIDA });
      afterRead(reads, RENOVADA);
      expect(await sweep(5)).toMatchObject({ resumed: 0, alerted: 0 });
      expect(conv()).toMatchObject(RENOVADA);
      expect([h.queue.length, events("guest_ai.dead_turn_resume").length]).toEqual([0, 0]);
    });

    it.each([
      ["assume", { status: "assigned", assigned_to: "u" }],
      ["encerra", { status: "resolved" }],
      ["vai para a fila da equipe", { status: "needs_human" }],
      ["não dá para reler", null],
    ])("%s: não mexe", async (_n, change) => {
      seed(surface);
      afterRead(1, change);
      await sweep(5);
      expect([h.queue.length, events("guest_ai.dead_turn_resume").length]).toEqual([0, 0]);
    });

    it("conversa em Humano sem responsável: só volta à IA se a pausa lida foi a que venceu", async () => {
      const waiting = { status: "assigned", ...VENCIDA };
      seed(surface, { conv: waiting });
      h.onRead = (table, write) => {
        // a equipe fala logo depois de a pausa vencida ser limpa
        if (table === "property_chat_conversations" && write && conv()["ai_paused"] === false) {
          h.onRead = null;
          Object.assign(conv(), RENOVADA);
        }
      };
      await sweep(5);
      expect(conv()).toMatchObject({ status: "assigned", ...RENOVADA });
      expect(h.queue).toHaveLength(0);
      seed(surface, { conv: waiting });
      await sweep(5);
      expect([conv()["status"], h.queue.length]).toEqual(["ai", 1]);
    });

    it("a equipe volta antes do aviso da segunda morte: nenhum aviso", async () => {
      seed(surface);
      h.failRelease = true;
      await sweep(5);
      afterRead(1, RENOVADA);
      expect(await sweep(11)).toMatchObject({ alerted: 0 });
      expect([h.push, conv()["status"]]).toEqual([0, "ai"]);
    });
  });

  it("segunda morte: um aviso à equipe, com o motivo", async () => {
    seed(surface);
    await sweep(5);
    // a interrupção não passa por nenhum tratamento de erro: só a linha fica
    h.queue = [];
    h.t["guest_ai_turns"] = [gen({ created_at: at(5.2) })];
    expect(await sweep(7)).toMatchObject({ alerted: 0 });
    expect(await sweep(10)).toMatchObject({ alerted: 1, resumed: 0 });
    expect(conv()).toMatchObject({ status: "needs_human", handoff_reason: expect.stringContaining("interrompido duas vezes") });
    // a equipe devolve sem responder: não há segundo aviso pela mesma mensagem
    conv()["status"] = "ai";
    await sweep(20);
    expect([h.push, h.queue.length, events("guest_ai.dead_turn_alerted").length]).toEqual([1, 0, 1]);
  });

  it("falha depois da reserva: não repete o turno e a equipe fica sabendo", async () => {
    seed(surface);
    h.failRelease = true;
    expect(await sweep(5)).toMatchObject({ failed: 1 });
    expect(await sweep(8)).toMatchObject({ alerted: 0 });
    expect(await sweep(11)).toMatchObject({ alerted: 1 });
    expect([h.queue.length, h.push]).toEqual([0, 1]);
  });

  it("a equipe entrou depois da reserva: sem aviso enquanto a pausa dela vale", async () => {
    seed(surface);
    h.failRelease = true;
    await sweep(5);
    Object.assign(conv(), { ai_paused: true, paused_until: at(30) });
    expect(await sweep(15)).toMatchObject({ alerted: 0 });
    expect(h.push).toBe(0);
  });

  it("aviso que não ficou gravado é tentado de novo, com limite", async () => {
    seed(surface);
    h.failRelease = true;
    await sweep(5);
    h.failUpdate = true;
    for (const m of [15, 20, 25, 30, 35]) expect(await sweep(m)).toMatchObject({ alerted: 0 });
    expect(events("guest_ai.dead_turn_alert")).toHaveLength(3);
  });

  it("mensagem automática por último não conta como resposta", async () => {
    seed(surface, { messages: [msg(G1, "guest", 0), msg("s", "system", 1)] });
    await sweep(5);
    expect(h.queue).toHaveLength(1);
  });

  it.each([
    ["silêncio", { state: "no_suggestion", outcome_code: "silence" }],
    ["recusa", { outcome_code: "structural_block" }],
    ["bloqueio do fornecedor", { outcome_code: "provider_error" }],
    ["orçamento", { outcome_code: "daily_budget_exceeded" }],
    ["resposta pronta", { state: "available", outcome_code: null }],
    ["ainda gerando", { state: "generating", outcome_code: null }],
  ])("%s não é turno morto", async (_n, extra) => {
    seed(surface, { gens: [gen(extra)] });
    expect(await sweep(30)).toMatchObject({ resumed: 0, alerted: 0, failed: 0 });
    expect(events("guest_ai.dead_turn_resume")).toHaveLength(0);
  });

  it.each([
    ["pausa vigente", { ai_paused: true, paused_until: at(60) }],
    ["alguém assumiu", { status: "assigned", assigned_to: "u" }],
    ["na fila da equipe", { status: "needs_human" }],
    ["encerrada", { status: "resolved" }],
  ])("%s: não mexe", async (_n, c) => {
    seed(surface, { conv: c });
    expect(await sweep(10)).toMatchObject({ checked: 0 });
    expect(h.queue).toHaveLength(0);
  });

  it.each(["ai", "human"] as const)("já respondida por %s: não mexe", async (who) => {
    seed(surface, { messages: [msg(G1, "guest", 0), msg("r", who, 1)] });
    await sweep(20);
    expect(h.queue).toHaveLength(0);
  });

  it.each(["property_chat_conversations", "property_chat_messages", "guest_ai_turns", "ai_system_events", "properties"])(
    "leitura de %s com falha: não mexe",
    async (table) => {
      seed(surface);
      h.failRead = table;
      const r = await sweep(10);
      if (table !== "properties") expect(r.failed).toBe(0);
      expect([h.queue.length, h.push, events("guest_ai.dead_turn_resume").length]).toEqual([0, 0, 0]);
    },
  );

  it("mensagem com mais de 3 horas não é retomada", async () => {
    seed(surface);
    await sweep(181);
    expect(h.queue).toHaveLength(0);
  });
});

describe("turno morto · IA ligada depois da mensagem (Airbnb, sem geração)", () => {
  it.each([
    ["ligada depois", { airbnb_ai_toggled_at: at(1) }, false, 0],
    ["desligada", { airbnb_ai_enabled: false }, false, 0],
    ["hora desconhecida", { airbnb_ai_toggled_at: null }, false, 0],
    ["nunca tocada, IA já atuava antes", { airbnb_ai_toggled_at: null }, true, 1],
  ])("%s", async (_n, listing, before, n) => {
    seed("airbnb", { listing, gens: before ? [gen({ trigger_message_id: "outra", conversation_id: "c2", created_at: at(-60), state: "available" })] : [] });
    await sweep(6);
    expect(h.queue).toHaveLength(n);
  });
});

describe("turno morto · escrita durante a pausa", () => {
  const plan = async (sweepCovers: boolean, generations: SweepGeneration[], min: number) => {
    const { planDeadTurn } = await import("../dead-turn-resume.server");
    return planDeadTurn({
      messages: [msg("h", "human", -5), msg(G1, "guest", 0)],
      generations, sweepCovers, resumedAt: null, nowMs: T0 + min * 60_000, maxAgeMs: 180 * 60_000,
    });
  };
  it("no Airbnb é da varredura pós-pausa, até o turno dela morrer", async () => {
    expect(await plan(true, [], 60)).toBeNull();
    expect(await plan(true, [gen({ created_at: at(-1) })], 60)).toBeNull();
    expect((await plan(true, [gen({ created_at: at(6) })], 10))?.step).toBe("resume");
  });
  it("no guia, conta do fim da pausa", async () => {
    expect(await plan(false, [], 10)).toBeNull();
    expect((await plan(false, [], 11))?.step).toBe("resume");
  });
});
