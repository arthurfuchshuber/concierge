/**
 * OPS-AUTHORITY-360 (G2/G3), oráculo: as leituras por id do Assistente ficam dentro da conta fixada no turno.
 *
 * O banco falso faz o papel de um RLS "largo" (admin do SaaS, ou pessoa em várias contas): devolve a linha de
 * QUALQUER conta. A fronteira tem de vir de `ctx.propertyIds`, não do RLS.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { propertyInScope } from "../scope";
import { buildAssistantTools, type AssistantToolContext } from "../tools.server";
import { MSG_NO_ACCESS } from "../tools-lookup.server";

type Call = { table: string; op: string; args: unknown[] };

/** Banco falso encadeável que registra cada chamada e devolve as linhas da tabela, sem filtrar por conta. */
function wideDb(tables: Record<string, Array<Record<string, unknown>>>) {
  const calls: Call[] = [];
  const from = (table: string) => {
    let rows = [...(tables[table] ?? [])];
    const chain: Record<string, unknown> = {};
    const rec = (op: string, args: unknown[]) => calls.push({ table, op, args });
    chain.select = (...a: unknown[]) => (rec("select", a), chain);
    chain.eq = (c: string, v: unknown) => (rec("eq", [c, v]), (rows = rows.filter((r) => r[c] === v)), chain);
    chain.in = (c: string, v: unknown[]) => (
      rec("in", [c, v]), (rows = rows.filter((r) => v.includes(r[c]))), chain
    );
    chain.order = (...a: unknown[]) => (rec("order", a), chain);
    chain.limit = (...a: unknown[]) => (rec("limit", a), chain);
    chain.maybeSingle = async () => ({ data: rows[0] ?? null, error: null });
    chain.then = (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) =>
      Promise.resolve({ data: rows, error: null }).then(ok, ko);
    return chain;
  };
  return { db: { from }, calls };
}

// Conta A (a da pessoa) com p-a; conta B (outra empresa) com p-b.
const TABLES = {
  properties: [
    { id: "p-a", owner_id: "conta-a", name: "Casa A", lat: -23.5, lng: -46.6, city: "SP", lock_code: "1111" },
    { id: "p-b", owner_id: "conta-b", name: "Casa B", lat: -22.9, lng: -43.2, city: "RJ", lock_code: "2222" },
  ],
  tasks: [
    { id: "t-a", title: "Trocar lâmpada", status: "pending", property_id: "p-a" },
    { id: "t-b", title: "Pendência da outra conta", status: "pending", property_id: "p-b" },
    { id: "t-sem", title: "Pendência sem imóvel", status: "pending", property_id: null },
  ],
  fiscal_documents: [
    { ref: "NF-A", owner_id: "conta-a", status: "authorized", created_at: "2026-12-01" },
    { ref: "NF-B", owner_id: "conta-b", status: "authorized", created_at: "2026-12-02" },
  ],
};

function setup(propertyIds = ["p-a"]) {
  const { db, calls } = wideDb(TABLES);
  const ctx = {
    supabase: db,
    userId: "u1",
    propertyIds,
    prepared: { current: null },
  } as unknown as AssistantToolContext;
  const tools = buildAssistantTools(ctx);
  const run = (name: string, args: Record<string, unknown>) => {
    const t = tools.find((x) => x.name === name);
    if (!t) throw new Error(`ferramenta ausente: ${name}`);
    return t.execute(args) as Promise<Record<string, unknown>>;
  };
  return { run, calls, ctx };
}

describe("propertyInScope", () => {
  it("só aceita id textual presente no escopo do turno", () => {
    const ctx = { propertyIds: ["p-a"] };
    expect(propertyInScope(ctx, "p-a")).toBe(true);
    for (const v of ["p-b", "", null, undefined, 1, ["p-a"]]) expect(propertyInScope(ctx, v)).toBe(false);
  });
});

describe("consultar_credenciais_imovel", () => {
  it("devolve o imóvel da conta fixada", async () => {
    const { run } = setup();
    expect(await run("consultar_credenciais_imovel", { imovel_id: "p-a" })).toMatchObject({ ok: true });
  });
  it("recusa imóvel de outra conta mesmo com o RLS deixando ler, sem consultar o banco", async () => {
    const { run, calls } = setup();
    expect(await run("consultar_credenciais_imovel", { imovel_id: "p-b" })).toEqual({ ok: false, erro: MSG_NO_ACCESS });
    expect(calls).toEqual([]);
  });
  it("outra conta e inexistente dão a mesma resposta", async () => {
    const { run } = setup();
    expect(await run("consultar_credenciais_imovel", { imovel_id: "nao-existe" })).toEqual(
      await run("consultar_credenciais_imovel", { imovel_id: "p-b" }),
    );
  });
});

