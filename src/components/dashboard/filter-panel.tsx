/**
 * PADRÃO DOS QUADRANTES DE "FILTROS" (mockup aprovado, 23/09/2026 — canvas
 * "ConciergeIA — Mockup Filtros/Tooltips", 10 quadros).
 *
 * Pedido explícito: "precisamos começar com o layout de todas as janelas/
 * quadrantes dentro dos botões de filtros" + "a janela/quadrante NUNCA pode
 * ficar 'colada' à lateral" + (depois da 1ª implementação) "não foram
 * implementados fielmente... implemente os mockups em TODAS as telas".
 *
 * Por isso TODAS as telas de dentro dos dois botões de Filtros do dashboard
 * (`CalendarFiltersButton` — Kanban / Limpeza / calendário de ocupação — e
 * `RecordsFiltersButton` — Registros) são montadas SÓ com as peças deste
 * arquivo. Nada de `CommandItem`/`Checkbox` do shadcn aqui dentro: os
 * estilos padrão deles (fundo rosa sólido no item "selecionado" pelo
 * teclado, caixinha branca, `[&_svg]:size-4` forçado) eram justamente o que
 * deixava o quadrante diferente do mockup.
 *
 * Medidas copiadas do mockup: painel de 280px com raio 16 e sombra
 * profunda; linhas com respiro de 14px nas laterais; selo de ícone de
 * 28px (24px nos cabeçalhos internos); valor ativo em chip rosa suave;
 * caixinha de 17px com raio 5; calendário com células de 34px, "hoje" com
 * anel fino e o intervalo em faixa rosa suave com as pontas em círculo.
 *
 * COR "GRAFITE QUENTE" (mockup "Quadrantes v2" aprovado, 23/09/2026 — pedido
 * explícito: "as janelas/quadrantes dos botões de filtros fiquem com a cor
 * principal diferente do tema abaixo... não muito agressivo, mas
 * diferente"; revisão no mesmo dia: a 1ª versão, "Ameixa Grafite", tinha
 * matiz roxo — virou grafite quente, sem roxo). O painel deixou de usar
 * `bg-card`/`border-border` (a cor neutra do resto do app) e passou a usar
 * os tokens `--panel*` só dele (`src/styles.css`, dentro de `.dark`) — nunca
 * os tokens globais, porque a ideia é exatamente destacar o quadrante do
 * fundo, não mudar o app inteiro.
 */
