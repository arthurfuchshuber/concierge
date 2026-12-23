/**
 * Leitura pura (testável) da página pública do anúncio do Airbnb.
 * Fonte: script `data-deferred-state-0` (JSON interno) + meta `og:title`.
 * Nada aqui faz rede; quem chama baixa o HTML.
 */

type PublicRoom = { room: string; beds: string };

/** Foto da galeria completa (`mediaTour`): URL original sem parâmetro de redimensionamento. */
export type PublicPhoto = { url: string; room: string | null; caption: string | null };
/** Comodidades na categoria oficial do anúncio, com as ausências declaradas (`available: false`). */
export type PublicAmenityCategory = { category: string; items: Array<{ name: string; available: boolean }> };
export type PublicCategoryRating = { category: string; rating: string };
/** Distribuição das avaliações por estrela (`percentage` de 0 a 100; `label` como o anúncio mostra). */
export type PublicRatingBucket = { stars: number; percentage: number; label: string };

export type PublicListing = {
  descriptions: string[];
  amenities: string[];
  unavailable: string[];
  /** Ex.: "Espaço inteiro: apartamento". */
  spaceType?: string | null;
  guests?: number | null;
  bedrooms?: number | null;
  beds?: number | null;
  bathrooms?: number | null;
  /** "Onde você vai dormir": um item por cômodo. */
  roomsBeds?: PublicRoom[];
  /** Regras estruturadas + orientações do anfitrião, uma por linha (formato do anúncio). */
  houseRules?: string | null;
  /** Segurança e propriedade, uma por linha. */
  safety?: string | null;
  cover?: string | null;
  /** Galeria completa por cômodo (`pdpPresentation.mediaTour.stops[].items[]`). */
  photos?: PublicPhoto[];
  /** Comodidades agrupadas (`pdpPresentation.amenities.seeAllAmenitiesGroups[]`). */
  amenityCategories?: PublicAmenityCategory[];
  latitude?: number | null;
  longitude?: number | null;
  isGuestFavorite?: boolean | null;
  categoryRatings?: PublicCategoryRating[];
  /** Nota média geral (1,00 a 5,00). `null` = o anúncio ainda não mostra nota. */
  rating?: number | null;
  /** Total de avaliações do anúncio. */
  reviewCount?: number | null;
  ratingDistribution?: PublicRatingBucket[];
  /** Destaques do anúncio (ex.: "Self check-in"). */
  highlights?: string[];
  /** Horário de silêncio declarado nas regras (ex.: "22:00 - 08:00"). */
  quietHours?: string | null;
  /** Tarefas da seção "Antes do checkout" das regras. */
  checkoutTasks?: string[];
  /** Rede/senha do Wi-Fi escritas em texto público (descrição ou regras), quando houver. */
  detectedWifi?: { ssid: string; password: string } | null;
};

const stripHtml = (h: string) =>
  h
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();

