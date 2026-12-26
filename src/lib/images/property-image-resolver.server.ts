import { guidePreviewProofSlug } from "@/lib/guide-preview.server";
/**
 * H5.2 — Resolvedor central de imagens de imóveis (1º PR: núcleo, sem leitores).
 *
 * Contrato: auditoria/h5/CONTRATO-H5-2-RESOLVEDOR.md rev 2.4 (branch auditoria/h5-2-contrato).
 * Oráculo:  auditoria/h5/ORACULO-H5-2.md rev 3.
 *
 * Regras centrais:
 * - quem chama e para qual audiência vem SEMPRE do servidor: o contexto só é aceito se tiver
 *   sido criado pelas fábricas `callerFromSession`, `callerFromGuestGuide` ou
 *   `callerFromMcpCredential` (objeto montado à mão, vindo do corpo da requisição, é recusado);
 * - a autorização roda ANTES de qualquer assinatura; o porto de assinatura só recebe caminhos
 *   de itens já autorizados;
 * - o caminho tem de começar pela pasta do dono atual do imóvel OU de membro ATIVO da conta dele
 *   (porta `allowedImageOwners`, por imóvel, erro = null) E a referência tem de estar nas
 *   colunas do próprio imóvel (hero_image_url, gallery_images, theme_images);
 * - qualquer falha (validação, RPC, storage) devolve `null`; nunca a URL crua nem token antigo;
 * - `og_image` (rota /og/g/<slug>) só serve a capa (hero) de guia publicado e aberto, com TTL de 300 s.
 */

import { isGuidePubliclyOpen } from "@/lib/guide-open";

export type ImageAudience =
  "team" | "admin_panel" | "admin_audit" | "public_guide" | "og_image" | "integration";

export const IMAGE_BUCKET = "property-images";
export const MAX_PATH_BYTES = 1024;

/** TTL (s) da URL assinada por audiência. D-F2-A (equipe), L22 (admin), guia inalterado. */
export const IMAGE_TTL_SECONDS: Readonly<Record<ImageAudience, number>> =
  Object.freeze({
    team: 900,
    admin_panel: 900,
    admin_audit: 900,
    public_guide: 3600,
    og_image: 300,
    integration: 900,
  });

/** Folga antes da expiração para o cache de tela renovar a URL. */
export const CACHE_SAFETY_MS = 60_000;

type CallerData =
  | { readonly kind: "user"; readonly userId: string }
  | { readonly kind: "guest_guide"; readonly slug: string; readonly preview: boolean }
  | { readonly kind: "public_og"; readonly slug: string }
  | { readonly kind: "admin_audit"; readonly userId: string; readonly accountOwnerId: string }
  | {
      readonly kind: "mcp";
      readonly onBehalfOf: { readonly kind: "user"; readonly userId: string };
    };

declare const callerBrand: unique symbol;
export type CallerContext = CallerData & { readonly [callerBrand]: true };

/**
 * Contextos criados pelo servidor → identidade registrada no momento da criação.
 * Objetos fora deste mapa não são aceitos. A autorização lê SÓ a identidade registrada
 * (cópia privada e congelada), nunca os campos do objeto entregue ao chamador.
 */
const trustedCallers = new WeakMap<object, CallerData>();

/** Cópia profunda e congelada (inclusive `onBehalfOf`). */
function snapshot(data: CallerData): CallerData {
  switch (data.kind) {
    case "user":
      return Object.freeze({ kind: "user", userId: data.userId });
    case "guest_guide":
      return Object.freeze({ kind: "guest_guide", slug: data.slug, preview: data.preview === true });
    case "public_og":
      return Object.freeze({ kind: "public_og", slug: data.slug });
    case "admin_audit":
      return Object.freeze({
        kind: "admin_audit",
        userId: data.userId,
        accountOwnerId: data.accountOwnerId,
      });
    case "mcp":
      return Object.freeze({
        kind: "mcp",
        onBehalfOf: Object.freeze({ kind: "user", userId: data.onBehalfOf.userId }),
      });
  }
}

function trust(data: CallerData): CallerContext {
  const handle = snapshot(data) as CallerContext;
  trustedCallers.set(handle, snapshot(data));
  return handle;
}

