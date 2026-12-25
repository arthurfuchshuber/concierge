/** M7.5.17 · etapa A — "Concluir Chamado". Banco falso em memória que aplica os filtros de verdade; mutantes em tools/m7517-mutantes.mjs. */
import { describe, expect, it } from "vitest";
import { recordSystemEvent, type SystemEventInput } from "@/lib/audit/events.server";
import { concludeCase, listOpenCases } from "@/lib/guest-ai-incidents/closure.server";
import { loadDecisionCases } from "@/lib/guest-ai-incidents/store.server";

type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;
const EVENTS = "ai_system_events";

function db(tables: Tables, fail: { read?: string[]; insert?: string[] } = {}) {
  return {
    from(t: string) {
      const all = (tables[t] ??= []);
      const filters: Array<(r: Row) => boolean> = [];
      let patch: Row | null = null;
      let max = Infinity;
      const run = () => {
        if (fail.read?.includes(t)) return { data: null, error: { message: "x" } };
        const hit = all.filter((r) => filters.every((f) => f(r))).slice(0, max);
        if (patch) for (const r of hit) Object.assign(r, patch);
        return { data: hit, error: null };
      };
      const q = {
        select: () => q,
        order: () => q,
        limit: (n: number) => ((max = n), q),
        update: (p: Row) => ((patch = p), q),
        insert: async (row: Row) => {
          if (fail.insert?.includes(t)) return { error: { message: "x" } };
          all.push(row);
          return { error: null };
        },
        eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), q),
        in: (c: string, v: unknown[]) => (filters.push((r) => v.includes(r[c])), q),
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

const incident = (over: Row = {}): Row => ({
  id: "i1",
  conversation_id: "c1",
  reservation_id: "r1",
  property_id: "p1",
  status: "open",
  severity: "normal",
  summary: "Ar-condicionado não gela",
  opened_at: "2026-12-24T20:00:00Z",
  ...over,
});
const assumed = (over: Row = {}): Row => ({
  id: "d1",
  conversation_id: "c1",
  kind: "cancellation_exception",
  status: "decided",
  decided_option_id: "assume",
  decided_at: "2026-12-24T20:00:00Z",
  created_at: "2026-12-24T19:00:00Z",
  ...over,
});
const base = (over: Tables = {}): Tables => ({
  property_chat_conversations: [
    { id: "c1", property_id: "p1", reservation_id: "r1", properties: { owner_id: "t1" } },
    { id: "c2", property_id: "p1", reservation_id: "r1", properties: { owner_id: "t1" } },
    { id: "c9", property_id: "p1", reservation_id: "r9", properties: { owner_id: "t1" } },
  ],
  guest_ai_incidents: [],
  guest_ai_human_decisions: [],
  [EVENTS]: [],
  ...over,
});
const act = (
  t: Tables,
  kind: "incident" | "decision",
  id: string,
  conversationId = "c1",
  fail = {},
) => concludeCase({ conversationId, kind, id, userId: "u1" }, { db: db(t, fail) });
const ids = async (t: Tables, c = "c1") =>
  (await listOpenCases(db(t), c))?.map((x) => x.id) ?? null;

describe("lista de chamados abertos", () => {
  it("ocorrências abertas e decisões assumidas, inclusive das conversas da mesma reserva", async () => {
    const t = base({
      guest_ai_incidents: [
        incident({ severity: "grave" }),
        incident({ id: "i2", conversation_id: "c2" }),
        incident({ id: "i3", status: "resolved" }),
        incident({ id: "i9", conversation_id: "c9", reservation_id: "r9" }),
      ],
      guest_ai_human_decisions: [
        assumed({ conversation_id: "c2" }),
        assumed({
          id: "d2",
          kind: "late_checkout",
          status: "pending",
          decided_option_id: null,
          decided_at: null,
        }),
      ],
    });
    const items = (await listOpenCases(db(t), "c1"))!;
    expect(items.map((x) => [x.kind, x.id, x.grave])).toEqual([
      ["incident", "i1", true],
      ["incident", "i2", false],
      ["decision", "d1", false],
    ]);
  });
  it("sem conseguir ler qualquer parte, não afirma que a lista está completa", async () => {
    const t = base({ guest_ai_human_decisions: [assumed()] });
    for (const read of ["guest_ai_incidents", "guest_ai_human_decisions", EVENTS])
      expect(await listOpenCases(db(t, { read: [read] }), "c1"), read).toBeNull();
  });
});

describe("concluir ocorrência", () => {
  it("fecha só ela, como ato humano, e registra quem concluiu sem o texto do assunto", async () => {
    const t = base({
      guest_ai_incidents: [incident({ severity: "grave" }), incident({ id: "i2" })],
    });
    expect(await act(t, "incident", "i1")).toBe("concluded");
    expect(t["guest_ai_incidents"]![0]).toMatchObject({ status: "resolved", resolved_by: "human" });
    expect(await ids(t)).toEqual(["i2"]);
    expect(t[EVENTS]).toHaveLength(1);
    expect(t[EVENTS]![0]).toMatchObject({
      event_type: "guest_ai.case_concluded",
      event_category: "CONVERSATION",
      entity_type: "guest_ai_incident",
      entity_id: "i1",
      user_id: "u1",
      actor_type: "USER",
      tenant_id: "t1",
    });
    expect(JSON.stringify(t[EVENTS])).not.toContain("condicionado");
  });
  it("segundo clique não regrava", async () => {
    const t = base({ guest_ai_incidents: [incident()] });
    await act(t, "incident", "i1");
    expect(await act(t, "incident", "i1")).toBe("already");
    expect(t[EVENTS]).toHaveLength(1);
  });
  it("com mais chamados do que a lista mostra, o que ficou de fora também se conclui", async () => {
    const many = Array.from({ length: 25 }, (_, i) => incident({ id: `i${i}` }));
    const t = base({ guest_ai_incidents: many });
    expect(await ids(t)).toHaveLength(20);
    expect(await act(t, "incident", "i24")).toBe("concluded");
    expect(many[24]!["status"]).toBe("resolved");
  });
  it("chamado de outra reserva não é alcançado por esta conversa", async () => {
    const t = base({
      guest_ai_incidents: [incident({ id: "i9", conversation_id: "c9", reservation_id: "r9" })],
    });
    expect(await act(t, "incident", "i9")).toBe("already");
    expect(t["guest_ai_incidents"]![0]!["status"]).toBe("open");
  });
  it("sem a trilha, a ocorrência continua concluída (o estado é da tabela dela)", async () => {
    const t = base({ guest_ai_incidents: [incident()] });
    expect(await act(t, "incident", "i1", "c1", { insert: [EVENTS] })).toBe("concluded");
  });
});

describe("concluir decisão assumida", () => {
  it("deixa de estar com a equipe, também para a IA, e em qualquer conversa da reserva", async () => {
    const t = base({ guest_ai_human_decisions: [assumed()] });
    expect(await act(t, "decision", "d1", "c2")).toBe("concluded");
    expect(await loadDecisionCases(db(t), ["c1"])).toEqual({ cases: [], available: true });
    expect(await act(t, "decision", "d1")).toBe("already");
    expect(t[EVENTS]).toHaveLength(1);
  });
  it("leva as assumidas do mesmo tipo até ela; outra posterior ou de outro tipo continua", async () => {
    const t = base({
      guest_ai_human_decisions: [
        assumed({ id: "novo", decided_at: "2026-12-24T22:00:00Z" }),
        assumed({ id: "velho", decided_at: "2026-12-24T18:00:00Z" }),
        assumed({ id: "outro", kind: "commercial_exception", decided_at: "2026-12-24T18:00:00Z" }),
      ],
    });
    expect(await ids(t)).toEqual(["novo", "outro"]);
    await act(t, "decision", "novo");
    expect(await ids(t)).toEqual(["outro"]);
    t["guest_ai_human_decisions"]!.unshift(
      assumed({ id: "depois", decided_at: "2026-12-24T23:00:00Z" }),
    );
    expect(await ids(t)).toEqual(["depois", "outro"]);
  });
  it("evento de outra coisa não conclui", async () => {
    const t = base({
      guest_ai_human_decisions: [assumed()],
      [EVENTS]: [
        {
          event_type: "guest_ai.case_concluded",
          entity_type: "guest_ai_incident",
          entity_id: "d1",
        },
        { event_type: "outro", entity_type: "guest_ai_human_decision", entity_id: "d1" },
      ],
    });
    expect(await ids(t)).toEqual(["d1"]);
  });
  it("evento não gravado ⇒ não concluída; evento ilegível ⇒ segue com a equipe", async () => {
    const t = base({ guest_ai_human_decisions: [assumed()] });
    expect(await act(t, "decision", "d1", "c1", { insert: [EVENTS] })).toBe("failed");
    await act(t, "decision", "d1");
    const blind = await loadDecisionCases(db(t, { read: [EVENTS] }), ["c1"]);
    // no turno da IA o assunto segue com a equipe e a trava não cai; a tela recebe o sinal próprio
    expect(blind.cases.map((c) => c.id)).toEqual(["d1"]);
    expect(blind).toMatchObject({ available: true, closuresUnread: true });
  });
  it("sem ler o estado, nada é concluído", async () => {
    const t = base({ guest_ai_incidents: [incident()], guest_ai_human_decisions: [assumed()] });
    for (const read of ["guest_ai_human_decisions", EVENTS])
      expect(await act(t, "decision", "d1", "c1", { read: [read] }), read).toBe("failed");
    expect(await act(t, "incident", "i1", "c1", { read: ["guest_ai_incidents"] })).toBe("failed");
    expect(t[EVENTS]).toEqual([]);
  });
});

it("recordSystemEvent diz quando não gravou (o cliente devolve erro sem lançar)", async () => {
  const e = {
    actorType: "USER",
    eventType: "x",
    eventCategory: "CONVERSATION",
  } as SystemEventInput;
  expect(await recordSystemEvent(db({}, { insert: [EVENTS] }), e)).toBe(false);
  expect(await recordSystemEvent(db({}), e)).toBe(true);
});
