/**
 * H5.2 — oráculo do resolvedor central de imagens (ORACULO-H5-2.md rev 2).
 * Cada teste cita o ID do caso. Relógio fixo; nenhum acesso a rede ou banco.
 */
import { describe, expect, it } from "vitest";
import {
  callerFromGuestGuide,
  callerFromMcpCredential,
  callerFromSession,
  imageCacheTiming,
  parseImageReference,
  resolvePropertyImage,
  resolvePropertyImages,
  type CallerContext,
  type ImageResolverPorts,
  type PropertyImageRecord,
} from "../property-image-resolver.server";

const ORIGIN = "https://proj.supabase.co";
const NOW = Date.UTC(2026, 11, 17, 12, 0, 0);
const OWNER_A = "owner-a";
const OWNER_B = "owner-b";
const canon = (owner: string, file: string) => `storage://property-images/${owner}/${file}`;
const pub = (owner: string, file: string) =>
  `${ORIGIN}/storage/v1/object/public/property-images/${owner}/${file}`;
const sign = (owner: string, file: string, token = "OLDTOKEN") =>
  `${ORIGIN}/storage/v1/object/sign/property-images/${owner}/${file}?token=${token}`;
const auth = (owner: string, file: string) =>
  `${ORIGIN}/storage/v1/object/authenticated/property-images/${owner}/${file}`;
const EXTERNAL = "https://a0.muscache.com/im/pictures/abc.jpg";
const GOOGLE = "/api/public/place-photo?ref=xyz";

function prop(
  over: Partial<PropertyImageRecord> & { id: string; owner_id: string },
): PropertyImageRecord {
  return {
    slug: null,
    published: false,
    hero_image_url: null,
    gallery_images: [],
    theme_images: {},
    ...over,
  };
}

type Log = string[];
type World = {
  properties: Record<string, PropertyImageRecord>;
  access?: Record<string, string[]>; // userId -> propertyIds
  admins?: Set<string>;
  failAccessRpc?: boolean;
  failAdminRpc?: boolean;
  failLoad?: boolean;
  failSign?: boolean;
  signMissing?: Set<string>;
  /** account_members: dono da conta → membros (status). */
  members?: Array<{ owner: string; member: string; status: string }>;
  failOwnersRpc?: boolean;
  badOwners?: unknown;
};

function ports(world: World, log: Log = []): ImageResolverPorts {
  return {
    supabaseOrigin: ORIGIN,
    now: () => NOW,
    async loadProperty(id) {
      log.push(`load:${id}`);
      if (world.failLoad) throw new Error("db down");
      return world.properties[id] ?? null;
    },
    async userCanAccessProperty(userId, propertyId) {
      log.push(`access:${userId}:${propertyId}`);
      if (world.failAccessRpc) throw new Error("rpc error");
      return (world.access?.[userId] ?? []).includes(propertyId);
    },
    async hasAdminRole(userId) {
      log.push(`admin:${userId}`);
      if (world.failAdminRpc) throw new Error("rpc error");
      return world.admins?.has(userId) ?? false;
    },
    async allowedImageOwners(propertyId) {
      log.push(`owners:${propertyId}`);
      if (world.failOwnersRpc) throw new Error("rpc error");
      if (world.badOwners !== undefined) return world.badOwners as string[];
      const owner = world.properties[propertyId]?.owner_id;
      return (world.members ?? [])
        .filter((m) => m.owner === owner && m.status === "active")
        .map((m) => m.member);
    },
    async createSignedUrls(paths, ttl) {
      log.push(`sign:${ttl}:${paths.join("|")}`);
      if (world.failSign) throw new Error("storage down");
      return paths.map((p) => ({
        path: p,
        signedUrl: world.signMissing?.has(p) ? null : `${ORIGIN}/sig/${p}?ttl=${ttl}&t=NEW`,
      }));
    },
  };
}

const PA = prop({
  id: "pa",
  owner_id: OWNER_A,
  slug: "casa-a",
  published: true,
  hero_image_url: canon(OWNER_A, "hero.jpg"),
  gallery_images: [
    pub(OWNER_A, "g1.jpg"),
    sign(OWNER_A, "g2.jpg"),
    auth(OWNER_A, "g3.jpg"),
    EXTERNAL,
    GOOGLE,
  ],
  theme_images: { cover: canon(OWNER_A, "theme.jpg") },
});
const PB = prop({
  id: "pb",
  owner_id: OWNER_B,
  slug: "casa-b",
  published: false,
  hero_image_url: canon(OWNER_B, "hero.jpg"),
});
const world = (extra: Partial<World> = {}): World => ({ properties: { pa: PA, pb: PB }, ...extra });

const team = (u: string) => callerFromSession(u)!;
const req = (propertyId: string, imageReference: unknown) => ({ propertyId, imageReference });
const signs = (log: Log) => log.filter((l) => l.startsWith("sign:"));

