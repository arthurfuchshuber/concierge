/**
 * "FORA DA JANELA" NÃO É BLOQUEIO (26/12/2026). O calendário exportado pelo Airbnb termina num período fechado que vai
 * do fim da janela de reservas do anúncio (90, 180, 270 ou 365 dias) até o fim do arquivo, cerca de um ano à frente.
 * Ninguém bloqueou essas noites: elas abrem sozinhas conforme os dias passam. Importadas como bloqueio, fechariam de
 * uma vez meses inteiros quando a janela alcançasse o fim do período. Módulo puro.
 */
export const ICAL_IMPORT_NOTE = "Bloqueio importado do Airbnb (iCal)";

const DAY = 86_400_000;
/** O período de fora da janela sempre encosta no fim do arquivo (dia 365 ou 366; um dia de folga por fuso). */
const HORIZON_DAYS = 364;
const AIRBNB_WINDOWS = [90, 180, 270, 365];

const daysFrom = (origin: string, date: string) =>
  Math.round((Date.parse(date) - Date.parse(origin)) / DAY);
const addDays = (date: string, n: number) =>
  new Date(Date.parse(date) + n * DAY).toISOString().slice(0, 10);

/** O período [from, to), lido no dia `readOn`, tem o formato exato do "fora da janela". */
function isWindowTail(p: { from: string; to: string }, readOn: string): boolean {
  const start = daysFrom(readOn, p.from);
  return (
    daysFrom(readOn, p.to) >= HORIZON_DAYS && AIRBNB_WINDOWS.some((w) => Math.abs(start - w) <= 1)
  );
}

/**
 * O que importar de um período fechado do calendário: `null` = era só o fora da janela. Um bloqueio real colado nele
 * vem num período único e é cortado no fim da janela. Período que termina antes do fim do arquivo nunca é tocado,
 * mesmo além da janela conhecida: é bloqueio de alguém.
 */
export function realBlockPeriod(
  p: { from: string; to: string },
  today: string,
  windowDays: number | null,
): { from: string; to: string } | null {
  if (daysFrom(today, p.to) < HORIZON_DAYS) return p;
  if (isWindowTail(p, today)) return null;
  if (!windowDays) return p;
  const end = addDays(today, windowDays);
  if (p.from >= end) return null;
  return { from: p.from, to: p.to < end ? p.to : end };
}

/** Registro antigo que entrou como bloqueio manual mas é só o fora da janela do dia da importação. */
export function isImportedWindowTail(r: {
  source?: string | null;
  status?: string | null;
  raw_summary?: string | null;
  checkin_date: string;
  checkout_date: string;
  created_at?: string | null;
}): boolean {
  if (
    r.source !== "manual" ||
    r.status !== "blocked" ||
    r.raw_summary !== ICAL_IMPORT_NOTE ||
    !r.created_at
  )
    return false;
  return isWindowTail({ from: r.checkin_date, to: r.checkout_date }, r.created_at.slice(0, 10));
}
