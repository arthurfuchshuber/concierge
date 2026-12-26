import { describe, expect, it } from "vitest";
import {
  createImageResolverPorts,
  loadAllowedImageOwners,
  type ImagePortsClient,
} from "../property-image-ports.server";

/** Cliente falso: guarda as consultas feitas e responde com tabelas em memória. */
type Row = Record<string, unknown>;
function fakeClient(opts: {
  tables?: Record<string, Row[]>;
  failTable?: string;
  rpc?: (
    fn: string,
    args: Record<string, unknown>,
  ) => { data: unknown; error: { message: string } | null };
  sign?: () => { data: unknown; error: { message: string } | null };
  log?: string[];
}): ImagePortsClient {
  const log = opts.log ?? [];
  return {
    from(table) {
      return {
        select(cols) {
          const filters: Array<[string, string]> = [];
          const run = () => {
            log.push(`${table}:${cols}:${filters.map((f) => f.join("=")).join("&")}`);
            if (opts.failTable === table) return { data: null, error: { message: "db down" } };
            const rows = (opts.tables?.[table] ?? []).filter((r) =>
              filters.every(([c, v]) => r[c] === v),
            );
            return { data: rows, error: null };
          };
          const chain: any = {
            eq(c: string, v: string) {
              filters.push([c, v]);
              return chain;
            },
            in(c: string, vs: readonly string[]) {
              log.push(`in:${c}:${vs.join(",")}`);
              const r = run();
              return Promise.resolve(
                r.error ? r : { data: (r.data as Row[]).filter((x) => vs.includes(String(x[c]))), error: null },
              );
            },
            async maybeSingle() {
              const r = run();
              return r.error ? r : { data: (r.data as Row[])[0] ?? null, error: null };
            },
            then(res: (v: unknown) => unknown, rej: (e: unknown) => unknown) {
              return Promise.resolve(run()).then(res, rej);
            },
          };
          return chain;
        },
      };
    },
    async rpc(fn, args) {
      log.push(`rpc:${fn}:${JSON.stringify(args)}`);
      return (opts.rpc ?? (() => ({ data: true, error: null })))(fn, args) as any;
    },
    storage: {
      from(bucket) {
        return {
          async createSignedUrls(paths, ttl) {
            log.push(`sign:${bucket}:${ttl}:${paths.join("|")}`);
            return (
              opts.sign
                ? opts.sign()
                : { data: paths.map((p) => ({ path: p, signedUrl: `S/${p}` })), error: null }
            ) as any;
          },
        };
      },
    },
  };
}

const T = {
  properties: [
    { id: "p1", owner_id: "oA" },
    { id: "p2", owner_id: "oB" },
    { id: "p3", owner_id: "" },
  ],
  account_members: [
    { owner_id: "oA", member_user_id: "m1", status: "active" },
    { owner_id: "oA", member_user_id: "m2", status: "pending" },
    { owner_id: "oA", member_user_id: "m3", status: "revoked" },
    { owner_id: "oA", member_user_id: "oA", status: "active" },
    { owner_id: "oA", member_user_id: null, status: "active" },
    { owner_id: "oB", member_user_id: "m9", status: "active" },
  ],
};

