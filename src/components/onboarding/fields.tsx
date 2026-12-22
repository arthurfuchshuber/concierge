import * as React from "react";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { InfoTip } from "@/components/ds/InfoTitle";

/**
 * Campos do passo a passo (board 3.x/4.x): 50 px, curva 14, ícone à esquerda e a orientação DENTRO do campo.
 * Regra do titular (13/12/2026, sistema inteiro): com o campo preenchido a orientação some e surge um "i" no canto
 * direito que, ao toque, mostra o nome do campo. Listas suspensas não têm o "i" (a 1ª opção já é o título).
 */
const BOX =
  "relative flex h-[50px] min-w-0 items-center gap-2.5 rounded-[14px] border bg-card px-3.5 text-[14px] transition-colors focus-within:border-foreground/40";

export function HintField({
  icon: Icon,
  hint,
  name,
  value,
  onChange,
  inputMode,
  autoComplete,
  maxLength,
  error = false,
  right,
  disabled,
  type = "text",
}: {
  icon?: React.ComponentType<{ className?: string }>;
  hint: string;
  /** Nome do campo mostrado no "i" depois de preenchido. */
  name: string;
  value: string;
  onChange: (v: string) => void;
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"];
  autoComplete?: string;
  maxLength?: number;
  error?: boolean;
  right?: React.ReactNode;
  disabled?: boolean;
  type?: string;
}) {
  return (
    <div className={cn(BOX, error ? "border-destructive" : "border-foreground/[0.12]")}>
      {Icon ? <Icon className="size-[17px] shrink-0 text-[var(--faint)]" aria-hidden /> : null}
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={hint}
        aria-label={name}
        inputMode={inputMode}
        autoComplete={autoComplete}
        maxLength={maxLength}
        disabled={disabled}
        className="h-full w-full min-w-0 bg-transparent font-medium outline-none placeholder:font-normal placeholder:text-muted-foreground/80"
      />
      {right}
      {value && !right ? (
        <InfoTip
          label={`Nome do campo: ${name}`}
          side="top"
          align="end"
          className="ml-0 size-[17px] text-foreground/[0.28]"
          iconClassName="size-[17px]"
          contentClassName="w-auto whitespace-nowrap px-3 py-[7px] text-[12.5px] font-semibold"
        >
          {name}
        </InfoTip>
      ) : null}
    </div>
  );
}

/** Campo travado (e-mail do login, dados do Airbnb): só o fundo suave, sem contorno e sem cadeado. */
export function LockedField({ icon: Icon, value, title, right }: { icon?: React.ComponentType<{ className?: string }>; value: string; title?: string; right?: React.ReactNode }) {
  return (
    <div title={title} className={cn(BOX, "border-transparent bg-foreground/[0.05]")}>
      {Icon ? <Icon className="size-[17px] shrink-0 text-[var(--faint)]" aria-hidden /> : null}
      <span className="min-w-0 flex-1 truncate text-[13px] font-normal text-muted-foreground">{value}</span>
      {right}
    </div>
  );
}

/** Lista suspensa no mesmo padrão dos campos (a 1ª opção é o título do campo). */
export function SelectField({
  icon: Icon,
  value,
  onChange,
  placeholder,
  options,
  name,
  className,
}: {
  icon?: React.ComponentType<{ className?: string }>;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  options: Array<{ value: string; label: string }>;
  name: string;
  className?: string;
}) {
  return (
    <div className={cn(BOX, "border-foreground/[0.12]", className)}>
      {Icon ? <Icon className="size-[17px] shrink-0 text-[var(--faint)]" aria-hidden /> : null}
      <select
        value={value}
        aria-label={name}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          "h-full w-full min-w-0 cursor-pointer appearance-none bg-transparent pr-6 font-medium outline-none",
          !value && "font-normal text-muted-foreground/80",
        )}
      >
        {placeholder ? (
          <option value="" disabled>
            {placeholder}
          </option>
        ) : null}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3.5 size-4 text-foreground/70" aria-hidden />
    </div>
  );
}

/** Mini chave liga/desliga (cartão "Sou Empresa"). */
export function MiniSwitch({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "relative inline-block h-[14px] w-6 shrink-0 rounded-full transition-colors",
        on ? "bg-success/40" : "bg-foreground/[0.08]",
      )}
    >
      <span
        className={cn(
          "absolute top-[2px] size-[10px] rounded-full transition-[left]",
          on ? "left-[12px] bg-success" : "left-[2px] bg-foreground/60",
        )}
      />
    </span>
  );
}

