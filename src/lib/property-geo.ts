/**
 * REGRAS PURAS DO GEOCODING DE ENDEREÇO (03/12/2026). Compartilhadas pelo enriquecimento ativo
 * (`property-geo.server.ts`: ingestão do anúncio, cadastro do imóvel, abertura do Dossiê). Blindagem do PR #269:
 * consulta só com rua + número; candidato só vale na mesma via, mesmo CEP, mesma cidade e até ~800 m.
 */
import { parseStreet, sameStreet } from "@/lib/address-street";

/**
 * Consulta ao Google Places (03/12/2026, caso "Apartamento em Foz do Iguaçu!"): SÓ logradouro e número + cidade,
 * estado e país. Complemento interno (Studio, Apto, Bloco, Casa, Garagem…) e CEP ficam de fora: "Rua Ataláia, 312,
 * Studio, CEP 85855-715" levou o Google à Rua Jorge Sanwais, no Maracanã. Sem rua com número comprovado ⇒ `""`
 * (não consulta).
 */
export function geoQuery(property: Record<string, unknown>): string {
  const parts = parseStreet(typeof property.address === "string" ? property.address : null);
  if (!parts) return "";
  return [`${parts.street}, ${parts.number}`, property.city, property.state, property.country]
    .map((v) => (typeof v === "string" ? v.trim() : ""))
    .filter(Boolean)
    .join(", ");
}

const plain = (t: unknown) =>
  String(t ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

/** Distância máxima entre as coordenadas do cadastro e as do candidato (~800 m). */
export const GEO_MAX_DELTA = 0.008;

/**
 * Candidato do Google só vale se: (1) a via devolvida contém o NOME da via pesquisada (Ataláia ≠ Jorge Sanwais);
 * (2) é da MESMA cidade do imóvel (com cidade cadastrada); (3) com coordenadas nas duas pontas, está a no máximo
 * ~800 m; (4) com CEP no próprio cadastro, o CEP do candidato é o mesmo. Sem rua com número no cadastro, nada vale.
 */
export function geoCandidateMatches(property: Record<string, unknown>) {
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() && Number.isFinite(Number(v)) ? Number(v) : null);
  const lat = num(property.lat);
  const lng = num(property.lng);
  const city = plain(property.city);
  const parts = parseStreet(typeof property.address === "string" ? property.address : null);
  const digits = (v: unknown) => String(v ?? "").replace(/\D/g, "");
  return (c: { city?: string | null; address?: string | null; label?: string | null; cep?: string | null; lat: number | null; lng: number | null }) => {
    if (!parts) return false;
    if (!sameStreet(parts.street, c.address) && !sameStreet(parts.street, (c.label ?? "").split(",")[0])) return false;
    if (parts.cep && c.cep && digits(c.cep) !== digits(parts.cep)) return false;
    const haveCoords = lat !== null && lng !== null && c.lat !== null && c.lng !== null;
    const coordsOk =
      haveCoords && Math.abs((c.lat as number) - (lat as number)) < GEO_MAX_DELTA && Math.abs((c.lng as number) - (lng as number)) < GEO_MAX_DELTA;
    if (city) return plain(c.city) === city && (!haveCoords || coordsOk);
    return coordsOk;
  };
}

const ADDRESS_KEYS = ["address", "city", "state", "country"] as const;
const norm = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim().toLowerCase();

/**
 * O salvamento mexeu no endereço? `changed` = o endereço mudou (reconsulta forçada); `unchanged` = veio no
 * salvamento sem mudar, ou sem leitura anterior (consulta normal, idempotente: com `f:_geo = '1'` nada vai à rede);
 * `untouched` = o salvamento não trouxe endereço.
 */
export function addressChanged(
  before: Record<string, unknown> | null,
  after: Record<string, unknown>,
): "changed" | "unchanged" | "untouched" {
  const touched = ADDRESS_KEYS.filter((k) => after[k] !== undefined);
  if (touched.length === 0) return "untouched";
  if (!before) return "unchanged";
  return touched.some((k) => norm(after[k]) !== norm(before[k])) ? "changed" : "unchanged";
}
