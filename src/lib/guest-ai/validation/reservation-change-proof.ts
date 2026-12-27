/**
 * "A RESERVA JÁ FOI ALTERADA" (M7.5.91, 27/12/2026) — conferência de FATO (pura). A plataforma comprova que a alteração foi
 * aplicada; então a frase passa, desde que cada dado que ela cita seja o da reserva de agora. O que a frase cita e o fato
 * não comprova mantém a recusa de sempre: aqui nada é liberado por jeito de falar.
 */
import type { ReservationAlteration } from "@/lib/guest-ai/reservation-alteration";
import { wordsToInt } from "./monetary-output";

/** A reserva como está agora, com a alteração comprovada. */
export interface ReservationChangeProof {
  checkin: string;
  checkout: string;
  /** `null` = a quantidade atual não está comprovada; nenhum número de hóspedes passa. */
  guests: { adults: number; children: number; infants: number } | null;
}

/** `stayDates` = datas locais da estadia da conversa: divergiu do pedido aplicado, não há prova. */
export function reservationChangeProof(
  a: ReservationAlteration | null | undefined,
  stayDates: { checkin: string | null; checkout: string | null },
): ReservationChangeProof | null {
  if (a?.status !== "available" || a.state !== "alteracao_aplicada" || !a.request) return null;
  const { proposedCheckin: checkin, proposedCheckout: checkout, proposedOccupancy: o } = a.request;
  if (stayDates.checkin !== checkin || stayDates.checkout !== checkout) return null;
  const guests =
    a.occupancyApplied && o.adults !== null
      ? { adults: o.adults, children: o.children ?? 0, infants: o.infants ?? 0 }
      : null;
  return { checkin, checkout, guests };
}

const MONTHS = [
  /^(janeiro|january|enero)$/,
  /^(fevereiro|february|febrero)$/,
  /^(marco|march|marzo)$/,
  /^(abril|april)$/,
  /^(maio|may|mayo)$/,
  /^(junho|june|junio)$/,
  /^(julho|july|julio)$/,
  /^(agosto|august)$/,
  /^(setembro|september|septiembre)$/,
  /^(outubro|october|octubre)$/,
  /^(novembro|november|noviembre)$/,
  /^(dezembro|december|diciembre)$/,
];
const WEEKDAYS = [
  /^(domingo|sunday)$/,
  /^(segunda|monday|lunes)$/,
  /^(terca|tuesday|martes)$/,
  /^(quarta|wednesday|miercoles)$/,
  /^(quinta|thursday|jueves)$/,
  /^(sexta|friday|viernes)$/,
  /^(sabado|saturday)$/,
];
const PEOPLE = {
  all: /^(hospedes?|pessoas?|guests?|people|person|huespedes?|personas?)$/,
  adults: /^(adultos?|adults?)$/,
  children: /^(criancas?|child|children|ninos?)$/,
  infants: /^(bebes?|infants?|bab(y|ies))$/,
};
const NIGHTS = /^(noites?|diarias?|nights?|noches?)$/;
/** O que é da estadia, mas a frase precisa dizer QUAL é para ser conferido. */
const DATE_ASPECT = /\b(datas?|periodo|dates?|fechas?)\b/;
const ENTRY = /\b(entrada|chegada|check.?in|arrival|llegada)\b/;
const EXIT = /\b(saida|check.?out|departure|salida)\b/;
/** Verbo que diz só "mudou". Os demais ("estendida", "adiada") dizem para que lado, e aí a data precisa estar na frase. */
const NEUTRAL_CHANGE = /\b(alter|modif|chang|cambi)\w*/;
/** Assunto que a alteração aplicada não comprova: cancelamento, dinheiro, outra reserva, acomodação, momento, ainda em curso. */
const NOT_PROVEN =
  /\b(cancel\w*|valor\w*|prec\w+|cust\w+|taxas?|cobr\w+|pag\w+|reembols\w*|estorn\w*|desconto\w*|diferenca|price|cost|fees?|charg\w*|paid|refund\w*|outr[ao]s?|other|another|otras?|apartamento|studio|unidade|quarto|suite|imovel|acomodacao|room|unit|apartment|property|habitacion|hoje|amanha|ontem|today|tomorrow|yesterday|hoy|manana|ayer)\b|r\$|[$€%]/;

const dayMs = 86_400_000;

