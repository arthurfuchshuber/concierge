/**
 * Ficha sem ruído técnico (E1 da otimização, 31/12/2026). Puro.
 *
 * Medido em produção: cerca de um quarto dos fatos do anúncio era endereço de foto, identificador interno e estado de
 * sincronização da integração. Nada disso responde pergunta de hóspede. Sai SÓ o que é técnico, pela chave do campo;
 * nenhum valor do imóvel, regra, horário ou preço sai.
 */
type Entry = { id: string; value: string };

/** O mesmo fato chega pelo anúncio ou já dentro do Dossiê aprovado. */
const DYNAMIC = /^(?:listing:fact:|f:)extra_/;
// Conteúdo de cada um conferido em produção: endereços de foto sem legenda (as legendas são outro fato), espelho e
// padrão da coleta de impostos (a coleta em vigor fica), estado de sincronização e nota interna da integração, e as
// políticas apenas disponíveis para escolha (a configurada e a categoria ficam).
const TECHNICAL_KEY =
  /^images$|(^|_)(sync|synchronization)_category$|quality_status$|^tier$|^channex_published$|availability_model|eligible_cancellation|(default|allowed)_pass_through_taxes|^channex_pricing_setting_pass_through_taxes/;
const ID_KEY = /(^|_)ids?$/;
const ONLY_NUMBERS = /^[\d\s,;_-]+$/;
const INNER_ID = /\b(?:listing_)?id: [\w-]+(?:, |(?=;|$))/g;

export function compactEntries<T extends Entry>(entries: readonly T[]): T[] {
  return entries.flatMap((e) => {
    const prefix = DYNAMIC.exec(e.id)?.[0];
    if (!prefix) return [e];
    const key = e.id.slice(prefix.length);
    if (TECHNICAL_KEY.test(key) || (ID_KEY.test(key) && ONLY_NUMBERS.test(e.value))) return [];
    // cômodos: o tipo e se é privativo ficam; os números internos saem
    return [key === "rooms" ? { ...e, value: e.value.replace(INNER_ID, "") } : e];
  });
}

/** Só `on` liga; apagar a chave volta a ficha inteira, sem publicar código. */
export function compactSheetEnabled(env: Record<string, string | undefined>): boolean {
  return (env["GUEST_AI_COMPACT_SHEET"] ?? "").trim().toLowerCase() === "on";
}
