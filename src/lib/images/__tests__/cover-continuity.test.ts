import { describe, expect, it } from "vitest";
import { runWithCover, safeCover, safeCovers } from "../cover-continuity.server";
import {
  callerFromSession,
  resolvePropertyImage,
  resolvePropertyImages,
  type ImageResolverPorts,
  type PropertyImageRecord,
} from "../property-image-resolver.server";

const ORIGIN = "https://x.supabase.co";
const NOW = Date.UTC(2026, 11, 17, 12, 0, 0);
const COVER = "storage://property-images/owner-a/cover.jpg";
const EXT = "https://a0.muscache.com/im/pictures/g1.jpg";
const PROP: PropertyImageRecord = {
  id: "p1",
  owner_id: "owner-a",
  slug: null,
  published: false,
  hero_image_url: COVER,
  gallery_images: [EXT],
  theme_images: {},
};

function ports(over: Partial<ImageResolverPorts> = {}, log: string[] = []): ImageResolverPorts {
  return {
    supabaseOrigin: ORIGIN,
    now: () => NOW,
    async loadProperty() {
      return PROP;
    },
    async userCanAccessProperty() {
      return true;
    },
    async hasAdminRole() {
      return false;
    },
    async allowedImageOwners() {
      return [];
    },
    async createSignedUrls(paths, ttl) {
      log.push(`sign:${paths.join("|")}`);
      return paths.map((p) => ({ path: p, signedUrl: `${ORIGIN}/sig/${p}?ttl=${ttl}` }));
    },
    ...over,
  };
}

/** Uma "operação" de exemplo: autoriza, lê, e monta resposta com capa e galeria. */
async function operation(p: ImageResolverPorts, log: string[], authorized = true) {
  const caller = callerFromSession("u1")!;
  return runWithCover({
    authorize: async () => {
      log.push("authorize");
      if (!authorized) throw new Error("DENIED");
      return { userId: "u1" };
    },
    load: async () => {
      log.push("load");
      return { tasks: ["limpar", "checklist"], effect: "ok" };
    },
    cover: async () => {
      log.push("cover");
      return resolvePropertyImage({ propertyId: "p1", imageReference: COVER }, "team", caller, p);
    },
    assemble: (base, cover) => ({ ...base, cover }),
  });
}

describe("runWithCover", () => {
  it("C1 autorizado + sucesso: devolve a capa assinada, depois de autorizar e ler", async () => {
    const log: string[] = [];
    const r = await operation(ports({}, []), log);
    expect(r.cover?.kind).toBe("signed");
    expect(log).toEqual(["authorize", "load", "cover"]);
  });

  it("C2 falha da capa: resultado idêntico ao do cenário sem falha, só com capa nula", async () => {
    const ok = await operation(ports(), []);
    const broken = await operation(
      ports({
        async createSignedUrls() {
          throw new Error("storage down");
        },
      }),
      [],
    );
    const { cover: _a, ...okRest } = ok;
    const { cover, ...brokenRest } = broken;
    expect(brokenRest).toEqual(okRest);
    expect(cover).toBeNull();
  });

  it("C3 falha de leitura da capa (imóvel, porta, rpc) é localizada: não vira erro nem autorização", async () => {
    for (const over of [
      { loadProperty: async () => { throw new Error("db"); } },
      { allowedImageOwners: async () => { throw new Error("db"); } },
      { userCanAccessProperty: async () => { throw new Error("rpc"); } },
    ] as Partial<ImageResolverPorts>[]) {
      const r = await operation(ports(over), []);
      expect(r.cover).toBeNull();
      expect(r.effect).toBe("ok");
    }
  });

  it("C4 não autorizado: a operação nega como antes e a capa nem é resolvida", async () => {
    const log: string[] = [];
    await expect(operation(ports(), log, false)).rejects.toThrow("DENIED");
    expect(log).toEqual(["authorize"]);
  });

  it("C5 erro da operação (leitura) propaga e a capa não roda", async () => {
    const log: string[] = [];
    await expect(
      runWithCover({
        authorize: async () => 1,
        load: async () => {
          throw new Error("LOAD");
        },
        cover: async () => {
          log.push("cover");
          return null;
        },
        assemble: () => 0,
      }),
    ).rejects.toThrow("LOAD");
    expect(log).toEqual([]);
  });

  it("C6 sem URL crua nem token antigo quando a assinatura falha", async () => {
    const stale = "https://x.supabase.co/storage/v1/object/sign/property-images/owner-a/cover.jpg?token=OLD";
    const p = ports({
      async loadProperty() {
        return { ...PROP, hero_image_url: stale };
      },
      async allowedImageOwners() {
        return [];
      },
      async createSignedUrls() {
        throw new Error("down");
      },
    });
    const caller = callerFromSession("u1")!;
    const r = await runWithCover({
      authorize: async () => 1,
      load: async () => ({}),
      cover: async () => resolvePropertyImage({ propertyId: "p1", imageReference: stale }, "team", caller, p),
      assemble: (_b, cover) => cover,
    });
    expect(r).toBeNull();
    expect(JSON.stringify(r)).not.toContain("OLD");
  });

  it("C3b a função de capa lançando direto também é contida", async () => {
    const r = await runWithCover({
      authorize: async () => 1,
      load: async () => ({ effect: "ok" }),
      cover: async () => {
        throw new Error("boom");
      },
      assemble: (b, cover) => ({ ...b, cover }),
    });
    expect(r).toEqual({ effect: "ok", cover: null });
    await expect(safeCover(async () => { throw new Error("x"); })).resolves.toBeNull();
  });

  it("C7 resposta inválida da função de capa vira ausência (nunca repassada)", async () => {
    for (const bad of ["https://cru/x.jpg", 42, { url: "" }, { url: "u", kind: "raw" }, undefined]) {
      expect(await safeCover(async () => bad)).toBeNull();
    }
  });
});

describe("capa independente da galeria", () => {
  it("G1 falha de assinatura da capa não derruba imagens que não dependem do storage", async () => {
    const caller = callerFromSession("u1")!;
    const p = ports({
      async createSignedUrls() {
        throw new Error("down");
      },
    });
    const [cover, gallery] = await resolvePropertyImages(
      [
        { propertyId: "p1", imageReference: COVER },
        { propertyId: "p1", imageReference: EXT },
      ],
      "team",
      caller,
      p,
    );
    expect(cover).toBeNull();
    expect(gallery?.url).toBe(EXT);
  });

  it("G2 safeCovers: falha geral vira N ausências; item inválido vira null e os demais ficam", async () => {
    expect(await safeCovers(3, async () => { throw new Error("x"); })).toEqual([null, null, null]);
    const good = { url: "u", expiresAt: null, kind: "external" };
    expect(await safeCovers(3, async () => [good, "cru", undefined])).toEqual([good, null, null]);
    expect(await safeCovers(2, async () => null as any)).toEqual([null, null]);
  });
});
