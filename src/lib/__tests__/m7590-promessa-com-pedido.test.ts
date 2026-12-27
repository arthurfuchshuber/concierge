/**
 * M7.5.90 — promessa de ação ou retorno da equipe sempre tem um pedido por trás: cartão aberto, cartão pendente ou
 * conversa em "Humano". Cadeia, projeção, slot e abertura do cartão reais; modelo e banco falsos; dados sintéticos.
 * NÃO prova o que o modelo escreve. Promessa que nem o modelo declara nem a leitura do texto percebe fica fora.
 */
import { describe, expect, it, vi } from "vitest";
import { openHumanDecision, type DecisionDb, type OpenDecisionResult } from "@/lib/guest-ai-decision.server";
import { promiseNeedsRequest } from "@/lib/guest-ai/orchestrator/handoff-scope";
import { requestGuestAiReply } from "@/lib/guest-ai/slot.server";
import { runTurnChain, type ChainDeps } from "@/lib/guest-ai/turn-chain";
import { projectOutcome } from "@/lib/guest-ai/turn/generate.server";
import { validateSemantics } from "@/lib/guest-ai/validation/semantic-validator";
import { harness, turn, v6 } from "@/lib/guest-ai/__tests__/helpers/b23-chain";
import { parseTeamDecision, withMeta } from "@/lib/team-decision";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
const PROMISE = "Vou verificar esse detalhe com a nossa equipe e te aviso por aqui.";
const ANSWER = "O check-in começa às 15h.";

const info = (reply: string, over: Row = {}) =>
  v6({
    strategy: "answer_and_handoff",
    reply,
    intents: ["informational_query"],
    groundedOn: [],
    commitments: [],
    commitmentKinds: [],
    handoff: { needed: true, urgency: "normal", question: "Confirmar o detalhe do imóvel" },
    ...over,
  });
async function project(output: unknown, deps: Partial<ChainDeps> = {}) {
  const r = await runTurnChain({ turn: turn(), traceId: "m7590" }, harness(output, deps).deps);
  if (r.kind !== "reply") throw new Error(JSON.stringify(r.audit));
  return { r, p: projectOutcome(r, { surface: "airbnb", humanInCommand: false, reservationLinked: true }) };
}

describe("o encaminhamento só é descartado quando a resposta não depende dele", () => {
  it("promessa não declarada em turno de informação: o pedido fica e o texto não muda", async () => {
    const { r, p } = await project(info(PROMISE));
    expect(r.text).toBe(PROMISE);
    expect(p).toMatchObject({ text: PROMISE, handoffNeeded: true, handoffUrgency: "normal", internalQuestion: "Confirmar o detalhe do imóvel" });
  });
  it.each([ANSWER, "Se surgir a possibilidade, avisamos por aqui."])("sem promessa, continua sem ir à equipe: %s", async (reply) => {
    const { r, p } = await project(info(reply));
    expect(r.text).toBe(reply);
    expect(r.promiseNeedsRequest).toBeUndefined();
    expect(p).toMatchObject({ text: reply, handoffNeeded: false, internalQuestion: null });
  });
  it("reprovação por outro motivo, relatório inválido ou erro na segunda conferência: segue como hoje", async () => {
    const second = [
      (real: Row) => ({ ...real, verdict: "block", blocks: ["unauthorized_commitment"], unauthorizedKinds: ["availability"] }),
      () => ({ nada: true }),
      () => {
        throw new Error("falhou");
      },
    ];
    for (const answer of second) {
      const semantic = vi.fn((i: Parameters<typeof validateSemantics>[0]) => (i.decision.handoff.needed ? validateSemantics(i) : (answer(validateSemantics(i)) as never)));
      const { r, p } = await project(info(ANSWER), { validators: { semantic } } as never);
      expect(semantic).toHaveBeenCalledTimes(2);
      expect(r.text).toBe(ANSWER);
      expect(p.handoffNeeded).toBe(false);
    }
  });
  it("fora do descarte não há segunda conferência", async () => {
    const semantic = vi.fn(validateSemantics);
    const { p } = await project(info(PROMISE, { intents: ["problem_report"], commitments: ["verificar"], commitmentKinds: ["team_relay"] }), { validators: { semantic } } as never);
    expect(semantic).toHaveBeenCalledTimes(1);
    expect(p.handoffNeeded).toBe(true);
  });
  it("só os compromissos que dependem do pedido seguram o encaminhamento", () => {
    expect(promiseNeedsRequest(["team_relay"])).toBe(true);
    expect(promiseNeedsRequest(["availability", "information_followup"])).toBe(true);
    expect(promiseNeedsRequest(["availability", "early_checkin", "resolution"])).toBe(false);
    expect(promiseNeedsRequest([])).toBe(false);
  });
});

