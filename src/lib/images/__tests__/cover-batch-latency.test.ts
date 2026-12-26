import { describe, expect, it } from "vitest";
import { MAX_COVER_IDS, resolvePropertyCovers } from "../property-covers.server";
import type { ImageResolverPorts, PropertyImageRecord } from "../property-image-resolver.server";

/**
 * 26/12/2026: "prazo das capas estourado" para membros da equipe. As permissões eram conferidas em fila, uma ida ao
 * banco por imóvel, e o lote passava do prazo de 2 s. Aqui conta-se o número de idas EM SEQUÊNCIA, não o relógio.
 */
const ORIGIN = "https://x.supabase.co";
const OWNER = "own1";
const MEMBER = "membro1";
const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
const row = (id: string, storage: boolean): PropertyImageRecord => {
  const ref = (k: number) =>
    storage ? `storage://property-images/${OWNER}/${id}-${k}.jpg` : `https://a0.muscache.com/${id}-${k}.jpg`;
  return {
    id,
    owner_id: OWNER,
    slug: null,
    published: false,
    hero_image_url: ref(0),
    gallery_images: [ref(1), ref(2)],
    theme_images: {},
  };
};

function world(opts: { storage?: boolean; denied?: string; batchFails?: boolean; missing?: string } = {}) {
  const calls = { batch: 0, single: 0, access: 0, sign: [] as string[][] };
  let running = 0;
  let peakAccess = 0;
  const tick = () => new Promise<void>((r) => setTimeout(r, 0));
  const ports: ImageResolverPorts = {
    supabaseOrigin: ORIGIN,
    now: () => 0,
    async loadProperty(id) {
      calls.single += 1;
      if (id === opts.missing) throw new Error("id malformado");
      return row(id, !!opts.storage);
    },
    async loadProperties(list) {
      calls.batch += 1;
      if (opts.batchFails) throw new Error("id malformado");
      return new Map(list.filter((id) => id !== opts.missing).map((id) => [id, row(id, !!opts.storage)]));
    },
    async userCanAccessProperty(_u, id) {
      calls.access += 1;
      running += 1;
      peakAccess = Math.max(peakAccess, running);
      await tick();
      running -= 1;
      return id !== opts.denied;
    },
    hasAdminRole: async () => false,
    allowedImageOwners: async () => [],
    async createSignedUrls(paths) {
      expect(running).toBe(0); // assinatura só depois de TODAS as autorizações
      calls.sign.push(paths);
      return paths.map((path) => ({
        path,
        signedUrl: `${ORIGIN}/storage/v1/object/sign/property-images/${path}?token=T`,
      }));
    },
  };
  return { ports, calls, peak: () => peakAccess };
}

describe("capas em lote: idas ao banco em paralelo", () => {
  it("lote cheio de um membro: uma leitura só e permissões conferidas todas juntas", async () => {
    const w = world();
    const r = await resolvePropertyCovers(ids(MAX_COVER_IDS), MEMBER, w.ports);
    expect(r.every((x) => x.cover !== null && x.alternatives.length === 2)).toBe(true);
    expect(w.calls).toMatchObject({ batch: 1, single: 0, access: MAX_COVER_IDS });
    expect(w.peak()).toBe(MAX_COVER_IDS);
  });

  it("imóvel sem permissão continua sem foto e os outros não são afetados", async () => {
    const w = world({ storage: true, denied: "p1" });
    const r = await resolvePropertyCovers(ids(3), MEMBER, w.ports);
    expect(r.map((x) => x.cover !== null)).toEqual([true, false, true]);
    expect(r[1]!.alternatives).toEqual([]);
    expect(w.calls.sign).toHaveLength(1);
    expect(w.calls.sign[0]!.some((p) => p.includes("p1-"))).toBe(false);
    // Cada foto volta para o seu imóvel e na ordem pedida.
    expect(r[2]!.cover!.url).toContain("p2-0.jpg");
    expect(r[2]!.alternatives.map((a) => a.url.includes("p2-1") || a.url.includes("p2-2"))).toEqual([true, true]);
  });

  it("leitura em lote falha: volta a ler um a um e só o imóvel com problema fica sem foto", async () => {
    const w = world({ batchFails: true, missing: "p0" });
    const r = await resolvePropertyCovers(ids(3), MEMBER, w.ports);
    expect(r.map((x) => x.cover !== null)).toEqual([false, true, true]);
    expect(w.calls.single).toBe(3);
  });

  it("imóvel inexistente no lote: só ele fica sem foto", async () => {
    const r = await resolvePropertyCovers(ids(2), MEMBER, world({ missing: "p1" }).ports);
    expect(r.map((x) => x.cover !== null)).toEqual([true, false]);
  });
});