/** Tudo o que a frase cita sobre a reserva é o que ela tem agora? `sentence` já vem sem acento e em minúsculas. */
export function changeMatchesReservation(sentence: string, now: ReservationChangeProof): boolean {
  if (NOT_PROVEN.test(sentence)) return false;
  const stay = [now.checkin, now.checkout].map((iso) => {
    const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
    return { iso, y, m, d, weekday: new Date(`${iso}T00:00:00Z`).getUTCDay() };
  });
  const nights = Math.round((Date.parse(now.checkout) - Date.parse(now.checkin)) / dayMs);
  const words = sentence.match(/\d+|[a-z]+|\//g) ?? [];
  const used = new Set<number>();
  const value = (i: number): number | null =>
    i < 0 ? null : /^\d+$/.test(words[i]!) ? Number(words[i]) : wordsToInt(words[i]!);

  // quantidades: "3 hóspedes", "duas crianças", "3 noites"
  for (const [i, w] of words.entries()) {
    const kind = (Object.keys(PEOPLE) as Array<keyof typeof PEOPLE>).find((k) => PEOPLE[k].test(w));
    if (!kind && !NIGHTS.test(w)) continue;
    const g = now.guests;
    const real = kind
      ? g && (kind === "all" ? g.adults + g.children + g.infants : g[kind])
      : nights;
    if (real === null || value(i - 1) !== real) return false;
    used.add(i - 1);
  }

  // datas: "27/12", "27/12/2026", "27 de dezembro (de 2026)", "december 27", "dia 27", "de 27 a 30 de dezembro"
  const cited: Array<{ d: number; m?: number; y?: number; at: number }> = [];
  const month = (w: string | undefined) => (w ? MONTHS.findIndex((re) => re.test(w)) + 1 : 0);
  const num = (i: number) => (/^\d+$/.test(words[i] ?? "") ? Number(words[i]) : undefined);
  const skip = (i: number) => (["de", "of", "del"].includes(words[i] ?? "") ? i + 1 : i);
  const year = (n: number | undefined) => (n === undefined ? undefined : n < 100 ? 2000 + n : n);
  for (let i = 0; i < words.length; i++) {
    if (used.has(i)) continue;
    const w = words[i]!;
    const named = month(w);
    if (named && num(i + 1) !== undefined && num(i + 1)! <= 31) {
      const y = num(i + 2);
      cited.push({ d: num(i + 1)!, m: named, at: i, ...(y !== undefined && y > 31 ? { y } : {}) });
      i += y !== undefined && y > 31 ? 2 : 1;
    } else if (named)
      return false; // mês sem o dia ao lado: não dá para conferir
    else if (num(i) !== undefined) {
      const d = num(i)!;
      const at = i;
      if (words[i + 1] === "/" && num(i + 2) !== undefined) {
        const y = words[i + 3] === "/" ? year(num(i + 4)) : undefined;
        cited.push({ d, m: num(i + 2)!, at, ...(y !== undefined ? { y } : {}) });
        i += y !== undefined ? 4 : 2;
        continue;
      }
      const mi = skip(i + 1);
      const m = month(words[mi]);
      if (!m) {
        cited.push({ d, at });
        continue;
      }
      const yi = skip(mi + 1);
      const y = num(yi) !== undefined && num(yi)! > 31 ? num(yi) : undefined;
      cited.push({ d, m, at, ...(y !== undefined ? { y } : {}) });
      i = y !== undefined ? yi : mi;
    } else {
      const n = wordsToInt(w);
      if (n !== null && n > 1) return false; // número por extenso fora de uma quantidade conferida
      const wd = WEEKDAYS.findIndex((re) => re.test(w));
      if (wd >= 0 && !stay.some((s) => s.weekday === wd)) return false;
    }
  }
  const is = (c: (typeof cited)[number], s: (typeof stay)[number]) =>
    c.d === s.d && (c.m === undefined || c.m === s.m) && (c.y === undefined || c.y === s.y);
  const entry = ENTRY.test(sentence);
  const exit = EXIT.test(sentence);
  if (cited.length > 2) return false;
  if (cited.length === 2) {
    // entrada e saída, nesta ordem; "do dia 27 para o dia 30" é de onde para onde, e o antes não está comprovado
    if (entry !== exit || !is(cited[0]!, stay[0]!) || !is(cited[1]!, stay[1]!)) return false;
    if (!entry && words.slice(cited[0]!.at, cited[1]!.at).includes("para")) return false;
  } else if (cited.length === 1) {
    if (entry && exit) return false;
    if (!(entry ? [stay[0]!] : exit ? [stay[1]!] : stay).some((s) => is(cited[0]!, s)))
      return false;
  } else if (entry || exit || DATE_ASPECT.test(sentence) || !NEUTRAL_CHANGE.test(sentence))
    return false;
  return true;
}
