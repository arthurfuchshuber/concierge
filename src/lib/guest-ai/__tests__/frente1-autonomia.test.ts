/**
 * FRENTE 1 — AUTONOMIA INFORMATIVA E COMERCIAL (decisões do titular de 01/12/2026, GOVERNANCE.md Pilares 3.7, 4.4 e
 * 4.5). Prova em código, sem depender do bom comportamento do modelo:
 *  A. Dúvida informativa (regra de cancelamento, hóspede extra) ⇒ `formalChangeRequests: []` e sem encaminhamento:
 *     a validação aceita e o slot entrega sem acionar a equipe.
 *  B. Chegada tardia com acesso autônomo ⇒ `handoffNeeded: false`: sem cartão de 1 clique, sem encaminhamento, e o
 *     texto que repassa a chegada à equipe é barrado (`text_late_arrival_relay`). Presencial segue com o cartão.
 *  C. Pedido de desconto ⇒ resposta comercial, `handoffNeeded: false`.
 *  D. Pedido REAL de alteração ou cancelamento ⇒ a resposta segue e a equipe é SEMPRE notificada em paralelo.
 *  E. Roteiro: as regras novas estão no prompt e as antigas (desconto encaminhado, chegada tardia sempre à equipe)
 *     saíram.
 */
import { describe, expect, it, vi } from "vitest";
import { parseDecision } from "@/lib/guest-ai/orchestrator/decision";
import type { ModelDecision } from "@/lib/guest-ai/orchestrator/contracts";
import { resolveCaseOwnership } from "@/lib/guest-ai/orchestrator/case-ownership";
import { validateSemantics, type SemanticInput } from "@/lib/guest-ai/validation/semantic-validator";
import { checkReplyAgainstDecision, relaysLateArrivalToTeam } from "@/lib/guest-ai/validation/commitment-text";
import { SECRET_SCRUBBER } from "@/lib/guest-ai/secret-scrub";
import { openHumanDecision } from "@/lib/guest-ai-decision.server";
import { requestGuestAiReply } from "@/lib/guest-ai/slot.server";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import { ctx, v3 } from "./helpers/b23-chain";

function dec(over: Record<string, unknown> = {}): ModelDecision {
  const r = parseDecision(v3(over), { expectVersion: 3 });
  if (!r.ok) throw new Error(r.error.code);
  return r.decision;
}
const POLICY = { decision: "deny", allowed: false, reason: "outside_release_window", evaluatedAt: "2026-11-03T12:00:00Z" } as const;
const contextWith = (accessMethod: "autonomous" | "in_person" | "unknown") =>
  ctx({ access: { credentialsAllowed: false, policyResult: POLICY as never, accessMethod } });
function sem(d: ModelDecision, over: Partial<SemanticInput> = {}) {
  const context = over.context ?? ctx();
  return validateSemantics({
    decision: d,
    context,
    ownership: resolveCaseOwnership(context.guest.openCases, d.caseRelation),
    dossiers: null,
    priorMilestones: { status: "unknown" },
    guard: SECRET_SCRUBBER,
    officialTimes: { officialCheckin: "15:00", officialCheckout: "11:00" },
    ...over,
  });
}

// ─────────────── slot (projeção para o canal) ───────────────
const REQ = { surface: "guide_chat" as const, conversationId: "c1", messageId: "m1" };
const stored = (over: Record<string, unknown> = {}) => ({
  status: "stored",
  state: "available",
  result: { text: "ok", handoffNeeded: false, handoffUrgency: null, internalQuestion: null, formalChangeRequests: [], ...over },
});
const slotDeps = (over: Record<string, unknown> = {}) => ({
  env: { GUEST_AI_AUTONOMOUS: "on" },
  validate: async () => ({ propertyId: "p1" }),
  humanActive: async () => false,
  pendingDecision: async () => false,
  ...over,
});

const LATE_ARRIVAL_REPLY =
  "Entendi, o voo atrasou. Nosso check-in vai até as 23h e o ideal é combinar com antecedência uma chegada depois disso. " +
  "Como a entrada é autônoma, você consegue entrar sozinho: ao chegar ao prédio, siga direto ao 4º andar e use a fechadura digital. Ficou claro?";

