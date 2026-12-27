// M7.5.61 (etapa 3): o texto livre que a IA do painel lê passa pela conferência com o cadastro. Valores fictícios.
import { describe, expect, it, vi } from "vitest";
import { PLAN_KEY } from "@/lib/billing/plan";
import { cleanTextFields, fetchTextCleaner } from "@/lib/guest-ai/data/credentials.server";
import { BLOCK_MARKER, SECRET_MARKER as X } from "@/lib/guest-ai/secret-scrub";
import { recallConversation } from "../conversation-memory";
import { buildAssistantTools, type AssistantToolContext } from "../tools.server";

vi.mock("@/lib/permissions/permission.resolve.server", () => ({
  resolveSubjectSnapshot: async () => ({ subject: { plan: PLAN_KEY } }),
}));

type Row = Record<string, any>;
const TYPED = "Aperte 4821 e gire.";
const CLEAN = `Aperte ${X} e gire.`;
const PLAIN = "A capa do sofá está no armário do corredor.";
const HOUSE = { owner_id: "o1", city: "Foz do Iguaçu", archived_at: null };
const PROPS: Row[] = [
  { ...HOUSE, id: "p1", name: "Studio 101", address: "Rua das Flores, 60", lock_code: "4821" },
  { ...HOUSE, id: "p2", name: "Casa Azul", address: "Rua do Lago, 9", gate_code: "7391" },
  { ...HOUSE, id: "px", name: "Fora do alcance", address: "Rua do Sol, 1", lock_code: "5566" },
];

