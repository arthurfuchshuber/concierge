/**
 * M7.5.17 · etapa C — a pergunta que ficou sem resposta por falha da IA sai da fila quando é respondida (oráculo C1 a
 * C12). Banco falso em memória com chave única; mutantes em tools/m7517c-mutantes.mjs.
 */
import { describe, expect, it } from "vitest";
import {
  closePendingReply,
  loadPendingReply,
  recordReplyPending,
  type PendingReply,
} from "@/lib/guest-ai-incidents/pending-reply.server";
import { contingencyReason } from "@/lib/guest-ai/contingency";
import { applyHandoffAlert, OPEN_PROBLEM_SEPARATOR } from "@/lib/handoff-alert";
import { recordProblemTransfer } from "@/lib/guest-ai-incidents/problem-transfer.server";
import { requestGuestAiReply } from "@/lib/guest-ai/slot.server";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import { runTurnChain, type ChainDeps } from "@/lib/guest-ai/turn-chain";
import { generateGuestAiTurn, type TurnGenerateDeps } from "@/lib/guest-ai/turn/generate.server";
import type { ProviderRequest } from "@/lib/guest-ai/llm/providers/types";
import { llmMessageText } from "@/lib/guest-ai/llm/contracts";
import { fakeProvider, okJson } from "@/lib/guest-ai/__tests__/helpers/turn-provider";
import type { HistoryRow } from "@/lib/guest-ai/history";
import {
  CONV,
  ctx,
  currentRef,
  harness,
  history,
  turn,
  v6,
} from "@/lib/guest-ai/__tests__/helpers/b23-chain";
import { memoryDb as db, type Fail, type Row, type Tables } from "./helpers/memory-db";

const CONTINGENCY_REASON = contingencyReason("review");
// motivo gravado antes da M7.5.42b: ainda existe em conversas na fila e a baixa precisa reconhecê-lo
const COMMERCIAL_CONTINGENCY_REASON = "Consulta comercial ou de datas sem resposta da IA (falha: não terminou a tempo): responder pela equipe.";

const EVENTS = "ai_system_events";
const CONVS = "property_chat_conversations";
const MSGS = "property_chat_messages";
const T0 = Date.parse("2026-12-24T20:00:00Z");
const MIN = 60_000;

const conv = (over: Row = {}): Row => ({
  id: "c1",
  property_id: "p1",
  reservation_id: "r1",
  status: "ai",
  assigned_to: null,
  handoff_at: null,
  handoff_reason: null,
  handoff_urgency: null,
  resolved_at: null,
  properties: { owner_id: "t1" },
  ...over,
});
const at = (min: number) => new Date(T0 + min * MIN).toISOString();
const msg = (id: string, min: number, over: Row = {}): Row => ({
  id,
  conversation_id: "c1",
  role: "user",
  sender_type: "guest",
  is_internal_note: false,
  content: `texto de ${id}`,
  created_at: at(min),
  ...over,
});
const base = (over: Tables = {}): Tables => ({
  [CONVS]: [conv(), conv({ id: "c2" })],
  [MSGS]: [msg("m1", 0), msg("m2", 60)],
  guest_ai_turns: [],
  guest_ai_incidents: [],
  guest_ai_human_decisions: [],
  [EVENTS]: [],
  ...over,
});
const c1 = (t: Tables) => t[CONVS]![0]!;

/** O que o canal faz quando a IA falha: grava o chamado de sempre e registra a pergunta sem resposta. */
async function fail(t: Tables, messageId: string, min: number, reason = CONTINGENCY_REASON) {
  const plan = await applyHandoffAlert(db(t), {
    conversationId: "c1",
    reason,
    urgency: "normal",
    now: () => T0 + min * MIN,
  });
  return recordReplyPending(db(t), {
    channel: "airbnb",
    tenantId: "t1",
    propertyId: "p1",
    conversationId: "c1",
    messageId,
    plan,
  });
}
const handoff = (t: Tables, reason: string, min: number, urgency = "normal") =>
  applyHandoffAlert(db(t), {
    conversationId: "c1",
    reason,
    urgency,
    now: () => T0 + min * MIN,
  });
