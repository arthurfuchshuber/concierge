/**
 * H5.2 Onda 2 (L21): fotos do guia público. Oráculo O-LEI/O-SRV (ONDA2-L21).
 * Sem rede nem banco: portas falsas; relógio fixo.
 */
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";

const UID = "11111111-1111-4111-8111-111111111111";
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: () => ({
      select: () => ({
        eq: (_c: string, slug: string) => ({
          maybeSingle: async () => ({ data: slug === "casa-a" ? { id: "p1", owner_id: UID } : null, error: null }),
        }),
      }),
    }),
    rpc: async () => ({ data: false, error: null }),
  },
}));
import { createGuidePreviewTokenFor, issueGuidePreviewProof, type GuidePreviewProof } from "@/lib/guide-preview.server";
let PROOF: GuidePreviewProof;
beforeAll(async () => {
  process.env["SUPABASE_SERVICE_ROLE_KEY"] = "teste-chave-local";
  PROOF = (await issueGuidePreviewProof("casa-a", await createGuidePreviewTokenFor("casa-a", UID)))!;
});
import {
  GUIDE_COVER_FIELDS,
  GUIDE_LEGACY_SIGNED_FIELDS,
  resolveGuideCovers,
  signGuideAccessMedia,
} from "../guide-images.server";
import { callerFromGuestGuide, callerFromGuidePreview, resolvePropertyImage } from "../property-image-resolver.server";
import type { ImageResolverPorts, PropertyImageRecord } from "../property-image-resolver.server";

const ORIGIN = "https://proj.supabase.co";
const OWNER = "owner-a";
const MEMBER = "member-1";
const EX = "ex-member";
const canon = (o: string, f: string) => `storage://property-images/${o}/${f}`;
const old = (o: string, f: string) =>
  `${ORIGIN}/storage/v1/object/public/property-images/${o}/${f}`;
const EXT = "https://a0.muscache.com/im/pictures/abc.jpg";

function record(over: Partial<PropertyImageRecord> = {}): PropertyImageRecord {
  return {
    id: "p1",
    owner_id: OWNER,
    slug: "casa-a",
    published: true,
    hero_image_url: null,
    gallery_images: [],
    theme_images: {},
    ...over,
  };
}

function ports(opts: { members?: string[]; failSign?: boolean; calls?: string[][] } = {}): ImageResolverPorts {
  return {
    supabaseOrigin: ORIGIN,
    now: () => Date.UTC(2026, 11, 18, 12, 0, 0),
    async loadProperty() {
      throw new Error("não deve reler o imóvel");
    },
    async userCanAccessProperty() {
      return false;
    },
    async hasAdminRole() {
      return false;
    },
    async allowedImageOwners() {
      return opts.members ?? [MEMBER];
    },
    async createSignedUrls(paths, ttl) {
      opts.calls?.push([...paths, `ttl=${ttl}`]);
      if (opts.failSign) throw new Error("storage fora");
      return paths.map((p) => ({ path: p, signedUrl: `https://signed/${p}?ttl=${ttl}` }));
    },
  };
}

const ctx = (r: PropertyImageRecord, extra: Partial<{ slug: string; preview: boolean; p: ImageResolverPorts }> = {}) => ({
  record: r,
  slug: extra.slug ?? "casa-a",
  previewProof: extra.preview ? PROOF : null,
  ports: extra.p ?? ports(),
});

