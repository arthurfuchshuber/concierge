/**
 * Quanto a IA pensa antes de responder — política única das duas IAs.
 *
 * Pedido explícito (07/09/2026): "quero que ela seja altamente inteligente,
 * como se o usuário estivesse conversando com o ChatGPT, com o Gemini".
 *
 * O QUE ESTAVA ERRADO
 *
 * Os dois agentes rodavam com `reasoningEffort: "low"` em praticamente toda
 * conversa — o atendimento só subia para "medium" quando a mensagem era urgente
 * ou arriscada, e o assistente do painel estava fixo em "low". Num modelo de
 * raciocínio, "low" não é uma economia inofensiva: é a diferença entre pensar
 * no problema e responder de bate-pronto. Era o que fazia as respostas
 * parecerem rasas mesmo com todo o contexto certo na mão — não faltava
 * informação, faltava pensar.
 *
 * O QUE MUDA (19/09/2026 — pedido: "a IA SEMPRE com o máximo esforço, mas com
 * poder de decisão para reduzir quando achar pertinente")
 *
 * O padrão passa a ser o TOPO ("max"). A redução é a exceção, e só acontece
 * quando a própria mensagem não deixa dúvida de que não há o que pensar.
 *
 * CALIBRAGEM DE CUSTO (21/09/2026 — o app sozinho consumiu 303 chamadas e ~56
 * créditos num único dia, a maior parte em raciocínio máximo sobre mensagens
 * que não pediam nada disso)
 *
 * A escada continua a mesma; o que muda é o degrau de cada tipo de mensagem:
 *
 *   · max    — tudo que DECIDE, GRAVA ou JULGA: ação, dinheiro, hóspede,
 *              cancelamento, comparação, texto longo, várias perguntas, risco.
 *   · high   — pergunta informativa comum ("como faço para anexar um vídeo?").
 *   · medium — pergunta objetiva e curta de um dado só ("que horas é o
 *              checkout?"): o mesmo modelo, a mesma documentação, sem gastar
 *              milhares de tokens de raciocínio para ler uma linha.
 *   · low    — saudação/agradecimento solto ("oi", "obrigado", "ok"). Não há
 *              o que pensar; pensar aqui é só conta.
 *
 * O que NUNCA desce: risco, ação, dinheiro e julgamento continuam no topo. A
 * economia sai das mensagens triviais, não da qualidade das difíceis.
 */

export type ReasoningEffort = "low" | "medium" | "high" | "xhigh" | "max";

/** Trivial de verdade — não vale gastar raciocínio. */
const TRIVIAL = [
  "oi",
  "olá",
  "ola",
  "bom dia",
  "boa tarde",
  "boa noite",
  "ok",
  "okay",
  "certo",
  "obrigado",
  "obrigada",
  "valeu",
  "tudo bem",
  "beleza",
  "sim",
  "não",
  "nao",
  "tchau",
  "até mais",
];

/** Pede julgamento de verdade — nunca reduz o esforço. */
const DEEP = [
  "por que",
  "porque",
  "diferenca",
  "compar",
  "explica",
  "explique",
  "motivo",
  "roteiro",
  "planej",
  "estrateg",
  "analis",
  "resum",
];

/**
 * PEDIDO DE INDICAÇÃO (22/09/2026).
 *
 * "Melhor restaurante para jantar perto daqui?" caía em DEEP e ia para o topo
 * com 12 idas a ferramenta: três minutos de espera para a pergunta mais comum
 * que um hóspede faz — e, na prática, resposta nenhuma. Indicar lugar é buscar
 * e escolher, não deliberar: "high" dá a mesma resposta em uma fração do tempo.
 */
const ADVICE = ["melhor", "pior", "vale a pena", "recomend", "sugest", "prefer"];


/** Pergunta objetiva de um dado só: um "qual/que horas/onde/quem" curto e único. */
const FACTUAL_START = [
  "qual",
  "quais",
  "que horas",
  "onde",
  "quando",
  "quanto",
  "quem",
  "tem ",
  "existe",
];