const load = (t: Tables, f: Fail = {}) => loadPendingReply(db(t, f), "c1");
const close = (t: Tables, pending: PendingReply, f: Fail = {}, over: Row = {}) =>
  closePendingReply(db(t, f), {
    pending,
    turnId: "s1",
    channel: "airbnb",
    tenantId: "t1",
    propertyId: "p1",
    conversationId: "c1",
    trigger: { id: "m2", created_at: at(60) },
    ...over,
  } as never);
const queued = async (over: Tables = {}) => {
  const t = base(over);
  expect(await fail(t, "m1", 1)).toBe(true);
  return { t, pending: (await load(t))! };
};

describe("o que conta como pergunta sem resposta", () => {
  it("a falha que pôs a conversa na fila é o item; o evento leva só ids", async () => {
    const { t, pending } = await queued();
    expect(pending).toEqual({ handoffAt: at(1), reason: CONTINGENCY_REASON, messageIds: ["m1"] });
    expect(t[EVENTS]![0]).toMatchObject({
      event_type: "guest_ai.reply_pending",
      metadata: {
        origin_message_id: "m1",
        handoff_at: at(1),
        entered_queue: true,
        contract_version: 1,
      },
    });
    expect(JSON.stringify(t[EVENTS])).not.toContain("texto de");
  });
  it("M7.5.42b: o motivo neutro e os gravados antes dele entram na fila e a baixa os encerra; motivo de outro assunto não", async () => {
    const legacy = ["Dúvida do hóspede sem resposta da IA (falha técnica): responder pela equipe.", COMMERCIAL_CONTINGENCY_REASON];
    for (const reason of [contingencyReason("technical"), contingencyReason("cost"), ...legacy]) {
      const t = base({});
      expect(await fail(t, "m1", 1, reason), reason).toBe(true);
      const pending = (await load(t))!;
      expect(pending, reason).not.toBeNull();
      expect(await close(t, pending), reason).toBe(true);
      expect(c1(t)["status"]).toBe("ai");
    }
    // pendência aberta indevida: motivo de outro assunto não vira "pergunta sem resposta"
    const t2 = base({});
    expect(await fail(t2, "m1", 1, "Chuveiro queimado")).toBe(false);
    expect(await load(t2)).toBeNull();
    // sem fundamento para encerrar: neutro misturado com outro problema aberto não é só contingência
    const t3 = base({});
    expect(await fail(t3, "m1", 1, `${contingencyReason("technical")} | Chuveiro queimado`)).toBe(false);
  });
  it("falhas seguidas somam mensagens, também quando o chamado é renovado", async () => {
    const { t } = await queued();
    expect(await fail(t, "m2", 10)).toBe(true);
    expect((await load(t))?.messageIds).toEqual(["m1", "m2"]);
    expect(await fail(t, "m3", 90, COMMERCIAL_CONTINGENCY_REASON)).toBe(true);
    expect(await load(t)).toMatchObject({ handoffAt: at(90), messageIds: ["m1", "m2", "m3"] });
  });
  it("C4: um pedido da IA no meio quebra a corrente, mesmo com outra falha depois, e o motivo dele fica", async () => {
    const { t } = await queued();
    await handoff(t, "Chuveiro queimado", 10);
    expect(await load(t)).toBeNull();
    await handoff(t, "Chuveiro queimado", 60);
    expect(await fail(t, "m2", 100)).toBe(false);
    expect(c1(t)["handoff_reason"]).toBe(`${CONTINGENCY_REASON}${OPEN_PROBLEM_SEPARATOR}Chuveiro queimado`);
    expect(await load(t)).toBeNull();
  });
  it("C4: o pedido somado ao motivo da falha também quebra, e continua no chamado", async () => {
    const { t } = await queued();
    await handoff(t, "Chuveiro queimado", 10);
    expect(await fail(t, "m2", 50)).toBe(false);
    expect(c1(t)["handoff_reason"]).toBe(`${CONTINGENCY_REASON}${OPEN_PROBLEM_SEPARATOR}Chuveiro queimado`);
    expect(await load(t)).toBeNull();
  });
  it("falha dentro de um chamado que já existia não vira item", async () => {
    const t = base();
    await handoff(t, "Chuveiro queimado", 0);
    expect(await fail(t, "m1", 40)).toBe(false);
    expect(await load(t)).toBeNull();
  });
  it("chamado com o mesmo motivo sem o evento que o abriu não vira item", async () => {
    const t = base();
    await handoff(t, CONTINGENCY_REASON, 0);
    expect(await fail(t, "m1", 5)).toBe(false);
    expect([t[EVENTS], await load(t)]).toEqual([[], null]);
  });
  it("saiu da fila e voltou: vale só a fila atual", async () => {
    const { t } = await queued();
    Object.assign(c1(t), { status: "ai", handoff_reason: null, handoff_urgency: null });
    expect(await fail(t, "m2", 5)).toBe(true);
    expect((await load(t))?.messageIds).toEqual(["m2"]);
  });
  it("sem gravação confirmada, sem mensagem ou sem conta, nada é registrado", async () => {
    const plan = {
      push: true,
      handoffAt: at(0),
      reason: CONTINGENCY_REASON,
      urgency: "normal",
      sameOpenHandoff: false,
      sameProblem: false,
      persistence: "gravado",
      previous: { status: "ai", handoff_at: null, handoff_urgency: null, handoff_reason: null },
    };
    const go = (over: Row, planOver: Row = {}) => {
      const t = base();
      return recordReplyPending(db(t), {
        channel: "airbnb",
        tenantId: "t1",
        propertyId: "p1",
        conversationId: "c1",
        messageId: "m1",
        plan: { ...plan, ...planOver },
        ...over,
      } as never);
    };
    expect(await go({})).toBe(true);
    expect(await go({ messageId: null })).toBe(false);
    expect(await go({ tenantId: null })).toBe(false);
    expect(await go({}, { persistence: "nao_confirmado" })).toBe(false);
    expect(await go({}, { previous: undefined })).toBe(false);
    expect(await go({}, { reason: "Chuveiro queimado" })).toBe(false);
  });
  it("C5, C6, C10: ocorrência, decisão, problema, responsável ou urgência alta deixam com a equipe", async () => {
    const incident = {
      id: "i1",
      status: "open",
      property_id: "p1",
      conversation_id: "c2",
      reservation_id: "r1",
      summary: "x",
      opened_at: at(0),
    };
    expect(await load((await queued()).t)).not.toBeNull();
    const withRow = async (table: string, row: Row) => {
      const { t } = await queued();
      t[table]!.push(row);
      return load(t);
    };
    expect(await withRow("guest_ai_incidents", incident)).toBeNull();
    const decision = {
      id: "d1",
      kind: "operational_concession",
      status: "pending",
      conversation_id: "c2",
      created_at: at(0),
    };
    expect(await withRow("guest_ai_human_decisions", decision)).toBeNull();
    const assumed = {
      ...decision,
      status: "decided",
      decided_option_id: "assume",
      decided_at: at(0),
    };
    expect(await withRow("guest_ai_human_decisions", assumed)).toBeNull();

    const p = await queued();
    await recordProblemTransfer(db(p.t), {
      transfer: { turnId: "s1", relatedCaseId: null },
      channel: "airbnb",
      tenantId: "t1",
      propertyId: "p1",
      conversationId: "c1",
      messageId: "m2",
      persistence: "gravado",
    } as never);
    expect(await load(p.t)).toBeNull();

    for (const over of [
      { assigned_to: "u1" },
      { status: "assigned" },
      { status: "ai" },
      { handoff_urgency: "high" },
      { handoff_at: null },
    ]) {
      const { t } = await queued();
      Object.assign(c1(t), over);
      expect(await load(t), JSON.stringify(over)).toBeNull();
    }
  });
  it("C9: qualquer leitura com falha deixa com a equipe", async () => {
    const { t } = await queued();
    for (const table of [CONVS, EVENTS, "guest_ai_incidents", "guest_ai_human_decisions"])
      expect(await load(t, { read: [table] }), table).toBeNull();
  });
});

