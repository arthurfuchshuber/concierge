import { useEffect, useMemo, useRef, useState } from "react";
import { ptBR } from "date-fns/locale";
import { Loader2, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Calendar } from "@/components/ui/calendar";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import {
  addDaysISO,
  blockNights,
  bookingWindowBounds,
  canPickBlockFrom,
  canPickBlockTo,
  canPickReleaseFrom,
  canPickReleaseTo,
  ddmmISO,
  maxBlockEnd,
  normalizeBlockRange,
  occupiedNightSet,
  releaseFirstNight,
  type BookingWindow,
  type StayRange,
} from "@/lib/manual-block-conflict";

const isoToDate = (iso: string) => new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
const dateToIso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
import { OwnerLine } from "@/components/dashboard/OwnerLine";
import { ClampName } from "@/components/ui/clamp-name";
type Ctx = {
  propertyName: string;
  ownerName: string | null;
  ownerPhone?: string | null;
  ownerPhoneCountry?: string | null;
  city: string | null;
};

/* BOTÕES DAS JANELAS DO DASHBOARD — mesmos do rodapé de "Criar pendência"
   (OperationWorkspace): `ds-surface` (12px), h-9, Cancelar fantasma e o
   primário no gradiente da marca. Não usam o `Button` do shadcn de propósito. */
const BTN_CANCEL =
  "ds-surface inline-flex h-9 items-center justify-center px-3 text-[13px] font-medium text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-60";
const BTN_PRIMARY =
  "ds-surface inline-flex h-9 items-center justify-center gap-2 px-4 text-[13px] font-semibold bg-gradient-to-br from-[#7C1AD8] to-[#E82DAE] text-white transition-opacity hover:opacity-90 disabled:opacity-60";

/** Ação secundária/destrutiva ("Liberar datas" na edição): mesmo casco dos outros botões, texto de alerta. */
const BTN_RELEASE =
  "ds-surface inline-flex h-9 items-center justify-center px-3 text-[13px] font-semibold text-destructive hover:bg-destructive/10 disabled:opacity-60";

/** Barra flutuante: aparece quando há intervalo escolhido. */
export function CalendarBlockBar({
  ctx,
  from,
  to,
  onCancel,
  onConfirm,
  onEditDates,
  mode = "block",
}: {
  ctx: Ctx;
  from: string;
  to: string;
  onCancel: () => void;
  onConfirm: () => void;
  /** Tocar no período abre a janela para escolher início e fim (no modo "release": ALTERAR o bloqueio existente). */
  onEditDates?: () => void;
  /** "release" = tocou num bloqueio existente (mockup 6): "Bloqueado · dd/mm a dd/mm" + Fechar / Liberar datas. */
  mode?: "block" | "release";
}) {
  const n = blockNights(from, to);
  const release = mode === "release";
  const label = (
    <>
      {release ? <span className="mr-1.5 text-[12px] font-semibold text-muted-foreground">Bloqueado</span> : null}
      {ddmmISO(from)} <span aria-hidden>→</span> {ddmmISO(to)}
      <span className="ml-1.5 font-semibold text-muted-foreground">
        · {n} {n === 1 ? "noite" : "noites"}
      </span>
    </>
  );
  return (
    <div
      role="region"
      data-block-ui
      aria-label={release ? "Bloqueio selecionado" : "Bloquear datas selecionadas"}
      /* OPÇÃO "A · PÍLULA" (mockup "Barra leve" aprovado, 17/10/2026): uma linha só —
         datas + noites, ✕ e botão. Sem nome do imóvel/proprietário (já estão na linha
         selecionada). Celular: acima da navegação inferior (104px + área segura). */
      className="fixed inset-x-4 bottom-[calc(104px+env(safe-area-inset-bottom))] z-50 mx-auto flex max-w-[460px] items-center gap-2 rounded-full border border-white/10 bg-[var(--panel)]/95 py-1.5 pl-5 pr-1.5 shadow-[0_8px_28px_rgba(0,0,0,0.45)] backdrop-blur-md sm:bottom-8"
    >
      {onEditDates ? (
        <button
          type="button"
          aria-label={release ? "Alterar período do bloqueio" : "Editar datas"}
          onClick={onEditDates}
          className="ds-editable min-w-0 flex-1 truncate text-left text-[14px] font-bold"
        >
          {label}
        </button>
      ) : (
        <span className="min-w-0 flex-1 truncate text-[14px] font-bold">{label}</span>
      )}
      <button
        type="button"
        aria-label={release ? "Fechar" : "Cancelar seleção"}
        className="grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:text-foreground"
        onClick={onCancel}
      >
        <X className="size-4" aria-hidden />
      </button>
      <button type="button" className={`${BTN_PRIMARY} !rounded-full px-5`} onClick={onConfirm}>
        {release ? "Liberar datas" : "Bloquear"}
      </button>
    </div>
  );
}

