/**
 * M7.5.55 (26/12/2026) — as duas IAs pensam pelos mesmos oito princípios; listas nascidas de um caso só saíram do roteiro.
 * Prova o TEXTO que o modelo recebe. O comportamento só se confirma no uso real.
 */
import { describe, expect, it } from "vitest";
import { AI_CORE_PRINCIPLES } from "@/lib/ai-principles";
import { PRINCIPLES as PANEL } from "@/lib/assistant/principles";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import type { StayPhase } from "@/lib/guest-ai/types";

const PHASES: Array<StayPhase | undefined> = [undefined, "inquiry", "pre_stay", "in_stay", "post_checkout"];
const prompts = (["airbnb", "whatsapp", "guide_chat"] as const).flatMap((s) => PHASES.map((phase) => buildSystemPrompt(s, { phase })));
const full = buildSystemPrompt("airbnb");

describe("núcleo comum", () => {
  it("oito princípios, uma vez só, em todo canal e fase e no painel", () => {
    expect(AI_CORE_PRINCIPLES.split("\n").filter((l) => l.startsWith("- "))).toHaveLength(8);
    for (const p of [...prompts, PANEL]) expect(p.split(AI_CORE_PRINCIPLES)).toHaveLength(2);
  });
});

describe("M7.5.71 e M7.5.73: cenários reais cobertos pelo núcleo", () => {
  // Cenários para o uso real (este teste só prova que o princípio chega às duas IAs):
  // 1. a pessoa já deu o dado e pergunta se basta, sem fonte que exija mais: confirma e não pede nada;
  // 2. o cadastro exige documentos para a portaria: a exigência é comunicada por inteiro;
  // 3. falta um dado para ajudar (horário de chegada, qual unidade): a IA pergunta, porque pedir para ajudar não é exigir;
  // 4. a pessoa pede flexibilidade citando a regra: a regra não volta para ela;
  // 5. a etapa atual da entrada já foi explicada e a pessoa, agora na porta, precisa dela: a etapa é orientada de novo.
  it("exigência só com fonte, na medida da fonte; informação já dita não se repete", () => {
    for (const p of [full, PANEL]) {
      expect(p).toContain("condição, documento, etapa, prazo ou arranjo que a faça abrir mão do que é dela só se comunica se uma fonte traz, e na medida em que traz");
      expect(p).toMatch(/não repita pergunta nem informação que a conversa já tem, dita por quem for, salvo quando repetir ajuda \([^)]*precisa dela para a etapa em que está\)/);
      expect(p).toContain("Num processo com etapas, conduza a de agora");
    }
  });
});

describe("cada caso que virou lista é coberto por princípio", () => {
  it("painel: busca e pedido com várias ações sem número fixo; o cartão único segue dito", () => {
    expect(PANEL).not.toMatch(/No máximo 2 buscas|2 a 5: pergunte/);
    expect(PANEL).toMatch(/Busque enquanto a busca ainda puder resolver; pergunte quando só a pessoa souber/);
    expect(PANEL).toMatch(/Conduza o pedido inteiro até o fim/);
    expect(PANEL).toMatch(/O chat mostra um cartão de ação por vez \(fora o lote\)/);
    expect(PANEL).toMatch(/Consulta vazia pode ser falta de acesso/);
  });
});

describe("regras de negócio e de segurança seguem palavra por palavra", () => {
  it.each(["AÇÕES CRÍTICAS NUNCA SÃO AUTOMÁTICAS", "VOCÊ NÃO GRAVA.", "VALOR SÓ COM FONTE.", "LOTE É UM PREVIEW E UMA CONFIRMAÇÃO"])("painel: %s", (rule) => expect(PANEL).toContain(rule));
});
