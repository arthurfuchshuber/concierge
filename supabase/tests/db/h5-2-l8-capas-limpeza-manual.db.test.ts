import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { psql, startDb, stopDb } from "./harness";

/**
 * H5.2 Onda 1 / PR 1E (L8) — a lista do leitor das opções de limpeza (lida com a sessão da pessoa, por RLS de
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
INSERT INTO auth.users (id) VALUES ('${OWNER}'),('${MEMBER_ALL}'),('${MEMBER_SCOPED}'),('${INACTIVE}'),('${OUTSIDER}'),('${OTHER_OWNER}');
INSERT INTO public.properties (id, owner_id) VALUES ('${A1}','${OWNER}'),('${A2}','${OWNER}'),('${B1}','${OTHER_OWNER}');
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
describe("O-PERF (L8): lista do leitor ⊆ capa autorizada, por perfil", () => {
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
