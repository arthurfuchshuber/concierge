import { describe, expect, it } from "vitest";
import {
  MAX_COVER_ALTERNATIVES,
  resolvePropertyCovers,
  selectAlternativeReferences,
} from "../property-covers.server";
import { CoverBatchFailure } from "../cover-continuity.server";
import type { ImageResolverPorts, PropertyImageRecord } from "../property-image-resolver.server";

/** H5.2 Onda 1, PR 1F-a: fotos de reserva (galeria) no mecanismo central de capas. */
const ORIGIN = "https://x.supabase.co";
const NOW = Date.UTC(2026, 11, 17, 12, 0, 0);
const OWNER = "own1";
const U = "user1";
const ext = (n: number) => `https://a0.muscache.com/g${n}.jpg`;
const st = (owner: string, n: number) => `storage://property-images/${owner}/f${n}.jpg`;

const prop = (
  id: string,
  hero: string | null,
  gallery: unknown,
  owner = OWNER,
): PropertyImageRecord => ({
  id,
  owner_id: owner,
  slug: null,
  published: false,
  hero_image_url: hero,
  gallery_images: gallery,
  theme_images: {},
});

function ports(world: {
  props: Record<string, PropertyImageRecord>;
  failSignPath?: (p: string) => boolean;
  failSignAll?: boolean;
  signed?: string[][];
  ttl?: number;
}): ImageResolverPorts {
  return {
    supabaseOrigin: ORIGIN,
    now: () => NOW,
    async loadProperty(id) {
      return world.props[id] ?? null;
    },
    async userCanAccessProperty(_u, p) {
      return p in world.props;
    },
    async hasAdminRole() {
      return false;
    },
    async allowedImageOwners(id) {
      return world.props[id] ? [world.props[id]!.owner_id] : [];
    },
    async createSignedUrls(paths) {
      world.signed?.push(paths);
      if (world.failSignAll) throw new Error("down");
      return paths.map((p) => ({
        path: p,
        signedUrl: world.failSignPath?.(p)
          ? null
          : `${ORIGIN}/storage/v1/object/sign/property-images/${p}?token=T`,
      }));
    },
  };
}
const scope = { requestedOwnerId: null } as never;
const run = (world: Parameters<typeof ports>[0], ids: string[]) =>
  resolvePropertyCovers(ids, U, ports(world), {}, scope);

describe("selectAlternativeReferences (O-ALT-2, 6–9)", () => {
  const sel = (hero: unknown, gal: unknown) => selectAlternativeReferences(hero, gal, ORIGIN);
  it("ordem preservada; teto de 4 depois de limpar", () => {
    const gal = [1, 2, 3, 4, 5, 6].map(ext);
    expect(sel(null, gal)).toEqual([1, 2, 3, 4].map(ext));
    expect(MAX_COVER_ALTERNATIVES).toBe(4);
  });
  it("O-ALT-6 a principal repetida na galeria é excluída", () => {
    expect(sel(ext(1), [ext(1), ext(2)])).toEqual([ext(2)]);
  });
  it("O-ALT-7 repetidas entre si: só a primeira ocorrência", () => {
    expect(sel(null, [ext(2), ext(3), ext(2), ext(3)])).toEqual([ext(2), ext(3)]);
  });
  it("O-ALT-9 referência malformada some sozinha; as demais ficam e entram no teto", () => {
    expect(sel(null, ["", 7, null, "javascript:x", ext(1), "http://inseguro/x.jpg", ext(2)])).toEqual([
      ext(1),
      ext(2),
    ]);
    expect(sel(null, [ "x", "y", ext(1), ext(2), ext(3), ext(4), ext(5)])).toEqual([1, 2, 3, 4].map(ext));
  });
  it("galeria ausente, vazia ou não lista = nenhuma", () => {
    for (const g of [undefined, null, [], "texto", {}]) expect(sel(ext(1), g)).toEqual([]);
  });
  it("identidade canônica: a mesma imagem do bucket em duas formas conta uma vez", () => {
    expect(
      sel(`storage://property-images/${OWNER}/a.jpg`, [
        `${ORIGIN}/storage/v1/object/public/property-images/${OWNER}/a.jpg`,
        `storage://property-images/${OWNER}/b.jpg`,
      ]),
    ).toEqual([`storage://property-images/${OWNER}/b.jpg`]);
  });
});

