/**
 * Visão de complexo (03/12/2026, caso Murilo): lê as unidades da MESMA conta do turno validado e agrupa pelo endereço
 * (`property-complex.ts`, puro). Só nome público, descrição curta, endereço e cidade (`COMPLEX_PROPERTY_COLUMNS`); o
 * endereço nunca sai daqui. Falha de leitura ⇒ `null` (a IA não presume nada).
 */
import type { ValidatedTurn } from "@/lib/guest-ai/types";
import { assertIssued } from "@/lib/guest-ai/trust";
import {
  buildPropertyComplex,
  type ComplexUnit,
  type PropertyComplex,
} from "@/lib/guest-ai/property-complex";
import { getGuestAiDb, type GuestAiDb } from "./client.server";
import { COMPLEX_PROPERTY_COLUMNS, cols } from "./projections";
import { publicPropertyTitle } from "./public-title";

type Row = {
  id: string;
  owner_id?: string | null;
  name?: string | null;
  short_description?: string | null;
  address?: string | null;
  city?: string | null;
  archived_at?: string | null;
};

/** Unidades ativas da conta (no máximo 400), com o nome público. `null` = leitura falhou. */
export async function loadAccountUnits(
  db: GuestAiDb,
  tenantId: string,
): Promise<ComplexUnit[] | null> {
  const { data, error } = await db
    .from("properties")
    .select(cols(COMPLEX_PROPERTY_COLUMNS))
    .eq("owner_id", tenantId)
    .is("archived_at", null)
    .limit(400);
  if (error || !Array.isArray(data)) return null;
  return (data as Row[])
    .filter((r) => r.owner_id === tenantId && !r.archived_at)
    .map((r) => ({
      id: r.id,
      name: publicPropertyTitle(r.name ?? null),
      shortDescription: r.short_description ?? null,
      address: r.address ?? null,
      city: r.city ?? null,
    }));
}

export async function fetchPropertyComplex(
  turn: ValidatedTurn,
  deps?: { db?: GuestAiDb },
): Promise<PropertyComplex | null> {
  assertIssued("turn", turn, "data_requires_validated_turn");
  try {
    const db = deps?.db ?? (await getGuestAiDb());
    const units = await loadAccountUnits(db, turn.tenantId);
    if (!units) return null;
    const self = units.find((u) => u.id === turn.propertyId);
    return self ? buildPropertyComplex(self, units) : null;
  } catch {
    return null;
  }
}
