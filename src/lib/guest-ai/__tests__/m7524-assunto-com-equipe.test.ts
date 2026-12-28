/**
 * M7.5.24 · etapa 1 — a IA não conversa sobre o assunto que está com uma pessoa da equipe (casos de 24/12/2026).
 * Turno REAL de ponta a ponta (motor + slot) com modelo falso; saídas do modelo são sintéticas.
 */
import { describe, expect, it, vi } from "vitest";
import {
  generateGuestAiTurn,
  type GenerationTrace,
  type TurnGenerateDeps,
} from "@/lib/guest-ai/turn/generate.server";
import type { TurnClaimInput, TurnResultInput, TurnStore } from "@/lib/guest-ai/turn/store.server";
import { requestGuestAiReply } from "@/lib/guest-ai/slot.server";
import { evaluateTeamTopic, TEAM_TOPIC_ACK_MAX_CHARS } from "@/lib/guest-ai/policy/team-topic";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import type { OpenCase } from "@/lib/guest-ai/types";
import { CONV, ctx, history, silence, turn, v6 } from "./helpers/b23-chain";
import { fakeProvider, okJson } from "./helpers/turn-provider";

const cancel = (over: Partial<OpenCase> = {}): OpenCase => ({
  id: "d1",
  source: "decision",
  topic: "pedido de exceção no cancelamento que a equipe está conduzindo",
  status: "assumed",
  teamOwned: true,
  decisionKind: "cancellation_exception",
  ...over,
});
const incident = (over: Partial<OpenCase> = {}): OpenCase => ({
  id: "i1",
  source: "incident",
  topic: "ar-condicionado sem gelar",
  status: "open",
  severity: "normal",
  ...over,
});

const defends = (over: Record<string, unknown> = {}) =>
  v6({
    reply: "O cancelamento segue a política da reserva.",
    caseRelation: "related",
    groundedOn: [],
    ...over,
  });
const ack = (over: Record<string, unknown> = {}) =>
  v6({
    reply: "Nossa equipe volta a falar com você sobre esse ponto por aqui.",
    strategy: "answer_and_handoff",
    caseRelation: "related",
    groundedOn: [],
    handoff: {
      needed: true,
      urgency: "normal",
      question: "Hóspede cobra retorno do cancelamento.",
    },
    commitments: ["a equipe dá o retorno"],
    commitmentKinds: ["team_relay"],
    ...over,
  });
const relay = (over: Record<string, unknown> = {}) =>
  v6({
    reply: "",
    strategy: "handoff",
    caseRelation: "related",
    groundedOn: [],
    handoff: { needed: true, urgency: "normal", question: "Hóspede insiste no reembolso." },
    ...over,
  });
const FORMAL = {
  intents: ["formal_change_request"],
  formalChangeRequests: ["cancellation_exception"],
};

async function run(outputs: unknown[], cases: OpenCase[], opts: { message?: string; conv?: Record<string, unknown>; withdraw?: "withdrawn" | "team_first" } = {}) {
  const stored: TurnResultInput[] = [];
  const store: TurnStore = {
    claim: async (_: TurnClaimInput) => ({
      kind: "claimed",
      suggestionId: "s1",
      attempt: 1,
      reclaimed: false,
    }),
    state: async () => ({ state: "generating", attempt: 1 }) as never,
    store: async (i: TurnResultInput) => (stored.push(i), { kind: "stored" as const }),
  } as TurnStore;
  const provider = fakeProvider((n) => okJson(outputs[Math.min(n, outputs.length) - 1]));
  const traces: GenerationTrace[] = [];
  const deps = {
    db: {
      from: () => {
        throw new Error("sem banco real");
      },
    },
    store,
    env: {},
    provider,
    log: () => {},
    extractOps: async () => null,
    recordTrace: async (t: GenerationTrace) => void traces.push(t),
    validateTurnScope: async () => turn(),
    loadOwnership: async () => ({
      status: "identified",
      row: {
        id: CONV,
        status: "ai",
        assigned_to: null,
        handoff_reason: null,
        handoff_urgency: null,
        handoff_at: null,
        resolved_at: null,
        ai_paused: false,
        paused_until: null,
        ...opts.conv,
      },
    }),
    ports: () => ({
      loadContext: async () => ctx({ openCases: cases }),
      loadHistory: async () => history(opts.message ?? "Olá"),
      loadDossiers: async () => null,
      loadStayAuthorizationSource: async () => {
        throw new Error("sem_fonte");
      },
      loadSenderIdentitySource: async () => ({
        lookup: "ok",
        conversationListingId: null,
        reservationListingId: null,
        listings: [],
        twins: [],
        prefs: [],
        accounts: [],
      }),
    }),
  } as unknown as TurnGenerateDeps;
  const openDecision = vi.fn(
    async () =>
      ({
        opened: true,
        id: "d9",
        kind: "cancellation_exception",
        reason: "Decisão pendente",
      }) as never,
  );
  const withdrawDecision = vi.fn(async () => opts.withdraw ?? "withdrawn");
  const notifyDecision = vi.fn(async () => undefined);
  const req = {
    surface: "guide_chat" as const,
    conversationId: CONV,
    messageId: "m1",
    expectedOwnerId: "t1",
  };
  const reply = await requestGuestAiReply(req, {
    env: { GUEST_AI_AUTONOMOUS: "on" },
    validate: async () => turn(),
    humanActive: async () => false,
    detectIncident: async () => undefined,
    loadBurst: async () => [opts.message ?? "Olá"],
    openDecision,
    withdrawDecision,
    notifyDecision,
    generate: () => generateGuestAiTurn(req, deps),
  } as never);
  return { reply, stored: stored[0]!, trace: traces[0]!, calls: provider.calls, openDecision, withdrawDecision, notifyDecision };
}