type Code = Extract<OpenDecisionResult, { opened: false }>["code"];
/** Todo motivo de não abrir cartão. O compilador exige que um código novo entre aqui. `true` = já há cartão do assunto. */
const HAS_CARD: Record<Code, boolean> = {
  pending_exists: true,
  exists: true,
  pending_other: false,
  not_an_exception: false,
  already_authorized: false,
  invalid: false,
  error: false,
  autonomous_late_arrival: false,
  same_day_turnover: false,
};
const slot = (result: Row, openDecision: unknown) =>
  requestGuestAiReply({ surface: "airbnb", conversationId: "c1", messageId: "m1" }, {
    env: { GUEST_AI_AUTONOMOUS: "on" },
    validate: async () => ({ propertyId: "p1" }),
    humanActive: async () => false,
    generate: async () => ({
      status: "stored",
      state: "available",
      suggestionId: "s1",
      result: { text: PROMISE, handoffNeeded: true, handoffUrgency: "normal", internalQuestion: "Libera?", formalChangeRequests: [], problemReported: false, ...result },
    }),
    detectIncident: () => undefined,
    openDecision,
    notifyDecision: async () => undefined,
  } as never);
const TEAM = { subject: "entry_time", question: "Dá para liberar a entrada antes?", options: [{ effect: "grant", time: "13:30" }, { effect: "deny", text: "Só no horário oficial" }] };

describe("texto com promessa sai do slot com cartão ou com a conversa em Humano", () => {
  const asks: Row[] = [{ formalChangeRequests: ["early_checkin"] }, { teamDecision: TEAM }, { formalChangeRequests: ["early_checkin"], teamDecision: TEAM }];
  it.each(Object.entries(HAS_CARD))("%s", async (code, hasCard) => {
    for (const ask of asks) {
      const open = async () => ({ opened: false, code, reason: "Decisão pendente", ...(hasCard ? { kind: "early_checkin", both: false } : {}) });
      expect(await slot(ask, open), JSON.stringify(ask)).toMatchObject({ reply: PROMISE, handoff: !hasCard });
    }
  });
  it("sem pergunta à equipe ou com a abertura lançando erro, ninguém fica sem dono", async () => {
    expect(await slot({}, async () => null)).toMatchObject({ reply: PROMISE, handoff: true });
    expect(
      await slot(asks[0]!, async () => {
        throw new Error("banco");
      }),
    ).toMatchObject({ handoff: true });
  });
});

/**
 * Banco em memória que nunca aceita dois cartões pendentes. `race` roda no instante da gravação do cartão e `onExpire` no
 * da retirada do antigo, como outro turno ou o toque da equipe.
 */
