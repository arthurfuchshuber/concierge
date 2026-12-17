import { describe, expect, it } from "vitest";
import type { AssistantToolContext } from "../tools.server";
import { buildAssistantTools } from "../tools.server";
import { limitedRows, PARTIAL_READ_NOTE } from "../tool-errors";

// M7.5.9 (17/12/2026): leitura limitada nunca se apresenta como completa. Pede limite + 1; exatamente o limite = completa;
// limite + 1 = cortada (truncado, sem total/ranking). Falha de leitura continua erro, nunca lista vazia.

type Row = Record<string, unknown>;
type Fail = { code?: string; message: string };

function fakeDb(tables: Record<string, Row[]>, fail: Record<string, Fail> = {}) {
  return {
    from(t: string) {
      let rows = [...(tables[t] ?? [])];
      const result = () => (fail[t] ? { data: null, error: fail[t] } : { data: rows, error: null });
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
) =>
  ({
    supabase: fakeDb(tables, fail),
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
    expect(limitedRows([1, 2, 3], 3)).toEqual({ rows: [1, 2, 3], cortado: false });
    expect(limitedRows([1, 2, 3, 4], 3)).toEqual({ rows: [1, 2, 3], cortado: true });
    expect(limitedRows(null, 3)).toEqual({ rows: [], cortado: false });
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
      endereco: "Rua",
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
