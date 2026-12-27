/**
 * M7.1-OPS-02 etapa 0 — matriz de paridade: os mesmos cenários pelos dois caminhos REAIS que fecham o turno da IA
 * (`runAirbnbAiTurn` e a rota do guia, ou a retomada do guia), com barreira, chamado e destinatários reais. Falsos: a
 * geração, o envio, os registros e o banco (em memória).
 *
 * O que se compara é a ORDEM dos efeitos, a partir do instante em que a IA termina. Onde os canais diferem hoje, a
 * matriz fixa os DOIS valores e diz por quê: R = regra de negócio (só o titular muda), T = técnica do canal,
 * D = possível defeito, com ajuste próprio. Nenhuma extração pode alterar um valor daqui em silêncio.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({
  db: null as unknown,
  log: [] as string[],
  generations: 0,
  records: [] as Array<[string, Record<string, unknown>]>,
  ai: null as Record<string, unknown> | null,
  during: () => {},
  onAlert: () => {},
  /** Depois da primeira conferência da barreira, quando o aviso vai ler a fila. */
  beforeAlert: () => {},
  /** Logo depois da primeira conferência, sem aviso no meio. */
  afterFirstCheck: () => {},
  barrierReads: 0,
  failBarrierRead: 0,
  failQueueWrite: false,
  failInsert: false,
  failSend: false,
  failPush: false,
  failAlert: false,
  failRecord: "",
  notified: [] as string[],
  pushes: [] as Array<Record<string, unknown>>,
  since: null as string | null,
  /** M8: registros de resposta escrita que não saiu. */
  notSent: [] as Array<Record<string, unknown>>,
  failEvents: false,
  /** O que acontece entre a primeira tentativa de envio e a segunda (só Airbnb). */
  beforeRetry: null as null | (() => void),
}));
const record = vi.hoisted(
  () => (name: string) => async (_db: unknown, p: Record<string, unknown>) => {
    h.log.push(name);
    h.records.push([name, p]);
    if (h.failRecord === name) throw new Error("registro");
  },
);

// Hóspede com reserva ativa conferida: a porta tem teste próprio (guia-somente-reserva-ativa.test.ts).
vi.mock("@/lib/guide-identification.server", () => ({
  canUseGuide: async () => true,
  hasGuideIdentification: async () => true,
  guideIdentificationCookie: (id: string) => `sg-identified-${id}`,
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (o: unknown) => ({ options: o }),
}));
vi.mock("@tanstack/react-start/server", () => ({ getCookie: () => undefined }));
vi.mock("@/lib/guest-pass.server", () => ({
  verifyGuestPassInfo: () => ({ verified: true, name: "Hóspede" }),
}));
vi.mock("@/lib/guest-access.server", () => ({}));
vi.mock("@/lib/plan-guard.server", () => ({
  resolveOwnerPlanAdmin: async () => ({ features: { guestChat: true } }),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  get supabaseAdmin() {
    return h.db;
  },
}));
vi.mock("@/lib/guest-ai/slot.server", () => ({
  NO_AI_HANDOFF_REASON: "sem IA",
  requestGuestAiReply: async () => {
    h.log.length = 0; // a chegada da mensagem é do canal; a comparação começa quando a IA termina
    h.generations++;
    h.during();
    return h.ai;
  },
}));
vi.mock("@/lib/handoff-alert", async (original) => {
  const real = await original<typeof import("@/lib/handoff-alert")>();
  return {
    ...real,
    applyHandoffAlert: (...a: Parameters<typeof real.applyHandoffAlert>) => {
      if (h.failAlert) throw new Error("banco fora");
      return real.applyHandoffAlert(...a);
    },
  };
});
vi.mock("@/lib/handoff.server", () => ({
  pushGuestMessage: async () => h.notified,
  getPropertyNotifiableUsers: async () => ["ana", "beto"],
  sendHandoffPush: async (_: unknown, p: Record<string, unknown>) => {
    h.log.push(`push: ${(p.userIds as string[]).join("+")} (${p.urgency})`);
    h.pushes.push(p);
    if (h.failPush) throw new Error("push");
    return { sent: 1, failed: 0 };
  },
}));
vi.mock("@/lib/guest-push.server", () => ({
  sendPushToGuest: async () => void h.log.push("push ao hóspede"),
}));
vi.mock("@/lib/airbnb-direct-sender.server", () => ({
  sendAsPreferredSenderDetailed: async (
    _t: string,
    _x: string,
    _c: unknown,
    trace: { mayRetry: () => Promise<unknown> },
  ) => {
    if (h.beforeRetry) {
      h.beforeRetry();
      return { outcome: await trace.mayRetry() };
    }
    if (h.failSend) throw new Error("rede");
    return { outcome: "sent", messageId: "ext-1" };
  },
}));
vi.mock("@/lib/delivery-failure.server", () => ({
  reportDeliveryFailure: async () => void h.log.push("equipe avisada da falha de envio"),
}));
vi.mock("@/lib/audit/formal-change-handoff.server", () => ({
  auditFormalChangeTurn: async (_: unknown, p: Row & { push: { kind: string } }) => {
    // o módulo real só grava quando há pedido formal; aqui o filtro é o mesmo
    if (!(p.reply as Row | null)?.formalChange) return;
    h.log.push(`rastro: ${p.barred ? "barrado" : "transferido"}, push ${p.push.kind}`);
    h.records.push(["rastro", p]);
  },
}));
vi.mock("@/lib/guest-ai-incidents/pending-reply.server", () => ({
  recordReplyPending: record("resposta pendente"),
  closePendingReply: record("baixa da pendência"),
}));
vi.mock("@/lib/guest-ai-incidents/detector.server", async (original) => ({
  ...(await original<object>()),
  rereadAfterReplyFailure: record("releitura"),
}));
vi.mock("@/lib/guest-ai-incidents/problem-transfer.server", () => ({
  recordProblemTransfer: record("problema transferido"),
}));
vi.mock("@/lib/credential-resume.server", () => ({
  recordCredentialPending: record("credencial pendente"),
  recordCredentialDelivered: record("credencial entregue"),
  readCredentialResume: async () => (h.since ? { since: h.since, types: ["access"] } : null),
}));

