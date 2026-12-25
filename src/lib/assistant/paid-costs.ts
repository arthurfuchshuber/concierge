// O QUE A OPERAÇÃO JÁ PAGOU (M7.2 · 7.2.6, etapa 1, 25/12/2026). Valor gravado em
// pendência concluída. Não é preço de mercado, orçamento nem cobrança, e o total pode juntar mais de um item ou
// mão de obra. Quem julga se um registro é comparável ao item perguntado é a IA, lendo título, detalhe e resolução; o
// código só entrega os fatos e faz a conta da faixa sobre os registros que ela escolher.
// (Comentários de linha de propósito: bloco longo em `src/lib/` entra na base do Assistente do Painel.)

export const PAID_READ_LIMIT = 300;
/** Cabe no teto do resultado de ferramenta mesmo com textos longos. */
export const PAID_LIST_MAX = 40;
const TEXT_MAX = 160;
/** Com menos que isso não há faixa: os valores aparecem um a um. */
export const RANGE_MIN_PRICES = 3;
/** Maior valor acima deste múltiplo do menor = os registros não descrevem a mesma coisa. */
export const RANGE_MAX_SPREAD = 3;

type Rpc = (
  fn: string,
  args: Record<string, unknown>,
) => PromiseLike<{ data: unknown; error: unknown }>;

/** `financial_view` na conta, com o cliente da pessoa. Erro não é "não": é `nao_confirmado`, e sem prova nada é mostrado. */
export async function financialAccess(
  who: { supabase: unknown; userId: string },
  accountOwnerId: string,
): Promise<"sim" | "nao" | "nao_confirmado"> {
  if (who.userId === accountOwnerId) return "sim";
  try {
    const { data, error } = await (who.supabase as { rpc: Rpc }).rpc("has_member_permission", {
      _user_id: who.userId,
      _owner_id: accountOwnerId,
      _permission: "financial_view",
    });
    if (error || typeof data !== "boolean") return "nao_confirmado";
    return data ? "sim" : "nao";
  } catch {
    return "nao_confirmado";
  }
}

export type PaidRow = {
  id: string;
  title: string | null;
  description: string | null;
  resolution_note: string | null;
  category: string | null;
  property_id: string | null;
  completed_at: string | null;
  amount_spent_cents: number | null;
};

const clip = (s: string | null) => {
  const t = (s ?? "").replace(/\s+/g, " ").trim();
  return t ? (t.length > TEXT_MAX ? `${t.slice(0, TEXT_MAX)}…` : t) : null;
};
const reais = (cents: number) => Math.round(cents) / 100;

export function paidItems(rows: readonly PaidRow[], names: ReadonlyMap<string, string>) {
  return rows
    .filter((r) => typeof r.amount_spent_cents === "number" && r.amount_spent_cents > 0)
    .map((r) => ({
      id: r.id,
      titulo: clip(r.title) ?? "(sem título)",
      detalhe: clip(r.description),
      resolucao: clip(r.resolution_note),
      categoria: r.category,
      imovel: r.property_id ? (names.get(r.property_id) ?? null) : null,
      pagoEm: r.completed_at
        ? new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(
            new Date(r.completed_at),
          )
        : null,
      valorPago: reais(r.amount_spent_cents!),
    }));
}

/** Menor e maior dos valores (em centavos), ou por que não há faixa. Vale para o já pago e para a internet. */
export function rangeOf(values: readonly number[]): {
  faixa: { menor: number; maior: number } | null;
  motivo: string | null;
} {
  if (values.length < RANGE_MIN_PRICES)
    return {
      faixa: null,
      motivo: `menos de ${RANGE_MIN_PRICES} valores: mostre cada um, sem faixa`,
    };
  const [min, max] = [Math.min(...values), Math.max(...values)];
  if (max > min * RANGE_MAX_SPREAD)
    return {
      faixa: null,
      motivo: "valores muito diferentes entre si: não descrevem uma faixa",
    };
  return { faixa: { menor: reais(min), maior: reais(max) }, motivo: null };
}

/** Faixa dos registros escolhidos. Nunca arredonda, estima nem completa: ou os números bastam, ou diz por que não. */
export function paidRange(rows: readonly PaidRow[], chosen: readonly string[]) {
  const ids = new Set(chosen);
  const cents = rows
    .filter(
      (r) => ids.has(r.id) && typeof r.amount_spent_cents === "number" && r.amount_spent_cents > 0,
    )
    .map((r) => r.amount_spent_cents!)
    .sort((a, b) => a - b);
  const base = { quantidade: cents.length, valores: cents.map(reais) };
  const naoEncontrados = ids.size - cents.length;
  const extra = naoEncontrados > 0 ? { naoEncontrados } : {};
  return { ...base, ...extra, ...rangeOf(cents) };
}
