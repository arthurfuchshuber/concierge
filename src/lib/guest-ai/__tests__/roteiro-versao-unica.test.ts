/**
 * ROTEIRO EM VERSÃO ÚNICA (26/12/2026): prova que cada princípio está no texto que o modelo recebe, no escopo de fase
 * certo, e que nada das regras do titular saiu. NÃO prova que o modelo conduz bem: isso só o uso real mostra.
 */
import { describe, expect, it } from "vitest";
import { GUEST_PERSONA, personaPrinciples } from "@/lib/guest-ai/persona";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import type { StayPhase } from "@/lib/guest-ai/types";

const SURFACES = ["airbnb", "whatsapp", "guide_chat"] as const;
const ACTIVE: StayPhase[] = ["pre_stay", "in_stay"];
const prompt = (phase?: StayPhase, surface: (typeof SURFACES)[number] = "airbnb") =>
  buildSystemPrompt(surface, undefined, { phase });

/** Princípio, trecho e fases em que ele precisa chegar (sem fases = todas). */
const PRINCIPLES: Array<[string, RegExp, StayPhase[]?]> = [
  [
    "só o perguntado, próximo passo com quem executa, decide ou travou",
    /acrescente o próximo passo só quando a pessoa está de fato executando, decidindo ou travada, não por uma dúvida apenas provável/,
  ],
  [
    "etapas da chegada sem precisar perguntar",
    /Quem está no meio do caminho recebe a próxima orientação mesmo sem perguntar/,
    ACTIVE,
  ],
  ["nenhuma frase prova a entrada", /nenhuma frase, sozinha, prova que a pessoa entrou/, ACTIVE],
  [
    "silêncio pelo que a conversa deve",
    /a despedida não fecha a porta, e o que ela trouxer de novo depois reabre a conversa/,
  ],
  [
    "assunto com a equipe",
    /acolha sem pedir desculpa, admitir culpa, assumir responsabilidade nem discutir quem tem razão, e siga presente em todo o resto da conversa/,
  ],
  ["transição de acesso (M7.5.11)", /pode ser de um procedimento que já não existe/, ACTIVE],
  ["uso da casa (M7.5.12)", /não deduza só pela simetria/],
  ["recusa e limite (M7.5.15)", /nunca dado interno nem de outra reserva, e nunca inventado/],
  ["chegada que pode passar do limite (M7.5.15)", /Quando ela passa ou pode passar do limite/],
  ["incidente já ocorrido (M7.5.16)", /primeiro as pessoas, depois o reparo/, ACTIVE],
  [
    "pedido pendente (M7.1-N2)",
    /o andamento do pedido só entra quando importa para o que ela quer saber/,
    ["inquiry"],
  ],
  ["respiro entre assuntos", /linha em branco entre ideias diferentes/],
];

describe("versão única do roteiro: um texto só por assunto", () => {
  for (const [name, re, phases] of PRINCIPLES)
    it(name, () => {
      for (const s of SURFACES)
        for (const phase of phases ?? [undefined, "inquiry" as const, ...ACTIVE]) {
          const hits = prompt(phase, s).match(new RegExp(re.source, "g")) ?? [];
          expect(hits, `${s} ${phase}`).toHaveLength(1);
        }
    });
  it("o que é de reserva não chega à consulta", () => {
    const p = prompt("inquiry");
    for (const re of [
      /primeiro as pessoas, depois o reparo/,
      /já não existe: conte com naturalidade/,
      /Quem está no meio do caminho/,
    ])
      expect(p).not.toMatch(re);
  });
  it("o texto antigo contraditório saiu", () => {
    const p = prompt();
    expect(p).not.toMatch(/Antecipe a próxima dúvida natural/);
    expect(p).not.toMatch(/em uma ou duas frases/);
    expect(p).not.toMatch(/o pedido para essas datas já chegou/);
  });
});

describe("regras do titular que a versão única não muda", () => {
  it("desculpa: só em falha material que a IA conduz; com a equipe, sem desculpa nem culpa (24/12)", () => {
    const g = personaPrinciples(GUEST_PERSONA).find((p) => p.id === "no_reflex_apology")!.guidance;
    expect(g).toMatch(/Desculpa sincera fica para falha material real/);
    expect(g).toMatch(
      /Em problema que está com a equipe ou que você encaminha nesta mesma resposta, acolhe sem desculpa, sem admitir culpa e sem assumir responsabilidade/,
    );
  });
  it("nenhum princípio da persona manda assumir responsabilidade na fala", () => {
    const g = personaPrinciples(GUEST_PERSONA).find((p) => p.id === "solution_first")!.guidance;
    expect(g).toMatch(/a casa cuida da solução e o ônus nunca é do hóspede/);
    expect(g).not.toMatch(/responsabilidade do anfitrião/);
  });
  it("horários, cancelamento, valores, senha e contenção de segurança seguem como estavam", () => {
    const p = prompt();
    for (const re of [
      /abrir exceção a eles é decisão da equipe, em qualquer situação do imóvel/,
      /encerrado, também no Não reembolsável: nem cancelar sem custo nem alterar/,
      /nunca calcule nem estime total, nunca some taxas/,
      /senha só retida pela janela de 24 h não é falta/,
      /\(a\) Risco físico ou à saúde \(vazamento forte, cheiro de queimado, faísca, gás\): contenção de segurança primeiro/,
      /Nunca mande reservar, solicitar ou conferir o anúncio, e nunca diga que a reserva está confirmada/,
      /limita só o próprio assunto, nunca a conversa/,
    ])
      expect(p, String(re)).toMatch(re);
  });
});
