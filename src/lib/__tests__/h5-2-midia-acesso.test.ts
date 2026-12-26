import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * H5.2 · mídia de acesso (fotos de portão, fechadura e chegada) em getPropertyAccessInfo.
 * Autorização ANTES da assinatura; link assinado de prazo curto só para pastas do dono e dos membros; falha ou pasta de
 * outra conta = nulo (nunca a referência crua); links externos intactos; o que está gravado não muda; a mensagem ao
 * prestador não leva essas mídias.
 */
vi.mock("@tanstack/react-start", () => {
  const make = () => {
    const b: Record<string, unknown> = {};
    b.middleware = () => b;
    b.inputValidator = () => b;
    b.handler = (h: unknown) => h;
    return b;
  };
  return { createServerFn: () => make(), createServerOnlyFn: <T>(fn: T) => fn };
});
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

const OWNER = "11111111-1111-4111-8111-111111111111";
const MEMBER = "22222222-2222-4222-8222-222222222222";
const OTHER = "33333333-3333-4333-8333-333333333333";
const PROP = "44444444-4444-4444-8444-444444444444";

const state = {
  accessible: [PROP] as string[],
  members: [MEMBER] as string[] | "falha",
  storage: "ok" as "ok" | "erro" | "lanca",
  signCalls: [] as { paths: string[]; ttl: number }[],
  selects: 0,
};

vi.mock("@/lib/dashboard.functions", () => ({
  accessiblePropertyIds: async () => state.accessible,
}));
vi.mock("@/lib/images/property-image-ports.server", () => ({
  createImageResolverPorts: () => ({
    allowedImageOwners: async () => {
      if (state.members === "falha") throw new Error("indisponível");
      return state.members;
    },
  }),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: () => ({
      select: () => ({ eq: () => ({ eq: () => ({ limit: async () => ({ data: [] }) }) }) }),
    }),
    storage: {
      from: () => ({
        createSignedUrls: async (paths: string[], ttl: number) => {
          state.signCalls.push({ paths, ttl });
          if (state.storage === "lanca") throw new Error("storage fora");
          if (state.storage === "erro") return { data: null, error: { message: "x" } };
          return {
            data: paths.map((p) => ({
              path: p,
              signedUrl: `https://s.exemplo/storage/v1/object/sign/property-images/${p}?token=T`,
            })),
            error: null,
          };
        },
      }),
    },
  },
}));

let row: Record<string, unknown>;
const supabase = {
  from: () => {
    const b: Record<string, unknown> = {};
    b.select = () => ((state.selects += 1), b);
    b.eq = () => b;
    b.maybeSingle = async () => ({ data: row, error: null });
    return b;
  },
};

const ref = (owner: string, f: string) => `storage://property-images/${owner}/${f}`;
const base = () => ({
  owner_id: OWNER,
  gate_code: "1234",
  gate_media: [],
  lock_media: [],
  checkin_media: [],
  gate_video_url: "https://video.exemplo/portao",
  lock_video_url: null,
  in_condominium: false,
});

async function leitura() {
  process.env.SUPABASE_URL = "https://s.exemplo";
  const { runGetPropertyAccessInfo } = await import("@/lib/property-access.functions");
  return runGetPropertyAccessInfo(
    { propertyId: PROP } as never,
    { supabase, userId: "u" } as never,
  );
}

beforeEach(() => {
  state.accessible = [PROP];
  state.members = [MEMBER];
  state.storage = "ok";
  state.signCalls = [];
  state.selects = 0;
  row = base();
});

