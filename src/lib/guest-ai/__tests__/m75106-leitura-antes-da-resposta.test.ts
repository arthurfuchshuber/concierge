/** M7.5.106, etapa 2: a leitura vem antes da resposta, só mede, e desligada não deixa rastro no contrato. */
import { describe, expect, it } from "vitest";
import {
  DECISION_FORMAT_SPEC,
  DECISION_FORMAT_SPEC_V7,
  DECISION_FORMAT_SPEC_V8,
  parseDecision,
  parseDecisionText,
} from "@/lib/guest-ai/orchestrator/decision";
import {
  interpretationEnabled,
  TEAM_WHYS,
  withInterpretation,
} from "@/lib/guest-ai/orchestrator/interpretation";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import type { ProviderOutcome, ProviderRequest } from "@/lib/guest-ai/llm/providers/types";
import { generateGuestAiTurn, type GenerationTrace } from "@/lib/guest-ai/turn/generate.server";
import { ctx, history, turn, v6 } from "./helpers/b23-chain";
import { okJson } from "./helpers/turn-provider";

const base = {
  strategy: "answer",
  reply: "Pode sim, só deixe a porta trancada.",
  handoff: { needed: false, question: null, urgency: null },
  caseRelation: "no_open_case",
  groundedOn: [],
  missingInformation: [],
  capabilityNeeds: [],
  credentialIntent: "none",
  commitments: [],
  shouldReply: true,
  intents: ["informational_query"],
  formalChangeRequests: [],
  hospitalityMilestone: null,
  speakerName: null,
  commitmentKinds: [],
  promisedTimes: [],
  guestEtas: [],
  milestoneQuote: null,
  visualDiagnosis: null,
};
const reading = {
  requests: [
    {
      excerpt: "podemos deixar as chaves na porta por dentro?",
      known: "combinado simples",
      unknown: null,
    },
  ],
  context_only: ["pretendemos sair amanhã às 6h"],
};
const team = { subject: "other", question: "Podemos trocar o sofá da sala?", options: null };
const on = { interpretation: true } as const;
const code = (raw: unknown) => {
  const r = parseDecision(raw, on);
  return r.ok ? r.interpretationCode : r.error.code;
};

describe("chave desligada", () => {
  it("só o valor exato liga", () => {
    expect(
      [undefined, "", "ON", "true", " on"].map((v) =>
        interpretationEnabled({ GUEST_AI_INTERPRETATION: v }),
      ),
    ).toEqual([false, false, false, false, false]);
    expect(interpretationEnabled({ GUEST_AI_INTERPRETATION: "on" })).toBe(true);
  });
  it("roteiro idêntico e leitura não pedida segue recusada como chave desconhecida", () => {
    for (const s of ["airbnb", "whatsapp", "guide_chat"] as const) {
      expect(buildSystemPrompt(s, undefined, { interpretation: false })).toBe(buildSystemPrompt(s));
      expect(buildSystemPrompt(s)).not.toContain('"interpretation"');
    }
    expect(parseDecision({ ...base, interpretation: reading })).toMatchObject({
      ok: false,
      error: { code: "unexpected_field" },
    });
    expect(parseDecision(base)).not.toHaveProperty("interpretationCode");
  });
});

