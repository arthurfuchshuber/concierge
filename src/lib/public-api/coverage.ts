/**
 * COBERTURA DA API (17/12/2026, regra do titular: a API é dinâmica e elástica; o que a tela faz, a API faz).
 *
 * TODA rotina de tela do sistema (cada `createServerFn` fora dos módulos de IA de atendimento) tem de estar em um
 * destes lugares: no catálogo de ações (`actions.ts`), aqui com a rota própria que a cobre, ou aqui fora da API
 * com o motivo. Um teste lê o código e quebra com rotina nova sem classificação, ou com linha que sobrou de
 * rotina que saiu. Então nada entra no sistema sem a decisão de como chega à API, e nada sai sem sair daqui.
 *
 * Motivos para ficar fora (lista fechada):
 *  - session: é da pessoa logada ou do aparelho dela (perfil, notificações, convites para si, chaves de API,
 *    jornada de entrada), não da conta;
 *  - guest: é do hóspede ou do visitante (guia público, cadastro no site);
 *  - platform: só o administrador da plataforma ConciergeIA usa;
 *  - interactive: precisa de uma tela do navegador (login de terceiro, cartão, certificado, segredo digitado);
 *  - ai: o Assistente do painel (conversa da própria pessoa, isolada pela sessão dela), a tradução pública e as
 *    três rotinas de ensino que o banco só aceita com a sessão da pessoa (`guest_ai_learning_review`);
 *  - utility: busca de apoio sem dado da conta (CEP, mapas, Receita);
 *  - internal: lista de apoio de uma tela, cujo dado já sai por outro recurso da API;
 *  - pending:<assunto>: a conta edita pela tela e a API AINDA NÃO faz. É dívida, não decisão. Hoje: nenhuma.
 * Puro e seguro para o navegador.
 */
