/**
 * Caso Murilo (03/12/2026, "Apartamento em Foz do Iguaçu!", Rua Ataláia 312): "o espaço livre é compartilhado (piscina,
 * área aberta)?" recebeu "não tenho a confirmação no cadastro". Esta bateria cobre:
 *  1. cluster por endereço: unidades da mesma conta no mesmo endereço ⇒ áreas externas de uso comum;
 *  2. cenário Murilo: o modelo recebe ctx:complexo (compartilhada) e o princípio de estrutura; jargão de sistema volta
 *     como nova tentativa;
 *  3. venda consultiva: query_portfolio filtra pela comodidade e diz a natureza das áreas externas da alternativa;
 *  4. confirmação de fato com botões: decisão do modelo, abertura do cartão, resposta ao hóspede e aprendizado.
 */
import { describe, expect, it, vi } from "vitest";
import {
  addressKey,
  buildPropertyComplex,
  type ComplexUnit,
} from "@/lib/guest-ai/property-complex";
import { composeTurnPrompt } from "@/lib/guest-ai/composer";
import { normalizeHistory } from "@/lib/guest-ai/history";
import { SECRET_SCRUBBER } from "@/lib/guest-ai/secret-scrub";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import { hasSacJargon } from "@/lib/guest-ai/validation/commitment-text";
import { parseDecision } from "@/lib/guest-ai/orchestrator/decision";
import { isInformationOnlyHandoff } from "@/lib/guest-ai/orchestrator/handoff-scope";
import { queryPortfolio } from "@/lib/guest-ai/tools/portfolio-search";
import type { PortfolioListing } from "@/lib/guest-ai/tools/contracts";
import {
  decisionRecordText,
  factQuestionOf,
  FACT_QUESTION_PREFIX,
  visibleDecisionOptions,
} from "@/lib/guest-ai-decision";
import {
  decideHumanDecision,
  factLearningStatement,
  openHumanDecision,
  type DecisionDb,
} from "@/lib/guest-ai-decision.server";
import {
  decidedFact,
  fallbackDecisionReply,
  type DecisionReplyInput,
} from "@/lib/guest-ai-decision-reply.server";
import { evaluateCandidate } from "@/lib/guest-ai/learning/learning";
import { CONV, MSG, conversationContext, row } from "@/lib/guest-ai/__tests__/helpers/b21-fixtures";
import { v6 } from "@/lib/guest-ai/__tests__/helpers/b23-chain";

// unidades reais da conta no endereço (produção, 03/12/2026)
const ATALAIA: ComplexUnit[] = [
  {
    id: "782d",
    name: "Apartamento em Foz do Iguaçu!",
    address: "Rua Ataláia, 312, Studio, CEP 85855-715",
    city: "Foz do Iguaçu",
  },
  {
    id: "198a",
    name: "Studio n° 3 com Piscina Compartilhada",
    address: "Rua Ataláia, 312, CEP 85855-715",
    city: "Foz do Iguaçu",
  },
  {
    id: "5c17",
    name: "Studio n° 4 Natureza Próx. a Corredor Turístico",
    address: "Rua Ataláia, 312, Studio n° 4, CEP 85855-715",
    city: "Foz do Iguaçu",
  },
  {
    id: "7101",
    name: "Suíte em Pousada com Macaquinhos ao Arredor",
    address: "Rua Ataláia, 312, CEP 85855-715",
    city: "Foz do Iguaçu",
  },
  {
    id: "outra",
    name: "Casa Completa em Bairro Residencial",
    address: "Rua das Flores, 90",
    city: "Foz do Iguaçu",
  },
];