describe("resolvePropertyCovers com alternativas (núcleo)", () => {
  it("O-ALT-1/4 principal e alternativas do PRÓPRIO imóvel resolvidas; formato da principal igual", async () => {
    const r = await run({ props: { a: prop("a", ext(0), [ext(1), ext(2)]) } }, ["a"]);
    expect(r[0]!.cover).toEqual({ url: ext(0), expiresAt: null, kind: "external" });
    expect(r[0]!.alternatives.map((x) => x.url)).toEqual([ext(1), ext(2)]);
  });
  it("O-ALT-8 cinco ou mais válidas: no máximo quatro, ordem preservada", async () => {
    const r = await run({ props: { a: prop("a", ext(0), [1, 2, 3, 4, 5, 6].map(ext)) } }, ["a"]);
    expect(r[0]!.alternatives.map((x) => x.url)).toEqual([1, 2, 3, 4].map(ext));
  });
  it("galeria vazia = alternativas vazias; principal ausente + alternativa válida: a alternativa existe", async () => {
    const a = await run({ props: { a: prop("a", ext(0), []) } }, ["a"]);
    expect(a[0]!.alternatives).toEqual([]);
    const b = await run({ props: { a: prop("a", null, [ext(1)]) } }, ["a"]);
    expect(b[0]!.cover).toBeNull();
    expect(b[0]!.alternatives.map((x) => x.url)).toEqual([ext(1)]);
  });
  it("O-ALT-11 alternativa em pasta de OUTRA conta é descartada; as demais ficam", async () => {
    const r = await run(
      { props: { a: prop("a", st(OWNER, 0), [st("intruso", 1), st(OWNER, 2)]) } },
      ["a"],
    );
    expect(r[0]!.cover).not.toBeNull();
    expect(r[0]!.alternatives.map((x) => x.url)).toHaveLength(1);
    expect(r[0]!.alternatives[0]!.url).toContain(`${OWNER}/f2.jpg`);
  });
  it("O-ALT-12/10 falha de assinatura em UMA alternativa: principal e demais preservadas; assinadas já com prazo", async () => {
    const r = await run(
      {
        props: { a: prop("a", st(OWNER, 0), [st(OWNER, 1), st(OWNER, 2)]) },
        failSignPath: (p) => p.endsWith("f1.jpg"),
      },
      ["a"],
    );
    expect(r[0]!.cover?.kind).toBe("signed");
    expect(r[0]!.alternatives).toHaveLength(1);
    expect(r[0]!.alternatives[0]!.url).toContain("f2.jpg");
    expect(r[0]!.alternatives[0]!.expiresAt).toBeTruthy();
  });
  it("O-ALT-3 falha GLOBAL de assinatura continua CoverBatchFailure", async () => {
    await expect(
      run({ props: { a: prop("a", st(OWNER, 0), [st(OWNER, 1)]) }, failSignAll: true }, ["a"]),
    ).rejects.toBeInstanceOf(CoverBatchFailure);
  });
  it("assinatura única do lote: principais e alternativas de vários imóveis vão numa só chamada, sem repetir caminho", async () => {
    const signed: string[][] = [];
    const r = await run(
      {
        props: {
          a: prop("a", st(OWNER, 0), [st(OWNER, 0), st(OWNER, 1)]),
          b: prop("b", st(OWNER, 5), [st(OWNER, 6)]),
        },
        signed,
      },
      ["a", "b"],
    );
    expect(signed).toHaveLength(1);
    expect(new Set(signed[0]).size).toBe(signed[0]!.length);
    expect(r[0]!.alternatives).toHaveLength(1);
    expect(r[1]!.alternatives).toHaveLength(1);
  });
  it("galeria só com lixo não derruba nada", async () => {
    const r = await run({ props: { a: prop("a", ext(0), [1, null, {}, "x"]) } }, ["a"]);
    expect(r[0]!.cover).not.toBeNull();
    expect(r[0]!.alternatives).toEqual([]);
  });
  it("sem acesso ao imóvel: nem principal nem alternativas (mesma autorização)", async () => {
    const p = ports({ props: { a: prop("a", ext(0), [ext(1)]) } });
    const denied: ImageResolverPorts = { ...p, async userCanAccessProperty() { return false; } };
    const r = await resolvePropertyCovers(["a"], U, denied, {}, scope);
    expect(r[0]).toEqual({ propertyId: "a", cover: null, alternatives: [] });
  });
});
