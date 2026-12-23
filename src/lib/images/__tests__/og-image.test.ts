import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { guideSocialImage } from "@/lib/guide-og";
import { isGuidePubliclyOpen } from "@/lib/guide-open";
import { handleOgImageRequest, type OgDeps } from "@/lib/images/og-image.server";
import {
  callerFromGuestGuide,
  callerFromPublicOg,
  resolvePropertyImage,
  type ImageResolverPorts,
  type PropertyImageRecord,
} from "@/lib/images/property-image-resolver.server";

const ORIGIN = "https://proj.supabase.co";
const OWNER = "owner-1";
const MEMBER = "member-1";
const HERO = `storage://property-images/${OWNER}/hero.jpg`;

type S = {
  rec: PropertyImageRecord | null;
  members: string[];
  idBySlug: string | null;
  signCalls: Array<{ paths: string[]; ttl: number }>;
  signMode: "ok" | "throws" | "null" | "foreign" | "notoken" | "otherbucket" | "otherobject" | "traversal" | "badescape";
  loadThrows: boolean;
  slugThrows: boolean;
  rate: boolean;
  rateThrows: boolean;
  rateKeys: string[];
  loads: number;
};
let s: S;
const base = (): PropertyImageRecord => ({
  id: "p1",
  owner_id: OWNER,
  slug: "casa-azul",
  published: true,
  hero_image_url: HERO,
  gallery_images: [`storage://property-images/${OWNER}/g0.jpg`],
  theme_images: { faq: `storage://property-images/${OWNER}/t.jpg` },
  access_mode: "public",
  require_access_gate: false,
});

const ports = (): ImageResolverPorts => ({
  supabaseOrigin: ORIGIN,
  async loadProperty() {
    s.loads += 1;
    if (s.loadThrows) throw new Error("db");
    return s.rec;
  },
  async userCanAccessProperty() {
    return true;
  },
  async hasAdminRole() {
    return true;
  },
  async allowedImageOwners() {
    return s.members;
  },
  async createSignedUrls(paths, ttl) {
    s.signCalls.push({ paths, ttl });
    if (s.signMode === "throws") throw new Error("storage");
    if (s.signMode === "null") return paths.map((path) => ({ path, signedUrl: null }));
    return paths.map((path) => ({
      path,
      signedUrl:
        s.signMode === "foreign"
          ? `https://evil.example/storage/v1/object/sign/property-images/${path}?token=T`
          : s.signMode === "notoken"
            ? `${ORIGIN}/storage/v1/object/sign/property-images/${path}`
            : s.signMode === "otherbucket"
              ? `${ORIGIN}/storage/v1/object/sign/outro-bucket/${path}?token=T`
              : s.signMode === "otherobject"
                ? `${ORIGIN}/storage/v1/object/sign/property-images/${OWNER}/outra.jpg?token=T`
                : s.signMode === "traversal"
                  ? `${ORIGIN}/storage/v1/object/sign/property-images/${path}/../../outra.jpg?token=T`
                  : s.signMode === "badescape"
                    ? `${ORIGIN}/storage/v1/object/sign/property-images/%E0%A4%A?token=T`
                    : `${ORIGIN}/storage/v1/object/sign/property-images/${path}?token=T`,
    }));
  },
  now: () => 1_000_000,
});

const deps = (): OgDeps => ({
  ports: ports(),
  async findPublishedIdBySlug() {
    if (s.slugThrows) throw new Error("db");
    return s.idBySlug;
  },
  allowRate(key) {
    s.rateKeys.push(key);
    if (s.rateThrows) throw new Error("limiter");
    return s.rate;
  },
  clientKey: () => "1.2.3.4",
});

const req = (method = "GET") => new Request("https://conciergeia.app/og/g/casa-azul", { method });
const call = (slug = "casa-azul", method = "GET") => handleOgImageRequest(req(method), slug, deps());
const NF = async (r: Response) => [r.status, await r.text(), r.headers.get("cache-control"), r.headers.get("content-type"), r.headers.get("location")];

beforeEach(() => {
  s = { rec: base(), members: [MEMBER], idBySlug: "p1", signCalls: [], signMode: "ok", loadThrows: false, slugThrows: false, rate: true, rateThrows: false, rateKeys: [], loads: 0 };
});

