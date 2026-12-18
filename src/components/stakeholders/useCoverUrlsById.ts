import { useMemo } from "react";
import { usePropertyCoverSets } from "@/hooks/usePropertyCovers";

/** Função de URLs por id, com `resolved(id)`: true quando o servidor JÁ respondeu para aquele imóvel (mesmo sem foto). */
export type CoverUrlsById = ((id: string | null | undefined) => string[]) & {
  resolved: (id: string | null | undefined) => boolean;
};

/**
 * Fotos por imóvel para uma LISTA de telas (H5.2 Onda 1b): um único pedido com ids únicos e ordenados; devolve, por id,
 * as URLs (principal + alternativas, vazias descartadas) na ordem de tentativa. A associação é sempre por id, nunca pela posição.
 * `resolved(id)` separa "ainda carregando / sem resposta" de "respondeu sem foto": serve para a foto EXTERNA do anúncio do
 * Airbnb só entrar depois que o servidor respondeu sem foto do imóvel (nunca durante o carregamento).
 */
export function useCoverUrlsById(propertyIds: readonly string[]): CoverUrlsById {
  const key = Array.from(new Set(propertyIds.filter(Boolean))).sort().join(",");
  const sets = usePropertyCoverSets(useMemo(() => (key ? key.split(",") : []), [key]));
  return useMemo(() => {
    const urls = (id: string | null | undefined) =>
      id ? (sets.get(id) ?? []).map((c) => c.url).filter((u) => u.trim().length > 0) : [];
    return Object.assign(urls, { resolved: (id: string | null | undefined) => !!id && sets.has(id) });
  }, [sets]);
}

/**
 * Fotos de um anúncio do inventário do Airbnb. O discriminador é SÓ a existência de `propertyId` (nunca o formato da URL):
 * com imóvel nosso = fotos do imóvel e, depois, a externa (só depois de o servidor responder); sem imóvel = só a externa.
 */
export function listingCoverUrls(
  coverUrlsOf: CoverUrlsById,
  propertyId: string | null | undefined,
  externalImageUrl: string | null | undefined,
): string[] {
  const external = externalImageUrl && externalImageUrl.trim() ? [externalImageUrl] : [];
  if (!propertyId) return external;
  if (!coverUrlsOf.resolved(propertyId)) return [];
  return [...coverUrlsOf(propertyId), ...external];
}
