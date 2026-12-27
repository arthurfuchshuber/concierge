import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  decidedNotToWrite,
  DELIVERY_IN_FLIGHT_MS,
  deliveryWaitMs,
  planReleaseResume,
  RELEASE_RESUME_MAX_AGE_MS,
  resumeAfterRelease,
  runPostPauseSweep,
  type SweepGeneration,
  type SweepMessage,
} from "../post-pause-sweep.server";

/**
 * M7.5.23: ao devolver a conversa, a IA continua o que ficou pendente. Banco em memória que aplica filtros e escritas,
 * com a devolução REAL (`runReleaseHandoffConversation`) ligada à retomada REAL; só o turno da IA é substituído.
 */
type Row = Record<string, unknown>;
const T0 = Date.parse("2026-12-24T17:47:00.000Z");
const at = (min: number) => new Date(T0 + min * 60_000).toISOString();
const NOW = T0 + 2 * 60_000;
const CONV = "a0000000-0000-4000-8000-00000000c0a1";
const USER = "a0000000-0000-4000-8000-000000000002";

const h = vi.hoisted(() => ({
  tables: {} as Record<string, Array<Record<string, unknown>>>,
  dispatched: [] as Array<Record<string, unknown>>,
  dispatchFails: false,
  rpcFails: false,
  failInsert: false,
  triggerReadFails: false,
  allowed: true,
  gate: null as null | (() => Promise<void>),
  onRead: null as null | ((table: string) => void),
}));

function matchOr(expr: string, r: Row): boolean {
  // só o formato usado pela devolução
  expect(expr).toBe("status.in.(needs_human,assigned),ai_paused.eq.true");
  return ["needs_human", "assigned"].includes(String(r["status"])) || r["ai_paused"] === true;
}

function makeDb() {
  const from = (table: string) => {
    const preds: Array<(r: Row) => boolean> = [];
    let patch: Row | null = null;
    let desc = false;
    const run = () => {
      h.onRead?.(table);
      const hit = (h.tables[table] ?? []).filter((r) => preds.every((p) => p(r)));
      if (patch) for (const r of hit) Object.assign(r, patch);
      const out = hit.map((r) => ({ ...r }));
      if (desc) out.sort((a, b) => String(b["created_at"]).localeCompare(String(a["created_at"])));
      return { data: out, error: null };
    };
    const q: Record<string, unknown> = {};
    const add = (p: (r: Row) => boolean) => (preds.push(p), q);
    Object.assign(q, {
      select: () => q,
      limit: () => q,
      gte: () => q,
      like: () => q,
      order: () => ((desc = true), q),
      update: (p: Row) => ((patch = p), q),
      insert: async (r: Row) => {
        if (h.failInsert) return { error: { code: "08006" } };
        const rows = (h.tables[table] ??= []);
        if (rows.some((x) => x["id"] === r["id"])) return { error: { code: "23505" } };
        rows.push({ created_at: new Date().toISOString(), ...r });
        return { error: null };
      },
      eq: (c: string, v: unknown) => add((r) => r[c] === v),
      neq: (c: string, v: unknown) => add((r) => r[c] !== v),
      is: (c: string, v: unknown) => add((r) => (r[c] ?? null) === v),
      in: (c: string, v: unknown[]) => add((r) => v.includes(r[c])),
      or: (e: string) => add((r) => matchOr(e, r)),
      maybeSingle: async () => {
        const row = run().data[0] ?? null;
        const failed = table === "property_chat_messages" && h.triggerReadFails;
        return failed ? { data: null, error: { message: "x" } } : { data: row, error: null };
      },
      then: (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) =>
        Promise.resolve().then(run).then(ok, ko),
    });
    return q;
  };
  const rpc = async (fn: string, a: Record<string, unknown>) => {
    expect(fn).toBe("guest_ai_release_unsent_turn");
    if (h.rpcFails) return { data: null, error: { message: "x" } };
    h.tables["guest_ai_turns"] = (h.tables["guest_ai_turns"] ?? []).filter(
      (g) =>
        !(
          g["trigger_message_id"] === a["p_trigger_message_id"] &&
          String(g["created_at"]) < String(a["p_before"]) &&
          g["state"] !== "generating"
        ),
    );
    return { data: 1, error: null };
  };
  return { from, rpc };
}

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: makeDb() }));
vi.mock("@/lib/plan-guard.server", () => ({ assertFeature: async () => {} }));
vi.mock("@/lib/member-permissions.server", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  requireMemberPermission: async () => {
    if (!h.allowed) throw new Error("Sem permissão.");
    await h.gate?.();
  },
}));
vi.mock("@/lib/channex-messages.server", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  dispatchAirbnbAiTurn: async (_db: unknown, t: Record<string, unknown>) => {
    if (h.dispatchFails) throw new Error("boom");
    h.dispatched.push(t);
    return "dispatched";
  },
}));