describe("loadAllowedImageOwners", () => {
  it("devolve só membros ativos da conta do dono do imóvel", async () => {
    const out = await loadAllowedImageOwners(fakeClient({ tables: T }), "p1");
    expect(out.sort()).toEqual(["m1", "oA"]);
  });
  it("não mistura contas em chamadas seguidas", async () => {
    const c = fakeClient({ tables: T });
    expect(await loadAllowedImageOwners(c, "p1")).not.toContain("m9");
    expect(await loadAllowedImageOwners(c, "p2")).toEqual(["m9"]);
    expect(await loadAllowedImageOwners(c, "p1")).not.toContain("m9");
  });
  it("imóvel inexistente → lista vazia e nenhuma consulta de membros", async () => {
    const log: string[] = [];
    expect(await loadAllowedImageOwners(fakeClient({ tables: T, log }), "nope")).toEqual([]);
    expect(log.some((l) => l.startsWith("account_members"))).toBe(false);
  });
  it("lê o dono por conta própria: só o id do imóvel entra na 1ª consulta e o filtro de status é 'active'", async () => {
    const log: string[] = [];
    await loadAllowedImageOwners(fakeClient({ tables: T, log }), "p1");
    expect(log[0]).toBe("properties:owner_id:id=p1");
    expect(log[1]).toBe("account_members:member_user_id:owner_id=oA&status=active");
  });
  it("erro ao ler o imóvel ou os membros lança", async () => {
    await expect(
      loadAllowedImageOwners(fakeClient({ tables: T, failTable: "properties" }), "p1"),
    ).rejects.toThrow();
    await expect(
      loadAllowedImageOwners(fakeClient({ tables: T, failTable: "account_members" }), "p1"),
    ).rejects.toThrow();
  });
  it("dono vazio ou membro inválido lança (nunca lista parcial)", async () => {
    await expect(loadAllowedImageOwners(fakeClient({ tables: T }), "p3")).rejects.toThrow();
    const bad = {
      ...T,
      account_members: [{ owner_id: "oA", member_user_id: 42, status: "active" }],
    };
    await expect(loadAllowedImageOwners(fakeClient({ tables: bad }), "p1")).rejects.toThrow();
  });
  it("lista de membros nula (resposta inválida) lança; lista vazia válida devolve []", async () => {
    const nullMembers: ImagePortsClient = fakeClient({ tables: T });
    const orig = nullMembers.from.bind(nullMembers);
    (nullMembers as any).from = (t: string) =>
      t === "account_members"
        ? { select: () => ({ eq: () => ({ eq: async () => ({ data: null, error: null }) }) }) }
        : orig(t);
    await expect(loadAllowedImageOwners(nullMembers, "p1")).rejects.toThrow();
    const empty = { ...T, account_members: [] };
    expect(await loadAllowedImageOwners(fakeClient({ tables: empty }), "p1")).toEqual([]);
  });
  it("identificador só com espaços (dono ou membro) lança", async () => {
    await expect(
      loadAllowedImageOwners(
        fakeClient({ tables: { ...T, properties: [{ id: "p1", owner_id: "   " }] } }),
        "p1",
      ),
    ).rejects.toThrow();
    const bad = {
      ...T,
      account_members: [{ owner_id: "oA", member_user_id: "  ", status: "active" }],
    };
    await expect(loadAllowedImageOwners(fakeClient({ tables: bad }), "p1")).rejects.toThrow();
  });
  it("não guarda cache entre chamadas", async () => {
    const log: string[] = [];
    const c = fakeClient({ tables: T, log });
    await loadAllowedImageOwners(c, "p1");
    await loadAllowedImageOwners(c, "p1");
    expect(log.filter((l) => l.startsWith("properties")).length).toBe(2);
  });
});

