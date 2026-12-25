/**
 * M7.5.24 · etapa 4 — devolver a conversa à IA não devolve o problema aberto. Banco falso em memória com chave única em
 * `ai_system_events`, como a tabela real; mutantes em tools/m7524e4-mutantes.mjs.
 */
import { describe, expect, it } from "vitest";
import { concludeCase, listOpenCases } from "@/lib/guest-ai-incidents/closure.server";
import {
  PROBLEM_CASES_READ,
  loadProblemCases,
  problemIdOf,
  recordProblemTransfer,
} from "@/lib/guest-ai-incidents/problem-transfer.server";
import { buildGuestContext } from "@/lib/guest-ai/context/builder.server";
import { requestGuestAiReply } from "@/lib/guest-ai/slot.server";
import { IDS, makeDb } from "@/lib/guest-ai/__tests__/helpers/fixtures";

type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;
type Fail = { read?: string[]; insert?: string[] };
const EVENTS = "ai_system_events";
const MSGS = "property_chat_messages";
const CONVS = "property_chat_conversations";

function db(tables: Tables, fail: Fail = {}) {
  return {
    from(t: string) {
      const all = (tables[t] ??= []);
      const filters: Array<(r: Row) => boolean> = [];
      let sort: ((a: Row, b: Row) => number) | null = null;
      let patch: Row | null = null;
      let max = Infinity;
      const run = () => {
        if (fail.read?.includes(t)) return { data: null, error: { message: "x" } };
        const hit = all.filter((r) => filters.every((f) => f(r)));
        if (sort) hit.sort(sort);
        const out = hit.slice(0, max);
        if (patch) for (const r of out) Object.assign(r, patch);
        return { data: out, error: null };
      };
      const q = {
        select: () => q,
        order: (c: string, o?: { ascending?: boolean }) => {
          const dir = o?.ascending === false ? -1 : 1;
          sort = (a, b) => dir * String(a[c]).localeCompare(String(b[c]));
          return q;
        },
        limit: (n: number) => ((max = n), q),
        update: (p: Row) => ((patch = p), q),
        insert: async (row: Row) => {
          if (fail.insert?.includes(t)) return { error: { message: "x" } };
          if (row["id"] && all.some((r) => r["id"] === row["id"]))
            return { error: { code: "23505", message: "duplicada" } };
          // cada gravação um segundo depois da anterior
          const at = new Date(Date.parse("2026-12-24T20:00:05Z") + all.length * 1000);
          all.push({ created_at: at.toISOString(), ...row });
          return { error: null };
        },
        eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), q),
        in: (c: string, v: unknown[]) => (filters.push((r) => v.includes(r[c])), q),
        lte: (c: string, v: unknown) => (filters.push((r) => String(r[c]) <= String(v)), q),
        or: (s: string) => {
          const parts = s.split(",").map((x) => x.split(".eq."));
          filters.push((r) => parts.some(([c, v]) => r[c!] === v));
          return q;
        },
        maybeSingle: async () => {
          const r = run();
          return { ...r, data: r.data?.[0] ?? null };
        },
        then: (ok: (v: unknown) => unknown) => Promise.resolve(run()).then(ok),
      };
      return q;
    },
  } as never;
}

