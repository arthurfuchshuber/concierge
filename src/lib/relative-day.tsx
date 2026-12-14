/**
 * PALAVRA RELATIVA NO LUGAR DA DATA (regra global de 23/11/2026): Hoje, Amanhã, Ontem, Anteontem e Depois de
 * Amanhã substituem a data quando couberem; fora dessa janela de ±2 dias, a data "dd/mm/aaaa" (ou "dd/mm" no
 * formato curto). Módulo canônico do sistema inteiro (14/12/2026): não criar funções locais de "hoje/ontem".
 *
 * Desenho (titular, 14/12/2026):
 * - a palavra relativa vai SEMPRE em negrito (`<strong class="font-bold">`);
 * - a cor NUNCA é forçada aqui: sem `className`, a palavra herda `currentColor` do container. Nos cards de
 *   reserva é o container que pinta a cor da etapa (check-in, estadia, checkout, atrasado); o negrito só
 *   ganha peso, sem perder a cor do status.
 *
 * Datas no fuso de São Paulo. As funções de texto são puras quando `today` é informado.
 */
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const WORDS: Record<number, string> = {
  0: "Hoje",
  1: "Amanhã",
  [-1]: "Ontem",
  [-2]: "Anteontem",
  2: "Depois de Amanhã",
};
const DAY = 86_400_000;
const TZ = "America/Sao_Paulo";

export function todaySaoPauloIso(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(now);
}

const dayNum = (iso: string) => Math.round(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / DAY);

/** Palavra relativa ("Hoje"…) ou `null` quando a data está fora de ±2 dias. */
export function relativeDayWord(
  iso: string | null | undefined,
  today: string = todaySaoPauloIso(),
): string | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return null;
  return WORDS[dayNum(iso) - dayNum(today)] ?? null;
}

/** "2026-11-19" → "19/11/2026". */
export function formatDayBR(iso: string | null | undefined): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  return m ? `${m[3]}/${m[2]}/${m[1]}` : null;
}

/** "2026-11-19" → "19/11" (formato curto, quando o desenho pede). */
export function formatDayShortBR(iso: string | null | undefined): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  return m ? `${m[3]}/${m[2]}` : null;
}

/**
 * Dia civil ("aaaa-mm-dd") de uma data ou de um instante. Data pura passa direto (sem conversão de fuso,
 * que a jogaria para o dia anterior); instante com hora vira o dia em São Paulo.
 */
export function dayIsoOf(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const s = String(iso);
  if (!/^\d{4}-\d{2}-\d{2}/.test(s)) return null;
  if (!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(s)) return s.slice(0, 10);
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? s.slice(0, 10) : todaySaoPauloIso(d);
}

/** "14:30" no fuso de São Paulo, ou `null` se o valor não for um instante. */
function hourMinute(iso: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(iso)) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: TZ,
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export type DateFormatFn = (dayIso: string) => string | null;

/* ───────────────────────────── Texto puro (title, aria-label, toasts) ───────────────────────────── */

/** "Hoje", "Amanhã"… ou "18/12/2026"; `fallback` quando não há data. */
export function formatRelDayText(
  iso: string | null | undefined,
  today: string = todaySaoPauloIso(),
  opts: { formatDateFn?: DateFormatFn; fallback?: string } = {},
): string {
  const fallback = opts.fallback ?? "—";
  const day = dayIsoOf(iso);
  if (!day) return fallback;
  return relativeDayWord(day, today) ?? (opts.formatDateFn ?? formatDayBR)(day) ?? fallback;
}

/** "Hoje → 18/12/2026"; só o check-in quando não há checkout. */
export function formatRelPeriodText(
  checkin: string | null | undefined,
  checkout: string | null | undefined,
  today: string = todaySaoPauloIso(),
  opts: { formatDateFn?: DateFormatFn; fallback?: string } = {},
): string {
  const a = formatRelDayText(checkin, today, opts);
  return checkout ? `${a} → ${formatRelDayText(checkout, today, opts)}` : a;
}

/** "Hoje · 14:30" / "18/12 · 11:00" (dia e hora no fuso de São Paulo). */
export function formatRelDayTimeText(
  iso: string | null | undefined,
  today: string = todaySaoPauloIso(),
  opts: { formatDateFn?: DateFormatFn; fallback?: string } = {},
): string {
  const day = dayIsoOf(iso);
  if (!iso || !day) return opts.fallback ?? "—";
  const date = relativeDayWord(day, today) ?? (opts.formatDateFn ?? formatDayShortBR)(day) ?? "";
  const hm = hourMinute(iso);
  return hm ? `${date} · ${hm}` : date;
}

