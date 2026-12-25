/** M7.1-CREDS-04, etapa A: a credencial volta ao cadastro e a IA retoma a conversa. Sem IA, dados sintéticos. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { eventIdOf } from "@/lib/audit/events.server";
import {
  CREDENTIAL_PENDING_EVENT,
  CREDENTIAL_RESUME_ATTEMPT_EVENT,
  recordCredentialPending,
  runCredentialResume,
} from "@/lib/credential-resume.server";
import { credentialPendingOf, missingTypes } from "@/lib/guest-ai/credential-pending";
import { extraIdFor } from "@/lib/guest-ai/credential-catalog";
import type { CredentialDecision } from "@/lib/guest-ai/orchestrator/contracts";
import { requestGuestAiReply } from "@/lib/guest-ai/slot.server";
import type { GuestCredentials } from "@/lib/guest-ai/types";

type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;
const NOW = Date.parse("2026-12-24T18:00:00.000Z");
const ago = (min: number) => new Date(NOW - min * 60_000).toISOString();
const EVENTS = "ai_system_events";
const ON = { GUEST_AI_AUTONOMOUS: "on", GUEST_AI_CREDENTIAL_RESUME: "on" };

/** Banco em memória: aplica os filtros usados e recusa id repetido, como a chave da tabela. */
function makeDb(t: Tables, fail: Record<string, boolean> = {}) {
  const from = (table: string) => {
    const preds: Array<(r: Row) => boolean> = [];
    let patch: Row | null = null;
    let sort = 0;
    let page: [number, number] | null = null;
    const run = () => {
      if (fail[table]) return { data: null, error: { message: "x" } };
      const hit = (t[table] ?? []).filter((r) => preds.every((p) => p(r)));
      if (patch) for (const r of hit) Object.assign(r, patch);
      if (sort)
        hit.sort((a, b) => sort * String(a["created_at"]).localeCompare(String(b["created_at"])));
      if (page)
        return { data: hit.slice(page[0], page[1] + 1).map((r) => ({ ...r })), error: null };
      return { data: hit.map((r) => ({ ...r })), error: null };
    };
    const q: Record<string, unknown> = {};
    const add = (p: (r: Row) => boolean) => (preds.push(p), q);
    Object.assign(q, {
      select: () => q,
      limit: () => q,
      order: (_c: string, o: { ascending: boolean }) => ((sort ||= o.ascending ? 1 : -1), q),
      range: (a: number, b: number) => ((page = [a, b]), q),
      update: (p: Row) => ((patch = p), q),
      eq: (c: string, v: unknown) => add((r) => r[c] === v),
      neq: (c: string, v: unknown) => add((r) => r[c] !== v),
      is: (c: string, v: unknown) => add((r) => (r[c] ?? null) === v),
      not: (c: string) => add((r) => r[c] != null),
      in: (c: string, v: unknown[]) => add((r) => v.includes(r[c])),
      gte: (c: string, v: string) => add((r) => String(r[c]) >= v),
      like: (c: string, v: string) => add((r) => String(r[c]).startsWith(v.replace("%", ""))),
      or: (e: string) => {
        const cols = [...e.matchAll(/and\((\w+)\.not\.is\.null/g)].map((m) => m[1]!);
        return add((r) => cols.some((c) => !!r[c]));
      },
      insert: async (r: Row) => {
        if (fail["insert"]) return { error: { code: "XX000" } };
        if ((t[table] ?? []).some((x) => x["id"] === r["id"])) return { error: { code: "23505" } };
        (t[table] ??= []).push({ created_at: ago(0), ...r });
        return { error: null };
      },
      maybeSingle: async () => {
        const { data, error } = run();
        return { data: data?.[0] ?? null, error };
      },
      then: (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) =>
        Promise.resolve().then(run).then(ok, ko),
    });
    return q;
  };
  const rpc = async (_fn: string, a: Row) => {
    t["guest_ai_turns"] = (t["guest_ai_turns"] ?? []).filter(
      (g) => g["trigger_message_id"] !== a["p_trigger_message_id"] || g["state"] === "generating",
    );
    return { data: 1, error: null };
  };
  return { from, rpc };
}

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
    },
  ],
  property_chat_messages: [msg("g1", "guest", 60)],
  guest_ai_turns: [
    {
      conversation_id: "c1",
      trigger_message_id: "g1",
      created_at: ago(59),
      state: "available",
      outcome_code: null,
      context_human_in_command: false,
      suggested_text: "RASCUNHO BARRADO",
    },
  ],
  properties: [{ id: "p1", name: "Casa X", owner_id: "o1", lock_code: "7788" }],
  property_listing_raw_data: [{ property_id: "p1", airbnb_ai_enabled: true }],
  property_playbook_entries: [],
  [EVENTS]: [],
  ...over,
});
const record = (t: Tables, over: Row = {}, pending: Row = {}) =>
  recordCredentialPending(makeDb(t), {
    pending: { requested: ["access"], present: [], turnId: "s1", partial: false, ...pending },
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
    db: makeDb(t, fail),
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
  it("marcador único: pede acesso, Wi-Fi ou os dois, como na entrega", () => {
    expect(credentialPendingOf({ text: M, credentials: creds({ wifiPassword: "w" }) })).toEqual({
      requested: ["access"],
      present: ["wifi"],
    });
    const wifi = "A senha do Wi-Fi é [[CREDENCIAIS]].";
    expect(credentialPendingOf({ text: wifi, credentials: creds({ lockCode: "1" }) })).toEqual({
      requested: ["wifi"],
      present: ["lock", "access"],
    });
    expect(
      credentialPendingOf({ text: M, guestText: "e o wifi?", credentials: creds() })?.requested,
    ).toEqual(["access", "wifi"]);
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
  const ask = (credentials: Partial<GuestCredentials> | null, result: Row = {}) =>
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
          ...result,
        },
      }),
    } as never);
  it("falta no cadastro: silêncio, equipe e o fato, sem mudar motivo nem urgência", async () => {
    const r = await ask({ wifiPassword: "w" });
    expect(r).toMatchObject({ reply: "", handoff: true, handoffUrgency: "high" });
    expect(r?.credentialPending).toEqual({
      requested: ["access"],
      present: ["wifi"],
      turnId: "s1",
      partial: false,
    });
  });
  it("entregue, ou leitura negada: nenhum fato", async () => {
    expect(await ask({ lockCode: "7788" })).not.toHaveProperty("credentialPending");
    const denied = await ask(null);
    expect(denied).toMatchObject({ reply: "", handoff: true });
    expect(denied).not.toHaveProperty("credentialPending");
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
      contract_version: 1,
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
      }),
    ]);
    expect(t["guest_ai_turns"]).toEqual([]);
    expect(JSON.stringify([turns, t[EVENTS]])).not.toMatch(/RASCUNHO|7788/);
    expect(attempts(t)).toMatchObject([
      { result: "pending", metadata: { origin_message_id: "g1" } },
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
  it("R4: a última fala é nossa, ou o hóspede escreveu outra mensagem", async () => {
    for (const later of [msg("a1", "ai", 30), msg("g2", "guest", 30)]) {
      const t = seed({ property_chat_messages: [msg("g1", "guest", 60), later] });
      await record(t);
      await sweep(t);
      untouched(t);
    }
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
  it("R13: desligada, com a chave da UX-8 junto ou com a IA desligada, nada roda", async () => {
    for (const env of [
      { GUEST_AI_AUTONOMOUS: "on" },
      { ...ON, GUEST_AI_CREDENTIAL_RESUME: "true" },
      { ...ON, GUEST_AI_CREDENTIAL_DECISION: "on" },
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
  it("resposta parcial e fato ilegível não disparam", async () => {
    for (const p of [{ partial: true }, { requested: null }, { present: null }]) {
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
    }
    expect(await sweep(t)).toEqual({ pending: 230, resumed: 3, failed: 0 });
    expect(turns.map((x) => x["guestMessageId"])).toEqual(["m450", "m451", "m452"]);
    expect((await sweep(t)).resumed).toBe(2);
  });
  it("tipos que faltam", () => {
    expect(missingTypes(["access", "wifi"], ["wifi", "lock"])).toEqual(["access"]);
  });
});