describe("O-AUT — autorização por audiência", () => {
  it("O-AUT-01 dono → assinada 900 s", async () => {
    const r = await resolvePropertyImage(
      req("pa", canon(OWNER_A, "hero.jpg")),
      "team",
      team(OWNER_A),
      ports(world()),
    );
    expect(r).toEqual({
      url: `${ORIGIN}/sig/${OWNER_A}/hero.jpg?ttl=900&t=NEW`,
      expiresAt: new Date(NOW + 900_000).toISOString(),
      kind: "signed",
    });
  });
  it("O-AUT-02 membro com acesso → assinada 900 s", async () => {
    const r = await resolvePropertyImage(
      req("pa", canon(OWNER_A, "hero.jpg")),
      "team",
      team("m1"),
      ports(world({ access: { m1: ["pa"] } })),
    );
    expect(r?.kind).toBe("signed");
    expect(r?.url).toContain("ttl=900");
  });
  it("O-AUT-03 membro sem acesso → null, sem assinatura", async () => {
    const log: Log = [];
    const r = await resolvePropertyImage(
      req("pa", canon(OWNER_A, "hero.jpg")),
      "team",
      team("m2"),
      ports(world({ access: { m2: [] } }), log),
    );
    expect(r).toBeNull();
    expect(signs(log)).toEqual([]);
  });
  it("O-AUT-04 usuário de outra conta → null, sem assinatura", async () => {
    const log: Log = [];
    const r = await resolvePropertyImage(
      req("pa", canon(OWNER_A, "hero.jpg")),
      "team",
      team(OWNER_B),
      ports(world({ access: { [OWNER_B]: ["pb"] } }), log),
    );
    expect(r).toBeNull();
    expect(signs(log)).toEqual([]);
  });
  it("O-AUT-05 admin_panel com has_role sem vínculo → assinada 900 s", async () => {
    const log: Log = [];
    const r = await resolvePropertyImage(
      req("pb", canon(OWNER_B, "hero.jpg")),
      "admin_panel",
      team("adm"),
      ports(world({ admins: new Set(["adm"]) }), log),
    );
    expect(r?.kind).toBe("signed");
    expect(r?.url).toContain("ttl=900");
    expect(log.some((l) => l.startsWith("access:"))).toBe(false);
  });
  it("O-AUT-06 admin_panel sem papel → null, sem assinatura", async () => {
    const log: Log = [];
    const r = await resolvePropertyImage(
      req("pb", canon(OWNER_B, "hero.jpg")),
      "admin_panel",
      team("x"),
      ports(world({ access: { x: ["pb"] } }), log),
    );
    expect(r).toBeNull();
    expect(signs(log)).toEqual([]);
  });
  it("O-AUT-07 papel de admin checado a cada chamada", async () => {
    const w = world({ admins: new Set(["adm"]) });
    const p = ports(w);
    const c = team("adm");
    expect(
      await resolvePropertyImage(req("pb", canon(OWNER_B, "hero.jpg")), "admin_panel", c, p),
    ).not.toBeNull();
    w.admins!.delete("adm");
    expect(
      await resolvePropertyImage(req("pb", canon(OWNER_B, "hero.jpg")), "admin_panel", c, p),
    ).toBeNull();
  });
  it("O-AUT-08 admin nas telas da equipe sem acesso → null", async () => {
    const r = await resolvePropertyImage(
      req("pb", canon(OWNER_B, "hero.jpg")),
      "team",
      team("adm"),
      ports(world({ admins: new Set(["adm"]) })),
    );
    expect(r).toBeNull();
  });
  it("O-AUT-09 guia publicado → assinada 3600 s", async () => {
    const r = await resolvePropertyImage(
      req("pa", canon(OWNER_A, "hero.jpg")),
      "public_guide",
      callerFromGuestGuide("casa-a")!,
      ports(world()),
    );
    expect(r?.url).toContain("ttl=3600");
    expect(r?.expiresAt).toBe(new Date(NOW + 3_600_000).toISOString());
  });
  it("O-AUT-10 guia não publicado → null, sem assinatura", async () => {
    const log: Log = [];
    const r = await resolvePropertyImage(
      req("pb", canon(OWNER_B, "hero.jpg")),
      "public_guide",
      callerFromGuestGuide("casa-b")!,
      ports(world(), log),
    );
    expect(r).toBeNull();
    expect(signs(log)).toEqual([]);
  });
  it("O-AUT-11 slug inexistente / de outro imóvel → null", async () => {
    expect(
      await resolvePropertyImage(
        req("pa", canon(OWNER_A, "hero.jpg")),
        "public_guide",
        callerFromGuestGuide("nao-existe")!,
        ports(world()),
      ),
    ).toBeNull();
  });
  it("O-AUT-12 integration em nome do dono → assinada", async () => {
    const r = await resolvePropertyImage(
      req("pa", canon(OWNER_A, "hero.jpg")),
      "integration",
      callerFromMcpCredential(OWNER_A)!,
      ports(world()),
    );
    expect(r?.kind).toBe("signed");
  });
  it("O-AUT-13 integration em nome de usuário sem acesso → null", async () => {
    expect(
      await resolvePropertyImage(
        req("pa", canon(OWNER_A, "hero.jpg")),
        "integration",
        callerFromMcpCredential("zz")!,
        ports(world()),
      ),
    ).toBeNull();
  });
  it("O-AUT-14 RPC de autorização com erro → null (falha fechada), sem assinatura", async () => {
    const log: Log = [];
    expect(
      await resolvePropertyImage(
        req("pa", canon(OWNER_A, "hero.jpg")),
        "team",
        team("m1"),
        ports(world({ failAccessRpc: true }), log),
      ),
    ).toBeNull();
    expect(
      await resolvePropertyImage(
        req("pb", canon(OWNER_B, "hero.jpg")),
        "admin_panel",
        team("adm"),
        ports(world({ admins: new Set(["adm"]), failAdminRpc: true }), log),
      ),
    ).toBeNull();
    expect(
      await resolvePropertyImage(
        req("pa", canon(OWNER_A, "hero.jpg")),
        "team",
        team(OWNER_A),
        ports(world({ failLoad: true }), log),
      ),
    ).toBeNull();
    expect(signs(log)).toEqual([]);
  });
  it("O-AUT-15 audiência ausente ou desconhecida → null", async () => {
    for (const aud of [undefined, "", "hack", "TEAM"]) {
      expect(
        await resolvePropertyImage(
          req("pa", canon(OWNER_A, "hero.jpg")),
          aud as never,
          team(OWNER_A),
          ports(world()),
        ),
      ).toBeNull();
    }
  });
  it("O-AUT-16 contexto montado fora do servidor (corpo da requisição) é recusado", async () => {
    const log: Log = [];
    const forged = { kind: "user", userId: OWNER_A } as unknown as CallerContext;
    expect(
      await resolvePropertyImage(
        req("pa", canon(OWNER_A, "hero.jpg")),
        "team",
        forged,
        ports(world(), log),
      ),
    ).toBeNull();
    expect(log).toEqual([]);
    expect(callerFromSession("")).toBeNull();
  });
  it("O-AUT-17 onBehalfOf falsificado não muda a identidade da credencial", async () => {
    const c = callerFromMcpCredential("zz")!;
    const tampered = {
      ...c,
      onBehalfOf: { kind: "user", userId: OWNER_A },
    } as unknown as CallerContext;
    expect(
      await resolvePropertyImage(
        req("pa", canon(OWNER_A, "hero.jpg")),
        "integration",
        tampered,
        ports(world()),
      ),
    ).toBeNull();
    expect(Object.isFrozen(c)).toBe(true);
    expect(
      await resolvePropertyImage(
        req("pa", canon(OWNER_A, "hero.jpg")),
        "integration",
        c,
        ports(world()),
      ),
    ).toBeNull();
  });
  it("O-AUT-18 integration sem credencial validada → null", async () => {
    expect(callerFromMcpCredential(null)).toBeNull();
    expect(callerFromMcpCredential("")).toBeNull();
    const fake = {
      kind: "mcp",
      onBehalfOf: { kind: "user", userId: OWNER_A },
    } as unknown as CallerContext;
    expect(
      await resolvePropertyImage(
        req("pa", canon(OWNER_A, "hero.jpg")),
        "integration",
        fake,
        ports(world()),
      ),
    ).toBeNull();
  });
  it("O-AUT-19 contexto confiável não pode ser alterado depois de criado (nem o onBehalfOf aninhado)", async () => {
    const tentar = (f: () => void) => {
      try {
        f();
      } catch {
        /* silent — objeto congelado: atribuição lança em modo estrito, e isso é o esperado */
      }
    };
    // MCP: credencial de quem NÃO tem acesso; tenta trocar o usuário aninhado pelo dono.
    const mcp = callerFromMcpCredential("zz")!;
    tentar(() => {
      (mcp as unknown as { onBehalfOf: { userId: string } }).onBehalfOf.userId = OWNER_A;
    });
    tentar(() => {
      (mcp as unknown as { onBehalfOf: unknown }).onBehalfOf = { kind: "user", userId: OWNER_A };
    });
    expect(Object.isFrozen(mcp)).toBe(true);
    expect(Object.isFrozen((mcp as unknown as { onBehalfOf: object }).onBehalfOf)).toBe(true);
    expect((mcp as unknown as { onBehalfOf: { userId: string } }).onBehalfOf.userId).toBe("zz");
    expect(
      await resolvePropertyImage(
        req("pa", canon(OWNER_A, "hero.jpg")),
        "integration",
        mcp,
        ports(world()),
      ),
    ).toBeNull();
    // Sessão e guia: mesma garantia nos campos de primeiro nível.
    const user = team("zz");
    tentar(() => {
      (user as unknown as { userId: string }).userId = OWNER_A;
    });
    expect(
      await resolvePropertyImage(
        req("pa", canon(OWNER_A, "hero.jpg")),
        "team",
        user,
        ports(world()),
      ),
    ).toBeNull();
    const guia = callerFromGuestGuide("nao-existe")!;
    tentar(() => {
      (guia as unknown as { slug: string }).slug = "casa-a";
    });
    expect(
      await resolvePropertyImage(
        req("pa", canon(OWNER_A, "hero.jpg")),
        "public_guide",
        guia,
        ports(world()),
      ),
    ).toBeNull();
    // A autorização usa a identidade registrada na criação, mesmo que o objeto entregue mude.
    const dono = callerFromMcpCredential(OWNER_A)!;
    tentar(() => {
      (dono as unknown as { onBehalfOf: { userId: string } }).onBehalfOf.userId = "zz";
    });
    expect(
      (
        await resolvePropertyImage(
          req("pa", canon(OWNER_A, "hero.jpg")),
          "integration",
          dono,
          ports(world()),
        )
      )?.kind,
    ).toBe("signed");
  });
  it("audiência e tipo de contexto precisam combinar", async () => {
    expect(
      await resolvePropertyImage(
        req("pa", canon(OWNER_A, "hero.jpg")),
        "public_guide",
        team(OWNER_A),
        ports(world()),
      ),
    ).toBeNull();
    expect(
      await resolvePropertyImage(
        req("pa", canon(OWNER_A, "hero.jpg")),
        "team",
        callerFromGuestGuide("casa-a")!,
        ports(world()),
      ),
    ).toBeNull();
  });
});