describe("O-SRV capas do guia pelo resolvedor (public_guide)", () => {
  it("O-SRV-1/7 publicado + slug certo: hero, galeria e temas assinados por 3600 s, formato e ordem iguais", async () => {
    const r = record({
      hero_image_url: canon(OWNER, "h.jpg"),
      gallery_images: [canon(OWNER, "g2.jpg"), canon(OWNER, "g1.jpg"), EXT],
      theme_images: { cozinha: canon(OWNER, "c.jpg"), sala: EXT },
    });
    const out = await resolveGuideCovers({ name: "Casa", ...r } as Record<string, unknown>, ctx(r));
    expect(out.name).toBe("Casa");
    expect(out.hero_image_url).toBe(`https://signed/${OWNER}/h.jpg?ttl=3600`);
    expect(out.gallery_images).toEqual([`https://signed/${OWNER}/g2.jpg?ttl=3600`, `https://signed/${OWNER}/g1.jpg?ttl=3600`, EXT]);
    expect(out.theme_images).toEqual({ cozinha: `https://signed/${OWNER}/c.jpg?ttl=3600`, sala: EXT });
  });

  it("O-SRV-2 pasta de membro ativo assina; de ex-membro ou terceiro = null", async () => {
    const r = record({
      gallery_images: [canon(MEMBER, "a.jpg"), canon(EX, "b.jpg"), canon("terceiro", "c.jpg")],
    });
    const out = await resolveGuideCovers({ ...r } as Record<string, unknown>, ctx(r));
    expect(out.gallery_images).toEqual([`https://signed/${MEMBER}/a.jpg?ttl=3600`, null, null]);
  });

  it("O-SRV-2b URL antiga do bucket (pública) no banco também vira link assinado novo", async () => {
    const r = record({ hero_image_url: old(OWNER, "h.jpg") });
    const out = await resolveGuideCovers({ ...r } as Record<string, unknown>, ctx(r));
    expect(out.hero_image_url).toBe(`https://signed/${OWNER}/h.jpg?ttl=3600`);
  });

  it("O-SRV-4 storage fora do ar: itens do bucket = null, externas seguem, nunca URL crua", async () => {
    const r = record({ hero_image_url: canon(OWNER, "h.jpg"), gallery_images: [EXT] });
    const out = await resolveGuideCovers({ ...r } as Record<string, unknown>, ctx(r, { p: ports({ failSign: true }) }));
    expect(out.hero_image_url).toBeNull();
    expect(out.gallery_images).toEqual([EXT]);
    expect(JSON.stringify(out)).not.toContain("/storage/v1/object/");
  });

  it("O-SRV-5 rascunho sem preview: nada resolve; com preview: assina", async () => {
    const r = record({ published: false, hero_image_url: canon(OWNER, "h.jpg") });
    const sem = await resolveGuideCovers({ ...r } as Record<string, unknown>, ctx(r));
    expect(sem.hero_image_url).toBeNull();
    const com = await resolveGuideCovers({ ...r } as Record<string, unknown>, ctx(r, { preview: true }));
    expect(com.hero_image_url).toBe(`https://signed/${OWNER}/h.jpg?ttl=3600`);
  });

  it("O-SRV-5b preview NÃO libera outro slug", async () => {
    const r = record({ published: false, hero_image_url: canon(OWNER, "h.jpg") });
    const out = await resolveGuideCovers({ ...r } as Record<string, unknown>, ctx(r, { preview: true, slug: "outra-casa" }));
    expect(out.hero_image_url).toBeNull();
  });

  it("O-SRV-6 slug diferente do imóvel: nada resolve (nem publicado)", async () => {
    const r = record({ hero_image_url: canon(OWNER, "h.jpg"), gallery_images: [EXT] });
    const out = await resolveGuideCovers({ ...r } as Record<string, unknown>, ctx(r, { slug: "outra" }));
    expect(out.hero_image_url).toBeNull();
    expect(out.gallery_images).toEqual([null]);
  });

  it("O-SRV-3 referência inválida ou http = null (fecha por falta de prova)", async () => {
    const r = record({ gallery_images: ["http://x.com/a.jpg", "lixo", EXT] });
    const out = await resolveGuideCovers({ ...r } as Record<string, unknown>, ctx(r));
    expect(out.gallery_images).toEqual([null, null, EXT]);
  });

  it("vazio/nulo ficam como estão e campos fora da lista não são tocados", async () => {
    const r = record({ hero_image_url: null });
    const v = { ...r, name: canon(OWNER, "n.jpg"), tagline: "x", checkin_media: [{ url: canon(OWNER, "m.jpg"), type: "image" }] } as Record<string, unknown>;
    const out = await resolveGuideCovers(v, ctx(r));
    expect(out.hero_image_url).toBeNull();
    expect(out.name).toBe(canon(OWNER, "n.jpg"));
    expect(out.checkin_media).toEqual(v.checkin_media);
  });

  it("resolvedor que lança: tudo null, nunca a referência crua", async () => {
    const r = record({ hero_image_url: canon(OWNER, "h.jpg"), gallery_images: [EXT] });
    const bad = { ...ports(), now: () => { throw new Error("relógio"); } };
    const out = await resolveGuideCovers({ ...r } as Record<string, unknown>, ctx(r, { p: bad as never }));
    expect(out.hero_image_url).toBeNull();
    expect(JSON.stringify(out)).not.toContain("storage://");
  });

  it("o imóvel resolvido é o registro recebido, nunca outro id", async () => {
    const r = record({ hero_image_url: canon(OWNER, "h.jpg") });
    const out = await resolveGuideCovers({ ...r } as Record<string, unknown>, { ...ctx(r), record: { ...r, id: "p1" } });
    expect(out.hero_image_url).not.toBeNull();
    const calls: string[] = [];
    const p = { ...ports(), loadProperty: async (id: string) => { calls.push(id); return null; } };
    await resolveGuideCovers({ ...r } as Record<string, unknown>, ctx(r, { p: p as never }));
    expect(calls).toEqual([]); // não relê: usa o registro já lido pelo guia
  });

  it("uma única chamada de assinatura para todas as capas do guia", async () => {
    const calls: string[][] = [];
    const r = record({ hero_image_url: canon(OWNER, "h.jpg"), gallery_images: [canon(OWNER, "g.jpg")], theme_images: { a: canon(OWNER, "t.jpg") } });
    await resolveGuideCovers({ ...r } as Record<string, unknown>, ctx(r, { p: ports({ calls }) }));
    expect(calls).toHaveLength(1);
    expect(calls[0]).toHaveLength(4); // 3 caminhos + ttl
  });
});

