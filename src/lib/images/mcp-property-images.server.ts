// H5.2 Onda 3B (L26): fotos do imóvel para aplicativos externos (MCP get_property).
// Decisão do titular (19/12): o app recebe links de 15 min (ou URL externa) e NUNCA o caminho interno; logo e mídias de
// acesso físico só informam se existem (booleanos). Só servidor. A identidade vem do contexto do MCP, nunca de argumento.
import {
  callerFromMcpCredential,
  parseImageReference,
  resolvePropertyImages,
  type ImageResolverPorts,
} from "./property-image-resolver.server";
import { collectLeaves, rebuild, type Leaf } from "./guide-images.server";
import type { ImagePortsClient } from "./property-image-ports.server";

type Json = string | number | boolean | null | Json[] | { [k: string]: Json };

export type McpPropertyImages = {
  images: { hero: string | null; gallery: Array<string | null>; theme: Json };
  // null = não deu para saber (falha de leitura); nunca revela o conteúdo.
  brand_logo_url_set: boolean | null;
  checkin_media_set: boolean | null;
  gate_media_set: boolean | null;
  lock_media_set: boolean | null;
};

const EMPTY: McpPropertyImages = {
  images: { hero: null, gallery: [], theme: null },
  brand_logo_url_set: null,
  checkin_media_set: null,
  gate_media_set: null,
  lock_media_set: null,
};

// Indicador de presença: existe ao menos uma referência de mídia RECONHECIDA e válida (mesmo analisador do resolvedor).
// Texto solto (legenda, descrição), URL insegura, storage:// malformado ou campo vazio não contam.
function present(v: unknown, origin: string): boolean {
  const leaves: Leaf[] = [];
  collectLeaves(v, ["v"], leaves);
  return leaves.some((l) => parseImageReference(l.value, origin) !== null);
}

async function canSee(userId: string, ownerId: string, propertyId: string, ports: ImageResolverPorts) {
  if (ownerId === userId) return true;
  return (await ports.userCanAccessProperty(userId, propertyId)) === true;
}

export async function resolveMcpPropertyImages(
  propertyId: string,
  credentialUserId: string | undefined,
  deps: { ports: ImageResolverPorts; client: ImagePortsClient },
): Promise<McpPropertyImages> {
  const caller = callerFromMcpCredential(credentialUserId);
  if (caller === null || !credentialUserId) return EMPTY;
  let record;
  try {
    record = await deps.ports.loadProperty(propertyId);
  } catch {
    return EMPTY;
  }
  if (!record || record.id !== propertyId) return EMPTY;

  const out: McpPropertyImages = { ...EMPTY, images: { hero: null, gallery: [], theme: null } };

  // Presença da logo e das mídias de acesso: lida só depois de confirmar que o usuário vê o imóvel; reduzida a booleano.
  try {
    if (await canSee(credentialUserId, record.owner_id, propertyId, deps.ports)) {
      const r = await deps.client
        .from("properties")
        .select("brand_logo_url, checkin_media, gate_media, lock_media")
        .eq("id", propertyId)
        .maybeSingle();
      if (!r.error && r.data) {
        out.brand_logo_url_set = present(r.data.brand_logo_url, deps.ports.supabaseOrigin);
        out.checkin_media_set = present(r.data.checkin_media, deps.ports.supabaseOrigin);
        out.gate_media_set = present(r.data.gate_media, deps.ports.supabaseOrigin);
        out.lock_media_set = present(r.data.lock_media, deps.ports.supabaseOrigin);
      }
    }
  } catch {
    // silent — sem leitura de presença, os indicadores ficam null (desconhecido)
  }

  const fields = { hero: record.hero_image_url, gallery: record.gallery_images, theme: record.theme_images };
  const leaves: Leaf[] = [];
  collectLeaves(fields.hero, ["hero"], leaves);
  collectLeaves(fields.gallery, ["gallery"], leaves);
  collectLeaves(fields.theme, ["theme"], leaves);
  const repl = new Map<string, string | null>();
  let results: Awaited<ReturnType<typeof resolvePropertyImages>> = leaves.map(() => null);
  if (leaves.length > 0) {
    try {
      const ports: ImageResolverPorts = {
        ...deps.ports,
        loadProperty: async (id) => (id === record.id ? record : null),
      };
      results = await resolvePropertyImages(
        leaves.map((l) => ({ propertyId: record.id, imageReference: l.value })),
        "integration",
        caller,
        ports,
      );
    } catch {
      results = leaves.map(() => null);
    }
  }
  leaves.forEach((l, i) => repl.set(JSON.stringify(l.path), results[i]?.url ?? null));
  const hero = rebuild(fields.hero, ["hero"], repl);
  const gallery = rebuild(fields.gallery, ["gallery"], repl);
  out.images = {
    hero: typeof hero === "string" ? hero : null,
    gallery: Array.isArray(gallery) ? gallery.map((g) => (typeof g === "string" ? g : null)) : [],
    theme: (rebuild(fields.theme, ["theme"], repl) ?? null) as Json,
  };
  return out;
}