/** Linhas só de leitura (dados da Receita): rótulo discreto à esquerda, valor à direita. */
export function ReadonlyRows({ rows }: { rows: Array<[string, string]> }) {
  return (
    <div className="rounded-[12px] bg-foreground/[0.05] px-3.5 py-1">
      {rows.map(([label, value], i) => (
        <div
          key={label}
          className={cn("flex min-w-0 items-center justify-between gap-3 py-2.5", i > 0 && "border-t border-foreground/[0.08]")}
        >
          <span className="shrink-0 text-[11.5px] text-muted-foreground">{label}</span>
          <span className="min-w-0 truncate text-right text-[12.5px] text-muted-foreground">{value}</span>
        </div>
      ))}
    </div>
  );
}

/**
 * Lista suspensa de MÚLTIPLA escolha com busca no topo (regra do titular, 15 a 17/12/2026, sistema inteiro): o
 * título fica SÓ no campo (a lista aberta não o repete), sem "i"; cada opção tem uma caixinha de 16 px à DIREITA;
 * a lista mostra 5 linhas e rola, com a barra de rolagem do sistema.
 */
export function SearchMultiSelect({
  icon: Icon,
  name,
  selected,
  onChange,
  options,
  disabled,
  searchHint = "Buscar",
}: {
  icon?: React.ComponentType<{ className?: string }>;
  name: string;
  selected: string[];
  onChange: (v: string[]) => void;
  options: Array<{ value: string; label: string; hint?: React.ReactNode }>;
  disabled?: boolean;
  searchHint?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const [q, setQ] = React.useState("");
  const picked = options.filter((o) => selected.includes(o.value));
  const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const shown = options.filter((o) => norm(o.label).includes(norm(q.trim())));
  const summary = picked.length === 0 ? null : picked.length === 1 ? picked[0]!.label : `${picked[0]!.label} +${picked.length - 1}`;
  return (
    <PopoverPrimitive.Root
      open={open && !disabled}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setQ("");
      }}
    >
      <PopoverPrimitive.Trigger asChild>
        <button
          type="button"
          disabled={disabled}
          aria-label={name}
          className={cn(BOX, "w-full border-foreground/[0.12] text-left", disabled && "cursor-not-allowed opacity-55")}
        >
          {Icon ? <Icon className="size-[17px] shrink-0 text-[var(--faint)]" aria-hidden /> : null}
          <span className={cn("min-w-0 flex-1 truncate", summary ? "font-medium" : "font-normal text-muted-foreground/80")}>{summary ?? name}</span>
          <ChevronDown className="size-4 shrink-0 text-foreground/70" aria-hidden />
        </button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="start"
          sideOffset={6}
          collisionPadding={16}
          avoidCollisions
          className="z-[95] w-[var(--radix-popover-trigger-width)] overflow-hidden rounded-[14px] border border-foreground/[0.1] bg-card shadow-xl"
        >
          <div className="border-b border-foreground/[0.08] p-2">
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={searchHint}
              aria-label={searchHint}
              className="h-9 w-full rounded-[10px] bg-foreground/[0.05] px-3 text-[13px] outline-none placeholder:text-muted-foreground/80"
            />
          </div>
          <ul role="listbox" aria-multiselectable className="max-h-[200px] overflow-y-auto">
            {shown.length === 0 ? <li className="px-3.5 py-3 text-[12.5px] text-muted-foreground">Nada encontrado</li> : null}
            {shown.map((o) => {
              const on = selected.includes(o.value);
              return (
                <li key={o.value} role="option" aria-selected={on}>
                  <button
                    type="button"
                    onClick={() => onChange(on ? selected.filter((v) => v !== o.value) : [...selected, o.value])}
                    className="flex h-10 w-full min-w-0 items-center gap-2 px-3.5 text-left text-[13px] hover:bg-foreground/[0.04]"
                  >
                    <span className="min-w-0 flex-1 truncate">{o.label}</span>
                    {o.hint}
                    <span
                      aria-hidden
                      className={cn("grid size-4 shrink-0 place-items-center rounded-[4px] border", on ? "border-foreground bg-foreground text-background" : "border-foreground/30")}
                    >
                      {on ? <Check className="size-3" strokeWidth={3} /> : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}

/**
 * Lista suspensa de UMA escolha com busca no topo: título só no campo, 5 linhas visíveis e rolagem do sistema.
 * `modal` porque ela abre dentro de janelas: sem isso a roda do mouse não rola a lista.
 */
export function SearchSelect({
  icon: Icon,
  name,
  value,
  onChange,
  options,
  disabled,
  searchHint = "Buscar",
  emptyText = "Nada encontrado",
}: {
  icon?: React.ComponentType<{ className?: string }>;
  name: string;
  value: string;
  onChange: (v: string) => void;
  options: ReadonlyArray<{ value: string; label: string; hint?: string | null }>;
  disabled?: boolean;
  searchHint?: string;
  emptyText?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const [q, setQ] = React.useState("");
  const picked = options.find((o) => o.value === value);
  const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const shown = options.filter((o) => norm(`${o.label} ${o.hint ?? ""}`).includes(norm(q.trim())));
  return (
    <PopoverPrimitive.Root
      modal
      open={open && !disabled}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setQ("");
      }}
    >
      <PopoverPrimitive.Trigger asChild>
        <button
          type="button"
          disabled={disabled}
          aria-label={picked ? `${name}: ${picked.label}` : name}
          className={cn(BOX, "w-full border-foreground/[0.12] text-left", disabled && "cursor-not-allowed opacity-55")}
        >
          {Icon ? <Icon className="size-[17px] shrink-0 text-[var(--faint)]" aria-hidden /> : null}
          <span className={cn("min-w-0 flex-1 truncate", picked ? "font-medium" : "font-normal text-muted-foreground/80")}>{picked?.label ?? name}</span>
          <ChevronDown className="size-4 shrink-0 text-foreground/70" aria-hidden />
        </button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="start"
          sideOffset={6}
          collisionPadding={16}
          avoidCollisions
          className="z-[200] w-[var(--radix-popover-trigger-width)] overflow-hidden rounded-[14px] border border-foreground/[0.1] bg-card shadow-xl"
        >
          <div className="border-b border-foreground/[0.08] p-2">
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={searchHint}
              aria-label={searchHint}
              className="h-9 w-full rounded-[10px] bg-foreground/[0.05] px-3 text-[13px] outline-none placeholder:text-muted-foreground/80"
            />
          </div>
          <ul role="listbox" className="sg-elegant-scroll max-h-[200px] overflow-y-auto">
            {shown.length === 0 ? <li className="px-3.5 py-3 text-[12.5px] text-muted-foreground">{emptyText}</li> : null}
            {shown.map((o) => (
              <li key={o.value} role="option" aria-selected={o.value === value}>
                <button
                  type="button"
                  onClick={() => {
                    onChange(o.value);
                    setOpen(false);
                    setQ("");
                  }}
                  className="flex h-10 w-full min-w-0 items-center gap-2 px-3.5 text-left text-[13px] hover:bg-foreground/[0.04]"
                >
                  <span className="min-w-0 flex-1 truncate">{o.label}</span>
                  {o.hint ? <span className="max-w-[45%] shrink-0 truncate text-[11.5px] text-muted-foreground">{o.hint}</span> : null}
                  {o.value === value ? <Check className="size-3.5 shrink-0" aria-hidden /> : null}
                </button>
              </li>
            ))}
          </ul>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}

/** Texto longo no mesmo padrão: a dica some ao digitar e o nome do campo passa para o "i". */
export function HintArea({ name, hint, value, onChange, maxLength, counter }: { name: string; hint: string; value: string; onChange: (v: string) => void; maxLength: number; counter?: string }) {
  return (
    <div className="relative min-w-0 rounded-[14px] border border-foreground/[0.12] bg-card transition-colors focus-within:border-foreground/40">
      <textarea
        value={value}
        maxLength={maxLength}
        onChange={(e) => onChange(e.target.value)}
        placeholder={hint}
        aria-label={name}
        className="block h-24 w-full resize-none bg-transparent px-3.5 py-3 pr-10 text-[14px] font-medium leading-[1.4] outline-none placeholder:font-normal placeholder:text-muted-foreground/80"
      />
      {value ? (
        <InfoTip label={`Nome do campo: ${name}`} side="top" align="end" className="absolute right-3 top-3 ml-0 size-[17px] text-foreground/[0.28]" iconClassName="size-[17px]" contentClassName="w-auto whitespace-nowrap px-3 py-[7px] text-[12.5px] font-semibold">
          {name}
        </InfoTip>
      ) : null}
      {counter ? <p aria-live="polite" className="px-3.5 pb-2 text-right text-[11px] tabular-nums text-muted-foreground">{counter}</p> : null}
    </div>
  );
}
