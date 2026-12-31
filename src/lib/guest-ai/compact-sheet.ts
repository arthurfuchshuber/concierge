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
const TECHNICAL_KEY =
  /^images$|locked_attributes$|_locale$|(^|_)(sync|synchronization)_category$|quality_status$|^tier$|^channex_published$|pass_through_taxes|availability_model|eligible_cancellation/;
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

/** Só `off` desliga: a ficha volta a levar tudo, sem publicar código. */
export function compactSheetEnabled(env: Record<string, string | undefined>): boolean {
  return (env["GUEST_AI_COMPACT_SHEET"] ?? "").trim().toLowerCase() !== "off";
}