describe("H5.2 mídia de acesso", () => {
  it("foto da pasta do dono e de membro ativo: vira link assinado de 15 minutos; o tipo é mantido", async () => {
    row.gate_media = [{ url: ref(OWNER, "portao.jpg"), type: "image" }];
    row.lock_media = [{ url: ref(MEMBER, "porta.jpg"), type: "image" }];
    row.checkin_media = [{ url: ref(OWNER, "chegada.mp4"), type: "video" }];
    const r = await leitura();
    expect(r.gateMedia[0]).toEqual({
      url: expect.stringMatching(/\/sign\/property-images\/.+\?token=T$/),
      type: "image",
    });
    expect(r.lockMedia[0]!.url).toMatch(/\?token=T$/);
    expect(r.checkinMedia[0]).toMatchObject({
      type: "video",
      url: expect.stringMatching(/\?token=T$/),
    });
    expect(state.signCalls).toHaveLength(1);
    expect(state.signCalls[0]!.ttl).toBe(900);
    expect(JSON.stringify(r)).not.toContain("storage://");
  });

  it("URL antiga pública/autenticada do bucket também é assinada (nunca devolvida como está)", async () => {
    row.gate_media = [
      {
        url: `https://s.exemplo/storage/v1/object/public/property-images/${OWNER}/a.jpg`,
        type: "image",
      },
    ];
    const r = await leitura();
    expect(r.gateMedia[0]!.url).toMatch(/\/object\/sign\/.+\?token=T$/);
    expect(r.gateMedia[0]!.url).not.toContain("/object/public/");
  });

  it("pasta de OUTRA conta: nulo, nunca assinada nem crua", async () => {
    row.gate_media = [{ url: ref(OTHER, "alheia.jpg"), type: "image" }];
    const r = await leitura();
    expect(r.gateMedia).toEqual([]);
    expect(state.signCalls.flatMap((c) => c.paths)).not.toContain(`${OTHER}/alheia.jpg`);
    expect(JSON.stringify(r)).not.toContain(OTHER);
  });

  it("falha do Storage (erro ou exceção): referências do bucket viram nulo, nunca a referência crua", async () => {
    for (const modo of ["erro", "lanca"] as const) {
      state.storage = modo;
      row.gate_media = [
        { url: ref(OWNER, "p.jpg"), type: "image" },
        {
          url: `https://s.exemplo/storage/v1/object/public/property-images/${OWNER}/q.jpg`,
          type: "image",
        },
      ];
      const r = await leitura();
      expect(r.gateMedia).toEqual([]);
      expect(JSON.stringify(r)).not.toMatch(/storage:\/\/|\/object\/public\//);
    }
  });

  it("links externos (fora do bucket) seguem como estão; o vídeo cadastrado também", async () => {
    row.gate_media = [{ url: "https://fotos.exemplo/portao.jpg", type: "image" }];
    const r = await leitura();
    expect(r.gateMedia[0]!.url).toBe("https://fotos.exemplo/portao.jpg");
    expect(r.gateVideoUrl).toBe("https://video.exemplo/portao");
    expect(state.signCalls).toHaveLength(0);
  });

  it("lista de membros indisponível: só a pasta do dono é assinada (a do membro vira nulo)", async () => {
    state.members = "falha";
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
    row.gate_media = [{ url: ref(OWNER, "a.jpg"), type: "image" }];
    row.lock_media = [{ url: ref(MEMBER, "b.jpg"), type: "image" }];
    const r = await leitura();
    expect(r.gateMedia[0]!.url).toMatch(/token=T/);
    expect(r.lockMedia).toEqual([]);
    // código fixo de diagnóstico, sem id de imóvel nem de pessoa
    expect(aviso).toHaveBeenCalledWith("[H52_ACCESS_MEDIA_MEMBERS_UNAVAILABLE]");
    expect(JSON.stringify(aviso.mock.calls)).not.toMatch(new RegExp(`${PROP}|${OWNER}|${MEMBER}`));
    aviso.mockRestore();
  });

  it("sem acesso ao imóvel: erro ANTES de ler ou assinar qualquer coisa", async () => {
    state.accessible = [];
    row.gate_media = [{ url: ref(OWNER, "a.jpg"), type: "image" }];
    await expect(leitura()).rejects.toThrow(/Você não tem acesso a este imóvel/);
    expect(state.selects).toBe(0);
    expect(state.signCalls).toHaveLength(0);
  });

  it("códigos, textos e o restante da resposta não mudam", async () => {
    const r = await leitura();
    expect(r.gateCode).toBe("1234");
    expect(r.gateMedia).toEqual([]);
    expect(r.lockMedia).toEqual([]);
    expect(r.checkinMedia).toEqual([]);
  });
});

describe("H5.2 mídia de acesso · o que NÃO muda", () => {
  const src = (f: string) => readFileSync(join(process.cwd(), f), "utf8");

  it("a mensagem ao prestador (buildMessage) não leva mídia nem vídeo", () => {
    const s = src("src/components/dashboard/PropertyAccessButton.tsx");
    const ini = s.indexOf("function buildMessage(");
    const fim = s.indexOf("\n}\n", ini);
    const corpo = s.slice(ini, fim);
    expect(ini).toBeGreaterThan(0);
    expect(corpo).not.toMatch(/Media|VideoUrl|checkinNote|\.url\b/);
  });

  it("a assinatura entra só depois da autorização, no mesmo arquivo, e o prazo é de 15 minutos", () => {
    const s = src("src/lib/property-access.functions.ts");
    expect(s.indexOf("allowed.includes(data.propertyId)")).toBeLessThan(
      s.indexOf("await signAccessMedia("),
    );
    expect(s).toMatch(/ACCESS_MEDIA_TTL_SECONDS = 15 \* 60/);
  });
});