describe("O-OG — og_image só para o contexto da prévia social", () => {
  it("O-OG-01 contexto de guia comum (não o da prévia social) → null, sem assinatura", async () => {
    const log: Log = [];
    expect(
      await resolvePropertyImage(
        req("pa", canon(OWNER_A, "hero.jpg")),
        "og_image",
        callerFromGuestGuide("casa-a")!,
        ports(world(), log),
      ),
    ).toBeNull();
    expect(log.some((l) => l.startsWith("sign"))).toBe(false);
  });
  it("O-OG-02 guia não publicado → null", async () => {
    expect(
      await resolvePropertyImage(
        req("pb", canon(OWNER_B, "hero.jpg")),
        "og_image",
        callerFromGuestGuide("casa-b")!,
        ports(world()),
      ),
    ).toBeNull();
  });
});

describe("O-REF — referência e validação estrita", () => {
  const ok = (ref: string) =>
    resolvePropertyImage(req("pa", ref), "team", team(OWNER_A), ports(world()));
  const withRef = (ref: string) =>
    resolvePropertyImage(
      req("pa", ref),
      "team",
      team(OWNER_A),
      ports({ properties: { pa: { ...PA, gallery_images: [ref] } } }),
    );

  it("O-REF-01 canônica → assinada", async () =>
    expect((await ok(canon(OWNER_A, "hero.jpg")))?.kind).toBe("signed"));
  it("O-REF-02 storage:// de outro bucket → null", async () => {
    expect(parseImageReference(`storage://outro-bucket/${OWNER_A}/a.jpg`, ORIGIN)).toBeNull();
    expect(await withRef(`storage://outro-bucket/${OWNER_A}/a.jpg`)).toBeNull();
  });
  it("O-REF-03 public antiga → re-resolvida", async () =>
    expect((await ok(pub(OWNER_A, "g1.jpg")))?.url).toBe(
      `${ORIGIN}/sig/${OWNER_A}/g1.jpg?ttl=900&t=NEW`,
    ));
  it("O-REF-04 sign antiga com token válido → token novo, o antigo nunca volta", async () => {
    const r = await ok(sign(OWNER_A, "g2.jpg"));
    expect(r?.url).toContain("t=NEW");
    expect(r?.url).not.toContain("OLDTOKEN");
  });
  it("O-REF-05 sign antiga com token expirado → token novo", async () => {
    const r = await withRef(sign(OWNER_A, "g9.jpg", "EXPIRED"));
    expect(r?.url).toBe(`${ORIGIN}/sig/${OWNER_A}/g9.jpg?ttl=900&t=NEW`);
  });
  it("O-REF-06 authenticated antiga → re-resolvida", async () =>
    expect((await ok(auth(OWNER_A, "g3.jpg")))?.kind).toBe("signed"));
  it("O-REF-07 origem diferente com caminho de storage → null", async () => {
    const evil = `https://evil.example/storage/v1/object/public/property-images/${OWNER_A}/hero.jpg`;
    expect(parseImageReference(evil, ORIGIN)).toBeNull();
    expect(await withRef(evil)).toBeNull();
  });
  it("O-REF-08 origem parecida (subdomínio, sufixo, porta, userinfo) → null", () => {
    for (const host of [
      "https://x.proj.supabase.co",
      "https://proj.supabase.co.evil.com",
      "https://proj.supabase.co:8443",
      "https://user@proj.supabase.co",
      "https://projsupabase.co",
    ]) {
      expect(
        parseImageReference(
          `${host}/storage/v1/object/public/property-images/${OWNER_A}/a.jpg`,
          ORIGIN,
        ),
      ).toBeNull();
    }
  });
  it("O-REF-09 origem certa, bucket diferente → null", () =>
    expect(
      parseImageReference(`${ORIGIN}/storage/v1/object/public/avatars/${OWNER_A}/a.jpg`, ORIGIN),
    ).toBeNull());
  it("O-REF-10 prefixo de rota diferente → null", () => {
    for (const p of [
      "/storage/v1/render/image/public",
      "/storage/v2/object/public",
      "/x/storage/v1/object/public",
    ]) {
      expect(
        parseImageReference(`${ORIGIN}${p}/property-images/${OWNER_A}/a.jpg`, ORIGIN),
      ).toBeNull();
    }
  });
  it("O-REF-11 .., ., segmento vazio, barra invertida → null", () => {
    for (const p of [
      `${OWNER_A}/../b/a.jpg`,
      `${OWNER_A}/./a.jpg`,
      `${OWNER_A}//a.jpg`,
      `${OWNER_A}\\a.jpg`,
      `/${OWNER_A}/a.jpg`,
      `${OWNER_A}/a.jpg/`,
    ]) {
      expect(parseImageReference(`storage://property-images/${p}`, ORIGIN)).toBeNull();
    }
  });
  it("O-REF-12 dupla codificação, %2F/%5C, % restante → null", () => {
    for (const p of [
      `${OWNER_A}/%252e%252e/a.jpg`,
      `${OWNER_A}%2Fa.jpg`,
      `${OWNER_A}/a%5Cb.jpg`,
      `${OWNER_A}/%2e%2e/a.jpg`,
      `${OWNER_A}/a%25.jpg`,
      `${OWNER_A}/a%zz.jpg`,
    ]) {
      expect(parseImageReference(`storage://property-images/${p}`, ORIGIN)).toBeNull();
      expect(
        parseImageReference(`${ORIGIN}/storage/v1/object/public/property-images/${p}`, ORIGIN),
      ).toBeNull();
    }
    expect(
      parseImageReference(`storage://property-images/${OWNER_A}/foto%20sala.jpg`, ORIGIN),
    ).toEqual({ kind: "storage", path: `${OWNER_A}/foto sala.jpg` });
  });
  it("O-REF-13 caractere de controle; caminho > 1024 bytes → null", () => {
    expect(parseImageReference(`storage://property-images/${OWNER_A}/a%0a.jpg`, ORIGIN)).toBeNull();
    expect(
      parseImageReference(`storage://property-images/${OWNER_A}/a\u0001.jpg`, ORIGIN),
    ).toBeNull();
    expect(
      parseImageReference(`storage://property-images/${OWNER_A}/${"a".repeat(1020)}.jpg`, ORIGIN),
    ).toBeNull();
    expect(
      parseImageReference(`storage://property-images/${OWNER_A}/${"é".repeat(600)}`, ORIGIN),
    ).toBeNull();
  });
  it("O-REF-14 ? ou # dentro de storage:// → null", () => {
    expect(
      parseImageReference(`storage://property-images/${OWNER_A}/a.jpg?x=1`, ORIGIN),
    ).toBeNull();
    expect(parseImageReference(`storage://property-images/${OWNER_A}/a.jpg#f`, ORIGIN)).toBeNull();
  });
  it("O-REF-15 externa https → igual, sem assinatura", async () => {
    const log: Log = [];
    const r = await resolvePropertyImage(
      req("pa", EXTERNAL),
      "team",
      team(OWNER_A),
      ports(world(), log),
    );
    expect(r).toEqual({ url: EXTERNAL, expiresAt: null, kind: "external" });
    expect(signs(log)).toEqual([]);
  });
  it("O-REF-16 rota da foto do Google → igual (app_route)", async () => {
    expect(await ok(GOOGLE)).toEqual({ url: GOOGLE, expiresAt: null, kind: "app_route" });
  });
  it("O-REF-17 vazia, nula, http:, javascript:, data: → null", async () => {
    for (const ref of [
      "",
      " ",
      null,
      undefined,
      42,
      "http://a0.muscache.com/a.jpg",
      "javascript:alert(1)",
      "data:image/png;base64,AAAA",
      "ftp://x/a.jpg",
      ` ${EXTERNAL}`,
    ]) {
      expect(parseImageReference(ref, ORIGIN)).toBeNull();
      expect(
        await resolvePropertyImage(
          req("pa", ref),
          "team",
          team(OWNER_A),
          ports({ properties: { pa: { ...PA, gallery_images: [String(ref)] } } }),
        ),
      ).toBeNull();
    }
  });
});