describe("pergunta à equipe com botões, turno real (M7.5.54)", () => {
  const asks = (over: Record<string, unknown> = {}) =>
    v6({
      reply: "Vou verificar com a nossa equipe se conseguimos adiantar a sua entrada.",
      strategy: "answer_and_handoff",
      groundedOn: [],
      intents: ["formal_change_request"],
      formalChangeRequests: ["early_checkin"],
      handoff: { needed: true, urgency: "normal", question: "Dá para adiantar a entrada?" },
      commitments: ["verificar com a equipe"],
      commitmentKinds: ["team_relay"],
      teamDecision: { subject: "entry_time", question: "Dá para adiantar a entrada?", options: [{ effect: "grant", time: "13:30" }, { effect: "deny", text: "Manter o oficial" }] },
      ...over,
    });
  it("primeiro pedido: a pergunta chega à abertura e o texto passa pelos validadores", async () => {
    const r = await run([asks()], [], { message: "Será que daria para entrar um pouco antes?" });
    expect(r.calls).toBe(1);
    expect(r.openDecision).toHaveBeenCalledWith(expect.objectContaining({ formalChangeRequests: ["early_checkin"], teamDecision: expect.objectContaining({ subject: "entry_time" }), relatedToPending: false }));
    expect(r.reply?.reply).toMatch(/Vou verificar com a nossa equipe/);
  });
  it("pedido pendente que mudou: vai como pergunta nova do mesmo assunto", async () => {
    const waiting: OpenCase = { id: "d1", source: "decision", topic: "pedido de entrada antecipada aguardando decisão da equipe", status: "pending", teamOwned: true, decisionKind: "early_checkin" };
    const r = await run([asks({ caseRelation: "related" })], [waiting], { message: "E às 13h30, conseguem?" });
    expect(r.openDecision).toHaveBeenCalledWith(expect.objectContaining({ relatedToPending: true, teamDecision: expect.objectContaining({ subject: "entry_time" }) }));
    expect(r.reply?.reply).toMatch(/Vou verificar com a nossa equipe/);
  });
  it("com uma pessoa conduzindo o assunto, nenhuma pergunta nova é aberta", async () => {
    const taken: OpenCase = { id: "d1", source: "decision", topic: "pedido de entrada antecipada que a equipe está conduzindo com o hóspede", status: "assumed", teamOwned: true, decisionKind: "early_checkin" };
    const r = await run([asks({ caseRelation: "related" })], [taken], { message: "E às 13h30, conseguem?" });
    expect(r.openDecision).not.toHaveBeenCalled();
  });
  it("prometer a entrada antes da decisão continua recusado", async () => {
    const r = await run([asks({ reply: "Pode entrar às 13h30, está liberado!", commitments: ["entrada às 13h30"], commitmentKinds: ["early_checkin"], promisedTimes: [{ kind: "early_checkin", date: "2026-11-03", time: "13:30", timezone: "America/Sao_Paulo" }] })], [], { message: "Será que daria para entrar um pouco antes?" });
    expect(r.reply?.reply ?? "").not.toMatch(/liberado/);
  });
});