import {
  forwardRef,
  useCallback,
  useLayoutEffect,
  useMemo,
  useState,
  type ComponentPropsWithoutRef,
  type ElementRef,
  type ReactNode,
} from "react";
import type { LucideIcon } from "lucide-react";
import { Check, ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import { DayPicker, type DateRange, type DayButtonProps, type Matcher } from "react-day-picker";
import { addDays, addMonths, endOfMonth, format, isAfter, isBefore, isSameDay, startOfMonth } from "date-fns";
import { ptBR } from "date-fns/locale";

import { WINDOW_TITLE_CLASS } from "@/components/dashboard/window-header";
import { OVERLAY_COLLISION_PADDING } from "@/components/ui/overlay-collision";
import { PopoverClose, PopoverContent, useInsidePopover } from "@/components/ui/popover";
import { MonthYearPicker } from "@/components/ui/month-year-picker";
import { CORNER_CLOSE_CLASS } from "@/components/ui/corner-close";
import { SELECTED_ITEM_BG_CLASS, SelectionBar } from "@/components/ui/selection-bar";
import { useLongPress } from "@/hooks/useLongPress";
import { ScrollArea } from "@/components/dashboard/TrailParts";

/* ------------------------------------------------------------------------ */
/* Casca do painel                                                           */
/* ------------------------------------------------------------------------ */

/**
 * Classes do `PopoverContent` de qualquer botão de Filtros. `relative` +
 * `before:*` desenha o fio de luz de 1px no topo (mockup: 28px de recuo de
 * cada lado) sem precisar de mais um elemento em cada tela que usa o painel.
 *
 * ALTURA MÁXIMA (pedido explícito, 24/09/2026): ~75% da altura da TELA do
 * aparelho — não um teto fixo em rem — combinada com o espaço disponível que
 * o Radix calcula perto do gatilho (`min(90dvh, …)`). Antes era um teto fixo
 * de `36rem`, que já ficava perto de 75% num celular comum mas não
 * acompanhava telas maiores/menores. `sg-elegant-scroll` já dava a barra de
 * rolagem fina e visível pedida.
 *
 * SEM CALHA DE ROLAGEM (16/11/2026, mockup aprovado): `[scrollbar-gutter:auto]!` anula o `stable` do
 * `.sg-elegant-scroll` — a calha reservada deixava um vão vazio à direita das linhas; a informação e a cor da
 * seleção ocupam a largura toda da janela.
 */
export const FILTER_PANEL_CLASS =
  "sg-elegant-scroll [scrollbar-gutter:auto]! overscroll-contain relative before:pointer-events-none before:absolute before:inset-x-7 before:top-0 before:h-px before:content-[''] before:bg-[image:var(--panel-hair)] w-[280px] max-w-[calc(100vw-32px)] max-h-[min(90dvh,var(--radix-popover-content-available-height))] overflow-y-auto overflow-x-hidden rounded-[var(--win-radius)] border border-[var(--panel-border)] bg-[var(--panel)] p-0 text-foreground shadow-[0_24px_60px_rgba(0,0,0,0.6),0_2px_8px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.05)]";

/**
 * Mesma casca, um tom mais claro (`--panel-2`) — para um quadrante que flutua
 * SOBRE outro (ex.: o popover de Previsão, que abre por cima do diálogo "Em
 * Estadia"). Mockup "Quadrantes v2" aprovado, 23/09/2026: o painel de baixo
 * usa `--panel`, o de cima `--panel-2`, para os dois se distinguirem um do
 * outro em vez de se fundirem numa mancha só.
 */
export const FILTER_PANEL_CLASS_ELEVATED = FILTER_PANEL_CLASS.replace("bg-[var(--panel)]", "bg-[var(--panel-2)]");

/**
 * JANELA QUE APARECE POR COMPLETO (pedido explícito, 16/10/2026, com print: o
 * calendário de Período abria cortado, com barra de rolagem interna e sem os
 * chips Início → Fim). Vale para TODA janela de filtro que tem calendário.
 *
 * Como funciona: ao abrir (e a cada mudança de altura do conteúdo), mede a
 * altura REAL do painel e o espaço ao redor do botão. Escolhe, nesta ordem:
 * embaixo → em cima → ao lado esquerdo → ao lado direito. Nas laterais o painel
 * desliza na vertical para ficar inteiro na tela. Sem o teto de 75% da altura
 * (só o espaço realmente disponível limita) e, no computador (≥1024px, sem
 * barra inferior fixa), com 16px de folga em cima e embaixo em vez das faixas
 * do celular.
 */
function fitPadding() {
  if (typeof window !== "undefined" && window.innerWidth >= 1024) {
    return { top: 16, right: 16, bottom: 16, left: 16 } as const;
  }
  return FILTER_PANEL_COLLISION;
}

export const FitPopoverContent = forwardRef<
  ElementRef<typeof PopoverContent>,
  ComponentPropsWithoutRef<typeof PopoverContent>
>(function FitPopoverContent(
  { className, align = "end", sideOffset = FILTER_PANEL_OFFSET, side: _side, collisionPadding: _cp, ...props },
  ref,
) {
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  const [placed, setPlaced] = useState<"bottom" | "top" | "left" | "right">("bottom");
  // Deslocamento extra (negativo) quando NEM embaixo NEM em cima cabe o painel
  // inteiro (celular, botão no meio da página): o painel sobe sobre o botão até
  // caber por completo entre o cabeçalho e a barra inferior — sem clamp, sem
  // rolagem interna, sem chips Início/Fim cortados.
  const [shift, setShift] = useState(0);
  const setRefs = useCallback(
    (el: HTMLDivElement | null) => {
      setNode(el);
      if (typeof ref === "function") ref(el);
      else if (ref) (ref as { current: HTMLDivElement | null }).current = el;
    },
    [ref],
  );
  const measure = useCallback(() => {
    if (!node) return;
    const trigger = node.id ? document.querySelector<HTMLElement>(`[aria-controls="${node.id}"]`) : null;
    if (!trigger) return;
    const r = trigger.getBoundingClientRect();
    const pad = fitPadding();
    const need = node.scrollHeight + 2;
    const width = node.offsetWidth;
    const offset = typeof sideOffset === "number" ? sideOffset : FILTER_PANEL_OFFSET;
    const below = window.innerHeight - r.bottom - offset - pad.bottom;
    const above = r.top - offset - pad.top;
    const roomLeft = r.left - offset - pad.left;
    const roomRight = window.innerWidth - r.right - offset - pad.right;
    const next: "bottom" | "top" | "left" | "right" =
      below >= need
        ? "bottom"
        : above >= need
          ? "top"
          : roomLeft >= width
            ? "left"
            : roomRight >= width
              ? "right"
              : below >= above
                ? "bottom"
                : "top";
    const fits = below >= need || above >= need || roomLeft >= width || roomRight >= width;
    let nextShift = 0;
    if (!fits) {
      // Topo desejado do painel: o mais perto possível do botão, mas inteiro
      // dentro da faixa segura (cabeçalho em cima, barra inferior embaixo).
      const maxTop = window.innerHeight - pad.bottom - need;
      const top = Math.max(pad.top, Math.min(r.bottom + offset, maxTop));
      nextShift = top - (r.bottom + offset);
    }
    setPlaced((prev) => (prev === (fits ? next : "bottom") ? prev : fits ? next : "bottom"));
    setShift((prev) => (Math.abs(prev - nextShift) < 1 ? prev : nextShift));
  }, [node, sideOffset]);
  useLayoutEffect(() => {
    if (!node) return;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(node);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [node, measure]);
  const lateral = placed === "left" || placed === "right";
  return (
    <PopoverContent
      {...props}
      ref={setRefs}
      side={placed}
      align={lateral ? "start" : align}
      sideOffset={(typeof sideOffset === "number" ? sideOffset : FILTER_PANEL_OFFSET) + shift}
      collisionPadding={fitPadding()}
      className={`${className ?? ""} !max-h-[90dvh]`}
    />
  );
});

/**
 * Nunca colado na lateral: 16px de folga dos dois lados, mantendo as faixas
 * de cima/baixo do padrão global (cabeçalho fixo e barra inferior). Antes
 * passávamos só `16` — um número único, que APAGAVA essas faixas de
 * cima/baixo do padrão.
 */
export const FILTER_PANEL_COLLISION = { ...OVERLAY_COLLISION_PADDING, left: 16, right: 16 } as const;

/** Distância entre o botão e o painel (mockup). */
export const FILTER_PANEL_OFFSET = 8;

const ROW_DIVIDER = "border-b border-[var(--panel-div)]";
const ROW_HOVER = "transition-colors hover:bg-foreground/[0.03]";

/* ------------------------------------------------------------------------ */
/* Peças pequenas                                                            */
/* ------------------------------------------------------------------------ */

export function FilterIconBadge({ icon: Icon, size = "md" }: { icon: LucideIcon; size?: "sm" | "md" }) {
  const box = size === "sm" ? "size-6 rounded-[7px]" : "size-7 rounded-[9px]";
  return (
    <span className={`grid ${box} shrink-0 place-items-center bg-foreground/[0.06] text-foreground`}>
      <Icon className="size-[15px]" strokeWidth={2} />
    </span>
  );
}

export function FilterCountBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="shrink-0 rounded-full bg-accent/[0.14] px-2 py-[3px] text-[10.5px] font-bold leading-none tabular-nums text-accent">
      {count}
    </span>
  );
}

