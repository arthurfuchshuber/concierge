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
};

const acct = { accountOwnerId: "account" } as const;
const own = { ownerId: "account" } as const;
const stay = { logId: "guest_form", reservationId: "reservation" } as const;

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
  { name: "createRecordSituation", module: "reservation-records", kind: "write", scope: "records:write", area: "Registros", what: "Registra uma situação (texto) no imóvel ou na reserva", ids: { propertyId: "property", ...stay, groupId: "record_group", situationId: "situation_ref", media: "free", schedule: "free" } },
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
  { name: "syncBankConnection", module: "malvo", kind: "write", scope: "banks:write", area: "Bancos", what: "Atualiza agora um banco conectado", ids: { itemId: "routine", ...own }, wide: true },
  { name: "disconnectBank", module: "malvo", kind: "write", scope: "banks:write", area: "Bancos", what: "Desconecta um banco", ids: { itemId: "routine", ...own }, wide: true },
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
];

export const actionByName = (name: string): ApiActionDef | undefined => API_ACTIONS.find((a) => a.name === name);

/** O que uma chave com estas permissões pode acionar. */
export function actionsFor(scopes: readonly string[]) {
  return API_ACTIONS.map((a) => {
    const needed = [a.scope, ...(a.also ?? [])];
    return {
      action: a.name,
      area: a.area,
      summary: a.what,
      type: a.kind,
      permissions: needed,
      allowed: needed.every((s) => scopes.includes(s)),
      account_wide: a.wide === true,
    };
  });
}
