/**
 * API DO CONCIERGEIA v1 (17/12/2026): lista FECHADA de escopos. Uma chave só lê (`:read`) ou altera (`:write`)
 * o que tem marcado aqui; escopo desconhecido nunca é aceito na criação nem conta como permissão.
 * Escrita (decisão do titular, 17/12/2026): a chave age SÓ dentro da conta de quem a criou.
 * Valores (dinheiro) só mudam com `finance:write`, além do escopo de escrita do recurso.
 */
export const API_SCOPES = [
  "properties:read",
  "calendar:read",
  "reservations:read",
  "cleanings:read",
  "tasks:read",
  "banks:read",
  "finance:read",
  "calendar:write",
  "reservations:write",
  "cleanings:write",
  "tasks:write",
  "properties:write",
  "finance:write",
] as const;

export type ApiScope = (typeof API_SCOPES)[number];

export const API_SCOPE_LABELS: Record<ApiScope, { title: string; hint: string }> = {
  "properties:read": { title: "Imóveis", hint: "Nome, cidade, horários, capacidade e campos do Dossiê" },
  "calendar:read": { title: "Calendário", hint: "Períodos ocupados e bloqueados, sem nomes" },
  "reservations:read": { title: "Reservas", hint: "Datas, canal, hóspedes e primeiro nome" },
  "cleanings:read": { title: "Limpezas", hint: "Data, situação, tipo e prestadores" },
  "tasks:read": { title: "Pendências", hint: "Título, situação, prazo e imóvel" },
  "banks:read": { title: "Bancos", hint: "Contas conectadas, saldos e extrato" },
  "finance:read": { title: "Valores", hint: "Libera valores nas reservas, limpezas e pendências" },
  "calendar:write": { title: "Bloquear Datas", hint: "Cria, altera e libera bloqueios do calendário" },
  "reservations:write": { title: "Check-in e Check-out", hint: "Confirma a entrada e a saída do hóspede" },
  "cleanings:write": { title: "Limpezas", hint: "Conclui a limpeza e define o prestador" },
  "tasks:write": { title: "Pendências", hint: "Cria, conclui, reabre e cancela pendências" },
  "properties:write": { title: "Dados do Imóvel", hint: "Edita o Dossiê, sem senhas nem códigos de acesso" },
  "finance:write": { title: "Alterar Valores", hint: "Valor da limpeza do imóvel e gasto das pendências" },
};

/** Escopos que alteram dados da conta. */
export function isWriteScope(scope: ApiScope): boolean {
  return scope.endsWith(":write");
}

export function isApiScope(value: unknown): value is ApiScope {
  return typeof value === "string" && (API_SCOPES as readonly string[]).includes(value);
}

/** Só os escopos conhecidos, sem repetição e na ordem da lista fechada. */
export function normalizeScopes(values: unknown): ApiScope[] {
  if (!Array.isArray(values)) return [];
  const set = new Set(values.filter(isApiScope));
  return API_SCOPES.filter((s) => set.has(s));
}

/**
 * As permissões de valores não fazem nada sozinhas: ler valores precisa de um recurso que os tenha, e alterar
 * valores precisa de um recurso de escrita com dinheiro. Devolve a frase do problema, ou `null`.
 */
export function financeScopeProblem(scopes: readonly string[]): string | null {
  const has = (s: ApiScope) => scopes.includes(s);
  if (has("finance:read") && !has("reservations:read") && !has("cleanings:read") && !has("tasks:read") && !has("properties:read")) {
    return "Valores só valem junto com Reservas, Limpezas, Pendências ou Imóveis.";
  }
  if (has("finance:write") && !has("tasks:write") && !has("properties:write")) {
    return "Alterar Valores só vale junto com Pendências ou Dados do Imóvel.";
  }
  return null;
}
