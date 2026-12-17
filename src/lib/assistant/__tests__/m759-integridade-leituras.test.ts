import { describe, expect, it } from "vitest";
import type { AssistantToolContext } from "../tools.server";
import { buildAssistantTools } from "../tools.server";
import { limitedRows, PARTIAL_READ_NOTE } from "../tool-errors";

// M7.5.9 (17/12/2026): leitura limitada nunca se apresenta como completa. Pede limite + 1; exatamente o limite = completa;
// limite + 1 = cortada (truncado, sem total/ranking). Falha de leitura continua erro, nunca lista vazia.

type Row = Record<string, unknown>;
type Fail = { code?: string; message: string };

function fakeDb(
  tables: Record<string, Row[]>,
  fail: Record<string, Fail> = {},
  nulls: string[] = [],
) {
  return {
    from(t: string) {
      let rows = [...(tables[t] ?? [])];
      const result = () =>
        fail[t]
          ? { data: null, error: fail[t] }
          : nulls.includes(t)
            ? { data: null, error: null }
            : { data: rows, error: null };
      const q: Record<string, unknown> = {
        select: () => q,
        order: () => q,
        ilike: () => q,
        in: (c: string, v: unknown[]) => ((rows = rows.filter((r) => v.includes(r[c]))), q),
        eq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] === v)), q),
        gte: (c: string, v: string) => ((rows = rows.filter((r) => String(r[c]) >= v)), q),
        lte: (c: string, v: string) => ((rows = rows.filter((r) => String(r[c]) <= v)), q),
        limit: (n: number) => ((rows = rows.slice(0, n)), q),
        maybeSingle: () =>
          Promise.resolve(
            fail[t] ? { data: null, error: fail[t] } : { data: rows[0] ?? null, error: null },
          ),
        then: (res: (v: unknown) => unknown) => res(result()),
      };
      return q;
    },
  };
}

const ctx = (
  tables: Record<string, Row[]>,
  propertyIds: string[],
  fail: Record<string, Fail> = {},
  nulls: string[] = [],
) =>
  ({
    supabase: fakeDb(tables, fail, nulls),
    userId: "u1",
    propertyIds,
    prepared: { current: null },
  }) as unknown as AssistantToolContext;
const run = (c: AssistantToolContext, name: string, args: Record<string, unknown>) =>
  buildAssistantTools(c)
    .find((t) => t.name === name)!
    .execute(args) as Promise<Record<string, any>>;

const props = (n: number): Row[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `p${i}`,
    name: `Imóvel ${i}`,
    address: `Rua ${i}`,
    city: "Foz",
    airbnb_guest_count: 2,
  }));
const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);

describe("limitedRows", () => {
  it("exatamente o limite = completa; limite + 1 = cortada e devolve só o limite", () => {
    expect(limitedRows([1, 2, 3], 3)).toEqual({ rows: [1, 2, 3], cortado: false, invalida: false });
    expect(limitedRows([1, 2, 3, 4], 3)).toEqual({
      rows: [1, 2, 3],
      cortado: true,
      invalida: false,
    });
    expect(limitedRows([], 3)).toEqual({ rows: [], cortado: false, invalida: false });
  });
});

