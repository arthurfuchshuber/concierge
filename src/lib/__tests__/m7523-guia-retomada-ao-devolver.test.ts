/**
 * M7.5.23 etapa 2c: devolver à IA retoma a pendência também no chat do guia. Devolução, decisão, disparo, rota do turno,
 * barreira e entrega REAIS sobre um banco em memória; só a geração, os pushes e o plano são falsos.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CREDENTIAL_UNAVAILABLE_REASON } from "@/lib/guest-ai/credential-delivery";

type Row = Record<string, unknown>;
const CONV = "a0000000-0000-4000-8000-00000000c0a1";
const PROP = "a0000000-0000-4000-8000-0000000000b1";
const G1 = "a0000000-0000-4000-8000-0000000000d1";
const SECRET = "segredo-de-teste";

const h = vi.hoisted(() => ({
  t: {} as Record<string, Array<Record<string, unknown>>>,
  turns: [] as Array<Record<string, unknown>>,
  dispatch: "ok" as "ok" | "fail" | "hold",
  payloads: [] as unknown[],
  ai: null as Record<string, unknown> | null,
  during: () => {},
  beforeTurn: () => {},
  chat: true,
  failTable: "",
  failInsert: false,
  alerts: [] as string[],
  teamPush: 0,
  audits: 0,
  guestPush: [] as string[],
  airbnb: [] as unknown[],
  gate: null as null | (() => Promise<void>),
  pushGate: null as null | (() => Promise<void>),
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (o: unknown) => ({ options: o }),
}));
vi.mock("@/integrations/supabase/client.server", () => {
  const from = (table: string) => {
    const preds: Array<(r: Row) => boolean> = [];
    let patch: Row | null = null;
    let inserted: Row | null = null;
    let desc = false;
    const run = () => {
      if (h.failTable === table && !patch) return { data: null, error: { message: "x" } };
      const hit = (h.t[table] ?? []).filter((r) => preds.every((p) => p(r)));
      if (patch) for (const r of hit) Object.assign(r, patch);
      const out = hit.map((r) => ({ ...r }));
      if (desc) out.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
      return { data: out as Row[] | null, error: null as unknown };
    };
    const q: Row = {};
    const add = (p: (r: Row) => boolean) => (preds.push(p), q);
    const one = async () => {
      const r = run();
      return { data: r.data?.[0] ?? null, error: r.error };
    };
    return Object.assign(q, {
      select: () => q,
      limit: () => q,
      order: () => ((desc = true), q),
      range: () => q,
      like: () => q,
      not: () => q,
      gte: (c: string, v: string) => add((r) => String(r[c]) >= v),
      eq: (c: string, v: unknown) => add((r) => r[c] === v),
      neq: (c: string, v: unknown) => add((r) => r[c] !== v),
      is: (c: string, v: unknown) => add((r) => (r[c] ?? null) === v),
      in: (c: string, v: unknown[]) => add((r) => v.includes(r[c])),
      or: () =>
        add((r) => ["needs_human", "assigned"].includes(String(r.status)) || r.ai_paused === true),
      update: (p: Row) => ((patch = p), q),
      insert: (r: Row) => {
        inserted = {
          id: `novo${h.t[table].length}`,
          created_at: new Date().toISOString(),
          is_internal_note: false,
          ...r,
        };
        if (!h.failInsert) h.t[table].push(inserted);
        return q;
      },
      single: async () =>
        h.failInsert ? { data: null, error: { message: "x" } } : { data: inserted, error: null },
      maybeSingle: one,
      then: (ok: (v: unknown) => unknown) => Promise.resolve().then(run).then(ok),
    });
  };
  const rpc = async (fn: string, a: Row) => {
    if (fn === "guest_ai_release_unsent_turn") {
      h.t.guest_ai_turns = h.t.guest_ai_turns.filter(
        (g) => g.trigger_message_id !== a.p_trigger_message_id,
      );
      return { data: 1, error: null };
    }
    if (h.dispatch === "fail") return { data: null, error: { message: "x" } };
    h.payloads.push(a.p_turn);
    if (h.dispatch === "ok") await postTurn(a.p_turn);
    return { data: 7, error: null };
  };
  return { supabaseAdmin: { from, rpc } };
});
vi.mock("@/lib/plan-guard.server", () => ({
  assertFeature: async () => {},
  resolveOwnerPlanAdmin: async () => ({ features: { guestChat: h.chat } }),
}));
vi.mock("@/lib/member-permissions.server", async (orig) => ({
  ...(await orig<Row>()),
  requireMemberPermission: async () => void (await h.gate?.()),
}));
vi.mock("@/lib/guest-ai/slot.server", () => ({
  autonomousEnabled: () => true,
  autonomousPropertyAllowed: () => true,
  NO_AI_HANDOFF_REASON: "sem IA",
  requestGuestAiReply: async (r: Row) => {
    h.turns.push(r);
    h.t.guest_ai_turns.push({
      conversation_id: CONV,
      trigger_message_id: r.messageId,
      created_at: "2026-12-25T12:00:00Z",
    });
    h.during();
    return h.ai;
  },
}));
vi.mock("@/lib/handoff-alert", () => ({
  applyHandoffAlert: async (_: unknown, i: { reason: string }) => (
    h.alerts.push(i.reason),
    { push: true, urgency: "normal" }
  ),
}));
vi.mock("@/lib/handoff.server", async (orig) => ({
  ...(await orig<Row>()),
  getPropertyNotifiableUsers: async () => ["u"],
  sendHandoffPush: async () => (h.teamPush++, { sent: 1, failed: 0 }),
}));
vi.mock("@/lib/audit/formal-change-handoff.server", async (orig) => ({
  ...(await orig<Row>()),
  auditFormalChangeTurn: async () => void h.audits++,
}));
vi.mock("@/lib/guest-push.server", () => ({
  sendPushToGuest: async (_: string, p: { body: string }) => {
    await h.pushGate?.();
    h.guestPush.push(p.body);
  },
}));
vi.mock("@/lib/channex-messages.server", async (orig) => ({
  ...(await orig<Row>()),
  runAirbnbAiTurn: async (_: unknown, t: unknown) => void h.airbnb.push(t),
}));

async function postTurn(body: unknown): Promise<number> {
  h.beforeTurn();
  const { Route } = await import("@/routes/api/public/ia.turno");
  const { POST } = (
    Route as unknown as {
      options: { server: { handlers: Record<string, (a: unknown) => Promise<Response>> } };
    }
  ).options.server.handlers;
  const request = new Request("https://x/api/public/ia/turno", {
    method: "POST",
    headers: { "x-cron-secret": SECRET },
    body: JSON.stringify(body),
  });
  return (await POST({ request })).status;
}

const ago = (s: number) => new Date(Date.now() - s * 1000).toISOString();
let n = 0;
const msg = (
  who: "guest" | "human" | "ai",
  content: string,
  secondsAgo: number,
  extra: Row = {},
): Row => ({
  id: `a0000000-0000-4000-8000-00000000f${String(++n).padStart(3, "0")}`,
  conversation_id: CONV,
  role: who === "guest" ? "user" : "assistant",
  sender_type: who,
  content,
  created_at: ago(secondsAgo),
  is_internal_note: false,
  ...extra,
});
const conv = () => h.t.property_chat_conversations[0]!;
const aiTexts = () =>
  h.t.property_chat_messages.filter((m) => m.sender_type === "ai").map((m) => m.content);
const push = (m: Row) => void h.t.property_chat_messages.push(m);

async function release() {
  const { runReleaseHandoffConversation } = await import("@/lib/handoff.functions");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  await runReleaseHandoffConversation({ conversationId: CONV }, {
    supabase: supabaseAdmin,
    userId: "u",
  } as never);
}

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", SECRET);
  const prop = {
    id: PROP,
    name: "Casa",
    owner_id: "o1",
    slug: "casa",
    city: "Foz",
    published: true,
  };
  Object.assign(h, {
    t: {
      properties: [prop],
      property_listing_raw_data: [],
      guide_access_logs: [],
      guest_ai_turns: [],
      property_chat_conversations: [
        {
          id: CONV,
          property_id: PROP,
          properties: prop,
          guest_session_id: "0b9d1c52-0000-4000-8000-000000000001",
          guest_name: "Hóspede",
          status: "assigned",
          assigned_to: "u",
          ai_paused: true,
          paused_until: new Date(Date.now() + 300_000).toISOString(),
        },
      ],
      property_chat_messages: [
        msg("human", "Oi, sou da equipe.", 120),
        msg("guest", "Qual é a senha do wifi?", 60, { id: G1 }),
      ],
    },
    turns: [],
    dispatch: "ok",
    payloads: [],
    ai: { reply: "Está no guia.", handoff: false },
    during: () => {},
    beforeTurn: () => {},
    chat: true,
    failTable: "",
    failInsert: false,
    alerts: [],
    teamPush: 0,
    audits: 0,
    guestPush: [],
    airbnb: [],
    gate: null,
    pushGate: null,
  });
});

const nothing = () =>
  expect([h.turns.length, aiTexts(), h.alerts, h.guestPush]).toEqual([0, [], [], []]);

describe("devolver à IA no chat do guia", () => {
  it("G1: pergunta feita na pausa ⇒ uma resposta gravada, com aviso no celular do hóspede", async () => {
    await release();
    expect(conv().status).toBe("ai");
    expect(h.turns).toEqual([
      {
        surface: "guide_chat",
        conversationId: CONV,
        messageId: G1,
        expectedOwnerId: "o1",
        longTurn: true,
      },
    ]);
    expect(aiTexts()).toEqual(["Está no guia."]);
    expect(h.guestPush).toHaveLength(1);
    expect([h.alerts, h.teamPush]).toEqual([[], 0]);
  });

  it("o disparo leva só identificadores", async () => {
    h.dispatch = "hold";
    await release();
    expect(h.payloads).toEqual([{ dispatchedAt: expect.stringMatching(/^\d{13}$/), surface: "guide_chat", conversationId: CONV, messageId: G1 }]);
  });

  it("G2: a última fala é da equipe ou da IA ⇒ nada", async () => {
    push(msg("human", "Já respondi.", 30));
    await release();
    nothing();
  });

  it("G3: dois cliques ⇒ um turno; disparo repetido também não responde de novo", async () => {
    const open: Array<() => void> = [];
    h.gate = () => new Promise<void>((r) => void open.push(r));
    const first = release();
    await vi.waitFor(() => expect(open).toHaveLength(1));
    const second = release();
    await vi.waitFor(() => expect(open).toHaveLength(2));
    open.forEach((r) => r());
    await Promise.all([first, second]);
    h.gate = null;
    await release();
    expect(h.turns).toHaveLength(1);
    expect(await postTurn(h.payloads[0])).toBe(200);
    expect([h.turns.length, aiTexts().length, h.alerts.length]).toEqual([1, 1, 0]);
  });

  it("G4: a IA decide não escrever (assunto com a equipe) ⇒ sem texto; encaminhar avisa a equipe", async () => {
    h.ai = { reply: "", handoff: false };
    await release();
    await postTurn(h.payloads[0]); // disparo repetido depois do silêncio: a vez da IA já foi
    expect([h.turns.length, aiTexts(), h.alerts]).toEqual([1, [], []]);
    Object.assign(conv(), { status: "needs_human" });
    h.ai = { reply: "Vou verificar.", handoff: true, handoffReason: "Falta a senha." };
    await release();
    expect([aiTexts(), h.alerts, h.teamPush]).toEqual([["Vou verificar."], ["Falta a senha."], 1]);
  });

  it("G6: a equipe escreve ou assume durante a geração ⇒ não entrega", async () => {
    h.during = () => push(msg("human", "Deixa comigo.", 0));
    await release();
    expect([aiTexts(), h.alerts, h.guestPush]).toEqual([[], [], []]);
  });

  it("G7: mensagem nova do hóspede durante a geração ⇒ a resposta antiga não sai", async () => {
    h.during = () => push(msg("guest", "Achei!", 0));
    await release();
    expect([aiTexts(), h.alerts]).toEqual([[], []]);
  });

  it("outro turno responde durante a geração ⇒ descarte final, mesmo com encaminhamento ou sem resposta da IA", async () => {
    const formalChange = { kinds: ["x"], origins: ["y"] };
    const handoff = { reply: "Vou verificar.", handoff: true, handoffReason: "x", formalChange };
    const initial = structuredClone(h.t);
    for (const ai of [handoff, null]) {
      const during = () => push(msg("ai", "Outra resposta", 0));
      Object.assign(h, { t: structuredClone(initial), turns: [], ai, during });
      await release();
      expect(h.turns).toHaveLength(1);
      expect([aiTexts(), h.alerts, h.teamPush, h.guestPush, h.audits]).toEqual([
        ["Outra resposta"],
        [],
        0,
        [],
        0,
      ]);
    }
  });

  it("a conversa mudou entre o clique e o turno ⇒ nem gera", async () => {
    const changes = [
      () => push(msg("human", "Voltei.", 0)),
      () => push(msg("guest", "Outra pergunta", 0)),
      () => Object.assign(conv(), { status: "resolved" }),
      () => Object.assign(conv(), { ai_paused: true, paused_until: ago(-300) }),
      () => Object.assign(h.t.properties[0]!, { published: false }),
      () => (h.chat = false),
    ];
    const initial = structuredClone(h.t);
    for (const change of changes) {
      Object.assign(h, { t: structuredClone(initial), chat: true, beforeTurn: change });
      await release();
      expect(h.payloads.length).toBeGreaterThan(0);
      nothing();
    }
  });

  it("G8: guia despublicado ou plano sem chat ⇒ nada é descartado nem disparado", async () => {
    const old = {
      conversation_id: CONV,
      trigger_message_id: G1,
      state: "available",
      context_human_in_command: true,
    };
    for (const off of [() => (h.t.properties[0]!.published = false), () => (h.chat = false)]) {
      Object.assign(conv(), { status: "assigned" });
      h.t.guest_ai_turns = [old];
      h.t.properties[0]!.published = true;
      off();
      await release();
      expect([h.payloads.length, h.t.guest_ai_turns.length]).toEqual([0, 1]);
    }
  });

  it("G9: mais de 24 h, encerrada ou WhatsApp ⇒ nada", async () => {
    const initial = structuredClone(h.t);
    for (const set of [
      () => h.t.property_chat_messages.forEach((m) => (m.created_at = ago(25 * 3600))),
      () => (conv().status = "resolved"),
      () => (conv().guest_session_id = "wa:5545"),
    ]) {
      h.t = structuredClone(initial);
      set();
      await release();
      expect(h.payloads).toEqual([]);
      nothing();
    }
  });

  it("G10: o disparo falha ou está desligado ⇒ a devolução vale e a equipe é avisada uma vez, sem gerar aqui", async () => {
    h.dispatch = "fail";
    await release();
    await release();
    expect(conv().status).toBe("ai");
    expect([h.turns.length, aiTexts(), h.alerts.length, h.teamPush]).toEqual([0, [], 1, 1]);
    expect(h.alerts[0]).toMatch(/segue sem resposta/);
    Object.assign(h, { alerts: [], dispatch: "ok" });
    vi.stubEnv("GUEST_AI_TURN_DISPATCH", "off");
    conv().status = "assigned";
    await release();
    vi.stubEnv("GUEST_AI_TURN_DISPATCH", "on");
    expect([h.payloads.length, h.alerts.length]).toEqual([0, 1]);
  });

  it("o turno disparado falha ao gravar ou ao ler ⇒ a equipe é avisada", async () => {
    h.failInsert = true;
    await release();
    expect([aiTexts(), h.guestPush, h.alerts.length]).toEqual([[], [], 1]);
    Object.assign(h, { failInsert: false, alerts: [], turns: [], failTable: "guest_ai_turns" });
    h.t.guest_ai_turns = [];
    expect(await postTurn({ surface: "guide_chat", conversationId: CONV, messageId: G1 })).toBe(
      500,
    );
    expect([h.turns.length, h.alerts.length]).toEqual([0, 1]);
  });

  it("G11: leitura das gerações falha na devolução ⇒ nada disparado nem enviado", async () => {
    h.failTable = "guest_ai_turns";
    await release();
    expect(h.payloads).toEqual([]);
    nothing();
  });

  it("G14: a IA já decidiu calar sobre esta mensagem ⇒ não repete", async () => {
    h.t.guest_ai_turns = [
      {
        conversation_id: CONV,
        trigger_message_id: G1,
        state: "no_suggestion",
        context_human_in_command: false,
      },
    ];
    await release();
    expect(h.payloads).toEqual([]);
  });

  it("G15: foto sem texto durante a pausa ⇒ o turno é o da mensagem da foto", async () => {
    const photo = msg("guest", "", 20, { attachment_type: "image" });
    push(photo);
    await release();
    expect(h.turns.map((t) => t.messageId)).toEqual([photo.id]);
    expect(aiTexts()).toEqual(["Está no guia."]);
  });
});

describe("entrega da IA no guia (decisões da equipe, resposta orientada e retomada)", () => {
  const deliver = async () =>
    (await import("@/lib/guest-ai-decision.server")).deliverAiMessage({
      conversationId: CONV,
      session: "0b9d1c52-0000-4000-8000-000000000001",
      propertyId: PROP,
      text: "Tudo certo.",
    });

  it("o aviso ao celular fica preso à requisição e não atrasa a entrega", async () => {
    const { createLifecycle, withRequestLifecycle } = await import("@/lib/background.server");
    const kept: Promise<unknown>[] = [];
    let open = () => {};
    h.pushGate = () => new Promise<void>((r) => (open = r));
    const id = await withRequestLifecycle(
      createLifecycle((p) => void kept.push(p)),
      deliver,
    );
    expect(id).toBeTruthy();
    expect([aiTexts(), h.guestPush, kept.length]).toEqual([["Tudo certo."], [], 1]);
    await vi.waitFor(() => (open(), expect(h.guestPush).toHaveLength(1)));
    await kept[0];
  });

  it("aviso que falha não derruba a entrega; mensagem não gravada não avisa", async () => {
    h.pushGate = () => Promise.reject(new Error("x"));
    expect(await deliver()).toBeTruthy();
    Object.assign(h, { pushGate: null, failInsert: true });
    expect(await deliver()).toBeNull();
    expect(h.guestPush).toEqual([]);
  });
});

describe("rota do turno", () => {
  it("G12: corpo do Airbnb (sem `surface`) segue para o Airbnb, igual", async () => {
    const body = {
      convId: CONV,
      threadId: "t",
      propertyId: PROP,
      guestMessageId: G1,
      guestContent: "Oi",
    };
    expect(await postTurn(body)).toBe(200);
    expect(h.airbnb).toHaveLength(1);
    expect(h.turns).toEqual([]);
  });

  it("corpo de retomada inválido ⇒ 400, sem cair no Airbnb", async () => {
    const ok = { surface: "guide_chat", conversationId: CONV, messageId: G1 };
    for (const bad of [
      { surface: "airbnb" },
      { surface: null },
      { conversationId: "1" },
      { messageId: 5 },
    ])
      expect(
        await postTurn({
          ...ok,
          convId: CONV,
          threadId: "t",
          propertyId: PROP,
          guestMessageId: G1,
          ...bad,
        }),
      ).toBe(400);
    expect([h.airbnb, h.turns]).toEqual([[], []]);
  });

  it("a retomada só aceita conversa do guia e mensagem do hóspede dela", async () => {
    conv().status = "ai";
    conv().ai_paused = false;
    const team = msg("human", "Oi", 5);
    push(team);
    await postTurn({ surface: "guide_chat", conversationId: CONV, messageId: team.id });
    h.t.property_chat_messages.pop();
    h.t.property_chat_messages[1]!.conversation_id = "outra";
    await postTurn({ surface: "guide_chat", conversationId: CONV, messageId: G1 });
    h.t.property_chat_messages[1]!.conversation_id = CONV;
    conv().guest_session_id = "airbnb:1";
    await postTurn({ surface: "guide_chat", conversationId: CONV, messageId: G1 });
    nothing();
  });
});

describe("a credencial volta ao cadastro no chat do guia (M7.1-CREDS-04)", () => {
  const finished = () => ({
    id: "t1",
    conversation_id: CONV,
    trigger_message_id: G1,
    created_at: ago(50),
    generation_finished_at: ago(45),
    state: "available",
    handoff_needed: false,
    internal_question: null,
  });
  const sweep = async () => {
    const { runCredentialResume, recordCredentialPending } =
      await import("@/lib/credential-resume.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    h.t.ai_system_events ??= [];
    await recordCredentialPending(supabaseAdmin, {
      pending: {
        requested: ["access"],
        present: [],
        turnId: null,
        partial: false,
        exclusive: true,
      },
      channel: "guide_chat",
      tenantId: "o1",
      propertyId: PROP,
      conversationId: CONV,
      messageId: G1,
      persistence: "gravado",
    });
    return runCredentialResume({
      env: { GUEST_AI_CREDENTIAL_RESUME: "on" },
      windowOpen: async () => true,
    });
  };
  beforeEach(() => {
    vi.doMock("@/lib/guest-ai/data/credentials.server", () => ({
      readCredentialKindsPresence: async () => ({
        wifi: false,
        lock: true,
        gate: false,
        pin: false,
        accessInstructions: false,
      }),
    }));
    h.t.property_playbook_entries = [];
    h.t.guest_ai_turns = [finished()];
    Object.assign(conv(), {
      status: "needs_human",
      assigned_to: null,
      ai_paused: false,
      paused_until: null,
      handoff_reason: CREDENTIAL_UNAVAILABLE_REASON,
    });
  });

  it("conversa na fila da equipe, sem ninguém nela ⇒ a resposta chega ao hóspede", async () => {
    expect(await sweep()).toMatchObject({ resumed: 1, failed: 0 });
    expect(h.payloads).toEqual([
      {
        dispatchedAt: expect.stringMatching(/^\d{13}$/),
        surface: "guide_chat",
        conversationId: CONV,
        messageId: G1,
        awaitingTeam: true,
        credentialResumeOf: G1,
      },
    ]);
    expect([h.turns.length, aiTexts(), h.alerts]).toEqual([1, ["Está no guia."], []]);
    expect(conv().status).toBe("needs_human");
  });

  it("alguém assume ou encerra entre o disparo e o turno ⇒ nada", async () => {
    for (const p of [{ assigned_to: "u" }, { status: "assigned" }, { status: "resolved" }]) {
      Object.assign(conv(), { status: "needs_human", assigned_to: null });
      h.t.ai_system_events = [];
      h.t.guest_ai_turns = [finished()];
      h.beforeTurn = () => void Object.assign(conv(), p);
      await sweep();
    }
    expect(h.payloads).toHaveLength(3);
    nothing();
  });

  it("o disparo falha ⇒ sem aviso repetido: o chamado já está com a equipe", async () => {
    h.dispatch = "fail";
    expect(await sweep()).toMatchObject({ resumed: 0, failed: 1 });
    nothing();
  });

  it("sem a marca, conversa na fila da equipe não é retomada", async () => {
    await postTurn({ surface: "guide_chat", conversationId: CONV, messageId: G1 });
    nothing();
  });
});
