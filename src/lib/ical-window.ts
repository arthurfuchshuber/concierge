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

const daysFrom = (origin: string, date: string) =>
  Math.round((Date.parse(date) - Date.parse(origin)) / DAY);
const addDays = (date: string, n: number) =>
  new Date(Date.parse(date) + n * DAY).toISOString().slice(0, 10);

/**
 * O que importar de um período fechado do calendário. Só a janela do anúncio lida AO VIVO decide: o que começa no fim
 * dela ou depois é o fora da janela (`null`), e um bloqueio real colado nele, que vem num período único, é cortado
 * nela. Janela não lida (`null`) = o período entra inteiro: na dúvida, fecha. Período que termina antes do fim do
 * arquivo (`fileEnd`, a maior data final dele) não é o fora da janela, ainda que passe da janela lida, e entra inteiro.
 */
export function realBlockPeriod(
  p: { from: string; to: string },
  today: string,
  windowDays: number | null,
  fileEnd: string,
): { from: string; to: string } | null {
  if (!windowDays || p.to !== fileEnd || daysFrom(today, p.to) < HORIZON_DAYS) return p;
  const end = addDays(today, windowDays);
  if (p.from >= end) return null;
  return { from: p.from, to: p.to < end ? p.to : end };
}

/**
 * Importações até esta data não conferiam a janela. Depois dela, um período com o mesmo formato entrou de propósito
 * (janela não lida) e vale como bloqueio.
 */
const LEGACY_IMPORT_UNTIL = "2026-12-27T00:00:00";
const AIRBNB_WINDOWS = [90, 180, 270, 365];

/** TEMPORÁRIO: sai do código, com os dois usos, depois da limpeza dos registros antigos no banco. */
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
    !r.created_at ||
    r.created_at.replace(" ", "T") >= LEGACY_IMPORT_UNTIL
  )
    return false;
  const readOn = r.created_at.slice(0, 10);
  const start = daysFrom(readOn, r.checkin_date);
  return (
    daysFrom(readOn, r.checkout_date) >= HORIZON_DAYS &&
    AIRBNB_WINDOWS.some((w) => Math.abs(start - w) <= 1)
  );
}
