import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// H5.1: logo na edição em massa sem token (G1), rota própria do Google na capa (R2) e `storage://` sem reescrita (R3).
const ORIGIN = "https://proj.supabase.co";
const h = vi.hoisted(() => ({
  rows: [] as Array<{ id: string; owner_id: string; brand_logo_url: string | null }>,
  writes: [] as Array<Record<string, unknown>>,
  members: { dono: ["membro"], outro: [] } as Record<string, string[]>,
  membersFail: false,
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: () => ({ select: () => ({ in: async (_c: string, ids: string[]) => ({ data: h.rows.filter((r) => ids.includes(r.id)), error: null }) }) }) },
}));
vi.mock("@/lib/images/property-image-ports.server", () => ({
  createImageResolverPorts: () => ({
    supabaseOrigin: ORIGIN,
    allowedImageOwners: async (id: string) => {
      if (h.membersFail) throw new Error("falha");
      return h.members[h.rows.find((r) => r.id === id)!.owner_id];
    },
  }),
}));
vi.mock("@/lib/permissions/permission.enforce.server", () => ({ enforce: async () => undefined }));
vi.mock("@/lib/tenant-scope.server", () => ({ assertPropertiesWritable: async () => undefined, tenantScopeFromContext: async () => ({}) }));
vi.mock("@/lib/audit-log.server", () => ({ writeAuditLog: async () => undefined }));

import { parseBulkUpdateProperties, parseUpsertProperty, runBulkUpdateProperties } from "@/lib/properties.functions";
import { normalizeImageRefForWrite, reconcileEditorImages } from "../editor-images.server";
import { placePhotoUrl } from "@/lib/place-photo-sign";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const NAME = "places/ChIJabc_123-x/photos/AUy1_foto-9";
const EXT = "https://a0.muscache.com/im/x.jpg?im_w=720";
const signed = (p: string, tok = "?token=SEGREDO") => `${ORIGIN}/storage/v1/object/sign/property-images/${p}${tok}`;
const FOREIGN = "https://outro.supabase.co/storage/v1/object/sign/property-images/dono/l.png?token=T";

const sb = {
  // M7.5.76: quem edita pode alterar todos os imóveis do lote; aqui só a regra da FOTO recusa.
  rpc: async () => ({ data: true, error: null }),
  from: () => ({
    select: () => ({ in: async (_c: string, ids: string[]) => ({ data: h.rows.filter((r) => ids.includes(r.id)), error: null }) }),
    update: (row: Record<string, unknown>) => {
      h.writes.push(row);
      return { in: (_c: string, ids: string[]) => ({ select: async () => ({ data: ids.map((id) => ({ id })), error: null }) }) };
    },
  }),
};
const bulk = (logo: string | null, ids = [A], mode = "overwrite") =>
  runBulkUpdateProperties(parseBulkUpdateProperties({ ids, patch: { brand_logo_url: logo }, mode }), { userId: "u1", supabase: sb } as never);

const env = { ...process.env };
beforeAll(() => {
  process.env["GUEST_PASS_SECRET"] = "segredo-de-teste";
  process.env["SUPABASE_URL"] = ORIGIN;
});
afterAll(() => {
  process.env = env;
});
beforeEach(() => {
  h.writes.length = 0;
  h.membersFail = false;
  h.rows = [{ id: A, owner_id: "dono", brand_logo_url: null }, { id: B, owner_id: "dono", brand_logo_url: null }];
});

