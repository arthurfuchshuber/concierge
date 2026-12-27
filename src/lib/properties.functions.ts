import { mustChangePasswordFromMetadata, PASSWORD_CHANGE_REQUIRED_MESSAGE } from "@/lib/password-change-gate";
import type { ScreenContext } from "@/lib/screen-routine";
import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { carryServerRoutes, type StoredRouteRow } from "@/lib/route-distance";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { cleanLocationText, normalizeParkingSpots } from "@/lib/property-location";
import { untypedTable } from "@/lib/untyped-table";
import { placePhotoParams } from "@/lib/place-photo-sign";
import { curationPropertyPatch, curationSectionAllowed } from "@/lib/property-curation";

const slugRe = /^[a-z0-9](?:[a-z0-9-]{1,60}[a-z0-9])?$/;

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    /* silent — malformed URL string returns false */
    return false;
  }
}

function normalizeHttpsInput(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const s = value.trim();
  if (!s) return null;
  if (/^https?:\/\//i.test(s)) return s.replace(/^http:\/\//i, "https://");
  if (s.startsWith("/")) return s;
  return `https://${s.replace(/^\/+/, "")}`;
}

// H5.2 Onda 4: o editor devolve fotos de armazenamento como alça opaca (`...#h5=<alça>` ou `h5img:<alça>`); o servidor a troca
// pela referência original antes de gravar (ver editor-images.server.ts). Aqui só deixamos passar o formato.
const EDITOR_UNAVAILABLE = /^h5img:[A-Za-z0-9_-]{20,2000}$/;
// Também passam sem reescrita a referência canônica (`storage://`) e a rota própria das fotos do Google; quem decide se podem
// ser gravadas é `normalizeImageRefForWrite`.
const isInternalImageRef = (v: string) => EDITOR_UNAVAILABLE.test(v) || v.startsWith("storage://") || placePhotoParams(v) !== null;
const keepEditorHandle = (v: unknown) =>
  typeof v === "string" && isInternalImageRef(v.trim()) ? v.trim() : normalizeHttpsInput(v);

const HttpsUrlRequired = z.preprocess(
  normalizeHttpsInput,
  z.string().trim().url().max(2048).refine(isHttpsUrl, "Use um link HTTPS válido"),
);

const HttpsUrl = z.preprocess(
  normalizeHttpsInput,
  z.string().trim().url().max(2048).refine(isHttpsUrl, "Use um link HTTPS válido").optional().nullable(),
);

// Mesma regra de HttpsUrl, mais a alça de foto indisponível do editor.
const EditorImageUrl = z.preprocess(
  keepEditorHandle,
  z.string().trim().max(2048).refine((v) => isInternalImageRef(v) || (z.string().url().safeParse(v).success && isHttpsUrl(v)), "Use um link HTTPS válido").optional().nullable(),
);
const EditorImageUrlRequired = z.preprocess(
  keepEditorHandle,
  z.string().trim().max(2048).refine((v) => isInternalImageRef(v) || (z.string().url().safeParse(v).success && isHttpsUrl(v)), "Use um link HTTPS válido"),
);

// Aceita URL HTTPS absoluta OU caminho relativo interno (ex.: /api/public/place-photo?...)
// usado para fotos do Google Places servidas via proxy do próprio app.
const ImageUrl = z.preprocess(
  normalizeHttpsInput,
  z
    .string()
    .trim()
    .max(2048)
    .refine(
      (v) => v.startsWith("/") || isHttpsUrl(v),
      "Use um link HTTPS válido ou um caminho interno (/api/...)",
    )
    .optional()
    .nullable(),
);

const PropertyInput = z.object({
  name: z.string().trim().min(1).max(120),
  tagline: z.string().trim().max(200).optional().nullable(),
  // "Descrição curta" em texto livre (separada de `tagline`, que é o seletor
  // fixo "Tipo do guia" — ver migration 20260903050000). Faltava aqui: o
  // campo existia no formulário e era preenchido pela importação do Airbnb,
  // mas como este schema valida tudo que chega em upsertProperty e descarta
  // qualquer chave que não reconhece, o valor nunca chegava a ser salvo —
  // bug encontrado e corrigido em 03/09/2026.
  short_description: z.string().trim().max(600).optional().nullable(),
  slug: z.string().regex(slugRe, "Slug inválido (use letras minúsculas, números e hífens)"),
  hero_image_url: EditorImageUrl,
  // Sem default: campo ausente = não tocar (H5.2 Onda 4); lista vazia enviada = remoção explícita.
  gallery_images: z.array(EditorImageUrlRequired).max(4).optional(),
  theme_images: z.object({
    checkin: EditorImageUrl,
    residencia: EditorImageUrl,
    faq: EditorImageUrl,
    explore: EditorImageUrl,
  }).partial().optional(),
  marketplace_links: z.array(z.object({
    label: z.string().trim().min(1).max(120),
    url: HttpsUrlRequired,
    description: z.string().trim().max(280).optional().nullable(),
  })).max(20).default([]),
  address: z.string().max(500).optional().nullable(),
  maps_url: HttpsUrl,
  garage_maps_url: HttpsUrl,
  // Local dentro do prédio (01/10/2026). SEM `.default(...)` de propósito: quem
  // salva sem enviar esses campos (importações, sincronizações) não pode
  // zerar o condomínio de um imóvel.
  in_condominium: z.boolean().optional(),
  apartment_number: z.string().trim().max(40).optional().nullable(),
  apartment_floor: z.string().trim().max(40).optional().nullable(),
  parking_spots: z.array(z.string().trim().max(40)).max(10).optional(),
  has_elevator: z.boolean().optional().nullable(),
  lat: z.number().optional().nullable(),
  lng: z.number().optional().nullable(),
  city: z.string().max(120).optional().nullable(),
  state: z.string().max(60).optional().nullable(),
  country: z.string().max(120).optional().nullable(),
  checkin_time: z.string().max(8).optional().nullable(),
  checkin_time_max: z.string().max(8).optional().nullable(),
  checkin_note: z.string().max(1000).optional().nullable(),
  checkout_time: z.string().max(8).optional().nullable(),
  checkout_time_min: z.string().max(8).optional().nullable(),
  checkout_note: z.string().max(1000).optional().nullable(),
  lock_code: z.string().max(40).optional().nullable(),
  lock_label: z.string().max(40).optional().nullable(),
  gate_code: z.string().max(40).optional().nullable(),
  gate_label: z.string().max(40).optional().nullable(),
  access_codes_pin: z.string().max(20).optional().nullable(),
  address_note: z.string().max(1000).optional().nullable(),
  checkin_instructions: z.string().max(3000).optional().nullable(),
  checkout_instructions: z.string().max(3000).optional().nullable(),
  house_rules: z.string().max(3000).optional().nullable(),
  checkin_media: z.array(z.object({
    url: EditorImageUrlRequired,
    type: z.enum(["image", "video"]),
  })).max(8).optional(),
  gate_instructions: z.string().max(3000).optional().nullable(),
  gate_media: z.array(z.object({
    url: EditorImageUrlRequired,
    type: z.enum(["image", "video"]),
  })).max(8).optional(),
  gate_video_url: HttpsUrl,
  lock_instructions: z.string().max(3000).optional().nullable(),
  lock_media: z.array(z.object({
    url: EditorImageUrlRequired,
    type: z.enum(["image", "video"]),
  })).max(8).optional(),
  lock_video_url: HttpsUrl,
  wifi_ssid: z.string().max(64).optional().nullable(),
  wifi_password: z.string().max(64).optional().nullable(),
  host_name: z.string().max(120).optional().nullable(),
  host_phone: z.string().max(40).optional().nullable(),
  brand_name: z.string().max(120).optional().nullable(),
  brand_logo_url: EditorImageUrl,
  access_mode: z.enum(["public", "pin"]).default("public"),
  pin_code: z.string().max(20).optional().nullable(),
  pin_expires_at: z.string().datetime().optional().nullable(),
  default_language: z.enum(["pt", "en"]).default("pt"),
  guide_theme: z.enum(["dark", "light"]).default("dark"),
  published: z.boolean().default(true),
  // Regra do titular: nenhum guia abre sem identificação; o valor recebido nunca desliga a trava.
  require_access_gate: z.boolean().default(true).transform(() => true),
  collect_arrival_time: z.enum(["off", "optional", "required"]).default("off"),
  collect_vehicles: z.enum(["off", "optional", "required"]).default("off"),
  vehicles_max: z.number().int().min(0).max(10).default(2),
  collect_document: z.enum(["off", "optional", "required"]).default("off"),
  document_scope: z.enum(["main", "all"]).default("main"),
  airbnb_listing_url: HttpsUrl,
  property_type_id: z.string().uuid().optional().nullable(),
  // Proprietário (property_owners) ao qual este imóvel pertence — regra:
  // "sem imóvel [vinculado a um proprietário], sem guia". Validado no
  // handler de upsertProperty (ver checagem abaixo).
  owner_contact_id: z.string().uuid().optional().nullable(),
  // Valores fixos de limpeza (em centavos) e período estimado (em minutos,
  // múltiplos de 30) — quadrante exclusivo "Custos e Duração da Limpeza",
  // separado da Identificação do imóvel. Opcionais: nem todo imóvel tem
  // valor/tempo combinado ainda. Cada tipo de limpeza tem seu próprio
  // prazo estimado (uma completa costuma levar mais tempo que uma normal).
  cleaning_price_normal_cents: z.number().int().min(0).max(100_000_00).optional().nullable(),
  cleaning_price_full_cents: z.number().int().min(0).max(100_000_00).optional().nullable(),
  cleaning_duration_normal_minutes: z.number().int().min(30).max(480).multipleOf(30).optional().nullable(),
  cleaning_duration_full_minutes: z.number().int().min(30).max(480).multipleOf(30).optional().nullable(),
  // Campos "ampliados" da importação/sincronização do Airbnb (só leitura na
  // tela — ver aba Airbnb). Mesmo bug do `short_description` acima: existiam
  // no formulário e no botão "Importar", mas por faltarem aqui eram
  // descartados antes de chegar ao banco em qualquer salvamento que passasse
  // por este schema (o botão "Importar" + autosave). A sincronização diária
  // (refreshStaleAirbnbListings) não é afetada por este bug porque grava
  // direto na tabela, sem passar por aqui — corrigido em 03/09/2026.
  airbnb_rating: z.number().min(0).max(5).optional().nullable(),
  airbnb_guest_count: z.number().int().min(0).max(200).optional().nullable(),
  airbnb_bedroom_count: z.number().int().min(0).max(200).optional().nullable(),
  airbnb_bed_count: z.number().int().min(0).max(200).optional().nullable(),
  airbnb_bathroom_count: z.number().min(0).max(200).optional().nullable(),
  airbnb_description_full: z.string().max(20_000).optional().nullable(),
  airbnb_rooms_beds: z
    .array(z.object({ room: z.string().max(120), beds: z.string().max(200) }))
    .max(50)
    .optional()
    .default([]),
  airbnb_amenities: z
    .array(
      z.object({
        name: z.string().max(120),
        available: z.boolean(),
        // Categoria/grupo da comodidade (ex.: "Banheiro", "Quarto e
        // lavanderia") — pedido do cliente em 03/09/2026 pra exibir as
        // comodidades separadas por cômodo/seção, igual ao modal "Mostrar
        // todas as comodidades" do próprio anúncio. Opcional: nem todo
        // anúncio agrupa (alguns mostram lista única, sem categoria).
        category: z.string().max(120).optional().nullable(),
      }),
    )
    .max(300)
    .optional()
    .default([]),
  airbnb_house_rules: z.string().max(10_000).optional().nullable(),
  airbnb_cancellation_policy: z.string().max(10_000).optional().nullable(),
  airbnb_safety_info: z.string().max(10_000).optional().nullable(),
});

// Recomendações chegam de várias fontes (Google, IA, Airbnb, edição manual).
// Um número com casas decimais, um texto longo demais ou um tipo novo não
// podem travar o salvamento do guia inteiro: normaliza antes de validar.
const toNum = (v: unknown) => {
  if (v === "" || v == null) return null;
  const n = typeof v === "string" ? Number(v.replace(",", ".")) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};
const toInt = (v: unknown) => { const n = toNum(v); return n == null ? null : Math.round(n); };
const clip = (max: number) => (v: unknown) => (typeof v === "string" ? v.slice(0, max) : v);
const REC_TYPES = ["restaurant","bar","cafe","beach","attraction","market","pharmacy","park","nightlife","shopping","other"] as const;
const RecInput = z.object({
  scope: z.preprocess((v) => (v === "city" ? "city" : "nearby"), z.enum(["nearby", "city"])),
  type: z.preprocess((v) => ((REC_TYPES as readonly unknown[]).includes(v) ? v : "other"), z.enum(REC_TYPES)),
  name: z.preprocess((v) => (typeof v === "string" ? v.trim().slice(0, 200) : v), z.string().min(1, "Toda recomendação precisa de um nome").max(200)),
  category: z.preprocess(clip(80), z.string().max(80).optional().nullable()),
  rating: z.preprocess((v) => { const n = toNum(v); return n == null ? null : Math.min(5, Math.max(0, n)); }, z.number().min(0).max(5).optional().nullable()),
  user_ratings_total: z.preprocess((v) => { const n = toInt(v); return n == null ? null : Math.max(0, n); }, z.number().int().min(0).max(10_000_000).optional().nullable()),
  distance_text: z.preprocess(clip(80), z.string().max(80).optional().nullable()),
  distance_meters: z.preprocess(toInt, z.number().int().optional().nullable()),
  drive_minutes: z.preprocess(toInt, z.number().int().optional().nullable()),
  walk_minutes: z.preprocess(toInt, z.number().int().optional().nullable()),
  opening_hours: z.preprocess(
    (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 14).map((x: string) => x.slice(0, 200)) : v),
    z.array(z.string().max(200)).max(14).optional().nullable(),
  ),

  note: z.preprocess(clip(1000), z.string().max(1000).optional().nullable()),
  image_url: z.preprocess((v) => { const r = ImageUrl.safeParse(v); return r.success ? v : null; }, ImageUrl),
  maps_url: z.preprocess((v) => { const r = HttpsUrl.safeParse(v); return r.success ? v : null; }, HttpsUrl),
  place_id: z.preprocess(clip(200), z.string().max(200).optional().nullable()),
});