import { Route } from "@/routes/api/public/guide-chat";
import { runAirbnbAiTurn } from "@/lib/channex-messages.server";
import { runGuideResumeTurn } from "@/lib/guide-turn.server";
import { __resetPublicRateForTests } from "@/lib/public-rate-limit.server";

/* ─────────── banco em memória: uma conversa e as mensagens dela ─────────── */

const T0 = Date.parse("2026-12-20T12:00:00Z");
const at = (n: number) => new Date(T0 + n * 1000).toISOString();
let conv: Row = {};
let messages: Row[] = [];
const other: Record<string, Row[]> = {
  properties: [{ id: "p1", owner_id: "o1", name: "Casa", published: true, slug: "casa" }],
  guide_access_logs: [{ guest_name: "Hóspede", checkin_date: "2026-12-19" }],
};

function table(name: string) {
  const tests: Array<(r: Row) => boolean> = [];
  let patch: Row | null = null;
  let inserted: Row | null = null;
  let barrierRead = false;
  let error: unknown = null;
  let ran = false;
  let out: Row[] = [];
  const run = () => {
    if (ran) return;
    ran = true;
    if (inserted) return void (out = error ? [] : [inserted]);
    if (barrierRead && ++h.barrierReads === h.failBarrierRead)
      return void (error = { message: "leitura" });
    const rows =
      name === "property_chat_conversations"
        ? [conv]
        : name === "property_chat_messages"
          ? messages
          : (other[name] ?? []);
    out = rows.filter((r) => tests.every((t) => t(r)));
    if (barrierRead && h.barrierReads === 1) h.afterFirstCheck();
    if (!patch) return;
    if ("handoff_reason" in patch && h.failQueueWrite) {
      h.log.push("fila: falhou");
      out = [];
      error = { message: "gravação" };
      return;
    }
    for (const r of out) Object.assign(r, JSON.parse(JSON.stringify(patch)));
    if (!out.length) return;
    if ("handoff_reason" in patch) {
      h.log.push(`fila: ${patch.handoff_reason} (${patch.handoff_urgency})`);
      h.onAlert();
    } else if ("last_message_at" in patch) h.log.push("hora da conversa");
  };
  const q: Row = {};
  for (const k of ["order", "limit"]) q[k] = () => q;
  let columns = "";
  q.select = (c: string) => ((columns = c), q);
  const where = (t: (r: Row) => boolean) => (tests.push(t), q);
  const same = (r: Row, c: string, v: unknown) => !(c in r) || r[c] === v;
  q.eq = (c: string, v: unknown) => where((r) => same(r, c, v));
  q.is = (c: string, v: unknown) => where((r) => (r[c] ?? null) === v);
  q.neq = (c: string, v: unknown) => where((r) => r[c] !== v);
  q.in = (c: string, v: unknown[]) => where((r) => v.includes(r[c]));
  q.gt = (c: string, v: string) => where((r) => String(r[c]) > v);
  q.gte = (c: string, v: string) => (
    (barrierRead = name === "property_chat_messages"),
    where((r) => String(r[c]) >= v)
  );
  q.update = (p: Row) => ((patch = p), q);
  q.insert = (r: Row) => {
    if (r.event_type === "guest_ai.reply_not_sent") {
      if (h.failEvents) throw new Error("auditoria fora");
      h.notSent.push(r);
    }
    inserted = {
      id: `m${messages.length}`,
      created_at: at(messages.length),
      is_internal_note: false,
      ...r,
    };
    if (r.sender_type === "ai" && h.failInsert) {
      h.log.push("gravação da resposta falhou");
      error = { message: "gravação" };
      return q;
    }
    if (name === "property_chat_messages") messages.push(inserted);
    if (r.sender_type === "ai")
      h.log.push(
        r.delivery_status === "failed"
          ? "resposta marcada como não enviada"
          : `resposta: ${r.content}`,
      );
    return q;
  };
  const one = async () => (
    columns.startsWith("status, handoff_at") && h.beforeAlert(),
    run(),
    { data: out.length ? { ...out.at(-1) } : null, error }
  );
  q.single = one;
  q.maybeSingle = one;
  q.then = (ok: (v: unknown) => unknown) => {
    run();
    return Promise.resolve({ data: error ? null : out, error }).then(ok);
  };
  return q;
}
h.db = { from: table, rpc: async () => ({ data: null, error: null }) };