/** Identidade da sessão autenticada (equipe ou admin). Nunca use valor vindo do corpo da requisição. */
export function callerFromSession(userId: string): CallerContext | null {
  if (typeof userId !== "string" || userId.length === 0) return null;
  return trust({ kind: "user", userId });
}

/**
 * Administrador do SaaS AUDITANDO uma conta (modo auditoria, L7). Só pode ser criada no servidor, DEPOIS de
 * autenticar, confirmar o papel administrativo e validar a conta-alvo (`resolveCoverAudience`). A audiência
 * `admin_audit` só autoriza imóveis cujo dono é exatamente `accountOwnerId` e reconsulta o papel a cada decisão.
 */
export function callerFromAdminAudit(userId: string, accountOwnerId: string): CallerContext | null {
  if (typeof userId !== "string" || userId.length === 0) return null;
  if (typeof accountOwnerId !== "string" || accountOwnerId.length === 0) return null;
  return trust({ kind: "admin_audit", userId, accountOwnerId });
}

/** Hóspede no guia público: o slug vem da rota do servidor. */
export function callerFromGuestGuide(slug: string): CallerContext | null {
  if (typeof slug !== "string" || slug.length === 0) return null;
  return trust({ kind: "guest_guide", slug, preview: false });
}

// Rota de prévia social (og:image): só servidor, presa ao slug do pedido. Não aceita usuário, imóvel, caminho,
// prova de pré-visualização nem `onBehalfOf`. NÃO prova elegibilidade: publicação, guia aberto e pertencimento da
// referência são reconferidos pelo resolvedor a cada pedido.
export function callerFromPublicOg(slug: string): CallerContext | null {
  if (typeof slug !== "string" || slug.length === 0) return null;
  return trust({ kind: "public_og", slug });
}

// Pré-visualização do anfitrião (guia em rascunho). Exige uma PROVA opaca emitida por `issueGuidePreviewProof`
// (token assinado, preso ao slug, válido e com acesso atual): sem a prova do mesmo slug, devolve `null`.
// O estado de pré-visualização não vem de parâmetro livre nem de `callerFromGuestGuide`.
export function callerFromGuidePreview(slug: string, proof: unknown): CallerContext | null {
  if (typeof slug !== "string" || slug.length === 0) return null;
  // A prova só existe se `issueGuidePreviewProof` validou o token para ESTE slug; sem ela, nada de preview.
  if (guidePreviewProofSlug(proof) !== slug) return null;
  return trust({ kind: "guest_guide", slug, preview: true });
}

/**
 * Integração (MCP): `credentialUserId` é o usuário dono da credencial já validada pelo servidor.
 * Qualquer `onBehalfOf` informado pelo chamador é ignorado por construção (não há parâmetro).
 */
export function callerFromMcpCredential(
  credentialUserId: string | null | undefined,
): CallerContext | null {
  if (typeof credentialUserId !== "string" || credentialUserId.length === 0) return null;
  return trust({ kind: "mcp", onBehalfOf: { kind: "user", userId: credentialUserId } });
}

export type PropertyImageRecord = {
  id: string;
  owner_id: string;
  slug: string | null;
  published: boolean | null;
  hero_image_url: string | null;
  gallery_images: unknown;
  theme_images: unknown;
  // Só a prévia social usa estes dois (guia aberto = publicado, sem PIN e sem portão).
  access_mode?: string | null;
  require_access_gate?: boolean | null;
};

export type SignedUrlResult = { path: string; signedUrl: string | null };