describe("T1 comparativo de portfólio", () => {
  const go = (n: number) =>
    run(
      ctx({ properties: props(n), property_reservations: [] }, ids(n)),
      "consultar_portfolico_comparativo",
      {
        cidade: null,
        bairro: null,
        endereco: null,
        capacidade_minima: null,
        comodidades: null,
        ids: null,
        periodo: null,
      },
    );
  it("abaixo do teto de 100: completo, com total", async () => {
    const r = await go(40);
    expect(r.total).toBe(40);
    expect(r.devolvidas).toBe(40);
    expect(r.truncado).toBeUndefined();
  });
  it("exatamente 100: completo", async () => {
    const r = await go(100);
    expect(r.total).toBe(100);
    expect(r.truncado).toBeUndefined();
  });
  it("101: lista cortada, sem total", async () => {
    const r = await go(101);
    expect(r.devolvidas).toBe(100);
    expect(r.total).toBeNull();
    expect(r.truncado).toBe(true);
    expect(r.aviso).toBe(PARTIAL_READ_NOTE);
    expect(r.cortes).toEqual({ leituraDeImoveis: false, listaDevolvida: true });
  });
  it("exatamente 500 imóveis lidos: leitura completa (lista de 100 é que corta)", async () => {
    const r = await go(500);
    expect(r.cortes.leituraDeImoveis).toBe(false);
  });
  it("501 imóveis: leitura cortada", async () => {
    const r = await go(501);
    expect(r.cortes.leituraDeImoveis).toBe(true);
    expect(r.total).toBeNull();
  });
  it("falha na leitura dos imóveis é erro, não lista vazia", async () => {
    const r = await run(
      ctx({}, ids(2), { properties: { message: "x" } }),
      "consultar_portfolico_comparativo",
      {
        cidade: null,
        bairro: null,
        endereco: null,
        capacidade_minima: null,
        comodidades: null,
        ids: null,
        periodo: null,
      },
    );
    expect(r.erro).toBeTruthy();
    expect(r.imoveis).toBeUndefined();
  });
});

describe("T2 panorama, complexo e lotes", () => {
  it("panorama: 500 imóveis completo, 501 truncado", async () => {
    const ok = await run(ctx({ properties: props(500) }, ids(500)), "panorama_geral_operacao", {
      periodo: "hoje",
    });
    expect(ok.truncado).toBeUndefined();
    const cut = await run(ctx({ properties: props(501) }, ids(501)), "panorama_geral_operacao", {
      periodo: "hoje",
    });
    expect(cut.truncado).toBe(true);
    expect(cut.aviso).toBe(PARTIAL_READ_NOTE);
  });
  it("complexo por endereço: 501 = sem total; 3 = com total", async () => {
    const few = await run(ctx({ properties: props(3) }, ids(3)), "consultar_complexo_endereco", {
      consulta: "Rua",
    });
    expect(few.truncado).toBeUndefined();
    expect(few.devolvidas).toBeGreaterThan(0);
    expect(few.total).toBe(few.devolvidas);
    const cut = await run(
      ctx({ properties: props(501) }, ids(501)),
      "consultar_complexo_endereco",
      { consulta: "Rua 1" },
    );
    expect(cut.truncado).toBe(true);
    expect(cut.total).toBeNull();
  });
  const lote = {
    titulo: "Revisar",
    descricao: null,
    categoria: "other",
    prioridade: "medium",
    prazo: null,
    recorrenciaDias: null,
    mostrarNaLimpeza: null,
    busca: null,
    incluirDuplicados: false,
  };
  it("lote que escreve: 501 imóveis = recusa indeterminada, sem prévia", async () => {
    const c = ctx({ properties: props(501), tasks: [] }, ids(501));
    const r = await run(c, "preparar_criar_pendencia_em_lote", lote);
    expect(r.codigo).toBe("indeterminado");
    expect(c.prepared.current).toBeNull();
  });
  it("lote que escreve: 500 imóveis segue (completo)", async () => {
    const r = await run(
      ctx({ properties: props(500), tasks: [] }, ids(500)),
      "preparar_criar_pendencia_em_lote",
      lote,
    );
    expect(r.codigo).not.toBe("indeterminado");
  });
  it("ação em lote com filtro por imóvel: 501 imóveis = indeterminado", async () => {
    const tasks = [{ id: "t1", title: "a", status: "pending", property_id: "p1" }];
    const r = await run(
      ctx({ properties: props(501), tasks }, ids(501)),
      "preparar_acao_em_lote_pendencias",
      {
        acao: "arquivar",
        busca: null,
        imovel: "Imóvel",
      },
    );
    expect(r.codigo).toBe("indeterminado");
  });
});

