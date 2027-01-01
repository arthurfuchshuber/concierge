/**
 * AÇÕES DA API DO CONCIERGEIA v1 (17/12/2026, regra do titular: "TUDO para leitura e escrita, quando for possível
 * editar", e a API tem de ser dinâmica e elástica).
 *
 * Cada linha aqui abre UMA rotina das telas para a API, pelo nome que ela tem no sistema. A API não copia regra:
 * `POST /actions/{nome}` valida o pedido com o MESMO validador da tela e roda o MESMO corpo (`run<Nome>`), com o
 * titular da chave como autor. Então campo novo, regra nova ou recusa nova da tela valem na API sem tocar aqui.
 *
 * O que esta lista declara é só o que a API precisa saber para ser segura:
 *  - `scope` (e `also`): permissões exigidas da chave;
 *  - `ids`: de que tipo é cada identificador do pedido. A API prova, ANTES de rodar, que cada um é da conta e dos
 *    imóveis da chave; identificador não declarado é recusado (as rotinas rodam com o cliente de serviço, sem a
 *    proteção de linha do banco);
 *  - `propertyScope`: lista de imóveis que a API preenche/corta pelos imóveis da chave;
 *  - `wide`: vale para a conta inteira (chave restrita a alguns imóveis é recusada).
 *
 * `coverage.ts` obriga TODA rotina de tela a estar classificada: nesta lista, numa rota própria ou fora da API com
 * o motivo. Rotina nova sem classificação quebra o teste. Puro e seguro para o navegador.
 */
import type { ApiScope } from "./scopes";

export type ProofKind =
  | "property" | "conversation" | "message" | "task" | "extra" | "reservation" | "arrival" | "guest_form"
  | "record" | "record_group" | "recurrence" | "series_key" | "owner" | "provider" | "stakeholder" | "activity"
  | "situation" | "situation_ref" | "category" | "member" | "member_user" | "invite"
  /** Pendência que pode ainda não existir (desfazer uma exclusão): se existir, tem de ser da conta. */
  | "task_new"
  /** Proprietário ou prestador da conta (quem paga, quem recebe). */
  | "party"
  /** Aprendizado, situação regional e decisão pendente da IA, sempre da conta da chave. */
  | "learning" | "regional" | "decision"
  /** Conta do Airbnb (canal) conectada à conta da chave. */
  | "channel"
  /** Conta do titular da chave: sempre preenchida pela API, nunca escolhida pelo pedido. */
  | "account"
  /** A própria rotina confere este identificador contra a conta (lido e confirmado no código dela). */
  | "routine"
  /** Conteúdo livre (texto, listas da própria tela): não é referência a registro. */
  | "free";

export type ApiActionDef = {
  /** Nome público = nome da rotina da tela. */
  name: string;
  module: string;
  kind: "read" | "write";
  scope: ApiScope;
  also?: readonly ApiScope[];
  area: string;
  what: string;
  ids?: Readonly<Record<string, ProofKind>>;
  propertyScope?: string;
  wide?: true;
  /**
   * A ação também vale para o que é da PRÓPRIA pessoa (Contas Bancárias PF): com `scope: "pf"` no pedido ela roda em
   * nome de quem criou a chave, sem as travas da conta da empresa (imóveis, sócio) e com o escopo só individual.
   */
  personal?: true;
  /** Identificadores que não são UUID, provados pelo caminho declarado: anúncio do Airbnb e caminho de arquivo. */
  strings?: Readonly<Record<string, StringProof>>;
  /** Campos que a API fixa, porque a chave age só dentro da própria conta. */
  fixed?: Readonly<Record<string, string>>;
  /** A rotina descobre a conta pela pessoa: a API recusa titular que também é membro de outra conta. */
  soleAccount?: true;
  /** Incluída pela auto-descoberta (`action-auto-discovery.server.ts`), sem linha no catálogo. */
  auto?: true;
  /** Tamanho máximo do pedido quando ele leva um arquivo (áudio). */
  maxBodyBytes?: number;
};

/**
 * `listing`: anúncio do Airbnb de imóvel da chave; `storage_path`: arquivo guardado na pasta de um imóvel da chave;
 * `property`: imóvel da chave quando o validador da tela aceita texto livre (o banco aceita UUID em outros formatos).
 */
export type StringProof = "listing" | "storage_path" | "property";

const acct = { accountOwnerId: "account" } as const;
const own = { ownerId: "account" } as const;
const stay = { logId: "guest_form", reservationId: "reservation" } as const;
const file = { path: "storage_path" } as const;
const oldPerm = { fixed: { context: "account" }, soleAccount: true, wide: true } as const;
const A = (name: string, module: string, kind: "read" | "write", scope: ApiScope, area: string, what: string, rest: Partial<ApiActionDef> = {}): ApiActionDef => ({ name, module, kind, scope, area, what, ...rest });