/**
 * POLIDEZ NÃO É COMPLEXIDADE (14/12/2026, caso "Qual é o número do apartamento da Lívia, por gentileza?").
 *
 * A contagem de palavras decidia sozinha: "por favor"/"por gentileza" estouravam o limite e uma consulta de
 * cadastro ia para "high", com dezenas de segundos de raciocínio para ler uma linha. Estas expressões saem da
 * contagem; o que sobra é o que a pessoa realmente perguntou.
 */
const POLITENESS = [
  "por gentileza",
  "por favor",
  "pfvr",
  "pfv",
  "pf",
  "obrigado",
  "obrigada",
  "me diz",
  "me diga",
  "me fala",
  "me fale",
  "voce sabe",
  "sabe me dizer",
  "saberia me dizer",
  "poderia me dizer",
  "pode me dizer",
  "bom dia",
  "boa tarde",
  "boa noite",
  "oi",
  "ola",
];

/** Tira expressões de polidez (inteiras, nunca pedaço de palavra) do texto já normalizado. */
function withoutPoliteness(text: string): string {
  let out = ` ${text.replace(/[!?.…,;:]+/g, " ")} `;
  for (const p of POLITENESS) out = out.split(` ${p} `).join(" ");
  return out.replace(/\s+/g, " ").trim();
}

/** Limites da consulta pontual, já sem a polidez: uma pergunta de cadastro cabe aqui com folga. */
const FACTUAL_MAX_WORDS = 16;
const FACTUAL_MAX_CHARS = 120;

function norm(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
}

/** Assuntos em que errar custa caro — nunca reduzem o esforço. */
const TOUCHY = [
  "reembols",
  "cobran",
  "pagamento",
  "cancel",
  "multa",
  "estorno",
  "hospede",
  "hóspede",
  "reclama",
];

/**
 * A mensagem manda o sistema FAZER algo? (20/09/2026)
 *
 * Até aqui o painel marcava TODA mensagem como ação, o que travava o topo do
 * raciocínio até em "como faço para anexar um vídeo?". Quem decide agora é o
 * verbo escrito: pedido de gravação continua no máximo, pergunta não.
 *
 * Só conta verbo no IMPERATIVO/INFINITIVO de pedido. "Como eu crio uma
 * pendência?" é pergunta — por isso a frase que começa com "como", "o que",
 * "onde", "quando", "por que" ou "qual" não é tratada como ação.
 */
const ACTION_VERBS = [
  "cria",
  "criar",
  "crie",
  "abre",
  "abrir",
  "abra",
  "exclu",
  "apaga",
  "apagar",
  "apague",
  "remov",
  "delet",
  "arquiv",
  "conclu",
  "finaliza",
  "encerra",
  "marca",
  "marcar",
  "marque",
  "define",
  "definir",
  "defina",
  "altera",
  "alterar",
  "altere",
  "muda",
  "mudar",
  "mude",
  "atualiza",
  "reabr",
  "adiciona",
  "adicionar",
  "agenda",
  "agendar",
  "envia",
  "enviar",
  "confirma",
  "confirmar",
  "faz ",
  "faça",
  "avanc",
  "avanç",
];

const QUESTION_START = ["como", "o que", "oque", "onde", "quando", "por que", "porque", "qual", "quais", "quem"];

export function looksLikeAction(message: string): boolean {
  const text = norm(message);
  if (QUESTION_START.some((k) => text.startsWith(norm(k)))) return false;
  return ACTION_VERBS.some((v) => text.includes(norm(v)));
}

/**
 * Decide o esforço para uma mensagem. O padrão é o máximo; só reduz quando a
 * mensagem é comprovadamente trivial ou uma consulta pontual de um dado.
 *
 * `isAction` cobre o caso em que a pessoa está mandando o sistema FAZER algo:
 * ali nunca reduzimos, porque interpretar errado grava dado errado.
 */
export function reasoningFor(
  message: string,
  opts?: { isAction?: boolean; highRisk?: boolean },
): ReasoningEffort {
  return classifyMessage(message, opts).effort;
}