describe("buscar_locais_rotas", () => {
  it("recusa imóvel de outra conta antes de ler o banco ou chamar o Maps", async () => {
    const { run, calls } = setup();
    expect(await run("buscar_locais_rotas", { imovel_id: "p-b", tipo: "locais", consulta: "farmácia" })).toEqual({
      ok: false,
      erro: MSG_NO_ACCESS,
    });
    expect(calls).toEqual([]);
  });
});

describe.each(["preparar_concluir_pendencia", "preparar_arquivar_pendencia"])("%s", (name) => {
  const args = (taskId: string) => ({ taskId, comoFoiResolvido: null, acao: "arquivar" });
  it("prepara a pendência de um imóvel da conta fixada", async () => {
    const { run, ctx } = setup();
    const out = await run(name, args("t-a"));
    expect(out.erro).toBeUndefined();
    expect(ctx.prepared.current).not.toBeNull();
  });
  it("recusa pendência de imóvel de outra conta, sem montar cartão", async () => {
    const { run, ctx } = setup();
    expect(await run(name, args("t-b"))).toEqual({ erro: "Pendência não encontrada ou sem acesso." });
    expect(ctx.prepared.current).toBeNull();
  });
  it("recusa pendência sem imóvel (a lista de pendências também não a mostra)", async () => {
    const { run } = setup();
    expect(await run(name, args("t-sem"))).toEqual({ erro: "Pendência não encontrada ou sem acesso." });
  });
});

describe("consultar_fiscal_nfe", () => {
  it("lista só as notas da conta dona dos imóveis do escopo", async () => {
    const { run, calls } = setup();
    const out = await run("consultar_fiscal_nfe", { limite: null });
    expect((out.notas as Array<{ ref: string }>).map((n) => n.ref)).toEqual(["NF-A"]);
    expect(calls).toContainEqual({ table: "fiscal_documents", op: "in", args: ["owner_id", ["conta-a"]] });
  });
  it("sem imóvel no escopo não consulta notas e orienta sobre acesso", async () => {
    const { run, calls } = setup([]);
    const out = await run("consultar_fiscal_nfe", { limite: null });
    expect(out).toMatchObject({ total: 0, notas: [] });
    expect(out.orientacao).toBeTruthy();
    expect(calls.filter((c) => c.table === "fiscal_documents")).toEqual([]);
  });
});

describe("guarda estática: leitura por id passa pelo escopo", () => {
  // Toda ferramenta que lê `properties` ou `tasks` por `.eq("id", …)` tem de conferir o escopo no mesmo corpo.
  const files = ["tools.server.ts", "tools-readonly.server.ts", "tools-lookup.server.ts", "tools-write.server.ts"];
  for (const f of files) {
    it(f, () => {
      const src = readFileSync(join(__dirname, "..", f), "utf8");
      const bodies = src.split(/\n\s*name: "/).slice(1);
      const faltando: string[] = [];
      for (const b of bodies) {
        const name = b.slice(0, b.indexOf('"'));
        const leituraPorId =
          /from\("(properties|tasks)"\)[\s\S]{0,200}?\.eq\("id"/.test(b) || /propertyRow\(/.test(b);
        const confere = /propertyInScope\(|visible\.has\(|ctx\.propertyIds\.includes\(/.test(b);
        if (leituraPorId && !confere) faltando.push(name);
      }
      expect(faltando).toEqual([]);
    });
  }
});

describe("consultar_fiscal_nfe sem leitura na sessão (G4)", () => {
  it("permissão negada vira sem_permissao, nunca 'nenhuma nota' nem falha passageira", async () => {
    const { db } = wideDb(TABLES);
    const negado = {
      from: (table: string) => {
        if (table !== "fiscal_documents") return db.from(table);
        const chain: Record<string, unknown> = {};
        for (const op of ["select", "in", "order", "limit"]) chain[op] = () => chain;
        chain.then = (ok: (v: unknown) => unknown) =>
          Promise.resolve({ data: null, error: { code: "42501", message: "permission denied" } }).then(ok);
        return chain;
      },
    };
    const ctx = { supabase: negado, userId: "u1", propertyIds: ["p-a"], prepared: { current: null } };
    const t = buildAssistantTools(ctx as unknown as AssistantToolContext).find((x) => x.name === "consultar_fiscal_nfe")!;
    const out = (await t.execute({ limite: null })) as Record<string, unknown>;
    expect(JSON.stringify(out)).toContain("sem_permissao");
    expect(out.notas).toBeUndefined();
  });
});