describe("O-LEI mídias de acesso e logo seguem na assinatura legada, lista fechada", () => {
  it("O-LEI-2 só os 4 campos vão ao assinador legado, com dono + membros", async () => {
    let seen: Record<string, unknown> | null = null;
    let prefixes: string[] = [];
    const v = {
      hero_image_url: "H",
      checkin_media: [{ url: "a", type: "image" }],
      gate_media: [],
      lock_media: [],
      brand_logo_url: "L",
      name: "N",
    } as Record<string, unknown>;
    const out = await signGuideAccessMedia(v, {
      allowedOwnerPrefixes: [OWNER, MEMBER],
      sign: async (sub, o) => {
        seen = sub;
        prefixes = o.allowedOwnerPrefixes;
        return { ...sub, brand_logo_url: "L-assinado" };
      },
    });
    expect(Object.keys(seen!).sort()).toEqual([...GUIDE_LEGACY_SIGNED_FIELDS].sort());
    expect(prefixes).toEqual([OWNER, MEMBER]);
    expect(out.brand_logo_url).toBe("L-assinado");
    expect(out.hero_image_url).toBe("H");
    expect(out.name).toBe("N");
  });

  it("O-SRV-4b storage fora do ar na assinatura legada: assinador devolve o valor original e a referência crua vira null", async () => {
    const raw = old(OWNER, "porta.jpg");
    const v = {
      checkin_media: [{ url: raw, type: "image" }, { url: EXT, type: "image" }, { url: canon(OWNER, "x.jpg"), type: "image" }],
      gate_media: [{ url: `${ORIGIN}/storage/v1/object/authenticated/property-images/${OWNER}/p.jpg`, type: "image" }],
      lock_media: [{ url: `${ORIGIN}/storage/v1/object/sign/property-images/${OWNER}/l.jpg`, type: "image" }],
      brand_logo_url: raw,
    } as Record<string, unknown>;
    const out = await signGuideAccessMedia(v, { allowedOwnerPrefixes: [OWNER], sign: async (sub) => sub });
    expect(JSON.stringify(out)).not.toContain("/storage/v1/object/");
    expect(JSON.stringify(out)).not.toContain("storage://");
    expect((out.checkin_media as Array<{ url: string | null }>).map((x) => x.url)).toEqual([null, EXT, null]);
    expect(out.brand_logo_url).toBeNull();
  });

  it("O-SRV-4c assinador que lança também fecha em null; link assinado com token e externa passam", async () => {
    const raw = old(OWNER, "porta.jpg");
    const ok = `${ORIGIN}/storage/v1/object/sign/property-images/${OWNER}/a.jpg?token=abc`;
    const lancando = await signGuideAccessMedia({ brand_logo_url: raw } as Record<string, unknown>, {
      allowedOwnerPrefixes: [OWNER],
      sign: async () => { throw new Error("storage"); },
    });
    expect(lancando.brand_logo_url).toBeNull();
    const bom = await signGuideAccessMedia({ brand_logo_url: raw, lock_media: [{ url: EXT }] } as Record<string, unknown>, {
      allowedOwnerPrefixes: [OWNER],
      sign: async (sub) => ({ ...sub, brand_logo_url: ok }),
    });
    expect(bom.brand_logo_url).toBe(ok);
    expect(bom.lock_media).toEqual([{ url: EXT }]);
  });

  it("O-LEI-3 listas fechadas e disjuntas", () => {
    expect([...GUIDE_COVER_FIELDS]).toEqual(["hero_image_url", "gallery_images", "theme_images"]);
    expect([...GUIDE_LEGACY_SIGNED_FIELDS]).toEqual(["checkin_media", "gate_media", "lock_media", "brand_logo_url"]);
    for (const f of GUIDE_COVER_FIELDS) expect((GUIDE_LEGACY_SIGNED_FIELDS as readonly string[]).includes(f)).toBe(false);
  });
});

