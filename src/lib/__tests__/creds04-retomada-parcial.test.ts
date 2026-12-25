/**
 * M7.1-CREDS-04, etapa B, de ponta a ponta: resposta parcial, credencial de volta e retomada, no Airbnb e no guia.
 * Canal, rota do turno, barreira, slot, entrega e eventos REAIS sobre um banco em memória; só a escrita da IA, o envio
 * de rede e os pushes são falsos. Dados sintéticos.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeDb, type Row, type Tables } from "./support/creds04-db";

const id = (n: number) => `a0000000-0000-4000-8000-0000000000${n}`;
const [CONV, PROP, OWNER, G1, G2] = [id(10), id(11), id(12), id(13), id(14)] as const;
const SECRET = "segredo-de-teste";
const PARTIAL = "A vaga é a 14.";
const FULL = "O código da porta é 7788.";

const h = vi.hoisted(() => ({
  t: {} as Record<string, Array<Record<string, unknown>>>,
  db: null as unknown,
  /** O que a IA escreve em cada turno. */
  write: null as unknown as (req: Record<string, unknown>) => Record<string, unknown>,
  reqs: [] as Array<Record<string, unknown>>,
  sent: [] as string[],
  sendFails: false,
  payloads: [] as Array<Record<string, unknown>>,
  hold: false,
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (o: unknown) => ({ options: o }),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (x: string) => (h.db as { from: (x: string) => unknown }).from(x),
    rpc: (f: string, a: unknown) => (h.db as { rpc: (f: string, a: unknown) => unknown }).rpc(f, a),
  },
}));
vi.mock("@/lib/plan-guard.server", () => ({
  assertFeature: async () => {},
  resolveOwnerPlanAdmin: async () => ({ features: { guestChat: true } }),
}));
vi.mock("@/lib/guest-ai/data/scope.server", async (orig) => ({
  ...(await orig<Row>()),
  validateTurnScope: async () => ({ propertyId: PROP, reservationId: "r1" }),
}));
vi.mock("@/lib/guest-ai/data/conversation-ownership.server", () => ({
  loadConversationOwnership: async () => ({ status: "none", row: null }),
}));
vi.mock("@/lib/guest-ai-incidents/detector.server", () => ({ triggerIncidentDetector: () => {} }));
vi.mock("@/lib/guest-ai/turn/credential-window.server", () => ({
  isCredentialWindowOpen: async () => true,
}));
vi.mock("@/lib/guest-ai/credential-delivery.server", () => ({
  loadOutboundContext: async (r: Row) => ({
    surface: r["surface"],
    credentials: {
      lockCode: h.t["properties"]![0]!["lock_code"] || null,
      gateCode: null,
      pinCode: null,
      wifiPassword: h.t["properties"]![0]!["wifi_password"] || null,
      accessInstructions: null,
    },
    property: null,
    guideSlug: null,
    guestText: "",
  }),
}));
// só a escrita é falsa: uma geração por mensagem, como a chave única do banco
vi.mock("@/lib/guest-ai/turn/generate.server", () => ({
  generateGuestAiTurn: async (req: Row) => {
    const rows = h.t["guest_ai_turns"]!;
    const old = rows.find((g) => g["trigger_message_id"] === req["messageId"]);
    if (old) return { status: "exists", suggestionId: old["id"], state: old["state"] };
    h.reqs.push(req);
    const result = {
      text: null,
      handoffNeeded: false,
      handoffUrgency: null,
      internalQuestion: null,
      formalChangeRequests: [],
      problemReported: false,
      credentialDecisionFlagOn: true,
      credentialCatalogOk: true,
      ...h.write(req),
    };
    const state = result.text ? "available" : "no_suggestion";
    rows.push({
      id: `t${h.reqs.length}`,
      conversation_id: CONV,
      trigger_message_id: req["messageId"],
      created_at: now(),
      generation_finished_at: now(),
      state,
      outcome_code: null,
      handoff_needed: result.handoffNeeded,
      internal_question: result.internalQuestion,
    });
    return { status: "stored", suggestionId: `t${h.reqs.length}`, state, code: null, result };
  },
}));
vi.mock("@/lib/handoff.server", async (orig) => ({
  ...(await orig<Row>()),
  getPropertyNotifiableUsers: async () => ["u"],
  sendHandoffPush: async () => ({ sent: 1, failed: 0 }),
}));
vi.mock("@/lib/guest-push.server", () => ({ sendPushToGuest: async () => {} }));
vi.mock("@/lib/delivery-failure.server", () => ({ reportDeliveryFailure: async () => {} }));
vi.mock("@/lib/airbnb-direct-sender.server", () => ({
  sendAsPreferredSenderDetailed: async (_t: string, text: string) => {
    if (h.sendFails) throw new Error("rede");
    h.sent.push(text);
    return { outcome: "sent", messageId: `x${h.sent.length}` };
  },
}));

// relógio próprio: cada passo anda alguns segundos, para o antes e o depois da reserva serem distinguíveis
let clock = 0;
const now = () => new Date((clock += 1_000)).toISOString();
const minutes = (n: number) => void vi.setSystemTime((clock = clock + n * 60_000));

