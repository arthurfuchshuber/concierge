/**
 * H5.2 Onda 4a (L3): fotos do editor do imóvel. Oráculo O-L3. Sem rede nem banco: portas falsas, dados sintéticos.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { LEGACY_EDITOR_FIELDS, otherEditorFields, presentEditorImages, reconcileEditorImages, handleOf, writeIfPhotosUnchanged, PHOTO_WRITE_ATTEMPTS, legacyEditorFields, presentLegacyEditorFields, EditorImageError } from "../editor-images.server";
import { openHandle, sealHandle } from "../editor-image-handles.server";
import type { ImageResolverPorts } from "../property-image-resolver.server";

const ORIGIN = "https://proj.supabase.co";
const OWNER = "owner-a";
const MEMBER = "member-1";
const U = "user-1";
const NOW = Date.UTC(2026, 11, 23, 12, 0, 0);
const canon = (o: string, f: string) => `storage://property-images/${o}/${f}`;
const EXT = "https://a0.muscache.com/im/pictures/abc.jpg";
beforeAll(() => {
  process.env["SUPABASE_SERVICE_ROLE_KEY"] = "teste-chave-local";
});

function ports(o: { access?: boolean; fail?: boolean; ttl?: number[] } = {}): ImageResolverPorts {
  return {
    supabaseOrigin: ORIGIN,
    now: () => NOW,
    async loadProperty() {
      throw new Error("não deve reler");
    },
    async userCanAccessProperty() {
      return o.access ?? true;
    },
    async hasAdminRole() {
      return false;
    },
    async allowedImageOwners() {
      return [MEMBER];
    },
    async createSignedUrls(paths, ttl) {
      o.ttl?.push(ttl);
      if (o.fail) throw new Error("storage fora");
      return paths.map((p) => ({ path: p, signedUrl: `${ORIGIN}/storage/v1/object/sign/property-images/${p}?token=T` }));
    },
  };
}
const rec = (over: Record<string, unknown> = {}) => ({
  id: "p1",
  owner_id: OWNER,
  slug: "a",
  published: true,
  hero_image_url: canon(OWNER, "h.jpg"),
  gallery_images: [canon(OWNER, "g1.jpg"), EXT, canon(MEMBER, "g3.jpg")],
  theme_images: { faq: canon(OWNER, "f.jpg") },
  ...over,
});
const stored = (r: ReturnType<typeof rec>) => ({ hero_image_url: r.hero_image_url, gallery_images: r.gallery_images, theme_images: r.theme_images });
const deps = (r: ReturnType<typeof rec>, over: Record<string, unknown> = {}) => ({
  userId: U,
  propertyId: "p1",
  stored: stored(r),
  allowedOwners: [OWNER, MEMBER],
  origin: ORIGIN,
  now: NOW,
  ...over,
});
const form = async (r: ReturnType<typeof rec>, p = ports()) => presentEditorImages(r, { userId: U, ports: p });

describe("O-L3 leitura", () => {
  it("fotos do bucket voltam com link de 15 min e alça; externa passa igual", async () => {
    const ttl: number[] = [];
    const out = await form(rec(), ports({ ttl }));
    expect(ttl).toEqual([900]);
    expect(out.hero_image_url as string).toMatch(/^https:\/\/proj\.supabase\.co\/.*#h5=[A-Za-z0-9_-]+$/);
    expect((out.gallery_images as string[])[1]).toBe(EXT);
    expect(JSON.stringify(out)).not.toContain("storage://");
  });
  it("sem acesso ou storage fora: vira h5img:<alça> (nunca vazio, nunca null)", async () => {
    for (const p of [ports({ access: false }), ports({ fail: true })]) {
      const out = await form(rec(), p);
      expect(out.hero_image_url as string).toMatch(/^h5img:[A-Za-z0-9_-]+$/);
      expect((out.gallery_images as string[])[0]).toMatch(/^h5img:/);
      expect((out.gallery_images as string[])[1]).toBe(EXT);
    }
  });
  it("alça: outro usuário, outro imóvel, expirada e adulterada são recusadas; a certa abre", () => {
    const t = sealHandle({ userId: U, propertyId: "p1" }, "hero_image_url", canon(OWNER, "h.jpg"), NOW);
    expect(openHandle(t, { userId: U, propertyId: "p1" }, NOW)?.ref).toBe(canon(OWNER, "h.jpg"));
    expect(openHandle(t, { userId: "x", propertyId: "p1" }, NOW)).toBeNull();
    expect(openHandle(t, { userId: U, propertyId: "p2" }, NOW)).toBeNull();
    expect(openHandle(t, { userId: U, propertyId: "p1" }, NOW + 61 * 60_000)).toBeNull();
    expect(openHandle(t.slice(0, -2) + (t.endsWith("AA") ? "BB" : "AA"), { userId: U, propertyId: "p1" }, NOW)).toBeNull();
    expect(t).not.toContain(OWNER);
  });
});

describe("O-L3 gravação", () => {
  it("abrir e salvar sem mexer (resolvidas, indisponíveis e externas) devolve exatamente o que está no banco", async () => {
    const r = rec();
    for (const p of [ports(), ports({ fail: true })]) {
      const f = await form(r, p);
      const out = reconcileEditorImages({ hero_image_url: f.hero_image_url, gallery_images: f.gallery_images, theme_images: f.theme_images }, deps(r));
      expect(out).toEqual(stored(r));
    }
  });
  it("foto indisponível + salvar preserva; trocar uma só preserva as outras", async () => {
    const r = rec();
    const f = await form(r, ports({ fail: true }));
    const g = f.gallery_images as string[];
    const out = reconcileEditorImages(
      { hero_image_url: f.hero_image_url, gallery_images: [g[0], "https://a0.muscache.com/im/pictures/novo.jpg", g[2]], theme_images: f.theme_images },
      deps(r),
    ) as { gallery_images: string[]; hero_image_url: string };
    expect(out.hero_image_url).toBe(canon(OWNER, "h.jpg"));
    expect(out.gallery_images).toEqual([canon(OWNER, "g1.jpg"), "https://a0.muscache.com/im/pictures/novo.jpg", canon(MEMBER, "g3.jpg")]);
  });
  it("remoção explícita (null ou fora da lista) remove só aquele item", async () => {
    const r = rec();
    const f = await form(r);
    const g = f.gallery_images as string[];
    const out = reconcileEditorImages({ hero_image_url: null, gallery_images: [g[1], g[2]], theme_images: f.theme_images }, deps(r)) as Record<string, unknown>;
    expect(out.hero_image_url).toBeNull();
    expect(out.gallery_images).toEqual([EXT, canon(MEMBER, "g3.jpg")]);
    expect(out.theme_images).toEqual(r.theme_images);
  });
  it("reordenar a galeria com item indisponível preserva todos", async () => {
    const r = rec();
    const f = await form(r, ports({ fail: true }));
    const g = f.gallery_images as string[];
    const out = reconcileEditorImages({ gallery_images: [g[2], g[1], g[0]] }, deps(r)) as { gallery_images: string[] };
    expect(out.gallery_images).toEqual([canon(MEMBER, "g3.jpg"), EXT, canon(OWNER, "g1.jpg")]);
  });
  it("campo ausente não é tocado", () => {
    expect(reconcileEditorImages({}, deps(rec()))).toEqual({});
  });
  it("alça de outro usuário/imóvel/campo, expirada ou h5img inválido: recusa tudo", async () => {
    const r = rec();
    const f = await form(r);
    const hero = f.hero_image_url as string;
    const run = (v: unknown, d = deps(r)) => () => reconcileEditorImages({ hero_image_url: v }, d);
    expect(run(hero, deps(r, { userId: "outro" }))).toThrow(EditorImageError);
    expect(run(hero, deps(r, { propertyId: "p2" }))).toThrow(EditorImageError);
    expect(run(hero, deps(r, { now: NOW + 2 * 3600_000 }))).toThrow(EditorImageError);
    expect(() => reconcileEditorImages({ gallery_images: [hero] }, deps(r))).toThrow(EditorImageError);
    expect(run("h5img:AAAAAAAAAAAAAAAAAAAAAAAA")).toThrow(EditorImageError);
    expect(run("h5img:!!malformada")).toThrow(EditorImageError);
  });
  it("foto alterada por outra pessoa depois da leitura: recusa (não restaura nem sobrescreve)", async () => {
    const r = rec();
    const f = await form(r);
    const changed = rec({ hero_image_url: canon(OWNER, "trocada.jpg") });
    let err: unknown;
    try {
      reconcileEditorImages({ hero_image_url: f.hero_image_url }, deps(changed));
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(EditorImageError);
    expect((err as EditorImageError).code).toBe("conflict");
  });
  it("link temporário sem alça nunca é gravado com token; só pasta do dono ou de membro ativo", () => {
    const r = rec();
    const sign = (p: string) => `${ORIGIN}/storage/v1/object/sign/property-images/${p}?token=SEGREDO`;
    const out = reconcileEditorImages({ gallery_images: [sign(`${OWNER}/novo.jpg`), sign(`${MEMBER}/n2.jpg`)] }, deps(r)) as { gallery_images: string[] };
    // H5.1-a: capas gravam a referência canônica, sem URL de acesso e sem token.
    expect(out.gallery_images).toEqual([canon(OWNER, "novo.jpg"), canon(MEMBER, "n2.jpg")]);
    expect(JSON.stringify(out)).not.toContain("SEGREDO");
    expect(() => reconcileEditorImages({ gallery_images: [sign("estranho/x.jpg")] }, deps(r))).toThrow(EditorImageError);
  });
  it("link temporário da MESMA foto já guardada grava o original (sem token)", () => {
    const orig = `${ORIGIN}/storage/v1/object/sign/property-images/${OWNER}/h.jpg`;
    const r = rec({ hero_image_url: orig });
    const out = reconcileEditorImages({ hero_image_url: `${orig}?token=T` }, deps(r));
    expect(out.hero_image_url).toBe(orig);
  });
  it("handleOf reconhece os dois formatos", () => {
    expect(handleOf("https://x/y#h5=abc_-1")).toBe("abc_-1");
    expect(handleOf("h5img:abc_-1")).toBe("abc_-1");
    expect(handleOf(EXT)).toBeNull();
  });
});

describe("O-L3 ocorrências duplicadas, concorrência e ausência", () => {
  const dup = () => rec({ gallery_images: [canon(OWNER, "g1.jpg"), canon(OWNER, "g1.jpg"), EXT] });
  it("duas cópias da mesma foto: cada alça é uma ocorrência; reordenar e remover uma funcionam", async () => {
    const r = dup();
    const f = await form(r, ports({ fail: true }));
    const g = f.gallery_images as string[];
    expect(g[0]).not.toBe(g[1]);
    const swapped = reconcileEditorImages({ gallery_images: [g[2], g[1], g[0]] }, deps(r)) as { gallery_images: string[] };
    expect(swapped.gallery_images).toEqual([EXT, canon(OWNER, "g1.jpg"), canon(OWNER, "g1.jpg")]);
    const one = reconcileEditorImages({ gallery_images: [g[1], g[2]] }, deps(r)) as { gallery_images: string[] };
    expect(one.gallery_images).toEqual([canon(OWNER, "g1.jpg"), EXT]);
  });
  it("outra pessoa removeu QUALQUER cópia (inclusive a primeira): todas as alças daquela foto conflitam", async () => {
    const f = await form(dup());
    const g = f.gallery_images as string[];
    const after = rec({ gallery_images: [canon(OWNER, "g1.jpg"), EXT] });
    for (const only of [[g[0], g[2]], [g[1], g[2]], g]) {
      let err: unknown;
      try {
        reconcileEditorImages({ gallery_images: only }, deps(after));
      } catch (e) {
        err = e;
      }
      expect((err as EditorImageError).code).toBe("conflict");
    }
    // inclusão concorrente de uma terceira cópia também conflita
    const more = rec({ gallery_images: [canon(OWNER, "g1.jpg"), canon(OWNER, "g1.jpg"), canon(OWNER, "g1.jpg")] });
    expect(() => reconcileEditorImages({ gallery_images: g }, deps(more))).toThrow(EditorImageError);
  });
  it("a mesma alça enviada duas vezes é recusada", async () => {
    const f = await form(dup());
    const g = f.gallery_images as string[];
    expect(() => reconcileEditorImages({ gallery_images: [g[0], g[0]] }, deps(dup()))).toThrow(EditorImageError);
  });
  describe("gravação condicionada ao carimbo da linha", () => {
    // Linha de mentira com o mesmo contrato do banco: só grava com o carimbo exato e troca o carimbo a cada alteração.
    const T = (n: number) => `2026-12-27T09:01:04.75714${n}+00:00`;
    const setup = (outros: Array<(row: Record<string, unknown>) => void>, o: { podeGravar?: boolean } = {}) => {
      const row: Record<string, unknown> & { updated_at: string } = { ...rec(), updated_at: T(0) };
      let n = 0;
      const tentados: string[] = [];
      const guard = {
        stored: structuredClone(row),
        fields: ["hero_image_url", "gallery_images"] as const,
        write: async (stamp: string) => {
          tentados.push(stamp);
          const outro = outros.shift();
          if (outro) {
            outro(row);
            row.updated_at = T(++n);
          }
          if (o.podeGravar === false || row.updated_at !== stamp) return null;
          row.updated_at = T(++n);
          return { id: "p1" };
        },
        reread: async () => structuredClone(row),
        wait: async () => undefined,
      };
      return { row, guard, tentados };
    };
    it("sem ninguém no meio: grava na primeira, com o carimbo inteiro (microssegundos)", async () => {
      const { guard, tentados } = setup([]);
      expect(await writeIfPhotosUnchanged(guard)).toEqual({ status: "written", row: { id: "p1" } });
      expect(tentados).toEqual([T(0)]);
    });
    it("só outro campo mudou: tenta com o carimbo novo e grava, sem mexer no que o outro alterou", async () => {
      const { guard, row, tentados } = setup([(r) => (r["wifi_ssid"] = "novo")]);
      expect((await writeIfPhotosUnchanged(guard)).status).toBe("written");
      expect(tentados).toEqual([T(0), T(1)]);
      expect(row["wifi_ssid"]).toBe("novo");
    });
    it.each([
      ["galeria reordenada", (r: Record<string, unknown>) => (r["gallery_images"] = [...(r["gallery_images"] as string[])].reverse())],
      ["capa removida", (r: Record<string, unknown>) => (r["hero_image_url"] = null)],
    ])("foto mudou (%s): recusa sem nova tentativa", async (_n, muda) => {
      const { guard, tentados } = setup([muda]);
      expect(await writeIfPhotosUnchanged(guard)).toEqual({ status: "conflict" });
      expect(tentados).toHaveLength(1);
    });
    it("foto muda só na segunda tentativa: também recusa", async () => {
      const { guard } = setup([(r) => (r["wifi_ssid"] = "a"), (r) => (r["gallery_images"] = [])]);
      expect(await writeIfPhotosUnchanged(guard)).toEqual({ status: "conflict" });
    });
    it("linha mudando sem parar: desiste no número fixo de tentativas", async () => {
      const { guard, tentados } = setup(Array.from({ length: 50 }, (_x, i) => (r: Record<string, unknown>) => (r["wifi_ssid"] = String(i))));
      expect(await writeIfPhotosUnchanged(guard)).toEqual({ status: "busy" });
      expect(tentados).toHaveLength(PHOTO_WRITE_ATTEMPTS);
    });
    it("sem permissão para gravar (carimbo não mudou): não é conflito de fotos", async () => {
      const { guard, tentados } = setup([], { podeGravar: false });
      expect(await writeIfPhotosUnchanged(guard)).toEqual({ status: "denied" });
      expect(tentados).toHaveLength(1);
    });
  });
  it("galeria e temas ausentes não ganham default", () => {
    const src = readFileSync("src/lib/properties.functions.ts", "utf8");
    const schema = src.slice(src.indexOf("hero_image_url: EditorImageUrl,"), src.indexOf("marketplace_links: z.array"));
    expect(schema).not.toContain(".default(");
    expect(schema.match(/\.optional\(\)/g)?.length).toBeGreaterThanOrEqual(2);
  });
});

describe("O-L3 select(*): nenhuma coluna devolve referência crua de bucket (mídias legadas assinadas; demais colunas fechadas sem assinar)", () => {
  it("H5.1-c: o assinador legado recebe EXATAMENTE as quatro mídias; o resto não-capa só fecha referência de bucket", () => {
    const row = { id: "p1", hero_image_url: "x", gallery_images: [], theme_images: {}, checkin_media: [1], gate_media: [2], lock_media: [3], brand_logo_url: "l", coluna_futura: "c", gate_video_url: "v" };
    expect(Object.keys(legacyEditorFields(row)).sort()).toEqual(["brand_logo_url", "checkin_media", "gate_media", "lock_media"]);
    expect(Object.keys(otherEditorFields(row)).sort()).toEqual(["coluna_futura", "gate_video_url", "id"]);
    expect(LEGACY_EDITOR_FIELDS).toEqual(["checkin_media", "gate_media", "lock_media", "brand_logo_url"]);
  });
  it("H5.1-c: coluna futura com referência de Storage nunca chega ao assinador (só as quatro mídias chegam)", () => {
    const row = { id: "p1", hero_image_url: null, foto_extra_futura: `storage://property-images/${OWNER}/x.jpg`, checkin_media: [{ url: canon(OWNER, "a.jpg"), type: "image" }] };
    expect(Object.keys(legacyEditorFields(row))).toEqual(["checkin_media"]);
    expect(JSON.stringify(legacyEditorFields(row))).not.toContain("x.jpg");
  });
  it("inventário: toda coluna de imagem/mídia de properties é capa ou passa pela assinatura legada", () => {
    const types = readFileSync("src/integrations/supabase/types.ts", "utf8");
    const body = types.slice(types.indexOf("      properties: {"));
    const row = body.slice(body.indexOf("Row: {"), body.indexOf("Insert: {"));
    const cols = [...row.matchAll(/^\s{10}(\w+):/gm)].map((m) => m[1]).filter((c) => /image|photo|media|logo|cover|avatar|picture|thumb/.test(c));
    expect(cols.sort()).toEqual(["brand_logo_url", "checkin_media", "gallery_images", "gate_media", "hero_image_url", "lock_media", "theme_images"]);
    const fake = Object.fromEntries(cols.map((c) => [c, "x"]));
    const legacy = Object.keys(legacyEditorFields(fake));
    const other = Object.keys(otherEditorFields(fake));
    for (const c of cols) expect(["hero_image_url", "gallery_images", "theme_images"].includes(c) || legacy.includes(c) || other.includes(c)).toBe(true);
    for (const c of ["hero_image_url", "gallery_images", "theme_images"]) expect(legacy.includes(c) || other.includes(c)).toBe(false);
  });
  it("o leitor devolve o legado SÓ por presentLegacyEditorFields (nunca o resultado cru do assinador)", () => {
    const src = readFileSync("src/lib/properties.functions.ts", "utf8");
    const body = src.slice(src.indexOf("export const runGetMyProperty"), src.indexOf("const SavePropertyInput"));
    expect(body).toContain("presentLegacyEditorFields(legacy");
    expect(body).not.toMatch(/\.\.\.legacySigned\b[^}]*signPropertyImages/);
    expect(body).not.toContain("const legacySigned = await signPropertyImages");
  });
  it("o leitor usa legacyEditorFields no registro inteiro (sem lista parcial)", () => {
    const src = readFileSync("src/lib/properties.functions.ts", "utf8");
    expect(src).toContain("const legacy = legacyEditorFields(row);");
    expect(src).not.toContain("GUIDE_LEGACY_SIGNED_FIELDS");
  });
});

describe("O-L3 mídias legadas fail-closed", () => {
  const media = (...f: string[]) => f.map((x) => ({ url: canon(OWNER, x), type: "image" }));
  const base = () => ({ checkin_media: media("a.jpg", "b.jpg"), gate_media: media("c.jpg"), lock_media: [], brand_logo_url: EXT, nota: "texto" });
  const run = (sign: (v: Record<string, unknown>) => Promise<Record<string, unknown>>) =>
    presentLegacyEditorFields(base(), { userId: U, propertyId: "p1", origin: ORIGIN, now: NOW, sign });
  const signed = (p: string) => `${ORIGIN}/storage/v1/object/sign/property-images/${p}?token=T`;
  const walk = (o: unknown, out: string[] = []): string[] => {
    if (typeof o === "string") out.push(o);
    else if (Array.isArray(o)) o.forEach((x) => walk(x, out));
    else if (o && typeof o === "object") Object.values(o).forEach((x) => walk(x, out));
    return out;
  };
  const raw = (o: unknown) => walk(o).filter((v) => /storage:\/\/|\/object\/(public|authenticated)\//.test(v) || (/\/object\/sign\//.test(v) && !/token=/.test(v)));
  it("falha global do Storage (lança), data nula (devolve o original) e resposta parcial: nada cru, nada vazio", async () => {
    const cases: Array<(v: Record<string, unknown>) => Promise<Record<string, unknown>>> = [
      async () => {
        throw new Error("storage fora");
      },
      async (v) => v,
      async (v) => JSON.parse(JSON.stringify(v).replace(canon(OWNER, "a.jpg"), signed(`${OWNER}/a.jpg`))),
      async (v) => JSON.parse(JSON.stringify(v).replace(canon(OWNER, "c.jpg"), "null").replace('"null"', "null")),
      async (v) => JSON.parse(JSON.stringify(v).replace(canon(OWNER, "a.jpg"), `${ORIGIN}/storage/v1/object/public/property-images/${OWNER}/a.jpg`)),
    ];
    for (const sign of cases) {
      const out = await run(sign);
      expect(raw(out)).toEqual([]);
      const all = walk(out);
      expect(all).toContain(EXT);
      expect(all).toContain("texto");
      const urls = [...(out.checkin_media as { url: unknown }[]), ...(out.gate_media as { url: unknown }[])].map((m) => m.url);
      expect(urls.every((u) => typeof u === "string" && (/^h5img:/.test(u as string) || /token=/.test(u as string)))).toBe(true);
    }
  });
  it("o link assinado de verdade passa; o indisponível volta ao original ao salvar", async () => {
    const out = await run(async (v) => JSON.parse(JSON.stringify(v).replace(canon(OWNER, "a.jpg"), signed(`${OWNER}/a.jpg`))));
    const m = out.checkin_media as { url: string }[];
    expect(m[0].url).toMatch(/token=T/);
    expect(m[1].url).toMatch(/^h5img:/);
    const stored = { checkin_media: media("a.jpg", "b.jpg"), gate_media: media("c.jpg"), lock_media: [], brand_logo_url: EXT };
    const fixed = reconcileEditorImages({ checkin_media: m, gate_media: out.gate_media, brand_logo_url: out.brand_logo_url }, deps(rec(), { stored })) as Record<string, unknown>;
    expect(fixed.checkin_media).toEqual(media("a.jpg", "b.jpg"));
    expect(fixed.gate_media).toEqual(media("c.jpg"));
    expect(fixed.brand_logo_url).toBe(EXT);
  });
  it("pasta fora de dono/membros (assinador devolve null) também vira indisponível e é preservada ao salvar", async () => {
    const legacy = { checkin_media: [{ url: canon("ex-membro", "z.jpg"), type: "image" }] };
    const out = await presentLegacyEditorFields(legacy, { userId: U, propertyId: "p1", origin: ORIGIN, now: NOW, sign: async () => ({ checkin_media: [{ url: null, type: "image" }] }) });
    expect((out.checkin_media as { url: string }[])[0].url).toMatch(/^h5img:/);
    const fixed = reconcileEditorImages({ checkin_media: out.checkin_media }, deps(rec(), { stored: legacy })) as Record<string, unknown>;
    expect(fixed.checkin_media).toEqual(legacy.checkin_media);
  });
  it("mídia de acesso ausente no envio não é tocada; marcador adulterado é recusado", () => {
    expect(reconcileEditorImages({}, deps(rec()))).toEqual({});
    expect(() => reconcileEditorImages({ gate_media: [{ url: "h5img:AAAAAAAAAAAAAAAAAAAAAAAA", type: "image" }] }, deps(rec(), { stored: { gate_media: media("c.jpg") } }))).toThrow(EditorImageError);
  });
  it("o schema aceita o marcador nas mídias e no logo e não tem default nas mídias", () => {
    const src = readFileSync("src/lib/properties.functions.ts", "utf8");
    const sch = src.slice(src.indexOf("checkin_media: z.array"), src.indexOf("access_mode: z.enum"));
    expect(sch.match(/url: EditorImageUrlRequired/g)?.length).toBe(3);
    expect(sch).toContain("brand_logo_url: EditorImageUrl,");
    expect(sch).not.toMatch(/_media: z\.array[\s\S]*?\.default\(\[\]\)/);
  });
});
