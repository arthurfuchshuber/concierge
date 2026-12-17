/**
 * CASCA DAS ROTAS DA API DE LEITURA v1 (17/12/2026). Cada rota declara UM escopo e uma leitura; a casca cuida
 * de cabeçalhos defensivos (`securePublicHandler`: sem cache, sem "adivinhar" tipo, erro genérico), identidade
 * da chave, limite de uso, escopo e do corte por imóvel. Só existe `GET`: os demais métodos respondem 405.
 */
import { securePublicHandler } from "@/lib/public-response-security.server";
import { apiError, authenticateApiRequest, type ApiCaller, type ApiDb } from "./auth.server";
import { narrowToProperty, visiblePropertyIds } from "./read.server";
import type { ApiScope } from "./scopes";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export class ApiInputError extends Error {}

export function isoDateParam(params: URLSearchParams, name: string): string | null {
  const raw = params.get(name);
  if (raw == null || raw === "") return null;
  if (!ISO_DATE.test(raw) || Number.isNaN(Date.parse(`${raw}T00:00:00Z`)) || new Date(`${raw}T00:00:00Z`).toISOString().slice(0, 10) !== raw) {
    throw new ApiInputError(`O parâmetro "${name}" deve ser uma data no formato AAAA-MM-DD.`);
  }
  return raw;
}

export function intParam(params: URLSearchParams, name: string, fallback: number, min: number, max: number): number {
  const raw = params.get(name);
  if (raw == null || raw === "") return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new ApiInputError(`O parâmetro "${name}" deve ser um número inteiro entre ${min} e ${max}.`);
  }
  return n;
}

export function enumParam<T extends string>(params: URLSearchParams, name: string, allowed: readonly T[]): T | null {
  const raw = params.get(name);
  if (raw == null || raw === "") return null;
  if (!(allowed as readonly string[]).includes(raw)) {
    throw new ApiInputError(`O parâmetro "${name}" aceita: ${allowed.join(", ")}.`);
  }
  return raw as T;
}

export function daysBetween(start: string, end: string): number {
  return Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000);
}

export function addDays(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** Data de hoje no fuso da operação (Brasília), para os padrões de período. */
export function todayIso(nowMs: number = Date.now()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(nowMs));
}

export type ApiReadContext = {
  caller: ApiCaller;
  db: ApiDb;
  params: URLSearchParams;
  /** Imóveis que esta chamada pode ler (já cortados pelo `property_id` do pedido). */
  propertyIds: string[];
  /** A chave tem `finance:read`? Sem ele nenhum valor sai. */
  finance: boolean;
};

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json; charset=utf-8" } });

const methodNotAllowed = securePublicHandler("public-api", () =>
  apiError(405, "method_not_allowed", "Esta API é somente leitura: use GET.", { Allow: "GET" }),
);

async function adminDb(): Promise<ApiDb> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as ApiDb;
}

export function apiReadHandlers(scope: ApiScope, read: (ctx: ApiReadContext) => Promise<unknown>, getDb: () => Promise<ApiDb> = adminDb) {
  const GET = securePublicHandler("public-api", async ({ request }: { request: Request }) => {
    const db = await getDb();
    const auth = await authenticateApiRequest(request, scope, db);
    if (!auth.ok) return auth.response;
    const { caller } = auth;
    const params = new URL(request.url).searchParams;
    const requested = params.get("property_id");
    if (requested && !UUID.test(requested)) return apiError(400, "invalid_request", 'O parâmetro "property_id" é inválido.');
    const propertyIds = narrowToProperty(await visiblePropertyIds(db, caller), requested || null);
    if (!propertyIds) return apiError(403, "property_denied", "Esta chave não tem acesso a este imóvel.");
    try {
      return json(await read({ caller, db, params, propertyIds, finance: caller.scopes.includes("finance:read") }));
    } catch (e) {
      if (e instanceof ApiInputError) return apiError(400, "invalid_request", e.message);
      throw e;
    }
  });
  return { GET, POST: methodNotAllowed, PUT: methodNotAllowed, PATCH: methodNotAllowed, DELETE: methodNotAllowed };
}