describe("O-LEI fonte de getPublicGuide", () => {
  const src = readFileSync("src/lib/guide.functions.ts", "utf8");
  it("O-LEI-1 capas pelo resolvedor e mídias pela assinatura legada; sem prefixos montados à mão", () => {
    expect(src).toContain("resolveGuideCovers(safeProp");
    expect(src).toContain("signGuideAccessMedia(withCovers");
    expect(src).toContain("previewProof,");
    expect(src).not.toMatch(/signPropertyImages\(supabaseAdmin, safeProp/);
    expect(src).not.toContain("imgOwnerIds");
  });
  it("O-LEI-2b mídias de acesso assinadas com dono + membros ativos (porta allowedImageOwners)", () => {
    expect(src).toContain("loadAllowedImageOwners(supabaseAdmin");
    expect(src).toMatch(/allowedOwnerPrefixes: \[\(prop as any\)\.owner_id as string, \.\.\.memberOwners\]/);
  });
  it("O-LEI-4 preview só do token verificado (isPreview vem de verifyGuidePreviewToken)", () => {
    expect(src).toContain("const previewProof = await issueGuidePreviewProof(data.slug, data.previewToken ?? null)");
    expect(src).toContain("const isPreview = previewProof !== null");
    expect(src.match(/issueGuidePreviewProof\(/g)).toHaveLength(1); // uma só validação
    expect(src).not.toContain("verifyGuidePreviewToken");
    expect(src).not.toMatch(/preview:\s*true/);
    expect(src).not.toMatch(/data\.preview\b/);
  });
  it("O-LEI-5 lista de campos do select = capas + mídias + demais conhecidos (nenhum campo de imagem novo)", () => {
    const sel = /\.select\("(id,owner_id,slug,name,tagline,hero_image_url[^"]+)"\)/.exec(src)![1].split(",");
    const imageLike = sel.filter((c) => /(image|images|media|logo)/.test(c));
    expect(imageLike.sort()).toEqual(
      [...GUIDE_COVER_FIELDS, ...GUIDE_LEGACY_SIGNED_FIELDS].sort(),
    );
  });
});

describe("O-SRV preview não é forjável", () => {
  it("callerFromGuestGuide ignora qualquer segundo argumento (não há como ligar preview por ali)", async () => {
    const r = record({ published: false, hero_image_url: canon(OWNER, "h.jpg") });
    const forged = (callerFromGuestGuide as unknown as (s: string, p?: unknown) => ReturnType<typeof callerFromGuestGuide>)("casa-a", true)!;
    const res = await resolvePropertyImage({ propertyId: "p1", imageReference: r.hero_image_url }, "public_guide", forged, { ...ports(), loadProperty: async () => r });
    expect(res).toBeNull();
  });
  it("objeto copiado à mão com preview:true não é aceito (identidade vem do registro do servidor)", async () => {
    const r = record({ published: false, hero_image_url: canon(OWNER, "h.jpg") });
    const fake = { kind: "guest_guide", slug: "casa-a", preview: true } as never;
    const res = await resolvePropertyImage({ propertyId: "p1", imageReference: r.hero_image_url }, "public_guide", fake, { ...ports(), loadProperty: async () => r });
    expect(res).toBeNull();
  });
  it("callerFromGuidePreview sem prova, com prova falsa ou de outro slug = null", () => {
    expect(callerFromGuidePreview("casa-a", undefined)).toBeNull();
    expect(callerFromGuidePreview("casa-a", {})).toBeNull();
    expect(callerFromGuidePreview("casa-a", Object.freeze({}))).toBeNull();
    expect(callerFromGuidePreview("outra", PROOF)).toBeNull();
    expect(callerFromGuidePreview("", PROOF)).toBeNull();
    expect(callerFromGuidePreview("casa-a", PROOF)).not.toBeNull();
  });
  it("a prova só nasce de token válido, do mesmo slug, não expirado e com acesso atual", async () => {
    expect(await issueGuidePreviewProof("casa-a", null)).toBeNull();
    expect(await issueGuidePreviewProof("casa-a", "lixo")).toBeNull();
    const outro = await createGuidePreviewTokenFor("casa-a", UID);
    expect(await issueGuidePreviewProof("outro-slug", outro)).toBeNull(); // token preso ao slug
    const adulterado = outro.replace(/.$/, (c) => (c === "A" ? "B" : "A"));
    expect(await issueGuidePreviewProof("casa-a", adulterado)).toBeNull();
    const expirado = `${Date.now() - 1000}.${UID}.x`;
    expect(await issueGuidePreviewProof("casa-a", expirado)).toBeNull();
    const semAcesso = await createGuidePreviewTokenFor("casa-a", "22222222-2222-4222-8222-222222222222");
    expect(await issueGuidePreviewProof("casa-a", semAcesso)).toBeNull(); // acesso revogado/ausente
  });
});
