import { CoverBatchFailure } from "../cover-continuity.server";
import { describe, expect, it } from "vitest";
import {
  MAX_COVER_IDS,
  CoverRequestError,
  resolvePropertyCovers,
  validateCoverIds,
} from "../property-covers.server";
import type { ImageResolverPorts, PropertyImageRecord } from "../property-image-resolver.server";

const ORIGIN = "https://x.supabase.co";
const NOW = Date.UTC(2026, 11, 17, 12, 0, 0);
const EXT = "https://a0.muscache.com/g.jpg";
const prop = (id: string, owner: string, hero: string | null): PropertyImageRecord => ({
  id,
  owner_id: owner,
  slug: null,
  published: false,
  hero_image_url: hero,
  gallery_images: [],
  theme_images: {},
});

function ports(world: {
  props: Record<string, PropertyImageRecord>;
  access?: Record<string, string[]>;
  failLoad?: Set<string>;
  failSign?: boolean;
  hang?: boolean;
  log?: string[];
}): ImageResolverPorts {
  const log = world.log ?? [];
  return {
    supabaseOrigin: ORIGIN,
    now: () => NOW,
    async loadProperty(id) {
      log.push(`load:${id}`);
      if (world.failLoad?.has(id)) throw new Error("db");
      return world.props[id] ?? null;
    },
    async userCanAccessProperty(u, p) {
      return (world.access?.[u] ?? []).includes(p);
    },
    async hasAdminRole() {
      return false;
    },
    async allowedImageOwners() {
      return [];
    },
    async createSignedUrls(paths, ttl) {
      log.push(`sign:${paths.join("|")}`);
      if (world.hang) return new Promise(() => {});
      if (world.failSign) throw new Error("down");
      return paths.map((p) => ({
        path: p,
        signedUrl: `${ORIGIN}/storage/v1/object/sign/property-images/${p}?token=T${ttl}`,
      }));
    },
  };
}

describe("validateCoverIds (R14)", () => {
  it("até 50 processa; repetidos são unificados mantendo a ordem", () => {
    expect(validateCoverIds(["b", "a", "b"])).toEqual(["b", "a"]);
    expect(validateCoverIds(Array.from({ length: MAX_COVER_IDS }, (_, i) => `p${i}`)).length).toBe(
      50,
    );
  });
  it("mais de 50, não lista ou id vazio: erro de validação, nada processado", () => {
    expect(() => validateCoverIds(Array.from({ length: 51 }, (_, i) => `p${i}`))).toThrow(
      CoverRequestError,
    );
    expect(() => validateCoverIds("p1")).toThrow(CoverRequestError);
    expect(() => validateCoverIds([""])).toThrow(CoverRequestError);
    expect(() => validateCoverIds(["  "])).toThrow(CoverRequestError);
    expect(() => validateCoverIds([1])).toThrow(CoverRequestError);
  });
  it("pedido acima de 50 não lê nem assina nada", async () => {
    const log: string[] = [];
    await expect(
      resolvePropertyCovers(
        Array.from({ length: 51 }, (_, i) => `p${i}`),
        "u1",
        ports({ props: {}, log }),
      ),
    ).rejects.toThrow(CoverRequestError);
    expect(log).toEqual([]);
  });
});

describe("resolvePropertyCovers (R15 e continuidade)", () => {
  const hero = (o: string) => `storage://property-images/${o}/hero.jpg`;
  const P = {
    a: prop("a", "oA", hero("oA")),
    b: prop("b", "oB", hero("oB")),
    c: prop("c", "oA", EXT),
    d: prop("d", "oA", null),
  };

  it("R15 autorização por item: sem acesso = null; os demais resolvem; ordem preservada", async () => {
    const out = await resolvePropertyCovers(
      ["a", "b", "c", "d"],
      "u1",
      ports({ props: P, access: { u1: ["a", "c", "d"] } }),
    );
    expect(out.map((r) => r.propertyId)).toEqual(["a", "b", "c", "d"]);
    expect(out[0]!.cover?.kind).toBe("signed");
    expect(out[1]!.cover).toBeNull(); // imóvel de outra conta: sem vazamento
    expect(out[2]!.cover?.url).toBe(EXT);
    expect(out[3]!.cover).toBeNull(); // sem capa
  });

  it("a referência vem do banco e cada imóvel é lido UMA vez por pedido", async () => {
    const log: string[] = [];
    await resolvePropertyCovers(
      ["a", "a", "c"],
      "u1",
      ports({ props: P, access: { u1: ["a", "c"] }, log }),
    );
    expect(log.filter((l) => l === "load:a").length).toBe(1);
    expect(log.filter((l) => l === "load:c").length).toBe(1);
  });

  it("falha de leitura de UM imóvel é localizada (capa nula só dele)", async () => {
    const out = await resolvePropertyCovers(
      ["a", "c"],
      "u1",
      ports({ props: P, access: { u1: ["a", "c"] }, failLoad: new Set(["a"]) }),
    );
    expect(out[0]!.cover).toBeNull();
    expect(out[1]!.cover?.url).toBe(EXT);
  });

  it("falha de leitura de TODOS os imóveis é falha global: o pedido falha (para o cliente tentar de novo)", async () => {
    await expect(
      resolvePropertyCovers(
        ["a", "c"],
        "u1",
        ports({ props: P, access: { u1: ["a", "c"] }, failLoad: new Set(["a", "c"]) }),
      ),
    ).rejects.toThrow(CoverBatchFailure);
  });

  it("falha GLOBAL de assinatura: o pedido falha; nunca uma resposta de sucesso feita só de nulos", async () => {
    await expect(
      resolvePropertyCovers(
        ["a", "c"],
        "u1",
        ports({ props: P, access: { u1: ["a", "c"] }, failSign: true }),
      ),
    ).rejects.toThrow(CoverBatchFailure);
  });

  it("assinatura que não encontra UM objeto é localizada (null só dele)", async () => {
    const w = ports({ props: P, access: { u1: ["a", "c"] } });
    w.createSignedUrls = async (paths) => paths.map((p) => ({ path: p, signedUrl: null }));
    const out = await resolvePropertyCovers(["a", "c"], "u1", w);
    expect(out[0]!.cover).toBeNull();
    expect(out[1]!.cover?.url).toBe(EXT);
  });

  it("resolvedor que não responde: o pedido falha dentro do prazo (global), nunca trava a tela", async () => {
    const t0 = Date.now();
    await expect(
      resolvePropertyCovers(
        ["a", "c"],
        "u1",
        ports({ props: P, access: { u1: ["a", "c"] }, hang: true }),
        { timeoutMs: 40 },
      ),
    ).rejects.toThrow(CoverBatchFailure);
    expect(Date.now() - t0).toBeLessThan(400);
  });

  it("sem imóvel que precise de assinatura, falha de assinatura não existe: externas passam", async () => {
    const out = await resolvePropertyCovers(
      ["c"],
      "u1",
      ports({ props: P, access: { u1: ["c"] }, failSign: true }),
    );
    expect(out[0]!.cover?.url).toBe(EXT);
  });

  it("usuário inválido: tudo null, nada é lido", async () => {
    const log: string[] = [];
    const out = await resolvePropertyCovers(["a"], "", ports({ props: P, log }));
    expect(out).toEqual([{ propertyId: "a", cover: null, alternatives: [] }]);
    expect(log).toEqual([]);
  });
});
