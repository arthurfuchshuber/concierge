import { describe, expect, it } from "vitest";
import type { AssistantToolContext } from "../tools.server";
import { buildReadOnlyAssistantTools } from "../tools-readonly.server";
import {
  buildDamageOccurrences,
  DAMAGE_READ_LIMIT,
  rankDamageByProperty,
  type DamageLinks,
  type DamageRecordRow,
} from "../damage-portfolio";
import { TRUNCATION_NOTE } from "../tool-errors";

// M7.1 Operational F2 (15/12/2026, M3.10): danos no portfólio inteiro, por conjunto, sem total quando cortado.

type Row = Record<string, unknown>;
type Fail = { code?: string; message: string };

function fakeDb(
  tables: Record<string, Row[]>,
  fail: Record<string, Fail> = {},
  log: string[] = [],
) {
  return {
    from(t: string) {
      log.push(t);
      let rows = [...(tables[t] ?? [])];
      const q: Record<string, unknown> = {
        select: () => q,
        order: () => q,
        in: (c: string, v: unknown[]) => ((rows = rows.filter((r) => v.includes(r[c]))), q),
        eq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] === v)), q),
        gte: (c: string, v: string) => ((rows = rows.filter((r) => String(r[c]) >= v)), q),
        lt: (c: string, v: string) => ((rows = rows.filter((r) => String(r[c]) < v)), q),
        limit: (n: number) => ((rows = rows.slice(0, n)), q),
        then: (res: (v: unknown) => unknown) =>
          res(fail[t] ? { data: null, error: fail[t] } : { data: rows, error: null }),
      };
      return q;
    },
  };
}
const ctx = (tables: Record<string, Row[]>, fail: Record<string, Fail> = {}, log: string[] = []) =>
  ({
    supabase: fakeDb(tables, fail, log),
    userId: "u1",
    propertyIds: ["p1", "p2"],
  }) as unknown as AssistantToolContext;
const run = (c: AssistantToolContext, args: Record<string, unknown>) =>
  buildReadOnlyAssistantTools(c)
    .find((t) => t.name === "consultar_danos_portfolio")!
    .execute(args) as Promise<Record<string, any>>;

const rec = (id: string, over: Partial<DamageRecordRow> & Row = {}): Row => ({
  id,
  property_id: "p1",
  reservation_id: "r1",
  task_id: null,
  situation_id: null,
  group_id: null,
  kind: "text",
  body: null,
  created_at: "2026-12-05T10:00:00Z",
  is_resolution: false,
  category: "damage",
  ...over,
});
const PROPS = [
  { id: "p1", name: "Studio 101" },
  { id: "p2", name: "Casa Verde" },
  { id: "p3", name: "Alheio" },
];
const links = (tasks: Array<[string, string]> = []): DamageLinks => ({
  tasks: new Map(tasks.map(([id, status]) => [id, { id, status }])),
  reservations: new Map(),
  checkouts: new Map(),
});
const ARGS = { de: "2026-12-01", ate: "2026-12-31", imovel_ids: null, somente_em_aberto: null };

describe("agrupamento puro", () => {
  it("fotos e texto da mesma situação viram UMA ocorrência", () => {
    const occ = buildDamageOccurrences(
      [
        rec("a", { situation_id: "s1", kind: "photo" }),
        rec("b", { situation_id: "s1", kind: "text", body: "Sofá rasgado", task_id: "t1" }),
        rec("c", { situation_id: "s1", kind: "video" }),
      ] as DamageRecordRow[],
      new Map([["p1", "Studio 101"]]),
      links([["t1", "pending"]]),
    );
    expect(occ).toEqual([
      expect.objectContaining({
        descricao: "Sofá rasgado",
        midias: 2,
        pendencia: "aberta",
        resolvida: false,
      }),
    ]);
  });

  it("pendência concluída ou registro de resolução ⇒ resolvida; pendência ilegível ⇒ não confirmada", () => {
    const rows = [
      rec("a", { task_id: "t1" }),
      rec("b", { group_id: "g", is_resolution: true }),
      rec("c", { task_id: "t9" }),
    ] as DamageRecordRow[];
    const occ = buildDamageOccurrences(rows, new Map(), links([["t1", "done"]]));
    expect(occ.map((o) => [o.pendencia, o.resolvida])).toEqual([
      ["concluida", true],
      ["sem_pendencia", true],
      ["nao_confirmada", false],
    ]);
    expect(
      buildDamageOccurrences([rows[0]!], new Map(), {
        tasks: null,
        reservations: null,
        checkouts: null,
      })[0]!.pendencia,
    ).toBe("nao_confirmada");
  });

  it("ranking por imóvel ordena por quantidade e conta as em aberto", () => {
    const occ = buildDamageOccurrences(
      [
        rec("a"),
        rec("b", { property_id: "p2" }),
        rec("c", { property_id: "p2" }),
      ] as DamageRecordRow[],
      new Map([
        ["p1", "Studio 101"],
        ["p2", "Casa Verde"],
      ]),
      links(),
    );
    expect(rankDamageByProperty(occ)).toEqual([
      { imovel: "Casa Verde", propertyId: "p2", ocorrencias: 2, emAberto: 2 },
      { imovel: "Studio 101", propertyId: "p1", ocorrencias: 1, emAberto: 1 },
    ]);
  });
});

