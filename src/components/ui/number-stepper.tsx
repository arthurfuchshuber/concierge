import { useEffect, useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { InfoTip } from "@/components/ds/InfoTitle";

const STEP_BTN =
  "grid size-9 shrink-0 place-items-center rounded-[9px] text-foreground transition-colors hover:bg-foreground/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-40";

/** Soma o passo sem sair dos limites e sem sobra de ponto flutuante. */
export function stepNumber(value: number | null, delta: number, min: number, max: number, decimals: number): number {
  const scale = 10 ** decimals;
  const next = value === null ? (delta > 0 ? Math.max(min, delta) : min) : (Math.round(value * scale) + Math.round(delta * scale)) / scale;
  return Math.min(max, Math.max(min, next));
}

export function parseStepperText(raw: string, decimals: number): number | null {
  const clean = raw.trim();
  if (!clean) return null;
  const n = Number(clean.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? Math.round(n * 10 ** decimals) / 10 ** decimals : null;
}

/**
 * Número com − e + (dinheiro, porcentagem, dias), no padrão dos campos do sistema: o nome fica dentro do campo vazio e
 * vai para o "i" quando há valor. O meio continua digitável; o texto só é arrumado ao sair do campo, para o cursor não pular.
 */
export function NumberStepper({
  name,
  value,
  onChange,
  min = 0,
  max,
  step = 1,
  decimals = 0,
  prefix,
  suffix,
  disabled,
}: {
  name: string;
  value: number | null;
  onChange: (v: number | null) => void;
  min?: number;
  max: number;
  step?: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  disabled?: boolean;
}) {
  const show = (v: number | null) => (v === null ? "" : v.toLocaleString("pt-BR", { minimumFractionDigits: decimals, maximumFractionDigits: decimals }));
  const [text, setText] = useState(() => show(value));
  const emitted = useRef(value);
  useEffect(() => {
    if (value === emitted.current) return;
    emitted.current = value;
    setText(show(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  const emit = (v: number | null) => {
    emitted.current = v;
    onChange(v);
  };
  const move = (delta: number) => {
    const next = stepNumber(value, delta, min, max, decimals);
    setText(show(next));
    emit(next);
  };
  return (
    <div role="group" aria-label={name} className="relative flex h-[50px] min-w-0 items-center gap-1 rounded-[14px] border border-foreground/[0.12] bg-card px-1.5 text-[14px] transition-colors focus-within:border-foreground/40">
      <button type="button" aria-label={`Diminuir ${name}`} className={STEP_BTN} disabled={disabled || value === null || value <= min} onClick={() => move(-step)}>
        <Minus className="size-4" aria-hidden />
      </button>
      <div className="flex min-w-0 flex-1 items-center justify-center gap-1">
        {prefix && text ? <span className="shrink-0 text-muted-foreground">{prefix}</span> : null}
        <input
          type="text"
          role="spinbutton"
          inputMode={decimals ? "decimal" : "numeric"}
          autoComplete="off"
          aria-label={name}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={value ?? undefined}
          placeholder={name}
          disabled={disabled}
          value={text}
          onChange={(e) => {
            const raw = e.target.value.replace(decimals ? /[^\d.,]/g : /\D/g, "");
            setText(raw);
            emit(parseStepperText(raw, decimals));
          }}
          onBlur={() => {
            const next = value === null ? null : Math.min(max, Math.max(min, value));
            setText(show(next));
            if (next !== value) emit(next);
          }}
          onKeyDown={(e) => {
            if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
            e.preventDefault();
            move(e.key === "ArrowUp" ? step : -step);
          }}
          style={text ? { width: `${text.length + 1}ch` } : undefined}
          className={`${text ? "" : "w-full"} min-w-0 bg-transparent text-center font-medium tabular-nums outline-none placeholder:font-normal placeholder:text-muted-foreground/80`}
        />
        {suffix && text ? <span className="shrink-0 text-muted-foreground">{suffix}</span> : null}
        {text ? (
          <InfoTip label={`Nome do campo: ${name}`} side="top" align="end" className="ml-1 size-[17px] text-foreground/[0.28]" iconClassName="size-[17px]" contentClassName="w-auto whitespace-nowrap px-3 py-[7px] text-[12.5px] font-semibold">
            {name}
          </InfoTip>
        ) : null}
      </div>
      <button type="button" aria-label={`Aumentar ${name}`} className={STEP_BTN} disabled={disabled || (value !== null && value >= max)} onClick={() => move(step)}>
        <Plus className="size-4" aria-hidden />
      </button>
    </div>
  );
}