/**
 * C.2 (Router Elástico): categoria estruturada da mensagem, da MESMA escada que decide o esforço (uma fonte só).
 * O router recebe a categoria daqui e nunca reimplementa a regra; mudar a escada muda os dois juntos.
 */
export type MessageCategory = "trivial" | "lookup" | "informativa" | "analitica" | "acao";

export function categoryOf(message: string, opts?: { isAction?: boolean; highRisk?: boolean }): MessageCategory {
  return classifyMessage(message, opts).category;
}

/** Classificação única: categoria + esforço. `reasoningFor` e `categoryOf` leem daqui. */
export function classifyMessage(
  message: string,
  opts?: { isAction?: boolean; highRisk?: boolean },
): { category: MessageCategory; effort: ReasoningEffort } {
  const r = (category: MessageCategory, effort: ReasoningEffort) => ({ category, effort });
  if (opts?.isAction) return r("acao", "max");
  if (opts?.highRisk) return r("analitica", "max");
  if (TOUCHY.some((k) => norm(message).includes(norm(k)))) return r("analitica", "max");
  // 25/09/2026: montar uma ação (achar imóvel, preparar rascunho) não precisa
  // do topo — a gravação passa por cartão de confirmação. "high" responde bem
  // mais rápido com o mesmo modelo.
  if (looksLikeAction(message)) {
    return r("acao", /\b(exclu|apag|delet|remov|cancel)/.test(norm(message)) ? "max" : "high");
  }

  const text = norm(message);
  const words = text.split(/\s+/).filter(Boolean);
  const bare = text.replace(/[!?.…,;:]+$/, "").trim();

  // Saudação solta e afins: só quando a mensagem inteira é isso, para "ok, mas
  // por que a limpeza mudou de dia?" não cair aqui por começar com "ok".
  if (words.length <= 3 && TRIVIAL.map(norm).some((k) => bare === k || bare.startsWith(`${k} `))) {
    return r("trivial", "low");
  }

  const questions = (message.match(/\?/g) ?? []).length;
  const deep = DEEP.some((k) => text.includes(norm(k)));
  const advice = ADVICE.some((k) => text.includes(norm(k)));
  // A pergunta em si, sem a polidez (que pode vir antes: "por favor, qual o endereço do 105?").
  const core = withoutPoliteness(text);
  const coreWords = core.split(" ").filter(Boolean);
  const factual =
    !deep &&
    !advice &&
    questions <= 1 &&
    coreWords.length <= FACTUAL_MAX_WORDS &&
    core.length <= FACTUAL_MAX_CHARS &&
    FACTUAL_START.some((k) => core.startsWith(norm(k)));
  if (factual) return r("lookup", "medium");
  // Julgamento, várias perguntas de uma vez ou um texto longo: é aí que a
  // pessoa realmente escreveu algo que exige pensar.
  // Texto longo sozinho não é motivo para o topo (25/09/2026 — demora).
  if (deep || questions > 1) return r("analitica", "max");

  /**
   * PERGUNTA INFORMATIVA (20/09/2026 — "não pode demorar tanto para responder,
   * nem para a equipe nem para hóspedes").
   *
   * "Como faço para anexar um vídeo?" não manda o sistema fazer nada, não
   * envolve dinheiro nem hóspede e não pede julgamento — e estava pensando no
   * topo, 90 segundos. "high" é o mesmo modelo, com a mesma documentação na
   * mão, respondendo em uma fração do tempo. O topo continua sendo o padrão de
   * tudo que DECIDE ou GRAVA algo.
   */
  return r("informativa", "high");
}

/**
 * Passos de ferramenta disponíveis. Uma pergunta que merece raciocínio também
 * merece espaço para investigar.
 */
export function maxStepsFor(effort: ReasoningEffort): number {
  if (effort === "max" || effort === "xhigh") return 12;
  // Consulta pontual e saudação não precisam de uma dúzia de idas a ferramenta:
  // cada passo é uma chamada paga a mais sobre a mesma pergunta simples.
  return effort === "high" ? 10 : effort === "medium" ? 5 : 2;
}