export const API_ACTIONS: readonly ApiActionDef[] = [
  // ---- Atendimento ----
  { name: "claimHandoffConversation", module: "handoff", kind: "write", scope: "chat:write", area: "Atendimento", what: "Assume a conversa", ids: { conversationId: "conversation" } },
  { name: "releaseHandoffConversation", module: "handoff", kind: "write", scope: "chat:write", area: "Atendimento", what: "Devolve a conversa para a IA", ids: { conversationId: "conversation" } },
  { name: "resolveHandoffConversation", module: "handoff", kind: "write", scope: "chat:write", area: "Atendimento", what: "Encerra a conversa", ids: { conversationId: "conversation" } },
  { name: "reopenHandoffConversation", module: "handoff", kind: "write", scope: "chat:write", area: "Atendimento", what: "Reabre uma conversa encerrada", ids: { conversationId: "conversation" } },
  { name: "transferHandoffConversation", module: "handoff", kind: "write", scope: "chat:write", area: "Atendimento", what: "Transfere a conversa para outra pessoa da equipe", ids: { conversationId: "conversation", toUserId: "routine" } },
  { name: "editHandoffMessage", module: "handoff", kind: "write", scope: "chat:write", area: "Atendimento", what: "Edita uma mensagem da equipe (onde o canal permite)", ids: { conversationId: "conversation", messageId: "message" } },
  { name: "deleteHandoffMessage", module: "handoff", kind: "write", scope: "chat:write", area: "Atendimento", what: "Apaga uma mensagem da equipe (onde o canal permite)", ids: { conversationId: "conversation", messageId: "message" } },

  // ---- Proprietários e prestadores ----
  { name: "deleteStakeholder", module: "stakeholders", kind: "write", scope: "stakeholders:write", area: "Cadastros", what: "Exclui um proprietário ou prestador", ids: { id: "stakeholder", ...acct }, wide: true },
  { name: "setStakeholderStatus", module: "stakeholders", kind: "write", scope: "stakeholders:write", area: "Cadastros", what: "Muda a situação do cadastro (ativo, pausado, cancelado…)", ids: { id: "stakeholder", ...acct }, wide: true },
  { name: "resolveScheduledCancellation", module: "stakeholders", kind: "write", scope: "stakeholders:write", area: "Cadastros", what: "Confirma ou reverte um cancelamento agendado", ids: { id: "stakeholder" }, wide: true },
  { name: "linkPropertyToOwner", module: "stakeholders", kind: "write", scope: "stakeholders:write", area: "Cadastros", what: "Vincula ou desvincula um imóvel de um proprietário", ids: { ownerId: "owner", propertyId: "property", ...acct } },
  { name: "linkPropertyToProvider", module: "stakeholders", kind: "write", scope: "stakeholders:write", area: "Cadastros", what: "Vincula ou desvincula um imóvel de um prestador", ids: { providerId: "provider", propertyId: "property", ...acct } },
  { name: "addStakeholderNote", module: "stakeholders", kind: "write", scope: "stakeholders:write", area: "Cadastros", what: "Anota uma observação na ficha", ids: { id: "stakeholder", ...acct }, wide: true },
  { name: "saveStakeholderActivity", module: "stakeholders", kind: "write", scope: "stakeholders:write", area: "Cadastros", what: "Cria ou altera uma atividade da ficha", ids: { stakeholderId: "stakeholder", id: "activity" }, wide: true },
  { name: "setStakeholderActivityStatus", module: "stakeholders", kind: "write", scope: "stakeholders:write", area: "Cadastros", what: "Muda a situação de uma atividade", ids: { id: "activity" }, wide: true },
  { name: "deleteStakeholderActivity", module: "stakeholders", kind: "write", scope: "stakeholders:write", area: "Cadastros", what: "Exclui uma atividade", ids: { id: "activity" }, wide: true },
  { name: "saveStakeholderAlias", module: "stakeholder-links", kind: "write", scope: "stakeholders:write", area: "Cadastros", what: "Ensina um vínculo (e-mail, nome, documento) de um cadastro", ids: { stakeholderId: "stakeholder" }, wide: true },
  { name: "deleteStakeholderAlias", module: "stakeholder-links", kind: "write", scope: "stakeholders:write", area: "Cadastros", what: "Remove um vínculo aprendido", wide: true },
  { name: "listProviderCategories", module: "provider-categories", kind: "read", scope: "stakeholders:read", area: "Cadastros", what: "Categorias de serviço dos prestadores", wide: true },
  { name: "saveProviderCategory", module: "provider-categories", kind: "write", scope: "stakeholders:write", area: "Cadastros", what: "Cria ou renomeia uma categoria de serviço", ids: { id: "category" }, wide: true },
  { name: "deleteProviderCategory", module: "provider-categories", kind: "write", scope: "stakeholders:write", area: "Cadastros", what: "Exclui uma categoria de serviço", ids: { id: "category" }, wide: true },
  { name: "refreshClicksignStakeholderData", module: "clicksign", kind: "write", scope: "contracts:write", also: ["stakeholders:write"], area: "Contratos", what: "Atualiza as fichas com os dados dos contratos assinados", wide: true },

  // ---- Equipe ----
  { name: "listMyTeam", module: "team", kind: "read", scope: "team:read", area: "Equipe", what: "Pessoas da equipe e convites", ids: acct, wide: true },
  { name: "inviteTeamMember", module: "team", kind: "write", scope: "team:write", area: "Equipe", what: "Convida uma pessoa para a equipe (envia e-mail)", ids: acct, wide: true },
  { name: "revokeTeamInvite", module: "team", kind: "write", scope: "team:write", area: "Equipe", what: "Cancela um convite", ids: { inviteId: "invite", ...acct }, wide: true },
  { name: "resendTeamInvite", module: "team", kind: "write", scope: "team:write", area: "Equipe", what: "Reenvia um convite (envia e-mail)", ids: { inviteId: "invite", ...acct }, wide: true },
  { name: "removeTeamMember", module: "team", kind: "write", scope: "team:write", area: "Equipe", what: "Remove uma pessoa da equipe", ids: { memberId: "member", ...acct }, wide: true },
  { name: "updateTeamMemberRole", module: "team", kind: "write", scope: "team:write", area: "Equipe", what: "Muda o papel de uma pessoa da equipe", ids: { memberId: "member", ...acct }, wide: true },
  { name: "listMemberPermissions", module: "member-permissions", kind: "read", scope: "team:read", area: "Equipe", what: "Permissões de cada pessoa da equipe", ids: acct, wide: true },
  { name: "updateMemberPermission", module: "member-permissions", kind: "write", scope: "team:write", area: "Equipe", what: "Concede ou retira uma permissão de uma pessoa", ids: { memberUserId: "member_user", ...acct }, wide: true },

  // ---- Hóspedes ----
  { name: "listOwnerGuestForms", module: "guide-access-admin", kind: "read", scope: "guests:read", area: "Hóspedes", what: "Cadastro dos hóspedes da conta", ids: acct, wide: true },
  { name: "listGuideAccessLogs", module: "guide-access-admin", kind: "read", scope: "guests:read", area: "Hóspedes", what: "Cadastros dos hóspedes de um imóvel", ids: { propertyId: "property" } },
  { name: "savePortariaEmail", module: "guide-access-admin", kind: "write", scope: "guests:write", area: "Hóspedes", what: "Define o e-mail da portaria do imóvel", ids: { propertyId: "property" } },

  // ---- Operação ----
  { name: "revertArrival", module: "dashboard", kind: "write", scope: "reservations:write", area: "Operação", what: "Desfaz uma etapa da estadia (check-in, check-out, limpeza, não compareceu)", ids: stay },
  { name: "markNoShow", module: "dashboard", kind: "write", scope: "reservations:write", area: "Operação", what: "Marca a reserva como Não Compareceu", ids: stay },
  { name: "updateGuestStayDates", module: "dashboard", kind: "write", scope: "reservations:write", area: "Operação", what: "Corrige as datas de entrada e saída do cadastro do hóspede", ids: { logId: "guest_form" } },
  { name: "updateGuestArrivalTime", module: "dashboard", kind: "write", scope: "reservations:write", area: "Operação", what: "Define o horário previsto de chegada", ids: { logId: "guest_form" } },
  { name: "getReservationJourney", module: "reservation-journey", kind: "read", scope: "reservations:read", also: ["finance:read"], area: "Operação", what: "Jornada completa da reserva", ids: stay },

  // ---- Limpezas ----
  { name: "listCleaningApprovals", module: "cleaning-approval", kind: "read", scope: "cleanings:read", also: ["finance:read"], area: "Limpezas", what: "Limpezas completas aguardando aprovação", ids: { ...own, propertyIds: "property" }, propertyScope: "propertyIds" },
  { name: "decideCleaningApproval", module: "cleaning-approval", kind: "write", scope: "cleanings:write", also: ["finance:write"], area: "Limpezas", what: "Aprova a limpeza completa ou paga como normal", ids: { id: "arrival", ...own } },
  { name: "undoCleaningDecision", module: "cleaning-approval", kind: "write", scope: "cleanings:write", also: ["finance:write"], area: "Limpezas", what: "Desfaz a decisão da limpeza completa", ids: { id: "arrival", ...own } },
  { name: "setCleaningType", module: "cleaning-price", kind: "write", scope: "cleanings:write", also: ["finance:write"], area: "Limpezas", what: "Troca o tipo da limpeza concluída (normal ou completa)", ids: { statusId: "arrival" } },
  { name: "setCleaningConcludedAt", module: "finance-edit", kind: "write", scope: "cleanings:write", area: "Limpezas", what: "Corrige a data e a hora da conclusão da limpeza", ids: { statusId: "arrival" } },
  { name: "reopenManualCleaning", module: "manual-cleaning", kind: "write", scope: "cleanings:write", area: "Limpezas", what: "Reabre uma limpeza manual concluída", ids: { statusId: "arrival" } },

  // ---- Pendências, recorrências e serviços ----
  { name: "deleteTasks", module: "tasks", kind: "write", scope: "tasks:write", area: "Pendências", what: "Exclui pendências definitivamente", ids: { taskIds: "task" } },
  { name: "setTasksStatusBulk", module: "tasks", kind: "write", scope: "tasks:write", area: "Pendências", what: "Arquiva ou reabre várias pendências", ids: { taskIds: "task" } },
  { name: "skipTaskOccurrence", module: "tasks", kind: "write", scope: "tasks:write", area: "Pendências", what: "Pula a ocorrência atual de uma pendência recorrente", ids: { taskId: "task" } },
  { name: "returnTaskToProvider", module: "tasks", kind: "write", scope: "tasks:write", area: "Pendências", what: "Devolve ao prestador a pendência relatada", ids: { taskId: "task" } },
  { name: "listRecurrences", module: "recurrences", kind: "read", scope: "tasks:read", area: "Pendências", what: "Séries de manutenção e limpeza que se repetem", ids: { propertyId: "property", propertyIds: "property" }, propertyScope: "propertyIds" },
  { name: "createRecurrences", module: "recurrences", kind: "write", scope: "tasks:write", area: "Pendências", what: "Cria uma série que se repete nos imóveis", ids: { propertyIds: "property", seriesKey: "series_key" } },
  { name: "updateRecurrence", module: "recurrences", kind: "write", scope: "tasks:write", area: "Pendências", what: "Pausa, retoma, encerra ou edita uma série", ids: { id: "recurrence" } },
  { name: "skipRecurrenceOccurrence", module: "recurrences", kind: "write", scope: "tasks:write", area: "Pendências", what: "Pula uma ocorrência da série", ids: { taskId: "task" } },
  { name: "listServiceSituations", module: "service-situations", kind: "read", scope: "tasks:read", area: "Serviços", what: "Situações de serviço da conta", ids: own, wide: true },
  { name: "createServiceSituation", module: "service-situations", kind: "write", scope: "tasks:write", area: "Serviços", what: "Cria uma situação de serviço", ids: own, wide: true },
  { name: "updateServiceSituation", module: "service-situations", kind: "write", scope: "tasks:write", area: "Serviços", what: "Altera uma situação de serviço", ids: { id: "situation", ...own }, wide: true },
  { name: "deleteServiceSituation", module: "service-situations", kind: "write", scope: "tasks:write", area: "Serviços", what: "Exclui uma situação de serviço", ids: { id: "situation", ...own }, wide: true },
  { name: "getServiceExtras", module: "service-situations", kind: "read", scope: "tasks:read", also: ["finance:read"], area: "Serviços", what: "Serviços extras do período, com valores", ids: { ...own, propertyIds: "property" }, propertyScope: "propertyIds" },
  { name: "createServiceRecord", module: "service-situations", kind: "write", scope: "tasks:write", also: ["finance:write"], area: "Serviços", what: "Lança um serviço extra já realizado, com valor e prestador", ids: { ...own, propertyId: "property", reservationId: "reservation", providerId: "provider", situation: "situation_ref", groupId: "record_group" } },
  { name: "updateExtraService", module: "finance-edit", kind: "write", scope: "tasks:write", also: ["finance:write"], area: "Serviços", what: "Altera valor, data, prestador ou texto de um serviço extra", ids: { id: "extra", providerId: "provider" } },
  { name: "getFinanceEntryDetail", module: "finance-entry", kind: "read", scope: "finance:read", area: "Financeiro", what: "Detalhe completo de um lançamento de limpeza ou serviço", ids: { id: "routine", reservationId: "reservation", logId: "guest_form" } },

  // ---- Registros ----
  { name: "listReservationRecords", module: "reservation-records", kind: "read", scope: "records:read", area: "Registros", what: "Registros de uma reserva", ids: stay },
  { name: "listAccountRecords", module: "reservation-records", kind: "read", scope: "records:read", area: "Registros", what: "Registros da conta, com filtros", ids: { ...own, propertyIds: "property" }, propertyScope: "propertyIds" },
  { name: "createRecordSituation", module: "reservation-records", kind: "write", scope: "records:write", area: "Registros", what: "Registra uma situação (texto) no imóvel ou na reserva", ids: { propertyId: "property", ...stay, groupId: "record_group", situationId: "situation_ref", media: "free", schedule: "free" }, strings: { "media.path": "storage_path" } },
  { name: "updateRecordText", module: "reservation-records", kind: "write", scope: "records:write", area: "Registros", what: "Edita o título e a descrição de um registro", ids: { id: "record" } },
  { name: "deleteReservationRecord", module: "reservation-records", kind: "write", scope: "records:write", area: "Registros", what: "Exclui registros (vão para a lixeira)", ids: { id: "record", ids: "record" } },

  // ---- Imóvel, Dossiê e Guia ----
  { name: "savePlaybookAudience", module: "playbook", kind: "write", scope: "properties:write", area: "Imóvel", what: "Define quem pode saber de uma linha do Dossiê (público, reserva ativa, equipe)", ids: { propertyId: "property" } },
  { name: "savePlaybookNote", module: "playbook", kind: "write", scope: "properties:write", area: "Imóvel", what: "Grava a nota do anfitrião numa linha do Dossiê", ids: { propertyId: "property" } },
  { name: "getMyProperty", module: "properties", kind: "read", scope: "properties:read", also: ["access:read"], area: "Guia Digital", what: "Tudo do imóvel e do guia: textos, recomendações, manual, emergência, perguntas e check-out", ids: { id: "property" } },
  { name: "upsertProperty", module: "properties", kind: "write", scope: "properties:write", also: ["access:write"], area: "Guia Digital", what: "Grava o imóvel e o guia; use sections para gravar só as partes enviadas", ids: { id: "property", "property.owner_contact_id": "owner", property: "free", curation: "free", recommendations: "free", manual: "free", emergency: "free", faqs: "free", checkout: "free", sections: "free" } },
  { name: "transferPropertyOwner", module: "properties", kind: "write", scope: "properties:write", also: ["stakeholders:write"], area: "Imóvel", what: "Troca o proprietário do imóvel", ids: { propertyId: "property", newOwnerContactId: "owner" } },
  { name: "listCityReferences", module: "city-references", kind: "read", scope: "properties:read", area: "Guia Digital", what: "Recomendações de lugares do guia de um imóvel", ids: { propertyId: "property" } },
  { name: "addManualCityReference", module: "city-references", kind: "write", scope: "properties:write", area: "Guia Digital", what: "Adiciona um lugar do Google às recomendações do guia", ids: { propertyId: "property" } },
  { name: "renameCityReferenceCategory", module: "city-references", kind: "write", scope: "properties:write", area: "Guia Digital", what: "Move recomendações para outra categoria", ids: { propertyId: "property", ids: "routine" } },
  { name: "updateCityReference", module: "city-references", kind: "write", scope: "properties:write", area: "Guia Digital", what: "Edita uma recomendação do guia", ids: { id: "routine", patch: "free" }, wide: true },
  { name: "bulkDeleteCityReferences", module: "city-references", kind: "write", scope: "properties:write", area: "Guia Digital", what: "Oculta ou exclui recomendações do guia", ids: { ids: "routine" }, wide: true },

  // ---- Integrações, bancos, empresa e assinatura ----
  { name: "listAirbnbAccounts", module: "airbnb-account", kind: "read", scope: "integrations:read", area: "Integrações", what: "Contas do Airbnb conectadas", ids: acct, wide: true },
  { name: "listAirbnbAccountListings", module: "airbnb-account", kind: "read", scope: "integrations:read", area: "Integrações", what: "Anúncios de cada conta do Airbnb", ids: acct, wide: true },
  { name: "setAirbnbListingActive", module: "airbnb-account", kind: "write", scope: "integrations:write", area: "Integrações", what: "Liga ou desliga a sincronização do anúncio", ids: { propertyId: "property", ...acct } },
  { name: "refreshListingFromAirbnb", module: "airbnb-account", kind: "write", scope: "integrations:write", area: "Integrações", what: "Busca agora os dados do anúncio no Airbnb", ids: { propertyId: "property", ...acct } },
  { name: "syncBankConnection", module: "malvo", kind: "write", scope: "banks:write", area: "Bancos", what: "Atualiza agora um banco conectado (scope \"pf\" = conta pessoal de quem criou a chave)", ids: { itemId: "routine", ...own }, wide: true, personal: true },
  { name: "disconnectBank", module: "malvo", kind: "write", scope: "banks:write", area: "Bancos", what: "Desconecta um banco (scope \"pf\" = conta pessoal de quem criou a chave)", ids: { itemId: "routine", ...own }, wide: true, personal: true },
  { name: "getMyCompany", module: "company-profile", kind: "read", scope: "account:read", area: "Empresa", what: "Dados da empresa da conta", ids: own, wide: true },
  { name: "saveMyCompany", module: "company-profile", kind: "write", scope: "account:write", area: "Empresa", what: "Altera os dados da empresa (CNPJ validado na Receita)", ids: own, wide: true },
  { name: "getAccountBilling", module: "billing/billing", kind: "read", scope: "account:read", area: "Assinatura", what: "Plano, unidades cobradas e situação da assinatura", ids: own, wide: true },
  { name: "listMyPayments", module: "billing/billing", kind: "read", scope: "account:read", area: "Assinatura", what: "Pagamentos da assinatura", ids: own, wide: true },

  // ---- Notas fiscais ----
  { name: "fiscalOverview", module: "fiscal/fiscal", kind: "read", scope: "fiscal:read", area: "Notas Fiscais", what: "Empresas, notas e operações fiscais", ids: own, wide: true },
  { name: "fiscalStatus", module: "fiscal/fiscal", kind: "read", scope: "fiscal:read", area: "Notas Fiscais", what: "Situação do módulo fiscal da conta", ids: own, wide: true },
  { name: "fiscalDocumentFiles", module: "fiscal/fiscal", kind: "read", scope: "fiscal:read", area: "Notas Fiscais", what: "Arquivos (XML e PDF) de uma nota", ids: { ...own, documentId: "routine" }, wide: true },
  { name: "fiscalDocumentFileUrl", module: "fiscal/fiscal", kind: "read", scope: "fiscal:read", area: "Notas Fiscais", what: "Endereço temporário (60 s) para baixar o arquivo de uma nota", ids: { ...own, fileId: "routine" }, wide: true },
  { name: "fiscalServicesList", module: "fiscal/fiscal", kind: "read", scope: "fiscal:read", area: "Notas Fiscais", what: "Serviços cadastrados para emissão", ids: { ...own, companyId: "routine" }, wide: true },
  { name: "fiscalServiceSave", module: "fiscal/fiscal", kind: "write", scope: "fiscal:write", area: "Notas Fiscais", what: "Cria ou altera um serviço de emissão", ids: { ...own, companyId: "routine", serviceId: "routine", data: "free" }, wide: true },
  { name: "fiscalServiceDelete", module: "fiscal/fiscal", kind: "write", scope: "fiscal:write", area: "Notas Fiscais", what: "Exclui um serviço de emissão", ids: { ...own, companyId: "routine", serviceId: "routine" }, wide: true },
  { name: "fiscalPrepareOperation", module: "fiscal/fiscal", kind: "write", scope: "fiscal:write", area: "Notas Fiscais", what: "Prepara a emissão ou o cancelamento de uma nota", ids: { ...own, companyId: "routine", documentId: "routine", payload: "free" }, wide: true },
  { name: "fiscalAuthorizeAndSend", module: "fiscal/fiscal", kind: "write", scope: "fiscal:write", area: "Notas Fiscais", what: "Autoriza e envia a operação preparada", ids: { ...own, operationId: "routine" }, wide: true },
  { name: "fiscalRejectOperation", module: "fiscal/fiscal", kind: "write", scope: "fiscal:write", area: "Notas Fiscais", what: "Rejeita a operação preparada", ids: { ...own, operationId: "routine" }, wide: true },

  // ---- Segundo lote (17/12/2026): tudo o que a tela edita e cabia na mesma prova ----
  { name: "listPendingCancellations", module: "stakeholders", kind: "read", scope: "stakeholders:read", area: "Cadastros", what: "Cancelamentos agendados que venceram e pedem decisão", wide: true },
  { name: "getSetupPricing", module: "setup-pricing", kind: "read", scope: "stakeholders:read", area: "Cadastros", what: "Calendário de diárias do mês (ferramenta de preços, reservas e bloqueios) de um imóvel", ids: { propertyId: "property" } },
  { name: "listSetupProviders", module: "setup-providers", kind: "read", scope: "stakeholders:read", area: "Cadastros", what: "Prestadores até 10 km de um imóvel, com serviços e trajeto", ids: { propertyId: "property" } },
  { name: "listProviderProperties", module: "setup-providers", kind: "read", scope: "stakeholders:read", area: "Cadastros", what: "Imóveis atendidos por um prestador e a distância de trajeto até cada imóvel", ids: { providerId: "provider" } },
  { name: "getProviderRoute", module: "setup-providers", kind: "read", scope: "stakeholders:read", area: "Cadastros", what: "Trajeto de carro entre o imóvel e o prestador", ids: { propertyId: "property", providerId: "provider" } },
  { name: "listNearbyProviders", module: "stakeholders", kind: "read", scope: "stakeholders:read", area: "Cadastros", what: "Prestadores próximos de um imóvel", ids: { propertyId: "property" } },
  { name: "getStakeholderSystemTrail", module: "stakeholder-trail", kind: "read", scope: "stakeholders:read", area: "Cadastros", what: "O que a pessoa do cadastro fez no sistema", ids: { id: "stakeholder" }, wide: true },
  { name: "resendAllPendingInvites", module: "team", kind: "write", scope: "team:write", area: "Equipe", what: "Reenvia todos os convites pendentes (envia e-mails)", ids: acct, wide: true },
  { name: "setMyCompanyChoice", module: "company-profile", kind: "write", scope: "account:write", area: "Empresa", what: "Define se a conta é empresa ou pessoa física", ids: own, wide: true },
  { name: "bulkUpdatePlaybookEntries", module: "playbook", kind: "write", scope: "properties:write", area: "Imóvel", what: "Replica uma linha do Dossiê (conteúdo ou público) em vários imóveis", ids: { sourcePropertyId: "property", targetPropertyIds: "property", source: "free" } },
  { name: "copyCityRecsToProperties", module: "properties", kind: "write", scope: "properties:write", area: "Guia Digital", what: "Copia as recomendações de um guia para outros imóveis", ids: { sourcePropertyId: "property", targetPropertyIds: "property" } },
  { name: "getPropertyGroup", module: "city-reference-groups", kind: "read", scope: "properties:read", area: "Guia Digital", what: "Grupo de guias a que o imóvel pertence", ids: { propertyId: "property" } },
  { name: "linkPropertiesToGroup", module: "city-reference-groups", kind: "write", scope: "properties:write", area: "Guia Digital", what: "Junta imóveis no mesmo grupo de guias", ids: { propertyId: "property", addPropertyIds: "property" } },
  { name: "unlinkPropertyFromGroup", module: "city-reference-groups", kind: "write", scope: "properties:write", area: "Guia Digital", what: "Tira imóveis do grupo de guias", ids: { propertyId: "property", removeIds: "property" } },
  { name: "renameCityGroup", module: "city-reference-groups", kind: "write", scope: "properties:write", area: "Guia Digital", what: "Renomeia um grupo de guias", ids: { groupId: "routine" }, wide: true },
  { name: "getMyPropertySigmaState", module: "sigma-recommendations", kind: "read", scope: "properties:read", area: "Guia Digital", what: "Pacote de recomendações da cidade ativo no imóvel", ids: { property_id: "property" } },
  { name: "activateSigmaPackOnProperty", module: "sigma-recommendations", kind: "write", scope: "properties:write", area: "Guia Digital", what: "Ativa o pacote de recomendações da cidade no imóvel", ids: { property_id: "property" } },
  { name: "deactivateSigmaPackOnProperty", module: "sigma-recommendations", kind: "write", scope: "properties:write", area: "Guia Digital", what: "Desativa o pacote de recomendações da cidade no imóvel", ids: { property_id: "property" } },
  { name: "getGuideEngagement", module: "dashboard", kind: "read", scope: "guests:read", area: "Hóspedes", what: "Uso do guia pelos hóspedes no período", ids: own, wide: true },
  { name: "syncBlockAvailabilityFn", module: "manual-blocks", kind: "write", scope: "calendar:write", area: "Calendário", what: "Reenvia agora a disponibilidade do imóvel ao Airbnb", ids: { propertyId: "property", ...own } },
  { name: "setPropertySyncDismissed", module: "airbnb-account", kind: "write", scope: "integrations:write", area: "Integrações", what: "Marca o imóvel como fora da sincronização com o Airbnb", ids: { propertyId: "property", ...acct } },
  { name: "disconnectMyClicksign", module: "clicksign", kind: "write", scope: "integrations:write", also: ["contracts:write"], area: "Integrações", what: "Desconecta o ClickSign da conta", wide: true },
  { name: "fiscalAudit", module: "fiscal/fiscal", kind: "read", scope: "fiscal:read", area: "Notas Fiscais", what: "Trilha de auditoria fiscal", ids: own, wide: true },
  { name: "fiscalCompanyUpdate", module: "fiscal/fiscal", kind: "write", scope: "fiscal:write", area: "Notas Fiscais", what: "Altera os dados fiscais da empresa emissora", ids: { ...own, companyId: "routine", data: "free" }, wide: true },
  { name: "fiscalPreferencesSave", module: "fiscal/fiscal", kind: "write", scope: "fiscal:write", area: "Notas Fiscais", what: "Altera as preferências de emissão", ids: { ...own, companyId: "routine", data: "free" }, wide: true },
  { name: "fiscalDeactivate", module: "fiscal/fiscal", kind: "write", scope: "fiscal:write", area: "Notas Fiscais", what: "Desativa a empresa emissora", ids: { ...own, companyId: "routine" }, wide: true },

  // ---- Central de permissões ----
  { name: "getPermissionCenterOverview", module: "permission-center", kind: "read", scope: "team:read", area: "Equipe", what: "Central de permissões: pessoas, papéis e resumo", ids: own, wide: true },
  { name: "getPermissionCenterUser", module: "permission-center", kind: "read", scope: "team:read", area: "Equipe", what: "Permissões detalhadas de uma pessoa", ids: { targetUserId: "member_user", ...own }, wide: true },
  { name: "getPermissionCenterRegistry", module: "permission-center", kind: "read", scope: "team:read", area: "Equipe", what: "Lista de permissões que existem no sistema", wide: true },
  { name: "getPermissionCenterScopes", module: "permission-center", kind: "read", scope: "team:read", area: "Equipe", what: "Imóveis e escopos que cada pessoa atende", ids: { targetUserId: "member_user", ...own }, wide: true },
  { name: "getPermissionCenterAudit", module: "permission-center", kind: "read", scope: "team:read", area: "Equipe", what: "Histórico de mudanças de permissão", wide: true },
  { name: "createPermissionCenterUser", module: "permission-center", kind: "write", scope: "team:write", area: "Equipe", what: "Cria o acesso de uma pessoa com um papel (envia e-mail)", wide: true },
  { name: "assignPermissionCenterRole", module: "permission-center", kind: "write", scope: "team:write", area: "Equipe", what: "Atribui um papel a uma pessoa", ids: { targetUserId: "member_user" }, wide: true },
  { name: "removePermissionCenterRole", module: "permission-center", kind: "write", scope: "team:write", area: "Equipe", what: "Remove o papel (vira Visualizador)", ids: { targetUserId: "member_user", ...own }, wide: true },
  { name: "setPermissionCenterUserStatus", module: "permission-center", kind: "write", scope: "team:write", area: "Equipe", what: "Ativa ou inativa uma pessoa", ids: { targetUserId: "member_user" }, wide: true },
  { name: "removePermissionCenterUser", module: "permission-center", kind: "write", scope: "team:write", area: "Equipe", what: "Remove todo o acesso de uma pessoa", ids: { targetUserId: "member_user", ...own }, wide: true },
  { name: "grantPermissionCenterPermission", module: "permission-center", kind: "write", scope: "team:write", area: "Equipe", what: "Concede uma permissão direta a uma pessoa", ids: { targetUserId: "member_user", scopeId: "routine" }, wide: true },
  { name: "revokePermissionCenterPermission", module: "permission-center", kind: "write", scope: "team:write", area: "Equipe", what: "Retira uma permissão direta", ids: { targetUserId: "member_user", assignmentId: "routine" }, wide: true },
  { name: "setPermissionCenterAllProperties", module: "permission-center", kind: "write", scope: "team:write", area: "Equipe", what: "Liga ou desliga o modo em que a pessoa atende todos os imóveis", ids: { targetUserId: "member_user" }, wide: true },
  { name: "setPermissionCenterPropertyScope", module: "permission-center", kind: "write", scope: "team:write", area: "Equipe", what: "Vincula ou desvincula um imóvel de uma pessoa", ids: { targetUserId: "member_user", propertyId: "property" }, wide: true },

  // ---- Terceiro lote (17/12/2026): tudo o que restava. A dívida da cobertura é zero. ----
  // Airbnb: importar, vincular, modo de operação, gêmeos e calendário de preços
  A("activateFullMode", "channex-mode", "write", "integrations:write", "Integrações", "Liga o Modo Full da conta (exige a ferramenta de preços validada)", { ids: own, wide: true }),
  A("chooseLightMode", "channex-mode", "write", "integrations:write", "Integrações", "Volta a conta para o Modo Leve", { ids: own, wide: true }),
  A("answerTwinPrompt", "channex-mode", "write", "integrations:write", "Integrações", "Marca como respondida a pergunta sobre anúncios gêmeos", { ids: own, wide: true }),
  A("validatePricingFn", "channex-mode", "write", "integrations:write", "Integrações", "Confere se a ferramenta de preços está enviando diárias", { ids: own, wide: true }),
  A("getTwinSuggestions", "channex-mode", "read", "integrations:read", "Integrações", "Anúncios que parecem ser gêmeos", { ids: own, wide: true }),
  A("confirmFullConnectionFn", "channex-full-connect", "write", "integrations:write", "Integrações", "Confirma a conexão do anúncio no Modo Full (\"Já conectei\")", { ids: { propertyId: "property" } }),
  A("importIcalBlocksFn", "channex-full-connect", "write", "integrations:write", "Integrações", "Importa os bloqueios manuais do calendário do Airbnb (Modo Full)", { also: ["calendar:write"], ids: { propertyId: "property" } }),
  A("disconnectAirbnbAccount", "airbnb-account", "write", "integrations:write", "Integrações", "Desconecta uma conta do Airbnb", { ids: acct, wide: true }),
  A("importAirbnbListings", "airbnb-account", "write", "integrations:write", "Integrações", "Importa anúncios do Airbnb como imóveis", { also: ["properties:write"], ids: { ...acct, "items.ownerId": "owner" }, wide: true }),
  A("syncAirbnbPair", "airbnb-account", "write", "integrations:write", "Integrações", "Liga um anúncio a um imóvel existente ou cria o imóvel", { also: ["properties:write"], ids: { ...acct, propertyId: "property", ownerId: "owner" } }),
  A("syncExistingProperty", "airbnb-account", "write", "integrations:write", "Integrações", "Liga um imóvel existente a um anúncio do Airbnb", { ids: { ...acct, propertyId: "property" } }),
  A("listSyncDismissedProperties", "airbnb-account", "read", "integrations:read", "Integrações", "Imóveis marcados como fora da sincronização", { ids: acct, wide: true }),
  A("listUnsyncedProperties", "airbnb-account", "read", "integrations:read", "Integrações", "Imóveis ainda sem anúncio do Airbnb ligado", { ids: acct, wide: true }),
  A("retryAirbnbChat", "airbnb-account", "write", "integrations:write", "Integrações", "Tenta de novo ativar o chat do Airbnb no imóvel", { ids: { ...acct, propertyId: "property" } }),
  A("linkTwin", "channex-twins", "write", "integrations:write", "Integrações", "Une um anúncio gêmeo ao anúncio principal", { ids: { channelId: "channel" }, strings: { primaryListingId: "listing" }, wide: true }),
  A("importFromAirbnb", "airbnb", "write", "properties:write", "Guia Digital", "Lê um anúncio público do Airbnb pelo link e guarda as fotos", { ids: { propertyId: "property" } }),
  A("pushCalendarFn", "listing-writeback", "write", "calendar:write", "Calendário", "Envia ao Airbnb regras e preços por data do calendário", { also: ["finance:write"], ids: { propertyId: "property" } }),

  // Fotos, vídeos e anexos (o arquivo sobe antes por POST /files)
  A("appendSituationMedia", "reservation-records", "write", "records:write", "Registros", "Anexa foto, vídeo, áudio ou arquivo a uma situação", { ids: { groupId: "record", propertyId: "property" }, strings: file }),
  A("attachTaskRecord", "reservation-records", "write", "records:write", "Registros", "Anexa foto ou vídeo a uma pendência", { also: ["tasks:write"], ids: { propertyId: "property", taskId: "task", ...stay }, strings: file }),
  A("attachCleaningRecord", "finance-edit", "write", "cleanings:write", "Limpezas", "Anexa foto ou vídeo a uma limpeza", { also: ["records:write"], ids: { statusId: "arrival" }, strings: file }),
  A("attachStaffMessage", "chat-attachments", "write", "chat:write", "Atendimento", "Envia um anexo ao hóspede ou como nota interna", { ids: { conversationId: "conversation" }, strings: file }),
  A("signChatAttachmentUrl", "chat-attachments", "read", "chat:read", "Atendimento", "Endereço temporário para baixar um anexo da conversa", { strings: file }),
  A("transcribeRecordAudio", "reservation-records", "write", "records:write", "Registros", "Transcreve um áudio para texto", { ids: { propertyId: "property" }, maxBodyBytes: 8_000_000 }),
  A("fiscalCaptureFiles", "fiscal/fiscal", "write", "fiscal:write", "Notas Fiscais", "Busca e guarda os arquivos (XML e PDF) de uma nota", { ids: { ...own, documentId: "routine" }, wide: true }),

  // Assinatura
  A("activateProperties", "billing/billing", "write", "account:write", "Assinatura", "Ativa imóveis prontos (passa a cobrar a unidade no cartão da conta)", { also: ["finance:write"], ids: { propertyIds: "property" } }),

  // ClickSign: cadastros a partir dos contratos
  A("previewClicksignStakeholders", "clicksign-import", "read", "contracts:read", "Contratos", "Pessoas dos contratos que podem virar cadastro", { also: ["stakeholders:read"], wide: true }),
  A("getClicksignPurgePreview", "clicksign-import", "read", "contracts:read", "Contratos", "Quantos contratos e cadastros vieram do ClickSign", { wide: true }),
  A("importClicksignStakeholders", "clicksign-import", "write", "contracts:write", "Contratos", "Cria ou vincula cadastros a partir dos contratos", { also: ["stakeholders:write"], ids: { "decisions.targetId": "party" }, wide: true }),
  A("extractClicksignPartyData", "clicksign", "write", "contracts:write", "Contratos", "Preenche a ficha com os dados do contrato assinado", { also: ["stakeholders:write"], ids: { id: "stakeholder" }, wide: true }),

  // Desfazer
  A("restoreReservationRecord", "reservation-records", "write", "records:write", "Registros", "Desfaz a exclusão de registros", { also: ["tasks:write"], ids: { trashId: "routine", "removed.id": "record_group", "removed.property_id": "property", "removed.log_id": "guest_form", "removed.reservation_id": "reservation", "removed.created_by": "routine", "removed.task_id": "task_new", "removed.group_id": "record_group", "removedTasks.id": "task_new", "removedTasks.account_owner_id": "account", "removedTasks.property_id": "property", "removedTasks.log_id": "guest_form", "removedTasks.reservation_id": "reservation", "removedTasks.owner_contact_id": "owner", "removedTasks.cost_payer_id": "party", "removedTasks.paid_by_id": "party", "removedTasks.resolved_by_provider_id": "provider", "removedTasks.created_by": "routine" }, strings: { "removed.storage_path": "storage_path" } }),
  A("undoRecordSituation", "reservation-records", "write", "records:write", "Registros", "Desfaz o registro de uma situação recém-criada", { ids: { groupId: "record_group", taskId: "task" } }),
  A("restoreTask", "tasks", "write", "tasks:write", "Pendências", "Desfaz a última alteração de uma pendência", { also: ["finance:write"], ids: { "before.id": "task", "before.resolved_by_provider_id": "provider", "before.cost_payer_id": "party", "before.paid_by_id": "party", "before.difference_to_id": "party" } }),
  A("restoreTaskCompletion", "tasks", "write", "tasks:write", "Pendências", "Desfaz a retirada da baixa de uma pendência", { also: ["finance:write"], ids: { "removed.id": "routine", "removed.task_id": "task", "removed.log_id": "guest_form", "removed.reservation_id": "reservation", "removed.completed_by": "routine", "removed.resolved_by_provider_id": "provider", "removed.cost_payer_id": "party", "removed.paid_by_id": "party", "removed.difference_to_id": "party" } }),

  // Operação
  A("toggleCleaningCompletion", "tasks", "write", "tasks:write", "Pendências", "Marca ou desmarca a pendência como feita naquela limpeza", { also: ["finance:write"], ids: { taskId: "task", ...stay, resolvedByProviderId: "provider", costPayerId: "routine", paidById: "routine", differenceToId: "routine" } }),
  A("upsertArrivalStatus", "dashboard", "write", "reservations:write", "Operação", "Grava previsão de horário, nota e silenciar no cartão de chegada ou saída", { ids: stay }),
  A("sendWhatsappFromConversation", "whatsapp", "write", "chat:write", "Atendimento", "Envio pelo WhatsApp (hoje em espera: responde a situação, sem enviar)", { ids: { conversationId: "conversation" } }),

  // Guia Digital
  A("changeGuideSlug", "guide-slug", "write", "properties:write", "Guia Digital", "Troca o endereço do guia (o antigo continua funcionando e redireciona)", { ids: { propertyId: "property" } }),
  A("bulkUpdateProperties", "properties", "write", "properties:write", "Guia Digital", "Edita vários guias de uma vez", { also: ["access:write"], ids: { ids: "property", "patch.owner_contact_id": "owner", "patch.property_type_id": "routine", patch: "free", lists: "free" } }),
  A("generateCityReferences", "city-references", "write", "properties:write", "Guia Digital", "Gera as recomendações de lugares do guia pelo Google", { ids: { propertyId: "property" } }),
  A("refreshRecommendationsFromGoogle", "maps", "write", "properties:write", "Guia Digital", "Atualiza no Google os lugares recomendados do guia", { ids: { propertyId: "property" } }),
  A("getPropertyPoiCounts", "poi-engagement", "read", "properties:read", "Guia Digital", "Visualizações e reações de cada lugar do guia", { ids: { property_id: "property" } }),
  A("getMarketplaceClicks", "poi-engagement", "read", "properties:read", "Guia Digital", "Cliques nos parceiros do guia", { ids: { property_id: "property" } }),

  // Tela antiga de permissões (sempre no contexto da conta)
  A("getPermissionWorkspace", "permissions", "read", "team:read", "Equipe", "Árvore de permissões e pessoas gerenciáveis", oldPerm),
  A("getSubjectPermissions", "permissions", "read", "team:read", "Equipe", "Permissões de uma pessoa, item a item", { ...oldPerm, ids: { targetUserId: "routine" } }),
  A("getSubjectProperties", "permissions", "read", "team:read", "Equipe", "Imóveis que uma pessoa atende", { ...oldPerm, ids: { targetUserId: "routine" } }),
  A("comparePermissionSubjects", "permissions", "read", "team:read", "Equipe", "Compara as permissões de duas pessoas", { ...oldPerm, ids: { userA: "routine", userB: "routine" } }),
  A("listPermissionAudit", "permissions", "read", "team:read", "Equipe", "Histórico de alterações de permissão", oldPerm),
  A("previewPermissionCascade", "permissions", "read", "team:read", "Equipe", "O que muda junto ao alterar uma permissão", { ...oldPerm, ids: { targetUserId: "routine" } }),
  A("setSubjectPermissionLevel", "permissions", "write", "team:write", "Equipe", "Define o nível de uma permissão para uma pessoa", { ...oldPerm, ids: { targetUserId: "routine" } }),
  A("setSubjectProperty", "permissions", "write", "team:write", "Equipe", "Vincula ou desvincula um imóvel de uma pessoa", { ...oldPerm, ids: { targetUserId: "routine", propertyId: "property" } }),

  // Inteligência Artificial: o que a equipe controla nas telas
  A("getAirbnbAiToggles", "channex", "read", "ai:read", "Inteligência Artificial", "Em quais anúncios a IA responde", { wide: true }),
  A("setAirbnbAiToggle", "channex", "write", "ai:write", "Inteligência Artificial", "Liga ou desliga a IA em um anúncio", { ids: { propertyId: "property" } }),
  A("getListingSenders", "channex", "read", "ai:read", "Inteligência Artificial", "Quem assina as mensagens em cada anúncio", { wide: true }),
  A("setListingSender", "channex", "write", "ai:write", "Inteligência Artificial", "Escolhe a conta do Airbnb que assina as mensagens dos anúncios", { ids: { channelId: "channel" }, strings: { listingIds: "listing" }, wide: true }),
  A("listLearnings", "atendimento", "read", "ai:read", "Inteligência Artificial", "Aprendizados da IA: pendentes, aprovados e recusados", { ids: acct, wide: true }),
  A("editLearning", "atendimento", "write", "ai:write", "Inteligência Artificial", "Edita o texto de um aprendizado pendente", { ids: { id: "learning" }, wide: true }),
  A("setLearningScopeFn", "atendimento", "write", "ai:write", "Inteligência Artificial", "Define onde o aprendizado vale: imóvel, cidade ou conta", { ids: { id: "learning" }, wide: true }),
  A("updateLearningEntryScope", "guest-ai-learning", "write", "ai:write", "Inteligência Artificial", "Ajusta onde vale um aprendizado feito na conversa", { ids: { id: "learning" }, wide: true }),
  A("undoLearningEntry", "guest-ai-learning", "write", "ai:write", "Inteligência Artificial", "Desfaz um aprendizado", { ids: { id: "learning" }, wide: true }),
  A("getConversationLearnings", "guest-ai-learning", "read", "ai:read", "Inteligência Artificial", "Aprendizados que nasceram de uma conversa", { also: ["chat:read"], ids: { conversationId: "conversation" } }),
  A("getLearningApprovalRight", "atendimento", "read", "ai:read", "Inteligência Artificial", "Se a chave pode aprovar aprendizados nesta conversa", { ids: { conversationId: "conversation" } }),
  A("getConversationAiQuestion", "atendimento", "read", "ai:read", "Inteligência Artificial", "Pergunta que a IA deixou para a equipe na conversa", { also: ["chat:read"], ids: { conversationId: "conversation" } }),
  A("reviewInstructionScope", "atendimento", "read", "ai:read", "Inteligência Artificial", "Avisa se uma instrução física não serve a todos os imóveis marcados", { ids: { conversationId: "conversation", propertyIds: "property" } }),
  A("listRegionalSituations", "atendimento", "read", "ai:read", "Inteligência Artificial", "Situações regionais ativas (queda de luz, chuva forte…)", { ids: acct, wide: true }),
  A("getConversationRegional", "atendimento", "read", "ai:read", "Inteligência Artificial", "Situação regional ligada a uma conversa", { also: ["chat:read"], ids: { conversationId: "conversation" } }),
  A("saveRegionalSituation", "atendimento", "write", "ai:write", "Inteligência Artificial", "Cria ou altera uma situação regional", { ids: { conversationId: "conversation", id: "regional" } }),
  A("closeRegionalSituation", "atendimento", "write", "ai:write", "Inteligência Artificial", "Encerra ou descarta uma situação regional", { ids: { id: "regional" }, wide: true }),
  A("listConversationDecisions", "guest-ai-decision", "read", "ai:read", "Inteligência Artificial", "Decisões que a IA pediu à equipe numa conversa", { also: ["chat:read"], ids: { conversationId: "conversation" } }),
  A("decideHumanDecisionFn", "guest-ai-decision", "write", "ai:write", "Inteligência Artificial", "Responde uma decisão pendente (a resposta segue ao hóspede)", { also: ["chat:write"], ids: { decisionId: "decision" } }),
  A("listOpenCasesFn", "guest-ai-incidents", "read", "ai:read", "Inteligência Artificial", "Chamados abertos de uma conversa", { also: ["chat:read"], ids: { conversationId: "conversation" } }),
  A("concludeCaseFn", "guest-ai-incidents", "write", "ai:write", "Inteligência Artificial", "Conclui um chamado aberto da conversa (nada é enviado ao hóspede)", { also: ["chat:write"], ids: { conversationId: "conversation" } }),
  A("declineClosureFn", "guest-ai-incidents", "write", "ai:write", "Inteligência Artificial", "Responde que um chamado ainda não está resolvido (nada é enviado ao hóspede)", { also: ["chat:write"], ids: { conversationId: "conversation" } }),
  A("consolidateDecisionFn", "guest-ai-decision-rule", "write", "ai:write", "Inteligência Artificial", "Guarda uma decisão só para a reserva ou como regra da IA (imóvel, vários, cidade ou conta)", { also: ["chat:write"], ids: { decisionId: "decision", propertyIds: "property" }, wide: true }),
  A("reviewLearning", "atendimento", "write", "ai:write", "Inteligência Artificial", "Aprova, recusa ou desfaz um aprendizado", { ids: { id: "learning" }, wide: true }),
  A("instructAi", "atendimento", "write", "ai:write", "Inteligência Artificial", "Instrui a IA numa conversa (a resposta segue ao hóspede) e, se pedido, ensina para as próximas", { also: ["chat:write"], ids: { conversationId: "conversation", alsoConversationIds: "conversation", propertyIds: "property" } }),

  // Listas de apoio das telas
  A("getHandoffConversationStay", "handoff", "read", "chat:read", "Atendimento", "Estadia ligada à conversa", { also: ["reservations:read"], ids: { conversationId: "conversation" } }),
  A("listConversationTransferTargets", "handoff", "read", "chat:read", "Atendimento", "Pessoas para quem a conversa pode ser transferida", { ids: { conversationId: "conversation" } }),
  A("listConversationAccountProperties", "atendimento", "read", "chat:read", "Atendimento", "Imóveis da conta da conversa", { ids: { conversationId: "conversation" }, wide: true }),
  A("listAtendimentoProperties", "atendimento", "read", "chat:read", "Atendimento", "Imóveis que aparecem no atendimento", { ids: acct, wide: true }),
  A("getTagItemsForConversation", "guide-tag-items", "read", "chat:read", "Atendimento", "Itens do guia que podem ser citados na conversa", { also: ["access:read"], ids: { conversationId: "conversation" } }),
  A("getTagItemsForProperty", "guide-tag-items", "read", "properties:read", "Guia Digital", "Itens do guia que podem ser citados", { also: ["access:read"], ids: { propertyId: "property" } }),
  A("getLivePresence", "guide-analytics", "read", "guests:read", "Hóspedes", "Hóspedes com o guia aberto agora", { wide: true }),
  A("getManualCleaningOptions", "manual-cleaning", "read", "cleanings:read", "Limpezas", "Imóveis, prestadores e reservas para criar uma limpeza", { ids: own, wide: true }),
  A("getNewRecordOptions", "reservation-records", "read", "records:read", "Registros", "Imóveis e reservas para criar um registro", { ids: own, wide: true }),
  A("getPropertyCovers", "property-covers", "read", "properties:read", "Imóvel", "Foto de capa dos imóveis", { ids: { propertyIds: "property" }, strings: { propertyIds: "property" } }),
  A("listBulkTargets", "playbook", "read", "properties:read", "Imóvel", "Imóveis que podem receber a réplica de uma linha do Dossiê", { ids: { propertyId: "property" }, wide: true }),
  A("listCheckoutDays", "recurrences", "read", "calendar:read", "Calendário", "Dias com check-out nos imóveis", { ids: { propertyIds: "property" }, propertyScope: "propertyIds" }),
  A("listLinkableProperties", "city-reference-groups", "read", "properties:read", "Guia Digital", "Imóveis que podem entrar no mesmo grupo de guias", { ids: { propertyId: "property" }, wide: true }),
  A("listPropertiesMissingCredentials", "property-credentials", "read", "properties:read", "Imóvel", "Imóveis ainda sem senhas e códigos de acesso", { ids: own, wide: true }),
  A("listListingDivergences", "listing-divergence", "read", "properties:read", "Imóvel", "Informações do Dossiê diferentes do anúncio no Airbnb, com o atalho para ajustar lá", { ids: own, wide: true }),
  A("acceptListingValue", "listing-divergence", "write", "properties:write", "Imóvel", "Numa diferença com o Airbnb, fica com o valor do anúncio", { ids: { propertyId: "property" } }),
  A("recheckListingDivergences", "listing-divergence", "write", "properties:write", "Imóvel", "Relê o anúncio no Airbnb e refaz a comparação com o Dossiê", { ids: { propertyId: "property" } }),
  A("listStakeholderOptions", "stakeholder-links", "read", "stakeholders:read", "Cadastros", "Proprietários e prestadores para vincular", { wide: true }),
  A("listStayDateEditablePropertyIds", "dashboard", "read", "reservations:read", "Operação", "Imóveis em que a chave pode corrigir datas de estadia", { ids: own, wide: true }),
  A("listTaskLinkOptions", "tasks", "read", "tasks:read", "Pendências", "Imóveis, proprietários e prestadores para vincular a uma pendência", { also: ["stakeholders:read"], ids: own, wide: true }),

  // Quarto lote (17/12/2026): rotinas da conta que estavam classificadas como "da pessoa logada"
  A("countHandoffQueues", "atendimento", "read", "chat:read", "Atendimento", "Quantas conversas há em cada fila", { ids: acct, wide: true }),
  A("countPendingHandoffs", "handoff", "read", "chat:read", "Atendimento", "Conversas aguardando uma pessoa", { ids: acct, wide: true }),
  A("getStakeholderIntegrationFeed", "stakeholder-feed", "read", "stakeholders:read", "Cadastros", "Contratos e eventos ligados a um cadastro", { also: ["contracts:read"], ids: { id: "stakeholder" }, wide: true }),
  A("getStakeholderAccess", "stakeholder-access", "read", "stakeholders:read", "Cadastros", "Se a pessoa do cadastro já tem acesso ao sistema", { also: ["team:read"], ids: acct, wide: true }),
  A("getTeamInviteLink", "team", "write", "team:write", "Equipe", "Gera o link de um convite pendente", { ids: { inviteId: "invite", ...acct }, wide: true }),
  A("listSetupItems", "onboarding", "read", "account:read", "Assinatura", "Checklist de cada imóvel antes de ativar", { wide: true }),
  A("getOnboardingState", "onboarding", "read", "account:read", "Assinatura", "Em que etapa da entrada a conta está", { wide: true }),
  A("getAccountPaymentMethod", "billing/billing", "read", "account:read", "Assinatura", "Cartão salvo da conta (bandeira e final)", { ids: own, wide: true }),
  A("getAccessSetup", "onboarding", "read", "access:read", "Imóvel", "Forma de acesso do hóspede configurada no imóvel", { ids: { propertyId: "property" } }),
  A("saveAccessSetup", "onboarding", "write", "access:write", "Imóvel", "Define a forma de acesso do hóspede e os códigos", { ids: { propertyId: "property" } }),
  A("fiscalTestConnection", "fiscal/fiscal", "write", "fiscal:write", "Notas Fiscais", "Testa a conexão com o provedor fiscal", { ids: { ...own, connectionId: "routine" }, wide: true }),
  // ---- Fase 50b (18/12/2026, ordem do titular: "a API mostra absolutamente toda e qualquer informação do sistema"):
  // a leitura COMPLETA de cada tela, pela mesma rotina. As rotas próprias seguem como atalhos enxutos; estas ações
  // devolvem exatamente o que a tela mostra. Dinheiro pede `finance:read`, senhas e códigos pedem `access:read`.
  A("listDashboardArrivalsBatch", "dashboard", "read", "reservations:read", "Operação", "Cartões de entrada e saída do painel (hoje, amanhã, 7 dias, todos), com hóspede, horários e repasse", { also: ["finance:read"], ids: own, wide: true }),
  A("listConcludedArrivals", "dashboard", "read", "reservations:read", "Operação", "Estadias concluídas, com busca", { also: ["finance:read"], ids: own, wide: true }),
  A("listNoShowArrivals", "dashboard", "read", "reservations:read", "Operação", "Reservas marcadas como Não Compareceu, com busca", { also: ["finance:read"], ids: own, wide: true }),
  A("getOccupancyBoard", "dashboard", "read", "calendar:read", "Operação", "Calendário de ocupação do painel, com hóspedes e imóveis livres", { also: ["reservations:read"], ids: own, wide: true }),
  A("getCleaningStats", "dashboard", "read", "cleanings:read", "Limpezas", "Indicadores e gráficos das limpezas no período, por prestador e imóvel", { also: ["finance:read"], ids: { ...own, propertyIds: "property" }, propertyScope: "propertyIds" }),
  A("getEarliestCleaningDate", "dashboard", "read", "cleanings:read", "Limpezas", "Data da limpeza concluída mais antiga da conta", { ids: own, wide: true }),
  A("getCleaningPriceInfo", "cleaning-price", "read", "cleanings:read", "Limpezas", "Valor de uma limpeza, com ajuste, motivo e quem ajustou", { also: ["finance:read"], ids: stay }),
  A("getCleaningProviderBoard", "cleaning-assign", "read", "cleanings:read", "Limpezas", "Prestadores, prestador padrão de cada imóvel e limpezas direcionadas", { ids: { ...own, propertyIds: "property" }, propertyScope: "propertyIds" }),
  A("listProvidersForProperty", "stakeholders", "read", "stakeholders:read", "Cadastros", "Prestadores da conta e quais estão vinculados a um imóvel", { ids: { propertyId: "property" } }),
  A("listBankConnections", "malvo", "read", "banks:read", "Bancos", "Bancos conectados como a tela mostra: contas, saldos e lançamentos recentes (scope \"pf\" = contas pessoais de quem criou a chave)", { ids: own, wide: true, personal: true }),
  A("listManualBlocks", "manual-blocks", "read", "calendar:read", "Calendário", "Bloqueios manuais e janelas de edição de cada imóvel", { ids: own, wide: true }),
  A("listMyClicksignDocuments", "clicksign", "read", "contracts:read", "Contratos", "Contratos do ClickSign como a tela mostra, com links", { ids: own, wide: true }),
  A("getClicksignDocumentUrl", "clicksign", "read", "contracts:read", "Contratos", "Link do PDF de um contrato", { ids: { id: "routine" }, wide: true }),
  A("listHandoffConversations", "handoff", "read", "chat:read", "Atendimento", "Filas do Atendimento como a tela mostra", { ids: acct, wide: true }),
  A("getHandoffConversation", "handoff", "read", "chat:read", "Atendimento", "Conversa completa: mensagens, hóspede, situação e quem atende", { ids: { conversationId: "conversation" } }),
  A("listOwnerLedger", "owner-finance", "read", "finance:read", "Financeiro", "Lançamentos de um proprietário, como a ficha mostra", { ids: { ownerId: "owner", ...acct }, wide: true }),
  A("listOwnerLooseDocs", "owner-finance", "read", "documents:read", "Cadastros", "PDFs avulsos de um proprietário", { ids: { ownerId: "owner", ...acct }, wide: true }),
  A("listActivePropertyOwnersForSelect", "stakeholders", "read", "stakeholders:read", "Cadastros", "Proprietários ativos, com nome e telefone", { wide: true }),
  A("listStakeholders", "stakeholders", "read", "stakeholders:read", "Cadastros", "Cadastro completo de proprietários ou prestadores, com dados bancários e Pix", { also: ["finance:read"], ids: acct, wide: true }),
  A("getStakeholderDetail", "stakeholders", "read", "stakeholders:read", "Cadastros", "Ficha completa de um cadastro, com eventos e atividades", { also: ["finance:read"], ids: { id: "stakeholder", ...acct }, wide: true }),
  A("getOperationMode", "channex-mode", "read", "integrations:read", "Integrações", "Modo de operação da conta (Leve ou Completo)", { ids: own, wide: true }),
  A("listTasks", "tasks", "read", "tasks:read", "Pendências", "Pendências como a tela mostra, com custos, quem paga e relatório do prestador", { also: ["finance:read"], ids: own, wide: true }),
  A("getPlaybook", "playbook", "read", "properties:read", "Imóvel", "Dossiê completo do imóvel, inclusive dados de acesso", { also: ["access:read", "finance:read"], ids: { propertyId: "property" } }),
  A("bulkFetchProperties", "properties", "read", "properties:read", "Imóvel", "Todos os campos editáveis de vários imóveis", { also: ["access:read", "finance:read"], ids: { ids: "property" } }),
  A("listPropertiesForAccount", "properties", "read", "properties:read", "Imóvel", "Imóveis da conta com guia, endereço e acesso (sem fotos; a capa vem de getPropertyCovers)", { also: ["access:read"], ids: own, wide: true }),
  A("getPropertyAccessInfo", "property-access", "read", "access:read", "Imóvel", "Acesso do imóvel: portão, porta, Wi-Fi, vídeos e mídias", { also: ["properties:read"], ids: { propertyId: "property", ...own, providerId: "provider" } }),
  A("getQuickCredentialsData", "property-credentials", "read", "access:read", "Imóvel", "Dados para o cadastro rápido de acessos de vários imóveis", { also: ["properties:read"], ids: { propertyIds: "property" }, propertyScope: "propertyIds" }),
  A("createTask", "tasks", "write", "tasks:write", "Pendências", "Cria a pendência com todos os campos da tela (recorrência, proprietário, estadia, valor)", { also: ["finance:write"], ids: { ...own, propertyId: "property", ownerContactId: "owner", logId: "guest_form", reservationId: "reservation" }, wide: true }),
  A("setTaskStatus", "tasks", "write", "tasks:write", "Pendências", "Conclui, reabre ou cancela com a prestação de contas inteira (quem resolveu, responsável, quem pagou, diferença)", { also: ["finance:write"], ids: { taskId: "task", resolvedByProviderId: "provider", costPayerId: "routine", paidById: "routine", differenceToId: "routine" } }),
  // ---- Integrações externas com ação nos dois sentidos (Fase 59) ----
  A("getClicksignContract", "clicksign-contracts", "read", "contracts:read", "Contratos", "Situação atual do contrato no ClickSign: quem assinou, quem falta e o prazo", { ids: { id: "routine" }, wide: true }),
  A("uploadAndSendClicksignDocument", "clicksign-contracts", "write", "contracts:write", "Contratos", "Envia um PDF para assinatura no ClickSign. O mesmo requestId nunca cria dois contratos", { ids: { requestId: "routine", stakeholderId: "stakeholder" }, wide: true, maxBodyBytes: 15_000_000 }),
  A("cancelClicksignDocument", "clicksign-contracts", "write", "contracts:write", "Contratos", "Cancela um contrato em aberto, com o motivo", { ids: { id: "routine" }, wide: true }),
  A("resendClicksignNotification", "clicksign-contracts", "write", "contracts:write", "Contratos", "Reenvia o link a quem ainda não assinou", { ids: { id: "routine", signerKey: "routine" }, wide: true }),
  A("updateClicksignDeadline", "clicksign-contracts", "write", "contracts:write", "Contratos", "Muda o prazo de assinatura (até 90 dias)", { ids: { id: "routine" }, wide: true }),
  A("listAsaasMovements", "asaas", "read", "banks:read", "Asaas", "Cobranças e pagamentos feitos pelo sistema, com a situação", { also: ["finance:read", "stakeholders:read"], wide: true }),
  A("createAsaasCharge", "asaas", "write", "finance:write", "Asaas", "Cria uma cobrança por Pix, boleto, cartão ou à escolha de quem paga. O mesmo requestId nunca cobra duas vezes", { ids: { requestId: "routine", stakeholderId: "stakeholder", propertyId: "property", reservationId: "reservation" }, wide: true }),
  A("cancelAsaasCharge", "asaas", "write", "finance:write", "Asaas", "Cancela uma cobrança que ainda não foi paga, com o motivo", { ids: { id: "routine" }, wide: true }),
  A("createAsaasTransfer", "asaas", "write", "finance:write", "Asaas", "Paga por Pix um proprietário ou prestador cadastrado. O mesmo requestId nunca paga duas vezes", { ids: { requestId: "routine", stakeholderId: "stakeholder" }, wide: true }),
  A("checkAsaasMovement", "asaas", "write", "finance:write", "Asaas", "Confere no Asaas a situação de uma cobrança ou pagamento", { ids: { id: "routine" }, wide: true }),
  A("listBtgMovements", "btg", "read", "banks:read", "BTG Pactual", "Cobranças, pagamentos e devoluções feitos pelo BTG Pactual, com a situação", { also: ["finance:read", "stakeholders:read"], wide: true }),
  A("listBtgReservations", "btg", "read", "reservations:read", "BTG Pactual", "Reservas recentes e próximas de um imóvel, para ligar a uma cobrança", { also: ["guests:read"], ids: { propertyId: "property" } }),
  A("syncBtgBankData", "btg", "write", "banks:write", "BTG Pactual", "Atualiza agora as contas, os saldos e o extrato dos últimos 30 dias no BTG Pactual", { wide: true }),
  A("createBtgCharge", "btg", "write", "finance:write", "BTG Pactual", "Cria uma cobrança BolePix, boleto ou Pix com vencimento. O mesmo requestId nunca cobra duas vezes", { ids: { requestId: "routine", stakeholderId: "stakeholder", propertyId: "property", reservationId: "reservation" }, wide: true }),
  A("extendBtgChargeDueDate", "btg", "write", "finance:write", "BTG Pactual", "Prorroga o vencimento de uma cobrança em aberto", { ids: { chargeId: "routine" }, wide: true }),
  A("cancelBtgCharge", "btg", "write", "finance:write", "BTG Pactual", "Cancela uma cobrança que ainda não foi paga", { ids: { chargeId: "routine" }, wide: true }),
  A("refundBtgPix", "btg", "write", "finance:write", "BTG Pactual", "Devolve um Pix recebido, inteiro ou em parte (até 90 dias). O mesmo requestId nunca devolve duas vezes", { ids: { requestId: "routine", chargeId: "routine" }, wide: true }),
  A("createBtgTransfer", "btg", "write", "finance:write", "BTG Pactual", "Paga por Pix ou TED um proprietário ou prestador, ou um boleto ou conta de consumo. O mesmo requestId nunca paga duas vezes", { ids: { requestId: "routine", stakeholderId: "stakeholder", propertyId: "property" }, wide: true }),
  A("lookupBtgBill", "btg", "write", "finance:write", "BTG Pactual", "Consulta valor, vencimento e quem recebe de um boleto, sem pagar", { wide: true }),
  A("checkBtgMovement", "btg", "write", "finance:write", "BTG Pactual", "Confere no BTG Pactual a situação de uma cobrança ou pagamento", { ids: { id: "routine" }, wide: true }),
  A("disconnectBtg", "btg", "write", "banks:write", "BTG Pactual", "Desconecta o BTG Pactual da conta. O histórico fica", { wide: true }),
  A("cancelNfse", "fiscal/fiscal", "write", "fiscal:write", "Notas Fiscais", "Cancela uma NFS-e autorizada, com justificativa de 15 a 255 caracteres", { ids: { ...own, documentId: "routine" }, wide: true }),
  A("getCalendarMirror", "google-calendar", "read", "calendar:read", "Google Agenda", "Situação do envio da operação para o Google Agenda e as agendas disponíveis", { wide: true }),
  A("startCalendarMirror", "google-calendar", "write", "calendar:write", "Google Agenda", "Liga ou atualiza o envio de check-ins, check-outs e limpezas para uma agenda", { also: ["guests:read"], wide: true }),
  A("stopCalendarMirror", "google-calendar", "write", "calendar:write", "Google Agenda", "Desliga o envio e retira da agenda os eventos criados pelo sistema", { wide: true }),
  A("saveCalendarEvent", "google-calendar", "write", "calendar:write", "Google Agenda", "Cria ou altera um evento. O mesmo requestId altera o mesmo evento", { ids: { requestId: "routine" }, wide: true }),
  A("deleteCalendarEvent", "google-calendar", "write", "calendar:write", "Google Agenda", "Exclui um evento criado pelo sistema", { ids: { requestId: "routine" }, wide: true }),
  A("listReservationAlterations", "reservation-alteration", "read", "reservations:read", "Reservas", "Pedidos de alteração em aberto feitos no Airbnb", { ids: { reservationId: "reservation" } }),
  A("resolveReservationAlteration", "reservation-alteration", "write", "reservations:write", "Reservas", "Aceita ou recusa um pedido de alteração feito no Airbnb", { also: ["finance:write"], ids: { reservationId: "reservation", requestId: "routine" } }),
  A("testIntegration", "integrations/integrations", "write", "integrations:write", "Integrações", "Confere se uma integração está respondendo", { wide: true }),
  A("syncIntegration", "integrations/integrations", "write", "integrations:write", "Integrações", "Atualiza agora os dados de uma integração", { also: ["contracts:write", "stakeholders:write", "banks:write", "fiscal:write", "calendar:write"], wide: true }),
  A("listIntegrationRecords", "integrations/integrations", "read", "integrations:read", "Integrações", "Conteúdo integral recebido de cada integração. Sem entityType, devolve o catálogo de campos", { also: ["contracts:read", "stakeholders:read", "banks:read", "finance:read", "fiscal:read", "guests:read"], ids: { remoteId: "routine" }, wide: true }),
  // ---- Liberadas em 01/01/2027 ----
  A("reportTaskAsProvider", "tasks", "write", "tasks:write", "Pendências", "Relata a pendência como resolvida (aguarda aprovação) ou não resolvida, com o valor gasto", { also: ["finance:write"], ids: { taskId: "task" } }),
  A("generateChecklist", "checklist", "read", "cleanings:read", "Limpezas", "Monta a lista de itens de um imóvel pelo tipo, hóspedes, quartos e banheiros", {}),
];