const add = (sender_type: string, extra: Row = {}) =>
  void messages.push({
    id: `m${messages.length}`,
    role: sender_type === "guest" ? "user" : "assistant",
    sender_type,
    content: "texto",
    is_internal_note: false,
    created_at: at(messages.length),
    ...extra,
  });

/* ─────────── os dois canais ─────────── */

interface Outcome {
  /** Efeitos em ordem, a partir do fim da geração. */
  log: string[];
  status: unknown;
  /** O que a requisição devolve ao guia (a tela mostra `reply`). O Airbnb não tem tela. */
  screen?: { reply: string; handoff: boolean; humanMode?: boolean };
}
type Channel = (o?: { resume?: boolean }) => Promise<Outcome>;
const outcome = (): Outcome => ({ log: [...h.log], status: conv.status });

const airbnb: Channel = async (o = {}) => {
  conv.guest_session_id = "airbnb:t1";
  add("guest", { content: "Pergunta" });
  const trigger = messages[0]!;
  if (o.resume) add("ai");
  await runAirbnbAiTurn(
    h.db,
    {
      convId: "c1",
      threadId: "t1",
      guestName: "Hóspede",
      guestContent: "Pergunta",
      propertyId: "p1",
      ownerId: "o1",
      propertyName: "Casa",
      guestMessageId: trigger.id as string,
      guestCreatedAt: trigger.created_at as string,
      notifiedUserIds: h.notified,
      ...(o.resume ? { credentialResumeOf: "origem" } : {}),
    },
    { longTurn: true },
  ).catch(() => h.log.push("turno interrompido"));
  return outcome();
};

let session = 0;
const guide: Channel = async (o = {}) => {
  if (o.resume) {
    conv.guest_session_id = "sessao-do-guia";
    add("guest", { content: "Pergunta" });
    add("ai");
    await runGuideResumeTurn(h.db, {
      conversationId: "c1",
      messageId: "m0",
      credentialResumeOf: "origem",
    });
    return outcome();
  }
  const handlers = (
    Route as unknown as {
      options: { server: { handlers: Record<string, (a: unknown) => Promise<Response>> } };
    }
  ).options.server.handlers;
  const sessionId = `sessao-de-teste-${++session}`;
  conv.guest_session_id = sessionId;
  const res = await handlers.POST!({
    request: new Request("https://x/api/public/guide-chat", {
      method: "POST",
      // um endereço por chamada: o limite por minuto da rota não é assunto daqui
      headers: { "Content-Type": "application/json", "cf-connecting-ip": `10.0.0.${session}` },
      body: JSON.stringify({ slug: "casa", sessionId, message: "Pergunta" }),
    }),
  });
  if (res.status === 500) return (h.log.push("turno interrompido"), outcome());
  expect(res.status).toBe(200);
  const { reply, handoff, humanMode } = (await res.json()) as NonNullable<Outcome["screen"]>;
  return { ...outcome(), screen: { reply, handoff, ...(humanMode ? { humanMode } : {}) } };
};

