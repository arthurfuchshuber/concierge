import { useFallbackInterval } from "@/components/LiveSync";
import { ensureRealtimeAuth } from "@/lib/realtime-auth";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { SearchActionRow } from "./SearchActionRow";
import { cleaningStatsQueryOptions } from "./cleaning-stats-query";
import { searchScore } from "@/lib/search-score";
import { POLICY_LABEL } from "@/lib/reservation-rich";
import { trimSeries } from "@/lib/trim-series";
import { PhoneActionButton } from "@/components/PhoneActionButton";
import { Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { formatIntlPhone, titleCaseName } from "@/lib/masks";
import { useAntiClipColumns } from "@/hooks/useAntiClipColumns";
import { useAntiClipBar } from "@/hooks/useAntiClipBar";
import {
  CARD_MUTED,
  CARD_OWNER,
  ownerLabel,
  stageBarClass,
  stageTextClass,
  type CardStage,
} from "@/components/dashboard/card-colors";
import { ReservationJourneyDialog } from "@/components/dashboard/ReservationJourneyDialog";
import { CleaningPriceDialog, CleaningInlineEditor } from "@/components/dashboard/CleaningPriceDialog";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  LineChart,
  Line,
  XAxis,
  YAxis,
  LabelList,
  CartesianGrid,
  Cell,
  ReferenceDot,
  ReferenceLine,
  Tooltip as RechartsTooltip,
} from "recharts";
import {
  CleaningDayDetail,
  CleaningDayDetailWindow,
  type CleaningForecastItem,
  type DayDetailSource,
} from "@/components/dashboard/CleaningDayDetail";
import { FINANCE_WINDOW_CLASS, WIDE_WINDOW_CLASS, windowTitle } from "@/components/dashboard/wide-window";
import { inTelaCheia, TELA_CHEIA_CLASS } from "@/lib/tela-cheia";
import { WINDOW_HEADER_CLASS, WINDOW_SUBTITLE_CLASS, WINDOW_TITLE_CLASS } from "@/components/dashboard/window-header";
import { cleaningAdvanceDecision } from "@/lib/cleaning-advance";
import { CleaningProviderAvatar, useCleaningBoard } from "@/components/dashboard/CleaningProviderAvatar";
import { PropertyAccessButton } from "@/components/dashboard/PropertyAccessButton";
import {
  NewServiceButton,
  SituationFilterSegment,
  SituationOptionRow,
  type SituationOption,
} from "@/components/dashboard/ServiceSituationUi";
import { getServiceExtras } from "@/lib/service-situations.functions";
import { SYSTEM_SITUATIONS, type ExtraServiceItem } from "@/lib/service-situations";
import { PeriodQuickFilterButton } from "@/components/dashboard/PeriodQuickFilterButton";
import { barLabelGeometry } from "@/components/dashboard/calendar-bar-geometry";
import { CalendarBlockBar, CalendarBlockDialog } from "@/components/dashboard/CalendarBlockUI";
import { isDawnTime, predictionDayLabel } from "@/lib/prediction-day-label";
import { addDaysISO as blockAddDays, conflictMessage, firstBlockConflict, releaseRemainders } from "@/lib/manual-block-conflict";
import { createManualBlockFn, listManualBlocks, removeManualBlockFn, syncBlockAvailabilityFn, updateManualBlockFn } from "@/lib/manual-blocks.functions";
import { useOperationMode } from "@/components/admin-pages/ChannexModeCard";
import { ManualCleaningCard } from "@/components/dashboard/ManualCleaningCard";
import {
  X,
  Search,
  Calendar,
  CalendarCheck,
  CalendarX,
  LogIn,
  LogOut,
  StickyNote,
  Check,
  AlertTriangle,
  Loader2,
  Home,
  Info,
  Sparkles,
  Bell,
  BellOff,
  ChevronDown,
  Plus,
  MapPin,
  Link as LinkIcon,
  Copy,
  Share2,
  KeyRound,
  Eye,
  ListChecks,
  Trash2,
  BedDouble,
  CheckCircle2,
  Undo2,
  MoreVertical,
  Banknote,
  CalendarRange,
  ArrowRight,
  CalendarClock,
  User,
  Users,
  Eraser,
  Filter,
  ChevronLeft,
  Camera,
  LayoutGrid,
  SlidersHorizontal,
  ArrowDownUp,
  Navigation,
  Download,
  Repeat,
  UserX,
  Ban,
  History,
  Clock3,
  HardHat,
  Wrench,
  Receipt,
  Layers,
  Building2 as PropertyFilterIcon,
  CalendarDays,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { StatHead } from "@/components/ds/StatCard";
import { toast } from "sonner";
import { CleaningApprovalPanel, CLEANING_APPROVALS_KEY } from "@/components/dashboard/CleaningApprovalPanel";
import { cancelarEtapa, enfileirarEtapa, semPendentes } from "@/lib/offline/stage-outbox";
import { notifyAction } from "@/components/UndoActionBar";
import { ReservationRecordsButton, ReservationRecordsDialog } from "@/components/dashboard/ReservationRecords";
import { format, parse, isValid, differenceInCalendarDays } from "date-fns";
import { ptBR } from "date-fns/locale";
import type { DateRange } from "react-day-picker";
import { toBlob } from "html-to-image";

import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { CalendarWindow } from "@/components/dashboard/CalendarWindow";
import { ClampName } from "@/components/ui/clamp-name";
import { Checkbox } from "@/components/ui/checkbox";
import { Command, CommandInput, CommandList, CommandEmpty, CommandGroup, CommandItem } from "@/components/ui/command";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogAction,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { MoneyInput } from "@/components/ui/money-input";
import { OwnerLine } from "@/components/dashboard/OwnerLine";
import { PropertyMapsButton } from "@/components/dashboard/PropertyMapsButton";
import {
  PANEL_SHELL,
  PanelHeading,
  ACTION_BAR,
  ACTION_SEGMENT,
  ACTION_BUTTON_TONE,
  ACTION_ICON,
  ACTION_ICON_LABELED,
  ACTION_COUNT_SEAL,
  ACTION_LABEL,
} from "@/components/dashboard/panel-chrome";
import {
  FILTER_PANEL_CLASS,
  FILTER_PANEL_CLASS_ELEVATED,
  FILTER_PANEL_COLLISION,
  FILTER_PANEL_OFFSET,
  FilterActionRow,
  FilterCountBadge,
  FilterDateCalendar,
  FitPopoverContent,
  FilterMenuRow,
  FilterMultiSelect,
  FilterPeriodCalendar,
  FilterPeriodScreenHeader,
  FilterRootHeader,
  FilterScreenHeader,
  FilterSection,
} from "@/components/dashboard/filter-panel";
import type { FilterMultiOption } from "@/components/dashboard/filter-panel";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";

import {
  getGuideEngagement,
  listDashboardArrivalsBatch,
  upsertArrivalStatus,
  updateGuestStayDates,
  updateGuestArrivalTime,
  advanceArrival,
  revertArrival,
  listConcludedArrivals,
  markNoShow,
  listNoShowArrivals,
  getOccupancyBoard,
  getCleaningStats,
  getEarliestCleaningDate,
  NO_PROVIDER_LABEL,
  type ArrivalRow,
  type CleaningBreakdownItem,
  type CleaningDayItem,
  type CleaningDailyPoint,
  type FreeProperty,
} from "@/lib/dashboard.functions";
import { CleaningPendencyStrip } from "@/components/dashboard/CleaningPendencies";
import { sortCheckinRowsCore, sortCheckoutRows, sortCleaningRows } from "@/lib/arrival-sorting";
import {
  createTask,
  skipTaskOccurrence,
} from "@/lib/tasks.functions";
import { defaultShowInCleaning } from "@/lib/tasks-types";
import type {
  TaskRow,
  TaskLinkProperty,
  TaskLinkOwner,
  TaskLinkProvider,
  TaskCategory,
  TaskPriority,
} from "@/lib/tasks-types";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { useHasSession } from "@/hooks/useHasSession";
import { useImpersonation } from "@/hooks/useImpersonation";
import { ConfirmActionDialog } from "@/components/permissions/ConfirmActionDialog";
import { useConfirmDialog } from "@/hooks/useConfirmDialog";
import { computePropertyCells, type CellPart, type PropertyCells } from "@/lib/occupancy-cells";
import { barBox, computeBarSegments, edgeBox, type BarSegment } from "@/lib/occupancy-bars";
import { usePushWindow } from "@/hooks/usePushWindow";
import { RestoreScope, useRestorableState } from "@/lib/window-restore";
import type { PushWindow } from "@/lib/push-format";

/** Prazo máximo do aviso "Fechando/Reabrindo as datas nos anúncios…" (06/12/2026): nunca fica preso na tela. */
const SYNC_TOAST_TIMEOUT_MS = 12_000;

function PhoneLink({ phone, country }: { phone: string | null; country: string | null }) {
  return <PhoneActionButton phone={phone} country={country} size={12} className="p-0.5" />;
}

/**
 * Acompanhantes da mesma reserva: mostramos apenas "+N" clicável; ao expandir,
 * a lista completa com nome e telefone de cada hóspede.
 */
function ExtraGuests({
  guests,
}: {
  guests: Array<{ logId: string; name: string; phone: string | null; phoneCountry: string | null }>;
}) {
  const [open, setOpen] = useRestorableState("OperationWorkspace:ExtraGuests:open", false, { perInstance: true });
  if (!guests || guests.length === 0) return null;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          onClick={(e) => e.stopPropagation()}
          className="shrink-0 inline-flex items-center border-0 bg-transparent p-0 text-xs font-semibold text-muted-foreground transition hover:text-foreground"
          title={`${guests.length} outro(s) hóspede(s) nesta reserva`}
        >
          +{guests.length}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto min-w-[180px] max-w-[calc(100vw-32px)] p-2" onClick={(e) => e.stopPropagation()}>
        <ul className="space-y-0.5">
          {guests.map((g) => (
            <li key={g.logId} className="flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
              <span className="size-1 rounded-full bg-muted-foreground/60 shrink-0" />
              <span className="min-w-0 truncate" title={g.name}>
                {g.name}
              </span>
              <PhoneLink phone={g.phone} country={g.phoneCountry} />
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

export { isDawnTime, predictionDayLabel };

function fmtDateBR(iso: string) {
  try {
    const [y, m, d] = iso.split("-");
    return `${d}/${m}/${y}`;
  } catch {
    return iso;
  }
}

/** Destaca no texto (sem acento/caixa) os trechos que batem com os termos da busca. */
function highlightTokens(text: string, tokens: string[]): React.ReactNode {
  if (!tokens.length) return text;
  const fold = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const folded = fold(text);
  if (folded.length !== text.length) return text;
  const marks = new Array<boolean>(text.length).fill(false);
  for (const t of tokens) {
    let i = folded.indexOf(t);
    while (i >= 0 && t) {
      for (let k = i; k < i + t.length; k++) marks[k] = true;
      i = folded.indexOf(t, i + t.length);
    }
  }
  const parts: React.ReactNode[] = [];
  let k = 0;
  while (k < text.length) {
    let j = k;
    while (j < text.length && marks[j] === marks[k]) j++;
    const chunk = text.slice(k, j);
    parts.push(marks[k] ? <mark key={k} className="rounded-[3px] bg-foreground/[0.16] px-px text-foreground">{chunk}</mark> : chunk);
    k = j;
  }
  return <>{parts}</>;
}
function todayISOSaoPaulo(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const pick = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${pick("year")}-${pick("month")}-${pick("day")}`;
}

/** "HH:mm" de agora no horário de São Paulo (mesmo relógio da operação). */
function nowHHMMSaoPaulo(): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const pick = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${pick("hour")}:${pick("minute")}`;
}

/**
 * "Não Comparecerá" x "Não Compareceu" (pedido explícito, 24/09/2026): antes
 * do horário de check-in LIBERADO da reserva ainda não dá para dizer que o
 * hóspede não compareceu — ele só não vai vir. Depois desse horário, sim.
 * Usa a data CONFIRMADA da reserva (`guestCheckin`), nunca a prevista, e o
 * horário mínimo de entrada do imóvel (15:00 quando não há um cadastrado).
 * O efeito no sistema é o mesmo nos dois casos; só o texto muda.
 */
function noShowLabel(row: ArrivalRow): "Não Comparecerá" | "Não Compareceu" {
  const day = row.guestCheckin || row.date;
  const m = (row.propertyCheckinTime ?? row.standardTime ?? "15:00").match(/^(\d{1,2}):(\d{2})/);
  const time = m ? `${m[1].padStart(2, "0")}:${m[2]}` : "15:00";
  const today = todayISOSaoPaulo();
  if (day > today) return "Não Comparecerá";
  if (day < today) return "Não Compareceu";
  return nowHHMMSaoPaulo() < time ? "Não Comparecerá" : "Não Compareceu";
}

/**
 * ISO "YYYY-MM-DD" → Date ao meio-dia LOCAL (não UTC) — evita cair no dia
 * errado perto da meia-noite dependendo do fuso do navegador. Mesma
 * convenção já usada alhures neste arquivo (ex.: `${row.date}T12:00:00`).
 */
function parseISODateLocal(iso: string): Date {
  return new Date(`${iso}T12:00:00`);
}
/** Date (fuso local) → ISO "YYYY-MM-DD". */
function dateToISOLocal(d: Date): string {
  return format(d, "yyyy-MM-dd");
}

/** Centavos → "R$ X,XX" (mesma convenção usada para hourly_rate_cents). */
function centsToBRL(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/**
 * O MESMO VALOR, SEM OS CENTAVOS — só para os NÚMEROS GRANDES dos cards
 * (pedido explícito, 18/09/2026: "remova os centavos do card de moeda").
 *
 * Num total de período, os centavos não mudam decisão nenhuma e custam caro:
 * são quatro caracteres a mais na linha mais larga da tela, que é justamente
 * a que tem menos espaço no celular ("CUSTO TOTAL LI…" cortava por causa
 * deles). Onde o centavo importa — tabela do dia, valor de uma limpeza,
 * aprovação — continua `centsToBRL`.
 */
function centsToBRLShort(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
}

/* ---------- Ordenação de checkouts (pedido explícito) ---------- */

/* ---------- Info tooltip ---------- */
function InfoHint({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={title ? `Sobre: ${title}` : "Mais informações"}
          onClick={(e) => e.stopPropagation()}
          className="inline-flex size-5 items-center justify-center rounded-full text-current/60 hover:text-current transition-colors opacity-70 hover:opacity-100"
        >
          <Info className="size-3.5" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="bottom"
        align="end"
        sideOffset={6}
        className="w-64 max-w-[calc(100vw-2rem)] rounded-lg border-border/70 bg-popover/95 backdrop-blur p-3 text-xs leading-relaxed shadow-xl"
      >
        {title && (
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold mb-1">{title}</div>
        )}
        <div className="text-foreground/90">{children}</div>
      </PopoverContent>
    </Popover>
  );
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function nowLabelBR(): string {
  const now = new Date();
  const date = now.toLocaleDateString("pt-BR");
  const time = now.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return `${date} · ${time}`;
}

/**
 * Monta, fora da tela (position: fixed + offset negativo — nunca
 * display:none, que impediria a medição/captura), o layout "comprovante"
 * usado no print das listas de hóspedes (pedido explícito): largura sempre
 * fixa, uma linha compacta por hóspede (em vez do card grande da tela),
 * com um cabeçalho e um rodapé de recibo. Reaproveita as mesmas classes
 * Tailwind/tokens do resto do app — não é um estilo à parte.
 */
function buildReceiptNode(title: string, rows: ArrivalRow[]): HTMLDivElement {
  const RECEIPT_WIDTH = 340;
  const container = document.createElement("div");
  container.className = "bg-card border border-border/60 rounded-lg overflow-hidden text-foreground";
  container.style.position = "fixed";
  container.style.left = "-99999px";
  container.style.top = "0";
  container.style.width = `${RECEIPT_WIDTH}px`;
  container.style.fontFamily = getComputedStyle(document.body).fontFamily;

  const head = document.createElement("div");
  head.className = "text-center px-3.5 py-2.5 border-b border-dashed border-border/60";
  head.innerHTML = `
    <div class="text-xs font-extrabold uppercase tracking-wide">${escapeHtml(title)}</div>
    <div class="text-[9.5px] text-muted-foreground mt-0.5">${escapeHtml(nowLabelBR())} · ${rows.length} ${rows.length === 1 ? "hóspede" : "hóspedes"}</div>
  `;
  container.appendChild(head);

  for (const row of rows) {
    const done = row.status === "done";
    const dotClass = done ? "bg-emerald-500" : "bg-amber-800";
    const tagClass = done ? "bg-emerald-500/10 text-emerald-500" : "bg-amber-800/15 text-amber-700";
    const guestLabel =
      row.guestName && row.guestName !== row.reservationCode ? row.guestName : (row.reservationCode ?? "Hóspede");
    const dates = row.guestCheckin
      ? `${fmtDateBR(row.guestCheckin)}${row.guestCheckout ? ` → ${fmtDateBR(row.guestCheckout)}` : ""}`
      : fmtDateBR(row.date);
    const line = document.createElement("div");
    line.className = "flex items-start gap-2 px-3.5 py-2 border-b border-border/40 last:border-b-0";
    line.innerHTML = `
      <span class="mt-1 size-1.5 rounded-full shrink-0 ${dotClass}"></span>
      <div class="min-w-0 flex-1">
        <div class="text-[11px] font-bold uppercase truncate">${escapeHtml(guestLabel)}</div>
        <div class="text-[10.5px] text-muted-foreground truncate">${escapeHtml(row.propertyName ?? "Sem imóvel")}</div>
        <div class="text-[9px] text-muted-foreground mt-0.5 flex gap-1.5 flex-wrap">
          ${row.reservationCode ? `<span>${escapeHtml(row.reservationCode)}</span><span>·</span>` : ""}
          <span>${escapeHtml(dates)}</span>
        </div>
      </div>
      <span class="shrink-0 text-[9px] font-extrabold px-1.5 py-0.5 rounded-full ${tagClass}">${done ? "Concluído" : "Pendente"}</span>
    `;
    container.appendChild(line);
  }

  const foot = document.createElement("div");
  foot.className = "text-center px-3.5 py-2 border-t border-dashed border-border/60 text-[9px] text-muted-foreground";
  foot.textContent = "Gerado pelo painel · SigmaGuide";
  container.appendChild(foot);

  return container;
}

/**
 * Botão "tirar um print" (pedido explícito) — captura o container apontado
 * por `targetRef` como PNG. Ao clicar, abre um menu com duas opções:
 * "Salvar Imagem" (baixa o PNG) e "Copiar Imagem" (vai pra área de
 * transferência, pra colar direto em outro lugar). Usa `html-to-image`
 * (já não existia nenhuma lib de captura no projeto).
 *
 * Quando `receiptRows` é passado (listas de hóspedes), o print NÃO captura
 * o card grande da tela — monta o layout "comprovante" compacto (pedido
 * explícito) num node à parte, fora da tela, só pra gerar a imagem; a tela
 * do usuário continua com os cards normais, clicáveis. Sem `receiptRows`
 * (ex.: lista de imóveis do tooltip de Limpeza), continua capturando o
 * `targetRef` como antes.
 */
type ScreenshotTarget = {
  targetRef: React.RefObject<HTMLElement | null>;
  fileName: string;
  receiptRows?: ArrivalRow[];
  receiptTitle?: string;
};

/**
 * A captura virou HOOK (09/09/2026) porque ela deixou de ter um botão só.
 *
 * Com as ações das telas indo para a linha do título, "tirar um print" perdeu
 * o botão fixo e virou duas linhas dentro do menu de filtros — mas continua
 * existindo como botão próprio nos popups de indicador e no tooltip da
 * Limpeza, que não têm linha de título. Duas superfícies, uma lógica: era isso
 * ou duplicar `html-to-image`, `toast` e o estado de ocupado em dois lugares.
 */
function useScreenshotActions({ targetRef, fileName, receiptRows, receiptTitle }: ScreenshotTarget) {
  const [busy, setBusy] = useState(false);
  const captureBlob = useCallback(async (): Promise<Blob | null> => {
    if (receiptRows) {
      const node = buildReceiptNode(receiptTitle ?? "Lista", receiptRows);
      document.body.appendChild(node);
      try {
        const fullWidth = node.scrollWidth;
        const fullHeight = node.scrollHeight;
        return await toBlob(node, {
          cacheBust: true,
          pixelRatio: 2,
          backgroundColor: getComputedStyle(document.body).backgroundColor || "#0a0a0a",
          width: fullWidth,
          height: fullHeight,
          canvasWidth: fullWidth,
          canvasHeight: fullHeight,
        });
      } finally {
        node.remove();
      }
    }
    const node = targetRef.current;
    if (!node) return null;
    // Pedido explícito: o print precisa sair "como um comprovante bancário"
    // — TODOS os cards, não só o que cabe na tela. O alvo é sempre um
    // container com scroll (overflow-y-auto + max-height); html-to-image
    // clona o node e renderiza usando o TAMANHO ATUAL dele, então sem isto
    // o print sairia cortado igual ao que já aparece na tela. `width`/
    // `height`/`style` abaixo são aplicados só no clone offscreen usado pra
    // gerar a imagem — a tela real do usuário não pisca nem muda.
    const fullWidth = node.scrollWidth;
    const fullHeight = node.scrollHeight;
    return await toBlob(node, {
      cacheBust: true,
      pixelRatio: 2,
      backgroundColor: getComputedStyle(document.body).backgroundColor || "#0a0a0a",
      width: fullWidth,
      height: fullHeight,
      canvasWidth: fullWidth,
      canvasHeight: fullHeight,
      style: {
        maxHeight: "none",
        height: `${fullHeight}px`,
        width: `${fullWidth}px`,
        overflow: "visible",
      },
    });
  }, [targetRef, receiptRows, receiptTitle]);
  const handleSave = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try {
      const blob = await captureBlob();
      if (!blob) throw new Error("sem conteúdo");
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.download = `${fileName}.png`;
      link.href = url;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error("Não foi possível salvar a imagem. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }, [captureBlob, fileName, busy]);
  const handleCopy = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try {
      const blob = await captureBlob();
      if (!blob) throw new Error("sem conteúdo");
      if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) {
        throw new Error("Área de transferência não suportada");
      }
      await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
      toast.success("Imagem copiada — já pode colar em outro lugar.");
    } catch {
      toast.error("Não foi possível copiar a imagem. Tente 'Salvar Imagem'.");
    } finally {
      setBusy(false);
    }
  }, [captureBlob, busy]);
  return { busy, handleSave, handleCopy };
}

/** O botão de print onde ele ainda existe sozinho (popups de indicador e
 *  tooltip da Limpeza — telas sem linha de título para hospedar as ações). */
function ScreenshotButton(props: ScreenshotTarget) {
  const { busy, handleSave, handleCopy } = useScreenshotActions(props);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          disabled={busy}
          title="Tirar um print"
          aria-label="Tirar um print"
          className="inline-flex h-8 shrink-0 items-center justify-center rounded-[0.3rem] border-0 bg-transparent px-1.5 text-foreground/70 transition-colors hover:text-foreground disabled:opacity-50"
        >
          {busy ? <Loader2 className="size-3.5 animate-spin opacity-60" /> : <Camera className="size-3.5 opacity-60" />}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-[10rem]">
        <DropdownMenuItem onClick={handleSave}>
          <Download className="size-3.5 shrink-0" /> Salvar Imagem
        </DropdownMenuItem>
        <DropdownMenuItem onClick={handleCopy}>
          <Copy className="size-3.5 shrink-0" /> Copiar Imagem
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// O calendário de ocupação (antes uma aba própria, "calendario") passou a
// viver dentro do "resumo" (Dashboard) — ver <OccupancyPanel> logo abaixo
// dos cards, no bloco "view === 'resumo'". A rota /admin/dashboard/calendario
// agora só redireciona pra lá; não existe mais uma tela própria pra ela.
export type OperationView = "resumo" | "kanban" | "limpeza" | "registros";

/** Dias extras desenhados de cada lado do visor do calendário (virtualização). */
const CAL_OVERSCAN = 40;
const EMPTY_CELLS = { halves: [] as CellPart[], stays: [] as never[], junction: [] as boolean[], occ: [] as boolean[], segs: [] as never[] };
const EMPTY_LABELS = { bars: new Map(), singles: new Map(), blocks: new Map() } as const;

export function OperationWorkspace({ view }: { view: OperationView }) {
  const fitAnchorRef = useRef<HTMLDivElement>(null);
  const fitRows = useFitRowHeights(fitAnchorRef);
  // Desktop: "Imóveis livres" e "Em estadia" moram na barra de busca do calendário.
  const isLgPage = useIsLg();
  // Clique no push → `?janela=` → abre a janela certa (07/11/2026).
  const pushWin = usePushWindow();
  const pushSignal = (win: PushWindow) => (pushWin?.win === win ? pushWin.nonce : undefined);
  const engFn = useServerFn(getGuideEngagement);
  const batchListFn = useServerFn(listDashboardArrivalsBatch);
  // Listas pedidas no mesmo instante (abertura da tela, realtime, foco) viajam
  // numa ÚNICA chamada ao servidor: permissões e reconciliação rodam uma vez.
  type ListReq = { kind: "checkin" | "checkout"; range: "today" | "tomorrow" | "7d" | "all"; ownerId: string | null };
  const listQueueRef = useRef<
    Array<{ req: ListReq; resolve: (v: { rows: ArrivalRow[] }) => void; reject: (e: unknown) => void }>
  >([]);
  const listTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const batchListRef = useRef(batchListFn);
  batchListRef.current = batchListFn;
  const listFn = useCallback(({ data }: { data: ListReq }) => {
    return new Promise<{ rows: ArrivalRow[] }>((resolve, reject) => {
      listQueueRef.current.push({ req: data, resolve, reject });
      if (listTimerRef.current) return;
      listTimerRef.current = setTimeout(() => {
        listTimerRef.current = null;
        const queue = listQueueRef.current;
        listQueueRef.current = [];
        const byOwner = new Map<string, typeof queue>();
        for (const item of queue) {
          const k = item.req.ownerId ?? "";
          byOwner.set(k, [...(byOwner.get(k) ?? []), item]);
        }
        for (const [owner, items] of byOwner) {
          // MESMA LISTA PEDIDA VÁRIAS VEZES (bug de produção, 02/11/2026): a
          // mesma lista (ex.: check-in de hoje) entrava repetida no lote — 10
          // pedidos, e às vezes mais de 12, o teto do servidor; aí o lote INTEIRO
          // falhava e as colunas ficavam sem carregar. Cada lista única vai uma
          // vez só (e em pedaços de até 12); todos que pediram recebem a resposta.
          const uniq = new Map<string, { kind: ListReq["kind"]; range: ListReq["range"]; waiters: typeof items }>();
          for (const i of items) {
            const k = `${i.req.kind}|${i.req.range}`;
            const u = uniq.get(k);
            if (u) u.waiters.push(i);
            else uniq.set(k, { kind: i.req.kind, range: i.req.range, waiters: [i] });
          }
          const all = [...uniq.values()];
          for (let at = 0; at < all.length; at += 12) {
            const chunk = all.slice(at, at + 12);
            batchListRef
              .current({
                data: {
                  ownerId: owner || null,
                  requests: chunk.map((u) => ({ kind: u.kind, range: u.range })),
                },
              })
              .then((res) =>
                chunk.forEach((u, idx) => u.waiters.forEach((w) => w.resolve(res.results[idx] ?? { rows: [] }))),
              )
              .catch((e) => chunk.forEach((u) => u.waiters.forEach((w) => w.reject(e))));
          }
        }
      }, 15);
    });
  }, []);
  const upsertFn = useServerFn(upsertArrivalStatus);
  const advanceFn = useServerFn(advanceArrival);
  const updateDatesFn = useServerFn(updateGuestStayDates);
  const updateTimeFn = useServerFn(updateGuestArrivalTime);
  const qc = useQueryClient();
  const { impersonation } = useImpersonation();
  const activeOwnerId = impersonation?.userId ?? null;

  const concludedFn = useServerFn(listConcludedArrivals);
  const noShowFn = useServerFn(listNoShowArrivals);
  const markNoShowFn = useServerFn(markNoShow);
  const occupancyFn = useServerFn(getOccupancyBoard);
  const cleaningStatsFn = useServerFn(getCleaningStats);
  const earliestCleaningFn = useServerFn(getEarliestCleaningDate);
  const createTaskFn = useServerFn(createTask);
  const skipTaskOccurrenceFn = useServerFn(skipTaskOccurrence);

  const [range, setRange] = useState<"today" | "tomorrow" | "7d" | "all">("today");
  // Monta o calendário (a parte mais pesada) só depois que o resto do painel
  // já apareceu e o navegador ficou livre — a tela responde na hora.
  const [calendarReady, setCalendarReady] = useState(false);
  useEffect(() => {
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(() => startTransition(() => setCalendarReady(true)), { timeout: 800 });
      return () => w.cancelIdleCallback?.(id);
    }
    const t = window.setTimeout(() => startTransition(() => setCalendarReady(true)), 300);
    return () => window.clearTimeout(t);
  }, []);
  // Qual coluna do Kanban está ativa no mobile (lá o quadro vira abas — não
  // cabem as 5 colunas lado a lado). No desktop não é usado; as 5 colunas
  // aparecem todas ao mesmo tempo.
  const [mobileTab, setMobileTab] = useRestorableState<KanbanTab>("OperationWorkspace:OperationWorkspace:mobileTab", "checkin", { perInstance: true });
  // Largura das colunas do Kanban (desktop) — calculada de verdade a partir
  // do espaço disponível, não um número fixo. Cabe quantas colunas couberem
  // numa largura mínima confortável, e essas colunas esticam pra preencher o
  // espaço TODO, sem sobrar vão nem cortar a próxima coluna pela metade —
  // reage ao recolher/expandir o menu lateral e a mudanças de tela.
  // Mínima elevada de 240px para 320px (240 + 1/3 dela) — com 240px os cards
  // ficavam espremidos quando cabiam 5 colunas lado a lado; agora, se não
  // houver espaço pras 5 nessa largura, menos colunas aparecem (com scroll
  // horizontal), mas nenhuma fica mais estreita que 320px.
  const kanbanRowRef = useRef<HTMLDivElement>(null);
  /** Alvo do print no Operacional e na Limpeza: a página inteira. No Kanban o
   *  alvo continua sendo a fileira de colunas (kanbanRowRef). */
  const pageRef = useRef<HTMLDivElement>(null);
  const [kanbanColWidth, setKanbanColWidth] = useState(320);
  useLayoutEffect(() => {
    const el = kanbanRowRef.current;
    if (!el) return;
    const GAP = 12; // gap-3
    const MIN_COL = 320;
    const TOTAL_COLS = 7;
    function recalc() {
      const containerWidth = el!.clientWidth;
      if (containerWidth <= 0) return;
      let n = Math.floor((containerWidth + GAP) / (MIN_COL + GAP));
      n = Math.max(1, Math.min(TOTAL_COLS, n));
      const w = (containerWidth - (n - 1) * GAP) / n;
      setKanbanColWidth(Math.floor(w));
    }
    recalc();
    const ro = new ResizeObserver(recalc);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // "Detalhes da operação" aberto — UM ESTADO POR COLUNA, não compartilhado.
  // Se fosse um estado só pro quadro inteiro: rolar a coluna "Em Limpeza"
  // fecharia um card aberto em "Check-ins", mesmo sendo hóspedes e colunas
  // totalmente diferentes (ex.: mesmo imóvel com um hóspede saindo — em
  // limpeza — e outro chegando — em check-in — ao mesmo tempo). Cada coluna
  // só fecha o que está aberto NELA MESMA ao rolar.
  const [expandedByColumn, setExpandedByColumn] = useRestorableState<Record<KanbanTab, string | null>>("kanban:expanded", {
    checkin: null,
    future: null,
    checkout: null,
    stay: null,
    cleaning: null,
    done: null,
    no_show: null,
  }, { perInstance: true });
  // Card em ação (para feedback imediato no toque, sem travar o quadro inteiro).
  const [busyRowId, setBusyRowId] = useState<string | null>(null);
  // Confirmações das ações do menu "⋮" (janela padrão, sem `confirm` nativo).
  const [askConfirm, confirmDialog] = useConfirmDialog();
  // Confirmação de antecipação (card com data futura).
  const [confirmAdvance, setConfirmAdvance] = useState<{
    row: ArrivalRow;
    from: "checkin" | "stay" | "checkout" | "cleaning";
  } | null>(null);
  // Pergunta obrigatória ao concluir uma limpeza: qual tipo foi realizado
  // (normal/completa) — feita no momento do avanço, nunca configurada antes.
  // O valor escolhido é gravado (snapshot do preço vigente do imóvel) e
  // alimenta os cards "Limpezas Realizadas"/"Custo Total Limpeza".
  const [cleaningTypePrompt, setCleaningTypePrompt] = useRestorableState<{ row: ArrivalRow } | null>("OperationWorkspace:OperationWorkspace:cleaningTypePrompt", null, { perInstance: true });
  // Engagement window follows the kanban range: tomorrow/all map to 7d/30d.
  const engRange: "today" | "tomorrow" | "7d" | "30d" =
    range === "today" ? "today" : range === "tomorrow" ? "tomorrow" : range === "all" ? "30d" : "7d";

  // KPIs derivam das mesmas listas do kanban para garantir sincronia visual.

  // Rede de segurança contra divergência entre usuários: além do realtime
  // (canal "dash-live" abaixo), estas listas se atualizam sozinhas a cada 30s
  // e sempre que a aba volta ao foco — assim dois membros da equipe nunca
  // ficam vendo números diferentes por causa de um evento perdido.
  // Só dispara chamadas protegidas depois que o token existe no navegador.
  // Sem isso, ao abrir a tela (ou após a sessão expirar/sair) as chamadas
  // saem sem cabeçalho de autorização e o servidor responde "Unauthorized",
  // derrubando a tela.
  const authed = useHasSession() === true;
  const fallbackInterval = useFallbackInterval();
  const liveSync = {
    refetchInterval: fallbackInterval,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    enabled: authed,
  } as const;
  const engQ = useQuery({
    queryKey: ["dash-eng", engRange, activeOwnerId ?? "self"],
    queryFn: () => engFn({ data: { range: engRange, ownerId: activeOwnerId } }),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    ...liveSync,
  });
  const checkinListQ = useQuery({
    queryKey: ["dash-list", "checkin", range, activeOwnerId ?? "self"],
    queryFn: () => listFn({ data: { kind: "checkin", range, ownerId: activeOwnerId } }),
    staleTime: 10_000,
    placeholderData: keepPreviousData,
    ...liveSync,
  });
  const checkoutListQ = useQuery({
    queryKey: ["dash-list", "checkout", range, activeOwnerId ?? "self"],
    queryFn: async () => semPendentes(await listFn({ data: { kind: "checkout", range, ownerId: activeOwnerId } })),
    staleTime: 10_000,
    placeholderData: keepPreviousData,
    ...liveSync,
  });
  const tomorrowCheckinListQ = useQuery({
    queryKey: ["dash-list", "checkin", "tomorrow", activeOwnerId ?? "self", "top-card"],
    queryFn: () => listFn({ data: { kind: "checkin", range: "tomorrow", ownerId: activeOwnerId } }),
    staleTime: 10_000,
    placeholderData: keepPreviousData,
    ...liveSync,
  });
  const tomorrowCheckoutListQ = useQuery({
    queryKey: ["dash-list", "checkout", "tomorrow", activeOwnerId ?? "self", "top-card"],
    queryFn: async () => semPendentes(await listFn({ data: { kind: "checkout", range: "tomorrow", ownerId: activeOwnerId } })),
    staleTime: 10_000,
    placeholderData: keepPreviousData,
    ...liveSync,
  });

  // Pedido explícito: no Kanban, o antigo seletor "Hoje/Amanhã/7 dias/Todos"
  // virou o mesmo botão "Filtros" (Período/Cidade/Proprietário) do
  // Dashboard/Limpeza — só que aqui ele filtra as LISTAS do próprio quadro,
  // não o `range` acima (que continua fixo em "hoje" e só alimenta os
  // cards do Dashboard, como confirmado explicitamente — o Dashboard deve
  // manter só as informações que já estão nos cards, sem o seletor).
  // Por isso o Kanban busca TODAS as reservas (sem janela de tempo) e
  // filtra no cliente por período/cidade/proprietário mais abaixo.
  const kanbanCheckinListQ = useQuery({
    queryKey: ["dash-list", "checkin", "all", activeOwnerId ?? "self", "kanban-filtros"],
    queryFn: () => listFn({ data: { kind: "checkin", range: "all", ownerId: activeOwnerId } }),
    staleTime: 10_000,
    placeholderData: keepPreviousData,
    ...liveSync,
    enabled: authed && view === "kanban",
  });
  const kanbanCheckoutListQ = useQuery({
    queryKey: ["dash-list", "checkout", "all", activeOwnerId ?? "self", "kanban-filtros"],
    queryFn: async () => semPendentes(await listFn({ data: { kind: "checkout", range: "all", ownerId: activeOwnerId } })),
    staleTime: 10_000,
    placeholderData: keepPreviousData,
    ...liveSync,
    enabled: authed && view === "kanban",
  });
  // Concluídos / Não Compareceu: o servidor devolve os cards mais recentes
  // (limite padrão). Os campos de busca que ficavam no topo de cada coluna
  // saíram (pedido explícito, 16/10/2026) — a busca passa a ser única, no
  // calendário; as colunas listam direto.
  const concludedQ = useQuery({
    queryKey: ["dash-list", "concluded", activeOwnerId ?? "self"],
    queryFn: () => concludedFn({ data: { ownerId: activeOwnerId } }),
    staleTime: 10_000,
    placeholderData: keepPreviousData,
    ...liveSync,
    enabled: authed && view === "kanban",
  });
  const noShowQ = useQuery({
    queryKey: ["dash-list", "no_show", activeOwnerId ?? "self"],
    queryFn: () => noShowFn({ data: { ownerId: activeOwnerId } }),
    staleTime: 10_000,
    placeholderData: keepPreviousData,
    enabled: authed && view === "kanban",
  });
  // Filtros de Período/Proprietário/Cidade — controlam TANTO a agenda de
  // ocupação quanto os cards "Limpezas Realizadas"/"Custo Total Limpeza"
  // logo acima dela (pedido explícito: os filtros afetam os dois). Sem
  // período escolhido (null), cada um usa seu próprio padrão: a agenda
  // mostra os 21 dias a partir de hoje (como sempre foi) e os cards de
  // limpeza somam só "Hoje" (mesmo padrão "tempo real" dos outros KPIs) —
  // só divergem quando o usuário escolhe um período explícito, aí os dois
  // passam a usar exatamente o intervalo escolhido.
  const [periodRange, setPeriodRange] = useRestorableState<{ start: string; end: string } | null>(`op:${view}:periodRange`, null);
  const [ownerFilters, setOwnerFilters] = useRestorableState<string[]>(`op:${view}:ownerFilters`, []);
  const [cityFilters, setCityFilters] = useRestorableState<string[]>(`op:${view}:cityFilters`, []);
  // Filtro de Prestador (pedido explícito, 23/09/2026) — mesmo estado
  // compartilhado do Proprietário/Cidade acima: um só, usado no Kanban, na
  // aba Limpeza e no calendário de ocupação (os 3 lugares onde o mesmo
  // `CalendarFiltersButton` aparece). A regra de contagem NÃO é uniforme:
  // limpezas REALIZADAS contam por quem concluiu (`getCleaningStats`,
  // `providerNames`), limpezas PREVISTAS (Kanban/calendário) contam pelo
  // prestador vinculado ao imóvel (`providerName` de `getOccupancyBoard`,
  // ver `propertyProviderById`/`matchesKanbanOwnerCity` mais abaixo).
  const [providerFilters, setProviderFilters] = useRestorableState<string[]>(`op:${view}:providerFilters`, []);
  const cleaningBoardQ = useCleaningBoard();
  // Filtro de Imóveis (pedido explícito, 26/09/2026) — ids, aba Limpeza.
  const [propertyFilters, setPropertyFilters] = useRestorableState<string[]>(`op:${view}:propertyFilters`, []);
  // Filtro de SITUAÇÃO da aba Serviços (23/10/2026): `null` = todas.
  const [serviceSituation, setServiceSituation] = useRestorableState<string | null>(`op:${view}:serviceSituation`, null);
  // Busca da linha "buscar + ações" (Kanban/Limpeza) — zera ao trocar de aba.
  const [opSearch, setOpSearch] = useState("");
  useEffect(() => setOpSearch(""), [view]);
  const hasCustomFilters =
    !!periodRange ||
    ownerFilters.length > 0 ||
    cityFilters.length > 0 ||
    providerFilters.length > 0 ||
    propertyFilters.length > 0;
  function clearAllFilters() {
    setPeriodRange(null);
    setOwnerFilters([]);
    setCityFilters([]);
    setProviderFilters([]);
    setPropertyFilters([]);
    setServiceSituation(null);
  }

  // O calendário de ocupação é SEMPRE o completo (16/10/2026): o período de
  // outras abas não encolhe mais o quadro — o ícone "Ir para" só rola.
  const occStart = todayISOSaoPaulo();
  /**
   * QUANTOS DIAS BUSCAR (pedido explícito, 18/09/2026: "se couberem mais dias
   * dentro da visão respeitando a regra anti corte, é para colocar") — depois
   * substituído pelo calendário COMPLETO (15–16/10/2026): sem período o
   * servidor devolve da primeira à última reserva e o quadro rola na
   * horizontal; as colunas ficam sempre no tamanho certo (anti-corte).
   *
   * Com filtro de período, quem manda é o período escolhido.
   */
  const occDays = 21;
  const occupancyQ = useQuery({
    // CALENDÁRIO COMPLETO (pedido explícito, 15–16/10/2026): sem período
    // escolhido o servidor devolve da PRIMEIRA reserva (passado) à ÚLTIMA
    // (futuro); com período, só o período.
    queryKey: ["dash-occupancy", activeOwnerId ?? "self", occStart, "full"],
    queryFn: () =>
      occupancyFn({
        data: { ownerId: activeOwnerId, days: occDays, start: occStart, fullRange: true },
      }),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    ...liveSync,
  });

  // Propriedades (id/nome/cidade/proprietário) já vêm da própria agenda —
  // reaproveitadas aqui pra montar as opções dos filtros e resolver quais
  // property_id batem com Proprietário/Cidade selecionados (pra filtrar
  // tanto a tabela da agenda quanto os cards de limpeza abaixo).
  const occupancyProperties: Array<{
    id: string;
    name: string;
    city: string | null;
    ownerName?: string | null;
    providerName?: string | null;
  }> = occupancyQ.data?.properties ?? [];
  /* CONTA SEM IMÓVEIS (onboarding, mockups de 05/12/2026): a lista completa da conta voltou vazia.
     O Dashboard vira só o calendário com a mensagem amigável — sem "Operação do Dia" e sem os
     indicadores zerados; o cartão de onboarding (acima, no layout) é o que guia a pessoa. */
  const accountEmpty =
    view === "resumo" && occupancyQ.isSuccess && !occupancyQ.isPlaceholderData && occupancyProperties.length === 0;
  const ownerOptions = useMemo(() => {
    const names: string[] = occupancyProperties.map((p) => p.ownerName).filter((v): v is string => !!v);
    return Array.from(new Set(names)).sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [occupancyProperties]);
  // Linha de apoio sob cada proprietário no filtro (mockup aprovado,
  // 23/09/2026): a(s) cidade(s) dos imóveis dele.
  const ownerSubtitles = useMemo(() => {
    const byOwner = new Map<string, Set<string>>();
    for (const p of occupancyProperties) {
      if (!p.ownerName) continue;
      const set = byOwner.get(p.ownerName) ?? new Set<string>();
      if (p.city) set.add(p.city);
      byOwner.set(p.ownerName, set);
    }
    const out: Record<string, string> = {};
    for (const [owner, cities] of byOwner) {
      const list = Array.from(cities).sort((a, b) => a.localeCompare(b, "pt-BR"));
      if (list.length) out[owner] = list.join(", ");
    }
    return out;
  }, [occupancyProperties]);
  const cityOptions = useMemo(() => {
    const names: string[] = occupancyProperties.map((p) => p.city).filter((v): v is string => !!v);
    return Array.from(new Set(names)).sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [occupancyProperties]);
  // Opções do filtro de Prestador — nome do prestador vinculado a cada
  // imóvel, mais o sentinela "Sem prestador informado" quando existir algum
  // imóvel sem vínculo (mockup aprovado, 23/09/2026, opção em itálico).
  const providerOptions = useMemo(() => {
    const names: string[] = occupancyProperties.map((p) => p.providerName).filter((v): v is string => !!v);
    const opts = Array.from(new Set(names)).sort((a, b) => a.localeCompare(b, "pt-BR"));
    if (occupancyProperties.some((p) => !p.providerName)) opts.push(NO_PROVIDER_LABEL);
    return opts;
  }, [occupancyProperties]);
  // Linha de apoio sob cada prestador (cidade dos imóveis dele + quantos
  // imóveis) — mesmo padrão de `ownerSubtitles` acima.
  const providerSubtitles = useMemo(() => {
    const byProvider = new Map<string, { cities: Set<string>; count: number }>();
    for (const p of occupancyProperties) {
      const key = p.providerName ?? NO_PROVIDER_LABEL;
      const entry = byProvider.get(key) ?? { cities: new Set<string>(), count: 0 };
      if (p.city) entry.cities.add(p.city);
      entry.count += 1;
      byProvider.set(key, entry);
    }
    const out: Record<string, string> = {};
    for (const [provider, { cities, count }] of byProvider) {
      const cityList = Array.from(cities)
        .sort((a, b) => a.localeCompare(b, "pt-BR"))
        .join(", ");
      const imoveis = `${count} imóvel${count === 1 ? "" : "eis"}`;
      out[provider] = cityList ? `${cityList} · ${imoveis}` : imoveis;
    }
    return out;
  }, [occupancyProperties]);
  // Opções do filtro de Imóveis (aba Limpeza): nome + proprietário embaixo.
  const propertyOptions = useMemo(
    () =>
      [...occupancyProperties]
        .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
        .map((p) => ({ value: p.id, label: p.name, sublabel: p.ownerName ?? p.city ?? null })),
    [occupancyProperties],
  );
  const matchesOwnerCity = useCallback(
    (p: { id?: string; ownerName?: string | null; city?: string | null }) =>
      (propertyFilters.length === 0 || (!!p.id && propertyFilters.includes(p.id))) &&
      (ownerFilters.length === 0 || (p.ownerName && ownerFilters.includes(p.ownerName))) &&
      (cityFilters.length === 0 || (p.city && cityFilters.includes(p.city))) &&
      (!opSearch.trim() ||
        searchScore(opSearch, [[(p as { name?: string }).name, 3], [p.ownerName, 2.5], [p.city, 1.5]]) > 0),
    [ownerFilters, cityFilters, propertyFilters, opSearch],
  );
  // Prestador é aplicado SÓ para o calendário/Kanban (vínculo do imóvel) —
  // nunca entra em `cleaningStatsPropertyIds` abaixo, que continua só
  // Proprietário/Cidade: o filtro de Prestador das limpezas REALIZADAS é
  // outro (por quem concluiu, enviado à parte como `providerNames`).
  const matchesProvider = useCallback(
    (p: { providerName?: string | null }) =>
      providerFilters.length === 0 ||
      (p.providerName ? providerFilters.includes(p.providerName) : providerFilters.includes(NO_PROVIDER_LABEL)),
    [providerFilters],
  );
  const filteredOccupancyProperties = useMemo(
    () => occupancyProperties.filter(matchesOwnerCity),
    [occupancyProperties, matchesOwnerCity],
  );
  const calendarProperties = useMemo(
    () => filteredOccupancyProperties.filter(matchesProvider),
    [filteredOccupancyProperties, matchesProvider],
  );
  // Linhas do calendário: cada anúncio gêmeo aparece separado, logo abaixo do
  // anúncio principal (como no PriceLabs), espelhando as mesmas estadias.
  const occupancyTwinRows = occupancyQ.data?.twinRows;
  const calendarRows = useMemo(() => {
    const twins = occupancyTwinRows ?? [];
    if (!twins.length) return calendarProperties;
    return calendarProperties.flatMap((p) => [p, ...twins.filter((t) => t.twinOf === p.id)]);
  }, [calendarProperties, occupancyTwinRows]);
  /* ANÚNCIOS GÊMEOS (31/10/2026): a reserva real (hóspede, valor, histórico, cores) aparece SÓ no anúncio em que foi
     realizada (room type / listing do payload da Channex). No outro anúncio o mesmo período vira "Bloqueado" —
     bloqueio automático da sincronização, sem dados do hóspede e sem permissão de liberar. Sem origem conhecida
     no payload, a reserva fica no anúncio principal e o gêmeo recebe o bloqueio. */
  const calendarStays = useMemo(() => {
    const base = occupancyQ.data?.stays ?? [];
    const twins = occupancyTwinRows ?? [];
    if (!twins.length) return base;
    const twinsOf = new Map<string, typeof twins>();
    for (const t of twins) twinsOf.set(t.twinOf, [...(twinsOf.get(t.twinOf) ?? []), t]);
    const asTwinBlock = <T extends (typeof base)[number]>(s: T, propertyId: string, originId: string): T => ({
      ...s,
      propertyId,
      reservationId: null,
      amount: null,
      currency: null,
      guest: "Bloqueado",
      blocked: true,
      twinBlock: true,
      twinOriginId: originId,
      checkinDone: false,
      checkoutDone: false,
    });
    const out: typeof base = [];
    for (const s of base) {
      const ts = twinsOf.get(s.propertyId);
      if (s.blocked) {
        // BLOQUEIO MANUAL (03/11/2026): vale para o imóvel inteiro — aparece na hora em TODAS as linhas de anúncio
        // (principal e gêmeos), seja qual for a linha em que foi criado (o servidor grava no imóvel real).
        // É uma cópia comum (não `twinBlock`): continua sendo bloqueio manual e se libera/altera de qualquer linha.
        // Bloqueio que já é espelho de reserva do gêmeo (`twinBlock`) nunca é espelhado de novo.
        out.push(s);
        if (ts && !(s as { twinBlock?: boolean }).twinBlock) for (const t of ts) out.push({ ...s, propertyId: t.id });
        continue;
      }
      if (!ts) {
        out.push(s);
        continue;
      }
      const owner = ts.find(
        (t) =>
          (!!s.roomTypeId && s.roomTypeId === t.twinRoomTypeId) || (!!s.listingId && s.listingId === t.twinListingId),
      );
      if (owner) {
        // Realizada no anúncio gêmeo: a barra real vai para a linha dele; o principal e os demais gêmeos ficam bloqueados.
        out.push(asTwinBlock(s, s.propertyId, owner.id));
        for (const t of ts) out.push(t.id === owner.id ? { ...s, propertyId: t.id } : asTwinBlock(s, t.id, owner.id));
      } else {
        out.push(s);
        for (const t of ts) out.push(asTwinBlock(s, t.id, s.propertyId));
      }
    }
    return out;
  }, [occupancyQ.data?.stays, occupancyTwinRows]);
  // Filtros movem a página inteira (cards, gráficos, aprovação, ranking),
  // inclusive prestador; lista vazia = nada encontrado (não "todos").
  const cleaningStatsPropertyIds = useMemo(
    () =>
      ownerFilters.length > 0 || cityFilters.length > 0 || propertyFilters.length > 0 || providerFilters.length > 0 || !!opSearch.trim()
        ? calendarProperties.map((p) => p.id)
        : undefined,
    [ownerFilters, cityFilters, propertyFilters, providerFilters, opSearch, calendarProperties],
  );
  /**
   * OS CARDS LEEM EXATAMENTE O MESMO INTERVALO DOS GRÁFICOS (pedido explícito,
   * 21/09/2026: "os cards não estão contabilizando corretamente").
   *
   * Antes os cards olhavam só o DIA DE HOJE quando não havia período
   * escolhido, enquanto os gráficos/ranking já mostravam os últimos 7 dias —
   * daí "0 limpezas" em cima de um gráfico com 14. Agora é uma janela só:
   * período escolhido, ou os últimos 7 dias.
   */
  /**
   * PERÍODO PERSONALIZADO MANDA NA LIMPEZA (pedido explícito, 23/09/2026:
   * "ao selecionar um período personalizado, a página deve obedecer esse
   * período acima do filtro fixo limpezas realizadas 7d / limpezas previstas
   * 7d").
   *
   * Com período escolhido, o interruptor "últimos 7d / próximos 7d" deixa de
   * valer e a tela mostra o período inteiro, dividido pelo dia de hoje:
   *   · até hoje  → limpezas REALIZADAS (concluídas, `getCleaningStats`);
   *   · de hoje em diante → limpezas PREVISTAS (checkouts ainda pendentes,
   *     mesma base da janela "próximos 7d").
   * Hoje entra nas duas pontas: o que já foi concluído hoje é realizado, o
   * checkout de hoje ainda pendente é previsto. Nos gráficos as duas partes
   * saem em cores diferentes (pedido explícito: "passado + previsão,
   * separando por cores").
   */
  const cleaningToday = todayISOSaoPaulo();
  const cleaningPeriod = periodRange
    ? {
        start: periodRange.start,
        end: periodRange.end,
        hasPast: periodRange.start <= cleaningToday,
        hasFuture: periodRange.end >= cleaningToday,
      }
    : null;
  // A parte "realizada" do período nunca passa de hoje: depois de hoje não
  // existe limpeza concluída, e é ali que a previsão assume.
  const cleaningStatsRange = periodRange
    ? {
        start: periodRange.start,
        end: periodRange.end < cleaningToday ? periodRange.end : cleaningToday,
      }
    : {
        start: addDaysISO(cleaningToday, -6) ?? cleaningToday,
        end: cleaningToday,
      };
  // Período todo no futuro: não há o que buscar de realizado.
  const cleaningStatsEnabled = !cleaningPeriod || cleaningPeriod.hasPast;
  // "Período 10/09 a 20/09" — título da tela e selo no lugar do interruptor.
  const cleaningPeriodLabel = cleaningPeriod
    ? `Período ${format(parseISODateLocal(cleaningPeriod.start), "dd/MM", { locale: ptBR })} a ${format(
        parseISODateLocal(cleaningPeriod.end),
        "dd/MM",
        { locale: ptBR },
      )}`
    : "";
  const cleaningStatsQ = useQuery(cleaningStatsQueryOptions({
    queryKey: [
      "dash-cleaning-stats",
      activeOwnerId ?? "self",
      cleaningStatsRange.start,
      cleaningStatsRange.end,
      cleaningStatsPropertyIds?.join(",") ?? "",
      providerFilters.join(","),
    ],
    queryFn: () =>
      cleaningStatsFn({
        data: {
          ownerId: activeOwnerId,
          rangeStart: cleaningStatsRange.start,
          rangeEnd: cleaningStatsRange.end,
          propertyIds: cleaningStatsPropertyIds,
          providerNames: providerFilters.length > 0 ? providerFilters : undefined,
        },
      }),
    // Só a aba Serviços mostra estes números: não pesa a abertura do Operacional.
    enabled: authed && view === "limpeza" && cleaningStatsEnabled,
  }));
  // Um único observador e estado de carregamento para cards e gráficos.
  const cleaningTrendQ = cleaningStatsQ;
  // Período todo no futuro não deve incluir realizadas do cache.
  const cleaningStatsData = cleaningStatsEnabled ? cleaningStatsQ.data : undefined;
  const cleaningTrendData = cleaningStatsData;
  // Completas aguardando aprovação no período dos cards — ficam FORA dos
  // totais e aparecem só como aviso embaixo deles.
  const pendingApproval = cleaningStatsData?.pendingApproval ?? { count: 0, totalCents: 0 };

  /**
   * SERVIÇOS EXTRAS (aba Serviços, 23/10/2026): tudo que foi resolvido e NÃO é
   * limpeza — manutenção, danos, outro e as situações criadas pelo usuário.
   * Mesma janela, mesmos imóveis e mesma regra de visibilidade da limpeza (o
   * servidor recorta por vínculo). O recorte por SITUAÇÃO é feito aqui no
   * cliente, para o filtro trocar tudo na hora, sem nova ida ao servidor.
   */
  const extrasFn = useServerFn(getServiceExtras);
  const extrasQ = useQuery({
    queryKey: [
      "dash-service-extras",
      activeOwnerId ?? "self",
      cleaningStatsRange.start,
      cleaningStatsRange.end,
      cleaningStatsPropertyIds?.join(",") ?? "",
    ],
    queryFn: () =>
      extrasFn({
        data: {
          ownerId: activeOwnerId,
          rangeStart: cleaningStatsRange.start,
          rangeEnd: cleaningStatsRange.end,
          propertyIds: cleaningStatsPropertyIds,
        },
      }),
    enabled: authed && view === "limpeza" && cleaningStatsEnabled,
    staleTime: 30_000,
  });

  // Uma única rotina de recarga, com "debounce": evita disparar 4-5 requisições
  // seguidas (mutação + eventos em tempo real) — o que deixava o app lento no celular.
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refreshDashboard = useCallback(
    (delay = 120) => {
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
      refreshTimer.current = setTimeout(() => {
        qc.invalidateQueries({
          predicate: (q) => {
            const k = q.queryKey[0];
            return (
              k === "dash-list" ||
              k === "dash-eng" ||
              k === "dash-occupancy" ||
              k === "dash-cleaning-stats" ||
              k === "dash-service-extras" ||
              k === CLEANING_APPROVALS_KEY
            );
          },
          refetchType: "active",
        });
      }, delay);
    },
    [qc],
  );
  useEffect(
    () => () => {
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
    },
    [],
  );

  type UpsertPayload = {
    logId?: string;
    reservationId?: string;
    kind: "checkin" | "checkout";
    note?: string | null;
    arrivalTimeOverride?: string | null;
    arrivalDateOverride?: string | null;
  };
  const upsert = useMutation({
    mutationFn: (v: UpsertPayload) => upsertFn({ data: v }),
    onSuccess: () => {
      refreshDashboard();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Falha ao atualizar."),
    onSettled: () => setBusyRowId(null),
  });

  const advance = useMutation({
    mutationFn: (v: {
      logId?: string;
      reservationId?: string;
      from: "checkin" | "stay" | "checkout" | "cleaning";
      cleaningType?: "normal" | "completa";
      skipCleaning?: boolean;
    }) => advanceFn({ data: v }),
    // Sem debounce aqui: o card já se moveu de forma otimista no clique, e a
    // recarga acontece assim que o servidor confirma — esperar 600s+ dava a
    // impressão de que o botão "não respondia".
    onSuccess: (res, v) => {
      refreshDashboard(0);
      // A etapa já tinha sido concluída por outra pessoa/IA (tela desatualizada): o servidor não reescreve
      // nada e a tela avisa quem fez e quando, em vez de fingir que foi este clique.
      const r = res as { alreadyDone?: boolean; doneAt?: string | null; doneNote?: string | null } | undefined;
      if (r?.alreadyDone) {
        const etapa =
          v.from === "checkin" ? "check-in" : v.from === "cleaning" || v.skipCleaning ? "limpeza" : "check-out";
        const hora = r.doneAt
          ? new Date(r.doneAt).toLocaleTimeString("pt-BR", {
              hour: "2-digit",
              minute: "2-digit",
              timeZone: "America/Sao_Paulo",
            })
          : null;
        toast.info(`Este ${etapa} já estava concluído`, {
          description: [r.doneNote, hora ? `às ${hora}` : null].filter(Boolean).join(" ") || undefined,
        });
      }
    },
    onError: (e) => {
      toast.error(e instanceof Error ? e.message : "Falha ao avançar card.");
      refreshDashboard(0);
    },
    onSettled: () => setBusyRowId(null),
  });

  const revertFn = useServerFn(revertArrival);
  const revert = useMutation({
    mutationFn: (v: {
      logId?: string;
      reservationId?: string;
      from: "checkout" | "stay" | "cleaning" | "done" | "no_show" | "skip_stay";
    }) => revertFn({ data: v }),
    onSuccess: () => {
      refreshDashboard();
      toast.success("Check desfeito.");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Falha ao desfazer."),
    onSettled: () => setBusyRowId(null),
  });

  const noShow = useMutation({
    mutationFn: (v: { logId?: string; reservationId?: string }) => markNoShowFn({ data: v }),
    // A mensagem e o "Desfazer" saem de quem chamou (notifyAction).
    onSuccess: () => {
      refreshDashboard();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Falha ao marcar não compareceu."),
    onSettled: () => setBusyRowId(null),
  });

  const updateDates = useMutation({
    mutationFn: (v: { logId: string; checkinDate?: string; checkoutDate?: string | null }) =>
      updateDatesFn({ data: v }),
    // A mensagem e o "Desfazer" saem de quem chamou (notifyAction).
    onSuccess: () => {
      refreshDashboard();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Falha ao atualizar datas."),
    onSettled: () => setBusyRowId(null),
  });

  const updateTime = useMutation({
    mutationFn: (v: { logId: string; time: string | null }) => updateTimeFn({ data: v }),
    onSuccess: () => {
      refreshDashboard();
      toast.success("Horário atualizado.");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Falha ao atualizar horário."),
    onSettled: () => setBusyRowId(null),
  });

  function statusTarget(row: ArrivalRow): Pick<UpsertPayload, "logId" | "reservationId"> {
    const logId = /^[0-9a-f-]{36}$/i.test(row.logId) ? row.logId : undefined;
    const reservationId = row.reservationId ?? (row.logId.startsWith("ical:") ? row.logId.slice(5) : null);
    return { ...(logId ? { logId } : {}), ...(reservationId ? { reservationId } : {}) };
  }

  /**
   * Atualização otimista: o card muda de coluna instantaneamente no cache,
   * antes do servidor responder. O refresh em segundo plano corrige depois.
   */
  const patchList = useCallback(
    (listKind: "checkin" | "checkout", patch: (rows: ArrivalRow[]) => ArrivalRow[]) => {
      qc.setQueriesData<{ rows: ArrivalRow[] } | undefined>(
        { predicate: (q) => q.queryKey[0] === "dash-list" && q.queryKey[1] === listKind },
        (old) => (old?.rows ? { ...old, rows: patch(old.rows) } : old),
      );
    },
    [qc],
  );

  /**
   * Cards "fixados" no popup aberto: SÓ ajustes de data/horário previsto
   * seguram o card na lista até o usuário fechar o popup no "X". Qualquer
   * outra ação (check, não compareceu, limpeza não será realizada, desfazer)
   * tira o card da tela na hora.
   */
  const [pinnedRowIds, setPinnedRowIds] = useState<ReadonlySet<string>>(() => new Set());
  const pinRow = useCallback((id: string) => {
    setPinnedRowIds((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
  }, []);
  const unpinRow = useCallback((id: string) => {
    setPinnedRowIds((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }, []);

  const optimisticMove = useCallback(
    (row: ArrivalRow, from: "checkin" | "stay" | "checkout" | "cleaning" | "done") => {
      const id = row.logId;
      const setStatus = (rows: ArrivalRow[], status: "pending" | "done") =>
        rows.map((r) => (r.logId === id ? { ...r, status } : r));
      if (from === "checkin") patchList("checkin", (rows) => setStatus(rows, "done"));
      // "Em Estadia" → confirma o check-out: o card sai da lista de chegadas e
      // passa a viver na esteira de saída/limpeza.
      else if (from === "stay") patchList("checkin", (rows) => rows.filter((r) => r.logId !== id));
      else if (from === "checkout") patchList("checkout", (rows) => setStatus(rows, "done"));
      else if (from === "cleaning") patchList("checkout", (rows) => rows.filter((r) => r.logId !== id));
    },
    [patchList],
  );

  function runAdvance(
    row: ArrivalRow,
    from: "checkin" | "stay" | "checkout" | "cleaning",
    cleaningType?: "normal" | "completa",
    skipCleaning?: boolean,
  ) {
    const target = statusTarget(row);
    if (!target.logId && !target.reservationId) {
      toast.error("Não foi possível identificar esse card. Atualize a página e tente novamente.");
      return;
    }
    setBusyRowId(row.logId);
    // Ação de esteira: o card não fica mais preso na lista aberta.
    unpinRow(row.logId);

    // Cancela buscas em andamento ANTES do patch otimista: sem isso, uma
    // recarga já disparada (30s/foco) podia terminar depois do clique e
    // reescrever o cache com o estado antigo — o card "voltava" e só sumia na
    // próxima recarga, dando a sensação de lentidão.
    qc.cancelQueries({ predicate: (q) => q.queryKey[0] === "dash-list" });
    if (skipCleaning) {
      // "Limpeza não será realizada": sai da esteira na hora (vai direto pra
      // Concluídos, sem passar por Em Limpeza).
      patchList("checkout", (rows) => rows.filter((r) => r.logId !== row.logId));
      patchList("checkin", (rows) => rows.filter((r) => r.logId !== row.logId));
    } else {
      optimisticMove(row, from);
    }
    // Finalizar Limpeza: grava no aparelho e a fila entrega com retentativa,
    // mesmo com 4G oscilando ou app fechado (`stage-outbox.ts`).
    const viaFila = from === "cleaning" && !skipCleaning;
    if (viaFila) {
      setBusyRowId(null);
      void enfileirarEtapa({
        rowId: row.logId,
        ...target,
        from: "cleaning",
        ...(cleaningType ? { cleaningType } : {}),
        rotulo: row.propertyName ?? "Limpeza",
      });
    } else {
      advance.mutate({
        ...target,
        from,
        ...(cleaningType ? { cleaningType } : {}),
        ...(skipCleaning ? { skipCleaning: true } : {}),
      });
    }
    // Feedback padrão do produto: mensagem no topo + "Desfazer" por 5s.
    // Desfazer precisa devolver o card à coluna de ORIGEM. No atalho
    // "Limpeza não será realizada" o check-out é marcado como feito mesmo
    // quando o card ainda estava em Estadia/Checkouts pendentes — por isso o
    // undo é escolhido pela origem, e não sempre "done" (que deixava o card
    // em Em Limpeza).
    const stageAfter: "stay" | "checkout" | "cleaning" | "done" | "skip_stay" = skipCleaning
      ? from === "stay"
        ? "skip_stay"
        : from === "checkout"
          ? "cleaning"
          : "done"
      : from === "checkin"
        ? "stay"
        : from === "stay"
          ? "checkout"
          : from === "checkout"
            ? "cleaning"
            : "done";
    const message = skipCleaning
      ? "Limpeza não será realizada — card concluído."
      : from === "checkin"
        ? "Check-in confirmado."
        : from === "stay"
          ? "Check-out confirmado."
          : from === "checkout"
            ? "Liberado à limpeza."
            : "Limpeza concluída.";
    notifyAction(message, () => {
      if (viaFila) {
        void cancelarEtapa(row.logId).then((naFila) => {
          if (naFila) {
            refreshDashboard(0);
            return;
          }
          setBusyRowId(row.logId);
          revert.mutate({ ...target, from: stageAfter });
        });
        return;
      }
      setBusyRowId(row.logId);
      revert.mutate({ ...target, from: stageAfter });
    });
  }

  /**
   * Antecipar um card com data futura (ex.: "Checkouts amanhã") é uma ação
   * fora do fluxo normal — antes ela acontecia no primeiro clique e o card
   * simplesmente sumia da tela. Agora pede confirmação explícita e, ao
   * confirmar, o card segue para o status correto (Em Limpeza).
   */
  function handleAdvance(row: ArrivalRow, from: "checkin" | "stay" | "checkout" | "cleaning") {
    // Concluir uma limpeza (07/11/2026): só pergunta o tipo quando o imóvel
    // tem normal E completa; com um tipo só conclui direto nele, sem nenhum
    // conclui sem tipo (`cleaningAdvanceDecision`). A escolha alimenta o
    // snapshot de preço gravado no servidor.
    if (from === "cleaning") {
      const decision = cleaningAdvanceDecision(row);
      if (decision.ask) setCleaningTypePrompt({ row });
      else runAdvance(row, "cleaning", decision.cleaningType);
      return;
    }
    // O card já pede confirmação de antecipação de check-out; aqui só o
    // check-in em data futura precisa do diálogo do quadro.
    if (from === "checkin" && row.date > todayISO) {
      setConfirmAdvance({ row, from });
      return;
    }
    runAdvance(row, from);
  }

  function handleEditTime(row: ArrivalRow, k: "checkin" | "checkout", time: string | null) {
    const prev = row.arrivalTimeOverride ?? null;
    setBusyRowId(row.logId);
    // Só ajuste de horário/data previstos segura o card na lista aberta.
    pinRow(row.logId);

    // Otimista: o campo já mostra o novo horário na hora — o servidor só
    // confirma em segundo plano (mesmo racional do optimisticMove acima).
    patchList(k, (rows: ArrivalRow[]) =>
      rows.map((r) => (r.logId === row.logId ? { ...r, arrivalTimeOverride: time } : r)),
    );
    upsert.mutate({ ...statusTarget(row), kind: k, arrivalTimeOverride: time });
    notifyAction(time ? `Horário previsto atualizado para ${time}.` : "Horário previsto removido.", () => {
      setBusyRowId(row.logId);
      patchList(k, (rows: ArrivalRow[]) =>
        rows.map((r) => (r.logId === row.logId ? { ...r, arrivalTimeOverride: prev } : r)),
      );
      upsert.mutate({ ...statusTarget(row), kind: k, arrivalTimeOverride: prev });
    });
  }

  // Realtime — sincroniza kanban, pendências e KPIs sem precisar recarregar a
  // página quando alguém da equipe dá um "check", muda horário, conclui uma
  // pendência, cria um registro ou uma reserva chega do Airbnb.
  //
  // Duas coisas que faltavam e faziam o "às vezes reflete, às vezes não":
  //  · pendências/conclusões/registros/imóveis não eram escutados aqui;
  //  · quando a conexão ao vivo caía (celular bloqueado, rede oscilando,
  //    token renovado), ninguém reconectava nem buscava o que passou.
  useEffect(() => {
    /* UMA JANELA DE COALESCÊNCIA (120 ms, a mesma do `refreshDashboard` e do
       LiveSync), no lugar de invalidar a cada evento: uma sincronização que
       grava 30 reservas disparava 30 eventos e, por evento, `dash-eng` e
       `dash-occupancy` eram invalidados NA HORA (e de novo pelo
       `refreshDashboard`, que já os inclui) — cada invalidação cancelava a
       busca em andamento e começava outra (peso desnecessário no celular). Agora
       o primeiro evento agenda UMA recarga e os seguintes entram nela; o
       conjunto de queries recarregadas é exatamente o mesmo de antes. */
    let janela: ReturnType<typeof setTimeout> | null = null;
    const invalidate = () => {
      if (janela) return;
      janela = setTimeout(() => {
        janela = null;
        refreshDashboard(0);
        qc.invalidateQueries({ queryKey: ["dash-tasks"], refetchType: "active" });
      }, 120);
    };

    const TABELAS = [
      "guide_access_logs",
      "guest_arrival_status",
      "property_reservations",
      "tasks",
      "task_completions",
      "reservation_records",
      "properties",
    ] as const;

    let ch: ReturnType<typeof supabase.channel> | null = null;
    let tentativa = 0;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let cancelado = false;

    const conectar = async () => {
      if (cancelado) return;
      // Token no socket ANTES de assinar (sem ele a RLS descarta os eventos).
      await ensureRealtimeAuth();
      if (cancelado) return;
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = null;
      // Remover o canal antigo dispara "CLOSED" NELE; sem a checagem de
      // identidade abaixo isso virava um laço de reconexões (bug de 02/11/2026,
      // ver LiveSync.tsx).
      const antigo = ch;
      ch = null;
      if (antigo) supabase.removeChannel(antigo);
      // Nome único por tentativa: reaproveitar o mesmo nome depois de um erro
      // faz o cliente recusar novos listeners.
      let canal = supabase.channel(`dash-live-${Date.now()}-${tentativa}`);
      for (const table of TABELAS) {
        canal = canal.on("postgres_changes", { event: "*", schema: "public", table }, invalidate);
      }
      ch = canal;
      const meu = canal;
      canal.subscribe((status) => {
        if (cancelado || ch !== meu) return;
        if (status === "SUBSCRIBED") {
          tentativa = 0;
          // Reconectou: busca o que aconteceu enquanto estávamos fora.
          refreshDashboard(0);
          return;
        }
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          const espera = Math.min(30_000, 1_000 * 2 ** tentativa);
          tentativa += 1;
          if (retryTimer) clearTimeout(retryTimer);
          retryTimer = setTimeout(() => void conectar(), espera);
        }
      });
    };

    void conectar();

    return () => {
      cancelado = true;
      if (retryTimer) clearTimeout(retryTimer);
      if (janela) clearTimeout(janela);
      if (ch) supabase.removeChannel(ch);
    };
  }, [refreshDashboard, qc]);

  // Rede de segurança: voltar para a aba, recuperar a internet ou simplesmente
  // deixar a tela aberta por alguns minutos sempre reconfere os dados. Sem
  // isto, um evento perdido enquanto o app estava em segundo plano deixava a
  // tela mostrando o estado antigo por tempo indeterminado.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const reconferir = () => {
      if (document.visibilityState === "hidden") return;
      refreshDashboard(0);
    };
    window.addEventListener("focus", reconferir);
    window.addEventListener("online", reconferir);
    document.addEventListener("visibilitychange", reconferir);
    const timer = window.setInterval(reconferir, 120_000);
    return () => {
      window.removeEventListener("focus", reconferir);
      window.removeEventListener("online", reconferir);
      document.removeEventListener("visibilitychange", reconferir);
      window.clearInterval(timer);
    };
  }, [refreshDashboard]);

  const todayISO = todayISOSaoPaulo();
  const ciRows = checkinListQ.data?.rows ?? [];
  const coRows = checkoutListQ.data?.rows ?? [];
  // Em Estadia → o hóspede sai automaticamente daqui e entra em Checkouts
  // quando a data de checkout chega (ordenação padrão: data → horário → nome).
  const stayRows = useMemo(
    () => ciRows.filter((r) => r.status === "done" && (!r.guestCheckout || r.guestCheckout > todayISO)),
    [ciRows, todayISO],
  );
  const rawCheckinPendingRows = useMemo(() => ciRows.filter((r) => r.status === "pending"), [ciRows]);
  // Fonte de check-ins pro critério de "giro" (regras 1-2 da ordenação de
  // checkouts) — TODOS os check-ins do período (pendentes ou já feitos: o
  // giro conta mesmo que o check-in já tenha sido marcado), cobrindo tanto o
  // período do `range` atual quanto amanhã (usado pelos checkouts antecipados
  // de "Em Limpeza").
  const turnoverCheckinSources = useMemo(
    () => [ciRows, tomorrowCheckinListQ.data?.rows ?? []],
    [ciRows, tomorrowCheckinListQ.data?.rows],
  );
  const checkoutPendingRows = useMemo(
    () =>
      sortCheckoutRows(
        coRows.filter((r) => r.status === "pending"),
        turnoverCheckinSources,
        todayISO,
      ),
    [coRows, turnoverCheckinSources, todayISO],
  );
  const rawTomorrowCheckinPendingRows = useMemo(
    () => (tomorrowCheckinListQ.data?.rows ?? []).filter((r) => r.status === "pending"),
    [tomorrowCheckinListQ.data?.rows],
  );
  const tomorrowCheckoutPendingRows = useMemo(
    () =>
      sortCheckoutRows(
        (tomorrowCheckoutListQ.data?.rows ?? []).filter((r) => r.status === "pending"),
        turnoverCheckinSources,
        todayISO,
      ),
    [tomorrowCheckoutListQ.data?.rows, turnoverCheckinSources, todayISO],
  );
  /**
   * "Fila de Limpeza" precisa incluir também o checkout ANTECIPADO de um
   * card de amanhã: ele sai da lista de amanhã (deixa de ser pendente) e,
   * sem isso, não apareceria em lugar nenhum.
   *
   * Pedido explícito (mesmo ajuste já feito no quadrante do Kanban): a faixa
   * espelha TODOS os checkouts do período, não só os já liberados — quem
   * ainda não fez check-out aparece também, bloqueado (ver `awaitingCheckout`
   * no ArrivalCard). Bloqueado nunca compete com quem já está liberado, por
   * isso vem sempre DEPOIS na lista (mesmo racional de sempre).
   */
  const cleaningRows = useMemo(() => {
    const done = coRows.filter((r) => r.status === "done");
    const seen = new Set(done.map((r) => r.logId));
    const early = (tomorrowCheckoutListQ.data?.rows ?? []).filter((r) => r.status === "done" && !seen.has(r.logId));
    const released = sortCleaningRows([...done, ...early], turnoverCheckinSources, todayISO);
    const awaiting = sortCleaningRows(
      coRows.filter((r) => r.status === "pending"),
      turnoverCheckinSources,
      todayISO,
    );
    return [...released, ...awaiting];
  }, [coRows, tomorrowCheckoutListQ.data?.rows, turnoverCheckinSources, todayISO]);

  const concludedRows = concludedQ.data?.rows ?? [];
  // Imóveis com check-out pendente OU limpeza em andamento bloqueiam novos
  // check-ins até serem concluídos (evita liberar hóspede em imóvel ainda
  // ocupado pelo hóspede anterior ou ainda sujo).
  const cleaningPendingPropIds = useMemo(() => {
    const blocked = new Map<string, "checkout" | "cleaning">();
    for (const r of coRows) {
      // Limpeza criada manualmente NÃO trava check-in (02/10/2026): ela não
      // é a limpeza de uma saída, e o servidor também não a considera na
      // trava de `advanceArrival`. Sem isto a tela bloquearia o botão e o
      // servidor aceitaria — as duas pontas discordando.
      if (r.manual) continue;
      if (r.status === "pending") blocked.set(r.propertyId, "checkout");
      else if (r.status === "done" && !blocked.has(r.propertyId)) blocked.set(r.propertyId, "cleaning");
    }
    // Imóvel com hóspede ainda "Em Estadia" também não libera novo check-in:
    // a esteira é sequencial (chegada → estadia → saída → limpeza → concluído).
    for (const r of stayRows) {
      if (!blocked.has(r.propertyId)) blocked.set(r.propertyId, "checkout");
    }
    // Checkouts antecipados (vindos da lista de amanhã) ficam em "Em Limpeza"
    // e não aparecem em coRows — sem isso o imóvel liberava check-in mesmo com
    // a limpeza da estadia anterior em aberto.
    for (const r of cleaningRows) {
      if (r.manual) continue;
      if (!blocked.has(r.propertyId)) blocked.set(r.propertyId, "cleaning");
    }
    return blocked;
  }, [coRows, cleaningRows, stayRows]);

  /**
   * Ordenação dos cards de chegada:
   * 1) imóveis já liberados para check-in acima de qualquer um ainda com
   *    checkout/limpeza pendente — bloqueado NUNCA compete por horário, fica
   *    sempre abaixo dos liberados (mesmo racional do botão bloqueado no
   *    Kanban: enquanto o imóvel não libera, o check-in nem entra na
   *    "disputa" de prioridade).
   * 2) atrasado no topo (o mais antigo primeiro) e dia mais próximo primeiro
   * 3) horário previsto de chegada (mais cedo primeiro; sem horário vai por último)
   * 3) proprietário A→Z
   * 4) nome do anúncio A→Z
   */
  const sortCheckinRows = useCallback(
    (rows: ArrivalRow[]) => sortCheckinRowsCore(rows, cleaningPendingPropIds, todayISO),
    [cleaningPendingPropIds, todayISO],
  );
  const checkinPendingRows = useMemo(
    () => sortCheckinRows(rawCheckinPendingRows),
    [rawCheckinPendingRows, sortCheckinRows],
  );
  const tomorrowCheckinPendingRows = useMemo(
    () => sortCheckinRows(rawTomorrowCheckinPendingRows),
    [rawTomorrowCheckinPendingRows, sortCheckinRows],
  );
  /**
   * Imóveis livres do dia aberto — exatamente o que o servidor calculou.
   *
   * Antes o cliente ainda subtraía `cleaningPendingPropIds` daqui ("imóvel
   * com check-out pendente ou limpeza em andamento não é livre"). Isso
   * quebrava o indicador de duas formas ao mesmo tempo, e as duas foram
   * apontadas no pedido de 08/09/2026:
   *
   *   1. amarrava um número de DIA ao andamento dos checkouts/limpezas de
   *      HOJE — abrir outro dia no calendário mostrava um número contaminado
   *      pelo que está pendente agora;
   *   2. respondia a outra pergunta. "Livre" aqui é "não tem reserva com
   *      entrada nem estadia nesse dia". Uma limpeza pendente não é uma
   *      reserva: o imóvel continua sem ninguém dentro e disponível para
   *      receber, que é a informação que a pessoa procura ao abrir o dia.
   */
  const freeProperties = useMemo(() => occupancyQ.data?.freeToday ?? [], [occupancyQ.data?.freeToday]);
  // Fonte única para TODOS os números grandes da página operacional.
  const opBigSize = kpiSizeClass([
    checkinPendingRows.length,
    checkoutPendingRows.length,
    tomorrowCheckinPendingRows.length,
    tomorrowCheckoutPendingRows.length,
    stayRows.length,
    freeProperties.length,
  ]);

  // Check-ins de hoje já marcados como concluídos → agenda mostra "ocupado".
  const checkedInPropertyIds = useMemo(
    () => new Set(ciRows.filter((r) => r.status === "done" && r.guestCheckin === todayISO).map((r) => r.propertyId)),
    [ciRows, todayISO],
  );

  /**
   * Listas do Kanban, filtradas pelo botão "Filtros" (Período/Cidade/
   * Proprietário) — ver kanbanCheckinListQ/kanbanCheckoutListQ acima.
   * `cleaningPendingPropIds` (bloqueio de check-in) continua vindo do
   * `coRows`/`stayRows` de HOJE, de propósito: reflete o estado ATUAL do
   * imóvel, não deve mudar só porque a pessoa navegou pra outro período no
   * Kanban.
   */
  const propertyCityById = useMemo(() => {
    const map = new Map<string, string | null>();
    for (const p of occupancyProperties) map.set(p.id, p.city ?? null);
    return map;
  }, [occupancyProperties]);
  const calendarCheckedIn = useMemo(() => {
    const twins = occupancyTwinRows ?? [];
    if (!twins.length) return checkedInPropertyIds;
    const next = new Set(checkedInPropertyIds);
    for (const t of twins) if (checkedInPropertyIds.has(t.twinOf)) next.add(t.id);
    return next;
  }, [checkedInPropertyIds, occupancyTwinRows]);

  // Prestador VINCULADO ao imóvel (não quem concluiu) — regra das
  // "previstas" (pedido explícito, 23/09/2026): o Kanban ainda não tem uma
  // limpeza concluída pra saber quem fez, só o vínculo cadastrado.
  const propertyProviderById = useMemo(() => {
    const map = new Map<string, string | null>();
    for (const p of occupancyProperties) map.set(p.id, p.providerName ?? null);
    return map;
  }, [occupancyProperties]);

  const matchesKanbanOwnerCity = useCallback(
    (r: ArrivalRow) => {
      if (propertyFilters.length > 0 && !propertyFilters.includes(r.propertyId)) return false;
      if (ownerFilters.length > 0 && !(r.ownerName && ownerFilters.includes(r.ownerName))) return false;
      if (cityFilters.length > 0) {
        const city = propertyCityById.get(r.propertyId);
        if (!city || !cityFilters.includes(city)) return false;
      }
      if (providerFilters.length > 0) {
        const bd = cleaningBoardQ.data;
        const resId = r.reservationId ?? (r.logId.startsWith("ical:") ? r.logId.slice(5) : null);
        const manualId = r.logId.startsWith("manual:") ? r.logId.slice(7) : null;
        const assignedId = bd
          ? (manualId && bd.assigned[`s:${manualId}`]) ||
            (resId && bd.assigned[`r:${resId}`]) ||
            bd.assigned[`l:${r.logId}`]
          : null;
        const assignedName = assignedId ? (bd?.providers.find((p) => p.id === assignedId)?.name ?? null) : null;
        const providerName = assignedName ?? propertyProviderById.get(r.propertyId) ?? null;
        const matches = providerName
          ? providerFilters.includes(providerName)
          : providerFilters.includes(NO_PROVIDER_LABEL);
        if (!matches) return false;
      }
      if (
        opSearch.trim() &&
        searchScore(opSearch, [
          [r.propertyName, 3],
          [r.guestName, 3],
          [r.ownerName, 2.5],
          [r.reservationCode, 2],
          [propertyCityById.get(r.propertyId), 1.5],
        ]) === 0
      )
        return false;
      return true;
    },
    [ownerFilters, cityFilters, providerFilters, propertyFilters, propertyCityById, propertyProviderById, opSearch, cleaningBoardQ.data],
  );

  /**
   * "Limpeza Prevista 7d" (pedido explícito) — diferente do histórico
   * (`getCleaningStats`, baseado em `concluded_at`), aqui a base são os
   * CHECKOUTS AGENDADOS (ainda pendentes) pros próximos 7 dias: cada
   * checkout previsto vira uma limpeza esperada naquele dia. Reaproveita a
   * mesma lista/lógica de "Checkouts" (reservas, gating etc.) via `listFn`, só
   * que com `range: "7d"` (hoje → hoje+6).
   * Custo: como o tipo de limpeza (normal/completa) só é escolhido na hora
   * de concluir, o valor aqui é uma ESTIMATIVA usando o preço da limpeza
   * normal de cada imóvel (pedido explícito) — nunca um valor fechado.
   */
  // Com período personalizado a previsão cobre de hoje (ou do início do
  // período, se for depois) até o FIM do período — que pode passar dos 7
  // dias. Aí a lista vem sem teto ("all") e o corte é feito aqui embaixo.
  // A busca em si passou a ser SEMPRE "all" (23/09/2026): além de alimentar
  // os cards/gráficos (cortados por `forecastStart`/`forecastEnd` abaixo),
  // essa mesma lista sem teto é a base do limite PARA A FRENTE do calendário
  // de "Período" — precisa estar disponível mesmo sem nenhum período ainda
  // escolhido, senão o calendário abriria sem saber até onde há previsão.
  const forecastRange: "7d" | "all" = "all";
  const forecastEnabled = !cleaningPeriod || cleaningPeriod.hasFuture;
  const cleaningForecastListQ = useQuery({
    queryKey: ["dash-list", "checkout", "all-forecast", activeOwnerId ?? "self"],
    queryFn: async () => semPendentes(await listFn({ data: { kind: "checkout", range: forecastRange, ownerId: activeOwnerId } })),
    staleTime: 10_000,
    placeholderData: keepPreviousData,
    enabled: authed && view === "limpeza",
  });
  const forecastStart = cleaningPeriod && cleaningPeriod.start > cleaningToday ? cleaningPeriod.start : cleaningToday;
  const forecastEnd = cleaningPeriod ? cleaningPeriod.end : (addDaysISO(cleaningToday, 6) ?? cleaningToday);
  /**
   * LIMITES DO CALENDÁRIO DE "PERÍODO" NA ABA LIMPEZA (pedido explícito,
   * 23/09/2026: "restringir tanto para trás, quanto para a frente"). Só
   * nesta aba — os outros usos do mesmo `CalendarFiltersButton` (Kanban,
   * calendário de ocupação) não recebem esses limites e continuam livres.
   *   · para trás: dia da limpeza CONCLUÍDA mais antiga (`getEarliestCleaningDate`,
   *     sem recorte de período — é justamente o que descobre o início real);
   *   · para frente: maior data entre os checkouts previstos (pendentes) da
   *     mesma lista "all" usada nos cards, com os mesmos filtros de
   *     cidade/proprietário já aplicados na tela.
   * Sem nenhum dado dos dois lados, não há o que limitar (calendário livre).
   */
  const earliestCleaningQ = useQuery({
    queryKey: ["cleaning-earliest-date", activeOwnerId ?? "self"],
    queryFn: () => earliestCleaningFn({ data: { ownerId: activeOwnerId } }),
    staleTime: 5 * 60_000,
    enabled: authed && view === "limpeza",
  });
  const cleaningDemandMaxDate = useMemo(() => {
    const rows = cleaningForecastListQ.data?.rows ?? [];
    let max: string | null = null;
    for (const r of rows) {
      if (r.status !== "pending") continue;
      if (!matchesKanbanOwnerCity(r)) continue;
      if (!max || r.date > max) max = r.date;
    }
    return max;
  }, [cleaningForecastListQ.data?.rows, matchesKanbanOwnerCity]);
  // SEM TETO NO FUTURO (31/10/2026, pedido explícito): o calendário de período da Limpeza só limita o PASSADO
  // (a demanda mais antiga); datas futuras ficam sempre livres para planejar custos e limpezas.
  const cleaningDemandBounds = useMemo(() => {
    const min = earliestCleaningQ.data?.date ?? null;
    if (!min) return null;
    return { min, max: null as string | null };
  }, [earliestCleaningQ.data?.date]);
  const cleaningForecast = useMemo(() => {
    const today = forecastStart;
    const span = forecastEnabled
      ? Math.max(0, differenceInCalendarDays(parseISODateLocal(forecastEnd), parseISODateLocal(today)) + 1)
      : 0;
    const daily: CleaningDailyPoint[] = Array.from({ length: span }, (_, i) => ({
      date: addDaysISO(today, i) ?? today,
      count: 0,
      totalCents: 0,
    }));
    const dailyByDate = new Map(daily.map((p) => [p.date, p]));
    const lastDate = daily[daily.length - 1]?.date ?? today;
    const rows = (forecastEnabled ? (cleaningForecastListQ.data?.rows ?? []) : []).filter(
      (r) => r.status === "pending" && r.date >= today && r.date <= lastDate && matchesKanbanOwnerCity(r),
    );
    const byProperty = new Map<string, CleaningBreakdownItem>();
    // Linhas da tabela do dia (toque na barra/ponto da previsão).
    const items: CleaningForecastItem[] = [];
    for (const r of rows) {
      const estimate = r.cleaningPriceNormalCents ?? 0;
      items.push({
        id: `${r.logId}:${r.reservationId ?? ""}`,
        date: r.date,
        propertyName: r.propertyName ?? "Imóvel",
        ownerName: r.ownerName ?? null,
        ownerPhone: r.ownerPhone ?? null,
        ownerPhoneCountry: r.ownerPhoneCountry ?? null,
        timeLabel: r.arrivalTimeOverride ?? r.standardTime ?? r.propertyCheckoutTime ?? null,
        guestName: r.guestName || null,
        estimateCents: estimate,
      });
      const point = dailyByDate.get(r.date);
      if (point) {
        point.count += 1;
        point.totalCents += estimate;
      }
      const cur = byProperty.get(r.propertyId) ?? {
        propertyId: r.propertyId,
        propertyName: r.propertyName ?? "Imóvel",
        ownerName: r.ownerName ?? null,
        propertyAddress: r.propertyAddress ?? null,
        mapsUrl: r.mapsUrl ?? null,
        garageMapsUrl: r.garageMapsUrl ?? null,
        count: 0,
        totalCents: 0,
      };
      cur.count += 1;
      cur.totalCents += estimate;
      byProperty.set(r.propertyId, cur);
    }
    const breakdown = Array.from(byProperty.values()).sort(
      (a, b) => b.count - a.count || a.propertyName.localeCompare(b.propertyName, "pt-BR"),
    );
    items.sort((a, b) => (a.timeLabel ?? "99:99").localeCompare(b.timeLabel ?? "99:99"));
    return {
      daily,
      breakdown,
      items,
      cleaningsExpected: rows.length,
      estimatedTotalCents: rows.reduce((sum: number, r: ArrivalRow) => sum + (r.cleaningPriceNormalCents ?? 0), 0),
    };
  }, [cleaningForecastListQ.data?.rows, matchesKanbanOwnerCity, forecastStart, forecastEnd, forecastEnabled]);

  /**
   * O PERÍODO INTEIRO NUMA SÉRIE SÓ (23/09/2026). Junta, dia a dia, a parte
   * realizada (até hoje) e a prevista (de hoje em diante). Cada ponto guarda
   * as duas parcelas separadas — é o que deixa o gráfico pintar cada uma com a
   * sua cor — e o total (`count`/`totalCents`), que é o que os rótulos, o
   * Top 5 lê. `null` sem período personalizado.
   */
  const cleaningPeriodView = useMemo(() => {
    if (!cleaningPeriod) return null;
    const kind: "past" | "future" | "mixed" =
      cleaningPeriod.hasPast && cleaningPeriod.hasFuture ? "mixed" : cleaningPeriod.hasPast ? "past" : "future";
    const doneByDate = new Map((cleaningTrendData?.daily ?? []).map((p) => [p.date, p]));
    const forecastByDate = new Map(cleaningForecast.daily.map((p) => [p.date, p]));
    const span = Math.max(
      1,
      differenceInCalendarDays(parseISODateLocal(cleaningPeriod.end), parseISODateLocal(cleaningPeriod.start)) + 1,
    );
    const daily: CleaningPeriodPoint[] = Array.from({ length: span }, (_, i) => {
      const date = addDaysISO(cleaningPeriod.start, i) ?? cleaningPeriod.start;
      const done = date <= cleaningToday ? doneByDate.get(date) : undefined;
      const fc = date >= cleaningToday ? forecastByDate.get(date) : undefined;
      const doneCount = done?.count ?? 0;
      const doneCents = done?.totalCents ?? 0;
      const forecastCount = fc?.count ?? 0;
      const forecastCents = fc?.totalCents ?? 0;
      return {
        date,
        count: doneCount + forecastCount,
        totalCents: doneCents + forecastCents,
        doneCount,
        doneCents,
        forecastCount,
        forecastCents,
        // Linhas do gráfico de custo: a realizada vai até hoje e a prevista
        // sai de hoje — as duas se encontram no mesmo ponto, sem buraco.
        pastLineCents: date <= cleaningToday ? doneCents + forecastCents : null,
        futureLineCents: date >= cleaningToday ? doneCents + forecastCents : null,
      };
    });
    // Top 5: soma as duas parcelas por imóvel.
    const byProperty = new Map<string, CleaningTopItem>();
    const addParcel = (item: CleaningBreakdownItem, parcel: "doneCount" | "forecastCount") => {
      const cur = byProperty.get(item.propertyId) ?? {
        ...item,
        count: 0,
        totalCents: 0,
        doneCount: 0,
        forecastCount: 0,
      };
      cur.count += item.count;
      cur.totalCents += item.totalCents;
      cur[parcel] = (cur[parcel] ?? 0) + item.count;
      byProperty.set(item.propertyId, cur);
    };
    for (const item of cleaningTrendData?.breakdown ?? []) addParcel(item, "doneCount");
    for (const item of cleaningForecast.breakdown) addParcel(item, "forecastCount");
    const breakdown = Array.from(byProperty.values()).sort(
      (a, b) => b.count - a.count || a.propertyName.localeCompare(b.propertyName, "pt-BR"),
    );
    return {
      kind,
      daily,
      breakdown,
      doneCount: cleaningStatsData?.cleaningsDone ?? 0,
      doneCents: cleaningStatsData?.totalCents ?? 0,
      forecastCount: cleaningForecast.cleaningsExpected,
      forecastCents: cleaningForecast.estimatedTotalCents,
      statsLoading:
        (cleaningPeriod.hasPast && cleaningStatsQ.isLoading) ||
        (cleaningPeriod.hasFuture && cleaningForecastListQ.isLoading),
      trendLoading:
        (cleaningPeriod.hasPast && cleaningTrendQ.isLoading) ||
        (cleaningPeriod.hasFuture && cleaningForecastListQ.isLoading),
    };
  }, [
    cleaningPeriod?.start,
    cleaningPeriod?.end,
    cleaningToday,
    cleaningTrendData,
    cleaningStatsData,
    cleaningForecast,
    cleaningStatsQ.isLoading,
    cleaningTrendQ.isLoading,
    cleaningForecastListQ.isLoading,
  ]);
  /** Tabela do dia no modo período: realizadas antes de hoje, previstas
   * depois, e as duas (quando houver) no próprio dia de hoje. */
  const cleaningPeriodDetail = useCallback(
    (doneMode: "done" | "cost") =>
      (date: string): DayDetailSource[] => {
        const done: DayDetailSource = { mode: doneMode, items: cleaningTrendData?.items ?? [] };
        const forecast: DayDetailSource = { mode: "forecast", items: cleaningForecast.items };
        if (date < cleaningToday) return [done];
        if (date > cleaningToday) return [forecast];
        const hasDone = (cleaningTrendData?.items ?? []).some((i) => i.date === date);
        const hasForecast = cleaningForecast.items.some((i) => i.date === date);
        if (hasDone && hasForecast) return [done, forecast];
        return [hasForecast ? forecast : done];
      },
    [cleaningTrendData?.items, cleaningForecast.items, cleaningToday],
  );

  /**
   * A tela de Limpeza tem DUAS janelas, e é a MESMA tela nas duas (pedido
   * explícito, 09/09/2026: "não quero que abra um tooltip ao clicar em
   * tendência; quero que a tela seja a mesma da visão oficial, mas que os
   * dados sejam mudados para os próximos 7 dias").
   *
   * Antes a previsão vivia num popup com layout próprio — outra moldura, outra
   * densidade, outro jeito de ler os mesmos gráficos. Agora só a FONTE dos
   * dados muda; cards, gráficos e ranking são os mesmos componentes.
   */
  const [cleaningWindow, setCleaningWindow] = useState<"past" | "next">("past");

  // O que a aba Limpeza desenha — período personalizado ou uma das duas
  // janelas fixas. Um lugar só decide; o JSX só lê.
  const cleaningScreen = (() => {
    const pv = cleaningPeriodView;
    if (pv) {
      const approvalNote = pendingApproval.count > 0 ? `+${pendingApproval.count} aguardando aprovação` : null;
      const approvalCostNote =
        pendingApproval.count > 0 ? `+${centsToBRLShort(pendingApproval.totalCents)} em análise` : null;
      // Nota com as duas parcelas coloridas (pedido explícito, 23/09/2026:
      // "essas infos também precisam carregar as próprias cores definidas
      // concluídos vs previstos"). O aviso de aprovação continua âmbar,
      // herdado do `ds-atencao` do card — só as parcelas ganham cor própria.
      // Parcela sem informação (0) não ganha etiqueta (pedido de 11/11/2026).
      const countParts = [
        pv.doneCount > 0 ? (
          <span key="d" className="ds-ok">
            {pv.doneCount} realizadas
          </span>
        ) : null,
        pv.forecastCount > 0 ? (
          <span key="f" className="text-warning">
            {pv.forecastCount} previstas
          </span>
        ) : null,
      ].filter(Boolean);
      const countNoteMixed =
        countParts.length > 0 || approvalNote ? (
          <>
            {countParts.length === 2 ? (
              <>
                {countParts[0]}
                {" + "}
                {countParts[1]}
              </>
            ) : (
              countParts[0]
            )}
            {approvalNote ? (
              <>
                {countParts.length > 0 ? " · " : null}
                {approvalNote}
              </>
            ) : null}
          </>
        ) : null;
      const costParts = [
        pv.doneCents > 0 ? (
          <span key="d" className="ds-ok">
            {centsToBRLShort(pv.doneCents)} realizado
          </span>
        ) : null,
        pv.forecastCents > 0 ? (
          <span key="f" className="text-warning">
            {centsToBRLShort(pv.forecastCents)} estimado
          </span>
        ) : null,
      ].filter(Boolean);
      const costNoteMixed =
        costParts.length > 0 || approvalCostNote ? (
          <>
            {costParts.length === 2 ? (
              <>
                {costParts[0]}
                {" + "}
                {costParts[1]}
              </>
            ) : (
              costParts[0]
            )}
            {approvalCostNote ? (
              <>
                {costParts.length > 0 ? " · " : null}
                {approvalCostNote}
              </>
            ) : null}
          </>
        ) : null;
      return {
        countLabel:
          pv.kind === "past"
            ? "Limpezas Realizadas"
            : pv.kind === "future"
              ? "Limpezas Previstas"
              : "Limpezas no Período",
        countValue: pv.doneCount + pv.forecastCount,
        countNote: pv.kind === "mixed" ? countNoteMixed : pv.kind === "past" ? approvalNote : null,
        costLabel:
          pv.kind === "past" ? "Custo Total Limpeza" : pv.kind === "future" ? "Custo Estimado" : "Custo no Período",
        costValue: pv.doneCents + pv.forecastCents,
        costNote: pv.kind === "mixed" ? costNoteMixed : pv.kind === "past" ? approvalCostNote : null,
        statsLoading: pv.statsLoading,
        trendLoading: pv.trendLoading,
        daily: pv.daily as CleaningDailyPoint[],
        breakdown: pv.breakdown,
        detailItems: pv.kind === "past" ? cleaningTrendData?.items : undefined,
        // Verde = realizado, laranja fraco = previsto; as duas só quando o
        // período cruza hoje.
        series: (pv.kind === "mixed" ? "split" : pv.kind === "future" ? "forecast" : "done") as CleaningSeries,
        forecastOnly: pv.kind === "future",
        barTitle: pv.kind === "future" ? "Limpezas previstas por dia" : "Limpezas por dia",
        areaTitle:
          pv.kind === "future"
            ? "Custo estimado por dia"
            : pv.kind === "past"
              ? "Custo total por dia"
              : "Custo por dia",
        barDetail: cleaningPeriodDetail("done"),
        areaDetail: cleaningPeriodDetail("cost"),
      };
    }
    const past = cleaningWindow === "past";
    return {
      countLabel: past ? "Limpezas Realizadas" : "Limpezas Previstas",
      countValue: past ? (cleaningStatsData?.cleaningsDone ?? 0) : cleaningForecast.cleaningsExpected,
      countNote: past && pendingApproval.count > 0 ? `+${pendingApproval.count} aguardando aprovação` : null,
      costLabel: past ? "Custo Total Limpeza" : "Custo Estimado",
      costValue: past ? (cleaningStatsData?.totalCents ?? 0) : cleaningForecast.estimatedTotalCents,
      costNote: past && pendingApproval.count > 0 ? `+${centsToBRLShort(pendingApproval.totalCents)} em análise` : null,
      statsLoading: past ? cleaningStatsQ.isLoading : cleaningForecastListQ.isLoading,
      trendLoading: past ? cleaningTrendQ.isLoading : cleaningForecastListQ.isLoading,
      daily: past ? cleaningTrendData?.daily : cleaningForecast.daily,
      breakdown: past ? cleaningTrendData?.breakdown : cleaningForecast.breakdown,
      detailItems: past ? cleaningTrendData?.items : undefined,
      series: (past ? "done" : "forecast") as CleaningSeries,
      forecastOnly: !past,
      barTitle: past ? "Limpezas por dia" : "Limpezas previstas por dia",
      areaTitle: past ? "Custo total por dia" : "Custo estimado por dia",
      barDetail: (past
        ? { mode: "done", items: cleaningTrendData?.items ?? [] }
        : { mode: "forecast", items: cleaningForecast.items }) as DayDetailSource,
      areaDetail: (past
        ? { mode: "cost", items: cleaningTrendData?.items ?? [] }
        : { mode: "forecast", items: cleaningForecast.items }) as DayDetailSource,
    };
  })();

  /**
   * A ABA SERVIÇOS POR CIMA DA TELA DE LIMPEZA (mockups aprovados, 23/10/2026).
   *
   * `cleaningScreen` continua sendo a fonte da LIMPEZA (realizadas, previstas,
   * período misto). Aqui entram os serviços extras e o filtro de situação:
   *   · `null` (todas)  → limpezas + extras somados nos gráficos e no Top 5;
   *                        os 4 cartões mostram cada parte;
   *   · "cleaning"      → só limpeza, com os textos da limpeza de sempre;
   *   · qualquer outra  → só aquela situação: os cartões de limpeza zeram
   *                        (0 / R$ 0) e tudo o mais troca na hora.
   * Extras só existem como "realizados": a previsão (próximos 7d) é de limpeza.
   */
  const extrasActive = cleaningPeriod ? cleaningStatsEnabled : cleaningWindow === "past";
  const sel = serviceSituation;
  const limpezaOn = sel === null || sel === "cleaning";
  const situationNames = extrasQ.data?.names ?? {};
  const extrasAll = useMemo<ExtraServiceItem[]>(() => {
    const items = extrasActive ? (extrasQ.data?.items ?? []) : [];
    if (providerFilters.length === 0) return items;
    // Mesmo filtro de Prestador da limpeza: por quem concluiu.
    const wanted = new Set(providerFilters);
    const none = wanted.has(NO_PROVIDER_LABEL);
    return items.filter((i) => (i.doneByName ? wanted.has(i.doneByName) : none));
  }, [extrasActive, extrasQ.data?.items, providerFilters]);
  const extrasSel = useMemo<ExtraServiceItem[]>(
    () => (sel === "cleaning" ? [] : sel === null ? extrasAll : extrasAll.filter((i) => i.situation === sel)),
    [extrasAll, sel],
  );
  const selName =
    sel === null
      ? null
      : (SYSTEM_SITUATIONS.find((x) => x.key === sel)?.name ?? situationNames[sel] ?? "Serviço");

  /** Só as situações COM dado no período (e dentro do que o perfil enxerga). */
  const situationOptions = useMemo<SituationOption[]>(() => {
    const counts = new Map<string, number>();
    for (const i of extrasAll) counts.set(i.situation, (counts.get(i.situation) ?? 0) + 1);
    const rows: SituationOption[] = [];
    const cleaningCount = cleaningScreen.countValue;
    if (cleaningCount > 0 || sel === "cleaning") rows.push({ id: "cleaning", label: "Limpeza", count: cleaningCount });
    for (const x of SYSTEM_SITUATIONS) {
      if (x.key === "cleaning") continue;
      const c = counts.get(x.key) ?? 0;
      if (c > 0 || sel === x.key) rows.push({ id: x.key, label: x.name, count: c });
    }
    const customIds = Array.from(counts.keys()).filter((k) => !SYSTEM_SITUATIONS.some((x) => x.key === k));
    if (sel && !SYSTEM_SITUATIONS.some((x) => x.key === sel) && !customIds.includes(sel)) customIds.push(sel);
    customIds
      .map((id) => ({ id, label: situationNames[id] ?? "Serviço", count: counts.get(id) ?? 0 }))
      .sort((a, b) => a.label.localeCompare(b.label, "pt-BR"))
      .forEach((r) => rows.push(r));
    return [{ id: null, label: "Todos os serviços", count: rows.reduce((n, r) => n + r.count, 0) }, ...rows];
  }, [extrasAll, cleaningScreen.countValue, sel, situationNames]);

  const extrasCount = extrasSel.length;
  const extrasCents = extrasSel.reduce((n, i) => n + (i.priceCents ?? 0), 0);
  const extrasBreakdown = useMemo<CleaningBreakdownItem[]>(() => {
    const map = new Map<string, CleaningBreakdownItem>();
    for (const i of extrasSel) {
      const cur = map.get(i.propertyId) ?? {
        propertyId: i.propertyId,
        propertyName: i.propertyName,
        ownerName: i.ownerName,
        ownerPhone: i.ownerPhone,
        ownerPhoneCountry: i.ownerPhoneCountry,
        propertyAddress: null,
        mapsUrl: null,
        garageMapsUrl: null,
        count: 0,
        totalCents: 0,
      };
      cur.count += 1;
      cur.totalCents += i.priceCents ?? 0;
      map.set(i.propertyId, cur);
    }
    return Array.from(map.values()).sort(
      (a, b) => b.count - a.count || a.propertyName.localeCompare(b.propertyName, "pt-BR"),
    );
  }, [extrasSel]);

  /** Série diária: limpeza (se a situação a inclui) + extras do dia. */
  const servicesDaily = useMemo(() => {
    type Pt = CleaningDailyPoint & Partial<CleaningPeriodPoint>;
    const base = cleaningScreen.daily as Pt[] | undefined;
    if (!base) return base;
    if (limpezaOn && extrasSel.length === 0) return base;
    const byDate = new Map<string, { n: number; cents: number }>();
    for (const i of extrasSel) {
      const cur = byDate.get(i.date) ?? { n: 0, cents: 0 };
      cur.n += 1;
      cur.cents += i.priceCents ?? 0;
      byDate.set(i.date, cur);
    }
    return base.map((p): Pt => {
      let q: Pt = p;
      if (!limpezaOn) {
        q = { ...p, count: 0, totalCents: 0 };
        if (p.doneCount !== undefined) {
          q = {
            ...q,
            doneCount: 0,
            doneCents: 0,
            forecastCount: 0,
            forecastCents: 0,
            pastLineCents: p.pastLineCents == null ? null : 0,
            futureLineCents: p.futureLineCents == null ? null : 0,
          };
        }
      }
      const e = byDate.get(p.date);
      if (!e) return q;
      q = { ...q, count: q.count + e.n, totalCents: q.totalCents + e.cents };
      if (q.doneCount !== undefined) {
        q = {
          ...q,
          doneCount: (q.doneCount ?? 0) + e.n,
          doneCents: (q.doneCents ?? 0) + e.cents,
          pastLineCents: q.pastLineCents == null ? q.pastLineCents : q.pastLineCents + e.cents,
          futureLineCents: q.futureLineCents == null ? q.futureLineCents : q.futureLineCents + e.cents,
        };
      }
      return q;
    });
  }, [cleaningScreen.daily, limpezaOn, extrasSel]);

  /** Top 5: limpeza + extras, por imóvel. */
  const servicesBreakdown = useMemo<CleaningTopItem[]>(() => {
    const map = new Map<string, CleaningTopItem>();
    if (limpezaOn) {
      for (const b of (cleaningScreen.breakdown ?? []) as CleaningTopItem[]) map.set(b.propertyId, { ...b });
    }
    for (const x of extrasBreakdown) {
      const cur = map.get(x.propertyId);
      if (cur) {
        cur.count += x.count;
        cur.totalCents += x.totalCents;
        cur.doneCount = (cur.doneCount ?? 0) + x.count;
      } else {
        map.set(x.propertyId, { ...x, doneCount: x.count });
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => b.count - a.count || a.propertyName.localeCompare(b.propertyName, "pt-BR"),
    );
  }, [limpezaOn, cleaningScreen.breakdown, extrasBreakdown]);

  /** Tabela do dia: as limpezas de sempre + os extras da situação escolhida. */
  const servicesDetail = useCallback(
    (d: DayDetailSource | ((date: string) => DayDetailSource[])): DayDetailSource | ((date: string) => DayDetailSource[]) => {
      const patch = (src: DayDetailSource): DayDetailSource =>
        src.mode === "forecast"
          ? limpezaOn
            ? src
            : { mode: "forecast", items: [] }
          : { ...src, items: limpezaOn ? src.items : [], extras: extrasSel };
      return typeof d === "function" ? (date: string) => d(date).map(patch) : patch(d);
    },
    [limpezaOn, extrasSel],
  );

  // Textos que dependem da situação. A Limpeza mantém os dela.
  // Período ativo abreviado ao lado do título: "dd/MM/yy a dd/MM/yy".
  const titleRange = cleaningPeriod ?? cleaningStatsRange;
  const titleRangeLabel = `${format(parseISODateLocal(titleRange.start), "dd/MM/yy", { locale: ptBR })} a ${format(
    parseISODateLocal(titleRange.end),
    "dd/MM/yy",
    { locale: ptBR },
  )}`;
  const onlyCleaningTexts = sel === "cleaning";
  // Mockups aprovados (Limpeza-Danos / -Taxa / Filtro-Situacao): título da
  // página = só o nome da situação; gráficos "{Nome} · Qtde/Custo";
  // linha dourada "Últimos 7 Dias - Visão …" sob cada título.
  const svcName = sel === null ? "Todos os serviços" : (selName ?? "");
  const servicesTexts = {
    pageTitle: onlyCleaningTexts ? null : sel === null ? "Todos os Serviços" : (selName ?? ""),
    barTitle: onlyCleaningTexts ? cleaningScreen.barTitle : `${svcName} · Qtde`,
    areaTitle: onlyCleaningTexts ? cleaningScreen.areaTitle : `${svcName} · Custo`,
    topSub: undefined as string | undefined,
    unit: (onlyCleaningTexts ? "limpeza" : "serviço") as "limpeza" | "serviço",
  };

  /**
   * SÓ MOSTRAR ATÉ ONDE HÁ DEMANDA DE VERDADE (pedido explícito, 23/09/2026:
   * "limitar a visão de dias dos gráficos para mostrar somente até o dia que
   * realmente tenha demanda").
   *
   * Um período personalizado pode ser bem maior que o movimento real dele —
   * "01/09 a 30/09" com a última limpeza prevista em 06/09 não precisa de um
   * gráfico com 24 dias vazios pela frente. Corta a série na última barra
   * COM ALGUMA COISA (realizada ou prevista), sem tocar no INÍCIO — esse é
   * o dia que a pessoa escolheu, fica como está.
   *
   * Só os DOIS GRÁFICOS usam esta série cortada; os cards (totais do
   * período inteiro), o Top 5 continua somando o período
   * completo escolhido — cortar ali mudaria a média por dia, e não foi
   * pedido. Só vale com período personalizado: as janelas fixas de 7 dias já
   * são curtas o bastante para não precisar de corte.
   */
  // Regra global: do primeiro ao último dia com dado dentro do período.
  const cleaningChartDaily = useMemo(
    () =>
      servicesDaily
        ? trimSeries(servicesDaily, (d) => d.count > 0 || (d.totalCents ?? 0) > 0)
        : servicesDaily,
    [servicesDaily],
  );

  // ---------------------------------------------------------------------
  // Tarefas/Pendências — botão "PENDÊNCIAS" (Kanban, ao lado de "Filtros")
  // + checklist no card de Limpeza. Uma única query serve os dois usos:
  // o dialog usa a lista inteira; o checklist do card filtra client-side
  // pelas marcadas "aparece na limpeza".
  // ---------------------------------------------------------------------

  // Alternador "Completo"/"Lista" do Kanban — mesmo padrão já usado nos
  // popups de KPI e no tooltip de Limpeza. Pedido explícito
  // (07/09/2026): "Lista" é o padrão ao abrir o Kanban (mais compacto, cabe
  // mais cards por coluna sem rolar).
  /* O alternador Completo/Lista foi REMOVIDO (pedido explícito, 09/09/2026):
     cada card nasce compacto e abre no toque, então nada mais precisa decidir
     por todos os cards de uma vez. */
  // Refs pro botão de print do Kanban: um alvo por layout (mobile mostra só a
  // aba ativa; desktop mostra as colunas todas lado a lado dentro do mesmo
  // container rolável já usado pra calcular a largura das colunas —
  // kanbanRowRef, declarado mais abaixo).
  const kanbanMobileScreenshotRef = useRef<HTMLDivElement | null>(null);
  // Sem período escolhido, mantém o padrão de "hoje" (mesma convenção já
  // usada pela agenda/cards de limpeza quando nenhum período é escolhido).
  // O período usado é sempre o da PRÓPRIA reserva (`row.date` já é a data
  // de check-in/checkout relevante pra cada lista), nunca a data em que o
  // registro foi criado ou editado.
  const kanbanPeriodStart = periodRange?.start ?? todayISO;
  const kanbanPeriodEnd = periodRange?.end ?? todayISO;

  const kanbanCiRowsAll = kanbanCheckinListQ.data?.rows ?? [];
  const kanbanCoRowsAll = kanbanCheckoutListQ.data?.rows ?? [];

  /**
   * ATRASADOS NUNCA SOMEM DO KANBAN (bug corrigido, 24/09/2026).
   *
   * Sem período escolhido (padrão "Hoje"), `kanbanPeriodStart` cai em hoje —
   * e o filtro `r.date >= kanbanPeriodStart` abaixo descartava silenciosamente
   * todo check-in/checkout ATRASADO (data antes de hoje, ainda pendente) da
   * coluna do Kanban, mesmo ele continuando pendente de verdade. O mesmo
   * card aparecia normalmente no tooltip do KPI "Check-ins Pendentes" (que
   * não tem esse piso), então o sumiço era só do quadro — daí o pedido
   * "não há o card do check-in em atraso no Kanban".
   *
   * A correção só remove o PISO de data quando NÃO há período explícito
   * escolhido pela pessoa: sem filtro, atrasado pendente sempre aparece
   * (mesmo racional de ArrivalGroup/"ATRASADOS NO TOPO", 18/09/2026). Quando
   * a pessoa escolhe um período customizado no botão "Filtros", o filtro
   * respeita a escolha dela ao pé da letra, como sempre fez.
   */
  const kanbanCheckinFrom = periodRange ? kanbanPeriodStart : null;
  const kanbanCheckoutFrom = periodRange ? kanbanPeriodStart : null;

  const kanbanCheckinPendingRows = useMemo(
    () =>
      sortCheckinRows(
        kanbanCiRowsAll.filter(
          (r) =>
            r.status === "pending" &&
            matchesKanbanOwnerCity(r) &&
            (kanbanCheckinFrom === null || r.date >= kanbanCheckinFrom) &&
            r.date <= kanbanPeriodEnd,
        ),
      ),
    [kanbanCiRowsAll, matchesKanbanOwnerCity, kanbanCheckinFrom, kanbanPeriodEnd, sortCheckinRows],
  );
  const kanbanCheckoutPendingRows = useMemo(
    () =>
      sortCheckoutRows(
        kanbanCoRowsAll.filter(
          (r) =>
            r.status === "pending" &&
            matchesKanbanOwnerCity(r) &&
            (kanbanCheckoutFrom === null || r.date >= kanbanCheckoutFrom) &&
            r.date <= kanbanPeriodEnd,
        ),
        // "all" range já cobre o período inteiro — inclusive giros com
        // check-in fora da janela filtrada no momento.
        [kanbanCiRowsAll],
        todayISO,
      ),
    [kanbanCoRowsAll, matchesKanbanOwnerCity, kanbanCheckoutFrom, kanbanPeriodEnd, kanbanCiRowsAll, todayISO],
  );
  // "Em Estadia" é sobre quem está hospedado AGORA — o período filtra pela
  // SOBREPOSIÇÃO da estadia com o intervalo escolhido (não só a data de
  // check-in), senão um período futuro nunca mostraria quem já está
  // hospedado desde antes.
  const kanbanStayRows = useMemo(
    () =>
      kanbanCiRowsAll.filter(
        (r) =>
          r.status === "done" &&
          (!r.guestCheckout || r.guestCheckout > todayISO) &&
          matchesKanbanOwnerCity(r) &&
          r.guestCheckin <= kanbanPeriodEnd &&
          (r.guestCheckout ?? r.guestCheckin) >= kanbanPeriodStart,
      ),
    [kanbanCiRowsAll, matchesKanbanOwnerCity, kanbanPeriodStart, kanbanPeriodEnd, todayISO],
  );
  // Pedido explícito: a coluna espelha TODOS os checkouts do período, não só
  // os já liberados — quem ainda não fez check-out aparece aqui também
  // (bloqueado, ver `awaitingCheckout` no ArrivalCard), pra dar visibilidade
  // do que está por vir. Ordenação: mesmo racional já usado no resto do
  // Kanban (ex.: sortCheckinRows/cleaningPendingPropIds) — bloqueado nunca
  // compete por horário/giro com quem já está liberado, então primeiro TODOS
  // os liberados (na ordem de sempre, via sortCheckoutRows) e só depois os
  // que ainda aguardam check-out (mesma ordenação interna, só que atrás).
  const kanbanCleaningRows = useMemo(() => {
    // Limpeza criada à mão e ainda não finalizada (20/10/2026: "deve ser
    // criada normalmente como se fosse um card de checkout") nunca some da
    // fila por virar o dia — só um período escolhido nos Filtros a recorta.
    const inWindow = kanbanCoRowsAll.filter(
      (r) =>
        matchesKanbanOwnerCity(r) &&
        (r.date >= kanbanPeriodStart || (!periodRange && r.manual)) &&
        r.date <= kanbanPeriodEnd,
    );
    const released = inWindow.filter((r) => r.status === "done");
    const awaitingCheckout = inWindow.filter((r) => r.status !== "done");
    return [
      ...sortCheckoutRows(released, [kanbanCiRowsAll], todayISO),
      ...sortCheckoutRows(awaitingCheckout, [kanbanCiRowsAll], todayISO),
    ];
  }, [kanbanCoRowsAll, matchesKanbanOwnerCity, kanbanPeriodStart, kanbanPeriodEnd, kanbanCiRowsAll, todayISO, periodRange]);
  // "Concluídos" nunca foi limitado por Hoje/Amanhã/7 dias/Todos (a busca de
  // concluídos já ignorava esse seletor antes) — só ganha os filtros de
  // Cidade/Proprietário agora, mantendo o mesmo comportamento de período.
  const kanbanConcludedRows = useMemo(
    () => concludedRows.filter(matchesKanbanOwnerCity),
    [concludedRows, matchesKanbanOwnerCity],
  );
  // "Não Compareceu" segue o mesmo racional de "Concluídos" acima: nunca foi
  // limitado por Hoje/Amanhã/7 dias/Todos, só pelos filtros de Cidade/Proprietário.
  const noShowRows = noShowQ.data?.rows ?? [];
  const kanbanNoShowRows = useMemo(
    () => noShowRows.filter(matchesKanbanOwnerCity),
    [noShowRows, matchesKanbanOwnerCity],
  );
  /* "FUTURAS" (pedido explícito, 16/10/2026): TODAS as reservas previstas
     para o futuro — chegadas ainda pendentes com data depois de hoje, da mais
     próxima para a mais distante. Não obedece ao filtro de período (é o "tudo
     que vem aí"); só Cidade/Proprietário/Prestador, como as demais colunas.
     Quem já aparece em "Check-ins" (período escolhido que alcança o futuro)
     não se repete aqui. */
  const kanbanFutureRows = useMemo(() => {
    const inCheckin = new Set(kanbanCheckinPendingRows.map((r) => r.logId));
    // Dia mais próximo primeiro; dentro do dia, a MESMA regra dos check-ins (previsão de
    // check-in → horário inicial do imóvel → proximidade de endereço).
    return sortCheckinRows(
      kanbanCiRowsAll.filter(
        (r) => r.status === "pending" && r.date > todayISO && matchesKanbanOwnerCity(r) && !inCheckin.has(r.logId),
      ),
    );
  }, [kanbanCiRowsAll, kanbanCheckinPendingRows, matchesKanbanOwnerCity, todayISO, sortCheckinRows]);
  const kanbanCounts = {
    future: kanbanFutureRows.length,
    checkin: kanbanCheckinPendingRows.length,
    checkout: kanbanCheckoutPendingRows.length,
    stay: kanbanStayRows.length,
    cleaning: kanbanCleaningRows.length,
    done: kanbanConcludedRows.length,
    no_show: kanbanNoShowRows.length,
  };

  // Os mesmos 6 status que antes viravam abas roláveis abaixo do quadro
  // (pedido explícito, 25/09/2026: essa faixa saiu para caber no dropdown
  // do "Trocar status", na linha do título — ver `actions` do
  // `OperationShell` mais abaixo). `mobileTab` continua sendo o estado que
  // decide qual grupo aparece no mobile; no desktop as colunas aparecem
  // todas juntas e este dropdown não muda o que já está visível ali.
  const KANBAN_STATUS_TABS = [
    { key: "checkin" as const, label: "Check-ins", icon: CalendarCheck, count: kanbanCounts.checkin },
    { key: "checkout" as const, label: "Checkouts", icon: CalendarX, count: kanbanCounts.checkout },
    { key: "cleaning" as const, label: "Fila Limpeza", icon: Sparkles, count: kanbanCounts.cleaning },
    { key: "stay" as const, label: "Estadia", icon: BedDouble, count: kanbanCounts.stay },
    { key: "done" as const, label: "Concluídos", icon: CheckCircle2, count: kanbanCounts.done },
    { key: "no_show" as const, label: "Não Compareceu", icon: UserX, count: kanbanCounts.no_show },
    { key: "future" as const, label: "Futuras", icon: CalendarClock, count: kanbanCounts.future },
  ];

  // A cor do ícone/rótulo do dropdown "Trocar status" por status (mockup de
  // 25/09/2026) foi revertida (pedido explícito, 25/09/2026: "remova as
  // cores dos botoes dos status do kanban e da aba limpeza") — o botão volta
  // ao `ACTION_BUTTON_TONE` neutro, o mesmo de todos os outros botões de
  // ação do cabeçalho (Filtros, Pendências…).

  const rangeLabel: Record<typeof range, string> = {
    today: "Hoje",
    tomorrow: "Amanhã",
    "7d": "7 dias",
    all: "Todos",
  };

  /**
   * PRÓXIMA CHEGADA de cada imóvel — o outro lado da janela da limpeza.
   *
   * O card de limpeza é a linha de SAÍDA de uma estadia; quem entra depois é
   * OUTRA reserva, que ele não conhece. Este mapa faz a ponte: para cada
   * imóvel, a chegada mais próxima ainda pendente, com o horário PREVISTO
   * quando alguém informou um.
   *
   * Base = `kanbanCiRowsAll` (chegadas com alcance "all", a mesma fonte que
   * elege a próxima limpeza) e não a lista filtrada da tela — senão filtrar
   * por "Hoje" apagaria a chegada de amanhã, que é justamente a que fecha a
   * janela.
   */
  const nextCheckinByProperty = useMemo(() => {
    const best = new Map<string, { date: string; time: string | null }>();
    for (const r of kanbanCiRowsAll) {
      if (!r.propertyId || r.status !== "pending") continue;
      const current = best.get(r.propertyId);
      if (!current || r.date < current.date) {
        best.set(r.propertyId, {
          date: r.date,
          // Mesma precedência do resto do sistema: override do anfitrião,
          // depois o horário que o próprio hóspede informou.
          time: r.arrivalTimeOverride ?? r.guestArrivalTime ?? null,
        });
      }
    }
    return best;
  }, [kanbanCiRowsAll]);

  /**
   * As linhas das duas esteiras indexadas pela ESTADIA, para um card de um
   * lado conseguir alcançar a previsão do outro.
   *
   * A chave `reservationId ?? logId` é a mesma que o resto do quadro já usa
   * para casar card com card. Ela é necessária porque o card de "Em Estadia"
   * nasce da lista de CHEGADAS e, por isso, não carrega o `arrival_*_override`
   * do lado da saída — que é justamente o que ele precisa mostrar.
   */
  const rowByStay = useMemo(() => {
    const checkin = new Map<string, ArrivalRow>();
    const checkout = new Map<string, ArrivalRow>();
    const tCi = tomorrowCheckinListQ.data?.rows ?? [];
    const tCo = tomorrowCheckoutListQ.data?.rows ?? [];
    for (const r of [...tCi, ...ciRows, ...kanbanCiRowsAll]) checkin.set(r.reservationId ?? r.logId, r);
    for (const r of [...tCo, ...coRows, ...kanbanCoRowsAll]) checkout.set(r.reservationId ?? r.logId, r);
    return { checkin, checkout };
  }, [ciRows, coRows, kanbanCiRowsAll, kanbanCoRowsAll, tomorrowCheckinListQ.data?.rows, tomorrowCheckoutListQ.data?.rows]);

  /**
   * Grava uma previsão. `side` decide EM QUAL LINHA do banco ela cai
   * (`guest_arrival_status.kind`), e `target` decide com quais identificadores
   * — os da linha daquele lado, nunca os do card que abriu o editor. As duas
   * previsões da mesma estadia vivem em registros diferentes: por construção,
   * não há como uma sobrescrever a outra.
   */
  const commitPrediction = useCallback(
    (side: "checkin" | "checkout", target: ArrivalRow, date: string | null, time: string | null) => {
      const key = target.reservationId ?? target.logId;
      // Mesma regra da leitura: sem linha DAQUELE lado, o valor anterior é
      // vazio — nunca o do outro lado (ver buildPredictionSide).
      const prev = rowByStay[side].get(key) ?? null;
      const prevTime = prev
        ? (prev.arrivalTimeOverride ?? (side === "checkin" ? prev.guestArrivalTime : null) ?? null)
        : null;
      const dateChanged = date !== (prev?.arrivalDateOverride ?? null);
      const timeChanged = time !== prevTime;
      if (!dateChanged && !timeChanged) return;
      setBusyRowId(target.logId);
      pinRow(target.logId);
      patchList(side, (rows: ArrivalRow[]) =>
        rows.map((r) =>
          (r.reservationId ?? r.logId) === key
            ? {
                ...r,
                ...(dateChanged ? { arrivalDateOverride: date } : {}),
                ...(timeChanged ? { arrivalTimeOverride: time } : {}),
              }
            : r,
        ),
      );
      upsert.mutate({
        ...statusTarget(target),
        kind: side,
        ...(dateChanged ? { arrivalDateOverride: date } : {}),
        ...(timeChanged ? { arrivalTimeOverride: time } : {}),
      });
      notifyAction("Previsão atualizada.", () => {
        setBusyRowId(target.logId);
        upsert.mutate({
          ...statusTarget(target),
          kind: side,
          ...(dateChanged ? { arrivalDateOverride: prev?.arrivalDateOverride ?? null } : {}),
          ...(timeChanged ? { arrivalTimeOverride: prev?.arrivalTimeOverride ?? null } : {}),
        });
      });
    },
    [rowByStay, patchList, upsert, pinRow],
  );

  /** Monta um lado da previsão a partir da linha daquele lado. */
  const buildPredictionSide = useCallback(
    (side: "checkin" | "checkout", fallbackRow: ArrivalRow, rowIsSide = false): PredictionSide => {
      const key = fallbackRow.reservationId ?? fallbackRow.logId;
      // Ao vivo: quando o próprio card JÁ É a linha deste lado, ele é a fonte
      // (chega pelo refetch em tempo real), sem depender do índice cruzado.
      /**
       * A linha DAQUELE lado, quando ela existe. Quando NÃO existe (a coluna
       * de Checkouts pode estar vazia, por exemplo), caímos na linha do card
       * só para as informações da RESERVA e do IMÓVEL — datas confirmadas,
       * horários padrão, identificadores. Nunca para a previsão.
       *
       * Bug real, corrigido em 08/09/2026: sem essa distinção, abrir o
       * editor num card de chegada mostrava a data e a hora da CHEGADA também
       * no bloco "Saída", porque o fallback era a própria linha de chegada e
       * ela carrega o override dela. Ficava parecendo que uma previsão tinha
       * sido copiada para a outra — e bastaria confirmar para que virasse
       * verdade no banco.
       */
      const own = rowIsSide ? fallbackRow : (rowByStay[side].get(key) ?? null);
      const src = own ?? fallbackRow;
      // O horário que o HÓSPEDE informou é de CHEGADA — não diz nada sobre a
      // saída. Foi essa confusão que fez o checkout automático confirmar na
      // hora errada (06/09/2026), e ela não pode voltar por aqui.
      const time = own ? (own.arrivalTimeOverride ?? (side === "checkin" ? own.guestArrivalTime : null)) : null;
      const date = own?.arrivalDateOverride ?? "";
      return {
        kind: side,
        label: side === "checkout" ? "Saída" : "Chegada",
        dateValue: date,
        timeValue: time,
        // `guest_ai` (G2c): previsão que o próprio hóspede deu no chat, gravada pela IA — também é do hóspede.
        byGuest:
          (own?.arrivalTimeSource === "guest" || own?.arrivalTimeSource === "guest_ai") &&
          !!(date || time),
        confirmedDate: (side === "checkout" ? src.guestCheckout : src.guestCheckin) ?? null,
        // Chegada: nunca antes da reserva, até um dia antes da saída
        // confirmada. Saída: até a data de saída confirmada — sair antes é
        // permitido, "esticar" a estadia por este campo não.
        dateMin: src.ical.icalCheckin ?? src.guestCheckin ?? undefined,
        dateMax:
          (side === "checkout"
            ? (src.ical.icalCheckout ?? src.guestCheckout)
            : addDaysISO(src.ical.icalCheckout ?? src.guestCheckout, -1)) ?? undefined,
        standardTime: src.standardTime,
        standardTimeMax: src.standardTimeMax,
        onCommit: (date, t) => commitPrediction(side, src, date, t),
      };
    },
    [rowByStay, commitPrediction],
  );

  function arrivalGroupPropsFor(colKey: KanbanTab, rows: ArrivalRow[]) {
    /* "Futuras" usa as MESMAS regras e o MESMO card de "Check-ins" (pedido
       explícito, 16/10/2026: "seguir o mesmo layout e regras do próprio
       kanban"): é uma chegada ainda pendente, só que de data futura. Só o
       estado de "card aberto" é próprio da coluna (`colKey`). */
    const colMode: BoardMode = colKey === "future" ? "checkin" : colKey;
    const colKind: "checkin" | "checkout" =
      colMode === "checkout" || colMode === "cleaning" || colMode === "done" ? "checkout" : "checkin";
    /**
     * A previsão que a coluna mostra é a do que vem A SEGUIR — não a do lado
     * de onde a lista veio. "Em Estadia" é o caso que revela a diferença: o
     * card sai da lista de chegadas, mas a chegada já aconteceu; o que falta
     * prever ali é a saída.
     */
    const predKind: "checkin" | "checkout" =
      colMode === "stay" || colMode === "checkout" || colMode === "cleaning" || colMode === "done"
        ? "checkout"
        : "checkin";
    const otherKind: "checkin" | "checkout" = predKind === "checkout" ? "checkin" : "checkout";
    return {
      rows,
      kind: colKind,
      mode: colMode,
      getPrediction: (r: ArrivalRow): CardPrediction => ({
        primary: buildPredictionSide(predKind, r, predKind === colKind),
        // O outro lado vai junto, recolhido: quem já sabe a chegada E a saída
        // registra as duas sem sair do card (pedido explícito, 08/09/2026).
        secondary: buildPredictionSide(otherKind, r, otherKind === colKind),
      }),
      onMark: (row: ArrivalRow) => {
        if (colMode === "done" || colMode === "no_show") return;
        handleAdvance(row, colMode as "checkin" | "stay" | "checkout" | "cleaning");
      },
      // "Limpeza não será realizada" — conclui a estadia sem contabilizar
      // nenhum valor de limpeza (só faz sentido na esteira de saída).
      onSkipCleaning:
        colMode === "checkout" || colMode === "stay" || colMode === "cleaning"
          ? async (row: ArrivalRow) => {
              const ok = await askConfirm({
                title: "Limpeza não será realizada?",
                description: "O card vai para Concluídos e o valor da limpeza não será contabilizado.",
                confirmLabel: "Confirmar",
                destructive: true,
              });
              if (!ok) return;
              runAdvance(row, colMode as "stay" | "checkout" | "cleaning", undefined, true);
            }
          : undefined,
      onRevert:
        colMode === "checkin"
          ? undefined
          : (row: ArrivalRow) => {
              const target = statusTarget(row);
              if (!target.logId && !target.reservationId) {
                toast.error("Não foi possível identificar esse card.");
                return;
              }
              setBusyRowId(row.logId);
              unpinRow(row.logId);

              if (colMode === "stay")
                patchList("checkin", (rows) =>
                  rows.map((r) => (r.logId === row.logId ? { ...r, status: "pending" } : r)),
                );
              else if (colMode === "checkout" || colMode === "cleaning")
                patchList("checkout", (rows) =>
                  rows.map((r) => (r.logId === row.logId ? { ...r, status: "pending" } : r)),
                );
              // "done" e "no_show" não têm otimista aqui: a lista de origem
              // (Concluídos/Não Compareceu) é buscada à parte, não patcheada
              // no cache de checkin/checkout — o refetch do refreshDashboard
              // já resolve, mesmo racional que "done" sempre teve.
              revert.mutate({
                ...target,
                from: colMode as "checkout" | "stay" | "cleaning" | "done" | "no_show",
              });
            },
      // Só a coluna de Check-ins oferece "Não Compareceu" (pedido explícito,
      // 05/09/2026: a opção vive no menu "⋮" do card de check-in pendente).
      onNoShow:
        colMode === "checkin"
          ? async (row: ArrivalRow) => {
              const target = statusTarget(row);
              if (!target.logId && !target.reservationId) {
                toast.error("Não foi possível identificar esse card.");
                return;
              }
              const label = noShowLabel(row);
              const ok = await askConfirm({
                title: `Marcar como "${label}"?`,
                description: `${row.guestName || "Este hóspede"} sai da lista de Check-ins, o acesso ao guia digital é bloqueado e o imóvel fica liberado para o próximo check-in imediatamente.`,
                confirmLabel: "Confirmar",
                destructive: true,
              });
              if (!ok) return;
              setBusyRowId(row.logId);
              unpinRow(row.logId);

              // Otimista: some da coluna de Check-ins na hora — o refetch
              // (refreshDashboard, no onSuccess da mutation) traz de volta na
              // coluna "Não Compareceu".
              patchList("checkin", (rows) => rows.filter((r) => r.logId !== row.logId));
              noShow.mutate(target);
              notifyAction(`Marcado como "${label}".`, () => {
                setBusyRowId(row.logId);
                revert.mutate({ ...target, from: "no_show" });
              });
            }
          : undefined,
      onAlignTime: (row: ArrivalRow) => {
        const t = colKind === "checkin" ? "15:00" : "11:00";
        const prev = row.arrivalTimeOverride ?? null;
        setBusyRowId(row.logId);
        pinRow(row.logId);

        upsert.mutate({ ...statusTarget(row), kind: colKind, arrivalTimeOverride: t });
        notifyAction(`Horário alinhado ao padrão (${t}).`, () => {
          setBusyRowId(row.logId);
          upsert.mutate({ ...statusTarget(row), kind: colKind, arrivalTimeOverride: prev });
        });
      },
      onNote: (row: ArrivalRow, note: string | null) => {
        const prev = row.note ?? null;
        setBusyRowId(row.logId);
        upsert.mutate({ ...statusTarget(row), kind: colKind, note });
        notifyAction(note ? "Observação salva." : "Observação removida.", () => {
          setBusyRowId(row.logId);
          upsert.mutate({ ...statusTarget(row), kind: colKind, note: prev });
        });
      },
      onEditDates: (row: ArrivalRow, dates: { checkinDate?: string; checkoutDate?: string | null }) => {
        const prev = { checkinDate: row.guestCheckin, checkoutDate: row.guestCheckout ?? null };
        setBusyRowId(row.logId);
        updateDates.mutate({ logId: row.logId, ...dates });
        notifyAction("Datas atualizadas.", () => {
          setBusyRowId(row.logId);
          updateDates.mutate({ logId: row.logId, ...prev });
        });
      },
      onEditPredictedDate: (row: ArrivalRow, date: string | null) => {
        const prev = row.arrivalDateOverride ?? null;
        setBusyRowId(row.logId);
        pinRow(row.logId);

        // Otimista, mesmo racional do handleEditTime/optimisticMove.
        patchList(colKind, (rows: ArrivalRow[]) =>
          rows.map((r) => (r.logId === row.logId ? { ...r, arrivalDateOverride: date } : r)),
        );
        upsert.mutate({ ...statusTarget(row), kind: colKind, arrivalDateOverride: date });
        notifyAction(date ? "Data prevista atualizada." : "Data prevista removida.", () => {
          setBusyRowId(row.logId);
          patchList(colKind, (rows: ArrivalRow[]) =>
            rows.map((r) => (r.logId === row.logId ? { ...r, arrivalDateOverride: prev } : r)),
          );
          upsert.mutate({ ...statusTarget(row), kind: colKind, arrivalDateOverride: prev });
        });
      },
      onEditTime: (row: ArrivalRow, time: string | null) => handleEditTime(row, colKind, time),
      // Limpa os dois campos (Data + Horário previstos) de uma vez —
      // botão só aparece quando pelo menos um dos dois estiver preenchido.
      onClearPredicted: (row: ArrivalRow) => {
        const prevDate = row.arrivalDateOverride ?? null;
        const prevTime = row.arrivalTimeOverride ?? null;
        setBusyRowId(row.logId);
        pinRow(row.logId);

        patchList(colKind, (rows: ArrivalRow[]) =>
          rows.map((r) => (r.logId === row.logId ? { ...r, arrivalDateOverride: null, arrivalTimeOverride: null } : r)),
        );
        upsert.mutate({
          ...statusTarget(row),
          kind: colKind,
          arrivalDateOverride: null,
          arrivalTimeOverride: null,
        });
        notifyAction("Previsão de data e horário removida.", () => {
          setBusyRowId(row.logId);
          patchList(colKind, (rows: ArrivalRow[]) =>
            rows.map((r) =>
              r.logId === row.logId ? { ...r, arrivalDateOverride: prevDate, arrivalTimeOverride: prevTime } : r,
            ),
          );
          upsert.mutate({
            ...statusTarget(row),
            kind: colKind,
            arrivalDateOverride: prevDate,
            arrivalTimeOverride: prevTime,
          });
        });
      },

      busyRowId,
      // Antes "Estadia"/"Limpeza" ficavam com opacity-70 (pra parecer
      // menos urgente) — só que isso também fazia o card parecer menos card,
      // sem o mesmo peso visual dos outros. Agora todos têm o mesmo layout.
      muted: false,
      cleaningPendingPropIds,
      expandedId: expandedByColumn[colKey],
      onExpandedChange: (id: string | null) => setExpandedByColumn((prev) => ({ ...prev, [colKey]: id })),
      nextCheckinByProperty: colMode === "cleaning" ? nextCheckinByProperty : undefined,
    };
  }

  // Painel de engajamento, no TOPO da página (antes dos cards de
  // check-ins/checkouts). Some quando não há dado, igual já era. É um card
  // só, no celular e no computador, com as duas métricas em anéis — o
  // quadrante aprovado em 17/09/2026.
  /* PADRÃO "A · NOITE" (mockup aprovado, 17/09/2026): o bloco de engajamento
     é o único com o contorno de neon em movimento — o mesmo da landing — e um
     brilho roxo saindo do canto superior esquerdo. O acento lateral de 3px
     saiu: com o contorno inteiro aceso ele virava um segundo traço. */
  const engagementCardBg = "radial-gradient(120% 90% at 0% 0%, rgba(124,26,216,0.16), transparent 60%)";
  const engagementRing = (
    <span aria-hidden="true" className="absolute inset-0 overflow-hidden rounded-[16px]">
      <span
        className="lp-ring"
        style={{
          background:
            "conic-gradient(from 0deg, var(--ds-ring-edge) 0deg, var(--ds-ring-edge) 250deg, var(--color-brand-purple) 300deg, var(--ds-ring-hi) 325deg, var(--color-brand-magenta) 345deg, var(--ds-ring-edge) 360deg)",
        }}
      />
    </span>
  );
  /* UM "i" SÓ, no canto superior direito, explicando as DUAS métricas (pedido
     explícito, 18/09/2026: "coloque apenas um ícone 'i' contendo a informação
     de ambos os cards do engajamento, no canto superior direito"). Antes cada
     anel tinha o seu, e os dois textos eram quase iguais. O fio que vai
     sumindo entre o rótulo e o "i" fecha a linha sem pedir mais nada. */
  const engagementEyebrow = (
    <PanelHeading
      lgCentered
      className="mb-3 lg:mb-0"
      title="Guia do hóspede"
      dot={
        <span
          aria-hidden="true"
          className="size-1.5 shrink-0 rounded-full bg-gradient-to-br from-brand-purple to-brand-magenta"
        />
      }
      right={
        <InfoHint title="Guia do hóspede">
          {/* Uma linha por indicador (board de 08/11/2026): quem lê acha cada status sem garimpar o parágrafo. */}
          <span className="block">
            Conta as reservas com check-ins pendentes no dia de hoje (cada hóspede conta uma vez).
          </span>
          <span className="my-2 block h-px bg-foreground/10" aria-hidden="true" />
          <span className="block">
            <b className="font-semibold text-foreground">• Viram instruções Check-In</b> — abriram as Instruções da
            sessão “Chegada” ao menos uma vez.
          </span>
          <span className="mt-1.5 block">
            <b className="font-semibold text-foreground">• Viram senha de acesso</b> — visualizaram as senhas no guia ao
            menos uma vez.
          </span>
        </InfoHint>
      }
    />
  );
  /* O Guia some quando não há dado de engajamento (nenhum check-in no período
     e nenhum com senha); enquanto carrega, continua à vista. */
  const engagementHasData = (engQ.data?.checkinsInPeriod ?? 0) > 0 || (engQ.data?.checkinsWithCodes ?? 0) > 0;
  const showGuia = engQ.isLoading || engagementHasData;
  /* AS 4 ARRUMAÇÕES DO TOPO NO DESKTOP (mockups 09/11/2026): o Guia (à
     esquerda) e a Fila de Limpeza (última peça do bloco de cartões) aparecem
     ou somem conforme haja dado; os cartões nunca esticam numa faixa larga.
       · Guia + Fila: Guia 742 | 6 colunas (linha 1 = 2 cartões de 3, linha 2 = 3 de 2);
       · só Guia:     Guia 742 | 2 colunas (2×2);
       · só Fila:     5 cartões iguais numa linha, Fila por último;
       · nenhum:      4 cartões iguais numa linha. */
  const showFila = cleaningRows.length > 0;
  const topWrapCols = showGuia ? "lg:grid-cols-[742fr_624fr]" : "lg:grid-cols-1";
  const topTilesCols = showGuia ? (showFila ? "lg:grid-cols-6" : "lg:grid-cols-2") : showFila ? "lg:grid-cols-5" : "lg:grid-cols-4";
  const tileRow1Span = showGuia && showFila ? "lg:col-span-3" : "lg:col-span-1";
  const tileRow2Span = showGuia && showFila ? "lg:col-span-2" : "lg:col-span-1";
  function renderEngagementTop() {
    if (!showGuia) return null;

    /* UM CARD SÓ, no celular e no computador (mockup aprovado, 17/09/2026).
       Antes o computador quebrava em dois cards, um por métrica — só um
       deles com o contorno de neon, o que deixava os dois desencontrados.
       Agora é o mesmo quadrante nas duas telas: o próprio `EngagementBars`
       muda a arrumação de cada anel conforme a largura. */
    return (
      <div className="relative overflow-hidden rounded-[16px] p-px lg:h-full">
        {engagementRing}
        <div
          className="relative rounded-[15px] bg-card p-4 lg:flex lg:h-full lg:flex-col lg:px-5 lg:pb-0 lg:pt-[13px]"
          style={{ backgroundImage: engagementCardBg }}
        >
          {engagementEyebrow}
          <EngagementBars
            loading={engQ.isLoading}
            checkins={engQ.data?.checkinsInPeriod ?? 0}
            checkinsWithCodes={engQ.data?.checkinsWithCodes ?? 0}
            checkinBreakdown={engQ.data?.checkinBreakdown}
            codesBreakdown={engQ.data?.codesBreakdown}
            todayOnly={engRange === "today"}
          />
        </div>
      </div>
    );
  }

  const opActions =
          view === "resumo" ? undefined : (
            <>
              {/* "NOVA LIMPEZA" (mockup aprovado, 02/10/2026: "sobre o botão
                  de adicionar, está ótimo"): o "+" entra na mesma peça dos
                  Filtros, no Kanban e na Limpeza. Só aparece para quem pode
                  criar — o próprio componente decide e, se não puder, não
                  desenha nada (a peça fica como era). */}
              {/* Só na aba LIMPEZA (pedido explícito, 09/10/2026): o Kanban não é
                  lugar de criar limpeza — o "+" saiu daqui. */}
              {/* ABA SERVIÇOS (23/10/2026): o filtro de situação (só no
                  computador — no celular é a 1ª linha do menu Filtros) vem
                  ANTES do "+", que abre "Sobre o que é a situação?". */}
              {view === "limpeza" && (
                <>
                  <SituationFilterSegment
                    options={situationOptions}
                    value={serviceSituation}
                    onChange={setServiceSituation}
                  />
                  <NewServiceButton />
                </>
              )}
              {/* Aba Serviços (23/10/2026): saíram da barra o interruptor "últimos/próximos
                  7 dias" e o selo do período. O período mora SÓ dentro do botão Filtros,
                  sempre pré-selecionado em "Últimos 7 dias". */}
              {/* O BOTÃO "PENDÊNCIAS" MUDOU DE ABA (pedido explícito,
                  18/09/2026): saiu do Kanban e passou a morar nos REGISTROS,
                  que é onde as pendências já aparecem ("Precisam de atenção"). */}
              {view === "kanban" &&
                (() => {
                  const current = KANBAN_STATUS_TABS.find((t) => t.key === mobileTab) ?? KANBAN_STATUS_TABS[0];
                  const CurrentIcon = current.icon;
                  return (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          title="Trocar status do Kanban"
                          aria-label="Trocar status do Kanban"
                          /* Botão LARGO (09/10/2026): rótulo + selo não cabem
                             nos 48px dos outros ícones — os botões ficavam um
                             sobre o outro. `data-action-wide` o tira da regra
                             de 48px; a busca (flex-1 min-w-0) encolhe para
                             dar o espaço. */
                          data-action-wide
                          /* Cor neutra de volta (pedido explícito,
                             25/09/2026: "remova as cores dos botoes dos
                             status do kanban e da aba limpeza") — a cor por
                             status do mockup de 25/09/2026 saiu. */
                          className={`${ACTION_SEGMENT} ${ACTION_BUTTON_TONE} lg:w-auto lg:gap-1.5 lg:px-3`}
                        >
                          <CurrentIcon className={ACTION_ICON_LABELED} />
                          <span className={ACTION_LABEL}>{current.label}</span>
                          {/* Selo SEMPRE dourado, igual ao de "Pendências" —
                              pedido explícito,
                              25/09/2026: "sempre dourado, igual Pendências",
                              não herda a cor do status acima. Mesmas medidas e
                              cores exatas do selo original. */}
                          <span className={ACTION_COUNT_SEAL}>
                            {current.count > 99 ? "99+" : current.count}
                          </span>
                          {/* Seta "⌄" removida (pedido explícito, 25/09/2026:
                              "remova a seta que colocamos ao lado direito do
                              status no botao para alterar status do
                              kanban"). */}
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="start" className="min-w-[200px]">
                        {KANBAN_STATUS_TABS.map((t) => {
                          const Icon = t.icon;
                          return (
                            <DropdownMenuItem key={t.key} onSelect={() => setMobileTab(t.key)} className="gap-2">
                              <Icon className="size-3.5 shrink-0" />
                              <span className="min-w-0 flex-1 truncate">{t.label}</span>
                              <span className="tabular-nums text-xs opacity-60">{t.count}</span>
                            </DropdownMenuItem>
                          );
                        })}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  );
                })()}
              {/* O calendário da barra é SÓ o filtro rápido de período (26/10/2026):
                  abre direto o calendário e escreve no mesmo `periodRange` da página.
                  "Bloquear datas" saiu daqui — barra de ferramentas é busca e filtros. */}
              <PeriodQuickFilterButton
                value={periodRange}
                onChange={setPeriodRange}
                min={view === "limpeza" ? cleaningDemandBounds?.min : null}
                max={null}
                /* Financeiro/Serviços (mockup Fin-13, 18/11/2026): só "Próximos 7 dias" e "Este mês",
                   na linha do título, como o "Ir para". O padrão da página segue no atalho "7 Dias". */
                presets={view === "limpeza" ? ["next7", "month"] : undefined}
                /* Atalho do padrão da página (09/11/2026): Serviços = "7 Dias"
                   (hoje + 6 anteriores); Kanban = "Hoje". */
                shortcut={{
                  label: view === "limpeza" ? "7 Dias" : "Hoje",
                  active: !periodRange,
                  onSelect: () => setPeriodRange(null),
                }}
              />
              <CalendarFiltersButton
                compactTrigger
                hidePeriod
                periodRange={periodRange}
                onPeriodRangeChange={setPeriodRange}
                cityFilters={cityFilters}
                onCityFiltersChange={setCityFilters}
                cityOptions={cityOptions}
                ownerFilters={ownerFilters}
                onOwnerFiltersChange={setOwnerFilters}
                ownerOptions={ownerOptions}
                ownerSubtitles={ownerSubtitles}
                providerFilters={providerFilters}
                onProviderFiltersChange={setProviderFilters}
                providerOptions={providerOptions}
                providerSubtitles={providerSubtitles}
                hasCustomFilters={hasCustomFilters || (view === "limpeza" && serviceSituation !== null)}
                {...(view === "limpeza"
                  ? {
                      propertyFilters,
                      onPropertyFiltersChange: setPropertyFilters,
                      propertyOptions,
                      situationOptions,
                      situation: serviceSituation,
                      onSituationChange: setServiceSituation,
                      defaultPeriodLabel: "Últimos 7 dias",
                    }
                  : {})}
                onClearAll={clearAllFilters}
                screenshot={
                  view === "kanban"
                    ? { targetRef: kanbanRowRef, fileName: "kanban" }
                    : { targetRef: pageRef, fileName: "limpeza" }
                }
                // Limite do calendário de "Período" SÓ NA ABA LIMPEZA (pedido
                // explícito, 23/09/2026) — no Kanban este mesmo botão continua
                // com o calendário livre, sem os limites de demanda.
                demandMin={view === "limpeza" ? (cleaningDemandBounds?.min ?? null) : null}
                demandMax={null}
              />
            </>
          );

  return (
    // Alinhado à esquerda (sem mx-auto): com o menu recolhido a área fica mais
    // larga e o centramento aumentava a margem esquerda.
    /* PADRÃO "A · NOITE" (mockup aprovado, 17/09/2026): respiro lateral de
       14px no celular e um pouco mais de ar entre os blocos (10px). Sem halo/degradê no
       fundo da página (pedido 17/11/2026: degradê só dentro de cartão específico). */
    <div
      ref={pageRef}
      className={`ds-page relative w-full max-w-none px-3.5 sm:px-5 lg:px-8 lg:pl-4 ${
        accountEmpty ? "pb-5 pt-2.5 lg:pb-8 lg:pt-2.5" : "py-5 lg:py-8"
      }`}
    >
      {accountEmpty ? (
        <EmptyOccupancyCard />
      ) : (
      <OperationShell
        view={view}
        /* O Operacional NÃO tem ações no título (pedido explícito,
           09/09/2026): ele não usa filtros de período/cidade/proprietário —
           quem filtra ali é o próprio calendário de ocupação, com o botão
           dele. Um botão de filtro que não filtra a tela seria pior do que
           não ter botão. */
        title={
          view === "limpeza"
            ? `${servicesTexts.pageTitle ?? "Limpezas"} · ${titleRangeLabel}`
            : undefined
        }
      />
      )}

      {accountEmpty ? null : view === "resumo" ? (
        <div className="ds-stack">
          {/* Grade única dos KPIs — a ordem visual diverge entre mobile e
              desktop (pedido explícito), então cada card carrega sua própria
              posição via classes "order" (mobile) e "lg:order" (desktop) em
              vez de duplicar o JSX.
              Pedido explícito (mais recente): os botões de filtro (Período,
              Cidade, Proprietário, limpar) saíram desta grade — viraram UM
              botão só (`CalendarFiltersButton`), ao lado do título
              "Calendário de ocupação" (ver dentro de `OccupancyPanel`
              abaixo). Isso também resolveu o pedido de trocar a ordem de
              "Em Estadia"/"Imóveis livres" com o calendário: agora o
              calendário vem ANTES desses dois cards, não depois.
              Mobile (grid-cols-2): pendentes → amanhã → liberado p/ limpeza
              → calendário → em estadia → imóveis livres. "Liberado para
              Limpeza" mantém o destaque âmbar (compact + `highlight="amber"`).
              "Limpezas Realizadas"/"Custo Total Limpeza" se mudaram pra aba
              própria "Limpeza" (não aparecem mais aqui).
              Desktop (lg:grid-cols-4): os 4 cards de pendentes/amanhã numa
              única linha → liberado p/ limpeza (faixa cheia) → calendário →
              em estadia e imóveis livres na linha seguinte. */}
          <div className="ds-card-grid grid-cols-2 lg:grid-cols-4">
            {/* Engajamento do guia — fica no topo, antes de tudo (pedido
                explícito), com destaque. Ver renderEngagementTop acima. No
                celular é o 1º item da grade (`order-none`→ antes do "Hoje"); no
                desktop mora à esquerda dos cartões. */}
            <div className={`contents lg:col-span-4 lg:grid lg:gap-[var(--ds-grid-gap)] ${topWrapCols}`}>
              {showGuia ? (
                <div className="order-[0] col-span-2 lg:order-none lg:col-span-1 lg:h-[142px]">{renderEngagementTop()}</div>
              ) : null}
              <div className={`contents lg:grid lg:auto-rows-[66px] lg:gap-[var(--ds-grid-gap)] ${topTilesCols}`}>
            {/* Rótulos de seção ("Hoje", "Amanhã", "Ocupação") removidos no celular (pedido explícito,
                10/11/2026). */}
            <div className={`order-2 lg:order-1 ${tileRow1Span}`}>
              <KpiCard
                deskTile="stacked"
                label="Check-ins Pendentes"
                openSignal={pushSignal("checkins")}
                rows={checkinPendingRows}
                icon={LogIn}
                tone="primary"
                loading={checkinListQ.isLoading}
                onRefresh={() => checkinListQ.refetch()}
                rangeLabel={rangeLabel[range]}
                // Azul claro enquanto houver pendência, verde quando zerar —
                // mesmo tom "in"/"in-pending" usado no calendário.
                shadowTone={checkinPendingRows.length > 0 ? "sky" : "emerald"}
                pinnedIds={pinnedRowIds}
                cardProps={arrivalGroupPropsFor("checkin", checkinPendingRows)}
                valueSizeClass={opBigSize}
              />
            </div>
            <div className={`order-3 lg:order-2 ${tileRow1Span}`}>
              <KpiCard
                deskTile="stacked"
                label="Checkouts Pendentes"
                openSignal={pushSignal("checkouts")}
                rows={checkoutPendingRows}
                icon={LogOut}
                tone="primary"
                loading={checkoutListQ.isLoading}
                onRefresh={() => checkoutListQ.refetch()}
                rangeLabel={rangeLabel[range]}
                // Laranja (mesmo tom do "out" no calendário) enquanto houver
                // pendência, verde quando zerar.
                shadowTone={checkoutPendingRows.length > 0 ? "amber" : "emerald"}
                pinnedIds={pinnedRowIds}
                cardProps={arrivalGroupPropsFor("checkout", checkoutPendingRows)}
                valueSizeClass={opBigSize}
              />
            </div>
            <div className={`order-6 lg:order-3 ${tileRow2Span}`}>
              <KpiCard
                deskTile="stacked"
                label="Check-ins amanhã"
                rows={tomorrowCheckinPendingRows}
                icon={CalendarCheck}
                tone="primary-soft"
                loading={tomorrowCheckinListQ.isLoading}
                onRefresh={() => tomorrowCheckinListQ.refetch()}
                rangeLabel="Amanhã"
                pinnedIds={pinnedRowIds}
                cardProps={arrivalGroupPropsFor("checkin", tomorrowCheckinPendingRows)}
                valueSizeClass={opBigSize}
              />
            </div>
            <div className={`order-7 lg:order-4 ${tileRow2Span}`}>
              <KpiCard
                deskTile="stacked"
                label="Checkouts amanhã"
                openSignal={pushSignal("checkouts-amanha")}
                rows={tomorrowCheckoutPendingRows}
                icon={CalendarX}
                tone="primary-soft"
                loading={tomorrowCheckoutListQ.isLoading}
                onRefresh={() => tomorrowCheckoutListQ.refetch()}
                rangeLabel="Amanhã"
                pinnedIds={pinnedRowIds}
                cardProps={arrivalGroupPropsFor("checkout", tomorrowCheckoutPendingRows)}
                valueSizeClass={opBigSize}
              />
            </div>

            {/* Fila de Limpeza — faixa fina, largura total (só quando houver
                1+), mantendo o destaque âmbar (borda + gradiente + acento
                lateral). Fica logo depois dos 4 KPIs do topo. */}
            {showFila ? (
              <div className={`order-4 col-span-2 lg:order-5 ${tileRow2Span}`}>
                <KpiCard
                  deskTile="stacked"
                  label="Fila de Limpeza"
                  openSignal={pushSignal("limpeza")}
                  rows={cleaningRows}
                  icon={Sparkles}
                  tone="primary-soft"
                  loading={checkoutListQ.isLoading}
                  onRefresh={() => checkoutListQ.refetch()}
                  rangeLabel={rangeLabel[range]}
                  compact
                  highlight="amber"
                  pinnedIds={pinnedRowIds}
                  cardProps={arrivalGroupPropsFor("cleaning", cleaningRows)}
                />
              </div>
            ) : null}
              </div>
            </div>

            {/* Calendário de ocupação — pedido explícito: agora vem ANTES de
                "Em Estadia"/"Imóveis livres" (antes vinha depois). Os
                filtros (Período/Cidade/Proprietário/limpar) não ficam mais
                numa linha própria aqui — viraram o botão único
                `CalendarFiltersButton` dentro do cabeçalho do próprio
                `OccupancyPanel`, ao lado do título. No desktop, largura de
                2 colunas (`lg:col-span-2`); `lg:col-start-1` garante que ele
                sempre abre uma linha nova própria (cols 3-4 dessa linha
                ficam livres para nada, já que não há mais nenhum outro item
                com esse mesmo order). No mobile não muda (col-span-2 =
                largura cheia da grade de 2 colunas). */}
            {/* LAYOUT ATUAL (pedido explícito, 16/10/2026, mockup "Dashboard-Layout"
                aprovado): no computador o calendário ocupa a LARGURA TOTAL (4
                colunas) e "Em Estadia"/"Imóveis livres" descem para a linha de
                baixo, lado a lado (meia largura cada). No celular nada muda.
                O texto abaixo descreve o layout ANTERIOR (3 colunas + cards à
                direita), mantido só como histórico. */}
            {/* (ANTERIOR) NO COMPUTADOR o calendário ocupava 3 das 4 colunas e OCUPAVA DUAS
                LINHAS (`lg:row-span-2`): com isso "Em Estadia" e "Imóveis
                livres" caem sozinhos na 4ª coluna, um embaixo do outro, à
                direita dele — exatamente o mockup aprovado (pedido explícito,
                18/09/2026). A regra anti-corte do calendário continua
                valendo sem nenhum ajuste: ele mede a PRÓPRIA largura por
                ResizeObserver, então em 3 colunas simplesmente cabem menos
                dias inteiros, nunca um dia cortado na margem. */}
            <div className="order-9 col-span-2 lg:order-6 lg:col-span-4 lg:col-start-1">
              <OccupancyPanel
                loading={occupancyQ.isLoading || !calendarReady}
                start={occupancyQ.data?.start ?? occStart}
                days={occupancyQ.data?.days ?? occDays}
                properties={calendarRows}
                stays={calendarStays}
                checkedInPropertyIds={calendarCheckedIn}
                periodRange={periodRange}
                onPeriodRangeChange={setPeriodRange}
                cityFilters={cityFilters}
                onCityFiltersChange={setCityFilters}
                cityOptions={cityOptions}
                ownerFilters={ownerFilters}
                onOwnerFiltersChange={setOwnerFilters}
                ownerOptions={ownerOptions}
                ownerSubtitles={ownerSubtitles}
                providerFilters={providerFilters}
                onProviderFiltersChange={setProviderFilters}
                providerOptions={providerOptions}
                providerSubtitles={providerSubtitles}
                hasCustomFilters={hasCustomFilters}
                onClearAllFilters={clearAllFilters}
                leading={
                  isLgPage ? (
                    <>
                      <FreePropertiesCard
                        bar
                        loading={occupancyQ.isLoading}
                        properties={freeProperties}
                        day={occStart}
                        valueSizeClass={opBigSize}
                        onRefresh={() => occupancyQ.refetch()}
                      />
                      <KpiCard
                        deskTile="bar"
                        label="Em Estadia"
                        openSignal={pushSignal("estadia")}
                        rows={stayRows}
                        icon={BedDouble}
                        tone="primary-soft"
                        loading={checkinListQ.isLoading}
                        onRefresh={() => checkinListQ.refetch()}
                        rangeLabel={rangeLabel[range]}
                        pinnedIds={pinnedRowIds}
                        cardProps={arrivalGroupPropsFor("stay", stayRows)}
                        valueSizeClass={opBigSize}
                      />
                    </>
                  ) : undefined
                }
              />
            </div>

            {/* "Limpezas Realizadas" e "Custo Total Limpeza" se mudaram pra
                aba própria "Limpeza" (pedido explícito) — ver
                view === "limpeza" mais abaixo. No computador estes dois não
                começam mais uma linha nova: caem na 4ª coluna, ao lado do
                calendário (que ocupa as três primeiras e duas linhas). No
                celular continuam lado a lado, meia largura cada. */}
            {/* NO COMPUTADOR os dois viram UMA célula só, empilhados com o
                mesmo respiro dos outros cards — antes eram duas células da
                grade e as linhas (altas por causa do calendário) abriam um vão
                enorme entre eles (pedido explícito, 18/09/2026: "o card
                imóveis livres ficou longe do card em estadia.. precisa ficar
                logo na sequência"). No celular `contents` some com o invólucro
                e os dois voltam a ser dois itens da grade, meia largura cada,
                exatamente como eram. */}
            {/* No computador os dois moram na barra de busca do calendário
                (mockup 09/11/2026); aqui só no celular. */}
            {!isLgPage ? (
            <div className="contents lg:order-7 lg:col-span-4 lg:col-start-1 lg:grid lg:grid-cols-2 lg:gap-[var(--ds-grid-gap)]">
              <div className="order-10 col-span-1">
                <KpiCard
                  deskTile="inline"
                  label="Em Estadia"
                  openSignal={pushSignal("estadia")}
                  rows={stayRows}
                  icon={BedDouble}
                  tone="primary-soft"
                  loading={checkinListQ.isLoading}
                  onRefresh={() => checkinListQ.refetch()}
                  rangeLabel={rangeLabel[range]}
                  pinnedIds={pinnedRowIds}
                  cardProps={arrivalGroupPropsFor("stay", stayRows)}
                valueSizeClass={opBigSize}
                />
              </div>
              <div className="order-11 col-span-1">
                <FreePropertiesCard
                  loading={occupancyQ.isLoading}
                  properties={freeProperties}
                  day={occStart}
                  valueSizeClass={opBigSize}
                  onRefresh={() => occupancyQ.refetch()}
                />
              </div>
            </div>
            ) : null}
          </div>

        </div>
      ) : null}

      {view === "limpeza" ? (
        <>
          {/* Aba nova (pedido explícito): "Limpezas Realizadas" e "Custo
              Total Limpeza" saíram do Dashboard e vieram morar aqui, junto
              com as próximas métricas de limpeza que ainda vamos adicionar.
              Pedido explícito (mais recente): os 3 botões de filtro
              separados (que já eram uma cópia independente dos do
              Dashboard) viraram o MESMO botão único `CalendarFiltersButton`
              usado lá — mesmo estado (período/cidade/proprietário), só que
              aqui só afeta os cards desta aba. */}
          {/* Cards de limpeza — mais métricas chegam aqui conforme forem
              implementadas. */}
          {/* O RESPIRO DA REGRA, SÓ NESTA ABA (18/09/2026). A Limpeza tinha o
              mesmo aperto que os Registros: `mt-1.5`/`gap-1.5`, 6px entre
              tudo. Agora `ds-page-head` (24px) e `ds-card-grid`
              (10px) entre cartões — ver `styles.css`.

              O ENVOLTÓRIO ESTÁ AQUI DENTRO, e não no invólucro da página, de
              propósito: aquele é compartilhado com o OPERACIONAL, e o cliente
              foi explícito — "não ajuste nada de espaçamentos na página
              operacional, pois ela está perfeita". Mexer lá fora mudaria as
              duas. */}
          {/* TUDO A 10px DALI PARA BAIXO (pedido explícito, 18/09/2026): "entre
              os cards de limpeza realizada/custo total e o quadrante limpezas
              por dia, o mesmo espaçamento que entre limpezas por dia e custo
              total por dia". Cards e gráficos leem como um grupo só; o que os
              separa do cabeçalho é o `ds-page-head` (24px, token --ds-block-gap). */}
          <div className="ds-card-grid">
            {/* BARRA ACIMA DOS CARTÕES (pedido explícito, 28/10/2026): a barra
                que muda os números fica acima do que ela comanda. */}
            <SearchActionRow
              value={opSearch}
              onChange={setOpSearch}
              placeholder="Buscar por imóvel, proprietário, cidade…"
              actions={opActions}
            />
            <div className="ds-card-grid grid-cols-2 lg:grid-cols-4">
              {(() => {
                // Os 4 cartões (mockup 23/10/2026): Limpezas Realizadas, Custo
                // Total Limpeza, Serviços Extras (qtd) e Custo Total Extras
                // (R$). Com uma situação que não é limpeza, os dois primeiros
                // zeram e os dois últimos mostram só aquela situação.
                const cleanCount = limpezaOn ? cleaningScreen.countValue : 0;
                const cleanCost = limpezaOn ? cleaningScreen.costValue : 0;
                const sizes = bigNumberSizeClass([
                  String(cleanCount),
                  centsToBRLShort(cleanCost),
                  String(extrasCount),
                  centsToBRLShort(extrasCents),
                ]);
                const extrasLoading = extrasActive ? extrasQ.isLoading : false;
                return (
                  <>
                    <div className="col-span-1">
                      <StatDisplayCard
                        label={cleaningScreen.countLabel}
                        detailItems={limpezaOn ? cleaningTrendData?.items : undefined}
                        value={cleanCount}
                        valueSizeClass={sizes}
                        icon={CheckCircle2}
                        loading={cleaningScreen.statsLoading}
                        note={limpezaOn ? cleaningScreen.countNote : null}
                        breakdown={limpezaOn ? cleaningScreen.breakdown : undefined}
                      />
                    </div>
                    <div className="col-span-1">
                      <StatDisplayCard
                        label={cleaningScreen.costLabel}
                        detailItems={limpezaOn ? cleaningTrendData?.items : undefined}
                        value={centsToBRLShort(cleanCost)}
                        valueSizeClass={sizes}
                        icon={Banknote}
                        loading={cleaningScreen.statsLoading}
                        note={limpezaOn ? cleaningScreen.costNote : null}
                        breakdown={limpezaOn ? cleaningScreen.breakdown : undefined}
                      />
                    </div>
                    <div className="col-span-1">
                      <StatDisplayCard
                        label="Serviços Extras"
                        extraItems={extrasSel}
                        value={extrasCount}
                        valueSizeClass={sizes}
                        icon={Wrench}
                        loading={extrasLoading}
                        breakdown={extrasBreakdown}
                      />
                    </div>
                    <div className="col-span-1">
                      <StatDisplayCard
                        label="Custo Total Extras"
                        extraItems={extrasSel}
                        value={centsToBRLShort(extrasCents)}
                        valueSizeClass={sizes}
                        icon={Receipt}
                        loading={extrasLoading}
                        breakdown={extrasBreakdown}
                      />
                    </div>
                  </>
                );
              })()}
            </div>


            {/* Limpeza completa só entra no custo depois de aprovada (pedido
              explícito, 17/09/2026). O bloco só existe quando há pendência. */}
            <CleaningApprovalPanel ownerId={activeOwnerId} propertyIds={cleaningStatsPropertyIds} enabled={authed} />

            {/* Gráficos de tendência (pedido explícito, combinando as opções A
              e C dos mockups aprovados) — sem mexer no layout dos cards
              acima, só adicionando estes logo abaixo. */}
            {/* Os MESMOS componentes nas duas janelas e no período
                personalizado — só a fonte muda (ver `cleaningScreen`). */}
            <div ref={fitAnchorRef} className="ds-card-grid grid-cols-1 lg:grid-cols-2">
              <CleaningDailyBarChart
                fitH={fitRows?.charts}
                title={servicesTexts.barTitle}
                data={cleaningChartDaily}
                detail={servicesDetail(cleaningScreen.barDetail)}
                loading={cleaningScreen.trendLoading || (extrasActive && extrasQ.isLoading)}
                series={cleaningScreen.series}
              />
              <CleaningDailyAreaChart
                fitH={fitRows?.charts}
                title={servicesTexts.areaTitle}
                data={cleaningChartDaily}
                detail={servicesDetail(cleaningScreen.areaDetail)}
                loading={cleaningScreen.trendLoading || (extrasActive && extrasQ.isLoading)}
                series={cleaningScreen.series}
              />
            </div>
            {/* Top 5 ocupa a MESMA largura do gráfico da esquerda (pedido
                explícito, 21/09/2026). O painel de Eficiência foi excluído por
                inteiro em 29/10/2026. */}
            <div className="ds-card-grid grid-cols-1 lg:grid-cols-2 items-stretch">
              <div>
                <CleaningCostComposition
                  fitH={fitRows?.bottom}
                  days={cleaningChartDaily?.length ?? 0}
                  cleanCents={limpezaOn ? cleaningScreen.costValue : 0}
                  cleanCount={limpezaOn ? cleaningScreen.countValue : 0}
                  extraCents={extrasCents}
                  extraCount={extrasCount}
                  loading={cleaningScreen.statsLoading || cleaningScreen.trendLoading || (extrasActive && extrasQ.isLoading)}
                />
              </div>
              <div>
                <CleaningTopProperties
                  fitH={fitRows?.bottom}
                  days={cleaningChartDaily?.length ?? 0}
                  items={servicesBreakdown}
                  loading={cleaningScreen.trendLoading || (extrasActive && extrasQ.isLoading)}
                  series={cleaningScreen.series}
                  unit={servicesTexts.unit}
                  subtitle={servicesTexts.topSub}
                />
              </div>
            </div>
          </div>

        </>
      ) : null}

      {view === "kanban" ? (
        <>
          {/* Quadro de operação — Kanban por status, colunas lado a lado (estilo
              Jira). Antes era uma lista só com um dropdown pra trocar de status;
              agora todos os status ficam visíveis ao mesmo tempo, e "puxar" um
              card de um status pro outro fica visual, não escondido atrás de um
              menu. */}
          {/* Respiro menu → 1º bloco = `ds-page-head` do OperationShell (24px); daqui para baixo, `ds-stack` (10px). Nada de mt/space-y soltos. */}
          <section className="ds-stack rounded-none bg-transparent p-0">
            <SearchActionRow
              value={opSearch}
              onChange={setOpSearch}
              placeholder="Buscar por imóvel, hóspede, proprietário…"
              actions={opActions}
            />
            {/* A faixa de Filtros/Pendências/print que ficava aqui SAIU: as três
                ações moram na linha do título (ver OperationShell `actions`).
                No desktop isso devolve uma faixa inteira ao quadro; no mobile,
                além da faixa, as abas de status passam a ter a largura toda —
                antes um botão fixo comia ~90px do lado direito delas. */}
            {/* Mobile: abas roláveis, uma coluna ativa por vez — 5 colunas lado a
                lado não cabem numa tela estreita. O item ativo usa sempre o
                gradiente da marca (mesmo tratamento de toda aba/badge ativo do
                app), não uma cor diferente por aba. Filtros/Pendências ficam
                numa linha própria ACIMA da barra de abas — mesma posição que
                já usam na aba Limpeza (irmã desta, no mesmo header). */}
            <div className="ds-stack sm:hidden">
              {/* A faixa de abas roláveis (Check-ins/Checkouts/Fila Limpeza/…)
                  que ficava aqui SAIU (pedido explícito, 25/09/2026): a mesma
                  troca de status agora mora no dropdown à esquerda de
                  "Filtros", na linha do título (`KanbanStatusDropdown`, ver
                  `actions` do `OperationShell` acima) — pra otimizar espaço,
                  já que as duas faziam a mesma coisa. `mobileTab` continua
                  sendo o estado que decide o que aparece abaixo; só mudou
                  quem escreve nele. */}

              {/* Ref só pro print (ScreenshotButton acima) — captura sempre a
                  aba atualmente montada, seja qual for. */}
              <div ref={kanbanMobileScreenshotRef}>
                {mobileTab === "checkin" &&
                  (kanbanCheckinListQ.isLoading ? (
                    <ColumnLoading />
                  ) : kanbanCheckinPendingRows.length === 0 ? (
                    <ColumnEmpty />
                  ) : (
                    <ArrivalGroup title="" {...arrivalGroupPropsFor("checkin", kanbanCheckinPendingRows)} compact />
                  ))}
                {mobileTab === "checkout" &&
                  (kanbanCheckoutListQ.isLoading ? (
                    <ColumnLoading />
                  ) : kanbanCheckoutPendingRows.length === 0 ? (
                    <ColumnEmpty />
                  ) : (
                    <ArrivalGroup title="" {...arrivalGroupPropsFor("checkout", kanbanCheckoutPendingRows)} compact />
                  ))}
                {mobileTab === "stay" &&
                  (kanbanCheckinListQ.isLoading ? (
                    <ColumnLoading />
                  ) : kanbanStayRows.length === 0 ? (
                    <ColumnEmpty />
                  ) : (
                    <ArrivalGroup title="" {...arrivalGroupPropsFor("stay", kanbanStayRows)} compact />
                  ))}
                {mobileTab === "cleaning" &&
                  (kanbanCheckoutListQ.isLoading ? (
                    <ColumnLoading />
                  ) : kanbanCleaningRows.length === 0 ? (
                    <ColumnEmpty />
                  ) : (
                    <ArrivalGroup title="" {...arrivalGroupPropsFor("cleaning", kanbanCleaningRows)} compact />
                  ))}
                {mobileTab === "done" &&
                  (concludedQ.isLoading ? (
                    <ColumnLoading />
                  ) : kanbanConcludedRows.length === 0 ? (
                    <ColumnEmpty />
                  ) : (
                    <ArrivalGroup title="" {...arrivalGroupPropsFor("done", kanbanConcludedRows)} compact />
                  ))}
                {mobileTab === "no_show" &&
                  (noShowQ.isLoading ? (
                    <ColumnLoading />
                  ) : kanbanNoShowRows.length === 0 ? (
                    <ColumnEmpty />
                  ) : (
                    <ArrivalGroup title="" {...arrivalGroupPropsFor("no_show", kanbanNoShowRows)} compact />
                  ))}
                {mobileTab === "future" &&
                  (kanbanCheckinListQ.isLoading ? (
                    <ColumnLoading />
                  ) : kanbanFutureRows.length === 0 ? (
                    <ColumnEmpty />
                  ) : (
                    <ArrivalGroup title="" {...arrivalGroupPropsFor("future", kanbanFutureRows)} compact />
                  ))}
              </div>
            </div>

            {/* Desktop/tablet: colunas com largura fixa e confortável, com
                rolagem horizontal quando não couberem todas — igual Jira/Trello
                de verdade. Antes o grid forçava sempre 5 colunas na mesma
                largura da tela toda, então ficava ruim ou bom dependendo de
                quanto espaço sobrava (ex.: menu recolhido ou não). Agora cada
                coluna tem sempre a mesma largura confortável, não importa o
                espaço disponível. */}
            <div ref={kanbanRowRef} className="hidden sm:flex gap-3 items-start overflow-x-auto snap-x pb-2 -mx-1 px-1">
              <div style={{ width: kanbanColWidth }} className="shrink-0 snap-start">
                <KanbanColumn
                  onScroll={() => setExpandedByColumn((prev) => ({ ...prev, checkin: null }))}
                  title="Check-ins"
                  icon={CalendarCheck}
                  count={kanbanCounts.checkin}
                  tone="sky"
                >
                  {kanbanCheckinListQ.isLoading ? (
                    <ColumnLoading />
                  ) : kanbanCheckinPendingRows.length === 0 ? (
                    <ColumnEmpty />
                  ) : (
                    <ArrivalGroup title="" {...arrivalGroupPropsFor("checkin", kanbanCheckinPendingRows)} compact />
                  )}
                </KanbanColumn>
              </div>

              <div style={{ width: kanbanColWidth }} className="shrink-0 snap-start">
                <KanbanColumn
                  onScroll={() => setExpandedByColumn((prev) => ({ ...prev, checkout: null }))}
                  title="Checkouts"
                  icon={CalendarX}
                  count={kanbanCounts.checkout}
                  tone="orange"
                >
                  {kanbanCheckoutListQ.isLoading ? (
                    <ColumnLoading />
                  ) : kanbanCheckoutPendingRows.length === 0 ? (
                    <ColumnEmpty />
                  ) : (
                    <ArrivalGroup title="" {...arrivalGroupPropsFor("checkout", kanbanCheckoutPendingRows)} compact />
                  )}
                </KanbanColumn>
              </div>

              <div style={{ width: kanbanColWidth }} className="shrink-0 snap-start">
                <KanbanColumn
                  onScroll={() => setExpandedByColumn((prev) => ({ ...prev, cleaning: null }))}
                  title="Fila de Limpeza"
                  icon={Sparkles}
                  count={kanbanCounts.cleaning}
                  tone="amber"
                >
                  {kanbanCheckoutListQ.isLoading ? (
                    <ColumnLoading />
                  ) : kanbanCleaningRows.length === 0 ? (
                    <ColumnEmpty />
                  ) : (
                    <ArrivalGroup title="" {...arrivalGroupPropsFor("cleaning", kanbanCleaningRows)} compact />
                  )}
                </KanbanColumn>
              </div>

              <div style={{ width: kanbanColWidth }} className="shrink-0 snap-start">
                <KanbanColumn
                  onScroll={() => setExpandedByColumn((prev) => ({ ...prev, stay: null }))}
                  title="Em Estadia"
                  icon={BedDouble}
                  count={kanbanCounts.stay}
                  tone="emerald"
                >
                  {kanbanCheckinListQ.isLoading ? (
                    <ColumnLoading />
                  ) : kanbanStayRows.length === 0 ? (
                    <ColumnEmpty />
                  ) : (
                    <ArrivalGroup title="" {...arrivalGroupPropsFor("stay", kanbanStayRows)} compact />
                  )}
                </KanbanColumn>
              </div>

              <div style={{ width: kanbanColWidth }} className="shrink-0 snap-start">
                <KanbanColumn
                  onScroll={() => setExpandedByColumn((prev) => ({ ...prev, done: null }))}
                  title="Concluídos"
                  icon={CheckCircle2}
                  count={kanbanCounts.done}
                  tone="zinc"
                >
                  {concludedQ.isLoading ? (
                    <ColumnLoading />
                  ) : kanbanConcludedRows.length === 0 ? (
                    <ColumnEmpty />
                  ) : (
                    <ArrivalGroup title="" {...arrivalGroupPropsFor("done", kanbanConcludedRows)} compact />
                  )}
                </KanbanColumn>
              </div>

              {/* Coluna nova, depois de "Concluídos" (pedido explícito,
                  05/09/2026) — espelha a coluna de Concluídos (mesma busca,
                  mesmo limite de 200/3000 no servidor), só que pros cards
                  marcados como "Não Compareceu" pelo menu "⋮" da coluna de
                  Check-ins. */}
              <div style={{ width: kanbanColWidth }} className="shrink-0 snap-start">
                <KanbanColumn
                  onScroll={() => setExpandedByColumn((prev) => ({ ...prev, no_show: null }))}
                  title="Não Compareceu"
                  icon={UserX}
                  count={kanbanCounts.no_show}
                  tone="zinc"
                >
                  {noShowQ.isLoading ? (
                    <ColumnLoading />
                  ) : kanbanNoShowRows.length === 0 ? (
                    <ColumnEmpty />
                  ) : (
                    <ArrivalGroup title="" {...arrivalGroupPropsFor("no_show", kanbanNoShowRows)} compact />
                  )}
                </KanbanColumn>
              </div>

              <div style={{ width: kanbanColWidth }} className="shrink-0 snap-start">
                <KanbanColumn
                  onScroll={() => setExpandedByColumn((prev) => ({ ...prev, future: null }))}
                  title="Futuras"
                  icon={CalendarClock}
                  count={kanbanCounts.future}
                  tone="zinc"
                >
                  {kanbanCheckinListQ.isLoading ? (
                    <ColumnLoading />
                  ) : kanbanFutureRows.length === 0 ? (
                    <ColumnEmpty />
                  ) : (
                    <ArrivalGroup title="" {...arrivalGroupPropsFor("future", kanbanFutureRows)} compact />
                  )}
                </KanbanColumn>
              </div>
            </div>
          </section>
        </>
      ) : null}

      <ConfirmActionDialog
        open={!!confirmAdvance}
        onOpenChange={(v) => {
          if (!v) setConfirmAdvance(null);
        }}
        title={confirmAdvance?.from === "checkin" ? "Antecipar check-in?" : "Antecipar checkout?"}
        destructive={false}
        confirmLabel="Sim, antecipar"
        description={
          confirmAdvance ? (
            <>
              {confirmAdvance.from === "checkin" ? "O check-in de " : "O checkout de "}
              <strong className="text-foreground">{titleCaseName(confirmAdvance.row.guestName)}</strong>
              {confirmAdvance.row.propertyName ? ` (${confirmAdvance.row.propertyName})` : ""} está previsto para{" "}
              <strong className="text-foreground">
                {new Date(`${confirmAdvance.row.date}T12:00:00`).toLocaleDateString("pt-BR")}
              </strong>
              . Confirmar agora move o card para{" "}
              <strong className="text-foreground">
                {confirmAdvance.from === "checkin" ? "Em Estadia" : "Em Limpeza"}
              </strong>{" "}
              hoje.
            </>
          ) : null
        }
        onConfirm={() => {
          if (confirmAdvance) runAdvance(confirmAdvance.row, confirmAdvance.from);
          setConfirmAdvance(null);
        }}
      />
      {confirmDialog}

      {/* Pergunta obrigatória ao concluir a limpeza: qual tipo foi realizado.
          Sem essa escolha o card não avança — precisa saber o valor a
          registrar (ver getCleaningStats/advanceArrival). */}
      <Dialog
        open={!!cleaningTypePrompt}
        onOpenChange={(v) => {
          if (!v) setCleaningTypePrompt(null);
        }}
      >
        <DialogContent className="w-[calc(100vw-2rem)] sm:w-full sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-base font-display">Qual limpeza foi feita?</DialogTitle>
            {cleaningTypePrompt ? (
              <p className="text-[12.5px] text-muted-foreground break-words">
                {cleaningTypePrompt.row.propertyName ?? titleCaseName(cleaningTypePrompt.row.guestName)}
              </p>
            ) : null}
          </DialogHeader>
          {cleaningTypePrompt ? <CleaningTypeChooser row={cleaningTypePrompt.row} onConfirm={(t) => {
            const row = cleaningTypePrompt.row;
            setCleaningTypePrompt(null);
            runAdvance(row, "cleaning", t);
          }} /> : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* --------- Cabeçalho compartilhado das telas de operação --------- */

const OPERATION_TABS = [
  { view: "resumo" as const, label: "Operacional", to: "/admin/dashboard" },
  { view: "kanban" as const, label: "Kanban", to: "/admin/dashboard/kanban" },
  // A aba "Limpeza" foi MOVIDA para a página "Financeiro" (menu lateral,
  // dentro de Dashboard) — 11/10/2026. Só a CATEGORIA se chama Financeiro; a
  // aba continua "Limpeza". Não aparece mais nas abas do Operacional.
  // Renomeada para "Serviços" em 23/10/2026: além da limpeza, passa a mostrar
  // manutenção, danos, outro e as situações criadas pelo usuário.
  { view: "limpeza" as const, label: "Serviços", to: "/admin/dashboard/financeiro" },
  // "Registros" (09/09/2026): as três primeiras respondem O QUE FAZER; esta
  // responde O QUE FOI FEITO — as fotos, vídeos, áudios e notas que hoje só
  // existem dentro do clipe de uma reserva específica.
  { view: "registros" as const, label: "Registros", to: "/admin/dashboard/registros" },
];

const OPERATION_COPY: Record<OperationView, { title: string }> = {
  resumo: { title: "Operação do Dia" },
  kanban: { title: "Kanban Operacional" },
  limpeza: { title: "Serviços" },
  registros: { title: "Registros" },
};

export function OperationShell({
  view,
  title,
  actions,
}: {
  view: OperationView;
  /** A Limpeza tem DUAS janelas na MESMA tela (últimos 7d / próximos 7d) e o
   * título precisa dizer qual está no ar (pedido explícito). Só o texto muda;
   * o resto da página é idêntico. */
  title?: string;
  /**
   * AS AÇÕES DA TELA MORAM AQUI (mockup aprovado, 09/09/2026).
   *
   * As três telas gastavam uma faixa horizontal inteira só com dois ou três
   * botões, e essa faixa empurrava o conteúdo para baixo justamente onde a
   * tela é mais estreita. Encostadas à direita do bloco título+subtítulo elas
   * não custam altura nenhuma — e, de quebra, passam a estar SEMPRE no mesmo
   * canto nas três telas, que é o que faz a mão aprender um lugar só.
   *
   * `items-center`: alinhadas ao centro do bloco de duas linhas, não ao topo.
   * Alinhado ao topo, o botão encosta no título e a dupla fica torta quando o
   * subtítulo quebra.
   */
  actions?: React.ReactNode;
}) {
  const copy = OPERATION_COPY[view];
  // Data de hoje por extenso, acima do título (padrão "A · Noite", mockup
  // aprovado 17/09/2026). É só a data do aparelho, no fuso de São Paulo —
  // nenhuma regra nova depende dela.
  const hoje = new Date()
    .toLocaleDateString("pt-BR", {
      timeZone: "America/Sao_Paulo",
      weekday: "long",
      day: "numeric",
      month: "long",
    })
    .replace(/^\w/, (c) => c.toUpperCase());
  return (
    /* NO COMPUTADOR, as abas ficam na MESMA LINHA do título, à direita — é o
       que o mockup aprovado mostra (pedido explícito, 18/09/2026: "você havia
       colocado a barra de menu na parte demarcada, e não onde encontra-se
       atualmente"). No celular nada muda: elas continuam embaixo, ocupando a
       largura inteira.

       `ds-page-heading` aqui e de novo na coluna do título: é a REGRA do
       respiro do cabeçalho (ver `styles.css`). Os dois únicos vãos deste
       bloco — data→título e título→subtítulo — saem da mesma variável, então
       não há como um mudar sem o outro. */
    <div className="ds-page-heading ds-page-head">
      {/* A DATA FICA FORA DA COLUNA DO TÍTULO (pedido explícito, 18/09/2026,
          com print: "essa data em uma subpágina está em linha inteira, e em
          outra não").

          Ela morava dentro do bloco `lg:flex-1` do título. Esse bloco divide a
          linha com as abas E com os botões de ação — e cada aba tem um número
          diferente de botões (o Kanban tem dois, o Operacional nenhum). Com
          dois botões a mais, a coluna encolhia ~100px e a data quebrava em
          duas linhas só ali, deslocando o título para baixo em relação às
          outras abas.

          Acima da linha inteira, ela tem SEMPRE a largura da página, não
          importa quantos botões a aba tenha. A posição na tela é a mesma de
          antes (canto superior esquerdo, acima do título); o que muda é que
          ela deixou de depender de quem divide a linha de baixo.

          A data em amarelo fraco (pedido explícito, 18/09/2026) — era o rosa
          da marca, que no topo da página disputava com a aba ativa. */}
      <p className="ds-eyebrow ds-data text-[10.5px] tracking-[0.2em]">{hoje}</p>
      <div>
        {/* A MESMA `ds-page-heading` do bloco de fora: é isto que faz o vão
            título→subtítulo ser, por construção, o mesmo vão data→título. */}
        <div className="ds-page-heading min-w-0 lg:flex-1">
          {/* As ações dividem a LINHA DO TÍTULO — não o bloco de duas linhas.
              Centradas no bloco inteiro (como estavam), elas caíam na altura
              do vão entre título e subtítulo e ficavam visivelmente baixas em
              relação ao título (print de 09/09/2026). Dentro da mesma linha do
              h1, o alinhamento passa a ser exato por construção, sem depender
              de medida nenhuma — e o subtítulo volta a ter a largura inteira. */}
          <h1 className="ds-page-title !text-lg break-words">{title ?? copy.title}</h1>
        </div>

        {/* Segmented control — Operacional / Kanban / Limpeza / Registros.
            Quatro fatias iguais, coladas. No celular ocupam a largura inteira;
            no computador, uma faixa fixa de 520px à direita do título. Uma
            tentativa de transformar esta barra na barra ROLÁVEL (ds-segmented)
            por causa da quarta aba foi rejeitada no teste — a sobra virava um
            vão morto depois da última aba. Aqui não há sobra por construção.
            Padrão "A · Noite": caixa com fio de 1px e respiro de 4px, e a aba
            ativa como uma pílula com o gradiente da marca. */}
        {/* OS BOTÕES E AS ABAS SÃO UM CONJUNTO SÓ (pedido explícito,
            18/09/2026, com print).
        
            No computador, os botões ficam À ESQUERDA da barra de abas, com a
            MESMA ALTURA (44px) e o mesmo raio dela — os três encostam à
            direita e alinham pela base com o subtítulo. Antes eles ficavam na
            linha do título, sem par de altura com nada.
        
            No celular, eles ocupam a LARGURA INTEIRA logo abaixo das abas,
            divididos igualmente: é onde sobra espaço, e com espaço dá para
            mostrar o rótulo em vez de só o ícone. `[&>*]:flex-1` estica o que
            cada tela passa em `actions` sem que cada uma precise saber disso. */}
        {/* No celular, um respiro real entre o subtítulo e a barra de abas
            (pedido explícito, 18/09/2026, com print: elas estavam coladas). No
            computador o conjunto vive na mesma linha do título, então não há
            margem nenhuma. */}
        <div className="mt-5 flex flex-col gap-2 lg:mt-2.5 lg:flex-row lg:items-center lg:gap-2">
          <nav className="ds-tabs order-1 lg:order-2 lg:min-w-0 lg:flex-1">
            {/* Financeiro tem a SUA página (só a aba dele); as demais telas
                mostram as abas do Operacional, sem a Limpeza/Financeiro. */}
            {OPERATION_TABS.filter((t) => (view === "limpeza" ? t.view === "limpeza" : t.view !== "limpeza")).map((t) => {
              const active = t.view === view;
              return (
                <Link
                  key={t.view}
                  to={t.to}
                  className={`flex h-10 flex-1 items-center justify-center px-2 text-center text-sm lg:h-[var(--ds-action-h-lg)] leading-none transition-colors ${
                    active ? "ds-tab-active font-bold" : "font-semibold text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {t.label}
                </Link>
              );
            })}
          </nav>
          {actions && (
            /* UMA PEÇA SÓ, partida ao meio (mockup aprovado, 18/09/2026).
               Era um `flex gap-2` com um botão-cartão por ação; virou a barra
               `ACTION_BAR`, que tem a casca, e cada ação é um segmento sem
               casca. Uma ação sozinha ocupa a peça inteira — é o caso do
               Kanban, que ficou só com Filtros. */
            <div className={`order-2 lg:order-1 lg:shrink-0 ${ACTION_BAR}`}>{actions}</div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ------------------------- UI Building Blocks ------------------------- */

/* `SectionLabel` mudou de casa (18/09/2026): agora mora em
   `panel-chrome.tsx`, junto com o cabeçalho de bloco, porque os Registros
   passaram a usar o MESMO rótulo para separar "Precisam de atenção" de "Em
   dia". Um rótulo de seção escrito duas vezes é um rótulo de seção que vai
   divergir. Ver o comentário de abertura daquele arquivo. */

const KANBAN_TONE: Record<string, string> = {
  emerald: "text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 ring-emerald-500/20",
  amber: "text-amber-600 dark:text-amber-400 bg-amber-500/10 ring-amber-500/20",
  sky: "text-sky-600 dark:text-sky-400 bg-sky-500/10 ring-sky-500/20",
  violet: "text-violet-600 dark:text-violet-400 bg-violet-500/10 ring-violet-500/20",
  orange: "text-orange-600 dark:text-orange-400 bg-orange-500/10 ring-orange-500/20",
  zinc: "text-muted-foreground bg-muted ring-border",
  rose: "text-rose-600 dark:text-rose-400 bg-rose-500/10 ring-rose-500/20",
};

// Mesmo mapa de cor das colunas do desktop, só que como aba ativa (borda +
// fundo sólido leve) — usa os tokens de tema do próprio Tailwind
// (emerald/amber/sky/violet + text-muted-foreground), não cor fixa.
const KANBAN_TONE_ACTIVE: Record<string, string> = {
  emerald: "border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  amber: "border-amber-500 bg-amber-500/10 text-amber-600 dark:text-amber-400",
  sky: "border-sky-500 bg-sky-500/10 text-sky-600 dark:text-sky-400",
  violet: "border-violet-500 bg-violet-500/10 text-violet-600 dark:text-violet-400",
  orange: "border-orange-500 bg-orange-500/10 text-orange-600 dark:text-orange-400",
  zinc: "border-primary bg-primary/10 text-primary",
  rose: "border-rose-500 bg-rose-500/10 text-rose-600 dark:text-rose-400",
};

/** LINHA DE ACENTO DO TOPO DA COLUNA (pedido explícito, 15/10/2026, mockup
 * "Kanban B" aprovado). A cor é a MESMA da barra lateral do card daquela etapa
 * (`STAGE_BAR` em `card-colors.ts`): check-in azul, em estadia verde, checkout
 * laranja, limpeza âmbar; Concluídos/Não compareceu ficam neutros como os
 * cards. */
const KANBAN_COLUMN_LINE: Record<string, string> = {
  sky: "border-sky-400",
  emerald: "border-emerald-400",
  orange: "border-orange-400",
  amber: "border-amber-400",
  violet: "border-violet-400",
  rose: "border-rose-400",
  zinc: "border-muted-foreground/40",
};

/** Uma coluna do quadro Kanban — cabeçalho fixo (título + contagem) e corpo
 * com rolagem própria, adaptando a altura ao que a tela do usuário permitir. */
function KanbanColumn({
  title,
  icon: Icon,
  count,
  tone,
  children,
  onScroll,
}: {
  title: string;
  icon: React.ElementType;
  count: number;
  tone: "emerald" | "amber" | "sky" | "violet" | "zinc" | "rose" | "orange";
  children: React.ReactNode;
  /** Dispara ao rolar o corpo da coluna — usado pra recolher "Detalhes da
   * operação" sozinho, de forma sutil, acompanhando a rolagem do usuário. */
  onScroll?: () => void;
}) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const [maxHeight, setMaxHeight] = useState<number | undefined>(undefined);

  // Mede os cards DE VERDADE em vez de supor uma altura fixa — assim o
  // limite acompanha um card que cresce ao abrir "Detalhes da operação", e
  // com 3 cards ou menos a coluna fica livre (nunca corta nada). Reage tanto
  // a mudança na quantidade de cards quanto ao tamanho de qualquer um deles.
  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (!body) return;

    function recalc() {
      const cards = Array.from(body!.querySelectorAll<HTMLElement>(":scope .snap-start"));
      if (cards.length <= 3) {
        setMaxHeight(undefined);
        return;
      }
      const first = cards[0].getBoundingClientRect();
      const third = cards[2].getBoundingClientRect();
      const PADDING_Y = 30; // pt-5 (20px, dá espaço pro badge de engajamento que corta a borda do card) + pb-2.5 (10px)
      setMaxHeight(Math.ceil(third.bottom - first.top) + PADDING_Y);
    }

    recalc();
    const ro = new ResizeObserver(recalc);
    for (const card of body.querySelectorAll<HTMLElement>(":scope .snap-start")) ro.observe(card);
    return () => ro.disconnect();
  }, [count, children]);

  return (
    <div className="flex flex-col min-w-0 rounded-b-[14px] bg-[linear-gradient(180deg,color-mix(in_oklab,var(--foreground)_3%,transparent),transparent_220px)]">
      <div className={`flex items-center gap-2.5 px-3 pb-3 pt-2.5 border-b-2 shrink-0 ${KANBAN_COLUMN_LINE[tone]}`}>
        <div className={`size-[30px] rounded-[9px] grid place-items-center ring-1 shrink-0 ${KANBAN_TONE[tone]}`}>
          <Icon className="size-3.5" />
        </div>
        <span className="ds-card-title truncate">{title}</span>
        <span className="ml-auto shrink-0 rounded-full border border-input bg-secondary px-2 py-0.5 text-xs font-bold tabular-nums text-foreground">
          {count}
        </span>
      </div>
      <div
        ref={bodyRef}
        onScroll={onScroll}
        style={maxHeight !== undefined ? { maxHeight } : undefined}
        className="sg-elegant-scroll flex-1 min-h-0 overflow-y-auto snap-y snap-mandatory pt-5 px-2.5 pb-2.5 space-y-1.5"
      >
        {children}
      </div>
    </div>
  );
}

// Mede a largura real da scrollbar vertical do navegador (0 em iOS/Android
// e na maioria dos WebViews mobile, que usam scrollbar "overlay" sem
// reservar espaço; alguns pixels em navegadores desktop/emulação com
// scrollbar clássica). Truque padrão: um <div> escondido com overflow:scroll
// — a diferença entre a largura de fora e a de dentro É a scrollbar.
let cachedScrollbarWidth: number | null = null;
function measureScrollbarWidth(): number {
  if (cachedScrollbarWidth !== null) return cachedScrollbarWidth;
  if (typeof document === "undefined") return 0;
  const outer = document.createElement("div");
  outer.style.visibility = "hidden";
  outer.style.position = "absolute";
  outer.style.top = "-9999px";
  outer.style.width = "100px";
  outer.style.overflow = "scroll";
  const inner = document.createElement("div");
  inner.style.width = "100%";
  outer.appendChild(inner);
  document.body.appendChild(outer);
  const width = outer.offsetWidth - inner.clientWidth;
  outer.parentNode?.removeChild(outer);
  cachedScrollbarWidth = width;
  return width;
}

/**
 * A previsão que um card exibe e edita: o lado principal (o do que vem a
 * seguir) e o outro lado, que aparece recolhido dentro do mesmo tooltip.
 * Montada por coluna em `arrivalGroupPropsFor`.
 */
type CardPrediction = {
  primary: PredictionSide;
  secondary: PredictionSide | null;
};

/** REGRA GLOBAL DE JANELAS (09/10/2026): a janela cresce/encolhe com o
 * conteúdo e só para no teto de 75% da TELA (contando o cabeçalho da própria
 * janela). Passou disso: a lista rola e termina num card INTEIRO (anticorte).
 *
 * NÃO existe mais limite de "N cards visíveis" — ele fez as janelas de
 * Checkouts/Check-ins/Fila de Limpeza voltarem a abrir curtas (2 cards),
 * ignorando os 75%. O teto é só a altura da tela. */
function useWholeCardsMaxHeight(key: unknown, maxItems?: number) {
  // Callback ref em state: o conteúdo vive num portal (Dialog) e só monta
  // quando abre — assim o cálculo dispara exatamente quando o nó aparece.
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  const [maxHeight, setMaxHeight] = useState<number | undefined>(undefined);

  useLayoutEffect(() => {
    if (!node) {
      setMaxHeight(undefined);
      return;
    }
    let raf = 0;
    let tries = 0;

    const recalc = () => {
      const items = Array.from(node.querySelectorAll<HTMLElement>("[data-whole-card]"));
      if (items.length === 0) {
        setMaxHeight(undefined);
        // O diálogo anima ao abrir; tenta de novo nos primeiros frames.
        if (tries++ < 20) raf = requestAnimationFrame(recalc);
        return;
      }
      // Mede na mesma coordenada absoluta para incluir qualquer gap ou título
      // anterior ao item. A altura termina exatamente na borda inferior do
      // card escolhido, sem depender do offsetParent de listas aninhadas.
      // Medimos por rect (imune a offsetParent de listas aninhadas/portais)
      // e compensamos o scroll atual do container.
      const absoluteTop = (element: HTMLElement) => element.getBoundingClientRect().top;
      const base = node.getBoundingClientRect().top - node.scrollTop;
      // ~75% da altura da TELA do aparelho (pedido explícito, 24/09/2026:
      // "ajuste a altura de TODOS OS TOOLTIPS para que consuma em torno de
      // 75% da TELA DO DISPOSITIVO DO USUÁRIO"). Era 0.7 antes.
      // O teto de 75% vale para a JANELA INTEIRA: desconta o que não é lista
      // (cabeçalho/abas) para a janela não passar de 75% da tela.
      const win = node.closest<HTMLElement>('[role="dialog"]');
      // BUG (21/10/2026, print da "Fila de Limpeza": o 4º card aparecia
      // cortado): `win.offsetHeight - node.offsetHeight` dá ~0 quando a lista
      // é mais alta que a janela (a janela já está travada nos 90% e a lista
      // transborda), então o cabeçalho não era descontado e a lista passava do
      // teto — o `overflow-hidden` da janela cortava o último card. Agora o
      // "resto da janela" é somado direto: tudo que está em fluxo ao lado da
      // lista (cabeçalho, rodapé), em cada nível entre a lista e a janela.
      let chrome = 0;
      if (win) {
        let cur: HTMLElement = node;
        while (cur !== win && cur.parentElement) {
          const parent: HTMLElement = cur.parentElement;
          for (const sib of Array.from(parent.children) as HTMLElement[]) {
            if (sib === cur) continue;
            const pos = getComputedStyle(sib).position;
            if (pos === "absolute" || pos === "fixed") continue;
            chrome += sib.offsetHeight;
          }
          const cs = getComputedStyle(parent);
          chrome += (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
          cur = parent;
        }
        chrome += 2; // bordas da janela
      }
      // Janela de tela cheia (celular): o teto é a altura do próprio aparelho, não 90%.
      const full = win ? inTelaCheia(win) : null;
      const cap = Math.max(120, (full ? full.clientHeight : Math.round(window.innerHeight * 0.9)) - chrome);
      const tops = items.map((i) => absoluteTop(i) - base);
      const bottoms = items.map((i) => absoluteTop(i) + i.offsetHeight - base);
      const total = bottoms[bottoms.length - 1];
      // TETO POR QUANTIDADE (pedido explícito, 21/10/2026 — calendário de ocupação: 8 imóveis):
      // além do teto de altura, a lista termina na borda inferior do N-ésimo card (sempre inteiro).
      const limitedBottom = maxItems !== undefined && bottoms.length > maxItems ? bottoms[maxItems - 1] : undefined;
      if (limitedBottom === undefined && total <= cap) {
        setMaxHeight(undefined);
        return;
      }
      let height = limitedBottom ?? total;
      if (height > cap) {
        // Recua somente para um card COMPLETO. Mesmo se o primeiro for mais
        // alto que o limite visual, nunca o corta ao meio.
        // (menos a folga visual: o card inteiro + respiro cabem no teto)
        height = bottoms.filter((b) => b <= cap - 12).pop() ?? bottoms[0];
      }
      const selectedIndex = bottoms.findIndex((bottom) => bottom === height);
      const nextTop = tops[selectedIndex + 1];
      // Reserva uma folga visível (pedido explícito: não pode parecer que o
      // último card foi cortado rente à borda do popup), mas sempre encerra
      // antes do primeiro pixel do próximo card — nunca revela uma tira dele.
      const visualClearance = nextTop === undefined ? 0 : Math.max(0, Math.min(14, nextTop - height - 0.5));
      // BARRA DE ROLAGEM HORIZONTAL (correção 15/10/2026, com print do
      // calendário de ocupação com filtro aplicado: a última linha ficava
      // cortada POR CIMA pela barra de rolagem de baixo). A barra ocupa
      // altura DENTRO da caixa que rola; sem somá-la, ela comia o fim do
      // último card inteiro. `offsetHeight - clientHeight` é exatamente a
      // altura dela (0 quando não há rolagem horizontal).
      const hbar = Math.max(0, node.offsetHeight - node.clientHeight);
      setMaxHeight(Math.ceil(height + visualClearance + hbar));
    };

    raf = requestAnimationFrame(recalc);
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      tries = 0;
      raf = requestAnimationFrame(recalc);
    });
    ro.observe(node);
    for (const item of node.querySelectorAll("[data-whole-card]")) ro.observe(item);
    const mo = new MutationObserver(() => {
      cancelAnimationFrame(raf);
      tries = 0;
      raf = requestAnimationFrame(recalc);
    });
    mo.observe(node, { childList: true, subtree: true });
    window.addEventListener("resize", recalc);
    return () => {
      ro.disconnect();
      mo.disconnect();
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", recalc);
    };
  }, [key, node]);

  return { ref: setNode, maxHeight };
}

function ColumnLoading() {
  return (
    <div className="py-8 grid place-items-center text-muted-foreground">
      <Loader2 className="size-4 animate-spin" />
    </div>
  );
}

function ColumnEmpty() {
  return <div className="py-8 text-center text-xs text-muted-foreground">Nada por aqui.</div>;
}

function KpiCard({
  label,
  rows,
  icon: Icon,
  tone,
  loading,
  onRefresh,
  rangeLabel,
  shadowTone,
  compact,
  highlight,
  pinnedIds,
  cardProps,
  valueSizeClass,
  openSignal,
  deskTile,
}: {
  /** Clique no push (07/11/2026): cada valor novo abre a janela sozinha. */
  openSignal?: number;
  /**
   * Só no DESKTOP (`lg:`), mockups 09/11/2026 — o celular não muda:
   *  · "stacked": rótulo em cima (ícone sem caixa) e número 28px embaixo,
   *    alinhado à esquerda, em cartão de 66px;
   *  · "inline": faixa de 54px — ícone em caixa, rótulo e número à direita;
   *  · "bar": peça da barra de busca do calendário (09/11/2026): ícone puro,
   *    rótulo e número na mesma linha, separada da vizinha por um fio vertical.
   */
  deskTile?: "stacked" | "inline" | "bar";
  /** Tamanho compartilhado por todos os números da página (ver `kpiSizeClass`). */
  valueSizeClass?: string;
  label: string;
  rows: ArrivalRow[];
  icon: React.ElementType;
  tone: "primary" | "primary-soft";
  loading: boolean;
  onRefresh: () => void;
  rangeLabel: string;
  shadowTone?: "emerald" | "amber" | "sky";
  /** Faixa fina (largura total) em vez de card quadrado. */
  compact?: boolean;
  /** Destaque visual opt-in (só usado hoje por "Fila de Limpeza"): borda +
   * gradiente âmbar + acento lateral + ícone em caixinha, sem negrito.
   * Não afeta nenhum outro uso do KpiCard (compact ou não). */
  highlight?: "amber";
  /** Cards que devem continuar visíveis no popup mesmo que já não pertençam
   * mais à lista — hoje só os que tiveram HORÁRIO/DATA PREVISTOS ajustados. */
  pinnedIds?: ReadonlySet<string>;
  /** Pedido explícito: os cards dentro do popup precisam ficar IDÊNTICOS ao
   * card do Kanban — em vez de manter uma segunda implementação (que já
   * divergiu do Kanban antes, ver o bug do bloqueio de check-in), o popup
   * agora renderiza o MESMO <ArrivalGroup>/<ArrivalCard> do Kanban, com os
   * MESMOS handlers. Vem de arrivalGroupPropsFor(colMode, rows) — a mesma
   * função que já alimenta as colunas do Kanban. */
  cardProps: Omit<React.ComponentProps<typeof ArrivalGroup>, "title">;
}) {
  const [open, setOpen] = useRestorableState(`kpi:${label}`, false);
  // Card expandido DENTRO desta janela: estado só dela (pedido explícito, 08/11/2026: "saiu da tela já tem
  // que recolher"). Antes a janela reaproveitava o estado da coluna do Kanban, que nunca era zerado — um card
  // aberto continuava aberto ao reabrir a janela, horas depois. Fechar a janela recolhe tudo.
  const [windowExpandedId, setWindowExpandedId] = useRestorableState<string | null>(`kpi:${label}:card`, null);
  useEffect(() => {
    if (!open) setWindowExpandedId(null);
  }, [open]);
  // Destino do clique no push: abre a janela (e atualiza a lista) a cada sinal.
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;
  useEffect(() => {
    if (!openSignal) return;
    setOpen(true);
    onRefreshRef.current();
  }, [openSignal]);
  // Modo "Lista" (pedido explícito) — só afeta o conteúdo do popup, não o
  // gatilho (compact/highlight) do card em si, que já usa a prop `compact`
  // pra outra coisa (faixa fina vs. quadrado).
  // A lista do popup é AO VIVO: qualquer ação de esteira (check, "não
  // compareceu", "limpeza não será realizada", desfazer) tira o card da tela
  // na hora do clique.
  //
  // Única exceção (pedido explícito): ajustar DATA/HORÁRIO PREVISTOS não pode
  // fazer o card sumir no meio da edição — esses cards ficam "presos" na
  // lista (via `pinnedIds`, na mesma posição em que estavam quando o popup
  // abriu) até o usuário fechar o popup no "X".
  const [frozenSnapshot, setFrozenSnapshot] = useState<Map<string, ArrivalRow> | null>(null);
  useEffect(() => {
    if (!open) {
      // Fechou (ou ainda não abriu): solta a "foto", pra próxima abertura
      // tirar uma nova, já atualizada.
      setFrozenSnapshot(null);
      return;
    }
    if (!loading && frozenSnapshot === null) {
      setFrozenSnapshot(new Map(rows.map((r) => [r.logId, r] as const)));
    }
  }, [open, loading, rows, frozenSnapshot]);
  const displayRows = useMemo(() => {
    if (!frozenSnapshot || !pinnedIds || pinnedIds.size === 0) return rows;
    const liveIds = new Set(rows.map((r) => r.logId));
    const out = [...rows];
    let idx = 0;
    for (const id of frozenSnapshot.keys()) {
      if (!liveIds.has(id) && pinnedIds.has(id)) {
        out.splice(Math.min(idx, out.length), 0, frozenSnapshot.get(id)!);
      }
      idx++;
    }
    return out;
  }, [frozenSnapshot, rows, pinnedIds]);

  const list = useWholeCardsMaxHeight(`${open}:${displayRows.length}:${loading}`);
  const screenshotRef = useRef<HTMLDivElement | null>(null);
  /* PADRÃO "PRESENÇA" (18/09/2026): o número NÃO tem mais cor própria. Cada
     card pintava o seu de azul, verde ou rosa e a tela virava um carnaval
     ("muitas cores... preciso de algo mais profissional"). Agora o número é
     sempre cor de texto — com o peso tipográfico que ele merece — e o estado
     vira um FIO de 2px na aresta de cima do card, que se lê de longe sem
     pintar nada. */
  const topLine =
    shadowTone === "emerald"
      ? "bg-gradient-to-r from-ds-ok to-transparent"
      : shadowTone === "amber"
        ? "bg-gradient-to-r from-amber-500 to-transparent dark:from-amber-400"
        : shadowTone === "sky"
          ? "bg-gradient-to-r from-sky-500 to-transparent dark:from-sky-400"
          : null;
  // Refinamento executivo (só nesta página): removido o glow colorido
  // (shadow grande em rgba emerald/amber) — mantém a sombra neutra e fina
  // que já era usada nos cards sem cor, pra reduzir o "volume" visual.
  const shadowClass = "ds-3d ds-3d-hover";
  /* O ícone do card deixou de carregar a cor do estado — quem faz isso agora
     é o fio de cima. Ele fica em cinza, como qualquer outro apoio. */
  const dotClass = "bg-muted-foreground/50";

  return (
    <RestoreScope name={`kpi:${label}`}>
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (v) onRefresh();
      }}
    >
      <DialogTrigger asChild>
        {deskTile === "bar" ? (
          <button
            type="button"
            className="flex h-full items-center gap-2 whitespace-nowrap border-r border-border/50 px-[22px] text-left transition-colors hover:bg-foreground/[0.04] focus:outline-none focus-visible:bg-foreground/[0.06]"
          >
            <Icon className="size-3 shrink-0 text-muted-foreground" strokeWidth={2.2} />
            <span className="text-sm font-semibold leading-none text-foreground/70">{label}</span>
            <span className="font-display text-sm font-bold leading-none tabular-nums">{loading ? "—" : rows.length}</span>
          </button>
        ) : compact ? (
          highlight === "amber" ? (
            <button
              type="button"
              // Pedido explícito: arredondamento igual ao dos demais cards
              // (`rounded-[0.3rem]`, não o `rounded-lg` mais arredondado que
              // estava aqui) — só o raio das pontas mudou, resto do
              // destaque âmbar (borda/gradiente/acento) continua igual.
              /* FAIXA DE DESTAQUE — padrão "A · Noite": fio âmbar de 1px,
                 gradiente que sai da esquerda, ícone em caixinha e o número
                 grande à direita. Mesmo conteúdo de sempre. */
              /* PADRÃO "PRESENÇA" (18/09/2026): a faixa era um card âmbar
                 inteiro — borda, gradiente e rótulo, tudo da mesma cor. Virou
                 um card normal com um TRAÇO âmbar na lateral; o rótulo fica
                 CENTRALIZADO (pedido explícito, com print) e a contagem à
                 direita, numa pílula neutra. */
              /* ALTURA DA BARRA DE MENU NO CELULAR (pedido explícito, 29/11/2026): a faixa da Fila de Limpeza fica
                 com os mesmos 34px das barras de abas e de busca (ver "BARRAS PADRÃO NO CELULAR" em styles.css). */
              className={`relative flex w-full items-center gap-3 overflow-hidden rounded-[14px] border-0 bg-card px-3.5 py-3 text-left transition hover:bg-secondary/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 max-md:h-[34px] max-md:gap-2.5 max-md:rounded-[10px] max-md:py-0 max-md:pl-3 max-md:pr-1.5 ${shadowClass}${
                deskTile === "stacked"
                  ? " md:grid md:h-full md:grid-cols-[auto_auto] md:grid-rows-[auto_1fr] md:content-start md:justify-center md:items-center md:gap-x-[7px] md:gap-y-0 md:pb-0 md:pl-[13px] md:pr-[14px] md:pt-[10px] md:border md:border-[rgba(255,185,0,0.38)]"
                  : ""
              }`}
            >
              <span
                aria-hidden
                className={`absolute inset-y-0 left-0 w-[2px] bg-gradient-to-b from-transparent via-ds-atencao to-transparent ${deskTile === "stacked" ? "md:hidden" : ""}`}
              />
              <span
                className={`ds-atencao grid size-8 shrink-0 place-items-center rounded-[10px] bg-ds-atencao/10 max-md:size-6 max-md:rounded-[7px] ${deskTile === "stacked" ? "md:size-auto md:rounded-none md:bg-transparent" : ""}`}
              >
                <Icon className={`size-4 max-md:size-3.5 ${deskTile === "stacked" ? "md:size-[14px]" : ""}`} strokeWidth={2.2} />
              </span>
              <span
                className={`ds-eyebrow min-w-0 flex-1 truncate text-center text-[10.5px] tracking-[0.12em] text-muted-foreground ${deskTile === "stacked" ? "md:flex-none md:text-[10px] md:font-extrabold md:tracking-[0.11em]" : ""}`}
              >
                {label}
              </span>
              <span
                className={`grid h-[26px] min-w-[26px] shrink-0 place-items-center rounded-full bg-foreground/[0.06] px-2 font-display text-[14px] font-bold max-md:h-[22px] max-md:min-w-[22px] max-md:px-1.5 max-md:text-[12.5px] leading-none tabular-nums shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--foreground)_8%,transparent)] ${deskTile === "stacked" ? "md:col-span-2 md:mt-1.5 md:self-start md:h-[30px] md:min-w-0 md:justify-self-center md:rounded-none md:bg-transparent md:p-0 md:text-[27px] md:font-bold md:leading-[30px] md:tracking-[-0.03em] md:shadow-none" : ""}`}
              >
                {loading ? "—" : rows.length}
              </span>
            </button>
          ) : (
            <button
              type="button"
              className={`flex w-full items-center gap-2.5 rounded-[14px] border-0 bg-card px-3.5 py-3 text-left transition hover:bg-secondary/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${shadowClass}`}
            >
              <span
                className={`grid size-[26px] shrink-0 place-items-center rounded-[8px] bg-foreground/[0.05] ${dotClass.replace("bg-", "text-")}`}
              >
                <Icon className="size-3.5" strokeWidth={2} />
              </span>
              <span className="ds-eyebrow min-w-0 flex-1 truncate">{label}</span>
              <span className="shrink-0 font-display text-[20px] font-bold leading-none tabular-nums tracking-[-0.02em]">
                {loading ? "—" : rows.length}
              </span>
            </button>
          )
        ) : (
          /* CARTÃO DE NÚMERO — padrão "A · Noite" (mockup aprovado,
             17/09/2026, com dois ajustes do cliente):
               · o título fica SEMPRE à direita do ícone, numa linha só, com
                 reticências quando não couber;
               · o número fica centralizado no meio do cartão;
               · a data (o mesmo `rangeLabel` que o popup já usava) vai para o
                 canto inferior direito, em letra menor;
               · o cartão ficou mais baixo — 14px de respiro em vez de 20. */
          <button
            type="button"
            className={`relative flex h-full w-full flex-col gap-1 overflow-hidden rounded-[14px] border-0 bg-card px-2.5 pb-2.5 pt-3 text-left transition hover:bg-secondary/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${shadowClass}${
              deskTile === "stacked"
                ? " lg:justify-start lg:gap-0 lg:pb-0 lg:pl-[13px] lg:pr-[14px] lg:pt-[11px]"
                : deskTile === "inline"
                  ? " lg:h-[54px] lg:flex-row lg:items-center lg:gap-2.5 lg:px-3 lg:py-0"
                  : ""
            }`}
          >
            {topLine && (
              <span
                aria-hidden
                className={`absolute inset-x-3 top-0 h-[2px] rounded-b-[3px] ${deskTile === "stacked" ? "lg:inset-x-3.5 lg:h-px" : ""} ${topLine}`}
              />
            )}
            <StatHead
              inlineLg={deskTile === "inline"}
              icon={Icon}
              label={label}
              title={label}
              iconClassName={dotClass.replace("bg-", "text-")}
              className={deskTile === "stacked" ? "lg:pl-5 lg:pr-0" : ""}
              labelClassName={
                deskTile === "stacked"
                  ? "lg:font-extrabold lg:tracking-[0.11em]"
                  : deskTile === "inline"
                    ? "lg:text-[10.5px] lg:font-extrabold lg:tracking-[0.12em]"
                    : ""
              }
            />
            {/* Pedido explícito (19/09/2026): o NÚMERO volta a ter cor —
                mas só quando é maior que zero, e só a cor que o mesmo estado
                já tem no calendário (chegada pendente = azul `sky-400`,
                saída pendente = âmbar `amber-400`). Zerado continua em cor
                de texto, sem carnaval. */}
            <div
              className={`w-full pt-1.5 text-center font-display font-bold tabular-nums leading-none tracking-[-0.03em] ${
                valueSizeClass ?? (shadowTone ? "text-[24px] sm:text-[27px]" : "text-[22px] sm:text-[26px]")
              } ${
                deskTile === "stacked"
                  ? "lg:mt-1.5 lg:pt-0 lg:text-[27px] lg:leading-[30px]"
                  : deskTile === "inline"
                    ? "lg:w-auto lg:pt-0 lg:text-right lg:text-[24px] lg:font-extrabold lg:leading-6"
                    : ""
              } whitespace-nowrap ${
                !loading && rows.length > 0 && shadowTone === "sky"
                  ? "text-sky-500 dark:text-sky-400"
                  : !loading && rows.length > 0 && shadowTone === "amber"
                    ? "text-amber-500 dark:text-amber-400"
                    : ""
              }`}
            >
              {loading ? "—" : rows.length}
            </div>
            {/* Etiqueta de data (Hoje/Amanhã) removida do cartão (pedido explícito, 21/10/2026). */}
          </button>
        )}
      </DialogTrigger>

      <DialogContent
        /* Casca "Grafite Quente" (mockup "Quadrantes v2" aprovado,
           23/09/2026; pedido explícito 23/09/2026 — revisão: "precisamos
           implementar o layout/design padrão... agora em cada tooltip ao
           longo das subpáginas dentro de dashboard", não só "Em Estadia"
           como na 1ª leva). Mesma cor/raio/sombra/fio de luz do "quadrante"
           de Filtros/Previsão em TODO KpiCard — nunca mais `bg-card`/
           `border-border`, que é a cor neutra do resto do app (ver
           `src/styles.css`, `.dark`). SEM `relative` aqui: o `DialogContent`
           base já vem `fixed` (é o que centraliza o diálogo na tela); como
           `fixed`/`relative` disputam o mesmo grupo no `tailwind-merge`,
           acrescentar `relative` apagava o `fixed` e o diálogo caía no fluxo
           normal da página, colado embaixo em vez de centralizado (bug
           relatado, 23/09/2026: "os tooltips saíram do centro"). O `fixed`
           da base já é "positioned" o bastante para o `before:absolute` do
           fio de luz funcionar sem precisar de `relative` extra aqui. */
        className={cn(WIDE_WINDOW_CLASS, TELA_CHEIA_CLASS)}
      >
        {/* JANELA PADRÃO (29/10/2026): sem ícone no cabeçalho, título 14px
            negrito e subtítulo 12px em caixa normal, recuo de 16px. */}
        <DialogHeader className={WINDOW_HEADER_CLASS}>
          <DialogTitle className={WINDOW_TITLE_CLASS}>{windowTitle(label)}</DialogTitle>
          <div className={WINDOW_SUBTITLE_CLASS}>
            {rangeLabel} · {displayRows.length} {displayRows.length === 1 ? "hóspede" : "hóspedes"}
          </div>
          {/* Botão de print (câmera) removido POR ENQUANTO (pedido explícito,
              23/09/2026: "remova o icone da foto por enquanto"). O
              `screenshotRef`/`ScreenshotButton` continuam prontos — é só
              trazer essa linha de volta pra religar. Sem essa linha extra
              (que tinha `mt-3`), o respiro entre o título e o 1º card volta a
              ser só o `pt-3` da área rolável logo abaixo — o espaçamento
              "padrão" já usado em todo o resto do app, sem folga dupla. */}
        </DialogHeader>
        {/* `pt-3` aqui (em vez do `pb-3` que o header tinha antes) — mesmo
            espaçamento visual entre o título e o 1º card, mas agora essa
            "folga" fica DENTRO da área rolável (px-3 pt-3), que é onde o
            navegador realmente clipa o overflow. Isso dá espaço pro badge de
            engajamento (absolute -top-2.5, cortando a borda do 1º card) sem
            cortar a etiqueta — pedido explícito: etiqueta nunca cortada, sem
            alterar o espaçamento visível. */}
        <div
          ref={(el) => {
            list.ref(el);
            screenshotRef.current = el;
          }}
          // A altura calculada (teto real de 90dvh menos o cabeçalho) termina sempre no fim de um card inteiro;
          // `data-whole-cards-list` impede o anticorte global de travar um `height` fixo por cima dela.
          data-whole-cards-list
          style={list.maxHeight !== undefined ? { maxHeight: list.maxHeight } : undefined}
          className="sg-elegant-scroll min-h-0 flex-1 snap-y snap-proximity scroll-pt-2.5 overflow-y-auto px-4 pt-2.5"
        >
          {loading ? (
            <div className="py-14 grid place-items-center text-muted-foreground">
              <Loader2 className="size-5 animate-spin" />
            </div>
          ) : displayRows.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted-foreground">Nenhum registro no período.</div>
          ) : (
            <div className="pb-4">
              {/* `restLabel`: quando há atrasados, o segundo grupo se chama
                  como o período do card ("Hoje", "Amanhã") em vez de "No
                  prazo" — é o mesmo texto que já aparece no cabeçalho. */}
              <ArrivalGroup
                title=""
                {...cardProps}
                expandedId={windowExpandedId}
                onExpandedChange={setWindowExpandedId}
                rows={displayRows}
                compact
                restLabel={rangeLabel}
              />
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
    </RestoreScope>
  );
}

/**
 * Pendências de engajamento do hóspede — só mostramos o que está em falta:
 * 1) não acessou o guia · 2) não leu as instruções (menos de 5s na Chegada)
 * 3) não viu as senhas.
 */
function EngagementFlags({
  openedGuide,
  readInstructions,
  hasPasswords,
  viewedPasswords,
  checkinDone = false,
  variant = "text",
}: {
  openedGuide?: boolean;
  readInstructions?: boolean;
  hasPasswords?: boolean;
  viewedPasswords?: boolean;
  /** Check-in já concluído: quem entrou teve a senha — nunca alertar "Não viu as senhas". */
  checkinDone?: boolean;
  variant?: "text" | "pills";
}) {
  // "Não acessou o guia" foi removido a pedido: mostramos apenas instruções e senhas.
  const flags: Array<{ icon: typeof Eye; label: string }> = [];
  if (!readInstructions && !checkinDone) flags.push({ icon: ListChecks, label: "Não leu as instruções" });
  if (hasPasswords && !viewedPasswords && !checkinDone) flags.push({ icon: KeyRound, label: "Não viu as senhas" });
  if (flags.length === 0) return null;
  if (variant === "pills") {
    return (
      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        {flags.map((f) => (
          <span
            key={f.label}
            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 border bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/25"
          >
            <f.icon className="size-3" /> {f.label}
          </span>
        ))}
      </div>
    );
  }
  return <EngagementAlertDropdown flags={flags} />;
}

/** Alertas agrupados num único acionador expansível (estilo "+N hóspedes"). */
function EngagementAlertDropdown({ flags }: { flags: Array<{ icon: typeof Eye; label: string }> }) {
  // Virou um Popover de verdade (pedido explícito, 25/09/2026: "precisa
  // seguir as regras de um botão normal de filtro") — antes era só
  // `useState` + `<ul>` posicionado à mão, sem nada do Radix por trás. Isso
  // deixava faltando as DUAS coisas que todo popover/dropdown do painel tem
  // de graça: o véu (`GlobalOverlayScrim`, ligado via `Popover` em
  // `ui/popover.tsx`) e o fechar ao clicar fora/Esc (dismissable layer do
  // Radix). Com `Popover` os dois voltam sozinhos — nada precisa ser
  // reimplementado aqui.
  return (
    <Popover>
      <PopoverTrigger asChild>
        {/* Agora vive na fileira de botões do card, não mais sobre a borda
            superior (pedido explícito, 25/09/2026) — por isso a altura
            passou a acompanhar os OUTROS botões da fileira (Maps, Registros,
            "⋮": `size-7`) em vez do tamanho da pílula de contagem que valia
            quando a etiqueta ficava sobre a borda. */}
        <button
          type="button"
          onClick={(e) => e.stopPropagation()}
          /* Sem borda e sem fundo (pedido explícito, 08/09/2026 e 24/09/2026):
             só o ícone na cor — sem o círculo âmbar por trás. A palavra
             "ALERTA" saiu; o nome acessível e o `title` continuam dizendo o
             que é. */
          className="grid size-7 place-items-center rounded-[7px] border-0 bg-[var(--action-sq-bg)] text-amber-600 transition-colors hover:bg-primary/[0.08] dark:text-amber-400"
          title="Ver alertas"
          aria-label="Ver alertas"
        >
          <AlertTriangle className="size-3.5 shrink-0" strokeWidth={2.4} />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={4}
        className="w-auto min-w-[190px] space-y-1 rounded-[0.3rem] border border-amber-500/25 bg-popover px-2 py-1.5 shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <ul className="space-y-1">
          {flags.map((f) => (
            <li key={f.label} className="flex items-center gap-1.5 text-[11px] text-amber-700 dark:text-amber-400">
              <f.icon className="size-3 shrink-0" />
              <span className="min-w-0">{f.label}</span>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

/** Imóveis sem ninguém hospedado hoje. */
function FreePropertiesCard({
  loading,
  properties,
  onRefresh,
  day,
  valueSizeClass = "text-[30px] sm:text-[34px]",
  bar,
}: {
  /** Peça da barra de busca do calendário (desktop, 09/11/2026) — mesma anatomia do KpiCard "bar". */
  bar?: boolean;
  valueSizeClass?: string;
  loading: boolean;
  properties: FreeProperty[];
  onRefresh: () => void;
  /** Dia a que o número se refere (o primeiro do período aberto). */
  day: string;
}) {
  const [open, setOpen] = useRestorableState("imoveis-livres", false);
  // O número sempre foi o do dia ABERTO, não necessariamente o de hoje — mas
  // o título dizia "hoje" em qualquer caso. Abrir outro dia no calendário e
  // ler "Imóveis livres hoje" com o número de outro dia é o tipo de erro que
  // ninguém percebe até tomar uma decisão errada por causa dele.
  const isToday = day === todayISOSaoPaulo();
  const dayLabel = isToday ? "hoje" : fmtDateBR(day);
  // Vermelho claro quando há imóvel livre (chama atenção pra ociosidade);
  // sem cor especial quando zero.
  const hasFree = properties.length > 0;
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (v) onRefresh();
      }}
    >
      <DialogTrigger asChild>
        {bar ? (
          <button
            type="button"
            title={`Imóveis livres ${dayLabel}`}
            className="flex h-full items-center gap-2 whitespace-nowrap border-r border-border/50 px-[22px] text-left transition-colors hover:bg-foreground/[0.04] focus:outline-none focus-visible:bg-foreground/[0.06]"
          >
            <Home className="size-3 shrink-0 text-muted-foreground" strokeWidth={2.2} />
            <span className="text-sm font-semibold leading-none text-foreground/70">Imóveis Livres</span>
            <span
              className={`font-display text-sm font-bold leading-none tabular-nums ${hasFree ? "text-red-500 dark:text-red-400" : "text-foreground"}`}
            >
              {loading ? "—" : properties.length}
            </span>
          </button>
        ) : (
        /* Mesmo cartão dos números (padrão "A · Noite"): título ao lado do
            ícone, número no meio, data no canto inferior direito. */
        <button
          type="button"
          className="ds-3d ds-3d-hover flex h-full w-full flex-col gap-1 rounded-[14px] border-0 bg-card px-2.5 pb-2.5 pt-3 text-left transition hover:bg-secondary/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 lg:h-[54px] lg:flex-row lg:items-center lg:gap-2.5 lg:px-3 lg:py-0"
        >
          <StatHead
            inlineLg
            icon={Home}
            label="Imóveis livres"
            title={`Imóveis livres ${dayLabel}`}
            labelClassName="lg:text-[10.5px] lg:font-extrabold lg:tracking-[0.12em]"
          />
          <div
            className={`w-full pt-1.5 text-center font-display font-bold tabular-nums leading-none whitespace-nowrap ${valueSizeClass} lg:w-auto lg:pt-0 lg:text-right lg:text-[24px] lg:font-extrabold lg:leading-6 ${hasFree ? "text-red-500 dark:text-red-400" : "text-foreground"}`}
          >
            {loading ? "—" : properties.length}
          </div>
          {/* Etiqueta de data removida (22/10/2026): mesma altura dos demais cartões de número. */}
        </button>
        )}
      </DialogTrigger>
      {/* Casca "Grafite Quente" — mesmo padrão do `KpiCard` logo acima
          (pedido explícito, 23/09/2026: design padrão em todo tooltip do
          Dashboard, não só em "Em Estadia"). SEM `relative`: conflitaria com
          o `fixed` da base do `DialogContent` no `tailwind-merge` e
          descentralizaria o diálogo — ver comentário completo no `KpiCard`
          acima. */}
      {/* JANELA "IMÓVEIS LIVRES" (mockup C aprovado, 09/10/2026): cresce com o
          conteúdo até 75% da tela; passando disso, o cabeçalho fica fixo, só a
          lista rola e o anticorte global (`useAntiClipWindow`) encolhe a área
          até o último cartão inteiro. Cada imóvel leva só o nome do proprietário +
          mensagem e o botão do Maps (regra de todo lugar que cita um anúncio). */}
      <DialogContent className={cn(WIDE_WINDOW_CLASS, TELA_CHEIA_CLASS)}>
        {/* JANELA PADRÃO (29/10/2026): título 14px negrito com iniciais
            maiúsculas, subtítulo 12px com singular/plural, recuo de 16px. */}
        <DialogHeader className={WINDOW_HEADER_CLASS}>
          <DialogTitle className={WINDOW_TITLE_CLASS}>
            {windowTitle(`Imóveis livres ${isToday ? "hoje" : dayLabel}`)}
          </DialogTitle>
          <div className={WINDOW_SUBTITLE_CLASS}>
            {isToday ? "Hoje" : dayLabel} · {properties.length} {properties.length === 1 ? "imóvel" : "imóveis"}
          </div>
        </DialogHeader>
        <div className="sg-elegant-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-2.5">
          {loading ? (
            <div className="py-10 grid place-items-center text-muted-foreground">
              <Loader2 className="size-5 animate-spin" />
            </div>
          ) : properties.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">Nenhum imóvel livre {dayLabel}.</div>
          ) : (
            <ul className="space-y-2.5 pb-4">
              {properties.map((p) => (
                /* MESMA CASCA DOS CARDS DOS OUTROS TOOLTIPS (pedido explícito,
                   24/09/2026: "o design dos tooltips deve incluir TODOS os
                   tooltips... sem remover ou adicionar informações"): raio de
                   10px, borda fina e fundo quase plano, com a barra lateral de
                   3px no verde de "livre" — a mesma barra de etapa do
                   `ArrivalCard`. O conteúdo continua só o nome do imóvel. */
                <li
                  key={p.id}
                  data-clip-row
                  className="relative flex items-center gap-2.5 rounded-[12px] border border-border bg-[var(--card-surface)] py-2.5 pl-4 pr-4"
                >
                  {/* Faixa lateral = cor oficial do status "imóvel sem uso" (ds-ok, sálvia #7fb79a). */}
                  <span aria-hidden className="absolute inset-y-0 left-0 w-[3px] rounded-l-[12px] bg-ds-ok" />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    {/* Regra global (29/10/2026): título do imóvel primeiro, proprietário logo abaixo. */}
                    <div className="truncate text-[14px] font-bold leading-tight" title={p.name}>
                      {p.name}
                    </div>
                    <OwnerLine
                      name={p.ownerName}
                      phone={p.ownerPhone}
                      country={p.ownerPhoneCountry}
                      phonePosition="adjacent"
                    />
                  </div>
                  <PropertyMapsButton
                    propertyName={p.name}
                    propertyAddress={p.propertyAddress}
                    mapsUrl={p.mapsUrl}
                    garageMapsUrl={p.garageMapsUrl}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Conteúdo do tooltip "quais imóveis" (Limpezas Realizadas / Custo Total
 * Limpeza). Pedido explícito: também ganha o alternador Completo/Lista e o
 * botão de print — no modo Lista mostra só proprietário + imóvel + um
 * atalho pro mapa (bem pequeno).
 */
function CleaningBreakdownContent({ label, breakdown }: { label: string; breakdown: CleaningBreakdownItem[] }) {
  const screenshotRef = useRef<HTMLDivElement | null>(null);
  const total = breakdown.reduce((n, i) => n + i.totalCents, 0);
  const count = breakdown.reduce((n, i) => n + i.count, 0);
  const sorted = [...breakdown].sort((x, y) => y.totalCents - x.totalCents);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={screenshotRef} className="sg-elegant-scroll min-h-0 flex-1 overflow-y-auto bg-[var(--panel)] px-4 pt-2.5 sm:mx-6">
        <ul>
          {sorted.map((item) => {
            return (
              <li key={item.propertyId} className="flex min-w-0 items-start justify-between gap-3 border-t border-border/60 py-3">
                <div className="min-w-0 flex-1">
                  {/* Regra global (29/10/2026): título do imóvel primeiro, proprietário + chat logo abaixo; título em 1 linha. */}
                  <ClampName text={item.propertyName} className="text-[12.5px] font-bold leading-snug" />
                  <OwnerLine
                    name={item.ownerName}
                    phone={item.ownerPhone ?? null}
                    country={item.ownerPhoneCountry ?? null}
                    phonePosition="adjacent"
                  />
                </div>
                <span className="shrink-0 font-display text-[13px] font-bold tabular-nums text-foreground">{centsToBRL(item.totalCents)}</span>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border px-4 py-3 sm:px-10">
        <span className="text-[10.5px] font-extrabold uppercase tracking-[0.1em] text-muted-foreground">
          Total · {count} {count === 1 ? "limpeza" : "limpezas"}
        </span>
        <span className="flex items-center gap-2">
          <span className="font-display text-[15px] font-bold tabular-nums">{centsToBRL(total)}</span>
          <ScreenshotButton targetRef={screenshotRef} fileName={`${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-imoveis`} />
        </span>
      </div>
    </div>
  );
}

/**
 * FONTE DOS BIG NUMBERS SINCRONIZADA (pedido explícito, 10/10/2026): se um
 * valor ficar longo demais para o card, a fonte encolhe — e TODOS os cards
 * irmãos do grupo adotam o mesmo tamanho, para manter a simetria.
 */
/** Mesma regra para a página operacional: todos os cards adotam o tamanho
 *  que o número mais longo da página exigir. */
function kpiSizeClass(values: Array<string | number>): string {
  const len = Math.max(0, ...values.map((v) => String(v ?? "").length));
  if (len <= 3) return "text-[24px] sm:text-[27px]";
  if (len <= 5) return "text-[19px] sm:text-[22px]";
  return "text-[16px] sm:text-[18px]";
}

function bigNumberSizeClass(values: Array<string | number>): string {
  const len = Math.max(0, ...values.map((v) => String(v ?? "").length));
  if (len <= 6) return "text-[21px] sm:text-[24px]";
  if (len <= 8) return "text-[18px] sm:text-[21px]";
  if (len <= 10) return "text-[15px] sm:text-[18px]";
  return "text-[15px] sm:text-[18px]";
}

/**
 * Card de estatística pura (sem lista/detalhe por trás) — usado para
 * "Limpezas Realizadas" e "Custo Total Limpeza". Mesmo visual dos KpiCards,
 * mas não abre popup: é só um número agregado, "Hoje" (fuso de São Paulo).
 * Quando `breakdown` vem preenchido, mostra o mesmo tooltip "i" usado na
 * visualização de engajamento, listando quais imóveis entraram na conta.
 */
function StatDisplayCard({
  label,
  value,
  icon: Icon,
  loading,
  breakdown,
  sparkline,
  note,
  detailItems,
  extraItems,
  valueSizeClass = "text-[21px] sm:text-[24px]",
}: {
  /** Tamanho do número COMPARTILHADO pelo grupo (ver `bigNumberSizeClass`). */
  valueSizeClass?: string;
  /** Limpezas uma a uma — quando vem, a janela é a MESMA do gráfico
   * (responsável, tipo e valor editáveis, sem corte). */
  detailItems?: CleaningDayItem[];
  /** Serviços extras (não-limpeza) — abrem a mesma tabela, com a situação em cada linha. */
  extraItems?: ExtraServiceItem[];
  label: string;
  value: string | number;
  icon: React.ElementType;
  loading: boolean;
  /** Linha de aviso embaixo do número (ex.: "+2 aguardando aprovação"). No
   * período misto (23/09/2026) vem com as PARCELAS coloridas — verde
   * realizado, laranja fraco previsto — então aceita nó React, não só
   * texto puro. */
  note?: React.ReactNode | null;
  breakdown?: CleaningBreakdownItem[];
  /** Mini gráfico de tendência (pedido explícito: sem percentual comparativo por
      enquanto, só a linha). */
  sparkline?: { data: CleaningDailyPoint[]; metric: "count" | "totalCents"; color: string };
}) {
  /* MESMA ANATOMIA DOS CARDS DO OPERACIONAL (pedido explícito, 18/09/2026:
     "não é só replicar a paleta, mas sim o layout inteiro").
  
     Este card vivia com um desenho só dele — ícone e rótulo juntos no topo,
     número encostado embaixo à esquerda. Agora segue a mesma regra dos
     outros: ícone em caixinha, rótulo em caixa alta numa linha só, número
     CENTRALIZADO no meio do card e o que sobra (aviso, tendência) embaixo. É
     o que faz as três abas parecerem o mesmo produto. */
  const [open, setOpen] = useRestorableState(`stat:${label}`, false);
  const clickable = !!breakdown && breakdown.length > 0 && !loading;
  return (
    <RestoreScope name={`stat:${label}`}>
    {clickable && (
      (detailItems && detailItems.length > 0) || (extraItems && extraItems.length > 0) ? (
      <CleaningDayDetailWindow
        open={open}
        onOpenChange={setOpen}
        date="all"
        title={label}
        source={{ mode: "done", items: detailItems ?? [], extras: extraItems }}
        caretX={null}
      />
      ) : (
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent aria-describedby={undefined} className={cn(FINANCE_WINDOW_CLASS, TELA_CHEIA_CLASS)}>
          {/* Cabeçalho universal de janela ampla (07/11/2026): sem ícone, título
              14px e subtítulo 12px; o "X" oficial fica no canto. */}
          <DialogHeader className={cn(WINDOW_HEADER_CLASS, "sm:mx-6")}>
            <DialogTitle className={WINDOW_TITLE_CLASS}>{windowTitle(label)}</DialogTitle>
            <div className={WINDOW_SUBTITLE_CLASS}>
              {value} · {breakdown!.length} {breakdown!.length === 1 ? "imóvel" : "imóveis"}
            </div>
          </DialogHeader>
          <CleaningBreakdownContent label={label} breakdown={breakdown!} />
        </DialogContent>
      </Dialog>
      )
    )}
    <button
      type="button"
      disabled={!clickable}
      onClick={() => setOpen(true)}
      className="ds-3d flex h-full w-full flex-col gap-1 rounded-[14px] border-0 bg-card px-2.5 pb-2.5 pt-3 text-left transition-colors enabled:hover:bg-secondary/40 disabled:cursor-default"
    >
      <div className={`relative flex w-full min-w-0 items-center justify-center gap-1.5`}>
        <span className="grid size-6 shrink-0 place-items-center rounded-[8px] bg-foreground/[0.05] text-muted-foreground">
          <Icon className="size-3.5" strokeWidth={2} />
        </span>
        <span
          className="ds-eyebrow min-w-0 truncate text-[9px] tracking-[0.04em] sm:text-[10px] sm:tracking-[0.08em]"
          title={label}
        >
          {label}
        </span>
      </div>
      <div className={`w-full whitespace-nowrap pt-1.5 text-center font-display font-bold leading-none tracking-[-0.03em] tabular-nums ${valueSizeClass}`}>
        {loading ? "—" : value}
      </div>
      {note && !loading ? (
        <p
          className="ds-atencao w-full truncate pt-1 text-center text-[10px] font-bold"
          title={typeof note === "string" ? note : undefined}
        >
          {note}
        </p>
      ) : null}
      {sparkline && sparkline.data.length > 1 && !loading ? (
        <div className="h-5 w-full pt-1">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={sparkline.data} margin={{ top: 2, right: 1, left: 1, bottom: 2 }}>
              <Line
                type="monotone"
                dataKey={sparkline.metric}
                stroke={sparkline.color}
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : null}
    </button>
    </RestoreScope>
  );
}

/** CORES DOS GRÁFICOS DA LIMPEZA = O QUE JÁ ACONTECEU × O QUE ESTÁ PREVISTO
    (pedido explícito, 23/09/2026: "verde atual precisa ser o que já foi feito
    / laranja fraco precisa ser o previsto — isso para todo o racional da
    página quando for um gráfico").

    Antes a cor separava a GRANDEZA (verde = contagem, âmbar = dinheiro). Agora
    ela separa o TEMPO, em todo gráfico da aba: barras, linha de custo, Top 5 e
    o ponto dos cabeçalhos. Realizado é sempre o verde sálvia; previsto é
    sempre o laranja fraco. A janela "próximos 7 dias" é toda prevista, então
    sai toda em laranja; a dos "últimos 7 dias" sai toda em verde; um período
    que cruza hoje mistura as duas, cada parcela na sua cor. */
const CLEANING_DONE_COLOR = "var(--color-ds-ok)"; // verde sálvia (ds-ok) — realizado
const CLEANING_FORECAST_COLOR = "#e2a36b"; // laranja fraco — previsto

/** Qual parcela o gráfico mostra: só realizado, só previsto ou as duas. */
type CleaningSeries = "done" | "forecast" | "split";
/** Cor "da série inteira" — ponto do cabeçalho e barra/linha única. No misto
    vale o verde; a parcela prevista ganha a sua cor à parte. */
function cleaningSeriesColor(series: CleaningSeries): string {
  return series === "forecast" ? CLEANING_FORECAST_COLOR : CLEANING_DONE_COLOR;
}

/** Ponto do período personalizado: o total do dia (`count`/`totalCents`,
    lido pelos rótulos e pelos painéis) e as duas parcelas separadas, que é o
    que permite pintar cada uma com a sua cor. */
type CleaningPeriodPoint = CleaningDailyPoint & {
  doneCount: number;
  doneCents: number;
  forecastCount: number;
  forecastCents: number;
  pastLineCents: number | null;
  futureLineCents: number | null;
};

/** Imóvel do Top 5 — no período misto carrega as duas parcelas, para a
    barra se dividir em verde (realizadas) e laranja fraco (previstas). */
type CleaningTopItem = CleaningBreakdownItem & { doneCount?: number; forecastCount?: number };

/** Legenda "● Realizadas ● Previstas" — só aparece quando o período mistura
    as duas parcelas. Fica CENTRADA embaixo do gráfico, com a primeira letra
    maiúscula (pedido explícito, 23/09/2026) — no cabeçalho ela disputava
    espaço com o título e a contagem de dias e acabava cortada no celular. */
function CleaningSplitLegend() {
  return (
    <span className="flex items-center justify-center gap-3 text-[10px] text-muted-foreground">
      <span className="flex items-center gap-1">
        <span aria-hidden className="size-1.5 rounded-full" style={{ backgroundColor: CLEANING_DONE_COLOR }} />
        Realizadas
      </span>
      <span className="flex items-center gap-1">
        <span aria-hidden className="size-1.5 rounded-full" style={{ backgroundColor: CLEANING_FORECAST_COLOR }} />
        Previstas
      </span>
    </span>
  );
}

/**
 * Largura mínima de UM dia nos gráficos de previsão. Escolhida pelo rótulo
 * mais largo que pode aparecer ("08/09" ou "R$1.234" em 9–10px, ~36px), mais
 * respiro dos dois lados. É esse número que garante que dois dias vizinhos
 * nunca fiquem "muito próximos um do outro" — a condição que o pedido usa
 * para acionar a rolagem.
 */
const CLEANING_DAY_MIN_PX = 56;
/** Desktop: coluna mínima menor, para os 7 dias caberem na largura inteira do card (a regra anti-corte continua valendo se ainda não couber). */
const CLEANING_DAY_MIN_PX_LG = 38;

/** Rótulo curto do eixo horizontal: "08/09". */
function dayTick(v: string): string {
  const [, m, d] = v.split("-");
  return `${d}/${m}`;
}

/** `true` a partir de `lg` (1024px). Os gráficos da Financeiro crescem no
    desktop (mockups 09/11/2026); no celular continuam do tamanho de sempre. */
function useIsLg(): boolean {
  const [lg, setLg] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const on = () => setLg(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return lg;
}

/**
 * ENCAIXE NA TELA (pedido explícito, 10/11/2026): no desktop, em zoom 100%, a
 * tela de Serviços/Financeiro precisa caber inteira na janela, sem card cortado
 * embaixo. Mede o espaço que sobra abaixo dos KPIs até a borda da janela e o
 * reparte entre a linha dos gráficos (maior) e a linha de Composição/Top 5.
 * Devolve `null` fora do desktop ou antes de medir: aí valem os tamanhos de sempre.
 * Se nem o mínimo cabe (janela muito baixa), a página rola normalmente.
 */
const FIT_PAGE_BOTTOM = 32; // respiro de baixo da página (lg:py-8)
const FIT_ROW_GAP = 10; // vão entre as duas linhas (ds-card-grid)
const FIT_CHARTS_MIN = 170;
const FIT_CHARTS_MAX = 460;
const FIT_BOTTOM_MIN = 190;
const FIT_BOTTOM_MAX = 380;
function useFitRowHeights(anchor: React.RefObject<HTMLElement | null>): { charts: number; bottom: number } | null {
  const isLg = useIsLg();
  const [h, setH] = useState<{ charts: number; bottom: number } | null>(null);
  useEffect(() => {
    if (!isLg) {
      setH(null);
      return;
    }
    let frame = 0;
    const measure = () => {
      const el = anchor.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY;
      const avail = window.innerHeight - top - FIT_ROW_GAP - FIT_PAGE_BOTTOM;
      const charts = Math.round(Math.min(FIT_CHARTS_MAX, Math.max(FIT_CHARTS_MIN, avail * 0.52)));
      const bottom = Math.round(Math.min(FIT_BOTTOM_MAX, Math.max(FIT_BOTTOM_MIN, avail - charts)));
      setH((cur) => (cur && cur.charts === charts && cur.bottom === bottom ? cur : { charts, bottom }));
    };
    const schedule = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("resize", schedule);
    const ro = new ResizeObserver(schedule);
    ro.observe(document.body);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      ro.disconnect();
    };
  }, [isLg, anchor]);
  return h;
}

/** Informação à direita do cabeçalho do gráfico — só no desktop. */
function ChartPeak({ children }: { children: React.ReactNode }) {
  return <span className="hidden text-[11px] font-semibold text-muted-foreground lg:inline">{children}</span>;
}

/** O que o gráfico recebe da moldura para destacar e abrir o dia tocado. */
type ChartPick = {
  selected: string | null;
  onPick: (state: { activeLabel?: string | number; activeCoordinate?: { x: number } } | null) => void;
};

/**
 * Moldura comum dos dois gráficos de previsão (pedido explícito, 08/09/2026).
 *
 * Duas decisões moram aqui:
 *
 *   · NÃO existe mais eixo vertical. A grandeza é lida no rótulo em cima de
 *     cada marca e no tooltip — a "legenda vertical" saiu a pedido, e sair
 *     sem colocar nada no lugar deixaria o gráfico ilegível.
 *
 *   · TODO dia do filtro aparece rotulado (`interval={0}`), nunca "um sim,
 *     outro não". Quando os dias não cabem, quem cede é a largura da vista,
 *     não o rótulo: a faixa passa a rolar para a direita e a janela visível
 *     encolhe até o último dia INTEIRO (regra anti-corte, ver
 *     useAntiClipColumns). Sem degradê nas bordas — proibido pelo cliente.
 */
/** Linha dourada sob o título (mockups das situações): 10.5px/500, ouro a 70%. */
function GoldSubtitle({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="text-[10.5px] font-medium"
      style={{ color: "color-mix(in oklab, var(--gold, #cbb87f) 70%, transparent)", margin: "-6px 0 10px 16px" }}
    >
      {children}
    </div>
  );
}

function CleaningChartFrame({
  title,
  data,
  loading,
  detail,
  tone,
  legend,
  peak,
  fitH,
  children,
}: {
  title: string;
  data: CleaningDailyPoint[] | undefined;
  /** Altura da linha de gráficos medida para caber na janela (desktop). */
  fitH?: number;
  /** "Pico: 06/11 · 4 serviços" — à direita do cabeçalho, só no desktop. */
  peak?: React.ReactNode;
  loading: boolean;
  /** Cor do ponto do cabeçalho — a mesma da série desenhada abaixo. */
  tone?: string;
  /**
   * De onde sai a tabela do dia (mockup aprovado, 17/09/2026): tocar numa
   * barra ou num ponto abre, logo abaixo do gráfico, a tabela daquele dia.
   * Tocar de novo no mesmo dia, ou no X, fecha.
   */
  detail?: DayDetailSource | ((date: string) => DayDetailSource[]);
  /** Legenda de cores, centrada embaixo do gráfico (período misto). */
  legend?: React.ReactNode;
  children: (width: number, pick: ChartPick, height: number) => React.ReactElement;
}) {
  const days = data?.length ?? 0;
  const isLg = useIsLg();
  const chartH = isLg ? (fitH ? Math.max(110, fitH - 64) : 232) : 128;
  const anti = useAntiClipColumns(days, isLg ? CLEANING_DAY_MIN_PX_LG : CLEANING_DAY_MIN_PX);
  const [selected, setSelected] = useRestorableState<string | null>(`chart:${title}`, null);
  /** X do dia tocado, nas coordenadas do gráfico (antes da rolagem). */
  const [pickX, setPickX] = useRestorableState<number | null>(`chart:${title}:x`, null);
  const [scrollLeft, setScrollLeft] = useState(0);

  // Trocou a janela (últimos 7d ↔ próximos 7d) ou o período e o dia aberto
  // saiu da série: fecha. Recarga a cada 30s com os mesmos dias não fecha.
  const dayKey = data?.map((d) => d.date).join(",") ?? "";
  useEffect(() => {
    setSelected((cur) => (cur && dayKey.split(",").includes(cur) ? cur : null));
  }, [dayKey]);

  const pick: ChartPick = {
    selected,
    onPick: (state) => {
      if (!detail) return;
      const label = state?.activeLabel != null ? String(state.activeLabel) : null;
      if (!label) return;
      if (label === selected) {
        setSelected(null);
        return;
      }
      setSelected(label);
      setPickX(state?.activeCoordinate?.x ?? null);
    },
  };

  return (
    /* MESMA MOLDURA DOS BLOCOS DA OPERACIONAL (pedido explícito, 18/09/2026):
       o gráfico usava um canto quase reto (0.3rem) e um título solto no topo,
       enquanto todo bloco da Operacional tem 14px de raio e o cabeçalho com
       ponto, rótulo e fio que some. Agora é o mesmo `PanelHeading` de lá. */
    <div className={`${PANEL_SHELL} w-full px-3.5 py-3.5`}>
      {/* "(12 DIAS)" colado ao título, entre parênteses e no mesmo caixa
          alta do rótulo (pedido explícito, 23/09/2026). À direita sobra só o
          aviso de rolagem, quando os dias não cabem na largura. */}
      <PanelHeading
        title={days > 0 ? `${title} (${days} ${days === 1 ? "dia" : "dias"})` : title}
        dotColor={tone}
        className="mb-2.5"
        right={peak}
      />
      {loading || !data || days === 0 ? (
        <div className="grid place-items-center text-muted-foreground" style={{ height: chartH }}>
          <Loader2 className="size-4 animate-spin" />
        </div>
      ) : (
        <>
          <div ref={anti.ref} className="flex w-full">
            <div
              className="sg-elegant-scroll overflow-x-auto overflow-y-hidden"
              style={{ width: anti.viewportWidth }}
              onScroll={(e) => setScrollLeft(e.currentTarget.scrollLeft)}
            >
              <div className={detail ? "cursor-pointer" : ""} style={{ width: anti.contentWidth, height: chartH }}>
                {anti.contentWidth ? children(anti.contentWidth, pick, chartH) : null}
              </div>
            </div>
            {/* Espaçador INVISÍVEL: é a sobra que não dá para um dia inteiro.
                Sem ele, o dia seguinte apareceria pela metade na borda. */}
            {anti.spacer > 0 && <span aria-hidden className="shrink-0" style={{ width: anti.spacer }} />}
          </div>
          {legend ? <div className="mt-2">{legend}</div> : null}
          {/* No período misto o dia de HOJE pode ter as duas tabelas
              (realizadas e previstas), uma embaixo da outra; a seta aponta
              só da primeira. */}
          {detail &&
            selected &&
            (typeof detail === "function" ? detail(selected) : [detail]).map((source, i) => (
              <CleaningDayDetail
                key={`${source.mode}-${i}`}
                date={selected}
                source={source}
                caretX={i > 0 || pickX == null ? null : pickX - scrollLeft}
                onClose={() => setSelected(null)}
              />
            ))}
        </>
      )}
    </div>
  );
}

const CLEANING_TOOLTIP_STYLE = {
  fontSize: 12,
  borderRadius: 8,
  border: "1px solid var(--border)",
  background: "var(--popover)",
  color: "var(--popover-foreground)",
} as const;

function CleaningDailyBarChart({
  data,
  loading,
  title = "Limpezas por dia",
  detail,
  series = "done",
  fitH,
}: {
  fitH?: number;
  data: CleaningDailyPoint[] | undefined;
  loading: boolean;
  /** A mesma tela serve às duas janelas (últimos 7d / próximos 7d); só o
   * título muda. */
  title?: string;
  detail?: DayDetailSource | ((date: string) => DayDetailSource[]);
  /** "split" (período que cruza hoje): barra empilhada — realizadas embaixo,
   * em verde; previstas em cima, em laranja fraco. */
  series?: CleaningSeries;
}) {
  const split = series === "split";
  const isLg = useIsLg();
  // Pico do período (desktop): o dia com mais serviços.
  const peakDay = (data ?? []).reduce<CleaningDailyPoint | null>((best, d) => (!best || d.count > best.count ? d : best), null);
  // Escala do eixo (desktop): de 0 ao pico, em passos inteiros (no mínimo até 4).
  const yStep = Math.max(1, Math.ceil(Math.max(4, peakDay?.count ?? 0) / 4));
  const yTop = Math.ceil(Math.max(4, peakDay?.count ?? 0) / yStep) * yStep + (peakDay && peakDay.count >= 4 ? 0.4 * yStep : 0);
  const yTicks = Array.from({ length: Math.floor(yTop / yStep) + 1 }, (_, i) => i * yStep);
  const peakLabel =
    peakDay && peakDay.count > 0
      ? `Pico: ${dayTick(peakDay.date)} · ${peakDay.count} ${peakDay.count === 1 ? "serviço" : "serviços"}`
      : null;
  return (
    <CleaningChartFrame
      fitH={fitH}
      title={title}
      data={data}
      loading={loading}
      detail={detail}
      tone={cleaningSeriesColor(series)}
      legend={split ? <CleaningSplitLegend /> : null}
      peak={peakLabel ? <ChartPeak>{peakLabel}</ChartPeak> : undefined}
    >
      {(width, pick, height) => (
        <BarChart
          width={width}
          height={height}
          data={data}
          margin={{ top: isLg ? 26 : 14, right: isLg ? 10 : 8, left: isLg ? 10 : 8, bottom: 0 }}
          onClick={pick.onPick}
        >
          <CartesianGrid stroke="var(--border)" strokeDasharray={isLg ? "3 5" : "2 4"} vertical={false} />
          {/* Só no desktop: escala inteira de 0 ao pico (gradeado tracejado). */}
          {isLg && (
            <YAxis
              width={22}
              tick={{ fontSize: 9.5, fill: "var(--muted-foreground)", textAnchor: "start", dy: -4 }}
              tickLine={false}
              axisLine={false}
              tickMargin={-6}
              mirror
              allowDecimals={false}
              domain={[0, yTop]}
              ticks={yTicks}
            />
          )}
          <XAxis
            dataKey="date"
            tickFormatter={dayTick}
            tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
            tickLine={false}
            axisLine={false}
            // interval=0: todos os dias rotulados, sem exceção.
            interval={0}
          />
          {/* Com a tabela do dia no lugar, o balão do hover sai; fica só o
              realce da coluna sob o cursor, que diz "isto é clicável". */}
          <RechartsTooltip
            contentStyle={CLEANING_TOOLTIP_STYLE}
            labelFormatter={(v: unknown) => fmtDateBR(String(v))}
            formatter={(value: number) => [`${value}`, "Limpezas"]}
            cursor={{ fill: "var(--muted)", opacity: 0.3 }}
            content={detail ? () => null : undefined}
          />
          {split && (
            <Bar
              dataKey="doneCount"
              stackId="limpezas"
              fill={CLEANING_DONE_COLOR}
              // Cantos arredondados também embaixo: nos dias passados a
              // parcela prevista é zero e esta é a barra que aparece inteira.
              radius={[4, 4, 0, 0]}
              maxBarSize={22}
              isAnimationActive={false}
            >
              {(data ?? []).map((d) => (
                <Cell key={d.date} fillOpacity={pick.selected && pick.selected !== d.date ? 0.32 : 1} />
              ))}
            </Bar>
          )}
          <Bar
            dataKey={split ? "forecastCount" : "count"}
            stackId={split ? "limpezas" : undefined}
            fill={split ? CLEANING_FORECAST_COLOR : cleaningSeriesColor(series)}
            radius={[4, 4, 0, 0]}
            maxBarSize={22}
            isAnimationActive={false}
          >
            {/* Dia aberto em cor cheia; os demais esmaecem. No desktop o dia de
                pico fica em cor cheia e os outros um tom abaixo. */}
            {(data ?? []).map((d) => (
              <Cell
                key={d.date}
                fillOpacity={
                  pick.selected && pick.selected !== d.date ? 0.32 : isLg && !pick.selected && d.date !== peakDay?.date ? 0.86 : 1
                }
              />
            ))}
            {/* Substitui o eixo vertical removido: o número fica em cima da
                própria barra, que é onde se olha. */}
            <LabelList
              dataKey="count"
              position="top"
              offset={4}
              style={{ fontSize: isLg ? 12 : 10, fontWeight: isLg ? 700 : 400, fill: isLg ? "var(--foreground)" : "var(--muted-foreground)" }}
            />
          </Bar>
        </BarChart>
      )}
    </CleaningChartFrame>
  );
}

function CleaningDailyAreaChart({
  data,
  loading,
  title = "Custo total por dia",
  detail,
  series = "done",
  fitH,
}: {
  fitH?: number;
  data: CleaningDailyPoint[] | undefined;
  loading: boolean;
  title?: string;
  detail?: DayDetailSource | ((date: string) => DayDetailSource[]);
  /** "split" (período que cruza hoje): a linha muda de cor em HOJE — verde
   * até hoje (realizado), laranja fraco tracejado de hoje em diante
   * (estimado). Só previsto: a linha inteira em laranja tracejado. */
  series?: CleaningSeries;
}) {
  const split = series === "split";
  const lineColor = cleaningSeriesColor(series);
  const isLg = useIsLg();
  const peakDay = (data ?? []).reduce<CleaningDailyPoint | null>(
    (best, d) => (!best || d.totalCents > best.totalCents ? d : best),
    null,
  );
  const peakLabel =
    peakDay && peakDay.totalCents > 0 ? `Pico: ${centsToBRLShort(peakDay.totalCents)} em ${dayTick(peakDay.date)}` : null;
  return (
    <CleaningChartFrame
      fitH={fitH}
      title={title}
      data={data}
      loading={loading}
      detail={detail}
      tone={lineColor}
      legend={split ? <CleaningSplitLegend /> : null}
      peak={peakLabel ? <ChartPeak>{peakLabel}</ChartPeak> : undefined}
    >
      {(width, pick, height) => (
        <AreaChart
          width={width}
          height={height}
          data={data}
          margin={{ top: isLg ? 30 : 16, right: isLg ? 34 : 8, left: isLg ? 34 : 8, bottom: 0 }}
          onClick={pick.onPick}
        >
          <defs>
            <linearGradient id="cleaningCostArea" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={CLEANING_DONE_COLOR} stopOpacity={0.35} />
              <stop offset="100%" stopColor={CLEANING_DONE_COLOR} stopOpacity={0} />
            </linearGradient>
            <linearGradient id="cleaningForecastArea" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={CLEANING_FORECAST_COLOR} stopOpacity={0.35} />
              <stop offset="100%" stopColor={CLEANING_FORECAST_COLOR} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="var(--border)" strokeDasharray={isLg ? "3 5" : "2 4"} vertical={false} />
          <XAxis
            dataKey="date"
            tickFormatter={dayTick}
            tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
            tickLine={false}
            axisLine={false}
            interval={0}
          />
          <RechartsTooltip
            contentStyle={CLEANING_TOOLTIP_STYLE}
            labelFormatter={(v: unknown) => fmtDateBR(String(v))}
            formatter={(value: number) => [centsToBRL(value), "Custo"]}
            cursor={{ stroke: "var(--border)" }}
            content={detail ? () => null : undefined}
          />
          {pick.selected && (
            <ReferenceLine
              x={pick.selected}
              stroke="var(--muted-foreground)"
              strokeOpacity={0.5}
              strokeDasharray="3 3"
            />
          )}
          {/* Período misto: duas áreas que se encontram em hoje, cada uma
              na sua cor. A série "totalCents" continua embaixo, invisível,
              só para carregar os rótulos (um por dia, sem repetir hoje). */}
          {split && (
            <Area
              type="monotone"
              dataKey="pastLineCents"
              stroke={CLEANING_DONE_COLOR}
              strokeWidth={2}
              fill="url(#cleaningCostArea)"
              isAnimationActive={false}
              activeDot={false}
            />
          )}
          {split && (
            <Area
              type="monotone"
              dataKey="futureLineCents"
              stroke={CLEANING_FORECAST_COLOR}
              strokeWidth={2}
              strokeDasharray="4 3"
              fill="url(#cleaningForecastArea)"
              isAnimationActive={false}
              activeDot={false}
            />
          )}
          <Area
            type="monotone"
            dataKey="totalCents"
            stroke={split ? "none" : lineColor}
            strokeWidth={2}
            strokeDasharray={series === "forecast" ? "4 3" : undefined}
            fill={split ? "none" : series === "forecast" ? "url(#cleaningForecastArea)" : "url(#cleaningCostArea)"}
            isAnimationActive={false}
            // Desktop: um ponto vazado em cada dia (mockup).
            dot={
              isLg
                ? { r: 3.6, fill: "var(--card)", stroke: split ? CLEANING_DONE_COLOR : lineColor, strokeWidth: 2 }
                : false
            }
          >
            {/* Mesmo papel do rótulo das barras. Valor arredondado e sem
                centavos, como o eixo removido já fazia — o valor cheio
                continua no tooltip. Dia sem custo não ganha rótulo, para não
                encher o gráfico de "R$0". */}
            <LabelList
              dataKey="totalCents"
              position="top"
              offset={6}
              formatter={(v: number) => (v ? `R$ ${Math.round(v / 100).toLocaleString("pt-BR")}` : "")}
              style={{
                fontSize: isLg ? 11 : 9.5,
                fontWeight: isLg ? 700 : 400,
                fill: isLg ? "var(--foreground)" : "var(--muted-foreground)",
              }}
            />
          </Area>
          {pick.selected && (
            <ReferenceDot
              x={pick.selected}
              y={data?.find((d) => d.date === pick.selected)?.totalCents ?? 0}
              r={4.5}
              fill={
                // Dia depois de hoje (só tem a linha prevista): ponto na cor
                // de previsto.
                split &&
                (data?.find((d) => d.date === pick.selected) as CleaningPeriodPoint | undefined)?.pastLineCents == null
                  ? CLEANING_FORECAST_COLOR
                  : lineColor
              }
              stroke="var(--card)"
              strokeWidth={2}
              isFront
            />
          )}
        </AreaChart>
      )}
    </CleaningChartFrame>
  );
}

function CleaningTopProperties({
  items,
  loading,
  series = "done",
  unit = "limpeza",
  subtitle,
  days = 0,
  fitH,
}: {
  fitH?: number;
  subtitle?: string;
  /** Dias da série atual — mesmo "(N dias)" do card de Custo. */
  days?: number;
  items: CleaningTopItem[] | undefined;
  loading: boolean;
  /** "limpeza" ou "serviço" — só muda os textos da aba Serviços. */
  unit?: "limpeza" | "serviço";
  /** Mesma regra de cor dos gráficos: verde realizado, laranja fraco
   * previsto; no período misto a barra de cada imóvel se divide nas duas. */
  series?: CleaningSeries;
}) {
  const top = (items ?? []).slice(0, 5);
  const maxCount = Math.max(1, ...top.map((i) => i.count));
  // Encaixe na tela: vão entre as linhas encolhe junto com a altura do card.
  const listGap = fitH ? Math.round(Math.min(17, Math.max(2, (fitH - 56 - 5 * 22) / 4))) : undefined;
  return (
    <div
      className={`${PANEL_SHELL} flex h-full w-full flex-col px-3.5 py-3.5 lg:min-h-[246px] lg:px-5`}
      style={fitH ? { height: fitH, minHeight: fitH } : undefined}
    >
      <PanelHeading
        title={days > 0 ? `Top 5 imóveis (${days} ${days === 1 ? "dia" : "dias"})` : "Top 5 imóveis"}
        dotColor={cleaningSeriesColor(series)}
        className="mb-2.5"
        right={<span className="text-[10px] text-muted-foreground">{unit === "limpeza" ? "nº de limpezas" : "nº de serviços"}</span>}
      />
      {subtitle ? <GoldSubtitle>{subtitle}</GoldSubtitle> : null}
      {loading ? (
        <div className="py-6 grid place-items-center text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
        </div>
      ) : top.length === 0 ? (
        <div className="py-6 text-center text-xs text-muted-foreground">{unit === "limpeza" ? "Nenhuma limpeza no período." : "Nenhum serviço no período."}</div>
      ) : (
        <ul className="space-y-1.5 lg:flex lg:flex-1 lg:flex-col lg:justify-center lg:gap-[17px] lg:space-y-0" style={listGap ? { gap: listGap } : undefined}>
          {top.map((item, idx) => (
            <li key={item.propertyId} className="flex items-center gap-2 lg:gap-3">
              <span className="hidden w-[18px] shrink-0 text-[11px] font-bold text-muted-foreground lg:block">{idx + 1}</span>
              <span
                className="w-20 shrink-0 truncate text-[10.5px] text-foreground lg:w-[230px] lg:text-[12.5px] lg:font-semibold"
                title={item.propertyName}
              >
                {item.propertyName}
              </span>
              <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted/50 lg:h-2.5">
                {series === "split" ? (
                  <span
                    className="flex h-full overflow-hidden rounded-full"
                    style={{ width: `${(item.count / maxCount) * 100}%` }}
                  >
                    <span
                      className="block h-full"
                      style={{
                        flexGrow: item.doneCount ?? 0,
                        backgroundColor: CLEANING_DONE_COLOR,
                      }}
                    />
                    <span
                      className="block h-full"
                      style={{
                        flexGrow: item.forecastCount ?? 0,
                        backgroundColor: CLEANING_FORECAST_COLOR,
                      }}
                    />
                  </span>
                ) : (
                  <span
                    className="block h-full rounded-full"
                    style={{
                      width: `${(item.count / maxCount) * 100}%`,
                      backgroundColor: cleaningSeriesColor(series),
                    }}
                  />
                )}
              </span>
              <span className="w-9 shrink-0 text-right text-[10px] tabular-nums text-muted-foreground lg:w-[22px] lg:text-[12.5px] lg:font-bold lg:text-foreground">
                {item.count}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * COMPOSIÇÃO DO CUSTO (mockups 09/11/2026): quanto do custo do período é
 * limpeza e quanto é serviço extra. Rosca com o total no centro (sem rótulo
 * "Total") e duas linhas de legenda; no desktop ainda leva a nota com as
 * quantidades e o ticket médio da limpeza. Fica ACIMA do Top 5 no celular e à
 * ESQUERDA dele no desktop.
 */
function CleaningCostComposition({
  days,
  cleanCents,
  cleanCount,
  extraCents,
  extraCount,
  loading,
  fitH,
}: {
  fitH?: number;
  days: number;
  cleanCents: number;
  cleanCount: number;
  extraCents: number;
  extraCount: number;
  loading: boolean;
}) {
  const total = cleanCents + extraCents;
  const R = 62;
  const C = 2 * Math.PI * R;
  const cleanFrac = total > 0 ? cleanCents / total : 0;
  const pct = (v: number) =>
    `${(total > 0 ? (v / total) * 100 : 0).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
  const ticket = cleanCount > 0 ? centsToBRL(Math.round(cleanCents / cleanCount)) : null;
  const legendRow = (color: string, label: string, cents: number, opacity = 1, last = false) => (
    <div className={`flex items-center gap-2.5 border-border/60 py-2.5 lg:border-b lg:py-[11px] ${last ? "" : "border-b"}`}>
      <i aria-hidden className="size-2.5 shrink-0 rounded-[3px]" style={{ background: color, opacity }} />
      <span className="flex-1 text-[13px] font-semibold text-foreground md:max-md:mr-6 md:max-md:min-w-[104px]">{label}</span>
      <span className="text-[13px] font-extrabold tabular-nums text-foreground">{centsToBRLShort(cents)}</span>
      <span className="w-[46px] text-right text-xs tabular-nums text-muted-foreground">{pct(cents)}</span>
    </div>
  );
  const donut = fitH ? Math.round(Math.min(170, Math.max(110, fitH - 76))) : undefined;
  return (
    <div
      className={`${PANEL_SHELL} flex h-full w-full flex-col px-3.5 py-3.5 lg:min-h-[246px] lg:px-5`}
      style={fitH ? { height: fitH, minHeight: fitH } : undefined}
    >
      <PanelHeading
        title={days > 0 ? `Composição do custo (${days} ${days === 1 ? "dia" : "dias"})` : "Composição do custo"}
        dotColor={CLEANING_DONE_COLOR}
        className="mb-2.5 lg:min-h-4"
      />
      {loading ? (
        <div className="grid place-items-center py-6 text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
        </div>
      ) : total <= 0 ? (
        <div className="py-6 text-center text-xs text-muted-foreground">Nenhum custo no período.</div>
      ) : (
        <div className="flex flex-col items-center gap-0 lg:flex-1 lg:flex-row lg:justify-center lg:gap-[30px] lg:px-2.5">
          <svg viewBox="0 0 170 170" className="size-[148px] shrink-0 lg:size-[170px]" style={donut ? { width: donut, height: donut } : undefined} role="img" aria-label="Composição do custo">
            <g transform="rotate(-90 85 85)">
              <circle cx="85" cy="85" r={R} fill="none" stroke="var(--muted-foreground)" strokeOpacity={0.35} strokeWidth="18" />
              <circle
                cx="85"
                cy="85"
                r={R}
                fill="none"
                stroke={CLEANING_DONE_COLOR}
                strokeWidth="18"
                strokeDasharray={`${C * cleanFrac} ${C}`}
              />
            </g>
            <text x="85" y="91" textAnchor="middle" fontSize="21" fontWeight="800" fill="var(--foreground)">
              {centsToBRLShort(total)}
            </text>
          </svg>
          <div className="w-full min-w-0 md:max-md:w-fit md:max-md:max-w-full md:flex-1">
            {legendRow(CLEANING_DONE_COLOR, "Limpezas", cleanCents)}
            {legendRow("var(--muted-foreground)", "Serviços extras", extraCents, 0.55, true)}
            <div className="mt-3 hidden text-[11.5px] leading-4 text-muted-foreground lg:block">
              {cleanCount} {cleanCount === 1 ? "limpeza" : "limpezas"} e {extraCount} {extraCount === 1 ? "extra" : "extras"} no período
              {ticket ? ` · ticket médio de limpeza ${ticket}` : ""}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * A janela "Concluir pendência" (com a prestação de contas da despesa) mora em
 * `TaskResolveDialog.tsx` desde 23/10/2026 (mockups 0i/0j/0k). O nome continua
 * exportado DAQUI para que os gatilhos existentes (Pendências e o checklist
 * da limpeza) não precisem mudar de import.
 */
export { TaskResolveDialog } from "@/components/dashboard/TaskResolveDialog";

/** Rótulo de seção do formulário de pendência — dá hierarquia ao que antes
 * era uma pilha de campos do mesmo tamanho (pedido explícito, 07/09/2026). */
/**
 * Título de seção do formulário de pendência. Usa `ds-eyebrow` — o rótulo
 * pequeno padrão do Design System, o mesmo dos cards de indicador — em vez de
 * um 9.5px extrabold inventado só aqui, que era o menor texto de toda a tela
 * e não existia em nenhum outro lugar do sistema.
 */
function TaskFormGroup({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-2 pt-1">
      <span className="ds-eyebrow text-muted-foreground">{label}</span>
      <span className="h-px flex-1 bg-border/70" />
    </div>
  );
}

const TASK_CATEGORY_LABEL: Record<TaskCategory, string> = {
  maintenance: "Manutenção",
  financial: "Financeiro",
  guest_request: "Solicitação do hóspede",
  purchase: "Compra",
  inspection: "Vistoria",
  cleaning: "Limpeza",
  other: "Outro",
};
const TASK_PRIORITY_LABEL: Record<TaskPriority, string> = {
  low: "Baixa",
  medium: "Média",
  high: "Alta",
};

/**
 * PENDÊNCIAS — O RACIONAL DA TELA (pedido explícito, 09/09/2026, com mockups
 * aprovados).
 *
 * A tela antiga agrupava por proprietário / imóvel / imóvel+hóspede. Isso
 * responde "de quem é isto", que é uma pergunta de ARQUIVO. Quem abre
 * Pendências no meio do dia está perguntando outra coisa: "o que eu resolvo
 * agora". Por isso o eixo padrão passou a ser TEMPO + PRIORIDADE, e imóvel /
 * proprietário viraram uma escolha de agrupamento — continuam ali, só deixaram
 * de mandar na ordem.
 *
 * O problema de agrupar por imóvel é que isso QUEBRA A FILA: numa fila única a
 * pior pendência do dia é sempre a primeira linha; agrupada, ela pode estar no
 * terceiro grupo. A saída é o cabeçalho do grupo CARREGAR a urgência (barra na
 * cor do pior caso + pílulas "N atrasada"/"N hoje") e os grupos virem
 * ordenados pelo pior caso de cada um. A fila continua existindo — só passa a
 * ser entre imóveis, não entre pendências.
 */
type TaskGroupBy = "urgency" | "property" | "owner" | "guest";
type TaskSortBy = "priority" | "due" | "created";

/** Faixa de tempo de uma pendência — o eixo principal da tela. */
/**
 * QUATRO faixas, não cinco (mockup aprovado, 09/09/2026).
 *
 * Uma versão anterior separava "próximos 7 dias" de "depois". A separação
 * parecia mais informativa e não era: quem abre Pendências decide entre
 * "resolver agora" e "não é para agora", e as duas faixas futuras respondiam a
 * mesma coisa. Pior, elas obrigavam a um quinto contador que aparecia sozinho
 * na barra com um rótulo — "DEPOIS" — que ninguém tinha visto antes. Uma
 * faixa "A vencer" cobre as duas e a soma continua fechando com o total.
 */
type TaskBucket = "late" | "today" | "upcoming" | "none";
const TASK_BUCKET_ORDER: readonly TaskBucket[] = ["late", "today", "upcoming", "none"] as const;
/** Rótulo do cabeçalho de grupo (agrupamento por urgência). */
const TASK_BUCKET_LABEL: Record<TaskBucket, string> = {
  late: "Atrasadas",
  today: "Vence hoje",
  upcoming: "A vencer",
  none: "Sem prazo",
};
/** Rótulo curto do contador do topo — precisa caber em ~70px. */
const TASK_BUCKET_SHORT: Record<TaskBucket, string> = {
  late: "Atrasadas",
  today: "Hoje",
  upcoming: "A vencer",
  none: "Sem prazo",
};
const TASK_BUCKET_TEXT: Record<TaskBucket, string> = {
  late: "text-rose-500",
  today: "text-amber-500",
  upcoming: "text-sky-400",
  none: "text-muted-foreground",
};
/** Fundo do contador: só as duas faixas que exigem ação ganham cor. */
const TASK_BUCKET_CARD: Record<TaskBucket, string> = {
  late: "bg-rose-500/10",
  today: "bg-amber-500/10",
  upcoming: "bg-card",
  none: "bg-card",
};
/**
 * SELEÇÃO DO CONTADOR: um traço na borda DIREITA, e nada mais (pedido
 * explícito, 09/09/2026).
 *
 * Antes era um anel fechado em volta do contador — que, dentro de um diálogo
 * que já é uma caixa, virava caixa dentro de caixa dentro de caixa. O traço
 * diz "é este" com um elemento só; o esfumado até ele existe para o traço não
 * parecer um pedaço solto de borda.
 */
const TASK_BUCKET_SELECTED: Record<TaskBucket, string> = {
  late: "bg-rose-500",
  today: "bg-amber-500",
  upcoming: "bg-sky-400",
  none: "bg-muted-foreground",
};
const TASK_BUCKET_FADE: Record<TaskBucket, string> = {
  late: "from-transparent to-rose-500/12",
  today: "from-transparent to-amber-500/12",
  upcoming: "from-transparent to-sky-400/12",
  none: "from-transparent to-foreground/10",
};

function taskBucket(t: TaskRow, todayISO: string): TaskBucket {
  if (!t.dueDate) return "none";
  if (t.dueDate < todayISO) return "late";
  if (t.dueDate === todayISO) return "today";
  return "upcoming";
}

/**
 * "Aberta há N dias" só entra na linha depois de uma semana.
 *
 * Foi a informação que o usuário pediu e a que mais poluiu quando apareceu em
 * tudo: numa lista criada hoje, nove linhas dizendo "aberta hoje" não informam
 * nada — só ocupam a linha de apoio. Data de abertura é sinal de pendência
 * ESQUECIDA, e uma pendência só começa a ser esquecida depois de um tempo.
 */
const TASK_AGE_VISIBLE_DAYS = 7;

/**
 * Data (YYYY-MM-DD) de um timestamp no fuso de São Paulo.
 *
 * `createdAt` vem em UTC. Cortar os 10 primeiros caracteres dava a data UTC —
 * e uma pendência aberta às 22h daqui nasceria "aberta há 1 dia", porque em
 * UTC já era o dia seguinte.
 */
function isoDateSaoPaulo(ts: string): string | null {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const pick = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${pick("year")}-${pick("month")}-${pick("day")}`;
}

/** Diferença em dias entre duas datas ISO (b − a). */
function daysBetweenISO(a: string, b: string): number {
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  if (!ay || !by) return 0;
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

const TASK_PRIORITY_WEIGHT: Record<TaskPriority, number> = { high: 0, medium: 1, low: 2 };

/** Palavra do subtítulo ("5 imóveis", "3 proprietários"…). */
const GROUP_UNIT: Record<TaskGroupBy, (n: number) => string> = {
  urgency: () => "",
  property: (n) => (n === 1 ? "imóvel" : "imóveis"),
  owner: (n) => (n === 1 ? "proprietário" : "proprietários"),
  guest: (n) => (n === 1 ? "estadia" : "estadias"),
};

const TASK_GROUP_OPTIONS: ReadonlyArray<{ value: TaskGroupBy; label: string }> = [
  { value: "urgency", label: "Urgência" },
  { value: "property", label: "Imóvel" },
  { value: "owner", label: "Proprietário" },
  // Continua existindo (a tela sempre teve) — num menu não custa largura.
  { value: "guest", label: "Imóvel + Hóspede" },
];
const TASK_SORT_OPTIONS: ReadonlyArray<{ value: TaskSortBy; label: string }> = [
  { value: "priority", label: "Prioridade" },
  { value: "due", label: "Prazo" },
  { value: "created", label: "Abertura" },
];

/**
 * Seletor "agrupar por" / "ordenar por" — o mesmo botão para os dois, porque
 * são o mesmo gesto. O rótulo é sempre a escolha ATUAL: quem olha a barra sabe
 * como a lista está organizada sem abrir nada, que era a vantagem desta opção
 * sobre esconder tudo atrás de um botão só.
 */
function TaskChoiceMenu<T extends string>({
  icon: Icon,
  value,
  onChange,
  options,
}: {
  icon: LucideIcon;
  value: T;
  onChange: (v: T) => void;
  options: ReadonlyArray<{ value: T; label: string }>;
}) {
  const current = options.find((o) => o.value === value) ?? options[0];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="h-8 shrink-0 inline-flex items-center gap-1.5 rounded-[0.3rem] bg-card ds-3d px-2.5 text-[11px] font-bold leading-none text-foreground whitespace-nowrap"
        >
          <Icon className="size-3.5 text-muted-foreground" />
          {current.label}
          <ChevronDown className="size-3 text-muted-foreground" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-44">
        {options.map((o) => (
          <DropdownMenuItem key={o.value} onSelect={() => onChange(o.value)} className="text-xs">
            <Check className={`size-3.5 mr-2 ${o.value === value ? "opacity-100" : "opacity-0"}`} />
            {o.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// Formatação ÚNICA compartilhada pelos botões de filtro (Período/Cidade/
// Proprietário + o ícone de "limpar"). bg-card (não bg-secondary, que
// destoava da cor padrão dos outros quadrantes da página) + a mesma sombra
// sutil (ds-3d) usada em todos os outros cards.
const FILTER_BUTTON_CLASS =
  "relative h-9 box-border shrink-0 inline-flex items-center gap-1.5 rounded-[0.3rem] border-0 bg-card ds-3d px-3.5 text-xs font-medium leading-none text-foreground/80 hover:bg-secondary/50 transition-colors";
const FILTER_DOT = (
  <span className="ml-0.5 size-1.5 shrink-0 rounded-full bg-gradient-to-br from-brand-purple to-brand-magenta" />
);

/**
 * ÍCONE DE PERÍODO DO CALENDÁRIO (pedido explícito, 16/10/2026, mockup
 * "Cal-Periodo" aprovado; revisto no mesmo dia: "quando o usuário selecionar
 * HOJE, ele precisa apenas MOVER o calendário para a data e não manter
 * selecionado eternamente — o mesmo vale para qualquer período").
 *
 * Por isso aqui NÃO existe filtro: escolher Hoje / 7 dias / Este mês ou um
 * intervalo só ROLA o calendário até o primeiro dia escolhido (`onJump`) e
 * fecha a janela. Nada fica marcado, nada encolhe o quadro — a estrutura
 * (todas as colunas, anti-corte) continua intacta. Mesmo quadrante de fundo
 * da busca e do botão FILTROS.
 */
function CalendarPeriodButton({ onJump, bare }: { onJump: (startISO: string) => void; bare?: boolean }) {
  const [open, setOpen] = useRestorableState("OperationWorkspace:CalendarPeriodButton:open", false, { perInstance: true });
  const [draft, setDraft] = useState<DateRange | undefined>(undefined);
  // O mês abre SEMPRE no de hoje (regra de 23/09/2026).
  const [month, setMonth] = useState<Date>(() => parseISODateLocal(todayISOSaoPaulo()));
  const jumpCalendarProps = {
    value: draft,
    month,
    onMonthChange: setMonth,
    today: parseISODateLocal(todayISOSaoPaulo()),
    onChange: (nextRange: DateRange | undefined) => {
      setDraft(nextRange);
      // Só age com início E fim (o 1º clique sozinho ainda não é período):
      // rola o calendário até o início e fecha — nada fica selecionado.
      if (nextRange?.from && nextRange?.to) {
        onJump(dateToISOLocal(nextRange.from));
        setOpen(false);
        setDraft(undefined);
      }
    },
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setMonth(parseISODateLocal(todayISOSaoPaulo()));
          setDraft(undefined);
        }
        setOpen(next);
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          title="Ir para uma data"
          aria-label="Ir para uma data ou período"
          data-action-wide={bare ? "" : undefined}
          className={
            bare
              ? "relative flex h-full items-center justify-center gap-1.5 bg-transparent text-sm font-semibold leading-none text-foreground/70 transition-colors hover:text-foreground data-[state=open]:text-foreground max-md:min-w-12 md:w-auto"
              : "relative grid size-9 shrink-0 place-items-center rounded-[0.3rem] border-0 bg-foreground/[0.07] text-foreground/70 transition-colors hover:text-foreground data-[state=open]:bg-foreground/[0.13] data-[state=open]:text-foreground sm:size-8"
          }
        >
          <CalendarRange className={`opacity-80 ${bare ? "size-[15px] lg:size-[13px]" : "size-[15px]"}`} strokeWidth={2} />
          {bare ? <span className="hidden whitespace-nowrap lg:inline">Período</span> : null}
        </button>
      </PopoverTrigger>
      <FitPopoverContent
        align="end"
        sideOffset={FILTER_PANEL_OFFSET}
        className={FILTER_PANEL_CLASS}
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <FilterPeriodScreenHeader title="Ir para" {...jumpCalendarProps} />
        <FilterPeriodCalendar {...jumpCalendarProps} />
      </FitPopoverContent>
    </Popover>
  );
}

/** "Salvar imagem" / "Copiar imagem" no menu de Filtros — desligados por
 * enquanto (pedido explícito, 23/09/2026). */
const SHOW_SHOT_ACTIONS: boolean = false;

/**
 * Botão único que reúne Período + Cidade + Proprietário + "limpar todos" num
 * só painel — pedido explícito: no Dashboard, os 3 botões de filtro (que
 * antes ficavam numa linha própria acima do calendário) viraram só ESTE
 * botão, ao lado do título "Calendário de ocupação" (mesma ideia do botão
 * único "Hoje/Amanhã/7 dias/Todos" da visão Kanban). O estado
 * (periodRange/cityFilters/ownerFilters) continua vivendo no pai
 * (OperationWorkspace), porque também afeta os cards de limpeza acima —
 * este componente só desenha o painel e delega toda mudança pro pai.
 *
 * Layout escolhido pelo usuário entre 3 mockups (Opção C — "lista →
 * detalhe"): abre num resumo enxuto de 1 linha por filtro (com o valor
 * atual à direita); tocar numa linha entra no editor daquele filtro
 * específico, com "‹ Filtros" pra voltar. Pedido explícito: o editor de
 * "Período" é o MESMO calendário padrão (completo) que já era usado no
 * antigo botão "Período" sozinho — não uma versão reduzida.
 */
function CalendarFiltersButton({
  periodRange,
  onPeriodRangeChange,
  cityFilters,
  onCityFiltersChange,
  cityOptions,
  ownerFilters,
  onOwnerFiltersChange,
  ownerOptions,
  ownerSubtitles,
  providerFilters,
  onProviderFiltersChange,
  providerOptions,
  providerSubtitles,
  hasCustomFilters,
  onClearAll,
  screenshot,
  compactTrigger,
  demandMin,
  demandMax,
  propertyFilters,
  onPropertyFiltersChange,
  propertyOptions,
  hidePeriod,
  quadrantTrigger,
  bareTrigger,
  situationOptions,
  situation,
  onSituationChange,
  defaultPeriodLabel,
}: {
  /** Nome do período quando nenhum foi escolhido (aba Serviços: "Últimos 7 dias", sempre pré-selecionado). */
  defaultPeriodLabel?: string;
  periodRange: { start: string; end: string } | null;
  onPeriodRangeChange: (next: { start: string; end: string } | null) => void;
  cityFilters: string[];
  onCityFiltersChange: (next: string[]) => void;
  cityOptions: string[];
  ownerFilters: string[];
  onOwnerFiltersChange: (next: string[]) => void;
  ownerOptions: string[];
  /** Linha de apoio sob cada proprietário na lista (ex.: cidade dos imóveis dele). */
  ownerSubtitles?: Record<string, string>;
  /** Filtro de Prestador (pedido explícito, 23/09/2026) — mesmo padrão de
   * Proprietário, com "Sem prestador informado" entre as opções. */
  providerFilters: string[];
  onProviderFiltersChange: (next: string[]) => void;
  providerOptions: string[];
  providerSubtitles?: Record<string, string>;
  hasCustomFilters: boolean;
  onClearAll: () => void;
  /** Print da tela — vira duas linhas dentro deste menu quando informado. */
  screenshot?: ScreenshotTarget;
  /** Ícone quadrado (linha do título) em vez do botão com o texto "FILTROS". */
  compactTrigger?: boolean;
  /** Limite do calendário de "Período" (pedido explícito, 23/09/2026: só
   * deixar escolher datas que tenham demanda real de limpeza por trás).
   * Opcionais e de uso pontual — quando não informados (todos os outros
   * usos deste botão, fora a aba Limpeza) o calendário continua livre,
   * exatamente como sempre foi. */
  demandMin?: string | null;
  demandMax?: string | null;
  /** Filtro de Imóveis (aba Limpeza). Só aparece quando informado. */
  propertyFilters?: string[];
  onPropertyFiltersChange?: (next: string[]) => void;
  propertyOptions?: FilterMultiOption[];
  /** Calendário de ocupação (16/10/2026): o Período saiu do menu e virou o
   * ícone `CalendarPeriodButton` ao lado da busca. */
  hidePeriod?: boolean;
  /** Gatilho com quadrante de fundo (mesmo tom da busca e do ícone de período);
   * no celular vira só o ícone. */
  quadrantTrigger?: boolean;
  /** Só o ícone, sem caixinha: dentro da barra única de busca do calendário (mockup 31/10/2026). */
  bareTrigger?: boolean;
  /** Filtro de Situação (aba Serviços, 23/10/2026). No celular é a PRIMEIRA
   * linha deste menu; no computador o mesmo filtro mora num segmento ao lado
   * do "+", então a linha some (`lg:hidden`). */
  situationOptions?: SituationOption[];
  situation?: string | null;
  onSituationChange?: (next: string | null) => void;
}) {
  type Screen = "root" | "period" | "city" | "owner" | "provider" | "property" | "situation";
  const [screen, setScreen] = useRestorableState<Screen>("OperationWorkspace:CalendarFiltersButton:screen", "root", { perInstance: true });
  const [filtersOpen, setFiltersOpen] = useRestorableState("OperationWorkspace:CalendarFiltersButton:filtersOpen", false, { perInstance: true });
  const [draft, setDraft] = useState<DateRange | undefined>(
    periodRange ? { from: parseISODateLocal(periodRange.start), to: parseISODateLocal(periodRange.end) } : undefined,
  );
  // Resincroniza quando o valor muda por FORA deste popover (ex.: "limpar
  // todos os filtros" no rodapé, ou o botão de limpar de outro lugar).
  useEffect(() => {
    setDraft(
      periodRange ? { from: parseISODateLocal(periodRange.start), to: parseISODateLocal(periodRange.end) } : undefined,
    );
  }, [periodRange]);
  // MÊS DO CALENDÁRIO SEMPRE O DE HOJE AO ABRIR (pedido explícito,
  // 23/09/2026: "ao abrir o calendário de data, precisa-se abrir no mês do
  // dia vigente e não em meses diferentes desse"). Antes o mês inicial era
  // só um `defaultMonth` (valor lido 1x na montagem) — se a pessoa já tinha
  // navegado pra outro mês numa visita anterior, ou já havia um período
  // salvo num mês bem distante de hoje, a próxima abertura podia continuar
  // de onde parou em vez de voltar pro mês atual. Agora é controlado: o
  // estado reresta pro mês de hoje sempre que a tela "Período" é aberta
  // (`setScreen("period")`, abaixo), então navegar dentro do calendário
  // nunca "gruda" pra próxima vez que a pessoa entrar aqui.
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => parseISODateLocal(todayISOSaoPaulo()));

  const periodLabel = periodRange
    ? `${format(parseISODateLocal(periodRange.start), "dd/MM", { locale: ptBR })} – ${format(parseISODateLocal(periodRange.end), "dd/MM", { locale: ptBR })}`
    : (defaultPeriodLabel ?? "Todos");
  // Limite do calendário de "Período" (só quando `demandMin`/`demandMax`
  // vêm informados — hoje, só a aba Limpeza passa esses dois; ver o pedido
  // explícito acima, na declaração das props). Mesmo padrão já usado em
  // `DateEditor` mais abaixo neste arquivo, com `{ before, after }`.
  const demandMinDate = demandMin ? parseISODateLocal(demandMin) : undefined;
  const demandMaxDate = demandMax ? parseISODateLocal(demandMax) : undefined;
  const demandDisabled =
    demandMinDate && demandMaxDate
      ? [{ before: demandMinDate }, { after: demandMaxDate }]
      : demandMinDate
        ? { before: demandMinDate }
        : demandMaxDate
          ? { after: demandMaxDate }
          : undefined;
  const cityLabel =
    cityFilters.length === 0
      ? "Todas"
      : cityFilters.length === 1
        ? cityFilters[0]
        : `${cityFilters.length} selecionadas`;
  const ownerLabel =
    ownerFilters.length === 0
      ? "Todos"
      : ownerFilters.length === 1
        ? ownerFilters[0]
        : `${ownerFilters.length} selecionados`;
  const providerLabel =
    providerFilters.length === 0
      ? "Todos"
      : providerFilters.length === 1
        ? providerFilters[0]
        : `${providerFilters.length} selecionados`;
  const propertyCount = propertyFilters?.length ?? 0;
  const propertyLabel =
    propertyCount === 0
      ? "Todos"
      : propertyCount === 1
        ? (propertyOptions?.find((o) => o.value === propertyFilters?.[0])?.label ?? "1 selecionado")
        : `${propertyCount} selecionados`;

  /* O hook roda sempre (regra dos hooks); sem alvo, `shot` fica nulo e as
     duas linhas do print não são desenhadas. */
  const shotRef = useRef<HTMLElement | null>(null);
  const shotActions = useScreenshotActions({
    targetRef: screenshot?.targetRef ?? shotRef,
    fileName: screenshot?.fileName ?? "tela",
    receiptRows: screenshot?.receiptRows,
    receiptTitle: screenshot?.receiptTitle,
  });
  const shot = screenshot ? shotActions : null;

  // Mesmas props para os atalhos (cabeçalho, ao lado do título) e para o calendário da tela "Período".
  const periodCalendarProps = {
    defaultChip: defaultPeriodLabel
      ? {
          label: defaultPeriodLabel,
          active: !draft?.from && !periodRange,
          onSelect: () => {
            setDraft(undefined);
            onPeriodRangeChange(null);
          },
        }
      : undefined,
    value: draft,
    month: calendarMonth,
    onMonthChange: setCalendarMonth,
    today: parseISODateLocal(todayISOSaoPaulo()),
    min: demandMinDate,
    max: demandMaxDate,
    onChange: (nextRange: DateRange | undefined) => {
      setDraft(nextRange);
      // Só propaga quando o intervalo estiver completo (início E fim) — o primeiro clique sozinho ainda não é
      // um período válido.
      if (nextRange?.from && nextRange?.to) {
        onPeriodRangeChange({
          start: dateToISOLocal(nextRange.from),
          end: dateToISOLocal(nextRange.to),
        });
      }
    },
  };

  return (
    <Popover
      open={filtersOpen}
      onOpenChange={(open) => {
        if (open) {
          setFiltersOpen(true);
          return;
        }
        // CLICAR FORA VOLTA UMA JANELA (26/09/2026): numa subtela, volta ao
        // resumo dos filtros; só fecha quando já está no resumo.
        if (screen !== "root") {
          setScreen("root");
          return;
        }
        setFiltersOpen(false);
      }}
    >
      <PopoverTrigger asChild>
        {/* Pedido explícito: sem "quadrante" (fundo/borda) — igual ao
            tratamento da borracha de limpar filtros, só ícone + texto
            soltos, sem caixinha ao redor, e SEM fundo nem no hover. */}
        {bareTrigger ? (
          <button
            type="button"
            title={hasCustomFilters ? "Filtros · há filtro ativo" : "Filtros"}
            aria-label="Filtros"
            className="relative grid h-full place-items-center bg-transparent text-foreground/70 transition-colors hover:text-foreground data-[state=open]:text-foreground"
          >
            <Filter className="size-4" strokeWidth={1.8} />
            {hasCustomFilters && <span className="absolute right-3 top-2.5 size-[6px] rounded-full bg-accent" />}
          </button>
        ) : quadrantTrigger ? (
          <button
            type="button"
            title={hasCustomFilters ? "Filtros · há filtro ativo" : "Filtros"}
            aria-label="Filtros"
            className="relative inline-flex size-9 shrink-0 items-center justify-center gap-1.5 rounded-[0.3rem] border-0 bg-foreground/[0.07] text-xs font-medium leading-none text-foreground/70 transition-colors hover:text-foreground data-[state=open]:bg-foreground/[0.13] data-[state=open]:text-foreground sm:h-8 sm:w-auto sm:px-2.5"
          >
            <Filter className="size-3.5 opacity-60" />
            <span className="hidden sm:inline">FILTROS</span>
            {hasCustomFilters && <span className="absolute -right-0.5 top-0 size-[6px] rounded-full bg-accent" />}
          </button>
        ) : compactTrigger ? (
          /* AÇÕES AO LADO DAS ABAS (18/09/2026). No computador é um quadrado
             de 44px, só ícone, com a mesma altura e o mesmo raio da barra de
             abas. No celular o botão ocupa metade da largura, e aí cabe o
             rótulo: ícone sozinho num canto obriga a adivinhar; com espaço
             sobrando, não custa nada dizer o que é. O ponto rosa continua
             mostrando que a tela está filtrada sem precisar abrir o painel. */
          <button
            type="button"
            title={hasCustomFilters ? "Filtros e print · há filtro ativo" : "Filtros e print"}
            aria-label="Filtros e print"
            className={`${ACTION_SEGMENT} ${ACTION_BUTTON_TONE}`}
          >
            <Filter className={ACTION_ICON} />
            <span className="lg:hidden">Filtros</span>
            {hasCustomFilters && <span className="absolute right-2 top-2 size-[5px] rounded-full bg-accent" />}
          </button>
        ) : (
          <button
            type="button"
            className="relative h-8 shrink-0 inline-flex items-center gap-1.5 rounded-[0.3rem] border-0 bg-transparent px-1.5 text-xs font-medium leading-none text-foreground/70 hover:text-foreground transition-colors"
          >
            <Filter className="size-3.5 opacity-60" />
            FILTROS
            {hasCustomFilters ? FILTER_DOT : null}
          </button>
        )}
      </PopoverTrigger>
      <FitPopoverContent
        align="end"
        sideOffset={FILTER_PANEL_OFFSET}
        className={FILTER_PANEL_CLASS}
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        {/* TODAS as telas deste quadrante seguem o mockup aprovado
            (23/09/2026) e são montadas só com as peças de
            `filter-panel.tsx` — ver o comentário do topo daquele arquivo. */}
        {screen === "root" ? (
          <>
            <FilterRootHeader canClear={hasCustomFilters} onClear={onClearAll} />
            {situationOptions && onSituationChange && (
              <div className="lg:hidden">
                <FilterMenuRow
                  icon={Layers}
                  label="Situação"
                  value={situationOptions.find((o) => o.id === (situation ?? null))?.label ?? "Todas"}
                  active={situation != null}
                  onClick={() => setScreen("situation")}
                />
              </div>
            )}
            {!hidePeriod && (
              <FilterMenuRow
                icon={CalendarRange}
                label="Período"
                value={periodLabel}
                active={!!periodRange}
                onClick={() => {
                  setScreen("period");
                  // Volta pro mês de hoje toda vez que esta tela é aberta —
                  // ver o comentário de `calendarMonth` acima.
                  setCalendarMonth(parseISODateLocal(todayISOSaoPaulo()));
                }}
              />
            )}
            <FilterMenuRow
              icon={MapPin}
              label="Cidade"
              value={cityLabel}
              active={cityFilters.length > 0}
              onClick={() => setScreen("city")}
            />
            <FilterMenuRow
              icon={Users}
              label="Proprietário"
              value={ownerLabel}
              active={ownerFilters.length > 0}
              onClick={() => setScreen("owner")}
            />
            {propertyOptions && (
              <FilterMenuRow
                icon={PropertyFilterIcon}
                label="Imóveis"
                value={propertyLabel}
                active={(propertyFilters?.length ?? 0) > 0}
                onClick={() => setScreen("property")}
              />
            )}
            <FilterMenuRow
              icon={HardHat}
              label="Prestador"
              value={providerLabel}
              active={providerFilters.length > 0}
              onClick={() => setScreen("provider")}
              last
            />
            {/* "Salvar imagem" / "Copiar imagem" FORA do menu por enquanto
                (pedido explícito, 23/09/2026). A lógica continua pronta
                (`shot`); para voltar, ligar `SHOW_SHOT_ACTIONS`. */}
            {shot && SHOW_SHOT_ACTIONS && (
              /* O PRINT VIRA ITEM DE MENU (mockup aprovado, 09/09/2026). */
              <FilterSection>
                <FilterActionRow icon={Download} label="Salvar imagem" disabled={shot.busy} onClick={shot.handleSave} />
                <FilterActionRow
                  icon={Copy}
                  label="Copiar imagem"
                  disabled={shot.busy}
                  onClick={shot.handleCopy}
                  last
                />
              </FilterSection>
            )}
          </>
        ) : null}

        {screen === "situation" && situationOptions && onSituationChange ? (
          <>
            <FilterScreenHeader
              icon={Layers}
              title="Situação"
              onBack={() => setScreen("root")}
            />
            <div className="border-t border-[var(--panel-div)]">
              {situationOptions.map((o, i) => (
                <SituationOptionRow
                  key={o.id ?? "all"}
                  option={o}
                  selected={o.id === (situation ?? null)}
                  last={i === situationOptions.length - 1}
                  onClick={() => {
                    onSituationChange(o.id);
                    setScreen("root");
                  }}
                />
              ))}
            </div>
          </>
        ) : null}

        {screen === "period" ? (
          <>
            <FilterPeriodScreenHeader icon={CalendarRange} title="Período" onBack={() => setScreen("root")} {...periodCalendarProps} />
            <FilterPeriodCalendar {...periodCalendarProps} />
          </>
        ) : null}

        {screen === "city" ? (
          <>
            <FilterScreenHeader
              icon={MapPin}
              title="Cidade"
              onBack={() => setScreen("root")}
            />
            <FilterMultiSelect
              options={cityOptions.map((o) => ({ value: o, label: o }))}
              selected={cityFilters}
              onChange={onCityFiltersChange}
              searchPlaceholder="Buscar cidade..."
            />
          </>
        ) : null}

        {screen === "owner" ? (
          <>
            <FilterScreenHeader
              icon={Users}
              title="Proprietário"
              onBack={() => setScreen("root")}
            />
            <FilterMultiSelect
              options={ownerOptions.map((o) => ({
                value: o,
                label: o,
                sublabel: ownerSubtitles?.[o] ?? null,
              }))}
              selected={ownerFilters}
              onChange={onOwnerFiltersChange}
              searchPlaceholder="Buscar proprietário..."
            />
          </>
        ) : null}

        {screen === "provider" ? (
          <>
            <FilterScreenHeader
              icon={HardHat}
              title="Prestador"
              onBack={() => setScreen("root")}
            />
            <FilterMultiSelect
              options={providerOptions.map((o) => ({
                value: o,
                label: o,
                sublabel: providerSubtitles?.[o] ?? null,
                italic: o === NO_PROVIDER_LABEL,
              }))}
              selected={providerFilters}
              onChange={onProviderFiltersChange}
              searchPlaceholder="Buscar prestador..."
            />
          </>
        ) : null}

        {screen === "property" && propertyOptions && onPropertyFiltersChange ? (
          <>
            <FilterScreenHeader
              icon={PropertyFilterIcon}
              title="Imóveis"
              onBack={() => setScreen("root")}
            />
            <FilterMultiSelect
              options={propertyOptions}
              selected={propertyFilters ?? []}
              onChange={onPropertyFiltersChange}
              searchPlaceholder="Buscar imóvel..."
            />
          </>
        ) : null}
      </FitPopoverContent>
    </Popover>
  );
}

/**
 * Agenda macro: ocupação de todos os imóveis nos próximos dias.
 *
 * Os filtros de Período/Proprietário/Cidade não vivem mais aqui como
 * botões separados — viraram um botão único (`CalendarFiltersButton`, ao
 * lado do título) dentro do cabeçalho deste painel. O ESTADO continua
 * vivendo no OperationWorkspace (o pai), porque também precisa afetar os
 * cards "Limpezas Realizadas"/"Custo Total Limpeza" (que são irmãos deste
 * painel, na aba "Limpeza") — por isso os valores/opções e os callbacks de
 * mudança chegam tudo via props. `properties` já chega FILTRADA.
 */
/**
 * A FOTO DO IMÓVEL AO PASSAR O MOUSE (pedido explícito, 18/09/2026: "ao
 * colocar o mouse acima do quadrante que mostra o nome do título, do
 * proprietário, etc.. deve-se abrir um quadrado com a foto do imóvel pra
 * facilitar a vida do usuário.. isso também deve acontecer pelo celular ao
 * clicar em cima desse quadrante").
 *
 * É o MESMO `Popover` do resto do sistema, só com dois gatilhos: no
 * computador ele abre ao passar o mouse e fecha ao sair; no celular, onde não
 * existe "passar o mouse", abre no toque e fecha no toque seguinte (ou ao
 * tocar fora). Sem foto cadastrada o bloco continua sendo só texto — nada
 * abre, para não prometer o que não existe.
 */
function PropertyPhotoPeek({
  id,
  name,
  photo,
  children,
  activeId,
  onActiveChange,
}: {
  id: string;
  name: string;
  photo: string | null;
  children: React.ReactNode;
  /** Id da linha cuja prévia está aberta agora — vive no painel pai
   * (`OccupancyPanel`), não aqui, para garantir que só uma exista por vez
   * (ver comentário no `useState` do painel). */
  activeId: string | null;
  onActiveChange: (id: string | null) => void;
}) {
  const open = activeId === id;
  if (!photo) return <>{children}</>;
  return (
    <PopoverPrimitive.Root open={open} onOpenChange={(next) => onActiveChange(next ? id : null)}>
      <PopoverPrimitive.Trigger asChild>
        {/* <div role="button"> e NÃO <button> (correção P0, 01/11/2026): dentro do nome do imóvel mora o
            `PhoneActionButton` (outro botão) e `<button>` dentro de `<button>` é HTML inválido — causava erro de
            hidratação e engolia o toque no WebKit. Acessível por teclado: Enter/Espaço acionam, como um botão. */}
        <div
          role="button"
          tabIndex={0}
          aria-label={`Ver foto de ${name}`}
          onMouseEnter={() => onActiveChange(id)}
          onMouseLeave={() => onActiveChange(null)}
          onFocus={() => onActiveChange(id)}
          onBlur={() => onActiveChange(null)}
          onKeyDown={(e) => {
            // Só quando o foco está no próprio gatilho (Enter/Espaço no telefone de dentro não conta).
            if (e.target !== e.currentTarget) return;
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              e.currentTarget.click();
            }
          }}
          className="block w-full min-w-0 cursor-pointer text-left"
        >
          {children}
        </div>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        side="right"
        align="start"
        sideOffset={8}
        // Sem colisão: a prévia nunca reposiciona/rola o trilho do calendário ao abrir ou fechar
        // (o "flip" automático do Radix mexia no scroll do pai e o calendário "mudava de direção").
        avoidCollisions={false}
        // Não rouba o foco nem o toque: é só uma prévia, e no computador o
        // mouse precisa poder sair por cima dela sem "prender" o quadro.
        // Ao fechar, o foco também não volta ao gatilho (`focus()` rolaria o trilho).
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
        // `!animate-none`/`!duration-0` no fechamento: mesmo com um único id
        // ativo, o Radix ainda tocaria a animação de SAÍDA da prévia antiga
        // enquanto a nova já entra — por uma fração de segundo, duas ficam
        // visíveis ao mesmo tempo. Fechar sem animação elimina essa janela
        // de sobreposição por completo ("nunca, jamais" — pedido explícito).
        // Prévia instantânea: sem véu/desfoque global e sem animação.
        className="pointer-events-none z-[80] w-[232px] overflow-hidden rounded-[12px] border border-border/60 bg-popover p-1.5 text-popover-foreground shadow-2xl outline-none"
      >
        <img src={photo} alt={name} loading="lazy" className="h-[150px] w-full rounded-[9px] object-cover" />
        <p className="truncate px-1 pb-0.5 pt-1.5 text-[11.5px] font-semibold" title={name}>
          {name}
        </p>
      </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}

const MESES_PT = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
/** "16 e 18 de outubro" · "30 de outubro e 2 de novembro" · com ano quando muda (tooltip do calendário). */
function periodoExtenso(from: string, to: string): string {
  const p = (iso: string) => ({ y: Number(iso.slice(0, 4)), m: Number(iso.slice(5, 7)) - 1, d: Number(iso.slice(8, 10)) });
  const a = p(from);
  const b = p(to);
  if (from === to) return `${a.d} de ${MESES_PT[a.m]}`;
  if (a.y !== b.y) return `${a.d} de ${MESES_PT[a.m]} de ${a.y} e ${b.d} de ${MESES_PT[b.m]} de ${b.y}`;
  if (a.m !== b.m) return `${a.d} de ${MESES_PT[a.m]} e ${b.d} de ${MESES_PT[b.m]}`;
  return `${a.d} e ${b.d} de ${MESES_PT[a.m]}`;
}

type BarTip = { x: number; y: number; below: boolean; title: string; lines: Array<[string, string]> };
function createBarTipStore() {
  let value: BarTip | null = null;
  const subs = new Set<() => void>();
  return {
    get: () => value,
    set: (v: BarTip | null) => {
      if (v === value) return;
      value = v;
      subs.forEach((f) => f());
    },
    subscribe: (f: () => void) => {
      subs.add(f);
      return () => {
        subs.delete(f);
      };
    },
  };
}
/** O balão único das barras do calendário (o mesmo de antes), com estado próprio. */
function BarTipLayer({ store }: { store: ReturnType<typeof createBarTipStore> }) {
  const barTip = useSyncExternalStore(store.subscribe, store.get, () => null);
  if (!barTip || typeof document === "undefined") return null;
  return createPortal(
    <div
      role="tooltip"
      className="ds-overlay-compact pointer-events-none fixed z-[60] w-max max-w-[min(20rem,calc(100vw-32px))] px-3 py-2 text-xs leading-snug"
      style={{ left: barTip.x, top: barTip.y, transform: barTip.below ? "translateX(-50%)" : "translate(-50%, -100%)" }}
    >
      <div className="mb-1 text-[12.5px] font-bold">{barTip.title}</div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-2.5 gap-y-0.5">
        {barTip.lines.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="min-w-0 break-words font-medium">{v}</dd>
          </div>
        ))}
      </dl>
    </div>,
    document.body,
  );
}

/** Esqueleto leve do calendário (02/11/2026): a casca do Dashboard pinta no primeiro quadro e o calendário pesado
 * hidrata depois, sem tela vazia. Só divs estáticas — nada de cálculo. */
function OccupancySkeleton() {
  return (
    <div aria-busy="true" aria-label="Carregando o calendário" className="px-0 py-3">
      <div className="mb-3 flex gap-1 pl-[200px]">
        {Array.from({ length: 7 }, (_, i) => (
          <div key={i} className="h-7 w-7 shrink-0 rounded-[6px] bg-foreground/[0.05]" />
        ))}
      </div>
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="mb-1 flex items-center">
          <div className="w-[200px] shrink-0 pr-3">
            <div className="h-9 rounded-[6px] bg-foreground/[0.05]" />
          </div>
          <div className="h-6 flex-1 rounded-[4px] bg-foreground/[0.03]" />
        </div>
      ))}
    </div>
  );
}

/** Corpo do calendário sem imóveis (mockup "Seus imóveis aparecem aqui", 05/12/2026). */
function EmptyOccupancyBody() {
  return (
    <div className="grid justify-items-center gap-2.5 px-5 py-7 text-center lg:px-6 lg:py-10">
      <span className="grid size-10 place-items-center rounded-full bg-foreground/[0.05] text-muted-foreground">
        <CalendarDays className="size-5" />
      </span>
      <b className="max-w-full truncate text-[14px] font-bold">Seus imóveis aparecem aqui</b>
      <p className="max-w-[360px] text-[12.5px] leading-[1.55] text-muted-foreground">
        Reservas, bloqueios e imóveis livres aparecem aqui após a importação dos anúncios.
      </p>
    </div>
  );
}

/** Conta sem nenhum imóvel: só o quadro do calendário com a mensagem amigável. */
function EmptyOccupancyCard() {
  return (
    <section className="ds-3d overflow-hidden rounded-[14px] border-0 bg-card">
      <div className="flex items-center justify-between gap-3 border-b border-border/50 px-4 py-3.5">
        <b className="truncate font-display text-[14px] font-bold">Calendário de Ocupação</b>
        <span className="shrink-0 text-[12px] font-bold text-muted-foreground">Hoje</span>
      </div>
      <EmptyOccupancyBody />
    </section>
  );
}

function OccupancyPanel({
  loading,
  start,
  days,
  properties,
  stays,
  checkedInPropertyIds,
  periodRange,
  onPeriodRangeChange,
  cityFilters,
  onCityFiltersChange,
  cityOptions,
  ownerFilters,
  onOwnerFiltersChange,
  ownerOptions,
  ownerSubtitles,
  providerFilters,
  onProviderFiltersChange,
  providerOptions,
  providerSubtitles,
  hasCustomFilters,
  onClearAllFilters,
  leading,
}: {
  /** Peças à esquerda da busca (desktop): "Imóveis livres" e "Em estadia" (mockup 09/11/2026). */
  leading?: React.ReactNode;
  loading: boolean;
  start: string;
  days: number;
  properties: Array<{
    id: string;
    name: string;
    city: string | null;
    ownerName?: string | null;
    ownerPhone?: string | null;
    ownerPhoneCountry?: string | null;
    /** Foto de capa do imóvel — a prévia que abre no nome. */
    heroImageUrl?: string | null;
  }>;
  stays: Array<{
    reservationId?: string | null;
    amount?: number | null;
    currency?: string | null;
    propertyId: string;
    checkin: string;
    checkout: string | null;
    guest: string | null;
    checkinDone: boolean;
    checkoutDone: boolean;
  }>;
  checkedInPropertyIds: Set<string>;
  /** Pedido explícito: os filtros (Período/Cidade/Proprietário) que antes
   * ficavam numa linha própria acima deste card viraram um botão único
   * (`CalendarFiltersButton`) dentro do cabeçalho, ao lado do título — por
   * isso o estado/opções continuam vindo do pai (`OperationWorkspace`),
   * que é quem também usa esses mesmos filtros pros cards de limpeza. */
  periodRange: { start: string; end: string } | null;
  onPeriodRangeChange: (next: { start: string; end: string } | null) => void;
  cityFilters: string[];
  onCityFiltersChange: (next: string[]) => void;
  cityOptions: string[];
  ownerFilters: string[];
  onOwnerFiltersChange: (next: string[]) => void;
  ownerOptions: string[];
  ownerSubtitles?: Record<string, string>;
  /** Filtro de Prestador (pedido explícito, 23/09/2026) — também no
   * calendário de ocupação, por vínculo do imóvel (ver `calendarProperties`
   * no pai). */
  providerFilters: string[];
  onProviderFiltersChange: (next: string[]) => void;
  providerOptions: string[];
  providerSubtitles?: Record<string, string>;
  hasCustomFilters: boolean;
  onClearAllFilters: () => void;
}) {
  /**
   * Mobile: exatamente 5 dias inteiros no visor.
   * Desktop: o máximo de dias inteiros que couber na largura do quadrante,
   * sem nunca cortar a bolinha do último dia.
   */
  /* AS COLUNAS (pedido explícito, 18/09/2026, com print).

     · A coluna do IMÓVEL cresceu: o nome do imóvel vinha cortado cedo demais,
       e o pedido foi "aumente a coluna A até a linha demarcada".

     · Cada coluna de dia agora tem LARGURA MÁXIMA — "apenas uma bolinha
       simétrica". Antes só havia um mínimo (38px), então as colunas ESTICAVAM
       para preencher o quadro: com poucos dias no visor cada um virava uma
       faixa larguíssima com uma bolinha perdida no meio. Com um teto, a conta
       se inverte: em vez de engordar as colunas, o quadro passa a mostrar
       MAIS DIAS — que é exatamente o pedido ("se couberem mais dias dentro da
       visão respeitando a regra anti corte, é para colocar"). */
  const NAME_COL_BASE = 200;
  const MOBILE_DAYS = 5;
  const MIN_DAY_W = 38; // largura mínima por coluna no desktop
  /** Teto por coluna: a bolinha (28px) mais o respiro dos dois lados. */
  const MAX_DAY_W = 40;
  /**
   * FIXO (pedido explícito, 16/10/2026: "FIXO é para que não seja mais
   * possível RECOLHER ou EXPANDIR"): o calendário está sempre aberto, no
   * computador e no celular — sem estado, sem setinha.
   */
  /* MEDIÇÃO (correção 23/09/2026, com print: no computador o quadro nascia
     com 5 dias e um vão vazio à direita).
     O nó medido só existe DEPOIS que os dados chegam (antes disso o quadro é
     só um spinner). Com `useRef` + efeito em `[days]`, o efeito rodava
     enquanto o nó ainda era null, saía cedo e nunca mais voltava — o quadro
     ficava congelado nos valores iniciais (5 dias × 40px). Guardar o nó em
     ESTADO, por ref de callback, faz a medição rodar no exato momento em que
     ele entra na tela. */
  const [outerEl, setOuterEl] = useState<HTMLDivElement | null>(null);
  const outerRef = useCallback((node: HTMLDivElement | null) => setOuterEl(node), []);
  const scrollbarWRef = useRef<number | null>(null);
  const [dayW, setDayW] = useState(40);
  const [visibleDays, setVisibleDays] = useState(MOBILE_DAYS);
  // Largura da coluna do nome — normalmente NAME_COL_BASE, mas cresce pra
  // absorver a sobra do arredondamento (usable/count nem sempre é um número
  // inteiro exato). Sem isso, essa sobra virava um espaço vazio (ou uma
  // coluna de dia cortada pela metade) na margem direita do quadrante.
  const [nameColW, setNameColW] = useState(NAME_COL_BASE);
  /* Corrige bug real (25/09/2026, print: "nunca deve mostrar mais de 1 imagem
     ao mesmo tempo"): cada `PropertyPhotoPeek` tinha seu PRÓPRIO `useState`,
     então passar o mouse rápido de um imóvel para outro podia deixar dois
     abertos ao mesmo tempo (o de saída ainda desaparecendo, o de entrada já
     visível) — e no celular, um toque "fixava" um aberto sem nada fechá-lo
     ao tocar em outro. Com UM ÚNICO id ativo aqui no painel, abrir qualquer
     prévia fecha automaticamente qualquer outra pela própria definição do
     estado (só pode haver um `activePhotoPeekId` por vez). */
  const [activePhotoPeekId, setActivePhotoPeekId] = useState<string | null>(null);
  const dotSize = Math.max(18, Math.min(28, dayW - 6));
  /* BUSCA DO CALENDÁRIO (pedido explícito, 16/10/2026, mockup aprovado).
     `query` filtra ao digitar; `mobileSearch` só controla o campo no celular
     (a lupa troca o título pelo campo, com um X para fechar). */
  const [query, setQuery] = useState("");
  /* BLOQUEIO POR SELEÇÃO (17/10/2026): toque numa noite livre, depois em outra
     (mesmo imóvel) → barra "N noites · dd/mm a dd/mm" → janela "Bloquear
     datas". Só quem pode editar a operação vê/usa (mesma regra do botão
     "Bloquear datas"); o servidor revalida tudo, inclusive conflito com
     reserva ativa. */
  const { impersonation: blockImp } = useImpersonation();
  const blockOwnerId = blockImp?.userId ?? null;
  const listBlocksFn = useServerFn(listManualBlocks);
  const createBlockFn = useServerFn(createManualBlockFn);
  const removeBlockFn = useServerFn(removeManualBlockFn);
  const updateBlockFn = useServerFn(updateManualBlockFn);
  const syncBlockFn = useServerFn(syncBlockAvailabilityFn);
  const qcBlock = useQueryClient();
  const blockPermQ = useQuery({
    queryKey: ["manual-blocks", blockOwnerId],
    queryFn: () => listBlocksFn({ data: { ownerId: blockOwnerId } }),
    staleTime: 60_000,
  });
  const canBlock = !!blockPermQ.data?.canEdit;
  const [blockSel, setBlockSel] = useRestorableState<{ propertyId: string; anchor: string; end: string } | null>("occ:blockSel", null);
  const [blockOpen, setBlockOpen] = useRestorableState("occ:blockOpen", false);
  const [blockBusy, setBlockBusy] = useState(false);
  /** Bloqueio manual tocado (mockups 6 e 7): barra "Bloqueado" → janela "Liberar datas". */
  const [blockTap, setBlockTap] = useRestorableState<{ id: string; propertyId: string; from: string; to: string; note?: string | null } | null>("occ:blockTap", null);
  const [releaseOpen, setReleaseOpen] = useRestorableState("occ:releaseOpen", false);
  /** Liberar só um pedaço do bloqueio manual (calendário da janela "Liberar datas"); `id` amarra ao bloqueio tocado. */
  const [releaseSub, setReleaseSub] = useRestorableState<{ id: string; from: string; to: string } | null>("occ:releaseSub", null);
  const releaseRange = blockTap ? (releaseSub && releaseSub.id === blockTap.id ? releaseSub : { id: blockTap.id, from: blockTap.from, to: blockTap.to }) : null;
  /** ALTERAR o período/motivo do bloqueio tocado (03/11/2026): toque no período da barra "Bloqueado". */
  const [editOpen, setEditOpen] = useRestorableState("occ:editOpen", false);
  const [editSub, setEditSub] = useRestorableState<{ id: string; from: string; to: string } | null>("occ:editSub", null);
  const editRange = blockTap ? (editSub && editSub.id === blockTap.id ? editSub : { id: blockTap.id, from: blockTap.from, to: blockTap.to }) : null;
  /** Célula com foco do teclado (roving tabindex: só UMA noite entra na ordem do Tab). */
  const [kbCell, setKbCell] = useState<{ propertyId: string; day: string } | null>(null);
  /** Balão resumido ao passar o mouse na barra da reserva/bloqueio (31/10/2026). Um só, flutuante, para a grade ficar leve. */
  /* BALÃO FORA DO ESTADO DO QUADRO (02/11/2026, desempenho): cada passada do mouse
     numa barra fazia `setState` aqui e re-renderizava o calendário INTEIRO (todas as
     linhas × dias do visor) duas vezes — entrar e sair. Agora o balão vive num
     armazém próprio e só <BarTipLayer> redesenha. Mesmo balão, mesma posição. */
  const barTipStore = useMemo(() => createBarTipStore(), []);
  const setBarTip = barTipStore.set;
  // Filtro/busca que esconde o imóvel selecionado: a seleção some junto (nada de barra "fantasma").
  useEffect(() => {
    if (blockSel && !properties.some((x) => x.id === blockSel.propertyId)) {
      setBlockSel(null);
      setBlockOpen(false);
    }
    if (blockTap && !properties.some((x) => x.id === blockTap.propertyId)) {
      setBlockTap(null);
      setReleaseOpen(false);
      setEditOpen(false);
    }
  }, [blockSel, blockTap, properties]);
  useEffect(() => {
    if (!blockSel && !blockTap) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (blockSel && !blockOpen) setBlockSel(null);
      if (blockTap && !releaseOpen && !editOpen) setBlockTap(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [blockSel, blockOpen, blockTap, releaseOpen, editOpen]);
  const [mobileSearch, setMobileSearch] = useState(false);
  /** Primeiro dia que aparece no visor (muda ao rolar): a legenda só mostra o que existe nos dias VISÍVEIS. */
  const [firstVisIdx, setFirstVisIdx] = useState(0);
  /* O índice só alimenta a LEGENDA, mas cada mudança re-renderizava o quadro
     inteiro (todas as linhas × todos os dias) e refazia `presentStates`: ao
     arrastar o calendário isso acontecia a CADA coluna cruzada — principal
     suspeita do travamento no iPhone. Agora a atualização espera o dedo dar uma pausa (120 ms) e vai
     como transição (interrompível). A legenda continua mudando conforme o
     calendário rola; só deixa de competir com o arraste. A posição "à
     esquerda" (`leftDateRef`) segue sendo gravada na hora, sem render. */
  const firstVisTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /* VIRTUALIZAÇÃO DE COLUNAS (02/11/2026): o calendário completo (centenas de
     dias) gerava ~40 mil elementos e congelava o navegador. O trilho continua
     com a largura de TODOS os dias, mas só os dias perto do visor (com folga de
     CAL_OVERSCAN de cada lado) são desenhados; os dados já estão em memória,
     então a rolagem segue instantânea. */
  const [winStart, setWinStart] = useState(0);
  const winStartRef = useRef(0);
  const updateWindow = useCallback((i: number) => {
    const desired = Math.max(0, i - CAL_OVERSCAN);
    if (Math.abs(desired - winStartRef.current) > CAL_OVERSCAN / 3) {
      winStartRef.current = desired;
      setWinStart(desired);
    }
  }, []);
  const scheduleFirstVisIdx = useCallback((i: number) => {
    if (firstVisTimer.current) clearTimeout(firstVisTimer.current);
    firstVisTimer.current = setTimeout(() => {
      firstVisTimer.current = null;
      startTransition(() => setFirstVisIdx(i));
    }, 120);
  }, []);
  useEffect(
    () => () => {
      if (firstVisTimer.current) clearTimeout(firstVisTimer.current);
    },
    [],
  );
  // largura exata do "visor": nome + N colunas inteiras (sem sobra de coluna cortada)
  const viewportW = nameColW + visibleDays * dayW;

  useEffect(() => {
    const el = outerEl;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      if (!w) return;
      // A largura era medida no wrapper de FORA (`outerRef`), que não tem
      // scrollbar própria — mas quando há mais de 5 imóveis, o painel de
      // baixo (o mesmo elemento que rola os dias na horizontal) também rola
      // na vertical e ganha uma scrollbar real, que come uma fatia da
      // largura horizontal disponível. Sem descontar essa fatia aqui, o
      // cálculo achava que sobrava mais espaço do que realmente sobra depois
      // da scrollbar — cortando a última coluna de dia e, em alguns
      // navegadores, deixando a barra de dias "assentar" fora da posição 0,
      // empurrando o dia de hoje pra debaixo da coluna (fixa) dos nomes.
      // Medida uma vez só (o valor não muda em runtime) e sempre descontada,
      // mesmo quando a scrollbar não aparece — a sobra vai pra coluna do
      // nome, igual a qualquer outra sobra de arredondamento, então nunca
      // cria espaço em branco de verdade.
      if (scrollbarWRef.current === null) {
        scrollbarWRef.current = measureScrollbarWidth();
      }
      const usable = w - NAME_COL_BASE - scrollbarWRef.current;
      // 1024px pra bater exatamente com o breakpoint `lg:` do Tailwind — é o
      // MESMO breakpoint que este card usa pra virar `lg:col-span-4` (linha
      // do grid ~2320 abaixo). Antes usava 768px aqui, um valor DIFERENTE do
      // breakpoint real do layout: numa largura entre 768 e 1024 (tablet, ou
      // uma pré-visualização "mobile" mais larga), o grid de fora ainda tratava
      // a página como mobile (o card ocupa a largura toda, bem mais que
      // 768px), mas ESTE cálculo achava que já era desktop e tentava encaixar
      // o máximo de colunas de 38px que coubessem — muito mais que os 5 dias
      // pensados pra tela pequena, com cada coluna minúscula e a sobra de
      // arredondamento inchando a coluna do nome a ponto de invadir
      // visualmente o espaço dos primeiros dias.
      /* Quem decide se é "computador" é o QUADRO, não a janela. O limite era
         1024px porque o calendário ocupava a largura inteira do conteúdo e as
         duas medidas batiam. Depois que ele passou a ocupar 3 das 4 colunas
         (18/09/2026), a largura DELE caiu abaixo de 1024 em telas normais de
         computador e o quadro caía na regra do celular — 5 dias esticados,
         que foi justamente o que o cliente apontou. Agora o critério é o que
         importa de verdade: cabe a coluna do nome mais pelo menos 7 dias
         inteiros? Então é computador. */
      const isDesktop = usable >= 7 * MIN_DAY_W;
      /* Quantos dias CABEM com a coluna no teto de largura. Entre o mínimo e o
         máximo por coluna existe uma faixa de contagens possíveis; pegamos a
         menor contagem que já respeita o teto (colunas no tamanho máximo), sem
         nunca passar do que o mínimo permite — é ele que garante a regra
         anti-corte. */
      const cabem = Math.max(1, Math.min(Math.ceil(usable / MAX_DAY_W), Math.floor(usable / MIN_DAY_W)));
      const count = isDesktop ? Math.max(1, Math.min(days, cabem)) : MOBILE_DAYS;

      if (!isDesktop) {
        /* CELULAR — ANTI-CORTE (regressão apontada em 18/09/2026, com print:
           o 4º dia aparecia cortado na margem direita).
           A causa: a coluna do nome estava FIXA em NAME_COL_BASE (200px), o
           que numa tela de ~360px deixa menos de 150px para 5 colunas de dia
           — abaixo do mínimo de 38px cada. O cálculo então produzia
           5 × 38 = 190px de dias dentro de 150px de espaço: corte garantido.
           No celular quem cede é a COLUNA DO NOME (ela tem reticências e
           aguenta), nunca a última coluna de dia. Os 5 dias inteiros sempre
           cabem exatamente na largura real da tela. */
        const MOBILE_NAME_MIN = 96;
        const total = w - (scrollbarWRef.current ?? 0);
        const dayWMobile = Math.max(22, Math.min(MAX_DAY_W, Math.floor((total - MOBILE_NAME_MIN) / MOBILE_DAYS)));
        setVisibleDays(MOBILE_DAYS);
        setDayW(dayWMobile);
        setNameColW(Math.max(MOBILE_NAME_MIN, total - dayWMobile * MOBILE_DAYS));
        return;
      }

      // Regra original: nome fixo (+ sobra) + N colunas INTEIRAS preenchendo
      // 100% da largura disponível — nunca deixar sobra vazia (barra cinza)
      // nem cortar coluna alguma na margem direita. A sobra do
      // arredondamento (usable não dividido perfeitamente por `count`) vai
      // pra coluna do NOME em vez de ficar de fora — é ela que cresce,
      // nunca uma coluna de dia cortada.
      const baseDayW = Math.min(MAX_DAY_W, Math.max(MIN_DAY_W, Math.floor(usable / count)));
      const leftover = Math.max(0, usable - baseDayW * count);
      setVisibleDays(count);
      setDayW(baseDayW);
      setNameColW(NAME_COL_BASE + leftover);
    };

    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
    // `outerEl` nas deps: o nó só nasce quando o quadro está aberto E os
    // dados já chegaram. Assim que ele aparece, a medição roda na hora — sem
    // depender de um resize ou de recolher/reabrir o calendário.
  }, [days, outerEl]);

  const todayISO = todayISOSaoPaulo();

  const dayList = useMemo(() => {
    const out: string[] = [];
    const [y, m, d] = start.split("-").map(Number);
    for (let i = 0; i < days; i++) {
      const dt = new Date(Date.UTC(y, (m ?? 1) - 1, d));
      dt.setUTCDate(dt.getUTCDate() + i);
      out.push(dt.toISOString().slice(0, 10));
    }
    return out;
  }, [start, days]);

  // Proprietário/Cidade já vêm filtrados do pai — aqui só ordena pra
  // exibição (proprietário → nome → cidade), igual antes.
  const visibleProperties = useMemo(() => {
    const cmp = (a: string, b: string) => a.localeCompare(b, "pt-BR", { sensitivity: "base" });
    return properties
      .slice()
      .sort(
        (a, b) =>
          cmp(a.ownerName ?? "zzz", b.ownerName ?? "zzz") ||
          cmp(a.name, b.name) ||
          cmp(a.city ?? "zzz", b.city ?? "zzz"),
      );
  }, [properties]);

  // Mostra no máximo 5 imóveis SEM cortar nenhuma linha ao meio — mesma
  // lógica de "N itens inteiros" já usada nas listas do Kanban
  // (useWholeCardsMaxHeight): mede a altura real de cada linha e trava o
  // quadro exatamente no fim da 5ª, sobrando scroll pro resto.

  const byProperty = useMemo(() => {
    const map = new Map<
      string,
      Array<{
        reservationId: string | null;
        amount: number | null;
        currency: string | null;
        checkin: string;
        checkout: string | null;
        guest: string | null;
        checkinDone: boolean;
        checkoutDone: boolean;
        channel: string | null;
      }>
    >();
    for (const s of stays) {
      if ((s as { blocked?: boolean }).blocked) continue;
      const arr = map.get(s.propertyId) ?? [];
      arr.push({
        channel: (s as { channel?: string | null }).channel ?? null,
        reservationId: s.reservationId ?? null,
        amount: s.amount ?? null,
        currency: s.currency ?? null,
        checkin: s.checkin,
        checkout: s.checkout,
        guest: s.guest,
        checkinDone: s.checkinDone,
        checkoutDone: s.checkoutDone,
      });
      map.set(s.propertyId, arr);
    }
    return map;
  }, [stays]);
  // Bloqueios manuais do ConciergeIA: pintam só as metades livres do dia.
  const blocksByProperty = useMemo(() => {
    const map = new Map<string, Array<{ id?: string | null; from: string; to: string; twin?: boolean; origin?: string; note?: string | null }>>();
    for (const s of stays) {
      if (!(s as { blocked?: boolean }).blocked) continue;
      const arr = map.get(s.propertyId) ?? [];
      arr.push({ id: (s as { blockId?: string | null }).blockId ?? null, from: s.checkin, to: s.checkout ?? s.checkin, twin: !!(s as { twinBlock?: boolean }).twinBlock, origin: (s as { twinOriginId?: string }).twinOriginId, note: (s as { note?: string | null }).note ?? null });
      map.set(s.propertyId, arr);
    }
    return map;
  }, [stays]);

  /* CLIQUE NA RESERVA + NOME E VALOR NA BARRA (pedido explícito, 15–16/10/2026,
     mockups "Cal-Desktop"/"Cal-Mobile" aprovados): a barra mostra o nome do
     hóspede e o VALOR FINAL DE PAGAMENTO da reserva (o repasse ao anfitrião,
     `amount` = "Payout Amount" da Channex; bruto = amount + comissão) —
     e tocar nela abre o histórico da reserva numa janela central. */
  const [journeyReservationId, setJourneyReservationId] = useRestorableState<string | null>("occ:journey", null);
  /* COMEÇA EM HOJE: o quadro agora tem o período todo (passado e futuro), mas
     abre com o dia de hoje logo depois da coluna do nome; o usuário rola para
     os lados para ver o resto. Roda uma vez por intervalo/largura de coluna. */
  const scrolledKeyRef = useRef<string | null>(null);
  /** Data (ISO) da coluna mais à esquerda no momento — o calendário é MANTIDO nela quando o
   *  intervalo muda (ex.: depois de salvar/liberar um bloqueio o servidor devolve outro `start`/`days`,
   *  o que antes recolocava a rolagem em "hoje" ou deslocava as datas; pedido explícito, 17/10/2026). */
  const leftDateRef = useRef<string | null>(null);
  const prevStartRef = useRef<string | null>(null);
  /** Rola o calendário até o dia vigente. `smooth` = botão "Hoje"; sem ele = posicionamento inicial. */
  function scrollToToday(smooth = true) {
    const scroller = outerEl?.firstElementChild as HTMLElement | null | undefined;
    if (!scroller) return;
    const idx = dayList.indexOf(todayISO);
    const left = Math.max(0, idx * dayW);
    if (smooth) scroller.scrollTo({ left, behavior: "smooth" });
    else scroller.scrollLeft = left;
  }
  useLayoutEffect(() => {
    const scroller = outerEl?.firstElementChild as HTMLElement | null | undefined;
    if (!scroller) return;
    const key = `${dayW}`;
    if (scrolledKeyRef.current === null || scrolledKeyRef.current !== key) {
      // 1ª abertura (ou mudou a largura da coluna): abre em hoje. Só dá a abertura por feita quando o dia de
      // hoje existe no intervalo E o trilho já tem largura final (scrollWidth > clientWidth) — no celular este
      // efeito rodava antes do cálculo do trilho e a tela ficava no marco zero do passado.
      const idx = dayList.indexOf(todayISO);
      if (idx < 0) return;
      let cancelled = false;
      let tries = 0;
      let timer = 0;
      let raf = 0;
      const apply = () => {
        if (cancelled) return;
        if (scroller.scrollWidth <= scroller.clientWidth && tries++ < 40) {
          raf = requestAnimationFrame(apply);
          return;
        }
        const left = Math.max(0, idx * dayW);
        scroller.scrollLeft = left;
        scrolledKeyRef.current = key;
        prevStartRef.current = start;
        leftDateRef.current = dayList[Math.max(0, Math.round(scroller.scrollLeft / dayW))] ?? null;
        // Confirmação: o navegador pode ajustar a largura do trilho logo depois do 1º posicionamento.
        raf = requestAnimationFrame(() => {
          timer = window.setTimeout(() => {
            if (cancelled) return;
            if (Math.abs(scroller.scrollLeft - left) > 1) scroller.scrollLeft = left;
            leftDateRef.current = dayList[Math.max(0, Math.round(scroller.scrollLeft / dayW))] ?? null;
          }, 50);
        });
      };
      apply();
      return () => {
        cancelled = true;
        cancelAnimationFrame(raf);
        window.clearTimeout(timer);
      };
    }
    if (prevStartRef.current !== start) {
      // O intervalo mudou: volta EXATAMENTE para a mesma data que estava à esquerda.
      prevStartRef.current = start;
      const keep = leftDateRef.current;
      const idx = keep ? dayList.indexOf(keep) : -1;
      if (idx >= 0) scroller.scrollLeft = idx * dayW;
    }
  }, [outerEl, start, days, dayW, dayList, todayISO]);
  const dayIndex = useMemo(() => new Map(dayList.map((d, i) => [d, i])), [dayList]);
  const blockRange = blockSel
    ? blockSel.anchor <= blockSel.end
      ? { from: blockSel.anchor, to: blockAddDays(blockSel.end, 1) }
      : { from: blockSel.end, to: blockAddDays(blockSel.anchor, 1) }
    : null;
  /** CLIQUE-E-ARRASTA (reescrito em 17/10/2026, pedido explícito: "mais fácil, no desktop e no celular").
   *  · Mouse/caneta: apertar numa noite livre e mover mais de 4px já começa a selecionar; soltar abre a
   *    janela "Bloquear datas". Um clique parado continua sendo clique (toque na 1ª e na última noite).
   *  · Celular (correção P0, 01/11/2026): o dedo NUNCA começa um arrasto de seleção — o toque só rola a tela
   *    nativamente (a página e o calendário). Para bloquear datas no celular: toque na 1ª e na última noite
   *    (`blockClick`).
   *  · A noite sob o dedo/mouse é lida na altura da LINHA do imóvel, então o ponteiro pode "tremer" para
   *    cima/baixo sem perder a seleção — só o movimento horizontal conta.
   *  · Chegando perto da borda do calendário ele rola sozinho para o lado.
   *  · Se o caminho esbarra numa reserva ativa, a seleção PARA na última noite livre e avisa uma vez
   *    (antes: congelava e ignorava o resto do arrasto). */
  const dragSuppressClickRef = useRef(false);
  const dragActiveRef = useRef(false);
  /** Linhas do "anúncio gêmeo" têm id composto (`<imóvel>__twin__<anúncio>`): o servidor e a lista de
   *  bloqueios falam do IMÓVEL real. Bug real (17/10/2026): bloquear no anúncio 2 dava "Dados do bloqueio
   *  incompletos (campo: propertyId)" porque esse id composto não é um código de imóvel. */
  const baseId = (id: string) => id.split("__twin__")[0]!;
  /** Seleção pronta (2+ noites): QUALQUER clique/toque fora da barra e da janela desmarca tudo na hora
   *  (pedido explícito, 17/10/2026). O clique só desmarca — não começa outra seleção. */
  const justClearedRef = useRef(false);
  useEffect(() => {
    if (!blockSel || blockSel.anchor === blockSel.end || blockOpen) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest("[data-block-ui]")) return;
      setBlockSel(null);
      justClearedRef.current = true;
      window.setTimeout(() => {
        justClearedRef.current = false;
      }, 350);
    };
    /* FASE NORMAL (bubbling), sem captura (correção P0, 01/11/2026): em captura este ouvinte rodava ANTES de
       qualquer botão da tela e, no Safari/iOS, brigava com o primeiro toque — cards, abas e navegação não
       abriam. Agora o clique/toque nos botões dispara primeiro e só depois vem a verificação de desmarcação. */
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [blockSel, blockOpen]);
  /* DESTRAVAMENTO DO MOBILE (correção P0, 01/11/2026): o ouvinte GLOBAL de `touchmove` no `document` saiu — no
     Safari/iOS ele impedia a página inteira de rolar e os toques de abrirem os cards. O bloqueio de rolagem
     agora só existe LOCALMENTE, no calendário, e só enquanto um arrasto de mouse/caneta está ativo (ver
     `begin`/`cleanup` em `blockPointerDown`). */
  /** Reservas que ocupam noites desta linha: as dela + as do anúncio irmão (espelhadas como bloqueio automático).
   *  Reserva confirmada NUNCA pode ser bloqueada, alterada ou liberada por cima (03/11/2026). */
  function reservationStays(propertyId: string) {
    const twinNights = (blocksByProperty.get(propertyId) ?? []).filter((b) => b.twin).map((b) => ({ checkin: b.from, checkout: b.to }));
    return twinNights.length ? [...(byProperty.get(propertyId) ?? []), ...twinNights] : (byProperty.get(propertyId) ?? []);
  }
  /** Noites ocupadas para o seletor de datas: reservas (inclusive as do gêmeo) + os OUTROS bloqueios manuais do imóvel. */
  function occupiedFor(propertyId: string, exceptBlockId?: string) {
    return [
      ...reservationStays(propertyId),
      ...(blockPermQ.data?.blocks ?? [])
        .filter((b) => b.propertyId === baseId(propertyId) && b.id !== exceptBlockId)
        .map((b) => ({ checkin: b.from, checkout: b.to })),
    ];
  }
  /** Noite bloqueada pela reserva ativa no anúncio gêmeo (automático da sincronização: não se libera à mão). */
  function twinBlockAt(propertyId: string, day: string) {
    return (blocksByProperty.get(propertyId) ?? []).find((b) => b.twin && b.from <= day && day < b.to) ?? null;
  }
  /** Bloqueio manual que cobre a noite: vem da lista de bloqueios OU, se ela ainda não carregou/está velha, da própria
   *  barra do calendário (`property_reservations` com source 'manual' e status 'blocked'). */
  function manualBlockAt(propertyId: string, day: string): { id: string; from: string; to: string; note?: string | null } | null {
    const real = baseId(propertyId);
    const listed = (blockPermQ.data?.blocks ?? []).find((b) => b.propertyId === real && b.from <= day && day < b.to);
    if (listed) return listed;
    const bar = (blocksByProperty.get(propertyId) ?? []).find((b) => !b.twin && b.from <= day && day < b.to);
    if (!bar) return null;
    const match = (blockPermQ.data?.blocks ?? []).find((b) => b.propertyId === real && b.from === bar.from && b.to === bar.to);
    const id = bar.id ?? match?.id ?? null;
    return id ? { id, from: bar.from, to: bar.to, note: bar.note ?? null } : null;
  }
  function blockPointerDown(propertyId: string, day: string, ev: React.PointerEvent) {
    if (!canBlock || ev.button !== 0 || !ev.isPrimary) return;
    if (twinBlockAt(propertyId, day)) return;
    if (justClearedRef.current) return;
    if (day < todayISO) return;
    if (manualBlockAt(propertyId, day)) return;
    const stays = reservationStays(propertyId);
    if (firstBlockConflict(stays, day, blockAddDays(day, 1))) return;
    // Toque no celular: nenhum timer, nenhum ouvinte — a rolagem nativa da tela segue livre.
    if (ev.pointerType === "touch") return;
    const cellEl = (ev.currentTarget as HTMLElement | null) ?? null;
    if (!cellEl) return;
    const rowRect = cellEl.getBoundingClientRect();
    const rowY = rowRect.top + rowRect.height / 2;
    // Quem rola de lado (o calendário) e a coluna fixa do nome (não conta como área de dias).
    let scroller: HTMLElement | null = cellEl.parentElement;
    while (scroller && !(scroller.scrollWidth > scroller.clientWidth + 1 && /(auto|scroll)/.test(getComputedStyle(scroller).overflowX))) {
      scroller = scroller.parentElement;
    }
    const startX = ev.clientX;
    const startY = ev.clientY;
    let px = startX;
    let active = false;
    let last = day;
    let warned = false;
    let raf = 0;
    /** Trava de rolagem LOCAL: só no container do calendário e só durante o arrasto ativo. */
    const lockScroll = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
    };
    const prevSnap = scroller?.style.scrollSnapType ?? "";

    // A noite sob o ponteiro sai da GEOMETRIA da faixa do imóvel (as barras são irmãs das noites, não filhas).
    const laneEl = cellEl.parentElement;
    const dayUnder = (): string | null => {
      if (!laneEl) return null;
      // A coluna fixa do nome cobre o começo da faixa: não conta como área de dias.
      const minX = (scroller?.getBoundingClientRect().left ?? 0) + nameColW;
      if (px < minX) return null;
      const r = laneEl.getBoundingClientRect();
      return dayList[Math.floor((px - r.left) / dayW)] ?? null;
    };
    const update = () => {
      if (!active) return;
      const d = dayUnder();
      if (!d || d === last) return;
      const dir = d >= day ? 1 : -1;
      let cur = day;
      while (cur !== d) {
        const nxt = blockAddDays(cur, dir);
        const lo = dir > 0 ? day : nxt;
        const hi = dir > 0 ? nxt : day;
        const hit = nxt < todayISO ? null : firstBlockConflict(stays, lo, blockAddDays(hi, 1));
        if (nxt < todayISO || hit) {
          if (!warned) {
            warned = true;
            toast.error("Não é possível bloquear", { description: hit ? conflictMessage(hit, lo) : "Escolha uma data a partir de hoje." });
          }
          break;
        }
        cur = nxt;
      }
      if (cur === last) return;
      last = cur;
      setBlockTap(null);
      setBlockSel({ propertyId, anchor: day, end: cur });
    };
    const begin = () => {
      if (active) return;
      active = true;
      dragActiveRef.current = true;
      if (scroller) scroller.style.scrollSnapType = "none";
      scroller?.addEventListener("touchmove", lockScroll, { passive: false });
      document.body.style.userSelect = "none";
      setBlockTap(null);
      setBlockOpen(false);
      setBlockSel({ propertyId, anchor: day, end: day });
      tick();
    };
    // Laço do arrasto: mantém a seleção atualizada enquanto ativo. (A rolagem automática de borda era só
    // para o DEDO e saiu junto com o arrasto por toque; com o mouse o calendário fica parado — 31/10/2026.)
    const tick = () => {
      if (!active) return;
      raf = requestAnimationFrame(tick);
    };
    const onMove = (e: PointerEvent) => {
      if (!e.isPrimary) return;
      // Mouse sem botão apertado = o "soltar" se perdeu (fora da janela, menu, etc.): ENCERRA o arrasto.
      // Sem isso o calendário seguia o mouse sozinho, só de passar por cima (pedido explícito, 17/10/2026).
      if (e.buttons === 0) {
        cleanup(active);
        return;
      }
      px = e.clientX;
      if (!active) {
        const dx = Math.abs(e.clientX - startX);
        const dy = Math.abs(e.clientY - startY);
        if (dx > 4 || dy > 4) begin();
        return;
      }
      update();
    };
    const cleanup = (finish: boolean) => {
      cancelAnimationFrame(raf);
      scroller?.removeEventListener("touchmove", lockScroll);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("blur", onCancel);
      const wasActive = active;
      active = false;
      dragActiveRef.current = false;
      document.body.style.userSelect = "";
      if (scroller) scroller.style.scrollSnapType = prevSnap;
      if (wasActive) {
        dragSuppressClickRef.current = true;
        window.setTimeout(() => {
          dragSuppressClickRef.current = false;
        }, 300);
        // Soltou o arrasto: a seleção fica e aparece a barra inferior. A janela "Bloquear datas" só abre
        // quando a pessoa clica em "Bloquear" na barra (pedido explícito, 17/10/2026).
        void finish;
      }
    };
    const onUp = () => cleanup(true);
    const onCancel = () => cleanup(false);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("blur", onCancel);
  }
  /** Dia sob o ponteiro numa faixa de imóvel (`lane`): as barras contínuas não têm uma célula por dia. */
  function dayAtX(lane: Element | null, clientX: number): string | null {
    if (!lane) return null;
    const i = Math.floor((clientX - lane.getBoundingClientRect().left) / dayW);
    return dayList[Math.min(dayList.length - 1, Math.max(0, i))] ?? null;
  }
  function blockClick(propertyId: string, day: string, target: HTMLElement | null) {
    if (!canBlock) return;
    const twinHit = twinBlockAt(propertyId, day);
    if (twinHit) {
      const originName = properties.find((x) => x.id === twinHit.origin)?.name;
      toast.info(`Esta data está ocupada por uma reserva no anúncio gêmeo${originName ? ` ${originName}` : ""}`, {
        description: "O bloqueio é gerido automaticamente pela sincronização e não pode ser liberado aqui.",
      });
      return;
    }
    if (dragSuppressClickRef.current || justClearedRef.current) return;
    // Clique numa reserva abre o histórico dela — não mexe na seleção.
    if (target?.closest('[role="button"]') && target !== target.closest("[data-bc]")) return;
    // Tocar numa noite JÁ bloqueada à mão (mockup 6): abre a barra "Bloqueado" com "Liberar datas".
    const tapped = manualBlockAt(propertyId, day);
    if (tapped) {
      setBlockSel(null);
      setBlockOpen(false);
      setBlockTap({ ...tapped, propertyId });
      return;
    }
    if (blockTap) setBlockTap(null);
    if (day < todayISO) {
      toast.error("Não é possível bloquear", { description: "Escolha uma data a partir de hoje." });
      return;
    }
    const stays = reservationStays(propertyId);
    const next = blockSel && blockSel.propertyId === propertyId && blockSel.anchor === blockSel.end ? blockSel : null;
    const a = next ? next.anchor : day;
    const lo = a <= day ? a : day;
    const hi = a <= day ? day : a;
    const hit = firstBlockConflict(stays, lo, blockAddDays(hi, 1));
    if (hit) {
      toast.error("Não é possível bloquear", { description: conflictMessage(hit, lo) });
      return;
    }
    if (!next) {
      setBlockSel({ propertyId, anchor: day, end: day });
    } else if (day === a) {
      setBlockSel(null); // tocar de novo na mesma noite desmarca
    } else {
      setBlockSel({ propertyId, anchor: a, end: day });
    }
  }
  /** Depois de gravar/liberar: fecha (ou reabre) as datas em TODOS os anúncios do imóvel — o principal e o
   *  gêmeo, nos dois sentidos — pela Channex. Roda fora do pedido de gravar para a tela nunca ficar presa. */
  async function syncListings(realPropertyId: string, release: boolean, updated = false) {
    const tid = toast.loading(updated ? "Atualizando as datas nos anúncios…" : release ? "Reabrindo as datas nos anúncios…" : "Fechando as datas nos anúncios…");
    // O aviso tem prazo (06/12/2026): a Channex pode levar dezenas de segundos ou travar em conexão lenta, e um toast
    // de "carregando" nunca pode ficar preso na tela. Passados 12 s, o aviso fecha com a informação de que o bloqueio
    // já está salvo e o envio aos canais segue em segundo plano; a chamada continua e a resposta tardia é ignorada.
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      toast.info("Bloqueio salvo no sistema. A sincronização com os canais continua em segundo plano.", { id: tid });
    }, SYNC_TOAST_TIMEOUT_MS);
    const finish = (show: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      show();
    };
    try {
      const call = () => syncBlockFn({ data: { ownerId: blockOwnerId, propertyId: realPropertyId } });
      // Uma nova tentativa silenciosa antes de avisar: oscilações curtas de conexão não viram alerta.
      let r = await call().catch(() => null);
      if (!r || (r.connected && !r.ok)) {
        await new Promise((res) => setTimeout(res, 2500));
        r = await call();
      }
      const res = r;
      finish(() => {
        if (res.connected && !res.ok) {
          toast.warning(
            updated
              ? "Bloqueio alterado aqui, mas não consegui atualizar as datas nos anúncios. Tente de novo em alguns minutos."
              : release
                ? "Datas liberadas aqui, mas não consegui reabri-las nos anúncios. Tente de novo em alguns minutos."
                : "Bloqueio salvo aqui, mas não consegui fechar as datas nos anúncios. Tente de novo em alguns minutos.",
            { id: tid },
          );
        } else if (res.connected) {
          toast.success(updated ? "Bloqueio atualizado em todos os anúncios." : release ? "Datas liberadas em todos os anúncios." : "Datas bloqueadas em todos os anúncios.", { id: tid });
        } else {
          toast.success(updated ? "Bloqueio alterado." : release ? "Datas liberadas." : "Bloqueio salvo.", { id: tid });
        }
      });
    } catch (e) {
      console.error("[manual-block] envio aos anúncios falhou", e);
      finish(() =>
        toast.warning(
          updated
            ? "Bloqueio alterado aqui, mas não consegui atualizar as datas nos anúncios. Tente de novo em alguns minutos."
            : release
              ? "Datas liberadas aqui, mas não consegui reabri-las nos anúncios. Tente de novo em alguns minutos."
              : "Bloqueio salvo aqui, mas não consegui fechar as datas nos anúncios. Tente de novo em alguns minutos.",
          { id: tid },
        ),
      );
    } finally {
      clearTimeout(timer);
    }
  }
  async function releaseBlock(whole = false) {
    const range = whole && blockTap ? { from: blockTap.from, to: blockTap.to } : releaseRange;
    if (!blockTap || !range) return;
    setBlockBusy(true);
    try {
      const realId = baseId(blockTap.propertyId);
      const tapped = blockTap;
      const sub = { from: range.from, to: range.to };
      // Liberar só um pedaço: o que sobra do bloqueio original volta como 1 ou 2 bloqueios (0 = liberou tudo).
      const remainders = releaseRemainders({ from: tapped.from, to: tapped.to }, sub.from, sub.to);
      const label = tapped.note?.trim() && tapped.note.trim() !== "Bloqueio manual" ? `Bloqueado: ${tapped.note.trim()}` : "Bloqueado";
      // Tira a barra da tela NA HORA (as demais telas abertas atualizam pelo canal ao vivo).
      qcBlock.setQueriesData({ queryKey: ["dash-occupancy"] }, (old: unknown) => {
        const o = old as { stays?: Array<{ propertyId: string; checkin: string; checkout: string | null; blocked?: boolean }> } | undefined;
        if (!o || !Array.isArray(o.stays)) return old;
        return {
          ...o,
          stays: [
            ...o.stays.filter(
              (st) => !(st.blocked && st.propertyId === realId && st.checkin === tapped.from && (st.checkout ?? st.checkin) === tapped.to),
            ),
            ...remainders.map((r) => ({ propertyId: realId, checkin: r.from, checkout: r.to, guest: label, checkinDone: false, checkoutDone: false, blocked: true })),
          ],
        };
      });
      // E tira o bloqueio da lista de bloqueios manuais NA MESMA HORA: `manualBlockAt` lê esta lista primeiro e,
      // com ela velha (staleTime de 60 s), tocar na data recém-liberada reabria a barra "Liberar datas" (06/12/2026).
      // O que sobra entra com id provisório e troca pelo id real assim que o servidor criar cada pedaço.
      const pendingIds = remainders.map((_, i) => `pending:${tapped.id}:${i}`);
      qcBlock.setQueriesData({ queryKey: ["manual-blocks"] }, (old: unknown) => {
        const o = old as { blocks?: Array<{ id: string }> } | undefined;
        if (!o || !Array.isArray(o.blocks)) return old;
        return {
          ...o,
          blocks: [
            ...o.blocks.filter((b) => b.id !== tapped.id),
            ...remainders.map((r, i) => ({ id: pendingIds[i], propertyId: realId, from: r.from, to: r.to, note: tapped.note ?? null })),
          ],
        };
      });
      await removeBlockFn({ data: { ownerId: blockOwnerId, propertyId: realId, id: tapped.id } });
      if (remainders.length) {
        try {
          for (const [i, r] of remainders.entries()) {
            const created = await createBlockFn({ data: { ownerId: blockOwnerId, propertyId: realId, from: r.from, to: r.to, note: tapped.note ?? null } });
            const realBlockId = (created as { id?: string } | null)?.id;
            if (realBlockId) {
              qcBlock.setQueriesData({ queryKey: ["manual-blocks"] }, (old: unknown) => {
                const o = old as { blocks?: Array<{ id: string }> } | undefined;
                if (!o || !Array.isArray(o.blocks)) return old;
                return { ...o, blocks: o.blocks.map((b) => (b.id === pendingIds[i] ? { ...b, id: realBlockId } : b)) };
              });
            }
          }
        } catch (partialErr) {
          // Não deixa o bloqueio original "sumir" se a recriação do que sobrou falhar: devolve ele inteiro.
          await createBlockFn({ data: { ownerId: blockOwnerId, propertyId: realId, from: tapped.from, to: tapped.to, note: tapped.note ?? null } }).catch(() => {});
          throw partialErr;
        }
      }
      setReleaseOpen(false);
      setEditOpen(false);
      setEditSub(null);
      setBlockTap(null);
      setReleaseSub(null);
      // Liberou no ConciergeIA (a tela já mudou na hora e a fila ARI já foi gravada pelo servidor): o envio aos
      // anúncios sai PRIMEIRO; a recarga pesada do calendário só depois, para não atrasar nem derrubar o envio na
      // rede do celular (06/12/2026, mesma ordem do `saveBlock`).
      void syncListings(realId, true).finally(() => {
        qcBlock.invalidateQueries({ queryKey: ["dash-occupancy"] }).catch(() => {});
        qcBlock.invalidateQueries({ queryKey: ["manual-blocks"] }).catch(() => {});
      });
    } catch (e) {
      qcBlock.invalidateQueries({ queryKey: ["dash-occupancy"] }).catch(() => {});
      qcBlock.invalidateQueries({ queryKey: ["manual-blocks"] }).catch(() => {});
      toast.error("Não foi possível liberar", { description: e instanceof Error && e.message ? e.message : "Tente novamente." });
    } finally {
      setBlockBusy(false);
    }
  }
  /** Shift + ←/→: estende a seleção já iniciada (mesmo imóvel), com a mesma checagem de conflito do toque. */
  function kbExtend(propertyId: string, day: string, key: string) {
    if (!blockSel || blockSel.propertyId !== propertyId) return false;
    const i = dayList.indexOf(day) + (key === "ArrowRight" ? 1 : -1);
    const nd = dayList[i];
    if (!nd || nd < todayISO) return true;
    const lo = blockSel.anchor <= nd ? blockSel.anchor : nd;
    const hi = blockSel.anchor <= nd ? nd : blockSel.anchor;
    const hit = firstBlockConflict(reservationStays(propertyId), lo, blockAddDays(hi, 1));
    if (hit) {
      toast.error("Não é possível bloquear", { description: conflictMessage(hit, lo) });
      return true;
    }
    setBlockSel({ propertyId, anchor: blockSel.anchor, end: nd });
    kbMove(propertyId, day, key);
    return true;
  }
  function kbMove(propertyId: string, day: string, key: string) {
    const rowIdx = properties.findIndex((x) => x.id === propertyId);
    const dIdx = dayList.indexOf(day);
    let r = rowIdx;
    let c = dIdx;
    if (key === "ArrowLeft") c -= 1;
    else if (key === "ArrowRight") c += 1;
    else if (key === "ArrowUp") r -= 1;
    else if (key === "ArrowDown") r += 1;
    const np = properties[r];
    const nd = dayList[c];
    if (!np || !nd) return;
    const el = document.querySelector<HTMLElement>(`[data-bc="${np.id}|${nd}"]`);
    el?.focus();
    el?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  /** ALTERAR período e/ou motivo do bloqueio manual tocado (03/11/2026). O servidor revalida conflito com reserva
   *  (banco + Channex) e só mexe em bloqueio manual; a tela troca a barra NA HORA em todas as linhas (principal e gêmeos)
   *  e depois o envio aos anúncios fecha as noites novas e reabre as que saíram. */
  async function updateBlock(note: string | null) {
    if (!blockTap || !editRange) return;
    const tapped = blockTap;
    const range = { from: editRange.from, to: editRange.to };
    const noteOf = (v: string | null | undefined) => (v?.trim() && v.trim() !== "Bloqueio manual" ? v.trim() : "");
    if (range.from === tapped.from && range.to === tapped.to && (note?.trim() ?? "") === noteOf(tapped.note)) {
      setEditOpen(false);
      setEditSub(null);
      setBlockTap(null);
      return;
    }
    setBlockBusy(true);
    try {
      const realId = baseId(tapped.propertyId);
      const label = note?.trim() ? `Bloqueado: ${note.trim()}` : "Bloqueado";
      await updateBlockFn({ data: { ownerId: blockOwnerId, propertyId: realId, id: tapped.id, from: range.from, to: range.to, note } });
      qcBlock.setQueriesData({ queryKey: ["dash-occupancy"] }, (old: unknown) => {
        const o = old as { stays?: Array<{ propertyId: string; checkin: string; checkout: string | null; blocked?: boolean }> } | undefined;
        if (!o || !Array.isArray(o.stays)) return old;
        return {
          ...o,
          stays: [
            ...o.stays.filter((st) => !(st.blocked && st.propertyId === realId && st.checkin === tapped.from && (st.checkout ?? st.checkin) === tapped.to)),
            { propertyId: realId, checkin: range.from, checkout: range.to, guest: label, checkinDone: false, checkoutDone: false, blocked: true, note: note?.trim() || null },
          ],
        };
      });
      qcBlock.setQueriesData({ queryKey: ["manual-blocks"] }, (old: unknown) => {
        const o = old as { blocks?: Array<{ id: string }> } | undefined;
        if (!o || !Array.isArray(o.blocks)) return old;
        return { ...o, blocks: o.blocks.map((b) => (b.id === tapped.id ? { ...b, from: range.from, to: range.to, note: note?.trim() || null } : b)) };
      });
      setEditOpen(false);
      setEditSub(null);
      setBlockTap(null);
      void syncListings(realId, false, true).finally(() => {
        qcBlock.invalidateQueries({ queryKey: ["dash-occupancy"] }).catch(() => {});
        qcBlock.invalidateQueries({ queryKey: ["manual-blocks"] }).catch(() => {});
      });
    } catch (e) {
      console.error("[manual-block] erro ao alterar o bloqueio", e);
      qcBlock.invalidateQueries({ queryKey: ["dash-occupancy"] }).catch(() => {});
      qcBlock.invalidateQueries({ queryKey: ["manual-blocks"] }).catch(() => {});
      toast.error("Não foi possível alterar o bloqueio", { description: (e instanceof Error ? e.message : "").replace(/^Não é possível bloquear — /, "") || "Tente novamente." });
    } finally {
      setBlockBusy(false);
    }
  }
  async function saveBlock(note: string | null) {
    if (!blockSel || !blockRange) return;
    setBlockBusy(true);
    try {
      const realId = baseId(blockSel.propertyId);
      const range = { ...blockRange };
      const label = note?.trim() ? `Bloqueado: ${note.trim()}` : "Bloqueado";
      const created = await createBlockFn({
        data: { ownerId: blockOwnerId, propertyId: realId, from: range.from, to: range.to, note },
      });
      // Mostra o bloqueio NA HORA (mesma ideia do "Liberar datas"); o servidor confirma depois.
      qcBlock.setQueriesData({ queryKey: ["dash-occupancy"] }, (old: unknown) => {
        const o = old as { stays?: unknown[] } | undefined;
        if (!o || !Array.isArray(o.stays)) return old;
        return {
          ...o,
          stays: [
            ...o.stays,
            { propertyId: realId, checkin: range.from, checkout: range.to, guest: label, checkinDone: false, checkoutDone: false, blocked: true, note: note?.trim() || null },
          ],
        };
      });
      const newId = (created as { id?: string } | null)?.id;
      if (newId) {
        qcBlock.setQueriesData({ queryKey: ["manual-blocks"] }, (old: unknown) => {
          const o = old as { blocks?: unknown[] } | undefined;
          if (!o || !Array.isArray(o.blocks)) return old;
          return { ...o, blocks: [...o.blocks, { id: newId, propertyId: realId, from: range.from, to: range.to, note: note ?? null }] };
        });
      }
      setBlockOpen(false);
      setBlockSel(null);
      // Fechar nos anúncios primeiro (não disputa com a recarga pesada do calendário);
      // a recarga em segundo plano só confirma o que já está na tela.
      void syncListings(realId, false).finally(() => {
        qcBlock.invalidateQueries({ queryKey: ["dash-occupancy"] }).catch(() => {});
        qcBlock.invalidateQueries({ queryKey: ["manual-blocks"] }).catch(() => {});
      });
    } catch (e) {
      console.error("[manual-block] erro ao bloquear", e);
      toast.error("Não é possível bloquear", { description: (e instanceof Error ? e.message : "").replace(/^Não é possível bloquear — /, "") || "Tente novamente." });
    } finally {
      setBlockBusy(false);
    }
  }
  const brl = (amount: number | null, currency: string | null) =>
    amount == null || !(amount > 0)
      ? null
      : new Intl.NumberFormat("pt-BR", { style: "currency", currency: currency || "BRL" }).format(amount);
  /** A reserva que "mora" na metade do dia: manhã = quem sai, tarde = quem entra (ou quem atravessa o dia). */
  function stayAt(propertyId: string, day: string, half: 0 | 1) {
    const list = byProperty.get(propertyId) ?? [];
    const through = list.find((s) => s.checkin < day && (s.checkout ?? s.checkin) > day);
    return (half === 0 ? list.find((s) => s.checkout === day) : list.find((s) => s.checkin === day)) ?? through;
  }
  /**
   * O texto da barra: um por reserva, com a LARGURA INTEIRA da barra (31/10/2026). A barra visual vai do meio do dia
   * de check-in ao meio do dia de checkout = `noites × dayW`; antes a conta tirava 1 dia inteiro (uma reserva de 2
   * noites ganhava 1 dia de espaço e a de 1 noite sumia). Agora a etiqueta nasce na célula do check-in, deslocada
   * meio dia (`left`), e cobre toda a extensão visível (recortada quando começa/termina fora da tela).
   */
  function barLabels(propertyId: string) {
    const out = new Map<number, { left: number; width: number; name: string; value: string | null; stay: (typeof stays)[number] }>();
    const first = dayList[0]!;
    const last = dayList[dayList.length - 1]!;
    for (const st of byProperty.get(propertyId) ?? []) {
      const end = st.checkout ?? st.checkin;
      if (end <= st.checkin) continue; // sem noites
      const ci = dayIndex.get(st.checkin);
      const co = dayIndex.get(end);
      if (st.checkin > last || end < first) continue; // fora da tela
      const startsBefore = st.checkin < first;
      const endsAfter = end > last;
      const { cell, left, width } = barLabelGeometry({ checkinIndex: ci, checkoutIndex: co, startsBefore, endsAfter, dayCount: dayList.length, dayW });
      if (width < 8) continue;
      // 1 noite SEM valor: continua com o 1º nome dentro da barra (`singleLabels`), sem etiqueta duplicada.
      if (!brl(st.amount, st.currency) && width <= dayW + 1) continue;
      out.set(cell, {
        left,
        width,
        name: st.guest?.trim() || "Reserva",
        value: brl(st.amount, st.currency),
        stay: st as unknown as (typeof stays)[number],
      });
    }
    return out;
  }
  /** Reserva de 1 noite: o nome (1º nome, com reticências) mora DENTRO da barra de 1 dia — nome inteiro e valor aparecem no clique. */
  function singleLabels(propertyId: string) {
    const out = new Map<number, { name: string; stay: (typeof stays)[number] }>();
    for (const st of byProperty.get(propertyId) ?? []) {
      if (!st.checkout || st.checkout === st.checkin) continue;
      const i = dayIndex.get(st.checkin);
      if (i === undefined || dayIndex.get(st.checkout) !== i + 1) continue;
      if (brl(st.amount, st.currency)) continue; // 1 noite COM valor: a etiqueta da barra mostra nome/valor
      out.set(i, { name: (st.guest?.trim() || "Reserva").split(/\s+/)[0] ?? "Reserva", stay: st as unknown as (typeof stays)[number] });
    }
    return out;
  }

  /** Bloqueio manual: a palavra "Manualmente" na barra cinza (16/10/2026), mesma regra de posição do nome da reserva. */
  function blockLabels(propertyId: string) {
    const out = new Map<number, { width: number; twin: boolean }>();
    for (const b of blocksByProperty.get(propertyId) ?? []) {
      const from = b.from < dayList[0]! ? 0 : (dayIndex.get(b.from) ?? -1) + 1;
      const to = b.to > dayList[dayList.length - 1]! ? dayList.length : (dayIndex.get(b.to) ?? 0);
      if (from < 0 || to - from < 1) continue;
      out.set(from, { width: (to - from) * dayW, twin: !!b.twin });
    }
    return out;
  }

  /** Conteúdo do balão de uma metade de dia ocupada: reserva (hóspede, imóvel, datas, valor, canal) ou bloqueio. */
  function tipFor(propertyId: string, propertyName: string, day: string, half: 0 | 1, part: string): { title: string; lines: Array<[string, string]> } | null {
    const WD = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
    const dow = (iso: string) => WD[new Date(`${iso}T12:00:00`).getDay()] ?? "";
    const nights = (a: string, b: string) => Math.max(0, Math.round((Date.parse(`${b}T12:00:00`) - Date.parse(`${a}T12:00:00`)) / 86_400_000));
    const plural = (n: number) => `${n} ${n === 1 ? "noite" : "noites"}`;
    const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
    if (part === "blocked") {
      const bl = (blocksByProperty.get(propertyId) ?? []).find((x) => (half === 0 ? x.from < day && x.to >= day : x.from <= day && x.to > day));
      if (!bl) return null;
      const lines: Array<[string, string]> = [
        ["Período", `De ${dm(bl.from)} a ${dm(bl.to)} · ${plural(nights(bl.from, bl.to))}`],
        ["Tipo", bl.twin ? "Anúncio gêmeo" : "Bloqueio manual"],
      ];
      const note = bl.note?.trim();
      if (note) lines.push(["Observação", note.replace(/^Bloqueado:\s*/i, "")]);
      return { title: bl.twin ? "Bloqueado" : "Bloqueado manualmente", lines };
    }
    const st = stayAt(propertyId, day, half);
    if (!st) return null;
    const co = st.checkout ?? st.checkin;
    return {
      title: st.guest?.trim() || "Reserva",
      lines: [
        ["Imóvel", propertyName],
        ["Estadia", `${fmtDateBR(st.checkin)} (${dow(st.checkin)}) → ${fmtDateBR(co)} (${dow(co)}) · ${plural(nights(st.checkin, co))}`],
        ["Valor total", brl(st.amount, st.currency) ?? "—"],
        ["Canal", st.channel?.trim() || "—"],
      ],
    };
  }

  /* ── BUSCA (16/10/2026) ──────────────────────────────────────────────────
     · Mês digitado ("novembro", "nov 2026"): SÓ rola o calendário até ele —
       nada é escondido.
     · Texto (hóspede, imóvel, proprietário, cidade, valor, data): some a
       linha de quem não tem nenhuma reserva que bata; nas linhas que ficam,
       as outras reservas esmaecem e a encontrada ganha fundo/brilho. Rola
       até o primeiro resultado.
     · Campo vazio: tudo de volta, com hoje na primeira coluna. */
  const norm = (t: string | null | undefined) =>
    (t ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\u00a0/g, " ")
      .toLowerCase()
      .trim();
  const MONTHS_PT = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const q = norm(query);
  const monthQuery = useMemo(() => {
    const m = q.match(/^([a-z]{3,})(?:\s+(\d{4}))?$/);
    if (!m) return null;
    const mi = MONTHS_PT.findIndex((n) => norm(n).startsWith(m[1]!));
    return mi < 0 ? null : { month: mi + 1, year: m[2] ?? null };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);
  const textTokens = useMemo(() => (q && !monthQuery ? q.split(/\s+/).filter(Boolean) : []), [q, monthQuery]);
  const searching = textTokens.length > 0;
  const propHay = (p: { name: string; city: string | null; ownerName?: string | null }) =>
    norm(`${p.name} ${p.ownerName ?? ""} ${p.city ?? ""}`);
  const stayHay = (st: { guest: string | null; amount?: number | null; currency?: string | null; checkin: string; checkout: string | null }) =>
    norm(
      `${st.guest ?? ""} ${brl(st.amount ?? null, st.currency ?? null) ?? ""} ${st.amount ?? ""} ${fmtDateBR(st.checkin)} ${st.checkout ? fmtDateBR(st.checkout) : ""}`,
    );
  /** "none" sem busca · "prop" o imóvel bate (tudo normal) · "hit" reserva encontrada · "dim" esmaece. */
  const matchState = (
    p: { name: string; city: string | null; ownerName?: string | null },
    st: { guest: string | null; amount?: number | null; currency?: string | null; checkin: string; checkout: string | null },
  ): "none" | "prop" | "hit" | "dim" => {
    if (!searching) return "none";
    const ph = propHay(p);
    if (textTokens.every((t) => ph.includes(t))) return "prop";
    const hay = `${ph} ${stayHay(st)}`;
    return textTokens.every((t) => hay.includes(t)) ? "hit" : "dim";
  };
  const shownProperties = useMemo(() => {
    if (!searching) return visibleProperties;
    return visibleProperties.filter((p) => (byProperty.get(p.id) ?? []).some((st) => matchState(p, st) !== "dim"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleProperties, byProperty, textTokens]);
  const searchStats = useMemo(() => {
    let res = 0;
    for (const p of shownProperties)
      for (const st of byProperty.get(p.id) ?? []) if (matchState(p, st) === "hit") res++;
    return { res, rows: shownProperties.length };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownProperties, byProperty, textTokens]);
  /* BUSCA (08/11/2026, pedido explícito): sem botão "Cancelar". Limpar é pelo X dentro do campo; tocar no fundo
     desfocado ou Esc fecha o painel. Período e Filtros só se escondem enquanto houver texto digitado. */
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  /* RESULTADOS ABERTOS x FILTRO ATIVO (correção 31/10/2026): o painel flutuante e o fundo desfocado dependem de
     `resultsOpen`, NÃO de haver texto na busca. Tocar num resultado fecha o painel mas mantém o texto (o calendário
     segue filtrado); o X do campo ou o fundo limpam. */
  const [resultsOpen, setResultsOpen] = useRestorableState("OperationWorkspace:OccupancyPanel:resultsOpen", false, { perInstance: true });
  /* Fundo desfocado só monta com texto digitado e painel aberto — foco sem texto nunca trava a tela. */
  const searchOpen = resultsOpen && query.trim().length > 0;
  useEffect(() => {
    if (!searchOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setResultsOpen(false);
        searchInputRef.current?.blur();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [searchOpen]);
  const closeSearch = (clear = true) => {
    setResultsOpen(false);
    if (clear) setQuery("");
    searchInputRef.current?.blur();
  };
  const searchResults = useMemo(() => {
    if (!searching) return [] as Array<{
      key: string;
      propertyName: string;
      ownerName: string | null;
      ownerPhone: string | null;
      ownerPhoneCountry: string | null;
      guest: string | null;
      checkin: string | null;
      checkout: string | null;
    }>;
    const out: Array<{
      key: string;
      propertyName: string;
      ownerName: string | null;
      ownerPhone: string | null;
      ownerPhoneCountry: string | null;
      guest: string | null;
      checkin: string | null;
      checkout: string | null;
    }> = [];
    for (const p of shownProperties) {
      const base = {
        propertyName: p.name,
        ownerName: p.ownerName ?? null,
        ownerPhone: p.ownerPhone ?? null,
        ownerPhoneCountry: p.ownerPhoneCountry ?? null,
      };
      const hits = (byProperty.get(p.id) ?? []).filter((st) => matchState(p, st) === "hit");
      if (hits.length === 0) {
        out.push({ key: p.id, ...base, guest: null, checkin: null, checkout: null });
      } else {
        for (const st of hits)
          out.push({ key: `${p.id}:${st.checkin}`, ...base, guest: st.guest, checkin: st.checkin, checkout: st.checkout });
      }
      if (out.length >= 50) break;
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownProperties, byProperty, textTokens]);
  const list = useWholeCardsMaxHeight(`${shownProperties.length}:${loading}:${dayW}`, 8);

  // ROLAGEM EM UM EIXO SÓ (pedido explícito, 17/10/2026: "o calendário não
  // pode ficar deslizando na diagonal — ou desce/sobe, ou vai para os lados").
  // O trackpad/mouse manda deltaX e deltaY juntos; aqui decidimos o eixo
  // dominante do gesto e aplicamos SÓ ele. O eixo fica travado enquanto o
  // gesto durar (reinicia após 160ms sem rodar), pra não "trocar de eixo" no
  // meio da inércia. Só no computador (wheel); sem Ctrl (zoom) e sem mexer
  // em nada além do scrollLeft/scrollTop deste quadro. Se o quadro já está
  // no fim (vertical), o resto da rolagem segue para a página.
  useEffect(() => {
    const scroller = outerEl?.firstElementChild as HTMLElement | null | undefined;
    if (!scroller) return;
    let axis: "x" | "y" | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.defaultPrevented) return;
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? scroller.clientHeight : 1;
      const dx = e.deltaX * unit;
      const dy = e.deltaY * unit;
      if (!dx && !dy) return;
      if (!axis) axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      clearTimeout(timer);
      timer = setTimeout(() => {
        axis = null;
      }, 160);
      /* ROLAGEM NATURAL (31/10/2026): a intenção vertical NUNCA é cancelada — a página e o quadro rolam com o
         comportamento nativo do navegador. Só o gesto horizontal (eixo "x") é tratado aqui, e apenas se o quadro
         realmente transborda na horizontal. */
      if (axis === "x") {
        if (scroller.scrollWidth <= scroller.clientWidth) return;
        e.preventDefault();
        scroller.scrollLeft += dx;
      }
    };
    scroller.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      clearTimeout(timer);
      scroller.removeEventListener("wheel", onWheel);
    };
  }, [outerEl]);

  // Para onde rolar (índice do dia): mês digitado → 1º dia do mês; texto → 1º
  // resultado (o próximo a partir de hoje; senão o mais antigo).
  const searchTargetRef = useRef<number | null>(null);
  {
    let idx: number | null = null;
    if (monthQuery) {
      const i = dayList.findIndex(
        (d) => Number(d.slice(5, 7)) === monthQuery.month && (!monthQuery.year || d.slice(0, 4) === monthQuery.year),
      );
      idx = i >= 0 ? i : null;
    } else if (searching) {
      const hits: Array<{ checkin: string; checkout: string | null }> = [];
      for (const p of shownProperties)
        for (const st of byProperty.get(p.id) ?? []) if (matchState(p, st) === "hit") hits.push(st);
      hits.sort((x, y) => x.checkin.localeCompare(y.checkin));
      const first = hits.find((h) => (h.checkout ?? h.checkin) >= todayISO) ?? hits[0];
      if (first) {
        const i = dayList.findIndex((d) => d >= first.checkin);
        idx = i >= 0 ? Math.max(0, i - 3) : null;
      }
    }
    searchTargetRef.current = idx;
  }
  /* DIGITAR NA BUSCA NÃO MEXE NO CALENDÁRIO (pedido explícito, 10/11/2026): antes o quadro rolava
     sozinho até a 1ª reserva encontrada (ou até o mês digitado) e, ao limpar, voltava para hoje — a data
     mudava sem o usuário ter rolado. Agora só ele rola: pelo "Hoje", pelo "Período" ou tocando num
     resultado da lista (que usa `jump`). `searchTargetRef` fica só como referência do último alvo. */

  // "Ir para" (ícone de Período): só ROLA até o dia escolhido — sem filtro.
  const [jump, setJump] = useState<{ date: string; n: number } | null>(null);
  useEffect(() => {
    if (!jump) return;
    const scroller = outerEl?.firstElementChild as HTMLElement | null | undefined;
    if (!scroller || dayList.length === 0) return;
    let idx = dayList.indexOf(jump.date);
    if (idx < 0) idx = jump.date < dayList[0]! ? 0 : dayList.length - 1;
    scroller.scrollTo({ left: idx * dayW, behavior: "smooth" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jump]);

  const vs = Math.min(winStart, Math.max(0, dayList.length - 1));
  const ve = Math.min(dayList.length, vs + visibleDays + CAL_OVERSCAN * 2 + 2);
  const winDays = useMemo(() => dayList.slice(vs, ve), [dayList, vs, ve]);
  /** Meses do cabeçalho: um rótulo por mês, centrado na parte VISÍVEL dele. */
  const monthGroups = useMemo(() => {
    const g: Array<{ key: string; month: number; year: string; n: number; start: number; firstDay: string }> = [];
    winDays.forEach((d, j) => {
      const key = d.slice(0, 7);
      const last = g[g.length - 1];
      if (last && last.key === key) last.n++;
      else g.push({ key, month: Number(d.slice(5, 7)), year: d.slice(0, 4), n: 1, start: vs + j, firstDay: d });
    });
    return g;
  }, [winDays, vs]);

  // STATUS OFICIAIS (31/10/2026): só Check-in (verde esmeralda), Checkout (laranja), Ocupado, Bloqueado e Livre.
  // Sem subdivisões "pendente"/"atrasado": cada status usa SEMPRE a sua cor final.

  /**
   * Cada dia é dividido em duas metades (manhã = saída, tarde = entrada), que é a
   * ordem natural do dia. PRÉ-CALCULADO por imóvel (02/11/2026, desempenho): antes
   * cada render refazia, para cada imóvel e TODOS os dias, buscas lineares nas
   * reservas — a regra está em `computePropertyCells` (o teste compara com a antiga).
   */
  const rowCells = useMemo(() => {
    type RowStay = NonNullable<ReturnType<typeof byProperty.get>>[number];
    const map = new Map<string, PropertyCells<RowStay> & { occ: boolean[]; segs: BarSegment<RowStay>[] }>();
    for (const p of visibleProperties) {
      const c = computePropertyCells(byProperty.get(p.id) ?? [], blocksByProperty.get(p.id) ?? [], dayList, {
        todayISO,
        checkedInToday: checkedInPropertyIds.has(p.id),
      });
      map.set(p.id, { ...c, occ: c.halves.map((h) => h !== "free"), segs: computeBarSegments(c) });
    }
    return map;
  }, [visibleProperties, byProperty, blocksByProperty, dayList, todayISO, checkedInPropertyIds]);
  /** Etiquetas das barras (nome/valor, 1 noite, "Manualmente") — uma vez por mudança de dados/largura. */
  const rowLabels = useMemo(() => {
    const map = new Map<string, { bars: ReturnType<typeof barLabels>; singles: ReturnType<typeof singleLabels>; blocks: ReturnType<typeof blockLabels> }>();
    for (const p of visibleProperties) map.set(p.id, { bars: barLabels(p.id), singles: singleLabels(p.id), blocks: blockLabels(p.id) });
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleProperties, byProperty, blocksByProperty, dayList, dayIndex, dayW]);

  const clsOf = (s: CellPart) =>
    s === "blocked"
      ? "bg-muted-foreground/50"
      : s === "in"
        ? "bg-emerald-500"
        : s === "out"
          ? "bg-orange-600"
          : s === "busy"
            ? "bg-primary/35"
            : "bg-transparent";

  // Legenda: só entram os estados que realmente aparecem no recorte atual do
  // calendário (imóveis + dias filtrados) — pedido explícito pra não poluir
  // a legenda com status que não têm nenhuma ocorrência na tela.
  const LEGEND_ITEMS: Array<{ state: CellPart; label: string }> = [
    { state: "in", label: "Check-in" },
    { state: "out", label: "Checkout" },
    { state: "busy", label: "Ocupado" },
    { state: "blocked", label: "Bloqueado" },
    { state: "free", label: "Livre" },
  ];

  const presentStates = useMemo(() => {
    const set = new Set<CellPart>();
    /* LEGENDA SÓ DO QUE EXISTE (pedido explícito, 16/10/2026): olha apenas as
       linhas mostradas (a busca pode ocultar imóveis) e os dias que estão no
       visor agora — "Checkout Atrasado" só aparece se houver um checkout
       atrasado nesses dias. Muda conforme o calendário rola. */
    const windowDays = dayList.slice(firstVisIdx, firstVisIdx + visibleDays + 1);
    for (const p of shownProperties) {
      for (const d of windowDays) {
        const h = rowCells.get(p.id)?.halves;
        const i = dayIndex.get(d);
        if (!h || i === undefined) continue;
        set.add(h[i * 2]!);
        set.add(h[i * 2 + 1]!);
      }
    }
    return set;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownProperties, dayList, firstVisIdx, visibleDays, rowCells, dayIndex]);

  return (
    <section className="ds-3d relative rounded-[14px] border-0 bg-card">
      {/* Pedido explícito: o botão único de filtros (Período/Cidade/
            Proprietário/limpar) fica AO LADO do título, entre o texto e a
            setinha de expandir/recolher — por isso o cabeçalho deixou de
            ser um único <button> cobrindo a linha toda e virou uma
            <div> com dois botões independentes (título+ícone / filtros),
            mais a setinha por último. Clicar no título OU na setinha
            expande/recolhe; clicar no botão de filtros não. */}
      {/* CABEÇALHO (mockup 31/10/2026, "Dashboard — Calendário/Busca"): título 14 px negrito centralizado e UMA barra
          (busca + Período + Filtros, mesmo padrão da tela Registros). Com texto digitado, Período/Filtros saem
          (sem "Cancelar" desde 08/11/2026) e os resultados ficam num painel flutuante sobre o fundo desfocado. TESTE VISUAL (07/11/2026):
          a barra deixa de ser um campo flutuante (`inset`) e vira uma FAIXA de ponta a ponta do card
          (`variant="bleed"`), no mesmo racional da grade logo abaixo: mesmo fundo do card, cantos retos e fios
          `border-y` em cima e embaixo — a de baixo é a divisória da grade. */}
      {searchOpen && (
        <div
          aria-hidden
          onClick={() => closeSearch()}
          className="fixed inset-0 z-[60] bg-background/60 backdrop-blur-sm"
        />
      )}
      {/* Com a busca aberta o cabeçalho sobe acima do véu; ganha o fundo do card para a faixa transparente não
          mostrar o desfoque por trás. */}
      <div className={`relative ${searchOpen ? "z-[70] rounded-t-[14px] bg-card" : ""}`}>
        <div className="px-4 pb-2.5 pt-3.5">
          <div className="truncate text-center text-sm font-bold leading-6" title="Calendário de Ocupação">
            Calendário de Ocupação
          </div>
        </div>
        <div className="mx-0 mt-0 flex w-full min-w-0 items-center border-y border-border/50 px-0">
          <SearchActionRow
            className="min-w-0 flex-1"
            variant="bleed"
            leading={leading}
            value={query}
            onChange={(v) => {
              setQuery(v);
              if (v.trim()) setResultsOpen(true);
            }}
            placeholder="Buscar hóspede, imóvel, mês, valor…"
            onInputFocus={() => setResultsOpen(true)}
            inputRef={searchInputRef}
            actions={
              <>
                {/* O "Hoje" mora aqui, à esquerda dos botões de período/filtro, em todos os tamanhos
                    (pedido de 13/11/2026: no celular saiu do cabeçalho da coluna "Imóvel"). */}
                <button
                  type="button"
                  data-action-wide
                  onClick={() => scrollToToday()}
                  className="inline-flex h-full items-center justify-center gap-1.5 text-sm font-semibold leading-none text-foreground/70 transition-colors hover:text-foreground"
                  title="Rolar para o dia vigente"
                  aria-label="Rolar calendário para o dia de hoje"
                >
                  <span className="size-[7px] rounded-full bg-current" />
                  Hoje
                </button>
              {(
                <>
                  <CalendarPeriodButton bare onJump={(d) => setJump({ date: d, n: Date.now() })} />
                  <CalendarFiltersButton
                    hidePeriod
                    bareTrigger
                    periodRange={periodRange}
                    onPeriodRangeChange={onPeriodRangeChange}
                    cityFilters={cityFilters}
                    onCityFiltersChange={onCityFiltersChange}
                    cityOptions={cityOptions}
                    ownerFilters={ownerFilters}
                    onOwnerFiltersChange={onOwnerFiltersChange}
                    ownerOptions={ownerOptions}
                    ownerSubtitles={ownerSubtitles}
                    providerFilters={providerFilters}
                    onProviderFiltersChange={onProviderFiltersChange}
                    providerOptions={providerOptions}
                    providerSubtitles={providerSubtitles}
                    // O pontinho do FILTROS não conta mais o período (ele tem o próprio ícone).
                    hasCustomFilters={cityFilters.length > 0 || ownerFilters.length > 0 || providerFilters.length > 0}
                    onClearAll={onClearAllFilters}
                  />
                </>
              )}
              </>
            }
          />
        </div>
        {searchOpen && searching && (
          <div className="absolute inset-x-4 top-full mt-1.5 overflow-hidden rounded-[14px] border border-border bg-[var(--panel)] shadow-[0_18px_40px_rgba(0,0,0,0.6)]">
            <p className="py-2.5 text-center text-[11px] font-semibold text-muted-foreground">
              {searchResults.length === 1 ? "1 busca encontrada..." : `${searchResults.length} buscas encontradas...`}
            </p>
            <div className="sg-elegant-scroll max-h-[min(420px,60dvh)] overflow-y-auto">
              {searchResults.map((r) => (
                <div
                  key={r.key}
                  data-clip-row
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    if (r.checkin) setJump({ date: r.checkin, n: Date.now() });
                    closeSearch(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && r.checkin) {
                      setJump({ date: r.checkin, n: Date.now() });
                      closeSearch(false);
                    }
                  }}
                  className="cursor-pointer space-y-0.5 border-t border-[var(--panel-div)] px-4 py-2.5 transition-colors hover:bg-foreground/[0.03]"
                >
                  <div className="truncate text-[12.5px] font-bold leading-snug">{r.propertyName}</div>
                  {r.ownerName && (
                    <OwnerLine
                      name={r.ownerName}
                      phone={r.ownerPhone}
                      country={r.ownerPhoneCountry}
                      phonePosition="adjacent"
                      className="text-[10.5px]"
                      size={11}
                    />
                  )}
                  {r.guest && (
                    <div className="flex min-w-0 items-center gap-1.5 text-[10.5px]">
                      <span className="shrink-0 text-muted-foreground">Hóspede:</span>
                      <span className="min-w-0 truncate font-semibold text-foreground">{highlightTokens(r.guest, textTokens)}</span>
                      <PhoneActionButton phone={null} size={11} alwaysShow className="-my-1 shrink-0 p-1" />
                    </div>
                  )}
                  {r.checkin && (
                    <div className="flex items-center gap-1.5 text-[10.5px] font-medium text-emerald-400">
                      <CalendarRange className="size-[11px]" strokeWidth={1.9} />
                      <span>{fmtDateBR(r.checkin)}</span>
                      <ArrowRight className="size-[10px]" strokeWidth={2} />
                      <span>{r.checkout ? fmtDateBR(r.checkout) : "—"}</span>
                    </div>
                  )}
                </div>
              ))}
              <div className="h-1" />
            </div>
          </div>
        )}
      </div>
      {/* Quadro de ponta a ponta no card (mockup 31/10/2026): sem recuo lateral, barra de rolagem colada na lateral. */}
      <div className="mx-[2px] overflow-hidden rounded-b-[14px] border-t-0 px-0 pt-0 pb-4">
          {loading ? (
            <OccupancySkeleton />
          ) : properties.length === 0 ? (
            hasCustomFilters ? (
              <div className="py-8 text-center text-sm text-muted-foreground">Nenhum imóvel para exibir.</div>
            ) : (
              <EmptyOccupancyBody />
            )
          ) : (
            <>
              <div ref={outerRef} className="w-full">
                {/* QUADRO EM LINHAS CONTÍNUAS (02/11/2026, pedido explícito — engasgo do iPhone): não é mais uma
                    `<table>` fatiada por dia. A <table> mudava `colSpan` durante a rolagem e o WebKit refazia o layout
                    do quadro inteiro a cada pixel, estourava os 16 ms por quadro e descartava a pintura (a grade
                    "sumia" até terminar o cálculo). Agora cada imóvel é uma linha com a coluna do nome fixa à esquerda
                    e um trilho de largura fixa (`dias × dayW`); cada estadia/bloqueio é UMA barra posicionada por
                    `left`/`width` (ver `occupancy-bars.ts`), a grade vertical é UM fundo repetido (zero nós) e só os
                    dias perto do visor têm cabeçalho/célula de toque. Nada muda no desenho: mesmas cores, mesmo corte
                    de 4 px na junção, mesmo rótulo, mesmo balão, mesmo clique/arrasto para bloquear. */}
                <div
                  ref={list.ref}
                  style={{
                    scrollPaddingLeft: nameColW,
                    width: "100%",
                    transform: "translateZ(0)",
                    WebkitOverflowScrolling: "touch",
                    // A faixa do cabeçalho (70 px) segue até a lateral, cobrindo a calha da barra de rolagem.
                    backgroundImage:
                      "linear-gradient(color-mix(in oklab, var(--foreground) 1.5%, var(--card)), color-mix(in oklab, var(--foreground) 1.5%, var(--card)))",
                    backgroundSize: "100% 70px",
                    backgroundRepeat: "no-repeat",
                    ...(list.maxHeight !== undefined ? { maxHeight: list.maxHeight } : {}),
                  }}
                  onScroll={(e) => {
                    const i = Math.max(0, Math.floor(e.currentTarget.scrollLeft / dayW));
                    leftDateRef.current = dayList[i] ?? leftDateRef.current;
                    updateWindow(i);
                    scheduleFirstVisIdx(i);
                  }}
                  className="sg-elegant-scroll overflow-auto [&::-webkit-scrollbar-track]:m-0"
                >
                  {(() => {
                    const trackW = dayList.length * dayW;
                    const totalW = nameColW + trackW;
                    const hdrBg = "bg-[color-mix(in_oklab,var(--foreground)_1.5%,var(--card))]";
                    const vLineGradient = "linear-gradient(to right, transparent calc(100% - 1px), var(--grid-line-v) calc(100% - 1px))";
                    return (
                      <div className="relative text-xs" style={{ width: totalW, minWidth: totalW }}>
                        {/* CABEÇALHO fixo no topo: coluna "Imóvel" + régua (mês e dias). */}
                        <div className={`sticky top-0 z-30 flex h-[70px] [clip-path:inset(0_1px)] ${hdrBg}`}>
                          <div
                            className={`sticky left-0 z-10 flex shrink-0 items-center pb-2 pr-3 ${hdrBg}`}
                            style={{ width: nameColW, minWidth: nameColW }}
                          >
                            <span className="ds-eyebrow block min-w-0 flex-1 truncate pl-[10px]">Imóvel</span>
                            {/* Fio da coluna fixa: estica 4 px além do rodapé para encostar na linha de baixo. */}
                            <span aria-hidden className="pointer-events-none absolute bottom-0 right-0 top-0 w-px bg-[var(--grid-line-v)]" />
                          </div>
                          <div className="relative shrink-0" style={{ width: trackW }}>
                            {/* LINHA DO MÊS (16/10/2026, mockup aprovado): rótulo à ESQUERDA do trecho visível
                                (9,5 px, caixa alta, 0,14em), com um fio na virada de mês. */}
                            {monthGroups.map((g) => {
                              const visW = Math.max(0, Math.min(g.n * dayW, visibleDays * dayW));
                              return (
                                <div
                                  key={g.key}
                                  className={`absolute top-0 h-[30px] px-0 pb-2 pt-2.5 text-center shadow-[0_4px_0_0_color-mix(in_oklab,var(--foreground)_1.5%,var(--card))] ${hdrBg}`}
                                  style={{ left: g.start * dayW, width: g.n * dayW }}
                                >
                                  {g.start > 0 && g.firstDay.endsWith("-01") && (
                                    <span aria-hidden className="pointer-events-none absolute bottom-0 left-0 top-0 w-px bg-foreground/20" />
                                  )}
                                  <div className="sticky flex items-center justify-start px-2" style={{ left: nameColW, width: visW }}>
                                    <span className="whitespace-nowrap text-[9.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                                      {MONTHS_PT[g.month - 1]} {g.year}
                                    </span>
                                  </div>
                                </div>
                              );
                            })}
                            {winDays.map((d, j) => {
                              const i = vs + j;
                              const wd = new Date(`${d}T12:00:00Z`).toLocaleDateString("pt-BR", {
                                weekday: "short",
                                timeZone: "UTC",
                              });
                              const isToday = d === todayISO;
                              /* DIA: "quase um quadrado" 28×28 (mockup 25/09/2026) com o fio vertical do dia no lado
                                 direito (sem fio depois do último dia). */
                              return (
                                <div
                                  key={d}
                                  style={{ left: i * dayW, width: dayW }}
                                  className="absolute top-[34px] h-9 px-0 pb-2 font-medium tabular-nums"
                                >
                                  {i < dayList.length - 1 && (
                                    <span
                                      aria-hidden
                                      className="pointer-events-none absolute bottom-0 right-0 top-0 w-px bg-[var(--grid-line-v)]"
                                    />
                                  )}
                                  <div
                                    role="button"
                                    tabIndex={0}
                                    title="Ir para este dia"
                                    aria-label={`Ir para o dia ${d.slice(8, 10)}/${d.slice(5, 7)}`}
                                    onClick={() => setJump({ date: d, n: Date.now() })}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter" || e.key === " ") {
                                        e.preventDefault();
                                        setJump({ date: d, n: Date.now() });
                                      }
                                    }}
                                    className={`relative mx-auto flex h-7 w-7 cursor-pointer flex-col items-center justify-center overflow-hidden rounded-[6px] transition-colors hover:bg-foreground/[0.07] hover:text-foreground ${
                                      isToday ? "bg-primary/10 text-primary" : "text-muted-foreground"
                                    }`}
                                  >
                                    {/* "Dia vigente" (hoje): espelho ESTÁTICO, sem movimento (23/09/2026). */}
                                    {isToday && (
                                      <span
                                        aria-hidden
                                        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-white/15 via-white/[0.03] to-transparent"
                                      />
                                    )}
                                    <span className="relative text-[9px] uppercase tracking-wide opacity-70">
                                      {wd.replace(".", "")}
                                    </span>
                                    <span className="relative text-[11px] font-semibold leading-tight">
                                      {d.slice(8, 10)}
                                    </span>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        <div className="relative py-1">
                          {/* GRADE VERTICAL: UM fundo repetido (1 px à direita de cada dia, sem fio depois do último),
                              de fora a fora e POR BAIXO das barras — quem decide se aparece é a pintura por cima
                              (pedido 25/09/2026). Zero elementos por dia. */}
                          <div
                            aria-hidden
                            className="pointer-events-none absolute bottom-1 top-0"
                            style={{
                              left: nameColW,
                              width: Math.max(0, trackW - 1),
                              backgroundImage: vLineGradient,
                              backgroundSize: `${dayW}px 100%`,
                              backgroundRepeat: "repeat-x",
                            }}
                          />
                          {shownProperties.map((p, pIdx) => {
                            // Tudo pré-calculado por imóvel (`rowCells`/`rowLabels`): o render só lê posições.
                            const cells = rowCells.get(p.id) ?? EMPTY_CELLS;
                            const halves = cells.halves;
                            const { bars: labels, singles, blocks: blockLbls } = rowLabels.get(p.id) ?? EMPTY_LABELS;
                            const isLastRow = pIdx === shownProperties.length - 1;
                            // Fio horizontal discreto separando cada imóvel (sem linha depois do último).
                            const rowDivider = isLastRow ? "" : "border-b border-[var(--grid-line-h)]";
                            const vLineBottomCls = isLastRow ? "bottom-0" : "-bottom-1";
                            const winLeftPx = vs * dayW;
                            const winRightPx = ve * dayW;
                            const textNodes: React.ReactNode[] = [];
                            labels.forEach((l, k) => {
                              const left = k * dayW + l.left;
                              if (left + l.width <= winLeftPx || left >= winRightPx) return;
                              textNodes.push(
                                <span
                                  key={`l${k}`}
                                  className={`pointer-events-none absolute top-0 z-[5] flex h-full items-center overflow-hidden whitespace-nowrap text-[11px] leading-none text-white ${
                                    l.width < 96 ? "justify-center px-1" : "justify-between gap-2 px-2"
                                  } ${
                                    searching ? (matchState(p, l.stay) === "dim" ? "opacity-25" : matchState(p, l.stay) === "hit" ? "[&_.nm]:font-extrabold" : "") : ""
                                  }`}
                                  style={{ left, width: l.width }}
                                >
                                  {/* NOME À ESQUERDA, VALOR À DIREITA, na largura TOTAL da barra (31/10/2026). O nome encurta com
                                      reticências; o valor NUNCA é cortado. Barra de 1 noite: só o valor (o nome vai no balão). */}
                                  {l.width < 96 ? (
                                    <span className="shrink-0 whitespace-nowrap font-semibold">{l.value ?? "—"}</span>
                                  ) : (
                                    <>
                                      <span className="nm min-w-0 flex-1 truncate text-left font-bold">{l.name}</span>
                                      <span className="shrink-0 whitespace-nowrap font-medium">{l.value ?? "—"}</span>
                                    </>
                                  )}
                                </span>,
                              );
                            });
                            blockLbls.forEach((l, k) => {
                              const left = k * dayW;
                              if (left + l.width <= winLeftPx || left >= winRightPx) return;
                              textNodes.push(
                                <span
                                  key={`b${k}`}
                                  className={`pointer-events-none absolute top-0 z-[5] flex h-full items-center justify-center overflow-hidden whitespace-nowrap px-2 text-center text-[11px] font-medium leading-none text-white/90 ${
                                    searching ? "opacity-25" : ""
                                  }`}
                                  style={{ left, width: l.width }}
                                >
                                  <span className="truncate">{l.twin ? "Bloqueado" : "Manualmente"}</span>
                                </span>,
                              );
                            });
                            singles.forEach((l, k) => {
                              if (k < vs - 1 || k >= ve) return;
                              textNodes.push(
                                <span
                                  key={`s${k}`}
                                  className={`pointer-events-none absolute top-0 z-[5] flex h-full items-center justify-center overflow-hidden whitespace-nowrap px-1 text-center text-[10.5px] font-bold leading-none text-white ${
                                    searching ? (matchState(p, l.stay) === "dim" ? "opacity-25" : matchState(p, l.stay) === "hit" ? "font-extrabold" : "") : ""
                                  }`}
                                  style={{ left: k * dayW + dayW / 2, width: dayW }}
                                >
                                  <span className="truncate">{l.name}</span>
                                </span>,
                              );
                            });
                            return (
                              <div key={p.id} data-whole-card className={`group flex ${pIdx > 0 ? "mt-1" : ""}`} style={{ width: totalW }}>
                                <div
                                  className={`sticky left-0 z-10 flex shrink-0 flex-col justify-center py-1 pr-3 shadow-[0_4px_0_0_color-mix(in_oklab,var(--foreground)_1.5%,var(--card)),0_-4px_0_0_color-mix(in_oklab,var(--foreground)_1.5%,var(--card))] ${hdrBg} ${rowDivider}`}
                                  style={{ width: nameColW, minWidth: nameColW }}
                                >
                                  <span
                                    aria-hidden
                                    className={`pointer-events-none absolute right-0 top-0 w-px bg-[var(--grid-line-v)] ${vLineBottomCls}`}
                                  />
                                  <PropertyPhotoPeek
                                    id={p.id}
                                    name={p.name}
                                    photo={p.heroImageUrl ?? null}
                                    activeId={activePhotoPeekId}
                                    onActiveChange={setActivePhotoPeekId}
                                  >
                                    <div className="min-w-0 max-w-full border-l-2 border-border/60 pl-2 group-hover:border-primary/50">
                                      {/* Regra global (29/10/2026): título do imóvel primeiro, proprietário logo abaixo. */}
                                      <div className="truncate text-[11.5px] font-semibold leading-tight" title={p.name}>
                                        {p.name}
                                      </div>
                                      {p.ownerName ? (
                                        <OwnerLine
                                          name={p.ownerName}
                                          phone={p.ownerPhone}
                                          country={p.ownerPhoneCountry}
                                          phonePosition="adjacent"
                                          size={11}
                                          className="text-[10.5px]"
                                        />
                                      ) : null}
                                      {p.city ? (
                                        <div className="truncate text-[10px] leading-tight text-foreground">
                                          {p.city}
                                        </div>
                                      ) : null}
                                    </div>
                                  </PropertyPhotoPeek>
                                </div>
                                <div
                                  className={`relative shrink-0 [contain:layout_paint] ${rowDivider}`}
                                  style={{ width: trackW, minHeight: isLastRow ? 32 : 33 }}
                                >
                                  {/* FAIXA do imóvel (24 px, centrada na linha): noites tocáveis, barras e rótulos. */}
                                  <div className="absolute left-0 w-full" style={{ top: "calc(50% - 12px)", height: 24 }}>
                                    {/* NOITES (só quem pode editar): alvo de toque/clique/teclado de cada dia do visor. */}
                                    {canBlock &&
                                      winDays.map((d, j) => {
                                        const i = vs + j;
                                        const a = halves[i * 2] as CellPart;
                                        const b = halves[i * 2 + 1] as CellPart;
                                        return (
                                          <div
                                            key={d}
                                            className={`absolute top-0 h-6 cursor-pointer select-none [-webkit-touch-callout:none] rounded-[4px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent ${
                                              a === "free" && b === "free" ? "hover:bg-foreground/[0.06]" : ""
                                            }`}
                                            style={{ left: i * dayW, width: dayW }}
                                            data-bc={`${p.id}|${d}`}
                                            tabIndex={
                                              (kbCell ? kbCell.propertyId === p.id && kbCell.day === d : p.id === properties[0]?.id && d === todayISO) ? 0 : -1
                                            }
                                            aria-label={`Noite de ${d.slice(8, 10)}/${d.slice(5, 7)} · ${p.name}`}
                                            onFocus={() => setKbCell({ propertyId: p.id, day: d })}
                                            onPointerDown={(ev) => blockPointerDown(p.id, d, ev)}
                                            // Clique do mouse NÃO foca a noite: o foco fazia o navegador "puxar" a tela para
                                            // cima ao abrir a barra inferior (pedido explícito, 17/10/2026). Teclado segue igual.
                                            onMouseDown={(ev) => ev.preventDefault()}
                                            // Segurar no celular abre o menu do sistema e cancela o arrasto.
                                            onContextMenu={(ev) => ev.preventDefault()}
                                            onClick={(ev) => blockClick(p.id, d, ev.target as HTMLElement)}
                                            onKeyDown={(e) => {
                                              if (e.target !== e.currentTarget) return;
                                              if (e.key === "Enter" || e.key === " ") {
                                                e.preventDefault();
                                                blockClick(p.id, d, null);
                                              } else if (e.key.startsWith("Arrow")) {
                                                e.preventDefault();
                                                if (e.shiftKey && (e.key === "ArrowLeft" || e.key === "ArrowRight") && kbExtend(p.id, d, e.key)) return;
                                                kbMove(p.id, d, e.key);
                                              }
                                            }}
                                          >
                                            {(() => {
                                              if (!blockSel || !blockRange || blockSel.propertyId !== p.id) return null;
                                              const left = d > blockRange.from && d <= blockRange.to;
                                              const right = d >= blockRange.from && d < blockRange.to;
                                              if (!left && !right) return null;
                                              const side = left && right ? "inset-x-0" : left ? "left-0 w-1/2" : "right-0 w-1/2";
                                              const cap = !left ? "border-l-[1.5px] rounded-l-[4px]" : !right ? "border-r-[1.5px] rounded-r-[4px]" : "";
                                              return (
                                                <span
                                                  aria-hidden
                                                  className={`pointer-events-none absolute top-0 z-[4] h-full border-y-[1.5px] border-accent/75 bg-accent/20 ${side} ${cap}`}
                                                />
                                              );
                                            })()}
                                          </div>
                                        );
                                      })}
                                    {/* BARRAS CONTÍNUAS: uma por estadia/bloqueio, do MEIO do check-in ao MEIO do checkout. */}
                                    {cells.segs.map((sg) => {
                                      if (sg.h1 < vs * 2 || sg.h0 >= ve * 2) return null;
                                      const box = barBox(sg, dayW);
                                      const st = sg.stay;
                                      const id = st?.reservationId ?? null;
                                      const ms = st ? matchState(p, st) : "none";
                                      const isHit = ms === "hit";
                                      const base = sg.blocked ? "bg-muted-foreground/50" : isHit ? "bg-primary/55" : "bg-primary/35";
                                      return (
                                        <div
                                          key={sg.h0}
                                          {...(id
                                            ? {
                                                role: "button" as const,
                                                tabIndex: 0,
                                                "aria-label": `Abrir a reserva de ${st?.guest ?? "hóspede"}`,
                                                onKeyDown: (e: React.KeyboardEvent) => {
                                                  if (e.key === "Enter" || e.key === " ") {
                                                    e.preventDefault();
                                                    setJourneyReservationId(id);
                                                  }
                                                },
                                              }
                                            : {})}
                                          onClick={(ev) => {
                                            if (id) {
                                              setJourneyReservationId(id);
                                              return;
                                            }
                                            // Bloqueio manual / barra sem reserva: o toque vale como toque na noite sob o dedo.
                                            const d = dayAtX(ev.currentTarget.parentElement, ev.clientX);
                                            if (d) blockClick(p.id, d, null);
                                          }}
                                          {...(canBlock
                                            ? {
                                                onPointerDown: (ev: React.PointerEvent<HTMLDivElement>) => {
                                                  const d = dayAtX(ev.currentTarget.parentElement, ev.clientX);
                                                  if (d) blockPointerDown(p.id, d, ev);
                                                },
                                                onMouseDown: (ev: React.MouseEvent) => ev.preventDefault(),
                                                onContextMenu: (ev: React.MouseEvent) => ev.preventDefault(),
                                              }
                                            : {})}
                                          onPointerEnter={(ev: React.PointerEvent<HTMLDivElement>) => {
                                            if (ev.pointerType !== "mouse") return;
                                            const hw = dayW / 2;
                                            const r = ev.currentTarget.getBoundingClientRect();
                                            const cut = sg.startCut ? 2 : 0;
                                            const rel = Math.max(0, Math.min(sg.h1 - sg.h0, Math.floor((ev.clientX - r.left + cut) / hw)));
                                            const h = sg.h0 + rel;
                                            const tip = tipFor(p.id, p.name, dayList[h >> 1]!, (h & 1) as 0 | 1, halves[h] as CellPart);
                                            if (!tip) return;
                                            const cx = r.left - cut + rel * hw + hw / 2;
                                            const x = Math.min(Math.max(cx, 176), window.innerWidth - 176);
                                            const below = r.top < 170;
                                            setBarTip({ x, y: below ? r.bottom + 8 : r.top - 8, below, ...tip });
                                          }}
                                          onPointerLeave={() => setBarTip(null)}
                                          style={{
                                            left: box.left,
                                            width: box.width,
                                            ...(isHit
                                              ? {
                                                  filter: "drop-shadow(0 0 6px color-mix(in oklab, var(--primary) 40%, transparent))",
                                                  zIndex: 1,
                                                }
                                              : {}),
                                          }}
                                          className={`absolute top-0 h-6 overflow-hidden ${base} ${sg.roundL ? "rounded-l-[4px]" : ""} ${
                                            sg.roundR ? "rounded-r-[4px]" : ""
                                          } ${ms === "dim" ? "opacity-[0.18]" : ""} ${id || canBlock ? "cursor-pointer" : ""}`}
                                        >
                                          {/* STATUS = fio de 3 px × 12 px rente à ponta da barra: check-in na esquerda, checkout na direita. */}
                                          {sg.edges.map((e) => {
                                            const eb = edgeBox(sg, e, dayW);
                                            return (
                                              <span
                                                key={e.h}
                                                aria-hidden
                                                className={`absolute bottom-0 h-[3px] ${clsOf(e.part)}`}
                                                style={{ left: eb.left, width: eb.width }}
                                              />
                                            );
                                          })}
                                          {/* DIVISÓRIA DA NOITE sobre o BLOQUEIO (31/10/2026): o fio da grade aparece por cima da barra cinza. */}
                                          {sg.blocked && (
                                            <span
                                              aria-hidden
                                              className="pointer-events-none absolute inset-0"
                                              style={{
                                                backgroundImage: vLineGradient,
                                                backgroundSize: `${dayW}px 100%`,
                                                backgroundPosition: `${-(box.left % dayW)}px 0`,
                                                backgroundRepeat: "repeat-x",
                                              }}
                                            />
                                          )}
                                        </div>
                                      );
                                    })}
                                    {textNodes}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>

              <BarTipLayer store={barTipStore} />

              {searching && shownProperties.length === 0 && (
                <div className="py-6 text-center text-sm text-muted-foreground">
                  Nenhum resultado para “{query.trim()}”.
                </div>
              )}

              {/* Legenda do padrão "A · Noite": fio de 1px separando, e os
                  mesmos estados de sempre. */}
              <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-t border-border pt-3.5 text-[11px] font-medium text-muted-foreground">
                {LEGEND_ITEMS.filter((item) => presentStates.has(item.state)).map((item) => (
                  <span key={item.state} className="inline-flex items-center gap-1.5">
                    {item.state === "free" ? (
                      <span className="h-px w-4 bg-border" />
                    ) : item.state === "busy" || item.state === "blocked" ? (
                      <span className={`h-2 w-4 rounded-full ${clsOf(item.state)}`} />
                    ) : (
                      <span className={`h-[3px] w-4 rounded-full ${clsOf(item.state)}`} />
                    )}
                    {item.label}
                  </span>
                ))}
              </div>
            </>
          )}
      </div>
      {blockSel && blockRange && (() => {
        const bp = properties.find((x) => x.id === blockSel.propertyId);
        if (!bp) return null;
        const ctx = {
          propertyName: bp.name,
          ownerName: bp.ownerName ?? null,
          ownerPhone: bp.ownerPhone ?? null,
          ownerPhoneCountry: bp.ownerPhoneCountry ?? null,
          city: bp.city,
        };
        return (
          <>
            {!blockOpen && (
              <CalendarBlockBar
                ctx={ctx}
                from={blockRange.from}
                to={blockRange.to}
                onCancel={() => setBlockSel(null)}
                onConfirm={() => {
                  setBlockOpen(true);
                }}
                onEditDates={() => {
                  setBlockOpen(true);
                }}
              />
            )}
            <CalendarBlockDialog
              key={blockSel.propertyId}
              open={blockOpen}
              ctx={ctx}
              from={blockRange.from}
              to={blockRange.to}
              busy={blockBusy}
              todayISO={todayISO}
              bookingWindow={blockPermQ.data?.windows?.[baseId(blockSel.propertyId)] ?? null}
              occupiedStays={occupiedFor(blockSel.propertyId)}
              onRangeChange={(f, t) => setBlockSel({ propertyId: blockSel.propertyId, anchor: f, end: blockAddDays(t, -1) })}
              onClose={() => setBlockOpen(false)}
              onSave={saveBlock}
            />
          </>
        );
      })()}
      {blockTap && (() => {
        const bp = properties.find((x) => x.id === blockTap.propertyId);
        if (!bp) return null;
        const ctx = {
          propertyName: bp.name,
          ownerName: bp.ownerName ?? null,
          ownerPhone: bp.ownerPhone ?? null,
          ownerPhoneCountry: bp.ownerPhoneCountry ?? null,
          city: bp.city,
        };
        return (
          <>
            {!releaseOpen && !editOpen && (
              <CalendarBlockBar
                mode="release"
                ctx={ctx}
                from={blockTap.from}
                to={blockTap.to}
                onCancel={() => setBlockTap(null)}
                onConfirm={() => setReleaseOpen(true)}
                onEditDates={() => {
                  setEditSub(null);
                  setEditOpen(true);
                }}
              />
            )}
            <CalendarBlockDialog
              mode="edit"
              key={`edit:${blockTap.id}`}
              open={editOpen}
              ctx={ctx}
              from={editRange?.from ?? blockTap.from}
              to={editRange?.to ?? blockTap.to}
              busy={blockBusy}
              todayISO={todayISO}
              bookingWindow={blockPermQ.data?.windows?.[baseId(blockTap.propertyId)] ?? null}
              occupiedStays={occupiedFor(blockTap.propertyId, blockTap.id)}
              initialNote={blockTap.note?.trim() && blockTap.note.trim() !== "Bloqueio manual" ? blockTap.note.trim() : ""}
              onRangeChange={(f, t) => setEditSub({ id: blockTap.id, from: f, to: t })}
              onClose={() => {
                setEditOpen(false);
                setEditSub(null);
              }}
              onSave={(note) => void updateBlock(note)}
              onRelease={() => void releaseBlock(true)}
            />
            <CalendarBlockDialog
              mode="release"
              key={`rel:${blockTap.id}`}
              open={releaseOpen}
              ctx={ctx}
              from={releaseRange?.from ?? blockTap.from}
              to={releaseRange?.to ?? blockTap.to}
              busy={blockBusy}
              todayISO={todayISO}
              occupiedStays={byProperty.get(blockTap.propertyId) ?? []}
              releaseBlock={{ from: blockTap.from, to: blockTap.to }}
              onRangeChange={(f, t) => setReleaseSub({ id: blockTap.id, from: f, to: t })}
              onClose={() => {
                setReleaseOpen(false);
                setReleaseSub(null);
              }}
              onSave={() => void releaseBlock()}
            />
          </>
        );
      })()}
      {journeyReservationId && (
        <ReservationJourneyDialog
          open
          onOpenChange={(v) => {
            if (!v) setJourneyReservationId(null);
          }}
          logId={null}
          reservationId={journeyReservationId}
        />
      )}
    </section>
  );
}

function RangeDropdown<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: Array<[T, string]>;
}) {
  const current = options.find((o) => o[0] === value)?.[1] ?? "";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="h-9 box-border shrink-0 inline-flex items-center gap-1.5 rounded-none border-0 bg-secondary/50 px-3.5 text-xs font-medium leading-none text-foreground/80 hover:bg-secondary transition-colors"
        >
          {current} <ChevronDown className="size-3.5 opacity-60" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="center" className="min-w-[8rem]">
        {options.map(([v, label]) => (
          <DropdownMenuItem
            key={v}
            onClick={() => onChange(v)}
            className={value === v ? "bg-accent/10 text-accent font-medium" : ""}
          >
            {label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

type GuestMark = {
  name: string;
  property: string;
  owner?: string;
  ownerPhone?: string | null;
  ownerCountry?: string | null;
  guestPhone?: string | null;
};
type Breakdown = { viewed: GuestMark[]; notViewed: GuestMark[] };

function EngagementBars({
  loading,
  checkins,
  checkinsWithCodes,
  checkinBreakdown,
  codesBreakdown,
  todayOnly = false,
}: {
  loading: boolean;
  checkins: number;
  checkinsWithCodes: number;
  checkinBreakdown?: Breakdown;
  codesBreakdown?: Breakdown;
  todayOnly?: boolean;
}) {
  const pctOf = (num: number, total: number) => Math.min(100, Math.round((num / Math.max(total, 1)) * 100));
  if (loading)
    return (
      <div className="py-6 text-center text-sm text-muted-foreground">
        <Loader2 className="size-4 inline animate-spin" />
      </div>
    );
  const checkinViewed = checkinBreakdown?.viewed.length ?? 0;
  const codesViewed = codesBreakdown?.viewed.length ?? 0;
  const temCheckin = checkins > 0;
  const temCodigos = checkinsWithCodes > 0;
  return (
    /* O QUADRANTE (mockup aprovado, 17/09/2026): as duas métricas lado a
       lado, cada uma num anel, separadas por um fio vertical. No celular o
       anel fica em cima e a frase centralizada embaixo; no computador o anel
       vai para a esquerda e a frase para a direita, que é onde sobra
       largura. Quando só existe uma das métricas, ela ocupa o espaço todo e
       o fio não aparece. */
    <div className="flex items-start gap-3.5 lg:flex-1 lg:items-center lg:gap-0 lg:py-2">
      {temCheckin && (
        <RingCell
          label="Viram instruções Check-In"
          value={checkinViewed}
          total={checkins}
          pct={pctOf(checkinViewed, checkins)}
          breakdown={checkinBreakdown}
          todayOnly={todayOnly}
        />
      )}
      {temCheckin && temCodigos && (
        <span
          aria-hidden="true"
          className="w-px shrink-0 self-stretch bg-gradient-to-b from-transparent via-foreground/20 to-transparent lg:h-[78px] lg:self-center lg:bg-foreground/10 lg:[background-image:none]"
        />
      )}
      {temCodigos && (
        <RingCell
          label="Viram senha de acesso"
          value={codesViewed}
          total={checkinsWithCodes}
          pct={pctOf(codesViewed, checkinsWithCodes)}
          breakdown={codesBreakdown}
          todayOnly={todayOnly}
        />
      )}
    </div>
  );
}

/**
 * Uma linha por RESERVA: hóspede principal (1º a acessar) e o anúncio. Não há
 * mais "+N" de hóspedes — a reserva é a unidade da contagem.
 * Layout em "linha-cartão" com avatar de iniciais (redesign aprovado do
 * tooltip de engajamento — Opção C: abas "Viram"/"Não viram" + linhas mais
 * espaçadas).
 */
function GuestMarkGroup({ group, tone }: { group: GuestMark[]; tone: "ok" | "off" }) {
  const [open, setOpen] = useRestorableState("OperationWorkspace:GuestMarkGroup:open", false, { perInstance: true });
  const [main, ...rest] = group;
  /* LINHA DA JANELA "INSTRUÇÕES CHECK-IN / SENHAS DE ACESSO" (mockup aprovado,
     29/10/2026): faixa lateral com a cor do status (sálvia = viu, rosa
     terroso = não viu), TÍTULO DO IMÓVEL primeiro, o nome do proprietário logo
     abaixo e "Hóspede:" por último — os dois com o ícone de chat. */
  return (
    <li
      data-whole-card
      className="relative snap-start overflow-hidden rounded-[12px] border border-border bg-[var(--card-surface)] py-2.5 pl-4 pr-4"
    >
      <span
        aria-hidden
        className={`absolute inset-y-0 left-0 w-[3px] ${tone === "ok" ? "bg-ds-ok" : "bg-destructive"}`}
      />
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1 space-y-0.5">
          {main.property ? (
            <span className="block truncate text-sm font-bold leading-tight text-foreground" title={main.property}>
              {main.property}
            </span>
          ) : null}
          <OwnerLine name={main.owner ?? null} phone={main.ownerPhone} country={main.ownerCountry} phonePosition="adjacent" />
          {main.name?.trim() ? (
            <div className="flex w-full min-w-0 max-w-full items-center gap-1.5 overflow-hidden text-xs">
              <span className="shrink-0 text-muted-foreground">Hóspede:</span>
              <span className="shrink min-w-0 truncate font-semibold text-foreground" title={main.name.trim()}>
                {main.name.trim()}
              </span>
            </div>
          ) : null}
        </div>
        {rest.length > 0 && (
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border/60 bg-secondary/50 px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground transition hover:border-border hover:text-foreground"
            title={`${rest.length} outro(s) hóspede(s) nesta reserva`}
          >
            +{rest.length}
            <ChevronDown className={`size-3 transition-transform ${open ? "rotate-180" : ""}`} />
          </button>
        )}
      </div>
      {open && rest.length > 0 && (
        <ul className="ml-1 mt-1.5 space-y-0.5 rounded-lg border border-border/50 bg-background/60 px-2 py-1.5">
          {rest.map((g, i) => (
            <li key={`${g.name}-${i}`} className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <span className="size-1 shrink-0 rounded-full bg-muted-foreground/60" />
              <span className="min-w-0 truncate">{g.name}</span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function GuestMarkList({ items, tone }: { items: GuestMark[]; tone: "ok" | "off" }) {
  if (items.length === 0)
    return (
      <div className="rounded-[12px] border border-border bg-[var(--card-surface)] px-4 py-4 text-center text-xs text-muted-foreground">Ninguém</div>
    );
  const groups: GuestMark[][] = [];
  const index = new Map<string, number>();
  for (const it of items) {
    const key = `${it.property}|${it.name}`;
    const at = index.get(key);
    if (at === undefined) {
      index.set(key, groups.length);
      groups.push([it]);
    } else groups[at].push(it);
  }
  return (
    <ul className="space-y-2.5">
      {groups.slice(0, 12).map((g, i) => (
        <GuestMarkGroup key={`${g[0].name}-${i}`} group={g} tone={tone} />
      ))}
      {groups.length > 12 && (
        <li className="text-center text-[11px] text-muted-foreground">+{groups.length - 12} outros</li>
      )}
    </ul>
  );
}

/**
 * Dialog de detalhe (quem viu / quem não viu) — extraído do BarRow original
 * pra poder ser reaproveitado também pelo EngagementCard (cards separados do
 * desktop), sem duplicar esse JSX nos dois lugares.
 */
/**
 * Redesign aprovado (Opção C): abas "Viram"/"Não viram" em vez das 2 listas
 * empilhadas — só um grupo por vez, com mais respiro por linha (avatar de
 * iniciais + nome + imóvel), melhor pra quando a lista de hóspedes cresce.
 */
/** Título da janela (sem a palavra "Viram"; "Senhas" no plural). */
function engagementWindowTitle(label: string): string {
  if (/instru/i.test(label)) return "Instruções Check-In";
  if (/senha/i.test(label)) return "Senhas de Acesso";
  return label;
}

function EngagementBreakdownDialog({
  label,
  value,
  total,
  breakdown,
  trigger,
  todayOnly = false,
}: {
  label: string;
  value: number;
  total: number;
  breakdown: Breakdown;
  trigger: React.ReactNode;
  /** Só no período "hoje" aparece a etiqueta "Entradas Pendentes de Hoje!". */
  todayOnly?: boolean;
}) {
  const [open, setOpen] = useRestorableState(`eng:${label}`, false);
  const [tab, setTab] = useRestorableState<"viewed" | "notViewed">(`eng:${label}:tab`, "viewed");
  // Sempre volta pra aba "Viram" ao reabrir — evita ficar preso numa aba de
  // uma consulta anterior (ex.: outro imóvel/período com "Não viram" vazio).
  // Zera ao FECHAR (30/11/2026): assim recarregar a página mantém a aba que estava aberta.
  useEffect(() => {
    if (!open) setTab("viewed");
  }, [open]);
  const pct = Math.min(100, Math.round((value / Math.max(total, 1)) * 100));
  const activeItems = tab === "viewed" ? breakdown.viewed : breakdown.notViewed;
  // Mesmo racional dos quadrantes de check-in/check-out (useWholeCardsMaxHeight):
  // mostra sempre cards INTEIROS, nunca corta um no meio. Como agora só 1
  // lista ocupa o espaço por vez (abas), cabem mais itens inteiros do que
  // antes, quando as 2 listas dividiam a mesma altura.
  const list = useWholeCardsMaxHeight(`${open}:${tab}:${activeItems.length}`);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className={cn(WIDE_WINDOW_CLASS, TELA_CHEIA_CLASS)}>
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-500/60 to-transparent" />
        {/* JANELA PADRÃO (29/10/2026): título 14px negrito com iniciais
            maiúsculas ("Instruções Check-In" / "Senhas de Acesso" — sem a
            palavra "Viram"), subtítulo 12px em caixa normal concordando em
            singular/plural, recuo de 16px nas laterais. */}
        <DialogHeader className={WINDOW_HEADER_CLASS}>
          {/* pr-12 no header: reserva espaço pro botão "X" de fechar do Dialog. */}
          {/* Celular (tela cheia, 22/11/2026): o percentual fica logo depois do título. */}
          <div className="flex items-center gap-2.5 lg:justify-between lg:gap-3">
            <DialogTitle className={cn("min-w-0", WINDOW_TITLE_CLASS)}>{windowTitle(engagementWindowTitle(label))}</DialogTitle>
            <span className="shrink-0 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
              {pct}%
            </span>
          </div>
          <div className={WINDOW_SUBTITLE_CLASS}>
            {value} de {total} {total === 1 ? "check-in" : "check-ins"}
          </div>
          {todayOnly && (
            <span className="mt-2 inline-flex h-[22px] w-fit items-center rounded-full border border-amber-500/30 bg-amber-500/[0.14] px-2.5 text-[11px] font-bold text-amber-600 max-md:h-auto max-md:border-0 max-md:bg-transparent max-md:px-0 dark:text-amber-300">
              Entradas Pendentes de Hoje!
            </span>
          )}
        </DialogHeader>

        {/* BOTÕES SUAVES (regra de janelas, 29/10/2026): alternância dentro de
            janela não usa a barra de abas de menu. */}
        <div className="mx-4 mt-2.5 flex gap-2">
          {(
            [
              ["viewed", `Viram (${breakdown.viewed.length})`],
              ["notViewed", `Não Viram (${breakdown.notViewed.length})`],
            ] as const
          ).map(([key, text]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`h-9 flex-1 rounded-[10px] border text-xs transition-colors ${
                tab === key
                  ? "border-foreground/[0.12] bg-foreground/10 font-bold text-foreground"
                  : "border-foreground/5 bg-foreground/[0.04] font-semibold text-muted-foreground hover:text-foreground"
              }`}
            >
              {text}
            </button>
          ))}
        </div>

        <div
          ref={list.ref}
          data-whole-cards-list
          style={list.maxHeight !== undefined ? { maxHeight: list.maxHeight } : undefined}
          className="sg-elegant-scroll min-h-0 flex-1 snap-y snap-proximity scroll-pt-2.5 overflow-y-auto px-4 pb-4 pt-2.5"
        >
          <GuestMarkList items={activeItems} tone={tab === "viewed" ? "ok" : "off"} />
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Medidas do anel — o traço é grosso o bastante para ler de longe. */
const RING_D = 78;
const RING_SW = 7.5;
const RING_R = RING_D / 2 - RING_SW;
const RING_C = 2 * Math.PI * RING_R;

function RingCell({
  icon: _icon,
  label,
  value,
  total,
  pct,
  breakdown,
  todayOnly = false,
}: {
  icon?: React.ElementType;
  label: string;
  value: number;
  total: number;
  pct: number;
  breakdown?: Breakdown;
  todayOnly?: boolean;
}) {
  /* UM QUADRANTE DO ENGAJAMENTO.
  
     Ajustes do cliente (18/09/2026, com prints): saiu o ícone que ficava ao
     lado da frase e saiu o "i" de cada métrica — agora existe UM "i" só, no
     canto superior direito do card, explicando as duas. A frase ficou em UMA
     LINHA (por isso ela encolhe no celular, onde a metade é estreita).
  
     O anel é liso, sem brilho — o brilho ficava preso à borda do desenho e
     virava um quadrado colorido atrás do círculo. O arco tem um degradê da
     própria cor para o transparente: dá volume sem acender nada. As cores são
     as contidas do padrão "Presença" (verde sálvia / rosa terroso), e o
     número no meio é sempre cor de texto.
  
     O quadrante inteiro é clicável: a camada de clique fica por baixo e o
     conteúdo por cima sem receber toque, então qualquer ponto da metade abre
     a lista de quem viu. */
  const done = pct >= 100;
  const tone = done ? "ds-ok" : "ds-falta";
  const gid = `ring-${done ? "ok" : "falta"}`;
  const arco = RING_C * Math.max(pct, 3) * 0.01;
  return (
    <div className="relative flex min-w-0 flex-1 flex-col items-center gap-3 lg:flex-row lg:justify-center lg:gap-3 lg:px-2">
      {breakdown ? (
        <EngagementBreakdownDialog
          label={label}
          value={value}
          total={total}
          breakdown={breakdown}
          todayOnly={todayOnly}
          trigger={
            <button
              type="button"
              aria-label={`Detalhes: ${label}`}
              title={label}
              className="absolute -inset-x-1.5 -inset-y-1 z-0 rounded-[14px] transition-colors hover:bg-foreground/[0.04] focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          }
        />
      ) : null}
      <div className="pointer-events-none relative z-[1] size-[78px] shrink-0 lg:size-[72px]">
        <svg
          viewBox={`0 0 ${RING_D} ${RING_D}`}
          className={`size-full -rotate-90 lg:[&_circle]:[stroke-width:6px] ${tone}`}
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="currentColor" />
              <stop offset="1" stopColor="currentColor" stopOpacity="0.45" />
            </linearGradient>
          </defs>
          <circle
            cx={RING_D / 2}
            cy={RING_D / 2}
            r={RING_R}
            fill="none"
            stroke="currentColor"
            strokeWidth={RING_SW}
            className="text-foreground/[0.06]"
          />
          <circle
            cx={RING_D / 2}
            cy={RING_D / 2}
            r={RING_R}
            fill="none"
            stroke={`url(#${gid})`}
            strokeWidth={RING_SW}
            strokeLinecap="round"
            strokeDasharray={`${arco} ${RING_C}`}
            className="transition-[stroke-dasharray] duration-700"
          />
        </svg>
        <span className="absolute inset-0 flex items-center justify-center font-display leading-none tabular-nums">
          <span className="text-[20px] font-bold tracking-[-0.02em] lg:text-[20px] lg:font-extrabold">{value}</span>
          <span className="ds-faint text-[13px] font-medium lg:text-[13px] lg:font-medium">/{total}</span>
        </span>
      </div>
      {/* A frase em UMA linha: no celular ela encolhe para caber inteira na
          metade do card; no computador sobra largura de sobra. */}
      <div className="pointer-events-none relative z-[1] min-w-0 text-center lg:text-left">
        <p
          className="min-w-0 truncate text-[10.5px] font-semibold text-muted-foreground lg:overflow-visible lg:whitespace-normal lg:text-clip lg:break-words lg:text-[13px] lg:font-bold lg:leading-[18px] lg:text-foreground"
          title={label}
        >
          {label}
        </p>
        {/* Só no desktop (mockup 09/11/2026): "14 de 18 hóspedes". */}
        <p className="hidden text-[12.5px] text-muted-foreground lg:block lg:break-words lg:leading-[18px]">
          {value} de {total} {total === 1 ? "hóspede" : "hóspedes"}
        </p>
      </div>
    </div>
  );
}

function ArrivalGroup({
  title,
  rows,
  kind,
  mode,
  onMark,
  onRevert,
  onNoShow,
  onSkipCleaning,
  onAlignTime,
  onNote,
  onEditDates,
  onEditTime,
  getPrediction,
  onEditPredictedDate,
  onClearPredicted,
  busyRowId,
  muted,
  cleaningPendingPropIds,
  expandedId: expandedIdProp,
  onExpandedChange,
  compact,
  nextCheckinByProperty,
}: {
  title: string;
  rows: ArrivalRow[];
  kind: "checkin" | "checkout";
  mode: BoardMode;
  onMark: (r: ArrivalRow) => void;
  onRevert?: (r: ArrivalRow) => void;
  /** Marca um card de Check-ins como "Não Compareceu" — só passado quando
   * mode === "checkin" (ver arrivalGroupPropsFor). */
  onNoShow?: (r: ArrivalRow) => void;
  /** "Limpeza não será realizada" — conclui a estadia sem contabilizar valor. */
  onSkipCleaning?: (r: ArrivalRow) => void;
  onAlignTime: (r: ArrivalRow) => void;
  onNote: (r: ArrivalRow, note: string | null) => void;
  onEditDates: (r: ArrivalRow, dates: { checkinDate?: string; checkoutDate?: string | null }) => void;
  onEditTime: (r: ArrivalRow, time: string | null) => void;
  getPrediction?: (r: ArrivalRow) => CardPrediction | null;
  onEditPredictedDate?: (r: ArrivalRow, date: string | null) => void;
  /** Limpa Data + Horário previstos de uma vez (botão de limpar). */
  onClearPredicted?: (r: ArrivalRow) => void;
  /** Só o card em ação fica travado — o restante do quadro segue responsivo. */
  busyRowId?: string | null;
  muted?: boolean;
  cleaningPendingPropIds?: Map<string, "checkout" | "cleaning">;
  /** Controlado de fora (pela coluna do Kanban) quando presente — permite
   * recolher os "Detalhes da operação" ao rolar a coluna. Sem isso, cai de
   * volta pro estado local de sempre. */
  expandedId?: string | null;
  onExpandedChange?: (id: string | null) => void;
  /** Modo "Lista" (pedido explícito) — repassado pra cada ArrivalCard. */
  compact?: boolean;
  /** Rótulo do segundo grupo quando existem atrasados (ex.: "Hoje",
   * "Amanhã"). Sem isto, o grupo se chama "No prazo". */
  restLabel?: string;
  /** propertyId -> próxima chegada do imóvel (fecha a janela da limpeza). */
  nextCheckinByProperty?: Map<string, { date: string; time: string | null }>;
}) {
  // Somente UM card pode ficar com o quadro de detalhes aberto por vez.
  const [localOpenId, setLocalOpenId] = useRestorableState<string | null>(`group:${title}:open`, null);
  const openId = onExpandedChange ? (expandedIdProp ?? null) : localOpenId;
  const setOpenId = onExpandedChange ?? setLocalOpenId;
  // Card que SAIU desta lista (concluído, revertido, mudou de etapa) não deixa a expansão guardada
  // (pedido explícito, 08/11/2026): antes o id ficava salvo e, quando o card voltava (ex.: "Retornar ao
  // status anterior"), ele reaparecia expandido sem ninguém tocar na seta.
  const rowsKey = rows.map((r) => r.logId).join("|");
  useEffect(() => {
    if (openId && !rows.some((r) => r.logId === openId)) setOpenId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId, rowsKey]);
  // Antes esta lista ocupava a largura inteira da seção (fazia sentido um
  // grid responsivo de 2-3 colunas). Agora ArrivalGroup só é usado dentro de
  // colunas estreitas do Kanban (desktop) ou das abas (mobile) — nunca mais
  // com espaço de sobra — por isso virou uma pilha vertical simples. O grid
  // antigo, baseado na largura da JANELA (não do container), fazia os cards
  // se espremerem em várias colunas dentro de uma coluna de ~220px.
  if (rows.length === 0) return null;

  /**
   * ATRASADOS NO TOPO (opção 1 aprovada, 18/09/2026).
   *
   * "checkin atrasado precisa ser prioridade máxima no topo da lista e, se
   * puder colocar algo que mostre ser um checkin atrasado, melhor... isso tem
   * que valer para os demais status também."
   *
   * O "algo que mostre" é o MENOR sinal possível — o cliente recusou as
   * versões com etiqueta e bloco colorido ("muito gritantes"): um rótulo de
   * seção igual ao de "Hoje"/"Amanhã", com a palavra em vermelho. O card não
   * ganha nada novo; a barra lateral dele já fica vermelha quando atrasa e a
   * linha do período já é a cor do estado. O canto superior direito continua
   * sendo o horário previsto — pedido explícito: aquela informação não é
   * substituída por nenhuma outra.
   *
   * A ordem em si vem do servidor (arrival-board.server.ts). Aqui só se
   * separa visualmente, e só quando há os dois grupos: uma lista inteira de
   * atrasados não precisa de rótulo para dizer o óbvio.
   */
  const hojeISO = todayISOSaoPaulo();
  const atrasado = (r: ArrivalRow) => r.status !== "done" && r.date < hojeISO;
  const atrasados = rows.filter(atrasado);
  const noPrazo = rows.filter((r) => !atrasado(r));
  // Os rótulos só aparecem quando há ALGUM card em atraso (pedido explícito,
  // 18/10/2026) e nunca em Concluídos / Não compareceu.
  const cartaoEstadia = (r: ArrivalRow) => (
    <ArrivalCard
      key={r.logId}
      row={r}
      kind={kind}
      mode={mode}
      onMark={onMark}
      onRevert={onRevert}
      onNoShow={onNoShow}
      onSkipCleaning={onSkipCleaning}
      onAlignTime={onAlignTime}
      onNote={onNote}
      onEditDates={onEditDates}
      onEditTime={onEditTime}
      prediction={getPrediction ? getPrediction(r) : null}
      onEditPredictedDate={onEditPredictedDate}
      onClearPredicted={onClearPredicted}
      busy={busyRowId === r.logId}
      expanded={openId === r.logId}
      onToggleExpanded={(open) => setOpenId(open ? r.logId : null)}
      cleaningBlocked={mode === "checkin" ? (cleaningPendingPropIds?.get(r.propertyId) ?? null) : null}
      compact={compact}
      nextCheckinByProperty={nextCheckinByProperty}
    />
  );
  // Limpeza criada manualmente (02/10/2026): não tem estadia por trás, então
  // tem card próprio — ver `ManualCleaningCard`.
  const cartao = (r: ArrivalRow) =>
    r.manual ? <ManualCleaningCard key={r.logId} row={r} /> : cartaoEstadia(r);

  return (
    // gap maior que o "gap-1.5" de antes: dá espaço pro badge de engajamento
    // (fixo no topo de cada card, cortando a borda) sem sobrepor o card
    // anterior.
    <div className={`flex flex-col gap-4 ${atrasados.length > 0 ? "pt-1.5" : ""} ${muted ? "opacity-70" : ""}`}>
      {rows.map(cartao)}
    </div>
  );
}

type BoardMode = "checkin" | "checkout" | "stay" | "cleaning" | "done" | "no_show";
/** Colunas do Kanban: as de sempre + "Futuras" (reservas previstas, 16/10/2026). */
type KanbanTab = BoardMode | "future";

function ArrivalCard({
  row,
  kind,
  mode,
  onMark,
  onRevert,
  onNoShow,
  onSkipCleaning,
  onAlignTime,
  onNote,
  onEditDates,
  onEditTime,
  prediction,
  onEditPredictedDate,
  onClearPredicted,
  busy,
  expanded,
  onToggleExpanded,
  cleaningBlocked,
  compact: compactProp,
  nextCheckinByProperty,
}: {
  row: ArrivalRow;
  kind: "checkin" | "checkout";
  mode: BoardMode;
  onMark: (r: ArrivalRow) => void;
  onRevert?: (r: ArrivalRow) => void;
  /** Marca este card (Check-ins) como "Não Compareceu" — pedido explícito,
   * 05/09/2026: opção no menu "⋮", só nos cards de check-in ainda pendentes. */
  onNoShow?: (r: ArrivalRow) => void;
  /** "Limpeza não será realizada" — conclui sem contabilizar o valor. */
  onSkipCleaning?: (r: ArrivalRow) => void;
  onAlignTime: (r: ArrivalRow) => void;
  onNote: (r: ArrivalRow, note: string | null) => void;
  onEditDates: (r: ArrivalRow, dates: { checkinDate?: string; checkoutDate?: string | null }) => void;
  onEditTime: (r: ArrivalRow, time: string | null) => void;
  /** A previsão que este card exibe/edita — ver CardPrediction. */
  prediction?: CardPrediction | null;
  onEditPredictedDate?: (r: ArrivalRow, date: string | null) => void;
  /** Limpa Data + Horário previstos de uma vez (botão de limpar). */
  onClearPredicted?: (r: ArrivalRow) => void;
  busy: boolean;
  expanded?: boolean;
  onToggleExpanded?: (open: boolean) => void;
  cleaningBlocked?: "checkout" | "cleaning" | null;
  /** Modo "Lista" (pedido explícito): mostra só proprietário, imóvel e os
      botões de ação (bem menores) — some com nome do hóspede, código,
      período, previsto e alertas de reserva. Reaproveita o mesmo card e os
      mesmos handlers; só a apresentação muda. */
  compact?: boolean;
  /** propertyId -> próxima chegada do imóvel (fecha a janela da limpeza). */
  nextCheckinByProperty?: Map<string, { date: string; time: string | null }>;
}) {
  const [noteOpen, setNoteOpen] = useRestorableState(`card:${row.logId}:note`, false);
  const [noteText, setNoteText] = useRestorableState(`card:${row.logId}:noteText`, row.note ?? "");
  // Registros da reserva abertos pelo toque num item do checklist da limpeza.
  const [recordsOpen, setRecordsOpen] = useRestorableState(`card:${row.logId}:records`, false);

  // Silenciar alertas de atraso desta reserva (1h a 24h) — vale para a conta toda.
  const qcCard = useQueryClient();
  const muteFn = useServerFn(upsertArrivalStatus);
  const isMutedNow = !!row.mutedUntil && new Date(row.mutedUntil).getTime() > Date.now();
  const mute = useMutation({
    mutationFn: (hours: number | null) => {
      const logId = /^[0-9a-f-]{36}$/i.test(row.logId) ? row.logId : undefined;
      const reservationId = row.reservationId ?? (row.logId.startsWith("ical:") ? row.logId.slice(5) : null);
      return muteFn({
        data: {
          ...(logId ? { logId } : {}),
          ...(reservationId ? { reservationId } : {}),
          kind,
          mutedUntil: hours ? new Date(Date.now() + hours * 3600_000).toISOString() : null,
        },
      });
    },
    onSuccess: (_d, hours) => {
      const refresh = () =>
        qcCard.invalidateQueries({
          predicate: (q) => q.queryKey[0] === "dash-list",
          refetchType: "active",
        });
      void refresh();
      // "Desfazer" (17/09/2026): volta o silenciamento que existia antes.
      const previous = row.mutedUntil ?? null;
      notifyAction(hours ? `Alertas silenciados por ${hours}h.` : "Alertas reativados.", () => {
        const logId = /^[0-9a-f-]{36}$/i.test(row.logId) ? row.logId : undefined;
        const reservationId = row.reservationId ?? (row.logId.startsWith("ical:") ? row.logId.slice(5) : null);
        void muteFn({
          data: {
            ...(logId ? { logId } : {}),
            ...(reservationId ? { reservationId } : {}),
            kind,
            mutedUntil: previous,
          },
        })
          .then(refresh)
          .catch((e) => toast.error(e instanceof Error ? e.message : "Não foi possível desfazer."));
      });
    },
    onError: () => toast.error("Não foi possível alterar o silenciamento."),
  });

  const guestTime = row.arrivalTimeOverride ?? row.guestArrivalTime;
  // Horário padrão exibido ao lado do período. No check-in, standardTime é o
  // início e standardTimeMax o fim ("15:00 – 23:00"). No checkout os campos
  // são invertidos (standardTime = horário limite / checkout_time,
  // standardTimeMax = horário de abertura / checkout_time_min) — pedido
  // explícito: quando não há horário "a partir de" configurado, mostra
  // "ATÉ <horário limite>" em vez do horário limite sozinho.
  const stdWindow =
    kind === "checkout"
      ? row.standardTime && row.standardTimeMax
        ? `${row.standardTimeMax} – ${row.standardTime}`
        : row.standardTime
          ? `ATÉ ${row.standardTime}`
          : (row.standardTimeMax ?? null)
      : row.standardTime
        ? row.standardTimeMax
          ? `${row.standardTime} – ${row.standardTimeMax}`
          : row.standardTime
        : null;
  // Horário mínimo/máximo na ordem CERTA (min, max), independente de qual
  // campo (`standardTime`/`standardTimeMax`) guarda qual valor pro tipo —
  // ver comentário acima sobre a inversão proposital no checkout. Usado
  // tanto pra detectar divergência quanto pra travar de verdade o seletor de
  // horário logo abaixo (pedido explícito, 04/09/2026: "checkin só pode ser
  // preenchido o horário a partir do horário configurado... checkout pode
  // selecionar até a data/horário limite configurado").
  //
  // Esse piso/teto só faz sentido quando a previsão cai no MESMO dia da
  // reserva confirmada — ele existe pra impedir um horário "impossível"
  // dentro da janela padrão daquele dia. Quando a previsão muda o DIA (só
  // acontece pra chegada depois ou saída antes da data confirmada — o
  // servidor já impede o contrário), o dia deixa de ser o de virada do
  // imóvel e a janela do dia original não se aplica mais: qualquer horário
  // vale. Pedido explícito, 05/09/2026 ("se a reserva é dia 4 a partir das
  // 15h, o hóspede obviamente pode entrar às 11h do dia seguinte").
  const confirmedDateForKind = kind === "checkout" ? row.guestCheckout : row.guestCheckin;
  const predictedDayShifted =
    !!row.arrivalDateOverride && !!confirmedDateForKind && row.arrivalDateOverride !== confirmedDateForKind;
  const effMinTime = predictedDayShifted ? null : kind === "checkout" ? row.standardTimeMax : row.standardTime;
  const effMaxTime = predictedDayShifted ? null : kind === "checkout" ? row.standardTime : row.standardTimeMax;
  const divergent = !!guestTime && !!effMinTime && !isTimeWithin(guestTime, effMinTime, effMaxTime);
  const done = row.status === "done";
  const visualDone = done && mode !== "cleaning" && mode !== "stay";
  // Pedido explícito: a coluna de Limpeza agora espelha TODOS os checkouts
  // do período, não só os já liberados — os que ainda aguardam o check-out
  // do hóspede aparecem aqui também, mas bloqueados (mesmo racional dos
  // outros bloqueios do Kanban: nunca competem com quem já está liberado).
  const awaitingCheckout = mode === "cleaning" && !done;
  const isPendingFill = row.pendingFill;
  // As travas de data da previsão saíram daqui: agora são calculadas POR
  // LADO em `buildPredictionSide` (a chegada trava até um dia antes da
  // saída confirmada; a saída trava na data de saída confirmada). Mantê-las
  // aqui significaria calcular só as do lado deste card, e o tooltip edita
  // os dois.
  const todayISO = todayISOSaoPaulo();
  // "Atrasado" só faz sentido pra uma ação ainda PENDENTE cuja data já
  // passou (ex.: check-in que devia ter acontecido ontem e ninguém marcou).
  // Uma vez concluída (row.status === "done"), a data no passado é só
  // histórico — em "Em Estadia" o check-in sempre tem data passada (é assim
  // que o hóspede está hospedado agora) e isso não é atraso nenhum. Sem essa
  // checagem, todo card que entrava em "Em Estadia" (ou "Em Limpeza", que
  // também segue "ativo" com status done) ficava marcado como atrasado pra
  // sempre, mesmo já concluído. "Data futura" continua podendo aparecer
  // mesmo já concluído (ex.: check-in antecipado pra uma data que ainda não
  // chegou) — esse comportamento não muda.
  const isOverdue = row.date < todayISO && !done;
  const isFuture = row.date > todayISO;
  // Cor do período — substitui as antigas etiquetas "Atrasado"/"Data
  // futura" (removidas a pedido): atrasado sobrepõe qualquer outra cor;
  // fora isso, checkout é laranja, checkin confirmado (Em Estadia) é verde
  // e checkin pendente é azul.
  // A regra vive em card-colors.ts — é o mesmo padrão que os outros cards do
  // sistema passaram a usar (pedido explícito, 08/09/2026).
  // Concluídos / Não compareceu: período e linha "Permitido" em cinza neutro
  // (padrão Kanban, 18/10/2026) — sem laranja/verde/azul de etapa.
  const neutralTone = mode === "done" || mode === "no_show";

  // Trava real do botão "Check-in realizado!": usa a data CONFIRMADA da
  // reserva (`row.guestCheckin`), nunca a prevista (`row.date`, que já pode
  // estar sobrescrita pela previsão de chegada). Uma previsão pra um dia
  // depois da reserva é só uma expectativa registrada pelo anfitrião — ela
  // move o card de dia no dashboard, mas nunca pode impedir marcar o
  // check-in real quando ele de fato acontece (bug real corrigido,
  // 05/09/2026: previsão pra amanhã travava o botão como se a reserva toda
  // fosse amanhã). O indicador visual "data futura" (borda âmbar) e a
  // confirmação de checkout antecipado continuam usando `row.date`
  // normalmente — só esta trava de ação muda.
  const confirmedCheckinFuture = kind === "checkin" && !!row.guestCheckin && row.guestCheckin > todayISO;
  const blockReason = kind === "checkin" && !done && !confirmedCheckinFuture ? (cleaningBlocked ?? null) : null;
  const cleaningBlock = blockReason !== null;
  const blockCheck = (kind === "checkin" && !done && confirmedCheckinFuture) || cleaningBlock;

  // Código da reserva agora é clicável (sem o botão "copiar" ao lado,
  // pedido explícito) — mesmo texto de confirmação do antigo CopyButton.
  const copyReservationCode = async (e: React.MouseEvent, code: string) => {
    e.stopPropagation();
    e.preventDefault();
    try {
      await navigator.clipboard.writeText(code);
      toast.success("Código copiado");
    } catch {
      toast.error("Não foi possível copiar");
    }
  };
  // Botão "voltar para a etapa anterior" — no modo Completo é um botão
  // próprio na fileira de ações; no modo Lista (pedido explícito) vive
  // dentro do menu "⋮" em vez de ocupar mais um ícone.
  // Um card "aguardando check-out" (mirror do checkout ainda não confirmado)
  // não tem o que desfazer aqui — ele nem chegou a virar limpeza de verdade.
  /**
   * Lista + Concluídos/Não Compareceu = card mínimo (pedido explícito,
   * 08/09/2026): "não deve ser apresentada qualquer info que não seja o nome
   * do proprietário, título do anúncio e botões".
   *
   * São as duas listas de ARQUIVO do quadro. Ali ninguém está operando nada:
   * está procurando um card específico para desfazer ou conferir. Período,
   * previsão, nota e alertas de reserva só alongam a linha e atrasam a busca —
   * o histórico completo continua a um clique (ver o popup de histórico).
   *
   * A etiqueta ALERTA é a exceção deliberada, por pedido explícito no mesmo
   * dia: ela aparece em todo e qualquer card, inclusive aqui.
   */
  /**
   * CARD SEMPRE COMPACTO, QUE ABRE NO TOQUE (pedido explícito, 09/09/2026,
   * mockup aprovado).
   *
   * O botão de trocar visualização saiu do sistema. No lugar de uma escolha
   * global entre "Completo" e "Lista" — que obrigava a pessoa a decidir de
   * antemão, para TODOS os cards, quanta informação queria ver —, cada card
   * nasce compacto e abre sozinho quando você toca nele. A escolha deixa de
   * ser uma configuração e passa a ser um gesto, card a card.
   *
   * `compact` continua sendo a mesma variável de antes e continua governando o
   * mesmo conjunto de detalhes; o que mudou é quem a define. A prop recebida
   * (`compactProp`) segue valendo como PADRÃO, e o estado local só a sobrepõe
   * quando a pessoa abre aquele card.
   *
   * O estado NÃO é lembrado entre aberturas da tela: tudo volta compacto.
   * Lembrar significaria reabrir o quadro com metade dos cards expandidos, o
   * que desfaz exatamente o ganho de espaço que motivou a mudança.
   *
   * SÓ 1 CARD ABERTO POR VEZ (pedido explícito, 25/09/2026: "a expansividade
   * pode ser apenas 1 de cada vez, e nao mais de 1 card expandido
   * simultaneamente") — antes cada card guardava seu `openFull` sozinho, sem
   * nenhum dos dois saber do outro, e vários abriam ao mesmo tempo na mesma
   * lista. As props `expanded`/`onToggleExpanded` já existiam prontas (vêm
   * de `ArrivalGroup`, que já tinha o "só 1 por coluna" implementado para
   * outro uso e nunca tinha sido ligado aqui) — o card passa a obedecer o pai
   * quando ele controla, com o estado local como única saída de reserva para
   * quando não há pai controlando. */
  const [localOpenFull, setLocalOpenFull] = useRestorableState(`card:${row.logId}:full`, false);
  const openFull = onToggleExpanded ? (expanded ?? false) : localOpenFull;
  const toggleOpenFull = () => {
    if (onToggleExpanded) onToggleExpanded(!openFull);
    else setLocalOpenFull((v) => !v);
  };
  const compact = openFull ? false : (compactProp ?? true);
  // O "card mínimo" de Concluídos/Não Compareceu SAIU (pedido explícito,
  // 09/10/2026: "os cards de concluídos, não compareceu etc. precisam ser do
  // mesmo estilo dos de check-ins pendentes — todas as mesmas infos no próprio
  // card, e ao clicar em qualquer lugar abre o histórico"). Substitui a regra
  // de 08/09/2026 (card só com proprietário, título e botões).

  /**
   * A ETAPA que a barra lateral pinta. Atraso sobrepõe a fase: uma data que já
   * passou sem a ação feita é o único estado que precisa gritar mais alto que
   * "em que ponto da esteira eu estou".
   */
  const stage: CardStage =
    mode === "done"
      ? "done"
      : mode === "no_show"
        ? "no_show"
        : isOverdue && !visualDone
          ? "late"
          : mode === "cleaning"
            ? "cleaning"
            : mode === "stay"
              ? "stay"
              : mode === "checkout"
                ? "checkout"
                : "checkin";
  // Período na MESMA cor da barra lateral (29/11/2026): as duas leem a etapa do card.
  const periodoColorClass = neutralTone ? "text-muted-foreground" : stageTextClass(stage);

  /**
   * A PREVISÃO que este card mostra e edita — a do que vem A SEGUIR, não a da
   * lista de origem (pedido explícito, 08/09/2026).
   *
   * A diferença aparece em "Em Estadia": o card vem da lista de CHEGADAS, mas
   * a chegada já aconteceu. Editar ali a previsão de check-in de quem já fez
   * check-in não serve para nada — e o caso mais comum da operação é
   * exatamente o oposto: o hóspede está dentro do imóvel e avisa a que horas
   * vai sair. Por isso Em Estadia, Checkouts e Fila de Limpeza mostram a
   * previsão de SAÍDA, e só Chegadas mostra a de chegada.
   *
   * Concluído e Não Compareceu não têm previsão a exibir: não há próxima ação
   * para prever.
   */
  // Concluídos e Não Compareceu passam a ter o MESMO card de Em Estadia, com o
  // ícone de previsão e a linha "Permitido…" (pedido explícito, 16/10/2026).
  const showPrediction = true;
  // SÓ O QUE PERTENCE AO STATUS (pedido explícito, 29/11/2026): na Fila de Limpeza o hóspede já saiu — a coluna
  // "PREVISÃO" (horário de saída informado) sai do card; a janela da limpeza ("Permitido entre…") continua. Como
  // depende só do status, voltar o card para o status anterior traz a coluna de volta. O ajuste do horário segue
  // pelo histórico da reserva (menu "⋮").
  const showPredictionColumn = mode !== "cleaning";
  // CHECK-IN CONFIRMADO (pedido explícito, 26/09/2026): a previsão de
  // CHEGADA some — no card e nos campos — e só a de SAÍDA continua.
  const checkinConfirmed = done || mode === "stay" || mode === "checkout" || mode === "cleaning";
  const rawPrimary = prediction?.primary ?? null;
  const rawSecondary = prediction?.secondary ?? null;
  const dropArrival = checkinConfirmed && rawPrimary?.kind === "checkin";
  const predictionPrimary = dropArrival ? rawSecondary : rawPrimary;
  const predictionSecondary = dropArrival ? null : rawSecondary?.kind === "checkin" && checkinConfirmed ? null : rawSecondary;
  const predictionTime = mode === "done" || mode === "no_show" ? null : (predictionPrimary?.timeValue ?? null);
  const predictionDay = predictionDayLabel(
    predictionPrimary?.dateValue ||
      (predictionPrimary?.kind === "checkout" ? row.guestCheckout : row.guestCheckin) ||
      row.date,
    todayISO,
    predictionPrimary?.timeValue,
    predictionPrimary?.kind,
    // depois da virada do dia, enquanto ainda é madrugada, a chegada continua "nesta madrugada" (G2c)
    (() => {
      const [h, m] = nowHHMMSaoPaulo().split(":").map(Number);
      return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
    })(),
  );
  /**
   * JANELA DA LIMPEZA (pedido explícito, 09/09/2026) — só na Fila de Limpeza.
   *
   * Nos outros cards, "Permitido" é a janela CONTRATUAL daquele lado
   * (chegada ou saída). No card de limpeza essa frase não servia para nada:
   * ela dizia a janela de saída do hóspede que JÁ SAIU. O que a pessoa que vai
   * limpar precisa saber é outra coisa — de que horas até que horas o imóvel
   * está vazio:
   *
   *   início = quando o hóspede sai → horário PREVISTO de saída se alguém
   *            informou um; senão o limite de checkout do imóvel;
   *   fim    = quando o próximo entra → horário PREVISTO de chegada da próxima
   *            reserva se houver; senão o mínimo de check-in do imóvel.
   *
   * Previsão informada sempre ganha do padrão: o padrão é o contrato, a
   * previsão é o que vai acontecer de verdade — e é sobre o que vai acontecer
   * que se organiza uma limpeza.
   */
  const nextCheckin = mode === "cleaning" ? nextCheckinByProperty?.get(row.propertyId) : undefined;
  const cleaningWindow =
    mode === "cleaning"
      ? {
          from: row.arrivalTimeOverride ?? row.propertyCheckoutTime ?? row.standardTime ?? null,
          to: nextCheckin?.time ?? row.propertyCheckinTime ?? null,
        }
      : null;
  const cleaningWindowPhrase = cleaningWindow
    ? cleaningWindow.from && cleaningWindow.to
      ? `entre ${cleaningWindow.from} e ${cleaningWindow.to}`
      : cleaningWindow.from
        ? `a partir das ${cleaningWindow.from}`
        : cleaningWindow.to
          ? `até as ${cleaningWindow.to}`
          : null
    : null;
  const allowedPhrase =
    cleaningWindowPhrase ??
    (predictionPrimary
      ? allowedWindowPhrase(predictionPrimary.kind, predictionPrimary.standardTime, predictionPrimary.standardTimeMax)
      : null);
  /**
   * HISTÓRICO DA RESERVA (pedido explícito, 08/09/2026).
   *
   * Na visão Lista, o clique no próprio card abre a jornada completa — é o
   * gesto natural quando o card mostra pouca coisa. No modo Completo o card
   * está cheio de controles e um clique global roubaria o clique de todos
   * eles, então ali o caminho é o item do menu "⋮". Os dois abrem exatamente
   * a mesma tela.
   *
   * Só identificador real: a chave sintética "ical:<id>" não é um uuid de
   * log — nesses cards a reserva é quem identifica a estadia.
   */
  const [journeyOpen, setJourneyOpen] = useRestorableState(`card:${row.logId}:journey`, false);
  const [priceOpen, setPriceOpen] = useRestorableState(`card:${row.logId}:price`, false);
  const journeyLogId = /^[0-9a-f-]{36}$/i.test(row.logId) ? row.logId : null;
  const journeyReservationId = row.reservationId ?? (row.logId.startsWith("ical:") ? row.logId.slice(5) : null);
  const canOpenJourney = !!journeyLogId || !!journeyReservationId;
  const canRevert = !!onRevert && mode !== "checkin" && !awaitingCheckout;
  /* "Voltar ao status anterior" agora mora só no menu "⋮" (pedido explícito,
     24/09/2026) — antes ganhava um botão próprio na fileira de ações quando
     o card estava aberto (`!compact`), ocupando espaço ao lado de
     concluir/mapa/anexo. Sai da fileira em qualquer estado do card. */
  const showRevertMenuItem = canRevert;
  const revertConfirmLabel =
    mode === "stay" || mode === "checkout"
      ? "Desfazer o check-in e voltar este card para a lista de Check-ins?"
      : mode === "cleaning"
        ? "Desfazer o check-out e voltar este card para a lista de Checkouts?"
        : mode === "no_show"
          ? 'Desfazer o "Não Compareceu" e voltar este card para a lista de Check-ins?'
          : "Reabrir esta estadia e voltar o card para a lista Em Limpeza?";
  // Pedido explícito (07/09/2026): rótulo único e curto, sem o detalhe da
  // lista de destino entre parênteses.
  const revertTitle = "Retornar ao status anterior";
  const suppressToggleUntil = useRef(0);
  const suppressToggle = () => {
    suppressToggleUntil.current = Date.now() + 700;
  };
  const [askConfirm, confirmDialog] = useConfirmDialog();
  const handleRevertClick = async () => {
    const ok = await askConfirm({
      title: `${revertTitle}?`,
      description: revertConfirmLabel,
      confirmLabel: "Retornar",
    });
    // Fechar a confirmação (inclusive tocando fora) não expande o card.
    suppressToggle();
    if (ok) onRevert?.(row);
  };

  // "Não Compareceu" — só faz sentido num card de Check-ins ainda pendente
  // (uma vez que o check-in de verdade acontece, ou o card já está noutra
  // etapa da esteira, a opção não se aplica mais).
  const showNoShowMenuItem = mode === "checkin" && !done && !!onNoShow;
  const handleNoShowClick = () => onNoShow?.(row);

  // "Limpeza não será realizada" — conclui a estadia direto, sem contabilizar
  // o valor da limpeza. Não faz sentido num card ainda aguardando check-out.
  const showSkipCleaningMenuItem = !!onSkipCleaning && !awaitingCheckout;

  // Confirmação quando o check acontece fora do horário/data comum da esteira.
  const [confirmMsg, setConfirmMsg] = useRestorableState<string | null>("OperationWorkspace:ArrivalCard:confirmMsg", null, { perInstance: true });
  function earlyCheckMessage(): string | null {
    if (mode === "stay" && row.guestCheckout && row.guestCheckout > todayISO) {
      return `O checkout desta reserva está previsto para ${fmtDateBR(row.guestCheckout)}. Tem certeza que deseja antecipar o checkout?`;
    }
    if (mode === "checkout" && row.date > todayISO) {
      return `Este checkout está previsto para ${fmtDateBR(row.date)}. Tem certeza que deseja antecipá-lo?`;
    }
    if (mode === "cleaning" && row.guestCheckout && row.guestCheckout > todayISO) {
      return `A estadia só termina em ${fmtDateBR(row.guestCheckout)}. Confirma concluir a limpeza agora?`;
    }
    return null;
  }
  function runMark() {
    const msg = earlyCheckMessage();
    if (msg) {
      setConfirmMsg(msg);
      return;
    }
    onMark(row);
  }

  /**
   * PERÍODO SEMPRE VISÍVEL, card aberto ou recolhido (pedido explícito,
   * 23/09/2026, mockup "Quadrantes v2" — "coloque o período fora da
   * expansividade abaixo do título do imóvel"; estendido a TODA lista em
   * 24/09/2026 — "com o card recolhido", usando o print de Checkouts
   * Pendentes como referência). Antes só valia para Em Estadia; as demais
   * listas (Kanban, Checkouts, Check-ins, Limpeza) só mostravam o período
   * com o card aberto. Agora o bloco sai de dentro do `!compact` para todo
   * mundo — por isso é montado uma vez só, fora da área expansível.
   */
  const periodoBlock = (
    /* PERÍODO + SETA NA MESMA LINHA (pedido explícito, 18/10/2026): a seta
       que ficava numa faixa abaixo do card veio para logo depois das datas.
       Clicar no período OU na seta abre/recolhe o card. Recolhido, as datas
       são texto simples (o clique chega ao card e alterna); aberto, voltam a
       ser editáveis (DateEditor é um botão e, por isso, não alterna). */
    <div className={`flex flex-wrap items-center gap-1.5 text-[11.5px] tabular-nums ${periodoColorClass}`}>
      {openFull ? (
        <>
          <DateEditor
            value={row.guestCheckin}
            disabled={busy || isPendingFill}
            onChange={(v) => onEditDates(row, { checkinDate: v })}
          />
          {row.guestCheckout && (
            <>
              <span>→</span>
              <DateEditor
                value={row.guestCheckout}
                disabled={busy || isPendingFill}
                onChange={(v) => onEditDates(row, { checkoutDate: v })}
              />
            </>
          )}
        </>
      ) : (
        <>
          <span>{row.guestCheckin ? fmtDateBR(row.guestCheckin) : "—"}</span>
          {row.guestCheckout && (
            <>
              <span>→</span>
              <span>{fmtDateBR(row.guestCheckout)}</span>
            </>
          )}
        </>
      )}
      <button
        type="button"
        aria-label={openFull ? "Recolher card" : "Expandir card"}
        aria-expanded={openFull}
        onClick={(e) => {
          e.stopPropagation();
          toggleOpenFull();
        }}
        className="inline-grid size-4 place-items-center rounded text-muted-foreground/70 hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
      >
        <ChevronDown className={`size-3.5 transition-transform duration-200 ${openFull ? "rotate-180" : ""}`} />
      </button>
    </div>
  );

  return (
    <div
      // data-whole-card: usado pelo useWholeCardsMaxHeight quando este card
      // aparece dentro de um popup de indicador (KpiCard) — inofensivo aqui
      // no Kanban, que não usa esse hook.
      data-whole-card
      data-clip-row
      /* Visão Lista: o card inteiro abre o histórico da reserva (pedido
         explícito).
         O guarda abaixo é o que torna isso seguro. O card carrega botões que
         NÃO param a propagação (concluir, mapa, clipe de registros, menu
         "⋮"): sem ele, concluir uma limpeza abriria o histórico junto. Em
         vez de sair espalhando `stopPropagation` por cada controle — que
         alguém esqueceria no próximo botão adicionado —, o contêiner ignora
         qualquer clique que tenha nascido dentro de algo interativo. */
      /* O CLIQUE NO CARD ABRE E FECHA O CARD (pedido explícito, 09/09/2026).
         O guarda abaixo é o que torna isso seguro, e é a parte difícil: o card
         carrega botões que NÃO param a propagação (concluir, mapa, clipe de
         registros, menu "⋮", ícone do chat, código da reserva, o editor de
         previsão). Sem ele, concluir uma limpeza recolheria o card junto.
         Em vez de espalhar `stopPropagation` por cada controle — que alguém
         esqueceria no próximo botão adicionado —, o contêiner ignora qualquer
         clique nascido dentro de algo interativo. A regra passa a valer por
         construção: todo controle novo já nasce protegido.
         (Este guarda é o mesmo que existia para o Histórico da reserva, que
         hoje continua no item do menu "⋮".) */
      onClick={(e) => {
        // Toque "fantasma" logo depois de fechar o menu "⋮" ou a confirmação (ex.: "Retornar ao status
        // anterior") não expande o card (08/11/2026).
        if (Date.now() < suppressToggleUntil.current) return;
        const el = e.target as HTMLElement | null;
        const interactive = el?.closest(
          "button, a, input, select, textarea, label, [role='button'], [role='checkbox'], [data-radix-popper-content-wrapper]",
        );
        if (interactive && interactive !== e.currentTarget) return;
        // 09/10/2026 (2º pedido): o toque em QUALQUER card do Kanban — inclusive
        // Limpeza, Concluídos e Não Compareceu — expande as infos (Hóspede,
        // Cód. Reserva, Permitido…), como nos Check-ins Pendentes. O
        // Histórico da reserva segue no item "Histórico da reserva" do menu "⋮".
        toggleOpenFull();
      }}
      /* MESMO RAIO DE CANTO DAS CÉLULAS DA LIMPEZA (mockup "mesmo ecossistema
         do Dashboard/Limpeza", aprovado 24/09/2026) — 10px, no lugar do
         0.3rem (quase reto) de antes, que destoava do raio de 14px do painel
         que passou a envolver o card (`ArrivalGroupPanel`/`PANEL_SHELL`).
         Fundo quase plano com borda fina (`border border-border bg-muted/20`), no
         lugar do bloco `bg-secondary/70` — que ficava pesado ao lado da
         casca neutra do painel. O acento lateral é a barra de ETAPA: antes só
         existia em "atrasado" e "data futura", agora vale para todas as
         fases. */
      /* SEM `overflow-hidden` (corrigido 08/09/2026): ele cortava exatamente a
         metade de cima da etiqueta ALERTA, que monta sobre a borda superior do
         card de propósito. A barra de etapa não precisa dele — ela já tem o
         próprio `rounded-l`. E `isolate` cria o contexto de empilhamento do
         card, para a etiqueta ficar acima do card de cima sem depender da
         ordem em que os cards aparecem no DOM. */
      className="group relative isolate flex cursor-pointer snap-start flex-col rounded-[12px] border border-border bg-[var(--card-surface)] p-3.5 gap-2 transition-colors hover:bg-[var(--card-surface-hover)]"
    >
      {/* FAIXA "PENDÊNCIAS DE LIMPEZA!" (mockup 13/11/2026): só no card da Fila de Limpeza e só com pendência aberta. */}
      {mode === "cleaning" && <CleaningPendencyStrip row={row} />}
      <CleaningPriceDialog
        open={priceOpen}
        onOpenChange={setPriceOpen}
        logId={journeyLogId}
        reservationId={journeyReservationId}
        title={row.propertyName ?? row.guestName}
        normalCents={row.cleaningPriceNormalCents}
        fullCents={row.cleaningPriceFullCents}
      />
      {journeyOpen && (
        <ReservationJourneyDialog
          open={journeyOpen}
          onOpenChange={setJourneyOpen}
          logId={journeyLogId}
          reservationId={journeyReservationId}
          title={mode === "cleaning" || mode === "done" ? "Detalhes da limpeza" : undefined}
          onOpenRecords={() => { setJourneyOpen(false); setRecordsOpen(true); }}
          guestChat={<PhoneLink phone={row.guestPhone} country={row.guestPhoneCountry} />}
          guestAside={<ExtraGuests guests={row.additionalGuests ?? []} />}
          cleaningEditor={
            mode === "cleaning" ? (
              <CleaningInlineEditor
                row={row}
                onConclude={mode === "cleaning" ? () => { setJourneyOpen(false); onMark(row); } : undefined}
              />
            ) : undefined
          }
          /* As DUAS previsões vão editáveis para o histórico (pedido
             explícito, 08/09/2026). Este é o único lugar do sistema que é
             por RESERVA e não por coluna — então é onde chegada e saída
             convivem sem depender de o card estar na lista certa. */
          predictionEditor={
            prediction ? (
              /* PREVISÃO TOCÁVEL (mockup "Opção C" aprovado, 31/10/2026): na linha de subtítulo do cartão do momento,
                 em âmbar — "Saída prevista 04/11 · 11:00". O próprio texto abre o mesmo editor de sempre. */
              <>
                {[prediction.primary, prediction.secondary]
                  .filter((side): side is PredictionSide => !!side)
                  .filter((side) => (mode === "stay" ? side.kind === "checkout" : mode === "checkin" ? side.kind === "checkin" : true))
                  .map((side) => {
                    const isOut = side.kind === "checkout";
                    const date = side.dateValue || (isOut ? row.guestCheckout : row.guestCheckin) || row.date;
                    const hasValue = !!(side.dateValue || side.timeValue);
                    const ddmm = date ? `${date.slice(8, 10)}/${date.slice(5, 7)}` : "";
                    return (
                      <PredictedEditor
                        key={side.kind}
                        disabled={busy}
                        primary={side}
                        trigger={
                          <button
                            type="button"
                            title={hasValue ? (side.byGuest ? "Informado pelo hóspede · toque para editar" : "Informado pela equipe · toque para editar") : "Toque para informar"}
                            className="ds-editable min-w-0 truncate text-left font-semibold transition-opacity hover:opacity-80"
                          >
                            {hasValue && side.timeValue
                              ? `${isOut ? "Saída" : "Chegada"} prevista ${ddmm} · ${side.timeValue}`
                              : `Informar ${isOut ? "saída" : "chegada"}`}
                          </button>
                        }
                      />
                    );
                  })}
              </>
            ) : null
          }
        />
      )}
      {/* A etiqueta ALERTA saiu da borda superior do card (pedido explícito,
          25/09/2026, com print marcado): "mova o triângulo amarelo para a
          parte demarcada no print 2" — agora mora na fileira de botões, ao
          lado do botão de Check-in/Check-out (ver mais abaixo, perto de
          `mt-auto flex flex-nowrap`), na mesma altura dos demais botões. Ela
          também passou a só aparecer ANTES do check-in ser confirmado
          (pedido explícito, 25/09/2026: "o triangulo deve permanecer visível
          somente até o checkin ser confirmado") — antes aparecia em
          qualquer `mode`, sem condição nenhuma de contexto. */}

      {/* A barra de ETAPA: 3px na borda esquerda, sempre no mesmo lugar. É a
          única informação do card que se lê sem ler — percorrendo uma coluna
          inteira dá para ver em que fase cada reserva está sem parar em
          nenhuma. Substitui as antigas bordas de "atrasado"/"data futura",
          que só existiam em dois casos e deixavam o resto sem sinal. */}
      <span aria-hidden className={`absolute inset-y-0 left-0 w-[3px] rounded-l-[12px] ${stageBarClass(stage)}`} />

      {/* PONTO DE ATRASO (pedido explícito, 18/10/2026, mockup A aprovado): no
          lugar das etiquetas "Atrasados"/"No prazo", cada card atrasado ganha
          um ponto vermelho com onda suave no centro da borda superior. Tocar
          no ponto abre a dica "Atrasado". */}
      {stage === "late" && (
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label="Atrasado"
              title="Atrasado"
              onClick={(e) => e.stopPropagation()}
              className="late-dot absolute left-1/2 top-0 z-[2] grid size-5 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500/50"
            >
              <span aria-hidden className="late-dot__core" />
            </button>
          </PopoverTrigger>
          <PopoverContent
            align="center"
            className="ds-overlay-compact w-auto max-w-[min(18rem,calc(100vw-32px))] px-3 py-2 text-xs leading-snug"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="font-bold text-red-600 dark:text-red-400">Atrasado</p>
            <p className="mt-0.5 text-muted-foreground">
              {kind === "checkout" ? "Checkout" : "Check-in"} previsto para {fmtDateBR(row.date)} e ainda não
              confirmado.
            </p>
          </PopoverContent>
        </Popover>
      )}

      <div className="flex items-start gap-3">
        {/* ds-card-lines: o espaçamento padrão entre linhas de card (styles.css). */}
        <div className="min-w-0 flex-1 ds-card-lines">
          {/* REGRA GLOBAL (29/10/2026): o TÍTULO DO IMÓVEL vem sempre primeiro e a
              linha com o nome do proprietário logo abaixo dele — nunca acima. */}
          {/* Título SEMPRE em 1 linha com reticências (18/10/2026); tocar no
              título cortado mostra o nome completo. */}
          <ClampName text={row.propertyName ?? "Sem nome"} className="ds-card-title leading-tight" />
          <OwnerLine
            name={row.ownerName}
            phone={row.ownerPhone}
            country={row.ownerPhoneCountry}
            phonePosition="adjacent"
          />

          {/* PERÍODO SEMPRE VISÍVEL, card aberto ou recolhido (pedido
              explícito, 24/09/2026: "coloque o período abaixo do título do
              imóvel FORA da expansividade... com o card recolhido"). Valia só
              para "Em Estadia" (23/09/2026); agora vale para toda lista —
              Checkouts, Check-ins, Limpeza — não só quando o card está aberto. */}
          {periodoBlock}
        </div>

        {/* A COLUNA DA PREVISÃO — rótulo, horário, dia. Largura fixa de 78px
            para que os horários fiquem alinhados entre todos os cards: numa
            coluna com quinze reservas eles formam uma coluna própria, que se
            lê de cima a baixo sem parar em cada card.
            Ela inteira é o botão que abre o editor. */}
        {showPrediction && showPredictionColumn && predictionPrimary && (
          <PredictedEditor
            disabled={busy}
            primary={predictionPrimary}
            secondary={predictionSecondary ?? undefined}
            trigger={
              <button
                type="button"
                title="Clique para ajustar a previsão"
                /* SEM previsão (só o ícone de calendário): hover vira NEGRITO,
                   nunca fundo (pedido explícito, 25/09/2026: "ao colocar o
                   mouse em cima do icone calendário... ele deve apenas mudar
                   para negrito e não mostrar um fundo") — por isso o
                   `hover:bg-foreground/[0.05]` só se aplica quando HÁ
                   previsão (texto de horário, onde o destaque de fundo
                   continua fazendo sentido); o `group` deixa o ícone reagir
                   ao hover do botão sem precisar de estado próprio. */
                className={`group shrink-0 rounded-[0.3rem] py-0.5 text-right transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:cursor-not-allowed ${
                  predictionTime ? "w-[78px] px-0.5 hover:bg-foreground/[0.05]" : "w-7"
                }`}
              >
                {/* Com previsão, o rótulo "PREVISÃO" encima o horário. SEM
                    previsão, o rótulo sairia sobrando: "PREVISÃO / NÃO
                    INFORMADA" são três linhas para dizer uma coisa só. Pedido
                    explícito (09/09/2026): vira "SEM PREVISÃO", na mesma
                    tipografia do rótulo. */}
                {predictionTime ? (
                  <>
                    <span className="block text-[8.5px] font-extrabold uppercase leading-tight tracking-[0.12em] text-muted-foreground">
                      Previsão
                    </span>
                    <span className="block font-display text-[16px] font-bold leading-tight tabular-nums text-amber-500 dark:text-amber-400">
                      <span className="ds-editable [text-underline-offset:3px]">{predictionTime}</span>
                    </span>
                  </>
                ) : (
                  // Ícone de calendário no lugar do texto "SEM PREVISÃO"
                  // (pedido explícito, 25/09/2026: "altere 'sem previsao'
                  // para o ícone de um calendário (sem fundo) na mesma
                  // tonalidade"). Mesmo tom que o texto que substitui
                  // (text-muted-foreground/70), sem fundo nem borda.
                  // Alinhado ao meio do nome do proprietário (pedido
                  // explícito, mesmo dia): h-4 é a mesma altura de linha do
                  // text-xs do OwnerLine, e o -mt-0.5 cancela o py-0.5 do
                  // botão, centralizando o ícone com a primeira linha do
                  // card em vez de com o topo do botão. Negrito no hover em
                  // vez de fundo: group-hover:stroke-[2.5] engrossa o traço
                  // (o padrão do Lucide é 2).
                  <span className="-mt-0.5 flex h-4 items-center justify-end">
                    <Calendar className="size-4 text-muted-foreground/70 transition-[stroke-width] group-hover:stroke-[2.5]" />
                  </span>
                )}
                {predictionTime && predictionDay.label && (
                  <span
                    className={`block text-[9px] font-bold uppercase leading-tight tracking-[0.1em] ${
                      predictionDay.tone === "late"
                        ? "text-red-500 dark:text-red-400"
                        : predictionDay.tone === "accent"
                          ? "text-amber-600 dark:text-amber-400"
                          : "text-muted-foreground"
                    }`}
                  >
                    {predictionDay.label}
                  </span>
                )}
                {predictionTime && <ForecastDiff side={predictionPrimary} />}
              </button>
            }
          />
        )}
      </div>
      {/* LINHA DO HÓSPEDE + CÓDIGO NA LARGURA INTEIRA DO CARD (corrigido
          24/09/2026, com o print marcado: "o código de reserva não está
          alinhado à direita"). Ela morava DENTRO da coluna da esquerda, que
          divide a largura com a coluna de 78px da previsão ("SEM PREVISÃO"),
          então o "canto direito" dela parava 78px antes da borda do card — o
          código nunca chegava ao canto de verdade e o nome do hóspede era
          cortado cedo. Agora fica fora dessa coluna: o código encosta na
          mesma margem direita da previsão e dos botões. `-mt-1` mantém o
          mesmo respiro de 4px das outras linhas (o card usa gap-2). */}
      {!compact && (
        <>
          {/* DADOS DO HÓSPEDE — UMA INFORMAÇÃO POR LINHA, COM PONTILHADO
              (pedido explícito, 15/10/2026, mockup "Card — Opção D"
              aprovado). Antes: nome+telefone na mesma linha, código e
              canal/ocupantes em frases soltas, e "Hóspede pendente" quando o
              hóspede ainda não tinha entrado no guia. Agora o quadrante mostra
              TODOS os dados que a conexão com o Airbnb traz — nome, telefone
              (com o ícone de conversa ao lado do nome), código, canal e
              ocupantes — mesmo antes de o hóspede preencher o guia
              (`ident` em `arrival-board.server.ts`). Cada linha: rótulo à
              esquerda, pontilhado, valor em negrito à direita; o bloco avança
              30px para dentro (pedido: "um pouco mais"). Nada de regra de
              negócio mudou: só a apresentação. */}
          {(() => {
            const hasName = !!row.guestName && row.guestName !== row.reservationCode;
            const phoneLabel = row.guestPhone ? formatIntlPhone(row.guestPhone, row.guestPhoneCountry) || row.guestPhone : null;
            const occupants =
              row.guestAdults != null
                ? [
                    `${row.guestAdults} ${row.guestAdults === 1 ? "adulto" : "adultos"}`,
                    row.guestChildren ? `${row.guestChildren} ${row.guestChildren === 1 ? "criança" : "crianças"}` : null,
                    row.guestInfants ? `${row.guestInfants} ${row.guestInfants === 1 ? "bebê" : "bebês"}` : null,
                  ]
                    .filter(Boolean)
                    .join(", ")
                : null;
            const lines: Array<{ key: string; label: string; value: React.ReactNode }> = [];
            if (hasName)
              lines.push({
                key: "guest",
                label: "Hóspede",
                value: (
                  <>
                    {/* Ícone de conversa à ESQUERDA do nome (pedido explícito, 25/10/2026). */}
                    <PhoneLink phone={row.guestPhone} country={row.guestPhoneCountry} />
                    <span className="min-w-0 truncate">{titleCaseName(row.guestName)}</span>
                    <ExtraGuests guests={row.additionalGuests ?? []} />
                  </>
                ),
              });
            if (phoneLabel) lines.push({ key: "phone", label: "Telefone", value: <span className="truncate">{phoneLabel}</span> });
            if (row.reservationCode)
              lines.push({
                key: "code",
                label: "Cód. Reserva",
                value: (
                  <button
                    type="button"
                    onClick={(e) => copyReservationCode(e, row.reservationCode as string)}
                    title="Copiar código da reserva"
                    className="min-w-0 truncate font-mono text-[10px] font-semibold tracking-wide transition-colors hover:text-muted-foreground"
                  >
                    {row.reservationCode}
                  </button>
                ),
              });
            if (row.bookingChannel) lines.push({ key: "channel", label: "Canal", value: <span className="truncate">{row.bookingChannel}</span> });
            if (occupants) lines.push({ key: "occupants", label: "Ocupantes", value: <span className="truncate">{occupants}</span> });
            // Política de cancelamento DA RESERVA (mockup "Selos", 17/10/2026). A linha "Modalidade" saiu dos
            // cards (pedido explícito, 25/10/2026); o dado `bookingModality` continua nos tipos e na IA.
            if (row.cancellationPolicy || row.isNonRefundable) {
              const policyLabel = row.isNonRefundable
                ? "Não reembolsável"
                : POLICY_LABEL[row.cancellationPolicy as string] ?? null;
              if (policyLabel)
                lines.push({
                  key: "cancellation",
                  label: "Cancelamento",
                  value: (
                    <span className="truncate" style={row.isNonRefundable ? { color: "#e8883a" } : undefined}>
                      {policyLabel}
                    </span>
                  ),
                });
            }
            if (lines.length === 0) return null;
            return (
              <div className="-mt-0.5 flex flex-col gap-1 pb-1 pl-[30px] pr-0.5 pt-1">
                {lines.map((l) => (
                  <div key={l.key} className="flex min-w-0 items-baseline gap-[7px] text-[11.5px]">
                    <span className={`shrink-0 ${CARD_MUTED}`}>{l.label}</span>
                    <span
                      aria-hidden
                      className="min-w-3 flex-1 -translate-y-[3px] border-b-[1.5px] border-dotted border-foreground/20"
                    />
                    <span className="flex min-w-0 max-w-[68%] items-center gap-[7px] font-bold text-foreground">{l.value}</span>
                  </div>
                ))}
              </div>
            );
          })()}
        </>
      )}

      {/* "PERMITIDO ENTRE/ATÉ X" — pedido explícito, 24/09/2026, print
          marcado: "a linha 'PERMITIDO ENTRE/ATÉ' precisa estar dentro do
          campo recolhido, abaixo do nome do hospede". Fica FORA do
          fragmento acima (que só existe com o card aberto, `!compact`) para
          continuar aparecendo também com o card recolhido — como já
          acontecia antes — mas agora depois da linha do hóspede/código, não
          antes dela: com o card aberto, o nome do hóspede vem primeiro e
          esta linha fica logo abaixo; com o card recolhido, a linha do
          hóspede nem renderiza e esta cai exatamente onde já ficava (logo
          após o período). Ícone removido e frase alinhada à esquerda, no
          mesmo início do nome do hóspede/"Hóspede pendente" acima (pedido
          explícito, mesma data: "remova o icone ao lado esquerdo... e
          alinhe a frase à esquerda do nome do hospede"). `-mt-1` mantém o
          mesmo respiro de 4px das outras linhas (o card usa gap-2). */}
      {/* Alertas de conferência com a reserva do Airbnb — divergência de datas,
          reserva não encontrada e horário fora da janela padrão, com correção
          em um clique. Some no modo "Lista" (pedido explícito). */}
      {!compact &&
        mode !== "cleaning" &&
        !isPendingFill &&
        (() => {
          const iIn = row.ical.icalCheckin;
          const iOut = row.ical.icalCheckout;
          const dateMismatch =
            row.ical.hasIcal &&
            row.ical.matched &&
            !!iIn &&
            (iIn !== row.guestCheckin || (!!iOut && !!row.guestCheckout && iOut !== row.guestCheckout));
          if (!row.ical.hasIcal) return null;
          const noMatch = !row.ical.matched;
          // Pedido explícito: quando está tudo certo (reserva encontrada e
          // datas batendo) não mostra mais nenhum aviso — a antiga linha
          // "Confirmado via Airbnb" foi removida pra otimizar espaço nos
          // cards. Os alertas acionáveis abaixo continuam aparecendo
          // normalmente quando há algo a corrigir.
          if (!noMatch && !dateMismatch && !divergent) return null;
          return (
            <div className="flex flex-col gap-1.5">
              {noMatch ? (
                <div className="flex items-center gap-1.5 rounded-none border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-700 dark:text-red-400">
                  <AlertTriangle className="size-3 shrink-0" />
                  <span className="min-w-0">Sem reserva correspondente no Airbnb</span>
                </div>
              ) : dateMismatch ? (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-none border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-700 dark:text-amber-400">
                  <span className="inline-flex items-center gap-1 font-medium">
                    <AlertTriangle className="size-3 shrink-0" />
                    Data Divergente Hóspede-Airbnb
                  </span>
                  <span className="tabular-nums">
                    Informada: {fmtDateBR(row.guestCheckin)}
                    {row.guestCheckout ? ` → ${fmtDateBR(row.guestCheckout)}` : ""} · Correta: {fmtDateBR(iIn)}
                    {iOut ? ` → ${fmtDateBR(iOut)}` : ""}
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      onEditDates(row, {
                        checkinDate: iIn,
                        ...(iOut ? { checkoutDate: iOut } : {}),
                      })
                    }
                    className="ml-auto rounded-md border border-amber-500/40 px-2 py-0.5 font-semibold hover:bg-amber-500/20 disabled:opacity-50"
                  >
                    Usar Airbnb
                  </button>
                </div>
              ) : null}

              {divergent && (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-none border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-700 dark:text-amber-400">
                  <span className="inline-flex items-center gap-1">
                    <AlertTriangle className="size-3 shrink-0" />
                    Horário divergente do padrão{stdWindow ? ` (${stdWindow})` : ""}
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onAlignTime(row)}
                    className="ml-auto rounded-md border border-amber-500/40 px-2 py-0.5 font-semibold hover:bg-amber-500/20 disabled:opacity-50"
                  >
                    Alinhar
                  </button>
                </div>
              )}
            </div>
          );
        })()}

      {/* ETIQUETA "CONFIRMADO PELA EQUIPE / PELO HÓSPEDE" REMOVIDA (pedido
          explícito, 16/10/2026): a nota automática de confirmação não aparece
          mais no card (continua no histórico da reserva). Só notas escritas
          pela equipe são exibidas abaixo. */}
      {row.note && !noteOpen && !/^Confirmad[oa] /.test(row.note.trim()) && (
        <button
          type="button"
          onClick={() => {
            setNoteText(row.note ?? "");
            setNoteOpen(true);
          }}
          className="w-full text-left text-xs rounded-lg bg-secondary/40 hover:bg-secondary/60 px-2 py-1.5 flex items-start gap-1.5 transition-colors"
          title="Clique para editar a nota"
        >
          <StickyNote className="size-3.5 mt-0.5 shrink-0" />
          <span className="ds-editable whitespace-pre-wrap flex-1">{row.note}</span>
        </button>
      )}

      {noteOpen && (
        <div className="space-y-2">
          <textarea
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            rows={2}
            maxLength={500}
            placeholder="Nota interna (visível só para sua equipe)"
            className="w-full rounded-lg border border-border bg-background px-2 py-1.5 text-xs"
          />
          <div className="flex items-center justify-between gap-2">
            {row.note ? (
              <button
                onClick={() => {
                  onNote(row, null);
                  setNoteOpen(false);
                  setNoteText("");
                }}
                className="text-xs px-2 py-1 rounded-md text-rose-600 hover:bg-rose-500/10 inline-flex items-center gap-1"
                disabled={busy}
                title="Excluir nota"
              >
                <Trash2 className="size-3.5" /> Excluir
              </button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <button onClick={() => setNoteOpen(false)} className="text-xs px-2 py-1 rounded-md hover:bg-secondary">
                Cancelar
              </button>
              <button
                onClick={() => {
                  onNote(row, noteText.trim() || null);
                  setNoteOpen(false);
                }}
                className="text-xs px-3 py-1 rounded-full bg-gradient-to-br from-brand-purple to-brand-magenta text-white"
                disabled={busy}
              >
                Salvar
              </button>
            </div>
          </div>
        </div>
      )}

      {recordsOpen && <ReservationRecordsDialog open onOpenChange={setRecordsOpen} row={row} mode={mode} />}

      {/* Action row: botão principal em largura total; Maps + menu à direita.
          No modo "Lista" (pedido explícito), os 3 botões encolhem ao máximo
          (altura/ícone reduzidos) sem deixar de funcionar — mesmos handlers,
          só o texto do botão principal some (fica só o ícone, com title). */}
      {/* "CHECK-IN/CHECK-OUT PERMITIDO ENTRE/ATÉ…" (29/10/2026, mockup aprovado):
          fica ABAIXO das informações expandidas e logo acima dos botões (com o
          card recolhido, logo abaixo do período). Cor NEUTRA — a mesma
          (`CARD_MUTED`) do nome do proprietário —, em todos os status. */}
      {showPrediction && allowedPhrase && (
        <div className={`flex items-baseline gap-1 text-[9.5px] font-bold uppercase tracking-wide ${CARD_MUTED}`}>
          {!cleaningWindowPhrase && predictionPrimary && (
            <span>{predictionPrimary.kind === "checkout" ? "Checkout" : "Check-in"}</span>
          )}
          <span>Permitido</span>
          <span className="font-semibold">{allowedPhrase}</span>
        </div>
      )}

      {/* Botões SEMPRE no tamanho/fonte/informação do card "recolhido" (pedido
          explícito, 25/09/2026: "mantenha a mesma altura, tamanho de fontes
          e informação dos botoes com relação a quando o card está
          'recolhido'") — antes cada botão desta fileira crescia quando o
          card era aberto (`compact ? X : Y`); agora essa fileira usa sempre
          o valor de `compact`, independentemente do estado real do card. */}
      <div className="mt-auto flex flex-nowrap items-center gap-1.5">
        {mode === "done" ? (
          <span
            title="Esteira concluída"
            aria-label="Esteira concluída"
            className="inline-flex flex-1 min-w-0 items-center justify-center gap-2 rounded-[0.3rem] bg-muted/40 text-muted-foreground border border-border/60 font-semibold h-7 px-2.5 text-[11px]"
          >
            <CheckCircle2 className="size-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span className="truncate">Concluído</span>
          </span>
        ) : mode === "no_show" ? (
          <span
            title="Hóspede não compareceu"
            aria-label="Hóspede não compareceu"
            className="inline-flex flex-1 min-w-0 items-center justify-center gap-2 rounded-[0.3rem] bg-muted/40 text-muted-foreground border border-border/60 font-semibold h-7 px-2.5 text-[11px]"
          >
            <UserX className="size-3 shrink-0 text-rose-600 dark:text-rose-400" />
            <span className="truncate">Não compareceu</span>
          </span>
        ) : (
          <button
            onClick={() => {
              if (awaitingCheckout) {
                toast.warning(
                  "Hóspede ainda não fez check-out. A limpeza libera assim que o check-out for confirmado.",
                );
                return;
              }
              if (cleaningBlock) {
                const msg =
                  blockReason === "checkout"
                    ? "Hóspede anterior ainda não fez check-out. Conclua o check-out e a limpeza para liberar o novo check-in."
                    : "Limpeza deste imóvel ainda não foi concluída. Finalize a limpeza para liberar o check-in.";
                toast.warning(msg);
                return;
              }
              if (blockCheck) {
                toast.warning(
                  `Check-in confirmado para ${fmtDateBR(row.guestCheckin)}. Só é possível marcar a partir do dia da chegada.`,
                );
                return;
              }
              runMark();
            }}
            disabled={busy || blockCheck || awaitingCheckout}
            aria-label={
              awaitingCheckout
                ? "Aguardando check-out do hóspede"
                : cleaningBlock
                  ? blockReason === "checkout"
                    ? "Check-out anterior pendente neste imóvel"
                    : "Limpeza pendente neste imóvel"
                  : blockCheck
                    ? "Check-in em data futura"
                    : mode === "cleaning"
                      ? "Concluir limpeza"
                      : mode === "stay"
                        ? "Confirmar check-out"
                        : done
                          ? "Reabrir (marcar pendente)"
                          : "Marcar como concluído"
            }
            title={
              awaitingCheckout
                ? "Check-out ainda não confirmado — a limpeza só pode ser marcada depois que o hóspede sair"
                : cleaningBlock
                  ? blockReason === "checkout"
                    ? "Check-out anterior pendente — limpeza precisa ser concluída antes de liberar o check-in"
                    : "Limpeza ainda em andamento — check-in bloqueado"
                  : blockCheck
                    ? `Só é possível marcar a partir de ${fmtDateBR(row.guestCheckin)}`
                    : mode === "cleaning"
                      ? "Concluir limpeza (finaliza a estadia)"
                      : mode === "stay"
                        ? "Confirmar check-out (envia o card para Em Limpeza)"
                        : done
                          ? "Reabrir (voltar para Pendente)"
                          : "Marcar como Concluído"
            }
            className={`flex-1 min-w-0 self-center box-border leading-none inline-flex items-center justify-center gap-2 font-semibold tracking-tight rounded-[7px] transition-all active:scale-[0.99] h-7 max-h-7 min-h-7 px-2.5 text-[11px] ${
              awaitingCheckout
                ? "bg-amber-900/20 text-amber-800 dark:text-amber-600 border border-amber-800/40 cursor-not-allowed"
                : cleaningBlock
                  ? "bg-orange-500/25 text-orange-700 dark:text-orange-400 border border-orange-500/50 cursor-not-allowed"
                  : blockCheck
                    ? "bg-amber-500/20 text-amber-700 dark:text-amber-400 border border-amber-500/40 cursor-not-allowed"
                    : mode === "cleaning" || mode === "stay"
                      ? "bg-emerald-600 text-white hover:bg-emerald-700"
                      : done
                        ? "bg-secondary text-foreground/80 hover:bg-secondary/80"
                        : "bg-emerald-600 text-white hover:bg-emerald-700"
            }`}
          >
            <Check className="size-3 shrink-0" />
            {/* O botão SEMPRE diz o que faz, inclusive na Lista (pedido
                explícito, 08/09/2026). Antes ali ficava só um ✓ ocupando
                60% da largura do card: o maior objeto da tela era também o
                que menos informava. A informação é sempre a versão curta —
                "Check-in" em vez de "Check-in realizado!" — a mesma do card
                recolhido (pedido explícito, 25/09/2026), pra caber sem
                empurrar os três ícones ao lado. */}
            {/* O BOTÃO DIZ A AÇÃO (pedido explícito, 30/09/2026: "alterar os
                nomes dos botões de check para a 'ação' em si... Limpeza ->
                Finalizar limpeza, Check-In -> Concluir Check-In... seguindo a
                mesma regra de reticências quando não couber"). Continua uma
                linha só, com `truncate`: quem cede largura é o texto, nunca os
                ícones ao lado. */}
            <span className="truncate text-[clamp(10px,2.9vw,12px)] tracking-[-0.01em]">
              {awaitingCheckout
                ? "Aguardando Check-Out"
                : mode === "cleaning"
                  ? "Finalizar Limpeza"
                  : mode === "checkout" || mode === "stay"
                    ? "Concluir Check-Out"
                    : done
                      ? "Reabrir"
                      : <><span className="max-[400px]:hidden">Concluir </span>Check-In</>}
            </span>
          </button>
        )}

        {/* Triângulo de alerta de engajamento — ver comentário completo mais
            acima, perto de `stageBarClass`. À DIREITA do botão principal
            (pedido explícito, 25/09/2026, print marcado: "voce colocou o
            triangulo no lado errado, tem que ficar à direita do botao") —
            antes vinha ANTES do botão, empurrando-o pra direita e
            desalinhando o botão do restante do conteúdo do card (que começa
            todo na borda esquerda). Só antes do check-in confirmado, por
            isso mora aqui e não junto aos ícones de Maps/Registros/"⋮", que
            continuam em qualquer `mode`. `shrink-0`: é ele quem fica fixo —
            o botão principal (`flex-1`) é quem cede largura para caber os
            dois. */}
        {mode === "checkin" && (
          <span className="shrink-0">
            <EngagementFlags
              openedGuide={row.openedGuide}
              readInstructions={row.readInstructions}
              hasPasswords={row.hasPasswords}
              viewedPasswords={row.viewedPasswords}
              checkinDone={row.status === "done"}
            />
          </span>
        )}

        {/* Quadrado do responsável pela limpeza (pedido explícito, 29/09/2026):
            já aparece desde o checkout/estadia para direcionar antes; fica à
            DIREITA do triângulo de alerta. */}
        {(mode === "checkout" || mode === "stay" || mode === "cleaning" || mode === "done") && (
          <CleaningProviderAvatar propertyId={row.propertyId} logId={row.logId} reservationId={row.reservationId} />
        )}

        {/* "Voltar ao status anterior" vive só no menu "⋮" (pedido explícito,
            24/09/2026) — nunca mais ganha um botão próprio na fileira de
            ações, aberto ou recolhido (ver showRevertMenuItem /
            handleRevertClick, calculados mais acima). */}

        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          {/* ACESSO (pedido explícito, 01/10/2026): o pino do Maps saiu da
              fileira de TODOS os cards — o mapa agora mora dentro do
              quadrante "Acesso" (`PropertyAccessButton`), no mesmo botão de
              sempre (`PropertyMapsButton`). A chave aparece em todos os
              cards e em todos os status, mesmo sem portão/fechadura/Wi-Fi
              cadastrado, para o mapa nunca ficar inalcançável. */}
          <PropertyAccessButton row={row} />

          {/* "Registros da reserva" (pedido explícito, 07/09/2026): mesmo
              ícone em QUALQUER status — abre a linha do tempo única da
              reserva (foto/vídeo/áudio/arquivo/nota), entre Maps e "⋮". */}
          {/* `compact` fixo em `true` aqui — pedido explícito (25/09/2026):
              a fileira de botões usa sempre o tamanho do card recolhido. */}
          <ReservationRecordsButton row={row} mode={mode} compact />

          {/* Nota + Silenciar juntos num só botão de menu, agora ao lado
                direito do Maps. O menu principal mostra só 2 opções —
                "Adicionar nota" e "Silenciar notificações" — e as 24 opções
                de período ficam escondidas num submenu, só aparecendo ao
                passar/tocar em "Silenciar notificações". */}
          <DropdownMenu
            onOpenChange={(o) => {
              if (!o) suppressToggle();
            }}
          >
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="Mais opções"
                title="Nota interna e alertas"
                className={`grid place-items-center rounded-[7px] size-7 ${
                  isMutedNow
                    ? "border bg-amber-500/15 border-amber-500/50 text-amber-600 dark:text-amber-400"
                    : "border-0 bg-[var(--action-sq-bg)] hover:bg-primary/[0.08]"
                }`}
              >
                <MoreVertical className="size-3.5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-[13rem]">
              {showRevertMenuItem && (
                <DropdownMenuItem onClick={() => void handleRevertClick()} disabled={busy}>
                  <Undo2 className="size-3.5 shrink-0" /> {revertTitle}
                </DropdownMenuItem>
              )}
              {showNoShowMenuItem && (
                <DropdownMenuItem onClick={handleNoShowClick} disabled={busy}>
                  <UserX className="size-3.5 shrink-0" /> {noShowLabel(row)}
                </DropdownMenuItem>
              )}
              {showSkipCleaningMenuItem && (
                <DropdownMenuItem onClick={() => onSkipCleaning?.(row)} disabled={busy}>
                  <Ban className="size-3.5 shrink-0" /> Limpeza não será realizada
                </DropdownMenuItem>
              )}
              {(mode === "cleaning" || mode === "done") && canOpenJourney && (
                <DropdownMenuItem onClick={() => setPriceOpen(true)}>
                  <Banknote className="size-3.5 shrink-0" /> Ajustar valor desta limpeza
                </DropdownMenuItem>
              )}
              {canOpenJourney && (
                <DropdownMenuItem onClick={() => setJourneyOpen(true)}>
                  <History className="size-3.5 shrink-0" /> Histórico da reserva
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={() => setNoteOpen((v) => !v)}>
                <StickyNote className="size-3.5 shrink-0" /> {row.note ? "Editar nota" : "Adicionar nota"}
              </DropdownMenuItem>
              {isMutedNow ? (
                <DropdownMenuItem onClick={() => mute.mutate(null)}>
                  <Bell className="size-3.5 shrink-0" /> Reativar alertas
                </DropdownMenuItem>
              ) : (
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>
                    <BellOff className="size-3.5 shrink-0" /> Silenciar notificações
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent className="sg-elegant-scroll max-h-72 overflow-y-auto min-w-[10rem]">
                    {Array.from({ length: 24 }, (_, i) => i + 1).map((h) => (
                      <DropdownMenuItem key={h} onClick={() => mute.mutate(h)}>
                        <BellOff className="size-3.5 shrink-0" /> Por {h}h
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* FAIXA DE ABRIR/FECHAR — opção "A" do mockup aprovado: um fio de 1px de
          fora a fora e uma seta, nada mais.
          A faixa é um CONVITE, não um controle: quem já sabe que o card abre
          não precisa dela, e quem não sabe descobre no primeiro toque. Peso a
          mais aqui multiplicaria por vinte cards na tela.
          Ela é um `div` e não um `button` de propósito — quem executa o toque é
          o clique do card inteiro. Um botão aqui dentro cairia no guarda de
          elemento interativo e teria que repetir a mesma lógica. O `aria` fica
          no card, que é quem de fato alterna. */}

      {/* Confirmação de check antecipado */}
      <Dialog open={!!confirmMsg} onOpenChange={(o) => !o && setConfirmMsg(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-display text-xl">Confirmar Antecipação</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">{confirmMsg}</p>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setConfirmMsg(null)}
              className="text-xs px-3 py-2 rounded-lg hover:bg-secondary"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmMsg(null);
                onMark(row);
              }}
              className="text-xs px-3 py-2 rounded-full bg-gradient-to-br from-brand-purple to-brand-magenta text-white"
            >
              Confirmar
            </button>
          </div>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </div>
  );
}

/** Soma dias a uma data ISO (YYYY-MM-DD), sem fuso. */
function addDaysISO(iso: string | null | undefined, days: number): string | undefined {
  if (!iso) return undefined;
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return undefined;
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

/**
 * Calendário no MESMO padrão já usado em outros pontos do sistema (ex.:
 * "Prazo" do card de tarefa) — Popover + Calendar do design system, em vez
 * do seletor nativo do navegador (que além de destoar do tema, em alguns
 * ambientes simplesmente parava de abrir depois do primeiro valor
 * escolhido). Pedido explícito, 05/09/2026.
 *
 * A confirmação (`onChange`) só dispara quando o popover FECHA, nunca no
 * clique do dia em si — assim o card não "pula" de lista/ordenação no meio
 * da edição, dando tempo do usuário ajustar também o horário antes da
 * previsão ser efetivamente salva (mesmo pedido). Fechar sem escolher nada
 * não altera o valor.
 */
function DateEditor({
  value,
  disabled,
  onChange,
  min,
  max,
  blankWhen,
  placeholder,
  valueClassName,
}: {
  value: string;
  disabled: boolean;
  onChange: (v: string) => void;
  min?: string;
  max?: string;
  /** Quando o valor for igual a esta data, o campo aparece em branco. */
  blankWhen?: string;
  placeholder?: string;
  /** Classes extras pro texto do valor — usado quando este campo precisa
      seguir a fonte de um rótulo específico (ex.: linha "Previsto"). */
  valueClassName?: string;
}) {
  const [open, setOpen] = useRestorableState("OperationWorkspace:DateEditor:open", false, { perInstance: true });
  const shown = value;
  const blank = !shown || (!!blankWhen && shown === blankWhen);
  const selected = shown ? parseISODateLocal(shown) : undefined;

  // Calendário padrão do sistema (janela "Ir para", 18/11/2026): tocar no dia escolhe e fecha; só então
  // a nova data é gravada — o card não "pula" de lista no meio da escolha.
  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        className={`relative inline-flex items-center cursor-pointer rounded focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:cursor-not-allowed ${blank ? "text-muted-foreground" : ""}`}
        title="Clique para corrigir a data"
      >
        <span className={`tabular-nums ${disabled ? "" : "ds-editable"} ${valueClassName ?? ""}`}>
          {blank ? (placeholder ?? "—") : fmtDateBR(shown)}
        </span>
      </button>
      {/* A janela vive num portal: os cliques nela não podem chegar ao cartão. */}
      <span className="contents" onClick={(e) => e.stopPropagation()}>
      <CalendarWindow
        open={open}
        onOpenChange={setOpen}
        title="Corrigir Data"
        value={selected}
        min={min ? parseISODateLocal(min) : undefined}
        max={max ? parseISODateLocal(max) : undefined}
        onPick={(d) => {
          const iso = dateToISOLocal(d);
          if (iso !== value) onChange(iso);
        }}
      />
      </span>
    </>
  );
}

const TIME_SLOTS = Array.from({ length: 48 }, (_, i) => {
  const h = String(Math.floor(i / 2)).padStart(2, "0");
  const m = i % 2 === 0 ? "00" : "30";
  return `${h}:${m}`;
});

function TimeDropdown({
  value,
  disabled,
  onChange,
  size = "sm",
  min,
  max,
}: {
  value: string | null;
  disabled?: boolean;
  onChange: (v: string | null) => void;
  size?: "sm" | "xs";
  /** Restringe de verdade os horários selecionáveis (inclusive) ao horário
      configurado do imóvel — pedido explícito do cliente (04/09/2026): antes
      só existia um aviso visual (âmbar) depois de já ter escolhido um
      horário fora da janela; agora o horário nem aparece como opção. `null`/
      omitido = sem limite (imóvel sem esse horário configurado). */
  min?: string | null;
  max?: string | null;
}) {
  const slots = useMemo(() => {
    if (!min && !max) return TIME_SLOTS;
    const a = min ? timeToMinutes(min) : -Infinity;
    const b = max ? timeToMinutes(max) : Infinity;
    return TIME_SLOTS.filter((t) => {
      const v = timeToMinutes(t);
      return v >= a && v <= b;
    });
  }, [min, max]);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          onClick={(e) => e.stopPropagation()}
          title={disabled ? "Indisponível" : "Selecionar horário previsto"}
          className={`inline-flex w-auto items-center gap-1 tabular-nums rounded cursor-pointer bg-transparent border-0 p-0 hover:text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:cursor-not-allowed disabled:hover:text-inherit ${size === "xs" ? "text-[10px] uppercase tracking-wider" : "text-sm"}`}
        >
          {/* Mesma fonte do rótulo "Previsto Check-in/Checkout" (pedido
              explícito), mas mantendo a cor branca/foreground quando há
              valor selecionado — só o placeholder continua cinza. */}
          <span className={value ? "font-normal text-foreground" : "font-normal text-muted-foreground"}>
            {value ?? "Horário"}
          </span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="sg-elegant-scroll max-h-64 overflow-y-auto min-w-[6rem] p-1">
        {value && (
          <DropdownMenuItem
            onClick={(e) => {
              e.stopPropagation();
              onChange(null);
            }}
            className="text-xs text-muted-foreground justify-center"
          >
            Limpar
          </DropdownMenuItem>
        )}
        {slots.map((t) => (
          <DropdownMenuItem
            key={t}
            onClick={(e) => {
              e.stopPropagation();
              onChange(t);
            }}
            className={`tabular-nums text-xs justify-center ${value === t ? "bg-accent/10 text-accent font-medium" : ""}`}
          >
            {t}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function timeToMinutes(s: string): number {
  const [h, m] = s.split(":").map(Number);
  return h * 60 + (m || 0);
}

/**
 * DIFERENÇA DA PREVISÃO PARA O HORÁRIO OFICIAL (Lovable #2, 23/10/2026).
 * A lista de horários é livre (24h) e a IA grava o que o hóspede disse; o que
 * avisa a equipe é este rótulo vermelho sob o horário previsto:
 *  · check-in ANTES do início permitido → "-3h" (previsto 12:00, permitido 15:00);
 *  · check-out DEPOIS do limite → "+1h" (previsto 12:00, limite 11:00).
 * Madrugada (00:00 até antes das 05:00, `isDawnTime` — mesma regra da IA desde
 * 06/11/2026) no check-in é chegada TARDIA da noite, não antecipação. Só vale no
 * dia da reserva confirmada.
 * Pura: devolve null quando não há diferença a destacar.
 */
function forecastDiffLabel(
  side: Pick<PredictionSide, "kind" | "timeValue" | "dateValue" | "confirmedDate" | "standardTime"> | null | undefined,
): string | null {
  if (!side?.timeValue || !side.standardTime) return null;
  if (side.dateValue && side.confirmedDate && side.dateValue !== side.confirmedDate) return null;
  if (!/^\d{1,2}:\d{2}/.test(side.timeValue) || !/^\d{1,2}:\d{2}/.test(side.standardTime)) return null;
  const v = timeToMinutes(side.timeValue);
  const std = timeToMinutes(side.standardTime);
  let diff: number;
  if (side.kind === "checkin") {
    if (isDawnTime(side.timeValue)) return null;
    diff = std - v;
  } else {
    diff = v - std;
  }
  if (diff <= 0) return null;
  const h = Math.floor(diff / 60);
  const m = diff % 60;
  const txt = h > 0 ? `${h}h${m ? String(m).padStart(2, "0") : ""}` : `${m}min`;
  return `${side.kind === "checkin" ? "-" : "+"}${txt}`;
}

function ForecastDiff({ side }: { side: Parameters<typeof forecastDiffLabel>[0] }) {
  const label = forecastDiffLabel(side);
  if (!label) return null;
  return (
    <span
      className="block text-red-500 font-bold text-[10px] tabular-nums leading-tight"
      title={side?.kind === "checkin" ? "Antes do check-in permitido" : "Depois do limite de check-out"}
    >
      {label}
    </span>
  );
}

/**
 * Data e horário previstos são dois campos SEPARADOS de novo (pedido
 * explícito, 05/09/2026: "quero que fiquem separados como antes, porém
 * ambos no layout padrão dos tooltips") — cada botão abre seu próprio
 * tooltip (só calendário / só horário, cada um com o mesmo visual dos
 * tooltips padrão do sistema), não mais um painel único com os dois juntos.
 *
 * Mas por baixo dos panos continua sendo UMA ÚNICA sessão de edição
 * (`open`/pendingDate/pendingTime compartilhados): os dois botões só trocam
 * QUAL conteúdo aparece dentro do mesmo Popover (ver `openField`), sem abrir
 * e fechar de verdade um popover por vez. Isso é o que preserva o ajuste
 * anterior (pedido explícito, mesma data): "não é mover depois de fechar o
 * calendário, é mover depois de fechar o TOOLTIP inteiro" — se cada campo
 * tivesse seu próprio Popover independente, fechar o de Data já confirmaria
 * e moveria o card antes do usuário conseguir abrir o de Horário, voltando
 * ao bug original. Nada é gravado (nem o card se move) enquanto QUALQUER um
 * dos dois estiver "aberto" — só quando o usuário clica fora dos dois
 * botões (ou aperta "Concluir"/Esc) é que a data e o horário pendentes são
 * confirmados juntos, numa única leva.
 *
 * O piso/teto do horário reage à data QUE ESTÁ SENDO escolhida (ainda não
 * confirmada) — mesma regra de "dia mudou → sem piso/teto" do card, só que
 * calculada aqui em cima do valor pendente, senão a lista de horários
 * ficaria com a janela do dia errado enquanto o usuário ainda decide.
 */
/**
 * O EDITOR DE PREVISÃO — data e horário, dos DOIS lados da estadia.
 *
 * Pedido explícito (08/09/2026): "o usuário precisa conseguir editar a data +
 * horário da previsão (tanto de checkin quanto de checkout)... e essas duas
 * informações não podem conflitar... porém, cada informação deve ser mostrada
 * no status correto".
 *
 * COMO AS DUAS CONVIVEM SEM CONFLITAR
 *
 * Elas nunca disputam o mesmo campo: `guest_arrival_status` guarda UMA LINHA
 * POR LADO da estadia (`kind` "checkin" e "checkout"), e cada linha tem o seu
 * próprio `arrival_date_override` e `arrival_time_override`. São registros
 * diferentes da mesma reserva. A leitura já é filtrada por lado — a lista de
 * chegadas não enxerga a linha de saída — então "cada uma aparece no status
 * certo" é consequência do modelo, não de uma regra de tela.
 *
 * POR QUE O TOOLTIP TEM OS DOIS, SE O CARD MOSTRA UM
 *
 * Porque quem opera costuma saber os dois de uma vez ("chego dia 8 às 20h e
 * saio dia 14 às 8h"), e o card onde ele está só oferece um. Sem o segundo
 * bloco, registrar a saída exigiria esperar o card mudar de coluna, ou abrir o
 * histórico — dois caminhos mais longos para o caso mais comum. Então: o lado
 * do card vem aberto, o outro fica numa linha recolhida a um clique. Quem só
 * sabe um lado nem percebe que o outro está ali.
 *
 * A MECÂNICA DE CADA BLOCO NÃO MUDOU (regra do projeto: não mexer na estrutura
 * dos tooltips). Continua sendo data + horário no MESMO popover, com o commit
 * acontecendo só quando o popover inteiro fecha — nunca no meio da escolha da
 * data, senão o card se move antes de a pessoa conseguir ajustar o horário
 * (bug real corrigido em 05/09/2026). O que existe agora são DOIS desses
 * blocos, não um bloco diferente.
 */
export type PredictionSide = {
  kind: "checkin" | "checkout";
  /** "Chegada" | "Saída" — o nome que a pessoa lê. */
  label: string;
  /** "" quando não há previsão. */
  dateValue: string;
  timeValue: string | null;
  /** Previsão informada pelo próprio hóspede no guia. */
  byGuest?: boolean;
  /** Data confirmada da reserva neste lado — recalcula piso/teto ao vivo. */
  confirmedDate: string | null;
  dateMin?: string;
  dateMax?: string;
  standardTime: string | null;
  standardTimeMax: string | null;
  onCommit: (date: string | null, time: string | null) => void;
};

function PredictedEditor({
  trigger,
  primary,
  secondary,
  disabled,
}: {
  /** O que abre o editor — hoje, a coluna "PREVISÃO / 20:00 / hoje" do card. */
  trigger: React.ReactElement;
  /** O lado que este card representa: vem aberto. */
  primary: PredictionSide;
  /** O outro lado da mesma estadia — vem sempre visível também (pedido
   * explícito, 24/09/2026), nunca recolhido atrás de um clique extra. */
  secondary?: PredictionSide;
  disabled?: boolean;
}) {
  const [open, setOpen] = useRestorableState("OperationWorkspace:PredictedEditor:open", false, { perInstance: true });
  // Três telas dentro do MESMO popover: o resumo (os dois lados), o
  // calendário e a lista de horários. Trocar de tela nunca confirma nada.
  const [view, setView] = useRestorableState<"summary" | "date" | "time">("OperationWorkspace:PredictedEditor:view", "summary", { perInstance: true });
  const [editing, setEditing] = useRestorableState<"primary" | "secondary">("OperationWorkspace:PredictedEditor:editing", "primary", { perInstance: true });
  const [guestAsk, setGuestAsk] = useState<{ slot: "primary" | "secondary"; field: "date" | "time" } | null>(null);
  const [guestOk, setGuestOk] = useState<Record<"primary" | "secondary", boolean>>({ primary: false, secondary: false });
  // undefined = não tocado nesta sessão (mostra o valor gravado).
  const [pending, setPending] = useState<Record<"primary" | "secondary", { date?: string; time?: string | null }>>({
    primary: {},
    secondary: {},
  });
  /** Qual lado tem o popover de "janela permitida" aberto (mockup aprovado
   * "Quadrante Previsão — layout compacto") — nenhum, um, nunca os dois. */
  const [infoOpenSlot, setInfoOpenSlot] = useState<"primary" | "secondary" | null>(null);

  const sideOf = (slot: "primary" | "secondary") => (slot === "primary" ? primary : secondary);
  const shownDate = (slot: "primary" | "secondary") => {
    const p = pending[slot].date;
    return p !== undefined ? p : (sideOf(slot)?.dateValue ?? "");
  };
  const shownTime = (slot: "primary" | "secondary") => {
    const p = pending[slot].time;
    return p !== undefined ? p : (sideOf(slot)?.timeValue ?? null);
  };

  function reset() {
    setPending({ primary: {}, secondary: {} });
    setView("summary");
    setEditing("primary");
    setInfoOpenSlot(null);
    setGuestAsk(null);
    setGuestOk({ primary: false, secondary: false });
  }

  /** Grava os dois lados de uma vez — só o que de fato mudou. */
  function closeAndCommit() {
    (["primary", "secondary"] as const).forEach((slot) => {
      const side = sideOf(slot);
      if (!side) return;
      const finalDate = pending[slot].date !== undefined ? pending[slot].date || null : side.dateValue || null;
      const finalTime = pending[slot].time !== undefined ? (pending[slot].time ?? null) : (side.timeValue ?? null);
      const dateChanged = finalDate !== (side.dateValue || null);
      const timeChanged = finalTime !== (side.timeValue ?? null);
      if (dateChanged || timeChanged) side.onCommit(finalDate, finalTime);
    });
    reset();
    setOpen(false);
  }

  function openPicker(slot: "primary" | "secondary", field: "date" | "time", force = false) {
    if (disabled) return;
    // Previsão informada pelo hóspede: confirma antes de mexer (26/09/2026).
    if (!force && sideOf(slot)?.byGuest && !guestOk[slot]) {
      setGuestAsk({ slot, field });
      return;
    }
    setGuestAsk(null);
    setEditing(slot);
    setView(field);
  }

  const active = sideOf(editing);
  const activeDate = shownDate(editing);
  const activeTime = shownTime(editing);
  // Mesma frase "Permitido entre/até X" da SideBlock, mas para o lado que
  // está aberto nas telas de Data/Horário (mockup "Quadrantes v2").
  const activeJanela = active ? allowedWindowPhrase(active.kind, active.standardTime, active.standardTimeMax) : null;
  // Pílula colorida por lado (Saída/Chegada), igual à do card e ao ponto
  // colorido do resumo — reaproveitada no chip dos cabeçalhos de Data e
  // Horário (à DIREITA do título — isso continua com fundo, é um chip de
  // texto, não um ícone).
  const kindPillClass = (kind: "checkin" | "checkout") =>
    kind === "checkout" ? "bg-amber-500/15 text-amber-500 dark:text-amber-400" : "bg-sky-500/15 text-sky-500 dark:text-sky-400";
  /**
   * Cor do ícone de info, SEM fundo (pedido explícito, 24/09/2026: "o icone
   * ao lado esquerdo dos titulos não pode ter o fundo, somente o ícone na
   * respectiva cor"). Antes reaproveitava `kindPillClass` inteiro (fundo +
   * cor) no botão "i" — o fundo saiu, a cor do ícone ficou.
   */
  const kindIconColorClass = (kind: "checkin" | "checkout") =>
    kind === "checkout" ? "text-amber-500 dark:text-amber-400" : "text-sky-500 dark:text-sky-400";

  const selected = activeDate ? parseISODateLocal(activeDate) : undefined;
  const minDate = active?.dateMin ? parseISODateLocal(active.dateMin) : undefined;
  const maxDate = active?.dateMax ? parseISODateLocal(active.dateMax) : undefined;

  const timeSlots = useMemo(() => {
    /**
     * LISTA LIVRE DE 24H (Lovable #2, 23/10/2026). Antes havia uma folga de 3h
     * ao redor da janela do imóvel (`SLACK_MIN`, 09/09/2026); agora qualquer
     * horário pode ser escolhido — a equipe registra o que o hóspede pediu,
     * e o card destaca em vermelho a diferença para o horário oficial
     * (`forecastDiffLabel`). A janela segue como referência na frase
     * "Permitido: entre X e Y".
     */
    return TIME_SLOTS;
  }, []);

  /**
   * Um lado no resumo — LAYOUT COMPACTO (mockup aprovado "Quadrante Previsão
   * — layout compacto"): tudo numa linha só — o selo do lado vira um botão
   * de info ("i"), o nome, e Data/Horário colados à direita, no lugar do
   * título sozinho em cima e os dois campos ocupando a largura toda embaixo.
   * A janela permitida ("Permitido entre/até X") deixa de ficar sempre
   * escrita e passa a um popover que só aparece ao tocar o "i" — mesma
   * informação, sem gastar altura o tempo todo.
   */
  function SideBlock({ slot }: { slot: "primary" | "secondary" }) {
    const side = sideOf(slot);
    if (!side) return null;
    const d = shownDate(slot);
    const t = shownTime(slot);
    const janela = allowedWindowPhrase(side.kind, side.standardTime, side.standardTimeMax);
    const infoOpen = infoOpenSlot === slot;
    return (
      <div className="relative flex flex-col gap-2">
        <div className="relative flex items-center gap-2">
        <button
          type="button"
          disabled={!janela}
          onClick={(e) => {
            e.stopPropagation();
            setInfoOpenSlot((cur) => (cur === slot ? null : slot));
          }}
          aria-label={`Ver janela permitida de ${side.label.toLowerCase()}`}
          className={`grid size-7 shrink-0 place-items-center rounded-[9px] transition-opacity disabled:opacity-40 ${kindIconColorClass(side.kind)}`}
        >
          <Info className="size-[15px]" strokeWidth={2} />
        </button>
        {infoOpen && janela && (
          <div className="absolute left-0 top-[34px] z-20 whitespace-nowrap rounded-[10px] border border-border bg-popover px-2.5 py-2 shadow-lg">
            <span className="inline-flex items-center gap-1.5 text-[9.5px] font-extrabold uppercase tracking-[0.06em] text-amber-500 dark:text-amber-400">
              {/* Vão de 1 gap flex, não texto+espaço (corrigido 24/09/2026) —
                  mesma correção do card do Kanban/tooltips. */}
              <span className="inline-flex items-baseline gap-1">
                <span>Permitido</span>
                <span className="font-bold">{janela}</span>
              </span>
            </span>
          </div>
        )}
        <span className="text-[13px] font-semibold">{side.label}</span>
        {side.byGuest && (
          <span className="rounded-full bg-primary/12 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.06em] text-primary">
            Informado pelo hóspede
          </span>
        )}
        </div>
        <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={(e) => {
            e.stopPropagation();
            openPicker(slot, "date");
          }}
          className="flex h-9 min-w-0 w-full items-center justify-center gap-1.5 rounded-[9px] border border-border bg-[var(--panel-well)] px-2 text-[12px] font-semibold tabular-nums hover:border-accent/50 disabled:opacity-50"
        >
          <CalendarRange className="size-3.5 shrink-0 text-muted-foreground" />
          <span className={d ? "" : "text-muted-foreground"}>{d ? fmtDateBR(d) : "Data"}</span>
        </button>
        {/* Largura FIXA nos dois botões (pedido explícito, 24/09/2026, print
            marcado: "os campos data e horário não estão alinhados") — sem
            isso, o botão de Data encolhe para o texto "Data" (curto) ou
            cresce para "22/09/2026" (mais largo), e o de Horário faz o mesmo
            entre "Horário" e "23:00": a coluna de cada campo passava a
            começar num X diferente entre Chegada e Saída, mesmo com os dois
            lados alinhados à direita. Com largura fixa, as duas colunas
            (Data e Horário) ficam sempre no mesmo lugar nas duas linhas. */}
        <button
          type="button"
          disabled={disabled}
          onClick={(e) => {
            e.stopPropagation();
            openPicker(slot, "time");
          }}
          className="flex h-9 min-w-0 w-full items-center justify-center gap-1.5 rounded-[9px] border border-border bg-[var(--panel-well)] px-2 text-[12px] font-semibold tabular-nums hover:border-accent/50 disabled:opacity-50"
        >
          <Clock3 className="size-3.5 shrink-0 text-muted-foreground" />
          <span className={t ? "" : "text-muted-foreground"}>{t ?? "Horário"}</span>
        </button>
      </div>
        {guestAsk?.slot === slot && (
          <div className="rounded-[10px] border border-primary/30 bg-primary/[0.08] p-2.5">
            <p className="text-[11.5px] font-medium leading-snug">
              Esta previsão foi informada pelo hóspede. Deseja alterar mesmo assim?
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setGuestAsk(null);
                }}
                className="h-8 rounded-[8px] bg-foreground/[0.06] text-[11px] font-bold"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  const f = guestAsk.field;
                  setGuestOk((o) => ({ ...o, [slot]: true }));
                  openPicker(slot, f, true);
                }}
                className="h-8 rounded-[8px] bg-gradient-to-r from-brand-purple to-brand-magenta text-[11px] font-bold text-white"
              >
                Alterar
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) {
          reset();
          setOpen(true);
          return;
        }
        // CLICAR FORA VOLTA UMA JANELA (26/09/2026): dentro de Data/Horário,
        // o clique fora volta para o resumo da Previsão, não fecha tudo.
        if (view !== "summary") {
          setView("summary");
          return;
        }
        closeAndCommit();
      }}
    >
      <PopoverTrigger asChild disabled={disabled}>
        {trigger}
      </PopoverTrigger>
      {/* CALENDÁRIO/HORÁRIOS SEMPRE INTEIROS (pedido explícito, 26/09/2026):
          ancorados no topo da tela, e não no botão do card — perto do botão
          não sobra altura nem em cima nem embaixo e o calendário era cortado. */}
      {open && view !== "summary" && (
        <PopoverAnchor asChild>
          <span aria-hidden className="pointer-events-none fixed left-1/2 top-3 size-0" />
        </PopoverAnchor>
      )}

      {/*
       * CASCA "GRAFITE QUENTE" (mockup "Quadrantes v2" aprovado, 23/09/2026):
       * as 3 telas deste popover (resumo/data/horário) passam a usar o
       * mesmo painel dos quadrantes de Filtros — `FILTER_PANEL_CLASS_ELEVATED`
       * (um tom mais claro, `--panel-2`, por abrir por cima do diálogo "Em
       * Estadia") — com `FilterRootHeader`/`FilterScreenHeader` no lugar dos
       * cabeçalhos avulsos de antes. Nada do estado (view/editing/pending),
       * das regras de horário (folga de 3h, dia trocado) ou dos handlers
       * (openPicker/closeAndCommit) muda — só a apresentação.
       */}
      {view === "summary" ? (
        <PopoverContent
          align="end"
          sideOffset={FILTER_PANEL_OFFSET}
          collisionPadding={FILTER_PANEL_COLLISION}
          className={`${FILTER_PANEL_CLASS_ELEVATED} w-[300px]`}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between gap-2 border-b border-[var(--panel-div)] px-3.5 py-3">
            <span className="ds-eyebrow text-muted-foreground">Previsão</span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setPending((prev) => ({ ...prev, [editing]: { date: "", time: null } }));
              }}
              className="text-[11px] font-semibold text-foreground/70 transition-colors hover:text-foreground"
            >
              Limpar
            </button>
          </div>
          <div className="border-b border-[var(--panel-div)] px-3.5 py-3">
            <SideBlock slot="primary" />
          </div>
          {/* Saída (lado secundário) SEMPRE com os campos de Data/Horário já
              visíveis (pedido explícito, 24/09/2026: "não está com os campos
              de data e hora aparecendo já de imediato") — antes vinha
              recolhida numa linha "sem previsão >" e só abria o formulário
              completo ao ser tocada. Mesmo `SideBlock` da Chegada, então os
              dois lados saem sempre com o mesmo tamanho e alinhamento. */}
          {secondary && (
            <div className="px-3.5 py-3">
              <SideBlock slot="secondary" />
            </div>
          )}
          <div className="flex items-center justify-end border-t border-[var(--panel-div)] px-3.5 py-3">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                closeAndCommit();
              }}
              className="ds-surface h-8 bg-gradient-to-br from-brand-purple to-brand-magenta px-4 text-[12px] font-bold text-white"
            >
              Concluir
            </button>
          </div>
        </PopoverContent>
      ) : view === "date" ? (
        <FitPopoverContent
          align="center"
          sideOffset={FILTER_PANEL_OFFSET}
          className={`${FILTER_PANEL_CLASS_ELEVATED} w-[300px]`}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Padrão "Ir para" (18/11/2026): os botões rápidos desta janela ficam ao lado do título. */}
          <FilterScreenHeader
            icon={CalendarRange}
            title="Data Prevista"
            onBack={() => setView("summary")}
            shortcuts={(() => {
              const today = parseISODateLocal(todayISOSaoPaulo());
              const quick = [
                { label: "Hoje", d: today },
                { label: "Amanhã", d: new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1) },
              ];
              return quick.map((q) => {
                const ok = !(minDate && q.d < minDate) && !(maxDate && q.d > maxDate);
                const iso = dateToISOLocal(q.d);
                const on = !!selected && dateToISOLocal(selected) === iso;
                return (
                  <button
                    key={q.label}
                    type="button"
                    disabled={!ok}
                    onClick={() =>
                      setPending((prev) => ({ ...prev, [editing]: { ...prev[editing], date: iso } }))
                    }
                    className={`whitespace-nowrap rounded-full px-2 py-[5px] text-[11px] font-semibold transition-colors disabled:opacity-40 ${
                      on ? "bg-accent/[0.14] text-accent" : "bg-foreground/[0.06] text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {q.label}
                  </button>
                );
              });
            })()}
          />
          {activeJanela && (
            <div className="px-3.5 pt-2.5">
              <span className="text-[9.5px] font-extrabold uppercase tracking-[0.06em] text-amber-500 dark:text-amber-400">
                {/* Vão de 1 gap flex, não texto+espaço (corrigido 24/09/2026). */}
                <span className="inline-flex items-baseline gap-1">
                  <span>Permitido</span>
                  <span className="font-bold">{activeJanela}</span>
                </span>
              </span>
            </div>
          )}
          {/* Calendário de DATA ÚNICA no desenho do "Período" dos Filtros
              (mockup aprovado, 24/09/2026): atalhos Hoje / Amanhã / Depois de
              amanhã, setas próprias, dia escolhido em círculo cheio. A `key`
              reabre sempre no mês do dia escolhido do lado em edição. */}
          <FilterDateCalendar
            key={`${editing}-${activeDate}`}
            hideQuick
            value={selected}
            today={parseISODateLocal(todayISOSaoPaulo())}
            min={minDate}
            max={maxDate}
            onChange={(d) =>
              setPending((prev) => ({
                ...prev,
                [editing]: { ...prev[editing], date: dateToISOLocal(d) },
              }))
            }
          />
          {/* Resumo do que está selecionado — a confirmação de verdade só
              acontece ao fechar o popover (closeAndCommit), como sempre. */}
          <div className="px-3.5 pb-3.5">
            <div className="flex flex-col gap-0.5 rounded-[10px] bg-accent/[0.14] px-2.5 py-2">
              <span className="text-[9.5px] font-bold uppercase tracking-[0.04em] text-accent">
                {active?.kind === "checkout" ? "Saída prevista" : "Chegada prevista"}
              </span>
              <span className="text-[13px] font-bold text-foreground">
                {activeDate
                  ? format(parseISODateLocal(activeDate), "dd/MM · EEEE", { locale: ptBR }).replace("-feira", "")
                  : "Nenhuma data escolhida"}
              </span>
            </div>
          </div>
        </FitPopoverContent>
      ) : (
        <PopoverContent
          align="center"
          sideOffset={FILTER_PANEL_OFFSET}
          collisionPadding={FILTER_PANEL_COLLISION}
          className={`${FILTER_PANEL_CLASS_ELEVATED} w-[300px]`}
          onClick={(e) => e.stopPropagation()}
        >
          <FilterScreenHeader
            icon={Clock3}
            title="Horário previsto"
            onBack={() => setView("summary")}
            right={
              active ? (
                <span className={`rounded-full px-2 py-[3px] text-[10.5px] font-bold ${kindPillClass(active.kind)}`}>
                  {active.label}
                </span>
              ) : undefined
            }
          />
          {activeJanela && (
            <div className="px-3.5 pt-2.5">
              <span className="text-[9.5px] font-extrabold uppercase tracking-[0.06em] text-amber-500 dark:text-amber-400">
                {/* Vão de 1 gap flex, não texto+espaço (corrigido 24/09/2026). */}
                <span className="inline-flex items-baseline gap-1">
                  <span>Permitido</span>
                  <span className="font-bold">{activeJanela}</span>
                </span>
              </span>
            </div>
          )}
          <div className="grid grid-cols-4 gap-1.5 px-3.5 py-3">
            {timeSlots.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setPending((prev) => ({ ...prev, [editing]: { ...prev[editing], time: t } }))}
                className={`h-8 rounded-[9px] text-[12px] font-semibold tabular-nums ${
                  activeTime === t
                    ? "bg-accent/[0.14] text-accent shadow-[inset_0_0_0_1px_oklch(0.69_0.24_330_/_0.45)]"
                    : "bg-[var(--panel-well)] text-foreground/85 hover:bg-foreground/[0.06]"
                }`}
              >
                {t}
              </button>
            ))}
          </div>
          <div className="flex items-center justify-between border-t border-[var(--panel-div)] px-3.5 py-2.5">
            <button
              type="button"
              onClick={() => setPending((prev) => ({ ...prev, [editing]: { ...prev[editing], time: null } }))}
              className="text-[11px] font-semibold text-foreground/70 transition-colors hover:text-foreground"
            >
              Limpar horário
            </button>
          </div>
        </PopoverContent>
      )}
    </Popover>
  );
}

/**
 * O DIA da previsão, em palavra quando dá — "hoje", "amanhã", "ontem" — e na
 * data cheia quando não dá.
 *
 * Existe porque um horário sozinho é ambíguo: "20:00" de que dia? A previsão
 * tem data própria (`arrival_date_override`), separada do horário, e ela pode
 * cair num dia diferente do da reserva — o hóspede avisa que só chega amanhã,
 * a saída é antecipada. Sem esta linha, o card mostraria um horário sem dizer
 * de quando ele é.
 *
 * Pedido explícito (08/09/2026): quando é HOJE — o caso da maioria dos cards —
 * a palavra fica apagada, porque uma informação que se repete em quinze cards
 * seguidos deixa de ser lida. Qualquer outro dia ganha destaque, e um dia que
 * já passou fica vermelho: é exceção, e é o que precisa ser visto.
 */
/**
 * A JANELA PERMITIDA do imóvel, em frase.
 *
 * Pedido explícito (08/09/2026): "PERMITIDO: ENTRE 15H00 E 23H00". Antes o
 * horário padrão aparecia sem nome nenhum, e quem não conhecia a tela não
 * sabia o que aquele segundo horário significava.
 *
 * A ordem dos campos é invertida no checkout de propósito — é assim que o
 * cadastro do imóvel guarda: `standardTime` é o horário LIMITE de saída e
 * `standardTimeMax` o de abertura.
 */
function allowedWindowPhrase(
  kind: "checkin" | "checkout",
  standardTime: string | null,
  standardTimeMax: string | null,
): string | null {
  const min = kind === "checkout" ? standardTimeMax : standardTime;
  const max = kind === "checkout" ? standardTime : standardTimeMax;
  if (min && max) return `entre ${min} e ${max}`;
  if (min) return `a partir das ${min}`;
  if (max) return `até as ${max}`;
  return null;
}

function isTimeWithin(t: string, min: string, max: string | null): boolean {
  const v = timeToMinutes(t);
  const a = timeToMinutes(min) - 30;
  const b = (max ? timeToMinutes(max) : timeToMinutes(min) + 60) + 30;
  /**
   * MESMA virada de noite do seletor de horário logo abaixo (corrigido
   * 24/09/2026): no checkout, `min` (horário de abertura, ex.: 23:00) pode
   * ser MAIOR que `max` (horário limite, ex.: 15:00) em minutos-desde-meia-
   * noite. Sem tratar a virada, `a > b` fazia esta função devolver `false`
   * para QUALQUER horário informado pelo hóspede — todo checkout com janela
   * virada acendia o aviso "Horário divergente do padrão" mesmo quando o
   * horário estava certinho dentro da janela.
   */
  return a > b ? v >= a || v <= b : v >= a && v <= b;
}


/** Escolha do tipo de limpeza: Normal em destaque e pré-selecionada. */
function CleaningTypeChooser({
  row,
  onConfirm,
}: {
  row: ArrivalRow;
  onConfirm: (t: "normal" | "completa" | undefined) => void;
}) {
  const hasNormal = (row.cleaningPriceNormalCents ?? 0) > 0;
  const hasCompleta = (row.cleaningPriceFullCents ?? 0) > 0;
  // Só abre com os dois tipos cadastrados (ver `cleaningAdvanceDecision`).
  const [choice, setChoice] = useState<"normal" | "completa">(hasNormal ? "normal" : "completa");
  const opts: Array<{ key: "normal" | "completa"; label: string; cents: number; note?: string }> = [];
  if (hasNormal) opts.push({ key: "normal", label: "Limpeza normal", cents: row.cleaningPriceNormalCents ?? 0 });
  if (hasCompleta)
    opts.push({
      key: "completa",
      label: "Limpeza completa",
      cents: row.cleaningPriceFullCents ?? 0,
      note: "Entra no custo após aprovação do gestor",
    });
  return (
    <div className="space-y-3">
      <div role="radiogroup" className="space-y-2">
        {opts.map((o) => {
          const active = choice === o.key;
          const primary = o.key === "normal";
          return (
            <button
              key={o.key}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setChoice(o.key)}
              className={`flex w-full min-w-0 items-center gap-3 rounded-[0.6rem] border px-3 py-2.5 text-left transition-colors ${
                active
                  ? primary
                    ? "border-primary bg-primary/10"
                    : "border-foreground/40 bg-muted/40"
                  : "border-border/60 hover:bg-muted/30"
              }`}
            >
              <span
                className={`grid size-4 shrink-0 place-items-center rounded-full border ${
                  active ? (primary ? "border-primary" : "border-foreground/60") : "border-border"
                }`}
              >
                {active && <span className={`size-2 rounded-full ${primary ? "bg-primary" : "bg-foreground/70"}`} />}
              </span>
              <span className="min-w-0 flex-1">
                <span className={`block text-[13.5px] font-semibold ${active && primary ? "text-primary" : ""}`}>
                  {o.label}
                </span>
                {o.note && <span className="block text-[11px] text-muted-foreground">{o.note}</span>}
              </span>
              <span className="shrink-0 text-[13px] font-semibold tabular-nums">{centsToBRL(o.cents)}</span>
            </button>
          );
        })}
      </div>
      <Button type="button" className="w-full" onClick={() => onConfirm(choice)}>
        Confirmar
      </Button>
    </div>
  );
}
