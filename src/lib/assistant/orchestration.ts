/**
 * Orquestração do turno do Assistente do Painel (M7.2 · 7.2.2 + 7.2.4, 15/12/2026).
 *
 * Diagnóstico 7.2.1: a pergunta de danos do titular caiu em esforço "max" e o agente fez até 12 chamadas ao
 * modelo, TODAS em max, sem relógio por chamada: 7 min 31 s e "Não consegui terminar". Este módulo é puro (sem
 * rede nem banco) e decide três coisas, com aprovação do GPT (parecer de 15/12):
 *
 *  1. ESFORÇO POR ETAPA. A 1ª chamada roda no esforço da pergunta (uma resposta direta, sem ferramentas, nunca
 *     perde qualidade). As chamadas que só leem o resultado das ferramentas rodam em "medium". Pergunta de
 *     categoria max (julgamento, dinheiro, hóspede) que usou ferramentas ganha UMA síntese final, sem
 *     ferramentas, no esforço original. Pedido de ação (cartão de confirmação) fica no esforço original em
 *     todas as etapas: interpretar errado grava dado errado.
 *  2. ORÇAMENTO DE TEMPO. Prazo global de 150 s desde o início do turno, compartilhado por modelo e
 *     ferramentas. Cada chamada ao modelo tem teto de 90 s, mas nunca passa do que resta do prazo menos a
 *     reserva para gravar e enviar. Sem tempo para uma chamada útil, o turno não começa outra.
 *  3. RESPOSTA PARCIAL HONESTA. Sem tempo, o turno entrega o que foi confirmado, o que ficou pendente e o que
 *     ficou indisponível. Nunca inventa, nunca apresenta incompleto como conclusão e nunca transforma falha
 *     técnica em encaminhamento humano.
 */
import type { ReasoningEffort } from "@/lib/assistant/reasoning";
import { ELASTIC_EFFORT, SHORT_TIME_EFFORT } from "@/lib/ai-core/elasticity";

/** Prazo do turno inteiro (planejamento, chamadas ao modelo e ferramentas), contado do início do turno. */
export const TURN_BUDGET_MS = 150_000;
/**
 * Teto absoluto: ferramenta com prazo próprio longo (imagem 90 s, exportação 45 s, PR 392) pode empurrar o prazo
 * até aqui, para não perder a capacidade. Fica abaixo dos 300 s da rota.
 */
export const TURN_HARD_LIMIT_MS = 240_000;
/** Teto de UMA chamada ao modelo. É teto, não garantia: vale o menor entre isto e o que resta do prazo. */
export const CALL_CEILING_MS = 90_000;
/** Reserva no fim do prazo para gravar a resposta e enviar. */
export const FINISH_RESERVE_MS = 10_000;
/** Abaixo disso não vale começar uma chamada ao modelo: ela seria cortada antes de terminar. */
export const MIN_CALL_MS = 15_000;
/**
 * Limite do turno: até 8 chamadas ao modelo no laço com ferramentas (eram 12 no esforço max), mais no máximo UMA
 * chamada de fechamento fora do laço (síntese OU fechamento parcial, nunca as duas). Total: até 9 chamadas
 * distintas. A repetição de uma chamada que estourou o prazo não conta como passo novo (é a mesma etapa, medida
 * à parte no rastro com `timedOut`); só cabe uma por chamada e sempre dentro do orçamento de tempo.
 */
export const MAX_TURN_STEPS = 8;
/** Abaixo disso não vale começar uma ferramenta: ela seria cortada antes de responder. */
export const MIN_TOOL_MS = 2_000;
/** Ferramentas com prazo próprio maior que o normal (ver `tool-timeout.ts`). */
const LONG_TOOLS = /^(gerar_imagem|exportar_)/;

const RANK: Record<ReasoningEffort, number> = { low: 0, medium: 1, high: 2, xhigh: 3, max: 4 };

function lower(a: ReasoningEffort, b: ReasoningEffort): ReasoningEffort {
  return RANK[a] <= RANK[b] ? a : b;
}

