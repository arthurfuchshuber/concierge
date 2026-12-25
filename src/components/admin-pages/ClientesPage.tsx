/**
 * CLIENTES (Admin SaaS, P2; pranchas 8.2 e 8.2a aprovadas pelo titular em 25/12/2026).
 *
 * Cinco números no topo (clicar filtra a lista) e uma linha por conta, com uma informação por coluna. Clicar na
 * linha abre a ficha. O mês do calendário vale para cancelamento e retenção; os sinais são sempre os de agora.
 * As regras ficam em `src/lib/saas-clients.ts`.
 */
import { useMemo, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowDown,
  ArrowUp,
  CalendarDays,
  Check,
  ChevronDown,
  ListFilter,
  MessageCircle,
  Search,
} from "lucide-react";
import { adminGetClientWhatsapp, adminListClients } from "@/lib/admin-subs.functions";
import {
  agoLabel,
  brDate,
  brDay,
  listingsLabel,
  matchesFilter,
  matchesSearch,
  monthOf,
  nextSort,
  sortClients,
  summarizeClients,
  WINDOW_DAYS,
  type ClientFilter,
  type ClientRow,
  type ClientStatus,
  type SortKey,
  type SortRule,
} from "@/lib/saas-clients";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

const GLASS =
  "rounded-[18px] border border-foreground/[0.08] bg-card bg-[linear-gradient(160deg,color-mix(in_oklab,var(--foreground)_8%,transparent),color-mix(in_oklab,var(--foreground)_2%,transparent)_55%)] shadow-[inset_0_1px_0_color-mix(in_oklab,var(--foreground)_10%,transparent)]";
const PILL =
  "inline-flex h-[34px] items-center gap-[7px] whitespace-nowrap rounded-[11px] border border-foreground/10 bg-foreground/[0.06] px-3 text-[12.5px] font-bold text-foreground transition-colors hover:bg-foreground/[0.1]";
const SQUARE = cn(PILL, "relative w-[34px] shrink-0 justify-center px-0");

/** Cor de cada situação, legível no tema escuro e no claro. */
const TONE: Record<ClientStatus, string> = {
  risco: "text-[#a8342b] dark:text-[#e8a09a]",
  ativacao: "text-[#24658c] dark:text-[#9cc9e6]",
  saudavel: "text-[#23703c] dark:text-[#8fd6a5]",
  cancelado: "text-muted-foreground",
};

const COLUMNS: Array<{ key: SortKey; label: string; hint?: string }> = [
  { key: "name", label: "Cliente" },
  { key: "city", label: "Cidade" },
  { key: "createdAt", label: "Cliente desde" },
  { key: "journey", label: "Jornada" },
  { key: "activeListings", label: "Anúncios ativos" },
  {
    key: "activePeople",
    label: "Pessoas ativas",
    hint: "Pessoas da conta com atividade nos últimos 30 dias",
  },
  {
    key: "lastUseDays",
    label: "Último uso",
    hint: "Última entrada ou ação de uma pessoa da conta",
  },
  {
    key: "aiResolved",
    label: "Resolvido pela IA",
    hint: "Conversas dos últimos 14 dias que a IA respondeu sem precisar da equipe",
  },
  { key: "status", label: "Situação" },
];

const initials = (name: string) =>
  name
    .split(/[\s@.]+/)
    .filter((p) => p && !/^(d[aeo]s?|e)$/i.test(p))
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();

function monthLabel(month: string): string {
  const s = new Date(`${month}-15T12:00:00Z`).toLocaleDateString("pt-BR", {
    month: "long",
    timeZone: "UTC",
  });
  return s.charAt(0).toUpperCase() + s.slice(1);
}
/** Mês atual e os 11 anteriores. */
function lastMonths(now: Date): string[] {
  const [y, m] = brDay(now).split("-").map(Number);
  return Array.from({ length: 12 }, (_, i) =>
    new Date(Date.UTC(y, m - 1 - i, 15)).toISOString().slice(0, 7),
  );
}