const msg = (id: string, hhmmss: string, over: Row = {}): Row => ({
  id,
  conversation_id: "c1",
  role: "user",
  sender_type: "guest",
  is_internal_note: false,
  content: `texto de ${id}`,
  created_at: `2026-12-24T${hhmmss}Z`,
  ...over,
});
const base = (over: Tables = {}): Tables => ({
  [CONVS]: [
    // a conversa JÁ voltou para a IA e o motivo foi apagado: é o cenário da etapa
    {
      id: "c1",
      property_id: "p1",
      reservation_id: "r1",
      status: "ai",
      handoff_reason: null,
      resolved_at: null,
      properties: { owner_id: "t1" },
    },
    {
      id: "c2",
      property_id: "p1",
      reservation_id: "r1",
      status: "ai",
      handoff_reason: null,
      resolved_at: null,
      properties: { owner_id: "t1" },
    },
  ],
  [MSGS]: [
    msg("m0", "19:00:00"),
    msg("a0", "19:01:00", { role: "assistant", sender_type: "ai" }),
    msg("m1", "19:59:50"),
    msg("m2", "20:00:00"),
  ],
  guest_ai_turns: [{ id: "s1", internal_question: "Chuveiro queimado, sem água quente." }],
  guest_ai_incidents: [],
  guest_ai_human_decisions: [],
  [EVENTS]: [],
  ...over,
});
const record = (t: Tables, over: Row = {}, fail: Fail = {}) =>
  recordProblemTransfer(db(t, fail), {
    transfer: { turnId: "s1", relatedCaseId: null },
    channel: "airbnb",
    tenantId: "t1",
    propertyId: "p1",
    conversationId: "c1",
    messageId: "m2",
    persistence: "gravado",
    ...over,
  } as never);
const load = (t: Tables, fail: Fail = {}) => loadProblemCases(db(t, fail), ["c1", "c2"]);
const P = problemIdOf("m2");
const incident = (over: Row = {}): Row => ({
  id: "i1",
  conversation_id: "c1",
  reservation_id: "r1",
  property_id: "p1",
  status: "open",
  severity: "normal",
  summary: "Chuveiro queimado",
  opened_message_id: "m2",
  opened_at: "2026-12-24T20:00:06Z",
  ...over,
});

describe("registro no ato da transferência", () => {
  it("guarda só ids: nenhum texto do hóspede nem o resumo da equipe", async () => {
    const t = base();
    expect(await record(t)).toBe(true);
    const e = t[EVENTS]![0]!;
    expect(e).toMatchObject({
      id: P,
      entity_id: P,
      entity_type: "guest_ai_problem",
      event_type: "guest_ai.problem_transferred",
      actor_type: "AI_AGENT",
      tenant_id: "t1",
      property_id: "p1",
      conversation_id: "c1",
      correlation_id: "s1",
      description: null,
      reason: null,
    });
    // a limpeza diária da trilha só apaga leituras SERVER_CALL
    expect(e["event_category"]).toBe("CONVERSATION");
    expect(e["metadata"]).toEqual({
      origin_message_id: "m2",
      related_case_id: null,
      contract_version: 1,
    });
    expect(JSON.stringify(e)).not.toMatch(/Chuveiro|texto de/);
  });
  it("reprocessar o turno não cria segundo item, e o id tem formato de uuid", async () => {
    const t = base();
    expect([await record(t), await record(t)]).toEqual([true, true]);
    expect(t[EVENTS]).toHaveLength(1);
    expect(P).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(problemIdOf("m1")).not.toBe(P);
  });
  it("falha de gravação: não diz que registrou e nada muda", async () => {
    const t = base();
    expect(await record(t, {}, { insert: [EVENTS] })).toBe(false);
    expect((await load(t)).cases).toEqual([]);
  });
  it("sem problema declarado, sem transferência comprovada ou sem mensagem: não registra", async () => {
    const t = base();
    for (const over of [
      { transfer: null },
      { persistence: "gravacao_falhou" },
      { persistence: "nao_confirmado" },
      { persistence: undefined },
      { messageId: null },
      { tenantId: null },
    ])
      expect(await record(t, over), JSON.stringify(over)).toBe(false);
    expect(t[EVENTS]).toEqual([]);
    expect(await record(t, { persistence: "assumido_sem_gravar" })).toBe(true);
  });
});

