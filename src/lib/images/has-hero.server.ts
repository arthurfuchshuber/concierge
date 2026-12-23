import { parseImageReference } from "@/lib/images/property-image-resolver.server";

// H5.1-b: a lista de guias não devolve mais o endereço da foto, só se existe uma capa VÁLIDA.
// "Válida" = a referência é reconhecida por parseImageReference (formas aceitas do bucket, externa https, rota do app).
// Valor vazio, malformado ou de outro bucket NÃO conta. A galeria nunca entra nesta conta.
export function hasValidHero(hero: unknown, supabaseOrigin: string): boolean {
  return parseImageReference(hero, supabaseOrigin) !== null;
}

// Troca hero_image_url e gallery_images por hasHero. Nenhum endereço de foto sai da função.
export function stripPhotosAddHasHero<T extends { hero_image_url?: unknown; gallery_images?: unknown }>(
  rows: readonly T[],
  supabaseOrigin: string,
): Array<Omit<T, "hero_image_url" | "gallery_images"> & { hasHero: boolean }> {
  return rows.map((r) => {
    const { hero_image_url, gallery_images: _gallery, ...rest } = r;
    void _gallery;
    return { ...rest, hasHero: hasValidHero(hero_image_url, supabaseOrigin) };
  });
}
