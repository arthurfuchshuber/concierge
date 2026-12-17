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
const OPTS = { supabaseOrigin: ORIGIN, timeoutMs: 50 };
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
      return paths.map((p) => ({
        path: p,
        signedUrl: `${ORIGIN}/storage/v1/object/sign/property-images/${p}?token=T${ttl}`,
      }));
    },
    ...over,
  };
}

/** Uma "operação" de exemplo: autoriza, lê, e monta resposta com capa e galeria. */
async function operation(p: ImageResolverPorts, log: string[], authorized = true) {
  const caller = callerFromSession("u1")!;
  return runWithCover(
    {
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
    },
    OPTS,
  );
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
      {
        loadProperty: async () => {
          throw new Error("db");
        },
      },
      {
        allowedImageOwners: async () => {
          throw new Error("db");
        },
      },
      {
        userCanAccessProperty: async () => {
          throw new Error("rpc");
        },
      },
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
      runWithCover(
        {
          authorize: async () => 1,
          load: async () => {
            throw new Error("LOAD");
          },
          cover: async () => {
            log.push("cover");
            return null;
          },
          assemble: () => 0,
        },
        OPTS,
      ),
    ).rejects.toThrow("LOAD");
    expect(log).toEqual([]);
  });

  it("C6 sem URL crua nem token antigo quando a assinatura falha", async () => {
    const stale =
      "https://x.supabase.co/storage/v1/object/sign/property-images/owner-a/cover.jpg?token=OLD";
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
    const r = await runWithCover(
      {
        authorize: async () => 1,
        load: async () => ({}),
        cover: async () =>
          resolvePropertyImage({ propertyId: "p1", imageReference: stale }, "team", caller, p),
        assemble: (_b, cover) => cover,
      },
      OPTS,
    );
    expect(r).toBeNull();
    expect(JSON.stringify(r)).not.toContain("OLD");
  });

  it("C3b a função de capa lançando direto também é contida", async () => {
    const r = await runWithCover(
      {
        authorize: async () => 1,
        load: async () => ({ effect: "ok" }),
        cover: async () => {
          throw new Error("boom");
        },
        assemble: (b, cover) => ({ ...b, cover }),
      },
      OPTS,
    );
    expect(r).toEqual({ effect: "ok", cover: null });
    await expect(
      safeCover(async () => {
        throw new Error("x");
      }, OPTS),
    ).resolves.toBeNull();
  });

  it("C7 resposta inválida da função de capa vira ausência (nunca repassada)", async () => {
    for (const bad of [
      "https://cru/x.jpg",
      42,
      { url: "" },
      { url: "https://cru/x", kind: "raw" },
      undefined,
    ]) {
      expect(await safeCover(async () => bad, OPTS)).toBeNull();
    }
  });
});

const SIGNED_OK = `${ORIGIN}/storage/v1/object/sign/property-images/owner-a/cover.jpg?token=T1`;
const mk = (kind: string, url: string) => ({ url, expiresAt: null, kind });