describe("a baixa depois da entrega", () => {
  it("C1: sai da fila e registra só ids; repetir não faz nada", async () => {
    const { t, pending } = await queued();
    expect(await close(t, pending)).toBe(true);
    expect(c1(t)).toMatchObject({ status: "ai", handoff_reason: null, handoff_urgency: null });
    expect(t[EVENTS]!.at(-1)).toMatchObject({
      event_type: "guest_ai.pending_reply_closed",
      correlation_id: "s1",
      metadata: { answered_message_ids: ["m1"], trigger_message_id: "m2", contract_version: 1 },
    });
    expect(await close(t, pending)).toBe(false);
    expect(t[EVENTS]).toHaveLength(2);
  });
  it("C8: a equipe assume durante a geração ou no instante da gravação", async () => {
    const { t, pending } = await queued();
    c1(t)["assigned_to"] = "u1";
    expect(await close(t, pending)).toBe(false);
    expect(c1(t)["status"]).toBe("needs_human");
    // assume entre a última leitura e a gravação
    for (const over of [
      { assigned_to: "u1" },
      { status: "assigned" },
      { handoff_at: at(50) },
      { handoff_reason: "Chuveiro queimado" },
      { handoff_urgency: "high" },
    ]) {
      const race = await queued();
      const real = db(race.t) as unknown as { from: (x: string) => { update: (p: Row) => Row } };
      const racing = {
        from: (x: string) => {
          const q = real.from(x);
          const update = q.update;
          q.update = (p: Row) => (Object.assign(c1(race.t), over), update(p));
          return q;
        },
      };
      const done = await closePendingReply(racing as never, {
        pending: race.pending,
        turnId: "s1",
        channel: "airbnb",
        tenantId: "t1",
        propertyId: "p1",
        conversationId: "c1",
        trigger: { id: "m2", created_at: at(60) },
      });
      expect([done, race.t[EVENTS]!.length], JSON.stringify(over)).toEqual([false, 1]);
      expect(c1(race.t)["status"]).not.toBe("ai");
    }
  });
  it("C12: mensagem nova do hóspede, também no mesmo instante, deixa na fila", async () => {
    for (const min of [60, 61]) {
      const { t, pending } = await queued();
      t[MSGS]!.push(msg("m3", min));
      expect(await close(t, pending)).toBe(false);
      expect(c1(t)["status"]).toBe("needs_human");
    }
    const { t, pending } = await queued();
    t[MSGS]!.push(msg("a1", 61, { role: "assistant", sender_type: "ai" }));
    expect(await close(t, pending)).toBe(true);
  });
  it("a equipe escreve depois da barreira: fica na fila; automática, da IA ou nota interna não impedem", async () => {
    for (const [sender_type, note, leaves] of [
      ["human", false, false],
      ["host", false, false],
      ["human", true, true],
      ["system", false, true],
      ["programmed", false, true],
      ["ai", false, true],
    ] as const) {
      const { t, pending } = await queued();
      t[MSGS]!.push(msg("x1", 61, { role: "assistant", sender_type, is_internal_note: note }));
      expect(await close(t, pending), `${sender_type} ${note}`).toBe(leaves);
      expect(c1(t)["status"]).toBe(leaves ? "ai" : "needs_human");
    }
  });
  it("a fila mudou desde a leitura: não é a que a IA julgou", async () => {
    const more = await queued();
    await fail(more.t, "m2", 10);
    expect(await close(more.t, more.pending)).toBe(false);
    const { t, pending } = await queued();
    expect(await close(t, { ...pending, handoffAt: at(2) })).toBe(false);
    expect(await close(t, { ...pending, reason: COMMERCIAL_CONTINGENCY_REASON })).toBe(false);
    expect(await close(t, pending, {}, { trigger: { id: null, created_at: null } })).toBe(false);
    expect(await close(t, pending, {}, { tenantId: null })).toBe(false);
    expect(await close(t, pending, { read: [MSGS] })).toBe(false);
    expect(c1(t)["status"]).toBe("needs_human");
  });
});

