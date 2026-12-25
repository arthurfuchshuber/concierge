/** M7.2 · 7.2.6 etapa 1, oráculo: preço só do que a operação já pagou, só para quem vê o financeiro. */
import { describe, expect, it } from "vitest";
import { paidRange, PAID_LIST_MAX, PAID_READ_LIMIT, type PaidRow } from "../paid-costs";
import { buildReadOnlyAssistantTools } from "../tools-readonly.server";
import type { AssistantToolContext } from "../tools.server";

type Row = Record<string, unknown>;
const PROPS = [
  { id: "p1", name: "Studio 1", owner_id: "conta-a" },
  { id: "p2", name: "Studio 2", owner_id: "conta-a" },
  { id: "p9", name: "Casa de fora", owner_id: "conta-b" },
];
const paid = (id: string, cents: number | null, over: Row = {}) => ({
  id,
  title: `Item ${id}`,
  description: null,
  resolution_note: null,
  category: "inspection",
  property_id: "p1",
  completed_at: "2026-12-10T02:00:00Z",
  amount_spent_cents: cents,
  status: "done",
  ...over,
});

function run(
  o: {
    tasks?: Row[];
    grants?: Record<string, boolean | "erro">;
    ids?: string[];
    userId?: string;
    fail?: string;
  } = {},
) {
  const reads: string[] = [];
  const from = (table: string) => {
    reads.push(table);
    let rows: Row[] = [...(table === "properties" ? PROPS : (o.tasks ?? []))];
    let max = Infinity;
    const c: Record<string, unknown> = {};
    c.select = () => c;
    c.order = () => c;
    c.eq = (k: string, v: unknown) => ((rows = rows.filter((r) => r[k] === v)), c);
    c.gt = (k: string, v: number) => ((rows = rows.filter((r) => Number(r[k] ?? 0) > v)), c);
    c.in = (k: string, v: unknown[]) => ((rows = rows.filter((r) => v.includes(r[k]))), c);
    c.limit = (n: number) => ((max = n), c);
    c.then = (ok: (v: unknown) => unknown) =>
      Promise.resolve(
        o.fail === table
          ? { data: null, error: { code: "57014" } }
          : { data: rows.slice(0, max), error: null },
      ).then(ok);
    return c;
  };
  const rpc = async (_f: string, a: Record<string, string>) => {
    expect(a._permission).toBe("financial_view");
    const g = (o.grants ?? { "conta-a": true })[a._owner_id!];
    return g === "erro"
      ? { data: null, error: { code: "57014" } }
      : { data: g ?? false, error: null };
  };
  const ctx = {
    supabase: { from, rpc },
    userId: o.userId ?? "u1",
    propertyIds: o.ids ?? ["p1", "p2"],
    prepared: { current: null },
  } as unknown as AssistantToolContext;
  const tool = buildReadOnlyAssistantTools(ctx).find((t) => t.name === "consultar_valores_pagos")!;
  const call = (args: Row = {}) =>
    tool.execute({ imovel_ids: null, faixa_de: null, a_partir_de: null, ...args }) as Promise<Row>;
  return { call, reads };
}

describe("quem pode ver", () => {
  it("titular e quem tem financial_view recebem os valores", async () => {
    const tasks = [paid("t1", 2300)];
    for (const o of [{ tasks, userId: "conta-a", grants: {} }, { tasks }])
      expect((await run(o).call()).itens).toMatchObject([
        { id: "t1", valorPago: 23, imovel: "Studio 1" },
      ]);
  });
  it("P12 sem a permissão: recusa, sem ler as pendências", async () => {
    const r = run({ tasks: [paid("t1", 2300)], grants: { "conta-a": false } });
    expect(await r.call()).toMatchObject({ codigo: "sem_permissao" });
    expect(r.reads).not.toContain("tasks");
  });
  it("permissão que não deu para ler: não mostra valor e não diz que é falta de permissão", async () => {
    const r = run({ tasks: [paid("t1", 2300)], grants: { "conta-a": "erro" } });
    expect(await r.call()).toMatchObject({ codigo: "falha_leitura" });
    expect(r.reads).not.toContain("tasks");
  });
  it("P11 duas contas: só a liberada aparece, e a lacuna é dita", async () => {
    const out = await run({
      ids: ["p1", "p9"],
      tasks: [paid("t1", 2300), paid("t9", 9900, { property_id: "p9" })],
      grants: { "conta-a": true, "conta-b": false },
    }).call();
    expect((out.itens as Row[]).map((i) => i.id)).toEqual(["t1"]);
    expect((out.lacunas as string[]).join()).toContain("sem acesso financeiro confirmado");
  });
  it("imóvel fora do alcance pedido pelo modelo é recusado sem consultar", async () => {
    const r = run({ tasks: [paid("t9", 9900, { property_id: "p9" })] });
    expect(await r.call({ imovel_ids: ["p9"] })).toHaveProperty("erro");
    expect(r.reads).toEqual([]);
  });
});