describe("T3 dossiê de disputa: um corte por conjunto", () => {
  const reserva = [
    {
      id: "r1",
      property_id: "p1",
      checkin_date: "2026-12-02",
      checkout_date: "2026-12-04",
      guest_hint: "Ana",
    },
  ];
  const rec = (n: number): Row[] =>
    Array.from({ length: n }, (_, i) => ({
      id: `rec${i}`,
      reservation_id: "r1",
      kind: "text",
      card_mode: "checkin",
      file_name: null,
      body: "x",
      storage_path: null,
      created_at: `2026-12-02T10:${String(i % 60).padStart(2, "0")}:00Z`,
      created_by_name: null,
    }));
  const tk = (n: number): Row[] =>
    Array.from({ length: n }, (_, i) => ({
      id: `t${i}`,
      reservation_id: "r1",
      title: "x",
      status: "pending",
      category: "other",
      due_date: null,
    }));
  const led = (n: number): Row[] =>
    Array.from({ length: n }, (_, i) => ({
      property_id: "p1",
      description: "d",
      amount: 1,
      due_date: "2026-12-03",
      direction: "out",
    }));
  const go = (r: number, t: number, l: number) =>
    run(
      ctx(
        {
          property_reservations: reserva,
          properties: [{ id: "p1", name: "S" }],
          reservation_records: rec(r),
          tasks: tk(t),
          owner_ledger_entries: led(l),
        },
        ["p1"],
      ),
      "compilar_dossie_disputa",
      { reservationId: "r1", motivo: "sofá", valorReivindicado: null },
    );
  it("exatamente nos tetos (200/50/100): completo", async () => {
    const r = await go(200, 50, 100);
    expect(r.truncado).toBeUndefined();
    expect(r.completo).toBeUndefined();
  });
  it("só as pendências passam (51): só 'pendencias' cortado", async () => {
    const r = await go(10, 51, 10);
    expect(r.truncado).toBe(true);
    expect(r.cortes).toEqual({ registros: false, pendencias: true, razao: false });
    expect(r.completo).toBe(false);
    expect(
      (r.lacunas as string[]).some((l) => l.startsWith("pendências da estadia cortadas")),
    ).toBe(true);
  });
  it("registros 201: só 'registros' cortado e a lacuna diz isso", async () => {
    const r = await go(201, 1, 1);
    expect(r.cortes).toEqual({ registros: true, pendencias: false, razao: false });
    expect((r.lacunas as string[]).some((l) => l.startsWith("registros da estadia cortados"))).toBe(
      true,
    );
  });
  it("razão 101: só 'razao' cortado", async () => {
    const r = await go(1, 1, 101);
    expect(r.cortes).toEqual({ registros: false, pendencias: false, razao: true });
  });
});

describe("T4 notas fiscais: devolvidas × total", () => {
  const notas = (n: number): Row[] =>
    Array.from({ length: n }, (_, i) => ({
      owner_id: "o1",
      ref: `n${i}`,
      status: i % 2 ? "authorized" : "pending",
      created_at: `2026-12-${String((i % 28) + 1).padStart(2, "0")}`,
    }));
  const go = (n: number, limite: number) =>
    run(
      ctx({ properties: [{ id: "p1", owner_id: "o1" }], fiscal_documents: notas(n) }, ["p1"]),
      "consultar_fiscal_nfe",
      { limite },
    );
  it("abaixo do limite: total = devolvidas", async () => {
    const r = await go(3, 5);
    expect(r.devolvidas).toBe(3);
    expect(r.total).toBe(3);
    expect(r.truncado).toBeUndefined();
  });
  it("exatamente o limite: completo", async () => {
    const r = await go(5, 5);
    expect(r.total).toBe(5);
    expect(r.truncado).toBeUndefined();
  });
  it("limite + 1: total e contagem de pendentes nulos, truncado", async () => {
    const r = await go(6, 5);
    expect(r.devolvidas).toBe(5);
    expect(r.total).toBeNull();
    expect(r.naoAutorizadas).toBeNull();
    expect(r.truncado).toBe(true);
    expect(r.notas).toHaveLength(5);
  });
  it("falha de leitura segue sendo erro", async () => {
    const r = await run(
      ctx({ properties: [{ id: "p1", owner_id: "o1" }] }, ["p1"], {
        fiscal_documents: { code: "42501", message: "x" },
      }),
      "consultar_fiscal_nfe",
      { limite: 5 },
    );
    expect(r.codigo).toBe("sem_permissao");
  });
});