describe("O-ISO — pertencimento ao imóvel e isolamento", () => {
  it("O-ISO-01 primeiro segmento diferente do owner_id atual → null", async () => {
    const p = { ...PA, gallery_images: [canon(OWNER_B, "x.jpg")] };
    expect(
      await resolvePropertyImage(
        req("pa", canon(OWNER_B, "x.jpg")),
        "team",
        team(OWNER_A),
        ports({ properties: { pa: p } }),
      ),
    ).toBeNull();
  });
  it("O-ISO-02 prefixo certo, mas referência fora das colunas do imóvel → null", async () => {
    const log: Log = [];
    expect(
      await resolvePropertyImage(
        req("pa", canon(OWNER_A, "nao-esta.jpg")),
        "team",
        team(OWNER_A),
        ports(world(), log),
      ),
    ).toBeNull();
    expect(signs(log)).toEqual([]);
  });
  it("O-ISO-03 usuário de A pede imagem de B → null", async () => {
    expect(
      await resolvePropertyImage(
        req("pb", canon(OWNER_B, "hero.jpg")),
        "team",
        team(OWNER_A),
        ports(world()),
      ),
    ).toBeNull();
  });
  it("O-ISO-04 mudança de dono: arquivo na pasta do dono anterior → null", async () => {
    const moved = { ...PA, owner_id: "novo-dono" };
    expect(
      await resolvePropertyImage(
        req("pa", canon(OWNER_A, "hero.jpg")),
        "team",
        team("novo-dono"),
        ports({ properties: { pa: moved } }),
      ),
    ).toBeNull();
  });
  it("O-ISO-05 lote misto: só os itens autorizados são assinados", async () => {
    const log: Log = [];
    const r = await resolvePropertyImages(
      [
        req("pa", canon(OWNER_A, "hero.jpg")),
        req("pb", canon(OWNER_B, "hero.jpg")),
        req("pa", canon(OWNER_A, "theme.jpg")),
      ],
      "team",
      team(OWNER_A),
      ports(world(), log),
    );
    expect(r.map((x) => x?.kind ?? null)).toEqual(["signed", null, "signed"]);
    expect(signs(log)).toEqual([`sign:900:${OWNER_A}/hero.jpg|${OWNER_A}/theme.jpg`]);
  });
  it("O-ISO-06 mesmo caminho em dois imóveis, só um autorizado; sem deduplicação", async () => {
    const shared = canon(OWNER_A, "shared.jpg");
    const p1 = prop({ id: "p1", owner_id: OWNER_A, gallery_images: [shared] });
    const p2 = prop({ id: "p2", owner_id: OWNER_A, gallery_images: [shared] });
    const log: Log = [];
    const r = await resolvePropertyImages(
      [req("p1", shared), req("p2", shared), req("p1", shared)],
      "team",
      team("m1"),
      ports({ properties: { p1, p2 }, access: { m1: ["p1"] } }, log),
    );
    expect(r.map((x) => x?.kind ?? null)).toEqual(["signed", null, "signed"]);
    expect(signs(log)).toEqual([`sign:900:${OWNER_A}/shared.jpg|${OWNER_A}/shared.jpg`]);
  });
  it("O-ISO-07 falha de um item não derruba os outros", async () => {
    const r = await resolvePropertyImages(
      [
        req("pa", canon(OWNER_A, "hero.jpg")),
        req("pa", canon(OWNER_A, "theme.jpg")),
        req("pa", EXTERNAL),
      ],
      "team",
      team(OWNER_A),
      ports(world({ signMissing: new Set([`${OWNER_A}/hero.jpg`]) })),
    );
    expect(r.map((x) => x?.kind ?? null)).toEqual([null, "signed", "external"]);
  });
  it("O-ISO-08 URL assinada reenviada por outra conta → null", async () => {
    const resent = `${ORIGIN}/storage/v1/object/sign/property-images/${OWNER_A}/hero.jpg?token=VALID`;
    expect(
      await resolvePropertyImage(req("pa", resent), "team", team(OWNER_B), ports(world())),
    ).toBeNull();
  });
});

