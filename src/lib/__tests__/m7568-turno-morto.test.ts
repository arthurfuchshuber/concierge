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
  failInsert: "",
  failSay: false,
  failNotSentRead: false,
  onInsert: null as null | ((r: Record<string, unknown>) => void),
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
    let failed = false;
    let desc = false;
    const run = () => {
      if (failed) return { data: null, error: { code: "08006" } };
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
      eq: (c: string, v: unknown) => {
        if (v === "guest_ai.reply_not_sent" && h.failNotSentRead) failed = true;
        return add((r) => r[c] === v);
      },
      neq: (c: string, v: unknown) => add((r) => r[c] !== v),
      is: (c: string, v: unknown) => add((r) => same(r[c], v)),
      in: (c: string, v: unknown[]) => add((r) => v.includes(r[c])),
      update: (p: Row) => ((patch = p), q),
      insert: (r: Row) => {
        const rows = (h.t[table] ??= []);
        if ((h.failInsert && r["event_type"] === h.failInsert) || (h.failSay && r["sender_type"] === "ai")) return (failed = true), q;
        inserted = { id: `novo${rows.length}`, created_at: new Date().toISOString(), is_internal_note: false, ...r };
        conflict = rows.some((x) => x["id"] === inserted!["id"]);
        if (!conflict) rows.push(inserted);
        h.onInsert?.(r);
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
    Object.assign(g, { id: `nova${h.calls}`, state: "available", outcome_kind: "reply", suggested_text: "Resposta da IA.", generation_finished_at: new Date().toISOString() });
    return { reply: "Resposta da IA.", handoff: false, turnId: g["id"] };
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
  Object.assign(h, { queue: [], failRead: "", onRead: null, failUpdate: false, failRelease: false, failInsert: "", failSay: false, failNotSentRead: false, onInsert: null, during: () => {}, calls: 0, die: false, push: 0 });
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

  it("M7.5.132: aguardando a equipe, sem ninguém nela, a geração morta é retomada e o hóspede recebe resposta", async () => {
    seed(surface, { conv: { status: "needs_human" } });
    expect(await sweep(5)).toMatchObject({ resumed: 1, failed: 0 });
    await deliver();
    expect(sent()).toBe(1);
  });

  it.each([
    ["alguém da equipe assumiu", { conv: { status: "needs_human", assigned_to: "u" } }],
    ["não houve geração (pode ser uma trava que calou de propósito)", { conv: { status: "needs_human" }, gens: [] }],
    ["o assunto foi resolvido", { conv: { status: "resolved" } }],
  ])("M7.5.132: aguardando a equipe e %s: não retoma", async (_n, o) => {
    seed(surface, o);
    await sweep(6);
    expect(h.queue).toHaveLength(0);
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

describe("M7.5.88 · guia: a IA escreveu e a resposta não chegou", () => {
  const written = (extra: Row = {}) =>
    gen({
      id: "g-escrita", surface: "guide_chat", state: "available", outcome_kind: "reply", outcome_code: null,
      suggested_text: "Texto antigo.", generation_finished_at: at(0.5), ...extra,
    });
  const DELIVERY = "guest_ai.guide_delivery";
  const NOT_SENT = "guest_ai.reply_not_sent";
  const notSent = (reason: string) =>
    h.t["ai_system_events"]!.push({ id: `n-${reason}`, event_type: NOT_SENT, entity_id: G1, conversation_id: CONV, metadata: { reason } });
  const owners = () => events(DELIVERY).map((e) => e["reason"]);
  /** O turno que escreveu a resposta, ainda vivo, chega à gravação. */
  const original = async (over: Row = {}) => {
    const { completeGuideTurn } = await import("../guide-turn.server");
    return completeGuideTurn(makeDb(), {
      ai: { reply: "Texto antigo.", handoff: false, turnId: "g-escrita", ...over },
      prop: { id: PROP, name: "Casa", owner_id: OWNER },
      conversationId: CONV, trigger: { id: G1, created_at: at(0) }, assigneeAtStart: null,
      guestName: "H", guestMessage: "x", notifiedUserIds: [],
      deliver: async (text) => (h.t["property_chat_messages"]!.push({ ...msg("orig", "ai", 6), content: text }), true),
    });
  };

  it("escreve de novo pelo contexto de agora, uma vez, e nunca entrega o texto antigo", async () => {
    seed("guide", { gens: [written()] });
    expect(await sweep(5)).toMatchObject({ resumed: 1, failed: 0 });
    expect(await sweep(5)).toMatchObject({ resumed: 0 });
    await deliver();
    const said = h.t["property_chat_messages"]!.filter((m) => m["sender_type"] === "ai").map((m) => m["content"]);
    expect(said).toEqual(["Resposta da IA."]);
    await sweep(15);
    expect([sent(), h.queue.length, h.push, h.calls]).toEqual([1, 0, 0, 1]);
    expect(events("guest_ai.dead_turn_resume")).toMatchObject([{ reason: "resposta_nao_entregue", metadata: { turn_id: "g-escrita" } }]);
    expect(owners()).toEqual(["retomada", "entrega"]);
  });

  it("espera 3 minutos do fim da escrita, não do começo", async () => {
    seed("guide", { gens: [written({ generation_finished_at: at(2) })] });
    await sweep(4.9);
    expect(h.queue).toHaveLength(0);
    await sweep(5);
    expect(h.queue).toHaveLength(1);
  });

  it("no Airbnb não há retomada de resposta escrita", async () => {
    seed("airbnb", { gens: [written({ surface: "airbnb" })] });
    expect(await sweep(10)).toMatchObject({ resumed: 0, alerted: 0, failed: 0 });
    expect(h.queue).toHaveLength(0);
  });

  it.each([
    ["calada de propósito", { outcome_code: "no_question_ack" }],
    ["silêncio", { state: "no_suggestion", outcome_kind: "silence" }],
    ["só encaminhar", { state: "no_suggestion", outcome_kind: "human_action" }],
    ["disponível que não é resposta", { outcome_kind: "silence" }],
    ["sem texto", { suggested_text: "  " }],
    ["substituída", { state: "superseded" }],
    ["fim desconhecido", { generation_finished_at: null }],
    ["sem identificador", { id: undefined }],
  ])("%s: não retoma nem avisa", async (_n, extra) => {
    seed("guide", { gens: [written(extra)] });
    for (const m of [5, 20, 60]) expect(await sweep(m)).toMatchObject({ resumed: 0, alerted: 0, failed: 0 });
    expect(h.t["ai_system_events"]).toEqual([]);
  });

  it.each(["team", "newer_guest_message", "already_answered", "unknown_state", "empty_text"])(
    "motivo registrado (%s): não retoma",
    async (reason) => {
      seed("guide", { gens: [written()] });
      notSent(reason);
      expect(await sweep(10)).toMatchObject({ resumed: 0, alerted: 0, failed: 0 });
    },
  );

  it.each([["a equipe falou", "human"], ["a IA respondeu", "ai"]] as const)("%s depois: não retoma", async (_n, who) => {
    seed("guide", { gens: [written()], messages: [msg(G1, "guest", 0), msg("r", who, 1)] });
    expect(await sweep(20)).toMatchObject({ resumed: 0, alerted: 0 });
  });

  it("mensagem nova do hóspede: a antiga não é retomada", async () => {
    seed("guide", { gens: [written()], messages: [msg(G1, "guest", 0), msg("g2", "guest", 19)] });
    expect(await sweep(20)).toMatchObject({ resumed: 0, alerted: 0 });
  });

  it.each(["property_chat_conversations", "property_chat_messages", "guest_ai_turns", "ai_system_events", "properties"])(
    "leitura de %s com falha: não retoma",
    async (table) => {
      seed("guide", { gens: [written()] });
      h.failRead = table;
      await sweep(10);
      expect([h.queue.length, h.push, h.t["ai_system_events"]!.length]).toEqual([0, 0, 0]);
    },
  );

  it("só a leitura dos motivos falha: não retoma", async () => {
    seed("guide", { gens: [written()] });
    h.failNotSentRead = true;
    await sweep(10);
    expect([h.queue.length, h.t["ai_system_events"]!.length]).toEqual([0, 0]);
  });

  describe("corrida entre o turno original e a retomada", () => {
    it("a retomada reservou antes: o original não grava", async () => {
      seed("guide", { gens: [written()] });
      await sweep(5);
      expect(await original()).toMatchObject({ reply: "", handoff: false });
      await deliver();
      expect([sent(), h.push, owners()]).toEqual([1, 0, ["retomada", "entrega"]]);
      expect(events(NOT_SENT)).toMatchObject([{ metadata: { reason: "duplicate" } }]);
    });

    it("o original reservou antes: a geração não é descartada nem há segundo turno", async () => {
      seed("guide", { gens: [written()] });
      vi.setSystemTime(T0 + 5 * 60_000);
      const { completeGuideTurn } = await import("../guide-turn.server");
      let resumed: unknown;
      await completeGuideTurn(makeDb(), {
        ai: { reply: "Texto antigo.", handoff: false, turnId: "g-escrita" },
        prop: { id: PROP, name: "Casa", owner_id: OWNER },
        conversationId: CONV, trigger: { id: G1, created_at: at(0) }, assigneeAtStart: null,
        guestName: "H", guestMessage: "x", notifiedUserIds: [],
        // a varredura passa entre a reserva e a gravação
        deliver: async () => ((resumed = await sweep(5)), h.t["property_chat_messages"]!.push(msg("orig", "ai", 5)), true),
      });
      expect(resumed).toMatchObject({ resumed: 0, failed: 0 });
      expect([h.queue.length, h.t["guest_ai_turns"]!.length, sent()]).toEqual([0, 1, 1]);
      expect(await sweep(30)).toMatchObject({ resumed: 0, alerted: 0 });
    });

    it("o original morreu entre reservar e gravar: sem segunda resposta, um aviso à equipe", async () => {
      seed("guide", { gens: [written()] });
      h.t["ai_system_events"]!.push({ id: await deliveryId(), event_type: DELIVERY, reason: "entrega" });
      expect(await sweep(5)).toMatchObject({ resumed: 0, alerted: 0 });
      expect(await sweep(11)).toMatchObject({ alerted: 1 });
      expect(await sweep(20)).toMatchObject({ alerted: 0 });
      expect([h.queue.length, h.push, sent()]).toEqual([0, 1, 0]);
      expect(conv()).toMatchObject({ status: "needs_human", handoff_reason: expect.stringContaining("não chegou ao hóspede") });
    });

    it("reserva sem confirmação: a retomada não anda; o original responde mesmo assim", async () => {
      seed("guide", { gens: [written()] });
      h.failInsert = DELIVERY;
      expect(await sweep(5)).toMatchObject({ resumed: 0, failed: 0 });
      expect([h.queue.length, h.t["guest_ai_turns"]!.length]).toEqual([0, 1]);
      expect(await original()).toMatchObject({ reply: "Texto antigo." });
      expect(sent()).toBe(1);
    });

    it("a vez da retomada não ficou gravada: ela não toma a gravação do original", async () => {
      seed("guide", { gens: [written()] });
      h.failInsert = "guest_ai.dead_turn_resume";
      expect(await sweep(5)).toMatchObject({ resumed: 0, failed: 0 });
      expect([h.queue.length, owners()]).toEqual([0, []]);
    });

    it("a equipe falou depois da reserva do original: a última conferência ainda barra", async () => {
      seed("guide", { gens: [written()] });
      h.onInsert = (r) => {
        if (r["event_type"] === DELIVERY) h.t["property_chat_messages"]!.push(msg("eq", "human", 0.6));
      };
      expect(await original()).toMatchObject({ reply: "", humanMode: true });
      expect(sent()).toBe(0);
    });
  });

  it.each([
    ["o servidor corta a nova vez", { state: "generation_failed", outcome_code: "generation_timeout" }, "interrompido duas vezes"],
    ["a nova resposta também se perde", {}, "não chegou ao hóspede"],
  ])("%s: um aviso só, sem terceira vez", async (_n, extra, reason) => {
    seed("guide", { gens: [written()] });
    await sweep(5);
    await original(); // o original tardio perde a reserva; o registro dele não pode calar o aviso
    h.queue = [];
    h.t["guest_ai_turns"] = [written({ id: "g-2", created_at: at(5.2), generation_finished_at: at(5.5), ...extra })];
    expect(await sweep(8)).toMatchObject({ alerted: 0 });
    expect(await sweep(10)).toMatchObject({ alerted: 1, resumed: 0 });
    conv()["status"] = "ai";
    expect(await sweep(20)).toMatchObject({ alerted: 0, resumed: 0 });
    expect([h.push, h.queue.length, sent()]).toEqual([1, 0, 0]);
    expect(conv()["handoff_reason"]).toEqual(expect.stringContaining(reason));
  });

  describe("a gravação da resposta falha", () => {
    /** Turno original cuja gravação falha: fica `failed`, a reserva `entrega` e, se o aviso também falhar, mais nada. */
    const originalFails = async (landed: boolean) => {
      seed("guide", { gens: [written()] });
      const { completeGuideTurn } = await import("../guide-turn.server");
      await expect(
        completeGuideTurn(makeDb(), {
          ai: { reply: "Texto antigo.", handoff: false, turnId: "g-escrita" },
          prop: { id: PROP, name: "Casa", owner_id: OWNER },
          conversationId: CONV, trigger: { id: G1, created_at: at(0) }, assigneeAtStart: null,
          guestName: "H", guestMessage: "x", notifiedUserIds: [],
          deliver: async () => (landed && h.t["property_chat_messages"]!.push(msg("orig", "ai", 0.6)), false),
        }),
      ).rejects.toThrow("guide_delivery_failed");
      expect(events(NOT_SENT)).toMatchObject([{ metadata: { reason: "failed" } }]);
    };

    it("na primeira vez, sem aviso no turno: a equipe é avisada uma vez, sem segunda resposta", async () => {
      await originalFails(false);
      expect(await sweep(5)).toMatchObject({ resumed: 0, alerted: 0 });
      expect(await sweep(11)).toMatchObject({ alerted: 1 });
      conv()["status"] = "ai";
      expect(await sweep(20)).toMatchObject({ alerted: 0, resumed: 0 });
      expect([h.queue.length, h.push, sent()]).toEqual([0, 1, 0]);
    });

    it("a fala entrou apesar do erro: nem retomada nem aviso", async () => {
      await originalFails(true);
      for (const m of [5, 11, 20]) expect(await sweep(m)).toMatchObject({ resumed: 0, alerted: 0 });
      expect([h.push, sent()]).toEqual([0, 1]);
    });

    it.each([
      ["o próprio turno avisa", false],
      ["o aviso do turno também falha", true],
    ])("na segunda vez, %s: um aviso só", async (_n, noticeFails) => {
      // o turno da retomada lê o imóvel junto da conversa para avisar
      seed("guide", { gens: [written()], conv: { properties: { id: PROP, name: "Casa", owner_id: OWNER } } });
      await sweep(5);
      Object.assign(h, { failSay: true, failUpdate: noticeFails });
      await deliver();
      const before = h.push;
      Object.assign(h, { failSay: false, failUpdate: false });
      const later = await sweep(11);
      expect(later).toMatchObject({ resumed: 0, alerted: noticeFails ? 1 : 0 });
      expect(await sweep(20)).toMatchObject({ resumed: 0, alerted: 0 });
      expect([conv()["status"], sent(), h.queue.length]).toEqual(["needs_human", 0, 0]);
      if (!noticeFails) expect([before, h.push]).toEqual([1, 1]);
    });
  });

  it("falha ao descartar a geração: nada é enviado e a equipe é avisada uma vez", async () => {
    seed("guide", { gens: [written()] });
    h.failRelease = true;
    expect(await sweep(5)).toMatchObject({ failed: 1 });
    expect(await sweep(11)).toMatchObject({ alerted: 1 });
    expect([sent(), h.push]).toEqual([0, 1]);
  });

  const deliveryId = async () => (await import("../audit/events.server")).eventIdOf(DELIVERY, "g-escrita");
});

/** M7.5.94: varredura pós-pausa, reserva, disparo, turno do Airbnb, barreira e aviso REAIS, minuto a minuto. */
describe("retomada depois da pausa · uma vez só, e nunca abandonada", () => {
  const paused = (o: Parameters<typeof seed>[1] = {}) =>
    seed("airbnb", {
      gens: [],
      messages: [msg("h1", "human", 0), msg(G1, "guest", 3)],
      conv: { ai_paused: true, paused_until: at(10), last_message_at: at(3) },
      ...o,
    });
  const resume = async (min: number) => {
    vi.setSystemTime(T0 + min * 60_000);
    const { runPostPauseSweep } = await import("../post-pause-sweep.server");
    return runPostPauseSweep({ db: makeDb(), env: {} });
  };
  const reserved = () => events("guest_ai.pause_resume");

  it("um minuto depois da espera a IA responde, e só uma vez", async () => {
    paused();
    expect(await resume(10)).toMatchObject({ answered: 0 });
    expect(await resume(10.6)).toMatchObject({ answered: 1 });
    await deliver();
    for (const m of [11.6, 12.6, 17, 30]) await resume(m);
    expect([sent(), h.queue.length, reserved().length]).toEqual([1, 0, 1]);
  });

  it("a reserva guarda só dado técnico, com o dono da conta", async () => {
    paused();
    await resume(10.6);
    expect(reserved()[0]).toMatchObject({
      tenant_id: OWNER,
      entity_id: G1,
      result: "pending",
      metadata: { attempt: 1, pause_ends_at: at(10), origin: "sweep", contract_version: 1 },
    });
  });

  it("duas execuções ao mesmo tempo (a de 1 e a de 5 minutos): um disparo", async () => {
    paused();
    await Promise.all([resume(10.6), resume(10.6)]);
    expect([h.queue.length, reserved().length]).toEqual([1, 1]);
  });

  it("disparo parado na fila: as execuções seguintes não disparam outro", async () => {
    paused();
    for (const m of [10.6, 11.6, 12.6, 13.6, 14.6, 15.6]) await resume(m);
    expect(h.queue).toHaveLength(1);
    await deliver();
    expect([sent(), h.calls]).toEqual([1, 1]);
  });

  it("turno que morre sem deixar geração: recuo entre as tentativas e um aviso à equipe no fim", async () => {
    paused();
    const tries: number[] = [];
    for (let m = 11; m < 60; m++) {
      await resume(m);
      if (h.queue.length) tries.push(m);
      h.queue = [];
      if (!h.push) await sweep(m);
      if (h.push && !tries.includes(-m) && conv()["status"] === "needs_human") break;
    }
    expect(tries).toEqual([11, 17, 28]);
    expect([h.push, sent()]).toEqual([1, 0]);
    expect(conv()["handoff_reason"]).toContain("depois da pausa");
    // a equipe devolve sem responder: nem disparo nem segundo aviso
    conv()["status"] = "ai";
    await resume(70);
    await sweep(70);
    expect([h.queue.length, h.push]).toEqual([0, 1]);
  });

  it("antes de esgotar as tentativas a outra rotina não avisa nem dispara", async () => {
    paused();
    await resume(11);
    h.queue = [];
    expect(await sweep(20)).toMatchObject({ resumed: 0, alerted: 0 });
  });

  it("turno que morre já gerando: quem retoma é a rotina do turno morto, e a varredura não repete", async () => {
    paused();
    await resume(11);
    h.die = true;
    await deliver();
    h.die = false;
    expect(await resume(12)).toMatchObject({ answered: 0 });
    expect(await sweep(16)).toMatchObject({ resumed: 1 });
    await deliver();
    expect([sent(), h.queue.length, h.push]).toEqual([1, 0, 0]);
  });

  it("a equipe fala entre a reserva e o turno: a IA se cala", async () => {
    paused();
    await resume(10.6);
    h.t["property_chat_messages"]!.push(msg("h2", "human", 10.7));
    Object.assign(conv(), { ai_paused: true, paused_until: at(20.7) });
    await deliver();
    expect([sent(), h.push]).toEqual([0, 0]);
  });

  it("a equipe fala enquanto a IA escreve: a última conferência descarta a resposta", async () => {
    paused();
    await resume(10.6);
    h.during = () => void h.t["property_chat_messages"]!.push(msg("h2", "human", 10.7));
    await deliver();
    expect([h.calls, sent()]).toEqual([1, 0]);
  });

  it("nova fala da equipe e nova pergunta: reserva nova, contada do novo fim da espera", async () => {
    paused();
    await resume(10.6);
    h.queue = [];
    h.t["property_chat_messages"]!.push(msg("h2", "human", 11), msg("g2", "guest", 12));
    Object.assign(conv(), { ai_paused: true, paused_until: at(21), last_message_at: at(12) });
    expect(await resume(20)).toMatchObject({ answered: 0 });
    expect(await resume(21.6)).toMatchObject({ answered: 1 });
    expect(reserved().map((e) => (e["metadata"] as Row)["pause_ends_at"])).toEqual([at(10), at(21)]);
  });

  it("a chave traz o fim da espera: reservas de uma espera não gastam as de outra", async () => {
    const { readPauseAttempts } = await import("../post-pause-sweep.server");
    paused();
    await resume(10.6);
    const used = async (endsAt: string) => (await readPauseAttempts(makeDb(), { messageId: G1, endsAt })).filter((x) => x !== null).length;
    expect([await used(at(10)), await used(at(21))]).toEqual([1, 0]);
  });

  it("reserva que não grava, ou que não dá para ler: ninguém dispara", async () => {
    paused();
    h.failInsert = "guest_ai.pause_resume";
    expect(await resume(11)).toMatchObject({ answered: 0 });
    h.failInsert = "";
    h.failRead = "ai_system_events";
    expect(await resume(12)).toMatchObject({ answered: 0 });
    expect(h.queue).toHaveLength(0);
    h.failRead = "";
    expect(await resume(13)).toMatchObject({ answered: 1 });
  });

  it("falha antes do disparo também conta: a próxima espera a vez", async () => {
    paused({ gens: [gen({ created_at: at(3.1), state: "available", outcome_code: null, context_human_in_command: true })] });
    h.failRelease = true;
    await resume(11);
    await resume(12);
    expect(reserved()).toHaveLength(1);
    h.failRelease = false;
    expect(await resume(17)).toMatchObject({ answered: 1 });
  });
});