describe("T5 status do Airbnb: teto vira parcialidade", () => {
  const contas = (n: number): Row[] =>
    Array.from({ length: n }, (_, i) => ({
      id: `a${i}`,
      title: "t",
      status: "active",
      connected_at: null,
      disconnected_at: null,
    }));
  const lst = (n: number): Row[] =>
    Array.from({ length: n }, () => ({ property_id: "p1", airbnb_ai_enabled: true }));
  const go = (c: number, l: number) =>
    run(
      ctx({ airbnb_accounts: contas(c), property_listing_raw_data: lst(l) }, ["p1"]),
      "consultar_status_channex",
      {},
    );
  it("abaixo dos tetos: contagens", async () => {
    const r = await go(2, 3);
    expect(r.resumo.anuncios).toBe(3);
    expect(r.truncado).toBeUndefined();
  });
  it("exatamente 50 contas e 500 anúncios: completo", async () => {
    const r = await go(50, 500);
    expect(r.resumo.anuncios).toBe(500);
    expect(r.resumo.contasAtivas).toBe(50);
    expect(r.truncado).toBeUndefined();
  });
  it("501 anúncios: contagem de anúncios nula e corte indicado", async () => {
    const r = await go(2, 501);
    expect(r.resumo.anuncios).toBeNull();
    expect(r.resumo.anunciosComIaLigada).toBeNull();
    expect(r.cortes).toEqual({ contas: false, anuncios: true });
  });
  it("51 contas: contagem de contas nula e corte indicado", async () => {
    const r = await go(51, 1);
    expect(r.resumo.contasAtivas).toBeNull();
    expect(r.cortes).toEqual({ contas: true, anuncios: false });
    expect(r.contas).toHaveLength(50);
  });
  it("falha nas contas segue sendo erro", async () => {
    const r = await run(
      ctx({}, ["p1"], { airbnb_accounts: { code: "42501", message: "x" } }),
      "consultar_status_channex",
      {},
    );
    expect(r.codigo).toBe("sem_permissao");
  });
});