describe("pedido que o hóspede encerrou (M7.5.87)", () => {
  const waiting = (over: Partial<OpenCase> = {}): OpenCase => ({ id: "d1", source: "decision", topic: "pedido de entrada antecipada aguardando decisão da equipe", status: "pending", teamOwned: true, decisionKind: "early_checkin", ...over });
  const MSG = "Tranquilo, chegamos às 15h então obrigada";
  const closes = (over: Record<string, unknown> = {}) =>
    v6({ reply: "Combinado! Até mais tarde.", caseRelation: "related", groundedOn: [], intents: ["acknowledgment"], requestWithdrawn: { quote: "chegamos às 15h então" }, ...over });

  it("aceitou a regra ⇒ a IA responde, o cartão sai e ninguém é transferido", async () => {
    const r = await run([closes()], [waiting()], { message: MSG });
    expect(r.calls).toBe(1);
    expect(r.reply).toMatchObject({ reply: "Combinado! Até mais tarde.", handoff: false });
    expect(r.withdrawDecision).toHaveBeenCalledWith({ conversationId: CONV, messageId: "m1", decisionId: "d1" });
    expect(r.openDecision).not.toHaveBeenCalled();
  });
  it("o caso real: a 1ª resposta é barrada e a releitura encerra o assunto em vez de encaminhar", async () => {
    const r = await run([closes({ requestWithdrawn: null }), closes()], [waiting()], { message: MSG });
    expect(r.calls).toBe(2);
    expect(r.reply).toMatchObject({ reply: "Combinado! Até mais tarde.", handoff: false });
  });
  it("a equipe tocou ou assumiu antes: a IA não fala por cima", async () => {
    const r = await run([closes()], [waiting()], { message: MSG, withdraw: "team_first" });
    expect(r.reply).toMatchObject({ reply: "", handoff: false });
  });
  it("a mesma pergunta tinha outro ponto: a IA responde e esse ponto segue com a equipe", async () => {
    const rest = "Como a hóspede retira a chave?";
    for (const withdraw of ["withdrawn", "team_first"] as const) {
      const r = await run([closes({ requestWithdrawn: { quote: "chegamos às 15h então", rest } })], [waiting()], { message: MSG, withdraw });
      expect(r.reply, withdraw).toMatchObject({ reply: withdraw === "withdrawn" ? "Combinado! Até mais tarde." : "", handoff: true, handoffReason: rest });
    }
  });
  it("sem nada a dizer, o cartão sai do mesmo jeito", async () => {
    const r = await run([silence({ caseRelation: "related", requestWithdrawn: { quote: "chegamos às 15h" } })], [waiting()], { message: MSG });
    expect(r.withdrawDecision).toHaveBeenCalledTimes(1);
    expect(r.reply).toMatchObject({ reply: "", handoff: false });
  });
  it.each<[string, Record<string, unknown>, OpenCase[]]>([
    ["trecho que o hóspede não escreveu", { requestWithdrawn: { quote: "não quero mais" } }, [waiting()]],
    ["uma pessoa já conduz", {}, [waiting({ status: "assumed" })]],
    ["cancelamento", {}, [waiting({ decisionKind: "cancellation_exception" })]],
    ["condição comercial", {}, [waiting({ decisionKind: "commercial_exception" })]],
    ["duas decisões abertas", {}, [waiting(), waiting({ id: "d2", decisionKind: "late_checkout" })]],
    ["o pedido continua declarado", { intents: ["formal_change_request"], formalChangeRequests: ["early_checkin"] }, [waiting()]],
    ["o mesmo assunto volta como pergunta", { teamDecision: { subject: "entry_time", question: "Dá para adiantar?", options: null } }, [waiting()]],
    ["a IA diz que é outro assunto", { caseRelation: "independent" }, [waiting()]],
  ])("não encerra: %s", async (_n, over, cases) => {
    const r = await run([closes(over)], cases, { message: MSG });
    expect(r.withdrawDecision).not.toHaveBeenCalled();
  });
  it("encerrou um e trouxe outro ponto da equipe: o cartão sai antes de a pergunta nova abrir", async () => {
    const fact = { subject: "property_fact", question: "Como a hóspede retira a chave?", options: [{ effect: "inform", text: "Na portaria" }, { effect: "inform", text: "Com a anfitriã" }] };
    const r = await run([closes({ reply: "Combinado! Vou verificar a retirada da chave.", strategy: "answer_and_handoff", handoff: { needed: true, urgency: "normal", question: "Retirada da chave" }, commitments: ["verificar"], commitmentKinds: ["team_relay"], teamDecision: fact })], [waiting()], { message: MSG });
    expect(r.openDecision).toHaveBeenCalledWith(expect.objectContaining({ teamDecision: expect.objectContaining({ subject: "property_fact" }) }));
    expect(r.withdrawDecision.mock.invocationCallOrder[0]!).toBeLessThan(r.openDecision.mock.invocationCallOrder[0]!);
    expect(r.reply?.reply).toMatch(/Combinado/);
  });
  it("fato novo sem texto sobre o que só espera o toque: a equipe é avisada e a conversa continua com a IA", async () => {
    const r = await run([relay({ intents: ["other"], handoff: { needed: true, urgency: "normal", question: "Agora são quatro pessoas." } })], [waiting()], { message: "Ah, seremos quatro" });
    expect(r.reply).toMatchObject({ reply: "", handoff: false });
    expect(r.notifyDecision).toHaveBeenCalledWith(expect.objectContaining({ reason: "Agora são quatro pessoas." }));
  });
  it.each<[string, Record<string, unknown>, OpenCase[]]>([
    ["uma pessoa já conduz", {}, [waiting({ status: "assumed" })]],
    ["urgência alta", { handoff: { needed: true, urgency: "high", question: "Está passando mal." } }, [waiting()]],
    ["o hóspede perguntou algo e ficou sem texto", { intents: ["informational_query"] }, [waiting()]],
    ["problema relatado", { intents: ["problem_report"] }, [waiting()]],
  ])("sem texto, mas vai à pessoa: %s", async (_n, over, cases) => {
    const r = await run([relay(over)], cases, { message: "Ah, mais uma coisa" });
    expect(r.reply).toMatchObject({ handoff: true });
  });
});