describe("rota /og/g/<slug>", () => {
  it("guia aberto com capa do bucket: 302 para link de 300 s, só no Location, sem cache", async () => {
    const r = await call();
    expect(r.status).toBe(302);
    expect(r.headers.get("cache-control")).toBe("no-store");
    const loc = r.headers.get("location")!;
    expect(loc.startsWith(`${ORIGIN}/storage/v1/object/sign/property-images/${OWNER}/hero.jpg`)).toBe(true);
    expect(loc).toContain("token=");
    expect(await r.text()).toBe("");
    expect(s.signCalls).toEqual([{ paths: [`${OWNER}/hero.jpg`], ttl: 300 }]);
  });
  it("pasta de membro ativo: 302; membro removido: 404; pasta de outro dono: 404", async () => {
    s.rec = { ...base(), hero_image_url: `storage://property-images/${MEMBER}/h.jpg` };
    expect((await call()).status).toBe(302);
    s.members = [];
    expect((await call()).status).toBe(404);
    s.rec = { ...base(), hero_image_url: "storage://property-images/other/h.jpg" };
    s.members = [MEMBER];
    expect((await call()).status).toBe(404);
  });
  it("HEAD funciona igual; POST/PUT/DELETE dão 405 sem resolver nada", async () => {
    expect((await call("casa-azul", "HEAD")).status).toBe(302);
    s.loads = 0;
    s.rateKeys = [];
    for (const m of ["POST", "PUT", "PATCH", "DELETE"]) {
      const r = await call("casa-azul", m);
      expect(r.status).toBe(405);
      expect(r.headers.get("allow")).toBe("GET, HEAD");
    }
    expect(s.loads).toBe(0);
    expect(s.rateKeys).toEqual([]);
  });
  it("todo motivo de indisponibilidade responde 404 idêntico (corpo e cabeçalhos)", async () => {
    const cases: Array<[string, () => void]> = [
      ["não publicado", () => { s.idBySlug = null; }],
      ["registro sumiu", () => { s.rec = null; }],
      ["PIN", () => { s.rec = { ...base(), access_mode: "pin" }; }],
      ["portão", () => { s.rec = { ...base(), require_access_gate: true }; }],
      ["despublicado depois da busca", () => { s.rec = { ...base(), published: false }; }],
      ["slug mudou", () => { s.rec = { ...base(), slug: "outro" }; }],
      ["sem capa", () => { s.rec = { ...base(), hero_image_url: null }; }],
      ["capa externa", () => { s.rec = { ...base(), hero_image_url: "https://a.example/x.jpg" }; }],
      ["referência inválida", () => { s.rec = { ...base(), hero_image_url: "storage://property-images/../x" }; }],
      ["erro de banco (imóvel)", () => { s.loadThrows = true; }],
      ["erro de banco (slug)", () => { s.slugThrows = true; }],
      ["storage lança", () => { s.signMode = "throws"; }],
      ["storage devolve nulo", () => { s.signMode = "null"; }],
      ["host assinado inesperado", () => { s.signMode = "foreign"; }],
      ["assinatura ausente", () => { s.signMode = "notoken"; }],
      ["link de outro bucket", () => { s.signMode = "otherbucket"; }],
      ["link de outro objeto do mesmo bucket", () => { s.signMode = "otherobject"; }],
      ["link com caminho relativo escapando", () => { s.signMode = "traversal"; }],
      ["link com codificacao invalida", () => { s.signMode = "badescape"; }],
    ];
    const outs: unknown[][] = [];
    for (const [, mut] of cases) {
      beforeEachReset();
      mut();
      outs.push(await NF(await call()));
    }
    for (const o of outs) expect(o).toEqual([404, "Not found", "no-store", "text/plain; charset=utf-8", null]);
  });
  it("slug inválido ou com caracteres estranhos: 404 sem tocar em banco", async () => {
    for (const bad of ["", "../x", "a/b", "a b", "x".repeat(200), "%2e%2e"]) {
      s.loads = 0;
      expect((await call(bad)).status).toBe(404);
      expect(s.loads).toBe(0);
    }
  });
  it("limite: 429 antes de qualquer consulta; GET e HEAD contam; falha do limitador bloqueia", async () => {
    s.rate = false;
    for (const m of ["GET", "HEAD"]) {
      const r = await call("casa-azul", m);
      expect(r.status).toBe(429);
      expect(r.headers.get("retry-after")).toBe("60");
      expect(r.headers.get("cache-control")).toBe("no-store");
    }
    expect(s.loads).toBe(0);
    s.rate = true;
    s.rateThrows = true;
    expect((await call()).status).toBe(429);
    expect(s.loads).toBe(0);
  });
  it("limite por slug E por origem+slug (um visitante não esgota o slug dos outros)", async () => {
    await call("Casa-Azul");
    expect(s.rateKeys).toEqual(["og:slug:casa-azul", "og:ip:1.2.3.4:casa-azul"]);
  });
  it("revalida a cada pedido: despublicar entre dois pedidos muda o segundo", async () => {
    expect((await call()).status).toBe(302);
    s.rec = { ...base(), published: false };
    expect((await call()).status).toBe(404);
    s.rec = { ...base(), access_mode: "pin" };
    expect((await call()).status).toBe(404);
  });
  it("só a capa: galeria e tema não saem pela audiência og_image", async () => {
    const caller = callerFromPublicOg("casa-azul")!;
    for (const ref of [`storage://property-images/${OWNER}/g0.jpg`, `storage://property-images/${OWNER}/t.jpg`]) {
      expect(await resolvePropertyImage({ propertyId: "p1", imageReference: ref }, "og_image", caller, ports())).toBeNull();
    }
    expect(await resolvePropertyImage({ propertyId: "p1", imageReference: HERO }, "og_image", caller, ports())).not.toBeNull();
  });
  it("contextos: og só com og_image; guia/prévia não viram og; og não serve as outras audiências", async () => {
    const guest = callerFromGuestGuide("casa-azul")!;
    expect(await resolvePropertyImage({ propertyId: "p1", imageReference: HERO }, "og_image", guest, ports())).toBeNull();
    const og = callerFromPublicOg("casa-azul")!;
    for (const a of ["public_guide", "team", "admin_panel", "integration"] as const)
      expect(await resolvePropertyImage({ propertyId: "p1", imageReference: HERO }, a, og, ports())).toBeNull();
    expect(callerFromPublicOg("")).toBeNull();
    expect(await resolvePropertyImage({ propertyId: "p1", imageReference: HERO }, "og_image", { kind: "public_og", slug: "casa-azul" } as never, ports())).toBeNull();
    // slug do contexto diferente do atual
    expect(await resolvePropertyImage({ propertyId: "p1", imageReference: HERO }, "og_image", callerFromPublicOg("outro")!, ports())).toBeNull();
  });
  it("nenhuma resposta de erro carrega caminho, token ou id", async () => {
    for (const mut of [() => { s.signMode = "foreign"; }, () => { s.rec = { ...base(), access_mode: "pin" }; }]) {
      beforeEachReset();
      mut();
      const r = await call();
      const all = `${await r.text()} ${[...r.headers.entries()].join(" ")}`;
      expect(all).not.toMatch(/hero\.jpg|token|p1|storage/i);
    }
  });
});