describe("M7.5.9 · resposta que não é lista nunca vira leitura vazia e completa", () => {
  it("T259-04 limitedRows: null, undefined e objeto são inválidos (não completos)", () => {
    for (const v of [null, undefined, {}, "x", 3]) {
      expect(limitedRows(v as never, 3)).toEqual({ rows: [], cortado: false, invalida: true });
    }
  });
  const arg = {
    cidade: null,
    bairro: null,
    endereco: null,
    capacidade_minima: null,
    comodidades: null,
    ids: null,
    periodo: null,
  };
  it("T259-04 comparativo, panorama, complexo, fiscal, dossiê e status: data nulo sem erro = falha de leitura", async () => {
    const c1 = ctx({}, ids(2), {}, ["properties"]);
    expect((await run(c1, "consultar_portfolico_comparativo", arg)).codigo).toBe("falha_leitura");
    expect((await run(c1, "panorama_geral_operacao", { periodo: "hoje" })).codigo).toBe(
      "falha_leitura",
    );
    expect((await run(c1, "consultar_complexo_endereco", { consulta: "Rua" })).codigo).toBe(
      "falha_leitura",
    );
    const f = await run(
      ctx({ properties: [{ id: "p1", owner_id: "o1" }] }, ["p1"], {}, ["fiscal_documents"]),
      "consultar_fiscal_nfe",
      { limite: 5 },
    );
    expect(f.codigo).toBe("falha_leitura");
    expect(f.notas).toBeUndefined();
    const st = await run(ctx({}, ["p1"], {}, ["airbnb_accounts"]), "consultar_status_channex", {});
    expect(st.codigo).toBe("falha_leitura");
    expect(st.contas).toBeUndefined();
  });
  it("T259-04 lote que escreve e listagem por busca: data nulo = falha, sem prévia", async () => {
    const lote = {
      titulo: "R",
      descricao: null,
      categoria: "other",
      prioridade: "medium",
      prazo: null,
      recorrenciaDias: null,
      mostrarNaLimpeza: null,
      busca: null,
      incluirDuplicados: false,
    };
    const c = ctx({ tasks: [] }, ids(2), {}, ["properties"]);
    expect((await run(c, "preparar_criar_pendencia_em_lote", lote)).codigo).toBe("falha_leitura");
    expect(c.prepared.current).toBeNull();
    expect(
      (await run(ctx({}, ids(2), {}, ["properties"]), "listar_imoveis", { busca: "Imóvel" }))
        .codigo,
    ).toBe("falha_leitura");
  });
  const reserva = [
    {
      id: "r1",
      property_id: "p1",
      checkin_date: "2026-12-02",
      checkout_date: "2026-12-04",
      guest_hint: "Ana",
    },
  ];
  const dossie = (nulls: string[]) =>
    run(
      ctx(
        {
          property_reservations: reserva,
          properties: [{ id: "p1", name: "S" }],
          reservation_records: [],
          tasks: [],
          owner_ledger_entries: [],
        },
        ["p1"],
        {},
        nulls,
      ),
      "compilar_dossie_disputa",
      { reservationId: "r1", motivo: "sofá", valorReivindicado: null },
    );
  it("dossiê: registros nulos = falha; pendências ou despesas nulas = lacuna de leitura (nunca 'sem despesa')", async () => {
    expect((await dossie(["reservation_records"])).codigo).toBe("falha_leitura");
    const t = await dossie(["tasks"]);
    expect(t.completo).toBe(false);
    expect(t.lacunas).toContain("não consegui ler as pendências da estadia: seção não confirmada");
    const e = await dossie(["owner_ledger_entries"]);
    expect(e.completo).toBe(false);
    expect((e.lacunas as string[]).some((l: string) => l.startsWith("sem despesa"))).toBe(false);
  });
  it("T259-05 status do Airbnb: anúncios nulos ou com erro = contagem nula e lacuna; nunca zero", async () => {
    for (const r of [
      await run(
        ctx(
          { airbnb_accounts: [{ id: "a", status: "active", disconnected_at: null }] },
          ["p1"],
          {},
          ["property_listing_raw_data"],
        ),
        "consultar_status_channex",
        {},
      ),
      await run(
        ctx({ airbnb_accounts: [{ id: "a", status: "active", disconnected_at: null }] }, ["p1"], {
          property_listing_raw_data: { message: "x" },
        }),
        "consultar_status_channex",
        {},
      ),
    ]) {
      expect(r.resumo.anuncios).toBeNull();
      expect(r.resumo.anunciosComIaLigada).toBeNull();
      expect(r.lacunas).toEqual([
        "não consegui ler os anúncios: contagem de anúncios não confirmada",
      ]);
    }
  });
  it("T259-06 status do Airbnb: erro na leitura de contas = erro, nunca contas vazias válidas", async () => {
    const r = await run(
      ctx({}, ["p1"], { airbnb_accounts: { code: "42501", message: "x" } }),
      "consultar_status_channex",
      {},
    );
    expect(r.codigo).toBe("sem_permissao");
    expect(r.contas).toBeUndefined();
    expect(r.resumo).toBeUndefined();
  });
});

describe("M7.5.9 · busca de imóvel (listar_imoveis com texto): fronteira 300/301", () => {
  const go = (n: number) =>
    run(ctx({ properties: props(n) }, ids(n)), "listar_imoveis", { busca: "Imóvel 1" });
  it("T259-01 exatamente 300 imóveis: completa, sem truncado e com total", async () => {
    const r = await go(300);
    expect(r.truncado).toBeUndefined();
    expect(r.total).toBe(r.imoveis.length);
  });
  it("T259-02 301 imóveis: parcial, truncado, aviso e total nulo", async () => {
    const r = await go(301);
    expect(r.truncado).toBe(true);
    expect(r.aviso).toBe(PARTIAL_READ_NOTE);
    expect(r.total).toBeNull();
  });
  it("T259-02 301 imóveis sem resultado: também parcial (a busca pode não ter visto o certo)", async () => {
    const r = await run(ctx({ properties: props(301) }, ids(301)), "listar_imoveis", {
      busca: "zzzzzzzz",
    });
    expect(r.truncado).toBe(true);
    expect(r.total).toBeNull();
  });
  it("T259-03 erro de leitura da busca: erro, nunca resultado vazio válido", async () => {
    const r = await run(ctx({}, ids(2), { properties: { message: "x" } }), "listar_imoveis", {
      busca: "Imóvel",
    });
    expect(r.codigo).toBe("falha_leitura");
    expect(r.imoveis).toBeUndefined();
  });
});