describe("o turno", () => {
  const PENDING: PendingReply = {
    handoffAt: "2026-11-03T09:20:00Z",
    reason: CONTINGENCY_REASON,
    messageIds: ["g2"],
  };
  const guest = (id: string): Partial<HistoryRow> => ({
    id,
    role: "user",
    sender_type: "guest",
    content: `pergunta ${id}`,
  });
  // h1 equipe, h2 e h3 sem resposta, h4 atual
  const team: Partial<HistoryRow> = { id: "a0", content: "Olá!" };
  const rows = [team, guest("g1"), guest("g2")];
  const own = {
    id: CONV,
    status: "needs_human",
    assigned_to: null,
    handoff_reason: CONTINGENCY_REASON,
    handoff_urgency: "normal",
    handoff_at: "2026-11-03T09:20:00Z",
    resolved_at: null,
    ai_paused: false,
    paused_until: null,
  };
  const run = async (
    decision: Row,
    over: Partial<ChainDeps> = {},
    ownership: Row = {},
    previous: Array<Partial<HistoryRow>> = rows,
  ) => {
    const status = String({ ...own, ...ownership }.status);
    const active = status !== "ai";
    const h = harness(v6({ ...(active ? { caseRelation: "independent" } : {}), ...decision }), {
      now: () => Date.parse("2026-11-03T12:00:00Z"),
      loadHistory: async () => history("Qual é o horário do check-in?", previous),
      loadContext: async () =>
        active
          ? ctx(
              {
                openCases: [
                  {
                    id: CONV,
                    source: "conversation",
                    topic: "pergunta sem resposta",
                    status: "needs_human",
                  },
                ],
              } as never,
              [{ caseId: CONV, status: "needs_human", handoffReason: null, handoffAt: null }],
            )
          : ctx(),
      loadConversationOwnership: async () => ({ ...own, ...ownership }) as never,
      loadPendingReply: async () => PENDING,
      ...over,
    });
    const r = await runTurnChain(
      { turn: turn({ conversationStatus: status as never }), traceId: "c-1" },
      h.deps,
    );
    return {
      kind: r.kind,
      answered: r.kind === "reply" ? (r.pendingReplyAnswered ?? null) : null,
      prompt: JSON.stringify(h.calls.prompts[0]),
      code: r.kind === "refused" ? r.code : null,
    };
  };
  const both = [currentRef(1), currentRef(2)];

  it("C1, C2, C3: só conta quando a IA declara atendidas TODAS as que ficaram sem resposta", async () => {
    const all = await run({ answeredPending: both });
    expect(all).toMatchObject({ kind: "reply", answered: PENDING });
    expect(all.prompt).toContain(`falha nossa: ${both.join(", ")}.`);
    expect((await run({ answeredPending: [] })).answered).toBeNull();
    expect((await run({ answeredPending: [both[1]] })).answered).toBeNull();
    // ids que não são da lista não completam
    expect((await run({ answeredPending: [both[1], currentRef(0)] })).answered).toBeNull();
  });
  it("chave ausente ou malformada: a resposta sai, nada é dado como atendido", async () => {
    for (const d of [{}, { answeredPending: "todas" }, { answeredPending: [1, 2] }])
      expect(await run(d)).toMatchObject({ kind: "reply", answered: null });
  });
  it("C11: sem item, a instrução é a mesma byte a byte e a chave segue desconhecida", async () => {
    const without = { loadPendingReply: undefined } as Partial<ChainDeps>;
    const plain = await run({}, without);
    expect((await run({}, { loadPendingReply: async () => null })).prompt === plain.prompt).toBe(
      true,
    );
    expect(plain.prompt).not.toContain("answeredPending");
    expect((await run({ answeredPending: both }, without)).kind).toBe("refused");
    const throws = async () => {
      throw new Error("x");
    };
    expect((await run({}, { loadPendingReply: throws })).prompt === plain.prompt).toBe(true);
  });
  it("fora da fila, com responsável ou pausada, nem consulta", async () => {
    let reads = 0;
    const loadPendingReplySpy = async () => (reads++, PENDING);
    for (const o of [
      { status: "ai", handoff_reason: null },
      { status: "assigned", assigned_to: "u1" },
      { ai_paused: true },
    ])
      expect(
        (await run({}, { loadPendingReply: loadPendingReplySpy }, o)).prompt ?? "",
      ).not.toContain("answeredPending");
    expect(reads).toBe(0);
  });
  it("mensagem fora do histórico lido: não dá para julgar", async () => {
    const r = await run({}, {}, {}, [team, guest("g1")]);
    expect(r).toMatchObject({ kind: "reply", answered: null });
    expect(r.prompt).not.toContain("answeredPending");
  });
  it("a sequência inclui a que chegou depois da falha e para na fala que não é do hóspede", async () => {
    const r = await run({}, {}, {}, [guest("g0"), team, guest("g2"), guest("g3")]);
    expect(r.prompt).toContain(`falha nossa: ${currentRef(2)}, ${currentRef(3)}.`);
  });
  it("a seção vale em todas as fases e só com ids", () => {
    for (const phase of ["inquiry", "pre_stay", "in_stay"] as const) {
      const plain = buildSystemPrompt("airbnb", undefined, { phase });
      const on = buildSystemPrompt("airbnb", undefined, {
        phase,
        pendingReplyRefs: ["hist:guest:h2"],
      });
      expect(on.startsWith(plain)).toBe(true);
      expect(on.slice(plain.length)).toContain("hist:guest:h2");
      expect(buildSystemPrompt("airbnb", undefined, { phase, pendingReplyRefs: [] })).toBe(plain);
    }
  });
});