const reset = () => {
  __resetPublicRateForTests();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  messages = [];
  conv = {
    id: "c1",
    property_id: "p1",
    guest_name: "Hóspede",
    updated_at: "2999-01-01T00:00:00Z",
    status: "ai",
    ai_paused: false,
    paused_until: null,
    assigned_to: null,
    handoff_at: null,
    handoff_reason: null,
    handoff_urgency: null,
    reservation_id: "r1", // reserva ligada: o Airbnb não espera por ela (T1)
  };
  Object.assign(h, {
    log: [],
    generations: 0,
    records: [],
    ai: null,
    during: () => {},
    onAlert: () => {},
    beforeAlert: () => {},
    afterFirstCheck: () => {},
    barrierReads: 0,
    failBarrierRead: 0,
    failQueueWrite: false,
    failInsert: false,
    failSend: false,
    failPush: false,
    failAlert: false,
    failRecord: "",
    notified: [],
    pushes: [],
    since: null,
    notSent: [],
    failEvents: false,
    beforeRetry: null,
  });
};
beforeEach(reset);

/* ─────────── a matriz ─────────── */

const REPLY = { reply: "Oi!", handoff: false };
const HANDOFF = {
  reply: "Oi!",
  handoff: true,
  handoffReason: "Chuveiro frio",
  handoffUrgency: "high",
};
const SILENT_HANDOFF = { ...HANDOFF, reply: "" };
const FORMAL = { formalChange: { kinds: ["dates"], origins: ["modelo"], turnId: null } };
const PENDING = {
  pendingReply: { turnId: "s1", pending: { handoffAt: "h", reason: "r", messageIds: ["m0"] } },
};
const PROBLEM = { problemTransfer: { turnId: null, relatedCaseId: null } };
const CREDENTIAL = {
  credentialPending: { requested: ["access"], present: [], turnId: null, partial: false },
};
const DELIVERED = { credentialsDelivered: ["access"] };
const UNKNOWN = "Não foi possível confirmar quem está atendendo — responder ao hóspede.";

const UNSAVED =
  "A resposta da IA não pôde ser gravada e a última mensagem do hóspede segue sem resposta.";

const QUEUE = ["fila: Chuveiro frio (high)", "push: ana+beto (high)"];
const QUEUE_UNKNOWN = [`fila: ${UNKNOWN} (normal)`, "push: ana+beto (normal)"];
const SENT = ["resposta: Oi!", "hora da conversa"];
const HUMAN_SCREEN = { reply: "", handoff: true, humanMode: true };

const teamWrites = () => add("human");
const guestWrites = () => add("guest");
const assign = () => void Object.assign(conv, { status: "assigned", assigned_to: "ana" });

interface Expected {
  log: string[];
  status?: string;
}
interface Scenario {
  name: string;
  /** Diferença conhecida entre os canais (letra do desenho). Sem ela, os efeitos têm de ser iguais. */
  differs?: string;
  given: () => void;
  airbnb: Expected;
  guia: Expected & { screen?: Outcome["screen"] };
}
/** Os dois canais fazem o mesmo. */
const both = (log: string[], status: string, screen: Outcome["screen"]) => ({
  airbnb: { log, status },
  guia: { log, status, screen },
});
const withAi =
  (ai: Row | null, more: () => void = () => {}) =>
  () => ((h.ai = ai), more());

