/** Motivos gravados quando a PRÓPRIA IA falhou e a pergunta do hóspede ficou sem resposta. Não é problema do imóvel. */
export const CONTINGENCY_REASON =
  "Dúvida do hóspede sem resposta da IA (contingência de tempo): responder pela equipe.";
/** Falha técnica numa consulta/pergunta comercial: a equipe responde; o chat do hóspede não recebe frase padrão. */
export const COMMERCIAL_CONTINGENCY_REASON =
  "Consulta comercial ou de datas sem resposta da IA (contingência de tempo): responder pela equipe.";

export const CONTINGENCY_REASONS: ReadonlySet<string> = new Set([
  CONTINGENCY_REASON,
  COMMERCIAL_CONTINGENCY_REASON,
]);