export const listMyProperties = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context;
    const { enforce } = await import("@/lib/permissions/permission.enforce.server");
    await enforce(userId, "imoveis.read");
    {
      const claims = (context as { claims?: { user_metadata?: Record<string, unknown>; app_metadata?: Record<string, unknown> } }).claims;
      if (mustChangePasswordFromMetadata(claims)) throw new Error(PASSWORD_CHANGE_REQUIRED_MESSAGE);
    }
    // CRÍTICO: filtrar explicitamente por owner_id do próprio usuário.
    // Sem este filtro, a RLS `user_can_access_property` também autoriza
    // propriedades de contas onde ele é membro — vazando guias de outras
    // contas quando nenhum "cliente" está selecionado no switcher.
    const { data, error } = await context.supabase
      .from("properties")
      .select("id, slug, name, tagline, hero_image_url, access_mode, pin_expires_at, published, city, country, address, lat, lng, updated_at, wifi_ssid, checkin_time, checkout_time, owner_contact_id")
      .eq("owner_id", userId)
      .is("archived_at", null)
      .order("updated_at", { ascending: false });
    if (error) throw (await import("@/lib/db-errors.server")).safeDbError("properties", error);
    const { stripPhotosAddHasHero } = await import("@/lib/images/has-hero.server");
    const signed = stripPhotosAddHasHero(data ?? [], new URL(process.env.SUPABASE_URL ?? "").origin);
    const { attachOwnerNames } = await import("@/lib/property-owner-names.server");
    return await attachOwnerNames(context.supabase as never, signed);
  });

// Lista as propriedades de uma conta específica que o usuário atual pode
// acessar via `account_members` (RLS `user_can_access_property` autoriza).
// Diferente de `adminListUserPropertiesFull`, não exige papel de admin SaaS —
// serve para atendentes/owners convidados navegando entre contas.
export const parseListPropertiesForAccount = (i: unknown) => z.object({ ownerId: z.string().uuid() }).parse(i);
export const listPropertiesForAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseListPropertiesForAccount)
  .handler(async ({ data, context }) => runListPropertiesForAccount(data, context));

/** Corpo da rotina acima, fora do server function para a API do ConciergeIA chamar a MESMA rotina da tela. */
export const runListPropertiesForAccount = createServerOnlyFn(async (data: ReturnType<typeof parseListPropertiesForAccount>, context: ScreenContext) => {
    const { enforce } = await import("@/lib/permissions/permission.enforce.server");
    await enforce(context.userId, "imoveis.read");
    const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
    const accountId = await resolveAuthorizedAccountOwnerId(
      context.supabase,
      context.userId,
      data.ownerId,
    );
    const { data: rows, error } = await context.supabase
      .from("properties")
      .select("id, slug, name, tagline, hero_image_url, access_mode, pin_expires_at, published, city, country, address, lat, lng, updated_at, wifi_ssid, checkin_time, checkout_time, owner_contact_id")
      .eq("owner_id", accountId)
      .is("archived_at", null)
      .order("updated_at", { ascending: false });
    if (error) throw (await import("@/lib/db-errors.server")).safeDbError("properties", error);
    // Recorte por residências atendidas: sem vínculo, a lista fica vazia.
    const { visiblePropertyIds } = await import("@/lib/permissions/property-scope.server");
    const allowed = await visiblePropertyIds(context.userId);
    const visible =
      allowed === null ? (rows ?? []) : (rows ?? []).filter((r) => allowed.includes(r.id));
    const { stripPhotosAddHasHero } = await import("@/lib/images/has-hero.server");
    const signed = stripPhotosAddHasHero(visible, new URL(process.env.SUPABASE_URL ?? "").origin);
    const { attachOwnerNames } = await import("@/lib/property-owner-names.server");
    return await attachOwnerNames(context.supabase as never, signed);
  });

// Versão leve: apenas os campos necessários para seleção de imóveis em UIs
// como o CopyRecsDialog. Não carrega imagens assinadas, reduz payload.
export const listMyPropertiesBrief = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context;
    {
      const claims = (context as { claims?: { user_metadata?: Record<string, unknown>; app_metadata?: Record<string, unknown> } }).claims;
      if (mustChangePasswordFromMetadata(claims)) throw new Error(PASSWORD_CHANGE_REQUIRED_MESSAGE);
    }
    const { data, error } = await context.supabase
      .from("properties")
      .select("id, name, city, published")
      .eq("owner_id", userId)
      .order("name", { ascending: true });
    if (error) throw (await import("@/lib/db-errors.server")).safeDbError("properties", error);
    return (data ?? []) as Array<{ id: string; name: string; city: string | null; published: boolean }>;
  });