const matrix: Scenario[] = [
  {
    name: "1. resposta simples",
    given: withAi(REPLY),
    ...both(SENT, "ai", { reply: "Oi!", handoff: false }),
  },
  {
    name: "2. resposta com encaminhamento: a equipe é avisada antes de o texto sair",
    given: withAi(HANDOFF),
    ...both([...QUEUE, ...SENT], "needs_human", { reply: "Oi!", handoff: true }),
  },
  {
    name: "3. só encaminhamento",
    given: withAi(SILENT_HANDOFF),
    ...both(QUEUE, "needs_human", { reply: "", handoff: true }),
  },
  {
    name: "4a. sem IA",
    given: withAi(null),
    ...both(["fila: sem IA (null)", "push: ana+beto (null)"], "needs_human", {
      reply: "",
      handoff: true,
    }),
  },
  {
    name: "4b. a IA decidiu calar",
    given: withAi({ reply: "", handoff: false }),
    ...both([], "ai", { reply: "", handoff: false }),
  },
  {
    name: "5. a IA falhou: a pergunta fica registrada como sem resposta",
    given: withAi({ ...SILENT_HANDOFF, replyFailed: true }),
    ...both([...QUEUE, "resposta pendente", "releitura"], "needs_human", {
      reply: "",
      handoff: true,
    }),
  },
  {
    name: "6. a equipe fala durante a geração",
    given: withAi(HANDOFF, () => (h.during = teamWrites)),
    ...both([], "ai", HUMAN_SCREEN),
  },
  {
    name: "7. a equipe assume durante a geração",
    given: withAi(HANDOFF, () => (h.during = assign)),
    ...both([], "assigned", HUMAN_SCREEN),
  },
  {
    name: "8. conversa já assumida, sem fala recente da pessoa",
    differs: "R1: no Airbnb a IA não responde; no guia responde",
    given: withAi(REPLY, assign),
    airbnb: { log: [], status: "assigned" },
    guia: { log: SENT, status: "assigned", screen: { reply: "Oi!", handoff: false } },
  },
  {
    name: "9. pedir a equipe em conversa já assumida",
    differs: "R3 (e R1): o guia responde e devolve a conversa à fila; o Airbnb não toca nela",
    given: withAi(HANDOFF, assign),
    airbnb: { log: [], status: "assigned" },
    guia: {
      log: [...QUEUE, ...SENT],
      status: "needs_human",
      screen: { reply: "Oi!", handoff: true },
    },
  },
  {
    name: "9b. a pessoa assume entre a primeira conferência e o aviso",
    differs: "R3: o Airbnb preserva quem assumiu e cala; o guia devolve à fila e responde",
    given: withAi(HANDOFF, () => (h.beforeAlert = assign)),
    airbnb: { log: ["push: ana+beto (high)"], status: "assigned" },
    guia: {
      log: [...QUEUE, ...SENT],
      status: "needs_human",
      screen: { reply: "Oi!", handoff: true },
    },
  },
  {
    name: "10a. o hóspede escreve durante a geração, sem encaminhamento",
    given: withAi(REPLY, () => (h.during = guestWrites)),
    ...both([], "ai", { reply: "", handoff: false }),
  },
  {
    name: "10b. o hóspede escreve durante a geração, e a resposta superada pedia a equipe",
    differs: "R2: o Airbnb avisa a equipe mesmo assim; no guia o turno novo decide",
    given: withAi({ ...HANDOFF, ...PROBLEM, ...CREDENTIAL }, () => (h.during = guestWrites)),
    airbnb: { log: QUEUE, status: "needs_human" },
    guia: { log: [], status: "ai", screen: { reply: "", handoff: false } },
  },
  {
    name: "10c. idem, com a IA em falha: a pendência acompanha o aviso",
    differs: "R2",
    given: withAi({ ...SILENT_HANDOFF, replyFailed: true }, () => (h.during = guestWrites)),
    airbnb: { log: [...QUEUE, "resposta pendente"], status: "needs_human" },
    guia: { log: [], status: "ai", screen: { reply: "", handoff: false } },
  },
  {
    name: "11a. outro turno já respondeu",
    given: withAi(REPLY, () => (h.during = () => add("ai"))),
    ...both([], "ai", { reply: "", handoff: false }),
  },
  {
    name: "11b. outro turno já respondeu, e esta resposta pedia a equipe",
    differs: "R2",
    given: withAi(HANDOFF, () => (h.during = () => add("ai"))),
    airbnb: { log: QUEUE, status: "needs_human" },
    guia: { log: [], status: "ai", screen: { reply: "", handoff: false } },
  },
  {
    name: "12. estado ilegível na primeira conferência: não responde e chama a equipe, sem outros registros",
    given: withAi(
      { ...HANDOFF, ...PROBLEM, ...CREDENTIAL, replyFailed: true },
      () => (h.failBarrierRead = 1),
    ),
    ...both(QUEUE_UNKNOWN, "needs_human", { reply: "", handoff: true }),
  },
  {
    name: "13a. estado ilegível só na última conferência: a resposta não sai e a equipe é chamada",
    given: withAi(REPLY, () => (h.failBarrierRead = 2)),
    ...both(QUEUE_UNKNOWN, "needs_human", { reply: "", handoff: true }),
  },
  {
    name: "13b. idem, com a equipe já avisada neste turno: nenhum segundo aviso",
    given: withAi(HANDOFF, () => (h.failBarrierRead = 2)),
    ...both(QUEUE, "needs_human", { reply: "", handoff: true }),
  },
  {
    name: "14a. a equipe fala entre o aviso e o envio",
    given: withAi(HANDOFF, () => (h.onAlert = teamWrites)),
    ...both(QUEUE, "needs_human", HUMAN_SCREEN),
  },
  {
    name: "14b. o hóspede escreve entre o aviso e o envio",
    given: withAi(HANDOFF, () => (h.onAlert = guestWrites)),
    ...both(QUEUE, "needs_human", { reply: "", handoff: true }),
  },
  {
    name: "14c. a equipe fala entre as duas conferências, sem encaminhamento: silêncio, sem aviso",
    given: withAi(REPLY, () => (h.afterFirstCheck = teamWrites)),
    ...both([], "ai", HUMAN_SCREEN),
  },
  {
    name: "14d. idem, com o hóspede: o turno novo responde",
    given: withAi(REPLY, () => (h.afterFirstCheck = guestWrites)),
    ...both([], "ai", { reply: "", handoff: false }),
  },
  {
    name: "15. a resposta não é entregue: a equipe fica sabendo e nada conta como respondido",
    differs: "T5: o Airbnb registra a mensagem como não enviada; o guia mostra o erro na tela",
    given: withAi({ ...REPLY, ...PENDING, ...DELIVERED }, () => (h.failSend = h.failInsert = true)),
    airbnb: {
      log: ["equipe avisada da falha de envio", "gravação da resposta falhou", "hora da conversa"],
      status: "ai",
    },
    guia: {
      log: [
        "gravação da resposta falhou",
        `fila: ${UNSAVED} (normal)`,
        "push: ana+beto (normal)",
        "turno interrompido",
      ],
      status: "needs_human",
    },
  },
  {
    name: "15b. idem, com a equipe já avisada neste turno: nenhum segundo aviso",
    differs: "T5",
    given: withAi(HANDOFF, () => (h.failSend = h.failInsert = true)),
    airbnb: {
      log: [
        ...QUEUE,
        "equipe avisada da falha de envio",
        "gravação da resposta falhou",
        "hora da conversa",
      ],
      status: "needs_human",
    },
    guia: {
      log: [...QUEUE, "gravação da resposta falhou", "turno interrompido"],
      status: "needs_human",
    },
  },
  {
    name: "16a. credencial que faltava, com o resto da resposta",
    given: withAi({ ...HANDOFF, ...CREDENTIAL }),
    ...both([...QUEUE, "credencial pendente", ...SENT], "needs_human", {
      reply: "Oi!",
      handoff: true,
    }),
  },
  {
    name: "16b. credencial entregue",
    differs: "T5: o Airbnb atualiza a hora da conversa dentro do próprio envio",
    given: withAi({ ...REPLY, ...DELIVERED }),
    airbnb: { log: [...SENT, "credencial entregue"], status: "ai" },
    guia: {
      log: ["resposta: Oi!", "credencial entregue", "hora da conversa"],
      status: "ai",
      screen: { reply: "Oi!", handoff: false },
    },
  },
  {
    name: "17. problema transferido, na ordem com os demais registros",
    given: withAi({ ...SILENT_HANDOFF, ...FORMAL, ...PROBLEM, ...CREDENTIAL, replyFailed: true }),
    ...both(
      [
        ...QUEUE,
        "rastro: transferido, push sent",
        "resposta pendente",
        "releitura",
        "problema transferido",
        "credencial pendente",
      ],
      "needs_human",
      { reply: "", handoff: true },
    ),
  },
  {
    name: "18. pedido formal barrado pela equipe também deixa rastro",
    given: withAi({ ...HANDOFF, ...FORMAL }, () => (h.during = teamWrites)),
    ...both(["rastro: barrado, push not_attempted"], "ai", HUMAN_SCREEN),
  },
  {
    name: "19a. a baixa da pendência só acontece depois de a resposta sair",
    given: withAi({ ...REPLY, ...PENDING }),
    ...both([...SENT, "baixa da pendência"], "ai", { reply: "Oi!", handoff: false }),
  },
  {
    name: "19b. com encaminhamento no mesmo turno, não há baixa",
    given: withAi({ ...HANDOFF, ...PENDING }),
    ...both([...QUEUE, ...SENT], "needs_human", { reply: "Oi!", handoff: true }),
  },
  {
    name: "21a. o push falha: a falha fica no rastro e a resposta segue",
    given: withAi({ ...HANDOFF, ...FORMAL }, () => (h.failPush = true)),
    ...both([...QUEUE, "rastro: transferido, push threw", ...SENT], "needs_human", {
      reply: "Oi!",
      handoff: true,
    }),
  },
  {
    name: "21b. a fila não é gravada: o push sai assim mesmo e a resposta segue",
    given: withAi({ ...HANDOFF, ...PROBLEM }, () => (h.failQueueWrite = true)),
    ...both(["fila: falhou", "push: ana+beto (high)", "problema transferido", ...SENT], "ai", {
      reply: "Oi!",
      handoff: true,
    }),
  },
  {
    name: "22. quem já recebeu o push na chegada não recebe de novo",
    given: withAi(SILENT_HANDOFF, () => (h.notified = ["ana"])),
    ...both(["fila: Chuveiro frio (high)", "push: beto (high)"], "needs_human", {
      reply: "",
      handoff: true,
    }),
  },
];