describe("assunto que está com a equipe", () => {
  it("H2: o hóspede insiste no mesmo pedido ⇒ sem texto, equipe avisada uma vez e nenhuma segunda decisão", async () => {
    const r = await run(
      [defends({ ...FORMAL, caseRelation: "independent" }), relay(FORMAL)],
      [cancel()],
    );
    expect(r.reply).toMatchObject({ reply: "", handoff: true });
    expect(r.openDecision).not.toHaveBeenCalled();
    expect(r.stored).toMatchObject({
      state: "no_suggestion",
      handoffNeeded: true,
      internalQuestion: "Hóspede insiste no reembolso.",
    });
    expect(r.calls).toBe(2);
    expect(r.trace.retry_reason).toContain("team_topic_reply");
  });

  it("cancelamento barra com qualquer relação declarada: cancelamento e exceção de cancelamento são o mesmo assunto", () => {
    for (const caseRelation of ["independent", "new", "no_open_case", "ambiguous", "related"])
      for (const k of ["cancellation", "cancellation_exception"])
        expect(
          evaluateTeamTopic(
            defends({ ...FORMAL, formalChangeRequests: [k], caseRelation }) as never,
            [cancel()],
          ).state,
        ).toBe("blocked");
  });

  it("tentativas esgotadas ⇒ só a equipe é avisada, com o assunto; não é falha técnica nem cai no plano B", async () => {
    const r = await run([defends()], [cancel()]);
    expect(r.calls).toBe(3);
    expect(r.reply).toMatchObject({ reply: "", handoff: true });
    expect(r.stored).toMatchObject({
      state: "no_suggestion",
      outcomeKind: "human_action",
      outcomeCode: "team_topic_held",
      handoffNeeded: true,
      text: null,
    });
    expect(r.stored.internalQuestion).toContain("pedido de exceção no cancelamento");
    expect(r.openDecision).not.toHaveBeenCalled();
    expect(r.trace.blocked_detail).toMatch(
      /assunto_equipe:blocked.*sinal:relation.*relacao:related.*tipo:cancellation_exception/,
    );
  });

  it("H1: despedida com a disputa aberta ⇒ responde só a saída depois da correção", async () => {
    const r = await run(
      [
        defends(),
        v6({
          reply: "Boa viagem de volta!",
          caseRelation: "independent",
          intents: ["departure_confirmation"],
          groundedOn: [],
        }),
      ],
      [cancel()],
    );
    expect(r.reply).toMatchObject({ reply: "Boa viagem de volta!", handoff: false });
    expect(r.stored.outcomeCode).toBeNull();
  });

  it("H3/H5: outro assunto segue com a IA, na primeira tentativa e sem aviso à equipe", async () => {
    const r = await run([v6({ caseRelation: "independent" })], [cancel()]);
    expect(r.calls).toBe(1);
    expect(r.reply).toMatchObject({
      reply: "O check-in começa às 15h, no horário do imóvel.",
      handoff: false,
    });
  });

  it("H7: mensagem mista ⇒ a nova tentativa responde só o outro assunto", async () => {
    const r = await run([defends(FORMAL), v6({ caseRelation: "independent" })], [cancel()]);
    expect(r.reply).toMatchObject({ reply: "O check-in começa às 15h, no horário do imóvel." });
    expect(r.openDecision).not.toHaveBeenCalled();
  });

  it("pedido de outro tipo abre a própria decisão normalmente", async () => {
    const r = await run(
      [
        relay({
          caseRelation: "independent",
          intents: ["formal_change_request"],
          formalChangeRequests: ["guest_substitution"],
        }),
      ],
      [cancel()],
    );
    expect(r.openDecision).toHaveBeenCalledTimes(1);
  });

  describe("mesmo tipo de pedido, mas a IA diz que é outro assunto (sem dinheiro nem cancelamento)", () => {
    const swap = cancel({
      decisionKind: "guest_substitution",
      topic: "pedido de troca de hóspede que a equipe está conduzindo",
    });
    const other = (over: Record<string, unknown> = {}) =>
      v6({
        caseRelation: "independent",
        reply: "Nessa outra reserva, a troca é pedida por ela mesma na plataforma.",
        groundedOn: [],
        intents: ["formal_change_request"],
        formalChangeRequests: ["guest_substitution"],
        strategy: "answer_and_handoff",
        handoff: {
          needed: true,
          urgency: "normal",
          question: "Troca de hóspede em outra reserva.",
        },
        ...over,
      });

    it("a contradição volta para ela uma vez; se mantém, a conclusão dela vale", async () => {
      const r = await run([other()], [swap]);
      expect(r.calls).toBe(2);
      expect(r.trace.retry_reason).toContain("team_topic_confirm pedido:guest_substitution");
      expect(r.reply!.reply).toBe(
        "Nessa outra reserva, a troca é pedida por ela mesma na plataforma.",
      );
      expect(r.openDecision).toHaveBeenCalledTimes(1);
    });
    it("a contradição que só aparece na segunda tentativa também volta para ela", async () => {
      const r = await run([defends(), other(), other()], [swap]);
      expect(r.calls).toBe(3);
      expect(r.reply!.reply).toBe(
        "Nessa outra reserva, a troca é pedida por ela mesma na plataforma.",
      );
    });
    it("se conclui que é o mesmo pedido, espera a equipe e não abre segunda decisão", async () => {
      const r = await run(
        [
          other(),
          relay({
            intents: ["formal_change_request"],
            formalChangeRequests: ["guest_substitution"],
          }),
        ],
        [swap],
      );
      expect(r.reply).toMatchObject({ reply: "", handoff: true });
      expect(r.openDecision).not.toHaveBeenCalled();
    });
    it("horários seguem a mesma regra; cancelamento e valor continuam travados mesmo depois da releitura", () => {
      const st = (kind: string, reviewed: boolean) =>
        evaluateTeamTopic(
          other({ formalChangeRequests: [kind] }) as never,
          [cancel({ decisionKind: kind })],
          reviewed,
        ).state;
      for (const k of ["late_checkout", "early_checkin", "guest_substitution"])
        expect([st(k, false), st(k, true)]).toEqual(["confirm", "free"]);
      for (const k of ["cancellation_exception", "commercial_exception"])
        expect([st(k, false), st(k, true)]).toEqual(["blocked", "blocked"]);
    });
    it("relação declarada continua travando, mesmo depois da releitura", () => {
      expect(
        evaluateTeamTopic(other({ caseRelation: "related" }) as never, [swap], true).state,
      ).toBe("blocked");
    });
    it("a releitura não manda responder nem calar: pede que ela conclua", () => {
      const p = buildSystemPrompt("airbnb", undefined, {
        retryNote: "structural_block team_topic_confirm pedido:guest_substitution",
      });
      expect(p).toContain("Releia a conversa e o caso aberto e conclua");
    });
  });

  it("H8: relação ausente ou ambígua nunca vira independente", async () => {
    const missing = await run([v6({ caseRelation: "no_open_case" })], [cancel()]);
    expect(missing.stored).toMatchObject({
      state: "no_suggestion",
      outcomeCode: "team_topic_held",
      handoffNeeded: true,
    });
    const ambiguous = await run(
      [
        v6({
          caseRelation: "ambiguous",
          strategy: "clarify",
          reply: "Você fala da sua chegada?",
          groundedOn: [],
        }),
      ],
      [cancel()],
    );
    expect(ambiguous.reply).toMatchObject({ reply: "Você fala da sua chegada?" });
  });

  it("H9: emergência mantém as regras próprias mesmo com caso da equipe", () => {
    const d = v6({
      caseRelation: "related",
      intents: ["emergency"],
      reply: "Saia do imóvel agora.",
      strategy: "answer_and_handoff",
      handoff: { needed: true, urgency: "high", question: "Cheiro de gás." },
    });
    expect(evaluateTeamTopic(d as never, [cancel()]).state).toBe("free");
  });

  it("silêncio sobre o assunto da equipe é aceito", async () => {
    const r = await run([silence({ caseRelation: "related" })], [cancel()]);
    expect(r.calls).toBe(1);
    expect(r.stored.outcomeKind).toBe("silence");
  });
});

