// CONTRATO ÚNICO DE ERRO DAS FERRAMENTAS DO ASSISTENTE (15/12/2026, M7.1 Operational F1).
// Antes, cada ferramenta devolvia `{ erro: "texto livre" }` e três delas devolviam a mensagem crua do banco. O modelo
// precisava adivinhar pelo texto se valia tentar de novo, pedir dado à pessoa ou dizer que não tinha acesso. Agora
// todo erro chega com `codigo` estável e `orientacao`, para a IA continuar conduzindo (invariante de autonomia) em
// vez de travar ou inventar. Regras: nunca expor mensagem crua do banco; vazio por RLS não prova inexistência; uma
// linha não encontrada (PGRST116) não vira "não existe" sem prova.

export type ToolErrorCode =
  | "sem_permissao"
  | "fora_do_alcance"
  | "dados_invalidos"
  | "regra_de_negocio"
  | "estado_atual_impede"
  | "falha_leitura"
  | "falha_gravacao"
  | "servico_externo"
  | "tempo_esgotado"
  | "limite_atingido"
  | "indeterminado";

export type ToolError = {
  erro: string;
  codigo: ToolErrorCode;
  orientacao: string;
  recuperavel: boolean;
};

const GUIDANCE: Record<ToolErrorCode, { orientacao: string; recuperavel: boolean }> = {
  sem_permissao: {
    orientacao:
      "A pessoa não tem permissão para isso. Diga com naturalidade; quem libera acesso é o titular da conta.",
    recuperavel: false,
  },
  fora_do_alcance: {
    orientacao:
      "Não aparece no alcance desta pessoa. Não afirme que não existe: pode ser falta de acesso. Confira o nome ou o id com outra ferramenta de busca antes de desistir.",
    recuperavel: true,
  },
  dados_invalidos: {
    orientacao:
      "Algum dado da chamada está faltando ou no formato errado. Corrija com o que você já sabe ou pergunte só o que falta à pessoa.",
    recuperavel: true,
  },
  regra_de_negocio: {
    orientacao:
      "Uma regra do sistema não permite isso por aqui. Explique a regra em linguagem simples e ofereça o caminho que existe.",
    recuperavel: false,
  },
  estado_atual_impede: {
    orientacao:
      "O registro já está no estado pedido ou num estado que impede a ação. Informe a situação atual; não repita a ação.",
    recuperavel: false,
  },
  falha_leitura: {
    orientacao:
      "A leitura falhou agora. Pode tentar de novo uma vez; se falhar de novo, responda com o que já tem e diga o que não deu para confirmar. Nunca trate a falha como inexistência do dado.",
    recuperavel: true,
  },
  falha_gravacao: {
    orientacao:
      "A gravação falhou e NADA foi salvo. Diga isso claramente; pode tentar de novo uma vez.",
    recuperavel: true,
  },
  servico_externo: {
    orientacao:
      "Um serviço externo não respondeu ou não está configurado. Responda com o que tem e diga o que ficou sem confirmar.",
    recuperavel: true,
  },
  tempo_esgotado: {
    orientacao:
      "Esta consulta não respondeu a tempo. Responda com os dados que você já tem e diga, em linguagem simples, o que não deu para confirmar agora.",
    recuperavel: true,
  },
  limite_atingido: {
    orientacao: "Um limite de uso foi atingido. Informe o limite e quando ele volta, se souber.",
    recuperavel: false,
  },
  indeterminado: {
    orientacao:
      "Não deu para saber o motivo. Não conclua que o dado não existe nem que a ação foi feita; diga o que ficou em aberto.",
    recuperavel: true,
  },
};

export function toolError(codigo: ToolErrorCode, erro: string): ToolError {
  const g = GUIDANCE[codigo];
  return { erro, codigo, orientacao: g.orientacao, recuperavel: g.recuperavel };
}

type DbErrorLike = { code?: string | null; message?: string | null } | null | undefined;

// Traduz um erro do PostgREST/Postgres para o contrato. A mensagem do banco NUNCA sai: só o texto simples abaixo.
export function fromDbError(
  error: DbErrorLike,
  op: "leitura" | "gravacao",
  oQue = op === "leitura" ? "esses dados" : "essa alteração",
): ToolError {
  const code = String(error?.code ?? "");
  if (code === "42501" || code === "PGRST301")
    return toolError("sem_permissao", `Sem permissão para acessar ${oQue}.`);
  // PGRST116 = zero (ou várias) linhas num .single(): com RLS, zero linhas não prova que não existe.
  if (code === "PGRST116")
    return toolError("indeterminado", `Não consegui localizar ${oQue} com segurança.`);
  if (code === "23505")
    return toolError(
      "estado_atual_impede",
      `Já existe um registro igual; ${oQue} não foi gravada.`,
    );
  if (
    code === "23503" ||
    code === "23502" ||
    code === "23514" ||
    code === "22P02" ||
    code === "22007"
  )
    return toolError("dados_invalidos", `Algum dado de ${oQue} não foi aceito pelo sistema.`);
  return op === "leitura"
    ? toolError("falha_leitura", `Não consegui ler ${oQue} agora.`)
    : toolError("falha_gravacao", `Não consegui gravar ${oQue} agora.`);
}