function beforeEachReset() {
  s = { rec: base(), members: [MEMBER], idBySlug: "p1", signCalls: [], signMode: "ok", loadThrows: false, slugThrows: false, rate: true, rateThrows: false, rateKeys: [], loads: 0 };
}

describe("guia aberto (definição única)", () => {
  it("fail-closed com campo ausente ou nulo", () => {
    expect(isGuidePubliclyOpen({ published: true, access_mode: "public", require_access_gate: false })).toBe(true);
    for (const p of [
      { published: false, access_mode: "public", require_access_gate: false },
      { published: true, access_mode: "pin", require_access_gate: false },
      { published: true, access_mode: "public", require_access_gate: true },
      { published: true, access_mode: "public", require_access_gate: null },
      { published: true, access_mode: null, require_access_gate: false },
      { published: true },
      {},
    ]) expect(isGuidePubliclyOpen(p)).toBe(false);
  });
});

describe("metadados (tabela de decisão única)", () => {
  const open = { published: true, access_mode: "public", require_access_gate: false, preview: false, slug: "casa-azul" };
  const signed = `${ORIGIN}/storage/v1/object/sign/property-images/${OWNER}/hero.jpg?token=SECRET`;
  it("externa https direta; bucket pela rota absoluta com origem do servidor; sem link assinado", () => {
    expect(guideSocialImage({ ...open, hero: "https://a.example/x.jpg" })).toBe("https://a.example/x.jpg");
    const u = guideSocialImage({ ...open, hero: signed })!;
    expect(u).toMatch(/^https:\/\/[^/]+\/og\/g\/casa-azul$/);
    expect(u).not.toContain("SECRET");
    expect(guideSocialImage({ ...open, slug: "a b/c", hero: signed })).toMatch(/\/og\/g\/a%20b%2Fc$/);
  });
  it("sem imagem: prévia, PIN, portão, não publicado, sem capa, capa inválida, slug vazio", () => {
    for (const p of [
      { ...open, hero: signed, preview: true },
      { ...open, hero: signed, access_mode: "pin" },
      { ...open, hero: signed, require_access_gate: true },
      { ...open, hero: signed, published: false },
      { ...open, hero: null },
      { ...open, hero: "" },
      { ...open, hero: "http://a.example/x.jpg" },
      { ...open, hero: "/api/public/place-photo?x=1" },
      { ...open, hero: "https://u:p@a.example/x.jpg" },
      { ...open, hero: signed, slug: "" },
    ]) expect(guideSocialImage(p)).toBeNull();
  });
  it("index e explorar usam a mesma função e nunca o hero cru nos metadados", () => {
    for (const f of ["src/routes/g.$slug.index.tsx", "src/routes/g.$slug.explorar.tsx"]) {
      const src = readFileSync(f, "utf8");
      expect(src).toMatch(/guideSocialImage\(\{/);
      expect(src).toMatch(/preview: Boolean\(search\["t"\] \|\| search\["preview"\]\)/);
      expect(src).not.toMatch(/content: p\.hero_image_url/);
      expect(src).not.toMatch(/image: p\.hero_image_url/);
    }
  });
});

describe("rota (fonte)", () => {
  it("o arquivo da rota só delega ao tratador e passa o limitador e a origem do servidor", () => {
    const src = readFileSync("src/routes/og.g.$slug.ts", "utf8");
    expect(src).toMatch(/handleOgImageRequest\(request, params\.slug/);
    expect(src).toMatch(/allowRate: allowPublicRate/);
    expect(src).toMatch(/\.eq\("published", true\)/);
  });
});