describe("1 · cluster por endereço", () => {
  it("rua + número + cidade, sem complemento, acento ou caixa", () => {
    expect(addressKey("Rua Ataláia, 312, Studio n° 4, CEP 85855-715", "Foz do Iguaçu")).toBe(
      addressKey("rua atalaia, 312", "FOZ DO IGUAÇU"),
    );
    expect(addressKey("Rua Ataláia 312", "Foz do Iguaçu")).toBe(
      addressKey("Rua Ataláia, 312", "Foz do Iguaçu"),
    );
    expect(addressKey("Rua Ataláia, 313", "Foz do Iguaçu")).not.toBe(
      addressKey("Rua Ataláia, 312", "Foz do Iguaçu"),
    );
    expect(addressKey("Rua Ataláia, 312", "Cascavel")).not.toBe(
      addressKey("Rua Ataláia, 312", "Foz do Iguaçu"),
    );
    expect(addressKey("Rua sem número", "Foz do Iguaçu")).toBeNull();
    expect(addressKey(null, "Foz")).toBeNull();
  });

  it("o imóvel genérico herda a natureza compartilhada declarada pela unidade vizinha", () => {
    const c = buildPropertyComplex(ATALAIA[0]!, ATALAIA)!;
    expect(c).toMatchObject({
      units: 4,
      outdoorAreas: "compartilhada",
      sharedSource: "Studio n° 3 com Piscina Compartilhada",
    });
    expect(c.otherNames).toHaveLength(3);
    expect(c.otherNames).not.toContain("Casa Completa em Bairro Residencial");
  });

  it("unidade única no endereço ⇒ sem complexo; várias sem declaração ⇒ múltiplas unidades; piscina privativa declarada vence", () => {
    expect(buildPropertyComplex(ATALAIA[4]!, ATALAIA)).toBeNull();
    const plain = ATALAIA.filter((u) => u.id !== "198a");
    expect(buildPropertyComplex(plain[0]!, plain)!.outdoorAreas).toBe("multiplas_unidades");
    const priv = { ...ATALAIA[0]!, shortDescription: "Casa com piscina privativa e churrasqueira" };
    expect(buildPropertyComplex(priv, [priv, ...ATALAIA.slice(1)])!.outdoorAreas).toBe(
      "privativa_declarada",
    );
  });
});

describe("2 · cenário Murilo (o que o modelo recebe)", () => {
  const complex = buildPropertyComplex(ATALAIA[0]!, ATALAIA)!;
  const compose = () =>
    composeTurnPrompt(
      {
        context: conversationContext({
          phase: "inquiry",
          stay: null,
          property: {
            id: "782d",
            tenantId: "t1",
            name: "Apartamento em Foz do Iguaçu!",
            timezone: "America/Sao_Paulo",
            listingFacts: null,
            complex,
          },
        }),
        history: normalizeHistory(
          [
            row({
              id: MSG,
              created_at: "2026-12-03T20:00:00Z",
              content: "O espaço livre é compartilhado? (piscina, área aberta)",
            }),
          ],
          {
            conversationId: CONV,
            currentMessageId: MSG,
          },
        ),
      },
      { guard: SECRET_SCRUBBER },
    );

  it("ctx:complexo com 4 unidades, natureza compartilhada, interior privativo e sem endereço", () => {
    const r = compose();
    if (r.kind !== "prompt") throw new Error("composição recusada");
    const user = r.prompt.messages[0]!.content;
    expect(user).toContain('"id":"ctx:complexo"');
    expect(user).toContain('"natureza_areas_externas":"compartilhada"');
    expect(user).toContain('"acomodacao_interna":"privativa_da_reserva"');
    expect(user).toContain("Studio n° 3 com Piscina Compartilhada");
    expect(user).not.toContain("Ataláia");
  });

  it("o roteiro ensina a inferência de estrutura e proíbe a fala de banco de dados", () => {
    const sys = buildSystemPrompt("airbnb");
    expect(sys).toMatch(/interior da acomodação reservada é sempre privativo/);
    expect(sys).toMatch(
      /de uso comum entre os hóspedes do local quando a natureza é compartilhada ou multiplas_unidades, salvo privativa_declarada/,
    );
    expect(sys).toMatch(/nada que fale de cadastro, sistema ou registros/);
  });

  it("'não tenho a confirmação no cadastro' e variações voltam como nova tentativa; frases legítimas não", () => {
    for (const t of [
      "O interior é exclusivo, mas não tenho a confirmação no cadastro se a piscina é compartilhada.",
      "Isso não consta no nosso sistema.",
      "Vou verificar nos registros.",
      "Nos meus registros não aparece garagem.",
    ])
      expect(hasSacJargon(t), t).toBe(true);
    for (const t of [
      "A piscina e a área externa são de uso comum entre os studios do local; o apartamento é só seu.",
      "O sistema de aquecimento é a gás.",
      "Fico feliz em confirmar: tem ar-condicionado.",
    ])
      expect(hasSacJargon(t), t).toBe(false);
  });
});

