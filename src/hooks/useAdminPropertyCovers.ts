// H5.2 Onda 3A: capas dos imóveis no PAINEL do administrador do SaaS. Mesma máquina (memória, renovação, isolamento)
// dos hooks da equipe, mas pede ao servidor com a audiência admin_panel. Só telas de admin devem usar.
import { useMemo } from "react";
import { useServerFn } from "@tanstack/react-start";
import { getAdminPropertyCovers } from "@/lib/admin-property-covers.functions";
import { usableCoverSet, type CoverImage } from "@/lib/images/cover-renewal";
import { useCoverRowsFrom } from "@/hooks/usePropertyCovers";

export function useAdminPropertyCoverSets(propertyIds: readonly string[]): Map<string, CoverImage[]> {
  const rows = useCoverRowsFrom(propertyIds, useServerFn(getAdminPropertyCovers) as never, "admin_panel");
  return useMemo(() => {
    const now = Date.now();
    return new Map(rows.map((r) => [r.propertyId, usableCoverSet(r, now)]));
  }, [rows]);
}
