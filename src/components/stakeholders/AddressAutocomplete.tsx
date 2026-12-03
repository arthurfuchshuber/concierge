import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Loader2 } from "lucide-react";
import { UField, UINPUT_BARE, UROW } from "@/components/admin-pages/profile-fields";
import { searchBrAddress, type AddressSuggestion } from "@/lib/address-lookup.functions";
import { useManualOverlayLayer } from "@/lib/global-overlay-store";

/** Campo de logradouro com sugestões enquanto a pessoa digita (campo "sem caixa", mockups de 01/12/2026). */
export function AddressAutocomplete({
  value,
  label,
  required,
  error,
  cityHint,
  onChange,
  onPick,
}: {
  value: string;
  label: string;
  required?: boolean;
  error?: string;
  cityHint?: string;
  onChange: (v: string) => void;
  onPick: (s: AddressSuggestion) => void;
}) {
  const searchFn = useServerFn(searchBrAddress);
  const [items, setItems] = useState<AddressSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const boxRef = useManualOverlayLayer<HTMLDivElement>(open, () => setOpen(false));
  const typed = useRef(false);

  useEffect(() => {
    if (!typed.current || value.trim().length < 4) {
      setItems([]);
      return;
    }
    const q = [value.trim(), cityHint?.trim()].filter(Boolean).join(", ");
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await searchFn({ data: { q } });
        setItems(res);
        setOpen(res.length > 0);
      } finally {
        setLoading(false);
      }
    }, 450);
    return () => clearTimeout(t);
  }, [value, cityHint]);

  return (
    <div className="min-w-0" ref={boxRef}>
      <UField label={label} required={required}>
        <div className="relative">
          <div className={UROW}>
            <input
              maxLength={300}
              placeholder="Rua, avenida, número..."
              value={value}
              autoComplete="off"
              aria-label={label}
              onFocus={() => items.length > 0 && setOpen(true)}
              onChange={(e) => {
                typed.current = true;
                onChange(e.target.value);
              }}
              className={UINPUT_BARE}
            />
            {loading && <Loader2 className="size-3.5 shrink-0 animate-spin text-muted-foreground" />}
          </div>
        {open && items.length > 0 && (
          <ul className="absolute z-50 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border border-border bg-popover shadow-lg">
            {items.map((s, i) => (
              <li key={`${s.label}-${i}`}>
                <button
                  type="button"
                  onClick={() => {
                    typed.current = false;
                    onPick(s);
                    setOpen(false);
                  }}
                  className="block w-full px-3 py-2 text-left text-[13px] leading-snug hover:bg-secondary"
                >
                  {s.label}
                </button>
              </li>
            ))}
          </ul>
        )}
        </div>
      </UField>
      {error && <p className="mt-1 text-[11.5px] text-destructive">{error}</p>}
    </div>
  );
}