const BulkPatch = z.object({
  checkin_time: z.string().max(8).optional(),
  checkin_time_max: z.string().max(8).optional(),
  checkin_note: z.string().max(1000).optional(),
  checkout_time: z.string().max(8).optional(),
  checkout_time_min: z.string().max(8).optional(),
  checkout_note: z.string().max(1000).optional(),
  address_note: z.string().max(1000).optional(),
  checkin_instructions: z.string().max(3000).optional(),
  checkout_instructions: z.string().max(3000).optional(),
  gate_code: z.string().max(40).optional(),
  gate_label: z.string().max(40).optional(),
  gate_instructions: z.string().max(3000).optional(),
  lock_code: z.string().max(40).optional(),
  lock_label: z.string().max(40).optional(),
  lock_instructions: z.string().max(3000).optional(),
  access_codes_pin: z.string().max(20).optional(),
  wifi_ssid: z.string().max(64).optional(),
  wifi_password: z.string().max(64).optional(),
  host_name: z.string().max(120).optional(),
  host_phone: z.string().max(40).optional(),
  brand_name: z.string().max(120).optional(),
  brand_logo_url: EditorImageUrl,
  guide_theme: z.enum(["dark", "light"]).optional(),
  // Regras do espaço
  house_rules: z.string().max(3000).optional(),
  // Endereço e localização
  address: z.string().max(500).optional(),
  maps_url: HttpsUrl.optional(),
  garage_maps_url: HttpsUrl.optional(),
  // Local dentro do prédio (01/10/2026) — NÃO são exclusivos de cada residência
  // no sentido de `PER_PROPERTY_FIELDS`: o pedido é poder igualar em massa
  // (mesmo andar, elevador…). Valores diferentes entre os guias chegam vazios
  // ao popup e só gravam o que for editado.
  in_condominium: z.boolean().optional(),
  apartment_number: z.string().max(40).optional(),
  apartment_floor: z.string().max(40).optional(),
  parking_spots: z.array(z.string().max(40)).max(10).optional(),
  has_elevator: z.boolean().nullable().optional(),
  city: z.string().max(120).optional(),
  state: z.string().max(60).optional(),
  country: z.string().max(120).optional(),
  // Tipo do guia
  default_language: z.enum(["pt", "en"]).optional(),
  published: z.boolean().optional(),
  // Modo de acesso
  access_mode: z.enum(["public", "pin"]).optional(),
  pin_code: z.string().max(20).optional(),
  require_access_gate: z.boolean().optional(),
  collect_arrival_time: z.enum(["off", "optional", "required"]).optional(),
  collect_vehicles: z.enum(["off", "optional", "required"]).optional(),
  vehicles_max: z.number().int().min(0).max(10).optional(),
  collect_document: z.enum(["off", "optional", "required"]).optional(),
  document_scope: z.enum(["main", "all"]).optional(),
  // Identificação do imóvel
  property_type_id: z.string().uuid().optional(),
  // Proprietário: normalmente travado (só via "Transferir", com confirmação
  // explícita) — liberado aqui a pedido explícito do cliente para a edição em
  // massa. A validação de que o proprietário pertence à conta de CADA imóvel
  // selecionado roda no handler abaixo, não fica só a cargo do zod.
  owner_contact_id: z.string().uuid().optional(),
  // Custos e Duração da Limpeza — nullable: "sem valor definido" é um estado
  // válido (mesma semântica do editor individual), então o campo pode ser
  // explicitamente limpo em vez de forçar 0.
  cleaning_price_normal_cents: z.number().int().min(0).max(100_000_00).nullable().optional(),
  cleaning_price_full_cents: z.number().int().min(0).max(100_000_00).nullable().optional(),
  cleaning_duration_normal_minutes: z.number().int().min(30).max(480).multipleOf(30).nullable().optional(),
  cleaning_duration_full_minutes: z.number().int().min(30).max(480).multipleOf(30).nullable().optional(),
}).strict();

/**
 * Campos que são EXCLUSIVOS de cada residência (senhas, Wi-Fi, endereço, links
 * de mapa). Aplicá-los em vários guias de uma vez faria um imóvel receber o
 * código de outro — por isso são bloqueados quando há mais de um selecionado.
 */
export const PER_PROPERTY_FIELDS = [
  "gate_code", "lock_code", "access_codes_pin", "pin_code",
  "wifi_ssid", "wifi_password",
  "address", "maps_url", "garage_maps_url",
] as const;

const BulkListsInput = z.object({
  manual: z.array(z.object({
    title: z.string().min(1).max(120),
    description: z.string().max(300).optional().nullable(),
    body: z.string().max(4000).optional().nullable(),
  })).max(40).optional(),
  emergency: z.array(z.object({
    label: z.string().min(1).max(120),
    number: z.string().min(1).max(40),
  })).max(20).optional(),
  faqs: z.array(z.object({
    question: z.string().min(1).max(200),
    answer: z.string().min(1).max(2000),
    tags: z.array(z.string().max(40)).max(8).default([]),
  })).max(40).optional(),
  checkout: z.array(z.object({
    label: z.string().min(1).max(200),
  })).max(40).optional(),
  // Detalhamento do Imóvel: bulk edit só cobre título + texto (sem
  // imagens/áudio — mesma simplificação já aplicada ao Manual da casa acima).
  property_details: z.array(z.object({
    title: z.string().max(160).optional().nullable(),
    content: z.string().max(40000),
  })).max(60).optional(),
}).strict();

// Retorna o conteúdo atual dos guias selecionados para exibir preview
// no popup de edição em massa (valores por guia + contagem de listas).
export const parseBulkFetchProperties = (i: unknown) =>
    z.object({ ids: z.array(z.string().uuid()).min(1).max(200) }).parse(i);
export const bulkFetchProperties = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseBulkFetchProperties)
  .handler(async ({ data, context }) => runBulkFetchProperties(data, context));

/** Corpo da rotina acima, fora do server function para a API do ConciergeIA chamar a MESMA rotina da tela. */
export const runBulkFetchProperties = createServerOnlyFn(async (data: ReturnType<typeof parseBulkFetchProperties>, context: ScreenContext) => {
    const sb = context.supabase;
    const cols = [
      "id","name",
      ...Object.keys(BulkPatch.shape),
    ].join(",");
    const q = await sb
      .from("properties")
      .select(cols)
      .in("id", data.ids);
    if (q.error) throw (await import("@/lib/db-errors.server")).safeDbError("properties", q.error);
    const rows = (q.data ?? []) as unknown as Array<{ id: string; name: string } & Record<string, string | number | boolean | null>>;
    const propIds = rows.map((r) => r.id);
    const [manual, emerg, faqs, checkout, details] = await Promise.all([
      sb.from("property_manual_items").select("property_id,title,description,body,position").in("property_id", propIds).order("position"),
      sb.from("property_emergency_contacts").select("property_id,label,number,position").in("property_id", propIds).order("position"),
      sb.from("property_faqs").select("property_id,question,answer,tags,position").in("property_id", propIds).order("position"),
      sb.from("property_checkout_items").select("property_id,label,position").in("property_id", propIds).order("position"),
      sb.from("property_details").select("property_id,title,content,position").in("property_id", propIds).order("position"),
    ]);
    for (const result of [manual, emerg, faqs, checkout, details]) {
      if (result.error) throw (await import("@/lib/db-errors.server")).safeDbError("properties", result.error);
    }
    function tally(arr: unknown): Record<string, number> {
      const m: Record<string, number> = {};
      for (const r of (arr as { property_id: string }[] | null) ?? [])
        m[r.property_id] = (m[r.property_id] ?? 0) + 1;
      return m;
    }
    return {
      properties: rows,
      listCounts: {
        manual: tally(manual.data),
        emergency: tally(emerg.data),
        faqs: tally(faqs.data),
        checkout: tally(checkout.data),
        property_details: tally(details.data),
      },
      listItems: {
        manual: manual.data ?? [],
        emergency: emerg.data ?? [],
        faqs: faqs.data ?? [],
        checkout: checkout.data ?? [],
        property_details: details.data ?? [],
      },
    };
  });

export const parseBulkUpdateProperties = (i: unknown) =>
    z.object({
      ids: z.array(z.string().uuid()).min(1).max(200),
      patch: BulkPatch,
      lists: BulkListsInput.optional(),
      mode: z.enum(["overwrite", "fill-empty"]).default("overwrite"),
    }).parse(i);
export const bulkUpdateProperties = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseBulkUpdateProperties)
  .handler(async ({ data, context }) => runBulkUpdateProperties(data, context));