// Classificação dos textos de erro que as ferramentas já devolvem (frases simples, escritas por nós). A ordem importa:
// a primeira família que casa vence. O que não casa vira `indeterminado`, nunca "não existe".
const FAMILIES: Array<[ToolErrorCode, RegExp]> = [
  ["tempo_esgotado", /^tempo_esgotado$|não respondeu a tempo/],
  ["limite_atingido", /(^|\s)limite de\s/],
  [
    "fora_do_alcance",
    /não encontrad[oa] ou (sem acesso|você não possui)|fora do alcance|ou inexistente/,
  ],
  ["sem_permissao", /não tem acesso|sem permissão|não possui permissão|não tem imóveis visíveis/],
  ["estado_atual_impede", /(^|\s)já (está|têm|tem) |ainda não tem identificador/],
  [
    "regra_de_negocio",
    /só é possível|não pode ser alterado|é feito no livro|só existe no modo|não tem proprietário vinculado/,
  ],
  [
    "servico_externo",
    /serviço de|agenda google|gerador|não está conectad|não está disponível agora|requer a configuração|trajeto confiável/,
  ],
  ["falha_gravacao", /não consegui (guardar|gravar|salvar|gerar)|foi gerad[oa].*mas/],
  ["falha_leitura", /não consegui ler|não consegui consultar/],
  [
    "dados_invalidos",
    /^informe\s|inválid|^use\s|^diga\s|^descreva\s|precisa[m]? de um título|preciso saber|nenhuma alteração informada|não veio arquivo|sem coordenadas|não tem coordenadas|não possui coordenadas|^essa reserva é de outro/,
  ],
  ["fora_do_alcance", /^nenhum[a]? .*(encontrad|casa com)|^não encontrei|nada encontrado/],
];

export function classifyToolErrorMessage(message: string): ToolErrorCode {
  const m = message.toLowerCase();
  for (const [code, re] of FAMILIES) if (re.test(m)) return code;
  return "indeterminado";
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

// Aplicado a TODO resultado de ferramenta antes de ir ao modelo. Resultado sem `erro` passa intacto. Resultado com
// `erro` ganha `codigo`, `recuperavel` e `orientacao` (a orientação própria da ferramenta, se houver, é preservada).
export function normalizeToolResult<T>(value: T): T | (T & ToolError) {
  if (!isPlainObject(value) || typeof value.erro !== "string") return value;
  const codigo =
    typeof value.codigo === "string" && value.codigo in GUIDANCE
      ? (value.codigo as ToolErrorCode)
      : classifyToolErrorMessage(value.erro);
  const g = GUIDANCE[codigo];
  return {
    ...value,
    codigo,
    recuperavel: typeof value.recuperavel === "boolean" ? value.recuperavel : g.recuperavel,
    orientacao:
      typeof value.orientacao === "string" && value.orientacao ? value.orientacao : g.orientacao,
  } as T & ToolError;
}

// Leitura com `.limit(n)` que voltou cheia: o resultado PODE estar cortado. Quem agrega precisa dizer isso.
export function hitLimit(rows: readonly unknown[] | null | undefined, limit: number): boolean {
  return (rows?.length ?? 0) >= limit;
}

export const TRUNCATION_NOTE =
  "O resultado bateu no limite de leitura e pode estar incompleto: diga isso ao apresentar totais e sugira um filtro menor (período ou imóveis).";

// M7.5.9: leitura limitada com prova de corte. Quem lê pede `limite + 1` linhas; a linha a mais só prova que
// existe mais (nunca é devolvida). Exatamente `limite` linhas = leitura completa; `limite + 1` = cortada.
// Resposta que não é lista (null, undefined, objeto) NUNCA é "leitura vazia e completa": volta `invalida: true` e quem
// chamou responde com falha de leitura. Lista vazia real `[]` é leitura completa.
export function limitedRows<T>(
  rows: readonly T[] | null | undefined,
  limit: number,
): { rows: T[]; cortado: boolean; invalida: boolean } {
  if (!Array.isArray(rows)) return { rows: [], cortado: false, invalida: true };
  const all = [...rows];
  return all.length > limit
    ? { rows: all.slice(0, limit), cortado: true, invalida: false }
    : { rows: all, cortado: false, invalida: false };
}

export const PARTIAL_READ_NOTE =
  "A consulta atingiu o limite de leitura; existem registros adicionais não incluídos. Não trate o que veio como o total: diga que é parcial e sugira um filtro menor.";
