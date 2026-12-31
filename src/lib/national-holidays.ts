// FERIADOS NACIONAIS (31/12/2026): calculados no código (datas fixas e móveis pela Páscoa gregoriana), sem serviço
// externo. Estaduais e municipais ficam fora. Ponto facultativo é marcado como tal, nunca como feriado.

export type NationalHoliday = {
  data: string;
  nome: string;
  tipo: "feriado_nacional" | "ponto_facultativo";
};

export const HOLIDAY_WINDOW_DAYS = 14;

const FIXED: ReadonlyArray<[string, string]> = [
  ["01-01", "Confraternização Universal"],
  ["04-21", "Tiradentes"],
  ["05-01", "Dia do Trabalho"],
  ["09-07", "Independência do Brasil"],
  ["10-12", "Nossa Senhora Aparecida"],
  ["11-02", "Finados"],
  ["11-15", "Proclamação da República"],
  ["11-20", "Dia da Consciência Negra"],
  ["12-25", "Natal"],
];

const DAY = 86_400_000;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Domingo de Páscoa (calendário gregoriano, algoritmo de Meeus/Jones/Butcher), em milissegundos UTC. */
export function easterSunday(year: number): number {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const h =
    (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return Date.UTC(year, Math.floor(n / 31) - 1, (n % 31) + 1);
}

export function nationalHolidays(year: number): NationalHoliday[] {
  const easter = easterSunday(year);
  const moving = (
    offset: number,
    nome: string,
    tipo: NationalHoliday["tipo"],
  ): NationalHoliday => ({ data: iso(easter + offset * DAY), nome, tipo });
  return [
    ...FIXED.map(([md, nome]): NationalHoliday => ({
      data: `${year}-${md}`,
      nome,
      tipo: "feriado_nacional",
    })),
    moving(-48, "Carnaval (segunda-feira)", "ponto_facultativo"),
    moving(-47, "Carnaval (terça-feira)", "ponto_facultativo"),
    moving(-46, "Quarta-feira de Cinzas (até as 14h)", "ponto_facultativo"),
    moving(-2, "Sexta-feira Santa", "feriado_nacional"),
    moving(60, "Corpus Christi", "ponto_facultativo"),
  ].sort((x, y) => x.data.localeCompare(y.data));
}

/** De hoje (AAAA-MM-DD) até `days` dias à frente, atravessando a virada do ano. Data inválida = lista vazia. */
export function upcomingHolidays(
  today: string,
  days: number = HOLIDAY_WINDOW_DAYS,
): NationalHoliday[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) return [];
  const start = Date.parse(`${today}T00:00:00Z`);
  if (!Number.isFinite(start)) return [];
  const end = iso(start + days * DAY);
  const year = Number(today.slice(0, 4));
  return [...nationalHolidays(year), ...nationalHolidays(year + 1)].filter(
    (h) => h.data >= today && h.data <= end,
  );
}

/** O país do imóvel é o Brasil? Sem país no cadastro, vale o fuso brasileiro. */
export function isBrazilTimeZone(timeZone: string | null | undefined): boolean {
  return /^America\/(Sao_Paulo|Bahia|Fortaleza|Recife|Maceio|Belem|Santarem|Manaus|Porto_Velho|Boa_Vista|Rio_Branco|Eirunepe|Cuiaba|Campo_Grande|Araguaina|Noronha)$/.test(
    timeZone ?? "",
  );
}
