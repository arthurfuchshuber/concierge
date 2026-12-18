import { useMemo } from "react";
import { usePropertyCoverSets } from "@/hooks/usePropertyCovers";

/**
 * Fotos por imóvel para uma LISTA de telas (H5.2 Onda 1b): um único pedido com ids únicos e ordenados; devolve, por id,
 * as URLs (principal + alternativas, vazias descartadas) na ordem de tentativa. A associação é sempre por id, nunca pela posição.
 */
export function useCoverUrlsById(propertyIds: readonly string[]): (id: string | null | undefined) => string[] {
  const key = Array.from(new Set(propertyIds.filter(Boolean))).sort().join(",");
  const sets = usePropertyCoverSets(useMemo(() => (key ? key.split(",") : []), [key]));
  return useMemo(
    () => (id) => (id ? (sets.get(id) ?? []).map((c) => c.url).filter((u) => u.trim().length > 0) : []),
    [sets],
  );
}