export type ImageResolverPorts = {
  /** Origem exata de SUPABASE_URL (ex.: https://xyz.supabase.co). */
  supabaseOrigin: string;
  /** Lê o imóvel no servidor. Deve lançar em erro de leitura; `null` = não existe. */
  loadProperty(propertyId: string): Promise<PropertyImageRecord | null>;
  /**
   * Leitura em lote (opcional): vários imóveis numa única ida ao banco; id ausente do mapa = não existe.
   * Deve lançar em erro; quem usa volta então para `loadProperty`, um a um.
   */
  loadProperties?(propertyIds: readonly string[]): Promise<ReadonlyMap<string, PropertyImageRecord>>;
  /** RPC user_can_access_property. Deve lançar em erro. */
  userCanAccessProperty(userId: string, propertyId: string): Promise<boolean>;
  /** RPC has_role(admin), consultada a cada chamada. Deve lançar em erro. */
  hasAdminRole(userId: string): Promise<boolean>;
  /**
   * Contrato rev 2.4 (A1): usuários cujas pastas podem guardar fotos deste imóvel = membros com
   * `status = 'active'` da conta do DONO do imóvel (o dono é somado pelo resolvedor). Só servidor,
   * consultada no momento da leitura e por imóvel. Deve lançar em erro.
   */
  allowedImageOwners(propertyId: string): Promise<readonly string[]>;
  /** createSignedUrls do bucket property-images. Deve lançar em erro geral. */
  createSignedUrls(paths: string[], ttlSeconds: number): Promise<SignedUrlResult[]>;
  /** Relógio injetável (ms). */
  now(): number;
};

export type ResolvedImage = {
  url: string;
  expiresAt: string | null;
  kind: "signed" | "external" | "app_route";
};

export type ParsedReference =
  | { kind: "storage"; path: string }
  | { kind: "external"; url: string }
  | { kind: "app_route"; url: string };

const APP_PHOTO_ROUTE = "/api/public/place-photo";
const STORAGE_PATH_RE = /^\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/]+)\/(.+)$/;
// eslint-disable-next-line no-control-regex
const CONTROL_RE = /[\u0000-\u001f\u007f]/;

/** Valida e decodifica (uma vez) o caminho do objeto. */
export function validateObjectPath(raw: string): string | null {
  if (typeof raw !== "string" || raw.length === 0) return null;
  if (new TextEncoder().encode(raw).length > MAX_PATH_BYTES) return null;
  if (raw.includes("\\") || /%2f|%5c/i.test(raw)) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return null;
  }
  if (decoded.includes("%") || decoded.includes("\\") || CONTROL_RE.test(decoded)) return null;
  if (new TextEncoder().encode(decoded).length > MAX_PATH_BYTES) return null;
  const segments = decoded.split("/");
  if (segments.some((s) => s === "" || s === "." || s === "..")) return null;
  return decoded;
}

