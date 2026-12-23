import { isGuidePubliclyOpen } from "@/lib/guide-open";
import { siteUrl } from "@/lib/site-url";

// Imagem de prévia social (og:image, twitter:image, JSON-LD) do guia. Tabela de decisão única de index e explorar:
// - previa de rascunho, guia fechado (PIN, portão), sem capa ou capa inválida: sem imagem;
// - capa externa https: direta (já é estável);
// - capa do bucket (link assinado do guia): rota estável /og/g/<slug>, nunca o link assinado.
// A origem vem da configuração do servidor (SITE_ORIGIN), nunca do cabeçalho Host.
const SIGNED_BUCKET_RE = /^https:\/\/[^/]+\/storage\/v1\/object\/(?:sign|public|authenticated)\//;

export function guideSocialImage(input: {
  slug: string | null | undefined;
  hero: unknown;
  published?: boolean | null;
  access_mode?: string | null;
  require_access_gate?: boolean | null;
  preview: boolean;
}): string | null {
  if (input.preview) return null;
  if (!isGuidePubliclyOpen(input)) return null;
  if (typeof input.hero !== "string" || input.hero.length === 0) return null;
  if (typeof input.slug !== "string" || input.slug.length === 0) return null;
  if (SIGNED_BUCKET_RE.test(input.hero)) return siteUrl(`/og/g/${encodeURIComponent(input.slug)}`);
  try {
    const u = new URL(input.hero);
    return u.protocol === "https:" && !u.username && !u.password ? input.hero : null;
  } catch {
    return null;
  }
}
