/**
 * Vocabulário compartilhado dos REGISTROS (categorias, etapa de origem e o
 * rótulo de dia), fora do componente porque duas telas o consomem: a linha
 * do tempo dentro da reserva (ReservationRecords) e a aba "Registros"
 * (RecordsWorkspace). Mesmo motivo de `card-colors.ts` existir separado.
 */
import { Package, AlertTriangle, Sparkles, Wrench, StickyNote, Siren, Brush } from "lucide-react";
import type { RecordCategory } from "@/lib/reservation-records.functions";

// "Registros da reserva" (pedido explícito, 07/09/2026): mesmo ícone em
// QUALQUER status do card abrindo uma linha do tempo ÚNICA por reserva.
// A etiqueta de cada registro é a CATEGORIA (o que é), não mais a coluna de
// origem (onde nasceu) — essa desceu pro rodapé, como dado secundário.
export type CardMode = "checkin" | "checkout" | "stay" | "cleaning" | "done" | "no_show";

export const MODE_LABEL: Record<CardMode, string> = {
  checkin: "Check-in",
  checkout: "Checkout",
  stay: "Estadia",
  cleaning: "Fila de Limpeza",
  done: "Concluído",
  no_show: "Não Compareceu",
};

export type CategoryMeta = {
  key: RecordCategory;
  label: string;
  short: string;
  hint: string;
  icon: typeof Package;
  /** Classes da etiqueta na linha do tempo e do item no seletor. */
  tone: string;
  dot: string;
  /** Abre pendência no Kanban (ver TASK_RULES em reservation-records.functions.ts). */
  createsTask: boolean;
};

/**
 * ORDEM definida pelo cliente (07/09/2026) — é exatamente esta a ordem em
 * que aparecem no seletor e nos filtros.
 */
/* PADRÃO "PRESENÇA" (18/09/2026): as cinco categorias tinham cinco matizes
   saturados (laranja, rosa, violeta, azul-céu, zinco) — eram a última coisa
   que ainda fazia a tela de Registros parecer um carnaval ao lado das outras
   abas. Agora usam os MESMOS três tons contidos do resto do sistema, pelo
   significado e não pela variedade: rosa terroso = problema (dano,
   manutenção), âmbar = atenção (esquecidos), verde sálvia = rotina em ordem
   (auditoria de limpeza), neutro = o resto. É exatamente o mapa que
   `CARD_TOP_LINE` já usava nos cartões de contagem. */
export const CATEGORIES: CategoryMeta[] = [
  {
    key: "forgotten",
    label: "Esquecidos",
    short: "Esquecidos",
    hint: "Achados e perdidos",
    icon: Package,
    tone: "bg-warning/10 text-warning border-warning/30",
    dot: "bg-warning",
    createsTask: true,
  },
  {
    key: "cleaning",
    label: "Limpeza",
    short: "Limpeza",
    hint: "Serviço de limpeza a executar",
    icon: Brush,
    tone: "bg-success/10 text-success border-success/30",
    dot: "bg-success",
    createsTask: true,
  },
  {
    key: "damage",
    label: "Danos",
    short: "Danos",
    hint: "Prova pra cobrança",
    icon: AlertTriangle,
    tone: "bg-destructive/10 text-destructive border-destructive/30",
    dot: "bg-destructive",
    createsTask: true,
  },
  {
    key: "incident",
    label: "Incidentes",
    short: "Incidentes",
    hint: "Ocorrência durante a estadia",
    icon: Siren,
    tone: "bg-destructive/10 text-destructive border-destructive/30",
    dot: "bg-destructive",
    createsTask: true,
  },
  {
    key: "cleaning_audit",
    label: "Auditoria",
    short: "Auditoria",
    hint: "Prova de que está pronto pro próximo hóspede",
    icon: Sparkles,
    tone: "bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/30",
    dot: "bg-sky-500",
    createsTask: false,
  },
  {
    key: "maintenance",
    label: "Manutenção",
    short: "Manutenção",
    hint: "Reparo necessário ou feito",
    icon: Wrench,
    tone: "bg-destructive/10 text-destructive border-destructive/30",
    dot: "bg-destructive",
    createsTask: true,
  },
  {
    key: "other",
    label: "Outros (antigos)",
    short: "Outros",
    hint: "Registro comum",
    icon: StickyNote,
    tone: "bg-foreground/[0.06] text-muted-foreground border-border",
    dot: "bg-muted-foreground/60",
    createsTask: false,
  },
];

/**
 * Categorias que a pessoa pode ESCOLHER ao registrar (14/11/2026), na ordem da trilha.
 * "other" (Observação) saiu da escolha — continua em `CATEGORIES` só para exibir
 * registros antigos que já foram gravados com ela.
 */
export const SELECTABLE_CATEGORIES: CategoryMeta[] = CATEGORIES.filter((c) => c.key !== "other");

export const CATEGORY_BY_KEY = new Map(CATEGORIES.map((c) => [c.key, c]));

/** "Hoje" / "Ontem" / "04 set" — cabeçalho de cada bloco de dia. */
export function fmtDayLabel(iso: string): string {
  const d = new Date(iso);
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const today = new Date();
  const t0 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const diff = Math.round((t0.getTime() - day.getTime()) / 86_400_000);
  if (diff === 0) return "Hoje";
  if (diff === 1) return "Ontem";
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
}