describe("logo na edição em massa", () => {
  it.each(["dono", "membro"])("foto do armazenamento (%s) é gravada sem token", async (owner) => {
    expect(await bulk(signed(`${owner}/l.png`), [A, B])).toEqual({ updated: 2 });
    expect(h.writes).toEqual([{ brand_logo_url: signed(`${owner}/l.png`, "") }]);
  });
  it("preencher só vazios também grava sem token", async () => {
    await bulk(signed("dono/l.png"), [A], "fill-empty");
    expect(h.writes).toEqual([{ brand_logo_url: signed("dono/l.png", "") }]);
  });
  it.each([[EXT, EXT], ["http://site.example/l.png", "https://site.example/l.png"], [null, null], ["", null]])("externo e vazio como hoje: %s", async (v, out) => {
    await bulk(v);
    expect(h.writes).toEqual([{ brand_logo_url: out }]);
  });
  it.each([FOREIGN, signed("estranho/l.png"), `${ORIGIN}/storage/v1/object/sign/avatars/dono/l.png?token=T`, "storage://avatars/dono/l.png"])("recusa sem gravar nada: %s", async (v) => {
    await expect(bulk(v)).rejects.toThrow("Não foi possível salvar as fotos");
    expect(h.writes).toEqual([]);
  });
  it("a pasta precisa valer para TODOS os imóveis do lote", async () => {
    h.rows[1].owner_id = "outro";
    await expect(bulk(signed("dono/l.png"), [A, B])).rejects.toThrow();
    expect(h.writes).toEqual([]);
  });
  it("falha ao listar membros: só a pasta do dono", async () => {
    h.membersFail = true;
    await bulk(signed("dono/l.png"));
    expect(h.writes).toHaveLength(1);
    await expect(bulk(signed("membro/l.png"))).rejects.toThrow();
  });
  it("logo igual ao guardado volta como está", async () => {
    h.rows[0].brand_logo_url = FOREIGN;
    await bulk(FOREIGN);
    expect(h.writes).toEqual([{ brand_logo_url: FOREIGN }]);
  });
  const pub = `${ORIGIN}/storage/v1/object/public/property-images/dono/l.png`;
  const forms = [signed("dono/l.png"), signed("dono/l.png", "?token=VELHO"), pub, signed("dono/l.png", ""), "storage://property-images/dono/l.png", null];
  it.each(forms.flatMap((a) => forms.map((b) => [a, b] as const)))("formas antigas guardadas (%s e %s): o lote grava sempre sem token", async (a, b) => {
    h.rows[0].brand_logo_url = a;
    h.rows[1].brand_logo_url = b;
    for (const sent of forms) if (sent) await bulk(sent, [A, B]);
    expect(new Set(h.writes.map((w) => w["brand_logo_url"]))).toEqual(new Set([signed("dono/l.png", "")]));
  });
  it("sem logo no pedido, nada muda no caminho", async () => {
    await runBulkUpdateProperties(parseBulkUpdateProperties({ ids: [A], patch: { checkin_note: "x" } }), { userId: "u1", supabase: sb } as never);
    expect(h.writes).toEqual([{ checkin_note: "x" }]);
  });
});

describe("salvar o cadastro: validação + reconciliação", () => {
  const save = (hero: string, stored: string | null = null) => {
    const p = parseUpsertProperty({
      id: A,
      property: { name: "x", slug: "x-y", owner_contact_id: B, hero_image_url: hero, gallery_images: [hero], theme_images: { faq: hero } },
    } as never).property!;
    return reconcileEditorImages(
      { hero_image_url: p.hero_image_url, gallery_images: p.gallery_images, theme_images: p.theme_images },
      { userId: "u1", propertyId: A, stored: { hero_image_url: stored, gallery_images: [stored], theme_images: { faq: stored } }, allowedOwners: ["dono"], origin: ORIGIN, now: 0 },
    );
  };
  const all = (v: string) => ({ hero_image_url: v, gallery_images: [v], theme_images: { faq: v } });

  it("rota do Google emitida pelo servidor é preservada", () => {
    const url = placePhotoUrl(NAME, 1600);
    expect(save(url)).toEqual(all(url));
  });
  it("rota sem assinatura só passa se já estava guardada", () => {
    const bare = `/api/public/place-photo?name=${encodeURIComponent(NAME)}&w=1600`;
    expect(save(bare, bare)).toEqual(all(bare));
    expect(() => save(bare)).toThrow();
  });
  it("storage:// chega inteiro; pasta alheia, outro bucket e caminho inválido são recusados", () => {
    expect(save("storage://property-images/dono/a.jpg")).toEqual(all("storage://property-images/dono/a.jpg"));
    for (const bad of ["storage://property-images/estranho/a.jpg", "storage://avatars/dono/a.jpg", "storage://property-images/dono/../a.jpg"]) expect(() => save(bad)).toThrow();
  });
  it("externo idêntico e armazenamento sem token, como antes", () => {
    expect(save(EXT)).toEqual(all(EXT));
    expect(save(signed("dono/a.jpg"))).toEqual(all("storage://property-images/dono/a.jpg"));
  });
  it.each(["/admin/guias", "/api/public/place-photo-x?name=places/a/photos/b", "//site.example/x.jpg"])("outro caminho interno segue recusado: %s", (v) => {
    expect(() => save(v)).toThrow();
  });
});

it("normalizeImageRefForWrite nunca devolve token em foto nova do armazenamento", () => {
  for (const form of ["canonical", "tokenless"] as const)
    expect(normalizeImageRefForWrite(signed("dono/a b.jpg".replace(" ", "%20")), { origin: ORIGIN, stored: [], allowedOwners: ["dono"], form })).not.toMatch(/token|SEGREDO/);
});
