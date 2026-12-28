/**
 * M7.5.94: sobre um problema que está com a equipe, a IA responde pelo que a própria equipe já disse à pessoa. A cadeia
 * inteira roda; só a saída do modelo é falsa. Vale para qualquer problema, não para um assunto.
 */
import { buildSystemPrompt, retrySuffix } from "../system-prompt";
import { describe, expect, it } from "vitest";
import { parseDecision } from "@/lib/guest-ai/orchestrator/decision";
import { runTurnChain } from "@/lib/guest-ai/turn-chain";
import type { OpenCase } from "@/lib/guest-ai/types";
import { ctx, harness, history, turn, v6 } from "./helpers/b23-chain";

const problem = (over: Partial<OpenCase> = {}): OpenCase => ({
  id: "i1",
  source: "incident",
  topic: "chuveiro sem água quente",
  status: "open",
  severity: "normal",
  teamOwned: true,
  originMessageIds: ["abriu"],
  ...over,
});
const guest = (content: string, id = "abriu") => ({ id, role: "user" as const, sender_type: "guest", content });
const team = (content: string) => ({ content });
const ANSWERED = "O disjuntor do chuveiro fica atrás da porta, é só ligar de novo.";
const TALK = [guest("O chuveiro não esquenta"), team(ANSWERED)];
const REPLY = "A equipe deixou a orientação um pouco acima: o disjuntor fica atrás da porta. Chegou a ver?";
const says = (over: Record<string, unknown> = {}) =>
  v6({
    reply: REPLY,
    groundedOn: [],
    intents: ["informational_query"],
    caseRelation: "related",
    teamStatus: { quote: "O disjuntor do chuveiro fica atrás da porta", laterIsOther: false, answers: true },
    ...over,
  });

async function chain(output: unknown, talk: Parameters<typeof history>[1] = TALK, cases: OpenCase[] = [problem()]) {
  const h = harness(output, {
    loadContext: async () => ctx({ openCases: cases }),
    loadHistory: async () => history("E o chuveiro, alguém viu?", talk),
  });
  const r = await runTurnChain({ turn: turn(), traceId: "t", batch: null }, h.deps);
  return { r, prompt: JSON.stringify(h.calls.prompts) };
}
const blocks = (r: { audit: { structuralBlocks: readonly string[] } }) => r.audit.structuralBlocks;

describe("a resposta se apoia no que a equipe disse", () => {
  it.each([
    ["já respondeu", ANSWERED, REPLY],
    ["já resolveu", "Trocamos a resistência do chuveiro hoje cedo.", "A resistência do chuveiro foi trocada hoje cedo. Voltou a esquentar?"],
  ])("%s: a resposta vale", async (_n, said, reply) => {
    const { r } = await chain(says({ reply, teamStatus: { quote: said, laterIsOther: false, answers: true } }), [guest("O chuveiro não esquenta"), team(said)]);
    expect(r).toMatchObject({ kind: "reply", situation: { teamTopic: { state: "free", fromTeam: true } } });
  });

  it("a equipe falou depois de outra coisa, e a IA leu assim: vale", async () => {
    const talk = [...TALK, team("O café fica na padaria da esquina.")];
    expect((await chain(says({ teamStatus: { quote: ANSWERED, laterIsOther: true, answers: true } }), talk)).r.kind).toBe("reply");
  });
});

describe("sem poder conferir, vale a trava de hoje", () => {
  it.each<[string, Record<string, unknown>, Parameters<typeof history>[1]?, OpenCase[]?]>([
    ["não apontou o trecho", { teamStatus: null }],
    ["andamento, que a IA não declarou como resposta (M7.5.101)", { teamStatus: { quote: ANSWERED, laterIsOther: false, answers: false } }],
    ["declaração ausente", { teamStatus: { quote: ANSWERED, laterIsOther: false } }],
    ["trecho que ninguém escreveu", { teamStatus: { quote: "O técnico chega em uma hora", laterIsOther: false, answers: true } }],
    ["trecho escrito pelo hóspede", { teamStatus: { quote: "O chuveiro não esquenta", laterIsOther: false, answers: true } }],
    ["trecho escrito pela IA", {}, [guest("O chuveiro não esquenta"), { content: ANSWERED, sender_type: "ai" }]],
    ["fala anterior ao problema", {}, [team(ANSWERED), guest("O chuveiro não esquenta")]],
    ["a equipe falou de novo e a IA não disse do quê", {}, [...TALK, team("Na verdade, esqueça o disjuntor.")]],
    ["não se sabe qual mensagem abriu o caso", {}, TALK, [problem({ originMessageIds: [] })]],
    ["dois problemas abertos: não se sabe de qual é a fala", {}, TALK, [problem(), problem({ id: "i2", topic: "internet fora" })]],
    ["decisão que só a equipe toma", {}, TALK, [problem({ source: "decision", decisionKind: "early_checkin", status: "pending" })]],
    ["compromisso novo", { commitments: ["mandar alguém"], commitmentKinds: ["team_relay"] }],
    ["pedido formal junto", { formalChangeRequests: ["late_checkout"], intents: ["formal_change_request"] }],
    ["pergunta nova à equipe junto", { teamDecision: { subject: "other", question: "Pode mandar alguém hoje?", options: [{ effect: "grant", text: "Pode sim" }, { effect: "deny", text: "Hoje não" }] } }],
    ["senha junto", { reply: "O código é [CREDENCIAL].", credentialIntent: "would_deliver" }],
  ])("%s", async (_n, over, talk, cases) => {
    const { r } = await chain(says(over), talk, cases);
    expect(r.kind).not.toBe("reply");
    expect(blocks(r as never)).toContain("team_topic_reply");
  });
});

describe("contrato", () => {
  it("o formato pede o campo, e malformado vale como ausente", async () => {
    expect((await chain(says())).prompt).toContain("teamStatus");
    for (const bad of ["texto", { quote: "" }, { quote: 3 }, { quote: "x".repeat(5000) }, []]) {
      const d = parseDecision(says({ teamStatus: bad }) as never);
      expect(d.ok && d.decision, JSON.stringify(bad).slice(0, 30)).not.toHaveProperty("teamStatus");
    }
    const d = parseDecision(says({ teamStatus: { quote: "ok, já vamos", laterIsOther: "sim", answers: "sim" } }) as never);
    expect(d.ok && d.decision.teamStatus).toEqual({ quote: "ok, já vamos", laterIsOther: false, answers: false });
  });
});

describe("o roteiro da volta", () => {
  const p = buildSystemPrompt("airbnb");
  it("ao voltar, a IA vê o que ficou devendo e em que ponto está o que é da equipe", () => {
    const rule = p.split("\n").find((l) => l.includes("Fala humana recente prevalece"))!;
    expect(rule).toMatch(/veja o que a conversa ainda deve à pessoa\. O que não depende da equipe, conduza/);
    expect(rule).toMatch(/considere o contexto e o ponto mais recente do retorno/);
    expect(rule).toMatch(/ajude-a a encontrá-la com gentileza, sem apresentar a informação como novidade/);
    expect(rule).toMatch(/Não reabra o que já terminou/);
  });
  it("a correção mostra a saída pela fala da equipe", () => {
    expect(retrySuffix({ retryNote: "team_topic_reply" })).toMatch(/com o trecho literal em teamStatus/);
  });
});
