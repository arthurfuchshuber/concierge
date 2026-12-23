// H5.2 Onda 4b: estado visual das fotos do editor do imóvel. Módulo puro (sem servidor, sem rede):
// conta as fotos, escolhe o que é "indisponível" e recarrega SÓ os campos de foto.

export const IMAGE_FIELDS = [
  "hero_image_url",
  "gallery_images",
  "theme_images",
  "checkin_media",
  "gate_media",
  "lock_media",
  "brand_logo_url",
] as const;

export type PhotoSlot = { key: string; group: "hero" | "gallery" | "theme"; unavailable: boolean; url: string };

type PhotoSource = {
  hero_image_url?: string | null;
  gallery_images?: Array<string | null | undefined>;
  theme_images?: Record<string, string | null | undefined>;
};

const UNAVAILABLE_PREFIX = "h5img:";

export function isUnavailablePhoto(u: unknown): boolean {
  return typeof u === "string" && u.startsWith(UNAVAILABLE_PREFIX);
}

// Todas as ocorrências de foto do registro, na ordem hero, galeria, temas. Vazio = sem foto (não conta).
// Foto externa válida conta como disponível; duplicadas contam cada uma.
export function photoSlots(p: PhotoSource): PhotoSlot[] {
  const out: PhotoSlot[] = [];
  const push = (group: PhotoSlot["group"], key: string, u: unknown) => {
    if (typeof u !== "string" || !u.trim()) return;
    out.push({ key, group, unavailable: isUnavailablePhoto(u), url: u });
  };
  push("hero", "hero", p.hero_image_url);
  (p.gallery_images ?? []).forEach((u, i) => push("gallery", `gallery-${i}`, u));
  Object.entries(p.theme_images ?? {}).forEach(([k, u]) => push("theme", `theme-${k}`, u));
  return out;
}

export function photoCounts(p: PhotoSource): { total: number; unavailable: number } {
  const s = photoSlots(p);
  return { total: s.length, unavailable: s.filter((x) => x.unavailable).length };
}

export function photoCountText(unavailable: number, total: number): string {
  return unavailable === 1
    ? `1 de ${total} fotos está temporariamente indisponível`
    : `${unavailable} de ${total} fotos estão temporariamente indisponíveis`;
}

export function photoAriaLabel(index: number, total: number, unavailable: boolean): string {
  return `Foto ${index} de ${total}${unavailable ? ", temporariamente indisponível" : ""}`;
}

// Campos de foto no formato do formulário (mesma forma da hidratação da tela).
export function imageFieldsFromRecord<M extends { url: string } = { url: string }>(p: Record<string, unknown>) {
  const themes = (p.theme_images as Record<string, string> | null) ?? null;
  const media = (v: unknown): M[] =>
    Array.isArray(v) ? (v as M[]).filter((m) => m && typeof m.url === "string").slice(0, 8) : [];
  return {
    hero_image_url: (p.hero_image_url as string) ?? "",
    gallery_images: ((p.gallery_images as string[] | null) ?? []).slice(0, 4),
    theme_images: {
      checkin: themes?.checkin ?? "",
      residencia: themes?.residencia ?? "",
      faq: themes?.faq ?? "",
      explore: themes?.explore ?? "",
    },
    checkin_media: media(p.checkin_media),
    gate_media: media(p.gate_media),
    lock_media: media(p.lock_media),
    brand_logo_url: (p.brand_logo_url as string) ?? "",
  };
}

// Aplica só os campos de foto sobre o estado atual; todo o resto fica com a MESMA referência.
export function mergeImageFields<T extends Record<string, unknown>, M extends { url: string } = { url: string }>(
  current: T,
  fresh: Record<string, unknown>,
): T {
  return { ...current, ...imageFieldsFromRecord<M>(fresh) };
}

export function isPhotoConflict(e: unknown): boolean {
  const m = e instanceof Error ? e.message : typeof e === "string" ? e : "";
  return m.includes("foram alteradas por outra pessoa");
}

export type PhotoReloadResult = { status: "applied" | "failed" | "stale" | "other_property" };

// Recarrega as fotos. Nunca grava. Falha = nada muda. Resposta de uma chamada mais antiga que outra, ou de outro imóvel, é descartada.
export function createPhotoReloader(deps: {
  fetchFresh: (id: string) => Promise<{ property?: Record<string, unknown> | null } | null | undefined>;
  currentId: () => string;
  apply: (fresh: Record<string, unknown>) => void;
}) {
  let seq = 0;
  return async (id: string): Promise<PhotoReloadResult> => {
    const mine = ++seq;
    let res;
    try {
      res = await deps.fetchFresh(id);
    } catch {
      return { status: "failed" };
    }
    if (deps.currentId() !== id) return { status: "other_property" };
    if (mine !== seq) return { status: "stale" };
    const property = res?.property;
    if (!property || typeof property !== "object") return { status: "failed" };
    deps.apply(property);
    return { status: "applied" };
  };
}

const withoutImages = (json: string): string => {
  try {
    const o = JSON.parse(json) as Record<string, unknown>;
    for (const k of IMAGE_FIELDS) delete o[k];
    return JSON.stringify(o);
  } catch {
    return json;
  }
};

// Há edição não salva fora das fotos? Compara o que foi gravado por último com o formulário atual,
// ignorando os campos de foto (a recarga de fotos não conta como edição da pessoa).
export function hasUnsavedNonImageEdits(saved: Record<string, string> | null, current: Record<string, string>): boolean {
  if (!saved) return false;
  for (const k of Object.keys(current)) {
    const a = saved[k];
    const b = current[k];
    if (a === undefined) continue;
    if (k === "p" ? withoutImages(a) !== withoutImages(b) : a !== b) return true;
  }
  return false;
}

// Depois de recarregar as fotos, o "último gravado" da seção do imóvel passa a ter as fotos novas
// (assim o salvamento automático não enxerga a recarga como alteração).
export function rebaseSavedProperty(savedP: string, freshImages: ReturnType<typeof imageFieldsFromRecord>): string {
  try {
    return JSON.stringify({ ...(JSON.parse(savedP) as Record<string, unknown>), ...freshImages });
  } catch {
    return savedP;
  }
}