describe("o que é listado", () => {
  it("só concluída com valor; dia de Brasília; aviso de que é total já pago", async () => {
    const out = await run({
      tasks: [
        paid("t1", 2300),
        paid("t2", 0),
        paid("t3", null),
        paid("t4", 5000, { status: "pending" }),
      ],
    }).call();
    expect((out.itens as Row[]).map((i) => i.id)).toEqual(["t1"]);
    expect((out.itens as Row[])[0]!.pagoEm).toBe("2026-12-09");
    expect(out.aviso).toContain("não é preço atual nem valor a cobrar");
  });
  it("lista longa continua por proximoInicio, sem perder nem repetir", async () => {
    const r = run({
      tasks: Array.from({ length: PAID_LIST_MAX + 5 }, (_, i) => paid(`t${i}`, 1000 + i)),
    });
    const a = await r.call();
    const b = await r.call({ a_partir_de: a.proximoInicio });
    const ids = [...(a.itens as Row[]), ...(b.itens as Row[])].map((i) => i.id);
    expect(new Set(ids).size).toBe(PAID_LIST_MAX + 5);
    expect(b.proximoInicio).toBeUndefined();
  });
  it("leitura cortada no limite não apresenta total", async () => {
    const out = await run({
      tasks: Array.from({ length: PAID_READ_LIMIT + 1 }, (_, i) => paid(`t${i}`, 1000)),
    }).call();
    expect(out.total).toBeNull();
    expect(out.lacunas).toHaveLength(1);
  });
  it("P10 falha de leitura nunca vira lista vazia", async () => {
    expect(await run({ fail: "tasks" }).call()).toMatchObject({ codigo: "falha_leitura" });
    expect(await run({ fail: "properties" }).call()).toMatchObject({ codigo: "falha_leitura" });
  });
});

describe("faixa", () => {
  const rows = [
    paid("a", 1000),
    paid("b", 1550),
    paid("c", 2000),
    paid("d", 9000),
  ] as unknown as PaidRow[];
  it("P06 com 3 valores próximos, a faixa é o menor e o maior de verdade", () => {
    expect(paidRange(rows, ["a", "b", "c"])).toMatchObject({
      quantidade: 3,
      valores: [10, 15.5, 20],
      faixa: { menor: 10, maior: 20 },
    });
  });
  it("P05 com 2, mostra os valores sem faixa", () => {
    expect(paidRange(rows, ["a", "b"])).toMatchObject({ valores: [10, 15.5], faixa: null });
  });
  it("o mesmo registro repetido conta uma vez", () => {
    expect(paidRange(rows, ["a", "a", "b"])).toMatchObject({ quantidade: 2, faixa: null });
  });
  it("valores muito diferentes: diz, sem faixa", () => {
    const r = paidRange(rows, ["a", "b", "d"]);
    expect(r.faixa).toBeNull();
    expect(r.motivo).toContain("muito diferentes");
  });
  it("id que não está na leitura é dito, nunca inventado", async () => {
    const out = await run({ tasks: [paid("a", 1000)] }).call({ faixa_de: ["a", "x"] });
    expect(out).toMatchObject({ quantidade: 1, naoEncontrados: 1, faixa: null });
  });
});
