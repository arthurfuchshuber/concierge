/**
 * ROBUSTEZ PARA A ATIVAÇÃO (02/12/2026, diretiva do titular). Pilares 4.1 e 4.5 mantidos (decisão do titular):
 * horário segue autônomo e cancelamento/datas avisam a equipe em paralelo, sem cartão.
 *  1. Dúvida não é pedido formal: turno só `informational_query` não carrega alteração formal (reconciliação em
 *     código), então não abre cartão nem encaminha; `other_conditions` (chegada tardia presencial) é preservado.
 *  2. A validação semântica não força rota de alteração para dúvida respondida com a política oficial.
 *  3. Item comum fora do cadastro não é negado sem fonte (roteiro e persona).
 *  4. Teto diário padrão por anúncio: US$ 2,50 (elasticidade 3× no banco).
 */
import { describe, expect, it } from "vitest";
import { parseDecision } from "@/lib/guest-ai/orchestrator/decision";
import type { ModelDecision } from "@/lib/guest-ai/orchestrator/contracts";
import { reconcileDecision } from "@/lib/guest-ai/validation/reconcile";
import { resolveCaseOwnership } from "@/lib/guest-ai/orchestrator/case-ownership";
import { validateSemantics } from "@/lib/guest-ai/validation/semantic-validator";
import { analyzeReplyCommitments } from "@/lib/guest-ai/validation/commitment-text";
import { SECRET_SCRUBBER } from "@/lib/guest-ai/secret-scrub";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import { GUEST_PERSONA, PERSONA_VERSION, personaPrinciples } from "@/lib/guest-ai/persona";
import { TURN_DEFAULT_LISTING_DAILY_COST_USD, turnListingDailyCostUsd } from "@/lib/guest-ai/turn/contracts";
import { requestGuestAiReply } from "@/lib/guest-ai/slot.server";
import { ctx, v3 } from "./helpers/b23-chain";

function dec(over: Record<string, unknown> = {}): ModelDecision {
  const r = parseDecision(v3(over), { expectVersion: 3 });
  if (!r.ok) throw new Error(r.error.code);
  return r.decision;
}
const sem = (d: ModelDecision) => {
  const context = ctx();
  return validateSemantics({
    decision: d,
    context,
    ownership: resolveCaseOwnership(context.guest.openCases, d.caseRelation),
    dossiers: null,
    priorMilestones: { status: "unknown" },
    guard: SECRET_SCRUBBER,
    officialTimes: { officialCheckin: "15:00", officialCheckout: "11:00" },
  });
};
const FLEX = "Nosso check-in é a partir das 15h e o check-out até as 11h. Se a casa ficar pronta antes no dia, a equipe avisa você por aqui.";

describe("1 · dúvida casual de horário não vira pedido formal", () => {
  it("só informational_query + early_checkin rotulado ⇒ lista esvaziada (nada de cartão nem encaminhamento)", () => {
    const d = reconcileDecision(dec({ reply: FLEX, intents: ["informational_query"], formalChangeRequests: ["early_checkin"] }));
    expect(d.formalChangeRequests).toEqual([]);
  });
  it("vale para saída tardia, datas, cancelamento e valor também", () => {
    const d = reconcileDecision(dec({ reply: FLEX, intents: ["informational_query"], formalChangeRequests: ["late_checkout", "dates", "cancellation", "price"] }));
    expect(d.formalChangeRequests).toEqual([]);
  });
  it("intenções compostas sem formal_change_request (cortesia + dúvida, dúvida + outro) também esvaziam (auditoria 02/12)", () => {
    for (const intents of [["acknowledgment", "informational_query"], ["informational_query", "other"], ["acknowledgment"], ["other"]]) {
      const d = reconcileDecision(dec({ reply: FLEX, intents, formalChangeRequests: ["early_checkin", "late_checkout"] }));
      expect(d.formalChangeRequests, intents.join("+")).toEqual([]);
    }
  });
  it("chegada tardia presencial (other_conditions) é preservada mesmo em turno informativo", () => {
    const d = reconcileDecision(dec({ reply: FLEX, intents: ["informational_query"], formalChangeRequests: ["other_conditions", "early_checkin"] }));
    expect(d.formalChangeRequests).toEqual(["other_conditions"]);
  });
  it("pedido real (intenção formal_change_request) segue como o modelo declarou", () => {
    const d = reconcileDecision(dec({ reply: FLEX, intents: ["formal_change_request"], formalChangeRequests: ["cancellation"] }));
    expect(d.formalChangeRequests).toEqual(["cancellation"]);
    const mixed = reconcileDecision(dec({ reply: FLEX, intents: ["informational_query", "formal_change_request"], formalChangeRequests: ["dates"] }));
    expect(mixed.formalChangeRequests).toEqual(["dates"]);
  });
  it("no slot, a dúvida respondida com a política oficial é entregue sem acionar a equipe", async () => {
    const r = await requestGuestAiReply(
      { surface: "guide_chat", conversationId: "c1", messageId: "m1" },
      {
        env: { GUEST_AI_AUTONOMOUS: "on" },
        validate: async () => ({ propertyId: "p1" }),
        humanActive: async () => false,
        pendingDecision: async () => false,
        generate: async () => ({ status: "stored", state: "available", result: { text: FLEX, handoffNeeded: false, handoffUrgency: null, internalQuestion: null, formalChangeRequests: [] } }),
        openDecision: async () => {
          throw new Error("não deveria abrir decisão");
        },
      } as never,
    );
    expect(r).toEqual({ reply: FLEX, handoff: false });
  });
});

