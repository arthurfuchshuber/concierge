// Contas Bancárias PJ × PF (29/12/2026, regra do titular). Função pura, segura para o navegador.
//
// PJ: contas da EMPRESA cadastrada; só titular, sócio ou administrador conecta, e ficam na conta do titular.
// PF: contas PESSOAIS de cada usuário; a própria pessoa conecta e só ela enxerga, em qualquer conta.
//
// O que separa as duas é o tipo da instituição no Malvo (`connector.type`), guardado em
// `malvo_items.institution_type`: `PERSONAL_BANK` é PF, o resto é PJ. A conexão nasce com o alcance escrito em
// `clientUserId` (`pf:<pessoa>` ou só `<titular>`), e o servidor recusa a instituição que não é do alcance pedido.

export type BankScope = "pj" | "pf";

export const PERSONAL_BANK_TYPE = "PERSONAL_BANK";
export const BUSINESS_BANK_TYPE = "BUSINESS_BANK";

export const BANK_SCOPE_TITLE: Record<BankScope, string> = { pj: "Contas Bancárias PJ", pf: "Contas Bancárias PF" };

/** Alcance de uma conexão já guardada: só a instituição de pessoa física é PF. */
export const scopeOfInstitution = (institutionType: string | null | undefined): BankScope =>
  institutionType === PERSONAL_BANK_TYPE ? "pf" : "pj";

/** Filtro enviado à janela do Malvo: ela lista só as instituições deste tipo. */
export const connectorTypesFor = (scope: BankScope): string[] => [scope === "pf" ? PERSONAL_BANK_TYPE : BUSINESS_BANK_TYPE];

/**
 * A instituição conectada é do alcance pedido? PF só aceita pessoa física. PJ só aceita empresa (sem tipo informado
 * vale como empresa, como as conexões antigas). Investimentos não entram em nenhuma das duas.
 */
export function acceptsConnector(scope: BankScope, connectorType: string | null | undefined): boolean {
  if (scope === "pf") return connectorType === PERSONAL_BANK_TYPE;
  return connectorType == null || connectorType === "" || connectorType === BUSINESS_BANK_TYPE;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PF_PREFIX = "pf:";

/** Dono da conexão como o Malvo guarda: o titular (PJ) ou `pf:<pessoa>` (PF). */
export const malvoClientUserId = (scope: BankScope, userId: string): string => (scope === "pf" ? `${PF_PREFIX}${userId}` : userId);

/** Lê o dono gravado no Malvo. Qualquer coisa fora do formato = sem dono (a conexão não é guardada). */
export function parseMalvoClientUserId(raw: unknown): { scope: BankScope; userId: string } | null {
  if (typeof raw !== "string") return null;
  const pf = raw.startsWith(PF_PREFIX);
  const userId = pf ? raw.slice(PF_PREFIX.length) : raw;
  return UUID.test(userId) ? { scope: pf ? "pf" : "pj", userId } : null;
}
