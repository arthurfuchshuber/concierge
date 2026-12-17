/**
 * H5.2 Onda 1 — PR 1D: ids de imóvel para pedir as capas do calendário de ocupação.
 *
 * Só os imóveis EXIBIDOS, sem repetição, na ordem da tela. A linha do anúncio gêmeo
 * (`<imóvel>__twin__<anúncio>`) não é um imóvel: usa a capa do imóvel base, então entra pelo id base.
 */
export const TWIN_ID_SEPARATOR = "__twin__";

/** Id do imóvel base de uma linha do calendário (a linha de anúncio gêmeo aponta para o imóvel principal). */
export function baseCoverId(rowId: string): string {
  return rowId.split(TWIN_ID_SEPARATOR)[0] ?? rowId;
}

export function coverIdsOf(rows: ReadonlyArray<{ id: string }>): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const r of rows) {
    const id = baseCoverId(r.id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}