const msg = (
  id: string,
  who: "guest" | "human" | "ai" | "system",
  min: number,
  extra: Row = {},
) => ({
  id,
  conversation_id: CONV,
  role: who === "guest" ? "user" : "assistant",
  sender_type: who,
  created_at: at(min),
  is_internal_note: false,
  content: `texto ${id}`,
  ...extra,
});
const gen = (trigger: string, extra: Row): Row => ({
  conversation_id: CONV,
  trigger_message_id: trigger,
  created_at: at(1),
  state: "available",
  outcome_code: null,
  context_human_in_command: false,
  ...extra,
});
const conv = (): Row => h.tables["property_chat_conversations"]![0]!;

function seed(messages: Row[], c: Row = {}, gens: Row[] = [], aiOn = true) {
  h.tables = {
    property_chat_conversations: [
      {
        id: CONV,
        property_id: "p1",
        status: "ai",
        assigned_to: null,
        guest_name: "Hóspede",
        guest_session_id: "airbnb:t1",
        ai_paused: true,
        paused_until: at(10),
        last_message_at: at(1),
        properties: { owner_id: "o1" },
        ...c,
      },
    ],
    property_chat_messages: [...messages],
    guest_ai_turns: gens,
    properties: [{ id: "p1", name: "Casa X", owner_id: "o1" }],
    property_listing_raw_data: [{ property_id: "p1", airbnb_ai_enabled: aiOn }],
    ai_system_events: [],
  };
}
const ASKED = [msg("h1", "human", 0), msg("g1", "guest", 0.5)];

