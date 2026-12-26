/** M7.1-CREDS-04: a credencial volta ao cadastro e a IA retoma a conversa. Sem IA, dados sintéticos. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { eventIdOf } from "@/lib/audit/events.server";
import {
  CREDENTIAL_DELIVERED_EVENT,
  CREDENTIAL_PENDING_EVENT,
  CREDENTIAL_RESUME_ATTEMPT_EVENT,
  readCredentialResume,
  recordCredentialPending,
  runCredentialResume,
} from "@/lib/credential-resume.server";
import { EVENTS, makeDb, type Row, type Tables } from "./support/creds04-db";
import { CREDENTIAL_UNAVAILABLE_REASON } from "@/lib/guest-ai/credential-delivery";
import {
  credentialPendingOf,
  deliveredTypesOf,
  missingTypes,
} from "@/lib/guest-ai/credential-pending";
import { extraIdFor } from "@/lib/guest-ai/credential-catalog";
import type { CredentialDecision } from "@/lib/guest-ai/orchestrator/contracts";
import { requestGuestAiReply } from "@/lib/guest-ai/slot.server";
import type { GuestCredentials } from "@/lib/guest-ai/types";

const NOW = Date.parse("2026-12-24T18:00:00.000Z");
const ago = (min: number) => new Date(NOW - min * 60_000).toISOString();
const ON = { GUEST_AI_AUTONOMOUS: "on", GUEST_AI_CREDENTIAL_RESUME: "on" };

const msg = (id: string, who: "guest" | "human" | "ai", min: number, extra: Row = {}): Row => ({
  id,
  conversation_id: "c1",
  role: who === "guest" ? "user" : "assistant",
  sender_type: who,
  created_at: ago(min),
  is_internal_note: false,
  content: `texto ${id}`,
  ...extra,
});
const gen = (trigger: string, min: number, extra: Row = {}): Row => ({
  id: `t-${trigger}`,
  conversation_id: "c1",
  trigger_message_id: trigger,
  created_at: ago(min),
  generation_finished_at: ago(min),
  state: "available",
  outcome_code: null,
  handoff_needed: false,
  internal_question: null,
  ...extra,
});
const seed = (over: Tables = {}): Tables => ({
  property_chat_conversations: [
    {
      id: "c1",
      property_id: "p1",
      status: "needs_human",
      assigned_to: null,
      guest_name: null,
      guest_session_id: "airbnb:t1",
      ai_paused: false,
      paused_until: null,
      handoff_reason: CREDENTIAL_UNAVAILABLE_REASON,
    },
  ],
  property_chat_messages: [msg("g1", "guest", 60)],
  guest_ai_turns: [gen("g1", 59, { suggested_text: "RASCUNHO BARRADO" })],
  properties: [{ id: "p1", name: "Casa X", owner_id: "o1", lock_code: "7788" }],
  property_listing_raw_data: [{ property_id: "p1", airbnb_ai_enabled: true }],
  property_playbook_entries: [],
  [EVENTS]: [],
  ...over,
});
const record = (t: Tables, over: Row = {}, pending: Row = {}) =>
  recordCredentialPending(makeDb(t, {}, { now: () => NOW - 59 * 60_000 }), {
    pending: {
      requested: ["access"],
      present: [],
      turnId: "s1",
      partial: false,
      exclusive: true,
      ...pending,
    },
    channel: "airbnb",
    tenantId: "o1",
    propertyId: "p1",
    conversationId: "c1",
    messageId: "g1",
    persistence: "gravado",
    ...over,
  } as never);
let turns: Row[] = [];
const sweep = (t: Tables, over: Row = {}, fail: Record<string, boolean> = {}) =>
  runCredentialResume({
    db: makeDb(t, fail, { now: () => NOW }),
    now: () => NOW,
    env: ON,
    windowOpen: async () => true,
    runTurn: async (_db: unknown, turn: unknown) => void turns.push(turn as Row),
    ...over,
  } as never);
const attempts = (t: Tables) =>
  t[EVENTS]!.filter((e) => e["event_type"] === CREDENTIAL_RESUME_ATTEMPT_EVENT);
const patchConv = (t: Tables, p: Row) => Object.assign(t["property_chat_conversations"]![0]!, p);
/** Nada disparou, nada foi reservado e o rascunho segue lá. */
const untouched = (t: Tables) => {
  expect(turns).toEqual([]);
  expect(attempts(t)).toEqual([]);
  expect(t["guest_ai_turns"]).toHaveLength(1);
};