describe("2 · validação semântica não força rota para dúvida", () => {
  it("dúvida respondida com a política oficial, sem alteração formal ⇒ nenhum bloqueio", () => {
    const d = reconcileDecision(dec({ reply: FLEX, groundedOn: ["ctx:checkin_oficial"], intents: ["informational_query"], formalChangeRequests: ["early_checkin"] }));
    const blocks = sem(d).blocks;
    expect(blocks).not.toContain("formal_change_without_route");
    expect(blocks).toEqual([]);
  });
});

describe("3 · item comum fora do cadastro não é negado sem fonte", () => {
  const p = buildSystemPrompt("airbnb");
  it("roteiro: ausência no cadastro não prova falta; confirmados da categoria; missingInformation; oferta de conferir", () => {
    expect(p).toMatch(/Itens da casa fora do cadastro/);
    expect(p).toMatch(/não prova que ele falta/);
    expect(p).toMatch(/Só diga que a casa não tem com negativa expressa do dossiê ou das regras/);
    expect(p).toMatch(/registre o item em missingInformation/);
    expect(p).toMatch(/ofereça que a equipe confira no imóvel e, se ela quiser, encaminhe com team_relay/);
    expect(p).toMatch(/o pedido para conferirem um item da casa que a pessoa precisa/);
  });
  it("persona: no_false_absence, versão nova", () => {
    expect(PERSONA_VERSION).toBe("persona.2026-12-02.2");
    const pr = personaPrinciples().find((x) => x.id === "no_false_absence");
    expect(pr?.guidance).toMatch(/não nega a quem pergunta/);
    expect(GUEST_PERSONA.firmness.map((x) => x.id)).toContain("no_false_absence");
  });
  it("a oferta de conferir não é compromisso; o repasse de fato exige encaminhamento (team_relay)", () => {
    const oferta = "Na cozinha estão confirmados micro-ondas, cafeteira e sanduicheira. Se o liquidificador for importante para você, posso pedir para a equipe conferir nos armários.";
    expect(analyzeReplyCommitments(oferta, { officialCheckin: "15:00", officialCheckout: "11:00" }).claims).toEqual([]);
    const repasse = "Vou pedir para a equipe conferir nos armários se há um liquidificador e te aviso por aqui.";
    expect(analyzeReplyCommitments(repasse, { officialCheckin: "15:00", officialCheckout: "11:00" }).claims.map((c) => c.kind)).toEqual(["team_relay"]);
  });
});

describe("4 · teto diário padrão por anúncio", () => {
  it("US$ 2,50 sem variável; a variável continua mandando (até US$ 50)", () => {
    expect(TURN_DEFAULT_LISTING_DAILY_COST_USD).toBe(2.5);
    expect(turnListingDailyCostUsd({})).toBe(2.5);
    expect(turnListingDailyCostUsd({ GUEST_AI_LISTING_DAILY_COST_USD: "4" })).toBe(4);
  });
});