function statusLabel(r: ClientRow): string {
  if (r.status === "risco") return r.signals[0].label;
  return { ativacao: "Em ativação", saudavel: "Saudável", cancelado: "Cancelado" }[r.status];
}

function Avatar({ name, large }: { name: string; large?: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid shrink-0 place-items-center rounded-full bg-foreground/[0.14] font-extrabold text-foreground",
        large ? "size-11 text-[13px]" : "size-9 text-[11.5px]",
      )}
    >
      {initials(name)}
    </span>
  );
}

type Option<V extends string> = { value: V; label: string; count?: number };

/** Escolha única com busca, até 5 opções à vista. */
function Picker<V extends string>({
  label,
  value,
  options,
  onChange,
  align = "start",
  children,
}: {
  label: string;
  value: V;
  options: Array<Option<V>>;
  onChange: (v: V) => void;
  align?: "start" | "end";
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent align={align} className="w-[240px] p-0" aria-label={label}>
        <Command>
          <CommandInput placeholder="Buscar" aria-label={`Buscar em ${label}`} />
          <CommandList className="sg-elegant-scroll max-h-[188px]">
            <CommandEmpty>Nada encontrado</CommandEmpty>
            <CommandGroup>
              {options.map((o) => (
                <CommandItem
                  key={o.value}
                  value={`${o.label} ${o.value}`}
                  onSelect={() => {
                    onChange(o.value);
                    setOpen(false);
                  }}
                  className="h-9 data-[selected=true]:bg-foreground/[0.1] data-[selected=true]:text-foreground"
                >
                  <Check
                    className={cn(
                      "mr-2 size-4 shrink-0",
                      o.value === value ? "opacity-100" : "opacity-0",
                    )}
                    aria-hidden
                  />
                  <span className="truncate">{o.label}</span>
                  {o.count === undefined ? null : (
                    <span className="ml-auto pl-3 text-muted-foreground">{o.count}</span>
                  )}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

function NumberCard({
  title,
  value,
  note,
  tone,
  light,
  active,
  onClick,
}: {
  title: string;
  value: string | number;
  note: string;
  tone?: string;
  light?: boolean;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={`${title}: ${value}${note ? `, ${note}` : ""}`}
      className={cn(
        "flex h-[112px] min-w-0 flex-col justify-between px-4 py-4 text-left transition-shadow last:col-span-2 md:last:col-span-1 lg:px-5",
        light ? "rounded-[18px] bg-foreground text-background" : GLASS,
        !light && tone,
        active && "ring-2 ring-foreground/50 ring-offset-2 ring-offset-background",
      )}
      style={
        light
          ? undefined
          : ({
              backgroundImage:
                "radial-gradient(110% 120% at 0% 110%, color-mix(in oklab, currentColor 22%, transparent), transparent 62%)",
            } as CSSProperties)
      }
    >
      <span className="flex min-w-0 items-center gap-2 text-[12px] font-bold sm:text-[13px]">
        {light ? null : <i aria-hidden className="size-2 shrink-0 rounded-full bg-current" />}
        <span className={cn("truncate", light && "opacity-75")}>{title}</span>
      </span>
      <span className="flex min-w-0 items-baseline gap-2.5">
        <span
          className={cn(
            "font-display text-[29px] font-semibold leading-none tracking-[-0.03em]",
            !light && "text-foreground",
          )}
        >
          {value}
        </span>
        <span
          className={cn(
            "truncate text-[12.5px] font-semibold",
            light ? "opacity-75" : "text-muted-foreground",
          )}
        >
          {note}
        </span>
      </span>
    </button>
  );
}

function Situation({ row }: { row: ClientRow }) {
  const more = row.signals.slice(1);
  return (
    <span
      className={cn(
        "flex items-center gap-[7px] whitespace-nowrap text-[12.5px] font-bold",
        TONE[row.status],
      )}
    >
      <i aria-hidden className="size-[7px] shrink-0 rounded-full bg-current" />
      {statusLabel(row)}
      {more.length ? (
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              onClick={(e) => e.stopPropagation()}
              aria-label={`Mais ${more.length} ${more.length === 1 ? "sinal" : "sinais"} de ${row.name}`}
              className="h-5 rounded-[7px] border border-foreground/[0.16] px-2 text-[10.5px] font-extrabold text-muted-foreground hover:text-foreground"
            >
              +{more.length}
            </button>
          </PopoverTrigger>
          <PopoverContent
            align="end"
            className="w-auto max-w-[calc(100vw-32px)] space-y-2.5 p-3.5 ![scrollbar-gutter:auto]"
            onClick={(e) => e.stopPropagation()}
          >
            {more.map((s) => (
              <div key={s.key} className="flex items-center gap-6 text-[12.5px]">
                <span className={cn("font-bold", TONE.risco)}>{s.label}</span>
                <span className="ml-auto font-semibold text-foreground">{s.detail}</span>
              </div>
            ))}
          </PopoverContent>
        </Popover>
      ) : null}
    </span>
  );
}

const cell = "flex items-center whitespace-nowrap px-[5px]";

function Line({ row, onOpen }: { row: ClientRow; onOpen: () => void }) {
  const soft = cn(cell, "text-[12.5px] text-muted-foreground");
  const strong = cn(cell, "text-[13px] font-bold text-foreground");
  return (
    <div
      role="row"
      tabIndex={0}
      aria-label={`Abrir a ficha de ${row.name}`}
      onClick={onOpen}
      onKeyDown={(e: KeyboardEvent) => {
        if (e.target !== e.currentTarget) return;
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        onOpen();
      }}
      className="col-span-full grid cursor-pointer grid-cols-subgrid border-t border-foreground/[0.05] transition-colors hover:bg-foreground/[0.04] focus-visible:bg-foreground/[0.06] focus-visible:outline-none"
    >
      <span role="cell" className={cn(cell, "gap-3")}>
        <Avatar name={row.name} />
        <span className="text-[13px] font-bold text-foreground">{row.name}</span>
      </span>
      <span role="cell" className={soft}>
        {row.city ?? "—"}
      </span>
      <span role="cell" className={soft}>
        {brDate(row.createdAt)}
      </span>
      <span role="cell" className={soft}>
        {row.journey}
      </span>
      <span role="cell" className={strong}>
        {row.activeListings}
      </span>
      <span role="cell" className={strong}>
        {row.activePeople}
      </span>
      <span role="cell" className={soft}>
        {agoLabel(row.lastUseDays)}
      </span>
      <span role="cell" className={strong}>
        {row.aiResolved === null ? "—" : `${row.aiResolved}%`}
      </span>
      <span role="cell" className={cell}>
        <Situation row={row} />
      </span>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-2 rounded-[14px] border border-foreground/[0.08] bg-foreground/[0.05] px-4 py-3.5">
      <span className="text-[11px] font-bold text-muted-foreground">{label}</span>
      <span className="whitespace-nowrap font-display text-[20px] font-semibold leading-none text-foreground">
        {value}
      </span>
    </div>
  );
}

function ActivityChart({ daily, at }: { daily: number[]; at: string }) {
  const max = Math.max(1, ...daily);
  const total = daily.reduce((a, b) => a + b, 0);
  const dayAt = (i: number) =>
    brDate(new Date(Date.parse(at) - (daily.length - 1 - i) * 86_400_000).toISOString()).slice(
      0,
      5,
    );
  return (
    <div className="grid gap-2.5">
      <div className="flex items-center justify-between">
        <span className="text-[14px] font-bold">Atividade da equipe</span>
        <span className="text-[12.5px] font-semibold text-muted-foreground">
          Últimos {WINDOW_DAYS} dias
        </span>
      </div>
      <div
        role="img"
        aria-label={`${total} ${total === 1 ? "ação" : "ações"} da equipe nos últimos ${WINDOW_DAYS} dias`}
        className="flex h-[76px] items-end gap-[5px]"
      >
        {daily.map((n, i) => (
          <span
            key={i}
            title={`${dayAt(i)}: ${n} ${n === 1 ? "ação" : "ações"}`}
            className={cn(
              "min-w-0 flex-1 rounded-[3px]",
              n ? "bg-foreground/85" : "bg-[var(--faint)]",
            )}
            style={{ height: n ? `${Math.max(8, (n / max) * 100)}%` : 2 }}
          />
        ))}
      </div>
      <div className="flex justify-between text-[11.5px] font-semibold text-muted-foreground">
        <span>{dayAt(0)}</span>
        <span>{dayAt(daily.length - 1)}</span>
      </div>
    </div>
  );
}

function ClientFile({ row, at }: { row: ClientRow; at: string }) {
  const contactFn = useServerFn(adminGetClientWhatsapp);
  const contact = useQuery({
    queryKey: ["admin-clients", "whatsapp", row.id],
    queryFn: () => contactFn({ data: { userId: row.id } }),
    staleTime: 60_000,
  });
  return (
    <div className="grid gap-5 pb-1">
      <div className="flex flex-wrap items-center gap-3.5 max-sm:pr-8">
        <Avatar name={row.name} large />
        <div className="min-w-0 flex-1 max-sm:basis-[180px]">
          <DialogTitle className="truncate font-display text-[19px] font-semibold tracking-[-0.01em]">
            {row.name}
          </DialogTitle>
          {row.city ? (
            <p className="text-[12.5px] font-semibold text-muted-foreground">{row.city}</p>
          ) : null}
        </div>
        {contact.data?.number ? (
          <a
            href={`https://wa.me/${contact.data.number}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-[34px] items-center justify-center gap-[7px] rounded-[11px] bg-foreground px-3.5 max-sm:w-full text-[12.5px] font-bold text-background hover:bg-foreground/90"
          >
            <MessageCircle className="size-[15px]" aria-hidden /> Falar no WhatsApp
          </a>
        ) : null}
      </div>

      {row.signals.length ? (
        <ul className="grid gap-2" aria-label="Sinais da conta">
          {row.signals.map((s) => (
            <li
              key={s.key}
              className={cn(
                "flex min-h-12 items-center gap-2.5 rounded-xl border border-current/25 bg-current/[0.09] px-3.5 py-2 text-[13px] font-bold",
                TONE.risco,
              )}
            >
              <i aria-hidden className="size-2 shrink-0 rounded-full bg-current" />
              {s.label}
              <span className="ml-auto text-right text-[12.5px] font-semibold text-foreground/85">
                {s.detail}
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Fact label="Anúncios ativos" value={String(row.activeListings)} />
        <Fact label="Pessoas ativas" value={`${row.activePeople} de ${row.teamSize}`} />
        <Fact
          label="Resolvido pela IA"
          value={row.aiResolved === null ? "—" : `${row.aiResolved}%`}
        />
        <Fact
          label="Ativou em"
          value={
            row.activationDays === null
              ? "—"
              : `${row.activationDays} ${row.activationDays === 1 ? "dia" : "dias"}`
          }
        />
      </div>

      <ActivityChart daily={row.daily} at={at} />

      <div className="grid gap-3.5">
        <span className="text-[14px] font-bold">Jornada</span>
        <ol className="flex">
          {row.steps.map((s, i) => (
            <li
              key={s.key}
              className="relative grid flex-1 justify-items-center gap-[7px] text-center"
            >
              {i ? (
                <i
                  aria-hidden
                  className="absolute right-[calc(50%+15px)] top-2.5 h-px w-[calc(100%-30px)] bg-foreground/[0.28]"
                />
              ) : null}
              <span
                aria-hidden
                className={cn(
                  "grid size-[21px] place-items-center rounded-full",
                  s.done ? "bg-foreground text-background" : "border border-foreground/30",
                )}
              >
                {s.done ? <Check className="size-3" strokeWidth={2.8} /> : null}
              </span>
              <span
                className={cn(
                  "text-[10px] font-bold leading-tight sm:text-[12px]",
                  !s.done && "text-muted-foreground",
                )}
              >
                {s.label}
                <span className="sr-only">{s.done ? ", concluído" : ", pendente"}</span>
              </span>
              <span className="h-[15px] text-[10px] font-semibold text-muted-foreground sm:text-[11.5px]">
                {s.date ? brDate(s.date) : ""}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function FilterField({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (v: string) => void;
}) {
  return (
    <Picker
      label={label}
      value={value}
      onChange={onChange}
      options={[{ value: "", label: "Todas" }, ...options.map((o) => ({ value: o, label: o }))]}
    >
      <button
        type="button"
        aria-label={`${label}: ${value || "todas"}`}
        className={cn(PILL, "w-full justify-between")}
      >
        <span className={cn("truncate", !value && "text-muted-foreground")}>{value || label}</span>
        <ChevronDown className="size-3.5 shrink-0" aria-hidden />
      </button>
    </Picker>
  );
}

export function ClientesPage() {
  const listFn = useServerFn(adminListClients);
  const q = useQuery({ queryKey: ["admin-clients"], queryFn: () => listFn(), staleTime: 60_000 });
  const thisMonth = monthOf(new Date());
  const [month, setMonth] = useState(thisMonth);
  const [filter, setFilter] = useState<ClientFilter>("todos");
  const [search, setSearch] = useState("");
  const [city, setCity] = useState("");
  const [journey, setJourney] = useState("");
  const [sort, setSort] = useState<SortRule[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);

  const all = useMemo(() => q.data?.clients ?? [], [q.data]);
  const sum = useMemo(() => summarizeClients(all, month), [all, month]);
  const shown = useMemo(
    () =>
      sortClients(
        all.filter(
          (r) =>
            matchesFilter(r, filter, month) &&
            matchesSearch(r, search) &&
            (!city || r.city === city) &&
            (!journey || r.journey === journey),
        ),
        sort,
      ),
    [all, filter, month, search, city, journey, sort],
  );
  const uniq = (values: Array<string | null>) =>
    [...new Set(values.filter((v): v is string => !!v))].sort((a, b) =>
      a.localeCompare(b, "pt-BR"),
    );
  const open = all.find((r) => r.id === openId) ?? null;
  const when = month === thisMonth ? "no mês" : `em ${monthLabel(month).toLowerCase()}`;
  const count = (s: ClientStatus) => all.filter((r) => r.status === s).length;
  const options: Array<Option<ClientFilter>> = [
    { value: "todos", label: "Todos", count: all.length },
    { value: "risco", label: "Em risco", count: sum.risco.count },
    { value: "ativacao", label: "Em ativação", count: sum.ativacao.count },
    {
      value: "saudavel",
      label: sum.saudavel.count === 1 ? "Saudável" : "Saudáveis",
      count: sum.saudavel.count,
    },
    {
      value: "cancelado",
      label: count("cancelado") === 1 ? "Cancelado" : "Cancelados",
      count: count("cancelado"),
    },
    {
      value: "cancelado_mes",
      label: `${sum.canceled.count === 1 ? "Cancelado" : "Cancelados"} ${when}`,
      count: sum.canceled.count,
    },
    { value: "base_mes", label: `Retenção ${when}`, count: sum.retention.base },
  ];
  const current = options.find((o) => o.value === filter) ?? options[0];
  const toggle = (f: ClientFilter) => setFilter((v) => (v === f ? "todos" : f));
  const v = (n: number | string) => (q.data ? n : "—");
  const n = (s: string) => (q.data ? s : "");

  return (
    <div className="flex flex-col gap-3.5 p-3.5 lg:h-dvh lg:pl-0">
      <h1 className="sr-only">Clientes</h1>
      <div className="grid shrink-0 grid-cols-2 gap-3.5 md:grid-cols-3 xl:grid-cols-5">
        <NumberCard
          light
          title="Em risco"
          value={v(sum.risco.count)}
          note={n(listingsLabel(sum.risco.listings))}
          active={filter === "risco"}
          onClick={() => toggle("risco")}
        />
        <NumberCard
          title="Em ativação"
          value={v(sum.ativacao.count)}
          note={
            sum.ativacao.count
              ? `${sum.ativacao.count > 1 ? "até " : ""}${agoLabel(sum.ativacao.oldestDays)}`
              : ""
          }
          tone={TONE.ativacao}
          active={filter === "ativacao"}
          onClick={() => toggle("ativacao")}
        />
        <NumberCard
          title={sum.saudavel.count === 1 ? "Saudável" : "Saudáveis"}
          value={v(sum.saudavel.count)}
          note={n(listingsLabel(sum.saudavel.listings))}
          tone={TONE.saudavel}
          active={filter === "saudavel"}
          onClick={() => toggle("saudavel")}
        />
        <NumberCard
          title={`${sum.canceled.count === 1 ? "Cancelado" : "Cancelados"} ${when}`}
          value={v(sum.canceled.count)}
          note={n(listingsLabel(sum.canceled.listings))}
          tone={TONE.cancelado}
          active={filter === "cancelado_mes"}
          onClick={() => toggle("cancelado_mes")}
        />
        <NumberCard
          title={`Retenção ${when}`}
          value={sum.retention.percent === null ? "—" : `${sum.retention.percent}%`}
          note={
            q.data
              ? sum.retention.base
                ? `${sum.retention.kept} de ${sum.retention.base} ${sum.retention.base === 1 ? "cliente" : "clientes"}`
                : "Ninguém antes do mês"
              : ""
          }
          tone="text-foreground"
          active={filter === "base_mes"}
          onClick={() => toggle("base_mes")}
        />
      </div>

      <section
        aria-label="Lista de clientes"
        className={cn(
          GLASS,
          "flex min-h-[320px] min-w-0 flex-1 flex-col px-4 py-5 lg:min-h-0 lg:px-[22px]",
        )}
      >
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Picker label="Situação" value={filter} options={options} onChange={setFilter}>
            <button
              type="button"
              aria-label={`Situação: ${current.label}`}
              className={cn(PILL, "min-w-[190px] justify-between max-sm:w-full")}
            >
              <span>
                {current.label}{" "}
                <span className="ml-1 opacity-60">{q.data ? current.count : ""}</span>
              </span>
              <ChevronDown className="size-3.5" aria-hidden />
            </button>
          </Picker>
          <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
            <label className="flex h-[34px] w-full min-w-0 max-w-[300px] items-center gap-2 rounded-[11px] border border-foreground/10 bg-background/40 px-3">
              <Search className="size-[15px] shrink-0 text-muted-foreground" aria-hidden />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Buscar cliente"
                placeholder="Buscar cliente"
                className="min-w-0 flex-1 bg-transparent text-[12.5px] font-semibold text-foreground outline-none placeholder:text-muted-foreground"
              />
            </label>
            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label={city || journey ? "Filtros, com filtro aplicado" : "Filtros"}
                  title="Filtros"
                  className={SQUARE}
                >
                  <ListFilter className="size-[15px]" aria-hidden />
                  {city || journey ? (
                    <i
                      aria-hidden
                      className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-foreground"
                    />
                  ) : null}
                </button>
              </PopoverTrigger>
              <PopoverContent
                align="end"
                aria-label="Filtros"
                className="grid w-[260px] gap-2 p-3.5 ![scrollbar-gutter:auto]"
              >
                <FilterField
                  label="Cidade"
                  value={city}
                  options={uniq(all.map((r) => r.city))}
                  onChange={setCity}
                />
                <FilterField
                  label="Jornada"
                  value={journey}
                  options={uniq(all.map((r) => r.journey))}
                  onChange={setJourney}
                />
                {city || journey ? (
                  <button
                    type="button"
                    className={cn(PILL, "justify-center")}
                    onClick={() => {
                      setCity("");
                      setJourney("");
                    }}
                  >
                    Limpar filtros
                  </button>
                ) : null}
              </PopoverContent>
            </Popover>
            <Picker
              label="Mês"
              align="end"
              value={month}
              onChange={setMonth}
              options={lastMonths(new Date()).map((m) => ({
                value: m,
                label: `${monthLabel(m)} de ${m.slice(0, 4)}`,
              }))}
            >
              <button
                type="button"
                aria-label={`Mês: ${monthLabel(month)}`}
                title={`Mês: ${monthLabel(month)}`}
                className={SQUARE}
              >
                <CalendarDays className="size-[15px]" aria-hidden />
              </button>
            </Picker>
          </div>
        </div>

        {q.isError ? (
          <div
            role="alert"
            className="grid flex-1 place-content-center justify-items-center gap-3 text-center text-[13px] text-muted-foreground"
          >
            Não foi possível carregar os clientes.
            <button type="button" onClick={() => void q.refetch()} className={PILL}>
              Tentar de novo
            </button>
          </div>
        ) : !q.data ? (
          <div
            role="status"
            aria-label="Carregando clientes"
            className="grid flex-1 content-start gap-2 pt-7"
          >
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="h-14 animate-pulse rounded-xl bg-foreground/[0.05]" />
            ))}
          </div>
        ) : !shown.length ? (
          <p className="grid flex-1 place-content-center text-[13px] text-muted-foreground">
            Nenhum cliente encontrado
          </p>
        ) : (
          <div className="min-h-0 flex-1 overflow-auto">
            <div
              role="table"
              aria-label="Clientes"
              className="grid min-h-full min-w-max grid-cols-[repeat(9,max-content)] justify-between"
              style={{ gridTemplateRows: `30px repeat(${shown.length}, minmax(56px, 80px))` }}
            >
              <div role="row" className="col-span-full grid grid-cols-subgrid">
                {COLUMNS.map((c) => {
                  const at = sort.findIndex((s) => s.key === c.key);
                  const rule = sort[at];
                  return (
                    <span
                      key={c.key}
                      role="columnheader"
                      aria-sort={rule ? (rule.desc ? "descending" : "ascending") : "none"}
                      className={cell}
                    >
                      <button
                        type="button"
                        title={c.hint}
                        onClick={() => setSort((s) => nextSort(s, c.key))}
                        className={cn(
                          "inline-flex items-center gap-1 text-[11px] font-bold",
                          rule ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {c.label}
                        {rule ? (
                          rule.desc ? (
                            <ArrowDown className="size-3" aria-hidden />
                          ) : (
                            <ArrowUp className="size-3" aria-hidden />
                          )
                        ) : null}
                        {rule && sort.length > 1 ? (
                          <span className="text-[10px]">{at + 1}</span>
                        ) : null}
                      </button>
                    </span>
                  );
                })}
              </div>
              {shown.map((r) => (
                <Line key={r.id} row={r} onOpen={() => setOpenId(r.id)} />
              ))}
            </div>
          </div>
        )}
      </section>

      <Dialog open={!!open} onOpenChange={(o) => !o && setOpenId(null)}>
        <DialogContent aria-describedby={undefined} className="max-w-[660px]">
          {open && q.data ? <ClientFile row={open} at={q.data.at} /> : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
