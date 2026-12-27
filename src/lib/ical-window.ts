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