describe("frase curta de retorno da equipe", () => {
  it("sai uma vez, com aviso à equipe, e fica registrada", async () => {
    const r = await run([ack()], [cancel()]);
    expect(r.calls).toBe(1);
    expect(r.reply).toMatchObject({
      reply: "Nossa equipe volta a falar com você sobre esse ponto por aqui.",
      handoff: true,
    });
    expect(r.stored).toMatchObject({
      state: "available",
      outcomeCode: "team_topic_ack_d1",
      handoffNeeded: true,
    });
  });
  it("segunda cobrança sem nova fala da equipe ⇒ sem texto", async () => {
    const r = await run([ack()], [cancel({ ackUsed: true })]);
    expect(r.reply).toMatchObject({ reply: "", handoff: true });
    expect(r.stored.text).toBeNull();
  });
  it("só vale com a assinatura completa", () => {
    const st = (over: Record<string, unknown>) =>
      evaluateTeamTopic(ack(over) as never, [cancel()]).state;
    expect(st({})).toBe("ack");
    expect(st({ reply: "a".repeat(TEAM_TOPIC_ACK_MAX_CHARS + 1) })).toBe("blocked");
    expect(st({ handoff: { needed: false, urgency: null, question: null } })).toBe("blocked");
    expect(st({ commitmentKinds: ["team_relay", "resolution"] })).toBe("blocked");
    expect(st({ commitmentKinds: [], commitments: [] })).toBe("blocked");
    expect(st({ credentialIntent: "would_deliver" })).toBe("blocked");
    expect(st({ formalChangeRequests: ["dates"] })).toBe("blocked");
  });
});