export const SCREEN_COVERAGE: Readonly<Record<string, string>> = {
  // route:/banks
  listBankConnections: "route:/banks",
  // route:/blocks
  createManualBlockFn: "route:/blocks",
  listManualBlocks: "route:/blocks",
  removeManualBlockFn: "route:/blocks",
  updateManualBlockFn: "route:/blocks",
  // route:/calendar
  getOccupancyBoard: "route:/calendar",
  // route:/cleanings
  createManualCleaning: "route:/cleanings",
  getCleaningPriceInfo: "route:/cleanings",
  getCleaningStats: "route:/cleanings",
  getEarliestCleaningDate: "route:/cleanings",
  // route:/cleanings/assign
  setCleaningAssignment: "route:/cleanings/assign",
  // route:/cleanings/complete
  concludeManualCleaning: "route:/cleanings/complete",
  // route:/cleanings/price
  setCleaningPriceOverride: "route:/cleanings/price",
  // route:/contracts
  listMyClicksignDocuments: "route:/contracts",
  // route:/contracts/sync
  syncMyClicksignDocuments: "route:/contracts/sync",
  // route:/contracts/{id}
  getClicksignDocumentFile: "route:/contracts/{id}",
  getClicksignDocumentUrl: "route:/contracts/{id}",
  // route:/conversations
  listHandoffConversations: "route:/conversations",
  // route:/conversations/{id}/messages
  getHandoffConversation: "route:/conversations/{id}/messages",
  sendHandoffMessage: "route:/conversations/{id}/messages",
  // route:/documents
  listOwnerLooseDocs: "route:/documents",
  uploadOwnerLooseDoc: "route:/documents",
  // route:/documents/{id}
  deleteOwnerLooseDoc: "route:/documents/{id}",
  getOwnerLooseDocFile: "route:/documents/{id}",
  // route:/finance/entries
  listOwnerLedger: "route:/finance/entries",
  saveOwnerLedgerEntry: "route:/finance/entries",
  // route:/finance/entries/{id}
  deleteOwnerLedgerEntry: "route:/finance/entries/{id}",
  setOwnerLedgerPaid: "route:/finance/entries/{id}",
  // route:/finance/owners
  listActivePropertyOwnersForSelect: "route:/finance/owners",
  // route:/integrations
  getChannexStatus: "route:/integrations",
  getConnectedListingsInventory: "route:/integrations",
  getOperationMode: "route:/integrations",
  // route:/properties
  bulkFetchProperties: "route:/properties",
  listMyProperties: "route:/properties",
  listMyPropertiesBrief: "route:/properties",
  listPropertiesForAccount: "route:/properties",
  // route:/properties/{id}/access
  getPropertyAccessInfo: "route:/properties/{id}/access",
  getQuickCredentialsData: "route:/properties/{id}/access",
  savePropertyAccess: "route:/properties/{id}/access",
  // route:/properties/{id}/fields
  addPlaybookRow: "route:/properties/{id}/fields",
  deletePlaybookRow: "route:/properties/{id}/fields",
  getPlaybook: "route:/properties/{id}/fields",
  pushListingSettingsFn: "route:/properties/{id}/fields",
  savePlaybookParts: "route:/properties/{id}/fields",
  savePlaybookRow: "route:/properties/{id}/fields",
  // route:/providers
  getCleaningProviderBoard: "route:/providers",
  listProvidersForProperty: "route:/providers",
  // route:/reservations
  listConcludedArrivals: "route:/reservations",
  listDashboardArrivalsBatch: "route:/reservations",
  listNoShowArrivals: "route:/reservations",
  // route:/reservations/{id}/checkin
  advanceArrival: "route:/reservations/{id}/checkin",
  // route:/stakeholders
  listStakeholders: "route:/stakeholders",
  saveStakeholder: "route:/stakeholders",
  // route:/stakeholders/{id}
  getStakeholderDetail: "route:/stakeholders/{id}",
  // route:/tasks
  createTask: "route:/tasks",
  listTasks: "route:/tasks",
  // route:/tasks/{id}
  setTaskStatus: "route:/tasks/{id}",
  // ai
  askAssistant: "ai",
  consolidateDecisionFn: "ai",
  instructAi: "ai",
  listAssistantThread: "ai",
  recordAssistantAction: "ai",
  reviewLearning: "ai",
  transcribeAssistantAudio: "ai",
  translateMessage: "ai",
  // guest
  generateChecklist: "guest",
  getCityNews: "guest",
  getDailyTip: "guest",
  getGuideCalendarAvailability: "guest",
  getGuideStayStatus: "guest",
  getLiveWeather: "guest",
  getMyPoiReactions: "guest",
  getPoiEngagementCounts: "guest",
  getPublicGuide: "guest",
  getPublicSigmaPack: "guest",
  getReservationLiveStatus: "guest",
  issueGuestPass: "guest",
  listPublishedSigmaPacks: "guest",
  markGuideStayStep: "guest",
  recordGuideAccess: "guest",
  recordPoiEngagement: "guest",
  resolveConversationForGuest: "guest",
  revealGuideAccessCodes: "guest",
  submitAccessPin: "guest",
  submitLandingLead: "guest",
  submitPin: "guest",
  submitPredictedTime: "guest",
  trackGuideEvent: "guest",
  undoGuideStayStep: "guest",
  validateGuideReservationCode: "guest",
  verifyLandingCode: "guest",
  // interactive
  getPendingFullConnections: "interactive",
  checkAirbnbReconnection: "interactive",
  createCardSetupIntent: "interactive",
  createCheckoutSession: "interactive",
  createGuidePreviewToken: "interactive",
  createPortalSession: "interactive",
  detectAirbnbConnection: "interactive",
  finishCardSetup: "interactive",
  fiscalCreateCompany: "interactive",
  fiscalSaveConnection: "interactive",
  fiscalSetupCompanyWithCertificate: "interactive",
  fiscalSubmitCertificate: "interactive",
  fiscalTestConnection: "interactive",
  getAccountPaymentMethod: "interactive",
  getBankConnectToken: "interactive",
  getMyClicksignConfig: "interactive",
  getTeamInviteLink: "interactive",
  refreshCardCheck: "interactive",
  rotateMyClicksignWebhookSecret: "interactive",
  saveMyClicksignConfig: "interactive",
  startAirbnbConnect: "interactive",
  startCardSetup: "interactive",
  // platform
  importarAnunciosAirbnb: "platform",
  listTwinCandidates: "platform",
  addSigmaFaq: "platform",
  addSigmaMarketplace: "platform",
  addSigmaRec: "platform",
  adminApplySigmaPackToProperty: "platform",
  adminDeleteCustomer: "platform",
  adminGetSigmaPack: "platform",
  adminGrantSaasAdmin: "platform",
  adminListAuditLogs: "platform",
  adminListCustomers: "platform",
  adminListInvites: "platform",
  adminListPublishedGuidesForSigma: "platform",
  adminListSaasAdmins: "platform",
  adminListUserProperties: "platform",
  adminListUserPropertiesFull: "platform",
  adminRefreshAllSigmaSubscribers: "platform",
  adminRevokeInvite: "platform",
  adminRevokeSaasAdmin: "platform",
  adminUpdateCustomerProfile: "platform",
  adminUpdateSubscription: "platform",
  backfillPropertyCoords: "platform",
  bulkDeletePoiTags: "platform",
  bulkMovePoiTags: "platform",
  createPoiCategory: "platform",
  createPoiTag: "platform",
  createSigmaPack: "platform",
  deletePoiCategory: "platform",
  deletePoiTag: "platform",
  deleteSigmaFaq: "platform",
  deleteSigmaMarketplace: "platform",
  deleteSigmaPack: "platform",
  deleteSigmaRecs: "platform",
  getAuditAnalytics: "platform",
  getPermissionDiagnostics: "platform",
  getPoiTaxonomy: "platform",
  getSystemEventTimeline: "platform",
  listAllSigmaPacks: "platform",
  listAuditTenants: "platform",
  listSystemEvents: "platform",
  reorderPoiCategories: "platform",
  runPermissionRegistrySync: "platform",
  saveGuideAsSigmaPack: "platform",
  updatePoiCategory: "platform",
  updatePoiTag: "platform",
  updateSigmaFaq: "platform",
  updateSigmaMarketplace: "platform",
  updateSigmaPack: "platform",
  updateSigmaRec: "platform",
  // session
  acceptMyInvite: "session",
  auditPiiReveal: "session",
  auditRevokeOtherSessions: "session",
  cancelHandoffClaimRequest: "session",
  checkIsAdmin: "session",
  chooseOnboardingMode: "session",
  completeGoogleCalendarConnection: "session",
  countHandoffQueues: "session",
  countPendingHandoffs: "session",
  createApiKey: "session",
  declineMyInvite: "session",
  deleteMyAccount: "session",
  disconnectMyGoogleCalendar: "session",
  fiscalMenuVisible: "session",
  getAccessSetup: "session",
  getAtendimentoAccess: "session",
  getChangePulse: "session",
  getManualCleaningAccess: "session",
  getMyAccessDecisions: "session",
  getMyGoogleCalendarStatus: "session",
  getMyPermissions: "session",
  getMyProfile: "session",
  getMyWhatsappConfig: "session",
  getOnboardingState: "session",
  getStakeholderAccess: "session",
  getStakeholderIntegrationFeed: "session",
  getVapidPublicKey: "session",
  ingestTrail: "session",
  listApiKeys: "session",
  listMyAccounts: "session",
  listMyGoogleCalendarEvents: "session",
  listMyPendingInvites: "session",
  listMyPushSubscriptions: "session",
  listSetupItems: "session",
  recordClientEvent: "session",
  removeMyAvatar: "session",
  reportTaskAsProvider: "session",
  requestEmailChange: "session",
  requestHandoffClaim: "session",
  revokeApiKey: "session",
  saveAccessSetup: "session",
  setMissingCpf: "session",
  setMyPhone: "session",
  startGoogleCalendarConnect: "session",
  subscribePush: "session",
  unsubscribePush: "session",
  updateMyProfile: "session",
  updatePushPrefs: "session",
  uploadMyAvatar: "session",
  // utility
  enrichFromMapsLink: "utility",
  fiscalCompanyPrefill: "utility",
  fiscalSearchServiceCodes: "utility",
  lookupMyCompany: "utility",
  lookupStakeholderCompany: "utility",
  searchBrAddress: "utility",
  searchPlacesForRec: "utility",
};

/** Rotinas editáveis pela tela que a API ainda não cobre, por assunto. */
export function pendingCoverage(): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const [name, why] of Object.entries(SCREEN_COVERAGE)) {
    if (!why.startsWith("pending:")) continue;
    (out[why.slice(8)] ??= []).push(name);
  }
  return out;
}
