import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { psql, startDb, stopDb } from "./harness";
import { callerFromSession, type ImageResolverPorts } from "@/lib/images/property-image-resolver.server";
import { resolvePropertyCovers } from "@/lib/images/property-covers.server";

/**
 * H5.2 Onda 1 / PR 1E (L9) — a lista do leitor das opções de limpeza (lida com a sessão da pessoa, por RLS de
 * properties: titular OU member_can_see_property) está CONTIDA no que user_can_access_property autoriza para a
 * capa. Funções reais do repositório em Postgres efêmero, dados sintéticos; nenhuma consulta toca produção.
 * O nó "Aprovar limpeza completa" (por atribuição) só decide se o botão existe; a lista continua pela RLS.
 */
const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const OWNER = U(1);
const MEMBER_ALL = U(2); // pode ter o nó de aprovar limpeza, todos os imóveis
const MEMBER_SCOPED = U(3); // pode ter o nó, só A1
const INACTIVE = U(4);
const OUTSIDER = U(5);
const OTHER_OWNER = U(9);
const A1 = U(101);
const A2 = U(102);
const B1 = U(201);

const SEED = `
ALTER TABLE public.properties ADD COLUMN hero_image_url text, ADD COLUMN slug text, ADD COLUMN published boolean,
  ADD COLUMN gallery_images jsonb, ADD COLUMN theme_images jsonb;
INSERT INTO auth.users (id) VALUES ('${OWNER}'),('${MEMBER_ALL}'),('${MEMBER_SCOPED}'),('${INACTIVE}'),('${OUTSIDER}'),('${OTHER_OWNER}');
INSERT INTO public.properties (id, owner_id, hero_image_url, gallery_images) VALUES
  ('${A1}','${OWNER}','storage://property-images/${OWNER}/a1.jpg','["storage://property-images/${OWNER}/a1b.jpg","https://a0.muscache.com/a1c.jpg","storage://property-images/${OTHER_OWNER}/intruso.jpg"]'),
  ('${A2}','${OWNER}','storage://property-images/${OWNER}/a2.jpg','["storage://property-images/${OWNER}/a2b.jpg"]'),
  ('${B1}','${OTHER_OWNER}','storage://property-images/${OTHER_OWNER}/b1.jpg','[]');
INSERT INTO public.account_members (owner_id, member_user_id, status, role, all_properties) VALUES
  ('${OWNER}','${MEMBER_ALL}','active','agent',true),
  ('${OWNER}','${MEMBER_SCOPED}','active','agent',false),
  ('${OWNER}','${INACTIVE}','inactive','agent',true);
INSERT INTO public.property_assignments (tenant_id, property_id, user_id, status) VALUES
  ('${OWNER}','${A1}','${MEMBER_SCOPED}','active');
`;
const q = (sql: string) => psql(sql).split("\n").pop()!.trim();
const canCover = (u: string, p: string) => q(`SELECT public.user_can_access_property('${u}','${p}');`) === "t";
/** Regra de leitura de properties (RLS): titular OU member_can_see_property. */
const readerSees = (u: string, p: string) =>
  q(
    `SELECT (owner_id = '${u}') OR public.member_can_see_property('${u}', owner_id, id) FROM public.properties WHERE id = '${p}';`,
  ) === "t";

beforeAll(() => startDb(SEED), 120_000);
afterAll(() => stopDb());