beforeEach(() => {
  turns = [];
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("o que faltou na entrega", () => {
  const creds = (c: Partial<GuestCredentials> = {}): GuestCredentials => ({
    lockCode: null,
    gateCode: null,
    pinCode: null,
    wifiPassword: null,
    accessInstructions: null,
    ...c,
  });
  const M = "O código da porta é [[CREDENCIAIS]].";
  const deliver = (over: Partial<CredentialDecision> = {}): CredentialDecision => ({
    status: "deliver",
    items: [{ type: "lock" }],
    includeAccessInstructions: false,
    ...over,
  });
  it("marcador único: pede o que a frase nomeia, como na entrega", () => {
    expect(credentialPendingOf({ text: M, credentials: creds({ wifiPassword: "w" }) })).toEqual({
      requested: ["access"],
      present: ["wifi"],
    });
    const wifi = "A senha do Wi-Fi é [[CREDENCIAIS]].";
    expect(credentialPendingOf({ text: wifi, credentials: creds({ lockCode: "1" }) })).toEqual({
      requested: ["wifi"],
      present: ["lock", "access"],
    });
    const both = "A senha do Wi-Fi e a da porta são [[CREDENCIAIS]].";
    expect(credentialPendingOf({ text: both, credentials: creds() })?.requested).toEqual([
      "access",
      "wifi",
    ]);
    // M7.5.63, item 1: a frase da IA decide; a fala do hóspede não acrescenta tipo ao que ela já nomeou
    expect(
      credentialPendingOf({ text: M, guestText: "e o wifi?", credentials: creds() })?.requested,
    ).toEqual(["access"]);
  });
  it("decisão estruturada: exatamente os itens declarados", () => {
    const decision = deliver({
      items: [{ type: "lock" }, { type: "extra", id: "x0000aa" }],
      includeAccessInstructions: true,
    });
    expect(
      credentialPendingOf({ text: "", credentials: creds({ gateCode: "2" }), decision }),
    ).toEqual({
      requested: ["lock", "extra:x0000aa", "instructions"],
      present: ["gate", "access"],
    });
  });
  it("máscara conta como ausente; leitura negada ou outro motivo não vira pendência", () => {
    expect(
      credentialPendingOf({ text: M, credentials: creds({ lockCode: "[redacted]" }) })?.present,
    ).toEqual([]);
    expect(credentialPendingOf({ text: M, credentials: null })).toBeNull();
    expect(credentialPendingOf({ text: "Oi", credentials: creds() })).toBeNull();
    const all = creds({ lockCode: "1" });
    expect(credentialPendingOf({ text: "", credentials: all, decision: deliver() })).toBeNull();
    for (const decision of [null, deliver({ status: "ask" })])
      expect(credentialPendingOf({ text: "", credentials: creds(), decision })).toBeNull();
  });
});

describe("o turno entrega o fato ao canal", () => {
  const ask = (credentials: Partial<GuestCredentials> | null, result: Row = {}, deps: Row = {}) =>
    requestGuestAiReply({ surface: "airbnb", conversationId: "c1", messageId: "g1" }, {
      env: { GUEST_AI_AUTONOMOUS: "on" },
      validate: async () => ({ propertyId: "p1" }),
      humanActive: async () => false,
      detectIncident: async () => undefined,
      loadBurst: async () => ["Olá"],
      outboundContext: async () => ({
        surface: "airbnb",
        credentials,
        property: null,
        guideSlug: null,
        guestText: "",
      }),
      generate: async () => ({
        status: "stored",
        suggestionId: "s1",
        state: "available",
        code: null,
        result: {
          text: "O código da porta é [[CREDENCIAIS]].",
          handoffNeeded: false,
          handoffUrgency: null,
          internalQuestion: null,
          formalChangeRequests: [],
          problemReported: false,
          ...result,
        },
      }),
      ...deps,
    } as never);
  it("falta no cadastro: silêncio, equipe e o fato, sem mudar motivo nem urgência", async () => {
    const r = await ask({ wifiPassword: "w" });
    expect(r).toMatchObject({ reply: "", handoff: true, handoffUrgency: "high" });
    expect(r?.credentialPending).toEqual({
      requested: ["access"],
      present: ["wifi"],
      turnId: "s1",
      partial: false,
      exclusive: true,
    });
  });
  it("exclusivo só quando nada mais do turno foi à equipe; sem a declaração, não é", async () => {
    for (const p of [
      { handoffNeeded: true, internalQuestion: "Pode levar toalhas?" },
      { teamDecision: { subject: "property_fact", question: "Tem berço?", options: null } },
      { problemReported: true },
      { problemReported: undefined },
      { formalChangeRequests: ["other_conditions"] },
    ]) {
      const r = await ask({}, p);
      expect(r?.credentialPending?.exclusive, JSON.stringify(p)).toBe(false);
    }
  });
  it("pedido declarado que não foi à equipe também não é exclusivo", async () => {
    const openDecision = async () => ({ opened: false, code: "autonomous_late_arrival" });
    const r = await ask({}, { formalChangeRequests: ["other_conditions"] }, { openDecision });
    expect(r?.credentialPending?.exclusive).toBe(false);
  });
  it("entregue, ou leitura negada: nenhum fato", async () => {
    const sent = await ask({ lockCode: "7788" });
    expect(sent).not.toHaveProperty("credentialPending");
    expect(sent?.credentialsDelivered).toEqual(["access"]);
    const team = await ask({ lockCode: "7788" }, { handoffNeeded: true });
    expect(team).toMatchObject({ handoff: true, credentialsDelivered: ["access"] });
    const denied = await ask(null);
    expect(denied).toMatchObject({ reply: "", handoff: true });
    expect(denied).not.toHaveProperty("credentialPending");
    expect(denied).not.toHaveProperty("credentialsDelivered");
  });
  it("resposta parcial (chave da UX-8) fica marcada", async () => {
    const r = await ask(
      {},
      {
        text: "A vaga é a 14. A senha é [[valor:lock]].",
        textWithoutCredentials: "A vaga é a 14.",
        credentialDecisionFlagOn: true,
        credentialCatalogOk: true,
        credentialDecision: {
          status: "deliver",
          items: [{ type: "lock" }],
          includeAccessInstructions: false,
        },
      },
    );
    expect(r?.reply).toBe("A vaga é a 14.");
    expect(r?.credentialPending).toMatchObject({ requested: ["lock"], present: [], partial: true });
  });
});

describe("registro do fato", () => {
  it("um por mensagem, só ids e tipos", async () => {
    const t = seed();
    expect(await record(t)).toBe(true);
    expect(await record(t, {}, { requested: ["wifi"] })).toBe(true);
    expect(t[EVENTS]).toHaveLength(1);
    const e = t[EVENTS]![0]!;
    expect(e["id"]).toBe(eventIdOf(CREDENTIAL_PENDING_EVENT, "g1"));
    expect(e["metadata"]).toEqual({
      origin_message_id: "g1",
      requested: ["access"],
      present: [],
      partial: false,
      exclusive: true,
      contract_version: 2,
    });
  });
  it("sem transferência comprovada, conta ou mensagem não há fato", async () => {
    const t = seed();
    for (const over of [
      { persistence: "gravacao_falhou" },
      { persistence: null },
      { tenantId: null },
      { messageId: null },
    ])
      expect(await record(t, over)).toBe(false);
    expect(t[EVENTS]).toEqual([]);
  });
});

describe("retomada", () => {
  it("R1, R7 e R14: um turno normal pela mensagem do hóspede, sem o rascunho nem valores", async () => {
    const t = seed();
    await record(t);
    expect(await sweep(t)).toEqual({ pending: 1, resumed: 1, failed: 0 });
    expect(turns).toEqual([
      expect.objectContaining({
        convId: "c1",
        threadId: "t1",
        guestMessageId: "g1",
        ownerId: "o1",
        credentialResumeOf: "g1",
      }),
    ]);
    expect(t["guest_ai_turns"]).toEqual([]);
    expect(JSON.stringify([turns, t[EVENTS]])).not.toMatch(/RASCUNHO|7788/);
    expect(attempts(t)).toMatchObject([
      {
        result: "pending",
        metadata: {
          origin_message_id: "g1",
          anchor_message_id: "g1",
          replaced_turn_id: "t-g1",
          types: ["access"],
        },
      },
    ]);
    expect(t["property_chat_conversations"]![0]!["status"]).toBe("needs_human");
  });
  it("R2: sem o fato gravado, o texto do motivo não dispara nada", async () => {
    const t = seed();
    patchConv(t, { handoff_reason: "Acesso não entregue (credencial indisponível)" });
    expect((await sweep(t)).pending).toBe(0);
    untouched(t);
  });
  it("R3: pessoa atribuída, pausa, conversa encerrada ou fala da equipe depois", async () => {
    for (const p of [
      { assigned_to: "u1" },
      { ai_paused: true, paused_until: new Date(Date.now() + 60_000).toISOString() },
      { status: "resolved" },
      { status: "assigned" },
    ]) {
      const t = seed();
      patchConv(t, p);
      await record(t);
      await sweep(t);
      untouched(t);
    }
    const t = seed({
      property_chat_messages: [msg("g1", "guest", 60), msg("h1", "human", 30)],
    });
    await record(t);
    await sweep(t);
    untouched(t);
  });
  it("R4: a mensagem mais nova do hóspede ainda não teve o próprio turno", async () => {
    const t = seed({
      property_chat_messages: [msg("g1", "guest", 60), msg("g2", "guest", 30)],
    });
    await record(t);
    await sweep(t);
    untouched(t);
  });
  it("R5: ciclos simultâneos e repetidos dão um turno só", async () => {
    const t = seed();
    await record(t);
    await Promise.all([sweep(t), sweep(t)]);
    await sweep(t);
    expect(turns).toHaveLength(1);
    expect(attempts(t)).toHaveLength(1);
  });
  it("R5b: quem não consegue a vez não descarta a geração de quem conseguiu", async () => {
    const t = seed();
    await record(t);
    const windowOpen = async () => {
      // outro ciclo reservou entre a leitura das tentativas e a reserva deste
      t[EVENTS]!.push({ id: eventIdOf(CREDENTIAL_RESUME_ATTEMPT_EVENT, "g1") });
      return true;
    };
    expect(await sweep(t, { windowOpen })).toMatchObject({ resumed: 0 });
    expect(turns).toEqual([]);
    expect(t["guest_ai_turns"]).toHaveLength(1);
  });
  it("R6 e R9: a D9 nega agora, nada sai e a vez não é gasta", async () => {
    const t = seed();
    await record(t);
    await sweep(t, { windowOpen: async () => false });
    untouched(t);
    expect((await sweep(t)).resumed).toBe(1);
  });
  it("R10: o disparo falha, sem repetição, e o chamado continua aberto", async () => {
    const t = seed();
    await record(t);
    const runTurn = async () => {
      throw new Error("boom");
    };
    expect(await sweep(t, { runTurn })).toMatchObject({ resumed: 0, failed: 1 });
    expect((await sweep(t)).pending).toBe(0);
    expect(turns).toEqual([]);
    expect(t["property_chat_conversations"]![0]!["status"]).toBe("needs_human");
  });
  it("R11: só dispara quando TODOS os tipos pedidos que faltavam existem", async () => {
    const t = seed();
    t["properties"]![0]!["lock_code"] = "";
    t["properties"]![0]!["wifi_password"] = "w";
    await record(t, {}, { requested: ["access", "wifi"] });
    await sweep(t);
    untouched(t);
    t["properties"]![0]!["gate_code"] = "55";
    expect((await sweep(t)).resumed).toBe(1);
  });
  it("PIN só conta no modo de acesso por PIN; extra do Dossiê conta pelo próprio id", async () => {
    const t = seed();
    Object.assign(t["properties"]![0]!, { lock_code: null, pin_code: "9", access_mode: "code" });
    await record(t);
    await sweep(t);
    untouched(t);
    t["properties"]![0]!["access_mode"] = "pin";
    expect((await sweep(t)).resumed).toBe(1);

    const key = "custom:cred:alarme";
    const x = seed();
    await record(x, {}, { requested: [`extra:${extraIdFor(key)}`] });
    await sweep(x);
    expect(attempts(x)).toEqual([]);
    x["property_playbook_entries"] = [
      { property_id: "p1", field_key: key, custom_label: "Alarme", value: "1" },
    ];
    expect((await sweep(x)).resumed).toBe(1);
  });
  it("R12: existência, conversa, mensagens ou tentativas ilegíveis não disparam", async () => {
    for (const table of [
      "properties",
      "property_playbook_entries",
      "property_chat_conversations",
      "property_chat_messages",
      "guest_ai_turns",
      EVENTS,
    ]) {
      const t = seed();
      await record(t);
      await sweep(t, {}, { [table]: true });
      untouched(t);
    }
  });
  it("sem conseguir reservar a vez, não dispara nem descarta", async () => {
    const t = seed();
    await record(t);
    await sweep(t, {}, { insert: true });
    untouched(t);
  });
  it("R13: desligada, ou com a IA desligada, nada roda", async () => {
    for (const env of [
      { GUEST_AI_AUTONOMOUS: "on" },
      { ...ON, GUEST_AI_CREDENTIAL_RESUME: "true" },
      { GUEST_AI_CREDENTIAL_RESUME: "on" },
      { ...ON, GUEST_AI_AUTONOMOUS_PROPERTIES: "outro" },
    ]) {
      const t = seed();
      await record(t);
      await sweep(t, { env });
      untouched(t);
    }
  });
  it("limite de 48 h contado da mensagem do hóspede", async () => {
    const run = async (min: number) => {
      const t = seed({ property_chat_messages: [msg("g1", "guest", min)] });
      await record(t);
      return (await sweep(t)).resumed;
    };
    expect(await run(48 * 60 - 1)).toBe(1);
    expect(await run(48 * 60 + 1)).toBe(0);
  });
  it("a IA já decidiu calar, ou está escrevendo: não repete", async () => {
    for (const p of [{ state: "no_suggestion" }, { state: "generating" }]) {
      const t = seed();
      Object.assign(t["guest_ai_turns"]![0]!, p);
      await record(t);
      await sweep(t);
      untouched(t);
    }
  });
  it("fato sem a prova de exclusividade, ou ilegível, não dispara", async () => {
    for (const p of [
      { exclusive: false },
      { exclusive: undefined },
      { requested: null },
      { present: null },
    ]) {
      const t = seed();
      await record(t, {}, p);
      await sweep(t);
      untouched(t);
    }
  });
  it("muitos fatos na janela: nenhum fica sem ser visto, e os mais antigos vão primeiro", async () => {
    // 450 fatos mais antigos já tentados ou inelegíveis e, depois deles, cinco à espera
    const t = seed();
    const base = t["property_chat_conversations"]![0]!;
    t["property_chat_conversations"] = [];
    t["property_chat_messages"] = [];
    t["guest_ai_turns"] = [];
    const fact = async (i: number, min: number) => {
      await record(t, { messageId: `m${i}`, conversationId: `k${i}` });
      t[EVENTS]!.at(-1)!["created_at"] = ago(min);
    };
    for (let i = 0; i < 450; i++) {
      await fact(i, 2000 - i);
      if (i % 2) t[EVENTS]!.push({ id: eventIdOf(CREDENTIAL_RESUME_ATTEMPT_EVENT, `m${i}`) });
    }
    for (let i = 450; i < 455; i++) {
      await fact(i, 900 - i);
      t["property_chat_conversations"]!.push({ ...base, id: `k${i}` });
      t["property_chat_messages"]!.push(
        msg(`m${i}`, "guest", 900 - i, { conversation_id: `k${i}` }),
      );
      t["guest_ai_turns"]!.push(gen(`m${i}`, 899 - i, { conversation_id: `k${i}` }));
    }
    expect(await sweep(t)).toEqual({ pending: 230, resumed: 3, failed: 0 });
    expect(turns.map((x) => x["guestMessageId"])).toEqual(["m450", "m451", "m452"]);
    expect((await sweep(t)).resumed).toBe(2);
  });
  // ─── etapa B: depois de uma resposta parcial ───
  const partial = async (over: Tables = {}, pending: Row = {}) => {
    const t = seed({
      property_chat_messages: [msg("g1", "guest", 60), msg("a1", "ai", 59)],
      ...over,
    });
    await record(t, {}, { partial: true, ...pending });
    return t;
  };
  const waiting = (second: Row = {}): Tables => ({
    property_chat_messages: [msg("g1", "guest", 60), msg("a1", "ai", 59), msg("g2", "guest", 50)],
    guest_ai_turns: [gen("g1", 59), gen("g2", 50, { state: "no_suggestion", ...second })],
  });
  const delivered = (t: Tables, types: string[], min: number) =>
    t[EVENTS]!.push({
      id: `d${min}`,
      event_type: CREDENTIAL_DELIVERED_EVENT,
      conversation_id: "c1",
      created_at: ago(min),
      metadata: { delivered: types },
    });
  it("B1: parcial enviada e credencial de volta ⇒ um turno, também com a chave da UX-8", async () => {
    const t = await partial();
    const env = { ...ON, GUEST_AI_CREDENTIAL_DECISION: "on" };
    expect((await sweep(t, { env })).resumed).toBe(1);
    expect(turns).toMatchObject([{ guestMessageId: "g1", credentialResumeOf: "g1" }]);
  });
  it("B2: 'ok, aguardo' depois da parcial ⇒ um turno nessa mensagem; a geração da origem fica", async () => {
    const t = await partial(waiting());
    expect((await sweep(t)).resumed).toBe(1);
    expect(turns).toMatchObject([
      { guestMessageId: "g2", guestCreatedAt: ago(50), credentialResumeOf: "g1" },
    ]);
    expect(t["guest_ai_turns"]!.map((g) => g["trigger_message_id"])).toEqual(["g1"]);
    expect(attempts(t)[0]!["metadata"]).toMatchObject({
      anchor_message_id: "g2",
      replaced_turn_id: "t-g2",
    });
  });
  it("a D9 é perguntada para a mensagem em que a IA vai responder", async () => {
    const t = await partial(waiting());
    const asked: Row[] = [];
    await sweep(t, { windowOpen: async (r: Row) => (asked.push(r), false) });
    expect(asked).toMatchObject([{ messageId: "g2", expectedOwnerId: "o1" }]);
  });
  it("B3: tudo já foi entregue ⇒ nada; só um dos dois tipos ⇒ segue aberta, com o que falta", async () => {
    const both = { requested: ["access", "wifi"] };
    const t = await partial({}, both);
    t["properties"]![0]!["wifi_password"] = "w";
    delivered(t, ["wifi"], 100); // antes da pergunta: não encerra nada
    delivered(t, ["access"], 40);
    expect((await sweep(t)).resumed).toBe(1);
    expect(attempts(t)[0]!["metadata"]).toMatchObject({ types: ["wifi"] });

    const done = await partial({}, both);
    done["properties"]![0]!["wifi_password"] = "w";
    delivered(done, ["access"], 40);
    delivered(done, ["wifi"], 30);
    turns = [];
    await sweep(done);
    untouched(done);
  });
  it("B4: a equipe falou depois ⇒ encerrada, mesmo com o hóspede respondendo em seguida", async () => {
    const t = await partial(waiting());
    t["property_chat_messages"]!.push(msg("h1", "human", 55));
    await sweep(t);
    expect([turns, attempts(t)]).toEqual([[], []]);
    // nota interna não é fala ao hóspede
    const note = await partial();
    note["property_chat_messages"]!.push(msg("n1", "human", 55, { is_internal_note: true }));
    expect((await sweep(note)).resumed).toBe(1);
  });
  it("a última mensagem do hóspede tem assunto próprio com a equipe, ou a IA falhou nela ⇒ nada", async () => {
    for (const p of [
      { state: "available", handoff_needed: true },
      { state: "available", internal_question: "Pode levar toalhas?" },
      { state: "available", handoff_needed: undefined },
      { state: "generation_failed" },
      { state: "superseded" },
    ]) {
      const t = await partial(waiting(p));
      await sweep(t);
      expect([turns, attempts(t), t["guest_ai_turns"]!.length]).toEqual([[], [], 2]);
    }
  });
  it("o chamado aberto é, ou também é, por outro motivo ⇒ fica com a equipe", async () => {
    for (const handoff_reason of [
      "Pedido de alteração formal: datas",
      `Pedido de alteração formal: datas • Também em aberto: ${CREDENTIAL_UNAVAILABLE_REASON}`,
      null,
    ]) {
      const t = await partial();
      patchConv(t, { handoff_reason });
      await sweep(t);
      untouched(t);
    }
    // a equipe devolveu a conversa: não há chamado aberto
    const back = await partial();
    patchConv(back, { status: "ai", handoff_reason: null });
    expect((await sweep(back)).resumed).toBe(1);
  });
  it("outra geração da conversa em andamento, ou resposta saindo agora ⇒ espera o próximo ciclo", async () => {
    for (const p of [
      { state: "generating", generation_finished_at: null },
      { generation_finished_at: new Date(NOW - 5_000).toISOString() },
    ]) {
      const t = await partial(waiting());
      Object.assign(t["guest_ai_turns"]![0]!, p);
      await sweep(t);
      expect([turns, attempts(t)]).toEqual([[], []]);
      Object.assign(t["guest_ai_turns"]![0]!, gen("g1", 59));
      expect((await sweep(t)).resumed).toBe(1);
      turns = [];
    }
  });
  it("B8: duas pendências na mesma conversa ⇒ um turno por vez", async () => {
    const t = await partial(waiting({ state: "available" }));
    await record(t, { messageId: "g2" }, { partial: true });
    await Promise.all([sweep(t), sweep(t)]);
    await sweep(t);
    expect(turns).toHaveLength(1);
    expect(attempts(t)).toHaveLength(1);
  });
  it("outra retomada da conversa acabou de ser disparada ⇒ espera; passado o prazo dela, segue", async () => {
    const t = await partial();
    const other = {
      id: "e9",
      event_type: CREDENTIAL_RESUME_ATTEMPT_EVENT,
      conversation_id: "c1",
      created_at: ago(2),
    };
    t[EVENTS]!.push(other);
    await sweep(t);
    expect(turns).toEqual([]);
    other.created_at = ago(6);
    expect((await sweep(t)).resumed).toBe(1);
  });
  it("sem conseguir ler o que já foi entregue, não dispara", async () => {
    const t = await partial();
    const db = makeDb(t, {}, { now: () => NOW });
    const broken = makeDb(t, { [EVENTS]: true });
    let reads = 0;
    // 1ª e 2ª leituras: fatos e tentativas; a 3ª é a das entregas da conversa
    const from = (x: string) => (x === EVENTS && ++reads === 3 ? broken : db).from(x);
    expect(await sweep(t, { db: { ...db, from } })).toMatchObject({ resumed: 0, failed: 1 });
    expect(reads).toBe(3);
    untouched(t);
  });
  it("o limite de 48 h conta da mensagem de origem, não da última", async () => {
    const over = waiting();
    over["property_chat_messages"]![0]!["created_at"] = ago(48 * 60 + 1);
    const t = await partial(over);
    await sweep(t);
    expect([turns, attempts(t)]).toEqual([[], []]);
  });
  it("entrega: o que o texto levou, com qualquer código de entrada atendendo ao pedido genérico", () => {
    const c = (o: Row) => ({ wifiPassword: "w", ...o }) as unknown as GuestCredentials;
    const types = (text: string, o: Row, decision?: CredentialDecision) =>
      deliveredTypesOf({ text, credentials: c(o), decision });
    expect(types("O código é [[CREDENCIAIS]].", { gateCode: "1" })).toEqual(["access"]);
    const wants = { text: "Porta e Wi-Fi: [[CREDENCIAIS]]", guestText: "" };
    const noWifi = { lockCode: "1", wifiPassword: null } as unknown as GuestCredentials;
    expect(deliveredTypesOf({ ...wants, credentials: noWifi })).toEqual(["access"]);
    expect(types("A rede é [[info:wifi-password]].", {})).toEqual(["wifi"]);
    expect(types("O portão é [[info:gate-code]].", { gateCode: "1" })).toEqual(["gate", "access"]);
    expect(types("Bom dia!", { gateCode: "1" })).toEqual([]);
    const deliver = (items: CredentialDecision["items"]): CredentialDecision => ({
      status: "deliver",
      items,
      includeAccessInstructions: false,
    });
    expect(types("", { lockCode: "1" }, deliver([{ type: "lock" }]))).toEqual(["lock", "access"]);
    expect(types("", {}, deliver([{ type: "wifi" }]))).toEqual(["wifi"]);
    const extras = [{ key: "custom:cred:cofre", label: "Cofre", value: "1" }];
    const id = extraIdFor("custom:cred:cofre");
    expect(types("", { extras }, deliver([{ type: "extra", id }]))).toEqual([
      `extra:${id}`,
      "access",
    ]);
    expect(deliveredTypesOf({ text: "[[CREDENCIAIS]]", credentials: null })).toEqual([]);
  });
  it("a reserva só vale para a conversa e a mensagem dela, e por pouco tempo", async () => {
    const t = await partial();
    await sweep(t);
    const read = (over: Row = {}, fail: Record<string, boolean> = {}) =>
      readCredentialResume(makeDb(t, fail), {
        originMessageId: "g1",
        conversationId: "c1",
        anchorMessageId: "g1",
        now: NOW + 60_000,
        ...over,
      } as never);
    expect(await read()).toEqual({ since: ago(0), types: ["access"] });
    for (const over of [
      { originMessageId: undefined },
      { originMessageId: "g9" },
      { conversationId: "c2" },
      { anchorMessageId: "g2" },
      { now: NOW + 6 * 60_000 },
    ])
      expect(await read(over), JSON.stringify(over)).toBeNull();
    expect(await read({}, { [EVENTS]: true })).toBeNull();
  });
  it("tipos que faltam", () => {
    expect(missingTypes(["access", "wifi"], ["wifi", "lock"])).toEqual(["access"]);
  });
});