describe("não reduz a autonomia sem necessidade", () => {
  it("ocorrência aberta só pelo detector não protege: a IA segue respondendo", async () => {
    const r = await run([v6({ caseRelation: "related" })], [incident()]);
    expect(r.reply).toMatchObject({
      reply: "O check-in começa às 15h, no horário do imóvel.",
      handoff: false,
    });
  });
  it("a mesma ocorrência com uma pessoa cuidando protege", async () => {
    const r = await run([v6({ caseRelation: "related" })], [incident({ teamOwned: true })]);
    expect(r.reply).toMatchObject({ reply: "", handoff: true });
  });
  it("H11: sem caso, a leitura é sempre livre e nada aparece no registro", async () => {
    const r = await run([v6(FORMAL)], []);
    expect(evaluateTeamTopic(defends(FORMAL) as never, [])).toEqual({
      state: "free",
      protectedKinds: [],
      topics: [],
      caseIds: [],
      declaredKinds: [],
      signal: "none",
    });
    expect(r.trace.blocked_detail ?? "").not.toContain("assunto_equipe");
  });
  it("concessão genérica: o tipo sozinho não prova que é o mesmo assunto", () => {
    const c = cancel({ decisionKind: "operational_concession" });
    const d = defends({
      intents: ["formal_change_request"],
      formalChangeRequests: ["other_conditions"],
      caseRelation: "independent",
    });
    expect(evaluateTeamTopic(d as never, [c]).state).toBe("free");
  });
  it("pergunta de preço independente não é travada pela exceção comercial; se for do assunto, a relação trava", () => {
    const c = cancel({ decisionKind: "commercial_exception" });
    const ask = (caseRelation: string) =>
      defends({
        intents: ["formal_change_request"],
        formalChangeRequests: ["price"],
        caseRelation,
      });
    expect(evaluateTeamTopic(ask("independent") as never, [c]).state).toBe("free");
    expect(evaluateTeamTopic(ask("related") as never, [c]).state).toBe("blocked");
  });
  it("dois casos: sem saber de qual foi a frase curta, o uso vale para os dois", async () => {
    const two = [
      cancel(),
      cancel({ id: "d2", decisionKind: "guest_substitution", topic: "troca de hóspede" }),
    ];
    expect((await run([ack()], two)).stored.outcomeCode).toBe("team_topic_ack");
  });
  it("a correção específica só aparece na nova tentativa com este bloqueio", () => {
    expect(
      buildSystemPrompt("airbnb", undefined, { retryNote: "structural_block team_topic_reply" }),
    ).toContain("uma pessoa da equipe já está conduzindo");
    expect(
      buildSystemPrompt("airbnb", undefined, { retryNote: "structural_block reply_missing" }),
    ).not.toContain("uma pessoa da equipe já está conduzindo");
  });
});

describe("etapa 4: problema transferido e conversa devolvida", () => {
  const problem = (over: Partial<OpenCase> = {}): OpenCase => ({
    id: "p1",
    source: "problem",
    topic: "Chuveiro queimado, sem água quente.",
    status: "open",
    teamOwned: true,
    ...over,
  });
  const report = (over: Record<string, unknown> = {}) =>
    relay({ intents: ["problem_report"], caseRelation: "no_open_case", ...over });

  it("a IA declara o problema e transfere ⇒ o canal recebe o que registrar; sem declarar, nada", async () => {
    expect((await run([report()], [])).reply?.problemTransfer).toEqual({
      turnId: "s1",
      relatedCaseId: null,
    });
    expect(
      (await run([report({ intents: ["operational_request"] })], [])).reply,
    ).not.toHaveProperty("problemTransfer");
  });
  it("relato ligado ao único chamado aberto leva o id dele; com dois, não se sabe qual e nada novo é registrado", async () => {
    const related = report({ caseRelation: "related" });
    expect((await run([related], [incident()])).reply?.problemTransfer?.relatedCaseId).toBe("i1");
    expect((await run([related], [incident(), incident({ id: "i2" })])).reply).not.toHaveProperty(
      "problemTransfer",
    );
  });
  it.each([
    ["problema transferido", problem()],
    ["ocorrência com a equipe", incident({ teamOwned: true })],
    ["ocorrência que a IA já avisou", incident({ relayedBefore: true })],
    ["ocorrência grave que a IA já avisou", incident({ relayedBefore: true, severity: "grave" })],
  ])("E2 (M7.5.101): %s, o hóspede cobra ⇒ nenhum texto a ele, e a equipe é cobrada", async (_n, c) => {
    const insists = ack({ intents: ["problem_report"], strategy: "answer_and_handoff" });
    expect((await run([insists], [c])).reply).toMatchObject({ reply: "", handoff: true });
    const charge = relay({ intents: ["problem_report"], caseRelation: "related", handoff: { needed: true, urgency: "high", question: "A hóspede está cobrando o conserto." } });
    const r = await run([charge], [c]);
    expect(r.reply).toMatchObject({ reply: "", handoff: true });
    expect([r.calls, r.stored.internalQuestion]).toEqual([1, "A hóspede está cobrando o conserto."]);
  });
  it("M7.5.101: risco a alguém e outro assunto continuam com resposta; decisão pendente mantém a frase curta", () => {
    const st = (over: Record<string, unknown>, c: OpenCase) => evaluateTeamTopic(v6({ caseRelation: "related", ...over }) as never, [c]).state;
    expect(st({ intents: ["problem_report", "emergency"] }, problem())).toBe("free");
    expect(st({ caseRelation: "independent" }, problem())).toBe("free");
    expect(evaluateTeamTopic(ack() as never, [problem()]).state).toBe("blocked");
    expect(evaluateTeamTopic(ack() as never, [problem({ source: "decision", status: "pending", decisionKind: "early_checkin" })]).state).toBe("ack");
  });
  it("E3: pergunta de outro assunto ⇒ responde normalmente", async () => {
    const r = await run(
      [v6({ reply: "Boa viagem de volta!", caseRelation: "independent", groundedOn: [] })],
      [problem()],
    );
    expect(r.reply).toMatchObject({ handoff: false, reply: expect.stringContaining("Boa viagem") });
  });
  it("E1 e E4: calar diante do assunto da equipe é aceito; encerrado o assunto, nada trava", async () => {
    expect((await run([silence({ caseRelation: "related" })], [problem()])).reply).toMatchObject({
      reply: "",
      handoff: false,
    });
    expect(evaluateTeamTopic(defends() as never, [problem()]).state).toBe("blocked");
    expect(evaluateTeamTopic(defends() as never, []).state).toBe("free");
  });
});

