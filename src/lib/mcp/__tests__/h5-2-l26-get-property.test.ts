import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

// H5.2 Onda 3B (L26): MCP get_property entrega fotos resolvidas e nenhuma referência crua. Dados sintéticos.
const ORIGIN = "https://x.supabase.co";
const EXT = "https://a0.muscache.com/im/pictures/abc.jpg";
type Row = Record<string, unknown>;
const { state } = vi.hoisted(() => ({
  state: {
    rows: {} as Record<string, Record<string, unknown>>,
    access: new Set<string>(),
    signThrows: false,
    ttl: [] as number[],
    selects: [] as string[],
  },
}));

function fakeClient() {
  return {
    from(_t: string) {
      return {
        select(cols: string) {
          state.selects.push(cols);
          const pick = (r: Row | undefined) => {
            if (!r) return null;
            const out: Row = {};
            for (const c of cols.split(",").map((x) => x.trim())) if (c in r) out[c] = r[c];
            return out;
          };
          return {
            eq(col: string, v: string) {
              const row = Object.values(state.rows).find((r) => r[col] === v);
              return {
                maybeSingle: async () => ({ data: pick(row), error: null }),
                eq: async () => ({ data: [], error: null }),
              };
            },
          };
        },
      };
    },
    rpc: async (fn: string, a: Record<string, string>) =>
      fn === "user_can_access_property"
        ? { data: state.access.has(`${a._user_id}:${a._property_id}`), error: null }
        : { data: false, error: null },
    storage: {
      from: () => ({
        createSignedUrls: async (paths: string[], ttl: number) => {
          state.ttl.push(ttl);
          if (state.signThrows) throw new Error("storage");
          return {
            data: paths.map((path) => ({ path, signedUrl: `${ORIGIN}/storage/v1/object/sign/property-images/${path}?token=T` })),
            error: null,
          };
        },
      }),
    },
  };
}
vi.mock("@supabase/supabase-js", () => ({ createClient: () => fakeClient() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: fakeClient() }));
vi.mock("@lovable.dev/mcp-js", () => ({ defineTool: (t: unknown) => t }));

import tool from "../tools/get-property";

const ID = "11111111-1111-4111-8111-111111111111";
const base = (over: Row = {}): Row => ({
  id: ID,
  owner_id: "owner",
  slug: "s",
  name: "Casa",
  published: true,
  hero_image_url: "storage://property-images/owner/h.jpg",
  gallery_images: ["storage://property-images/owner/g1.jpg", "nao-valida", EXT],
  theme_images: { praia: "storage://property-images/owner/t.jpg" },
  brand_logo_url: "storage://property-images/owner/logo.png",
  checkin_media: [{ url: "storage://property-images/owner/c.jpg" }],
  gate_media: [],
  lock_media: null,
  wifi_password: "x",
  ...over,
});
const ctx = (uid: string | null = "owner", auth = true) =>
  ({ isAuthenticated: () => auth, getToken: () => "tok", getUserId: () => uid ?? undefined }) as never;
const run = async (args: Record<string, unknown>, c = ctx()) =>
  (tool as unknown as { handler: (a: unknown, c: unknown) => Promise<{ isError?: boolean; content: { text: string }[]; structuredContent?: { property: Row } }> }).handler(args, c);

beforeEach(() => {
  process.env.SUPABASE_URL = ORIGIN;
  process.env.SUPABASE_PUBLISHABLE_KEY = "k";
  state.rows = { p1: base() };
  state.access = new Set();
  state.signThrows = false;
  state.ttl = [];
  state.selects = [];
});

const RAW = ["hero_image_url", "gallery_images", "theme_images", "brand_logo_url\"", "checkin_media\"", "gate_media\"", "lock_media\""];