describe("O-PFX — pastas permitidas: dono ∪ membros ativos da conta do dono (rev 2.4)", () => {
  const MEMBER = "membro-a";
  const PM = prop({
    id: "pm",
    owner_id: OWNER_A,
    slug: "casa-m",
    published: true,
    hero_image_url: canon(MEMBER, "airbnb/pm/1.jpg"),
    gallery_images: [pub(OWNER_A, "dono.jpg"), sign("intruso", "x.jpg")],
  });
  const PN = prop({
    id: "pn",
    owner_id: OWNER_B,
    hero_image_url: canon(MEMBER, "airbnb/pn/1.jpg"),
  });
  const w = (extra: Partial<World> = {}): World => ({
    properties: { pm: PM, pn: PN },
    members: [{ owner: OWNER_A, member: MEMBER, status: "active" }],
    ...extra,
  });
  const ok = (r: unknown) => (r as { kind?: string } | null)?.kind === "signed";

  it("O-PFX-01 pasta do dono → assina", async () => {
    expect(
      ok(
        await resolvePropertyImage(
          req("pm", pub(OWNER_A, "dono.jpg")),
          "team",
          team(OWNER_A),
          ports(w()),
        ),
      ),
    ).toBe(true);
  });
  it("O-PFX-02 pasta de membro ATIVO da conta do dono → assina (todas as audiências)", async () => {
    const r = req("pm", canon(MEMBER, "airbnb/pm/1.jpg"));
    expect(ok(await resolvePropertyImage(r, "team", team(OWNER_A), ports(w())))).toBe(true);
    expect(
      ok(
        await resolvePropertyImage(r, "public_guide", callerFromGuestGuide("casa-m")!, ports(w())),
      ),
    ).toBe(true);
    expect(
      ok(
        await resolvePropertyImage(r, "integration", callerFromMcpCredential(OWNER_A)!, ports(w())),
      ),
    ).toBe(true);
    expect(
      ok(
        await resolvePropertyImage(
          r,
          "admin_panel",
          team("adm"),
          ports(w({ admins: new Set(["adm"]) })),
        ),
      ),
    ).toBe(true);
  });
  it("O-PFX-03 membro não ativo (removido/pendente) → null, sem assinar", async () => {
    for (const status of ["removed", "pending", "inactive"]) {
      const log: Log = [];
      const r = await resolvePropertyImage(
        req("pm", canon(MEMBER, "airbnb/pm/1.jpg")),
        "team",
        team(OWNER_A),
        ports(w({ members: [{ owner: OWNER_A, member: MEMBER, status }] }), log),
      );
      expect(r).toBeNull();
      expect(signs(log)).toEqual([]);
    }
  });
  it("O-PFX-04 membro ativo de OUTRA conta → null", async () => {
    const r = await resolvePropertyImage(
      req("pm", canon(MEMBER, "airbnb/pm/1.jpg")),
      "team",
      team(OWNER_A),
      ports(w({ members: [{ owner: OWNER_B, member: MEMBER, status: "active" }] })),
    );
    expect(r).toBeNull();
    expect(
      await resolvePropertyImage(
        req("pm", sign("intruso", "x.jpg")),
        "team",
        team(OWNER_A),
        ports(w()),
      ),
    ).toBeNull();
  });
  it("O-PFX-05 lote com dois donos: a lista de um imóvel não vale para o outro", async () => {
    const log: Log = [];
    const r = await resolvePropertyImages(
      [req("pm", canon(MEMBER, "airbnb/pm/1.jpg")), req("pn", canon(MEMBER, "airbnb/pn/1.jpg"))],
      "team",
      team("equipe"),
      ports(w({ access: { equipe: ["pm", "pn"] } }), log),
    );
    expect(ok(r[0])).toBe(true);
    expect(r[1]).toBeNull();
    expect(signs(log)).toEqual([`sign:900:${MEMBER}/airbnb/pm/1.jpg`]);
  });
  it("O-PFX-06 porta com erro → null, sem assinar (erro nunca vira permissão)", async () => {
    const log: Log = [];
    const r = await resolvePropertyImages(
      [
        req("pm", canon(MEMBER, "airbnb/pm/1.jpg")),
        req("pm", pub(OWNER_A, "dono.jpg")),
        req("pm", EXTERNAL),
      ],
      "team",
      team(OWNER_A),
      ports(
        w({
          failOwnersRpc: true,
          properties: {
            pm: { ...PM, gallery_images: [...(PM.gallery_images as string[]), EXTERNAL] },
            pn: PN,
          },
        }),
        log,
      ),
    );
    expect(r[0]).toBeNull();
    expect(r[1]).toBeNull();
    expect(r[2]?.kind).toBe("external");
    expect(signs(log)).toEqual([]);
  });
  it("O-PFX-07 porta devolve valor inválido → null", async () => {
    for (const bad of [null, "membro-a", [MEMBER, 7], [""], { 0: MEMBER }]) {
      expect(
        await resolvePropertyImage(
          req("pm", canon(MEMBER, "airbnb/pm/1.jpg")),
          "team",
          team(OWNER_A),
          ports(w({ badOwners: bad })),
        ),
      ).toBeNull();
    }
  });
  it("O-PFX-08 porta consultada com o imóvel do item, uma vez por imóvel, nunca com quem pede", async () => {
    const log: Log = [];
    await resolvePropertyImages(
      [
        req("pm", canon(MEMBER, "airbnb/pm/1.jpg")),
        req("pm", pub(OWNER_A, "dono.jpg")),
        req("pn", canon(MEMBER, "airbnb/pn/1.jpg")),
      ],
      "team",
      team("equipe"),
      ports(w({ access: { equipe: ["pm", "pn"] } }), log),
    );
    expect(log.filter((l) => l.startsWith("owners:"))).toEqual(["owners:pm", "owners:pn"]);
  });
  it("O-PFX-09 sem referência do bucket a porta nem é consultada", async () => {
    const log: Log = [];
    const r = await resolvePropertyImage(
      req("pm", EXTERNAL),
      "team",
      team(OWNER_A),
      ports(w({ properties: { pm: { ...PM, gallery_images: [EXTERNAL] }, pn: PN } }), log),
    );
    expect(r?.kind).toBe("external");
    expect(log.filter((l) => l.startsWith("owners:"))).toEqual([]);
  });
});

