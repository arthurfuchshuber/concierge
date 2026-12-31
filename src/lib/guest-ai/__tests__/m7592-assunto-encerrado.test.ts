/**
 * M7.5.92: a ocorrência que estava com a equipe foi encerrada enquanto a IA escrevia. O turno inteiro roda (motor real,
 * modelo falso) e o que muda é só o que o banco diz em cada leitura. Vale para qualquer problema, não para um assunto.
 */
import { describe, expect, it, vi } from "vitest";
import { generateGuestAiTurn, heldByTeamTopic, type GenerationTrace, type TurnGenerateDeps } from "@/lib/guest-ai/turn/generate.server";
import type { TurnResultInput, TurnStore } from "@/lib/guest-ai/turn/store.server";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import { evaluateTeamTopic, withoutClosedCases, type ClosedBy } from "@/lib/guest-ai/policy/team-topic";
import { closedIncidents } from "@/lib/guest-ai-incidents/store.server";
import type { GuestAiDb } from "@/lib/guest-ai/data/client.server";
import type { OpenCase } from "@/lib/guest-ai/types";
import { CONV, ctx, history, turn, v6 } from "./helpers/b23-chain";
import { fakeProvider, okJson } from "./helpers/turn-provider";

const incident = (over: Partial<OpenCase> = {}): OpenCase => ({ id: "i1", source: "incident", topic: "chuveiro sem água quente", status: "open", severity: "normal", teamOwned: true, ...over });
const pending: OpenCase = { id: "d1", source: "decision", topic: "entrada antecipada", status: "pending", teamOwned: true, decisionKind: "early_checkin" };
const REPLY = "De nada! Qualquer coisa, é só chamar por aqui.";
const answers = (over: Record<string, unknown> = {}) => v6({ reply: REPLY, groundedOn: [], intents: ["acknowledgment"], caseRelation: "related", ...over });
const hold = (over: Record<string, unknown> = {}) =>
  v6({ reply: "", strategy: "handoff", groundedOn: [], intents: ["acknowledgment"], caseRelation: "related", handoff: { needed: true, urgency: "low", question: "Hóspede disse que voltou a funcionar." }, ...over });

/** `reads`: o que cada conferência no banco devolve, na ordem. `contexts`: os casos em cada leitura do contexto. */
async function run(outputs: unknown[], contexts: OpenCase[][], reads: Array<Record<string, ClosedBy> | null | "erro">) {
  const stored: TurnResultInput[] = [];
  const traces: GenerationTrace[] = [];
  const asked: string[][] = [];
  const provider = fakeProvider((n) => okJson(outputs[Math.min(n, outputs.length) - 1]));
  const requests: unknown[] = [];
  const complete = provider.complete;
  provider.complete = (r, s) => (requests.push(r.messages), complete(r, s));
  let loads = 0;
  const deps = {
    db: { from: () => { throw new Error("sem banco real"); } },
    store: {
      claim: async () => ({ kind: "claimed", suggestionId: "s1", attempt: 1, reclaimed: false }),
      state: async () => ({ state: "generating", attempt: 1 }),
      store: async (i: TurnResultInput) => (stored.push(i), { kind: "stored" }),
    } as unknown as TurnStore,
    env: {}, provider, log: () => {}, extractOps: async () => null, ops: {},
    recordTrace: async (t: GenerationTrace) => void traces.push(t),
    validateTurnScope: async () => turn(),
    loadOwnership: async () => ({ status: "identified", row: { id: CONV, status: "ai", assigned_to: null, handoff_reason: null, handoff_urgency: null, handoff_at: null, resolved_at: null, ai_paused: false, paused_until: null } }),
    ports: () => ({
      loadContext: async () => ctx({ openCases: contexts[Math.min(loads++, contexts.length - 1)] }),
      loadHistory: async () => history("Voltou a funcionar, obrigado"),
      loadDossiers: async () => null,
      loadStayAuthorizationSource: async () => { throw new Error("sem_fonte"); },
      loadSenderIdentitySource: async () => ({ lookup: "ok", conversationListingId: null, reservationListingId: null, listings: [], twins: [], prefs: [], accounts: [] }),
      loadClosedIncidents: async (_t: unknown, ids: readonly string[]) => {
        const r = reads[Math.min(asked.push([...ids]), reads.length) - 1];
        if (r === "erro") throw new Error("fora do ar");
        return r ? new Map(Object.entries(r).filter(([id]) => ids.includes(id))) : null;
      },
    }),
  } as unknown as TurnGenerateDeps;
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const r = await generateGuestAiTurn({ surface: "guide_chat", conversationId: CONV, messageId: "m1", expectedOwnerId: "o1" }, deps);
  return { r, last: stored.at(-1)!, calls: provider.calls, asked, trace: traces.at(-1), prompt: (n: number) => JSON.stringify(requests[n] ?? "") };
}

