/**
 * Base elástica das duas IAs (decisão do titular, 26/12/2026): cada modelo decide QUANTO pensar, e o próprio modelo
 * decide QUANDO passar o caso ao outro (Gemini <-> GPT). Vale igual para o Assistente do Painel e para a IA do
 * hóspede: o que muda aqui muda nas duas. Substitui, com a chave ligada, a regra da C.2 "o modelo nunca pede o próprio
 * escalonamento" e o retorno só no turno seguinte.
 *
 * O modelo decide se PRECISA; o núcleo decide se PODE (fornecedor, prazo e passagem ainda permitida). Nenhuma palavra
 * da conversa entra em decisão deste módulo, e nenhum argumento da ferramenta muda modelo, esforço, orçamento ou ordem.
 */
import type { ModelSpec } from "./catalog";

export const ELASTIC_POLICY_VERSION = "elastica.v1";

/** O parâmetro de esforço não é enviado: o modelo dosa (no GPT, dentro da faixa padrão do fornecedor). */
export const ELASTIC_EFFORT = "auto" as const;
/** Repetição e fechamento com o prazo no fim: limite de TEMPO, nunca de assunto. */
export const SHORT_TIME_EFFORT = "low" as const;

/** JSON com as propriedades em ordem fixa, em todos os níveis: o mesmo pedido tem sempre a mesma chave. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  );
}

export const HANDOFF_TOOL_NAME = "passar_ao_outro_modelo";

/**
 * Tempo útil mínimo para quem RECEBE o caso. Medido em produção até 26/12/2026 (p90 por chamada: Astra 32 s, Gemini
 * 17 s), com margem para concluir a resposta.
 */
export const HANDOFF_MIN_MS: Readonly<Record<ModelSpec["vendor"], number>> = Object.freeze({
  openai: 45_000,
  google: 25_000,
});

const PARAMETERS = Object.freeze({
  type: "object",
  properties: {
    motivo: {
      type: "string",
      description: "Por que o outro modelo resolve melhor este caso. Uso interno.",
    },
    falta_resolver: { type: "string", description: "O que ainda falta resolver. Uso interno." },
  },
  required: ["motivo", "falta_resolver"],
  additionalProperties: false,
});

/** A mesma ferramenta, com o mesmo texto, para os dois modelos e as duas IAs. */
export const HANDOFF_TOOL = Object.freeze({
  name: HANDOFF_TOOL_NAME,
  description:
    "Passa este caso ao outro modelo de IA, que recebe toda a conversa e tudo o que já foi consultado. Use quando você julgar que ele resolve melhor o que falta, ou para devolver o caso depois de resolver a parte difícil. Não saber como resolver, ou estar perto de entregar a uma pessoa o que talvez se resolva aqui, é sinal de passar o caso. Se você consegue resolver bem, responda você. É um passo interno: não avise a pessoa nem escreva a resposta junto com a passagem.",
  parameters: PARAMETERS as unknown as Record<string, unknown>,
});

export type HandoffRefusal =
  | "ja_usada"
  | "fornecedor_indisponivel"
  | "sem_tempo"
  | "sem_passos"
  | "sem_orcamento"
  | "situacao_mudou"
  | "falha_de_quem_recebeu"
  | "resposta_vazia"
  | "dados_invalidos";

/** Resultado que o modelo lê quando a passagem não acontece. Nunca encerra o turno. */
export const HANDOFF_REFUSED_RESULT = Object.freeze({
  passou: false,
  orientacao:
    "O outro modelo não está disponível agora. Conclua você, com o que já foi consultado.",
});

/** Resultado que quem RECEBE lê. O recado do outro modelo é informação, não ordem. */
export function handoffAcceptedResult(
  args: HandoffArgs,
  mayReturn: boolean,
): Record<string, unknown> {
  return {
    passou: true,
    orientacao: `Você é o modelo que recebeu este caso. Os resultados acima são evidência já consultada: não repita consulta nem ação já feita. ${mayReturn ? "Responda você ou, se for melhor, devolva o caso uma vez." : "Conclua a resposta."}`,
    recado_do_outro_modelo: { motivo: args.motivo, falta_resolver: args.falta_resolver },
  };
}

export interface HandoffArgs {
  motivo: string;
  falta_resolver: string;
}

const MAX_NOTE = 600;

/** Só os dois campos do contrato, em texto e com tamanho limitado; qualquer outra coisa é ignorada ou recusada. */
export function parseHandoffArgs(raw: string): HandoffArgs | null {
  let v: unknown;
  try {
    v = JSON.parse(raw || "{}");
  } catch {
    return null;
  }
  if (!v || typeof v !== "object") return null;
  const field = (k: string) => {
    const x = (v as Record<string, unknown>)[k];
    return typeof x === "string" ? x.trim().slice(0, MAX_NOTE) : "";
  };
  const motivo = field("motivo");
  const falta_resolver = field("falta_resolver");
  return motivo && falta_resolver ? { motivo, falta_resolver } : null;
}

export interface HandoffCheck {
  target: ModelSpec;
  /** Tempo útil da próxima chamada; `null` = desconhecido = insuficiente. */
  budgetMs: number | null;
  /** Chamadas ao modelo que ainda cabem no turno depois desta. */
  stepsLeft: number;
  canUse: (target: ModelSpec) => boolean;
}

/**
 * As passagens do turno: no máximo UMA ida e UMA volta. A rede de segurança (modelo fora do ar, resposta vazia) gasta a
 * mesma ida: não existe segunda passagem por outro caminho.
 */
export class HandoffLedger {
  private moves = 0;
  private closed = false;

  /** A ferramenta ainda é oferecida? */
  open(): boolean {
    return !this.closed && this.moves < 2;
  }
  /** Depois da próxima passagem ainda cabe uma volta? */
  returnLeft(): boolean {
    return !this.closed && this.moves === 0;
  }
  /** Motivo da recusa, ou `null` quando a passagem pode acontecer. */
  refusal(c: HandoffCheck): HandoffRefusal | null {
    if (!this.open()) return "ja_usada";
    if (c.stepsLeft < 1) return "sem_passos";
    if (!c.canUse(c.target)) return "fornecedor_indisponivel";
    if (c.budgetMs === null || c.budgetMs < HANDOFF_MIN_MS[c.target.vendor]) return "sem_tempo";
    return null;
  }
  moved(): void {
    this.moves += 1;
  }
  /** Recusa ou troca por falha: a ferramenta deixa de ser oferecida até o fim do turno. */
  close(): void {
    this.closed = true;
  }
}
