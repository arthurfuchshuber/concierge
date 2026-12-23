/**
 * H5.1-a: gravação canônica das capas (storage://property-images/<caminho>) e adaptador do assinador legado.
 * Sem rede nem banco: clientes e portas falsos.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { reconcileEditorImages, EditorImageError } from "../editor-images.server";
import { signPropertyImages } from "@/lib/storage.server";

const ORIGIN = "https://proj.supabase.co";
const OWNER = "owner-a";
const MEMBER = "member-1";
const NOW = Date.UTC(2026, 11, 23, 12, 0, 0);
const sign = (p: string, tok = "?token=SEGREDO") => `${ORIGIN}/storage/v1/object/sign/property-images/${p}${tok}`;
const canon = (p: string) => `storage://property-images/${p}`;
const EXT = "https://a0.muscache.com/im/pictures/abc.jpg";
const base = (over: Record<string, unknown> = {}) => ({
  userId: "u1",
  propertyId: "p1",
  stored: { hero_image_url: null, gallery_images: [], theme_images: {}, checkin_media: null, gate_media: null, lock_media: null, brand_logo_url: null, ...over },
  allowedOwners: [OWNER, MEMBER],
  origin: ORIGIN,
  now: NOW,
});

describe("H5.1-a escrita canônica", () => {
  it("hero, galeria e temas gravam storage:// (nunca /object/sign/ nem token)", () => {
    const out = reconcileEditorImages(
      { hero_image_url: sign(`${OWNER}/h.jpg`), gallery_images: [sign(`${OWNER}/g.jpg`), EXT], theme_images: { faq: sign(`${MEMBER}/t.jpg`) } },
      base(),
    ) as Record<string, unknown>;
    expect(out["hero_image_url"]).toBe(canon(`${OWNER}/h.jpg`));
    expect(out["gallery_images"]).toEqual([canon(`${OWNER}/g.jpg`), EXT]);
    expect(out["theme_images"]).toEqual({ faq: canon(`${MEMBER}/t.jpg`) });
    const txt = JSON.stringify(out);
    expect(txt).not.toContain("/object/sign/");
    expect(txt).not.toContain("SEGREDO");
    expect(txt).not.toContain("token");
  });
  it("storage:// vindo do cliente em pasta alheia é recusado; em pasta do dono é aceito", () => {
    expect(() => reconcileEditorImages({ hero_image_url: canon("estranho/x.jpg") }, base())).toThrow(EditorImageError);
    const ok = reconcileEditorImages({ hero_image_url: canon(`${OWNER}/x.jpg`) }, base()) as Record<string, unknown>;
    expect(ok["hero_image_url"]).toBe(canon(`${OWNER}/x.jpg`));
  });
  it("mídias de acesso e logo seguem como antes (URL sem token), fora do escopo desta fatia", () => {
    const out = reconcileEditorImages({ brand_logo_url: sign(`${OWNER}/logo.png`) }, base()) as Record<string, unknown>;
    expect(out["brand_logo_url"]).toBe(sign(`${OWNER}/logo.png`, ""));
  });
  it("URL de Storage de outro projeto ou com token fora do bucket nunca é gravada nova; igual ao guardado é preservada", () => {
    const foreign = "https://evil.example/storage/v1/object/sign/property-images/x/y.jpg?token=T";
    expect(() => reconcileEditorImages({ hero_image_url: foreign }, base())).toThrow(EditorImageError);
    expect(() => reconcileEditorImages({ hero_image_url: "https://cdn.example/x.jpg?token=T" }, base())).not.toThrow();
    const kept = reconcileEditorImages({ hero_image_url: foreign }, base({ hero_image_url: foreign })) as Record<string, unknown>;
    expect(kept["hero_image_url"]).toBe(foreign);
  });
  it("a mesma foto já guardada (em qualquer das formas) volta como o original byte a byte", () => {
    for (const orig of [canon(`${OWNER}/h.jpg`), sign(`${OWNER}/h.jpg`, "")]) {
      const out = reconcileEditorImages({ hero_image_url: sign(`${OWNER}/h.jpg`) }, base({ hero_image_url: orig })) as Record<string, unknown>;
      expect(out["hero_image_url"]).toBe(orig);
    }
  });
  it("caminho com traversal ou separador codificado nunca vira referência canônica", () => {
    for (const bad of [`${OWNER}/../x.jpg`, `${OWNER}/%2e%2e/x.jpg`, `${OWNER}%2Fx.jpg`, `${OWNER}//x.jpg`]) {
      let out: unknown;
      try {
        out = (reconcileEditorImages({ hero_image_url: sign(bad) }, base()) as Record<string, unknown>)["hero_image_url"];
      } catch {
        continue;
      }
      expect(String(out)).not.toMatch(/^storage:\/\//);
    }
  });
});

function fakeClient(calls: string[][], fail = false) {
  return {
    storage: {
      from: (b: string) => ({
        createSignedUrls: async (paths: string[], ttl: number) => {
          calls.push([b, String(ttl), ...paths]);
          if (fail) return { data: null, error: new Error("x") };
          return { data: paths.map((p) => ({ path: p, signedUrl: `${ORIGIN}/sign/${p}?token=T` })), error: null };
        },
      }),
    },
  } as never;
}

describe("H5.1-a adaptador do assinador legado", () => {
  it("storage://property-images/<caminho> é assinado como objeto do bucket de imagens", async () => {
    const calls: string[][] = [];
    const out = await signPropertyImages(fakeClient(calls), { a: canon(`${OWNER}/a.jpg`), b: [sign(`${OWNER}/b.jpg`, "")], c: EXT }, { ttlSeconds: 60 });
    expect(calls).toEqual([["property-images", "60", `${OWNER}/a.jpg`, `${OWNER}/b.jpg`]]);
    expect(out).toEqual({ a: `${ORIGIN}/sign/${OWNER}/a.jpg?token=T`, b: [`${ORIGIN}/sign/${OWNER}/b.jpg?token=T`], c: EXT });
  });
  it("outro bucket, caminho inválido ou com consulta nunca chega ao assinador e segue sem mudança", async () => {
    const calls: string[][] = [];
    const vals = ["storage://avatars/x.jpg", "storage://property-images/", "storage://property-images/../x", "storage://property-images/a/%2e%2e/b", "storage://property-images/a//b", "storage://property-images/a.jpg?token=1", "storage://property-images%2Fa.jpg"];
    const out = await signPropertyImages(fakeClient(calls), vals, {});
    expect(calls).toEqual([]);
    expect(out).toEqual(vals);
  });
  it("com pastas permitidas, canônica de pasta alheia vira null e nunca é assinada", async () => {
    const calls: string[][] = [];
    const out = await signPropertyImages(fakeClient(calls), [canon(`${OWNER}/a.jpg`), canon("outro/b.jpg")], { allowedOwnerPrefixes: [OWNER] });
    expect(calls).toEqual([["property-images", "3600", `${OWNER}/a.jpg`]]);
    expect(out).toEqual([`${ORIGIN}/sign/${OWNER}/a.jpg?token=T`, null]);
  });
  it("falha do Storage devolve o valor como veio (comportamento atual preservado)", async () => {
    const v = [canon(`${OWNER}/a.jpg`)];
    expect(await signPropertyImages(fakeClient([], true), v, {})).toEqual(v);
  });
});

import { coverRefreshPatch } from "@/lib/airbnb-cover.server";
import { publicPropertyPatch } from "@/lib/channex-listing.server";
import { galleryRefreshDecision } from "@/lib/airbnb.functions";

// Formas da referência própria que um escritor pode encontrar guardada.
const OWN_FORMS: Array<[string, string]> = [
  ["storage://", canon(`${OWNER}/a.jpg`)],
  ["sign sem token", sign(`${OWNER}/a.jpg`, "")],
  ["public", `${ORIGIN}/storage/v1/object/public/property-images/${OWNER}/a.jpg`],
];
const PUB = { latitude: null, longitude: null, photos: [{ url: EXT }], detectedWifi: null } as never;
const galleryOf = (cur: string[], hostHasPhotos = false) =>
  (publicPropertyPatch(PUB, { gallery_images: cur }, {}, hostHasPhotos) as Record<string, unknown>)["gallery_images"];

describe("H5.1-a caracterização dos escritores do anúncio (funções reais), por forma da referência", () => {
  for (const [nome, own] of OWN_FORMS) {
    it(`revisão diária de capa (${nome}): capa própria é preservada; galeria cheia não encolhe; vazia é preenchida`, () => {
      expect(coverRefreshPatch({ hero_image_url: own, gallery_images: [own, EXT] }, "https://a0.muscache.com/im/new.jpg")).toEqual({});
      expect(coverRefreshPatch({ hero_image_url: own, gallery_images: [] }, "https://a0.muscache.com/im/new.jpg")).toEqual({ gallery_images: ["https://a0.muscache.com/im/new.jpg"] });
      // capa externa + galeria própria: capa do Airbnb pode atualizar (galeria com mais de uma foto não é tocada)
      expect(coverRefreshPatch({ hero_image_url: EXT, gallery_images: [own, own] }, "https://a0.muscache.com/im/new.jpg")).toEqual({});
      expect(coverRefreshPatch({ hero_image_url: EXT, gallery_images: [own] }, "https://a0.muscache.com/im/new.jpg")).toEqual({ hero_image_url: "https://a0.muscache.com/im/new.jpg" });
    });
    it(`complemento do anúncio público (${nome}): galeria própria ou mista nunca é trocada`, () => {
      expect(galleryOf([own])).toBeUndefined();
      expect(galleryOf([EXT, own])).toBeUndefined();
      expect(galleryOf([own, EXT])).toBeUndefined();
    });
  }
  it("galeria vazia ou só do Airbnb continua sendo preenchida/substituída pelo anúncio público", () => {
    expect(galleryOf([])).toEqual([EXT]);
    expect(galleryOf(["https://a0.muscache.com/im/old.jpg"])).toEqual([EXT]);
    expect(galleryOf(["https://a0.muscache.com/im/old.jpg"], true)).toBeUndefined();
  });
  it("PENDENTE DE DECISÃO DO TITULAR: a atualização periódica do anúncio hoje troca capa e galeria sempre que diferem, em qualquer forma", () => {
    // Caracteriza o comportamento ATUAL (inalterado nesta fatia). Não é uma aprovação da regra.
    for (const [, own] of OWN_FORMS) {
      expect(galleryRefreshDecision([EXT], [own])).toBe("replace");
      expect(galleryRefreshDecision([EXT], [EXT])).toBe("same");
    }
    expect(galleryRefreshDecision([], [EXT])).toBe("missing");
  });
});

describe("H5.1-a fontes", () => {
  it("W2 segue devolvendo URL de apresentação e o escritor só cria URL de acesso nova no ramo das mídias de acesso/logo", () => {
    const w2 = readFileSync("src/lib/airbnb-photos.server.ts", "utf8");
    expect(w2).toContain("createSignedUrl(path, 60)");
    const ed = readFileSync("src/lib/images/editor-images.server.ts", "utf8");
    expect(ed.match(/object\/sign\/property-images\//g)?.length).toBe(1);
    expect(ed).toContain("storage://property-images/${parsed.path}");
  });
});

describe("H5.1-a compatibilidade com place_photo_known (mesma semântica de position(nome in texto))", () => {
  const known = (name: string, texts: string[]) => name.length >= 10 && texts.some((t) => t.includes(name) || t.includes(name.replace(/\//g, "%2F")));
  it("nome de foto do Google continua encontrado e não colide com a referência canônica", () => {
    const google = "places/ChIJabcdefghijk/photos/AUy1xyz";
    const stored = ["/api/public/place-photo?name=" + encodeURIComponent(google), canon(`${OWNER}/1700000000-abc123.jpg`)];
    expect(known(google, stored)).toBe(true);
    expect(known("places/ChIJoutro000/photos/ZZZ", stored)).toBe(false);
  });
});