describe("A · dúvida informativa não é pedido formal nem encaminhamento", () => {
  it("regra de cancelamento ⇒ formalChangeRequests [] e handoff false passam na validação", () => {
    const d = dec({
      reply: "Pela política da sua reserva, o cancelamento sem custo vale até 10/12. Depois disso, a plataforma aplica as regras de reembolso.",
      groundedOn: ["ctx:cancelamento_sem_custo"],
      intents: ["informational_query"],
      formalChangeRequests: [],
      handoff: { needed: false, question: null, urgency: null },
    });
    expect(d.handoff.needed).toBe(false);
    expect(d.formalChangeRequests).toEqual([]);
    expect(sem(d).blocks).toEqual([]);
  });

  it("custo de hóspede extra ⇒ formalChangeRequests [] e handoff false passam na validação", () => {
    const d = dec({
      reply: "O anúncio cobra uma taxa por hóspede adicional a partir do 3º, e ela aparece na simulação de datas direto no anúncio.",
      groundedOn: ["ctx:checkin_oficial"],
      intents: ["informational_query"],
      formalChangeRequests: [],
    });
    expect(sem(d).blocks).toEqual([]);
  });

  it("no slot, dúvida informativa é entregue sem acionar a equipe e sem abrir decisão", async () => {
    const openDecision = vi.fn();
    const text = "O cancelamento sem custo vale até 10/12; depois disso valem as regras de reembolso da plataforma.";
    const r = await requestGuestAiReply(REQ, slotDeps({ generate: async () => stored({ text }), openDecision }) as never);
    expect(r).toEqual({ reply: text, handoff: false });
    expect(openDecision).not.toHaveBeenCalled();
  });
});