describe("3 · venda consultiva por comodidade", () => {
  const listing = (over: Partial<PortfolioListing>): PortfolioListing => ({
    name: "Casa",
    url: "https://www.airbnb.com.br/rooms/1668251215421954022",
    checkin: "2026-12-10",
    checkout: "2026-12-13",
    nights: 3,
    exactPeriod: true,
    minNights: 2,
    maxGuests: 6,
    bedrooms: 2,
    bathrooms: 2,
    amenities: ["Wi-Fi"],
    sameOwner: true,
    avgNightly: null,
    ...over,
  });
  it("pedido de piscina: só alternativas com piscina, e a casa sem vizinhos tem áreas externas só da reserva", async () => {
    const port = async () => [
      listing({
        name: "Casa com Piscina",
        allAmenities: ["Wi-Fi", "Piscina", "Churrasqueira"],
        complex: null,
      }),
      listing({
        name: "Studio n° 4",
        url: "https://www.airbnb.com.br/rooms/1668251215421954023",
        allAmenities: ["Piscina"],
        complex: { units: 4, outdoorAreas: "compartilhada" },
      }),
      listing({
        name: "Apê Centro",
        url: "https://www.airbnb.com.br/rooms/1668251215421954024",
        allAmenities: ["Wi-Fi"],
      }),
    ];
    const args = queryPortfolio.parse({
      checkin: "2026-12-10",
      checkout: "2026-12-13",
      amenity: "piscina",
    })!;
    expect(args.amenity).toBe("piscina");
    const r = (await queryPortfolio.execute(
      args,
      { portfolio: port, today: "2026-12-03" } as never,
      { http: null as never, signal: new AbortController().signal },
    )) as unknown as {
      resultados: Array<{ nome: string; areas_externas: { natureza: string } }>;
    };
    expect(r.resultados.map((x) => x.nome)).toEqual(["Casa com Piscina", "Studio n° 4"]);
    expect(r.resultados[0]!.areas_externas.natureza).toBe("unidade_unica_no_endereco");
    expect(r.resultados[1]!.areas_externas.natureza).toBe("compartilhada");
  });
  it("o roteiro manda consultar o portfólio por comodidade e descrever a alternativa com os dados dela", () => {
    const sys = buildSystemPrompt("airbnb");
    expect(sys).toMatch(/uma comodidade que ele não tem ou não tem do jeito pedido/);
    expect(sys).toMatch(/com os dados dela que a consulta devolveu/);
    expect(queryPortfolio.spec.description).toMatch(/uma comodidade que ele não tem ou não tem do jeito pedido/);
  });
});

// ─────────────── 4 · confirmação de fato com botões ───────────────
type Rows = Record<string, Array<Record<string, unknown>>>;
function fakeDb(
  rows: Rows,
  rpc: (fn: string, args: Record<string, unknown>) => { data?: unknown },
) {
  const calls: Array<{ fn: string; args: Record<string, unknown> }> = [];
  const db: DecisionDb = {
    from(table: string) {
      const filters: Array<[string, unknown]> = [];
      const match = () => (rows[table] ?? []).filter((r) => filters.every(([k, v]) => r[k] === v));
      const q: Record<string, unknown> = {
        select: () => q,
        eq: (k: string, v: unknown) => (filters.push([k, v]), q),
        gt: () => q,
        neq: () => q,
        in: () => q,
        order: () => q,
        limit: () => Promise.resolve({ data: match(), error: null }),
        maybeSingle: () => Promise.resolve({ data: match()[0] ?? null, error: null }),
        update: () => q,
        then: (res: (v: unknown) => unknown) =>
          Promise.resolve({ data: match(), error: null }).then(res),
      };
      return q;
    },
    rpc(fn, args) {
      calls.push({ fn, args });
      return Promise.resolve({ data: rpc(fn, args).data ?? null, error: null });
    },
  };
  return { db, calls };
}

/** Botões gravados de uma confirmação de fato. */
const factOptions = (labels: string[]) => [
  ...labels.map((label, i) => ({ id: `fact${i + 1}`, label, variant: "secondary" as const, ai_intent: "approve" as const })),
  { id: "assume", label: "Eu Assumo a Conversa", variant: "assume" as const, ai_intent: "assume" as const },
];
const fact = (question: string, labels: string[], extra = {}) => ({ subject: "property_fact", question, options: labels.map((text) => ({ effect: "inform", text })), ...extra });
const opt = (text: string) => ({ effect: "inform" as const, text, time: null, inMinutes: null });