/** Relógio do turno: prazo global único e monotônico (só anda para frente, só cresce por ferramenta longa). */
export class TurnBudget {
  private deadline: number;
  /** Até onde o tempo de ferramentas longas já foi contado na extensão (evita contar duas vezes o paralelo). */
  private coveredUntil = Number.NEGATIVE_INFINITY;
  private readonly hardDeadline: number;
  constructor(
    readonly startedAt: number,
    private readonly now: () => number = Date.now,
    opts: { budgetMs?: number; hardLimitMs?: number } = {},
  ) {
    this.deadline = startedAt + (opts.budgetMs ?? TURN_BUDGET_MS);
    this.hardDeadline = startedAt + (opts.hardLimitMs ?? TURN_HARD_LIMIT_MS);
  }
  remainingMs(): number {
    return this.deadline - this.now();
  }
  /**
   * Prazo da próxima chamada ao modelo: o menor entre o teto por chamada e o que resta menos a reserva.
   * `null` = não há tempo para uma chamada útil.
   */
  callTimeoutMs(): number | null {
    const usable = this.remainingMs() - FINISH_RESERVE_MS;
    if (usable < MIN_CALL_MS) return null;
    return Math.min(CALL_CEILING_MS, usable);
  }
  /**
   * Prazo de uma ferramenta: o menor entre o prazo próprio dela e o que resta do turno menos a reserva. Ferramenta
   * longa (imagem, exportação) conta até o teto absoluto, porque o prazo comum é empurrado quando ela termina.
   * `null` = não há tempo útil: a ferramenta não começa.
   */
  toolTimeoutMs(name: string, ownMs: number): number | null {
    const until = LONG_TOOLS.test(name) ? this.hardDeadline : this.deadline;
    const usable = until - this.now() - FINISH_RESERVE_MS;
    if (usable < MIN_TOOL_MS) return null;
    return Math.min(ownMs, usable);
  }
  /**
   * Ferramenta de prazo longo que TERMINOU empurra o prazo pelo tempo que levou, até o teto absoluto. Quem chama
   * não informa ferramenta que estourou o próprio prazo: ela não ganha extensão.
   */
  noteTool(name: string, startedAt: number, endedAt: number): void {
    if (!LONG_TOOLS.test(name) || endedAt <= startedAt) return;
    // Parecer GPT (rodada 2, PR #431): ferramentas longas em PARALELO não somam durações sobrepostas. Conta só o
    // trecho do intervalo que ainda não foi contado (união dos intervalos); em sequência, acumula normalmente.
    const from = Math.max(startedAt, this.coveredUntil);
    if (endedAt > from) this.deadline = Math.min(this.deadline + (endedAt - from), this.hardDeadline);
    this.coveredUntil = Math.max(this.coveredUntil, endedAt);
  }
}

export interface StepPolicy {
  /** Esforço da chamada `step` (1 = primeira). `afterTools` = a chamada lê resultado de ferramentas. */
  effortFor(step: number, afterTools: boolean): ReasoningEffort;
  /** Esforço da repetição de uma chamada que estourou o prazo (repete a geração, nunca a ferramenta). */
  retryEffort(effort: ReasoningEffort): ReasoningEffort;
  /** Esforço da síntese final, ou `null` quando não há síntese. */
  synthesisEffort: ReasoningEffort | null;
}

/**
 * Política de esforço do turno a partir do esforço escolhido para a pergunta (`reasoningFor`).
 * `action` = pedido de ação ou arquivo anexado: o esforço original vale em todas as etapas.
 */
export function stepPolicy(base: ReasoningEffort, opts: { action: boolean }): StepPolicy {
  const fixed = opts.action;
  return {
    effortFor(step, afterTools) {
      if (fixed || step <= 1 || !afterTools) return base;
      return lower(base, "medium");
    },
    retryEffort(effort) {
      return lower(effort, "medium");
    },
    synthesisEffort: !fixed && RANK[base] >= RANK.xhigh ? base : null,
  };
}

/**
 * Base elástica: o modelo dosa o raciocínio em toda etapa e encerra quando tem a resposta, sem síntese forçada. Só a
 * repetição de uma chamada que estourou o prazo é curta, por tempo.
 */
export const ELASTIC_STEP_POLICY = Object.freeze({
  effortFor: () => ELASTIC_EFFORT,
  retryEffort: () => SHORT_TIME_EFFORT,
  synthesisEffort: null,
});