const ALL = [A1, A2, B1];
describe("O-PERF (L9): lista do leitor ⊆ capa autorizada, por perfil", () => {
  for (const [name, u, expectedList] of [
    ["titular", OWNER, [A1, A2]],
    ["membro com o nó, todos os imóveis", MEMBER_ALL, [A1, A2]],
    ["membro com o nó e recorte", MEMBER_SCOPED, [A1]],
    ["inativo", INACTIVE, []],
    ["sem vínculo", OUTSIDER, []],
  ] as Array<[string, string, string[]]>)
    it(`${name}: a lista é a esperada e todo imóvel listado tem capa autorizada; fora da lista é negado`, () => {
      const list = ALL.filter((p) => readerSees(u, p));
      expect(list, "lista").toEqual(expectedList);
      for (const p of list) expect(canCover(u, p), `autorizado ${p}`).toBe(true);
      for (const p of ALL.filter((x) => !list.includes(x)))
        expect(canCover(u, p), `negado ${p}`).toBe(false);
    });
  it("O-PERF-3 recorte: o imóvel fora do recorte não está na lista e o pedido direto da capa é negado", () => {
    expect(readerSees(MEMBER_SCOPED, A2)).toBe(false);
    expect(canCover(MEMBER_SCOPED, A2)).toBe(false);
  });
  it("conta alheia: titular não vê nem tem capa de imóvel de outra conta", () => {
    expect(readerSees(OWNER, B1)).toBe(false);
    expect(canCover(OWNER, B1)).toBe(false);
  });
});

/**
 * Fluxo REAL do repositório (GPT, parecer 1E): `filterVisiblePropertyIds` + `resolveSubjectSnapshot` +
 * `permissionRepository.listPropertyAssignments` de verdade, lendo as tabelas do Postgres efêmero por um adaptador
 * mínimo no lugar do cliente administrativo (só `from/select/eq/in/order/limit/maybeSingle`, traduzidos para SQL).
 * O resultado do recorte é comparado a `user_can_access_property` (a autorização da capa). Não executa o motor de
 * permissões do botão (can/assignment): ele só decide `canCreate`.
 */
import { vi } from "vitest";

type Filter = [string, string, unknown];
function builder(table: string) {
  const f: Filter[] = [];
  let limit: number | null = null;
  const lit = (v: unknown) => `'${String(v).replace(/'/g, "''")}'`;
  const run = () => {
    if (!["account_members", "property_assignments", "user_roles"].includes(table))
      return { data: [], error: null };
    const where = f
      .map(([op, c, v]) =>
        op === "eq" ? `${c} = ${lit(v)}` : `${c} IN (${(v as unknown[]).map(lit).join(",")})`,
      )
      .join(" AND ");
    const sql = `SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb)::text FROM (SELECT * FROM public.${table}${where ? ` WHERE ${where}` : ""}${limit ? ` LIMIT ${limit}` : ""}) t;`;
    return { data: JSON.parse(q(sql)) as unknown[], error: null };
  };
  const b: Record<string, unknown> = {
    select: () => b,
    eq: (c: string, v: unknown) => (f.push(["eq", c, v]), b),
    in: (c: string, v: unknown[]) => (f.push(["in", c, v]), b),
    order: () => b,
    limit: (n: number) => ((limit = n), b),
    maybeSingle: async () => {
      const r = run();
      return { data: (r.data as unknown[])[0] ?? null, error: null };
    },
    then: (res: (v: unknown) => unknown) => res(run()),
  };
  return b;
}
// O cliente administrativo real é criado por createClient: trocamos esse ponto (e só ele) pelo adaptador de SQL,
// assim TODOS os módulos de permissão (resolvedor e repositório) leem o Postgres efêmero.
vi.hoisted(() => {
  process.env.SUPABASE_URL = "http://localhost:0";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "teste-local";
});
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ from: (t: string) => builder(t) }),
}));

