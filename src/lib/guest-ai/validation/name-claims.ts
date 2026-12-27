/**
 * M7.5.60, etapa 2 (26/12/2026): a leitura por palavra acusou um nome próprio de ser acomodação. Na nova tentativa, que já
 * existe, a IA DECLARA o que cada nome é, e o código age sobre a declaração:
 *  - `other` (passeio, restaurante, prédio): a leitura se enganou e o nome fica;
 *  - `lodging`: é acomodação, e aí vale o fato. O nome acusado é justamente o que nenhuma fonte do turno traz, então segue
 *    recusado; o que tem identidade real nem chega a ser acusado, e oferta exige a disponibilidade de sempre.
 * Declaração ausente, malformada ou de nome que não está na resposta não libera nada. Puro.
 */
import { normalizeUnitName } from "./unit-mentions";

export const NAME_CLAIM_KINDS = ["lodging", "other"] as const;
export interface NameClaim {
  /** O nome como está na resposta. */
  name: string;
  is: (typeof NAME_CLAIM_KINDS)[number];
}

export const NAME_CLAIM_LIMITS = { maxClaims: 12, nameMaxChars: 80 } as const;

/** Só a forma. Um item inválido invalida a lista inteira (`null`). */
export function parseNameClaims(raw: unknown): NameClaim[] | null {
  if (!Array.isArray(raw) || raw.length > NAME_CLAIM_LIMITS.maxClaims) return null;
  const out: NameClaim[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    const { name, is, ...rest } = item as Record<string, unknown>;
    if (Object.keys(rest).length || typeof name !== "string" || !name.trim()) return null;
    if (name.trim().length > NAME_CLAIM_LIMITS.nameMaxChars || (is !== "lodging" && is !== "other"))
      return null;
    out.push({ name: name.trim(), is });
  }
  return out;
}

const within = (part: string, whole: string) => ` ${whole} `.includes(` ${part} `);

/**
 * A IA disse que o nome acusado é outra coisa? O recorte da leitura pode pegar uma palavra a mais ou a menos que o nome
 * declarado, então um conter o outro basta. Se algum nome que casa foi declarado acomodação, é acomodação.
 */
export function declaredOther(
  form: string,
  reply: string,
  claims: readonly NameClaim[] | null | undefined,
): boolean {
  const text = normalizeUnitName(reply);
  const own = (claims ?? []).filter((c) => {
    const n = normalizeUnitName(c.name);
    return !!n && within(n, text) && (within(n, form) || within(form, n));
  });
  return own.length > 0 && own.every((c) => c.is === "other");
}
