/**
 * H5.2 Onda 1 — PR 1A: portas concretas do resolvedor central de imagens (`property-image-resolver.server.ts`).
 *
 * Só servidor. Nenhum leitor usa este módulo ainda: ele só entrega as portas reais, com o cliente de banco
 * injetado, para que os leitores das próximas ondas as liguem um por vez.
 *
 * Regras (contrato rev 2.4 e desenho da Onda 1):
 * - toda porta lança em erro (o resolvedor transforma em `null`, nunca em URL crua);
 * - `allowedImageOwners` recebe SÓ o id do imóvel, lê o dono por conta própria e devolve apenas membros
 *   com `status = 'active'` da conta DESSE dono; não guarda nada entre chamadas.
 */
import type {
  ImageResolverPorts,
  PropertyImageRecord,
  SignedUrlResult,
} from "./property-image-resolver.server";

type DbError = { message?: string } | null;
type Result<T> = PromiseLike<{ data: T; error: DbError }>;

/** Parte mínima do cliente Supabase que as portas usam (permite teste com banco real sem rede). */
export type ImagePortsClient = {
  from(table: string): {
    select(columns: string): {
      eq(
        column: string,
        value: string,
      ): {
        maybeSingle(): Result<Record<string, unknown> | null>;
        eq(column: string, value: string): Result<Array<Record<string, unknown>> | null>;
      };
      in(column: string, values: readonly string[]): Result<Array<Record<string, unknown>> | null>;
    };
  };
  rpc(fn: string, args: Record<string, unknown>): Result<unknown>;
  storage: {
    from(bucket: string): {
      createSignedUrls(
        paths: string[],
        expiresIn: number,
      ): Result<Array<{
        path: string | null;
        signedUrl: string | null;
        error?: string | null;
      }> | null>;
    };
  };
};

const BUCKET = "property-images";
const PROPERTY_COLUMNS =
  "id, owner_id, slug, published, hero_image_url, gallery_images, theme_images, access_mode, require_access_gate";

function fail(what: string, error: DbError): never {
  throw new Error(`${what}: ${error?.message ?? "falha"}`);
}

function isNonEmptyString(v: unknown): v is string {
  return typeof v === "string" && v.trim().length > 0;
}

/**
 * Pastas (ids de usuário) que podem guardar fotos do imóvel: membros ATIVOS da conta do dono atual.
 * O dono é somado pelo resolvedor; aqui NÃO entra. Imóvel inexistente → lista vazia. Erro → lança.
 */
export async function loadAllowedImageOwners(
  client: ImagePortsClient,
  propertyId: string,
): Promise<string[]> {
  const prop = await client
    .from("properties")
    .select("owner_id")
    .eq("id", propertyId)
    .maybeSingle();
  if (prop.error) fail("allowedImageOwners/properties", prop.error);
  const ownerId = prop.data?.owner_id;
  if (prop.data == null) return [];
  if (!isNonEmptyString(ownerId)) throw new Error("allowedImageOwners: dono inválido");
  const members = await client
    .from("account_members")
    .select("member_user_id")
    .eq("owner_id", ownerId)
    .eq("status", "active");
  if (members.error) fail("allowedImageOwners/account_members", members.error);
  if (!Array.isArray(members.data)) throw new Error("allowedImageOwners: resposta inválida");
  const rows = members.data;
  const out = new Set<string>();
  for (const r of rows) {
    const id = r.member_user_id;
    if (id == null) continue; // convite ainda sem usuário vinculado
    if (!isNonEmptyString(id)) throw new Error("allowedImageOwners: membro inválido");
    out.add(id);
  }
  return [...out];
}

export function createImageResolverPorts(
  client: ImagePortsClient,
  env: { supabaseOrigin: string; now?: () => number },
): ImageResolverPorts {
  return {
    supabaseOrigin: env.supabaseOrigin,
    async loadProperty(propertyId): Promise<PropertyImageRecord | null> {
      const r = await client
        .from("properties")
        .select(PROPERTY_COLUMNS)
        .eq("id", propertyId)
        .maybeSingle();
      if (r.error) fail("loadProperty", r.error);
      return (r.data as PropertyImageRecord | null) ?? null;
    },
    async loadProperties(propertyIds) {
      if (propertyIds.length === 0) return new Map();
      const r = await client.from("properties").select(PROPERTY_COLUMNS).in("id", propertyIds);
      if (r.error) fail("loadProperties", r.error);
      if (!Array.isArray(r.data)) throw new Error("loadProperties: resposta inválida");
      return new Map((r.data as PropertyImageRecord[]).map((p) => [p.id, p]));
    },
    async userCanAccessProperty(userId, propertyId) {
      const r = await client.rpc("user_can_access_property", {
        _user_id: userId,
        _property_id: propertyId,
      });
      if (r.error) fail("userCanAccessProperty", r.error);
      return r.data === true;
    },
    async hasAdminRole(userId) {
      const r = await client.rpc("has_role", { _user_id: userId, _role: "admin" });
      if (r.error) fail("hasAdminRole", r.error);
      return r.data === true;
    },
    allowedImageOwners: (propertyId) => loadAllowedImageOwners(client, propertyId),
    async createSignedUrls(paths, ttlSeconds): Promise<SignedUrlResult[]> {
      if (paths.length === 0) return [];
      const r = await client.storage.from(BUCKET).createSignedUrls(paths, ttlSeconds);
      if (r.error) fail("createSignedUrls", r.error);
      if (!Array.isArray(r.data)) throw new Error("createSignedUrls: resposta inválida");
      return r.data.map((x) => {
        if (x == null || !isNonEmptyString(x.path))
          throw new Error("createSignedUrls: item sem caminho");
        return { path: x.path, signedUrl: x.error ? null : (x.signedUrl ?? null) };
      });
    },
    now: env.now ?? (() => Date.now()),
  };
}