const num = (t: string): number | null => {
  const m = t.replace(",", ".").match(/(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : null;
};

/** Lê "3 hóspedes · 1 quarto · 2 camas · 1 banheiro" (pt/en/es) em contagens. */
export function parseCapacity(items: string[]): Pick<PublicListing, "guests" | "bedrooms" | "beds" | "bathrooms"> {
  const out: Pick<PublicListing, "guests" | "bedrooms" | "beds" | "bathrooms"> = {
    guests: null,
    bedrooms: null,
    beds: null,
    bathrooms: null,
  };
  for (const raw of items) {
    const t = raw.trim().toLowerCase();
    if (/h[oó]spede|guest|hu[eé]sped/.test(t)) out.guests ??= num(t);
    else if (/banheir|bath|baño|lavabo/.test(t)) out.bathrooms ??= /meio|half|medio/.test(t) && num(t) === null ? 0.5 : num(t);
    else if (/est[uú]dio|studio/.test(t) && out.bedrooms === null) out.bedrooms = 0;
    else if (/quarto|bedroom|dormit|habitaci/.test(t)) out.bedrooms ??= num(t);
    else if (/\bcamas?\b|\bbeds?\b/.test(t)) out.beds ??= num(t);
  }
  return out;
}

function ugc(v: any): string {
  if (!v) return "";
  if (typeof v === "string") return v;
  if (typeof v.text === "string") return v.text;
  const c = v.content ?? v;
  return String(c?.localizedStringWithTranslationPreference ?? c?.localizedString ?? c?.source ?? "");
}

function detailGroups(node: any): string {
  const lines: string[] = [];
  for (const g of node?.groupItems ?? []) {
    for (const it of g?.items ?? []) {
      const title = String(it?.title ?? "").trim();
      const desc = stripHtml(ugc(it?.description)).trim();
      if (it?.type === "HOUSE_RULES_ADDITIONAL_RULES") {
        if (desc) lines.push("Regras adicionais:", desc);
        continue;
      }
      if (title) lines.push(desc ? `${title}\n${desc}` : title);
    }
  }
  return lines.join("\n").trim();
}

function findPdp(root: any): any {
  let found: any = null;
  const walk = (n: any, d: number) => {
    if (found || !n || typeof n !== "object" || d > 12) return;
    if (n.pdpPresentation && typeof n.pdpPresentation === "object") {
      found = n.pdpPresentation;
      return;
    }
    for (const v of Array.isArray(n) ? n : Object.values(n)) walk(v, d + 1);
  };
  walk(root, 0);
  return found;
}

const MAX_PHOTOS = 200;
const arr = (v: unknown): any[] => (Array.isArray(v) ? v : []);
const txt = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : ugc(v)).replace(/\s+/g, " ").trim();
/** URL de foto em resolução original: só https, sem `im_w`/parâmetros de redimensionamento. */
export function originalPhotoUrl(raw: unknown): string | null {
  const u = typeof raw === "string" ? raw.replace(/&amp;/g, "&").trim() : "";
  if (!/^https:\/\/[^\s"'<>]+$/i.test(u)) return null;
  return u.replace(/\?.*$/, "");
}

/** Galeria completa por cômodo. Tolerante a variações de forma (items/mediaItems, uri/baseUrl/url). */
export function parseMediaTour(pdp: any): PublicPhoto[] {
  const out: PublicPhoto[] = [];
  const seen = new Set<string>();
  const push = (img: any, room: string | null) => {
    const url = originalPhotoUrl(img?.uri ?? img?.baseUrl ?? img?.url ?? img?.pictureUrl);
    if (!url || seen.has(url) || out.length >= MAX_PHOTOS) return;
    seen.add(url);
    const caption = txt(img?.caption ?? img?.accessibilityLabel ?? img?.altText) || null;
    out.push({ url, room, caption: caption ? caption.slice(0, 300) : null });
  };
  for (const stop of arr(pdp?.mediaTour?.stops)) {
    const room = txt(stop?.name ?? stop?.title).slice(0, 80) || null;
    for (const it of [...arr(stop?.items), ...arr(stop?.mediaItems)]) push(it?.image ?? it, room);
  }
  return out;
}

/** Comodidades na categoria oficial, com itens ausentes declarados. Itens repetidos na mesma categoria saem uma vez. */
export function parseAmenityGroups(pdp: any): PublicAmenityCategory[] {
  const out: PublicAmenityCategory[] = [];
  for (const g of arr(pdp?.amenities?.seeAllAmenitiesGroups)) {
    const category = txt(g?.title).slice(0, 80);
    if (!category) continue;
    const seen = new Set<string>();
    const items: Array<{ name: string; available: boolean }> = [];
    for (const it of [...arr(g?.items), ...arr(g?.amenities)]) {
      const name = txt(it?.title ?? it?.name).slice(0, 120);
      if (!name || seen.has(name)) continue;
      seen.add(name);
      items.push({ name, available: it?.available !== false });
    }
    if (items.length) out.push({ category, items });
  }
  return out;
}

const coord = (v: unknown, lim: number): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) && Math.abs(n) <= lim && n !== 0 ? n : null;
};

function parseRatings(q: any): PublicCategoryRating[] {
  const out: PublicCategoryRating[] = [];
  for (const r of arr(q?.categoryRatings)) {
    const category = txt(r?.label ?? r?.title ?? r?.localizedName ?? r?.category ?? r?.name).slice(0, 80);
    const rating = txt(r?.localizedRating ?? r?.rating ?? r?.value).slice(0, 20);
    if (category && rating) out.push({ category, rating });
  }
  return out;
}

const decimal = (v: unknown): number => {
  const m = txt(v).replace(",", ".").match(/^\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : NaN;
};

/** Nota média entre 1,00 e 5,00, com 2 casas; qualquer outra coisa (0, vazio, "Novo") = sem nota. */
function ratingAverage(...sources: unknown[]): number | null {
  for (const v of sources) {
    const n = decimal(v);
    if (Number.isFinite(n) && n >= 1 && n <= 5) return Math.round(n * 100) / 100;
  }
  return null;
}

/** Distribuição por estrela, da maior para a menor. O Airbnb manda `percentage` como fração (0,96) e `label` como a estrela ("5"). */
function parseRatingDistribution(node: unknown): PublicRatingBucket[] {
  const out: PublicRatingBucket[] = [];
  for (const r of arr(node)) {
    const label = txt(r?.label).slice(0, 40);
    const stars = decimal(label);
    const fraction = r?.percentage;
    if (!Number.isInteger(stars) || stars < 1 || stars > 5 || out.some((b) => b.stars === stars)) continue;
    if (typeof fraction !== "number" || !(fraction >= 0 && fraction <= 1)) continue;
    out.push({ stars, percentage: Math.round(fraction * 10_000) / 100, label });
  }
  return out.sort((a, b) => b.stars - a.stars);
}

const QUIET = /sil[eê]ncio|quiet hours|silencio/i;
const BEFORE_CHECKOUT = /antes (do|de fazer o) (check-?out|sair)|before (you leave|check-?out)|antes de salir|antes del check-?out/i;

/** Horário de silêncio e tarefas de "Antes do checkout" das regras do anúncio. */
export function parseRuleExtras(rules: any): { quietHours: string | null; checkoutTasks: string[] } {
  let quietHours: string | null = null;
  const tasks: string[] = [];
  for (const g of arr(rules?.groupItems)) {
    const groupTitle = txt(g?.title);
    const isCheckout = BEFORE_CHECKOUT.test(groupTitle);
    for (const it of arr(g?.items)) {
      const title = txt(it?.title);
      const desc = stripHtml(ugc(it?.description)).replace(/\s+/g, " ").trim();
      if (!quietHours && QUIET.test(title)) {
        const inTitle = title.replace(/^[^:]*sil[eê]ncio[^:]*:?/i, "").replace(/^quiet hours:?/i, "").trim();
        quietHours = (desc || inTitle || null)?.slice(0, 120) ?? null;
      }
      if (isCheckout && title) tasks.push((desc ? `${title}: ${desc}` : title).slice(0, 300));
    }
  }
  return { quietHours, checkoutTasks: [...new Set(tasks)].slice(0, 30) };
}

const WIFI_RE =
  /(?:wi-?fi|wireless|rede)(?:\s*\(?(?:rede|network|ssid|nome)\)?)?\s*[:=-]\s*["“]?([^\s"”/|,;]{2,64})["”]?\s*(?:[/|,;]|\n|\s)\s*(?:senha|password|pass|contrase[nñ]a|pw)\s*[:=-]\s*["“]?([^\s"”/|,;]{4,64})["”]?/i;

/** Palavras que aparecem depois de "Wi-Fi:"/"Senha:" em frases comuns e nunca são rede/senha reais. */
const WIFI_STOPWORDS =
  /^(dispon[ií]vel|gratuit[oa]|gr[aá]tis|r[aá]pid[oa]|inclus[oa]|incluíd[oa]|enviad[oa]|fornecid[oa]|ser[aá]|ser|no|na|nos|via|pelo|pela|com|de|do|da|e|em|available|free|fast|included|provided|sent|will|in|on|at|the|by|disponible|gratis|incluido|enviada|enviado|ilimitad[oa]|unlimited|fibra|fiber|mbps|\d+mbps|\d+\s*mega)$/i;

/** Detecção passiva de "Wi-Fi: <rede> / Senha: <senha>" em texto público. Nada é inventado: sem par completo, null. */
export function detectWifi(texts: Array<string | null | undefined>): { ssid: string; password: string } | null {
  for (const t of texts) {
    if (!t) continue;
    const m = WIFI_RE.exec(t);
    const ssid = m?.[1]?.trim().replace(/[.:]+$/, "");
    const password = m?.[2]?.trim().replace(/[.]+$/, "");
    if (ssid && password && !WIFI_STOPWORDS.test(ssid) && !WIFI_STOPWORDS.test(password)) return { ssid, password };
  }
  return null;
}

export function parsePublicListingHtml(html: string): PublicListing | null {
  const m = html.match(/<script id="data-deferred-state-0"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return null;
  let root: unknown;
  try {
    root = JSON.parse(m[1]!);
  } catch {
    /* silent — malformed state JSON returns null */
    return null;
  }
  const descriptions = new Set<string>();
  const amenities = new Set<string>();
  const unavailable = new Set<string>();
  const walk = (n: any, depth: number) => {
    if (!n || typeof n !== "object" || depth > 40) return;
    if (Array.isArray(n)) {
      for (const x of n) walk(x, depth + 1);
      return;
    }
    if (typeof n.htmlText === "string") {
      const t = stripHtml(n.htmlText);
      if (t.length > 20) descriptions.add(t);
    }
    if (typeof n.__typename === "string" && /Amenity/i.test(n.__typename) && typeof n.title === "string") {
      const label = [n.title, typeof n.subtitle === "string" && n.subtitle ? `(${n.subtitle})` : ""].join(" ").trim();
      (n.available === false ? unavailable : amenities).add(label);
    }
    for (const v of Object.values(n)) walk(v, depth + 1);
  };
  walk(root, 0);

  const pdp = findPdp(root) ?? {};
  const og = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1] ?? "";
  const overviewItems: string[] = Array.isArray(pdp.overview?.items) ? pdp.overview.items.map(String) : [];
  const capItems = overviewItems.length ? overviewItems : og.split("·").map((s) => s.trim());
  const cap = parseCapacity(capItems);
  if (cap.guests == null && typeof pdp.personCapacity === "number") cap.guests = pdp.personCapacity;

  const roomsBeds: PublicRoom[] = [];
  for (const st of pdp.sleepingArrangements?.stops ?? []) {
    const room = String(st?.name ?? "").trim();
    const beds = (st?.description?.descriptions ?? [])
      .map((d: any) => String(d?.text ?? "").trim())
      .filter(Boolean)
      .join(", ");
    if (room || beds) roomsBeds.push({ room: room.slice(0, 80), beds: beds.slice(0, 200) });
  }

  const spaceRaw = String(pdp.overview?.title ?? "").trim();
  const spaceType = spaceRaw ? spaceRaw.replace(/\s+(em|in|en)\s+[^:]+$/i, "").trim() : null;

  const coverRaw =
    html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)?.[1]?.replace(/&amp;/g, "&") ?? null;
  const cover = coverRaw && /^https:\/\//.test(coverRaw) ? coverRaw.replace(/\?im_w=\d+.*$/, "") : null;

  const photos = parseMediaTour(pdp);
  const amenityCategories = parseAmenityGroups(pdp);
  // Ausências declaradas nas categorias completam a lista de não oferecidas (sem repetir).
  for (const c of amenityCategories) for (const it of c.items) if (!it.available) unavailable.add(it.name);
  const loc = pdp.location ?? {};
  const latitude = coord(loc.latitude ?? loc.lat, 90);
  const longitude = coord(loc.longitude ?? loc.lng, 180);
  const quality = pdp.quality ?? {};
  const overall = quality.listingRatingStats?.overallRatingStats ?? {};
  const count = Number(overall.ratingCount);
  const highlights = [...new Set(arr(pdp.highlights).map((h: any) => txt(h?.title ?? h).slice(0, 120)).filter(Boolean))].slice(0, 20);
  const { quietHours, checkoutTasks } = parseRuleExtras(pdp.rules);
  const houseRules = detailGroups(pdp.rules) || null;

  return {
    descriptions: [...descriptions],
    amenities: [...amenities],
    unavailable: [...unavailable],
    spaceType: spaceType || null,
    ...cap,
    roomsBeds,
    houseRules,
    safety: detailGroups(pdp.safetyAndProperty) || null,
    cover: cover ?? photos[0]?.url ?? null,
    photos,
    amenityCategories,
    latitude: latitude != null && longitude != null ? latitude : null,
    longitude: latitude != null && longitude != null ? longitude : null,
    isGuestFavorite: typeof quality.isGuestFavorite === "boolean" ? quality.isGuestFavorite : null,
    categoryRatings: parseRatings(quality),
    rating: ratingAverage(overall.ratingAverage, pdp.reviews?.overallRating),
    reviewCount: Number.isInteger(count) && count > 0 ? count : null,
    ratingDistribution: parseRatingDistribution(quality.ratingDistribution),
    highlights,
    quietHours,
    checkoutTasks,
    detectedWifi: detectWifi([...descriptions, houseRules]),
  };
}