export const actionByName = (name: string): ApiActionDef | undefined => API_ACTIONS.find((a) => a.name === name);

/** O que uma chave com estas permissões pode acionar. */
export function actionsFor(scopes: readonly string[], personalScopes: readonly string[] = [], discovered: readonly ApiActionDef[] = []) {
  return [...API_ACTIONS, ...discovered].map((a) => {
    const needed = [a.scope, ...(a.also ?? [])];
    const account = needed.every((s) => scopes.includes(s));
    // Ação que também vale para o que é da própria pessoa: liberada só com `scope: "pf"` quando falta o escopo da conta.
    const own = a.personal === true && !account && needed.every((s) => scopes.includes(s) || personalScopes.includes(s));
    return {
      action: a.name,
      area: a.area,
      summary: a.what,
      type: a.kind,
      permissions: needed,
      allowed: account || own,
      ...(own ? { personal_only: true } : {}),
      account_wide: a.wide === true,
      ...(a.auto ? { automatic: true } : {}),
    };
  });
}

/**
 * Ações que mudam o que é da EMPRESA (regra do titular, 28/12/2026): conectar, desconectar ou trocar o modo de uma
 * integração da conta. Pela chave do titular seguem como antes; pela chave de alguém da equipe só rodam se essa
 * pessoa for sócia (`isAccountPartner`), a mesma regra das telas (`resolveManagedAccountOwnerId`).
 */
export const COMPANY_MANAGEMENT_ACTIONS: ReadonlySet<string> = new Set([
  "disconnectMyClicksign", "disconnectBtg", "disconnectBank", "disconnectAirbnbAccount",
  "activateFullMode", "chooseLightMode", "setAirbnbAiToggle", "setListingSender",
]);
