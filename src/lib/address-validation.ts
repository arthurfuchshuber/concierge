/**
 * Address Validation (Google, pelo conector do Maps) — parte pura, sem rede.
 *
 * Uso (18/12/2026): `geocodeAddress` (a porta única das coordenadas de qualquer endereço do sistema) consulta
 * primeiro a validação: quando o Google confirma o endereço até o número/prédio, as coordenadas vêm dela (mais
 * precisas que a busca por texto); senão, o caminho de sempre (Places, depois OpenStreetMap) segue como antes.
 */
import type { AddressParts } from "@/lib/address-coords.server";

export const ADDRESS_VALIDATION_PATH = "/addressvalidation/v1:validateAddress";

const digits = (v: unknown) => String(v ?? "").replace(/\D/g, "");
const clean = (v: unknown) => String(v ?? "").trim();

/** Pedido: país fixo BR (o sistema é brasileiro; o endereço do imóvel pode estar fora, caso em que cai na busca por texto). */
export function addressValidationRequest(a: AddressParts): {
  path: string;
  method: "POST";
  body: string;
  headers: Record<string, string>;
} {
  const cep = digits(a.cep);
  const address: Record<string, unknown> = {
    regionCode: "BR",
    addressLines: [clean(a.address), clean(a.district)].filter(Boolean),
  };
  if (clean(a.city)) address["locality"] = clean(a.city);
  if (clean(a.state)) address["administrativeArea"] = clean(a.state);
  if (cep.length === 8) address["postalCode"] = `${cep.slice(0, 5)}-${cep.slice(5)}`;
  return {
    path: ADDRESS_VALIDATION_PATH,
    method: "POST",
    body: JSON.stringify({ address }),
    headers: { "Content-Type": "application/json" },
  };
}

const PRECISE = new Set(["PREMISE", "SUB_PREMISE", "PREMISE_PROXIMITY"]);

/** Coordenadas só quando o Google as colocou no número/prédio; qualquer outra precisão ⇒ `null` (cai na busca). */
export function parseValidatedCoords(json: unknown): { lat: number; lng: number } | null {
  const r = (json as { result?: Record<string, any> } | null)?.result;
  if (!r || typeof r !== "object") return null;
  const gran = r["verdict"]?.["geocodeGranularity"];
  if (typeof gran !== "string" || !PRECISE.has(gran)) return null;
  const loc = r["geocode"]?.["location"];
  const lat = loc?.latitude;
  const lng = loc?.longitude;
  if (typeof lat !== "number" || typeof lng !== "number") return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180)
    return null;
  if (lat === 0 && lng === 0) return null;
  return { lat, lng };
}
