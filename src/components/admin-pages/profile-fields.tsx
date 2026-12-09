import { Info } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** Campos "sem caixa" do celular (direção E): rótulo pequeno em cima, valor em texto e só um fio embaixo. */
export const UHAIR = "border-foreground/[0.07]";
export const UROW = `flex h-[34px] min-w-0 items-center gap-2 border-b ${UHAIR} text-[14px] text-foreground tabular-nums focus-within:border-foreground/40`;
export const UINPUT_BARE =
  "h-full w-full min-w-0 flex-1 border-0 bg-transparent p-0 text-[14px] text-foreground outline-none placeholder:text-[var(--faint)]";
export const UINPUT = `${UINPUT_BARE} border-b ${UHAIR} focus:border-foreground/40`;

export function UField({
  label,
  required,
  optional,
  info,
  badge,
  children,
}: {
  label: string;
  required?: boolean;
  optional?: boolean;
  info?: string;
  badge?: React.ReactNode;
  children: React.ReactNode;
}) {
  // O RÓTULO ENVOLVE O CAMPO (fase 12, 09/12/2026): o primeiro input/select/textarea de `children` fica associado ao
  // texto do rótulo sem precisar de id. O botão de informação vem DEPOIS de `children` no DOM (posicionado no topo
  // por CSS) porque o <label> nomeia o primeiro controle rotulável que contém; se o botão viesse antes, ele seria o
  // controle rotulado e o input ficaria sem nome.
  return (
    <label className="relative block min-w-0 cursor-text">
      <span className={`flex min-h-4 items-center gap-1.5 ${info ? "pr-5" : ""}`}>
        <span className="text-[11.5px] font-semibold text-[var(--faint)]">
          {label}
          {optional ? <span className="font-medium"> (Opcional)</span> : null}
          {required ? <span className="text-destructive font-bold"> *</span> : null}
        </span>
        {badge}
      </span>
      {children}
      {info ? (
        <span className="absolute right-0 top-0 flex h-4 items-center">
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label="Mais informações"
                onClick={(e) => e.stopPropagation()}
                className="flex cursor-pointer text-[var(--faint)]"
              >
                <Info className="size-[13px]" strokeWidth={2} />
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-[260px] max-w-[calc(100vw-32px)] p-3 text-[12px] leading-[1.45] text-muted-foreground">
              {info}
            </PopoverContent>
          </Popover>
        </span>
      ) : null}
    </label>
  );
}
