/**
 * VISÃO DE COMPLEXO (03/12/2026, caso Murilo · "Apartamento em Foz do Iguaçu!", Rua Ataláia 312). O hóspede perguntou se
 * a piscina era compartilhada e a IA disse que não tinha a confirmação: o contexto escondia que no mesmo endereço a
 * conta tem outras 3 unidades, uma delas "Studio n° 3 com Piscina Compartilhada".
 *
 * Puro e determinístico: agrupa imóveis da MESMA conta pelo endereço (rua + número + cidade) e diz a natureza das
 * áreas externas de lazer do local. O endereço só serve para agrupar; nunca vai ao modelo.
 *  - `compartilhada`: alguma unidade do local declara no nome/descrição área compartilhada, uso comum, condomínio;
 *  - `privativa_declarada`: a própria unidade declara piscina/área privativa (exclusiva);
 *  - `multiplas_unidades`: há outras unidades no local e ninguém declara nada (o roteiro trata como uso comum, salvo
 *    declaração em contrário no anúncio).
 * Interior da acomodação: sempre privativo da reserva.
 */
const foldText = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export interface ComplexUnit {
  id: string;
  name: string | null;
  shortDescription?: string | null;
  address: string | null;
  city: string | null;
}

export type OutdoorAreas = "compartilhada" | "privativa_declarada" | "multiplas_unidades";

export interface PropertyComplex {
  /** Unidades no mesmo endereço, contando esta. */
  units: number;
  /** Nomes públicos das OUTRAS unidades do local (até 8). */
  otherNames: string[];
  outdoorAreas: OutdoorAreas;
  /** Unidade do local que declara o uso compartilhado (para a IA citar como fonte, sem expor endereço). */
  sharedSource: string | null;
}

/** Chave do endereço: rua + número + cidade, sem acento, sem caixa, sem complemento (Studio n° 4, CEP, bloco). */
export function addressKey(
  address: string | null | undefined,
  city: string | null | undefined,
): string | null {
  const a = foldText(String(address ?? ""))
    .replace(/[^a-z0-9,\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const c = foldText(String(city ?? ""))
    .replace(/\s+/g, " ")
    .trim();
  if (!a || !c) return null;
  const parts = a
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  const street = parts[0] ?? "";
  // número: o primeiro trecho só de dígitos depois da rua (ou no fim do nome da rua: "Rua X 312")
  let number = parts.slice(1).find((p) => /^\d{1,6}[a-z]?$/.test(p)) ?? null;
  let streetName = street;
  if (!number) {
    const m = /^(.*\D)\s(\d{1,6}[a-z]?)$/.exec(street);
    if (m) {
      streetName = m[1]!.trim();
      number = m[2]!;
    }
  }
  if (!streetName || !number) return null;
  return `${streetName}|${number}|${c}`;
}

const SHARED =
  /\b(compartilhad[ao]s?|uso comum|areas? comu(m|ns)|condominio|area de lazer comum)\b/;
const PRIVATE_POOL =
  /\b(piscina|area|jacuzzi|hidro(massagem)?|churrasqueira)\b[^.]{0,30}\b(privativ[ao]s?|exclusiv[ao]s?|so (sua|de voces|para voces))\b|\b(privativ[ao]s?|exclusiv[ao]s?)\b[^.]{0,12}\b(piscina|jacuzzi)\b/;

const textOf = (u: ComplexUnit) => foldText(`${u.name ?? ""} ${u.shortDescription ?? ""}`);

/** `null` = sem outras unidades da conta no mesmo endereço (ou endereço não agrupável). */
export function buildPropertyComplex(
  self: ComplexUnit,
  units: readonly ComplexUnit[],
): PropertyComplex | null {
  const key = addressKey(self.address, self.city);
  if (!key) return null;
  const others = units.filter((u) => u.id !== self.id && addressKey(u.address, u.city) === key);
  if (others.length === 0) return null;
  const all = [self, ...others];
  const sharedUnit = all.find((u) => SHARED.test(textOf(u))) ?? null;
  const outdoorAreas: OutdoorAreas = PRIVATE_POOL.test(textOf(self))
    ? "privativa_declarada"
    : sharedUnit
      ? "compartilhada"
      : "multiplas_unidades";
  const otherNames = others
    .map((u) => (u.name ?? "").replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .slice(0, 8);
  return {
    units: all.length,
    otherNames,
    outdoorAreas,
    sharedSource: sharedUnit?.name?.trim() || null,
  };
}

/** Valor do fato `ctx:complexo` para o modelo (sem endereço). */
export function complexFactValue(c: PropertyComplex): Record<string, unknown> {
  return {
    unidades_no_local: c.units,
    outras_unidades: c.otherNames,
    natureza_areas_externas: c.outdoorAreas,
    ...(c.sharedSource ? { declarado_por: c.sharedSource } : {}),
    acomodacao_interna: "privativa_da_reserva",
  };
}