function world(guest: string, o: { race?: (cards: Row[]) => string | null; onExpire?: (card: Row) => void; reservation?: string | null; cards?: Row[] } = {}) {
  const t: Record<string, Row[]> = {
    properties: [{ id: "p1", owner_id: "t1", name: "Studio", checkin_time: "15:00", checkout_time: "11:00", checkin_time_max: null, country: "Brasil", state: "Paraná" }],
    property_chat_conversations: [{ id: "c1", property_id: "p1", guest_name: "Hóspede Exemplo", reservation_id: o.reservation === undefined ? "r1" : o.reservation }],
    property_reservations: [{ id: "r1", property_id: "p1", status: "confirmed", checkin_date: "2026-12-28", checkout_date: "2026-12-30" }],
    property_chat_messages: [{ id: "m1", conversation_id: "c1", content: guest, role: "user", sender_type: "guest", is_internal_note: false, created_at: "2026-12-26T15:00:00Z" }],
    guest_ai_human_decisions: [...(o.cards ?? [])],
  };
  const cards = t["guest_ai_human_decisions"]!;
  const db = {
    from(table: string) {
      const f: Array<(r: Row) => boolean> = [];
      let newest = false;
      const run = () => {
        const rows = (t[table] ?? []).filter((r) => f.every((x) => x(r)));
        return newest && table === "guest_ai_human_decisions" ? rows.sort((a, b) => (a["created_at"] < b["created_at"] ? 1 : -1)) : rows;
      };
      const q: Row = {
        select: () => q,
        order: (_: string, d?: { ascending?: boolean }) => ((newest = d?.ascending === false), q),
        eq: (k: string, v: unknown) => (f.push((r) => r[k] === v), q),
        neq: (k: string, v: unknown) => (f.push((r) => r[k] !== v), q),
        in: (k: string, v: unknown[]) => (f.push((r) => v.includes(r[k])), q),
        gt: (k: string, v: string) => (f.push((r) => r[k] > v), q),
        gte: (k: string, v: string) => (f.push((r) => r[k] >= v), q),
        lte: (k: string, v: string) => (f.push((r) => r[k] <= v), q),
        limit: async (n: number) => ({ data: run().slice(0, n), error: null }),
        maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
        then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: run(), error: null }).then(ok),
      };
      return q;
    },
    rpc: async (fn: string, a: Row) => {
      if (fn === "guest_ai_decision_expire") {
        const row = cards.find((c) => c["id"] === a["p_decision_id"])!;
        o.onExpire?.(row);
        if (row["status"] !== "pending") return { data: { result: "noop" }, error: null };
        row["status"] = "expired";
        return { data: { result: "expired" }, error: null };
      }
      const lost = o.race?.(cards) ?? (cards.some((c) => c["status"] === "pending") ? "pending_exists" : null);
      if (lost) return { data: { result: lost }, error: null };
      cards.push({ id: "novo", conversation_id: "c1", kind: a["p_kind"], options: a["p_options"], status: "pending", created_at: "2026-12-26T15:01:00Z" });
      return { data: { result: "opened", id: "novo" }, error: null };
    },
  } as unknown as DecisionDb;
  const blocked: Array<string | null> = [];
  const open = (i: Parameters<typeof openHumanDecision>[0]) =>
    openHumanDecision(i, { db, record: async (j) => void blocked.push(j.blockedBy), situation: async () => null, accessMethod: async () => "in_person" as never });
  return { cards, blocked, say: (ask: Row) => slot(ask, open) };
}
const team = { teamDecision: parseTeamDecision(TEAM), formalChangeRequests: ["early_checkin"] };
const card = (id: string, kind: string, status: string, created_at: string): Row => ({ id, conversation_id: "c1", kind, status, options: [], created_at });