describe("leitura: o problema segue com a equipe depois da devolução", () => {
  it("traz o resumo lido na origem e protege a rajada que o relatou", async () => {
    const t = base();
    await record(t);
    const r = await load(t);
    expect(r).toMatchObject({
      available: true,
      cases: [{ id: P, topic: "Chuveiro queimado, sem água quente." }],
    });
    expect(r.cases[0]!.originMessageIds.sort()).toEqual(["m1", "m2"]);
  });
  it("o turno expirou (14 dias): vale o que o hóspede escreveu; sem a mensagem, o assunto genérico", async () => {
    const t = base({ guest_ai_turns: [] });
    await record(t);
    expect((await load(t)).cases[0]!.topic).toBe("texto de m2");
    t[MSGS] = [];
    expect((await load(t)).cases[0]!.topic).toContain("problema relatado pelo hóspede");
  });
  it("termina quando a equipe encerra a conversa depois dele; encerramento anterior não conta", async () => {
    const t = base();
    await record(t);
    const conv = t[CONVS]![0]!;
    conv["resolved_at"] = "2026-12-24T19:30:00Z";
    expect((await load(t)).cases).toHaveLength(1);
    conv["resolved_at"] = "2026-12-24T21:00:00Z";
    expect(await load(t)).toMatchObject({ cases: [], available: true });
  });
  it("ocorrência do mesmo relato representa o problema: aberta fica provada; concluída, ele termina junto", async () => {
    const t = base({ guest_ai_incidents: [incident()] });
    await record(t);
    const open = await load(t);
    expect([open.cases, [...open.provenIncidentIds]]).toEqual([[], ["i1"]]);
    t["guest_ai_incidents"]![0]!["status"] = "resolved";
    const gone = await load(t);
    expect([gone.cases, [...gone.provenIncidentIds]]).toEqual([[], []]);
  });
  it("dois problemas na rajada: a ocorrência da primeira mensagem não apaga o que veio na segunda", async () => {
    for (const status of ["open", "resolved"]) {
      const t = base({ guest_ai_incidents: [incident({ opened_message_id: "m1", status })] });
      await record(t);
      const r = await load(t);
      expect([r.cases.length, r.provenIncidentIds.size], status).toEqual([1, 0]);
    }
    // os dois transferidos em turnos diferentes: a ocorrência representa só o dela
    const both = base({ guest_ai_incidents: [incident({ opened_message_id: "m1" })] });
    await record(both, { messageId: "m1" });
    await record(both);
    expect((await load(both)).cases.map((c) => c.id)).toEqual([P]);
  });
  it("relato ligado pela IA a um item: o estado desse item decide; se ele não existe, o problema segue listado", async () => {
    // m1 = relato anterior (20:00:05), m2 = o novo (20:00:06), ligado pela IA a `relatedCaseId`
    const linked = async (over: Tables, relatedCaseId: string, extra: Row[] = []) => {
      const t = base(over);
      await record(t, { messageId: "m1", transfer: { turnId: null, relatedCaseId: null } });
      await record(t, { transfer: { turnId: "s1", relatedCaseId } });
      t[EVENTS]!.push(...extra);
      const r = await load(t);
      return [r.cases.some((c) => c.id === P), [...r.provenIncidentIds]];
    };
    const BEFORE = "2026-12-24T20:00:05.500Z";
    const AFTER = "2026-12-24T20:30:00Z";
    const inc = (status: string, resolved_at: string | null = null) => ({
      guest_ai_incidents: [incident({ opened_message_id: "m0", status, resolved_at })],
    });
    const dec = (status: string, over: Row = {}) => ({
      guest_ai_human_decisions: [
        {
          id: "d1",
          trigger_message_id: "m0",
          kind: "general_decision",
          status,
          conversation_id: "c2",
          ...over,
        },
      ],
    });
    const concluded = (entity_id: string, created_at: string): Row => ({
      id: "x1",
      event_type: "guest_ai.case_concluded",
      entity_id,
      created_at,
    });
    const gone = [false, []];
    const listed = [true, []];
    expect(await linked(inc("open"), "i1")).toEqual([false, ["i1"]]);
    expect(await linked(inc("resolved", AFTER), "i1")).toEqual(gone);
    expect(await linked(inc("resolved", BEFORE), "i1")).toEqual(listed);

    expect(await linked(dec("pending"), "d1")).toEqual(gone);
    expect(await linked(dec("decided", { decided_at: AFTER }), "d1")).toEqual(gone);
    expect(await linked(dec("decided", { decided_at: BEFORE }), "d1")).toEqual(listed);
    // ninguém decidiu: a decisão caiu e não encerra o problema
    expect(await linked(dec("cancelled"), "d1")).toEqual(listed);
    // assumida por uma pessoa: termina com "Concluir Chamado" ou com o encerramento da conversa dela
    const assumed = dec("decided", {
      decided_option_id: "assume",
      decided_at: "2026-12-24T19:00:00Z",
    });
    expect(await linked(assumed, "d1")).toEqual(gone);
    expect(await linked(assumed, "d1", [concluded("d1", AFTER)])).toEqual(gone);
    expect(await linked(assumed, "d1", [concluded("d1", BEFORE)])).toEqual(listed);
    const closedAt = (resolved_at: string) =>
      base()[CONVS]!.map((c) => (c["id"] === "c2" ? { ...c, resolved_at } : c));
    expect(await linked({ ...assumed, [CONVS]: closedAt(BEFORE) }, "d1")).toEqual(listed);
    expect(await linked({ ...assumed, [CONVS]: closedAt("2026-12-24T18:00:00Z") }, "d1")).toEqual(
      gone,
    );

    const previous = problemIdOf("m1");
    expect(await linked({}, previous)).toEqual(gone);
    expect(await linked({}, previous, [concluded(previous, AFTER)])).toEqual(gone);
    expect(await linked({}, previous, [concluded(previous, BEFORE)])).toEqual(listed);
    expect(await linked({}, "nao-existe")).toEqual(listed);
  });
  it("no limite da leitura, não diz que a lista está completa", async () => {
    const t = base();
    await record(t);
    const one = t[EVENTS]![0]!;
    for (let i = 1; i < 199; i++) t[EVENTS]!.push({ ...one, id: `e${i}` });
    expect((await load(t)).available).toBe(true);
    t[EVENTS]!.push({ ...one, id: "e199" });
    expect((await load(t)).available).toBe(false);
  });
  it("decisão da mesma mensagem vale no lugar dele, menos a de horário ou de hóspede, que é outro assunto", async () => {
    for (const [kind, status, n] of [
      ["operational_concession", "pending", 0],
      ["fact_confirmation", "decided", 0],
      ["operational_concession", "cancelled", 1],
      ["late_checkout", "pending", 1],
      ["early_checkin", "pending", 1],
      ["guest_substitution", "decided", 1],
    ] as const) {
      const t = base({
        guest_ai_human_decisions: [{ id: "d1", trigger_message_id: "m2", kind, status }],
      });
      await record(t);
      expect((await load(t)).cases, `${kind} ${status}`).toHaveLength(n);
    }
  });
  it("falha de leitura: avisa, e o que foi lido segue com a equipe", async () => {
    const t = base({ guest_ai_incidents: [incident()] });
    await record(t);
    expect((await load(t, { read: [EVENTS] })).available).toBe(false);
    for (const table of [
      CONVS,
      MSGS,
      "guest_ai_incidents",
      "guest_ai_human_decisions",
      "guest_ai_turns",
    ])
      expect((await load(t, { read: [table] })).available, table).toBe(false);
    const linked = base();
    await record(linked, { transfer: { turnId: "s1", relatedCaseId: "i1" } });
    expect((await load(linked, { read: ["guest_ai_incidents"] })).cases).toHaveLength(1);
    expect((await load(linked, { read: ["guest_ai_human_decisions"] })).cases).toHaveLength(1);
  });
});