function CheckBox({ checked }: { checked: boolean }) {
  return (
    <span
      className={`grid size-[17px] shrink-0 place-items-center rounded-[5px] border-[1.5px] ${
        checked ? "border-accent bg-accent" : "border-foreground/25"
      }`}
    >
      {checked && <Check className="size-3 text-accent-foreground" strokeWidth={3} />}
    </span>
  );
}

/* ------------------------------------------------------------------------ */
/* Menu raiz                                                                 */
/* ------------------------------------------------------------------------ */

/** Topo do menu raiz: só o "Limpar", à direita. */
export function FilterRootHeader({ canClear, onClear }: { canClear: boolean; onClear: () => void }) {
  /* JANELA PADRÃO (mockup "Imóveis · Filtros", 02/12/2026): sem título — o botão já diz que é filtro; fica só
     o "Limpar" 12 px à direita, a 16 px da borda (regra: menus intuitivos sem etiqueta de título, 24/11/2026). */
  return (
    <div className={`flex items-center justify-end gap-2.5 px-4 py-3 ${ROW_DIVIDER}`}>
      <button
        type="button"
        disabled={!canClear}
        onClick={onClear}
        className="shrink-0 text-xs font-medium text-foreground/60 transition-colors hover:text-foreground disabled:pointer-events-none disabled:text-foreground/30"
      >
        Limpar
      </button>
    </div>
  );
}

