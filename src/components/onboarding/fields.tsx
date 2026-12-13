import * as React from "react";
import { ChevronDown } from "lucide-react";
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