describe("concluir o problema (M7.5.17)", () => {
  const act = (t: Tables, fail: Fail = {}) =>
    concludeCase(
      { conversationId: "c2", kind: "problem", id: P, userId: "u1" },
      { db: db(t, fail) },
    );
  it("lista e conclui, também pelo outro canal da mesma reserva; o segundo clique não regrava", async () => {
    const t = base();
    await record(t);
    expect(await listOpenCases(db(t), "c1", true)).toMatchObject([{ kind: "problem", id: P }]);
    expect([await act(t), await act(t)]).toEqual(["concluded", "already"]);
    expect(t[EVENTS]).toHaveLength(2);
    expect(await listOpenCases(db(t), "c1", true)).toEqual([]);
    expect((await load(t)).cases).toEqual([]);
  });
  it("sem conseguir ler ou gravar, não diz que concluiu nem que a lista está completa", async () => {
    const t = base();
    await record(t);
    expect(await act(t, { insert: [EVENTS] })).toBe("failed");
    expect(await act(t, { read: ["guest_ai_incidents"] })).toBe("failed");
    expect(await listOpenCases(db(t, { read: ["guest_ai_turns"] }), "c1", true)).toBeNull();
    expect((await load(t)).cases).toHaveLength(1);
  });
});

describe("leitura desligada até existir a tela", () => {
  const event = {
    id: P,
    event_type: "guest_ai.problem_transferred",
    conversation_id: IDS.conv1,
    correlation_id: null,
    created_at: "2026-11-11T11:00:00Z",
    metadata: { origin_message_id: IDS.msg1 },
  };
  const cases = async (readProblemCases?: boolean) => {
    const fake = makeDb({ [EVENTS]: [event] } as never);
    const ctx = await buildGuestContext(
      { surface: "guide_chat", conversationId: IDS.conv1, messageId: IDS.msg1 },
      {
        db: fake,
        now: () => new Date("2026-11-11T12:00:00Z"),
        ...(readProblemCases === undefined ? {} : { readProblemCases }),
      } as never,
    );
    return {
      open: ctx.openCases.filter((c) => c.source === "problem"),
      reads: fake.touched(EVENTS),
    };
  };
  it("por padrão nada é lido nem mostrado; ligada, a IA recebe o assunto como da equipe", async () => {
    expect(PROBLEM_CASES_READ).toBe(false);
    expect(await cases()).toEqual({ open: [], reads: 0 });
    expect((await cases(true)).open).toMatchObject([
      { id: P, teamOwned: true, ackUsed: false, originMessageIds: [IDS.msg1] },
    ]);
    const t = base();
    await record(t);
    expect(await listOpenCases(db(t), "c1")).toEqual([]);
  });
});

