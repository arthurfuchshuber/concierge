/**
 * M7.1-CREDS-01 (passo 1): PROCEDIMENTO DE CHEGADA (Dossiê, `procedimento_de_chegada`).
 *
 * Fato operacional próprio, separado das credenciais: onde e como o hóspede pega a chave ou entra (ex.: "a chave fica
 * guardada no local combinado"), SEM senha nem código. Só a equipe cadastra (curadoria humana); a IA não publica nada
 * aqui. A política de senhas (D9, janela de 24 h) e `SENSITIVE_INFO_KEYS` não mudam: este campo NÃO é credencial.
 *
 * A guarda abaixo é a única proteção de entrada: o texto que parece conter senha ou código de acesso é recusado, para
 * que um segredo nunca passe a valer como conhecimento comum.
 */

const CODE_WORD = /senha|password|\bpin\b|c[oó]digo|cadeado|segredo|combina[cç][aã]o|tecla|digit/i;
const CODE_VALUE = /(?:^|[^\d])\d{4,8}(?!\d)/;
const LABELED_SECRET = /(?:senha|password|\bpin\b|c[oó]digo)[^\n:=]{0,30}[:=]\s*\S+/i;

/** Devolve o motivo (linguagem simples) se o texto parece conter segredo; `null` se pode ser cadastrado. */
export function arrivalProcedureProblem(text: string | null | undefined): string | null {
  const t = (text ?? "").trim();
  if (!t) return null;
  if (LABELED_SECRET.test(t)) return "O procedimento de chegada não pode conter senha ou código. Use o campo próprio de senha ou código.";
  // número de 4 a 8 dígitos junto de palavra de código (mesma frase): provável senha, sem recusar número de rua ou de apartamento
  for (const part of t.split(/[.\n;!?]+/)) {
    if (CODE_WORD.test(part) && CODE_VALUE.test(part)) {
      return "O procedimento de chegada não pode conter senha ou código. Use o campo próprio de senha ou código.";
    }
  }
  return null;
}

/** Lança o erro (mensagem simples) quando o texto parece conter segredo. */
export function assertArrivalProcedureSafe(text: string | null | undefined): void {
  const why = arrivalProcedureProblem(text);
  if (why) throw new Error(why);
}