describe("4 · confirmação de fato com botões", () => {
  const decision = (teamDecision: unknown) => parseDecision({ ...v6(), teamDecision } as never);

  it("decisão do modelo: pergunta curta + 2 a 3 respostas distintas; qualquer desvio vira null sem derrubar a resposta", () => {
    const ok = decision(fact("A tomada do quarto é 110V ou 220V?", ["110V", "220V"]));
    expect(ok.ok && ok.decision.teamDecision).toEqual({ subject: "property_fact", question: "A tomada do quarto é 110V ou 220V?", options: [opt("110V"), opt("220V")] });
    const q = "A tomada é 110V ou 220V?";
    for (const bad of [fact("ok?", ["a", "b"]), fact(q, ["110V"]), fact(q, ["110V", "110v"]), fact(q, ["a", "b", "c", "d"]), fact(q, ["110V", "220V"], { extra: 1 }), "texto"]) {
      const r = decision(bad);
      const t = r.ok ? r.decision.teamDecision : undefined;
      expect(t === null || !!(t && (t.question === null || t.options === null)), JSON.stringify(bad)).toBe(true);
    }
  });

  it("a pergunta à equipe mantém o encaminhamento (a trava de dúvida informativa não o descarta)", () => {
    const r = decision(fact("A piscina é só da unidade?", ["Só da unidade", "Compartilhada"]));
    if (!r.ok) throw new Error("decisão inválida");
    const d = {
      ...r.decision,
      intents: ["informational_query"],
      handoff: { needed: true, question: "x", urgency: "normal" as const },
      reply: "Já estou confirmando.",
      commitments: [],
    };
    expect(isInformationOnlyHandoff(d as never)).toBe(false);
  });

  it("abre UM cartão com as respostas como botões + 'Eu Assumo', pela RPC oficial", async () => {
    const f = fakeDb(
      {
        property_chat_conversations: [{ id: "c1", property_id: "p1" }],
        properties: [{ id: "p1", owner_id: "t1" }],
      },
      (fn) => (fn === "guest_ai_decision_open" ? { data: { result: "opened", id: "d9" } } : {}),
    );
    const r = await openHumanDecision(
      {
        conversationId: "c1",
        triggerMessageId: "m1",
        formalChangeRequests: [],
        internalQuestion: null,
        teamDecision: { subject: "property_fact", question: "A piscina é só da unidade?", options: [opt("Só da unidade"), opt("Compartilhada")] },
      },
      { db: f.db, record: async () => undefined },
    );
    expect(r).toMatchObject({ opened: true, id: "d9", kind: "fact_confirmation" });
    const args = f.calls.find((c) => c.fn === "guest_ai_decision_open")!.args;
    expect(args).toMatchObject({
      p_kind: "fact_confirmation",
      p_question_text: `${FACT_QUESTION_PREFIX}A piscina é só da unidade?`,
      p_tenant_id: "t1",
    });
    expect(
      (args.p_options as Array<{ id: string; label: string }>).map((o) => [o.id, o.label]),
    ).toEqual([
      ["opt1", "Só da unidade"],
      ["opt2", "Compartilhada"],
      ["assume", "Eu Assumo a Conversa"],
    ]);
  });

  it("pergunta ou resposta com cara de segredo não abre cartão", async () => {
    const f = fakeDb(
      {
        property_chat_conversations: [{ id: "c1", property_id: "p1" }],
        properties: [{ id: "p1", owner_id: "t1" }],
      },
      () => ({}),
    );
    const r = await openHumanDecision(
      {
        conversationId: "c1",
        triggerMessageId: "m1",
        formalChangeRequests: [],
        internalQuestion: null,
        teamDecision: { subject: "property_fact", question: "A senha do cofre é 4471 ou 4472?", options: [opt("senha 4471"), opt("senha 4472")] },
      },
      { db: f.db, record: async () => undefined },
    );
    expect(r.opened).toBe(false);
    expect(f.calls).toEqual([]);
  });

  it("o clique: resposta única ao hóspede com o fato escolhido + aprendizado do imóvel", async () => {
    const options = factOptions(["110V", "220V"]);
    const row = {
      id: "d9",
      property_id: "p1",
      conversation_id: "c1",
      trigger_message_id: "m1",
      kind: "fact_confirmation",
      question_text: `${FACT_QUESTION_PREFIX}A tomada do quarto é 110V ou 220V?`,
      options,
      status: "decided",
      decided_option_id: "fact2",
      decided_by: "u1",
      decided_at: null,
      ai_reply_status: "pending",
      ai_reply_message_id: null,
      created_at: "2026-12-03T20:00:00Z",
    };
    const f = fakeDb(
      {
        guest_ai_human_decisions: [row],
        property_chat_conversations: [
          {
            id: "c1",
            property_id: "p1",
            guest_name: "Murilo",
            guest_session_id: "airbnb:t1",
            reservation_id: null,
            status: "needs_human",
          },
        ],
        properties: [
          {
            id: "p1",
            name: "Apartamento",
            owner_id: "t1",
            checkout_time: "11:00",
            checkin_time: "15:00",
          },
        ],
        property_chat_messages: [
          { id: "m1", conversation_id: "c1", content: "A tomada é 110 ou 220?" },
        ],
      },
      (fn) =>
        fn === "guest_ai_decision_claim"
          ? { data: { result: "claimed", id: "d9", kind: "fact_confirmation", option: options[1] } }
          : fn === "guest_ai_decision_mark_reply"
            ? { data: { result: "marked" } }
            : {},
    );
    const reply = vi.fn(async (i: DecisionReplyInput) => ({
      text: `Pode usar: ${i.factAnswer}.`,
      source: "model" as const,
    }));
    const deliver = vi.fn(async () => "msg-1");
    const learnFact = vi.fn(async () => undefined);
    const r = await decideHumanDecision(
      { decisionId: "d9", optionId: "fact2", userId: "u1" },
      {
        db: f.db,
        reply,
        deliver,
        learnFact,
        topic: async () => ({ verdict: "not_answered" }) as never,
      },
    );
    expect(r).toEqual({ ok: true, outcome: "replied", replySource: "model" });
    expect(reply.mock.calls[0]![0]).toMatchObject({
      kind: "fact_confirmation",
      factQuestion: "A tomada do quarto é 110V ou 220V?",
      factAnswer: "220V",
    });
    expect(deliver).toHaveBeenCalledWith(expect.objectContaining({ text: "Pode usar: 220V." }));
    expect(learnFact).toHaveBeenCalledWith({
      decisionId: "d9",
      propertyId: "p1",
      userId: "u1",
      question: "A tomada do quarto é 110V ou 220V?",
      answer: "220V",
    });
  });

  it("textos: fato decidido, resposta padrão, registro na conversa e frase de aprendizado aceita pelas travas", () => {
    const i = {
      kind: "fact_confirmation",
      intent: "approve",
      factQuestion: "A piscina é só da unidade?",
      factAnswer: "Compartilhada",
      guestName: "Murilo Silva",
    } as DecisionReplyInput;
    expect(decidedFact(i)).toMatch(/Resposta: Compartilhada/);
    expect(fallbackDecisionReply(i)).toBe("Oi, Murilo! Sobre o que você perguntou: Compartilhada.");
    const options = factOptions(["Só da unidade", "Compartilhada"]);
    expect(visibleDecisionOptions(options).map((o) => o.label)).toEqual([
      "Só da unidade",
      "Compartilhada",
    ]);
    expect(
      decisionRecordText({
        kind: "fact_confirmation",
        options,
        decided_option_id: "fact2",
        status: "decided",
      }),
    ).toBe("Detalhe confirmado: **Compartilhada**");
    expect(factQuestionOf(`${FACT_QUESTION_PREFIX}A piscina é só da unidade?`)).toBe(
      "A piscina é só da unidade?",
    );
    const statement = factLearningStatement("A piscina é só da unidade?", "Compartilhada");
    expect(statement).toBe("A piscina é só da unidade? Compartilhada.");
    expect(
      evaluateCandidate({
        propertyId: "p1",
        category: "duvidas_frequentes",
        statement,
        evidence: {
          source: "team_instruction",
          propertyId: "p1",
          refs: ["decision:d9"],
          closed: true,
        } as never,
      }).ok,
    ).toBe(true);
  });

  it("o roteiro limita a pergunta ao que nenhuma fonte resolve", () => {
    const sys = buildSystemPrompt("airbnb");
    expect(sys).toMatch(/Quando nenhuma regra responde e o próximo passo depende de uma decisão ou de um fato que só a equipe tem/);
    expect(sys).toMatch(/Não use teamDecision para o que o contexto ou o conhecimento geral respondem/);
  });
});
