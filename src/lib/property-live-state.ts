/**
 * M7.5.54 (26/12/2026) — SITUAÇÃO DO IMÓVEL, função pura única das duas IAs (hóspede e painel).
 *
 * Responde "o que está acontecendo no imóvel agora?" só com o que o sistema registra. O que não se sabe fica como
 * `sem_registro`: nunca vira "pronto". Pronto não é entrada liberada; quem libera antes do horário é a equipe.
 *
 * O que NÃO serve de sinal: tarefas de limpeza ou vistoria em aberto (dezenas sem data, de meses atrás). Não há registro
 * de "limpeza começou" nem de "há alguém lá agora", e a baixa da saída pode ser automática, por horário.
 */
import { localDate } from "@/lib/guest-ai/calendar-occupancy";

export type PropertyPreparation =
  /** Limpeza com baixa e nenhuma ocupação, saída prevista ou limpeza em aberto até a entrada. */
  | "pronto"
  /** A saída anterior teve baixa e a preparação ainda não. Não prova que há alguém no imóvel. */
  | "em_preparo"
  /** A saída anterior é hoje e ainda não teve baixa: o imóvel não foi liberado para a preparação. */
  | "aguardando_liberacao"
  /** Outra saída está prevista antes da entrada: haverá preparação no dia. */
  | "preparo_previsto"
  /** Sem registro suficiente, contraditório ou leitura que falhou. */
  | "sem_registro";

export interface PropertyLiveState {
  /** `null` = não se aplica mais: a entrada já foi registrada, ou quem chega já estava na casa. */
  preparation: PropertyPreparation | null;
  /** Dia (fuso do imóvel) em que a limpeza teve baixa; só em `pronto`. */
  readySince: string | null;
  /** Reparos registrados e ainda não resolvidos. Pendência não é execução em andamento. */
  pendingMaintenance: ReadonlyArray<{ title: string; since: string | null }>;
}

export interface PriorStayRow {
  id: string;
  status: string | null;
  checkin: string | null;
  checkout: string | null;
}
export interface CheckoutCardRow {
  status: string | null;
  concludedAt: string | null;
  cleaningType: string | null;
}

export interface LiveStateInput {
  nowIso: string;
  timezone: string | null;
  /** Dia da entrada desta reserva (YYYY-MM-DD). */
  entryDay: string;
  /** Outras ocupações do imóvel (confirmadas e bloqueios) que começam antes da entrada, em qualquer ordem. */
  others: readonly PriorStayRow[];
  /** Cartões de saída, pela reserva a que pertencem. */
  cards: ReadonlyMap<string, readonly CheckoutCardRow[]>;
  /** Dias das limpezas avulsas ainda sem baixa. */
  openManualCleaningDays: readonly string[];
  maintenance: ReadonlyArray<{ title: string; createdAt: string | null; dueDate: string | null }>;
}

const DAY_MS = 86_400_000;
export const MAINTENANCE_RECENT_DAYS = 15;
export const MAINTENANCE_MAX_ITEMS = 3;
const MAINTENANCE_TITLE_MAX = 80;

const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
export const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

export const NO_LIVE_RECORD: PropertyLiveState = Object.freeze({ preparation: "sem_registro", readySince: null, pendingMaintenance: Object.freeze([]) as readonly [] });

/** A situação do imóvel diz algo sobre esta estadia da véspera da entrada até a saída, no fuso do imóvel. */
export function liveStateApplies(i: { today: string | null; entryDay: string | null; exitDay: string | null }): boolean {
  if (!isDay(i.today) || !isDay(i.entryDay)) return false;
  return i.today >= addDays(i.entryDay, -1) && (!isDay(i.exitDay) || i.today <= i.exitDay);
}

/** O preparo só interessa a quem ainda vai entrar; os reparos pendentes seguem valendo durante a estadia. */
export function withoutPreparation(s: PropertyLiveState): PropertyLiveState {
  return { ...s, preparation: null, readySince: null };
}

