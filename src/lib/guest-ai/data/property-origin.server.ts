/**
 * ORIGEM do imóvel para as ferramentas de consulta da IA (Google Places / rotas, 07/11/2026) — somente
 * leitura, projeção própria (`PROPERTY_ORIGIN_COLUMNS`: coordenadas do cadastro + cidade/estado/país).
 *
 * - Imóvel SEMPRE o do turno validado, com posse conferida pelo `owner_id`; nunca parâmetro do modelo.
 * - Coordenadas inválidas (fora do intervalo, 0,0 ou ausentes) ⇒ `origin: null` (rotas indisponíveis).
 * - Falha de leitura ⇒ `null` (as ferramentas ficam desligadas no turno; o turno segue). Só o cancelamento
 *   interrompe (`GuestAiAbortedError`).
 */
import type { ValidatedTurn } from "@/lib/guest-ai/types";
import { assertIssued } from "@/lib/guest-ai/trust";
import {
  GuestAiAbortedError,
  abortableDb,
  getGuestAiDb,
  throwIfAborted,
  type GuestAiDb,
} from "./client.server";
import { OWN_PLACE_COLUMNS, PROPERTY_ORIGIN_COLUMNS, cols } from "./projections";
import { publicPropertyTitle } from "./public-title";

export interface PropertyOrigin {
  origin: { lat: number; lng: number } | null;
  city: string | null;
  region: string | null;
  country: string | null;
}

const str = (v: unknown, max: number): string | null =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;

/** Coordenada válida do cadastro (pura; exportada para teste). */
export function originFrom(lat: unknown, lng: unknown): { lat: number; lng: number } | null {
  const a = typeof lat === "number" ? lat : typeof lat === "string" ? Number(lat) : NaN;
  const b = typeof lng === "number" ? lng : typeof lng === "string" ? Number(lng) : NaN;
  if (
    !Number.isFinite(a) ||
    !Number.isFinite(b) ||
    Math.abs(a) > 90 ||
    Math.abs(b) > 180 ||
    (a === 0 && b === 0)
  )
    return null;
  return { lat: a, lng: b };
}

export async function fetchPropertyOrigin(
  turn: ValidatedTurn,
  deps: { db?: GuestAiDb; signal?: AbortSignal } = {},
): Promise<PropertyOrigin | null> {
  assertIssued("turn", turn, "data_requires_validated_turn");
  throwIfAborted(deps.signal);
  const db = abortableDb(deps.db ?? (await getGuestAiDb()), deps.signal);
  try {
    const res = await db
      .from("properties")
      .select(cols(PROPERTY_ORIGIN_COLUMNS))
      .eq("id", turn.propertyId)
      .maybeSingle();
    throwIfAborted(deps.signal);
    if (res.error) return null;
    const p = res.data as Record<string, unknown> | null;
    if (!p || p["id"] !== turn.propertyId || p["owner_id"] !== turn.tenantId) return null;
    return {
      origin: originFrom(p["lat"], p["lng"]),
      city: str(p["city"], 80),
      region: str(p["state"], 80),
      country: str(p["country"], 60),
    };
  } catch (e) {
    if (e instanceof GuestAiAbortedError || deps.signal?.aborted) throw new GuestAiAbortedError();
    return null;
  }
}

/** Resultado da porta: ponto de uma acomodação nossa, nome que serve a mais de uma (ou sem ponto), ou nome que não é nosso. */
export type OwnPlace = { lat: number; lng: number } | "sem_ponto" | null;

export const plainName = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Acomodações cujo nome é o pedido. O nome encurtado ("Casa Aconchegante") só vale inteiro, com 8 letras ou mais. */
export function matchOwnName<T extends { name: string }>(ours: readonly T[], wanted: string): T[] {
  const exact = ours.filter((r) => r.name === wanted);
  return exact.length ? exact : ours.filter((r) => wanted.length >= 8 && (` ${r.name} `.includes(` ${wanted} `) || ` ${wanted} `.includes(` ${r.name} `)));
}

/**
 * M7.5.127: distância até OUTRA acomodação nossa pelo nome. As coordenadas ficam dentro do servidor: o modelo escreve o
 * nome e recebe só a distância. Só imóveis ativos da conta do turno; nome ambíguo ou sem coordenadas nunca vai ao
 * geocodificador (inventaria uma distância).
 */
export async function fetchOwnPlace(
  turn: ValidatedTurn,
  destination: string,
  deps: { db?: GuestAiDb; signal?: AbortSignal } = {},
): Promise<OwnPlace> {
  assertIssued("turn", turn, "data_requires_validated_turn");
  const wanted = plainName(destination);
  if (!wanted) return null;
  try {
    const db = abortableDb(deps.db ?? (await getGuestAiDb()), deps.signal);
    const res = await db.from("properties").select(cols(OWN_PLACE_COLUMNS)).eq("owner_id", turn.tenantId).is("archived_at", null).limit(300);
    throwIfAborted(deps.signal);
    // falha de leitura não derruba a distância até um lugar qualquer: o destino segue como texto, como antes
    if (res.error || !Array.isArray(res.data)) return null;
    const ours = (res.data as unknown as Array<Record<string, unknown>>)
      .filter((r) => r["owner_id"] === turn.tenantId && !r["archived_at"])
      .map((r) => ({ name: plainName(publicPropertyTitle(typeof r["name"] === "string" ? r["name"] : null) ?? ""), point: originFrom(r["lat"], r["lng"]) }))
      .filter((r) => r.name);
    const found = matchOwnName(ours, wanted);
    if (!found.length) return null;
    return found.length === 1 && found[0]!.point ? found[0]!.point : "sem_ponto";
  } catch (e) {
    if (e instanceof GuestAiAbortedError || deps.signal?.aborted) throw new GuestAiAbortedError();
    return null;
  }
}