describe("a baixa chega enquanto a IA escreve", () => {
  it("encerrada antes de a resposta ser conferida ⇒ a resposta vale, sem chamada a mais", async () => {
    const a = await run([answers()], [[incident()]], [{ i1: "ia" }]);
    expect(a.last).toMatchObject({ state: "available", text: REPLY, handoffNeeded: false });
    expect(a.calls).toBe(1);
  });

  it("encerrada entre a conferência e o encaminhamento calado ⇒ a IA relê com o fato e responde", async () => {
    const a = await run([hold(), answers({ caseRelation: "no_open_case" })], [[incident()], []], [{}, { i1: "ia" }]);
    expect(a.last).toMatchObject({ state: "available", text: REPLY, handoffNeeded: false });
    expect(a.calls).toBe(2);
    expect(a.prompt(1)).toContain("foi encerrada agora");
    expect(a.trace!["blocked_detail"]).toContain("assunto_encerrado:ia");
  });

  it("encerrada depois da recusa ⇒ a nova tentativa já vai com o fato, sem a ordem de calar", async () => {
    const a = await run([answers(), answers({ caseRelation: "no_open_case" })], [[incident()], []], [{}, { i1: "equipe" }]);
    expect(a.last).toMatchObject({ text: REPLY, handoffNeeded: false });
    expect(a.calls).toBe(2);
    expect(a.prompt(1)).toContain("a equipe deu o problema por resolvido");
    expect(a.prompt(1)).not.toContain("já está conduzindo");
  });

  it("a resposta da releitura precisa de um acerto ⇒ a IA corrige sabendo que o assunto acabou", async () => {
    const a = await run([hold(), answers({ caseRelation: "no_open_case", reply: "Voces podem aproveitar a area externa a vontade durante toda a estadia, sem precisar de reserva nem de nenhum combinado antes." }), answers({ caseRelation: "no_open_case" })], [[incident()], []], [{}, { i1: "ia" }]);
    expect(a.last).toMatchObject({ text: REPLY, handoffNeeded: false });
    expect(a.prompt(2)).toContain("foi encerrada agora");
  });

  it("a tentativa seguinte falha por outro motivo ⇒ a ordem de calar não volta", async () => {
    const a = await run([answers(), answers({ caseRelation: "no_open_case", reply: "Que bom que voltou! Aproveitem a estadia." }), answers({ caseRelation: "no_open_case" })], [[incident()], []], [{}, { i1: "ia" }]);
    expect(a.last).toMatchObject({ text: REPLY, handoffNeeded: false });
    expect(a.calls).toBe(3);
    expect(a.prompt(2)).toContain("foi encerrada agora");
    expect(a.prompt(2)).not.toContain("já está conduzindo");
  });

  it("encerrada só depois da última recusa ⇒ ainda é relida antes de efetivar o encaminhamento", async () => {
    const a = await run([answers(), answers(), answers(), answers({ caseRelation: "no_open_case" })], [[incident()], [incident()], [incident()], []], [{}, {}, {}, {}, {}, { i1: "ia" }]);
    expect(a.last).toMatchObject({ text: REPLY, handoffNeeded: false });
    expect(a.calls).toBe(4);
  });

  it("a releitura mantém o encaminhamento ⇒ vale, e não há terceira", async () => {
    const a = await run([hold(), hold({ caseRelation: "no_open_case" })], [[incident()], []], [{}, { i1: "ia" }]);
    expect(a.last).toMatchObject({ outcomeCode: "human_action", handoffNeeded: true });
    expect(a.calls).toBe(2);
  });

  it("a releitura não dá resposta aproveitável ⇒ o encaminhamento de antes fica", async () => {
    const a = await run([hold(), { quebrado: true }], [[incident()], []], [{}, { i1: "ia" }]);
    expect(a.last).toMatchObject({ outcomeCode: "human_action", handoffNeeded: true });
  });
});