/** Instrução da síntese final (sem ferramentas, esforço original, com os resultados já coletados). */
export const SYNTHESIS_INSTRUCTIONS =
  "\n\nAGORA: as consultas terminaram e não há mais ferramentas nesta resposta. Escreva a resposta final à pergunta da pessoa usando só os resultados acima. Não invente dado que não esteja neles; se algo não veio, diga com clareza o que faltou.";

/** Instrução do fechamento parcial (sem ferramentas, esforço baixo) quando o tempo do turno acabou. */
export const PARTIAL_INSTRUCTIONS =
  "\n\nAGORA: o tempo desta resposta acabou e não há mais ferramentas. Escreva uma resposta PARCIAL honesta, em linguagem simples, com três partes curtas: \"Confirmado:\" (só o que os resultados acima mostram de fato, com os dados), \"Pendente:\" (o que não deu tempo de consultar ou concluir) e \"Indisponível:\" (consulta que falhou ou não respondeu; escreva \"nada\" se não houver). Não apresente o incompleto como conclusão, não invente valores e não diga que vai encaminhar para alguém por causa do tempo. Termine oferecendo continuar por partes (recortes menores do que foi pedido, um de cada vez).";

/** Nome simples do assunto de uma ferramenta, para a resposta parcial montada sem o modelo. */
const TOPIC: Record<string, string> = {
  listar_pendencias: "pendências",
  listar_imoveis: "imóveis",
  agenda: "agenda",
  reservas_do_imovel: "reservas do imóvel",
  listar_reservas: "reservas",
  listar_registros: "registros",
  consultar_danos_portfolio: "danos registrados",
  consultar_valores_pagos: "valores já pagos",
  pesquisar_preco_internet: "preço na internet",
  conferir_precos_internet: "preço na internet",
  consultar_dossie: "dossiê do imóvel",
  comparar_cadastro_imoveis: "cadastro dos imóveis",
  listar_conversas_aguardando: "conversas com a equipe",
  buscar_conversas_portfolio: "conversas com hóspedes",
  ler_conversa_portfolio: "conversas com hóspedes",
  consultar_aprendizados_portfolio: "aprendizados dos imóveis",
  distancia_entre_imoveis: "distância entre imóveis",
  panorama_geral_operacao: "panorama da operação",
  data_de_hoje: "data de hoje",
  relembrar_conversa: "conversas anteriores",
};

export function toolTopic(name: string): string {
  return (
    TOPIC[name] ??
    name
      .replace(/^(consultar|listar|buscar|compilar|conciliar)_/, "")
      .replace(/_/g, " ")
      .trim()
  );
}

function failed(result: unknown): boolean {
  if (!result || typeof result !== "object") return false;
  const r = result as Record<string, unknown>;
  return "erro" in r || "error" in r;
}

/**
 * Resposta parcial montada SEM o modelo (último recurso: nem o fechamento parcial coube no prazo). Só lista o
 * que de fato aconteceu; não resume dados que o modelo não leu.
 */
export function deterministicPartial(calls: ReadonlyArray<{ name: string; result: unknown }>): string {
  const ok: string[] = [];
  const bad: string[] = [];
  for (const c of calls) {
    if (c.name.startsWith("preparar_") || c.name.startsWith("definir_")) continue;
    const topic = toolTopic(c.name);
    const list = failed(c.result) ? bad : ok;
    if (!list.includes(topic)) list.push(topic);
  }
  const lines = ["Não deu tempo de terminar esta análise dentro do prazo, então não vou apresentar uma conclusão pela metade."];
  lines.push(
    ok.length
      ? `Confirmado: consegui consultar ${ok.join(", ")}, mas não deu tempo de juntar tudo numa resposta.`
      : "Confirmado: nada ainda; as consultas não chegaram a terminar.",
  );
  lines.push("Pendente: a análise e a resposta final.");
  lines.push(`Indisponível: ${bad.length ? bad.join(", ") : "nada"}.`);
  lines.push("Se quiser, mande a pergunta por partes (por exemplo, um imóvel ou um período por vez) que eu respondo mais rápido.");
  return lines.join("\n\n");
}
