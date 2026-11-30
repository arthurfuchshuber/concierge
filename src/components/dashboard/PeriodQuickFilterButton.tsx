import { useEffect, useState } from "react";
import type { DateRange } from "react-day-picker";
import { CalendarRange } from "lucide-react";
import { Popover, PopoverTrigger } from "@/components/ui/popover";
import {
  FILTER_PANEL_CLASS,
  FILTER_PANEL_OFFSET,
  FilterPeriodCalendar,
  FilterPeriodScreenHeader,
  FitPopoverContent,
} from "@/components/dashboard/filter-panel";
import { ACTION_BUTTON_TONE, ACTION_ICON_LABELED, ACTION_LABEL, ACTION_SEGMENT } from "@/components/dashboard/panel-chrome";
import { useRestorableState } from "@/lib/window-restore";

export type QuickPeriod = { start: string; end: string };

/** Hoje em America/Sao_Paulo (yyyy-mm-dd) — a mesma referência do resto do Dashboard. */
function todaySP(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}
const toDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const toISO = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/**
 * FILTRO RÁPIDO DE PERÍODO — o botão de calendário da barra de ferramentas.
 *
 * Faz UMA coisa: filtrar a página por um intervalo de datas. Abre direto o
 * calendário (sem menu aninhado), 1º clique = início, 2º clique = fim; com o
 * intervalo completo o filtro da página atualiza na hora e a janela fecha.
 * Montado só com as peças de `filter-panel.tsx` (tokens `--panel*`).
 */
export function PeriodQuickFilterButton({
  value,
  onChange,
  min,
  max,
  defaultChip,
  shortcut,
  presets,
}: {
  value: QuickPeriod | null;
  onChange: (next: QuickPeriod | null) => void;
  /** Limites do calendário (yyyy-mm-dd), quando a tela só tem dados num intervalo. */
  min?: string | null;
  max?: string | null;
  /** Atalho "padrão" (ex.: "Últimos 7 dias") que limpa o período. */
  defaultChip?: string;
  /** Botões rápidos próprios desta janela, ao lado do título (padrão "Ir para", 18/11/2026). */
  presets?: Array<"today" | "next7" | "month">;
  /**
   * ATALHO À ESQUERDA DO "PERÍODO" (09/11/2026, só no computador): o padrão da
   * página num clique — "Hoje" no Kanban, "7 Dias" em Serviços (hoje + 6 dias
   * anteriores), "Todo o período" nos Registros. Ligado (bolinha cheia) quando
   * nenhum período foi escolhido; clicar limpa o período e volta ao padrão.
   */
  shortcut?: { label: string; active: boolean; onSelect: () => void };
}) {
  const [open, setOpen] = useRestorableState("PeriodQuickFilterButton:PeriodQuickFilterButton:open", false, { perInstance: true });
  const [anchor, setAnchor] = useState<Date | null>(null);
  const [draft, setDraft] = useState<DateRange | undefined>(
    value ? { from: toDate(value.start), to: toDate(value.end) } : undefined,
  );
  // O mês abre SEMPRE no de hoje (regra de 23/09/2026).
  const [month, setMonth] = useState<Date>(() => toDate(todaySP()));
  useEffect(() => {
    setDraft(value ? { from: toDate(value.start), to: toDate(value.end) } : undefined);
  }, [value]);

  const clear = () => {
    setDraft(undefined);
    onChange(null);
  };

  // Mesmas props para os atalhos (no cabeçalho, ao lado do título) e para o calendário.
  const calendarProps = {
    defaultChip: defaultChip
      ? { label: defaultChip, active: !draft?.from && !value, onSelect: () => { clear(); setOpen(false); } }
      : undefined,
    presets,
    value: draft,
    month,
    onMonthChange: setMonth,
    today: toDate(todaySP()),
    min: min ? toDate(min) : undefined,
    max: max ? toDate(max) : undefined,
    onChange: (next: DateRange | undefined, clicked?: Date) => {
      // Atalhos (sem dia clicado) aplicam direto.
      if (!clicked) {
        setAnchor(null);
        setDraft(next);
        if (next?.from && next?.to) {
          onChange({ start: toISO(next.from), end: toISO(next.to) });
          setOpen(false);
        }
        return;
      }
      // 1º clique = início (janela continua aberta); 2º clique = fim.
      if (!anchor) {
        setAnchor(clicked);
        setDraft({ from: clicked, to: undefined });
        return;
      }
      const [a, b] = anchor <= clicked ? [anchor, clicked] : [clicked, anchor];
      setAnchor(null);
      setDraft({ from: a, to: b });
      onChange({ start: toISO(a), end: toISO(b) });
      setOpen(false);
    },
  };

  return (
    <>
    {shortcut ? (
      <button
        type="button"
        data-action-wide
        onClick={shortcut.onSelect}
        title={`Voltar ao padrão: ${shortcut.label}`}
        aria-label={`Período padrão: ${shortcut.label}`}
        aria-pressed={shortcut.active}
        className={`${ACTION_SEGMENT} ${ACTION_BUTTON_TONE} max-lg:hidden lg:w-auto lg:gap-1.5 lg:px-3`}
      >
        <span className={ACTION_LABEL}>{shortcut.label}</span>
      </button>
    ) : null}
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setMonth(toDate(todaySP()));
        setAnchor(null);
        setOpen(next);
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          title={value ? `Período ${ddmm(value.start)} a ${ddmm(value.end)}` : "Filtrar por período"}
          aria-label={value ? `Período ${ddmm(value.start)} a ${ddmm(value.end)}` : "Filtrar por período"}
          data-action-wide
          className={`${ACTION_SEGMENT} ${ACTION_BUTTON_TONE} max-lg:min-w-12 lg:w-auto lg:gap-1.5 lg:px-3`}
        >
          <CalendarRange className={ACTION_ICON_LABELED} />
          {/* "Período" por extenso, só no computador (09/11/2026). */}
          <span className={`hidden lg:inline ${ACTION_LABEL}`}>Período</span>
          {value ? (
            <>
              <span className="lg:hidden">{`${ddmm(value.start)} a ${ddmm(value.end)}`}</span>
              <span className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-accent max-lg:hidden" />
            </>
          ) : null}
        </button>
      </PopoverTrigger>
      <FitPopoverContent
        align="end"
        sideOffset={FILTER_PANEL_OFFSET}
        className={FILTER_PANEL_CLASS}
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <FilterPeriodScreenHeader title="Período" {...calendarProps} />
        <FilterPeriodCalendar {...calendarProps} />
      </FitPopoverContent>
    </Popover>
    </>
  );
}