describe("matriz de paridade: fechamento do turno no Airbnb e no guia", () => {
  it.each(matrix.map((s) => [`${s.name}${s.differs ? ` [${s.differs}]` : ""}`, s] as const))(
    "%s",
    async (_name, s) => {
      s.given();
      const got = await airbnb();
      expect({ canal: "airbnb", ...got }).toEqual({ canal: "airbnb", ...s.airbnb });
    },
  );
  it.each(matrix.map((s) => [`${s.name}`, s] as const))("guia · %s", async (_name, s) => {
    s.given();
    const got = await guide();
    expect({ canal: "guia", ...got }).toEqual({ canal: "guia", ...s.guia });
  });
  it("só difere quem está marcado", () => {
    for (const s of matrix) {
      const same =
        JSON.stringify(s.airbnb) === JSON.stringify({ log: s.guia.log, status: s.guia.status });
      expect([s.name, same]).toEqual([s.name, !s.differs]);
    }
  });
});

/* M8: em toda a matriz, só estes cenários registram resposta escrita que não saiu, sempre um registro por turno. */
const NOT_SENT: Record<string, { airbnb?: string; guia?: string }> = {
  "6.": { airbnb: "team", guia: "team" },
  "7.": { airbnb: "team", guia: "team" },
  "8.": { airbnb: "team" }, // R1: o guia responde
  "9.": { airbnb: "team" },
  "9b.": { airbnb: "team" }, // R3
  "10a.": { airbnb: "newer_guest_message", guia: "newer_guest_message" },
  "10b.": { airbnb: "newer_guest_message", guia: "newer_guest_message" },
  "11a.": { airbnb: "already_answered", guia: "already_answered" },
  "11b.": { airbnb: "already_answered", guia: "already_answered" },
  "12.": { airbnb: "unknown_state", guia: "unknown_state" },
  "13a.": { airbnb: "unknown_state", guia: "unknown_state" },
  "13b.": { airbnb: "unknown_state", guia: "unknown_state" },
  "14a.": { airbnb: "team", guia: "team" },
  "14b.": { airbnb: "newer_guest_message", guia: "newer_guest_message" },
  "14c.": { airbnb: "team", guia: "team" },
  "14d.": { airbnb: "newer_guest_message", guia: "newer_guest_message" },
  "15.": { airbnb: "failed", guia: "failed" },
  "15b.": { airbnb: "failed", guia: "failed" },
  "18.": { airbnb: "team", guia: "team" },
};
describe("M8: motivo de a resposta escrita não ter saído", () => {
  it.each(matrix.map((s) => [s.name, s] as const))("%s", async (name, s) => {
    const expected = NOT_SENT[name.split(" ")[0]!] ?? {};
    for (const [canal, run, channel] of [
      ["airbnb", airbnb, "airbnb"],
      ["guia", guide, "guide_chat"],
    ] as const) {
      reset();
      s.given();
      await run();
      const reason = expected[canal];
      expect({ canal, rows: h.notSent.map((r) => (r.metadata as Row).reason) }).toEqual({
        canal,
        rows: reason ? [reason] : [],
      });
      if (!reason) continue;
      expect(h.notSent[0]).toMatchObject({
        channel,
        tenant_id: "o1",
        property_id: "p1",
        conversation_id: "c1",
        entity_type: "property_chat_message",
        entity_id: "m0",
        metadata: {
          version: expect.stringMatching(/^[0-9a-f]{12}$/),
          build: "dev",
          contract_version: 1,
        },
      });
      // nem o texto da resposta, nem o da pergunta, nem o nome
      expect(JSON.stringify(h.notSent[0])).not.toMatch(/Oi!|Pergunta|Hóspede|Chuveiro/);
    }
  });
  it.each([
    ["a equipe fala", "team", teamWrites],
    ["o hóspede escreve", "newer_guest_message", guestWrites],
    [
      "o estado fica ilegível",
      "unknown_state",
      (): void => void (h.failBarrierRead = h.barrierReads + 1),
    ],
  ] as const)(
    "Airbnb, entre duas tentativas de envio: %s",
    async (_name, reason, change): Promise<void> => {
      Object.assign(h, { ai: REPLY, beforeRetry: change });
      expect((await airbnb()).log).toEqual(reason === "unknown_state" ? QUEUE_UNKNOWN : []);
      expect(h.notSent.map((r) => (r.metadata as Row).reason)).toEqual([reason]);
    },
  );
  it("o registro falha: o turno termina igual", async () => {
    Object.assign(h, { ai: HANDOFF, onAlert: teamWrites, failEvents: true });
    expect(await airbnb()).toEqual({ log: QUEUE, status: "needs_human" });
  });
});

