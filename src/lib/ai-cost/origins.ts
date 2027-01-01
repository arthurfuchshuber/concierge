// ORIGENS FUNCIONAIS DO CUSTO DE IA (Etapa Financeira 1). Lista FECHADA: toda chamada a um modelo declara exatamente
// uma destas origens; origem fora da lista é recusada antes da rede. A mesma lista existe no banco
// (`ai_cost_origin_domain`, migration 20261130100000) e um teste confere as duas.
//
// `domain` diz a que orçamento o custo pertence:
//  - `guest_ai`: IA de atendimento ao hóspede. É o orçamento diário que já existe (teto por anúncio, elástico até 3x,
//    compartilhado dentro da conta). Toda chamada feita pelo gateway da IA de atendimento entra aqui.
//  - `panel_assistant`: Assistente do Painel. Orçamento próprio por conta (teto diário base, elástico até 3x), decisão do
//    titular de 02/12/2026; a regra está em `src/lib/assistant/budget.ts` e no banco (`assistant_budget_state`).
//  - `none`: funcionalidade convencional. O custo é registrado e consolidado, mas nenhuma regra aprovada o coloca sob
//    o orçamento da IA de atendimento, e esta etapa não cria orçamento novo.
// Mudar o domínio de uma origem existente muda uma regra financeira: só com decisão do titular.
//
// (Comentários de linha de propósito: bloco longo em `src/lib` entra na base do Assistente do Painel.)

export type AiCostDomain = "guest_ai" | "panel_assistant" | "none";

export const AI_COST_ORIGINS = {
  "guest_reply.generation": { domain: "guest_ai", label: "Resposta ao hóspede (geração do turno)" },
  "guest_reply.surroundings": { domain: "guest_ai", label: "Leitura de relatos do entorno" },
  "guest_reply.ops_signals": {
    domain: "guest_ai",
    label: "Leitura dos sinais de entrada e saída do turno",
  },
  "guest_reply.decision_topic": {
    domain: "guest_ai",
    label: "Conferência do assunto de uma decisão da equipe",
  },
  "guest_reply.decision_reply": {
    domain: "guest_ai",
    label: "Resposta ao hóspede após decisão da equipe",
  },
  "incident.detection": { domain: "guest_ai", label: "Detecção de ocorrência na conversa" },
  "learning.team_message": {
    domain: "guest_ai",
    label: "Aprendizado a partir de mensagem da equipe",
  },
  "learning.resolved_conversation": {
    domain: "guest_ai",
    label: "Aprendizado a partir de situação encerrada",
  },
  "guest_memory.stay_summary": {
    domain: "guest_ai",
    label: "Memória do hóspede (resumo da estadia)",
  },
  "team_assist.instructed_reply": {
    domain: "guest_ai",
    label: "Resposta redigida por instrução da equipe",
  },
  "team_assist.scope_warning": {
    domain: "guest_ai",
    label: "Aviso de abrangência de uma instrução",
  },
  "team_assist.regional_classification": {
    domain: "guest_ai",
    label: "Classificação de situação regional",
  },
  "translation.message": { domain: "none", label: "Tradução de mensagem" },
  "guide.daily_tip": { domain: "none", label: "Dica do dia do guia" },
  "guide.city_news_curation": { domain: "none", label: "Curadoria das notícias da cidade" },
  "guide.city_event_dates": { domain: "none", label: "Datas de eventos da cidade" },
  "guide.recommendations_curation": {
    domain: "none",
    label: "Curadoria de recomendações de lugares",
  },
  "document.guest_document_check": { domain: "none", label: "Conferência de documento do hóspede" },
  "document.contract_extraction": { domain: "none", label: "Extração de contrato" },
  "ops.host_milestone": {
    domain: "none",
    label: "Leitura de mensagem do anfitrião (entrada e saída)",
  },
  "panel.assistant": { domain: "panel_assistant", label: "Assistente do painel" },
  "knowledge.index_embedding": {
    domain: "none",
    label: "Indexação da base de conhecimento do sistema",
  },
  "knowledge.query_embedding": {
    domain: "none",
    label: "Busca na base de conhecimento do sistema",
  },
  "audio.transcription": { domain: "none", label: "Transcrição de áudio" },
} as const satisfies Record<string, { domain: AiCostDomain; label: string }>;

export type AiCostOrigin = keyof typeof AI_COST_ORIGINS;

export function isAiCostOrigin(value: unknown): value is AiCostOrigin {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(AI_COST_ORIGINS, value);
}

export function aiCostDomain(origin: AiCostOrigin): AiCostDomain {
  return AI_COST_ORIGINS[origin].domain;
}
