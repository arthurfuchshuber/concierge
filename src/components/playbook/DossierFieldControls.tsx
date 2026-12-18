/**
 * CONTROLES DE EDIÇÃO DO DOSSIÊ (Fase 55, 18/12/2026).
 *
 *  - `NumberStepperField`: quantidade inteira (animais, noites, hóspedes, taxas) com [-] valor [+]. O valor do meio
 *    continua digitável; os botões param no piso e no teto do campo. Nunca uma caixa de texto solta.
 *  - `ChoiceField`: campo de lista fechada. Até 4 opções curtas viram botões de etiqueta em UMA linha com rolagem
 *    (`ds-segmented`, radiogroup); listas maiores ou rótulos longos viram lista suspensa COM BUSCA (regra do titular:
 *    todo dropdown do sistema tem campo de busca; 5 itens visíveis, barra de rolagem visível acima disso).
 */
import { useState } from "react";
import { Check, ChevronDown, Minus, Plus } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { cn } from "@/lib/utils";
import { choiceAsSegments, clampStep, type FieldOption } from "@/lib/dossier-field-controls";

const STEP_BTN =
  "flex size-10 shrink-0 items-center justify-center rounded-[9px] border border-input bg-card text-foreground transition-colors hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-40";

export function NumberStepperField({
  value,
  min = 0,
  max = 1000,
  onChange,
  ariaLabel,
}: {
  value: string;
  min?: number;
  max?: number;
  onChange: (v: string) => void;
  ariaLabel?: string;
}) {
  const num = value === "" ? null : Number(value);
  const label = ariaLabel || "Valor";
  return (
    <div className="flex min-w-0 items-center gap-2" role="group" aria-label={label}>
      <button
        type="button"
        aria-label={`Diminuir ${label}`}
        className={STEP_BTN}
        disabled={num !== null && num <= min}
        onClick={() => onChange(clampStep(value, -1, min, max))}
      >
        <Minus className="size-4" aria-hidden />
      </button>
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={num ?? undefined}
        role="spinbutton"
        placeholder={String(min)}
        value={value}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, "");
          onChange(digits === "" ? "" : String(Math.min(max, Number(digits))));
        }}
        onBlur={() => {
          if (value !== "" && Number(value) < min) onChange(String(min));
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp") {
            e.preventDefault();
            onChange(clampStep(value, 1, min, max));
          }
          if (e.key === "ArrowDown") {
            e.preventDefault();
            onChange(clampStep(value, -1, min, max));
          }
        }}
        className="h-10 w-full min-w-0 flex-1 rounded-[9px] border border-input bg-card px-2 text-center text-[15px] font-bold tabular-nums text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30"
      />
      <button
        type="button"
        aria-label={`Aumentar ${label}`}
        className={STEP_BTN}
        disabled={num !== null && num >= max}
        onClick={() => onChange(clampStep(value, 1, min, max))}
      >
        <Plus className="size-4" aria-hidden />
      </button>
    </div>
  );
}

export function ChoiceField({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: readonly FieldOption[];
  value: string;
  onChange: (v: string) => void;
  ariaLabel: string;
}) {
  if (choiceAsSegments(options)) {
    return (
      <div
        role="radiogroup"
        aria-label={ariaLabel}
        className="ds-segmented min-w-0 rounded-[9px] border border-input bg-muted/40 p-1"
      >
        {options.map((o) => {
          const on = value === o.value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(o.value)}
              className={cn(
                "h-8 flex-1 rounded-[7px] text-[13px] font-semibold transition-colors",
                on
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    );
  }
  return <SearchChoice options={options} value={value} onChange={onChange} ariaLabel={ariaLabel} />;
}

/** Lista suspensa com busca: o campo mostra a opção escolhida (ou "Escolha…"), uma linha com reticências. */
function SearchChoice({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: readonly FieldOption[];
  value: string;
  onChange: (v: string) => void;
  ariaLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-label={`${ariaLabel}: ${current?.label ?? "nenhuma opção escolhida"}`}
          className="flex h-10 w-full min-w-0 items-center justify-between gap-2 rounded-[9px] border border-input bg-card px-3 text-[13px] font-medium text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30"
        >
          <span
            className={cn(
              "min-w-0 flex-1 truncate text-center",
              !current && "text-muted-foreground",
            )}
          >
            {current ? current.label : "Escolha…"}
          </span>
          <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(340px,calc(100vw-32px))] p-0">
        <Command>
          <CommandInput placeholder="Buscar opção…" />
          <CommandList
            className={cn(
              "max-h-[188px] [scrollbar-width:thin]",
              options.length > 5 ? "overflow-y-scroll" : "overflow-y-auto",
            )}
          >
            <CommandEmpty>Nada encontrado.</CommandEmpty>
            <CommandGroup>
              {options.map((o) => (
                <CommandItem
                  key={o.value}
                  value={`${o.label} ${o.value}`}
                  onSelect={() => {
                    onChange(o.value);
                    setOpen(false);
                  }}
                >
                  <Check
                    className={cn(
                      "mr-2 size-4 shrink-0",
                      value === o.value ? "opacity-100" : "opacity-0",
                    )}
                    aria-hidden
                  />
                  <span className="min-w-0 truncate">{o.label}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