/**
 * A geração de PRODUÇÃO não entrega à cadeia a posse da conversa (só a lê para o cartão). Aqui a montagem é a real; só o
 * transporte do modelo e as leituras são falsos.
 */
describe("o turno como a produção monta", () => {
  const PENDING: PendingReply = {
    handoffAt: "2026-11-03T09:20:00Z",
    reason: CONTINGENCY_REASON,
    messageIds: ["g1"],
  };
  const rows: Array<Partial<HistoryRow>> = [
    { id: "a0", content: "Olá!" },
    { id: "g1", role: "user", sender_type: "guest", content: "pergunta g1" },
  ];
  const produce = async (
    status: string,
    decision: Row,
    load: () => Promise<PendingReply | null> = async () => PENDING,
  ) => {
    let reads = 0;
    const open = status !== "ai";
    const provider = fakeProvider(
      okJson(v6({ ...(open ? { caseRelation: "independent" } : {}), ...decision })),
    );
    const prompts: string[] = [];
    const complete = provider.complete.bind(provider);
    provider.complete = (req: ProviderRequest, signal: AbortSignal) => {
      prompts.push(req.messages.map((m) => llmMessageText(m.content)).join("\n"));
      return complete(req, signal);
    };
    const r = await generateGuestAiTurn(
      { surface: "guide_chat", conversationId: CONV, messageId: "m1", expectedOwnerId: "t1" },
      {
        db: {
          from: () => {
            throw new Error("sem banco");
          },
        },
        store: {
          claim: async () => ({
            kind: "claimed",
            suggestionId: "s1",
            attempt: 1,
            reclaimed: false,
          }),
          state: async () => ({ state: "generating", attempt: 1 }),
          store: async () => ({ kind: "stored" }),
        },
        env: {},
        validateTurnScope: async () => turn({ conversationStatus: status }),
        loadOwnership: async () => ({ status: "unavailable" }),
        checkNewerGuestMessage: async () => "none",
        provider,
        log: () => {},
        ops: async () => undefined,
        opsNoAdvance: async () => undefined,
        ports: () => ({
          loadContext: async () =>
            open
              ? ctx(
                  {
                    openCases: [{ id: CONV, source: "conversation_status", topic: null, status }],
                  } as never,
                  [{ caseId: CONV, status, handoffReason: null, handoffAt: null }] as never,
                )
              : ctx(),
          loadHistory: async () => history("Qual é o horário do check-in?", rows),
          loadDossiers: async () => null,
          loadStayAuthorizationSource: async () => {
            throw new Error("sem_fonte");
          },
          loadSenderIdentitySource: async () => {
            throw new Error("sem_fonte");
          },
          loadPendingReply: async () => (reads++, load()),
        }),
      } as unknown as TurnGenerateDeps,
    );
    return {
      reads,
      asked: prompts.join("\n").includes("answeredPending"),
      state: (r as { state?: string }).state,
      answered:
        (r as { result?: { pendingReplyAnswered?: PendingReply | null } }).result
          ?.pendingReplyAnswered ?? null,
    };
  };
  it("na fila da equipe: a IA recebe a pergunta pendente e a baixa chega ao resultado", async () => {
    expect(await produce("needs_human", { answeredPending: [currentRef(1)] })).toEqual({
      reads: 1,
      asked: true,
      state: "available",
      answered: PENDING,
    });
    expect(await produce("needs_human", { answeredPending: [] })).toMatchObject({
      asked: true,
      answered: null,
    });
  });
  it("chamado que não é só pergunta sem resposta, ou leitura que falha: o turno segue como sempre", async () => {
    const nothing = async () => null;
    const broken = async () => {
      throw new Error("x");
    };
    for (const load of [nothing, broken])
      expect(await produce("needs_human", {}, load)).toMatchObject({
        asked: false,
        state: "available",
        answered: null,
      });
  });
  it("fora da fila ou com responsável, nem consulta", async () => {
    for (const status of ["ai", "assigned"])
      expect(await produce(status, {})).toMatchObject({ reads: 0, asked: false, answered: null });
  });
});

