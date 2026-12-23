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
  "documents:read",
  "contracts:read",
  "stakeholders:read",
  "chat:read",
  "integrations:read",
  "access:read",
  "records:read",
  "guests:read",
  "team:read",
  "account:read",
  "fiscal:read",
  "ai:read",
  "activity:read",
  "calendar:write",
  "reservations:write",
  "cleanings:write",
  "tasks:write",
  "properties:write",
  "finance:write",
  "documents:write",
  "contracts:write",
  "stakeholders:write",
  "chat:write",
  "access:write",
  "records:write",
  "guests:write",
  "team:write",
  "account:write",
  "fiscal:write",
  "banks:write",
  "integrations:write",
  "ai:write",
] as const;

export type ApiScope = (typeof API_SCOPES)[number];

export const API_SCOPE_LABELS: Record<ApiScope, { title: string; hint: string }> = {
  "properties:read": { title: "Imóveis", hint: "Nome, cidade, horários, capacidade e campos do Dossiê" },
  "calendar:read": { title: "Calendário", hint: "Períodos ocupados e bloqueados, sem nomes" },
  "reservations:read": { title: "Reservas", hint: "Datas, canal, hóspedes e primeiro nome" },
  "cleanings:read": { title: "Limpezas", hint: "Data, situação, tipo e prestadores" },
  "tasks:read": { title: "Pendências", hint: "Título, situação, prazo e imóvel" },
  "banks:read": { title: "Bancos", hint: "Contas conectadas, saldos e extrato" },
  "finance:read": { title: "Valores", hint: "Valores de reservas, limpezas e pendências, e o financeiro dos proprietários" },
  "documents:read": { title: "Documentos", hint: "PDFs guardados na ficha dos proprietários, com o arquivo" },
  "contracts:read": { title: "Contratos", hint: "Contratos do ClickSign: situação, signatários e o arquivo" },
  "stakeholders:read": { title: "Proprietários e Prestadores", hint: "Cadastro completo, com documento, contato e endereço" },
  "chat:read": { title: "Atendimento", hint: "Conversas e mensagens com os hóspedes" },
  "integrations:read": { title: "Integrações", hint: "O que está conectado na conta e a situação de cada conexão" },
  "access:read": { title: "Acessos", hint: "Senhas, códigos e Wi-Fi dos imóveis" },
  "records:read": { title: "Registros", hint: "Situações e registros das reservas e dos imóveis" },
  "guests:read": { title: "Hóspedes", hint: "Cadastro dos hóspedes: nome, telefone, documentos e placas" },
  "team:read": { title: "Equipe", hint: "Pessoas da equipe, convites e permissões" },
  "account:read": { title: "Empresa e Assinatura", hint: "Dados da empresa, plano, cobrança e pagamentos" },
  "fiscal:read": { title: "Notas Fiscais", hint: "Empresas, notas emitidas, serviços e os arquivos das notas" },
  "ai:read": { title: "Inteligência Artificial", hint: "Aprendizados, situações regionais, decisões pendentes e a chave da IA de cada anúncio" },
  "activity:read": { title: "Atividade", hint: "Registro detalhado e resumo de uso dos operadores da conta" },
  "calendar:write": { title: "Bloquear Datas", hint: "Bloqueios do calendário e eventos no Google Agenda" },
  "reservations:write": { title: "Check-in e Check-out", hint: "Confirma a entrada e a saída e responde pedidos de alteração do Airbnb" },
  "cleanings:write": { title: "Limpezas", hint: "Cria, conclui a limpeza e define o prestador" },
  "tasks:write": { title: "Pendências", hint: "Cria, conclui, reabre e cancela pendências" },
  "properties:write": { title: "Dados do Imóvel", hint: "Edita o Dossiê e as regras do anúncio, sem senhas nem códigos" },
  "finance:write": { title: "Alterar Valores", hint: "Valor de limpezas, pendências, taxas e lançamentos, e cobranças, pagamentos e devoluções no Asaas e no BTG Pactual" },
  "documents:write": { title: "Documentos", hint: "Envia e exclui PDFs da ficha dos proprietários" },
  "contracts:write": { title: "Contratos", hint: "Envia, cancela, reenvia e atualiza contratos no ClickSign" },
  "stakeholders:write": { title: "Proprietários e Prestadores", hint: "Cria e altera cadastros" },
  "chat:write": { title: "Responder Hóspedes", hint: "Envia mensagem ao hóspede ou nota interna na conversa" },
  "access:write": { title: "Alterar Acessos", hint: "Altera senhas, códigos e Wi-Fi dos imóveis" },
  "records:write": { title: "Registros", hint: "Cria, edita e exclui situações e registros" },
  "guests:write": { title: "Hóspedes", hint: "Altera o e-mail da portaria dos imóveis" },
  "team:write": { title: "Gerir Equipe", hint: "Convida, remove, muda o papel e as permissões da equipe" },
  "account:write": { title: "Alterar Empresa", hint: "Altera os dados da empresa da conta" },
  "fiscal:write": { title: "Emitir Notas Fiscais", hint: "Prepara, autoriza e cancela notas e cadastra serviços" },
  "banks:write": { title: "Bancos", hint: "Atualiza e desconecta bancos conectados" },
  "integrations:write": { title: "Integrações", hint: "Importa, liga, desliga e atualiza anúncios do Airbnb, modo de operação e anúncios gêmeos" },
  "ai:write": { title: "Gerir a IA", hint: "Liga a IA por anúncio, escolhe quem assina, edita aprendizados e responde decisões pendentes" },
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
 * FASE 53 (18/12/2026) — CHAVE MESTRA ELÁSTICA. Lista CONGELADA dos 39 escopos existentes em 18/12/2026
 * (não editar ao criar escopo novo: escopo novo entra só em `API_SCOPES`).
 *
 * Uma chave que tem TODOS estes escopos foi criada com permissão total; ela passa a valer para todo escopo
 * de `API_SCOPES`, inclusive os criados depois, sem regerar a chave. Chave com qualquer escopo a menos
 * continua exatamente com o que foi marcado (lista fechada). A restrição por imóveis da chave não muda.
 */
export const FULL_ACCESS_BASELINE_SCOPES: readonly ApiScope[] = [
  "properties:read",
  "calendar:read",
  "reservations:read",
  "cleanings:read",
  "tasks:read",
  "banks:read",
  "finance:read",
  "documents:read",
  "contracts:read",
  "stakeholders:read",
  "chat:read",
  "integrations:read",
  "access:read",
  "records:read",
  "guests:read",
  "team:read",
  "account:read",
  "fiscal:read",
  "ai:read",
  "activity:read",
  "calendar:write",
  "reservations:write",
  "cleanings:write",
  "tasks:write",
  "properties:write",
  "finance:write",
  "documents:write",
  "contracts:write",
  "stakeholders:write",
  "chat:write",
  "access:write",
  "records:write",
  "guests:write",
  "team:write",
  "account:write",
  "fiscal:write",
  "banks:write",
  "integrations:write",
  "ai:write",
];

/** A chave foi criada com permissão total (tem todos os escopos da lista congelada). */
export function isFullAccessKey(stored: readonly string[]): boolean {
  const set = new Set(stored);
  return FULL_ACCESS_BASELINE_SCOPES.every((s) => set.has(s));
}

/** Escopos que valem de fato para a chave: chave mestra = todos os de `API_SCOPES`; as demais, o que foi gravado. */
export function effectiveScopes(stored: unknown): ApiScope[] {
  return effectiveScopesFor(stored, API_SCOPES);
}

/** Mesma regra sobre um catálogo qualquer (a suíte da Fase 53 simula escopo novo sem mexer na lista real). */
export function effectiveScopesFor<S extends string>(stored: unknown, catalog: readonly S[]): S[] {
  if (!Array.isArray(stored)) return [];
  const set = new Set(stored.filter((v): v is string => typeof v === "string"));
  const known = catalog.filter((s) => set.has(s));
  return isFullAccessKey(known) ? [...catalog] : known;
}