/** Versão HTML (para telas montadas por `innerHTML`, como o comprovante de impressão). Escapa o texto. */
export function formatRelDayHtml(
  iso: string | null | undefined,
  today: string = todaySaoPauloIso(),
): string {
  const day = dayIsoOf(iso);
  const word = relativeDayWord(day, today);
  if (word) return `<strong class="font-bold">${escapeHtml(word)}</strong>`;
  return escapeHtml(formatRelDayText(iso, today));
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/* ───────────────────────────────────────── Componentes ───────────────────────────────────────── */

export interface RelDayProps {
  iso: string | null | undefined;
  /** Classes da data e da palavra. Sem ela, herda a cor do container (`currentColor`). */
  className?: string;
  /** Classes só da palavra relativa (ex.: a cor de um status quando o container não a tem). */
  wordClassName?: string;
  /** Texto quando não há data. Padrão "—". */
  fallback?: string;
  /** Formato fora da janela. Padrão `formatDayBR` ("dd/mm/aaaa"). */
  formatDateFn?: DateFormatFn;
  /** Dia de referência ("aaaa-mm-dd"); padrão: hoje em São Paulo. */
  today?: string;
}

/** Palavra relativa em negrito dentro de ±2 dias; senão a data. Nunca força cor. */
export function RelDay({
  iso,
  className,
  wordClassName,
  fallback = "—",
  formatDateFn = formatDayBR,
  today,
}: RelDayProps) {
  const day = dayIsoOf(iso);
  const word = day ? relativeDayWord(day, today ?? todaySaoPauloIso()) : null;
  if (word) return <strong className={cn("font-bold", className, wordClassName)}>{word}</strong>;
  const text = (day && formatDateFn(day)) ?? fallback;
  // Sem classes, texto puro: a data fica no mesmo nó de texto da frase em volta (busca e leitores de tela).
  return className ? <span className={className}>{text}</span> : <>{text}</>;
}

export interface RelPeriodProps {
  checkin: string | null | undefined;
  checkout: string | null | undefined;
  /** Classes de cada data. Sem ela, herda a cor do status do container. */
  className?: string;
  arrowClassName?: string;
  wordClassName?: string;
  fallback?: string;
  formatDateFn?: DateFormatFn;
  today?: string;
  /**
   * "flex" (padrão): datas e seta como irmãos, o espaçamento vem do `gap` do container (cards da operação).
   * "inline": com espaços no texto, para frases e linhas comuns.
   */
  layout?: "flex" | "inline";
}

/** "Hoje → 18/12/2026": cada data via `RelDay`; sem checkout, só a chegada. */
export function RelPeriod({
  checkin,
  checkout,
  arrowClassName,
  layout = "flex",
  ...rest
}: RelPeriodProps) {
  const sep: ReactNode = layout === "inline" ? " → " : "→";
  return (
    <>
      <RelDay iso={checkin} {...rest} />
      {checkout ? (
        <>
          <span
            aria-hidden={layout === "inline" ? undefined : true}
            className={arrowClassName || undefined}
          >
            {sep}
          </span>
          <RelDay iso={checkout} {...rest} />
        </>
      ) : null}
    </>
  );
}

export interface RelDayTimeProps {
  iso: string | null | undefined;
  /** Envolve tudo num `span` com estas classes (sem ela, herda o container). */
  className?: string;
  /** Classes só da palavra relativa. */
  wordClassName?: string;
  /** Formato fora da janela. Padrão `formatDayShortBR` ("dd/mm"). */
  formatDateFn?: DateFormatFn;
  fallback?: string;
  today?: string;
}

/** "Hoje · 14:30" / "18/12 · 11:00" com a palavra relativa em negrito. */
export function RelDayTime({
  iso,
  className,
  wordClassName,
  formatDateFn = formatDayShortBR,
  fallback = "—",
  today,
}: RelDayTimeProps) {
  const day = dayIsoOf(iso);
  if (!iso || !day)
    return className ? <span className={className}>{fallback}</span> : <>{fallback}</>;
  const word = relativeDayWord(day, today ?? todaySaoPauloIso());
  const hm = hourMinute(iso);
  const body = (
    <>
      {word ? (
        <strong className={cn("font-bold", wordClassName)}>{word}</strong>
      ) : (
        formatDateFn(day)
      )}
      {hm ? ` · ${hm}` : null}
    </>
  );
  return className ? <span className={className}>{body}</span> : body;
}
