import { OwnerLine } from "@/components/dashboard/OwnerLine";
import { cn } from "@/lib/utils";
import { TELA_CHEIA_CLASS } from "@/lib/tela-cheia";
import { SearchActionRow } from "./SearchActionRow";
import { searchScore } from "@/lib/search-score";
import { createContext, forwardRef, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Camera,
  Check,
  CircleAlert,
  ChevronRight,
  FileText,
  Loader2,
  Mic,
  LayoutGrid,
  List,
  SlidersHorizontal,
  Filter,
  StickyNote,
  Video,
  Maximize2,
  Play,
  Trash2,
  Download,
  Tag,
  Layers,
  Building2,
  ListChecks,
  CalendarRange,
  Users,
  User,
  CalendarDays,
} from "lucide-react";
import { toast } from "sonner";
import { useUndoableRecordDelete } from "@/hooks/useUndoableRecordDelete";
import { useRealtimeInvalidate } from "@/hooks/useRealtimeInvalidate";
import { notifyAction } from "@/components/UndoActionBar";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PropertyCover } from "@/components/ds/PropertyCover";
import { PropertyPendingWindow, RecurrenceChip, useRecurrences } from "@/components/dashboard/RecurrencePanels";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  FILTER_PANEL_CLASS,
  FILTER_PANEL_OFFSET,
  FilterCountBadge,
  FilterMenuRow,
  FilterPeriodCalendar,
  FilterPeriodScreenHeader,
  FitPopoverContent,
  FilterMultiSelect,
  FilterOptionRow,
  FilterRootHeader,
  FilterScreenHeader,
  FilterToggleRow,
} from "@/components/dashboard/filter-panel";
import { PeriodQuickFilterButton } from "@/components/dashboard/PeriodQuickFilterButton";
import { useImpersonation } from "@/hooks/useImpersonation";
import type { DateRange } from "react-day-picker";

type PeriodRange = { start: string; end: string };
function todayISOSaoPaulo(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}
function isoToDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}
function dateToISO(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function fmtDDMM(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}
import {
  PANEL_SHELL,
  ACTION_BAR,
  ACTION_SEGMENT,
  ACTION_BUTTON_TONE,
  ACTION_ICON,
} from "@/components/dashboard/panel-chrome";
import { PhoneActionButton } from "@/components/PhoneActionButton";
import { formatIntlPhone } from "@/lib/masks";
import { OperationShell } from "@/components/dashboard/OperationWorkspace";
import { OverlayChip, OverlayHeader } from "@/components/ds/OverlayHeader";

/** Data (AAAA-MM-DD) no fuso de São Paulo. */
function spDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}
import { AudioPlayer } from "@/components/dashboard/ReservationRecords";
import { MediaLightbox } from "@/components/dashboard/MediaLightbox";
import { DictationField } from "@/components/dashboard/RecordSituationSheet";
import { CoverImage } from "@/components/ui/cover-image";
import { usePropertyCoverSets } from "@/hooks/usePropertyCovers";
import { NewRecordButton } from "@/components/dashboard/NewRecordButton";
import { CATEGORY_BY_KEY, MODE_LABEL, fmtDayLabel } from "@/components/dashboard/record-categories";
import { PENDING_CATEGORIES } from "@/lib/record-pending";
import { VideoFrame } from "@/components/dashboard/VideoFrame";
import { useAntiClipRows } from "@/hooks/useAntiClipRows";
import { StatHead } from "@/components/ds/StatCard";
import { stableMediaUrl, warmImages } from "@/lib/stable-media-url";
import { listTaskLinkOptions, restoreTask, setTaskStatus } from "@/lib/tasks.functions";
import {
  RECORD_TITLE_MAX,
  listAccountRecords,
  updateRecordText,
  type AccountRecord,
  type RecordCategory,
} from "@/lib/reservation-records.functions";
import { useRestorableState } from "@/lib/window-restore";
import { RelDay, RelDayTime, dayIsoOf, formatDayShortBR, relativeDayWord, todaySaoPauloIso } from "@/lib/relative-day";

/**
 * ABA "REGISTROS" — mockup aprovado "filtrado por dano, agrupado por imóvel".
 *
 * O dado já era rico; o que faltava era a PORTA. Um registro só existia
 * dentro do clipe de uma reserva: para achar qualquer coisa era preciso já
 * saber em qual reserva ela estava, e nenhuma pergunta transversal era
 * possível ("todos os danos", "os registros do Studio 101").
 *
 * A tela tem DOIS andares:
 *   1. CONTADORES por categoria, em duas linhas de três — a leitura
 *      estratégica ("quantos e de quê") e, ao mesmo tempo, o filtro. Mesmo
 *      cartão dos KPIs da tela Operacional (bg-card + ds-3d + ds-eyebrow).
 *   2. Um CARTÃO POR IMÓVEL (ver `PropertyCard`): o que há para EXECUTAR em
 *      cima, em linhas com título legível; o acervo embaixo, em miniaturas.
 *
 * Todo o resto dos filtros — categoria, agrupar, período, proprietário e
 * imóvel — mora no botão único ao lado do título. Nenhuma faixa horizontal
 * de controles: foi ela que deixou as Pendências poluídas.
 *
 * Sem recorte de período por padrão (pedido explícito): abre com o histórico
 * inteiro e com o cartão "TODOS" selecionado.
 */

type GroupBy = "property" | "day";

const GROUP_OPTIONS: ReadonlyArray<{ value: GroupBy; label: string }> = [
  { value: "property", label: "Por imóvel" },
  { value: "day", label: "Por data" },
];

/** Lado da miniatura. Fixo de propósito (ver comentário na tira). */
const THUMB_SIZE = "size-[68px] sm:size-[76px]";
/** Versão curta, quando o cartão já gastou altura com "a resolver". */
const SMALL_THUMB_SIZE = "size-[44px]";

/**
 * O ÍCONE DO QUADRANTE — diz o TIPO do registro (foto, vídeo, áudio, nota,
 * arquivo).
 *
 * O quadrante NÃO mostra a mídia (pedido explícito, 10/09/2026). Chegou a
 * mostrar: foto e vídeo viravam capa, áudio virava play, nota virava a letra
 * T. Na tela real, com dezenas de miniaturas de origens diferentes, a tira
 * virou uma colcha de retalhos — e o vídeo ainda obrigava o navegador a
 * buscar o cabeçalho de cada arquivo só para pintar um quadro. O ícone é
 * calmo, é instantâneo e diz o que interessa na lista: que tipo de registro
 * é aquele. A MÍDIA abre no clique, no visualizador.
 */
const KIND_ICON = {
  photo: Camera,
  video: Video,
  audio: Mic,
  file: FileText,
  note: StickyNote,
} as const;

/**
 * Fotos do imóvel (H5.2, Onda 1G): UMA consulta no componente raiz (ids únicos dos registros
 * visíveis) e todos os cartões leem daqui pelo propertyId. Imóvel fora do conjunto = sem foto.
 */
const PropertyCoversContext = createContext<(propertyId: string) => string[]>(() => []);
function usePropertyCoverUrls(propertyId: string | null | undefined): string[] {
  const urlsOf = useContext(PropertyCoversContext);
  return propertyId ? urlsOf(propertyId) : [];
}

function RecordCover({ record, size }: { record: AccountRecord; size: "xs" | "sm" }) {
  const Icon = KIND_ICON[record.kind] ?? StickyNote;
  return <Icon className={`${size === "xs" ? "size-3.5" : "size-4"} text-muted-foreground`} />;
}

/** "Hoje" / "Ontem" / "08/09" — a data curta da linha e do rodapé (palavra relativa em negrito, `@/lib/relative-day`). */
function ShortDate({ iso }: { iso: string }) {
  return <RelDay iso={iso} formatDateFn={formatDayShortBR} />;
}

/**
 * ORDEM DOS QUADRANTES. Os botões de ordenar saíram da tela (mockup aprovado,
 * 01/11/2026: "remova esses filtros"), então cada quadrante fica SEMPRE na
 * ordem padrão que a tela já tinha: em "Precisam de atenção", a pendência mais
 * antiga primeiro (antiguidade é atraso); em "Em dia", o imóvel com o registro
 * mais recente primeiro. A lógica de ordenação abaixo não mudou.
 */
type AttentionSort = "oldest" | "newest" | "count" | "name" | "owner";
type CalmSort = "recent" | "oldest" | "count" | "name" | "owner";

const byName = (a: { label: string }, b: { label: string }) =>
  a.label.localeCompare(b.label, "pt-BR");
const byOwner = (
  a: { sublabel: string | null; label: string },
  b: { sublabel: string | null; label: string },
) => (a.sublabel ?? "").localeCompare(b.sublabel ?? "", "pt-BR") || byName(a, b);
const latestIso = (rs: { createdAt: string }[]) =>
  rs.reduce((m, r) => (r.createdAt > m ? r.createdAt : m), "");
const oldestIso = (rs: { createdAt: string }[]) =>
  rs.reduce((m, r) => (m === "" || r.createdAt < m ? r.createdAt : m), "");

/** "Hoje · 09:33" / "Ontem · 14:05" / "01/10" — o último registro do imóvel (hora só dentro da janela de ±2 dias). */
function LastStamp({ iso }: { iso: string }) {
  return relativeDayWord(dayIsoOf(iso)) ? <RelDayTime iso={iso} /> : <ShortDate iso={iso} />;
}

/**
 * TÍTULO E DESCRIÇÃO a partir do ÚNICO campo de texto que existe.
 *
 * O banco guarda um `body` só — o que a pessoa digita junto com a mídia — e
 * o nome do arquivo. Não há dois campos. Então a PRIMEIRA LINHA do texto vira
 * título e o RESTO vira descrição. É reversível: no dia em que existir um campo
 * próprio de título, ele simplesmente passa na frente daqui.
 *
 * REGRA DA CASA (pedido explícito, 10/09/2026): "todo e qualquer registro
 * precisa ter um título curto e uma descrição sobre o assunto... deve-se
 * priorizar mostrar o título e não o nome do arquivo na página principal".
 * Por isso o NOME DO ARQUIVO NUNCA vira título aqui — ele é identificador
 * (CASACHARM-01), não assunto, e vive na meta do visualizador. Sem título
 * gravado a linha diz "Sem título", que é a verdade e cobra o preenchimento.
 */
const UNTITLED = "Sem título";

function recordText(r: AccountRecord): { title: string; description: string | null } {
  const typed = (r.body ?? "").trim();
  if (typed) {
    const nl = typed.indexOf("\n");
    if (nl === -1) return { title: typed, description: null };
    return {
      title: typed.slice(0, nl).trim(),
      description: typed.slice(nl + 1).trim() || null,
    };
  }
  return { title: UNTITLED, description: null };
}

function recordTitle(r: AccountRecord): string {
  return recordText(r).title;
}

/** Etiqueta da categoria no cartão de pendência, no singular (mockup "Pendências do Imóvel", 03/12/2026). */
const PENDING_TAG_LABEL: Partial<Record<string, string>> = {
  forgotten: "Esquecido",
  damage: "Dano",
  incident: "Incidente",
};

/** Tempo relativo da janela Pendências do imóvel: "Hoje / Ontem / Anteontem" (em destaque) ou "Há N dias". */
function agoLabel(iso: string): { label: string; hot: boolean } {
  // Mesma conta do módulo canônico (`@/lib/relative-day`, fuso de São Paulo).
  const day = dayIsoOf(iso);
  const word = relativeDayWord(day);
  if (word) return { label: word, hot: true };
  const days = day ? Math.max(0, Math.round((Date.parse(todaySaoPauloIso()) - Date.parse(day)) / 86_400_000)) : 0;
  return { label: `Há ${days} dias`, hot: false };
}

/** Falso quando o título exibido é o marcador de ausência, não texto da pessoa. */
function hasTitle(r: AccountRecord): boolean {
  return recordTitle(r) !== UNTITLED;
}

/**
 * A FAIXA DA CATEGORIA dentro do quadrante (pedido explícito, 10/09/2026):
 * mesma cor da categoria, translúcida, com o texto na versão clara dela. Fica
 * de ponta a ponta no topo do quadrado, centralizada — sobre foto ou vídeo a
 * translucidez deixa a imagem aparecer por baixo.
 */
const CATEGORY_BAND: Record<RecordCategory, string> = {
  forgotten: "bg-warning/15 text-warning",
  damage: "bg-destructive/15 text-destructive",
  incident: "bg-destructive/15 text-destructive",
  cleaning: "bg-success/15 text-success",
  cleaning_audit: "bg-sky-500/15 text-sky-600 dark:text-sky-400",
  maintenance: "bg-destructive/15 text-destructive",
  other: "bg-muted-foreground/15 text-muted-foreground",
};

/** "07–10 set" — a janela da reserva na etiqueta do grupo. */
function fmtStayRange(checkin: string | null, checkout: string | null): string | null {
  const fmt = (iso: string, withMonth: boolean) => {
    const [y, m, d] = iso.split("-").map(Number);
    const dt = new Date(y, (m ?? 1) - 1, d ?? 1);
    return withMonth
      ? dt.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }).replace(".", "")
      : String(d).padStart(2, "0");
  };
  if (checkin && checkout) return `${fmt(checkin, false)}–${fmt(checkout, true)}`;
  if (checkin) return fmt(checkin, true);
  if (checkout) return fmt(checkout, true);
  return null;
}

/**
 * ORDEM DOS CARTÕES nesta tela (pedido explícito, 10/09/2026): manutenção,
 * dano, esquecidos, auditoria e outros — a ordem de PRIORIDADE da operação,
 * com "Todos" na frente de todos.
 *
 * Não mexe em `CATEGORIES`: aquela ordem é do SELETOR que abre antes da
 * câmera (definida pelo cliente em 07/09/2026) e continua valendo lá.
 */
const CARD_ORDER: readonly RecordCategory[] = [
  "maintenance",
  "damage",
  "incident",
  "forgotten",
  "cleaning",
  "other",
  "cleaning_audit",
];
const CARDS = CARD_ORDER.map((k) => CATEGORY_BY_KEY.get(k)!).filter(Boolean);
/** As quatro categorias que abrem pendência: as células da faixa de status. */
const STATUS_CELLS = CARDS.filter((c) => (PENDING_CATEGORIES as readonly string[]).includes(c.key));

/** Quantas pendências o cartão do imóvel lista antes de colapsar em "+N". */

/**
 * O QUE SOBE PARA "A RESOLVER" (pedido explícito, 10/09/2026): DANO e
 * MANUTENÇÃO — e, desde 03/10/2026, INCIDENTE, que os cartões de contagem já
 * mostravam e a faixa de alerta não somava. A lista mora em `record-pending`,
 * compartilhada com o servidor, para que faixa e cartões nunca divirjam.
 */
const PENDING_LIST: readonly RecordCategory[] = PENDING_CATEGORIES;

type Group = {
  key: string;
  label: string;
  sublabel: string | null;
  /** Contato do proprietário (ícone de mensagem do cartão). */
  ownerPhone: string | null;
  ownerPhoneCountry: string | null;
  /**
   * Capa do imóvel (04/10/2026, proposta A). `false` = "Por data": o
   * cartão reúne vários imóveis e não mostra foto. As fotos vêm do
   * conjunto único de capas (PropertyCoversContext), por propertyId.
   */
  showsCover: boolean;
  propertyId: string;
  /** Registros com pendência AINDA EM ABERTO — o que há para executar. */
  pending: AccountRecord[];
  /** Todo o resto: prova, não tarefa. */
  rest: AccountRecord[];
  total: number;
};

