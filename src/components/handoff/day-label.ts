/**
 * Rótulo do dia na conversa ("Hoje", "20 de novembro"), sempre no dia CIVIL de São Paulo.
 * Antes (26/12/2026) o dia vinha dos 10 primeiros caracteres do instante em UTC: mensagem enviada depois das 21h de Brasília
 * aparecia sob "Amanhã". Palavra relativa quando couber (regra global); fora da janela, "d de MMMM" (com o ano se for outro).
 */
import { dayIsoOf, relativeDayWord, todaySaoPauloIso } from "@/lib/relative-day";

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

export function conversationDayLabel(iso: string, today: string = todaySaoPauloIso()): string {
  const day = dayIsoOf(iso) ?? iso.slice(0, 10);
  const word = relativeDayWord(day, today);
  if (word) return word;
  const [y, m, d] = day.split("-").map(Number);
  if (!y || !m || !d) return day;
  const base = `${d} de ${MESES[m - 1]}`;
  return y === Number(today.slice(0, 4)) ? base : `${base} de ${y}`;
}