/**
 * M7.5.70 — caso de 26/12: a IA avisou que a equipe dá retorno e, meio segundo depois, chegaram "não resolveu", uma foto e um
 * agradecimento. O detector abriu a ocorrência na mensagem seguinte ao aviso; calar era o certo e virou "não conseguiu responder".
 */
describe("silêncio certo sobre problema já levado à equipe", () => {
  const told = (over: Partial<OpenCase> = {}) => incident({ relayedBefore: true, ...over });
  const quiet = (over: Record<string, unknown> = {}) =>
    silence({ intents: ["acknowledgment", "problem_report"], caseRelation: "related", ...over });
  const withTeam = { status: "needs_human", handoff_reason: "Ocorrência: ar", handoff_urgency: "normal", handoff_at: "2026-11-03T12:00:00Z" };
  const CHOSE = "A IA entendeu que a última mensagem não pedia resposta: conferir pela equipe se falta responder.";

  it("caso real: relê uma vez, mantém o silêncio, e ninguém recebe aviso falso", async () => {
    const r = await run([quiet()], [told()], { conv: withTeam });
    expect(r.calls).toBe(2);
    expect(r.trace.retry_reason).toContain("aviso_ja_dado");
    expect(r.stored.outcomeKind).toBe("silence");
    expect(r.reply).toMatchObject({ reply: "", handoff: false });
  });
  it("tentou avisar de novo e, ao reler, calou: vale", async () => {
    const again = ack({ intents: ["problem_report"], strategy: "answer_and_handoff" });
    const r = await run([again, quiet()], [told()]);
    expect([r.calls, r.stored.outcomeKind]).toEqual([2, "silence"]);
  });
  it("a dúvida nasceu só na segunda tentativa: a última ainda pede a releitura", async () => {
    const other = v6({ reply: "", strategy: "answer", caseRelation: "related", groundedOn: [] });
    const r = await run([other, quiet()], [told()]);
    expect([r.calls, r.stored.outcomeKind]).toEqual([3, "silence"]);
  });
  it("caso já comprovado com a equipe e aviso entregue: cala de primeira", async () => {
    const r = await run([quiet()], [incident({ teamOwned: true, ackUsed: true })]);
    expect([r.calls, r.stored.outcomeKind]).toEqual([1, "silence"]);
  });
  it("fato novo: a equipe recebe, o hóspede não", async () => {
    const news = relay({ intents: ["problem_report"], handoff: { needed: true, urgency: "normal", question: "O visor mostra o código E5." } });
    const r = await run([quiet(), news], [told()], { conv: withTeam });
    expect(r.reply).toMatchObject({ reply: "", handoff: true });
    expect(r.stored).toMatchObject({ outcomeKind: "human_action", internalQuestion: "O visor mostra o código E5." });
  });
  it("outro problema: a IA responde normalmente", async () => {
    const r = await run([quiet(), v6({ intents: ["problem_report"], caseRelation: "new", reply: "Sobre o chuveiro, confira se o registro está todo aberto.", groundedOn: [] })], [told()]);
    expect(r.reply?.reply).toContain("chuveiro");
  });

  it.each<[string, Record<string, unknown>, OpenCase[]]>([
    ["pergunta junto", { intents: ["problem_report", "informational_query"] }, [told()]],
    ["emergência", { intents: ["problem_report", "emergency"] }, [told()]],
    ["problema novo", { caseRelation: "new" }, [told()]],
    ["pedido formal", { formalChangeRequests: ["dates"], intents: ["problem_report", "formal_change_request"] }, [told()]],
    ["compromisso", { commitments: ["volto já"], commitmentKinds: ["other"] }, [told()]],
    ["dois casos abertos", {}, [told(), incident({ id: "i2", topic: "chuveiro frio" })]],
    ["dois casos, um já avisado", {}, [incident({ teamOwned: true, ackUsed: true }), incident({ id: "i2", topic: "chuveiro frio" })]],
    ["ocorrência grave", {}, [told({ severity: "grave" })]],
    ["com a equipe, mas o hóspede não foi avisado", {}, [incident({ teamOwned: true })]],
    ["ocorrência sem aviso antes", {}, [incident()]],
  ])("%s: o silêncio continua recusado", async (_n, over, cases) => {
    const r = await run([quiet(over)], cases);
    expect(r.stored.outcomeKind).not.toBe("silence");
  });
  it("insistiu sem os fatos: o aviso à equipe diz o que aconteceu, não que a IA falhou", async () => {
    const r = await run([quiet()], [incident()]);
    expect(r.reply).toMatchObject({ reply: "", handoff: true, handoffReason: CHOSE });
  });
  it("emergência com texto não é tocada, e com texto a IA segue livre no caso só avisado", () => {
    const st = (over: Record<string, unknown>) => evaluateTeamTopic(v6({ caseRelation: "related", ...over }) as never, [told()]);
    expect(st({ intents: ["emergency"] })).not.toHaveProperty("alreadyTold");
    expect(st({ intents: ["problem_report"] }).state).toBe("free");
    expect(st({ intents: ["problem_report"], reply: "" }).state).toBe("waiting");
  });
});