describe("ferramenta consultar_danos_portfolio", () => {
  it("lê por conjunto: uma consulta de registros para todos os imóveis, só os visíveis", async () => {
    const log: string[] = [];
    const r = await run(
      ctx(
        {
          reservation_records: [
            rec("a", { body: "Mancha no colchão" }),
            rec("b", { property_id: "p2", body: "Vidro trincado" }),
            rec("x", { property_id: "p3", body: "de outra conta" }),
            rec("n", { category: "cleaning" }),
            rec("old", { created_at: "2026-11-30T23:59:59Z" }),
          ],
          properties: PROPS,
        },
        {},
        log,
      ),
      ARGS,
    );
    expect(log.filter((t) => t === "reservation_records")).toHaveLength(1);
    expect(r.totalOcorrencias).toBe(2);
    expect(r.ocorrencias.map((o: any) => o.imovel).sort()).toEqual(["Casa Verde", "Studio 101"]);
    expect(JSON.stringify(r)).not.toContain("de outra conta");
  });

  it("imóvel pedido fora do alcance é recusado e apontado", async () => {
    const r = await run(ctx({ reservation_records: [], properties: PROPS }), {
      ...ARGS,
      imovel_ids: ["p3"],
    });
    expect(r.foraDoAlcance).toEqual(["p3"]);
    expect(r.erro).toBeTruthy();
  });

  it("período inválido ou maior que 366 dias é recusado", async () => {
    expect((await run(ctx({}), { ...ARGS, de: "2026-12-31", ate: "2026-12-01" })).erro).toMatch(
      /inválido/,
    );
    expect((await run(ctx({}), { ...ARGS, de: "2025-01-01", ate: "2026-12-31" })).erro).toMatch(
      /366/,
    );
  });

  it("cortado pelo limite ⇒ sem total nem ranking, com aviso", async () => {
    const muitos = Array.from({ length: DAMAGE_READ_LIMIT + 5 }, (_, i) => rec(`r${i}`));
    const r = await run(ctx({ reservation_records: muitos, properties: PROPS }), ARGS);
    expect(r).toMatchObject({ truncado: true, totalOcorrencias: null, rankingImoveis: null });
    expect(r.lacunas).toContain(TRUNCATION_NOTE);
  });

  it("falha nos registros ⇒ erro do contrato, nunca 'nenhum dano'", async () => {
    const r = await run(
      ctx({}, { reservation_records: { code: "42501", message: "raw db text" } }),
      ARGS,
    );
    expect(r.codigo).toBe("sem_permissao");
    expect(JSON.stringify(r)).not.toContain("raw db text");
  });

  it("falha nas pendências ligadas ⇒ lacuna, e a situação fica não confirmada", async () => {
    const r = await run(
      ctx(
        { reservation_records: [rec("a", { task_id: "t1" })], properties: PROPS },
        { tasks: { message: "x" } },
      ),
      ARGS,
    );
    expect(r.ocorrencias[0].pendencia).toBe("nao_confirmada");
    expect(r.lacunas).toContain("não consegui ler as pendências ligadas: situação não confirmada");
  });

  it("somente_em_aberto filtra as resolvidas", async () => {
    const r = await run(
      ctx({
        reservation_records: [rec("a", { task_id: "t1" }), rec("b", { task_id: "t2" })],
        properties: PROPS,
        tasks: [
          { id: "t1", status: "done" },
          { id: "t2", status: "pending" },
        ],
      }),
      { ...ARGS, somente_em_aberto: true },
    );
    expect(r.totalOcorrencias).toBe(1);
    expect(r.ocorrencias[0].pendencia).toBe("aberta");
  });

  it("texto com telefone sai mascarado (redação de PII das consultas)", async () => {
    const r = await run(
      ctx({
        reservation_records: [rec("a", { body: "Hóspede ligou do (45) 99999-1234 sobre o sofá" })],
        properties: PROPS,
      }),
      ARGS,
    );
    expect(JSON.stringify(r)).not.toContain("99999-1234");
  });
});