async function bulkLogoForWrite(ids: string[], value: string, userId: string): Promise<string> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { createImageResolverPorts } = await import("@/lib/images/property-image-ports.server");
  const { reconcileEditorImages, tokenlessImageUrl, EditorImageError } = await import("@/lib/images/editor-images.server");
  const ports = createImageResolverPorts(supabaseAdmin as never, { supabaseOrigin: new URL(process.env.SUPABASE_URL ?? "").origin });
  const { data: rows, error } = await supabaseAdmin.from("properties").select("id, owner_id, brand_logo_url").in("id", ids);
  if (error || (rows ?? []).length !== new Set(ids).size)
    throw new Error("Não foi possível salvar as fotos. Recarregue a página e tente de novo.");
  const ownersOf = new Map<string, Promise<readonly string[]>>();
  const results = new Set<string>();
  try {
    for (const r of rows as Array<{ id: string; owner_id: string; brand_logo_url: string | null }>) {
      // Sem a lista de membros, só a pasta do dono.
      if (!ownersOf.has(r.owner_id)) ownersOf.set(r.owner_id, ports.allowedImageOwners(r.id).catch(() => []));
      const fixed = reconcileEditorImages(
        { brand_logo_url: value },
        {
          userId,
          propertyId: r.id,
          stored: { brand_logo_url: r.brand_logo_url },
          allowedOwners: [r.owner_id, ...(await ownersOf.get(r.owner_id)!)],
          origin: ports.supabaseOrigin,
          now: Date.now(),
        },
      );
      results.add(tokenlessImageUrl(String(fixed.brand_logo_url), ports.supabaseOrigin));
    }
  } catch (e) {
    if (e instanceof EditorImageError) throw new Error(e.message);
    throw e;
  }
  // Um valor só para o lote: a forma antiga guardada em algum imóvel (com token, `public/`) nunca se espalha para os outros.
  if (results.size !== 1) throw new Error("Não foi possível salvar as fotos. Recarregue a página e tente de novo.");
  return [...results][0]!;
}

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runBulkUpdateProperties = createServerOnlyFn(async (data: ReturnType<typeof parseBulkUpdateProperties>, context: ScreenContext) => {
    const { enforce } = await import("@/lib/permissions/permission.enforce.server");
    await enforce(context.userId, "imoveis.bulk-edit", { resource: null });
    const sb = context.supabase;
    {
      // ESCOPO DO LOTE (Fase 47, 13/12/2026): todo id precisa existir e ser editável pelo usuário (titular, ou
      // membro ativo que enxerga AQUELE imóvel). Um único id fora do escopo recusa a transação inteira; antes, o
      // RLS só pulava em silêncio os imóveis alheios. Administrador do SaaS sem vínculo continua somente leitura.
      const scope = await import("@/lib/tenant-scope.server");
      await scope.assertPropertiesWritable(await scope.tenantScopeFromContext(context), data.ids);
    }
    // M7.5.76: TUDO OU NADA. O banco grava os imóveis permitidos e pula os outros sem erro; por isso o conjunto inteiro é
    // conferido antes da primeira gravação. A contagem de linhas, adiante, fica como segunda rede.
    const ownerOnlyLists = ["manual", "emergency", "faqs", "checkout"] as const;
    if (Object.keys(data.patch).length > 0 || ownerOnlyLists.some((k) => (data.lists as Record<string, unknown> | undefined)?.[k] !== undefined))
      await (await import("@/lib/confirmed-write")).assertCanEditProperties(sb, context.userId, data.ids);
    const patch: Record<string, unknown> = Object.fromEntries(
      Object.entries(data.patch).map(([k, v]) => [k, v === "" ? null : v]),
    );

    // Regra do titular: nenhum guia abre sem identificação; a edição em massa nunca desliga a trava.
    if ("require_access_gate" in patch) patch.require_access_gate = true;
    for (const k of ["apartment_number", "apartment_floor"] as const) {
      if (typeof patch[k] === "string") patch[k] = cleanLocationText(patch[k] as string);
    }
    if (Array.isArray(patch.parking_spots)) patch.parking_spots = normalizeParkingSpots(patch.parking_spots as string[]);

    // Proprietário: normalmente só muda via "Transferir" (fluxo dedicado, com
    // confirmação explícita) — liberado na edição em massa a pedido do
    // cliente, mas continua validando que o proprietário escolhido pertence à
    // MESMA conta de cada imóvel selecionado. Sem isso, seria possível
    // vincular imóveis à conta errada por engano num lote grande.
    if (typeof patch.owner_contact_id === "string") {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const targets = await sb.from("properties").select("id, owner_id").in("id", data.ids);
      if (targets.error) throw (await import("@/lib/db-errors.server")).safeDbError("properties", targets.error);
      const accountOwnerIds = Array.from(
        new Set((targets.data ?? []).map((r) => (r as { owner_id: string }).owner_id)),
      );
      const { data: ownerRow, error: ownerErr } = await supabaseAdmin
        .from("property_owners")
        .select("id, account_owner_id")
        .eq("id", patch.owner_contact_id)
        .eq("status", "active")
        .maybeSingle();
      if (ownerErr) throw new Error("Não foi possível validar o proprietário selecionado.");
      if (!ownerRow || accountOwnerIds.some((oid) => oid !== (ownerRow as { account_owner_id: string }).account_owner_id)) {
        throw new Error(
          "Proprietário inválido ou não pertence à conta de um ou mais guias selecionados. Selecione um proprietário cadastrado em Proprietários.",
        );
      }
    }

    // Logo (H5.1): mesma regra do editor. Foto do armazenamento entra sem token e só da pasta do dono/membro de CADA imóvel.
    if (typeof patch.brand_logo_url === "string")
      patch.brand_logo_url = await bulkLogoForWrite(data.ids, patch.brand_logo_url, context.userId);

    // Publicar só é permitido com todos os campos obrigatórios preenchidos.
    if (patch.published === true) {
      const { PUBLISH_REQUIRED_COLUMNS, missingPublishFields, publishBlockMessage } = await import(
        "@/lib/publish-requirements"
      );
      const cols = Array.from(new Set(["id", "name", ...PUBLISH_REQUIRED_COLUMNS])).join(",");
      const chk = await sb.from("properties").select(cols).in("id", data.ids);
      if (chk.error) throw (await import("@/lib/db-errors.server")).safeDbError("properties", chk.error);
      for (const row of (chk.data ?? []) as unknown as Array<Record<string, unknown>>) {
        const merged = { ...row, ...patch };
        const missing = missingPublishFields(merged);
        if (missing.length > 0) {
          throw new Error(publishBlockMessage(missing, row.name as string | null));
        }
      }
    }

    // O popup só envia os campos realmente editados naquele momento; nada é
    // gravado em lote sem interação direta do usuário.

    const patchKeys = Object.keys(patch);
    const updatedSet = new Set<string>();
    const propertyUpdatedSet = new Set<string>();
    /** Campos de fato gravados em cada imóvel. */
    const writtenKeys = new Map<string, Set<string>>();
    const written = (id: string, ...keys: string[]) => writtenKeys.set(id, new Set([...(writtenKeys.get(id) ?? []), ...keys]));

    // Guarda os valores anteriores para permitir recuperação em caso de engano.
    if (patchKeys.length > 0) {
      const before = await sb.from("properties").select(["id", ...patchKeys].join(",")).in("id", data.ids);
      if (!before.error && before.data) {
        // audit_logs é escrito apenas via service role (RLS sem policy de INSERT).
        await (await import("@/lib/audit-log.server")).writeAuditLog("properties", {
          user_id: context.userId,
          action: "properties.bulk_edit.snapshot",
          table_name: "properties",
          record_id: data.ids[0]!,
          metadata: { before: before.data, fields: patchKeys, ids: data.ids },
        });
      }
    }

    function isEmpty(v: unknown): boolean {
      return v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0);
    }

    if (patchKeys.length > 0) {
      (await import("@/lib/credential-write-guard")).assertCredentialsWritable(patch as Record<string, unknown>); // M7.1-CREDS-02
      if (data.mode === "overwrite") {
        const { data: rows, error } = await sb
          .from("properties")
          .update(patch as never)
          .in("id", data.ids)
          .select("id");
        if (error) throw (await import("@/lib/db-errors.server")).safeDbError("properties", error);
        for (const r of rows ?? []) {
          const id = (r as { id: string }).id;
          propertyUpdatedSet.add(id);
          written(id, ...patchKeys);
          updatedSet.add(id);
        }
        if (propertyUpdatedSet.size !== data.ids.length) {
          throw new Error(`Não foi possível confirmar a alteração em ${data.ids.length - propertyUpdatedSet.size} guia(s).`);
        }
      } else {
        // fill-empty: por campo, aplica apenas onde o valor atual está vazio.
        const cq = await sb
          .from("properties")
          .select(["id", ...patchKeys].join(","))
          .in("id", data.ids);
        if (cq.error) throw (await import("@/lib/db-errors.server")).safeDbError("properties", cq.error);
        const current = (cq.data ?? []) as unknown as Array<{ id: string } & Record<string, unknown>>;
        for (const key of patchKeys) {
          const targetIds = current.filter((r) => isEmpty(r[key])).map((r) => r.id);
          if (!targetIds.length) continue;
          const { data: uRows, error: uErr } = await sb
            .from("properties")
            .update({ [key]: patch[key] } as never)
            .in("id", targetIds)
            .select("id");
          if (uErr) throw (await import("@/lib/db-errors.server")).safeDbError("properties", uErr);
          (await import("@/lib/confirmed-write")).assertRowsChanged(uRows, undefined, targetIds.length); // M7.5.76
          for (const r of (uRows ?? []) as unknown as Array<{ id: string }>) {
            propertyUpdatedSet.add(r.id);
            updatedSet.add(r.id);
            written(r.id, key);
          }
        }
      }
    }

    // Listas
    const lists = data.lists;
    if (lists) {
      // Conta itens existentes por guia para respeitar "fill-empty"
      const listCounts: Record<string, Record<string, number>> = {};
      if (data.mode === "fill-empty") {
        const tables = [
          ["manual", "property_manual_items"],
          ["emergency", "property_emergency_contacts"],
          ["faqs", "property_faqs"],
          ["checkout", "property_checkout_items"],
          ["property_details", "property_details"],
        ] as const;
        for (const [key, table] of tables) {
          const { data: rows } = await sb.from(table).select("property_id").in("property_id", data.ids);
          const m: Record<string, number> = {};
          for (const r of rows ?? []) m[(r as { property_id: string }).property_id] = (m[(r as { property_id: string }).property_id] ?? 0) + 1;
          listCounts[key] = m;
        }
      }
      const listMap = [
        ["manual", "property_manual_items"],
        ["emergency", "property_emergency_contacts"],
        ["faqs", "property_faqs"],
        ["checkout", "property_checkout_items"],
        ["property_details", "property_details"],
      ] as const;

      // "Detalhamento do Imóvel" exige owner_id (NOT NULL) em cada linha —
      // diferente das outras listas. Busca o dono de cada imóvel só quando
      // essa lista realmente veio no payload.
      const ownerIdByProperty: Record<string, string> = {};
      if ((lists as Record<string, unknown[]>).property_details !== undefined) {
        const { data: ownerRows, error: ownerRowsErr } = await sb
          .from("properties")
          .select("id, owner_id")
          .in("id", data.ids);
        if (ownerRowsErr) throw (await import("@/lib/db-errors.server")).safeDbError("properties", ownerRowsErr);
        for (const r of (ownerRows ?? []) as unknown as Array<{ id: string; owner_id: string }>) {
          ownerIdByProperty[r.id] = r.owner_id;
        }
      }

      for (const id of data.ids) {
        for (const [key, table] of listMap) {
          const items = (lists as Record<string, unknown[]>)[key];
          if (items === undefined) continue;
          if (data.mode === "fill-empty" && (listCounts[key]?.[id] ?? 0) > 0) continue;
          const deleted = await sb.from(table).delete().eq("property_id", id);
          if (deleted.error) {
            throw (await import("@/lib/db-errors.server")).safeDbError(table, deleted.error);
          }
          if (items.length) {
            const rows = items.map((m, i) => {
              const base = { ...(m as object), property_id: id, position: i };
              return key === "property_details" ? { ...base, owner_id: ownerIdByProperty[id] } : base;
            });
            const inserted = await sb.from(table).insert(rows as never);
            if (inserted.error) {
              throw (await import("@/lib/db-errors.server")).safeDbError(table, inserted.error);
            }
          }
          updatedSet.add(id);
        }
      }
    }
    // Campos que o Airbnb também guarda seguem para o anúncio; se recusar, volta ao valor do Airbnb. Cada imóvel recebe só
    // o que foi gravado NELE (no modo "só vazios" isso varia) e a falha de um não para os outros nem fica calada.
    const { diffBidirectional } = await import("@/lib/listing-writeback");
    const { pushOrRestore } = await import("@/lib/listing-writeback.server");
    const airbnbFailures: Array<{ id: string; errors: string[] }> = [];
    for (const [id, keys] of writtenKeys) {
      const bidi = diffBidirectional(null, Object.fromEntries(Object.entries(patch).filter(([k]) => keys.has(k))));
      if (!Object.keys(bidi).length) continue;
      const r = await pushOrRestore({ propertyId: id, patch: bidi, userId: context.userId, source: "edicao-em-massa" });
      if (!r.ok) airbnbFailures.push({ id, errors: r.errors });
    }
    return { updated: updatedSet.size, ...(airbnbFailures.length ? { airbnbFailures } : {}) };
  });