describe("O-SIG / O-FAIL — ordem e falha segura", () => {
  it("O-SIG-01 autorização antes da 1ª assinatura", async () => {
    const log: Log = [];
    await resolvePropertyImage(
      req("pa", canon(OWNER_A, "hero.jpg")),
      "team",
      team("m1"),
      ports(world({ access: { m1: ["pa"] } }), log),
    );
    const iAccess = log.findIndex((l) => l.startsWith("access:"));
    const iSign = log.findIndex((l) => l.startsWith("sign:"));
    expect(iAccess).toBeGreaterThanOrEqual(0);
    expect(iSign).toBeGreaterThan(iAccess);
  });
  it("O-SIG-02 não autorizado → porto de assinatura 0 vezes", async () => {
    const log: Log = [];
    await resolvePropertyImages(
      [req("pa", canon(OWNER_A, "hero.jpg")), req("pb", canon(OWNER_B, "hero.jpg"))],
      "team",
      team("ninguem"),
      ports(world(), log),
    );
    expect(signs(log)).toEqual([]);
  });
  it("O-FAIL-01 storage fora do ar → null, nunca URL crua nem referência", async () => {
    for (const ref of [
      canon(OWNER_A, "hero.jpg"),
      pub(OWNER_A, "g1.jpg"),
      sign(OWNER_A, "g2.jpg"),
    ]) {
      expect(
        await resolvePropertyImage(
          req("pa", ref),
          "team",
          team(OWNER_A),
          ports(world({ failSign: true })),
        ),
      ).toBeNull();
    }
  });
  it("O-FAIL-02 resposta sem signedUrl → null naquele item", async () => {
    expect(
      await resolvePropertyImage(
        req("pa", canon(OWNER_A, "hero.jpg")),
        "team",
        team(OWNER_A),
        ports(world({ signMissing: new Set([`${OWNER_A}/hero.jpg`]) })),
      ),
    ).toBeNull();
  });
});

