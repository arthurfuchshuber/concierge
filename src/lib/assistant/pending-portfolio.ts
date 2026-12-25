// PENDÊNCIAS DA CONTA INTEIRA (F9, L1, 25/12/2026). Parte pura: ordena, conta por imóvel e pagina o que a ferramenta leu.
// Antes, a lista parava em 40 sem continuação, sem nome de imóvel, e dizia que o total era 40.
// "Vencida" = ainda aberta e com prazo anterior a hoje (dia de Brasília); pendência sem prazo nunca é vencida.
// (Comentários de linha de propósito: bloco longo em `src/lib/` entra na base do Assistente do Painel.)

// Abaixo do teto de 1.000 linhas que o servidor do banco pode impor sozinho: assim a linha a mais sempre prova o corte.
export const PENDING_READ_LIMIT = 900;
export const PENDING_PAGE = 40;
export const PENDING_PROPERTIES_MAX = 30;
// Com as contagens, cabe no teto do resultado de ferramenta: se o corte ficasse para depois, `proximoInicio` pularia itens.
const PAGE_MAX_CHARS = 13_000;

// Página a partir de `start`, sem passar do número de itens nem do teto de caracteres; `next` é onde ela de fato parou.
export function listPage<T>(all: readonly T[], start: number, max = PENDING_PAGE) {
  const items: T[] = [];
  let chars = 0;
  for (const o of all.slice(start, start + max)) {
    chars += JSON.stringify(o).length + 1;
    if (items.length && chars > PAGE_MAX_CHARS) break;
    items.push(o);
  }
  const next = start + items.length;
  return { items, next: items.length && next < all.length ? next : null };
}

export type PendingRow = {
  id: string;
  title: string | null;
  category: string;
  priority: string;
  status: string;
  due_date: string | null;
  property_id: string | null;
  show_in_cleaning: boolean | null;
  created_at?: string | null;
};

const dueDay = (r: PendingRow) => (r.due_date ? String(r.due_date).slice(0, 10) : null);

export function isOverdue(r: PendingRow, today: string): boolean {
  const due = dueDay(r);
  return r.status === "pending" && due !== null && due < today;
}

// Vencidas primeiro, depois o prazo mais próximo, depois sem prazo; empate pela mais recente e pelo id (ordem estável).
export function sortPending(rows: readonly PendingRow[], today: string): PendingRow[] {
  const group = (r: PendingRow) => (isOverdue(r, today) ? 0 : dueDay(r) ? 1 : 2);
  return [...rows].sort(
    (a, b) =>
      group(a) - group(b) ||
      String(dueDay(a) ?? "").localeCompare(String(dueDay(b) ?? "")) ||
      String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")) ||
      a.id.localeCompare(b.id),
  );
}

export function pendingByProperty(
  rows: readonly PendingRow[],
  names: ReadonlyMap<string, string>,
  today: string,
) {
  const out = new Map<
    string,
    {
      propertyId: string;
      imovel: string | null;
      total: number;
      altaPrioridade: number;
      vencidas: number;
    }
  >();
  for (const r of rows) {
    if (!r.property_id) continue;
    const row = out.get(r.property_id) ?? {
      propertyId: r.property_id,
      imovel: names.get(r.property_id) ?? null,
      total: 0,
      altaPrioridade: 0,
      vencidas: 0,
    };
    row.total += 1;
    if (r.priority === "high") row.altaPrioridade += 1;
    if (isOverdue(r, today)) row.vencidas += 1;
    out.set(r.property_id, row);
  }
  return [...out.values()].sort(
    (a, b) => b.total - a.total || String(a.imovel).localeCompare(String(b.imovel)),
  );
}

export function pendingItem(r: PendingRow, names: ReadonlyMap<string, string>, today: string) {
  return {
    id: r.id,
    title: r.title,
    category: r.category,
    priority: r.priority,
    status: r.status,
    due_date: dueDay(r),
    property_id: r.property_id,
    imovel: (r.property_id && names.get(r.property_id)) || null,
    vencida: isOverdue(r, today),
    show_in_cleaning: r.show_in_cleaning,
  };
}