describe("validação estrutural da capa", () => {
  it("C9 kind signed com URL privada crua (sem token, público, autenticado) → null", async () => {
    for (const url of [
      `${ORIGIN}/storage/v1/object/public/property-images/owner-a/cover.jpg`,
      `${ORIGIN}/storage/v1/object/authenticated/property-images/owner-a/cover.jpg`,
      `${ORIGIN}/storage/v1/object/sign/property-images/owner-a/cover.jpg`,
      `${ORIGIN}/storage/v1/object/sign/property-images/`,
      `${ORIGIN}/storage/v1/object/sign/outro-bucket/x.jpg?token=T`,
    ])
      expect(await safeCover(async () => mk("signed", url), OPTS)).toBeNull();
  });
  it("C9b signed de outra origem ou http → null; signed válido passa", async () => {
    expect(
      await safeCover(
        async () => mk("signed", SIGNED_OK.replace("x.supabase.co", "evil.example")),
        OPTS,
      ),
    ).toBeNull();
    expect(
      await safeCover(async () => mk("signed", SIGNED_OK.replace("https:", "http:")), OPTS),
    ).toBeNull();
    expect((await safeCover(async () => mk("signed", SIGNED_OK), OPTS))?.url).toBe(SIGNED_OK);
  });
  it("C10 kind external com HTTP, credenciais ou endereço de storage → null; https externo passa", async () => {
    for (const url of [
      "http://a0.muscache.com/g.jpg",
      "https://user:pw@a0.muscache.com/g.jpg",
      `${ORIGIN}/storage/v1/object/public/property-images/owner-a/cover.jpg`,
      "https://evil.example/storage/v1/object/sign/property-images/a?token=T",
      "javascript:alert(1)",
    ])
      expect(await safeCover(async () => mk("external", url), OPTS)).toBeNull();
    expect((await safeCover(async () => mk("external", EXT), OPTS))?.kind).toBe("external");
  });
  it("C11 kind app_route com URL externa ou rota diferente → null; rota válida passa", async () => {
    for (const url of [
      "https://evil.example/api/public/place-photo?ref=x",
      "//evil.example/x",
      "/api/outra",
      "/api/public/place-photox",
    ])
      expect(await safeCover(async () => mk("app_route", url), OPTS)).toBeNull();
    expect(
      (await safeCover(async () => mk("app_route", "/api/public/place-photo?ref=xyz"), OPTS))?.kind,
    ).toBe("app_route");
  });
  it("C12 token antigo: URL de storage com token mas sem caminho do bucket / formato inválido → null", async () => {
    expect(await safeCover(async () => mk("signed", `${ORIGIN}/x?token=OLD`), OPTS)).toBeNull();
    expect(await safeCover(async () => mk("signed", "não é url"), OPTS)).toBeNull();
  });
  it("C12b expiresAt inválido → null", async () => {
    expect(
      await safeCover(async () => ({ url: EXT, kind: "external", expiresAt: 5 }), OPTS),
    ).toBeNull();
  });
});

describe("prazo da capa", () => {
  it("C8 resolvedor demora: a operação conclui dentro do prazo, sem capa, e a demora tardia não vira erro", async () => {
    let late = false;
    const t0 = Date.now();
    const r = await runWithCover(
      {
        authorize: async () => 1,
        load: async () => ({ effect: "ok" }),
        cover: () =>
          new Promise((resolve, reject) => {
            setTimeout(() => {
              late = true;
              reject(new Error("tarde"));
            }, 300);
          }),
        assemble: (b, cover) => ({ ...b, cover }),
      },
      OPTS,
    );
    expect(r).toEqual({ effect: "ok", cover: null });
    expect(Date.now() - t0).toBeLessThan(250);
    await new Promise((res) => setTimeout(res, 350));
    expect(late).toBe(true); // a rejeição tardia ocorreu e foi absorvida (sem unhandled rejection)
  });
  it("C8b lote também respeita o prazo", async () => {
    const out = await safeCovers(2, () => new Promise(() => {}), OPTS);
    expect(out).toEqual([null, null]);
  });
  it("C8c resolvedor rápido dentro do prazo entrega a capa", async () => {
    const r = await safeCover(async () => mk("signed", SIGNED_OK), { ...OPTS, timeoutMs: 500 });
    expect(r?.kind).toBe("signed");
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

  it("G3 capa inválida em lote: a galeria externa válida é preservada", async () => {
    const out = await safeCovers(
      2,
      async () => [
        mk("signed", `${ORIGIN}/storage/v1/object/public/property-images/owner-a/cover.jpg`),
        mk("external", EXT),
      ],
      OPTS,
    );
    expect(out[0]).toBeNull();
    expect(out[1]?.url).toBe(EXT);
  });
  it("G2 safeCovers: falha geral vira N ausências; item inválido vira null e os demais ficam", async () => {
    expect(
      await safeCovers(
        3,
        async () => {
          throw new Error("x");
        },
        OPTS,
      ),
    ).toEqual([null, null, null]);
    const good = { url: "https://a0.muscache.com/g.jpg", expiresAt: null, kind: "external" };
    expect(await safeCovers(3, async () => [good, "cru", undefined], OPTS)).toEqual([
      good,
      null,
      null,
    ]);
    expect(await safeCovers(2, async () => null as any, OPTS)).toEqual([null, null]);
  });
});