describe("o turno entrega o problema ao canal só quando transfere", () => {
  const ask = (state: string, result: Row) =>
    requestGuestAiReply(
      { surface: "guide_chat", conversationId: "c1", messageId: "m2", expectedOwnerId: "t1" },
      {
        env: { GUEST_AI_AUTONOMOUS: "on" },
        validate: async () => ({ propertyId: "p1" }),
        humanActive: async () => false,
        detectIncident: async () => undefined,
        loadBurst: async () => ["Olá"],
        generate: async () => ({
          status: "stored",
          suggestionId: "s1",
          state,
          code: null,
          result: {
            text: "Já avisei a equipe.",
            handoffNeeded: true,
            handoffUrgency: "normal",
            internalQuestion: "Chuveiro",
            formalChangeRequests: [],
            problemTransfer: { relatedCaseId: null },
            ...result,
          },
        }),
      } as never,
    );
  it("com transferência leva o turno; sem transferência ou na contingência, nada", async () => {
    expect(await ask("available", {})).toMatchObject({
      handoff: true,
      problemTransfer: { turnId: "s1", relatedCaseId: null },
    });
    expect(await ask("no_suggestion", { text: null })).toMatchObject({
      handoff: true,
      problemTransfer: { turnId: "s1" },
    });
    expect(await ask("available", { handoffNeeded: false })).not.toHaveProperty("problemTransfer");
    expect(await ask("generation_failed", { text: null })).not.toHaveProperty("problemTransfer");
  });
});