describe("o que o turno entrega ao canal", () => {
  const PENDING = { handoffAt: at(1), reason: CONTINGENCY_REASON, messageIds: ["m1"] };
  const ask = (
    state: string,
    result: Row,
    burst = ["Qual a senha do Wi-Fi?"],
    surface = "airbnb",
  ) =>
    requestGuestAiReply(
      { surface, conversationId: "c1", messageId: "m2", expectedOwnerId: "t1" } as never,
      {
        env: { GUEST_AI_AUTONOMOUS: "on" },
        validate: async () => ({ propertyId: "p1", reservationId: "r1" }),
        humanActive: async () => false,
        detectIncident: async () => undefined,
        loadBurst: async () => burst,
        generate: async () => ({
          status: "stored",
          suggestionId: "s1",
          state,
          code: null,
          result: {
            text: "A senha fica no quadro da sala.",
            handoffNeeded: false,
            handoffUrgency: null,
            internalQuestion: null,
            formalChangeRequests: [],
            pendingReplyAnswered: PENDING,
            ...result,
          },
        }),
      } as never,
    );
  it("resposta sem encaminhamento leva a baixa; com encaminhamento, não", async () => {
    expect(await ask("available", {})).toMatchObject({
      handoff: false,
      pendingReply: { turnId: "s1", pending: PENDING },
    });
    expect(await ask("available", { pendingReplyAnswered: null })).not.toHaveProperty(
      "pendingReply",
    );
    const moved = await ask("available", {
      handoffNeeded: true,
      handoffUrgency: "normal",
      internalQuestion: "Chuveiro",
    });
    expect(moved).toMatchObject({ handoff: true });
    expect(moved).not.toHaveProperty("pendingReply");
    expect(moved).not.toHaveProperty("replyFailed");
  });
  it("falha com pergunta de verdade é marcada; só cortesia, não", async () => {
    expect(await ask("generation_failed", { text: null })).toMatchObject({
      handoff: true,
      handoffReason: contingencyReason("technical"),
      handoffUrgency: "normal",
      replyFailed: true,
    });
    expect(await ask("generation_failed", { text: null }, ["ok"])).not.toHaveProperty(
      "replyFailed",
    );
  });
});