describe("O-TTL — validade e cache", () => {
  it("O-TTL-01..03 TTL por audiência", async () => {
    const log: Log = [];
    const w = world({ admins: new Set(["adm"]) });
    await resolvePropertyImage(
      req("pa", canon(OWNER_A, "hero.jpg")),
      "team",
      team(OWNER_A),
      ports(w, log),
    );
    await resolvePropertyImage(
      req("pa", canon(OWNER_A, "hero.jpg")),
      "admin_panel",
      team("adm"),
      ports(w, log),
    );
    await resolvePropertyImage(
      req("pa", canon(OWNER_A, "hero.jpg")),
      "public_guide",
      callerFromGuestGuide("casa-a")!,
      ports(w, log),
    );
    expect(signs(log).map((l) => l.split(":")[1])).toEqual(["900", "900", "3600"]);
  });
  it("O-TTL-04 expiresAt exato pelo relógio injetado; staleTime ≤ expiresAt − 60 s", async () => {
    const r = await resolvePropertyImage(
      req("pa", canon(OWNER_A, "hero.jpg")),
      "team",
      team(OWNER_A),
      ports(world()),
    );
    expect(r?.expiresAt).toBe(new Date(NOW + 900_000).toISOString());
    const t = imageCacheTiming(r, NOW);
    expect(t.staleTime).toBe(900_000 - 60_000);
    expect(t.gcTime).toBeLessThanOrEqual(Date.parse(r!.expiresAt!) - NOW - 60_000);
  });
  it("O-TTL-05 URL perto de expirar ou expirada nunca fica em cache como válida", () => {
    const expired = {
      url: "x",
      expiresAt: new Date(NOW - 1).toISOString(),
      kind: "signed" as const,
    };
    expect(imageCacheTiming(expired, NOW)).toEqual({ staleTime: 0, gcTime: 0 });
    const almost = {
      url: "x",
      expiresAt: new Date(NOW + 30_000).toISOString(),
      kind: "signed" as const,
    };
    expect(imageCacheTiming(almost, NOW)).toEqual({ staleTime: 0, gcTime: 0 });
    expect(imageCacheTiming(null, NOW)).toEqual({ staleTime: 0, gcTime: 0 });
  });
});