const monthStartOf = (iso: string) => new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, 1);

type Picking = "from" | "to";

/**
 * CALENDÁRIO EM JANELA PRÓPRIA (29/10/2026, mockups aprovados "Calendário em janela por cima").
 * Tocar em Início/Fim NÃO estica mais a janela Bloquear/Liberar: o calendário abre numa janela
 * pequena POR CIMA dela (mesmo casco do sistema: `--panel`, fio de luz, "X" de canto), numa cor só, com
 * os campos Início/Fim embaixo para ficar claro o que está sendo escolhido. Dias que não dão para usar
 * (passado, ocupados, fora do bloqueio manual) ficam esmaecidos, sem toque — os ocupados também riscados.
 */
function CalendarPickWindow({
  open,
  picking,
  from,
  to,
  title,
  min,
  max,
  occupied,
  canPick,
  onPickingChange,
  onPick,
  onClose,
}: {
  open: boolean;
  picking: Picking;
  from: string;
  to: string;
  title: string;
  min: Date;
  max: Date;
  occupied: ReadonlySet<string>;
  canPick: (iso: string) => boolean;
  onPickingChange: (p: Picking) => void;
  onPick: (iso: string) => void;
  onClose: () => void;
}) {
  const shownIso = picking === "from" ? from : to;
  const [month, setMonth] = useState<Date>(() => monthStartOf(shownIso));
  useEffect(() => {
    if (open) setMonth(monthStartOf(picking === "from" ? from : to));
    // só ao abrir ou ao trocar entre Início/Fim; mudar a data escolhida não pode "pular" o mês na mão da pessoa
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, picking]);
  const selected = picking === "from" ? [isoToDate(from)] : [isoToDate(from), isoToDate(to)];
  const field = (which: Picking, label: string, value: string) => (
    <button type="button" className="text-left" aria-pressed={picking === which} onClick={() => onPickingChange(which)}>
      <div className={cn("rounded-[10px] border bg-muted/20 px-3 py-2.5", picking === which ? "border-accent" : "border-border")}>
        <div className="text-[10.5px] font-extrabold uppercase tracking-[0.1em] text-muted-foreground">{label}</div>
        <div className="mt-0.5 font-display text-[15px] font-bold tabular-nums">{ddmmISO(value)}</div>
      </div>
    </button>
  );
  return (
    <Dialog open={open} onOpenChange={(v) => (!v ? onClose() : undefined)}>
      <DialogContent aria-describedby={undefined} onOpenAutoFocus={(e) => e.preventDefault()} overlayClassName="bg-background/45 backdrop-blur-[1.5px]" className="w-[292px] max-w-[292px] gap-0 overflow-x-hidden p-4 sm:p-4">
        {/* Padrão das janelas de calendário ("Ir para", 18/11/2026): título visível no cabeçalho, ao lado do X. */}
        <DialogTitle className="-mx-4 -mt-4 flex min-h-12 items-center border-b border-[var(--panel-div)] py-1.5 pl-4 pr-14 font-display text-[14px] font-bold leading-tight text-foreground">
          <span className="truncate">{title}</span>
        </DialogTitle>
        <DialogDescription className="sr-only">Toque num dia para escolher.</DialogDescription>
        <Calendar
          mode="multiple"
          locale={ptBR}
          selected={selected}
          month={month}
          onMonthChange={setMonth}
          startMonth={min}
          endMonth={max}
          disabled={(d) => !canPick(dateToIso(d))}
          modifiers={{ occupied: (d) => occupied.has(dateToIso(d)) }}
          modifiersClassNames={{ occupied: "[&_button]:line-through" }}
          onDayClick={(d, mods) => {
            if (mods.disabled) return;
            onPick(dateToIso(d));
          }}
          classNames={{ disabled: "text-foreground opacity-35" }}
          className="mt-4 bg-transparent px-1.5 py-2 pointer-events-auto"
        />
        <div className="mt-3 grid grid-cols-2 gap-2">
          {field("from", "Início", from)}
          {field("to", "Fim", to)}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Janela "Bloquear datas": confirma, pede o motivo (opcional) e salva. */
export function CalendarBlockDialog({
  open,
  ctx,
  from,
  to,
  busy,
  onClose,
  onSave,
  mode = "block",
  onRangeChange,
  initialPicking = false,
  todayISO,
  occupiedStays,
  releaseBlock,
  bookingWindow,
  initialNote = null,
  onRelease,
}: {
  /** "release" = janela "Liberar datas" (mockup 7): sem motivo, botão "Liberar N noites".
   *  "edit" = ALTERAR um bloqueio existente (03/11/2026): início, fim e motivo editáveis; rodapé Cancelar /
   *  Liberar datas (tira o bloqueio inteiro) / Salvar alteração. */
  mode?: "block" | "release" | "edit";
  open: boolean;
  ctx: Ctx;
  from: string;
  to: string;
  busy: boolean;
  onClose: () => void;
  onSave: (note: string | null) => void;
  /** Quando presente, Início/Fim ficam editáveis pelo calendário em janela por cima. */
  onRangeChange?: (from: string, to: string) => void;
  /** Abre já com o calendário da Entrada aberto (tocou nas datas da barra). */
  initialPicking?: boolean;
  /** Hoje (YYYY-MM-DD, fuso de São Paulo): nada antes dele pode ser bloqueado nem liberado. */
  todayISO: string;
  /** Bloquear: reservas e bloqueios que já ocupam noites do imóvel — esses dias ficam esmaecidos e riscados. */
  occupiedStays?: readonly StayRange[];
  /** Liberar: o bloqueio MANUAL tocado inteiro — só as noites dele podem ser escolhidas (reserva nunca se libera). */
  releaseBlock?: { from: string; to: string };
  /** Prazo do(s) anúncio(s) do imóvel (antecedência mínima e janela máxima, em dias). Mais de um anúncio: menor mínimo e maior máximo. */
  bookingWindow?: BookingWindow | null;
  /** Edição: motivo atual do bloqueio (vem preenchido e pode ser trocado). */
  initialNote?: string | null;
  /** Edição: botão "Liberar datas" (remove o bloqueio). */
  onRelease?: () => void;
}) {
  const isMobile = useIsMobile();
  const [note, setNote] = useState(initialNote ?? "");
  const release = mode === "release";
  const edit = mode === "edit";
  useEffect(() => {
    if (open && edit) setNote(initialNote ?? "");
    // só ao abrir: digitar o motivo não pode ser sobrescrito pelo valor antigo
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, edit]);
  const editable = !!onRangeChange && (!release || !!releaseBlock);
  const [picking, setPicking] = useState<Picking | null>(null);
  useEffect(() => {
    if (open) setPicking(initialPicking && editable ? "from" : null);
  }, [open, initialPicking, editable]);
  /* A janela do calendário só monta DEPOIS que a janela de baixo já está de pé: a pilha de janelas do sistema
     ordena pela ordem em que cada uma abre, e abrir as duas no mesmo instante (toque nas datas da barra)
     deixava a de baixo por cima. */
  const [baseReady, setBaseReady] = useState(false);
  useEffect(() => {
    if (!open) {
      setBaseReady(false);
      return;
    }
    const t = window.setTimeout(() => setBaseReady(true), 250);
    return () => window.clearTimeout(t);
  }, [open]);
  const occupied = useMemo(() => occupiedNightSet(occupiedStays ?? []), [occupiedStays]);
  const win = bookingWindowBounds(todayISO, bookingWindow);
  /* Edição: se o bloqueio original começou antes de hoje, a entrada dele continua escolhível. */
  const origFrom = useRef<string | null>(null);
  useEffect(() => {
    if (open) origFrom.current = from;
    // só ao abrir: trocar a entrada no calendário não muda o início original
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const firstNight = edit && origFrom.current && origFrom.current < win.firstNight ? origFrom.current : win.firstNight;
  const n = blockNights(from, to);
  const nights = `${n} ${n === 1 ? "noite" : "noites"}`;

  const canPick = (iso: string, which: Picking) => {
    if (release) {
      if (!releaseBlock) return false;
      return which === "from" ? canPickReleaseFrom(releaseBlock, todayISO, iso) : canPickReleaseTo(releaseBlock, from, iso);
    }
    return which === "from" ? canPickBlockFrom(occupied, firstNight, iso, win.lastNight) : canPickBlockTo(occupied, from, iso, win.lastTo);
  };
  /** Primeiro e último mês que têm algum dia utilizável — é o que o seletor de mês/ano oferece. */
  const bounds = (which: Picking): { min: Date; max: Date } => {
    let lo: string;
    let hi: string;
    if (release && releaseBlock) {
      lo = which === "from" ? releaseFirstNight(releaseBlock, todayISO) : addDaysISO(from, 1);
      hi = which === "from" ? addDaysISO(releaseBlock.to, -1) : releaseBlock.to;
    } else if (which === "from") {
      lo = firstNight;
      hi = win.lastNight;
    } else {
      lo = addDaysISO(from, 1);
      hi = maxBlockEnd(occupied, from, win.lastTo);
    }
    if (hi < lo) hi = lo;
    return { min: isoToDate(lo), max: isoToDate(hi) };
  };
  const handlePick = (iso: string) => {
    if (!picking || !onRangeChange) return;
    if (picking === "from") {
      if (release) onRangeChange(iso, to > iso ? to : addDaysISO(iso, 1));
      else {
        const r = normalizeBlockRange(occupied, iso, to, win.lastTo);
        onRangeChange(r.from, r.to);
      }
      setPicking("to");
    } else {
      onRangeChange(from, iso);
      setPicking(null);
    }
  };

  const tile = (label: string, value: string, active = false) => (
    <div className={cn("rounded-[10px] border bg-muted/20 px-3 py-2.5", active ? "border-accent" : "border-border")}>
      <div className="text-[10.5px] font-extrabold uppercase tracking-[0.1em] text-muted-foreground">{label}</div>
      <div className="mt-0.5 font-display text-[15px] font-bold tabular-nums">{value}</div>
    </div>
  );
  return (
    <>
    {/* JANELA ESTÁVEL NO CELULAR (06/12/2026): aqui era `ResponsiveDialog`, que no
        celular virava o `Drawer` do `vaul`. Ao tocar no campo "Motivo", o teclado
        virtual abria, o `vaul` tentava reposicionar os inputs e batia de frente com
        `html[data-tela-cheia]`: o corpo da gaveta era expulso da tela e sobrava só o
        véu borrado, vazio. Agora é o `Dialog` padrão do shadcn nos dois tamanhos —
        mesma janela centralizada, que já desconta o teclado (`--kb-inset`), então o
        campo de Motivo continua visível acima dele, sem colapso nem tela branca. */}
    <Dialog open={open} onOpenChange={(v) => (!v && !busy ? onClose() : undefined)}>
      <DialogContent
        /* Sem `overflow-hidden` aqui de propósito: assim a janela usa a regra do
           sistema (`WindowBody`) e quem rola é só o quadrante do conteúdo, com o
           cabeçalho e o rodapé fixos — é o que mantém o campo de Motivo alcançável
           com o teclado aberto, em vez de cortar o miolo. */
        className="w-[calc(100vw-2rem)] sm:w-full sm:max-w-md gap-0 rounded-[var(--win-radius)] p-0 sm:p-0 shadow-[0_30px_80px_rgba(0,0,0,0.7),inset_0_1px_0_rgba(255,255,255,0.05)]"
      >
        {/* Cabeçalho universal de janela ampla (07/11/2026): sem ícone, título
            14px em 1 linha, subtítulo 12px e "X" oficial no canto. */}
        <DialogHeader className="px-4 pt-3 pb-2.5 text-left">
          <DialogTitle className="truncate text-sm font-bold leading-5 text-foreground">
            {release ? "Liberar datas" : edit ? "Alterar bloqueio" : "Bloquear datas"}
          </DialogTitle>
          <DialogDescription className="text-xs leading-4 text-muted-foreground">
            {ddmmISO(from)} a {ddmmISO(to)} · {n} {n === 1 ? "noite" : "noites"}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 px-4 pt-2.5 pb-1">
          <div className="rounded-[14px] border border-border bg-muted/20 px-3.5 py-3">
            {/* Regra global (29/10/2026): título do imóvel primeiro, proprietário + chat logo abaixo; título em 1 linha. */}
            <ClampName text={ctx.propertyName} className="text-[13px] font-bold leading-snug" />
            <OwnerLine
              name={ctx.ownerName}
              phone={ctx.ownerPhone ?? null}
              country={ctx.ownerPhoneCountry ?? null}
              phonePosition="adjacent"
            />
            {ctx.city ? <p className="text-[11.5px] text-foreground">{ctx.city}</p> : null}
          </div>
          <div className="grid grid-cols-3 gap-2">
            {editable ? (
              <>
                <button type="button" className="text-left" onClick={() => setPicking(picking === "from" ? null : "from")} aria-haspopup="dialog" aria-expanded={picking === "from"}>
                  {tile("Início", ddmmISO(from), picking === "from")}
                </button>
                <button type="button" className="text-left" onClick={() => setPicking(picking === "to" ? null : "to")} aria-haspopup="dialog" aria-expanded={picking === "to"}>
                  {tile("Fim", ddmmISO(to), picking === "to")}
                </button>
              </>
            ) : (
              <>
                {tile("Início", ddmmISO(from))}
                {tile("Fim", ddmmISO(to))}
              </>
            )}
            {tile("Noites", String(n))}
          </div>
          {!release && (
          <label className="block space-y-1.5">
            <span className="text-[12px] font-medium text-muted-foreground">Motivo (opcional)</span>
            <Input
              value={note}
              maxLength={200}
              placeholder="Ex.: manutenção, uso do proprietário"
              onChange={(e) => setNote(e.target.value)}
              className="rounded-[8px] bg-foreground/[0.04] text-[13px]"
            />
          </label>
          )}
        </div>
        <DialogFooter
          className={cn(
            "gap-2",
            isMobile ? "flex-col-reverse [&>button]:w-full [&>button]:flex-none" : "flex-row items-center justify-end",
          )}
        >
          <button type="button" className={cn(BTN_CANCEL, isMobile && "w-full")} disabled={busy} onClick={onClose}>
            Cancelar
          </button>
          {edit ? (
            <>
              <button type="button" className={cn(BTN_RELEASE, isMobile && "w-full")} disabled={busy || !onRelease} onClick={onRelease}>
                Liberar datas
              </button>
              <button type="button" className={cn(BTN_PRIMARY, isMobile && "w-full")} disabled={busy} onClick={() => onSave(note.trim() || null)}>
                {busy && <Loader2 className="size-3.5 animate-spin" />}
                Salvar alteração
              </button>
            </>
          ) : (
            <button type="button" className={cn(BTN_PRIMARY, isMobile && "w-full")} disabled={busy} onClick={() => onSave(release ? null : note.trim() || null)}>
              {busy && <Loader2 className="size-3.5 animate-spin" />}
              {release ? "Liberar" : "Bloquear"} {nights}
            </button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
    {editable && picking && baseReady ? (
      <CalendarPickWindow
        open
        picking={picking}
        from={from}
        to={to}
        title={release ? "Escolher Datas a Liberar" : picking === "from" ? "Escolher Data de Entrada" : "Escolher Data de Saída"}
        min={bounds(picking).min}
        max={bounds(picking).max}
        occupied={occupied}
        canPick={(iso) => canPick(iso, picking)}
        onPickingChange={setPicking}
        onPick={handlePick}
        onClose={() => setPicking(null)}
      />
    ) : null}
    </>
  );
}
