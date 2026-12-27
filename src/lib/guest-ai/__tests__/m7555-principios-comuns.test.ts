/**
 * M7.5.55 (26/12/2026) — as duas IAs pensam pelos mesmos sete princípios; listas nascidas de um caso só saíram do roteiro.
 * Prova o TEXTO que o modelo recebe. O comportamento só se confirma no uso real.
 */
import { describe, expect, it } from "vitest";
import { AI_CORE_PRINCIPLES } from "@/lib/ai-principles";
import { PRINCIPLES as PANEL } from "@/lib/assistant/principles";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import type { StayPhase } from "@/lib/guest-ai/types";

const PHASES: Array<StayPhase | undefined> = [undefined, "inquiry", "pre_stay", "in_stay", "post_checkout"];
const prompts = (["airbnb", "whatsapp", "guide_chat"] as const).flatMap((s) => PHASES.map((phase) => buildSystemPrompt(s, undefined, { phase })));
const full = buildSystemPrompt("airbnb");

describe("núcleo comum", () => {
  it("sete princípios, uma vez só, em todo canal e fase e no painel", () => {
    expect(AI_CORE_PRINCIPLES.split("\n").filter((l) => l.startsWith("- "))).toHaveLength(7);
    for (const p of [...prompts, PANEL]) expect(p.split(AI_CORE_PRINCIPLES)).toHaveLength(2);
  });
  it("vem antes das regras de cada assunto", () => {
    expect(full.indexOf(AI_CORE_PRINCIPLES)).toBeLessThan(full.indexOf("EMERGÊNCIA DE PESSOAS"));
    expect(PANEL.startsWith(AI_CORE_PRINCIPLES)).toBe(true);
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

describe("M7.5.78 e M7.5.79: assunto da equipe e solução sem fonte", () => {
  // Cenários para o uso real (este teste só prova que o princípio chega à IA, uma vez, sem exemplo do caso):
  // 1. a equipe perguntou algo, a pessoa não respondeu e horas depois relata um problema: a IA cuida só do problema;
  // 2. a pessoa pergunta pelo assunto da equipe: a IA responde pelo que a conversa e os registros mostram;
  // 3. o que a reserva inclui está indisponível e nenhuma fonte diz o que fazer enquanto isso: a IA não sugere arranjo,
  //    diz que já está sendo cuidado e leva essa dúvida na pergunta à equipe;
  // 4. o Dossiê traz a alternativa: ela é oferecida na medida em que a fonte traz;
  // 5. há risco imediato a alguém: a proteção vem na hora, sem esperar fonte da casa.
  it("o assunto da equipe não é cobrado nem reaberto, nas duas IAs", () => {
    for (const p of [full, PANEL]) {
      expect(p.split("O assunto que a equipe abriu é da equipe").length).toBe(2);
      expect(p).toContain("nem o dê por pendente só porque falta resposta escrita");
      expect(p).toContain("não abandone dúvida nem pendência dela");
    }
    expect(full).toContain("não traga esse assunto por conta própria, nem junto de outra resposta. Se ele voltar ao assunto, responda pela conversa e pelos registros.");
    expect(full).not.toContain("reconstrua o que ficou em aberto");
  });
  it("sem fonte, o que fazer na espera vai à equipe; risco imediato não espera", () => {
    expect(full).toMatch(/O que a pessoa faz enquanto espera, se nenhuma fonte da casa responde, é parte da pergunta à equipe, não uma ideia sua, nem provisória; proteger alguém de um risco imediato não espera/);
    expect(full).toContain("orienta o que ela mesma pode conferir ou conter com segurança");
    expect(full).not.toMatch(/orienta o que dá para fazer/);
  });
});

describe("cada caso que virou lista é coberto por princípio", () => {
  it.each<[string, RegExp, RegExp]>([
    ["item fora do cadastro", /liquidificador|taças/, /não se afirma nem se nega/],
    ["vaga com qualificador", /descoberta|sem elevador/, /sem a ficha técnica em volta/],
    ["uso contrário ao que a fonte explica", /ela conta como desligar/, /mesmo por outro lado do que ela explica/],
    ["objeto esquecido e aparelho com defeito", /Três exceções|objeto esquecido/, /só quando isso é real, está registrado neste turno/],
    ["o que acrescentar à resposta", /camas, ar, piscina/, /acrescenta só o que muda a decisão/],
    ["cumprimento em outro idioma", /oi, oie, olá/, /quando o hóspede abre com saudação ou há ctx:retomada_de_contato/],
    ["contenção improvisada e detalhe menor", /bacia|torneira pingando/, /Detalhe menor que não impede o uso/],
    ["entorno", /mercado, farmácia, padaria/, /O que a pessoa procura no entorno, busque/],
    ["despedida seguida de pergunta nova", /encerramento de conversa já resolvida, despedida/, /o que ela trouxer de novo depois reabre a conversa/],
    ["fato novo em assunto da equipe (M7.5.70)", /^$/, /vai a ela por handoff, sem texto ao hóspede quando nada mais lhe é devido/],
  ])("%s", (_n, list, principle) => {
    expect(full).not.toMatch(list);
    expect(full).toMatch(principle);
  });
  it("painel: busca e pedido com várias ações sem número fixo; o cartão único segue dito", () => {
    expect(PANEL).not.toMatch(/No máximo 2 buscas|2 a 5: pergunte/);
    expect(PANEL).toMatch(/Busque enquanto a busca ainda puder resolver; pergunte quando só a pessoa souber/);
    expect(PANEL).toMatch(/Conduza o pedido inteiro até o fim/);
    expect(PANEL).toMatch(/O chat mostra um cartão de ação por vez \(fora o lote\)/);
    expect(PANEL).toMatch(/Consulta vazia pode ser falta de acesso/);
  });
});

describe("regras de negócio e de segurança seguem palavra por palavra", () => {
  it.each([
    "Você nunca recebe senhas, códigos de porta ou portão, PINs nem senha de Wi-Fi, e nunca os escreve, deduz ou inventa.",
    "abrir exceção a eles é decisão da equipe, em qualquer situação do imóvel",
    "nunca calcule nem estime total, nunca some taxas e nunca cite repasse ao anfitrião",
    "Foto das chaves, do cofre ou do imóvel no dia da saída é confirmação de check-out",
    "encerrado, também no Não reembolsável: nem cancelar sem custo nem alterar, com franqueza",
    "uma única vez na conversa, incluir essa diária na reserva dele",
    "senha só retida pela janela de 24 h não é falta e não chama a equipe",
    "Só peça avaliação se ctx:ocorrencias_da_estadia trouxer zero",
    "SAMU 192, Bombeiros 193, Polícia Militar 190",
  ])("%s", (rule) => expect(full).toContain(rule));
  it.each(["AÇÕES CRÍTICAS NUNCA SÃO AUTOMÁTICAS", "VOCÊ NÃO GRAVA.", "VALOR SÓ COM FONTE.", "LOTE É UM PREVIEW E UMA CONFIRMAÇÃO"])("painel: %s", (rule) => expect(PANEL).toContain(rule));
});
