/**
 * ATIVIDADE DA EQUIPE (Fase 51, 18/12/2026): quem usou o sistema, quando, quanto e o que fez.
 *
 * Filtros no topo (operador, período 7/10/30 dias ou personalizado no calendário do sistema, área e imóvel; todo
 * seletor com busca), cartões de resumo (dias ativos, total de ações, distribuição por área, último acesso e
 * participação na equipe humana) e a linha do tempo, mais recente primeiro, com busca e o antes/depois de cada
 * mudança. IA e automações aparecem na linha do tempo, mas nunca entram na participação da equipe.
 */
import { useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import type { DateRange } from "react-day-picker";
import { startOfMonth } from "date-fns";
import { Activity, CalendarDays, Check, ChevronDown, Clock, Home, Layers, PieChart, Search, User, Users } from "lucide-react";
import {
  getAccountActivitiesSummaryFn,
  listAccountActivitiesFn,
  listActivityOperatorsFn,
} from "@/lib/activity.functions";
import {
  ACTIVITY_AREAS,
  ACTIVITY_AREA_LABELS,
  ACTIVITY_ORIGIN_LABELS,
  RESTRICTED,
  type ActivityArea,
  type ActivityOrigin,
} from "@/lib/activity-log";
import { useImpersonation } from "@/hooks/useImpersonation";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { FilterPeriodCalendar } from "@/components/dashboard/filter-panel";
import { InfoTip } from "@/components/ds/InfoTitle";
import { EmptyState } from "@/components/ds/EmptyState";
import { cn } from "@/lib/utils";

type Quick = "7" | "10" | "30" | "custom";
const QUICK: Array<[Quick, string]> = [
  ["7", "7 dias"],
  ["10", "10 dias"],
  ["30", "30 dias"],
  ["custom", "Personalizado"],
];
const PAGE = 50;

/** Dia (AAAA-MM-DD) no fuso de Brasília. */
function isoDay(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
}
function daysAgo(n: number): Date {
  return new Date(Date.now() - n * 86_400_000);
}
function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
function fmtDay(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}
function initials(name: string | null | undefined, email: string | null | undefined): string {
  const base = (name || email || "?").trim();
  const parts = base.split(/[\s@.]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts[1]?.[0] ?? "")).toUpperCase();
}
function showValue(v: unknown): string {
  if (v === null || v === undefined || v === "") return "vazio";
  if (v === RESTRICTED) return "protegido";
  if (typeof v === "boolean") return v ? "sim" : "não";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

/** Seletor com busca (regra: todo dropdown do sistema tem busca). Título dentro do campo; com valor, vai ao "i". */
function SearchSelect({
  title,
  icon: Icon,
  value,
  options,
  allLabel,
  onChange,
  searchPlaceholder,
}: {
  title: string;
  icon: typeof User;
  value: string;
  options: Array<{ value: string; label: string; hint?: string | null }>;
  allLabel: string;
  onChange: (v: string) => void;
  searchPlaceholder: string;
}) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value);
  return (
    <div className="flex min-w-0 items-center">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={`${title}: ${current?.label ?? allLabel}`}
            className="flex h-10 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl border border-border bg-card px-3 text-[13px] font-medium text-foreground transition-colors hover:bg-accent/5"
          >
            <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className={cn("truncate", !current && "text-muted-foreground")}>{current ? current.label : title}</span>
            <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-[min(320px,calc(100vw-32px))] p-0">
          <Command>
            <CommandInput placeholder={searchPlaceholder} />
            <CommandList className="max-h-[220px] overflow-y-auto [scrollbar-width:thin]">
              <CommandEmpty>Nada encontrado.</CommandEmpty>
              <CommandGroup>
                <CommandItem
                  value={`__all ${allLabel}`}
                  onSelect={() => {
                    onChange("");
                    setOpen(false);
                  }}
                >
                  <Check className={cn("mr-2 size-4", value ? "opacity-0" : "opacity-100")} aria-hidden />
                  {allLabel}
                </CommandItem>
                {options.map((o) => (
                  <CommandItem
                    key={o.value}
                    value={`${o.label} ${o.hint ?? ""} ${o.value}`}
                    onSelect={() => {
                      onChange(o.value);
                      setOpen(false);
                    }}
                  >
                    <Check className={cn("mr-2 size-4 shrink-0", value === o.value ? "opacity-100" : "opacity-0")} aria-hidden />
                    <span className="min-w-0">
                      <span className="block truncate">{o.label}</span>
                      {o.hint ? <span className="block truncate text-[11px] text-muted-foreground">{o.hint}</span> : null}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {current ? <InfoTip label={`Sobre: ${title}`}>{title}</InfoTip> : null}
    </div>
  );
}

function MetricCard({ icon: Icon, title, children, hint }: { icon: typeof User; title: string; children: React.ReactNode; hint: string }) {
  return (
    <div className="ds-card flex min-w-0 flex-col items-center gap-1.5 rounded-2xl border border-border bg-card px-3 py-3.5 text-center">
      <div className="flex items-center justify-center gap-1.5">
        <Icon className="size-3.5 text-muted-foreground" aria-hidden />
        <span className="ds-eyebrow text-[10px] tracking-[0.06em]">{title}</span>
        <InfoTip label={`Sobre: ${title}`} className="ml-0.5 size-4" iconClassName="size-3.5">
          {hint}
        </InfoTip>
      </div>
      <div className="min-w-0 max-w-full text-foreground">{children}</div>
    </div>
  );
}

type Item = {
  id: string;
  created_at: string;
  user_id: string | null;
  user_name: string | null;
  user_email: string | null;
  event_type: string;
  area: string;
  action: string;
  property_id: string | null;
  property_name: string | null;
  entity_type: string | null;
  entity_id: string | null;
  summary: string;
  diff: Record<string, { before?: unknown; after?: unknown }> | null;
  origin: string;
};

function TimelineCard({ item }: { item: Item }) {
  const [open, setOpen] = useState(false);
  const changes = Object.entries(item.diff ?? {});
  const automated = item.origin === "ai" || item.origin === "automation";
  const who = item.user_name || item.user_email || (automated ? ACTIVITY_ORIGIN_LABELS[item.origin as ActivityOrigin] : "Pessoa da equipe");
  return (
    <li className="ds-card rounded-2xl border border-border bg-card p-3.5">
      <div className="flex items-start gap-3">
        <div
          className={cn(
            "grid size-9 shrink-0 place-items-center rounded-full text-[12px] font-bold",
            automated ? "bg-foreground/[0.06] text-muted-foreground" : "bg-accent/[0.14] text-accent",
          )}
          aria-hidden
        >
          {automated ? (item.origin === "ai" ? "IA" : "⚙") : initials(item.user_name, item.user_email)}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="truncate text-[13px] font-semibold text-foreground">{who}</span>
            {item.user_email && !automated ? <span className="truncate text-[12px] text-muted-foreground">{item.user_email}</span> : null}
          </div>
          <p className="mt-1 text-[14px] font-semibold leading-snug text-foreground">{item.summary}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="rounded-full bg-accent/[0.12] px-2 py-0.5 font-semibold text-accent">
              {ACTIVITY_AREA_LABELS[item.area as ActivityArea] ?? item.area}
            </span>
            <span className="rounded-full bg-foreground/[0.06] px-2 py-0.5 font-semibold text-muted-foreground">
              {ACTIVITY_ORIGIN_LABELS[item.origin as ActivityOrigin] ?? item.origin}
            </span>
            {item.property_name ? (
              <span className="inline-flex min-w-0 items-center gap-1 rounded-full bg-foreground/[0.06] px-2 py-0.5 font-medium text-foreground/80">
                <Home className="size-3 shrink-0" aria-hidden />
                <span className="truncate">{item.property_name}</span>
              </span>
            ) : null}
            <span className="inline-flex items-center gap-1 text-muted-foreground">
              <Clock className="size-3" aria-hidden />
              {fmtDateTime(item.created_at)}
            </span>
          </div>
          {changes.length > 0 ? (
            <div className="mt-2">
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpen((v) => !v)}
                className="text-[12px] font-semibold text-accent hover:underline"
              >
                {open ? "Esconder o que mudou" : `Ver o que mudou (${changes.length})`}
              </button>
              {open ? (
                <ul className="mt-1.5 space-y-1 rounded-xl bg-foreground/[0.04] p-2.5 text-[12px]">
                  {changes.map(([field, c]) => (
                    <li key={field} className="min-w-0">
                      <span className="font-semibold text-foreground">{field}: </span>
                      {"before" in (c ?? {}) ? (
                        <>
                          <span className="text-muted-foreground line-through">{showValue(c.before)}</span>
                          <span className="text-muted-foreground"> → </span>
                        </>
                      ) : null}
                      <span className="break-words text-foreground">{showValue(c.after)}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </li>
  );
}

export function AtividadeEquipePage() {
  const listFn = useServerFn(listAccountActivitiesFn);
  const summaryFn = useServerFn(getAccountActivitiesSummaryFn);
  const operatorsFn = useServerFn(listActivityOperatorsFn);
  const { impersonation } = useImpersonation();
  const acctId = impersonation?.userId ?? null;

  const [quick, setQuick] = useState<Quick>("7");
  const [range, setRange] = useState<DateRange | undefined>(undefined);
  const [month, setMonth] = useState<Date>(() => startOfMonth(new Date()));
  const [calOpen, setCalOpen] = useState(false);
  const [userId, setUserId] = useState("");
  const [area, setArea] = useState("");
  const [propertyId, setPropertyId] = useState("");
  const [search, setSearch] = useState("");

  const period = useMemo(() => {
    if (quick === "custom" && range?.from) {
      return { from: isoDay(range.from), to: isoDay(range.to ?? range.from) };
    }
    const days = quick === "custom" ? 7 : Number(quick);
    return { from: isoDay(daysAgo(days - 1)), to: isoDay(new Date()) };
  }, [quick, range]);

  const filters = {
    accountOwnerId: acctId,
    userId: userId || null,
    area: (area || null) as ActivityArea | null,
    propertyId: propertyId || null,
    from: period.from,
    to: period.to,
  };

  const operators = useQuery({
    queryKey: ["activity-operators", acctId],
    queryFn: () => operatorsFn({ data: { accountOwnerId: acctId } }),
    staleTime: 5 * 60_000,
  });
  const summary = useQuery({
    queryKey: ["activity-summary", filters],
    queryFn: () => summaryFn({ data: filters }),
  });
  const term = search.trim().length >= 2 ? search.trim() : "";
  const timeline = useInfiniteQuery({
    queryKey: ["activity-timeline", filters, term],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => listFn({ data: { ...filters, search: term || null, limit: PAGE, offset: pageParam } }),
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((n, p) => n + p.items.length, 0);
      return loaded < last.total ? loaded : undefined;
    },
  });

  const denied = [summary.error, timeline.error, operators.error].find(Boolean) as Error | undefined;
  const users = summary.data?.users ?? [];
  const humans = users.filter((u) => u.human);
  const focus = userId ? humans.find((u) => u.user_id === userId) : null;
  const total = focus ? focus.total_actions : (summary.data?.team_human_actions ?? 0);
  const activeDays = focus ? focus.active_days : (summary.data?.team_active_days ?? 0);
  const byArea = useMemo(() => {
    const acc: Record<string, number> = {};
    for (const u of focus ? [focus] : humans) for (const [k, n] of Object.entries(u.by_area)) acc[k] = (acc[k] ?? 0) + n;
    return Object.entries(acc).sort((a, b) => b[1] - a[1]);
  }, [focus, humans]);
  const last = (focus ? [focus] : humans).reduce<(typeof humans)[number] | null>(
    (best, u) => (!best || (u.last_activity_at ?? "") > (best.last_activity_at ?? "") ? u : best),
    null,
  );
  const items = (timeline.data?.pages ?? []).flatMap((p) => p.items) as Item[];

  const operatorOptions = (operators.data?.operators ?? []).map((o) => ({ value: o.id, label: o.name, hint: o.email }));
  const areaOptions = ACTIVITY_AREAS.map((a) => ({ value: a, label: ACTIVITY_AREA_LABELS[a] }));
  const propertyOptions = (operators.data?.properties ?? []).map((p) => ({ value: p.id, label: p.name }));

  if (denied && /titular/i.test(denied.message)) {
    return (
      <EmptyState
        icon={Users}
        title="Atividade da Equipe"
        description="Só o titular da conta pode ver a atividade da equipe."
        className="mt-6"
      />
    );
  }

  return (
    <div className="mt-4 space-y-4">
      {/* Filtros */}
      {/* Período em coluna da largura do próprio conteúdo: nenhuma opção cortada (regra anticorte). */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
        <SearchSelect
          title="Operador"
          icon={User}
          value={userId}
          options={operatorOptions}
          allLabel="Todos os membros"
          onChange={setUserId}
          searchPlaceholder="Buscar pessoa…"
        />
        <SearchSelect
          title="Área"
          icon={Layers}
          value={area}
          options={areaOptions}
          allLabel="Todas as áreas"
          onChange={setArea}
          searchPlaceholder="Buscar área…"
        />
        <SearchSelect
          title="Imóvel"
          icon={Home}
          value={propertyId}
          options={propertyOptions}
          allLabel="Todos os imóveis"
          onChange={setPropertyId}
          searchPlaceholder="Buscar imóvel…"
        />
        <div role="tablist" aria-label="Período" className="ds-segmented h-10 rounded-xl border border-border bg-muted/40 p-1 sm:col-span-2 lg:col-span-1">
          {QUICK.map(([k, label]) =>
            k === "custom" ? (
              <Popover key={k} open={calOpen} onOpenChange={setCalOpen}>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={quick === "custom"}
                    className={cn(
                      "inline-flex items-center justify-center gap-1 rounded-lg text-[12px] font-medium text-muted-foreground transition-colors hover:text-foreground",
                      quick === "custom" && "bg-background text-foreground shadow-sm",
                    )}
                  >
                    <CalendarDays className="size-3.5" aria-hidden />
                    {quick === "custom" && range?.from ? `${fmtDay(period.from)}–${fmtDay(period.to)}` : label}
                  </button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-[300px] p-0 pb-3">
                  <FilterPeriodCalendar
                    value={range}
                    onChange={(next) => {
                      setRange(next);
                      if (next?.from) setQuick("custom");
                      if (next?.from && next?.to) setCalOpen(false);
                    }}
                    month={month}
                    onMonthChange={setMonth}
                    today={new Date()}
                    max={new Date()}
                  />
                </PopoverContent>
              </Popover>
            ) : (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={quick === k}
                onClick={() => setQuick(k)}
                className={cn(
                  "inline-flex items-center justify-center rounded-lg text-[12px] font-medium text-muted-foreground transition-colors hover:text-foreground",
                  quick === k && "bg-background text-foreground shadow-sm",
                )}
              >
                {label}
              </button>
            ),
          )}
        </div>
      </div>

      {/* Resumo */}
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
        <MetricCard icon={CalendarDays} title="Dias Ativos" hint="Dias do período com pelo menos uma ação registrada.">
          <span className="text-2xl font-bold tabular-nums">
            {summary.isLoading ? "…" : activeDays}
          </span>
        </MetricCard>
        <MetricCard icon={Activity} title="Total de Ações" hint="Ações feitas por pessoas no período. A IA e as automações ficam de fora.">
          <span className="text-2xl font-bold tabular-nums">{summary.isLoading ? "…" : total}</span>
        </MetricCard>
        <MetricCard icon={Layers} title="Por Área" hint="As áreas com mais ações no período.">
          {byArea.length ? (
            <ul className="space-y-0.5 text-[12px]">
              {byArea.slice(0, 3).map(([k, n]) => (
                <li key={k} className="flex justify-between gap-2">
                  <span className="truncate">{ACTIVITY_AREA_LABELS[k as ActivityArea] ?? k}</span>
                  <span className="font-semibold tabular-nums">{total ? Math.round((n / total) * 100) : 0}%</span>
                </li>
              ))}
            </ul>
          ) : (
            <span className="text-[13px] text-muted-foreground">Sem ações</span>
          )}
        </MetricCard>
        <MetricCard icon={Clock} title="Último Acesso" hint="Data, hora e a ação mais recente registrada.">
          {last?.last_activity_at ? (
            <div className="text-[12px] leading-snug">
              <div className="font-semibold">{fmtDateTime(last.last_activity_at)}</div>
              <div className="line-clamp-2 text-muted-foreground">{last.last_summary}</div>
            </div>
          ) : (
            <span className="text-[13px] text-muted-foreground">Sem registro</span>
          )}
        </MetricCard>
        <MetricCard
          icon={PieChart}
          title="Participação"
          hint="Parte das ações da equipe no período feitas por esta pessoa. A IA e as automações não contam."
        >
          <span className="text-2xl font-bold tabular-nums">
            {summary.isLoading ? "…" : focus ? `${(focus.team_share_pct ?? 0).toLocaleString("pt-BR")}%` : humans.length ? "100%" : "—"}
          </span>
        </MetricCard>
      </div>

      {!userId && humans.length > 1 ? (
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {humans.map((u) => (
            <li key={u.user_id ?? "sem"}>
              <button
                type="button"
                onClick={() => u.user_id && setUserId(u.user_id)}
                className="ds-card flex w-full items-center gap-3 rounded-2xl border border-border bg-card p-3 text-left transition-colors hover:bg-accent/5"
              >
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent/[0.14] text-[11px] font-bold text-accent" aria-hidden>
                  {initials(u.user_name, u.user_email)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold">{u.user_name || u.user_email || "Pessoa da equipe"}</span>
                  <span className="block truncate text-[11px] text-muted-foreground">
                    {u.total_actions} ações · {u.active_days} {u.active_days === 1 ? "dia" : "dias"}
                  </span>
                </span>
                <span className="text-[13px] font-bold tabular-nums">{(u.team_share_pct ?? 0).toLocaleString("pt-BR")}%</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {/* Linha do tempo */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar na atividade"
          aria-label="Buscar na atividade"
          className="h-10 w-full rounded-xl border border-border bg-card pl-9 pr-3 text-center text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>

      {timeline.isLoading ? (
        <p className="py-6 text-center text-[13px] text-muted-foreground">Carregando a atividade…</p>
      ) : denied ? (
        <p className="py-6 text-center text-[13px] text-muted-foreground">Não foi possível carregar a atividade agora. Tente de novo em instantes.</p>
      ) : items.length === 0 ? (
        <EmptyState icon={Activity} title="Nenhuma Atividade no Período" description="Mude o período ou os filtros para ver outras ações." />
      ) : (
        <ul className="space-y-2">
          {items.map((it) => (
            <TimelineCard key={it.id} item={it} />
          ))}
        </ul>
      )}
      {timeline.hasNextPage ? (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => timeline.fetchNextPage()}
            disabled={timeline.isFetchingNextPage}
            className="h-10 rounded-xl border border-border bg-card px-5 text-[13px] font-semibold transition-colors hover:bg-accent/5 disabled:opacity-60"
          >
            {timeline.isFetchingNextPage ? "Carregando…" : "Carregar mais"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
