/**
 * M7.1-CREDS-01 (passo 1): PROCEDIMENTO DE CHEGADA (Dossiê, `procedimento_de_chegada`).
 *
 * Fato operacional próprio, separado das credenciais: como o hóspede chega e entra, nas etapas em que acontece (onde pega a
 * chave, depois garagem, bloco, andar...), SEM senha nem código. É CONTEXTO para a IA julgar em que etapa o hóspede está; não
 * é regra por palavra nem frase pronta. Só a equipe cadastra (curadoria humana); a IA não publica nada
 * aqui. A política de senhas (D9, janela de 24 h) e `SENSITIVE_INFO_KEYS` não mudam: este campo NÃO é credencial.
 *
 * A guarda abaixo é a única proteção de entrada: o texto que parece conter senha ou código de acesso é recusado, para
 * que um segredo nunca passe a valer como conhecimento comum.
 */

import { SECRET_SCRUBBER } from "@/lib/guest-ai/secret-scrub";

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
  // 2ª camada (parecer do GPT, 24/12): o mesmo detector que protege o prompt (números por extenso, separados, rótulos...)
  // também barra na gravação; o que ele marcar como não seguro não é cadastrado como conhecimento comum.
  if (SECRET_SCRUBBER.scan(t).status !== "safe") {
    return "O procedimento de chegada não pode conter senha ou código. Use o campo próprio de senha ou código.";
  }
  return null;
}

/** Lança o erro (mensagem simples) quando o texto parece conter segredo. */
export function assertArrivalProcedureSafe(text: string | null | undefined): void {
  const why = arrivalProcedureProblem(text);
  if (why) throw new Error(why);
}

/**
 * Valor e nota da MESMA linha valem como um texto só (parecer do GPT, 24/12): um segredo dividido entre os dois
 * ("Senha" num, "1234" no outro) não pode passar por checagens isoladas. Vale nas duas ordens.
 */
export function arrivalProcedurePairProblem(value: string | null | undefined, note: string | null | undefined): string | null {
  const v = (value ?? "").trim();
  const n = (note ?? "").trim();
  return arrivalProcedureProblem(v) ?? arrivalProcedureProblem(n) ?? (v && n ? arrivalProcedureProblem(`${v}\n${n}`) ?? arrivalProcedureProblem(`${n}\n${v}`) : null);
}

export function assertArrivalProcedurePairSafe(value: string | null | undefined, note: string | null | undefined): void {
  const why = arrivalProcedurePairProblem(value, note);
  if (why) throw new Error(why);
}

/** Chave da linha no Dossiê (com ou sem o prefixo `f:`). */
export const ARRIVAL_PROCEDURE_ROW = /(^|:)procedimento_de_chegada$/;

type PairRow = { value?: string | null; note?: string | null } | null;
type UpdateQuery = PromiseLike<{ error: unknown; data?: unknown }> & { eq: (a: string, b: string) => UpdateQuery; is: (a: string, b: null) => UpdateQuery; select: (c: string) => UpdateQuery };
// Cliente mínimo (só o que a rotina usa), para poder testar sem banco.
type PairClient = {
  from: (t: string) => {
    select: (c: string) => { eq: (a: string, b: string) => { eq: (a: string, b: string) => { maybeSingle: () => PromiseLike<{ data: unknown; error: unknown }> } } };
    update: (v: Record<string, unknown>) => UpdateQuery;
  };
};

/**
 * Grava valor OU nota do procedimento de chegada conferindo o PAR.
 * (1) lê o campo complementar e FALHA FECHADO se a leitura errar (nunca presume vazio);
 * (2) confere o par antes de gravar; (3) depois de gravar, lê a linha de novo e confere o par que de fato ficou
 * (duas gravações simultâneas podem ter lido o mesmo "antigo"); se o par final não passa, OU se a releitura falha,
 * devolve o campo ao valor anterior e recusa. A devolução é CONDICIONAL ao que esta operação gravou: se outra edição
 * mudou o campo no meio, ela é preservada. Sem migration: o curto intervalo entre gravar e devolver é coberto pela
 * retenção do composer (valor nulo, sem nota).
 */
export async function savePairChecked(
  sb: unknown,
  propertyId: string,
  rowId: string,
  field: "value" | "note",
  next: string,
  write: (patch: Record<string, string | null>) => Promise<void>,
): Promise<void> {
  const c = sb as PairClient;
  const readRow = async (): Promise<PairRow> => {
    const r = await c.from("property_playbook_entries").select("value,note").eq("property_id", propertyId).eq("field_key", rowId).maybeSingle();
    if (r.error) throw new Error("Não conseguimos conferir o procedimento de chegada agora. Nada foi salvo; tente de novo.");
    return (r.data ?? null) as PairRow;
  };
  const before = await readRow();
  if (field === "value") assertArrivalProcedurePairSafe(next, before?.note ?? null);
  else assertArrivalProcedurePairSafe(before?.value ?? null, next);
  const written = next.trim() || null;
  await write({ [field]: written });
  // Devolve true só se alguma linha foi de fato restaurada; false = outra edição mudou o campo e foi preservada.
  const rollback = async (): Promise<boolean> => {
    let q = c.from("property_playbook_entries").update({ [field]: before?.[field] ?? null }).eq("property_id", propertyId).eq("field_key", rowId);
    q = written === null ? q.is(field, null) : q.eq(field, written);
    const { error, data } = await q.select("field_key");
    if (error || !Array.isArray(data)) throw new Error("Não conseguimos desfazer o trecho recusado do procedimento de chegada. Peça apoio antes de continuar.");
    return data.length > 0;
  };
  const preserved = new Error("O trecho recusado não foi desfeito porque outra edição já o alterou (a edição mais nova foi mantida). Confira o procedimento de chegada.");
  let after: PairRow;
  try {
    after = await readRow();
  } catch {
    if (!(await rollback())) throw preserved;
    throw new Error("Não conseguimos conferir o procedimento de chegada depois de salvar. O trecho foi desfeito; tente de novo.");
  }
  try {
    assertArrivalProcedurePairSafe(after?.value ?? null, after?.note ?? null);
  } catch (e) {
    if (!(await rollback())) throw preserved;
    throw e;
  }
}
