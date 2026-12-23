import { beforeEach, describe, expect, it, vi } from "vitest";

// H5.2 Onda 4a, gate do GPT: getMyProperty exercitado por inteiro (runGetMyProperty) com Storage em falha global,
// resposta nula e resposta parcial; nenhuma referência crua de bucket chega ao cliente. Dados sintéticos.
const ORIGIN = "https://proj.supabase.co";
const OWNER = "owner-a";
const MEMBER = "member-1";
const USER = "user-1";
const pub = (o: string, f: string) => `${ORIGIN}/storage/v1/object/public/property-images/${o}/${f}`;
const EXT = "https://a0.muscache.com/im/pictures/abc.jpg";

const state = vi.hoisted(() => ({
  mode: "ok" as "ok" | "throws" | "error" | "null" | "partial",
  adminMode: "ok" as "ok" | "throws",
}));

vi.mock("@tanstack/react-start", () => ({
  createServerOnlyFn: <T,>(fn: T) => fn,
  createServerFn: () => {
    const chain: Record<string, unknown> = {};
    for (const k of ["middleware", "inputValidator", "handler"]) chain[k] = () => chain;
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/permissions/permission.enforce.server", () => ({ enforce: async () => undefined }));

const row = () => ({
  id: "p1",
  owner_id: OWNER,
  name: "Casa",
  hero_image_url: `storage://property-images/${OWNER}/h.jpg`,
  gallery_images: [pub(OWNER, "g1.jpg"), EXT],
  theme_images: { faq: pub(OWNER, "f.jpg") },
  checkin_media: [{ url: pub(OWNER, "a.jpg"), type: "image" }, { url: pub(MEMBER, "b.jpg"), type: "image" }],
  gate_media: [{ url: pub("ex-membro", "c.jpg"), type: "image" }],
  lock_media: [],
  brand_logo_url: pub(OWNER, "logo.png"),
  gate_video_url: EXT,
  foto_extra_futura: pub(OWNER, "x.jpg"),
});

function chain(data: unknown, single?: unknown) {
  const c: Record<string, unknown> = {};
  for (const k of ["select", "eq", "order"]) c[k] = () => c;
  c.maybeSingle = async () => ({ data: single ?? null, error: null });
  c.then = (res: (v: unknown) => unknown) => Promise.resolve({ data, error: null }).then(res);
  return c;
}
function userClient() {
  return {
    from: (t: string) => (t === "properties" ? chain(null, row()) : chain([])),
    storage: {
      from: () => ({
        createSignedUrls: async (paths: string[]) => {
          if (state.mode === "throws") throw new Error("storage fora");
          if (state.mode === "error") return { data: null, error: { message: "x" } };
          if (state.mode === "null") return { data: null, error: null };
          const list = state.mode === "partial" ? paths.slice(0, 1) : paths;
          return { data: list.map((p) => ({ path: p, signedUrl: `${ORIGIN}/storage/v1/object/sign/property-images/${p}?token=T` })), error: null };
        },
      }),
    },
  };
}
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (t: string) => (t === "properties" ? chain(null, { owner_id: OWNER }) : chain([{ member_user_id: MEMBER }])),
    rpc: async () => ({ data: true, error: null }),
    storage: {
      from: () => ({
        createSignedUrls: async (paths: string[]) => {
          if (state.mode !== "ok" && state.mode !== "partial") throw new Error("storage fora");
          return { data: paths.map((p) => ({ path: p, signedUrl: `${ORIGIN}/storage/v1/object/sign/property-images/${p}?token=T` })), error: null };
        },
      }),
    },
  },
}));

beforeEach(() => {
  state.mode = "ok";
  process.env["SUPABASE_URL"] = ORIGIN;
  process.env["SUPABASE_SERVICE_ROLE_KEY"] = "teste-chave-local";
});

async function call() {
  const { runGetMyProperty } = await import("../properties.functions");
  return (runGetMyProperty as unknown as (d: unknown, c: unknown) => Promise<{ property: Record<string, unknown> }>)(
    { id: "p1" },
    { userId: USER, supabase: userClient() },
  );
}
const leaks = (o: unknown) => JSON.stringify(o).match(/storage:\/\/|\/object\/public\/|\/object\/authenticated\/|\/object\/sign\/[^"?]*"/g) ?? [];

describe("getMyProperty integral: nenhuma referência crua de bucket chega ao cliente", () => {
  for (const mode of ["ok", "throws", "error", "null", "partial"] as const) {
    it(`Storage ${mode}`, async () => {
      state.mode = mode;
      const { property } = await call();
      expect(leaks(property)).toEqual([]);
      expect(property.gate_video_url).toBe(EXT);
      expect((property.gallery_images as string[])[1]).toBe(EXT);
      expect(property.name).toBe("Casa");
      const mid = JSON.stringify([property.checkin_media, property.gate_media, property.brand_logo_url, property.foto_extra_futura, property.hero_image_url]);
      expect(mid).not.toMatch(/"url":null|^\[null|,null[,\]]/);
    });
  }
  it("em sucesso, links assinados com token e pasta de ex-membro só como indisponível", async () => {
    const { property } = await call();
    expect(String(property.hero_image_url)).toMatch(/token=T#h5=/);
    expect((property.checkin_media as { url: string }[])[0].url).toMatch(/token=T/);
    expect((property.gate_media as { url: string }[])[0].url).toMatch(/^h5img:/);
  });
  it("em falha global tudo de bucket vira h5img (preservável), sem cair para vazio", async () => {
    state.mode = "throws";
    const { property } = await call();
    expect(String(property.hero_image_url)).toMatch(/^h5img:/);
    expect((property.checkin_media as { url: string }[]).every((m) => /^h5img:/.test(m.url))).toBe(true);
    expect(String(property.brand_logo_url)).toMatch(/^h5img:/);
    expect(String(property.foto_extra_futura)).toMatch(/^h5img:/);
  });
});