export const parseGetMyProperty = (i: unknown) => z.object({ id: z.string().uuid() }).parse(i);
export const getMyProperty = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseGetMyProperty)
  .handler(async ({ data, context }) => runGetMyProperty(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runGetMyProperty = createServerOnlyFn(async (data: ReturnType<typeof parseGetMyProperty>, context: ScreenContext) => {
    const { enforce } = await import("@/lib/permissions/permission.enforce.server");
    await enforce(context.userId, "imoveis.editor.read", { propertyId: data.id });
    const { retryDbResult, safeDbError } = await import("@/lib/db-errors.server");
    // O editor abre várias seções de uma vez. Faça as leituras em sequência
    // para não pressionar o pool durante uma reconexão e repita só falhas
    // transitórias; uma falha nunca pode parecer que o imóvel foi apagado.
    const p = await retryDbResult(() => context.supabase.from("properties").select("*").eq("id", data.id).maybeSingle());
    if (p.error) throw safeDbError("properties", p.error);
    if (!p.data) throw new Error("Guia não encontrado.");
    const manual = await retryDbResult(() => context.supabase.from("property_manual_items").select("*").eq("property_id", data.id).order("position"));
    if (manual.error) throw safeDbError("property_manual_items", manual.error);
    const recs = await retryDbResult(() => context.supabase.from("property_recommendations").select("*").eq("property_id", data.id).order("scope").order("type").order("position"));
    if (recs.error) throw safeDbError("property_recommendations", recs.error);
    const emerg = await retryDbResult(() => context.supabase.from("property_emergency_contacts").select("*").eq("property_id", data.id).order("position"));
    if (emerg.error) throw safeDbError("property_emergency_contacts", emerg.error);
    const faqs = await retryDbResult(() => context.supabase.from("property_faqs").select("*").eq("property_id", data.id).order("position"));
    if (faqs.error) throw safeDbError("property_faqs", faqs.error);
    const checkout = await retryDbResult(() => context.supabase.from("property_checkout_items").select("*").eq("property_id", data.id).order("position"));
    if (checkout.error) throw safeDbError("property_checkout_items", checkout.error);
    // H5.2 Onda 4: hero, galeria e temas pelo resolvedor central (15 min) com alça opaca; mídias de acesso e logo seguem
    // na assinatura legada (lista fechada, pastas do dono e dos membros ativos) até o contrato rev 2.5.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { createImageResolverPorts } = await import("@/lib/images/property-image-ports.server");
    const { presentEditorImages } = await import("@/lib/images/editor-images.server");
    const { legacyEditorFields } = await import("@/lib/images/editor-images.server");
    const { signPropertyImages, TEAM_TTL_SECONDS } = await import("@/lib/storage.server");
    const ports = createImageResolverPorts(supabaseAdmin as never, { supabaseOrigin: new URL(process.env.SUPABASE_URL ?? "").origin });
    const row = p.data as Record<string, unknown>;
    let prefixes: string[] = [String(row.owner_id ?? "")];
    try {
      prefixes = [String(row.owner_id ?? ""), ...(await ports.allowedImageOwners(data.id))];
    } catch {
      /* silent — sem a lista de membros, só a pasta do dono */
    }
    // Só as quatro mídias de acesso e logo passam pela assinatura legada (prefixos do dono e membros); o que não virar link
    // assinado sai como foto indisponível (nunca crua, nunca vazia). As demais colunas fora das capas NÃO são assinadas:
    // referência de bucket nelas vira foto indisponível (otherEditorFields, mais abaixo).
    const { presentLegacyEditorFields } = await import("@/lib/images/editor-images.server");
    const legacy = legacyEditorFields(row);
    const legacySigned = await presentLegacyEditorFields(legacy, {
      userId: context.userId,
      propertyId: data.id,
      origin: ports.supabaseOrigin,
      now: Date.now(),
      sign: (v) => signPropertyImages(context.supabase, v, { ttlSeconds: TEAM_TTL_SECONDS, allowedOwnerPrefixes: prefixes }),
    });
    // Colunas fora das capas e das quatro mídias: nunca vão ao assinador; referência de bucket vira foto indisponível.
    const { otherEditorFields } = await import("@/lib/images/editor-images.server");
    const otherClosed = await presentLegacyEditorFields(otherEditorFields(row), {
      userId: context.userId,
      propertyId: data.id,
      origin: ports.supabaseOrigin,
      now: Date.now(),
      sign: async (v) => v,
    });
    const presented = await presentEditorImages({ ...row, ...otherClosed, ...legacySigned }, { userId: context.userId, ports });
    const property = presented as typeof p.data;
    return {
      property,
      manual: manual.data ?? [],
      recommendations: recs.data ?? [],
      emergency: emerg.data ?? [],
      faqs: faqs.data ?? [],
      checkout: checkout.data ?? [],
    };
  });


const SavePropertyInput = z.object({
  // Imóveis só nascem pela conexão com o Airbnb (já com o guia digital):
  // aqui só se EDITA um imóvel existente.
  id: z.string().uuid(),
  // Editor completo (legado/serviços) manda `property`; a tela de curadoria manda só `curation` com `curationOnly`.
  property: PropertyInput.optional(),
  curationOnly: z.boolean().optional(),
  curation: z.object({ marketplace_links: PropertyInput.shape.marketplace_links }).strict().optional(),
  recommendations: z.array(RecInput).max(2000).default([]),
  manual: z.array(z.object({
    title: z.string().min(1).max(120),
    description: z.string().max(300).optional().nullable(),
    body: z.string().max(4000).optional().nullable(),
    images: z.array(z.string().max(500)).max(12).optional().default([]),
  })).max(40).default([]),
  emergency: z.array(z.object({
    label: z.string().min(1).max(120),
    number: z.string().min(1).max(40),
  })).max(20).default([]),
  faqs: z.array(z.object({
    question: z.string().min(1).max(200),
    answer: z.string().min(1).max(2000),
    tags: z.array(z.string().max(40)).max(8).default([]),
  })).max(40).default([]),
  checkout: z.array(z.object({
    label: z.string().min(1).max(200),
  })).max(40).default([]),
  // Gravação cirúrgica: quando informado, só as seções marcadas são gravadas
  // (as demais ficam intactas no banco). Ausente = grava tudo (compatível).
  sections: z.object({
    property: z.boolean().optional(),
    recommendations: z.boolean().optional(),
    manual: z.boolean().optional(),
    emergency: z.boolean().optional(),
    faqs: z.boolean().optional(),
    checkout: z.boolean().optional(),
  }).optional().nullable(),
});

export const parseUpsertProperty = (i: unknown) => {
    const r = SavePropertyInput.safeParse(i);
    if (r.success) return r.data;
    const issue = r.error.issues[0];
    console.error("[upsertProperty] validação", JSON.stringify(r.error.issues.slice(0, 5)));
    const path = issue?.path ?? [];
    const where = path[0] === "recommendations" && typeof path[1] === "number"
      ? `na recomendação nº ${path[1] + 1}`
      : path[0] === "faqs" && typeof path[1] === "number" ? `na pergunta nº ${path[1] + 1} do FAQ`
      : path[0] === "manual" && typeof path[1] === "number" ? `no item nº ${path[1] + 1} do manual`
      : "em um dos campos";
    throw new Error(`Não foi possível salvar: há um valor inválido ${where}. Confira e tente de novo.`);
  };
export const upsertProperty = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseUpsertProperty)
  .handler(async ({ data, context }) => runUpsertProperty(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runUpsertProperty = createServerOnlyFn(async (data: ReturnType<typeof parseUpsertProperty>, context: ScreenContext) => {
    const { supabase, userId } = context;
    // Resultado do envio ao Airbnb (o Airbnb é a fonte da verdade do anúncio).
    let airbnbSync: { ok: boolean; errors: string[] } | undefined;
    const { enforce } = await import("@/lib/permissions/permission.enforce.server");
    const enforcing = enforce(userId, "imoveis.editor.write", { propertyId: data.id ?? null });
    const { resolveEffectivePlan } = await import("@/lib/plan-guard.server");
    const propertyId = data.id;

    // Descobre o dono efetivo (para membros de equipe editando propriedades
    // do dono da conta, o plano relevante é o do DONO — não do caller).
    // A checagem de permissão roda em paralelo com esta consulta.
    let effectiveOwnerId: string = userId;
    {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const [{ data: existing }] = await Promise.all([
        supabaseAdmin.from("properties").select("owner_id").eq("id", propertyId).maybeSingle(),
        enforcing,
      ]);
      if (!existing) throw new Error("Imóvel não encontrado.");
      if (existing.owner_id) effectiveOwnerId = existing.owner_id as string;
    }

    await enforcing;
    const plan = await resolveEffectivePlan(supabase, userId, { ownerId: effectiveOwnerId });

    // CURADORIA (04/12/2026): `curationOnly` grava só links de marketplace e recomendações; nenhum campo cadastral
    // (endereço, horários, Wi-Fi, códigos, regras…) é lido do pedido, nem validado, nem gravado.
    const curation = data.curationOnly === true;
    if (!curation && !data.property) throw new Error("Não foi possível salvar: dados do imóvel ausentes.");
    const marketplaceLinks = data.curation?.marketplace_links ?? data.property?.marketplace_links ?? [];
    // Strip Business-only fields when the effective plan doesn't include white-label.
    const propertyData = { ...(data.property ?? ({} as NonNullable<typeof data.property>)) };
    if (!plan.features.customBrand) {
      propertyData.brand_name = null;
      propertyData.brand_logo_url = null;
    }

    let photoGuard: Pick<Parameters<typeof import("@/lib/images/editor-images.server").writeIfPhotosUnchanged>[0], "stored" | "fields" | "reread"> | null = null;
    if (!curation) {
      // H5.2 Onda 4: fotos do editor. A alça devolve a referência original (nunca URL temporária) e uma foto
      // alterada por outra pessoa depois da leitura recusa a gravação inteira, sem apagar nem sobrescrever.
      const imageKeys = ["hero_image_url", "gallery_images", "theme_images", "checkin_media", "gate_media", "lock_media", "brand_logo_url"] as const;
      if (imageKeys.some((k) => propertyData[k] !== undefined)) {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { createImageResolverPorts } = await import("@/lib/images/property-image-ports.server");
        const { reconcileEditorImages, EditorImageError } = await import("@/lib/images/editor-images.server");
        const ports = createImageResolverPorts(supabaseAdmin as never, { supabaseOrigin: new URL(process.env.SUPABASE_URL ?? "").origin });
        const readPhotos = () => supabaseAdmin.from("properties").select("owner_id, updated_at, hero_image_url, gallery_images, theme_images, checkin_media, gate_media, lock_media, brand_logo_url").eq("id", propertyId).maybeSingle();
        const cur = await readPhotos();
        if (cur.error || !cur.data) throw new Error("Não foi possível salvar as fotos. Recarregue a página e tente de novo.");
        let members: readonly string[] = [];
        try {
          members = await ports.allowedImageOwners(propertyId);
        } catch {
          /* silent — sem a lista de membros, só a pasta do dono */
        }
        try {
          const fixed = reconcileEditorImages(
            Object.fromEntries(imageKeys.map((k) => [k, propertyData[k]])),
            {
              userId,
              propertyId,
              stored: cur.data as never,
              allowedOwners: [String(cur.data.owner_id), ...members],
              origin: ports.supabaseOrigin,
              now: Date.now(),
            },
          );
          Object.assign(propertyData, fixed);
          photoGuard = {
            stored: cur.data,
            fields: imageKeys.filter((k) => propertyData[k] !== undefined),
            reread: async () => {
              const again = await readPhotos();
              if (again.error) throw new Error("Não foi possível salvar as fotos. Recarregue a página e tente de novo.");
              return again.data;
            },
          };
        } catch (e) {
          if (e instanceof EditorImageError) throw new Error(e.message);
          throw e;
        }
      }
      // Local dentro do prédio (01/10/2026): texto limpo e vagas sem vazias nem
      // repetidas, igual para todo caminho de gravação.
      if (propertyData.apartment_number !== undefined)
        propertyData.apartment_number = cleanLocationText(propertyData.apartment_number);
      if (propertyData.apartment_floor !== undefined)
        propertyData.apartment_floor = cleanLocationText(propertyData.apartment_floor);
      if (propertyData.parking_spots !== undefined)
        propertyData.parking_spots = normalizeParkingSpots(propertyData.parking_spots);

      // Regra: "sem imóvel [vinculado a um proprietário cadastrado], sem guia".
      // Trava no backend (além do gate na UI) para que nenhum caminho — direto
      // por aqui, futuros botões, etc. — consiga salvar um imóvel órfão.
      if (!propertyData.owner_contact_id) {
        throw new Error(
          "Este imóvel precisa estar vinculado a um proprietário. Selecione um proprietário cadastrado em Proprietários antes de salvar.",
        );
      }
      {
        // Só valida que o proprietário existe e pertence à MESMA conta — não
        // exige mais status "active". Um guia continua editável/salvável (aqui
        // e no autosave silencioso) não importa o status do proprietário
        // vinculado (active/canceling/canceled): travar o salvamento inteiro do
        // guia por causa disso já causou "Falha ao salvar" em campos sem
        // nenhuma relação com o proprietário assim que o cadastro dele mudava
        // de status. Só "canceled" (status terminal) some da listagem dos
        // painéis operacionais (Dashboard/Kanban/Calendário) — ver
        // excludeCanceledOwnerProperties em dashboard.functions.ts — mas o guia
        // em si continua existindo, editável e visível em "Guias".
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: ownerRow, error: ownerErr } = await supabaseAdmin
          .from("property_owners")
          .select("id")
          .eq("id", propertyData.owner_contact_id)
          .eq("account_owner_id", effectiveOwnerId)
          .maybeSingle();
        if (ownerErr) throw new Error("Não foi possível validar o proprietário selecionado.");
        if (!ownerRow) {
          throw new Error(
            "Proprietário inválido ou não pertence a esta conta. Selecione um proprietário cadastrado em Proprietários.",
          );
        }
      }

      // Um guia só pode *passar* a publicado com todos os campos obrigatórios
      // preenchidos. Um guia que já está publicado nunca é despublicado em
      // silêncio por um salvamento comum (isso derrubaria o link público sem
      // nenhum aviso ao anfitrião) — despublicar é sempre uma ação explícita.
      if (propertyData.published === true) {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: current } = await supabaseAdmin
          .from("properties")
          .select("published")
          .eq("id", propertyId)
          .maybeSingle();
        const alreadyPublished = current?.published === true;
        if (!alreadyPublished) {
          const { missingPublishFields } = await import("@/lib/publish-requirements");
          if (missingPublishFields(propertyData as Record<string, unknown>).length > 0) {
            propertyData.published = false;
          }
        }
      }

    }

    // Quando o operador é membro atuando dentro de outra conta, valida a
    // permissão `library_edit` e escreve com o cliente admin (as policies
    // RLS de properties/child tables permitem apenas o titular ou admin).
    const actingAsMember = effectiveOwnerId !== userId;
    let writeClient: typeof supabase = supabase;
    if (actingAsMember) {
      const { requireMemberPermission } = await import("@/lib/member-permissions.server");
      await requireMemberPermission(supabase, userId, effectiveOwnerId, "library_edit");
      writeClient = (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as typeof supabase;
    }

    const sec = data.sections ?? null;
    const want = (k: "property" | "recommendations" | "manual" | "emergency" | "faqs" | "checkout") =>
      (!curation || curationSectionAllowed(k)) && (!sec || sec[k] === true);

    if (want("property")) {
      // O update da linha do imóvel dispara gatilhos pesados (reindexação da
      // base da IA). Sob carga, o banco corta a instrução por timeout (57014)
      // e o salvamento falhava de vez. Tentamos de novo com espera curta.
      let updated: { id: string } | null = null;
      let error: { code?: string } | null = null;
      // Estado anterior dos campos que o Airbnb também conhece (envio de volta).
      let beforeBidi: Record<string, unknown> | null = null;
      try {
        const { data: b } = await writeClient
          .from("properties")
          .select("checkin_time, checkin_time_max, checkout_time, airbnb_cancellation_category, airbnb_instant_booking, address, city, state, country")
          .eq("id", propertyId)
          .maybeSingle();
        beforeBidi = (b as Record<string, unknown> | null) ?? null;
      } catch {
        beforeBidi = null;
      }
      (await import("@/lib/credential-write-guard")).assertCredentialsWritable(
        (curation ? curationPropertyPatch({ marketplace_links: marketplaceLinks }) : propertyData) as Record<string, unknown>,
      ); // M7.1-CREDS-02
      const writeRow = async (ifUpdatedAt?: string): Promise<{ id: string } | null> => {
        for (let tentativa = 0; tentativa < 3; tentativa += 1) {
          if (tentativa > 0) await new Promise((r) => setTimeout(r, 400 * tentativa));
          let q = writeClient
            .from("properties")
            .update(curation ? curationPropertyPatch({ marketplace_links: marketplaceLinks }) : propertyData)
            .eq("id", propertyId);
          // H5.2 Onda 4: gravação condicionada ao estado conferido (sem janela entre conferir e gravar).
          if (ifUpdatedAt !== undefined) q = q.eq("updated_at", ifUpdatedAt);
          const res = await q.select("id").maybeSingle();
          error = res.error as { code?: string } | null;
          if (!error) return (res.data as { id: string } | null) ?? null;
          if (error.code !== "57014") break;
        }
        throw (await import("@/lib/db-errors.server")).safeDbError("properties", error!);
      };
      if (photoGuard) {
        const { writeIfPhotosUnchanged } = await import("@/lib/images/editor-images.server");
        const r = await writeIfPhotosUnchanged({ ...photoGuard, write: writeRow });
        if (r.status === "conflict")
          throw new Error("As fotos deste imóvel foram alteradas por outra pessoa. Recarregue a página e tente de novo.");
        if (r.status === "busy")
          throw new Error("Este imóvel está sendo atualizado neste momento. Espere alguns segundos e salve de novo.");
        updated = r.status === "written" ? r.row : null;
      } else {
        updated = await writeRow();
      }
      if (!updated) throw new Error("O guia não foi atualizado. Verifique sua permissão e tente novamente.");
      // BIDIRECIONAL (17/10/2026): o que mudou aqui e o Airbnb também guarda (horários,
      // política, reserva instantânea) segue para o anúncio. Melhor esforço: nunca derruba o salvamento.
      if (beforeBidi && !curation) {
        try {
          const { diffBidirectional } = await import("@/lib/listing-writeback");
          const patch = diffBidirectional(beforeBidi, propertyData as Record<string, unknown>);
          if (Object.keys(patch).length) {
            const { pushOrRestore } = await import("@/lib/listing-writeback.server");
            const r = await pushOrRestore({ propertyId, patch, userId, source: "editor-imovel" });
            if (!r.ok) {
              console.warn("[properties] envio ao Airbnb", r.errors.join(" | "));
              airbnbSync = { ok: false, errors: r.errors };
            }
          }
        } catch (e) {
          console.warn("[properties] envio ao Airbnb falhou", e);
        }
      }
      // Pipeline ativo (03/12/2026): endereço cadastrado ou alterado ⇒ coordenadas, bairro e CEP na hora. Endereço
      // alterado força a reconsulta (bairro/CEP antigos são de outro endereço). Nunca derruba o salvamento.
      if (!curation) {
        const { addressChanged } = await import("@/lib/property-geo");
        const changed = addressChanged(beforeBidi, propertyData as Record<string, unknown>);
        if (changed !== "untouched") {
          const { runPropertyDataPipeline } = await import("@/lib/property-sync-pipeline.server");
          await runPropertyDataPipeline(propertyId, { source: "editor-imovel", forceGeo: changed === "changed", actorId: userId }).catch((e) =>
            console.warn("[properties] pipeline do imóvel", e),
          );
        }
      }
    }

    // Replace child tables wholesale (simpler than diff).
    // As listas rodam em sequência. Executá-las em paralelo saturava o pool do
    // Data API e devolvia PGRST002, sobretudo enquanto os gatilhos do imóvel e
    // a reindexação da IA ainda estavam terminando.
    const id = propertyId;
    const { safeDbError, isTemporaryDbError } = await import("@/lib/db-errors.server");
    // 57014 é timeout da instrução; PGRST002 é indisponibilidade temporária do
    // pool/schema cache. Ambos devem ser repetidos, com espera progressiva e
    // janela longa o bastante para cobrir uma reconexão real do banco.
    const comRetry = async (exec: () => Promise<{ error: { code?: string; message?: string } | null }>) => {
      let error: { code?: string; message?: string } | null = null;
      for (let tentativa = 0; tentativa < 8; tentativa += 1) {
        if (tentativa > 0) await new Promise((r) => setTimeout(r, Math.min(750 * 2 ** (tentativa - 1), 5_000)));
        const res = await exec();
        error = (res.error as { code?: string; message?: string } | null) ?? null;
        if (!error || !isTemporaryDbError(error)) break;
      }
      return error;
    };

    const replaceChild = async (
      table: "property_recommendations" | "property_manual_items" | "property_emergency_contacts" | "property_faqs" | "property_checkout_items",
      items: Record<string, unknown>[],
    ) => {
      const delErr = await comRetry(() => (writeClient.from(table) as any).delete().eq("property_id", id));
      if (delErr) throw safeDbError("properties", delErr);
      if (!items.length) return;
      const rows = items.map((r, i) => ({ ...r, property_id: id, position: i }));
      const insErr = await comRetry(() => (writeClient.from(table) as any).insert(rows));
      if (insErr) throw safeDbError("properties", insErr);
    };

    if (want("recommendations")) {
      // Um mesmo lugar do Google só entra UMA vez por quadrante. Trocar o
      // link do Maps somava a lista nova à antiga sem conferir o place_id, e
      // o guia chegou a mostrar o mesmo shopping duas vezes (auditoria das
      // recomendações, 24/09/2026). Mantém a primeira ocorrência — a que o
      // anfitrião já tinha (e talvez editado).
      const seen = new Set<string>();
      const uniqueRecs = data.recommendations.filter((r) => {
        if (!r.place_id) return true;
        const key = `${r.scope}:${r.place_id}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });

      /*
       * EXCLUÍDO NUNCA VOLTA — "Aqui pertinho" (regra explícita, 24/09/2026).
       * Esta lista é regravada inteira a cada salvamento, então não sobra
       * linha para "ocultar". Em vez disso, guardamos o place_id de cada
       * lugar que SAIU da lista em `property_rec_exclusions`; a geração
       * automática (link do Maps, "Gerar pertinho") ignora esses lugares. Se
       * o anfitrião adicionar o lugar de novo na mão, a exclusão é apagada.
       * Best-effort: falhar aqui nunca derruba o salvamento do guia.
       */
      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: before } = await supabaseAdmin
          .from("property_recommendations")
          .select("place_id, scope")
          .eq("property_id", id)
          .not("place_id", "is", null);
        const nowKeys = new Set(uniqueRecs.filter((r) => r.place_id).map((r) => `${r.scope}:${r.place_id}`));
        const removed = ((before ?? []) as Array<{ place_id: string; scope: string }>).filter(
          (r) => !nowKeys.has(`${r.scope}:${r.place_id}`),
        );
        if (removed.length) {
          await supabaseAdmin.from("property_rec_exclusions" as never).upsert(
            removed.map((r) => ({ property_id: id, scope: r.scope, place_id: r.place_id })) as never,
            { onConflict: "property_id,scope,place_id", ignoreDuplicates: true },
          );
        }
        const kept = uniqueRecs.filter((r) => r.place_id).map((r) => r.place_id as string);
        if (kept.length) {
          await supabaseAdmin
            .from("property_rec_exclusions" as never)
            .delete()
            .eq("property_id", id)
            .in("place_id", kept);
        }
      } catch (e) {
        console.warn("[properties] exclusões de recomendações não registradas", e);
      }

      /*
       * DISTÂNCIA POR ROTA (Pilar 2, 06/11/2026): a distância que vem do aparelho nunca vale como trajeto
       * (`distance_kind` nulo). Para o mesmo lugar que a sincronização do servidor já mediu por rota no Google
       * Maps, a medição do servidor é mantida. Falha na leitura ⇒ tudo nulo (a próxima sincronização refaz).
       */
      let toSave: Record<string, unknown>[] = carryServerRoutes([], uniqueRecs);
      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: stored, error: storedErr } = await supabaseAdmin
          .from("property_recommendations")
          .select("scope, place_id, distance_kind, distance_meters, distance_text, walk_minutes, drive_minutes, last_synced_at")
          .eq("property_id", id)
          .eq("distance_kind", "route");
        if (!storedErr) toSave = carryServerRoutes((stored ?? []) as StoredRouteRow[], uniqueRecs);
      } catch (e) {
        console.warn("[properties] distâncias por rota não preservadas", e);
      }
      await replaceChild("property_recommendations", toSave);
    }
    if (want("manual")) await replaceChild("property_manual_items", data.manual as unknown as Record<string, unknown>[]);
    if (want("emergency")) await replaceChild("property_emergency_contacts", data.emergency as unknown as Record<string, unknown>[]);
    if (want("faqs")) await replaceChild("property_faqs", data.faqs as unknown as Record<string, unknown>[]);
    if (want("checkout")) await replaceChild("property_checkout_items", data.checkout as unknown as Record<string, unknown>[]);

    return { id, airbnb: airbnbSync };
  });


/**
 * Transferência DELIBERADA do proprietário (property_owners) de um imóvel —
 * a ÚNICA forma de trocar quem é o dono depois que o imóvel já está
 * vinculado a alguém. Uma vez definido, o campo fica travado no formulário
 * normal (tela do imóvel, popup de edição rápida) — só este endpoint, com
 * confirmação explícita, pode mudar o vínculo. Registra em audit_logs.
 */
export const parseTransferPropertyOwner = (i: unknown) =>
    z.object({
      propertyId: z.string().uuid(),
      newOwnerContactId: z.string().uuid(),
    }).parse(i);
export const transferPropertyOwner = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseTransferPropertyOwner)
  .handler(async ({ data, context }) => runTransferPropertyOwner(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runTransferPropertyOwner = createServerOnlyFn(async (data: ReturnType<typeof parseTransferPropertyOwner>, context: ScreenContext) => {
    const { enforce } = await import("@/lib/permissions/permission.enforce.server");
    await enforce(context.userId, "imoveis.editor.write", { propertyId: data.propertyId });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: prop, error: propErr } = await supabaseAdmin
      .from("properties")
      .select("id, owner_id, owner_contact_id, name")
      .eq("id", data.propertyId)
      .maybeSingle();
    if (propErr) throw (await import("@/lib/db-errors.server")).safeDbError("properties", propErr);
    if (!prop) throw new Error("Imóvel não encontrado.");
    {
      // O imóvel precisa pertencer a uma conta que o usuário administra.
      const tenant = (prop as { owner_id: string }).owner_id;
      const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
      if (!isAdmin) {
        const { data: canSee } = await context.supabase.rpc("user_can_access_property", { _user_id: context.userId, _property_id: data.propertyId });
        if (!canSee) throw new Error("Acesso negado a este imóvel.");
        const { requireMemberPermission } = await import("@/lib/member-permissions.server");
        await requireMemberPermission(context.supabase as never, context.userId, tenant, "clients_manage");
      }
    }
    const previousOwnerContactId = (prop as { owner_contact_id: string | null }).owner_contact_id;

    const { data: newOwner, error: ownerErr } = await supabaseAdmin
      .from("property_owners")
      .select("id, name")
      .eq("id", data.newOwnerContactId)
      .eq("account_owner_id", (prop as { owner_id: string }).owner_id)
      .eq("status", "active")
      .maybeSingle();
    if (ownerErr) throw new Error("Não foi possível validar o novo proprietário.");
    if (!newOwner) {
      throw new Error(
        "Proprietário inválido ou não pertence a esta conta. Selecione um proprietário cadastrado em Proprietários.",
      );
    }
    if (previousOwnerContactId === data.newOwnerContactId) {
      return { ok: true };
    }

    const { error: updErr } = await supabaseAdmin
      .from("properties")
      .update({ owner_contact_id: data.newOwnerContactId })
      .eq("id", data.propertyId);
    if (updErr) throw (await import("@/lib/db-errors.server")).safeDbError("properties", updErr);

    // Auditoria nunca bloqueia a transferência. O construtor do banco não tem
    // `.catch`, então encadear `.catch` quebrava a 1ª tentativa (após salvar).
    try {
    await (await import("@/lib/audit-log.server")).writeAuditLog("properties", {
      user_id: context.userId,
      user_email: (context as { claims?: { email?: string } }).claims?.email ?? null,
      action: "property.owner_transferred",
      table_name: "properties",
      record_id: data.propertyId,
      metadata: {
        propertyName: (prop as { name: string }).name,
        previousOwnerContactId,
        newOwnerContactId: data.newOwnerContactId,
        newOwnerName: (newOwner as { name: string }).name,
      },
    });
    } catch (e) {
      /* silent — audit failure never undoes owner transfer */
      console.warn("[properties] Falha ao registrar auditoria de transferência de proprietário:", e);
    }

    return { ok: true };
  });


// ---- COPY CITY RECS TO OTHER PROPERTIES --------------------------------
// Copia recomendações "Pela cidade" (scope=city) de um imóvel para outros
// imóveis do mesmo usuário. Substitui apenas as recs de scope "city" nos
// destinos, mantendo as "nearby" intactas.
export const parseCopyCityRecsToProperties = (i: unknown) =>
    z.object({
      sourcePropertyId: z.string().uuid(),
      targetPropertyIds: z.array(z.string().uuid()).min(1).max(50),
    }).parse(i);
export const copyCityRecsToProperties = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseCopyCityRecsToProperties)
  .handler(async ({ data, context }) => runCopyCityRecsToProperties(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runCopyCityRecsToProperties = createServerOnlyFn(async (data: ReturnType<typeof parseCopyCityRecsToProperties>, context: ScreenContext) => {
    // Usa supabaseAdmin para garantir permissão de leitura/escrita
    // em property_recommendations de outros imóveis do mesmo dono.
    // O cliente RLS do usuário (context.supabase) pode não ter acesso
    // a rows de outros imóveis dependendo das policies configuradas.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Verifica que o usuário autenticado é dono do imóvel fonte
    const { data: src, error: srcErr } = await supabaseAdmin
      .from("properties")
      .select("id, owner_id")
      .eq("id", data.sourcePropertyId)
      .eq("owner_id", context.userId)
      .maybeSingle();
    if (srcErr || !src) throw new Error("Imóvel de origem não encontrado ou sem permissão.");

    // Busca as recs "Pela cidade" do imóvel fonte
    const { data: cityRecs, error: recsErr } = await supabaseAdmin
      .from("property_recommendations")
      .select("*")
      .eq("property_id", data.sourcePropertyId)
      .eq("scope", "city");
    if (recsErr) throw new Error("Erro ao buscar recomendações.");
    const recs = cityRecs ?? [];

    // Garante que os destinos pertencem ao mesmo usuário autenticado
    const { data: targets, error: tgtErr } = await supabaseAdmin
      .from("properties")
      .select("id")
      .in("id", data.targetPropertyIds)
      .eq("owner_id", (src as { owner_id: string }).owner_id);
    if (tgtErr || !targets || targets.length === 0)
      throw new Error("Nenhum imóvel destino válido encontrado.");

    let copied = 0;
    for (const target of targets as Array<{ id: string }>) {
      // Remove recs "city" existentes no destino
      await supabaseAdmin
        .from("property_recommendations")
        .delete()
        .eq("property_id", target.id)
        .eq("scope", "city");

      if (recs.length > 0) {
        const rows = recs.map((r, i) => {
          const rec = r as Record<string, unknown>;
          return {
            property_id: target.id,
            scope: rec.scope,
            type: rec.type,
            name: rec.name,
            category: rec.category ?? null,
            rating: rec.rating ?? null,
            user_ratings_total: rec.user_ratings_total ?? null,
            distance_text: rec.distance_text ?? null,
            distance_meters: rec.distance_meters ?? null,
            drive_minutes: rec.drive_minutes ?? null,
            walk_minutes: rec.walk_minutes ?? null,
            opening_hours: rec.opening_hours ?? null,
            note: rec.note ?? null,
            image_url: rec.image_url ?? null,
            maps_url: rec.maps_url ?? null,
            place_id: rec.place_id ?? null,
            position: i,
          };
        });
        const { error: insErr } = await supabaseAdmin
          .from("property_recommendations")
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          .insert(rows as any);
        if (!insErr) copied += 1;
      } else {
        copied += 1;
      }
    }

    // M5.2: gravação pelo cliente de serviço, que a trilha automática do banco ignora; o autor é registrado aqui.
    await (await import("@/lib/audit-log.server")).writeAuditLog("properties", {
      action: "property_recommendations.copy_city",
      user_id: context.userId,
      table_name: "property_recommendations",
      record_id: null,
      metadata: { source_property_id: data.sourcePropertyId, target_property_ids: (targets as Array<{ id: string }>).map((t) => t.id), copied },
    });
    return { copied, total: targets.length };
  });

