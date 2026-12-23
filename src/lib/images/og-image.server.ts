import { IMAGE_BUCKET, callerFromPublicOg, parseImageReference, resolvePropertyImage, type ImageResolverPorts } from "./property-image-resolver.server";

// Rota de prévia social /og/g/<slug>. Toda decisão é refeita a cada pedido (nada vem do loader, de prova de
// prévia nem de cache). Resposta de indisponibilidade é SEMPRE a mesma, sem motivo. O único lugar onde o link
// assinado aparece é o cabeçalho Location do 302.

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,99}$/i;
export const OG_SLUG_LIMIT = { max: 60, windowMs: 60_000 };
export const OG_IP_LIMIT = { max: 30, windowMs: 60_000 };

export type OgDeps = {
  ports: ImageResolverPorts;
  /** Busca o id do imóvel PUBLICADO com este slug exato. Deve lançar em erro. */
  findPublishedIdBySlug(slug: string): Promise<string | null>;
  /** Limitador. Deve devolver false para bloquear. Lançar conta como bloqueio (fail-closed). */
  allowRate(key: string, max: number, windowMs: number): boolean;
  clientKey(request: Request): string;
};

const NO_STORE = { "Cache-Control": "no-store" } as const;

function notFound(): Response {
  return new Response("Not found", {
    status: 404,
    headers: { ...NO_STORE, "Content-Type": "text/plain; charset=utf-8" },
  });
}

export async function handleOgImageRequest(request: Request, rawSlug: string, deps: OgDeps): Promise<Response> {
  const method = request.method.toUpperCase();
  if (method !== "GET" && method !== "HEAD") {
    return new Response(null, { status: 405, headers: { ...NO_STORE, Allow: "GET, HEAD" } });
  }
  const slug = typeof rawSlug === "string" ? rawSlug.toLowerCase() : "";
  if (!SLUG_RE.test(slug)) return notFound();

  // Limite ANTES de banco e Storage; GET e HEAD contam igual; falha do limitador bloqueia.
  try {
    const ok =
      deps.allowRate(`og:slug:${slug}`, OG_SLUG_LIMIT.max, OG_SLUG_LIMIT.windowMs) &&
      deps.allowRate(`og:ip:${deps.clientKey(request)}:${slug}`, OG_IP_LIMIT.max, OG_IP_LIMIT.windowMs);
    if (!ok) throw new Error("rate");
  } catch {
    return new Response(null, { status: 429, headers: { ...NO_STORE, "Retry-After": "60" } });
  }

  try {
    const id = await deps.findPublishedIdBySlug(slug);
    if (!id) return notFound();
    const record = await deps.ports.loadProperty(id);
    if (!record) return notFound();
    const parsed = parseImageReference(record.hero_image_url, deps.ports.supabaseOrigin);
    // Só capa do bucket passa pela rota: externa nunca (evita redirecionamento aberto).
    if (!parsed || parsed.kind !== "storage") return notFound();
    const caller = callerFromPublicOg(slug);
    if (!caller) return notFound();
    const image = await resolvePropertyImage(
      { propertyId: id, imageReference: record.hero_image_url },
      "og_image",
      caller,
      deps.ports,
    );
    if (!image || image.kind !== "signed") return notFound();
    let target: URL;
    try {
      target = new URL(image.url);
    } catch {
      return notFound();
    }
    if (target.protocol !== "https:" || target.origin !== deps.ports.supabaseOrigin) return notFound();
    if (!target.pathname.startsWith("/storage/v1/object/sign/") || !target.searchParams.get("token")) return notFound();
    // O destino precisa ser exatamente o objeto autorizado no bucket de imagens (nao so "algum" caminho de assinatura).
    const expectedPrefix = `/storage/v1/object/sign/${IMAGE_BUCKET}/`;
    if (!target.pathname.startsWith(expectedPrefix)) return notFound();
    let targetObject: string;
    try {
      targetObject = decodeURIComponent(target.pathname.slice(expectedPrefix.length));
    } catch {
      return notFound();
    }
    if (targetObject !== parsed.path) return notFound();
    return new Response(null, { status: 302, headers: { ...NO_STORE, Location: target.toString() } });
  } catch {
    return notFound();
  }
}