async function postTurn(body: unknown): Promise<number> {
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

const say = (who: "guest" | "human" | "ai", content: string, over: Row = {}) =>
  void h.t["property_chat_messages"]!.push({
    id: `m${clock}`,
    conversation_id: CONV,
    role: who === "guest" ? "user" : "assistant",
    sender_type: who,
    content,
    created_at: now(),
    is_internal_note: false,
    ...over,
  });
const aiTexts = () =>
  h.t["property_chat_messages"]!.filter((m) => m["sender_type"] === "ai").map((m) => m["content"]);
const events = (type: string) =>
  h.t["ai_system_events"]!.filter((e) => e["event_type"] === `guest_ai.${type}`);
const conv = () => h.t["property_chat_conversations"]![0]!;
const lock = { status: "deliver", items: [{ type: "lock" }], includeAccessInstructions: false };
const both = {
  text: `${PARTIAL} O código da porta é [[valor:lock]].`,
  textWithoutCredentials: PARTIAL,
  credentialDecision: lock,
};
const onlyLock = { text: "O código da porta é [[valor:lock]].", credentialDecision: lock };

/** Disparo normal do canal, como o do webhook ou o da rota do guia. */
const turn = (guide: boolean, messageId: string, extra: Row = {}) => {
  const m = h.t["property_chat_messages"]!.find((x) => x["id"] === messageId)!;
  return postTurn(
    guide
      ? { surface: "guide_chat", conversationId: CONV, messageId, awaitingTeam: true, ...extra }
      : {
          convId: CONV,
          threadId: "t1",
          propertyId: PROP,
          ownerId: OWNER,
          guestMessageId: messageId,
          guestCreatedAt: m["created_at"],
          ...extra,
        },
  );
};
const sweep = async () => {
  const { runCredentialResume } = await import("@/lib/credential-resume.server");
  return runCredentialResume({ now: () => (clock += 1_000) });
};
const restore = () => void (h.t["properties"]![0]!["lock_code"] = "7788");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime((clock = Date.parse("2026-12-24T12:00:00Z")));
  for (const [k, v] of Object.entries({
    CRON_SECRET: SECRET,
    GUEST_AI_AUTONOMOUS: "on",
    GUEST_AI_CREDENTIAL_RESUME: "on",
    GUEST_AI_CREDENTIAL_DECISION: "on",
  }))
    vi.stubEnv(k, v);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe.each([
  ["Airbnb", false],
  ["guia", true],
] as const)("resposta parcial e retomada: %s", (_name, guide) => {
  beforeEach(async () => {
    const prop = { id: PROP, name: "Casa", owner_id: OWNER, slug: "casa", published: true };
    const t: Tables = {
      properties: [prop],
      property_listing_raw_data: [{ property_id: PROP, airbnb_ai_enabled: true }],
      property_playbook_entries: [],
      guide_access_logs: [],
      guest_ai_turns: [],
      ai_system_events: [],
      property_chat_messages: [],
      property_chat_conversations: [
        {
          id: CONV,
          property_id: PROP,
          properties: prop,
          reservation_id: "r1",
          guest_session_id: guide ? "0b9d1c52-0000-4000-8000-000000000001" : "airbnb:t1",
          guest_name: "Hóspede",
          status: "ai",
          assigned_to: null,
          ai_paused: false,
          paused_until: null,
          handoff_reason: null,
        },
      ],
    };
    Object.assign(h, {
      t,
      reqs: [],
      sent: [],
      sendFails: false,
      payloads: [],
      hold: false,
      write: () => both,
    });
    h.db = makeDb(
      t,
      {},
      {
        now: () => (clock += 1_000),
        dispatch: async (p) => {
          h.payloads.push(p);
          if (!h.hold) expect(await postTurn(p)).toBe(200);
        },
      },
    );
    say("guest", "Qual é a vaga e o código da porta?", { id: G1 });
    await turn(guide, G1);
    expect(aiTexts()).toEqual([PARTIAL]);
    expect(conv()["status"]).toBe("needs_human");
    expect(events("credential_pending")).toMatchObject([
      { metadata: { requested: ["lock"], partial: true, exclusive: true } },
    ]);
    minutes(10);
  });

  it("a credencial volta ⇒ a IA sabe o que voltou, entrega uma vez e a pendência se encerra", async () => {
    expect(await sweep()).toMatchObject({ resumed: 0 }); // ainda falta
    restore();
    h.write = () => onlyLock;
    expect(await sweep()).toMatchObject({ resumed: 1, failed: 0 });
    expect(h.reqs.at(-1)).toMatchObject({ messageId: G1, credentialsReturned: ["lock"] });
    expect(h.reqs[0]).not.toHaveProperty("credentialsReturned");
    expect(aiTexts()).toHaveLength(2);
    expect(String(aiTexts()[1]).replace(/\*/g, "")).toBe(FULL);
    expect(events("credential_delivered")).toMatchObject([
      { metadata: { origin_message_id: G1, delivered: ["lock", "access"] } },
    ]);
    minutes(10);
    expect(await sweep()).toMatchObject({ resumed: 0 });
    expect(aiTexts()).toHaveLength(2);
  });

  it("'ok, aguardo' depois da parcial ⇒ a retomada responde a essa mensagem", async () => {
    say("guest", "Ok, aguardo", { id: G2 });
    h.write = () => ({ text: null });
    await turn(guide, G2);
    expect(aiTexts()).toHaveLength(1);
    minutes(10);
    restore();
    h.write = () => onlyLock;
    expect((await sweep()).resumed).toBe(1);
    expect(h.reqs.at(-1)).toMatchObject({ messageId: G2, credentialsReturned: ["lock"] });
    expect(aiTexts()).toHaveLength(2);
  });

  it("o hóspede perguntou de novo e um turno normal já entregou ⇒ nada a retomar", async () => {
    restore();
    say("guest", "E o código?", { id: G2 });
    h.write = () => onlyLock;
    await turn(guide, G2);
    expect(aiTexts()).toHaveLength(2);
    minutes(10);
    expect((await sweep()).resumed).toBe(0);
    expect(h.payloads).toEqual([]);
  });

  it("a entrega não foi confirmada ⇒ não conta como entregue", async () => {
    restore();
    say("guest", "E o código?", { id: G2 });
    h.write = () => onlyLock;
    if (guide) {
      const from = (h.db as { from: (t: string) => Record<string, unknown> }).from;
      h.db = {
        ...(h.db as object),
        from: (t: string) => {
          const q = from(t);
          if (t !== "property_chat_messages") return q;
          const bad = { data: null, error: { message: "x" } };
          return Object.assign(q, {
            insert: () => ({ select: () => ({ single: async () => bad }) }),
          });
        },
      };
      expect(await turn(guide, G2)).toBe(500);
    } else {
      h.sendFails = true;
      await turn(guide, G2);
    }
    expect(events("credential_delivered")).toEqual([]);
  });

  it("mensagem nova, fala da equipe ou outra fala da IA depois da reserva ⇒ descarta", async () => {
    for (const who of ["guest", "human", "ai"] as const) {
      const before = {
        messages: [...h.t["property_chat_messages"]!],
        turns: [...h.t["guest_ai_turns"]!],
        events: [...h.t["ai_system_events"]!],
      };
      restore();
      h.write = () => (say(who, "Nova fala"), onlyLock);
      expect((await sweep()).resumed, who).toBe(1);
      expect(aiTexts(), who).toEqual(who === "ai" ? [PARTIAL, "Nova fala"] : [PARTIAL]);
      h.t["property_chat_messages"] = before.messages;
      h.t["guest_ai_turns"] = before.turns;
      h.t["ai_system_events"] = before.events;
      Object.assign(conv(), { status: "needs_human" });
    }
  });

  it("disparo com o marco, sem reserva no banco ⇒ barreira de sempre e nenhum fato", async () => {
    restore();
    h.t["guest_ai_turns"] = [];
    h.write = () => onlyLock;
    await turn(guide, G1, { credentialResumeOf: G1 });
    expect(aiTexts()).toEqual([PARTIAL]);
    for (const r of h.reqs) expect(r).not.toHaveProperty("credentialsReturned");
    expect(await turn(guide, G1, { credentialResumeOf: "x" })).toBe(400);
  });

  it("o mesmo disparo repetido não fala duas vezes", async () => {
    restore();
    h.write = () => onlyLock;
    await sweep();
    await postTurn(h.payloads[0]);
    expect(aiTexts()).toHaveLength(2);
  });

  it("a IA decide calar ⇒ nada sai e a tentativa foi usada", async () => {
    restore();
    h.write = () => ({ text: null });
    expect((await sweep()).resumed).toBe(1);
    minutes(10);
    expect((await sweep()).resumed).toBe(0);
    expect(aiTexts()).toEqual([PARTIAL]);
  });
});

describe("a parcial encaminhou também outro assunto", () => {
  it("não retoma, e a pergunta à equipe continua registrada", async () => {
    // mesmo cenário, no Airbnb, com uma pergunta para a equipe no mesmo turno
    const t = h.t;
    t["guest_ai_turns"] = [];
    t["ai_system_events"] = [];
    t["property_chat_messages"] = [];
    delete t["properties"]![0]!["lock_code"];
    Object.assign(conv(), {
      status: "ai",
      handoff_reason: null,
      guest_session_id: "airbnb:t1",
    });
    say("guest", "Qual é a vaga, o código e podem levar toalhas?", { id: G1 });
    h.write = () => ({
      ...both,
      handoffNeeded: true,
      handoffUrgency: "normal",
      internalQuestion: "Podem levar toalhas extras?",
    });
    await turn(false, G1);
    expect(events("credential_pending")).toMatchObject([{ metadata: { exclusive: false } }]);
    minutes(10);
    restore();
    expect((await sweep()).resumed).toBe(0);
    expect(t["guest_ai_turns"]).toMatchObject([
      { internal_question: "Podem levar toalhas extras?" },
    ]);
  });
});