/** Linha do menu raiz: selo do ícone, rótulo, valor (chip rosa se ativo) e seta. */
export function FilterMenuRow({
  icon,
  label,
  value,
  active,
  onClick,
  last,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  active?: boolean;
  onClick: () => void;
  last?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center gap-2.5 px-4 py-[11px] text-left ${ROW_HOVER} ${last ? "" : ROW_DIVIDER}`}
    >
      <FilterIconBadge icon={icon} />
      {/* O rótulo nunca é cortado; quem cede espaço é o valor. */}
      <span className="shrink-0 text-[13px] font-semibold text-foreground">{label}</span>
      <span className="flex min-w-0 flex-1 justify-end">
        {active ? (
          <span className="min-w-0 truncate rounded-full bg-accent/[0.14] px-[9px] py-[3px] text-[11px] font-bold text-accent">
            {value}
          </span>
        ) : (
          <span className="min-w-0 truncate text-xs text-muted-foreground">{value}</span>
        )}
      </span>
    </button>
  );
}

/** Ação simples do menu raiz (Salvar/Copiar imagem). */
export function FilterActionRow({
  icon: Icon,
  label,
  onClick,
  disabled,
  last,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  last?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`flex w-full items-center gap-2.5 px-3.5 py-[11px] text-left disabled:opacity-50 ${ROW_HOVER} ${last ? "" : ROW_DIVIDER}`}
    >
      <Icon className="size-3.5 shrink-0 text-foreground/55" strokeWidth={2} />
      <span className="text-[12.5px] font-semibold text-foreground">{label}</span>
    </button>
  );
}

/** Liga/desliga com caixinha no pé do menu raiz ("Só os em aberto"). */
export function FilterToggleRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`flex w-full items-center gap-2.5 px-3.5 py-[11px] text-left ${ROW_HOVER}`}
    >
      <CheckBox checked={checked} />
      <span className="text-[12.5px] font-semibold text-foreground">{label}</span>
    </button>
  );
}

/** Divisor entre o bloco de filtros e o bloco de ações do menu raiz. */
export function FilterSection({ children }: { children: ReactNode }) {
  return <div className="border-t border-[var(--panel-div)]">{children}</div>;
}

/* ------------------------------------------------------------------------ */
/* Telas internas                                                            */
/* ------------------------------------------------------------------------ */

/**
 * Cabeçalho de tela interna: título em Manrope e, DENTRO de um popover, o X de canto (`CORNER_CLOSE_CLASS`) —
 * "sempre o botão pertinente à janela": estas telas abrem direto da página e só dá para fechar, então é o X
 * (decisão de 16/11/2026). `shortcuts` são os atalhos (ex.: Hoje / Este mês) logo à direita do título, no
 * tamanho normal. Sem "Limpar" aqui: quem limpa a seleção é o ✕ da `SelectionBar`.
 */
export function FilterScreenHeader({
  title,
  right,
  shortcuts,
}: {
  /** Mantidos só por compatibilidade com quem chama: o cabeçalho não mostra mais seta nem ícone (23/10/2026). */
  icon?: LucideIcon;
  title: string;
  onBack?: () => void;
  right?: ReactNode;
  /** Atalhos ao lado do título (pílulas de 11px). */
  shortcuts?: ReactNode;
}) {
  const closable = useInsidePopover();
  return (
    /* Cabeçalho PADRÃO das janelas (Regra 5, 14/11/2026): faixa de 48px, título Manrope 14px negrito,
       margem esquerda de 16px e filete embaixo — igual ao "+ registro". */
    <div
      className={`flex min-h-12 shrink-0 items-center gap-1.5 border-b border-[var(--panel-div)] py-1.5 pl-4 ${closable ? "pr-9" : "pr-4"}`}
    >
      <span className={`min-w-0 ${shortcuts ? "flex-none" : "flex-1"} ${WINDOW_TITLE_CLASS}`}>{title}</span>
      {shortcuts ? <span className="flex min-w-0 items-center gap-1">{shortcuts}</span> : null}
      {right ? <span className="flex shrink-0 items-center self-center leading-none">{right}</span> : null}
      {closable ? (
        <PopoverClose className={CORNER_CLOSE_CLASS}>
          <X className="size-[13px]" strokeWidth={1.8} />
          <span className="sr-only">Fechar</span>
        </PopoverClose>
      ) : null}
    </div>
  );
}

/** "Limpar" à direita de um cabeçalho interno. */
export function FilterHeaderClear({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="text-xs font-medium text-foreground/60 transition-colors hover:text-foreground disabled:pointer-events-none disabled:text-foreground/30"
    >
      Limpar
    </button>
  );
}

/** Opção de escolha ÚNICA (Categoria, Agrupar, Período em lista): check rosa + bolinha opcional. */
export function FilterOptionRow({
  label,
  selected,
  dotClassName,
  onClick,
  last,
}: {
  label: string;
  selected: boolean;
  /** Classe de cor da bolinha (ex.: `bg-[#c98c8c]`), igual à dos cards. */
  dotClassName?: string;
  onClick: () => void;
  last?: boolean;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      className={`flex w-full items-center gap-[9px] px-4 py-2.5 text-left ${ROW_HOVER} ${last ? "" : ROW_DIVIDER}`}
    >
      <Check
        className={`size-3.5 shrink-0 text-accent ${selected ? "opacity-100" : "opacity-0"}`}
        strokeWidth={3}
      />
      {dotClassName ? <span className={`size-[7px] shrink-0 rounded-full ${dotClassName}`} /> : null}
      <span
        className={`min-w-0 truncate text-[12.5px] ${
          selected ? "font-bold text-foreground" : "font-medium text-foreground/80"
        }`}
      >
        {label}
      </span>
    </button>
  );
}

export type FilterMultiOption = {
  value: string;
  label: string;
  sublabel?: string | null;
  /** Rótulo em itálico (ex.: "Sem prestador informado" — mockup aprovado,
   * 23/09/2026) — sinaliza uma opção "vazio", não um valor de verdade. */
  italic?: boolean;
};

function normalize(s: string) {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

/** Altura da lista de escolha múltipla: 5 linhas de 51px (nome + subtítulo); passou disso, rola. */
const MULTI_LIST_MAX = "max-h-[255px] sm:max-h-[255px]";

/** Linha da lista múltipla: toque longo entra na seleção múltipla; a linha marcada ganha o tom neutro. */
function FilterPickRow({
  option,
  checked,
  last,
  onTap,
  onHold,
}: {
  option: FilterMultiOption;
  checked: boolean;
  last: boolean;
  onTap: () => void;
  onHold: () => void;
}) {
  const press = useLongPress(onHold);
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      {...press.handlers}
      onClick={() => {
        if (press.consumeClick()) return;
        onTap();
      }}
      className={`flex w-full select-none flex-col gap-px px-4 py-2.5 text-left transition-colors ${
        checked ? SELECTED_ITEM_BG_CLASS : "hover:bg-foreground/[0.03]"
      } ${last ? "" : ROW_DIVIDER}`}
    >
      <span
        className={`truncate text-[12.5px] font-semibold leading-[1.3] text-foreground ${option.italic ? "italic text-foreground/70" : ""}`}
      >
        {option.label}
      </span>
      {option.sublabel ? (
        <span className="truncate text-[10.5px] leading-[1.3] text-muted-foreground">{option.sublabel}</span>
      ) : null}
    </button>
  );
}

/**
 * Lista de escolha MÚLTIPLA com busca (Cidade, Proprietário, Imóvel) — o MESMO padrão do "Novo registro"
 * (mockups aprovados, 16/11/2026):
 *  - busca reta (sem preenchimento, só ícone, texto e filete), alinhada à esquerda do título;
 *  - `SelectionBar` abaixo: "Selecionar Todos" à esquerda, "N Selecionados ✕" à direita;
 *  - SEM caixinha: toque escolhe um item; SEGURAR o primeiro habilita a seleção múltipla e aí é só tocar nos
 *    demais; a linha marcada ganha o tom neutro (`SELECTED_ITEM_BG_CLASS`);
 *  - linhas na LARGURA TOTAL da janela (sem calha); passou de 5 linhas, rola com a barra fina por cima.
 */
export function FilterMultiSelect({
  options,
  selected,
  onChange,
  searchPlaceholder,
  emptyLabel = "Nenhum resultado.",
}: {
  options: ReadonlyArray<FilterMultiOption>;
  selected: string[];
  onChange: (next: string[]) => void;
  searchPlaceholder: string;
  emptyLabel?: string;
}) {
  const [query, setQuery] = useState("");
  // Seleção múltipla ligada: ao segurar um item, ao "Selecionar Todos" ou quando já abre com mais de um marcado.
  const [multi, setMulti] = useState(selected.length > 1);
  const visible = useMemo(() => {
    const q = normalize(query.trim());
    if (!q) return options;
    return options.filter((o) => normalize(`${o.label} ${o.sublabel ?? ""}`).includes(q));
  }, [options, query]);
  const allOn = options.length > 0 && selected.length === options.length;

  function tap(value: string) {
    if (multi) {
      onChange(selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value]);
      return;
    }
    onChange(selected.length === 1 && selected[0] === value ? [] : [value]);
  }
  function hold(value: string) {
    setMulti(true);
    if (!selected.includes(value)) onChange([...selected, value]);
  }

  return (
    <>
      <label className="mx-4 mb-1.5 mt-2 flex h-8 min-w-0 items-center gap-2 border-b border-[var(--panel-div)]">
        <Search className="size-3.5 shrink-0 text-foreground/40" strokeWidth={2} />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={searchPlaceholder}
          aria-label={searchPlaceholder || "Buscar"}
          className="min-w-0 flex-1 bg-transparent text-xs text-foreground outline-none placeholder:text-foreground/40"
        />
      </label>
      <SelectionBar
        className="px-4 py-2"
        count={selected.length}
        allSelected={allOn}
        onClear={() => {
          onChange([]);
          setMulti(false);
        }}
        onToggleAll={() => {
          onChange(allOn ? [] : options.map((o) => o.value));
          setMulti(!allOn);
        }}
      />
      <div className="border-t border-[var(--panel-div)]">
        <ScrollArea overlay listClassName={MULTI_LIST_MAX}>
          {visible.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-muted-foreground">{emptyLabel}</div>
          ) : (
            visible.map((o, i) => (
              <FilterPickRow
                key={o.value}
                option={o}
                checked={selected.includes(o.value)}
                last={i === visible.length - 1}
                onTap={() => tap(o.value)}
                onHold={() => hold(o.value)}
              />
            ))
          )}
        </ScrollArea>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------------ */
/* Período com calendário                                                    */
/* ------------------------------------------------------------------------ */

function RangeDayButton({ day, modifiers, className: _c, children, ...props }: DayButtonProps) {
  const start = !!modifiers.range_start;
  const end = !!modifiers.range_end;
  const middle = !!modifiers.range_middle;
  const endpoint = start || end;
  const muted = modifiers.outside || modifiers.disabled;

  // Faixa rosa suave atrás do intervalo; nas pontas, só a metade de dentro.
  const band =
    middle ? "inset-x-0" : start && !end ? "left-1/2 right-0" : end && !start ? "left-0 right-1/2" : null;

  const circle = endpoint
    ? "bg-accent text-accent-foreground"
    : modifiers.today
      ? "border-[1.5px] border-accent text-foreground"
      : muted
        ? "text-foreground/20"
        : "text-foreground group-hover/day:bg-foreground/[0.06]";

  // "Dia vigente" (hoje) ganha um efeito de espelho ESTÁTICO — sem sweep,
  // sem transição, só o brilho de vidro parado (pedido explícito,
  // 23/09/2026: "espelho sem movimento"). Só no anel de "hoje" puro; quando
  // o dia de hoje também é ponta do intervalo (início/fim selecionado), a
  // cor sólida do chip já basta e o vidro por cima ficaria estranho.
  const showTodayMirror = modifiers.today && !endpoint;

  return (
    <button
      type="button"
      {...props}
      className="group/day relative grid h-[34px] w-full place-items-center text-[12.5px] font-semibold outline-none disabled:cursor-default focus-visible:[&>span:last-child]:ring-2 focus-visible:[&>span:last-child]:ring-accent/50"
    >
      {band && !modifiers.outside ? (
        <span aria-hidden className={`absolute inset-y-0.5 ${band} bg-accent/[0.14]`} />
      ) : null}
      <span className={`relative grid size-[30px] place-items-center rounded-full transition-colors ${circle}`}>
        {showTodayMirror ? (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 rounded-full bg-gradient-to-b from-white/20 via-white/[0.04] to-transparent"
          />
        ) : null}
        <span className="relative">{children}</span>
      </span>
    </button>
  );
}

function clampRange(from: Date, to: Date, min?: Date, max?: Date): DateRange | undefined {
  let a = from;
  let b = to;
  if (min && isBefore(a, min)) a = min;
  if (max && isAfter(b, max)) b = max;
  if (isAfter(a, b)) return undefined;
  return { from: a, to: b };
}

type PeriodShortcutProps = {
  /** Atalho "padrão" (ex.: "Últimos 7 dias") que limpa o período; vem primeiro e marcado quando não há período. */
  defaultChip?: { label: string; active: boolean; onSelect: () => void };
  value: DateRange | undefined;
  /** Recebe cada clique (com o dia clicado); atalhos vêm sem dia. O pai decide quando propagar. */
  onChange: (next: DateRange | undefined, clicked?: Date) => void;
  onMonthChange: (next: Date) => void;
  today: Date;
  /** Limites opcionais (ex.: só dias com demanda real, na aba Limpeza). */
  min?: Date;
  max?: Date;
  /**
   * Botões rápidos PRÓPRIOS da janela (padrão "Ir para", 18/11/2026): cada janela de calendário leva só os
   * seus. Ex.: Financeiro = "Próximos 7 dias" e "Este mês". Sem a prop vale o conjunto de sempre.
   */
  presets?: Array<"today" | "next7" | "month">;
};

const sameRange = (a?: DateRange, b?: DateRange) =>
  !!a?.from && !!a?.to && !!b?.from && !!b?.to && isSameDay(a.from, b.from) && isSameDay(a.to, b.to);

/**
 * Atalhos do Período: "Hoje" e "Este mês" (16/11/2026: o "7 dias" saiu do filtro de período; só a página que
 * tem atalho padrão mantém "Próximos 7 dias"). No mockup aprovado ficam NO CABEÇALHO, logo à direita do título
 * (`FilterScreenHeader shortcuts`), no tamanho normal e sem quebra de linha.
 */
export function FilterPeriodShortcuts({
  defaultChip,
  value,
  onChange,
  onMonthChange,
  today,
  min,
  max,
  presets,
}: PeriodShortcutProps) {
  const monthChip = !!defaultChip && /m[eê]s/i.test(defaultChip.label);
  const byKey = {
    today: { key: "today", label: "Hoje", range: clampRange(today, today, min, max) },
    next7: { key: "7d", label: "Próximos 7 dias", range: clampRange(today, addDays(today, 6), min, max) },
    month: { key: "month", label: "Este mês", range: clampRange(startOfMonth(today), endOfMonth(today), min, max) },
  };
  const quick: Array<{ key: string; label: string; range: DateRange | undefined }> = presets
    ? presets.map((k) => byKey[k])
    : [
    { key: "today", label: "Hoje", range: clampRange(today, today, min, max) },
    ...(defaultChip
      ? [{ key: "7d", label: "Próximos 7 dias", range: clampRange(today, addDays(today, 6), min, max) }]
      : []),
    // Sem duplicar: quando o atalho padrão já é o mês atual, "Este mês" some.
    ...(monthChip ? [] : [{ key: "month", label: "Este mês", range: clampRange(startOfMonth(today), endOfMonth(today), min, max) }]),
      ];
  return (
    <>
      {defaultChip ? (
        <button
          type="button"
          onClick={defaultChip.onSelect}
          className={`whitespace-nowrap rounded-full px-2 py-[5px] text-[11px] font-semibold transition-colors ${
            defaultChip.active
              ? "bg-accent/[0.14] text-accent"
              : "bg-foreground/[0.06] text-muted-foreground hover:text-foreground"
          }`}
        >
          {defaultChip.label}
        </button>
      ) : null}
      {quick.map((q) => {
        const active = sameRange(q.range, value);
        return (
          <button
            key={q.key}
            type="button"
            disabled={!q.range}
            onClick={() => {
              if (!q.range?.from) return;
              onMonthChange(startOfMonth(q.range.from));
              onChange(q.range);
            }}
            className={`whitespace-nowrap rounded-full px-2 py-[5px] text-[11px] font-semibold transition-colors disabled:opacity-40 ${
              active
                ? "bg-accent/[0.14] text-accent"
                : "bg-foreground/[0.06] text-muted-foreground hover:text-foreground"
            }`}
          >
            {q.label}
          </button>
        );
      })}
    </>
  );
}

/**
 * Cabeçalho da tela de Período: título + atalhos NA MESMA LINHA (mockup aprovado, 16/11/2026) e o X de canto.
 * Quando a página tem atalho padrão (`defaultChip`, ex.: "Últimos 7 dias") há pílulas demais para uma linha só
 * de 280px: nesse caso os atalhos descem para uma linha própria logo abaixo do cabeçalho.
 */
export function FilterPeriodScreenHeader({
  title = "Período",
  icon,
  onBack,
  ...props
}: PeriodShortcutProps & { title?: string; icon?: LucideIcon; onBack?: () => void }) {
  const ownRow = !!props.defaultChip;
  return (
    <>
      <FilterScreenHeader
        icon={icon}
        title={title}
        onBack={onBack}
        shortcuts={ownRow ? undefined : <FilterPeriodShortcuts {...props} />}
      />
      {ownRow ? (
        <div className="flex flex-wrap gap-1.5 px-4 pt-2.5">
          <FilterPeriodShortcuts {...props} />
        </div>
      ) : null}
    </>
  );
}

/**
 * Corpo da tela "Período" com calendário: o mês com setas próprias e os chips Início → Fim. Os atalhos
 * (`FilterPeriodShortcuts`) moram no cabeçalho, ao lado do título. `month`/`onMonthChange` são controlados pelo
 * pai (o mês SEMPRE abre no de hoje — pedido explícito de 23/09/2026).
 */
export function FilterPeriodCalendar({
  value,
  onChange,
  month,
  onMonthChange,
  today,
  min,
  max,
}: Omit<PeriodShortcutProps, "defaultChip"> & {
  month: Date;
  /** Mantido só por compatibilidade: o atalho padrão agora é passado a `FilterPeriodShortcuts`. */
  defaultChip?: PeriodShortcutProps["defaultChip"];
}) {
  const disabled: Matcher[] = [];
  if (min) disabled.push({ before: min });
  if (max) disabled.push({ after: max });

  const canPrev = !min || isAfter(startOfMonth(month), startOfMonth(min));
  const canNext = !max || isBefore(startOfMonth(month), startOfMonth(max));

  const chip = (label: string, date?: Date) => (
    <div
      className={`flex min-w-0 flex-1 flex-col gap-px rounded-[10px] px-2.5 py-2 ${
        date ? "bg-accent/[0.14]" : "bg-foreground/[0.06]"
      }`}
    >
      <span
        className={`text-[9.5px] font-bold uppercase tracking-[0.04em] ${date ? "text-accent" : "text-muted-foreground"}`}
      >
        {label}
      </span>
      <span className="text-[13px] font-bold text-foreground">{date ? format(date, "dd/MM") : "—"}</span>
    </div>
  );

  return (
    <>
      <div className="px-4 pb-1 pt-2.5">
        <div className="flex items-center justify-between px-0.5 pb-2 pt-0.5">
          <button
            type="button"
            aria-label="Mês anterior"
            disabled={!canPrev}
            onClick={() => onMonthChange(addMonths(month, -1))}
            className="grid size-6 place-items-center rounded-[7px] text-foreground/55 transition-colors hover:bg-foreground/[0.06] hover:text-foreground disabled:opacity-30"
          >
            <ChevronLeft className="size-3.5" strokeWidth={2.5} />
          </button>
          <MonthYearPicker
            month={month}
            onMonthChange={onMonthChange}
            min={min}
            max={max}
            className="h-6 gap-0.5 px-1.5 font-display text-[12.5px] font-bold capitalize text-foreground"
          />
          <button
            type="button"
            aria-label="Próximo mês"
            disabled={!canNext}
            onClick={() => onMonthChange(addMonths(month, 1))}
            className="grid size-6 place-items-center rounded-[7px] text-foreground/55 transition-colors hover:bg-foreground/[0.06] hover:text-foreground disabled:opacity-30"
          >
            <ChevronRight className="size-3.5" strokeWidth={2.5} />
          </button>
        </div>
        <DayPicker
          fixedWeeks
          mode="range"
          locale={ptBR}
          showOutsideDays
          hideNavigation
          month={month}
          onMonthChange={onMonthChange}
          selected={value}
          onSelect={(next, clicked) => onChange(next, clicked)}
          disabled={disabled.length ? disabled : undefined}
          today={today}
          formatters={{
            formatWeekdayName: (d) => format(d, "cccccc", { locale: ptBR }).replace(".", ""),
          }}
          classNames={{
            root: "w-full",
            months: "w-full",
            month: "w-full",
            month_caption: "hidden",
            month_grid: "w-full table-fixed border-collapse",
            weekdays: "",
            weekday: "pb-1 text-center text-[10.5px] font-bold uppercase text-muted-foreground",
            weeks: "",
            week: "",
            day: "p-0 py-0.5 text-center",
          }}
          components={{ DayButton: RangeDayButton }}
        />
      </div>

      <div className="flex items-center gap-2 px-3.5 pb-3.5 pt-2.5">
        {chip("Início", value?.from)}
        <span className="text-[13px] text-muted-foreground">→</span>
        {chip("Fim", value?.to)}
      </div>
    </>
  );
}

/** Data por extenso, com a inicial maiúscula: "Quarta-feira, 18 de novembro de 2026". */
export function longDatePt(d: Date): string {
  const t = format(d, "EEEE, d 'de' MMMM 'de' yyyy", { locale: ptBR });
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/* ------------------------------------------------------------------------ */
/* Data única com calendário (Previsão)                                      */
/* ------------------------------------------------------------------------ */

/**
 * Dia de um calendário de DATA ÚNICA — mesma linguagem do `RangeDayButton`
 * (bolinha cheia rosa no escolhido, anel fino + espelho parado em "hoje"),
 * só que sem a faixa entre dois dias. Mockup "Previsão — calendário e
 * horário" aprovado em 24/09/2026.
 */
function SingleDayButton({
  day: _day,
  modifiers,
  className: _c,
  children,
  ...props
}: DayButtonProps) {
  const selected = !!modifiers.selected;
  const muted = modifiers.outside || modifiers.disabled;
  const circle = selected
    ? "bg-accent text-accent-foreground font-bold"
    : modifiers.today
      ? "border-[1.5px] border-accent text-foreground"
      : muted
        ? "text-foreground/20"
        : "text-foreground group-hover/day:bg-foreground/[0.06]";
  const showTodayMirror = modifiers.today && !selected;
  return (
    <button
      type="button"
      {...props}
      className="group/day relative grid h-[34px] w-full place-items-center text-[12.5px] font-semibold outline-none disabled:cursor-default focus-visible:[&>span:last-child]:ring-2 focus-visible:[&>span:last-child]:ring-accent/50"
    >
      <span
        className={`relative grid size-[30px] place-items-center rounded-full transition-colors ${circle}`}
      >
        {showTodayMirror ? (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 rounded-full bg-gradient-to-b from-white/20 via-white/[0.04] to-transparent"
          />
        ) : null}
        <span className="relative">{children}</span>
      </span>
    </button>
  );
}

/**
 * Calendário de UMA data (Previsão de chegada/saída) no mesmo desenho do
 * "Período" dos Filtros: atalhos em pílula (Hoje / Amanhã / Depois de
 * amanhã), mês com setas próprias em Sora, e o dia escolhido em círculo
 * cheio. Os atalhos e os dias fora de `min`/`max` ficam desligados.
 * O mês é interno: abre no mês do dia escolhido (ou de `min`, ou de hoje) —
 * quem quiser reabrir do zero troca a `key`.
 */
export function FilterDateCalendar({
  value,
  onChange,
  today,
  min,
  max,
  quickNoWrap,
  hideQuick,
  longDateLabel,
  isDisabled,
}: {
  value: Date | undefined;
  onChange: (next: Date) => void;
  today: Date;
  min?: Date;
  max?: Date;
  /**
   * Atalhos SEMPRE numa linha só (pedido explícito, 02/10/2026, print do
   * quadrante "Nova limpeza": "seguir a mesma linha desta regra" — a das
   * reticências). Onde o calendário fica mais estreito que o painel de
   * Filtros, "Depois de amanhã" descia para uma segunda linha; com isto os
   * dois primeiros mantêm a largura e o último corta com reticências.
   * Desligado por padrão: nos quadrantes de largura cheia nada muda.
   */
  quickNoWrap?: boolean;
  /** Sem a fileira de atalhos (Hoje / Amanhã / Depois de amanhã): a janela padrão põe os seus no cabeçalho. */
  hideQuick?: boolean;
  /**
   * PADRÃO DE CALENDÁRIO "IR PARA" (18/11/2026): em DATA ÚNICA o campo do rodapé mostra a data por
   * extenso ("Quarta-feira, 18 de novembro de 2026"). Informe o rótulo do campo (ex.: "Data").
   */
  longDateLabel?: string;
  /** Regra extra de dia indisponível (ex.: só chegadas reais no guia do hóspede). */
  isDisabled?: (d: Date) => boolean;
}) {
  const [month, setMonth] = useState<Date>(() => startOfMonth(value ?? min ?? today));
  const disabled: Matcher[] = [];
  if (min) disabled.push({ before: min });
  if (max) disabled.push({ after: max });
  if (isDisabled) disabled.push(isDisabled);
  const allowed = (d: Date) => !(min && isBefore(d, min)) && !(max && isAfter(d, max)) && !isDisabled?.(d);

  const quick: Array<{ key: string; label: string; date: Date }> = [
    { key: "today", label: "Hoje", date: today },
    { key: "tomorrow", label: "Amanhã", date: addDays(today, 1) },
    { key: "after", label: "Depois de amanhã", date: addDays(today, 2) },
  ];

  const canPrev = !min || isAfter(startOfMonth(month), startOfMonth(min));
  const canNext = !max || isBefore(startOfMonth(month), startOfMonth(max));

  return (
    <>
      {hideQuick ? null : (
      <div className={`flex gap-1.5 px-3.5 pt-2.5 ${quickNoWrap ? "min-w-0" : "flex-wrap"}`}>
        {quick.map((q, qi) => {
          const ok = allowed(q.date);
          const active = !!value && isSameDay(value, q.date);
          return (
            <button
              key={q.key}
              type="button"
              disabled={!ok}
              onClick={() => {
                setMonth(startOfMonth(q.date));
                onChange(q.date);
              }}
              title={quickNoWrap ? q.label : undefined}
              className={`rounded-full px-[11px] py-[5px] text-[11px] font-semibold transition-colors disabled:opacity-40 ${
                quickNoWrap ? (qi === quick.length - 1 ? "min-w-0 truncate" : "shrink-0") : ""
              } ${
                active
                  ? "bg-accent/[0.14] text-accent"
                  : "bg-foreground/[0.06] text-muted-foreground hover:text-foreground"
              }`}
            >
              {q.label}
            </button>
          );
        })}
      </div>
      )}

      <div className="px-4 pb-1 pt-2.5">
        <div className="flex items-center justify-between px-0.5 pb-2 pt-0.5">
          <button
            type="button"
            aria-label="Mês anterior"
            disabled={!canPrev}
            onClick={() => setMonth((m) => addMonths(m, -1))}
            className="grid size-6 place-items-center rounded-[7px] text-foreground/55 transition-colors hover:bg-foreground/[0.06] hover:text-foreground disabled:opacity-30"
          >
            <ChevronLeft className="size-3.5" strokeWidth={2.5} />
          </button>
          <MonthYearPicker
            month={month}
            onMonthChange={setMonth}
            min={min}
            max={max}
            className="h-6 gap-0.5 px-1.5 font-display text-[12.5px] font-bold capitalize text-foreground"
          />
          <button
            type="button"
            aria-label="Próximo mês"
            disabled={!canNext}
            onClick={() => setMonth((m) => addMonths(m, 1))}
            className="grid size-6 place-items-center rounded-[7px] text-foreground/55 transition-colors hover:bg-foreground/[0.06] hover:text-foreground disabled:opacity-30"
          >
            <ChevronRight className="size-3.5" strokeWidth={2.5} />
          </button>
        </div>
        <DayPicker
          fixedWeeks
          mode="single"
          required
          locale={ptBR}
          showOutsideDays
          hideNavigation
          month={month}
          onMonthChange={setMonth}
          selected={value}
          onSelect={(d) => {
            if (d) onChange(d);
          }}
          disabled={disabled.length ? disabled : undefined}
          today={today}
          formatters={{
            formatWeekdayName: (d) => format(d, "cccccc", { locale: ptBR }).replace(".", ""),
          }}
          classNames={{
            root: "w-full",
            months: "w-full",
            month: "w-full",
            month_caption: "hidden",
            month_grid: "w-full table-fixed border-collapse",
            weekdays: "",
            weekday: "pb-1 text-center text-[10.5px] font-bold uppercase text-muted-foreground",
            weeks: "",
            week: "",
            day: "p-0 py-0.5 text-center",
          }}
          components={{ DayButton: SingleDayButton }}
        />
      </div>
      {longDateLabel ? (
        <div className="px-3.5 pb-3.5 pt-2.5">
          <div className={`flex min-w-0 flex-col gap-px rounded-[10px] px-2.5 py-2 ${value ? "bg-accent/[0.14]" : "bg-foreground/[0.06]"}`}>
            <span className={`text-[9.5px] font-bold uppercase tracking-[0.04em] ${value ? "text-accent" : "text-muted-foreground"}`}>
              {longDateLabel}
            </span>
            <span className="truncate text-[13px] font-bold text-foreground">{value ? longDatePt(value) : "—"}</span>
          </div>
        </div>
      ) : null}
    </>
  );
}
