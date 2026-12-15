/** Shared, client-safe activation feedback. Counts only the exact required dates. */
export type PricingProgress = { priced: number; required: number; firstMissing: string | null };

export function activationNotice(result: { reason?: string; progress?: PricingProgress }): string {
  if (result.reason === "alignment_pending") return "O anúncio foi vinculado, mas a atualização do Preço Básico ainda não foi confirmada. A ativação continua pendente e será tentada novamente.";
  if (result.reason === "twin_no_rates") return "Um anúncio gêmeo ainda não tem a diária de hoje protegida. A ativação permanece pendente.";
  if (result.progress) {
    const { priced, required, firstMissing } = result.progress;
    const date = firstMissing ? firstMissing.split("-").reverse().join("/") : null;
    return `${priced} de ${required} dias com diárias recebidas.${date ? ` Falta a diária de ${date}.` : " Conferindo o restante do calendário."} Aguarde a sincronização da ferramenta de preços e tente novamente.`;
  }
  return "Ainda não foi possível confirmar todas as diárias. Aguarde a sincronização da ferramenta de preços e tente novamente.";
}