describe("O-PERF-REAL (L9): recorte real (filterVisiblePropertyIds + resolveSubjectSnapshot) ⊆ user_can_access_property", () => {
  const cases: Array<[string, string, string[]]> = [
    ["titular, sem recorte", OWNER, [A1, A2]],
    ["membro ativo com todos os imóveis", MEMBER_ALL, [A1, A2]],
    ["membro ativo com recorte e atribuição explícita ao A1 (A2 sem atribuição)", MEMBER_SCOPED, [A1]],
    ["membro inativo", INACTIVE, []],
    ["usuário sem vínculo", OUTSIDER, []],
  ];
  for (const [name, u, expected] of cases)
    it(`${name}: lista real = esperada e cada imóvel listado tem capa autorizada`, async () => {
      const { filterVisiblePropertyIds } = await import("@/lib/permissions/property-scope.server");
      // Entrada = TODOS os imóveis da conta (pior caso, sem RLS): o recorte real é que decide o que sobra.
      const real = await filterVisiblePropertyIds(u, [A1, A2], OWNER);
      expect(real.sort(), "lista real").toEqual([...expected].sort());
      for (const p of real) expect(canCover(u, p), `capa autorizada ${p}`).toBe(true);
      for (const p of [A1, A2].filter((x) => !real.includes(x)))
        expect(canCover(u, p), `capa negada ${p}`).toBe(false);
    });
  it("usuário de outra conta: nada da conta OWNER na lista e capa negada", async () => {
    const { filterVisiblePropertyIds } = await import("@/lib/permissions/property-scope.server");
    const real = await filterVisiblePropertyIds(OTHER_OWNER, [A1, A2], OWNER);
    expect(real).toEqual([]);
    for (const p of [A1, A2]) expect(canCover(OTHER_OWNER, p)).toBe(false);
  });
});

const ORIGIN = "https://x.supabase.co";
const realPorts: ImageResolverPorts = {
  supabaseOrigin: ORIGIN,
  async loadProperty(id) {
    return JSON.parse(
      q(
        `SELECT coalesce(row_to_json(p), 'null'::json) FROM (SELECT id, owner_id, slug, published, hero_image_url, gallery_images, theme_images FROM public.properties WHERE id = '${id}') p;`,
      ),
    );
  },
  async userCanAccessProperty(u, p) {
    return canCover(u, p);
  },
  async hasAdminRole(u) {
    return q(`SELECT public.has_role('${u}', 'admin');`) === "t";
  },
  async allowedImageOwners(id) {
    const o = q(`SELECT owner_id FROM public.properties WHERE id = '${id}';`);
    return o ? [o] : [];
  },
  async createSignedUrls(paths) {
    return paths.map((path) => ({
      path,
      signedUrl: `${ORIGIN}/storage/v1/object/sign/property-images/${path}?token=T`,
    }));
  },
  now: () => Date.now(),
};
const covers = (u: string, ids: string[]) =>
  resolvePropertyCovers(ids, u, realPorts, {}, { requestedOwnerId: null, allowAdminAudit: () => false } as never);

describe("O-PERF-ALT (L9): fotos de reserva seguem a MESMA autorização do imóvel, com funções reais do banco", () => {
  it("titular e membro com todos: principal + reservas do próprio bucket/externas; pasta de OUTRA conta descartada", async () => {
    for (const u of [OWNER, MEMBER_ALL]) {
      const [a1] = await covers(u, [A1]);
      expect(a1!.cover?.kind, u).toBe("signed");
      expect(a1!.alternatives.map((x) => x.kind).sort(), u).toEqual(["external", "signed"]);
      expect(a1!.alternatives.some((x) => x.url.includes("intruso"))).toBe(false);
    }
  });
  it("membro com recorte: A1 inteiro; A2 (fora do recorte) nem principal nem reservas, mesmo pedido direto", async () => {
    const both = await covers(MEMBER_SCOPED, [A1, A2]);
    expect(both[0]!.cover).not.toBeNull();
    expect(both[1]).toEqual({ propertyId: A2, cover: null, alternatives: [] });
    const direct = await covers(MEMBER_SCOPED, [A2]);
    expect(direct[0]).toEqual({ propertyId: A2, cover: null, alternatives: [] });
  });
  it("inativo, sem vínculo e conta alheia: nada (nem reservas)", async () => {
    for (const u of [INACTIVE, OUTSIDER, OTHER_OWNER]) {
      const r = await covers(u, [A1, A2]);
      for (const row of r) expect(row, u).toEqual({ propertyId: row.propertyId, cover: null, alternatives: [] });
    }
  });
});
