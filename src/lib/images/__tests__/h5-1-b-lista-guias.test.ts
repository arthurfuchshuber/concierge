import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { hasValidHero, stripPhotosAddHasHero } from "../has-hero.server";

// H5.1-b: a lista de guias (L1 listMyProperties, L2 listPropertiesForAccount, API v1) não devolve mais endereço de foto.
// Devolve hasHero (capa VÁLIDA); a foto vem do sistema central. Dados sintéticos.
const ORIGIN = "https://proj.supabase.co";
const OWNER = "owner-a";
const EXT = "https://a0.muscache.com/im/pictures/abc.jpg";
const pub = (f: string) => `${ORIGIN}/storage/v1/object/public/property-images/${OWNER}/${f}`;
const sign = (f: string) => `${ORIGIN}/storage/v1/object/sign/property-images/${OWNER}/${f}?token=abc`;
const auth = (f: string) => `${ORIGIN}/storage/v1/object/authenticated/property-images/${OWNER}/${f}`;

describe("hasValidHero", () => {
  it.each([
    ["canônica", `storage://property-images/${OWNER}/h.jpg`],
    ["public", pub("h.jpg")],
    ["sign antiga", sign("h.jpg")],
    ["authenticated", auth("h.jpg")],
    ["externa https", EXT],
  ])("capa %s conta", (_n, v) => expect(hasValidHero(v, ORIGIN)).toBe(true));

  it.each([
    ["nula", null],
    ["indefinida", undefined],
    ["vazia", ""],
    ["só espaço", "   "],
    ["com espaço nas pontas", ` ${EXT}`],
    ["texto solto", "foto.jpg"],
    ["objeto", { a: 1 }],
    ["número", 7],
    ["outro bucket", `storage://other/${OWNER}/h.jpg`],
    ["outro bucket em URL", `${ORIGIN}/storage/v1/object/public/other/${OWNER}/h.jpg`],
    ["caminho com ..", `storage://property-images/${OWNER}/../x.jpg`],
    ["barra escapada", `storage://property-images/${OWNER}%2f..%2fx.jpg`],
    ["canônica com ?", `storage://property-images/${OWNER}/h.jpg?x=1`],
    ["http", "http://a0.muscache.com/x.jpg"],
    ["storage de outro host", "https://evil.example/storage/v1/object/sign/property-images/a/b.jpg"],
  ])("%s NÃO conta", (_n, v) => expect(hasValidHero(v, ORIGIN)).toBe(false));
});

describe("stripPhotosAddHasHero", () => {
  const rows = [
    { id: "a", name: "A", hero_image_url: `storage://property-images/${OWNER}/h.jpg`, gallery_images: [EXT], published: true },
    { id: "b", name: "B", hero_image_url: null, gallery_images: [EXT, pub("g.jpg")], published: false }, // galeria sem capa
    { id: "c", name: "C", hero_image_url: "lixo", gallery_images: null, published: true },
  ];
  const out = stripPhotosAddHasHero(rows, ORIGIN);
  it("remove capa e galeria, mantém o resto e a ordem", () => {
    for (const r of out) {
      expect("hero_image_url" in r).toBe(false);
      expect("gallery_images" in r).toBe(false);
    }
    expect(out.map((r) => [r.id, r.name, r.published])).toEqual([["a", "A", true], ["b", "B", false], ["c", "C", true]]);
  });
  it("hasHero vem só da capa válida, nunca da galeria", () => {
    expect(out.map((r) => r.hasHero)).toEqual([true, false, false]);
  });
  it("nenhum endereço de foto aparece na resposta serializada", () => {
    const s = JSON.stringify(out);
    expect(s).not.toContain("muscache");
    expect(s).not.toContain("storage://");
    expect(s).not.toContain("/storage/v1/");
  });
});

const state = vi.hoisted(() => ({ visible: null as string[] | null, selects: [] as string[], rows: [] as Array<Record<string, unknown>>, signCalls: 0 }));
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
vi.mock("@/lib/account-scope.server", () => ({ resolveAuthorizedAccountOwnerId: async (_c: unknown, _u: string, o: string) => o }));
vi.mock("@/lib/permissions/property-scope.server", () => ({ visiblePropertyIds: async () => state.visible }));
vi.mock("@/lib/property-owner-names.server", () => ({ attachOwnerNames: async (_c: unknown, rows: unknown) => rows }));
vi.mock("@/lib/storage.server", async (orig) => {
  const real = (await orig()) as Record<string, unknown>;
  return { ...real, signPropertyImages: async (...a: unknown[]) => { state.signCalls++; return a[1]; } };
});

function client() {
  const c: Record<string, unknown> = {};
  c.from = () => c;
  c.select = (s: string) => { state.selects.push(s); return c; };
  for (const k of ["eq", "is", "order"]) c[k] = () => c;
  c.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: state.rows, error: null }).then(res);
  return c;
}

