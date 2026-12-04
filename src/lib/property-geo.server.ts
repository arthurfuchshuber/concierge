/**
 * ENRIQUECIMENTO ATIVO DE ENDEREÇO (03/12/2026). Antes, bairro e CEP só eram buscados quando alguém abria o Dossiê
 * (`getPlaybook`), e as coordenadas nunca voltavam para `properties`. Agora a mesma rotina roda sozinha:
 *  - na ingestão do anúncio (`applyListingToProperty`) e na criação de imóvel vinculado (`finishLinked`);
 *  - no cadastro/alteração de endereço (`saveProperty`, com `force` quando o endereço mudou);
 *  - na abertura do Dossiê (`getPlaybook`), como rede de segurança.
 *
 * Blindagem (PR #269, intocada): consulta só com rua + número (`geoQuery`); candidato só vale na mesma via, com o
 * mesmo CEP do cadastro, na mesma cidade e até ~800 m (`geoCandidateMatches`).
 *
 * Gravação bidirecional:
 *  - `properties.lat/lng` só quando estão vazios, 0 ou inválidos (coordenada boa do anúncio nunca é sobrescrita);
 *  - `property_playbook_entries`: `f:bairro` e `f:cep` (sem sobrescrever valor já preenchido, salvo `force`, usado
 *    quando o endereço mudou e o bairro/CEP antigos são de outro endereço) e `f:_geo = '1'`.
 *
 * Custo: com `f:_geo = '1'` não consulta. Sem candidato válido, grava `f:_geo = 'tentativa:AAAA-MM-DD'` e só tenta de
 * novo depois de `GEO_RETRY_DAYS` (a sincronização do anúncio roda a cada poucas horas e não pode chamar o Google
 * em toda passada). Falha do Google nunca derruba quem chamou: o retorno é `{ ok: false }`.
 */
import { geoCandidateMatches, geoQuery } from "@/lib/property-geo";

export const GEO_RETRY_DAYS = 7;
const GEO_DONE = "1";
const ATTEMPT_PREFIX = "tentativa:";

export type EnrichResult = {
  ok: boolean;
  district?: string;
  cep?: string;
  coordsUpdated?: boolean;
  skipped?: "done" | "recent_attempt" | "no_street";
  /** O que foi gravado no Dossiê nesta chamada (a tela reflete sem nova leitura). */
  written?: Array<{ field_key: string; value: string }>;
};

type Candidate = {
  district?: string | null;
  cep?: string | null;
  city?: string | null;
  address?: string | null;
  label?: string | null;
  lat: number | null;
  lng: number | null;
};

export interface GeoDeps {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any;
  search: (query: string) => Promise<Candidate[]>;
  now?: () => Date;
}

const validCoord = (v: unknown, max: number) => typeof v === "number" && Number.isFinite(v) && v !== 0 && Math.abs(v) <= max;
const formatCep = (cep: string) => {
  const d = cep.replace(/\D/g, "");
  return d.length === 8 ? `${d.slice(0, 5)}-${d.slice(5)}` : cep.trim();
};

/** `true` quando a última tentativa sem candidato foi há menos de `GEO_RETRY_DAYS`. */
export function recentAttempt(value: string | null | undefined, now: Date): boolean {
  if (!value?.startsWith(ATTEMPT_PREFIX)) return false;
  const t = Date.parse(value.slice(ATTEMPT_PREFIX.length));
  return Number.isFinite(t) && now.getTime() - t < GEO_RETRY_DAYS * 86_400_000;
}

async function defaultDeps(): Promise<GeoDeps> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { searchAddressCandidatesGoogle } = await import("@/lib/maps.functions");
  return { db: supabaseAdmin, search: searchAddressCandidatesGoogle };
}

export async function enrichPropertyGeo(
  propertyId: string,
  opts: { force?: boolean; actorId?: string | null } = {},
  injected?: GeoDeps,
): Promise<EnrichResult> {
  try {
    const deps = injected ?? (await defaultDeps());
    const now = (deps.now ?? (() => new Date()))();
    const { data: property, error } = await deps.db
      .from("properties")
      .select("id, address, city, state, country, lat, lng, owner_id")
      .eq("id", propertyId)
      .maybeSingle();
    if (error || !property) return { ok: false };

    const { data: rows } = await deps.db
      .from("property_playbook_entries")
      .select("field_key, value")
      .eq("property_id", propertyId)
      .in("field_key", ["f:_geo", "f:bairro", "f:cep"]);
    const entry = new Map(((rows ?? []) as Array<{ field_key: string; value: string | null }>).map((r) => [r.field_key, r.value] as const));
    const geo = entry.get("f:_geo");
    if (!opts.force && geo === GEO_DONE) return { ok: true, skipped: "done" };
    if (!opts.force && recentAttempt(geo, now)) return { ok: false, skipped: "recent_attempt" };

    const query = geoQuery(property);
    if (!query) return { ok: false, skipped: "no_street" };

    const createdBy = opts.actorId ?? (property.owner_id as string | null) ?? null;
    const upsert = (field_key: string, value: string) =>
      deps.db
        .from("property_playbook_entries")
        .upsert({ property_id: propertyId, field_key, value, created_by: createdBy }, { onConflict: "property_id,field_key" });

    // Coordenada vazia, 0/0 ou fora da faixa não serve de âncora: o candidato é validado só por via, CEP e cidade.
    const anchor = { ...property };
    if (!validCoord(property.lat, 90) || !validCoord(property.lng, 180)) {
      anchor.lat = null;
      anchor.lng = null;
    }
    const cands = await deps.search(query);
    const best = (cands ?? []).find(geoCandidateMatches(anchor));
    if (!best) {
      // Sem candidato que passe na blindagem: registra a tentativa (sem apagar um `1` anterior no `force`).
      if (geo !== GEO_DONE) await upsert("f:_geo", `${ATTEMPT_PREFIX}${now.toISOString().slice(0, 10)}`);
      return { ok: false };
    }

    let coordsUpdated = false;
    if ((!validCoord(property.lat, 90) || !validCoord(property.lng, 180)) && validCoord(best.lat, 90) && validCoord(best.lng, 180)) {
      const { error: upErr } = await deps.db.from("properties").update({ lat: best.lat, lng: best.lng }).eq("id", propertyId);
      coordsUpdated = !upErr;
    }

    const filled = (k: string) => (entry.get(k) ?? "").trim().length > 0;
    const district = best.district?.trim() || undefined;
    const cep = best.cep?.trim() ? formatCep(best.cep) : undefined;
    const written: Array<{ field_key: string; value: string }> = [];
    const write = async (field_key: string, value: string) => {
      await upsert(field_key, value);
      written.push({ field_key, value });
    };
    if (district && (opts.force || !filled("f:bairro"))) await write("f:bairro", district);
    if (cep && (opts.force || !filled("f:cep"))) await write("f:cep", cep);
    await write("f:_geo", GEO_DONE);
    return { ok: true, district, cep, coordsUpdated, written };
  } catch (e) {
    console.warn("[enrichPropertyGeo] falha", e);
    return { ok: false };
  }
}