describe("M7.5.9 · T259-07 comparativo com os dois cortes ao mesmo tempo", () => {
  it("501 imóveis lidos e lista de 100 cortada: os dois indicadores verdadeiros, sem total", async () => {
    const r = await run(
      ctx({ properties: props(501), property_reservations: [] }, ids(501)),
      "consultar_portfolico_comparativo",
      {
        cidade: null,
        bairro: null,
        endereco: null,
        capacidade_minima: null,
        comodidades: null,
        ids: null,
        periodo: null,
      },
    );
    expect(r.cortes).toEqual({ leituraDeImoveis: true, listaDevolvida: true });
    expect(r.total).toBeNull();
    expect(r.devolvidas).toBe(100);
  });
});

describe("M7.5.9 · T259-08 a 10: resposta nula sem erro em leituras internas (com controle positivo [] real)", () => {
  const arg = {
    cidade: null,
    bairro: null,
    endereco: null,
    capacidade_minima: null,
    comodidades: null,
    ids: null,
    periodo: null,
  };
  it("T259-08 comparativo: reservas null sem erro = ocupação desconhecida e lacuna; [] real = ocupação conhecida", async () => {
    const nulo = await run(
      ctx({ properties: props(2) }, ids(2), {}, ["property_reservations"]),
      "consultar_portfolico_comparativo",
      arg,
    );
    expect(nulo.lacunas).toEqual(["não consegui ler a ocupação"]);
    const real = await run(
      ctx({ properties: props(2), property_reservations: [] }, ids(2)),
      "consultar_portfolico_comparativo",
      arg,
    );
    expect(real.lacunas).toEqual([]);
    expect(JSON.stringify(nulo.imoveis)).not.toEqual(JSON.stringify(real.imoveis));
  });
  const lote = {
    titulo: "R",
    descricao: null,
    categoria: "other",
    prioridade: "medium",
    prazo: null,
    recorrenciaDias: null,
    mostrarNaLimpeza: null,
    busca: null,
    incluirDuplicados: false,
  };
  it("T259-09 criação em lote: pendências abertas null sem erro = falha_leitura, sem prévia; [] real = prévia", async () => {
    const c = ctx({ properties: props(2) }, ids(2), {}, ["tasks"]);
    const r = await run(c, "preparar_criar_pendencia_em_lote", lote);
    expect(r.codigo).toBe("falha_leitura");
    expect(c.prepared.current).toBeNull();
    const c2 = ctx({ properties: props(2), tasks: [] }, ids(2));
    const ok = await run(c2, "preparar_criar_pendencia_em_lote", lote);
    expect(ok.codigo).toBeUndefined();
    expect(c2.prepared.current).not.toBeNull();
  });
  it("T259-10 ação em lote: leitura inicial de pendências null sem erro = falha_leitura, sem prévia; [] real = resultado vazio válido", async () => {
    const a = { acao: "arquivar", busca: null, imovel: null };
    const c = ctx({ properties: props(2) }, ids(2), {}, ["tasks"]);
    const r = await run(c, "preparar_acao_em_lote_pendencias", a);
    expect(r.codigo).toBe("falha_leitura");
    expect(c.prepared.current).toBeNull();
    const c2 = ctx({ properties: props(2), tasks: [] }, ids(2));
    const ok = await run(c2, "preparar_acao_em_lote_pendencias", a);
    expect(ok.codigo).toBeUndefined();
    expect(c2.prepared.current).toBeNull();
  });
});