describe.each([
  ["airbnb", airbnb, null],
  ["guide_chat", guide, "2026-12-19"],
] as const)("conteúdo dos efeitos: %s", (channel, run, checkinDate) => {
  const origin = { channel, tenantId: "o1", propertyId: "p1", conversationId: "c1" };

  it("20. retomada: a fala da IA já conhecida não barra; uma posterior barra", async () => {
    h.ai = REPLY;
    h.since = at(1);
    const ok = await run({ resume: true });
    // T5: na retomada do guia o hóspede pode estar com a tela fechada, e o celular dele é avisado
    expect(ok.log).toEqual(
      channel === "airbnb" ? SENT : ["resposta: Oi!", "push ao hóspede", "hora da conversa"],
    );
    messages = [];
    h.during = () => add("ai");
    expect((await run({ resume: true })).log).toEqual([]);
    expect(h.generations).toBe(2);
  });

  it("23. um registro que lança interrompe o turno antes da resposta", async () => {
    h.ai = { ...HANDOFF, ...PROBLEM };
    h.failRecord = "problema transferido";
    expect((await run()).log).toEqual([...QUEUE, "problema transferido", "turno interrompido"]);
  });

  it("push: texto, motivo e data (T6: só o guia conhece a data de entrada)", async () => {
    h.ai = HANDOFF;
    await run();
    expect(h.pushes).toEqual([
      {
        userIds: ["ana", "beto"],
        conversationId: "c1",
        propertyName: "Casa",
        guestName: "Hóspede",
        guestMessage: "Pergunta",
        checkinDate,
        reason: "Chuveiro frio",
        urgency: "high",
      },
    ]);
  });

  it("registros do encaminhamento: origem, mensagem e o que foi gravado na fila", async () => {
    h.ai = { ...SILENT_HANDOFF, ...FORMAL, ...PROBLEM, ...CREDENTIAL, replyFailed: true };
    await run();
    const by = Object.fromEntries(h.records);
    const plan = { persistence: "gravado", urgency: "high", reason: "Chuveiro frio" };
    expect(by["rastro"]).toMatchObject({
      ...origin,
      messageId: "m0",
      barred: false,
      reply: h.ai,
      plan,
      push: { kind: "sent", sent: 1, failed: 0 },
    });
    expect(by["resposta pendente"]).toEqual({
      ...origin,
      messageId: "m0",
      plan: expect.objectContaining(plan),
    });
    expect(by["problema transferido"]).toEqual({
      ...origin,
      messageId: "m0",
      transfer: PROBLEM.problemTransfer,
      persistence: "gravado",
    });
    expect(by["credencial pendente"]).toEqual({
      ...origin,
      messageId: "m0",
      pending: CREDENTIAL.credentialPending,
      persistence: "gravado",
    });
  });

  it("registros da entrega: tipos da credencial, e a baixa com o que a IA leu", async () => {
    h.ai = { ...REPLY, ...DELIVERED, ...PENDING };
    await run();
    const by = Object.fromEntries(h.records);
    expect(by["credencial entregue"]).toEqual({ ...origin, messageId: "m0", types: ["access"] });
    expect(by["baixa da pendência"]).toMatchObject({
      ...origin,
      ...PENDING.pendingReply,
      trigger: { id: "m0", created_at: at(0) },
    });
  });

  it("a origem do turno vence o que vier no registro da pendência", async () => {
    const pendingReply = { ...PENDING.pendingReply, conversationId: "outra", channel: "outro" };
    h.ai = { ...REPLY, pendingReply };
    await run();
    expect(Object.fromEntries(h.records)["baixa da pendência"]).toMatchObject(origin);
  });
});

describe("o próprio aviso à equipe falha (banco fora)", () => {
  it("Airbnb, estado ilegível na última conferência: nada sai, o turno termina igual e o motivo fica no log", async () => {
    Object.assign(h, { ai: REPLY, failBarrierRead: 2, failAlert: true });
    expect(await airbnb()).toEqual({ log: [], status: "ai" });
    expect(console.error).toHaveBeenCalledWith(
      expect.any(String),
      "c1",
      UNKNOWN,
      expect.any(Error),
    );
  });
  it("guia, resposta não gravada: a tela mostra o erro previsto, nada é baixado e o motivo fica no log", async () => {
    Object.assign(h, {
      ai: { ...REPLY, ...PENDING, ...DELIVERED },
      failInsert: true,
      failAlert: true,
    });
    expect(await guide()).toEqual({
      log: ["gravação da resposta falhou", "turno interrompido"],
      status: "ai",
    });
    expect(console.error).toHaveBeenCalledWith(
      expect.any(String),
      "c1",
      UNSAVED,
      expect.any(Error),
    );
    // é o erro da gravação que sobe, não o do aviso
    expect(console.error).toHaveBeenCalledWith(
      "[guide-chat:POST] falha inesperada",
      "guide_delivery_failed",
    );
  });
});