export function RecordsWorkspace() {
  const { impersonation } = useImpersonation();
  const activeOwnerId = impersonation?.userId ?? null;
  const qc = useQueryClient();

  const listFn = useServerFn(listAccountRecords);
  const optionsFn = useServerFn(listTaskLinkOptions);

  const [category, setCategory] = useRestorableState<RecordCategory | null>("rec:category", null);
  const [onlyOpen, setOnlyOpen] = useRestorableState("rec:onlyOpen", false);
  const [attentionSort] = useState<AttentionSort>("oldest");
  const [calmSort] = useState<CalmSort>("recent");
  const [groupBy, setGroupBy] = useState<GroupBy>("property");
  const [period, setPeriod] = useRestorableState<PeriodRange | null>("rec:period", null);
  /** Nomes (mesma chave do filtro de proprietário das outras telas). */
  const [ownerFilters, setOwnerFilters] = useState<string[]>([]);
  /** Ids de imóvel. */
  const [propertyFilters, setPropertyFilters] = useState<string[]>([]);
  /**
   * ACERVO RECOLHIDO POR PADRÃO, UM DE CADA VEZ (pedido explícito,
   * 10/09/2026). A tela abre mostrando só o que há para EXECUTAR; as
   * miniaturas de prova ficam a um toque. E abrir um imóvel fecha o anterior,
   * senão a página volta a ser uma parede de quadradinhos.
   */
  const [openStrip, setOpenStrip] = useRestorableState<string | null>("rec:openStrip", null);
  /**
   * PENDÊNCIAS TAMBÉM RECOLHIDAS, PELA MESMA REGRA (pedido explícito,
   * 11/09/2026): "coloque também a linha PENDÊNCIAS recolhida seguindo as
   * mesmas regras da linha REGISTROS". Mesma mecânica, estado separado — a
   * linha inteira é o botão, sem seta, e abrir um imóvel fecha o anterior.
   * Separado do acervo de propósito: são duas perguntas diferentes ("o que há
   * para fazer aqui?" e "que provas existem aqui?"), e amarrar as duas faria
   * uma abrir a outra sem ninguém ter pedido.
   */
  const [openPending, setOpenPending] = useRestorableState<string | null>("rec:openPending", null);
  // Recorrências (13/11/2026): uma leitura só; o cartão de cada imóvel mostra o chip ↻ com o total.
  const recAll = useRecurrences(null);
  const recCountByProperty = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of recAll.data?.series ?? []) m.set(s.propertyId, (m.get(s.propertyId) ?? 0) + 1);
    return m;
  }, [recAll.data]);
  const [opened, setOpened] = useRestorableState<AccountRecord | null>("rec:opened", null);
  const [resolving, setResolving] = useRestorableState<AccountRecord | null>("rec:resolving", null);
  /**
   * JANELA DO CONTADOR (mockups aprovados, 06/11/2026): tocar num dos quatro
   * contadores tem o MESMO efeito dos cards do Operacional — abre a janela
   * padrão daquela categoria, com tudo o que está em aberto nela.
   */
  const [counterOpen, setCounterOpen] = useRestorableState<RecordCategory | null>("rec:counterOpen", null);

  // Imóveis e proprietários da conta — a MESMA função que alimenta o
  // vínculo das Pendências, já recortada por perfil.
  const optionsQ = useQuery({
    queryKey: ["records-link-options", activeOwnerId ?? "self"] as const,
    queryFn: () => optionsFn({ data: { ownerId: activeOwnerId } }),
    staleTime: 5 * 60_000,
  });
  const linkProperties = useMemo(() => optionsQ.data?.properties ?? [], [optionsQ.data]);
  const ownerOptions = useMemo(
    () => (optionsQ.data?.owners ?? []).map((o) => o.name),
    [optionsQ.data],
  );

  /**
   * O filtro de PROPRIETÁRIO vira lista de imóveis antes de ir ao servidor —
   * é o mesmo recorte, e assim os contadores por categoria acompanham o
   * filtro em vez de continuarem contando a conta inteira.
   */
  const propertyIds = useMemo<string[] | null>(() => {
    const byOwner =
      ownerFilters.length > 0
        ? linkProperties.filter((p) => p.ownerName && ownerFilters.includes(p.ownerName))
        : null;
    const ids = new Set<string>();
    if (byOwner) for (const p of byOwner) ids.add(p.id);
    if (propertyFilters.length > 0) {
      if (byOwner) {
        // Os dois filtros juntos são uma INTERSEÇÃO: "os imóveis deste
        // proprietário que também estão marcados".
        const chosen = new Set(propertyFilters);
        for (const id of Array.from(ids)) if (!chosen.has(id)) ids.delete(id);
      } else {
        for (const id of propertyFilters) ids.add(id);
      }
    }
    if (!byOwner && propertyFilters.length === 0) return null;
    // Interseção vazia: manda um id impossível para não cair no "sem filtro".
    return ids.size > 0 ? Array.from(ids) : ["00000000-0000-0000-0000-000000000000"];
  }, [ownerFilters, propertyFilters, linkProperties]);

  const q = useQuery({
    queryKey: [
      "account-records",
      activeOwnerId ?? "self",
      category ?? "all",
      onlyOpen,
      period ? `${period.start}_${period.end}` : "all",
      (propertyIds ?? []).join(","),
    ] as const,
    queryFn: () =>
      listFn({
        data: {
          ownerId: activeOwnerId,
          category,
          onlyOpen,
          fromDate: period?.start ?? null,
          toDate: period?.end ?? null,
          propertyIds,
        },
      }),
    // Rede de segurança (01/10/2026): se o aviso ao vivo se perder (celular
    // em segundo plano, conexão caindo), a tela não fica mostrando pendência
    // já resolvida — relê ao voltar para a aba e a cada minuto.
    staleTime: 0,
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: "always",
    refetchOnReconnect: "always",
    refetchInterval: 60_000,
  });

  // Excluir com "Desfazer" e resposta instantânea (17/09/2026).
  const deleteRecord = useUndoableRecordDelete(() => setOpened(null));

  // AO VIVO PARA TODOS (pedido explícito, 17/09/2026: "tudo que um usuário
  // faz precisa refletir INSTANTANEAMENTE para os demais usuários"): um
  // registro criado, editado ou excluído por outra pessoa, ou uma pendência
  // resolvida, aparece aqui sem recarregar.
  useRealtimeInvalidate(
    "records-live",
    [{ table: "reservation_records" }, { table: "tasks" }, { table: "task_completions" }],
    [["account-records"]],
  );

  /**
   * TODO REGISTRO CHEGA COM `media` — nem que seja uma lista de um.
   *
   * A aba quebrou em produção (10/09/2026) porque o servidor respondeu com o
   * formato ANTIGO, de antes das situações com várias mídias, enquanto a tela
   * já era a nova: `record.media.length` num `undefined` derruba a página
   * inteira no ErrorComponent da raiz. Normalizar aqui, na porta de entrada,
   * é mais barato e mais seguro do que espalhar `?.` por toda a tela — e a
   * tela volta a funcionar sozinha assim que o servidor alcançar.
   */
  const records = useMemo<AccountRecord[]>(
    () =>
      (q.data?.records ?? []).map((r0) => {
        const r: AccountRecord = Array.isArray(r0.media)
          ? r0
          : {
              ...r0,
              media: r0.storagePath
                ? [
                    {
                      id: r0.id,
                      kind: r0.kind,
                      storagePath: r0.storagePath,
                      url: r0.url,
                      mime: r0.mime,
                      durationMs: r0.durationMs,
                      sizeBytes: r0.sizeBytes,
                      createdAt: r0.createdAt,
                    },
                  ]
                : [],
            };
        // URL ESTÁVEL por arquivo (03/10/2026): a relida de cada minuto traz
        // assinaturas novas, e URL nova faz o navegador baixar a imagem de
        // novo — era isso que fazia os quadradinhos "demorarem" e piscarem.
        return {
          ...r,
          url: stableMediaUrl(r.storagePath, r.url),
          media: r.media.map((m) => ({ ...m, url: stableMediaUrl(m.storagePath, m.url) })),
        };
      }),
    [q.data],
  );
  const counts = q.data?.counts;

  // `?q=` vem do detalhe do lançamento (imóvel ou hóspede): abre já filtrado.
  const [search, setSearch] = useState(() =>
    typeof window === "undefined" ? "" : (new URLSearchParams(window.location.search).get("q") ?? "").slice(0, 120),
  );
  const groups = useMemo<Group[]>(() => {
    const map = new Map<string, Group>();
    for (const r of records) {
      const key = groupBy === "property" ? r.propertyId : r.createdAt.slice(0, 10);
      let g = map.get(key);
      if (!g) {
        g = {
          key,
          label: groupBy === "property" ? r.propertyName : fmtDayLabel(r.createdAt),
          sublabel: groupBy === "property" ? r.ownerName : null,
          ownerPhone: groupBy === "property" ? r.ownerPhone : null,
          ownerPhoneCountry: groupBy === "property" ? r.ownerPhoneCountry : null,
          showsCover: groupBy === "property",
          propertyId: r.propertyId,
          pending: [],
          rest: [],
          total: 0,
        };
        map.set(key, g);
      }
      // O QUE É TRABALHO vs. O QUE É PROVA. Um registro só sobe para "a
      // resolver" quando é dano/manutenção E a pendência que ele abriu no
      // Kanban ainda está de pé. Concluída a pendência, ele desce sozinho
      // para o acervo — o status é lido de `tasks`, nunca copiado.
      if (r.taskStatus === "pending" && PENDING_LIST.includes(r.category)) g.pending.push(r);
      else g.rest.push(r);
      g.total += 1;
    }
    // Em "a resolver", o MAIS ANTIGO vem primeiro: ali antiguidade é atraso.
    // No acervo vale a ordem que veio do banco (mais recente primeiro).
    for (const g of map.values()) {
      g.pending.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    }
    const all = Array.from(map.values());
    if (!search.trim()) return all;
    return all.filter(
      (g) =>
        searchScore(search, [
          [g.label, 3],
          [g.sublabel, 2.5],
          [
            [...g.pending, ...g.rest]
              .map((r) => (r as { note?: string | null }).note ?? "")
              .join(" "),
            1,
          ],
        ]) > 0,
    );
  }, [records, groupBy, search]);

  // Divisão da lista (mockup B, 17/09/2026). No bloco de cima, o imóvel com a
  // pendência MAIS ANTIGA vem primeiro — ali antiguidade é atraso, a mesma
  // regra das linhas dentro do cartão. Embaixo, a ordem de sempre.
  const byProperty = groupBy === "property";
  // FILTRO ESTRITO (04/10/2026): com Danos/Manutenção/Incidentes escolhido, a tela
  // mostra SÓ as pendências dessa categoria — sem "Em dia" e sem histórico.
  const strictPending = category !== null && PENDING_LIST.includes(category);
  const attentionGroups = byProperty
    ? groups
        .filter((g) => g.pending.length > 0)
        .sort((a, b) => {
          const oldest = oldestIso(a.pending).localeCompare(oldestIso(b.pending));
          switch (attentionSort) {
            case "newest":
              return latestIso(b.pending).localeCompare(latestIso(a.pending)) || oldest;
            case "count":
              return b.pending.length - a.pending.length || oldest;
            case "name":
              return byName(a, b);
            case "owner":
              return byOwner(a, b);
            default:
              return oldest;
          }
        })
    : [];
  // "Em dia": o padrão ("recent") mantém a ordem que já vinha do banco — os
  // registros chegam do mais novo para o mais antigo, então o imóvel do
  // registro mais recente já vem primeiro. Só as outras ordens reordenam.
  const calmGroups = strictPending
    ? []
    : byProperty
      ? calmSort === "recent"
        ? groups.filter((g) => g.pending.length === 0)
        : groups
            .filter((g) => g.pending.length === 0)
            .sort((a, b) => {
              switch (calmSort) {
                case "oldest":
                  return latestIso(a.rest).localeCompare(latestIso(b.rest));
                case "count":
                  return (
                    b.rest.length - a.rest.length ||
                    latestIso(b.rest).localeCompare(latestIso(a.rest))
                  );
                case "name":
                  return byName(a, b);
                default:
                  return byOwner(a, b);
              }
            })
      : groups;
  // Aquece o cache com as imagens dos primeiros cartões (sem mudar o visual).
  useEffect(() => {
    const urls = [...attentionGroups, ...calmGroups]
      .slice(0, 8)
      .flatMap((g) => [...rowSquares(g.pending, 2), ...rowSquares(g.rest, 2)])
      .filter((t) => t.kind === "photo")
      .map((t) => t.url);
    warmImages(urls, 24);
  }, [attentionGroups, calmGroups]);

  const renderCard = (g: Group) => (
    <PropertyCard
      key={g.key}
      group={g}
      onOpen={setOpened}
      onResolve={setResolving}
      stripOpen={openStrip === g.key}
      onToggleStrip={() => setOpenStrip((cur) => (cur === g.key ? null : g.key))}
      pendingOpen={openPending === g.key}
      onTogglePending={() => setOpenPending((cur) => (cur === g.key ? null : g.key))}
      recCount={g.showsCover ? (recCountByProperty.get(g.propertyId) ?? 0) : 0}
      category={category}
      hideHistory={strictPending}
    />
  );

  // "6 de 38 · danos" — exatamente a legenda do mockup.
  const subtitle = (() => {
    if (q.isLoading) return "Carregando…";
    if (q.isError && !q.data) return "Não foi possível carregar.";
    const total = q.data?.total ?? 0;
    if (total === 0) return "Nenhum registro por aqui ainda.";
    if (category) {
      const meta = CATEGORY_BY_KEY.get(category);
      return `${counts?.[category] ?? 0} de ${total} · ${(meta?.short ?? "").toLowerCase()}`;
    }
    const open = q.data?.totalOpen ?? 0;
    const base = `${total} ${total === 1 ? "registro" : "registros"}`;
    return open > 0 ? `${base} · ${open} em aberto` : base;
  })();

  const hasCustomFilters =
    category !== null ||
    onlyOpen ||
    period !== null ||
    groupBy !== "property" ||
    ownerFilters.length > 0 ||
    propertyFilters.length > 0;

  function clearAllFilters() {
    setCategory(null);
    setOnlyOpen(false);
    setPeriod(null);
    setGroupBy("property");
    setOwnerFilters([]);
    setPropertyFilters([]);
  }

  const pageTitle = (() => {
    const base = category ? (CATEGORY_BY_KEY.get(category)?.short ?? "Registros") : "Registros";
    return period
      ? `${base} Período ${fmtDDMM(period.start)} a ${fmtDDMM(period.end)}`
      : `${base} Todo o período`;
  })();

  const recordActions = (
    <>
      {/* PERÍODO À ESQUERDA, FILTROS À DIREITA: o calendário é só o filtro
          rápido de período (mesma peça do Kanban e da Limpeza). */}
      <PeriodQuickFilterButton
        value={period}
        onChange={setPeriod}
        min={q.data?.bounds?.min ?? null}
        max={q.data?.bounds?.max ?? null}
        shortcut={{ label: "Todo o período", active: !period, onSelect: () => setPeriod(null) }}
      />
      {/* "+ REGISTRO" (04/10/2026): o mesmo "+" da Limpeza, para registrar
                  sem depender de um checkout — ligado só ao imóvel ou a uma reserva. */}
      <NewRecordButton />
      <RecordsFiltersButton
        category={category}
        onCategoryChange={setCategory}
        groupBy={groupBy}
        onGroupByChange={setGroupBy}
        period={period}
        onPeriodChange={setPeriod}
        periodBounds={q.data?.bounds ?? null}
        onlyOpen={onlyOpen}
        onOnlyOpenChange={setOnlyOpen}
        ownerFilters={ownerFilters}
        onOwnerFiltersChange={setOwnerFilters}
        ownerOptions={ownerOptions}
        propertyFilters={propertyFilters}
        onPropertyFiltersChange={setPropertyFilters}
        propertyOptions={linkProperties}
        hasCustomFilters={hasCustomFilters}
        onClearAll={clearAllFilters}
      />
    </>
  );

  // Fotos dos imóveis: UMA consulta com os ids únicos dos cartões que estão na tela (depois de busca,
  // filtros e agrupamento) mais o imóvel do registro aberto no visualizador. Pendências e "mais
  // registros" saem do mesmo conjunto.
  // A chave (ids ordenados) é uma string: re-renderizar sem mudar os imóveis não muda a lista pedida.
  const coverIdsKey = (() => {
    const ids = new Set<string>();
    for (const g of [...attentionGroups, ...calmGroups]) ids.add(g.propertyId);
    if (opened) ids.add(opened.propertyId);
    return Array.from(ids).sort().join(",");
  })();
  const coverPropertyIds = useMemo(() => (coverIdsKey ? coverIdsKey.split(",") : []), [coverIdsKey]);
  const coverSets = usePropertyCoverSets(coverPropertyIds);
  const coverUrlsOf = useMemo(
    () => (propertyId: string) => coverSets.get(propertyId)?.map((c) => c.url) ?? [],
    [coverSets],
  );

  const content = (
    /* MESMA MOLDURA DE PÁGINA das outras três telas (Operacional / Kanban /
       Limpeza) — este wrapper é o que dá o respiro lateral, o teto de
       largura e o alinhamento do título com o conteúdo. Sem ele a tela
       nasce colada nas bordas e desalinhada de todo o resto do app. */
    <div className="w-full max-w-none px-3.5 py-5 sm:px-5 lg:px-8 lg:pl-4 lg:py-8">
      {/* O RESPIRO DA SUBPÁGINA VEM DA REGRA (mockup "Direção A" aprovado,
          18/09/2026). Era `space-y-1.5` — 6px entre TUDO: a barra de abas
          encostava nos cartões, os cartões encostavam no bloco de atenção, e
          a tela inteira lia como um amontoado só. O cliente comparou com o
          Operacional: "veja como você espaçou bem os cards... isso torna o
          visual mais limpo".

          Hierarquia única (`styles.css`): menu → 1º bloco = 24px (`ds-page-head`
          do OperationShell); todo o resto = 10px (`ds-page`/`ds-stack`/
          `ds-card-grid`). Dentro de cada bloco, o vão continua curto — o que é da mesma coisa
          continua junto. Os diálogos ficam FORA deste contêiner: eles não
          desenham nada em linha, e como irmãos de um flex abririam um vão
          fantasma no fim da página. */}
      <div className="ds-page">
        <OperationShell view="registros" title={pageTitle} />

        <div className="ds-card-grid">
          {/* CONTADORES (mockup C+D, 03/10/2026): quatro células iguais — cabem
              na largura (sem rolagem, nada cortado) e usam as mesmas laterais do
              resto da tela. O número é o de pendências ABERTAS; o histórico não
              aparece aqui. Tocar numa célula abre a janela da categoria, com o
              mesmo efeito dos cards do Operacional (mockups de 06/11/2026); o
              recorte da lista por categoria continua no botão de Filtros. A faixa
              "N pendências em M imóveis · Ver só elas" saiu (06/11/2026). */}
          <SearchActionRow
            value={search}
            onChange={setSearch}
            placeholder="Buscar por imóvel, proprietário…"
            actions={recordActions}
          />
          <div className="ds-card-grid grid-cols-2 lg:grid-cols-4">
            {STATUS_CELLS.map((c) => (
              <StatusCell
                key={c.key}
                label={c.short}
                icon={c.icon}
                open={q.data?.openCounts?.[c.key] ?? 0}
                loading={q.isLoading || (q.isError && !q.data)}
                active={category === c.key}
                onClick={() => setCounterOpen(c.key)}
              />
            ))}
          </div>


          {/* UM CARTÃO POR GRUPO, com a fileira de miniaturas */}
          {q.isLoading ? (
            <div className="grid place-items-center py-16 text-muted-foreground">
              <Loader2 className="size-5 animate-spin" />
            </div>
          ) : q.isError && !q.data ? (
            <RecordsLoadError onRetry={() => void q.refetch()} retrying={q.isFetching} />
          ) : groups.length === 0 || (strictPending && attentionGroups.length === 0) ? (
            <p className="py-14 text-center text-sm text-muted-foreground">
              {onlyOpen || strictPending
                ? strictPending
                  ? `Nenhuma pendência de ${CATEGORY_BY_KEY.get(category as RecordCategory)?.short ?? "esta categoria"}.`
                  : "Nada em aberto por aqui."
                : category
                  ? "Nenhum registro nesta categoria."
                  : "Os registros feitos nos cards aparecem aqui."}
            </p>
          ) : (
            <div
              className={`ds-stack ${
                attentionGroups.length > 0 && calmGroups.length > 0
                  ? "lg:grid lg:grid-cols-2 lg:items-start lg:gap-[var(--ds-grid-gap)]"
                  : ""
              }`}
            >
              {/* PENDÊNCIAS SEMPRE EM CIMA (mockup B aprovado, 17/09/2026): os
              imóveis com pendência aberta sobem para um bloco próprio, com
              borda de luz e o total de pendências; os que estão em dia vêm
              depois de um divisor discreto. Só vale para "Por imóvel" — em
              "Por data" a ordem do dia é a informação e não é quebrada. */}
              {attentionGroups.length > 0 && (
                <StatusSection label="Imóveis que precisam de atenção">
                  {attentionGroups.map(renderCard)}
                </StatusSection>
              )}

              {calmGroups.length > 0 && (
                <StatusSection label="Imóveis em dia">
                  {calmGroups.map(renderCard)}
                </StatusSection>
              )}

              {q.data?.truncated && (
                <p className="pt-1 text-center lg:col-span-2 text-[11px] text-muted-foreground">
                  Histórico longo — a lista mostra os mais recentes. Escolher uma categoria ou um
                  período afina o que aparece.
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      <RecordViewerDialog
        record={opened}
        onClose={() => setOpened(null)}
        onDelete={deleteRecord}
        onResolve={() => {
          // Fecha o visualizador antes: dois diálogos empilhados prendem o
          // foco um no outro e o "voltar" do celular fecha os dois.
          const r = opened;
          setOpened(null);
          setResolving(r);
        }}
        onEdited={() => {
          setOpened(null);
          qc.invalidateQueries({ queryKey: ["account-records"] });
        }}
      />

      <CategoryPendingDialog
        category={counterOpen}
        onClose={() => setCounterOpen(null)}
        ownerId={activeOwnerId}
        period={period}
        ownerFilters={ownerFilters}
        propertyFilters={propertyFilters}
        ownerOptions={ownerOptions}
        propertyOptions={linkProperties}
        onOpen={setOpened}
        onResolve={setResolving}
      />

      <ResolveDialog
        record={resolving}
        owners={optionsQ.data?.owners ?? []}
        providers={optionsQ.data?.providers ?? []}
        onClose={() => setResolving(null)}
        onDone={() => {
          setResolving(null);
          void qc.invalidateQueries({ queryKey: ["account-records"] });
        }}
      />
    </div>
  );

  return <PropertyCoversContext.Provider value={coverUrlsOf}>{content}</PropertyCoversContext.Provider>;
}

/**
 * JANELA DO CONTADOR — LAYOUT "ÁRVORE" (mockups TelaCheia-08 a 13 aprovados, 22/11/2026: "tudo perfeito").
 *
 * Abre pelos contadores Manutenção, Danos, Incidentes e Esquecidos da página Registros. É a janela das
 * pendências de VÁRIOS imóveis (a do imóvel único tem layout próprio).
 *
 * - Cabeçalho da página: título = categoria, subtítulo "N pendências · M proprietários".
 * - Busca + período + filtros, as MESMAS peças da página Registros (sem o "+"). Começam com o período e o
 *   recorte de proprietário/imóvel que a página já tinha; mexer aqui só muda a janela.
 * - Cada imóvel: foto 34px (raio 9), nome em Sora 600 13,5px e, embaixo, SÓ o nome do proprietário
 *   (600 12px, cor do texto — sem "Proprietário(a):" e sem ícone). Recolhido, o número de registros fica
 *   num selo rosa ao lado do título.
 * - Abrir um imóvel mostra os registros em cards compactos (76px, a foto ocupa a lateral esquerda), ligados
 *   à foto do imóvel por uma "árvore" de linhas finas que termina num ponto encostado no card. Sem foto, o
 *   quadrado vira uma área neutra com o ícone do registro. Mais de uma mídia: selo com a câmera e o total.
 * - Tocar num card abre o registro ali mesmo (foto 138px, data, fotos, hóspede, reserva, quem registrou,
 *   "Marcar como resolvido" e "Recolher"); tocar na foto abre o registro completo.
 * - UM DE CADA VEZ: um imóvel aberto e, dentro dele, um registro aberto. Abrir outro fecha o anterior.
 * - Anticorte: imóveis e cards são `data-clip-row`; a parte visível termina sempre num item inteiro.
 *
 * Os dados são a MESMA leitura da tela (`listAccountRecords`), recortada na categoria e em "só em aberto".
 * A chave começa com "account-records", então o aviso ao vivo também atualiza a janela aberta.
 */
function CategoryPendingDialog({
  category,
  onClose,
  ownerId,
  period: pagePeriod,
  ownerFilters: pageOwners,
  propertyFilters: pageProperties,
  ownerOptions,
  propertyOptions,
  onOpen,
  onResolve,
}: {
  category: RecordCategory | null;
  onClose: () => void;
  ownerId: string | null;
  period: PeriodRange | null;
  ownerFilters: string[];
  propertyFilters: string[];
  ownerOptions: string[];
  propertyOptions: ReadonlyArray<{ id: string; name: string; ownerName: string | null }>;
  onOpen: (r: AccountRecord) => void;
  onResolve: (r: AccountRecord) => void;
}) {
  const listFn = useServerFn(listAccountRecords);
  const [openProp, setOpenProp] = useRestorableState<string | null>("recprop:openProp", null);
  const [openRec, setOpenRec] = useRestorableState<string | null>("recprop:openRec", null);
  const [search, setSearch] = useState("");
  const [period, setPeriod] = useState<PeriodRange | null>(pagePeriod);
  const [owners, setOwners] = useState<string[]>(pageOwners);
  const [props, setProps] = useState<string[]>(pageProperties);
  // Cada abertura começa recolhida, sem busca e com os filtros que a página tinha.
  useEffect(() => {
    if (!category) return;
    setOpenProp(null);
    setOpenRec(null);
    setSearch("");
    setPeriod(pagePeriod);
    setOwners(pageOwners);
    setProps(pageProperties);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category]);

  // Mesmo recorte da página: proprietário vira lista de imóveis; os dois juntos são uma interseção.
  const propertyIds = useMemo<string[] | null>(() => {
    const byOwnerList =
      owners.length > 0 ? propertyOptions.filter((p) => p.ownerName && owners.includes(p.ownerName)) : null;
    const ids = new Set<string>();
    if (byOwnerList) for (const p of byOwnerList) ids.add(p.id);
    if (props.length > 0) {
      if (byOwnerList) {
        const chosen = new Set(props);
        for (const id of Array.from(ids)) if (!chosen.has(id)) ids.delete(id);
      } else {
        for (const id of props) ids.add(id);
      }
    }
    if (!byOwnerList && props.length === 0) return null;
    return ids.size > 0 ? Array.from(ids) : ["00000000-0000-0000-0000-000000000000"];
  }, [owners, props, propertyOptions]);

  const q = useQuery({
    queryKey: [
      "account-records",
      ownerId ?? "self",
      category ?? "none",
      true,
      period ? `${period.start}_${period.end}` : "all",
      (propertyIds ?? []).join(","),
    ] as const,
    queryFn: () =>
      listFn({
        data: {
          ownerId,
          category,
          onlyOpen: true,
          fromDate: period?.start ?? null,
          toDate: period?.end ?? null,
          propertyIds,
        },
      }),
    enabled: !!category,
    staleTime: 0,
    placeholderData: keepPreviousData,
  });

  type PropGroup = {
    id: string;
    name: string;
    ownerName: string | null;
    items: AccountRecord[];
  };
  const allGroups = useMemo<PropGroup[]>(() => {
    const items = (q.data?.records ?? [])
      .filter((r) => r.category === category && r.taskStatus === "pending")
      .map((r) => ({
        ...r,
        media: (Array.isArray(r.media) ? r.media : []).map((m) => ({
          ...m,
          url: stableMediaUrl(m.storagePath, m.url),
        })),
      }));
    const map = new Map<string, PropGroup>();
    for (const r of items) {
      let g = map.get(r.propertyId);
      if (!g) {
        g = {
          id: r.propertyId,
          name: r.propertyName,
          ownerName: r.ownerName,
          items: [],
        };
        map.set(r.propertyId, g);
      }
      g.items.push(r);
    }
    const list = Array.from(map.values());
    // Dentro do imóvel, o mais antigo primeiro (antiguidade é atraso).
    for (const g of list) g.items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return list.sort((a, b) => b.items.length - a.items.length || a.name.localeCompare(b.name, "pt-BR"));
  }, [q.data, category]);

  const groups = useMemo(() => {
    if (!search.trim()) return allGroups;
    return allGroups.filter(
      (g) =>
        searchScore(search, [
          [g.name, 3],
          [g.ownerName, 2.5],
          [g.items.map((r) => `${r.body ?? ""} ${r.guestName ?? ""} ${r.reservationCode ?? ""}`).join(" "), 1],
        ]) > 0,
    );
  }, [allGroups, search]);
  // Fotos dos imóveis desta janela (H5.2 Onda 1G): uma consulta só, com os ids únicos dos cartões visíveis.
  const dialogCoverIds = useMemo(() => (category ? groups.map((g) => g.id) : []), [category, groups]);
  const dialogCovers = usePropertyCoverSets(dialogCoverIds);

  const total = allGroups.reduce((n, g) => n + g.items.length, 0);
  const ownerCount = new Set(allGroups.map((g) => g.ownerName).filter(Boolean)).size;
  const meta = category ? CATEGORY_BY_KEY.get(category) : undefined;
  const bodyRef = useAntiClipRows<HTMLDivElement>([openProp, openRec, groups.length, q.isLoading]);
  const hasFilters = period !== null || owners.length > 0 || props.length > 0;

  const actions = (
    <>
      <PeriodQuickFilterButton
        value={period}
        onChange={setPeriod}
        min={q.data?.bounds?.min ?? null}
        max={q.data?.bounds?.max ?? null}
        shortcut={{ label: "Todo o período", active: !period, onSelect: () => setPeriod(null) }}
      />
      <RecordsFiltersButton
        windowScope
        category={category}
        onCategoryChange={() => {}}
        groupBy="property"
        onGroupByChange={() => {}}
        period={period}
        onPeriodChange={setPeriod}
        periodBounds={q.data?.bounds ?? null}
        onlyOpen
        onOnlyOpenChange={() => {}}
        ownerFilters={owners}
        onOwnerFiltersChange={setOwners}
        ownerOptions={ownerOptions}
        propertyFilters={props}
        onPropertyFiltersChange={setProps}
        propertyOptions={propertyOptions}
        hasCustomFilters={hasFilters}
        onClearAll={() => {
          setPeriod(null);
          setOwners([]);
          setProps([]);
        }}
      />
    </>
  );

  return (
    <Dialog open={!!category} onOpenChange={(v) => !v && onClose()}>
      <DialogContent
        aria-describedby={undefined}
        className={cn(
          "flex max-h-[min(90dvh,calc(100dvh_-_var(--kb-inset,0px)_-_3rem))] w-[calc(100vw-2rem)] flex-col gap-0 overflow-hidden p-0 sm:w-full sm:max-w-md",
          TELA_CHEIA_CLASS,
        )}
      >
        <DialogHeader className="shrink-0 px-4 pb-2.5 pr-12 pt-3 text-left">
          <DialogTitle className="truncate text-sm font-bold leading-5">
            {meta?.short ?? "Pendências"}
          </DialogTitle>
          <div className="sg-win-sub text-xs leading-4 text-muted-foreground">
            {q.isLoading
              ? "Carregando…"
              : `${total} ${total === 1 ? "pendência" : "pendências"} · ${ownerCount} ${
                  ownerCount === 1 ? "proprietário" : "proprietários"
                }`}
          </div>
        </DialogHeader>
        <div
          ref={bodyRef}
          className="sg-elegant-scroll flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-4 pb-4 pt-1"
        >
          <SearchActionRow
            value={search}
            onChange={setSearch}
            placeholder="Buscar por imóvel, proprietário…"
            actions={actions}
            className="shrink-0"
          />
          {q.isLoading ? (
            <div className="grid place-items-center py-10 text-muted-foreground">
              <Loader2 className="size-5 animate-spin" />
            </div>
          ) : q.isError && !q.data ? (
            <RecordsLoadError onRetry={() => void q.refetch()} retrying={q.isFetching} />
          ) : groups.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {total === 0
                ? `Nenhuma pendência de ${meta?.short ?? "nesta categoria"} em aberto.`
                : "Nada encontrado para essa busca."}
            </p>
          ) : (
            <div className="flex min-w-0 flex-col">
              {groups.map((g, gi) => {
                const isOpen = openProp === g.id;
                const prevOpen = gi > 0 && openProp === groups[gi - 1].id;
                // Espaços dos mockups: 1º imóvel 16px abaixo da busca (14px quando aberto, mockups 08–11);
                // entre imóveis recolhidos 18px (12/13); junto de um imóvel aberto 16px (08/11).
                const mt = gi === 0 ? (isOpen ? 14 : 16) : isOpen || prevOpen ? 16 : 18;
                return (
                  <section key={g.id} className="min-w-0" style={{ marginTop: mt }}>
                    <button
                      type="button"
                      data-clip-row
                      aria-expanded={isOpen}
                      onClick={() => {
                        setOpenProp((cur) => (cur === g.id ? null : g.id));
                        setOpenRec(null);
                      }}
                      className="mx-0.5 flex w-[calc(100%-4px)] min-w-0 items-center gap-2.5 text-left"
                    >
                      <span className="relative size-[34px] shrink-0 overflow-hidden rounded-[9px] bg-foreground/[0.055]">
                        <CoverImage urls={dialogCovers.get(g.id)?.map((c) => c.url) ?? []} empty={false} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex min-w-0 items-center gap-2">
                          <span
                            className="min-w-0 truncate font-display text-[13.5px] font-semibold leading-[17px] tracking-[-0.01em] text-foreground"
                            title={g.name}
                          >
                            {g.name}
                          </span>
                          {!isOpen && (
                            <span
                              aria-label={`${g.items.length} ${g.items.length === 1 ? "registro" : "registros"}`}
                              className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-destructive/12 text-destructive px-1.5 text-[11px] font-extrabold tabular-nums"
                            >
                              {g.items.length}
                            </span>
                          )}
                        </span>
                        <span className="mt-0.5 block truncate text-[12px] font-semibold leading-[15px] text-foreground">
                          {g.ownerName ?? "Sem proprietário"}
                        </span>
                      </span>
                    </button>
                    {isOpen && (
                      <RecordTree
                        items={g.items}
                        openId={openRec}
                        onToggle={(id) => setOpenRec((cur) => (cur === id ? null : id))}
                        onOpen={onOpen}
                        onResolve={onResolve}
                      />
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </div>
        <div aria-hidden className="mx-4 mt-2 h-3 shrink-0 border-t border-[var(--panel-div)] max-md:hidden" />
      </DialogContent>
    </Dialog>
  );
}

/** "Hoje" / "Ontem" / "Anteontem" (negrito) / "há N dias" — a idade do registro no card compacto. */
function AgoShort({ iso }: { iso: string }) {
  const day = dayIsoOf(iso);
  if (relativeDayWord(day)) return <RelDay iso={iso} />;
  const days = day ? Math.max(0, Math.round((Date.parse(todaySaoPauloIso()) - Date.parse(day)) / 86_400_000)) : 0;
  return <>{`há ${days} dias`}</>;
}

function visualMedia(r: AccountRecord) {
  return (r.media ?? []).filter((m) => m.url && (m.kind === "photo" || m.kind === "video"));
}

/**
 * Os registros de um imóvel aberto, ligados à foto dele por linhas finas (a "árvore"): todas saem 5px
 * acima do primeiro card, logo abaixo da foto do imóvel, descem e fazem a curva (raio 12px) até um ponto
 * encostado na lateral do card. O ramo do registro aberto fica um tom mais forte. As posições vêm da medida
 * real dos cards, então a linha acompanha o registro aberto, que é mais alto.
 */
function RecordTree({
  items,
  openId,
  onToggle,
  onOpen,
  onResolve,
}: {
  items: AccountRecord[];
  openId: string | null;
  onToggle: (id: string) => void;
  onOpen: (r: AccountRecord) => void;
  onResolve: (r: AccountRecord) => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [centers, setCenters] = useState<number[]>([]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const kids = Array.from(el.querySelectorAll<HTMLElement>(":scope > [data-tree-item]"));
      const next = kids.map((k) => Math.round(k.offsetTop + k.offsetHeight / 2));
      setCenters((cur) => (cur.length === next.length && cur.every((v, i) => v === next[i]) ? cur : next));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    for (const k of Array.from(el.children)) ro.observe(k);
    return () => ro.disconnect();
  }, [items, openId]);

  return (
    <div ref={ref} className="relative mt-2 pl-[46px]">
      {centers.map((c, i) => {
        const active = items[i]?.id === openId;
        return (
          <span key={`l${i}`} aria-hidden>
            <span
              className={`pointer-events-none absolute left-[18px] top-[-5px] w-[22px] rounded-bl-[12px] border-b-[1.5px] border-l-[1.5px] ${
                active ? "z-[2] border-foreground/[0.42]" : "z-[1] border-foreground/[0.14] dark:border-foreground/[0.13]"
              }`}
              style={{ height: c + 5 }}
            />
            <span
              className={`pointer-events-none absolute left-[37px] z-[3] size-[7px] rounded-full shadow-[0_0_0_2.5px_var(--panel)] max-md:shadow-[0_0_0_2.5px_var(--background)] ${
                active ? "bg-foreground/[0.42]" : "bg-foreground/[0.14] dark:bg-foreground/[0.13]"
              }`}
              style={{ top: c - 3 }}
            />
          </span>
        );
      })}
      {items.map((r, i) => (
        <div key={r.id} data-tree-item className={i ? "mt-2.5" : ""}>
          {r.id === openId ? (
            <OpenRecordCard
              record={r}
              onOpen={() => onOpen(r)}
              onResolve={() => onResolve(r)}
              onCollapse={() => onToggle(r.id)}
            />
          ) : (
            <CompactRecordCard record={r} onClick={() => onToggle(r.id)} />
          )}
        </div>
      ))}
    </div>
  );
}

/** Card compacto (76px): a foto ocupa a lateral esquerda inteira; título, "há N dias", descrição e hóspede. */
function CompactRecordCard({ record, onClick }: { record: AccountRecord; onClick: () => void }) {
  const visual = visualMedia(record);
  const m = visual[0];
  const { title, description } = recordText(record);
  const Icon = record.kind === "audio" ? Mic : FileText;
  return (
    <button
      type="button"
      data-clip-row
      onClick={onClick}
      aria-expanded={false}
      className="flex h-[76px] w-full min-w-0 items-stretch overflow-hidden rounded-[12px] bg-[rgba(236,229,220,0.35)] text-left shadow-[inset_0_0_0_1px_var(--border)] dark:bg-[var(--card-surface)] transition-opacity hover:opacity-90"
    >
      {m ? (
        <span className="relative w-[76px] shrink-0">
          {m.kind === "photo" ? (
            <img src={m.url!} alt="" loading="lazy" className="absolute inset-0 block size-full object-cover" />
          ) : (
            <span className="absolute inset-0 overflow-hidden">
              <VideoFrame url={m.url!} />
            </span>
          )}
          {visual.length > 1 && (
            <span
              className="absolute bottom-[5px] right-[5px] inline-flex h-[18px] items-center gap-[3px] rounded-[6px] bg-black/60 px-[5px] text-[10px] font-bold text-white"
              aria-label={`${visual.length} mídias`}
            >
              <Camera className="size-[11px]" strokeWidth={2.2} />
              {visual.length}
            </span>
          )}
        </span>
      ) : (
        <span className="grid w-[76px] shrink-0 place-items-center bg-foreground/[0.055] shadow-[inset_-1px_0_0_var(--border)]">
          <Icon className="size-[22px] text-[var(--faint)]" strokeWidth={1.8} />
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-col justify-center py-2 pl-3 pr-3.5">
        <span className="flex items-baseline justify-between gap-2">
          <span
            className={`min-w-0 truncate text-[14.5px] font-bold leading-[19px] ${
              hasTitle(record) ? "text-foreground" : "italic text-muted-foreground"
            }`}
          >
            {title}
          </span>
          <span className="shrink-0 text-[11.5px] font-semibold leading-[15px] text-[var(--faint)]">
            <AgoShort iso={record.createdAt} />
          </span>
        </span>
        {description && (
          <span className="mt-[3px] truncate text-[12.5px] font-medium leading-[17px] text-muted-foreground">
            {description}
          </span>
        )}
        {record.guestName && (
          <span className="mt-[5px] flex min-w-0 items-center gap-[5px] text-[11.5px] font-semibold leading-[15px] text-[var(--faint)]">
            <User className="size-[13px] shrink-0" strokeWidth={2} />
            <span className="truncate">{record.guestName}</span>
          </span>
        )}
      </span>
    </button>
  );
}

/** Registro aberto: foto 138px com data e fotos, título, descrição, dados e as duas ações. */
function OpenRecordCard({
  record,
  onOpen,
  onResolve,
  onCollapse,
}: {
  record: AccountRecord;
  onOpen: () => void;
  onResolve: () => void;
  onCollapse: () => void;
}) {
  const visual = visualMedia(record);
  const m = visual[0];
  const { title, description } = recordText(record);
  const onlyPhotos = visual.every((x) => x.kind === "photo");
  const mediaLabel = `${visual.length} ${
    onlyPhotos ? (visual.length === 1 ? "foto" : "fotos") : visual.length === 1 ? "mídia" : "mídias"
  }`;
  const range = fmtStayRange(record.checkinDate, record.checkoutDate);
  const reservation = [record.reservationCode, range].filter(Boolean).join(" · ");
  const origin = record.cardMode ? MODE_LABEL[record.cardMode] : "Registros";
  const rows: Array<[string, string]> = [];
  if (record.guestName) rows.push(["Hóspede", record.guestName]);
  if (reservation) rows.push(["Reserva", reservation]);
  rows.push(["Registrado por", `${record.createdByName ?? "Equipe"} · ${origin}`]);
  return (
    <div
      data-clip-row
      className="overflow-hidden rounded-[12px] bg-[rgba(236,229,220,0.35)] shadow-[inset_0_0_0_1px_var(--border)] dark:bg-[var(--card-surface)]"
    >
      <button
        type="button"
        onClick={onOpen}
        aria-label="Abrir registro"
        className="relative block h-[138px] w-full overflow-hidden"
      >
        {m ? (
          m.kind === "photo" ? (
            <img src={m.url!} alt="" loading="lazy" className="block size-full object-cover" />
          ) : (
            <span className="absolute inset-0">
              <VideoFrame url={m.url!} />
            </span>
          )
        ) : (
          // Sem foto: a mesma área neutra com o ícone do registro do card compacto (mockups 10/11).
          <span className="absolute inset-0 grid place-items-center bg-foreground/[0.055] shadow-[inset_0_-1px_0_var(--border)]">
            {record.kind === "audio" ? (
              <Mic className="size-[30px] text-[var(--faint)]" strokeWidth={1.8} />
            ) : (
              <FileText className="size-[30px] text-[var(--faint)]" strokeWidth={1.8} />
            )}
          </span>
        )}
        <span className="absolute bottom-2.5 left-2.5 inline-flex h-6 items-center gap-[5px] rounded-[8px] bg-black/55 px-[9px] text-[11px] font-bold text-white">
          <CalendarDays className="size-[13px]" strokeWidth={2} />
          <RelDayTime iso={record.createdAt} />
        </span>
        {m && (
          <span className="absolute bottom-2.5 right-2.5 inline-flex h-6 items-center gap-1 rounded-[8px] bg-black/55 px-[9px] text-[11px] font-bold text-white">
            <Camera className="size-[11px]" strokeWidth={2.2} />
            {mediaLabel}
          </span>
        )}
      </button>
      <div className="px-3.5 pb-3 pt-3.5">
        <button type="button" onClick={onOpen} className="block w-full text-left">
          <span
            className={`block font-display text-[16px] font-bold leading-[21px] tracking-[-0.015em] ${
              hasTitle(record) ? "text-foreground" : "italic text-muted-foreground"
            }`}
          >
            {title}
          </span>
          {description && (
            <span className="mt-1 block text-[13.5px] font-medium leading-[19px] text-muted-foreground">
              {description}
            </span>
          )}
        </button>
        <div className="mt-2.5 border-t border-foreground/[0.065] pt-1">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3 py-[7px] text-[12.5px] font-medium leading-4">
              <span className="shrink-0 text-muted-foreground">{k}</span>
              <span className="min-w-0 text-right font-semibold text-foreground">{v}</span>
            </div>
          ))}
        </div>
        <div className="mt-2.5 flex gap-2">
          <button
            type="button"
            onClick={onResolve}
            className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-[10px] bg-success text-[13px] font-bold text-success-foreground transition-opacity hover:opacity-90"
          >
            <Check className="size-[13px]" strokeWidth={2.6} />
            Marcar como resolvido
          </button>
          <button
            type="button"
            onClick={onCollapse}
            aria-expanded
            className="inline-flex h-10 shrink-0 items-center justify-center rounded-[10px] bg-foreground/[0.055] px-3.5 text-[13px] font-bold text-foreground shadow-[inset_0_0_0_1px_var(--border)]"
          >
            Recolher
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Contador/filtro de uma categoria. Mesma casca dos KPIs da Operacional.
 *
 * A COR DO NÚMERO É UM SEMÁFORO, NÃO UMA ETIQUETA (pedido explícito,
 * 10/09/2026): zerado é BRANCO em todas as categorias — não há nada ali, nada
 * a sinalizar. Acima de zero, a cor diz o quanto aquilo pesa: manutenção e
 * dano em vermelho (é trabalho parado), esquecidos e outros em âmbar (é
 * atenção), auditoria de limpeza no violeta de sempre (é rotina, não alarme)
 * e "Todos" sempre branco, porque somar tudo não é sinal de nada.
 *
 * Cartão zerado NÃO é mais esmaecido — todos têm a mesma tonalidade.
 */
/* PADRÃO "PRESENÇA" (18/09/2026): o NÚMERO não tem mais cor própria. Seis
   cartões, cada um com o seu tom, era o que fazia esta tela parecer um
   carnaval — e, pior, dava o mesmo peso visual a "31 limpezas" (rotina) e a
   "1 manutenção" (problema). Agora o número é sempre cor de texto e a
   categoria vira um FIO de 2px na aresta de cima do cartão. */
/* A COR DA CATEGORIA MUDOU DE LUGAR (mockup aprovado, 18/09/2026). Era um fio
   de 2px na aresta de cima de cada cartão; com os seis virando um BLOCO só, o
   fio da segunda fileira cairia no meio da peça. Foi para a caixinha do
   ícone, que está sempre dentro da célula e funciona em qualquer posição da
   grade. O mapa é o mesmo de sempre: rosa terroso = problema, âmbar =
   atenção, verde sálvia = rotina em ordem. */
const CARD_ICON_TONE: Record<RecordCategory, string> = {
  maintenance: "var(--destructive)",
  damage: "var(--destructive)",
  incident: "var(--destructive)",
  forgotten: "var(--color-ds-atencao)",
  cleaning: "var(--color-ds-ok)",
  cleaning_audit: "oklch(0.68 0.08 220)",
  other: "var(--color-ds-atencao)",
};

/**
 * Card de status do filtro — mesma anatomia do `StatCard` (Limpeza): caixinha
 * de ícone cinza + rótulo em caixa alta + número grande centralizado + aviso.
 * Paleta neutra (a cor do status fica nos cartões dos imóveis). Selecionado:
 * luz no topo, fio em gradiente na borda de cima e indicador embaixo, em tom
 * claro neutro (opção N1 aprovada em 04/10/2026).
 */
/**
 * Falha ao ler NÃO é lista vazia (29/12/2026): sem isto a tela mostrava zeros e "Os registros feitos nos cards
 * aparecem aqui." para uma conta com centenas de registros quando a leitura falhava.
 */
function RecordsLoadError({ onRetry, retrying }: { onRetry: () => void; retrying: boolean }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 py-12 text-center">
      <p className="text-sm text-muted-foreground">
        Não foi possível carregar os registros agora. Eles continuam salvos.
      </p>
      <button
        type="button"
        onClick={onRetry}
        disabled={retrying}
        className="rounded-full bg-secondary px-4 py-2 text-sm font-semibold text-foreground transition hover:bg-secondary/80 disabled:opacity-60"
      >
        {retrying ? "Tentando de novo…" : "Tentar de novo"}
      </button>
    </div>
  );
}

function StatusCell({
  label,
  icon: Icon,
  open,
  loading,
  active,
  onClick,
}: {
  label: string;
  icon: React.ElementType;
  open: number;
  loading?: boolean;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-haspopup="dialog"
      aria-label={`${label}: ${open} em aberto`}
      className="ds-3d ds-3d-hover relative flex h-full w-full flex-col gap-1 overflow-hidden rounded-[14px] border-0 bg-card px-2.5 pb-2.5 pt-3 text-left transition hover:bg-secondary/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
      style={
        active
          ? {
              background:
                "linear-gradient(180deg, color-mix(in oklab, var(--foreground) 14%, transparent), transparent 75%), var(--card)",
            }
          : undefined
      }
    >
      {active && (
        <>
          <span
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-0 h-[2px]"
            style={{
              background: "linear-gradient(90deg, transparent, var(--foreground), transparent)",
            }}
          />
          <span
            aria-hidden
            className="pointer-events-none absolute bottom-0 left-1/2 h-[3px] w-[26px] -translate-x-1/2 rounded-t-full bg-foreground"
          />
        </>
      )}
      <StatHead icon={Icon} label={label} />
      <div
        className={`w-full pt-1.5 text-center font-display text-[21px] font-bold leading-none tracking-[-0.03em] tabular-nums ${
          open > 0 || loading ? "" : "text-muted-foreground"
        }`}
        style={
          active
            ? { textShadow: "0 0 14px color-mix(in oklab, var(--foreground) 35%, transparent)" }
            : undefined
        }
      >
        {loading ? "—" : open}
      </div>
    </button>
  );
}

/**
 * Uma CÉLULA do bloco de contadores — não é mais um cartão solto.
 *
 * Pedido explícito (18/09/2026): "é possível fazer o mesmo com os cards?
 * separando certinho para que cada quadrado seja clicável naquela
 * informação". Seis cartões com respiro entre eles viraram uma peça única com
 * fios internos; cada quadrado continua sendo o seu próprio clique.
 *
 * O selecionado ganha uma placa POR DENTRO, com respiro da borda: um fundo
 * que fosse até a borda brigaria com o canto arredondado do bloco.
 */
function CategoryCard({
  label,
  count,
  tone,
  icon: Icon,
  active,
  loading,
  onClick,
}: {
  label: string;
  count: number;
  tone: RecordCategory | null;
  icon: React.ElementType;
  active: boolean;
  loading: boolean;
  onClick: () => void;
}) {
  const cor = tone && count > 0 ? CARD_ICON_TONE[tone] : null;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className="relative flex w-full flex-col px-2 pb-3 pt-3 text-left transition-colors hover:bg-foreground/[0.03]"
    >
      {active && (
        <span
          aria-hidden
          /* A MANCHA OCUPA A CÉLULA INTEIRA (pedido explícito, 18/09/2026):
             com `inset-1` sobrava uma moldura do fundo em volta e os fios
             internos apareciam colados na direita e embaixo. Agora vai de
             aresta a aresta — o raio de canto quem dá é a casca do bloco,
             que já recorta o que passa. */
          className="absolute inset-0 bg-foreground/[0.07] shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--foreground)_14%,transparent)]"
        />
      )}
      <div className="relative flex w-full min-w-0 items-center justify-center gap-1.5">
        <span
          className="grid size-5 shrink-0 place-items-center rounded-[7px]"
          style={cor ? { background: `color-mix(in oklab, ${cor} 12%, transparent)`, color: cor } : undefined}
        >
          <Icon className={`size-3 ${cor ? "" : "text-muted-foreground"}`} strokeWidth={2} />
        </span>
        <span
          className="ds-eyebrow min-w-0 truncate text-[8.5px] tracking-[0.04em] text-muted-foreground"
          title={label}
        >
          {label}
        </span>
      </div>
      <span className="relative w-full pt-2 text-center font-display text-[18px] font-bold leading-none tracking-[-0.03em] tabular-nums">
        {loading ? "—" : count}
      </span>
    </button>
  );
}

/** O fio entre as células do bloco. */
const FIO_INTERNO = "bg-[color-mix(in_oklab,var(--foreground)_11%,transparent)]";

/** Envolve cada célula e desenha os fios: vertical à esquerda (menos na 1ª
 *  coluna) e horizontal em cima (só a partir da 2ª fileira). */
function CategoriaCelula({
  i,
  ativo,
  children,
}: {
  i: number;
  /** Índice da célula selecionada no bloco (0 = "Todos"). */
  ativo: number;
  children: React.ReactNode;
}) {
  const euSou = i === ativo;
  const esquerdaAcesa = ativo === i - 1 && i % 3 !== 0;
  const cimaAcesa = ativo === i - 3;
  return (
    <div className="relative">
      {i % 3 !== 0 && !euSou && !esquerdaAcesa && (
        <span aria-hidden className={`absolute inset-y-2 left-0 w-px ${FIO_INTERNO}`} />
      )}
      {i >= 3 && !euSou && !cimaAcesa && (
        <span aria-hidden className={`absolute inset-x-2 top-0 h-px ${FIO_INTERNO}`} />
      )}
      {children}
    </div>
  );
}

/**
 * O CARTÃO DO IMÓVEL EM DOIS ANDARES (mockup B, aprovado 10/09/2026).
 *
 * Antes era uma fileira de quadrados cinzentos com um ponto de 6px: um dano
 * sem conserto e uma foto de auditoria eram visualmente o mesmo quadrado. O
 * cartão passa a admitir que há duas naturezas ali dentro —
 *
 *   A RESOLVER  o que abriu pendência e ela ainda está de pé (dano,
 *               manutenção, objeto esquecido). Vira LINHA, com título
 *               legível, porque é trabalho e trabalho precisa de nome.
 *   REGISTROS   o resto. Continua miniatura, porque é prova.
 *
 * Sem nada em aberto o primeiro andar não existe e o cartão fica igual ao de
 * antes — a mesma regra de sempre: o aviso só aparece quando há aviso.
 */
/**
 * A FAIXA LATERAL DO CARTÃO DO IMÓVEL (pedido explícito, 10/09/2026).
 *
 * Mesma barra de 3px dos cards do Kanban, mas dizendo outra coisa: aqui ela
 * responde "o que mais tem neste imóvel?" antes de a pessoa ler qualquer
 * linha. A cor é a da CATEGORIA MAIS FREQUENTE entre os registros daquele
 * imóvel, com UMA exceção pedida pelo cliente:
 *
 *   "só nunca usar a cor da auditoria de limpeza quando tiver registro de
 *    outras categorias junto. só usar a cor da auditoria da limpeza quando só
 *    tiver isso no imóvel"
 *
 * Faz sentido: auditoria é ROTINA — todo imóvel limpo gera vídeo, então ela
 * ganharia quase sempre na contagem e a faixa viraria uma fileira roxa que não
 * informa nada. Tirando-a da disputa, a faixa passa a mostrar o que exige
 * atenção; roxo então significa exatamente "aqui só há prova de limpeza, nada
 * pendente".
 *
 * Empate: vence a mais grave — dano, depois manutenção, depois esquecidos,
 * depois outros.
 */
/**
 * O DEGRADÊ MORA DENTRO DA BARRA (pedido explícito, 10/09/2026).
 *
 * A primeira tentativa deixava a cor sangrar para dentro do cartão e o
 * cliente cortou na hora: "eu não quero que a cor vaze para o quadrante, eu
 * só quero que o efeito da barra conceda uma leveza na cor, sem torná-la
 * gritante".
 *
 * Então a faixa continua sendo SÓ a faixa — nada invade o conteúdo. O que
 * mudou é que ela deixou de ser um bloco chapado: cheia na quina de fora e
 * dissolvendo até quase transparente do lado de dentro. De longe continua
 * dizendo a cor; de perto é um fio de luz, não um adesivo.
 *
 * Dois botões de ajuste, se quiser calibrar: a LARGURA (`w-[4px]`) e a
 * OPACIDADE das duas pontas do degradê.
 */
/* O TRAÇO DE CATEGORIA — 2px na lateral, sumindo nas duas pontas. É o mesmo
   desenho da faixa de limpeza da Operacional (padrão "Presença", 18/09/2026):
   antes era um bloco cheio de 4px correndo a altura toda do cartão, a coisa
   mais colorida da tela depois dos seis cartões de contagem. */
const STRIPE_GRADIENT: Record<RecordCategory, string> = {
  damage: "bg-gradient-to-b from-transparent via-destructive to-transparent",
  incident: "bg-gradient-to-b from-transparent via-destructive to-transparent",
  maintenance: "bg-gradient-to-b from-transparent via-destructive to-transparent",
  forgotten: "bg-gradient-to-b from-transparent via-warning to-transparent",
  other: "bg-gradient-to-b from-transparent via-muted-foreground to-transparent",
  cleaning: "bg-gradient-to-b from-transparent via-success to-transparent",
  cleaning_audit: "bg-gradient-to-b from-transparent via-sky-500 to-transparent",
};

/** Ordem de desempate, da mais grave para a menos. */
const STRIPE_PRIORITY: RecordCategory[] = ["damage", "maintenance", "forgotten", "other"];

function stripeCategory(records: ReadonlyArray<AccountRecord>): RecordCategory | null {
  if (records.length === 0) return null;
  const count = new Map<RecordCategory, number>();
  for (const r of records) count.set(r.category, (count.get(r.category) ?? 0) + 1);

  // Auditoria de limpeza fica FORA da disputa enquanto houver qualquer outra
  // categoria no imóvel.
  let best: RecordCategory | null = null;
  let bestCount = 0;
  for (const key of STRIPE_PRIORITY) {
    const n = count.get(key) ?? 0;
    if (n > bestCount) {
      best = key;
      bestCount = n;
    }
  }
  if (best) return best;
  return (count.get("cleaning_audit") ?? 0) > 0 ? "cleaning_audit" : null;
}

/**
 * OS QUADRADOS DA LINHA (pedido explícito, 03/10/2026: "esses quadrados
 * precisam ficar com as imagens mais antigas preenchendo-os"). Antes eles
 * olhavam só o registro PRINCIPAL de cada situação — que quase sempre é a
 * nota de texto, sem arquivo — e por isso mostravam um ícone de papel mesmo
 * quando a situação tinha fotos e vídeos dentro. Agora juntam TODAS as mídias
 * visuais (foto e vídeo) dos registros da linha e mostram as mais ANTIGAS
 * primeiro. Vídeo aparece pelo primeiro quadro, como na tira de anexos da
 * pendência. Só quando não há nenhuma imagem a linha volta ao ícone do tipo.
 */
type RowSquare = {
  id: string;
  kind: AccountRecord["kind"];
  url: string | null;
  record: AccountRecord;
};

function rowSquares(records: AccountRecord[], max: number): RowSquare[] {
  const seen = new Set<string>();
  const visuals: (RowSquare & { at: string })[] = [];
  const push = (
    id: string,
    kind: AccountRecord["kind"],
    url: string | null,
    at: string,
    record: AccountRecord,
  ) => {
    if (!url || (kind !== "photo" && kind !== "video") || seen.has(id)) return;
    seen.add(id);
    visuals.push({ id, kind, url, at, record });
  };
  for (const r of records) {
    for (const m of r.media ?? []) push(m.id, m.kind, m.url, m.createdAt, r);
    push(r.id, r.kind, r.url, r.createdAt, r);
  }
  if (visuals.length > 0) {
    return visuals.sort((a, b) => a.at.localeCompare(b.at)).slice(0, max);
  }
  return records
    .slice(0, max)
    .map((r) => ({ id: r.id, kind: "note" as const, url: null, record: r }));
}

/**
 * SEÇÃO DE STATUS — o MESMO cabeçalho da página Guias (pedido explícito,
 * 03/10/2026: "deixar a visão em registros tão clean quanto a da página
 * guias... colocar o título/status exatamente como colocamos na aba guias").
 * Saiu o quadrante de fundo: o título fica centrado entre dois fios na cor do
 * status, e os cartões ocupam a largura inteira, alinhados com a busca e o
 * resumo.
 *
 * Ajuste aprovado no mesmo dia (mockup L1b): a contagem é SÓ O NÚMERO, colada
 * ao título ("remova a palavra imóveis... coloque ao lado do título"), e o
 * conjunto ícone + título + número fica centrado na LARGURA TOTAL, não no
 * espaço que sobra — por isso as duas colunas laterais são iguais
 * (`minmax(0,1fr)`) e os fios podem encolher até zero. O ordenar fecha a
 * linha à direita.
 */
function StatusSection({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section aria-label={label} className="relative min-w-0">
      {/* Sem divisor com rótulo (pedido, 05/11/2026): os cartões seguem direto, no fluxo da página. */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-2.5">{children}</div>
    </section>
  );
}

/**
 * O CHIP DO CARTÃO — proposta A aprovada em 04/10/2026 ("parece ter ficado
 * bom... vamos implementar para fazer um teste"), a visão de Registros
 * adaptada ao cartão da página Guias (foto à esquerda, proprietário com o
 * ícone de mensagem, título em uma linha). No lugar da barra de progresso de
 * Guias entram dois chips: pendências (rosa terroso = há o que resolver) e
 * registros (neutro = acervo, prova). Cada um abre a MESMA lista de antes —
 * nenhuma regra, ordem ou dado mudou, só a forma.
 *
 * `forwardRef` + spread: o gatilho do Popover (`asChild`) injeta ref, onClick
 * e aria-* aqui dentro. O texto que a linha antiga dizia ("2 pendências") vai
 * para `aria-label` e `title`, para leitor de tela e para o toque longo.
 */
export const StatChip = forwardRef<
  HTMLButtonElement,
  {
    tone: "pending" | "records";
    count: number;
    open?: boolean;
  } & React.ButtonHTMLAttributes<HTMLButtonElement>
>(function StatChip({ tone, count, open, ...rest }, ref) {
  const pending = tone === "pending";
  return (
    <button
      ref={ref}
      type="button"
      aria-label={pending ? `${count} pendências` : `${count} registros`}
      {...rest}
      className={`inline-flex h-[22px] shrink-0 items-center gap-[5px] rounded-full border px-2 text-[11px] font-bold tabular-nums transition-colors ${
        pending
          ? "border-destructive/30 bg-destructive/12 text-destructive hover:bg-destructive/18"
          : "border-foreground/25 bg-foreground/[0.11] text-foreground hover:bg-foreground/[0.17]"
      } ${open ? "ring-1 ring-foreground/25" : ""}`}
    >
      {pending ? (
        <CircleAlert className="size-3" />
      ) : (
        <Camera className="size-3 text-foreground/70" />
      )}
      {/* "Pendências" ESCRITO ao lado do ícone (pedido, 05/10/2026): só o
          número não dizia o que era. O chip de registros continua só com o
          número — a câmera já diz. */}
      {pending && <span className="font-semibold">Pendências</span>}
      {count}
    </button>
  );
});

function PropertyCard({
  group,
  onOpen,
  onResolve,
  stripOpen,
  onToggleStrip,
  pendingOpen,
  onTogglePending,
  recCount = 0,
  category = null,
  hideHistory = false,
}: {
  /** Séries de recorrência do imóvel (ativas + pausadas): chip ↻ e aba "Recorrências". */
  recCount?: number;
  /** Categoria filtrada: o acervo passa a se chamar "Histórico de <categoria>". */
  category?: RecordCategory | null;
  /** Filtro estrito: o histórico (já resolvido) não aparece. */
  hideHistory?: boolean;
  group: Group;
  onOpen: (r: AccountRecord) => void;
  onResolve: (r: AccountRecord) => void;
  /** Acervo aberto? Quem decide é a página — só um imóvel por vez. */
  stripOpen: boolean;
  onToggleStrip: () => void;
  /** Pendências abertas? Mesma regra do acervo, estado próprio. */
  pendingOpen: boolean;
  onTogglePending: () => void;
}) {
  // "+N a resolver" EXPANDE A PRÓPRIA LISTA (pedido explícito, 10/09/2026).
  // Abrir no lugar é mais barato que recortar a página e é o que a pessoa
  // espera de um "+N". Recolher zera: reabrir mostrando a lista inteira, sem
  // ninguém ter pedido, é surpresa — e surpresa em tela de operação é ruído.
  const hasPending = group.pending.length > 0;
  const [recOpen, setRecOpen] = useRestorableState("RecordsWorkspace:PropertyCard:recOpen", false, { perInstance: true });
  // A CÂMERA MOSTRA TODOS OS REGISTROS (pedido explícito, 05/10/2026): com ou
  // sem pendência, ela é o HISTÓRICO inteiro do imóvel — as pendências abertas
  // também entram, e não só os já resolvidos.
  const allRecords = [...group.pending, ...group.rest].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
  const showRest = allRecords.length > 0 && !hideHistory;
  // As miniaturas da gaveta têm sempre o tamanho curto (44px): cabem seis na
  // largura do celular, e o sexto vira o "+N".
  // QUANTOS QUADRADOS CABEM NA LINHA (05/10/2026): antes eram sempre 6, mas a
  // grade tem 7 colunas na largura do celular — o "+N" ficava na 6ª e a última
  // coluna sobrava vazia, em vez de o "+N" ocupar o último espaço. Agora a
  const propertyCovers = usePropertyCoverUrls(group.propertyId);
  // largura real decide, e o "+N" é sempre o ÚLTIMO quadrado da linha.
  const gridRef = useRef<HTMLDivElement>(null);
  const [thumbCap, setThumbCap] = useState(6);
  // "+N": abre a lista dos registros que o número representa (05/10/2026).
  const [moreOpen, setMoreOpen] = useRestorableState("RecordsWorkspace:PropertyCard:moreOpen", false, { perInstance: true });
  useEffect(() => {
    const el = gridRef.current;
    if (!el || !stripOpen) return;
    const measure = () => {
      // 44px de quadrado e no mínimo 6px entre eles.
      const cols = Math.max(2, Math.floor((el.clientWidth + 6) / (44 + 6)));
      setThumbCap(cols);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [stripOpen]);

  // A faixa lê o cartão INTEIRO — pendências e acervo —, não só o que está
  // visível depois do corte.
  const stripe = stripeCategory([...group.pending, ...group.rest]);

  const historyOfCategory = !!category && PENDING_LIST.includes(category);
  const restLabel = historyOfCategory
    ? `Histórico de ${CATEGORY_BY_KEY.get(category as RecordCategory)?.short ?? ""}`
    : `${allRecords.length} ${allRecords.length === 1 ? "registro" : "registros"}`;
  const pendingLabel = `${group.pending.length} ${group.pending.length === 1 ? "pendência" : "pendências"}`;

  // A FRASE DE BAIXO DO TÍTULO (30/10/2026): com pendência aberta não há frase — a etiqueta "Mais
  // antiga há…" saiu a pedido; sem pendência, diz quando foi o último registro.
  const subtitle =
    !hasPending && showRest
      ? historyOfCategory
        ? (
            <>
              {`${group.rest.length} ${group.rest.length === 1 ? "resolvido" : "resolvidos"} · Último: `}
              <LastStamp iso={group.rest[0].createdAt} />
            </>
          )
        : (
            <>
              Último registro: <LastStamp iso={group.rest[0].createdAt} />
            </>
          )
      : null;

  return (
    /* MESMA CASCA DOS CARDS DA OPERACIONAL E DE GUIAS (18/09/2026): canto de
       14px e o traço de 2px de categoria que some nas pontas. */
    <div className={PANEL_SHELL}>
      {stripe && (
        <span
          aria-hidden
          className={`pointer-events-none absolute inset-y-0 left-0 z-10 w-[2px] ${STRIPE_GRADIENT[stripe]}`}
        />
      )}
      {/* `relative` mantém o conteúdo acima da faixa. */}
      {/* PADRÃO DOS CARTÕES DE IMÓVEL (mockup aprovado, 08/11/2026): mesma altura (96px), foto
          quadrada de 96px colada à esquerda, recuos e título dos cartões dos Guias Digitais. */}
      <div className="relative flex h-[96px] min-w-0">
        {/* A FOTO É A CAPA DO IMÓVEL, como em Guias (escolha do cliente,
            04/10/2026). `coverUrl` só existe em "Por imóvel": em "Por data" o
            cartão reúne vários imóveis e não há uma capa que o represente. */}
        {group.showsCover && (
          <div className="relative w-24 shrink-0 overflow-hidden bg-secondary">
            <CoverImage urls={propertyCovers} />
          </div>
        )}
        <div className="flex min-w-0 flex-1 flex-col justify-between gap-1.5 py-2.5 pl-3.5 pr-2.5">
          <div className="grid min-w-0 gap-1">
            {/* Regra global (29/10/2026): título do imóvel primeiro, proprietário logo abaixo. */}
            <span className="ds-card-title leading-tight" title={group.label}>
              {group.label}
            </span>
            {/* PROPRIETÁRIO COM O ÍCONE DE MENSAGEM PADRÃO — o mesmo botão que
                Guias usa (regra do projeto: todo nome de imóvel carrega o
                proprietário). */}
            {group.sublabel && (
              <OwnerLine
                name={group.sublabel}
                phone={group.ownerPhone}
                country={group.ownerPhoneCountry}
                phonePosition="adjacent"
              />
            )}
          </div>

          <div className="flex min-w-0 items-center gap-2">
            {hasPending && (
              <>
                <StatChip
                  tone="pending"
                  count={group.pending.length}
                  open={pendingOpen}
                  onClick={onTogglePending}
                  aria-label={pendingLabel}
                  title={pendingLabel}
                />
                {/* JANELA CENTRADA NA TELA (pedido explícito, 05/10/2026): o
                    popover nascia colado no chip e ficava torto/cortado.
                    Como Dialog ela centraliza sozinha e herda raio 16. */}
                {recCount === 0 && (
                <Dialog
                  open={pendingOpen}
                  onOpenChange={(v) => v !== pendingOpen && onTogglePending()}
                >
                  <DialogContent
                    className={cn("max-h-[90dvh] w-[min(372px,calc(100vw-2rem))] gap-0 overflow-x-hidden overflow-y-auto p-0", TELA_CHEIA_CLASS)}
                    aria-describedby={undefined}
                  >
                    <PendingPopoverBody group={group} onOpen={onOpen} onResolve={onResolve} />
                  </DialogContent>
                </Dialog>
                )}
              </>
            )}
            {showRest && (
              <StatChip
                tone="records"
                count={allRecords.length}
                open={stripOpen}
                onClick={onToggleStrip}
                aria-expanded={stripOpen}
                aria-label={restLabel}
                title={restLabel}
              />
            )}
            {recCount > 0 && (
              <>
                <RecurrenceChip
                  count={recCount}
                  open={recOpen}
                  onClick={() => setRecOpen(true)}
                  aria-label={`${recCount} ${recCount === 1 ? "recorrência" : "recorrências"}`}
                  title={`${recCount} ${recCount === 1 ? "recorrência" : "recorrências"}`}
                />
                <PropertyPendingWindow
                  open={pendingOpen || recOpen}
                  onClose={() => {
                    if (pendingOpen) onTogglePending();
                    setRecOpen(false);
                  }}
                  initialTab={recOpen ? "rec" : "pend"}
                  propertyId={group.propertyId}
                  name={group.label}
                  covers={propertyCovers}
                  owner={group.sublabel ? { name: group.sublabel, phone: group.ownerPhone, country: group.ownerPhoneCountry } : null}
                  pending={group.pending.map((r) => {
                    const t = recordText(r);
                    const ago = agoLabel(r.createdAt);
                    return {
                      id: r.id,
                      title: t.title,
                      description: t.description,
                      categoryLabel: PENDING_TAG_LABEL[r.category] ?? CATEGORY_BY_KEY.get(r.category)?.label ?? "Registro",
                      author: r.createdByName ?? "Equipe",
                      when: ago.label,
                      hot: ago.hot,
                      onDetails: () => onOpen(r),
                    };
                  })}
                />
              </>
            )}
            {/* "Último registro" na MESMA linha do chip (mockup de 08/11/2026): o cartão de 96px
                não comporta uma linha a mais. */}
            {subtitle && (
              <span className="min-w-0 truncate text-[11px] text-muted-foreground/80">{subtitle}</span>
            )}
          </div>
        </div>
      </div>

      {/* A GAVETA DE MINIATURAS abre ABAIXO do cartão ao tocar no chip de
          registros — o mesmo acervo de antes, só que dentro da casca. O acervo
          abre RECOLHIDO e só um imóvel fica aberto por vez; quem controla
          isso é a página, não o cartão. Miniaturas de tamanho FIXO, não de
          largura proporcional: em colunas elásticas elas viravam quadrados
          gigantes no desktop. */}
      {stripOpen && showRest && (
        <div className="relative border-t border-border/50 px-3 pb-3 pt-2.5">
          <div
            ref={gridRef}
            className="grid justify-between gap-y-1"
            style={{ gridTemplateColumns: `repeat(${thumbCap}, 44px)` }}
          >
            {allRecords.slice(0, thumbCap).map((r, i) => {
              const isLastSlot = i === thumbCap - 1;
              const hidden = allRecords.length - thumbCap;
              if (isLastSlot && hidden > 0) {
                return (
                  <MoreThumb
                    key="more"
                    small
                    count={hidden + 1}
                    onClick={() => setMoreOpen(true)}
                  />
                );
              }
              return <Thumb key={r.id} record={r} small onOpen={() => onOpen(r)} />;
            })}
          </div>
          {/* JANELA DO "+N" (mockup "Mais registros do imóvel", aprovado em
              05/10/2026): antes o "+9" abria um registro qualquer. Agora abre
              a lista dos que ele representa, no desenho da janela de
              Pendências. Tocar numa linha abre o registro por cima; fechar
              volta para esta lista. */}
          <Dialog open={moreOpen} onOpenChange={setMoreOpen}>
            <DialogContent cover
              className={cn("sg-hero-top flex max-h-[90dvh] w-[min(520px,calc(100vw-2rem))] flex-col gap-0 overflow-hidden p-0", TELA_CHEIA_CLASS)}
              aria-describedby={undefined}
            >
              <MoreRecordsBody
                group={group}
                records={allRecords.slice(Math.max(0, thumbCap - 1))}
                onOpen={onOpen}
              />
            </DialogContent>
          </Dialog>
        </div>
      )}
    </div>
  );
}

/** Faixa da categoria SÓLIDA (galeria "Mais registros", mockup MaisReg-B de 27/11/2026): texto branco por cima. */
const CATEGORY_SOLID: Record<RecordCategory, string> = {
  forgotten: "bg-warning/80",
  damage: "bg-destructive/80",
  incident: "bg-destructive/80",
  cleaning: "bg-success/80",
  cleaning_audit: "bg-sky-500/80",
  maintenance: "bg-destructive/80",
  other: "bg-muted-foreground/70",
};

/** Registro concluído: esmaecido, mas continua clicável (abre a resolução). */
const CONCLUDED_CLASS = "opacity-50 [filter:grayscale(.9)_saturate(.6)]";

/** "Outubro de 2026" — o rótulo do mês na janela "Mais registros do imóvel". */
function monthLabel(iso: string): string {
  const s = new Date(iso).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Miniatura do registro (foto, quadro do vídeo ou ícone) com a contagem de mídias. */
function MoreRecordMedia({ record, badgeClass }: { record: AccountRecord; badgeClass: string }) {
  const visual = (record.media ?? []).filter((m) => m.url && (m.kind === "photo" || m.kind === "video"));
  const m = visual[0];
  return (
    <>
      {m?.kind === "photo" ? (
        <img src={m.url!} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" />
      ) : m?.kind === "video" ? (
        <VideoFrame url={m.url!} />
      ) : (
        <RecordCover record={record} size="sm" />
      )}
      {visual.length > 1 && (
        <span
          className={cn(
            "absolute z-[1] grid h-[16px] min-w-[16px] place-items-center rounded-full bg-black/55 px-1 text-[10px] font-bold leading-none tabular-nums text-white",
            badgeClass,
          )}
          aria-label={`${visual.length} mídias`}
        >
          {visual.length}
        </span>
      )}
    </>
  );
}

/**
 * JANELA "MAIS REGISTROS DO IMÓVEL" (mockups MaisReg-A lista e MaisReg-B galeria, ajustados em 27/11/2026;
 * pedido explícito, 01/12/2026: "as duas, com um botão para mudar entre uma e outra na barra de filtros").
 * Capa com a foto desfocada, título e o nome do proprietário (sem rótulo e sem ícone); barra de busca com o
 * botão lista/galeria e UM filtro de categorias; registros agrupados por mês, pendentes no topo e concluídos
 * esmaecidos (continuam clicáveis). No celular a data e o "‹ Voltar" ficam sobre a foto e a página inteira
 * rola; no desktop é janela, com anticorte para baixo (a lista termina na última linha inteira).
 */
function MoreRecordsBody({
  group,
  records,
  onOpen,
}: {
  group: Group;
  records: AccountRecord[];
  onOpen: (r: AccountRecord) => void;
}) {
  const first = records[0];
  const covers = usePropertyCoverUrls(group.propertyId);
  const [view, setView] = useRestorableState<"list" | "grid">("RecordsWorkspace:MoreRecords:view", "list");
  const [q, setQ] = useState("");
  const [cats, setCats] = useState<string[]>([]);
  const catOptions = useMemo(() => {
    const out: { key: string; label: string; dot: string; n: number }[] = [];
    for (const r of records) {
      let o = out.find((x) => x.key === r.category);
      if (!o) {
        const meta = CATEGORY_BY_KEY.get(r.category);
        o = { key: r.category, label: meta?.label ?? "Registro", dot: meta?.dot ?? "bg-muted-foreground/60", n: 0 };
        out.push(o);
      }
      o.n++;
    }
    return out;
  }, [records]);
  const months = useMemo(() => {
    const list = records
      .filter((r) => !cats.length || cats.includes(r.category))
      .filter(
        (r) =>
          searchScore(q, [
            [hasTitle(r) ? recordTitle(r) : null, 3],
            [r.createdByName, 2],
            [CATEGORY_BY_KEY.get(r.category)?.label, 1],
          ]) > 0,
      )
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
    const out: { key: string; label: string; items: AccountRecord[] }[] = [];
    for (const r of list) {
      const d = new Date(r.createdAt);
      const key = `${d.getFullYear()}-${d.getMonth()}`;
      let m = out.find((x) => x.key === key);
      if (!m) {
        m = { key, label: monthLabel(r.createdAt), items: [] };
        out.push(m);
      }
      m.items.push(r);
    }
    // Pendentes no topo do mês; a ordem por data continua dentro de cada bloco.
    for (const m of out) {
      m.items = [
        ...m.items.filter((r) => r.taskStatus === "pending"),
        ...m.items.filter((r) => r.taskStatus !== "pending"),
      ];
    }
    return out;
  }, [records, cats, q]);
  const shown = months.reduce((n, m) => n + m.items.length, 0);
  const bodyRef = useAntiClipRows<HTMLDivElement>([shown, view]);
  const allCats = cats.length === 0;
  const toggleCat = (k: string) => setCats((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k]));
  const box = (on: boolean) => (
    <span
      aria-hidden
      className={`grid size-[16px] shrink-0 place-items-center rounded-[5px] border-[1.5px] ${
        on ? "border-foreground bg-foreground text-background" : "border-foreground/25"
      }`}
    >
      {on ? <Check className="size-3" strokeWidth={3} /> : null}
    </span>
  );
  const optRow = (key: string, text: string, n: number, on: boolean, onClick: () => void, dot?: string) => (
    <button
      key={key}
      type="button"
      onClick={onClick}
      className={`flex min-h-[38px] w-full items-center gap-2.5 rounded-lg px-2.5 text-[12.5px] font-semibold transition-colors ${
        on ? "bg-foreground/[0.06]" : "hover:bg-foreground/[0.04]"
      }`}
    >
      {box(on)}
      {dot ? <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", dot)} /> : null}
      {text}
      <em className="ml-auto text-[11px] font-bold not-italic tabular-nums text-muted-foreground">{n}</em>
    </button>
  );
  const isGrid = view === "grid";
  const viewLabel = isGrid ? "Ver em lista" : "Ver em galeria";
  return (
    <>
      {/* Capa padrão do imóvel (`PropertyCover`, regra de 02/12/2026); o "X" de canto vem do `cover` do DialogContent. */}
      <PropertyCover
        urls={covers}
        eyebrow="Mais registros do imóvel"
        title={group.label}
        sub={group.sublabel || undefined}
      />
      <div className="shrink-0 px-[14px] pb-3 lg:px-5">
        <SearchActionRow
          value={q}
          onChange={setQ}
          placeholder="Buscar registro"
          actions={
            <>
              <button
                type="button"
                onClick={() => setView(isGrid ? "list" : "grid")}
                aria-label={viewLabel}
                title={viewLabel}
                className={`${ACTION_SEGMENT} ${ACTION_BUTTON_TONE}`}
              >
                {isGrid ? <List className={ACTION_ICON} /> : <LayoutGrid className={ACTION_ICON} />}
              </button>
              <Popover>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    aria-label="Filtrar por categoria"
                    title="Filtrar por categoria"
                    className={`${ACTION_SEGMENT} ${allCats ? ACTION_BUTTON_TONE : "text-foreground"} data-[state=open]:bg-foreground/[0.06]`}
                  >
                    <Filter className={ACTION_ICON} />
                    {!allCats ? (
                      <span aria-hidden className="absolute right-2 top-2 size-1.5 rounded-full bg-foreground" />
                    ) : null}
                  </button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-[240px] p-2" onOpenAutoFocus={(e) => e.preventDefault()}>
                  <div className="flex items-center justify-between px-2.5 pb-1.5 pt-1.5">
                    <span className="ds-eyebrow">Categoria</span>
                    {!allCats ? (
                      <button
                        type="button"
                        onClick={() => setCats([])}
                        className="text-[11px] text-muted-foreground hover:text-foreground"
                      >
                        Limpar
                      </button>
                    ) : null}
                  </div>
                  {optRow("all", "Todos", records.length, allCats, () => setCats([]))}
                  {catOptions.map((o) => optRow(o.key, o.label, o.n, cats.includes(o.key), () => toggleCat(o.key), o.dot))}
                </PopoverContent>
              </Popover>
            </>
          }
        />
      </div>
      <div
        ref={bodyRef}
        className="sg-elegant-scroll grid min-h-0 min-w-0 flex-1 snap-y snap-proximity grid-cols-[minmax(0,1fr)] content-start gap-4 overflow-y-auto overscroll-contain px-[14px] pb-4 lg:px-5"
      >
        {months.length === 0 ? (
          <p data-clip-row className="px-1 py-6 text-center text-[12.5px] text-muted-foreground">
            Nenhum registro encontrado.
          </p>
        ) : null}
        {months.map((m) => (
          <section key={m.key} className="min-w-0">
            <div className="flex items-center gap-2 px-1 pb-2 pt-1">
              <span className="text-[12px] font-bold text-foreground">{m.label}</span>
              <span className="text-[11.5px] tabular-nums text-muted-foreground">· {m.items.length}</span>
            </div>
            {isGrid ? (
              <div className="grid grid-cols-3 gap-x-2 gap-y-3">
                {m.items.map((r) => {
                  const done = r.taskStatus !== "pending";
                  const meta = CATEGORY_BY_KEY.get(r.category);
                  return (
                    <button
                      key={r.id}
                      type="button"
                      data-clip-row
                      onClick={() => onOpen(r)}
                      title={done ? "Concluído · toque para ver a resolução" : recordTitle(r)}
                      className={cn("min-w-0 snap-start text-left transition-opacity hover:opacity-80", done && CONCLUDED_CLASS)}
                    >
                      <span className="relative grid aspect-square place-items-center overflow-hidden rounded-[12px] bg-gradient-to-br from-secondary/80 to-secondary/40">
                        <MoreRecordMedia record={r} badgeClass="bottom-1.5 right-1.5" />
                        <span
                          className={cn(
                            "absolute inset-x-0 top-0 z-[1] truncate px-1.5 py-[3px] text-center text-[9.5px] font-bold uppercase tracking-[0.06em] text-white",
                            CATEGORY_SOLID[r.category] ?? CATEGORY_SOLID.other,
                          )}
                        >
                          {meta?.short ?? "Registro"}
                        </span>
                      </span>
                      <span className="mt-1 block truncate text-[11px] font-semibold leading-tight text-foreground">
                        {done ? (r.createdByName ?? "Equipe") : hasTitle(r) ? recordTitle(r) : (meta?.label ?? "Registro")}
                      </span>
                      <span className="block text-[10.5px] tabular-nums text-muted-foreground">
                        <ShortDate iso={r.createdAt} />
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
                {m.items.map((r) => {
                  const done = r.taskStatus !== "pending";
                  const meta = CATEGORY_BY_KEY.get(r.category);
                  return (
                    <button
                      key={r.id}
                      type="button"
                      data-clip-row
                      onClick={() => onOpen(r)}
                      title={done ? "Concluído · toque para ver a resolução" : undefined}
                      className={cn(
                        "flex w-full min-w-0 snap-start items-center gap-3 rounded-[14px] bg-foreground/[0.04] p-2 pr-3 text-left transition-colors hover:bg-foreground/[0.07]",
                        done && CONCLUDED_CLASS,
                      )}
                    >
                      <span className="relative grid size-[52px] shrink-0 place-items-center overflow-hidden rounded-[10px] bg-gradient-to-br from-secondary/80 to-secondary/40">
                        <MoreRecordMedia record={r} badgeClass="bottom-1 right-1" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-semibold leading-tight text-foreground">
                          {hasTitle(r) ? recordTitle(r) : (meta?.label ?? "Registro")}
                        </span>
                        <span className="mt-1 flex min-w-0 items-center gap-1.5 text-[12px] text-muted-foreground">
                          <span className={cn("size-[6px] shrink-0 rounded-full", meta?.dot ?? "bg-muted-foreground/60")} />
                          {!done ? (
                            <>
                              <span className="truncate">{meta?.label ?? "Registro"}</span>
                              <span className="shrink-0 text-muted-foreground/60">·</span>
                            </>
                          ) : null}
                          <span className="truncate">{r.createdByName ?? "Equipe"}</span>
                        </span>
                      </span>
                      <span className="shrink-0 text-[11.5px] tabular-nums text-muted-foreground">
                        <ShortDate iso={r.createdAt} />
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        ))}
      </div>
    </>
  );
}

/** O "+N" da tira — mesma caixa do quadrante, sem faixa e sem data. */
function MoreThumb({
  small,
  count,
  onClick,
}: {
  small?: boolean;
  count: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`${small ? "w-[44px]" : "w-[68px] sm:w-[76px]"} shrink-0 text-left`}
    >
      <span
        className={`${small ? SMALL_THUMB_SIZE : THUMB_SIZE} grid place-items-center rounded-[0.25rem] border border-foreground/15 bg-foreground/[0.09] text-[11px] font-bold tabular-nums text-muted-foreground transition-colors hover:bg-foreground/[0.15]`}
      >
        +{count}
      </span>
      <span className="mt-1 block text-center text-[8.5px] text-transparent">·</span>
    </button>
  );
}

/**
 * JANELA "PENDÊNCIAS DO IMÓVEL" — layout "Capa (por categoria)" aprovado em
 * 04/10/2026: foto do imóvel como capa (título em UMA linha, reticências),
 * proprietário com o ícone de mensagem padrão, pílula "N em aberto" e as
 * pendências em seções por categoria. Cada pendência mostra UMA miniatura
 * (a mais antiga), título, autor, data e o quadradinho que resolve.
 */
function PendingPopoverBody({
  group,
  onOpen,
  onResolve,
}: {
  group: Group;
  onOpen: (r: AccountRecord) => void;
  onResolve: (r: AccountRecord) => void;
}) {
  const first = group.pending[0];
  const name = first?.propertyName ?? group.label;
  const covers = usePropertyCoverUrls(group.propertyId);
  // Seções por categoria, na ordem em que aparecem.
  const sections: { key: string; label: string; items: AccountRecord[] }[] = [];
  for (const r of group.pending) {
    let sec = sections.find((x) => x.key === r.category);
    if (!sec) {
      sec = {
        key: r.category,
        label: CATEGORY_BY_KEY.get(r.category)?.label ?? "Registro",
        items: [],
      };
      sections.push(sec);
    }
    sec.items.push(r);
  }
  return (
    <div>
      {/* CAPA 140 px (mockup 30/10/2026): eyebrow + título + proprietário no MESMO bloco, sobre a foto
          centralizada; sem pílula "N em aberto". */}
      <div className="relative h-[140px] overflow-hidden bg-secondary/60">
        <div className="absolute inset-0 origin-center scale-[1.04] [filter:blur(1.5px)_brightness(.9)]">
          <CoverImage urls={covers} empty={false} />
        </div>
        <div className="absolute inset-0 bg-gradient-to-b from-black/10 via-black/60 to-[var(--panel)]" />
        <div className="absolute inset-x-4 bottom-2.5 min-w-0">
          <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/80">
            Pendências do imóvel
          </div>
          <DialogTitle
            className="mt-1 block truncate text-sm font-bold leading-tight text-white"
            title={name}
          >
            {name}
          </DialogTitle>
          {first?.ownerName ? (
            <OwnerLine
              name={first.ownerName}
              phone={first.ownerPhone}
              country={first.ownerPhoneCountry}
              phonePosition="adjacent"
              className="mt-0.5 [&>span:first-child]:text-white"
            />
          ) : null}
        </div>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 px-4 pb-4 pt-3">
        {sections.map((sec) => (
          <div key={sec.key} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
            {/* Título da categoria FORA do card, contagem ao lado, linha à direita. */}
            <div className="flex items-center gap-2 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              <span className="size-[7px] rounded-full bg-destructive/60" />
              {sec.label}
              <em className="not-italic tracking-[0.04em] text-muted-foreground/60">
                · {sec.items.length}
              </em>
              <i className="h-px flex-1 bg-foreground/[0.08]" />
            </div>
            {sec.items.map((r) => (
              <PendingCard
                key={r.id}
                record={r}
                onOpen={() => onOpen(r)}
                onResolve={() => onResolve(r)}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Uma pendência: UMA miniatura (a primeira mídia visual; "+N" quando há
 * mais), título, autor, data e — abaixo da data — o checkbox QUADRADO que
 * resolve (regra: checkbox é sempre quadrado de cantos arredondados).
 * Dois alvos lado a lado: o corpo abre o registro, o quadradinho resolve.
 */
function PendingCard({
  record,
  onOpen,
  onResolve,
}: {
  record: AccountRecord;
  onOpen: () => void;
  onResolve?: () => void;
}) {
  const visual = (record.media ?? []).filter(
    (m) => m.url && (m.kind === "photo" || m.kind === "video"),
  );
  const m = visual[0];
  return (
    <div
      data-clip-row
      className="flex w-full min-w-0 snap-start items-center gap-3 rounded-[12px] border border-border bg-[var(--card-surface)] py-2.5 pl-2.5 pr-3"
    >
      <button
        type="button"
        onClick={onOpen}
        className="flex min-w-0 flex-1 items-center gap-3 text-left transition-opacity hover:opacity-80"
      >
        <span className="relative grid size-[52px] shrink-0 place-items-center overflow-hidden rounded-[13px] bg-gradient-to-br from-secondary/80 to-secondary/40">
          {m?.kind === "photo" ? (
            <img
              src={m.url!}
              alt=""
              loading="lazy"
              className="absolute inset-0 size-full object-cover"
            />
          ) : m?.kind === "video" ? (
            <VideoFrame url={m.url!} />
          ) : (
            <RecordCover record={record} size="xs" />
          )}
          {visual.length > 1 && (
            <span
              className="absolute bottom-1 right-1 rounded-[6px] bg-black/65 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white"
              aria-label={`${visual.length} mídias`}
            >
              {visual.length}
            </span>
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span
            className={`block truncate text-[14px] font-semibold leading-tight ${
              hasTitle(record) ? "" : "italic text-muted-foreground"
            }`}
          >
            {recordTitle(record)}
          </span>
          <span className="mt-1 block truncate text-[12px] leading-tight text-muted-foreground">
            {record.createdByName ?? "Equipe"}
          </span>
        </span>
      </button>
      <div className="flex shrink-0 flex-col items-end gap-2">
        <span className="text-[11.5px] leading-tight tabular-nums text-muted-foreground">
          <ShortDate iso={record.createdAt} />
        </span>
        {onResolve && (
          <button
            type="button"
            onClick={onResolve}
            aria-label="Marcar como resolvido"
            title="Marcar como resolvido"
            className="grid size-[18px] place-items-center rounded-[5px] border-[1.5px] border-foreground/25 transition-colors hover:border-success hover:bg-success/15"
          />
        )}
      </div>
    </div>
  );
}

function Thumb({
  record,
  small,
  onOpen,
}: {
  record: AccountRecord;
  small?: boolean;
  onOpen: () => void;
}) {
  const meta = CATEGORY_BY_KEY.get(record.category);
  const open = record.taskStatus === "pending";
  const bandH = small ? "h-3.5" : "h-4";
  return (
    <button
      type="button"
      onClick={onOpen}
      title={recordTitle(record)}
      className={`${small ? "w-[44px]" : "w-[68px] sm:w-[76px]"} shrink-0 text-left transition-opacity hover:opacity-80`}
    >
      <span
        className={`${small ? SMALL_THUMB_SIZE : THUMB_SIZE} relative grid place-items-center overflow-hidden rounded-[0.25rem] border border-foreground/15 bg-foreground/[0.09] ${
          small ? "pt-3.5" : "pt-4"
        }`}
      >
        <RecordCover record={record} size={small ? "xs" : "sm"} />
        <span
          className={`absolute inset-x-0 top-0 ${bandH} flex items-center justify-center font-extrabold uppercase ${
            small ? "px-0.5 text-[6.5px] tracking-[0.01em]" : "px-1 text-[7px] tracking-[0.02em]"
          } ${CATEGORY_BAND[record.category] ?? CATEGORY_BAND.other}`}
        >
          {/* O `truncate` mora no FILHO: num flex centralizado, reticências no
              container não cortam nada — o texto vaza pelos dois lados. */}
          <span className="truncate">{meta?.short ?? "Registro"}</span>
        </span>
        {open && (
          <span
            className="absolute inset-x-0 bottom-0 h-[3px] bg-destructive"
            aria-label="Em aberto"
          />
        )}
        {/* UMA SITUAÇÃO COM VÁRIAS MÍDIAS: o número avisa que tem mais coisa
            ali dentro — sem ele, quatro fotos viram um quadrado só e ninguém
            desconfia. */}
        {(record.media?.length ?? 0) > 1 && (
          <span
            /* Acima da barra de "em aberto" (3px), nunca em cima dela. */
            className={`absolute right-[3px] grid min-w-[14px] place-items-center rounded-full bg-black/65 px-1 font-extrabold tabular-nums text-white ${
              small ? "bottom-[5px] h-[12px] text-[7.5px]" : "bottom-[6px] h-[14px] text-[8px]"
            }`}
            aria-label={`${record.media?.length ?? 0} mídias`}
          >
            {record.media?.length ?? 0}
          </span>
        )}
      </span>
      <span className="mt-1 block text-center text-[8.5px] tabular-nums text-muted-foreground">
        <ShortDate iso={record.createdAt} />
      </span>
    </button>
  );
}

/**
 * O DETALHE DO REGISTRO (mockups aprovados, 30/10 e 01/11/2026). Cabeçalho com a foto do imóvel (modelo do
 * Histórico da Reserva), UM cartão com barra de status — categoria e data/hora no topo, o quadrado da mídia ao
 * lado do TÍTULO e da DESCRIÇÃO do registro, dados da reserva e do registro separados por um fio — e a fileira
 * de ações dos cartões. Tocar no quadrado abre só a mídia (`MediaLightbox`); sem mídia, sem quadrado.
 */
function RecordViewerDialog({
  record,
  onClose,
  onDelete,
  onResolve,
  onEdited,
}: {
  record: AccountRecord | null;
  onClose: () => void;
  onDelete: (ids: string[]) => void;
  onResolve?: () => void;
  onEdited?: () => void;
}) {
  return (
    <Dialog open={!!record} onOpenChange={(v) => !v && onClose()}>
      <DialogContent cover
        className="flex w-[calc(100vw-2rem)] flex-col gap-0 overflow-hidden p-0 sm:w-full sm:max-w-md"
        aria-describedby={undefined}
      >
        {record && (
          <RecordViewerBody
            record={record}
            onDelete={onDelete}
            onResolve={onResolve}
            onEdited={onEdited}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

/**
 * EDITAR O TEXTO DE UM REGISTRO JÁ GRAVADO.
 *
 * Decisão do cliente (10/09/2026): "pode manter 'Sem título informado', mas
 * com a possibilidade do usuário/prestador editar posteriormente". Os mesmos
 * dois campos da folha da situação, com o mesmo microfone — quem registrou
 * falando não tem por que ter de digitar para corrigir.
 */
function RecordTextEditor({
  record,
  initialTitle,
  initialDescription,
  onCancel,
  onSaved,
}: {
  record: AccountRecord;
  initialTitle: string;
  initialDescription: string;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const updateFn = useServerFn(updateRecordText);
  const qc = useQueryClient();
  const [title, setTitle] = useState(initialTitle);
  const [description, setDescription] = useState(initialDescription);
  const [saving, setSaving] = useState(false);
  const requiresTitle = !!CATEGORY_BY_KEY.get(record.category)?.createsTask;

  async function save() {
    if (saving || (requiresTitle && !title.trim())) return;
    setSaving(true);
    try {
      await updateFn({
        data: { id: record.id, title: title.trim(), description: description.trim() || null },
      });
      onSaved();
      // "Desfazer" (17/09/2026): grava de volta o texto que estava antes.
      notifyAction("Registro atualizado.", () => {
        void updateFn({
          data: {
            id: record.id,
            title: initialTitle,
            description: initialDescription.trim() || null,
          },
        })
          .then(() => qc.invalidateQueries({ queryKey: ["account-records"] }))
          .catch((e) => toast.error((e as Error).message || "Não foi possível desfazer."));
      });
    } catch (e) {
      toast.error((e as Error).message || "Não consegui salvar.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-2.5">
      <DictationField
        label="Título"
        required
        value={title}
        onChange={setTitle}
        placeholder="Em poucas palavras, o que houve"
        propertyId={record.propertyId}
        maxLength={RECORD_TITLE_MAX}
      />
      <DictationField
        label="Descrição"
        value={description}
        onChange={setDescription}
        placeholder="Onde, desde quando, o que precisa ser feito"
        propertyId={record.propertyId}
        multiline
      />
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="rounded-[0.3rem] px-2.5 py-1.5 text-[10.5px] font-bold text-muted-foreground hover:text-foreground disabled:opacity-50"
        >
          Cancelar
        </button>
        <span className="flex-1" />
        <button
          type="button"
          onClick={save}
          disabled={saving || (requiresTitle && !title.trim())}
          className="rounded-[0.3rem] bg-gradient-to-br from-brand-purple to-brand-magenta px-3 py-1.5 text-[10.5px] font-bold text-white disabled:from-muted disabled:to-muted disabled:text-muted-foreground"
        >
          Salvar
        </button>
      </div>
    </div>
  );
}

/** "1:48" — duração do vídeo/áudio no selo do quadrado da mídia. */
function fmtClockMs(ms: number | null | undefined): string | null {
  if (!ms || ms <= 0) return null;
  const sec = Math.round(ms / 1000);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
}

/**
 * QUADRADO DA MÍDIA (mockup aprovado, 01/11/2026). A mídia do registro vira um quadrado pequeno à
 * esquerda do título e da descrição; tocar nele abre SÓ a mídia, no visualizador (`MediaLightbox`) —
 * não a tela inteira. Com mais de uma mídia elas aparecem em CASCATA (quadrados menores e mais
 * apagados atrás do primeiro) e uma pílula "+N" diz quantas há além da primeira. Registro sem mídia
 * NÃO ganha quadrado: o texto ocupa a largura toda do cartão.
 */
function RecordMediaSquare({
  media,
  onOpen,
}: {
  media: AccountRecord["media"];
  onOpen: () => void;
}) {
  const first = media[0];
  const extra = media.length - 1;
  const clock = fmtClockMs(first.durationMs);
  const backImage = (m: (typeof media)[number] | undefined) =>
    m?.kind === "photo" && m.url ? (
      <img src={m.url} alt="" className="absolute inset-0 size-full object-cover" />
    ) : null;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={extra > 0 ? `Ver as ${media.length} mídias` : "Ampliar mídia"}
      className={`relative shrink-0 ${extra > 0 ? "h-[58px] w-[72px]" : "size-[56px]"}`}
    >
      {extra >= 2 && (
        <span className="absolute left-4 top-2 z-[1] h-10 w-12 overflow-hidden rounded-[9px] bg-[#161820] opacity-50 shadow-[inset_0_0_0_1px_rgba(255,255,255,.09),0_2px_8px_rgba(0,0,0,.45)]">
          {backImage(media[2])}
        </span>
      )}
      {extra >= 1 && (
        <span className="absolute left-2 top-1 z-[2] h-12 w-[52px] overflow-hidden rounded-[9px] bg-[#161820] opacity-80 shadow-[inset_0_0_0_1px_rgba(255,255,255,.09),0_2px_8px_rgba(0,0,0,.45)]">
          {backImage(media[1])}
        </span>
      )}
      <span className="absolute left-0 top-0 z-[3] grid size-[56px] place-items-center overflow-hidden rounded-[9px] bg-[#161820] shadow-[inset_0_0_0_1px_rgba(255,255,255,.12),0_4px_12px_rgba(0,0,0,.55)]">
        {first.kind === "photo" && first.url ? (
          <img src={first.url} alt="" className="absolute inset-0 size-full object-cover" />
        ) : first.kind === "video" && first.url ? (
          <VideoFrame url={first.url} />
        ) : first.kind === "audio" ? (
          <Mic className="size-5 text-muted-foreground" />
        ) : (
          <FileText className="size-5 text-muted-foreground" />
        )}
        <span aria-hidden className="absolute inset-0 bg-gradient-to-b from-transparent from-45% to-black/55" />
        {first.kind === "video" && (
          <span className="absolute left-4 top-4 grid size-6 place-items-center rounded-full bg-black/60 text-white">
            <Play className="size-2.5 fill-current" />
          </span>
        )}
        {clock && (first.kind === "video" || first.kind === "audio") && (
          <span className="absolute bottom-1 left-1 rounded-[4px] bg-black/60 px-1 text-[9px] font-semibold leading-[14px] text-white">
            {clock}
          </span>
        )}
        <span
          aria-hidden
          className="absolute right-1 top-1 grid size-4 place-items-center rounded-full bg-black/60 text-white"
        >
          <Maximize2 className="size-[9px]" />
        </span>
      </span>
      {extra > 0 && (
        <span className="absolute -bottom-0.5 right-0 z-[4] grid h-4 min-w-4 place-items-center rounded-full bg-foreground px-1.5 text-[9.5px] font-extrabold leading-none text-background">
          +{extra}
        </span>
      )}
    </button>
  );
}

function RecordViewerBody({
  record,
  onDelete,
  onResolve,
  onEdited,
}: {
  record: AccountRecord;
  onDelete: (ids: string[]) => void;
  onResolve?: () => void;
  onEdited?: () => void;
}) {
  const meta = CATEGORY_BY_KEY.get(record.category);
  const { title, description } = recordText(record);
  const stay = fmtStayRange(record.checkinDate, record.checkoutDate);
  const [baixando, setBaixando] = useState(false);
  /* BAIXAR TUDO (04/10/2026): o botão só com o ícone baixa TODAS as mídias do
     registro, não só a que está na tela. Uma a uma, via blob (para o
     navegador respeitar o nome); se o armazenamento não permitir o fetch, cai
     no link direto da mídia. */
  async function baixarTodas() {
    if (baixando) return;
    setBaixando(true);
    try {
      const base = record.fileName?.replace(/\.[^.]+$/, "") || "registro";
      let n = 0;
      for (const m of media) {
        if (!m.url) continue;
        n += 1;
        try {
          const resp = await fetch(m.url);
          const blob = await resp.blob();
          const ext = m.kind === "video" ? "mp4" : blob.type.includes("png") ? "png" : "jpg";
          const href = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = href;
          a.download = `${base}-${n}.${ext}`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(href), 10_000);
        } catch {
          /* silent — blob download failure falls back to direct URL navigation */
          const a = document.createElement("a");
          a.href = m.url;
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          a.download = `${base}-${n}`;
          document.body.appendChild(a);
          a.click();
          a.remove();
        }
        // Respiro entre downloads: alguns navegadores barram vários seguidos.
        await new Promise((r) => setTimeout(r, 350));
      }
    } finally {
      setBaixando(false);
    }
  }

  /* UMA SITUAÇÃO PODE TER VÁRIAS MÍDIAS (10/09/2026). Registro antigo, de uma
     mídia só, continua igual. */
  const media = record.media?.length
    ? record.media
    : [
        {
          id: record.id,
          kind: record.kind,
          url: record.url,
          durationMs: record.durationMs,
          mime: record.mime,
          sizeBytes: record.sizeBytes,
          storagePath: record.storagePath,
          createdAt: record.createdAt,
        },
      ];
  /* Só as mídias que têm arquivo entram no quadrado e no painel; registro só de texto não ganha quadrado. */
  const playable = media.filter((m) => !!m.url);
  const [idx, setIdx] = useState(0);
  /* Visualizador de mídia (`MediaLightbox`, regra do sistema desde 19/11/2026). */
  const [cheia, setCheia] = useState(false);
  const [editing, setEditing] = useRestorableState("RecordsWorkspace:RecordViewerBody:editing", false, { perInstance: true });
  // Cor do status (rosa terroso em aberto, sálvia resolvido, neutro cancelado/sem pendência).
  const statusColor =
    record.taskStatus === "pending"
      ? "var(--destructive)"
      : record.taskStatus === "done"
        ? "var(--color-ds-ok)"
        : "var(--muted-foreground)";
  // Miolo rolável do quadrante (limite de 75% da tela + anti-corte vertical).
  const bodyRef = useAntiClipRows<HTMLDivElement>([editing, record]);
  const covers = usePropertyCoverUrls(record.propertyId);
  const pending = record.taskId && record.taskStatus === "pending" && onResolve;

  const reservaRows = (
    [
      ["Hóspede", record.guestName, true],
      [
        "Telefone",
        record.guestPhone
          ? formatIntlPhone(record.guestPhone, record.guestPhoneCountry) || record.guestPhone
          : null,
        false,
      ],
      ["Código da Reserva", record.reservationCode, false],
      ["Período", stay, false],
    ] as [string, string | null | undefined, boolean][]
  ).filter(([, v]) => !!v);
  const registroRows = (
    [
      ["Registrado por", record.createdByName ?? "Equipe", false],
      ["Origem", record.cardMode ? MODE_LABEL[record.cardMode] : "Registros", false],
    ] as [string, string | null | undefined, boolean][]
  ).filter(([, v]) => !!v);

  /* Uma linha de dado: 21 px entre linhas (mockup 01/11/2026), rótulo à esquerda e valor à direita. */
  const renderRows = (rows: [string, string | null | undefined, boolean][]) => (
    <dl className="m-0">
      {rows.map(([k, v, chat]) => (
        <div key={k} className="flex h-[21px] items-center justify-between gap-4 text-[12px] leading-none">
          <dt className="shrink-0 text-muted-foreground/70">{k}</dt>
          <dd className="m-0 flex min-w-0 items-center gap-1.5 font-semibold">
            {chat && (
              <PhoneActionButton
                phone={record.guestPhone ?? null}
                country={record.guestPhoneCountry ?? null}
                size={14}
                alwaysShow
                className="shrink-0 p-0.5"
              />
            )}
            <span className="min-w-0 truncate">{v}</span>
          </dd>
        </div>
      ))}
    </dl>
  );

  return (
    <>
      {/* CABEÇALHO NO MODELO DO HISTÓRICO DA RESERVA (mockup aprovado, 01/11/2026): a foto do imóvel,
          levemente desfocada, de fundo; "REGISTRO", o título do imóvel (14 px negrito, uma linha) e o
          proprietário no MESMO bloco; X sólido de canto (`dialog.tsx`). */}
      <div className="relative h-[140px] shrink-0 overflow-hidden bg-secondary/60">
        <div className="absolute inset-0 origin-center scale-[1.04] [filter:blur(1.5px)_brightness(.9)]">
          <CoverImage urls={covers} empty={false} />
        </div>
        <div className="absolute inset-0 bg-gradient-to-b from-black/10 via-black/60 to-[var(--panel)]" />
        <div className="absolute inset-x-4 bottom-2.5 min-w-0 pr-8 text-left">
          <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/80">Registro</div>
          <DialogTitle
            className="mt-1 block w-full truncate text-sm font-bold leading-[18px] text-white"
            title={record.propertyName}
          >
            {record.propertyName}
          </DialogTitle>
          {record.ownerName ? (
            <OwnerLine
              name={record.ownerName}
              phone={record.ownerPhone}
              country={record.ownerPhoneCountry}
              phonePosition="adjacent"
              className="mt-0.5 [&>span:first-child]:text-white"
            />
          ) : null}
        </div>
      </div>

      <div
        ref={bodyRef}
        className="sg-elegant-scroll min-h-0 min-w-0 flex-1 snap-y snap-proximity overflow-y-auto overscroll-contain px-4 pb-1 pt-4"
      >
        {/* CARTÃO ÚNICO (mockup 01/11/2026): barra lateral na cor do status; categoria e data/hora no topo;
            ao lado do quadrante da mídia, o TÍTULO e a DESCRIÇÃO que o usuário cadastrou; depois os dados da
            reserva e os do registro, separados por um fio. */}
        <div
          data-clip-row
          className="relative snap-start rounded-[12px] border border-foreground/[0.07] bg-[var(--card-surface)] py-3 pl-4 pr-3.5"
        >
          <span aria-hidden className="edge-bar-b" style={{ background: statusColor }} />
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate text-sm font-bold leading-[18px] text-foreground">
              {meta?.label ?? "Registro"}
            </span>
            <span className="shrink-0 text-[11.5px] leading-[15px] tabular-nums text-muted-foreground">
              <RelDayTime iso={record.createdAt} />
            </span>
          </div>

          {editing ? (
            /* EDITAR DEPOIS (decisão do cliente, 10/09/2026): o registro que nasceu sem título — ou com o
               título errado — se conserta aqui, sem passar pela captura de novo. */
            <div className="mt-2.5">
              <RecordTextEditor
                record={record}
                initialTitle={hasTitle(record) ? title : ""}
                initialDescription={description ?? ""}
                onCancel={() => setEditing(false)}
                onSaved={() => {
                  setEditing(false);
                  onEdited?.();
                }}
              />
            </div>
          ) : (
            <div className="mt-2.5 flex items-start gap-3">
              {playable.length > 0 && (
                <RecordMediaSquare
                  media={playable}
                  onOpen={() => {
                    setIdx(0);
                    setCheia(true);
                  }}
                />
              )}
              {/* Título e descrição editáveis tocando no próprio texto (sublinhado pontilhado, 22/11/2026). */}
              <button
                type="button"
                onClick={() => setEditing(true)}
                aria-label="Editar título e descrição"
                className="min-w-0 flex-1 text-left"
              >
                <p
                  className={`truncate text-[13.5px] font-bold leading-[18px] ${
                    hasTitle(record) ? "text-foreground" : "italic text-muted-foreground"
                  }`}
                  title={title}
                >
                  <span className="ds-editable">{title}</span>
                </p>
                {description && (
                  <p className="mt-1 whitespace-pre-wrap break-words text-[12.5px] leading-[18px] text-foreground/85">
                    <span className="ds-editable">{description}</span>
                  </p>
                )}
              </button>
            </div>
          )}

          {!editing && (
            <>
              <div aria-hidden className="mb-2.5 mt-3 h-px bg-foreground/[0.07]" />
              {reservaRows.length ? (
                renderRows(reservaRows)
              ) : (
                <p className="text-[12px] text-muted-foreground">Sem reserva vinculada</p>
              )}
              {registroRows.length > 0 && (
                <>
                  <div aria-hidden className="my-2.5 h-px bg-foreground/[0.07]" />
                  {renderRows(registroRows)}
                </>
              )}
            </>
          )}
        </div>
      </div>

      {/* VISUALIZADOR ÚNICO (mockup Fin-23, 19/11/2026): tocar no quadrado abre direto a mídia. */}
      {cheia && playable.length > 0 && (
        <MediaLightbox
          media={playable.map((m) => ({
            id: m.id,
            kind: m.kind,
            url: m.url,
            mime: m.mime,
            durationMs: m.durationMs,
            createdAt: m.createdAt,
          }))}
          startIndex={Math.min(idx, playable.length - 1)}
          title={hasTitle(record) ? title : (meta?.label ?? "Registro")}
          subtitle={record.propertyName}
          author={record.createdByName}
          onClose={() => setCheia(false)}
        />
      )}

      {/* BARRA DE AÇÕES — MESMA fileira dos cartões de reserva (mockup 01/11/2026): botões de 25 px de
          altura, cantos de 6 px e 5 px entre eles, ícones de 13 px. NADA muda na regra: "Resolvido" só
          existe quando há o que resolver (verde de ação dos cartões, texto branco); editar, baixar tudo
          (só com mídia) e excluir seguem na mesma ordem e cores — a lixeira mantém o rosa. */}
      <div className="shrink-0 px-4 pb-4 pt-4">
        <div className="flex items-center gap-[5px]">
          {pending && (
            <button
              type="button"
              onClick={onResolve}
              className="box-border mr-px inline-flex h-[25px] min-h-[25px] min-w-0 flex-1 items-center justify-center gap-1.5 rounded-[6px] bg-success px-2.5 text-[12.5px] font-semibold leading-none tracking-tight text-success-foreground transition-all hover:bg-success/90 active:scale-[0.99]"
            >
              <Check className="size-[13px] shrink-0" />
              <span className="truncate">Resolvido</span>
            </button>
          )}
          {!pending && <span className="flex-1" />}
          {playable.length > 0 && (
            <button
              type="button"
              onClick={baixarTodas}
              disabled={baixando}
              aria-label="Baixar todas as mídias"
              title="Baixa todas as mídias deste registro"
              className="grid size-[25px] shrink-0 place-items-center rounded-[6px] border-0 bg-[var(--action-sq-bg)] text-foreground transition-colors hover:bg-primary/[0.08] disabled:opacity-50"
            >
              {baixando ? <Loader2 className="size-[13px] animate-spin" /> : <Download className="size-[13px]" />}
            </button>
          )}
          <button
            type="button"
            /* A SITUAÇÃO INTEIRA (04/10/2026): todas as mídias do grupo + a linha principal. */
            onClick={() => onDelete(Array.from(new Set([record.id, ...media.map((m) => m.id)])))}
            aria-label="Excluir"
            title="Excluir"
            className="grid size-[25px] shrink-0 place-items-center rounded-[6px] border-0 bg-[var(--action-sq-bg)] text-destructive transition-colors hover:bg-primary/[0.08]"
          >
            <Trash2 className="size-[13px]" />
          </button>
        </div>
      </div>
    </>
  );
}

/**
 * DIÁLOGO DE RESOLUÇÃO (pedido explícito, 10/09/2026).
 *
 * Fechar uma pendência levanta duas perguntas que a operação sempre faz
 * depois, quando já esqueceu a resposta: HOUVE CUSTO? e QUEM PAGA? Perguntar
 * no momento em que se resolve é o único jeito de ter isso preenchido.
 *
 * "Quem paga" NÃO é "quem resolveu" — o prestador conserta, mas a conta pode
 * ir para o proprietário ou ficar com a empresa. São duas colunas separadas
 * em `tasks` (`cost_payer` / `cost_payer_id` e `resolved_by_provider_id`).
 *
 * Tudo é opcional: dá para resolver sem informar nada, como antes.
 */
type PayerKind = "company" | "owner" | "provider" | "guest";

/**
 * As duas linhas de "quem" (responsável pela despesa e quem pagou de fato)
 * têm a mesma estrutura de botões — pedido explícito de 24/09/2026 ("inclua
 * uma linha idêntica a essa do ponto 3"). "A empresa" e "Hóspede" não têm
 * cadastro pra escolher; só proprietário e prestador abrem o buscador.
 */
const PAYER_OPTIONS = [
  { key: "company" as const, label: "A empresa" },
  { key: "owner" as const, label: "Proprietário(a)" },
  { key: "provider" as const, label: "Prestador(a)" },
  { key: "guest" as const, label: "Hóspede" },
] satisfies ReadonlyArray<{ key: PayerKind; label: string }>;

/**
 * Opções sempre à vista (pedido explícito, 20/10/2026): proprietário e
 * hóspede vêm da própria reserva/imóvel, então o nome aparece direto no
 * botão — ninguém precisa abrir lista para escolher quem já é conhecido.
 */
function PayerButtonGroup({
  value,
  onSelect,
  names,
}: {
  value: PayerKind;
  onSelect: (key: PayerKind) => void;
  names?: Partial<Record<PayerKind, string | null>>;
}) {
  return (
    <div className="mt-1 grid grid-cols-1 gap-1">
      {PAYER_OPTIONS.map((o) => {
        const active = value === o.key;
        const who = names?.[o.key];
        return (
          <button
            key={o.key}
            type="button"
            onClick={() => onSelect(o.key)}
            aria-pressed={active}
            className={`flex min-w-0 items-center gap-1.5 rounded-[0.3rem] px-2 py-1.5 text-left text-[11.5px] transition-colors ${
              active
                ? "bg-primary text-primary-foreground font-semibold"
                : "bg-foreground/[0.04] text-foreground hover:bg-foreground/[0.08]"
            }`}
          >
            <span className="shrink-0">{o.label}</span>
            {who && <span className="min-w-0 truncate opacity-75">· {who}</span>}
          </button>
        );
      })}
    </div>
  );
}

const PAYER_LABEL: Record<PayerKind, string> = Object.fromEntries(
  PAYER_OPTIONS.map((o) => [o.key, o.label]),
) as Record<PayerKind, string>;

const PAYER_TO: Record<PayerKind, string> = {
  company: "à empresa",
  owner: "ao proprietário",
  provider: "ao prestador",
  guest: "ao hóspede",
};

function parseBRL(v: string): number {
  return Number(v.replace(/\./g, "").replace(",", "."));
}

function PayerPicker({
  kind,
  options,
  selectedId,
  onSelect,
}: {
  kind: PayerKind;
  options: ReadonlyArray<{ id: string; name: string }>;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="overflow-hidden rounded-[0.3rem] border border-border/60">
      <Command>
        <CommandInput
          placeholder={kind === "owner" ? "Buscar proprietário..." : "Buscar prestador..."}
        />
        <CommandList className="sg-elegant-scroll max-h-40">
          <CommandEmpty>Nenhum cadastrado.</CommandEmpty>
          <CommandGroup>
            {options.map((o) => (
              <CommandItem
                key={o.id}
                value={o.name}
                onSelect={() => onSelect(o.id)}
                className="cursor-pointer gap-2"
              >
                <Check
                  className={`size-3.5 ${selectedId === o.id ? "opacity-100" : "opacity-0"}`}
                />
                <span className="truncate">{o.name}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </Command>
    </div>
  );
}

function ResolveDialog({
  record,
  owners,
  providers,
  onClose,
  onDone,
}: {
  record: AccountRecord | null;
  owners: ReadonlyArray<{ id: string; name: string }>;
  providers: ReadonlyArray<{ id: string; name: string }>;
  onClose: () => void;
  onDone: () => void;
}) {
  const setStatusFn = useServerFn(setTaskStatus);
  const restoreTaskFn = useServerFn(restoreTask);
  const qc = useQueryClient();
  const [hasCost, setHasCost] = useState(false);
  const [amount, setAmount] = useState("");
  const [payer, setPayer] = useState<PayerKind>("company");
  const [payerId, setPayerId] = useState<string | null>(null);
  const [amountPaid, setAmountPaid] = useState("");
  const [paidBy, setPaidBy] = useState<PayerKind>("company");
  const [paidById, setPaidById] = useState<string | null>(null);
  const [note, setNote] = useState("");

  // Reabre sempre limpo — ninguém espera o formulário da pendência anterior.
  const key = record?.id ?? null;
  const [lastKey, setLastKey] = useState<string | null>(null);
  if (key !== lastKey) {
    setLastKey(key);
    setHasCost(false);
    setAmount("");
    setPayer("company");
    setPayerId(null);
    setAmountPaid("");
    setPaidBy("company");
    setPaidById(null);
    setNote("");
  }

  const resolve = useMutation({
    mutationFn: async () => {
      if (!record?.taskId) throw new Error("Este registro não tem pendência.");
      // "1.234,56" e "1234.56" chegam iguais em centavos.
      const cents = hasCost
        ? Math.round(Number(amount.replace(/\./g, "").replace(",", ".")) * 100)
        : null;
      if (hasCost && (!Number.isFinite(cents) || (cents ?? 0) < 0)) {
        throw new Error("Informe um valor válido.");
      }
      // Valor pago vazio = pagou o custo total.
      const paidRaw = amountPaid.trim() || amount.trim();
      const paidCents = hasCost && paidRaw ? Math.round(parseBRL(paidRaw) * 100) : null;
      if (hasCost && paidRaw && (!Number.isFinite(paidCents) || (paidCents ?? 0) < 0)) {
        throw new Error("Informe um valor pago válido.");
      }
      return setStatusFn({
        data: {
          taskId: record.taskId,
          status: "done",
          amountSpentCents: cents,
          costPayer: hasCost ? payer : null,
          costPayerId: hasCost && payer !== "company" && payer !== "guest" ? payerId : null,
          paidBy: hasCost ? paidBy : null,
          paidById: hasCost && paidBy !== "company" && paidBy !== "guest" ? paidById : null,
          amountPaidCents: paidCents,
          // Quem resolveu continua sendo o prestador, quando for ele quem
          // pagou ou executou — é a coluna que a tela de Pendências já lê.
          resolvedByProviderId:
            payer === "provider" ? payerId : paidBy === "provider" ? paidById : null,
          resolutionNote: note.trim() || null,
        },
      });
    },
    onSuccess: (res) => {
      onDone();
      // "Desfazer" (17/09/2026): a pendência volta exatamente como estava.
      notifyAction("Pendência resolvida.", () => {
        void restoreTaskFn({ data: { before: res.before } })
          .then(() => {
            void qc.invalidateQueries({ queryKey: ["account-records"] });
            void qc.invalidateQueries({ queryKey: ["dash-tasks"] });
          })
          .catch((e) => toast.error(e instanceof Error ? e.message : "Não foi possível desfazer."));
      });
    },
    onError: (e: unknown) =>
      toast.error(e instanceof Error ? e.message : "Não foi possível resolver."),
  });

  // Proprietário e hóspede já são conhecidos pela reserva/imóvel (pedido
  // explícito, 20/10/2026): entram sozinhos. Prestador só pergunta "qual"
  // quando o imóvel tem mais de um vinculado (ou nenhum cadastrado).
  const ownerId = record?.ownerContactId ?? null;
  const propProviders = providers.filter((p) =>
    (record?.propertyProviderIds ?? []).includes(p.id),
  );
  const providerChoices = propProviders.length > 0 ? propProviders : providers;
  const autoIdFor = (k: PayerKind): string | null =>
    k === "owner" ? ownerId : k === "provider" && providerChoices.length === 1 ? providerChoices[0].id : null;
  const knownNames = (selectedProviderId: string | null) => ({
    owner: record?.ownerName ?? null,
    guest: record?.guestName ?? null,
    provider:
      providerChoices.length === 1
        ? providerChoices[0].name
        : (providers.find((p) => p.id === selectedProviderId)?.name ?? null),
  });
  const pickerFor = (k: PayerKind) =>
    k === "provider" ? providerChoices.length > 1 : k === "owner" ? !ownerId : false;
  const options = payer === "owner" ? owners : payer === "provider" ? providerChoices : [];
  const needsWho = hasCost && pickerFor(payer);
  const paidByOptions = paidBy === "owner" ? owners : paidBy === "provider" ? providerChoices : [];
  const needsWhoPaid = hasCost && pickerFor(paidBy);

  return (
    <Dialog open={!!record} onOpenChange={(v) => !v && onClose()}>
      <DialogContent
        className="w-[calc(100vw-2rem)] gap-0 p-0 sm:w-full sm:max-w-sm"
        aria-describedby={undefined}
      >
        <DialogHeader className="space-y-0 border-b border-[var(--panel-border)] px-4 pb-3 pr-12 pt-4 text-left">
          <DialogTitle className="sr-only">Resolver pendência</DialogTitle>
          {record &&
            (() => {
              const meta = CATEGORY_BY_KEY.get(record.category);
              return (
                <OverlayHeader
                  icon={ListChecks}
                  eyebrow="Resolver pendência"
                  title={hasTitle(record) ? recordTitle(record) : (record.fileName ?? UNTITLED)}
                  subtitle={record.propertyName}
                  owner={
                    record.ownerName
                      ? {
                          name: record.ownerName,
                          phone: record.ownerPhone,
                          country: record.ownerPhoneCountry,
                        }
                      : null
                  }
                  chips={
                    <>
                      <OverlayChip dot={meta?.dot}>{meta?.short ?? "Registro"}</OverlayChip>
                      <OverlayChip><ShortDate iso={record.createdAt} /></OverlayChip>
                      {record.createdByName && (
                        <OverlayChip>por {record.createdByName}</OverlayChip>
                      )}
                    </>
                  }
                />
              );
            })()}
        </DialogHeader>

        <div className="min-w-0 space-y-3 px-4 pb-4 pt-3">
          <p className="text-[11.5px] leading-snug text-muted-foreground">
            Marque se houve gasto. Depois diga quem deve arcar com ele e quem já pagou — o sistema
            mostra se alguém precisa reembolsar.
          </p>
          <button
            type="button"
            onClick={() => setHasCost((v) => !v)}
            className="flex w-full items-center gap-2 rounded-[0.3rem] bg-foreground/[0.04] px-2.5 py-2 text-left transition-colors hover:bg-foreground/[0.08]"
          >
            <Checkbox checked={hasCost} className="pointer-events-none" />
            <span className="text-xs font-medium">Houve custo para resolver</span>
          </button>

          {hasCost && (
            <>
              <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
                <div className="min-w-0">
                  <span className="ds-eyebrow block text-[9.5px] text-muted-foreground">
                    Quem deve arcar
                  </span>
                  <PayerButtonGroup
                    value={payer}
                    names={knownNames(payerId)}
                    onSelect={(k) => {
                      setPayer(k);
                      setPayerId(autoIdFor(k));
                    }}
                  />
                </div>
                <div className="min-w-0">
                  <span className="ds-eyebrow block text-[9.5px] text-muted-foreground">
                    Quem pagou
                  </span>
                  <PayerButtonGroup
                    value={paidBy}
                    names={knownNames(paidById)}
                    onSelect={(k) => {
                      setPaidBy(k);
                      setPaidById(autoIdFor(k));
                    }}
                  />
                </div>
              </div>

              {needsWho && (
                <PayerPicker
                  kind={payer}
                  options={options}
                  selectedId={payerId}
                  onSelect={setPayerId}
                />
              )}
              {needsWhoPaid && (
                <PayerPicker
                  kind={paidBy}
                  options={paidByOptions}
                  selectedId={paidById}
                  onSelect={setPaidById}
                />
              )}

              <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
                {(
                  [
                    ["Custo total", amount, setAmount, "0,00"],
                    ["Valor pago", amountPaid, setAmountPaid, amount || "0,00"],
                  ] as const
                ).map(([label, val, set, ph]) => (
                  <label key={label} className="block min-w-0">
                    <span className="ds-eyebrow block text-[9.5px] text-muted-foreground">
                      {label}
                    </span>
                    <div className="mt-1 flex items-center gap-1.5 rounded-[0.3rem] bg-foreground/[0.04] px-2.5 py-2">
                      <span className="text-[11px] font-bold text-muted-foreground">R$</span>
                      <input
                        inputMode="decimal"
                        value={val}
                        onChange={(e) => set(e.target.value)}
                        placeholder={ph}
                        className="w-full min-w-0 bg-transparent text-[13px] font-semibold tabular-nums outline-none placeholder:text-muted-foreground/60"
                      />
                    </div>
                  </label>
                ))}
              </div>

              {(() => {
                const total = parseBRL(amountPaid || amount);
                if (!Number.isFinite(total) || total <= 0) return null;
                const brl = total.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
                const text =
                  payer === paidBy
                    ? `${PAYER_LABEL[payer]} arcou e pagou ${brl}. Nada a acertar.`
                    : `${PAYER_LABEL[payer]} deve reembolsar ${brl} ${PAYER_TO[paidBy]}.`;
                return (
                  <p className="rounded-[0.3rem] bg-primary/10 px-2.5 py-2 text-[11px] font-medium text-foreground/85">
                    {text}
                  </p>
                );
              })()}
            </>
          )}

          <label className="block">
            <span className="ds-eyebrow block text-[9.5px] text-muted-foreground">
              Observação (opcional)
            </span>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="O que foi feito"
              className="mt-1 w-full resize-none rounded-[0.3rem] bg-foreground/[0.04] px-2.5 py-2 text-[12px] outline-none placeholder:text-muted-foreground/60"
            />
          </label>

          <div className="flex gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-[0.3rem] bg-foreground/[0.06] py-2 text-center text-[10.5px] font-bold text-foreground/80 transition-colors hover:bg-foreground/10"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={resolve.isPending || (needsWho && !payerId) || (needsWhoPaid && !paidById)}
              onClick={() => resolve.mutate()}
              className="flex-1 rounded-[0.3rem] bg-gradient-to-br from-brand-purple to-brand-magenta py-2 text-center text-[10.5px] font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {resolve.isPending ? "Salvando…" : "Confirmar"}
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** O conteúdo do palco, por tipo. */
/** "1,2 MB" — mesmo formato do rodapé da linha do tempo da reserva. */
function fmtSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

/**
 * FILTRO ÚNICO (pedido explícito): os dois seletores que viviam soltos abaixo
 * dos contadores — agrupar e período — mudaram-se para DENTRO deste botão,
 * junto com proprietário e imóvel. Uma faixa horizontal inteira de controles
 * some da tela, e o lugar do filtro passa a ser o mesmo das outras páginas:
 * o quadrado ao lado do título.
 *
 * A mecânica é a MESMA do `CalendarFiltersButton`: um resumo com uma linha
 * por filtro (rótulo à esquerda, valor atual à direita) e uma tela interna
 * para cada um, com "voltar" no topo. Nada de menu-dentro-de-menu.
 */
function RecordsFiltersButton({
  windowScope = false,
  category,
  onCategoryChange,
  groupBy,
  onGroupByChange,
  period,
  onPeriodChange,
  periodBounds,
  onlyOpen,
  onOnlyOpenChange,
  ownerFilters,
  onOwnerFiltersChange,
  ownerOptions,
  propertyFilters,
  onPropertyFiltersChange,
  propertyOptions,
  hasCustomFilters,
  onClearAll,
}: {
  /** Na janela do contador: sem "Agrupar" (a janela é sempre por imóvel). */
  windowScope?: boolean;
  category: RecordCategory | null;
  onCategoryChange: (v: RecordCategory | null) => void;
  groupBy: GroupBy;
  onGroupByChange: (v: GroupBy) => void;
  period: PeriodRange | null;
  onPeriodChange: (v: PeriodRange | null) => void;
  periodBounds?: { min: string | null; max: string | null } | null;
  onlyOpen: boolean;
  onOnlyOpenChange: (v: boolean) => void;
  ownerFilters: string[];
  onOwnerFiltersChange: (next: string[]) => void;
  ownerOptions: string[];
  propertyFilters: string[];
  onPropertyFiltersChange: (next: string[]) => void;
  propertyOptions: ReadonlyArray<{ id: string; name: string; ownerName: string | null }>;
  hasCustomFilters: boolean;
  onClearAll: () => void;
}) {
  type Screen = "root" | "category" | "group" | "period" | "owner" | "property";
  const [screen, setScreen] = useRestorableState<Screen>("RecordsWorkspace:RecordsFiltersButton:screen", "root", { perInstance: true });
  const [draft, setDraft] = useState<DateRange | undefined>(
    period ? { from: isoToDate(period.start), to: isoToDate(period.end) } : undefined,
  );
  useEffect(() => {
    setDraft(period ? { from: isoToDate(period.start), to: isoToDate(period.end) } : undefined);
  }, [period]);
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => isoToDate(todayISOSaoPaulo()));

  const categoryLabel = category ? (CATEGORY_BY_KEY.get(category)?.short ?? "Todas") : "Todas";
  const groupLabel = GROUP_OPTIONS.find((o) => o.value === groupBy)?.label ?? "Por imóvel";
  const periodLabel = period ? `${fmtDDMM(period.start)} – ${fmtDDMM(period.end)}` : "Todos";
  const ownerLabel =
    ownerFilters.length === 0
      ? "Todos"
      : ownerFilters.length === 1
        ? ownerFilters[0]
        : `${ownerFilters.length} selecionados`;
  const propertyLabel =
    propertyFilters.length === 0
      ? "Todos"
      : propertyFilters.length === 1
        ? (propertyOptions.find((p) => p.id === propertyFilters[0])?.name ?? "1 selecionado")
        : `${propertyFilters.length} selecionados`;

  // Mesmas props para os atalhos (cabeçalho, ao lado do título) e para o calendário.
  const periodCalendarProps = {
    value: draft,
    month: calendarMonth,
    onMonthChange: setCalendarMonth,
    today: isoToDate(todayISOSaoPaulo()),
    min: periodBounds?.min ? isoToDate(periodBounds.min) : undefined,
    max: periodBounds?.max ? isoToDate(periodBounds.max) : undefined,
    onChange: (next: DateRange | undefined) => {
      setDraft(next);
      if (next?.from && next?.to) onPeriodChange({ start: dateToISO(next.from), end: dateToISO(next.to) });
    },
  };

  return (
    <Popover
      onOpenChange={(open) => {
        // Sempre reabre no resumo — ninguém espera "continuar de onde parou"
        // dentro de uma tela interna da última vez.
        if (!open) setScreen("root");
      }}
    >
      <PopoverTrigger asChild>
        {/* MESMO botão das outras telas (padrão "Presença", 18/09/2026): no
            celular divide a largura com os irmãos e mostra o rótulo; no
            computador vira um quadrado de 44px ao lado da barra de abas. */}
        <button
          type="button"
          title={hasCustomFilters ? "Filtros · há filtro ativo" : "Filtros"}
          aria-label="Filtros dos registros"
          className={`${ACTION_SEGMENT} ${ACTION_BUTTON_TONE}`}
        >
          <Filter className={ACTION_ICON} />
          <span className="lg:hidden">Filtros</span>
          {hasCustomFilters && (
            <span className="absolute right-2 top-2 size-[5px] rounded-full bg-accent" />
          )}
        </button>
      </PopoverTrigger>

      <FitPopoverContent
        align="end"
        sideOffset={FILTER_PANEL_OFFSET}
        className={FILTER_PANEL_CLASS}
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        {/* TODAS as telas deste quadrante seguem o mockup aprovado
            (23/09/2026) e são montadas só com as peças de
            `filter-panel.tsx` — o MESMO padrão dos Filtros das outras abas. */}
        {screen === "root" ? (
          <>
            <FilterRootHeader canClear={hasCustomFilters} onClear={onClearAll} />
            {!windowScope && (
              <FilterMenuRow
                icon={Layers}
                label="Agrupar"
                value={groupLabel}
                active={groupBy !== GROUP_OPTIONS[0].value}
                onClick={() => setScreen("group")}
              />
            )}
            <FilterMenuRow
              icon={Users}
              label="Proprietário"
              value={ownerLabel}
              active={ownerFilters.length > 0}
              onClick={() => setScreen("owner")}
            />
            <FilterMenuRow
              icon={Building2}
              label="Imóvel"
              value={propertyLabel}
              active={propertyFilters.length > 0}
              onClick={() => setScreen("property")}
              last
            />
          </>
        ) : null}

        {screen === "category" ? (
          <>
            <FilterScreenHeader icon={Tag} title="Categoria" onBack={() => setScreen("root")} />
            <FilterOptionRow
              label="Todas"
              selected={category === null}
              onClick={() => onCategoryChange(null)}
            />
            {CARDS.map((c, i) => (
              <FilterOptionRow
                key={c.key}
                label={c.label}
                selected={c.key === category}
                dotClassName={c.dot}
                onClick={() => onCategoryChange(c.key)}
                last={i === CARDS.length - 1}
              />
            ))}
          </>
        ) : null}

        {screen === "group" ? (
          <>
            <FilterScreenHeader icon={Layers} title="Agrupar" onBack={() => setScreen("root")} />
            {GROUP_OPTIONS.map((o, i) => (
              <FilterOptionRow
                key={o.value}
                label={o.label}
                selected={o.value === groupBy}
                onClick={() => onGroupByChange(o.value)}
                last={i === GROUP_OPTIONS.length - 1}
              />
            ))}
          </>
        ) : null}

        {screen === "period" ? (
          <>
            <FilterPeriodScreenHeader
              icon={CalendarRange}
              title="Período"
              onBack={() => setScreen("root")}
              {...periodCalendarProps}
            />
            <FilterPeriodCalendar {...periodCalendarProps} />
          </>
        ) : null}

        {screen === "owner" ? (
          <>
            <FilterScreenHeader icon={Users} title="Proprietário" onBack={() => setScreen("root")} />
            <FilterMultiSelect
              options={ownerOptions.map((o) => {
                const n = propertyOptions.filter((p) => p.ownerName === o).length;
                return {
                  value: o,
                  label: o,
                  sublabel: n ? `${n} ${n === 1 ? "imóvel" : "imóveis"}` : null,
                };
              })}
              selected={ownerFilters}
              onChange={onOwnerFiltersChange}
              searchPlaceholder="Buscar proprietário..."
            />
          </>
        ) : null}

        {screen === "property" ? (
          <>
            <FilterScreenHeader icon={Building2} title="Imóvel" onBack={() => setScreen("root")} />
            <FilterMultiSelect
              options={propertyOptions.map((p) => ({
                value: p.id,
                label: p.name,
                sublabel: p.ownerName,
              }))}
              selected={propertyFilters}
              onChange={onPropertyFiltersChange}
              searchPlaceholder="Buscar imóvel..."
            />
          </>
        ) : null}
      </FitPopoverContent>
    </Popover>
  );
}