describe("abertura real do cartão, inclusive em concorrência", () => {
  it("horário oficial citado: com a pergunta da IA abre o cartão; sem ela, a conversa vai para Humano", async () => {
    const withAsk = world("Consigo entrar antes das 15h?");
    expect(await withAsk.say(team)).toMatchObject({ reply: PROMISE, handoff: false });
    expect(withAsk.cards).toHaveLength(1);
    const without = world("Consigo entrar antes das 15h?");
    expect(await without.say({ formalChangeRequests: ["early_checkin"] })).toMatchObject({ reply: PROMISE, handoff: true });
    expect(without.blocked).toEqual(["dentro_do_horario_oficial"]);
  });
  it("sem reserva vinculada: Humano", async () => {
    const w = world("Consigo entrar mais cedo?", { reservation: null });
    expect(await w.say(team)).toMatchObject({ handoff: true });
    expect(w.blocked).toEqual(["sem_reserva"]);
  });
  it("outro turno abriu antes o cartão: do mesmo assunto, vale ele; de outro, Humano", async () => {
    const race = (kind: string) => (cards: Row[]) => (cards.push(card("d1", kind, "pending", "2026-12-26T15:00:30Z")), "pending_exists");
    expect(await world("Consigo entrar mais cedo?", { race: race("early_checkin") }).say(team)).toMatchObject({ handoff: false });
    expect(await world("Consigo entrar mais cedo?", { race: race("cancellation_exception") }).say(team)).toMatchObject({ reply: PROMISE, handoff: true });
  });
  it("a equipe decidiu o cartão entre a recusa da gravação e a releitura: de outro assunto, o pedido não se perde", async () => {
    const old = card("d0", "early_checkin", "decided", "2026-12-20T10:00:00Z");
    const race = (kind: string) => (cards: Row[]) => (cards.push(card("d1", kind, "decided", "2026-12-26T15:00:30Z")), "pending_exists");
    expect(await world("Consigo entrar mais cedo?", { cards: [old], race: race("cancellation_exception") }).say(team)).toMatchObject({ reply: PROMISE, handoff: true });
    expect(await world("Consigo entrar mais cedo?", { race: race("early_checkin") }).say(team)).toMatchObject({ handoff: false });
  });
  it("cartão recusado sem que se ache qual é: Humano", async () => {
    expect(await world("Consigo entrar mais cedo?", { race: () => "pending_exists" }).say(team)).toMatchObject({ handoff: true });
  });

  const asked = (time: string, status: string, created_at: string): Row => ({
    ...card("d1", "early_checkin", status, created_at),
    options: withMeta([{ id: "approve", label: "Liberar", action: "approve" }] as never, { subject: "entry_time", reservation_id: "r1", ask: null, asked_time: time, situation: null }),
  });
  const pendingOnes = (w: { cards: Row[] }) => w.cards.filter((c) => c["status"] === "pending").map((c) => c["id"]);
  const at13 = "Consigo entrar às 13h?";
  it("mesmo pedido, horário diferente: o antigo sai e o novo abre", async () => {
    const w = world(at13, { cards: [asked("12:00", "pending", "2026-12-26T14:00:00Z")] });
    expect(await w.say(team)).toMatchObject({ reply: PROMISE, handoff: false });
    expect(pendingOnes(w)).toEqual(["novo"]);
  });
  it("a equipe decidiu o antigo no instante da retirada: a resposta vale para ele e o pedido novo abre", async () => {
    const w = world(at13, { cards: [asked("12:00", "pending", "2026-12-26T14:00:00Z")], onExpire: (c) => void (c["status"] = "decided") });
    expect(await w.say(team)).toMatchObject({ reply: PROMISE, handoff: false });
    expect(w.cards.map((c) => c["status"])).toEqual(["decided", "pending"]);
  });
  it("na retirada do antigo, outro turno já abriu um cartão diferente: Humano, sem dois pendentes", async () => {
    const w = world(at13, {
      cards: [asked("12:00", "pending", "2026-12-26T14:00:00Z")],
      race: (cards) => (cards.push({ ...asked("14:00", "pending", "2026-12-26T15:00:30Z"), id: "d2" }), "pending_exists"),
    });
    expect(await w.say(team)).toMatchObject({ reply: PROMISE, handoff: true });
    expect(pendingOnes(w)).toEqual(["d2"]);
  });
  it.each(["pending", "decided"])("na gravação, outro turno abriu cartão do mesmo assunto (%s): só o pedido igual vale", async (status) => {
    const race = (time: string) => (cards: Row[]) => (cards.push(asked(time, status, "2026-12-26T15:00:30Z")), "pending_exists");
    const changed = world(at13, { race: race("12:00") });
    expect(await changed.say(team)).toMatchObject({ reply: PROMISE, handoff: true });
    expect(changed.cards).toHaveLength(1);
    expect(await world(at13, { race: race("13:00") }).say(team)).toMatchObject({ reply: PROMISE, handoff: false });
  });
});