describe("O-MCP get_property", () => {
  it("O-MCP-2 dono recebe links assinados de 900 s e a externa passa igual; falha individual vira null na ordem", async () => {
    const r = await run({ id: ID });
    const p = r.structuredContent!.property as { images: { hero: string; gallery: Array<string | null>; theme: Record<string, string> } };
    expect(p.images.hero).toContain("owner/h.jpg");
    expect(p.images.gallery[0]).toContain("owner/g1.jpg");
    expect(p.images.gallery[1]).toBeNull();
    expect(p.images.gallery[2]).toBe(EXT);
    expect(p.images.theme.praia).toContain("owner/t.jpg");
    expect(new Set(state.ttl)).toEqual(new Set([900]));
  });

  it("O-MCP-6/23 nenhuma referência crua em texto nem em structuredContent; sem colunas cruas", async () => {
    const r = await run({ id: ID });
    const all = r.content[0].text + JSON.stringify(r.structuredContent);
    expect(all).not.toContain("storage://");
    for (const k of RAW) expect(all).not.toContain(`"${k.replace('"', "")}":`);
    expect(all).not.toContain("wifi_password\":");
  });

  it("O-MCP-7 indicadores *_set refletem a presença sem revelar conteúdo", async () => {
    const p = (await run({ id: ID })).structuredContent!.property;
    expect(p.brand_logo_url_set).toBe(true);
    expect(p.checkin_media_set).toBe(true);
    expect(p.gate_media_set).toBe(false);
    expect(p.lock_media_set).toBe(false);
  });

  it("O-MCP-7b *_set só é true com referência reconhecida e válida (nada de texto solto, http, storage malformado)", async () => {
    state.rows = {
      p1: base({
        brand_logo_url: "storage://outro-bucket/x.png",
        checkin_media: [{ url: "", caption: "foto da porta" }],
        gate_media: [{ url: "http://a0.muscache.com/x.jpg" }],
        lock_media: [{ legenda: "so texto" }, { url: "storage://property-images/owner/l.jpg" }],
      }),
    };
    const p = (await run({ id: ID })).structuredContent!.property;
    expect([p.brand_logo_url_set, p.checkin_media_set, p.gate_media_set, p.lock_media_set]).toEqual([false, false, false, true]);
  });

  it("O-MCP-7c campo ausente, nulo, objeto vazio ou string em branco = false", async () => {
    state.rows = { p1: base({ brand_logo_url: "   ", checkin_media: {}, gate_media: undefined, lock_media: null }) };
    const p = (await run({ id: ID })).structuredContent!.property;
    expect([p.brand_logo_url_set, p.checkin_media_set, p.gate_media_set, p.lock_media_set]).toEqual([false, false, false, false]);
  });

  it("O-MCP-1/5/22 sem userId = erro; userId vindo de argumento é ignorado", async () => {
    const r = await run({ id: ID, userId: "owner", onBehalfOf: "owner" }, ctx(null));
    expect(r.isError).toBe(true);
    expect(r.content[0].text).not.toContain("storage://");
    const r2 = await run({ id: ID, userId: "owner" }, ctx("estranho"));
    const imgs = (r2.structuredContent!.property as { images: { hero: unknown } }).images;
    const pr = r2.structuredContent!.property;
    expect([pr.brand_logo_url_set, pr.checkin_media_set, pr.gate_media_set, pr.lock_media_set]).toEqual([null, null, null, null]);
    expect(imgs.hero).toBeNull(); // estranho sem acesso: resolvedor nega mesmo que a RLS tivesse deixado ler
  });

  it("O-MCP-3 membro com acesso recebe", async () => {
    state.access.add(`membro:${ID}`);
    const p = (await run({ id: ID }, ctx("membro"))).structuredContent!.property as { images: { hero: string | null } };
    expect(p.images.hero).toContain("owner/h.jpg");
  });

  it("O-MCP-4 imóvel que não existe = Not found", async () => {
    state.rows = {};
    const r = await run({ id: ID });
    expect(r.isError).toBe(true);
  });

  it("O-MCP-8/24 falha do assinador: imagens null, resto intacto, nenhuma referência crua", async () => {
    state.signThrows = true;
    const r = await run({ id: ID });
    const p = r.structuredContent!.property as { images: { hero: unknown; gallery: unknown[] }; name: string };
    expect(p.images.hero).toBeNull();
    expect(p.images.gallery[2]).toBe(EXT);
    expect(p.name).toBe("Casa");
    expect(JSON.stringify(r)).not.toContain("storage://");
  });

  it("O-MCP-10/20 http inseguro, campo ausente ou tipo inesperado = saída segura", async () => {
    state.rows = { p1: base({ hero_image_url: "http://a0.muscache.com/x.jpg", gallery_images: 42, theme_images: null }) };
    const p = (await run({ id: ID })).structuredContent!.property as { images: { hero: unknown; gallery: unknown[]; theme: unknown } };
    expect(p.images.hero).toBeNull();
    expect(p.images.gallery).toEqual([]);
    expect(p.images.theme).toBeNull();
  });

  it("O-MCP-11 códigos de acesso continuam ausentes (só *_set)", async () => {
    const p = (await run({ id: ID })).structuredContent!.property;
    expect(JSON.stringify(p)).not.toMatch(/"(wifi_password|gate_code|lock_code|access_codes_pin|pin_code)"\s*:/);
    expect("wifi_password_set" in p).toBe(true);
  });
});

describe("O-MCP-12/13 fonte", () => {
  const src = readFileSync("src/lib/mcp/tools/get-property.ts", "utf8");
  it("a lista de colunas do tool não tem imagem nem mídia crua", () => {
    const cols = src.slice(src.indexOf("const PROPERTY_SAFE_COLUMNS"), src.indexOf("export default"));
    for (const c of ["hero_image_url", "gallery_images", "theme_images", "brand_logo_url", "checkin_media", "gate_media", "lock_media"])
      expect(cols).not.toMatch(new RegExp(`"[^"]*\\b${c}\\b`));
  });
  it("a identidade vem só de ctx.getUserId() e a audiência é integration", () => {
    expect(src).toContain("ctx.getUserId()");
    const mod = readFileSync("src/lib/images/mcp-property-images.server.ts", "utf8");
    expect(mod).toContain('"integration"');
    expect(mod).toContain("callerFromMcpCredential(credentialUserId)");
  });
  it("list_properties e recent_guide_events não tocam imagem", () => {
    for (const f of ["list-properties", "recent-guide-events"]) {
      const t = readFileSync(`src/lib/mcp/tools/${f}.ts`, "utf8");
      expect(t).not.toMatch(/hero_image_url|gallery_images|theme_images|brand_logo_url|_media/);
    }
  });
});