describe("createImageResolverPorts", () => {
  const env = { supabaseOrigin: "https://x.supabase.co", now: () => 5 };
  it("rpc: só `true` conta como sim; erro lança", async () => {
    const ok = createImageResolverPorts(
      fakeClient({ rpc: () => ({ data: true, error: null }) }),
      env,
    );
    expect(await ok.userCanAccessProperty("u", "p")).toBe(true);
    expect(await ok.hasAdminRole("u")).toBe(true);
    const no = createImageResolverPorts(
      fakeClient({ rpc: () => ({ data: "true", error: null }) }),
      env,
    );
    expect(await no.userCanAccessProperty("u", "p")).toBe(false);
    expect(await no.hasAdminRole("u")).toBe(false);
    const err = createImageResolverPorts(
      fakeClient({ rpc: () => ({ data: null, error: { message: "x" } }) }),
      env,
    );
    await expect(err.userCanAccessProperty("u", "p")).rejects.toThrow();
    await expect(err.hasAdminRole("u")).rejects.toThrow();
  });
  it("rpc usa os nomes e argumentos do banco", async () => {
    const log: string[] = [];
    const p = createImageResolverPorts(fakeClient({ log }), env);
    await p.userCanAccessProperty("u1", "p1");
    await p.hasAdminRole("u1");
    expect(log).toEqual([
      'rpc:user_can_access_property:{"_user_id":"u1","_property_id":"p1"}',
      'rpc:has_role:{"_user_id":"u1","_role":"admin"}',
    ]);
  });
  it("loadProperty: lê o imóvel, null se não existe, lança em erro", async () => {
    const t = { properties: [{ id: "p1", owner_id: "oA", slug: "s" }] };
    const p = createImageResolverPorts(fakeClient({ tables: t }), env);
    expect((await p.loadProperty("p1"))?.owner_id).toBe("oA");
    expect(await p.loadProperty("zz")).toBeNull();
    const bad = createImageResolverPorts(fakeClient({ failTable: "properties" }), env);
    await expect(bad.loadProperty("p1")).rejects.toThrow();
  });
  it("loadProperties: uma consulta para o lote; ausente fica fora do mapa; lista vazia não consulta; erro lança", async () => {
    const log: string[] = [];
    const t = { properties: [{ id: "p1", owner_id: "oA" }, { id: "p2", owner_id: "oB" }] };
    const p = createImageResolverPorts(fakeClient({ tables: t, log }), env);
    expect((await p.loadProperties!([])).size).toBe(0);
    expect(log).toEqual([]);
    const m = await p.loadProperties!(["p2", "zz"]);
    expect([...m.keys()]).toEqual(["p2"]);
    expect(log.filter((l) => l.startsWith("in:"))).toEqual(["in:id:p2,zz"]);
    const bad = createImageResolverPorts(fakeClient({ failTable: "properties" }), env);
    await expect(bad.loadProperties!(["p1"])).rejects.toThrow();
  });
  it("createSignedUrls: lista vazia não chama o storage; usa o bucket e o TTL; erro por item vira null", async () => {
    const log: string[] = [];
    const p = createImageResolverPorts(fakeClient({ log }), env);
    expect(await p.createSignedUrls([], 900)).toEqual([]);
    expect(log).toEqual([]);
    expect(await p.createSignedUrls(["a/b.jpg"], 900)).toEqual([
      { path: "a/b.jpg", signedUrl: "S/a/b.jpg" },
    ]);
    expect(log).toEqual(["sign:property-images:900:a/b.jpg"]);
    const one = createImageResolverPorts(
      fakeClient({
        sign: () => ({
          data: [{ path: "a", signedUrl: "u", error: "Object not found" }],
          error: null,
        }),
      }),
      env,
    );
    expect(await one.createSignedUrls(["a"], 60)).toEqual([{ path: "a", signedUrl: null }]);
    const bad = createImageResolverPorts(
      fakeClient({ sign: () => ({ data: null, error: { message: "x" } }) }),
      env,
    );
    await expect(bad.createSignedUrls(["a"], 60)).rejects.toThrow();
  });
  it("createSignedUrls: resposta nula, não lista ou item sem caminho lança; erro de um item não derruba os outros", async () => {
    const mk = (data: unknown) =>
      createImageResolverPorts(fakeClient({ sign: () => ({ data, error: null }) }), env);
    await expect(mk(null).createSignedUrls(["a"], 60)).rejects.toThrow();
    await expect(mk({}).createSignedUrls(["a"], 60)).rejects.toThrow();
    await expect(
      mk([{ path: null, signedUrl: "u" }]).createSignedUrls(["a"], 60),
    ).rejects.toThrow();
    await expect(
      mk([{ path: "  ", signedUrl: "u" }]).createSignedUrls(["a"], 60),
    ).rejects.toThrow();
    await expect(mk([null]).createSignedUrls(["a"], 60)).rejects.toThrow();
    expect(
      await mk([
        { path: "a", signedUrl: null, error: "nf" },
        { path: "b", signedUrl: "ub" },
      ]).createSignedUrls(["a", "b"], 60),
    ).toEqual([
      { path: "a", signedUrl: null },
      { path: "b", signedUrl: "ub" },
    ]);
  });
  it("origem e relógio são os informados", () => {
    const p = createImageResolverPorts(fakeClient({}), env);
    expect(p.supabaseOrigin).toBe("https://x.supabase.co");
    expect(p.now()).toBe(5);
  });
});