describe("chave ligada", () => {
  it.each([
    ["v6", DECISION_FORMAT_SPEC],
    ["v7", DECISION_FORMAT_SPEC_V7],
    ["v8", DECISION_FORMAT_SPEC_V8],
  ])("%s: a leitura é a primeira chave, e o motivo fica só dentro de teamDecision", (_, spec) => {
    const s = withInterpretation(spec);
    expect(s.split('"interpretation": ')).toHaveLength(2);
    // a primeira chave do objeto, antes até do caminho escolhido
    expect(s.slice(s.indexOf("\n{") + 1)).toMatch(/^\{"interpretation": /);
    expect(s).toContain('\n "strategy": ');
    expect(s.split('"why": ')).toHaveLength(2);
    expect(s).toMatch(/"teamDecision": null \| \{"subject": [^,]+, "why": /);
    for (const w of TEAM_WHYS) expect(s).toContain(`"${w}"`);
  });

  it("se o formato mudar e o encaixe não achar o lugar, quebra em vez de falhar calado", () => {
    for (const gone of ['{"strategy": ', ', "question": pergunta objetiva para a equipe'])
      expect(() => withInterpretation(DECISION_FORMAT_SPEC.replace(gone, ""))).toThrow(
        "interpretation_place_not_found",
      );
  });

  it("problema, risco e pedido implícito são assunto; sem pedidos, saudação e aviso seguem o roteiro", () => {
    const s = withInterpretation(DECISION_FORMAT_SPEC);
    expect(s).toContain("pergunta, pedido, problema ou risco, dito ou implícito");
    expect(s).toContain("sem requests, valem as regras do roteiro para saudação, aviso e silêncio");
  });

  it("a decisão que segue adiante é a mesma de quem não declarou leitura", () => {
    const plain = parseDecision({ ...base, teamDecision: team });
    const read = parseDecisionText(
      JSON.stringify({ interpretation: reading, ...base, teamDecision: { ...team, why: "money" } }),
      on,
    );
    expect(read).toEqual({ ...plain, interpretationCode: "leitura:p1f0c1, motivo_equipe:money" });
    expect(plain.ok && plain.decision.teamDecision?.subject).toBe("other");
  });

  it("listas vazias são válidas", () => {
    expect(code({ interpretation: { requests: [], context_only: [] }, ...base })).toBe(
      "leitura:p0f0c0",
    );
  });

  it("ausente, malformada, fora de ordem ou com motivo estranho: a resposta segue e o rastro conta", () => {
    expect(code(base)).toBe("leitura:ausente");
    for (const bad of [
      null,
      "x",
      { requests: [] },
      { requests: [{ excerpt: "a" }], context_only: [] },
      { requests: [], context_only: [1] },
      { requests: [], context_only: Array(7).fill("a") },
    ])
      expect(code({ interpretation: bad, ...base })).toBe("leitura:invalida");
    expect(code({ ...base, interpretation: reading })).toBe("leitura:p1f0c1|depois");
    const { strategy, ...rest } = base;
    expect(code({ strategy, interpretation: reading, ...rest })).toBe("leitura:p1f0c1|depois");
    expect(
      code({ interpretation: reading, ...base, teamDecision: { ...team, why: "porque sim" } }),
    ).toBe("leitura:p1f0c1, motivo_equipe:invalido");
    expect(code({ interpretation: reading, ...base, teamDecision: team })).toBe(
      "leitura:p1f0c1, motivo_equipe:ausente",
    );
  });

  it("o rastro nunca leva texto do hóspede", () => {
    expect(code({ interpretation: reading, ...base })).not.toMatch(/chave|sair|combinado/);
  });

  it("não afrouxa o resto: chave de escopo e campo desconhecido continuam recusados", () => {
    expect(code({ ...base, interpretation: reading, propertyId: "x" })).toBe(
      "scope_field_forbidden",
    );
    expect(code({ ...base, interpretation: reading, outra: 1 })).toBe("unexpected_field");
  });
});

/** Turno real; só o provedor do modelo é falso. */
async function run(flag: string | undefined, answer: Record<string, unknown>) {
  const prompts: string[] = [];
  const traces: GenerationTrace[] = [];
  const stored: Array<{ state: string; result: string }> = [];
  const provider = {
    id: "fake",
    async complete(req: ProviderRequest): Promise<ProviderOutcome> {
      prompts.push(JSON.stringify(req));
      return okJson(answer);
    },
  };
  await generateGuestAiTurn(
    { surface: "guide_chat", conversationId: "c1", messageId: "m1", expectedOwnerId: "t1" },
    {
      db: {
        from: () => {
          throw new Error("sem banco");
        },
      },
      store: {
        claim: async () => ({ kind: "claimed", suggestionId: "s-1", attempt: 1, reclaimed: false }),
        state: async () => ({ state: "generating", attempt: 1 }),
        store: async (i: { state: string }) => {
          stored.push({ state: i.state, result: JSON.stringify(i) });
          return { kind: "stored" };
        },
      },
      env: flag === undefined ? {} : { GUEST_AI_INTERPRETATION: flag },
      validateTurnScope: async () => turn(),
      loadOwnership: async () => ({
        status: "identified",
        row: {
          id: "c1",
          status: "ai",
          assigned_to: null,
          handoff_reason: null,
          handoff_urgency: null,
          handoff_at: null,
          resolved_at: null,
          ai_paused: false,
          paused_until: null,
        },
      }),
      ports: () => ({
        loadContext: async () => ctx(),
        loadHistory: async () => history(),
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
      provider,
      log: () => {},
      extractOps: async () => null,
      recordTrace: async (t: GenerationTrace) => void traces.push(t),
    } as never,
  );
  return {
    prompts,
    traces,
    stored: stored.map(
      (x) =>
        JSON.parse(x.result.replace(/"latencyMs":\d+/g, '"latencyMs":0')) as Record<
          string,
          unknown
        >,
    ),
  };
}

describe("turno inteiro", () => {
  const plain = v6() as unknown as Record<string, unknown>;

  it("ligada: o modelo recebe o pedido, a resposta guardada é a mesma e o rastro leva só contagens", async () => {
    const off = await run(undefined, plain);
    const lit = await run("on", { interpretation: reading, ...plain });
    expect(off.prompts[0]).not.toContain("context_only");
    expect(lit.prompts[0]).toContain("context_only");
    expect(lit.prompts).toHaveLength(1);
    expect(lit.stored).toEqual(off.stored);
    expect(lit.stored).toHaveLength(1);
    expect(lit.traces[0]!.blocked_detail).toContain("leitura:p1f0c1");
    expect(off.traces[0]!.blocked_detail ?? "").not.toContain("leitura:");
    expect(JSON.stringify([lit.stored, lit.traces])).not.toContain("combinado simples");
  });

  it("ligada e o modelo não declarou: a resposta sai do mesmo jeito, sem nova tentativa", async () => {
    const t = await run("on", plain);
    expect(t.prompts).toHaveLength(1);
    expect(t.stored).toHaveLength(1);
    expect(t.traces[0]!.blocked_detail).toContain("leitura:ausente");
  });
});