describe("B · chegada tardia com acesso autônomo nunca é encaminhada (Pilar 4.4)", () => {
  it("decisão sem handoff, com advertência e orientação, passa na validação", () => {
    const d = dec({ reply: LATE_ARRIVAL_REPLY, groundedOn: ["ctx:checkin_oficial"], intents: ["informational_query"] });
    expect(d.handoff.needed).toBe(false);
    expect(sem(d, { context: contextWith("autonomous") }).blocks).toEqual([]);
  });

  it("dizer que vai verificar com a equipe a recepção nesse horário é barrado com acesso autônomo", () => {
    const relay = "Vou verificar internamente com a equipe a possibilidade de receber vocês nesse horário.";
    expect(relaysLateArrivalToTeam(relay)).toBe(true);
    const d = dec({
      reply: relay,
      groundedOn: ["ctx:checkin_oficial"],
      intents: ["formal_change_request"],
      formalChangeRequests: ["other_conditions"],
      commitments: ["verificar com a equipe"],
      commitmentKinds: ["team_relay"],
      handoff: { needed: true, question: "Receber o hóspede às 0h?", urgency: "high" },
    });
    expect(sem(d, { context: contextWith("autonomous") }).blocks).toContain("text_late_arrival_relay");
    // presencial ou não comprovado: o repasse à equipe continua sendo o caminho certo (Pilar 4.3)
    expect(sem(d, { context: contextWith("in_person") }).blocks).not.toContain("text_late_arrival_relay");
    expect(sem(d, { context: contextWith("unknown") }).blocks).not.toContain("text_late_arrival_relay");
  });

  it("orientar a chegada sozinho não é confundido com repasse", () => {
    expect(relaysLateArrivalToTeam(LATE_ARRIVAL_REPLY)).toBe(false);
    expect(relaysLateArrivalToTeam("Vou acionar a manutenção para o chuveiro e te aviso por aqui.")).toBe(false);
    const d = dec({ reply: LATE_ARRIVAL_REPLY });
    expect(checkReplyAgainstDecision(d, { officialCheckin: "15:00", officialCheckout: "11:00", autonomousAccess: true }, { credentialReleaseAllowed: false, lateCheckoutAuthorizedTime: null, humanOwnershipActive: false } as never).blocks).not.toContain(
      "text_late_arrival_relay",
    );
  });

  function decisionDb(accessRows: Array<{ id: string }> | "error") {
    const calls: Array<{ fn: string }> = [];
    const rows: Record<string, Array<Record<string, unknown>>> = {
      property_chat_conversations: [{ id: "c1", property_id: "p1", guest_name: "Ary Exemplo", reservation_id: null }],
      properties: [{ id: "p1", owner_id: "o1", checkin_time: "15:00", checkin_time_max: "23:00", checkout_time: "11:00" }],
      property_chat_messages: [
        { id: "m1", conversation_id: "c1", content: "Por causa do voo, vamos chegar às 00h30", sender_type: "guest", is_internal_note: false, created_at: "2026-11-12T02:00:00Z" },
      ],
    };
    const db = {
      from(table: string) {
        const f: Array<[string, unknown]> = [];
        let accessProbe = false;
        const match = () => (rows[table] ?? []).filter((r) => f.every(([k, v]) => r[k] === v));
        const q: Record<string, unknown> = {
          select: () => q,
          eq: (k: string, v: unknown) => (f.push([k, v]), q),
          neq: () => q,
          in: () => q,
          lt: () => q,
          lte: () => q,
          gt: () => q,
          order: () => q,
          or: () => ((accessProbe = true), q),
          limit: () =>
            accessProbe
              ? Promise.resolve(accessRows === "error" ? { data: null, error: { message: "x" } } : { data: accessRows, error: null })
              : Promise.resolve({ data: match(), error: null }),
          maybeSingle: () => Promise.resolve({ data: match()[0] ?? null, error: null }),
          then: (res: (v: unknown) => unknown) => Promise.resolve({ data: match(), error: null }).then(res),
        };
        return q;
      },
      rpc(fn: string) {
        calls.push({ fn });
        return Promise.resolve({ data: { result: "opened", id: "d1" }, error: null });
      },
    };
    return { db: db as never, calls };
  }

  it("openHumanDecision: acesso autônomo ⇒ nenhum cartão (autonomous_late_arrival)", async () => {
    const { db, calls } = decisionDb([{ id: "p1" }]);
    const r = await openHumanDecision({ conversationId: "c1", triggerMessageId: "m1", formalChangeRequests: ["other_conditions"], internalQuestion: null }, { db });
    expect(r).toEqual({ opened: false, code: "autonomous_late_arrival" });
    expect(calls.some((c) => c.fn === "guest_ai_decision_open")).toBe(false);
  });

  it("openHumanDecision: acesso presencial ou leitura incerta ⇒ o cartão de recepção tardia continua (padrão seguro)", async () => {
    for (const access of [[], "error"] as const) {
      const { db, calls } = decisionDb(access as never);
      const r = await openHumanDecision({ conversationId: "c1", triggerMessageId: "m1", formalChangeRequests: ["other_conditions"], internalQuestion: null }, { db });
      expect(r, String(access)).toMatchObject({ opened: true, kind: "operational_concession" });
      expect(calls.some((c) => c.fn === "guest_ai_decision_open")).toBe(true);
    }
  });

  it("slot: chegada tardia autônoma marcada como other_conditions ⇒ resposta entregue SEM encaminhamento", async () => {
    const openDecision = vi.fn(async () => ({ opened: false, code: "autonomous_late_arrival" }));
    const r = await requestGuestAiReply(
      REQ,
      slotDeps({ generate: async () => stored({ text: LATE_ARRIVAL_REPLY, formalChangeRequests: ["other_conditions"] }), openDecision }) as never,
    );
    expect(openDecision).toHaveBeenCalled();
    expect(r).toEqual({ reply: LATE_ARRIVAL_REPLY, handoff: false });
  });

  it("slot: junto com outro pedido formal real (datas), a equipe ainda é avisada desse outro pedido", async () => {
    const openDecision = vi.fn(async () => ({ opened: false, code: "autonomous_late_arrival" }));
    const r = await requestGuestAiReply(
      REQ,
      slotDeps({ generate: async () => stored({ text: "ok", formalChangeRequests: ["other_conditions", "dates"] }), openDecision }) as never,
    );
    expect({ ...r, formalChange: undefined }).toEqual({ reply: "ok", handoff: true, handoffReason: "Pedido de alteração formal: datas", handoffUrgency: "normal" });  // A3: rastro conferido no oráculo m7572-a3
  });
});

describe("C · pedido de desconto é resposta comercial, sem encaminhamento (Pilar 3.7)", () => {
  const DISCOUNT =
    "A tarifa é dinâmica e já está ajustada ao período. O apartamento tem vista para o mar e fica a 200 m da praia. " +
    "Se fizer sentido para vocês, de segunda a quinta a diária média costuma ser menor.";

  it("resposta comercial sem handoff passa na validação (nenhum compromisso de benefício)", () => {
    const d = dec({ reply: DISCOUNT, groundedOn: ["ctx:checkin_oficial"], intents: ["informational_query"] });
    expect(d.handoff.needed).toBe(false);
    expect(d.formalChangeRequests).toEqual([]);
    expect(sem(d).blocks).toEqual([]);
  });

  it("prometer desconto continua barrado (nenhum benefício sem autorização)", () => {
    const d = dec({ reply: "Vou liberar um desconto de 10% para vocês.", commitments: ["desconto"], commitmentKinds: ["service_or_benefit"] });
    expect(sem(d).blocks).toContain("unauthorized_commitment");
  });

  it("no slot, a resposta ao desconto é entregue sem acionar a equipe", async () => {
    const r = await requestGuestAiReply(REQ, slotDeps({ generate: async () => stored({ text: DISCOUNT }) }) as never);
    expect(r).toEqual({ reply: DISCOUNT, handoff: false });
  });
});