function preparationOf(i: LiveStateInput, today: string): Pick<PropertyLiveState, "preparation" | "readySince"> {
  const unknown = { preparation: "sem_registro", readySince: null } as const;
  const before = i.others.filter((o) => isDay(o.checkin) && isDay(o.checkout) && o.checkin < i.entryDay);
  // linha ilegível ou ocupação que atravessa a entrada: o calendário não fecha, nada se afirma
  if (before.length !== i.others.length || before.some((o) => o.checkout! > i.entryDay)) return unknown;
  const last = before.reduce<PriorStayRow | null>((a, b) => (!a || b.checkout! > a.checkout! ? b : a), null);
  if (!last) return unknown;
  // duas ocupações terminando no mesmo dia, ou bloqueio (sem cartão de saída): não há como atribuir o preparo
  if (before.filter((o) => o.checkout === last.checkout).length > 1 || last.status !== "confirmed") return unknown;
  if (last.checkout! > today) return { preparation: "preparo_previsto", readySince: null };

  const cards = i.cards.get(last.id) ?? [];
  if (cards.length > 1) return unknown;
  const card = cards[0] ?? null;
  // baixa não feita só é "ainda não liberado" no próprio dia; saída antiga sem baixa é registro esquecido
  if (!card || card.status !== "done") return last.checkout === today ? { preparation: "aguardando_liberacao", readySince: null } : unknown;
  if (!card.concludedAt) return { preparation: "em_preparo", readySince: null };
  // "Limpeza não será realizada" grava a conclusão sem tipo: não é limpeza feita
  if (!card.cleaningType) return unknown;
  const done = Date.parse(card.concludedAt);
  const readySince = localDate(card.concludedAt, i.timezone);
  if (!Number.isFinite(done) || done > Date.parse(i.nowIso) || !isDay(readySince)) return unknown;
  if (i.openManualCleaningDays.some((d) => !isDay(d) || (d >= last.checkout! && d <= i.entryDay))) return { preparation: "em_preparo", readySince: null };
  return { preparation: "pronto", readySince };
}

export function derivePropertyLiveState(i: LiveStateInput): PropertyLiveState {
  const today = localDate(i.nowIso, i.timezone);
  if (!isDay(today) || !isDay(i.entryDay)) return NO_LIVE_RECORD;
  const recentFrom = Date.parse(i.nowIso) - MAINTENANCE_RECENT_DAYS * DAY_MS;
  const pendingMaintenance = i.maintenance
    .filter((m) => {
      const created = m.createdAt ? Date.parse(m.createdAt) : NaN;
      // pendência antiga e sem prazo para agora é registro esquecido, não um fato sobre esta entrada
      return created >= recentFrom || (isDay(m.dueDate) && m.dueDate >= today && m.dueDate <= i.entryDay);
    })
    .map((m) => ({ title: m.title.replace(/\s+/g, " ").trim().slice(0, MAINTENANCE_TITLE_MAX), since: m.createdAt ? localDate(m.createdAt, i.timezone) : null }))
    .filter((m) => m.title)
    .slice(0, MAINTENANCE_MAX_ITEMS);
  return { ...preparationOf(i, today), pendingMaintenance };
}

/** O que cada estado prova e o que não prova, para a IA não ir além do registro. */
export const PREPARATION_MEANING: Readonly<Record<PropertyPreparation, string>> = Object.freeze({
  pronto: "limpeza_concluida_e_imovel_vago_ate_a_entrada_nao_e_autorizacao_para_entrar_antes",
  em_preparo: "a_preparacao_ainda_nao_foi_concluida_nao_prova_que_ha_alguem_no_imovel_agora",
  aguardando_liberacao: "o_imovel_ainda_nao_foi_liberado_para_a_preparacao",
  preparo_previsto: "ha_preparacao_prevista_para_o_dia_da_entrada_ainda_nao_comecou",
  sem_registro: "nao_ha_registro_do_andamento_nao_afirme_nada_sobre_ele",
});

/** Um fato da situação: o que se sabe, desde quando e o que o registro NÃO prova. Fonte nova entra como mais um item. */
export interface SituationFact {
  about: string;
  known: string;
  since: string | null;
  limits: string;
}
export function situationFacts(s: PropertyLiveState): SituationFact[] {
  return [
    ...(s.preparation ? [{ about: "preparo_do_imovel", known: s.preparation, since: s.readySince, limits: PREPARATION_MEANING[s.preparation] }] : []),
    ...s.pendingMaintenance.map((m) => ({
      about: "reparo_pendente",
      known: m.title,
      since: m.since,
      limits: "registro_interno_de_pendencia_nao_prova_que_o_reparo_esteja_sendo_feito_agora",
    })),
  ];
}

/** Para a conversa do hóspede: o título do reparo é texto livre da equipe (nomes, danos, custos) e não vai; vai só que existe. */
export function guestSituationFacts(s: PropertyLiveState): SituationFact[] {
  return situationFacts({ ...s, pendingMaintenance: s.pendingMaintenance.map((m) => ({ ...m, title: "ha_reparo_pendente" })) });
}