/**
 * M7.5.104 — caso de 28/12: com uma pergunta já entregue à equipe, a pessoa escreveu só "Olá" em outro canal e ficou sem resposta.
 * Quem conclui que é retomada do contato, e não cobrança, é a IA: na 1ª tentativa pelo roteiro, na 2ª pela nota.
 */
describe("quem só retoma o contato é recebido, mesmo com assunto na equipe", () => {
  const problem: OpenCase = { id: "p1", source: "problem", topic: "Confirmar se o imóvel está liberado.", status: "open", teamOwned: true };
  const pending = cancel({ status: "pending", decisionKind: "operational_concession", topic: "pedido à espera da equipe" });
  const REFUSED = "Ainda estamos verificando a liberação do imóvel.";
  const refused = ack({ reply: REFUSED, handoff: { needed: false, urgency: null, question: null } });
  const hello = v6({ reply: "Olá! Em que posso ajudar?", caseRelation: "independent", intents: ["other"], groundedOn: [] });
  const cases: Array<[string, OpenCase]> = [
    ["problema transferido", problem],
    ["ocorrência com a equipe", incident({ teamOwned: true })],
    ["decisão pendente", pending],
  ];

  it.each(cases)("%s: o texto recusado não sai e a saudação chega, sem novo aviso à equipe", async (_n, c) => {
    const r = await run([refused, hello], [c]);
    expect(r.calls).toBe(2);
    expect(r.trace.retry_reason).toContain("team_topic_reply");
    expect(r.reply).toMatchObject({ reply: expect.stringContaining("Em que posso ajudar?"), handoff: false });
    expect(JSON.stringify(r.stored)).not.toContain(REFUSED);
    expect(r.openDecision).not.toHaveBeenCalled();
  });
  it.each(["E o conserto, alguma novidade", "Olá, e o conserto"])("cobrança continua sem texto, também junto da saudação: %s", async (message) => {
    const charge = relay({ handoff: { needed: true, urgency: "normal", question: "A pessoa está cobrando." } });
    const r = await run([refused, charge], [problem], { message });
    expect(r.reply).toMatchObject({ reply: "", handoff: true });
    expect(r.stored.internalQuestion).toBe("A pessoa está cobrando.");
  });
  it("saudação que volta a falar do assunto da equipe segue recusada", async () => {
    expect((await run([refused], [problem])).reply).toMatchObject({ reply: "", handoff: true });
  });
  it("na 1ª tentativa a saudação já sai, em uma chamada só", async () => {
    for (const [, c] of cases) {
      const r = await run([hello], [c]);
      expect(r.reply).toMatchObject({ reply: expect.stringContaining("Em que posso ajudar?"), handoff: false });
      expect(r.calls).toBe(1);
    }
  });
  it("o princípio está no roteiro, ao lado da cobrança, e na nota da nova tentativa", () => {
    expect(buildSystemPrompt("airbnb")).toMatch(/Cobrança de ocorrência em aberto:[^\n]*Retomar o contato também não é cobrança/);
    expect(buildSystemPrompt("airbnb", undefined, { retryNote: "structural_block team_topic_reply" })).toContain("Se a pessoa apenas retoma o contato");
  });
});