async function release() {
  const { runReleaseHandoffConversation } = await import("@/lib/handoff.functions");
  return runReleaseHandoffConversation({ conversationId: CONV }, {
    supabase: makeDb(),
    userId: USER,
  } as never);
}
const sweep = (min = 12) => runPostPauseSweep({ db: makeDb(), now: () => T0 + min * 60_000, env: {} });

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  Object.assign(h, {
    dispatched: [],
    dispatchFails: false,
    rpcFails: false,
    failInsert: false,
    triggerReadFails: false,
    allowed: true,
    gate: null,
    onRead: null,
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("devolver à IA retoma a pendência", () => {
  it("R1 pergunta feita na pausa: a IA assume na hora, pela mensagem do hóspede", async () => {
    seed(ASKED);
    await release();
    expect(conv()).toMatchObject({ status: "ai", ai_paused: false, paused_until: null });
    expect(h.dispatched).toEqual([
      expect.objectContaining({
        convId: CONV,
        threadId: "t1",
        guestMessageId: "g1",
        guestContent: "texto g1",
        ownerId: "o1",
      }),
    ]);
  });

  it("assumida sem falar: a resposta que a barreira segurou não conta, a IA responde ao devolver", async () => {
    seed(
      [msg("g1", "guest", 0.5)],
      { status: "assigned", assigned_to: USER, ai_paused: false, paused_until: null },
      [gen("g1", {})],
    );
    await release();
    expect(h.dispatched).toHaveLength(1);
  });

  it("M7.5.68: mensagem automática depois do hóspede não respondeu a ele, a IA assume", async () => {
    seed([...ASKED, msg("x", "system", 1)]);
    await release();
    expect(h.dispatched.map((t) => t["guestMessageId"])).toEqual(["g1"]);
  });

  it.each(["human", "ai"] as const)(
    "R2 última fala de %s: nada a retomar",
    async (who) => {
      seed([...ASKED, msg("x", who, 1)]);
      await release();
      expect(conv()["status"]).toBe("ai");
      expect(h.dispatched).toHaveLength(0);
    },
  );

  it("R3/R24 várias mensagens seguidas: um turno só, pela última", async () => {
    seed([...ASKED, msg("g2", "guest", 0.8), msg("g3", "guest", 1)]);
    await release();
    expect(h.dispatched.map((t) => t["guestMessageId"])).toEqual(["g3"]);
  });

  it("R4 segundo clique: nenhum turno a mais", async () => {
    seed(ASKED);
    await release();
    await release();
    expect(h.dispatched).toHaveLength(1);
  });

  it("R13 dois cliques simultâneos: só um chama a IA", async () => {
    seed(ASKED);
    // os dois já passaram pela permissão antes de qualquer um gravar
    const open: Array<() => void> = [];
    h.gate = () => new Promise<void>((r) => void open.push(r));
    const first = release();
    await vi.waitFor(() => expect(open).toHaveLength(1));
    const second = release();
    await vi.waitFor(() => expect(open).toHaveLength(2));
    open.forEach((r) => r());
    await Promise.all([first, second]);
    expect(h.dispatched).toHaveLength(1);
  });

  it("R7 IA desligada no anúncio: devolve sem turno", async () => {
    seed(ASKED, {}, [], false);
    await release();
    expect(conv()["ai_paused"]).toBe(false);
    expect(h.dispatched).toHaveLength(0);
  });

  it("R8 sem permissão: recusa, nada muda", async () => {
    seed(ASKED);
    h.allowed = false;
    await expect(release()).rejects.toThrow();
    expect(conv()["ai_paused"]).toBe(true);
    expect(h.dispatched).toHaveLength(0);
  });

  it("R9/R25 disparo falha: a devolução vale e a varredura alcança depois", async () => {
    seed(ASKED);
    h.dispatchFails = true;
    await expect(release()).resolves.toEqual({ ok: true });
    expect(conv()["ai_paused"]).toBe(false);
    h.dispatchFails = false;
    await sweep();
    expect(h.dispatched).toHaveLength(1);
  });

  it("R17 descarte falha: não dispara, devolução preservada", async () => {
    seed(ASKED);
    h.rpcFails = true;
    await expect(release()).resolves.toEqual({ ok: true });
    expect(h.dispatched).toHaveLength(0);
  });

  it("R10/R20 nota interna depois da pergunta não conta como resposta", async () => {
    seed([...ASKED, msg("n", "human", 1, { is_internal_note: true })]);
    await release();
    expect(h.dispatched).toHaveLength(1);
  });

  it.each([
    ["volta a pausar", { ai_paused: true, paused_until: at(12) }],
    ["abre chamado", { status: "needs_human" }],
    ["assume a conversa", { status: "assigned", assigned_to: USER }],
    ["encerra a conversa", { status: "resolved" }],
  ])("R15 entre o clique e a retomada a equipe %s: sem turno", async (_t, patch) => {
    seed(ASKED);
    let reads = 0;
    h.onRead = (t) => {
      if (t === "property_chat_conversations" && ++reads === 3 /* permissão, gravação, retomada */)
        Object.assign(conv(), patch);
    };
    await release();
    expect(h.dispatched).toHaveLength(0);
  });

  it("R22/R23 mensagem com mais de 24 h ou conversa encerrada: sem turno", async () => {
    seed([msg("g1", "guest", -25 * 60)]);
    await release();
    expect(h.dispatched).toHaveLength(0);
    seed(ASKED, { status: "resolved", ai_paused: false, paused_until: null });
    await release();
    expect(conv()["status"]).toBe("resolved"); // tela desatualizada não reabre conversa encerrada
    expect(h.dispatched).toHaveLength(0);
  });

  it("chat do guia fica como estava: devolve sem turno (etapa própria)", async () => {
    seed(ASKED, { guest_session_id: "sessao-guia" });
    await release();
    expect(conv()["ai_paused"]).toBe(false);
    expect(h.dispatched).toHaveLength(0);
  });

  it("GUEST_AI_POST_PAUSE_SWEEP=off desliga também a retomada", async () => {
    seed(ASKED, { ai_paused: false, paused_until: null });
    expect(
      await resumeAfterRelease(CONV, {
        db: makeDb(),
        now: () => NOW,
        env: { GUEST_AI_POST_PAUSE_SWEEP: "off" },
      }),
    ).toBe("not_eligible");
    expect(await resumeAfterRelease(CONV, { db: makeDb(), now: () => NOW, env: {} })).toBe(
      "resumed",
    );
  });

  it("conversa encerrada com pausa residual também não reabre", async () => {
    seed(ASKED, { status: "resolved" });
    await release();
    expect(conv()).toMatchObject({ status: "resolved", ai_paused: true });
    expect(h.dispatched).toHaveLength(0);
  });
});

describe("resposta em trânsito e leitura da mensagem", () => {
  const ready = () => gen("g1", { generation_finished_at: new Date(NOW - 5_000).toISOString() });
  const seedInFlight = () =>
    seed([msg("g1", "guest", 0.5)], { status: "ai", ai_paused: false, paused_until: null }, [
      ready(),
    ]);
  const resume = (during: () => void) => {
    let now = NOW;
    const waits: number[] = [];
    const sleep = async (t: number) => {
      expect(h.dispatched).toHaveLength(0);
      expect(h.tables["guest_ai_turns"]).toHaveLength(1); // nada descartado enquanto pode estar saindo
      waits.push(t);
      now += t;
      during();
    };
    return resumeAfterRelease(CONV, { db: makeDb(), now: () => now, env: {}, sleep }).then((r) => ({
      r,
      waits,
    }));
  };

  it("a 1ª resposta passou pela barreira e só aparece na conversa durante a espera: nenhum 2º turno", async () => {
    seedInFlight();
    const out = await resume(() => h.tables["property_chat_messages"]!.push(msg("a1", "ai", 2.2)));
    expect(out).toEqual({ r: "not_eligible", waits: [DELIVERY_IN_FLIGHT_MS - 5_000] });
    expect(h.dispatched).toHaveLength(0);
  });

  it("a 1ª resposta foi barrada: passada a espera, a IA assume uma vez", async () => {
    seedInFlight();
    expect((await resume(() => {})).r).toBe("resumed");
    expect(h.dispatched).toHaveLength(1);
  });

  it("a equipe assume durante a espera: sem turno", async () => {
    seedInFlight();
    expect(
      (await resume(() => Object.assign(conv(), { status: "assigned", assigned_to: USER }))).r,
    ).toBe("not_eligible");
    expect(h.dispatched).toHaveLength(0);
  });

  it("só espera por resposta pronta e recente", () => {
    const g = (state: string, ago: number): SweepGeneration => ({
      created_at: at(0),
      state,
      generation_finished_at: new Date(NOW - ago).toISOString(),
    });
    expect(deliveryWaitMs([g("available", 0)], NOW)).toBe(DELIVERY_IN_FLIGHT_MS);
    expect(deliveryWaitMs([g("available", DELIVERY_IN_FLIGHT_MS)], NOW)).toBe(0);
    expect(deliveryWaitMs([g("generation_failed", 0)], NOW)).toBe(0);
    expect(deliveryWaitMs([], NOW)).toBe(0);
  });

  it("não conseguiu ler a mensagem do hóspede: nem descarta, nem chama a IA com texto vazio", async () => {
    seed(ASKED, {}, [gen("g1", { context_human_in_command: true })]);
    h.triggerReadFails = true;
    await expect(release()).resolves.toEqual({ ok: true });
    expect(h.dispatched).toHaveLength(0);
    expect(h.tables["guest_ai_turns"]).toHaveLength(1);
  });
});

describe("devolução e varredura não se repetem", () => {
  const settle = (state: string, outcome_code: string | null) =>
    h.tables["guest_ai_turns"]!.push(gen("g1", { state, outcome_code, created_at: at(2) }));

  it.each([
    ["no_suggestion", "silence"],
    ["no_suggestion", "human_action"],
    ["available", "no_question_ack"],
  ])(
    "R5/R12/R18/R26 a IA decidiu não escrever (%s, %s): nem a varredura nem outra devolução repetem",
    async (state, code) => {
      seed(ASKED);
      await release();
      settle(state, code);
      await sweep();
      Object.assign(conv(), { status: "needs_human" });
      await release();
      expect(h.dispatched).toHaveLength(1);
    },
  );

  it("R5 a IA respondeu: a varredura não entra", async () => {
    seed(ASKED);
    await release();
    settle("available", null);
    h.tables["property_chat_messages"]!.push(msg("a1", "ai", 2.2));
    await sweep();
    expect(h.dispatched).toHaveLength(1);
  });

  it("R19 a geração falhou antes de decidir: a varredura recupera", async () => {
    seed(ASKED);
    await release();
    settle("generation_failed", "stage_timeout");
    await sweep();
    expect(h.dispatched).toHaveLength(2);
  });

  it("M7.5.94 a devolução disparou há pouco e o turno ainda está na fila: a varredura não dispara outro", async () => {
    seed([msg("h1", "human", 0), msg("g1", "guest", 0.5)]);
    vi.setSystemTime(T0 + 9 * 60_000);
    await release();
    await sweep();
    expect(h.dispatched).toHaveLength(1);
  });

  it("M7.5.94 a varredura disparou há pouco: devolver não chama a IA de novo; turno já vencido, chama", async () => {
    seed(ASKED);
    vi.setSystemTime(T0 + 12 * 60_000);
    await sweep();
    expect(h.dispatched).toHaveLength(1);
    const reservedAt = (min: number) => (h.tables["ai_system_events"]![0]!["created_at"] = at(min));
    const again = async (min: number) => {
      vi.setSystemTime(T0 + min * 60_000);
      Object.assign(conv(), { status: "needs_human" });
      await release();
    };
    reservedAt(12);
    await again(14);
    expect(h.dispatched).toHaveLength(1);
    await again(18);
    expect(h.dispatched).toHaveLength(2);
    // segunda reserva em curso: a ordem da equipe só espera os mesmos 5 min e meio, não o recuo da varredura
    h.tables["ai_system_events"]![1]!["created_at"] = at(18);
    await again(24);
    expect(h.dispatched).toHaveLength(3);
    h.tables["ai_system_events"]![2]!["created_at"] = at(24);
    await again(30);
    expect(h.dispatched).toHaveLength(4);
  });

  it.each([
    ["ainda gerando: espera", "generating", null, 1],
    ["falhou: a vez fica livre antes do prazo", "generation_failed", "stage_timeout", 2],
  ])("M7.5.94 devolvida no fim da espera, a geração %s", async (_n, state, outcome_code, turns) => {
    seed(ASKED);
    vi.setSystemTime(T0 + 9 * 60_000);
    await release();
    h.tables["guest_ai_turns"] = [gen("g1", { state, outcome_code, created_at: at(9.2) })];
    await sweep(11);
    expect(h.dispatched).toHaveLength(turns);
    expect(h.tables["ai_system_events"]).toHaveLength(turns);
  });

  it("M7.5.94 não deu para ler a mensagem: a tentativa conta, e a próxima espera a vez", async () => {
    seed(ASKED);
    vi.setSystemTime(T0 + 11 * 60_000);
    h.triggerReadFails = true;
    await sweep(11);
    expect(h.tables["ai_system_events"]).toHaveLength(1);
    h.triggerReadFails = false;
    await sweep(12);
    expect(h.dispatched).toHaveLength(0);
    await sweep(17);
    expect(h.dispatched).toHaveLength(1);
  });

  it("M7.5.94 reserva que não grava não impede a ordem da equipe", async () => {
    seed(ASKED);
    h.failInsert = true;
    await release();
    expect(h.dispatched).toHaveLength(1);
  });

  it("R11 sem devolução, com a pausa vigente, a varredura segue calada", async () => {
    seed(ASKED);
    await runPostPauseSweep({ db: makeDb(), now: () => T0 + 9 * 60_000, env: {} });
    expect(h.dispatched).toHaveLength(0);
  });
});

describe("decisões puras", () => {
  const m = (id: string, who: "guest" | "human", min: number) =>
    msg(id, who, min) as unknown as SweepMessage;
  it("geração em curso cuida da própria entrega", () => {
    const g: SweepGeneration = {
      created_at: at(1),
      state: "generating",
      context_human_in_command: null,
    };
    expect(planReleaseResume([m("g1", "guest", 0)], () => [g], NOW)).toBeNull();
  });
  it("limite de 24 h é inclusivo; R21 empate de horário se resolve pelo id, em qualquer ordem de leitura", () => {
    expect(
      planReleaseResume([m("g1", "guest", 0)], () => [], T0 + RELEASE_RESUME_MAX_AGE_MS),
    ).not.toBeNull();
    expect(
      planReleaseResume([m("g1", "guest", 0)], () => [], T0 + RELEASE_RESUME_MAX_AGE_MS + 1),
    ).toBeNull();
    const pair = [m("a", "human", 0), m("b", "guest", 0)];
    for (const list of [pair, [...pair].reverse()])
      expect(planReleaseResume(list, () => [], NOW)?.triggerId).toBe("b");
  });
  it("com a equipe no comando, ou sem saber, a IA ainda não teve a vez", () => {
    for (const human of [true, null])
      expect(
        decidedNotToWrite({
          created_at: at(1),
          state: "no_suggestion",
          context_human_in_command: human,
        }),
      ).toBe(false);
  });
});
