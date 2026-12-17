/**
 * API DE LEITURA v1 (17/12/2026): lista FECHADA de escopos. Uma chave só lê o que tem marcado aqui; escopo
 * desconhecido nunca é aceito na criação nem conta como permissão na leitura.
 */
export const API_SCOPES = [
  "properties:read",
  "calendar:read",
  "reservations:read",
  "cleanings:read",
  "finance:read",
] as const;

export type ApiScope = (typeof API_SCOPES)[number];

export const API_SCOPE_LABELS: Record<ApiScope, { title: string; hint: string }> = {
  "properties:read": { title: "Imóveis", hint: "Nome, cidade, horários e capacidade" },
  "calendar:read": { title: "Calendário", hint: "Períodos ocupados e bloqueados, sem nomes" },
  "reservations:read": { title: "Reservas", hint: "Datas, canal, hóspedes e primeiro nome" },
  "cleanings:read": { title: "Limpezas", hint: "Data, situação e tipo da limpeza" },
  "finance:read": { title: "Valores", hint: "Libera valores nas reservas e limpezas" },
};

export function isApiScope(value: unknown): value is ApiScope {
  return typeof value === "string" && (API_SCOPES as readonly string[]).includes(value);
}

/** Só os escopos conhecidos, sem repetição e na ordem da lista fechada. */
export function normalizeScopes(values: unknown): ApiScope[] {
  if (!Array.isArray(values)) return [];
  const set = new Set(values.filter(isApiScope));
  return API_SCOPES.filter((s) => set.has(s));
}