describe("o que continua com a equipe", () => {
  it.each([
    ["segue aberta", [{}]],
    ["não deu para ler", [null]],
    ["a leitura falhou", ["erro" as const]],
    ["encerrada e reaberta: a última leitura manda", [{}, {}]],
    ["quem encerrou foi outra ocorrência", [{ outra: "ia" as const }]],
  ])("%s ⇒ encaminhamento calado, como antes", async (_n, reads) => {
    const a = await run([hold()], [[incident()]], reads);
    expect(a.last).toMatchObject({ outcomeCode: "human_action", handoffNeeded: true, text: null });
    expect(a.calls).toBe(1);
  });

  it("vista encerrada na resposta, reaberta antes do encaminhamento ⇒ volta a travar", async () => {
    const a = await run([hold()], [[incident()]], [{ i1: "ia" }, {}]);
    expect(a.last).toMatchObject({ outcomeCode: "human_action", handoffNeeded: true });
    expect(a.calls).toBe(1);
  });

  it("encerrar uma não libera a outra ocorrência nem a pergunta à equipe", async () => {
    for (const other of [incident({ id: "i2", topic: "fechadura com defeito" }), pending]) {
      const silent = await run([hold()], [[incident(), other]], [{ i1: "ia" }]);
      expect(silent.last, other.id).toMatchObject({ handoffNeeded: true, text: null });
      expect(silent.calls).toBe(1);
      const spoke = await run([answers()], [[incident(), other]], [{ i1: "ia" }]);
      expect(spoke.last, other.id).toMatchObject({ handoffNeeded: true, text: null });
    }
  });

  it("outro assunto, urgência alta e emergência não são relidos", async () => {
    for (const over of [{ caseRelation: "new" }, { caseRelation: "independent" }, { handoff: { needed: true, urgency: "high", question: "x" } }]) {
      const a = await run([hold(over)], [[incident()], []], [{}, { i1: "ia" }]);
      expect(a.last).toMatchObject({ handoffNeeded: true, text: null });
      expect(a.calls).toBe(1);
    }
  });

  it("só o encaminhamento que a IA disse ser sobre o assunto é relido; na dúvida ou com outra necessidade, fica", () => {
    const held = (over: Record<string, unknown>) =>
      heldByTeamTopic({ kind: "human_action", decision: hold(over), situation: { emergency: false, humanAction: { needed: true, urgency: "low" } } } as never);
    expect(held({})).toBe(true);
    for (const over of [
      { caseRelation: "no_open_case" },
      { caseRelation: "ambiguous" },
      { formalChangeRequests: ["late_checkout"] },
      { teamDecision: { subject: "general_decision", question: "Pode?", options: [] } },
      { visualDiagnosis: { requiresStaffIntervention: true } },
    ])
      expect(held(over), JSON.stringify(over)).toBe(false);
  });

  it("pedido formal junto do aviso ⇒ o encaminhamento fica, sem releitura", async () => {
    const a = await run([hold({ intents: ["formal_change_request"], formalChangeRequests: ["late_checkout"] })], [[incident()], []], [{}, { i1: "ia" }]);
    expect(a.last).toMatchObject({ handoffNeeded: true, text: null });
    expect(a.calls).toBe(1);
  });

  it("só a ocorrência que a equipe conduzia no contexto é conferida", async () => {
    expect((await run([hold()], [[incident(), pending, incident({ id: "i3", teamOwned: false })]], [{}])).asked[0]).toEqual(["i1"]);
    expect((await run([hold()], [[pending]], [{ d1: "ia" }])).asked).toEqual([]);
  });
});

describe("peças", () => {
  it("com outro caso aberto, a encerrada fica na lista: a mensagem não é atribuída ao que sobrou", () => {
    const b = incident({ id: "i2", teamOwned: false, relayedBefore: true });
    const live = withoutClosedCases([incident(), b], new Set(["i1"]));
    expect(live.map((c) => [c.id, c.teamOwned])).toEqual([["i1", false], ["i2", false]]);
    expect(evaluateTeamTopic(hold() as never, live).alreadyTold).toBeUndefined();
    expect(withoutClosedCases([incident()], new Set(["i1"]))).toEqual([]);
  });

  it("o fato vem com quem encerrou e com os outros motivos da nova tentativa", () => {
    const text = (retryNote: string) => buildSystemPrompt("airbnb", { retryNote });
    expect(text("assunto_encerrado:ia")).toContain("a leitura da conversa mostrou que o problema acabou");
    expect(text("assunto_encerrado:ia")).not.toContain("## Correção desta tentativa");
    expect(text("assunto_encerrado:equipe, semantic_block text_missing_accents")).toContain("acent");
  });

  it("a leitura do banco diz só o que está encerrado agora; erro ou demora ⇒ nada muda", async () => {
    const db = (answer: unknown) => ({ from: () => ({ select: () => ({ in: async () => answer }) }) }) as unknown as GuestAiDb;
    const rows = [{ id: "a", status: "resolved", resolved_by: "ai" }, { id: "b", status: "resolved", resolved_by: "human" }, { id: "c", status: "open", resolved_by: null }];
    expect([...(await closedIncidents(db({ data: rows, error: null }), ["a", "b", "c"]))!]).toEqual([["a", "ia"], ["b", "equipe"]]);
    expect(await closedIncidents(db({ data: null, error: {} }), ["a"])).toBeNull();
    vi.useFakeTimers();
    try {
      const slow = closedIncidents({ from: () => ({ select: () => ({ in: () => new Promise(() => {}) }) }) } as unknown as GuestAiDb, ["a"]);
      await vi.advanceTimersByTimeAsync(2_000);
      expect(await slow).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
