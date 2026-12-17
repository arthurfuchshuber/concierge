import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadAllowedImageOwners, type ImagePortsClient } from "@/lib/images/property-image-ports.server";
import { psql, startDb, stopDb } from "./harness";

/**
 * H5.2 Onda 1 / PR 1A — a porta `allowedImageOwners` contra um Postgres REAL e efêmero (dados sintéticos).
 * O filtro (dono, status) é executado pelo banco: o cliente abaixo só traduz `.eq()` em `WHERE` e devolve JSON,
 * como o PostgREST faria. Nenhuma consulta toca produção.
 */

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const OWNER_A = U(1);
const OWNER_B = U(2);
const ACTIVE_A = U(11);
const PENDING_A = U(12);
const REVOKED_A = U(13);
const ACTIVE_B = U(21);
const PROP_A = U(101);
const PROP_B = U(102);
const PROP_NONE = U(999);

const SEED = `
INSERT INTO public.properties (id, owner_id) VALUES ('${PROP_A}','${OWNER_A}'), ('${PROP_B}','${OWNER_B}');
INSERT INTO public.account_members (owner_id, member_user_id, status) VALUES
  ('${OWNER_A}','${OWNER_A}','active'),
  ('${OWNER_A}','${ACTIVE_A}','active'),
  ('${OWNER_A}','${PENDING_A}','pending'),
  ('${OWNER_A}','${REVOKED_A}','revoked'),
  ('${OWNER_A}',NULL,'active'),
  ('${OWNER_B}','${ACTIVE_B}','active'),
  ('${OWNER_B}','${ACTIVE_A}','pending');
`;

const IDENT = /^[a-z_]+$/;
function lit(v: string) {
  return `'${v.replace(/'/g, "''")}'`;
}

function dbClient(opts: { breakTable?: string } = {}): ImagePortsClient {
  const query = (table: string, cols: string, filters: Array<[string, string]>) => {
    const t = opts.breakTable === table ? `${table}_inexistente` : table;
    if (![t, cols, ...filters.map((f) => f[0])].every((x) => IDENT.test(x))) throw new Error("identificador inválido");
    const where = filters.length ? ` WHERE ${filters.map(([c, v]) => `${c} = ${lit(v)}`).join(" AND ")}` : "";
    try {
      const out = psql(`SELECT coalesce(json_agg(q), '[]'::json) FROM (SELECT ${cols} FROM public.${t}${where}) q;`);
      return { data: JSON.parse(out.trim()) as Array<Record<string, unknown>>, error: null };
    } catch (e) {
      return { data: null, error: { message: String(e) } };
    }
  };
  return {
    from(table) {
      return {
        select(cols) {
          const filters: Array<[string, string]> = [];
          const chain: any = {
            eq(c: string, v: string) {
              filters.push([c, v]);
              return chain;
            },
            async maybeSingle() {
              const r = query(table, cols, filters);
              return r.error ? r : { data: r.data![0] ?? null, error: null };
            },
            then(res: (v: unknown) => unknown, rej: (e: unknown) => unknown) {
              return Promise.resolve(query(table, cols, filters)).then(res, rej);
            },
          };
          return chain;
        },
      };
    },
    async rpc() {
      throw new Error("fora do escopo deste teste");
    },
    storage: {
      from() {
        throw new Error("fora do escopo deste teste");
      },
    },
  };
}

beforeAll(() => {
  startDb(SEED);
}, 120_000);
afterAll(() => stopDb());

describe("allowedImageOwners no PostgreSQL", () => {
  it("D1 membro active da conta do dono é incluído", async () => {
    expect(await loadAllowedImageOwners(dbClient(), PROP_A)).toContain(ACTIVE_A);
  });
  it("D2 membro pending é excluído", async () => {
    expect(await loadAllowedImageOwners(dbClient(), PROP_A)).not.toContain(PENDING_A);
  });
  it("D3 membro revoked é excluído", async () => {
    expect(await loadAllowedImageOwners(dbClient(), PROP_A)).not.toContain(REVOKED_A);
  });
  it("D4 membro active de OUTRA conta é excluído (e pending nela não o inclui em B)", async () => {
    expect(await loadAllowedImageOwners(dbClient(), PROP_A)).not.toContain(ACTIVE_B);
    expect(await loadAllowedImageOwners(dbClient(), PROP_B)).not.toContain(ACTIVE_A);
  });
  it("D5 o próprio dono cadastrado como membro não duplica e membro sem usuário é ignorado", async () => {
    const out = await loadAllowedImageOwners(dbClient(), PROP_A);
    expect(out.filter((x) => x === OWNER_A).length).toBeLessThanOrEqual(1);
    expect([...out].sort()).toEqual([ACTIVE_A, OWNER_A].sort());
  });
  it("D6 imóvel inexistente → lista vazia", async () => {
    expect(await loadAllowedImageOwners(dbClient(), PROP_NONE)).toEqual([]);
  });
  it("D7 erro de consulta (tabela ausente) é propagado, em cada uma das duas consultas", async () => {
    await expect(loadAllowedImageOwners(dbClient({ breakTable: "properties" }), PROP_A)).rejects.toThrow();
    await expect(loadAllowedImageOwners(dbClient({ breakTable: "account_members" }), PROP_A)).rejects.toThrow();
  });
  it("D8 dois imóveis de donos diferentes em sequência não vazam entre contas", async () => {
    const c = dbClient();
    const a = await loadAllowedImageOwners(c, PROP_A);
    const b = await loadAllowedImageOwners(c, PROP_B);
    const a2 = await loadAllowedImageOwners(c, PROP_A);
    expect(b).toEqual([ACTIVE_B]);
    expect(a2.sort()).toEqual(a.sort());
    expect(a).not.toContain(ACTIVE_B);
  });
});