/** Banco falso com filtros de verdade. `fail` = leitura do cadastro que não respondeu (as outras seguem). */
function fakeDb(tables: Record<string, Row[]>, fail = false) {
  const credentialReads: unknown[] = [];
  const all: Record<string, Row[]> = { properties: PROPS, ...tables };
  const from = (t: string) => {
    let rows = [...(all[t] ?? [])];
    let max = Infinity;
    let secret = false;
    let cols: string[] = [];
    const pick = (r: Row) =>
      cols.length ? Object.fromEntries(cols.map((c) => [c, r[c] ?? null])) : r;
    const keep = (f: (r: Row) => boolean) => ((rows = rows.filter(f)), q);
    const result = () =>
      secret && fail
        ? { data: null, error: { message: "x" } }
        : { data: rows.slice(0, max).map(pick), count: rows.length, error: null };
    const q: Record<string, any> = {
      select: (c: string) => {
        secret = t === "properties" && c.includes("lock_code");
        cols = /[(:*]/.test(c) ? [] : c.split(",").map((x) => x.trim());
        return q;
      },
      in: (c: string, v: unknown[]) => {
        if (secret) credentialReads.push(v);
        return keep((r) => v.includes(r[c]));
      },
      eq: (c: string, v: unknown) => keep((r) => r[c] === v),
      is: (c: string, v: unknown) => keep((r) => (r[c] ?? null) === v),
      gt: (c: string, v: number) => keep((r) => Number(r[c]) > v),
      limit: (n: number) => ((max = n), q),
      maybeSingle: async () => {
        const r = result();
        return { ...r, data: r.data?.[0] ?? null };
      },
      then: (ok: (v: unknown) => unknown) => ok(result()),
    };
    for (const op of ["order", "gte", "lte", "lt", "not", "like", "or", "ilike"]) q[op] = () => q;
    return q;
  };
  return { db: { from, rpc: async () => ({ data: true, error: null }) }, credentialReads };
}

async function call(name: string, args: Row, tables: Record<string, Row[]>, fail = false) {
  const { db, credentialReads } = fakeDb(tables, fail);
  const ctx = {
    supabase: db,
    userId: "u1",
    propertyIds: ["p1", "p2"],
    prepared: { current: null },
  } as unknown as AssistantToolContext;
  const out = (await buildAssistantTools(ctx)
    .find((t) => t.name === name)!
    .execute(args)) as Row;
  return { out, text: JSON.stringify(out), credentialReads, prepared: ctx.prepared };
}

const task = (over: Row = {}): Row => ({
  id: "t1",
  property_id: "p1",
  reservation_id: "r1",
  title: TYPED,
  description: TYPED,
  resolution_note: TYPED,
  category: "inspection",
  priority: "medium",
  status: "done",
  due_date: null,
  created_at: "2026-12-01T00:00:00Z",
  completed_at: "2026-12-10T02:00:00Z",
  amount_spent_cents: 2300,
  ...over,
});
const record = (over: Row = {}): Row => ({
  id: "a",
  property_id: "p1",
  reservation_id: "r1",
  task_id: "t1",
  kind: "text",
  body: TYPED,
  created_at: "2026-12-05T10:00:00Z",
  is_resolution: false,
  category: "damage",
  ...over,
});
const stay = {
  id: "r1",
  property_id: "p1",
  checkin_date: "2026-12-01",
  checkout_date: "2026-12-05",
  guest_hint: "Hóspede Um",
};
const waiting = (over: Row = {}): Row => ({
  id: "c1",
  property_id: "p1",
  guest_name: "Ana",
  handoff_reason: TYPED,
  status: "needs_human",
  last_message_at: "2026-12-05T10:00:00Z",
  ...over,
});

const PENDING = { propertyId: null, situacao: "todas", busca: null, a_partir_de: null };
const DAMAGE = {
  de: null,
  ate: null,
  imovel_ids: null,
  somente_em_aberto: null,
  a_partir_de: null,
};
const PAID = { imovel_ids: null, faixa_de: null, a_partir_de: null };
const DISPUTE = { reservationId: "r1", motivo: "sofá", valorReivindicado: null };
const WAITING = { imovel_ids: null, a_partir_de: null };
const CASES: Array<[string, Row, (t: string) => Record<string, Row[]>]> = [
  ["listar_pendencias", PENDING, (t) => ({ tasks: [task({ title: t })] })],
  [
    "consultar_danos_portfolio",
    DAMAGE,
    (t) => ({
      reservation_records: [record({ body: t })],
      tasks: [task({ title: t, description: t, resolution_note: t })],
      property_reservations: [stay],
    }),
  ],
  [
    "consultar_valores_pagos",
    PAID,
    (t) => ({ tasks: [task({ title: t, description: t, resolution_note: t })] }),
  ],
  [
    "consultar_valores_pagos",
    { ...PAID, faixa_de: ["t1"] },
    (t) => ({ tasks: [task({ title: t, description: t, resolution_note: t })] }),
  ],
  [
    "compilar_dossie_disputa",
    DISPUTE,
    (t) => ({
      property_reservations: [stay],
      reservation_records: [record({ body: t }), record({ id: "b", kind: "note", body: t })],
      tasks: [task({ title: t })],
      owner_ledger_entries: [
        {
          property_id: "p1",
          description: t,
          amount: 10,
          due_date: "2026-12-03",
          direction: "payable",
        },
      ],
    }),
  ],
  [
    "listar_conversas_aguardando",
    WAITING,
    (t) => ({ property_chat_conversations: [waiting({ handoff_reason: t })] }),
  ],
];

describe("consultas da IA do painel", () => {
  it.each(CASES)("%s: o valor sai e o resto do texto fica", async (name, args, tables) => {
    const { text, credentialReads } = await call(name, args, tables(TYPED));
    expect(text).not.toContain("4821");
    expect(text).toContain(CLEAN);
    // só os imóveis das linhas devolvidas, dentro do alcance da pessoa
    expect(credentialReads).toEqual([["p1"]]);
  });
  it.each(CASES)("%s: texto comum passa igual", async (name, args, tables) => {
    const { text } = await call(name, args, tables(PLAIN));
    expect(text).toContain(PLAIN);
    expect(text).not.toContain(X);
  });
  it.each(CASES)(
    "%s: cadastro que não respondeu não derruba a consulta",
    async (name, args, tables) => {
      const { out, text } = await call(name, args, tables(PLAIN), true);
      expect(text).toContain(PLAIN);
      expect(out["codigo"]).toBeUndefined();
    },
  );
  it("motivo com valor sai sinalizado; motivo comum, não", async () => {
    const flag = async (t: string) =>
      (
        await call("listar_conversas_aguardando", WAITING, {
          property_chat_conversations: [waiting({ handoff_reason: t })],
        })
      ).text.includes('"trecho_protegido":true');
    expect(await flag(TYPED)).toBe(true);
    expect(await flag(PLAIN)).toBe(false);
  });
});

describe("o filtro de segredo vale junto com a conferência", () => {
  const LOOSE = "A senha do cofre é 9034.";
  it.each(CASES)("%s: senha que não está no cadastro também sai", async (name, args, tables) => {
    for (const fail of [false, true]) {
      const { text } = await call(name, args, tables(LOOSE), fail);
      expect(text).not.toContain("9034");
      expect(text).toContain("A senha do cofre");
    }
  });
  // textos com a forma dos que a equipe escreve no dia a dia
  it.each([
    "Trocar pilha do controle 2",
    "Vazamento no apartamento 105",
    "Porta 2 emperrada",
    "Trocar fechadura do 104",
    "Fechadura nova R$ 480",
    "Água: 215,00. Luz: 182,00",
    "O código já está cadastrado.",
    "Comprar 2 cadeados de 40mm",
  ])("texto de trabalho passa igual: %s", async (t) => {
    const { text } = await call("listar_pendencias", PENDING, { tasks: [task({ title: t })] });
    expect(text).toContain(t);
  });
});

describe("texto com marca nunca é gravado por cima do original", () => {
  const field = (valor: string) => ({ propertyId: "p1", campo: "como_chegar", valor });
  it.each([X, BLOCK_MARKER])("Dossiê: valor com a marca %s é recusado", async (mark) => {
    const { out, prepared } = await call(
      "preparar_atualizacao_dossie",
      field(`Vire à direita. ${mark}`),
      {},
    );
    expect(out).toMatchObject({ codigo: "dados_invalidos" });
    expect(out["erro"]).toContain("editar na tela");
    expect(prepared.current).toBeNull();
  });
  it("Dossiê: texto comum segue sendo preparado", async () => {
    const { out, prepared } = await call(
      "preparar_atualizacao_dossie",
      field("Vire à direita."),
      {},
    );
    expect(out["pronto"]).toBe(true);
    expect(prepared.current).not.toBeNull();
  });
  it("vale para toda ferramenta que prepara gravação, também em texto dentro de lista", async () => {
    const { db } = fakeDb({});
    const ctx = { supabase: db, userId: "u1", propertyIds: ["p1"], prepared: { current: null } };
    const writers = buildAssistantTools(ctx as unknown as AssistantToolContext).filter((t) =>
      t.name.startsWith("preparar_"),
    );
    expect(writers.length).toBeGreaterThan(8);
    for (const t of writers)
      expect(await t.execute({ itens: [{ texto: `antes ${X} depois` }] }), t.name).toMatchObject({
        codigo: "dados_invalidos",
        erro: expect.stringContaining("trecho protegido"),
      });
  });
});

describe("conversa anterior da pessoa com a IA do painel", () => {
  const said = (over: Row = {}): Row => ({
    id: "m2",
    thread_id: "t1",
    user_id: "u1",
    role: "assistant",
    content: TYPED,
    meta: { account: "a1", trace: [] },
    created_at: "2026-11-01T12:02:00.000+00:00",
    ...over,
  });
  const recall = async (rows: Row[], fail = false) => {
    const { db, credentialReads } = fakeDb({ assistant_messages: rows }, fail);
    const r = (await recallConversation({
      db: db as never,
      userId: "u1",
      account: { account: "a1", single: true },
      propertyIds: ["p1", "p2"],
      visibleIds: [],
      cursor: null,
    })) as { mensagens: Row[] };
    return { r, credentialReads };
  };
  it("as duas falas voltam sem o valor e sinalizadas, com todos os imóveis que a pessoa enxerga", async () => {
    const { r, credentialReads } = await recall([
      said({
        id: "m1",
        role: "user",
        content: "Digitei 73-91 e nada.",
        created_at: "2026-11-01T12:01:00.000+00:00",
      }),
      said(),
    ]);
    expect(r.mensagens).toMatchObject([
      { texto: `Digitei ${X} e nada.`, trecho_protegido: true },
      { texto: CLEAN, trecho_protegido: true },
    ]);
    expect(credentialReads).toEqual([["p1", "p2"]]);
  });
  it("cadastro que não respondeu: a conversa volta mesmo assim", async () => {
    const { r } = await recall([said({ content: PLAIN })], true);
    expect(r.mensagens[0]).toMatchObject({ texto: PLAIN });
  });
});

describe("a conferência", () => {
  it("só com o que o banco deixa a pessoa ler, e sem imóvel nenhuma leitura", async () => {
    const { db, credentialReads } = fakeDb({});
    const clean = (await fetchTextCleaner(db as never, ["p1", "p1"]))!;
    expect(clean("Aperte 5566 e gire.")).toBe("Aperte 5566 e gire.");
    expect(credentialReads).toEqual([["p1"]]);
    expect(await fetchTextCleaner(db as never, [])).toBeNull();
    expect(credentialReads).toHaveLength(1);
  });
  it("quando falta, fica um registro técnico sem valor, texto nem erro", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await fetchTextCleaner(fakeDb({}, true).db as never, ["p1"])).toBeNull();
    expect(await fetchTextCleaner({} as never, ["p1"])).toBeNull();
    const line = ["[guest-ai] text_conference_unavailable", "painel"];
    expect(warn.mock.calls).toEqual([line, line]);
    warn.mockRestore();
  });
  it("imóvel pedido que não voltou: confere com os encontrados e registra; leitura completa não registra", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const clean = await fetchTextCleaner(fakeDb({}).db as never, ["p1", "nada"]);
    expect(clean!(TYPED)).toBe(CLEAN);
    expect(warn.mock.calls).toEqual([["[guest-ai] text_conference_unavailable", "painel"]]);
    warn.mockClear();
    await fetchTextCleaner(fakeDb({}).db as never, ["p1", "p2"]);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
  it("limpa os campos pedidos e não toca no resto nem na linha original", async () => {
    const { db } = fakeDb({});
    const clean = await fetchTextCleaner(db as never, ["p1"]);
    const row = { a: TYPED, b: TYPED, c: null as string | null };
    expect(cleanTextFields([row], ["a", "c"], clean)).toEqual([{ a: CLEAN, b: TYPED, c: null }]);
    expect(row.a).toBe(TYPED);
  });
});
