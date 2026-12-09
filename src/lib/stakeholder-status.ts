/**
 * Situação do cadastro de stakeholders (proprietários / prestadores).
 *
 * Estados finais: active, paused, canceled.
 * Estados intermediários (data futura): documentation, contract, signature (rumo a "Ativo")
 * e canceling (cancelamento agendado, que só vira "Cancelado" após confirmação humana).
 */
const STAKEHOLDER_STATUSES = [
  "active",
  "documentation",
  "contract",
  "signature",
  "paused",
  "canceling",
  "canceled",
  "inactive",
] as const;
const STATUS_LABEL: Record<string, string> = {
  active: "Ativo",
  documentation: "Documentação",
  contract: "Contrato",
  signature: "Assinatura",
  paused: "Pausado",
  canceling: "Cancelando",
  canceled: "Cancelado",
  inactive: "Inativo",
};
/** Classe do badge (borda + fundo + texto). */
const STATUS_STYLE: Record<string, string> = {
  active: "border-success/30 bg-success/10 text-success",
  documentation: "border-warning/30 bg-warning/10 text-warning",
  contract: "border-warning/30 bg-warning/10 text-warning",
  signature: "border-warning/30 bg-warning/10 text-warning",
  paused: "border-warning/30 bg-warning/10 text-warning",
  canceling: "border-warning/30 bg-warning/10 text-warning",
  canceled: "border-destructive/30 bg-destructive/10 text-destructive",
  inactive: "border-border text-muted-foreground",
};

/** Versão compacta usada nos cards da listagem. */
const STATUS_CHIP: Record<string, string> = {
  active: "bg-success/15 text-success",
  documentation: "bg-warning/15 text-warning",
  contract: "bg-warning/15 text-warning",
  signature: "bg-warning/15 text-warning",
  paused: "bg-warning/15 text-warning",
  canceling: "bg-warning/15 text-warning",
  canceled: "bg-destructive/15 text-destructive",
  inactive: "bg-muted text-muted-foreground",
};

/**
 * Situação exibida: "Cancelado" com data futura — ou marcada para hoje — é,
 * na prática, "Cancelando" (amarelo) até a confirmação humana ou até o fim
 * do próprio dia marcado. O dia do cancelamento continua vigente por
 * inteiro; só a partir do dia seguinte a situação passa a ser definitiva.
 */
export function effectiveStatus(
  status: string | null | undefined,
  changedAt?: string | null,
): string {
  const s = String(status ?? "inactive");
  if (s === "canceled" && changedAt && isTodayOrFutureDate(changedAt)) return "canceling";
  return s;
}

export function statusLabel(status: string | null | undefined): string {
  return STATUS_LABEL[String(status ?? "inactive")] ?? "Inativo";
}

export function statusStyle(status: string | null | undefined): string {
  return STATUS_STYLE[String(status ?? "inactive")] ?? STATUS_STYLE.inactive;
}

export function statusChip(status: string | null | undefined): string {
  return STATUS_CHIP[String(status ?? "inactive")] ?? STATUS_CHIP.inactive;
}

/** Ponto de cor sólido — usado no card compacto da listagem. */
const STATUS_DOT: Record<string, string> = {
  active: "bg-success",
  documentation: "bg-warning",
  contract: "bg-warning",
  signature: "bg-warning",
  paused: "bg-warning",
  canceling: "bg-warning",
  canceled: "bg-destructive",
  inactive: "bg-muted-foreground/50",
};

export function statusDot(status: string | null | undefined): string {
  return STATUS_DOT[String(status ?? "inactive")] ?? STATUS_DOT.inactive;
}

/** Data está no futuro (comparando por dia). */
export function isFutureDate(value: string | Date): boolean {
  const d = typeof value === "string" ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00` : value) : value;
  if (Number.isNaN(d.getTime())) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(d);
  target.setHours(0, 0, 0, 0);
  return target.getTime() > today.getTime();
}

/**
 * Data é hoje ou está no futuro (comparando por dia). Diferente de
 * `isFutureDate` (que trata "hoje" como já chegado), esta é usada
 * especificamente para cancelamento agendado: o próprio dia marcado ainda
 * precisa contar como "não passou" — só deixa de ser true a partir do dia
 * seguinte, quando o cancelamento passa a ser definitivo.
 */
export function isTodayOrFutureDate(value: string | Date): boolean {
  const d = typeof value === "string" ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00` : value) : value;
  if (Number.isNaN(d.getTime())) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(d);
  target.setHours(0, 0, 0, 0);
  return target.getTime() >= today.getTime();
}

/** "a partir de 31/08/2026" quando a mudança ainda vai acontecer; "desde …" caso contrário. */
export function statusDateLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const prefix = isFutureDate(d) ? "a partir de" : "desde";
  return `${prefix} ${d.toLocaleDateString("pt-BR")}`;
}

/** Apenas a cor do texto — usada em metadados que acompanham o status (ex.: vigência). */
const STATUS_TEXT: Record<string, string> = {
  active: "text-success",
  documentation: "text-warning",
  contract: "text-warning",
  signature: "text-warning",
  paused: "text-warning",
  canceling: "text-warning",
  canceled: "text-destructive",
  inactive: "text-muted-foreground",
};

export function statusText(status: string | null | undefined): string {
  return STATUS_TEXT[String(status ?? "inactive")] ?? STATUS_TEXT.inactive;
}