/** Classifica a referência. Não faz requisição de rede. */
export function parseImageReference(ref: unknown, supabaseOrigin: string): ParsedReference | null {
  if (typeof ref !== "string") return null;
  const value = ref.trim();
  if (value.length === 0 || value !== ref) return null;

  if (value.startsWith("storage://")) {
    const rest = value.slice("storage://".length);
    if (rest.includes("?") || rest.includes("#")) return null;
    const slash = rest.indexOf("/");
    if (slash <= 0) return null;
    if (rest.slice(0, slash) !== IMAGE_BUCKET) return null;
    const path = validateObjectPath(rest.slice(slash + 1));
    return path ? { kind: "storage", path } : null;
  }

  if (value.startsWith(APP_PHOTO_ROUTE + "?") || value === APP_PHOTO_ROUTE) {
    return { kind: "app_route", url: value };
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  if (url.username !== "" || url.password !== "") return null;

  // Caminho CRU (o parser de URL normaliza %2e%2e e "..": nunca usar url.pathname aqui).
  if (!value.startsWith(url.origin + "/")) return null;
  const rawPath = value.slice(url.origin.length).split(/[?#]/, 1)[0];
  const storageMatch = STORAGE_PATH_RE.exec(rawPath);
  if (url.origin === supabaseOrigin) {
    if (!storageMatch || storageMatch[1] !== IMAGE_BUCKET) return null;
    const path = validateObjectPath(storageMatch[2]);
    // O token de uma URL `sign` antiga é descartado: nunca é prova de autorização.
    return path ? { kind: "storage", path } : null;
  }
  // Host diferente imitando o storage: nunca tratado como interno nem repassado.
  if (rawPath.includes("/storage/v1/object/") || url.pathname.includes("/storage/v1/object/"))
    return null;
  return { kind: "external", url: value };
}

function collectStrings(value: unknown, out: string[]): void {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => collectStrings(v, out));
  else if (value && typeof value === "object")
    Object.values(value as Record<string, unknown>).forEach((v) => collectStrings(v, out));
}

/** A referência está nas colunas de imagem do próprio imóvel? (compara pelo alvo classificado) */
function referenceBelongsToProperty(
  parsed: ParsedReference,
  property: PropertyImageRecord,
  origin: string,
): boolean {
  const values: string[] = [];
  collectStrings(property.hero_image_url, values);
  collectStrings(property.gallery_images, values);
  collectStrings(property.theme_images, values);
  for (const v of values) {
    const p = parseImageReference(v, origin);
    if (!p || p.kind !== parsed.kind) continue;
    if (p.kind === "storage" && parsed.kind === "storage" && p.path === parsed.path) return true;
    if (p.kind !== "storage" && parsed.kind !== "storage" && p.url === parsed.url) return true;
  }
  return false;
}

function referenceIsHero(parsed: ParsedReference, property: PropertyImageRecord, origin: string): boolean {
  const p = parseImageReference(property.hero_image_url, origin);
  if (!p || p.kind !== parsed.kind) return false;
  if (p.kind === "storage" && parsed.kind === "storage") return p.path === parsed.path;
  return p.kind !== "storage" && parsed.kind !== "storage" && p.url === parsed.url;
}

/** Identidade registrada pelo servidor para o contexto, ou null se o objeto não foi criado aqui. */
function trustedIdentity(caller: unknown): CallerData | null {
  if (typeof caller !== "object" || caller === null) return null;
  return trustedCallers.get(caller) ?? null;
}

const SUPPORTED: ReadonlySet<ImageAudience> = new Set([
  "team",
  "admin_panel",
  "admin_audit",
  "public_guide",
  "og_image",
  "integration",
]);

/**
 * Pastas permitidas para as fotos DESTE imóvel: dono ∪ membros ativos da conta do dono (rev 2.4).
 * Resposta inválida da porta lança (o item fica null); a lista nunca vem do chamador.
 */
async function allowedOwners(
  property: PropertyImageRecord,
  ports: ImageResolverPorts,
): Promise<ReadonlySet<string>> {
  const members = await ports.allowedImageOwners(property.id);
  if (!Array.isArray(members) || members.some((m) => typeof m !== "string" || m.length === 0))
    throw new Error("allowedImageOwners: resposta inválida");
  return new Set<string>([property.owner_id, ...members]);
}

/** Autoriza o chamador para o imóvel na audiência. Erro de RPC propaga (o chamador converte em null). */
async function authorize(
  audience: ImageAudience,
  caller: CallerData,
  property: PropertyImageRecord,
  ports: ImageResolverPorts,
): Promise<boolean> {
  switch (audience) {
    case "team": {
      if (caller.kind !== "user") return false;
      if (property.owner_id === caller.userId) return true;
      return (await ports.userCanAccessProperty(caller.userId, property.id)) === true;
    }
    case "admin_panel": {
      if (caller.kind !== "user") return false;
      return (await ports.hasAdminRole(caller.userId)) === true;
    }
    case "admin_audit": {
      if (caller.kind !== "admin_audit") return false;
      if (property.owner_id !== caller.accountOwnerId) return false;
      // O papel é reconsultado a cada decisão (por imóvel), nunca herdado do contexto.
      return (await ports.hasAdminRole(caller.userId)) === true;
    }
    case "public_guide": {
      if (caller.kind !== "guest_guide") return false;
      return (
        (property.published === true || caller.preview === true) &&
        typeof property.slug === "string" &&
        property.slug === caller.slug
      );
    }
    case "og_image": {
      if (caller.kind !== "public_og") return false;
      return (
        property.published === true &&
        typeof property.slug === "string" &&
        property.slug === caller.slug &&
        isGuidePubliclyOpen(property)
      );
    }
    case "integration": {
      if (caller.kind !== "mcp") return false;
      const userId = caller.onBehalfOf.userId;
      if (property.owner_id === userId) return true;
      return (await ports.userCanAccessProperty(userId, property.id)) === true;
    }
    default:
      return false;
  }
}

export type ImageRequest = { propertyId: string; imageReference: unknown };

type Pending = { index: number; path: string };

/**
 * Resolve um lote. Cada item é autorizado com o SEU propertyId; falha de um item não libera
 * nem derruba outro; não há deduplicação de caminho entre imóveis.
 *
 * Os itens são conferidos em PARALELO (26/12/2026): em fila, cada imóvel somava ao menos uma ida ao banco e o
 * lote de um membro da equipe passava do prazo das capas. A assinatura continua única e só depois de TODAS as
 * autorizações, e a ordem dos caminhos assinados é a do pedido.
 */
export async function resolvePropertyImages(
  requests: ImageRequest[],
  audience: ImageAudience,
  caller: CallerContext,
  ports: ImageResolverPorts,
): Promise<(ResolvedImage | null)[]> {
  const results: (ResolvedImage | null)[] = requests.map(() => null);
  const identity = trustedIdentity(caller);
  if (!SUPPORTED.has(audience) || identity === null) return results;
  const ttl = IMAGE_TTL_SECONDS[audience];

  const properties = new Map<string, Promise<PropertyImageRecord | null>>();
  const authorizations = new Map<string, Promise<boolean>>();
  const ownersByProperty = new Map<string, Promise<ReadonlySet<string>>>();
  const storagePaths: (string | null)[] = requests.map(() => null);

  const resolveItem = async (req: ImageRequest, index: number): Promise<void> => {
    try {
      const parsed = parseImageReference(req?.imageReference, ports.supabaseOrigin);
      if (!parsed || typeof req.propertyId !== "string" || req.propertyId.length === 0) return;
      if (!properties.has(req.propertyId))
        properties.set(req.propertyId, ports.loadProperty(req.propertyId));
      const property = await properties.get(req.propertyId)!;
      if (!property || property.id !== req.propertyId) return;
      if (!authorizations.has(req.propertyId))
        authorizations.set(req.propertyId, authorize(audience, identity, property, ports));
      if (!(await authorizations.get(req.propertyId)!)) return;
      if (!referenceBelongsToProperty(parsed, property, ports.supabaseOrigin)) return;
      // Prévia social: SÓ a capa (hero); galeria e temas nunca saem por esta audiência.
      if (audience === "og_image" && !referenceIsHero(parsed, property, ports.supabaseOrigin)) return;
      if (parsed.kind === "storage") {
        if (!ownersByProperty.has(property.id))
          ownersByProperty.set(property.id, allowedOwners(property, ports));
        const owners = await ownersByProperty.get(property.id)!;
        if (!owners.has(parsed.path.split("/")[0])) return;
        storagePaths[index] = parsed.path;
      } else {
        results[index] = { url: parsed.url, expiresAt: null, kind: parsed.kind };
      }
    } catch {
      results[index] = null; // falha fechada só para este item
    }
  };
  await Promise.all(requests.map(resolveItem));

  const pending: Pending[] = [];
  storagePaths.forEach((path, index) => {
    if (path !== null) pending.push({ index, path });
  });

  if (pending.length === 0) return results;
  let signed: SignedUrlResult[];
  const issuedAt = ports.now();
  try {
    signed = await ports.createSignedUrls(
      pending.map((p) => p.path),
      ttl,
    );
  } catch {
    return results; // storage fora do ar: itens de storage ficam null
  }
  const expiresAt = new Date(issuedAt + ttl * 1000).toISOString();
  pending.forEach((p, i) => {
    const s = signed?.[i];
    if (s && s.path === p.path && typeof s.signedUrl === "string" && s.signedUrl.length > 0) {
      results[p.index] = { url: s.signedUrl, expiresAt, kind: "signed" };
    }
  });
  return results;
}

/** Resolve uma imagem. `null` para não autorizado, inválido ou indisponível. */
export async function resolvePropertyImage(
  request: ImageRequest,
  audience: ImageAudience,
  caller: CallerContext,
  ports: ImageResolverPorts,
): Promise<ResolvedImage | null> {
  const [result] = await resolvePropertyImages([request], audience, caller, ports);
  return result ?? null;
}

/**
 * Tempos de cache para a tela (react-query), sempre menores que a validade da URL.
 * Função pura: nada é persistido.
 */
export function imageCacheTiming(
  image: ResolvedImage | null,
  now: number,
): { staleTime: number; gcTime: number } {
  if (!image || image.expiresAt === null) return { staleTime: 0, gcTime: 0 };
  const left = Date.parse(image.expiresAt) - now - CACHE_SAFETY_MS;
  const ms = Number.isFinite(left) && left > 0 ? left : 0;
  return { staleTime: ms, gcTime: ms };
}