describe("L2 runListPropertiesForAccount (API v1 e tela de membro)", () => {
  beforeEach(() => {
    process.env.SUPABASE_URL = ORIGIN;
    state.selects = [];
    state.signCalls = 0;
    state.visible = null;
    state.rows = [
      { id: "p1", name: "Um", hero_image_url: `storage://property-images/${OWNER}/h.jpg`, gallery_images: [EXT] },
      { id: "p2", name: "Dois", hero_image_url: null, gallery_images: [EXT] },
      { id: "p3", name: "Três", hero_image_url: EXT, gallery_images: null },
    ];
  });
  const run = async () => {
    const mod = await import("@/lib/properties.functions");
    return (mod.runListPropertiesForAccount as unknown as (d: unknown, c: unknown) => Promise<Array<Record<string, unknown>>>)(
      { ownerId: OWNER },
      { userId: "u1", supabase: client() },
    );
  };
  it("não pede a galeria, não assina nada e devolve hasHero", async () => {
    const out = await run();
    expect(state.selects.join("|")).not.toContain("gallery_images");
    expect(state.signCalls).toBe(0);
    expect(out.map((r) => r.hasHero)).toEqual([true, false, true]);
    expect(JSON.stringify(out)).not.toMatch(/muscache|storage:\/\/|\/storage\/v1\//);
  });
  it("membro com recorte: imóvel fora do recorte nem aparece, com ou sem foto", async () => {
    state.visible = ["p2"];
    const out = await run();
    expect(out.map((r) => r.id)).toEqual(["p2"]);
    expect(out[0].hasHero).toBe(false);
  });
  it("membro sem nenhuma residência: lista vazia", async () => {
    state.visible = [];
    expect(await run()).toEqual([]);
  });
});

describe("fonte: L1, L2, tela e API", () => {
  const props = readFileSync("src/lib/properties.functions.ts", "utf8");
  const body = (name: string, next: string) => props.slice(props.indexOf(name), props.indexOf(next, props.indexOf(name) + 10));
  const l1 = body("export const listMyProperties =", "export const parseListPropertiesForAccount");
  const l2 = body("export const runListPropertiesForAccount", "export const listMyPropertiesBrief");
  it("L1 e L2 não selecionam galeria nem assinam fotos (nem por import dinâmico)", () => {
    for (const b of [l1, l2]) {
      expect(b).not.toContain("gallery_images");
      expect(b).not.toContain("signPropertyImages");
      expect(b).not.toContain("storage.server");
      expect(b).toContain("stripPhotosAddHasHero");
    }
  });
  it("L2 corta pelo recorte de residências ANTES de tirar a foto", () => {
    expect(l2.indexOf("visiblePropertyIds")).toBeGreaterThan(-1);
    expect(l2.indexOf("stripPhotosAddHasHero(visible")).toBeGreaterThan(l2.indexOf("visiblePropertyIds"));
  });
  const screen = readFileSync("src/routes/_authenticated/admin.guias.tsx", "utf8");
  it("tela: um único conjunto de capas da equipe, com ids da coleção autorizada (não dos filtros)", () => {
    expect(screen.match(/usePropertyCoverSets\(/g)).toHaveLength(1);
    expect(screen).toMatch(/usePropertyCoverSets\(teamCoverIds\)/);
    const ids = screen.slice(screen.indexOf("const teamCoverIds"), screen.indexOf("const teamCovers"));
    expect(ids).toContain("(data ?? [])");
    for (const f of ["search", "statusFilter", "accessFilter", "ownerFilters", "cityFilters", "selected", "filtered"]) expect(ids).not.toContain(f);
  });
  it("tela: admin do SaaS segue com o hook de admin e a equipe não consulta em modo admin", () => {
    expect(screen).toContain("useAdminPropertyCoverSets(adminCoverIds)");
    expect(screen).toMatch(/teamCoverIds = useMemo\(\s*\(\) => \(adminMode \? \[\]/);
  });
  it("completude usa hasHero e o cartão não lê endereço cru da lista", () => {
    const comp = readFileSync("src/components/guias/guide-completeness.ts", "utf8");
    expect(comp).toContain("p.hasHero ?? p.hero_image_url");
  });
  it("API v1: ação descreve a lista sem fotos e a doc registra hasHero e getPropertyCovers", () => {
    const actions = readFileSync("src/lib/public-api/actions.ts", "utf8");
    expect(actions).toContain("sem fotos; a capa vem de getPropertyCovers");
    const doc = readFileSync("docs/api/API-LEITURA-V1.md", "utf8");
    expect(doc).toMatch(/listPropertiesForAccount.*hasHero.*getPropertyCovers/);
  });
});
