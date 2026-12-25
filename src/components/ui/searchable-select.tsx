import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

/** O Radix não aceita opção com valor vazio: por dentro ela usa esta marca, e quem usa o campo continua recebendo "". */
const EMPTY = "__vazio__";

/**
 * Lista suspensa de escolha única no lugar do `<select>` nativo (regra do titular, 15/12: todo dropdown tem busca).
 * Sem caixa própria: o visual vem do `className` de quem usa. O título aparece só no campo (`placeholder`), nunca
 * como opção da lista. `overlay` cobre o conteúdo do pai (o campo é o próprio rótulo por baixo).
 */
export function SearchableSelect<V extends string | number>({
  value,
  onChange,
  options,
  placeholder,
  className,
  overlay = false,
  disabled,
  "aria-label": ariaLabel,
}: {
  value: V;
  onChange: (v: V) => void;
  options: ReadonlyArray<{ value: V; label: string }>;
  placeholder?: string;
  className?: string;
  overlay?: boolean;
  disabled?: boolean;
  "aria-label": string;
}) {
  const key = (v: V) => (v === "" ? EMPTY : String(v));
  // Sem escolha e com título: mostra o título no campo, mesmo que a lista tenha a opção de limpar.
  const chosen = options.some((o) => o.value === value) && !(value === "" && placeholder);
  return (
    <Select
      value={chosen ? key(value) : ""}
      disabled={disabled}
      onValueChange={(k) => {
        const hit = options.find((o) => key(o.value) === k);
        if (hit) onChange(hit.value);
      }}
    >
      <SelectTrigger
        aria-label={ariaLabel}
        className={cn(
          "min-w-0 rounded-none border-0 bg-transparent p-0 text-left shadow-none focus:ring-0 focus:ring-offset-0 [&>span]:min-w-0 [&>span]:flex-1 [&>span]:truncate",
          overlay && "absolute inset-0 size-full opacity-0",
          className,
        )}
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={key(o.value)} value={key(o.value)}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
