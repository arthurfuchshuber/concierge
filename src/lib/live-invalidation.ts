/**
 * INVALIDAÇÃO SELETIVA DO TEMPO REAL (08/12/2026, Fase 1 de performance).
 *
 * Antes, qualquer evento de qualquer uma das tabelas ao vivo relia TODAS as consultas ativas da tela. Agora, para
 * as tabelas de maior volume, o evento só relê as consultas que de fato dependem delas.
 *
 * SEGURO POR CONSTRUÇÃO: só pode ser PULADA uma consulta CLASSIFICADA aqui (`CLASSIFIED`), e só quando a tabela do
 * evento comprovadamente não alimenta essa consulta. Consulta que ninguém classificou (inclusive as que forem
 * criadas depois) é sempre relida, e tabela fora de `TABLE_KEYS` relê tudo, como antes. Errar para o lado de reler
 * custa rede; errar para o outro deixa a tela velha para alguém (regra "toda ação reflete na hora para todos").
 *
 * As dependências abaixo vêm das leituras das funções de servidor de cada consulta (auditoria de 08/12/2026):
 *  - funil (`dash-*`, `cleaning-earliest-date`): `dashboard.functions.ts` + `arrival-board.server.ts` leem
 *    guest_arrival_status, property_reservations, guide_access_logs, properties E o chat (senha entregue no chat
 *    marca o card). Não leem tarefas nem registros.
 *  - tarefas/pendências (`dash-tasks`, `cleaning-pendencies`, `recurrences`, `dash-service-extras`):
 *    `tasks.functions.ts` / `service-situations.functions.ts` leem tasks, task_completions, reservation_records e
 *    property_reservations. Não leem o chat.
 *  - registros (`account-records`, `reservation-records`): `reservation-records.functions.ts` lê reservation_records,
 *    a lixeira, tasks e property_reservations. Não lê o chat.
 *  - atendimento (`handoff-*`): lê chat, reservas e status de chegada. Não lê tarefas nem registros.
 */

const FUNIL = ["dash-list", "dash-eng", "dash-occupancy", "dash-cleaning-stats", "cleaning-earliest-date"] as const;
const TAREFAS = ["dash-tasks", "cleaning-pendencies", "recurrences", "dash-service-extras"] as const;
const REGISTROS = ["account-records", "reservation-records"] as const;
const ATENDIMENTO = ["handoff-list", "handoff-conv", "handoff-pending-count", "handoff-queue-counts"] as const;

/** Consultas que podem ser puladas por um evento que não as afeta. */
export const CLASSIFIED: ReadonlySet<string> = new Set<string>([...FUNIL, ...TAREFAS, ...REGISTROS, ...ATENDIMENTO]);

/** Listas e números da operação relidos também quando estão carregados fora da tela (26/12/2026). */
export const REFETCH_ALL_KEYS: ReadonlySet<string> = new Set<string>(["dash-list", "dash-eng", "dash-cleaning-stats", "dash-occupancy"]);

/** Tabela do evento → consultas classificadas que ela alimenta. */
export const TABLE_KEYS: Readonly<Record<string, readonly string[]>> = {
  tasks: [...TAREFAS, ...REGISTROS],
  task_completions: [...TAREFAS, ...REGISTROS],
  task_recurrences: [...TAREFAS, ...REGISTROS],
  // Estadia/reserva alimenta tudo que está classificado (cards, pendências presas ao checkout, registros por
  // reserva, situação da estadia no atendimento): na prática relê como antes.
  guest_arrival_status: [...FUNIL, ...TAREFAS, ...REGISTROS, ...ATENDIMENTO],
  property_reservations: [...FUNIL, ...TAREFAS, ...REGISTROS, ...ATENDIMENTO],
  reservation_records: [...REGISTROS, ...TAREFAS],
  reservation_records_trash: [...REGISTROS, ...TAREFAS],
  // Chat: atendimento + lista de chegadas (senha entregue no chat).
  property_chat_conversations: [...ATENDIMENTO, "dash-list"],
  property_chat_messages: [...ATENDIMENTO, "dash-list"],
  // Conversa com o Assistente (25/12/2026, 7.2.3): nenhuma consulta classificada a lê. O turno renova um sinal de vida
  // a cada 15 s nesta tabela; sem isto, cada sinal releria a tela inteira. A própria conversa segue sendo relida.
  assistant_threads: [],
  assistant_messages: [],
};

/** Conjunto de consultas a reler para os eventos acumulados; `null` = reler todas (tabela desconhecida). */
export function keysForTables(tables: Iterable<string | null | undefined>): Set<string> | null {
  const out = new Set<string>();
  for (const t of tables) {
    const keys = t ? TABLE_KEYS[t] : undefined;
    if (!keys) return null;
    for (const k of keys) out.add(k);
  }
  return out;
}

/** A consulta com este prefixo deve ser relida? */
export function shouldRefetch(prefix: string, keys: Set<string> | null): boolean {
  if (keys === null) return true;
  if (!CLASSIFIED.has(prefix)) return true;
  return keys.has(prefix);
}