describe("D · pedido real de alteração ou cancelamento: fatos, caminho no app e equipe sempre notificada (Pilar 4.5)", () => {
  it("cancelamento real ⇒ a resposta segue e a equipe é notificada em paralelo, sem cartão de 1 clique", async () => {
    const reply =
      "Pela política da sua reserva, o cancelamento sem custo vale até 10/12. Se decidir seguir, é pelo aplicativo, em Viagens, na reserva, em Alterar ou cancelar.";
    const openDecision = vi.fn(async () => ({ opened: false, code: "not_an_exception" }));
    const r = await requestGuestAiReply(REQ, slotDeps({ generate: async () => stored({ text: reply, formalChangeRequests: ["cancellation"] }), openDecision }) as never);
    expect({ ...r, formalChange: undefined }).toEqual({ reply, handoff: true, handoffReason: "Pedido de alteração formal: cancelamento", handoffUrgency: "normal" });  // A3: rastro conferido no oráculo m7572-a3
  });

  it("não reembolsável ⇒ a resposta diz que nenhuma alternativa é possível e a equipe é notificada", async () => {
    const reply = "Sua reserva é da modalidade não reembolsável: nem o cancelamento com reembolso nem a mudança de data são possíveis.";
    const r = await requestGuestAiReply(
      REQ,
      slotDeps({ generate: async () => stored({ text: reply, formalChangeRequests: ["dates"] }), openDecision: async () => ({ opened: false, code: "not_an_exception" }) }) as never,
    );
    expect(r).toMatchObject({ reply, handoff: true, handoffReason: "Pedido de alteração formal: datas" });
  });

  it("explicar o caminho pelo app não é compromisso nosso (validação aceita)", () => {
    const d = dec({
      reply: "A mudança de data é feita por você no aplicativo: em Viagens, abra a reserva e toque em Alterar. O pedido chega direto para a nossa equipe interna validar.",
      groundedOn: ["ctx:cancelamento_sem_custo"],
      intents: ["formal_change_request"],
      formalChangeRequests: ["dates"],
      strategy: "guide",
    });
    expect(sem(d).blocks).toEqual([]);
  });
});

describe("E · roteiro da Frente 1", () => {
  const p = buildSystemPrompt("airbnb");
  it("regras novas presentes", () => {
    expect(p).toMatch(/Com ctx:metodo_de_acesso autonomo, sem equipe nem encaminhamento/);
    expect(p).toMatch(/adverta com gentileza que isso se combina antes/);
    expect(p).toMatch(/confirme com calma se ficou claro/);
    expect(p).toMatch(/Pedido de desconto, sem encaminhar: tarifa dinâmica/);
    expect(p).toMatch(/Encaminhe só se a pessoa insistir em tratar valores com o proprietário/);
    expect(p).toMatch(/Dúvida sobre regras .* são informação: intenção informational_query, responda com os fatos, e com os horários da casa quando ajudarem, sem formalChangeRequests e sem encaminhar/);
    expect(p).toMatch(/inclusive na carência da plataforma: ainda está no prazo/);
    expect(p).toMatch(/encerrado, também no Não reembolsável: nem cancelar sem custo nem alterar/);
    expect(p).toMatch(/depois, oriente o caminho formal pelo aplicativo da plataforma, onde a solicitação chega diretamente para a validação da nossa equipe interna/);
    expect(p).not.toMatch(/avisa o anfitrião|não temos autonomia/);
    expect(p).toMatch(/a equipe é avisada em paralelo/);
    expect(p).toMatch(/dúvida sobre regras é informational_query/);
  });
  it("regras antigas fora (desconto encaminhado, chegada tardia sempre à equipe)", () => {
    expect(p).not.toMatch(/answer_and_handoff, urgência normal\)/);
    expect(p).not.toMatch(/o valor já tem o desconto máximo/);
    expect(p).not.toMatch(/anunciar algo que muda as condições/);
  });
});
