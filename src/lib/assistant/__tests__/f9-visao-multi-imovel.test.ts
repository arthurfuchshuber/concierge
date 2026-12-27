// F9 (L1 a L3): pendências da conta inteira, itens por trás do panorama e imóveis livres entre datas.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildAssistantTools, type AssistantToolContext } from "../tools.server";
import { serializeAgentToolResult } from "@/lib/ai-core/tool-result";
import { loadPanorama, PERIODOS, renderPanoramaLines } from "../portfolio-360";
import { PENDING_READ_LIMIT } from "../pending-portfolio";

type Row = Record<string, any>;

function fakeDb(tables: Record<string, Row[]>, errors: Record<string, unknown> = {}) {
  return {
    from(t: string) {
      let rows = [...(tables[t] ?? [])];
      let max = Infinity;
      const keep = (f: (r: Row) => boolean) => ((rows = rows.filter(f)), q);
      const q: Record<string, any> = {
        select: () => q,
        order: () => q,
        in: (c: string, v: unknown[]) => keep((r) => v.includes(r[c])),
        eq: (c: string, v: unknown) => keep((r) => r[c] === v),
        is: (c: string, v: unknown) => keep((r) => (r[c] ?? null) === v),
        not: (c: string, _op: string, v: unknown) => keep((r) => (r[c] ?? null) !== v),
        gte: (c: string, v: string) => keep((r) => r[c] != null && r[c] >= v),
        lte: (c: string, v: string) => keep((r) => r[c] != null && r[c] <= v),
        lt: (c: string, v: string) => keep((r) => r[c] != null && r[c] < v),
        ilike: (c: string, v: string) =>
          keep((r) => String(r[c]).toLowerCase().includes(v.replace(/%/g, "").toLowerCase())),
        limit: (n: number) => ((max = n), q),
        then: (res: (v: unknown) => unknown) =>
          res(
            errors[t]
              ? { data: null, error: errors[t] }
              : { data: rows.slice(0, max), error: null },
          ),
      };
      return q;
    },
  };
}

const PROPS = [
  { id: "p1", name: "Studio 101", city: "Foz" },
  { id: "p2", name: "Studio 102", city: "Foz" },
  { id: "p3", name: "Casa Verde", city: "Foz" },
  { id: "x9", name: "De outra conta", city: "Foz" },
];
const run = (name: string, args: Row, tables: Record<string, Row[]>, errors = {}): Promise<any> => {
  const ctx = {
    supabase: fakeDb({ properties: PROPS, ...tables }, errors),
    userId: "u1",
    propertyIds: ["p1", "p2", "p3"],
    prepared: { current: null },
  } as unknown as AssistantToolContext;
  return buildAssistantTools(ctx)
    .find((t) => t.name === name)!
    .execute(args) as Promise<any>;
};

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  // 02:00 UTC do dia 26 ainda é dia 25 em Brasília
  vi.setSystemTime(new Date("2026-12-26T02:00:00Z"));
});
afterAll(() => vi.useRealTimers());

const task = (i: number, extra: Row = {}): Row => ({
  id: `t${String(i).padStart(4, "0")}`,
  title: `Tarefa ${i}`,
  category: "cleaning",
  priority: "medium",
  status: "pending",
  due_date: null,
  property_id: ["p1", "p2", "p3"][i % 3],
  created_at: "2026-12-01T00:00:00Z",
  ...extra,
});
const ALL = { propertyId: null, situacao: "pending", busca: null };

describe("L1 listar_pendencias da conta inteira", () => {
  it("lê as 143 em páginas, sem repetir nem pular, com total real e nome do imóvel", async () => {
    const tasks = Array.from({ length: 143 }, (_, i) => task(i));
    const seen: string[] = [];
    let from: number | null = null;
    let pages = 0;
    do {
      const r: any = await run("listar_pendencias", { ...ALL, a_partir_de: from }, { tasks });
      expect(r.total).toBe(143);
      expect(r.porImovel.reduce((a: number, p: any) => a + p.total, 0)).toBe(143);
      expect(r.itens.every((i: any) => i.imovel)).toBe(true);
      seen.push(...r.itens.map((i: any) => i.id));
      from = r.proximoInicio ?? null;
      pages += 1;
    } while (from !== null && pages < 10);
    expect(pages).toBe(4);
    expect(new Set(seen).size).toBe(143);
    expect(seen).toHaveLength(143);
  });

  it("vencida é aberta com prazo antes de hoje em Brasília, e vem primeiro", async () => {
    const tasks = [
      task(1),
      task(2, { due_date: "2026-12-25" }),
      task(3, { due_date: "2026-12-24" }),
      task(4, { due_date: "2026-12-01", status: "done" }),
    ];
    const r = await run("listar_pendencias", { ...ALL, situacao: "todas" }, { tasks });
    expect(r.itens.map((i: any) => [i.id, i.vencida])).toEqual([
      ["t0003", true],
      ["t0004", false],
      ["t0002", false],
      ["t0001", false],
    ]);
    const v = await run(
      "listar_pendencias",
      { ...ALL, situacao: "todas", prazo: "vencidas" },
      { tasks },
    );
    expect(v.itens.map((i: any) => i.id)).toEqual(["t0003"]);
    const s = await run("listar_pendencias", { ...ALL, prazo: "sem_prazo" }, { tasks });
    expect(s.itens.map((i: any) => i.id)).toEqual(["t0001"]);
    const ate = await run("listar_pendencias", { ...ALL, prazo_ate: "2026-12-24" }, { tasks });
    expect(ate.itens.map((i: any) => i.id)).toEqual(["t0003"]);
  });

  it("filtra prioridade e categoria", async () => {
    const tasks = [
      task(1),
      task(2, { priority: "high" }),
      task(3, { category: "maintenance", priority: "high" }),
    ];
    const r = await run(
      "listar_pendencias",
      { ...ALL, prioridade: "high", categoria: "maintenance" },
      { tasks },
    );
    expect(r.itens.map((i: any) => i.id)).toEqual(["t0003"]);
  });

  it("exatamente no limite é completa; uma a mais é parcial, sem total", async () => {
    const make = (n: number) => ({ tasks: Array.from({ length: n }, (_, i) => task(i)) });
    expect((await run("listar_pendencias", ALL, make(PENDING_READ_LIMIT))).total).toBe(
      PENDING_READ_LIMIT,
    );
    const cut = await run("listar_pendencias", ALL, make(PENDING_READ_LIMIT + 1));
    expect(cut).toMatchObject({ total: null, truncado: true });
  });

  it("imóvel fora do alcance é recusado; prazo inválido também", async () => {
    const tasks = [task(1, { property_id: "x9" })];
    expect((await run("listar_pendencias", { ...ALL, propertyId: "x9" }, { tasks })).codigo).toBe(
      "fora_do_alcance",
    );
    expect((await run("listar_pendencias", ALL, { tasks })).total).toBe(0);
    expect(
      (await run("listar_pendencias", { ...ALL, prazo_ate: "amanhã" }, { tasks })).codigo,
    ).toBe("dados_invalidos");
  });

  it("texto longo: a página encolhe, cabe no teto do modelo e a continuação não pula nada", async () => {
    const tasks = Array.from({ length: 60 }, (_, i) => task(i, { title: "x".repeat(900) }));
    const seen: string[] = [];
    for (let from: number | null = 0; from !== null;) {
      const r: any = await run("listar_pendencias", { ...ALL, a_partir_de: from }, { tasks });
      const entregue = JSON.parse(serializeAgentToolResult(r));
      expect(entregue.itensEntregues).toBeUndefined();
      seen.push(...entregue.itens.map((i: any) => i.id));
      from = r.proximoInicio ?? null;
    }
    expect(seen).toHaveLength(60);
    expect(new Set(seen).size).toBe(60);
  });

  it("sem os nomes, a lista vem e a falta é dita", async () => {
    const r = await run(
      "listar_pendencias",
      ALL,
      { tasks: [task(1)] },
      { properties: { message: "x" } },
    );
    expect(r.itens[0].imovel).toBeNull();
    expect(r.lacunas).toHaveLength(1);
  });
});

const res = (
  id: string,
  property_id: string,
  checkin_date: string,
  checkout_date: string,
  status = "confirmed",
) => ({
  id,
  property_id,
  checkin_date,
  checkout_date,
  status,
});
const OPERACAO = {
  property_reservations: [
    res("r1", "p1", "2026-12-20", "2026-12-24"),
    res("r2", "p2", "2026-12-20", "2026-12-25"),
    res("r3", "p3", "2026-12-22", "2026-12-26"),
    res("r4", "p1", "2026-12-25", "2026-12-28"),
    res("r5", "p2", "2026-12-26", "2026-12-30"),
    res("b1", "p3", "2026-12-26", "2026-12-29", "blocked"),
  ],
  guest_arrival_status: [
    {
      reservation_id: "r2",
      kind: "checkout",
      status: "pending",
      done_at: null,
      assigned_provider_id: "s1",
    },
  ],
  tasks: [task(1, { category: "maintenance" }), task(2, { priority: "high" })],
};
const panorama = (periodo: any, detalhar?: boolean, errors = {}) =>
  loadPanorama({
    db: fakeDb(OPERACAO, errors),
    properties: PROPS.slice(0, 3),
    periodo,
    detalhar,
  });

describe("L2 itens do panorama", () => {
  it.each(PERIODOS)("período %s: a soma dos itens é o próprio número", async (periodo) => {
    const p = await panorama(periodo, true);
    const d = p.detalhes!;
    const soma = (f: (r: (typeof d.porImovel)[number]) => number) =>
      d.porImovel.reduce((a, r) => a + f(r), 0);
    expect(soma((r) => r.checkins)).toBe(p.checkins);
    expect(soma((r) => r.checkouts)).toBe(p.checkouts);
    expect(soma((r) => r.limpezas.aguardando)).toBe(p.limpezas!.aguardando);
    expect(soma((r) => r.limpezas.emAndamento)).toBe(p.limpezas!.emAndamento);
    expect(soma((r) => r.checkoutsAtrasados)).toBe(p.alertas!.checkoutsAtrasados);
    expect(soma((r) => r.limpezasNaoIniciadas)).toBe(p.alertas!.limpezasNaoIniciadas);
    expect(soma((r) => r.pendenciasAbertas!.total)).toBe(p.pendenciasAbertas!.total);
    expect(d.checkoutsAtrasados).toHaveLength(p.alertas!.checkoutsAtrasados);
    expect(d.limpezasNaoIniciadas).toHaveLength(p.alertas!.limpezasNaoIniciadas);
    expect(d.limpezas).toHaveLength(p.checkouts!);
  });

  it("diz QUAL saída atrasou e QUAL limpeza está sem prestador", async () => {
    const r = await run("panorama_geral_operacao", { periodo: "hoje", detalhar: true }, OPERACAO);
    expect(r.detalhes.checkoutsAtrasados).toMatchObject([
      { reservationId: "r1", imovel: "Studio 101", saida: "2026-12-24" },
    ]);
    expect(r.detalhes.limpezasNaoIniciadas.map((x: any) => x.reservationId)).toEqual(["r1"]);
    expect(r.detalhes.limpezas).toMatchObject([{ reservationId: "r2", situacao: "em_andamento" }]);
  });

  it("sem detalhar, o resultado é o de antes", async () => {
    const { detalhes, ...comItens } = await panorama("hoje", true);
    expect(detalhes).toBeTruthy();
    const semItens = await panorama("hoje");
    expect(semItens).toEqual(comItens);
    expect("detalhes" in semItens).toBe(false);
  });

  it("falha nas pendências: número e texto dizem que não foi lido; os outros itens continuam", async () => {
    const p = await panorama("hoje", true, { tasks: { message: "x" } });
    expect(p.pendenciasAbertas).toBeNull();
    expect(p.topManutencao).toBeNull();
    expect(p.lacunas).toEqual(["não consegui ler as pendências"]);
    expect(p.detalhes!.porImovel.every((r) => r.pendenciasAbertas === null)).toBe(true);
    expect(p.detalhes!.checkoutsAtrasados).toHaveLength(1);
    const texto = renderPanoramaLines(p).join(" ");
    expect(texto).toContain("Pendências abertas: não foi possível ler agora");
    expect(texto).toContain("1 saída(s) de dias anteriores sem baixa");
  });

  it("falha nas reservas: nada de zero check-in nem de 'nenhum alerta'", async () => {
    const p = await panorama("hoje", true, { property_reservations: { message: "x" } });
    expect(p).toMatchObject({
      checkins: null,
      checkouts: null,
      limpezas: null,
      ocupacaoGlobalPct: null,
      alertas: null,
      detalhes: null,
      pendenciasAbertas: { total: 2 },
    });
    expect(p.lacunas).toHaveLength(1);
    const texto = renderPanoramaLines(p).join(" ");
    expect(texto).not.toMatch(/0 check|nenhuma identificada/);
  });

  it("falha na baixa: check-outs contados, limpezas e alertas não confirmados", async () => {
    const p = await panorama("hoje", true, { guest_arrival_status: { message: "x" } });
    expect(p).toMatchObject({ checkouts: 1, limpezas: null, alertas: null, detalhes: null });
    expect(renderPanoramaLines(p).join(" ")).not.toContain("nenhuma identificada");
  });

  it("lido e sem nada continua zero", async () => {
    const p = await loadPanorama({
      db: fakeDb({}),
      properties: PROPS.slice(0, 3),
      periodo: "hoje",
    });
    expect(p).toMatchObject({ checkins: 0, pendenciasAbertas: { total: 0 }, lacunas: [] });
    expect(renderPanoramaLines(p).join(" ")).toContain("nenhuma identificada");
  });
});

const livre = (args: Row, rows: Row[], errors = {}) =>
  run(
    "consultar_portfolico_comparativo",
    {
      cidade: null,
      bairro: null,
      endereco: null,
      capacidade_minima: null,
      comodidades: null,
      ids: null,
      periodo: null,
      ...args,
    },
    { property_reservations: rows },
    errors,
  );
const JAN = { de: "2027-01-10", ate: "2027-01-14" };
const occ = (r: any, id: string) => r.imoveis.find((i: any) => i.id === id).ocupacao;

describe("L3 livre entre datas, com bloqueio", () => {
  it("bloqueio não é livre e não muda a taxa de ocupação", async () => {
    const r = await livre(JAN, [
      res("a", "p1", "2027-01-05", "2027-01-20", "blocked"),
      res("b", "p2", "2027-01-12", "2027-01-13", "blocked"),
    ]);
    expect(r.periodo).toEqual(JAN);
    expect(occ(r, "p1")).toMatchObject({
      situacao: "bloqueado o período todo",
      noitesOcupadas: 0,
      taxaPct: 0,
      noitesLivres: 0,
    });
    expect(occ(r, "p2")).toMatchObject({
      situacao: "parcialmente bloqueado",
      noitesBloqueadas: 1,
      noitesLivres: 4,
    });
    expect(occ(r, "p3")).toMatchObject({ situacao: "livre no período", noitesLivres: 5 });
  });

  it("bloqueio que termina no dia da chegada, ou começa no dia da saída, não ocupa noite", async () => {
    const r = await livre(JAN, [
      res("a", "p1", "2027-01-05", "2027-01-10", "blocked"),
      res("b", "p1", "2027-01-15", "2027-01-18", "blocked"),
    ]);
    expect(occ(r, "p1").situacao).toBe("livre no período");
  });

  it("reserva e bloqueio na mesma noite contam uma vez; juntos podem fechar tudo", async () => {
    const r = await livre(JAN, [
      res("a", "p1", "2027-01-10", "2027-01-13"),
      res("b", "p1", "2027-01-12", "2027-01-15", "blocked"),
      res("c", "p2", "2027-01-10", "2027-01-12"),
      res("d", "p2", "2027-01-11", "2027-01-13", "blocked"),
    ]);
    expect(occ(r, "p1")).toMatchObject({
      situacao: "sem noite livre (reservas e bloqueio)",
      noitesOcupadas: 3,
      noitesBloqueadas: 2,
      taxaPct: 60,
    });
    expect(occ(r, "p2")).toMatchObject({
      situacao: "parcialmente ocupado",
      noitesBloqueadas: 1,
      noitesLivres: 2,
    });
  });

  it("cancelada não ocupa nem bloqueia", async () => {
    expect(
      occ(await livre(JAN, [res("a", "p1", "2027-01-10", "2027-01-15", "cancelled")]), "p1")
        .situacao,
    ).toBe("livre no período");
  });

  it("mostra a última atualização do calendário quando existe; sem ela, nem falha nem data inventada", async () => {
    const cal = [
      { property_id: "p1", date: "2027-01-10", synced_at: "2026-12-24T10:00:00Z" },
      { property_id: "p1", date: "2027-01-10", synced_at: "2026-12-25T10:00:00Z" },
      { property_id: "p2", date: "2027-01-11", synced_at: "2026-12-25T11:00:00Z" },
    ];
    const args = { ids: null, periodo: null, ...JAN };
    const tables = { property_reservations: [], channex_calendar_import: cal };
    const r = await run("consultar_portfolico_comparativo", args, tables);
    const em = (o: any, id: string) =>
      o.imoveis.find((i: any) => i.id === id).calendarioAtualizadoEm;
    expect(em(r, "p1")).toBe("2026-12-25T10:00:00Z");
    expect(em(r, "p2")).toBeUndefined();
    const f = await run("consultar_portfolico_comparativo", args, tables, {
      channex_calendar_import: { message: "x" },
    });
    expect(f.lacunas).toEqual([]);
    expect(occ(f, "p1").situacao).toBe("livre no período");
    expect(em(f, "p1")).toBeUndefined();
  });

  it("falha de leitura e leitura cheia não dizem livre", async () => {
    const f = await livre(JAN, [], { property_reservations: { message: "x" } });
    expect(occ(f, "p1")).toEqual({ situacao: "sem dado de ocupação" });
    const cheia = await livre(
      JAN,
      Array.from({ length: 1000 }, (_, i) => res(`r${i}`, "p2", "2027-01-10", "2027-01-11")),
    );
    expect(occ(cheia, "p1")).toEqual({ situacao: "sem dado de ocupação" });
    expect(cheia.lacunas[0]).toMatch(/período menor ou menos imóveis/);
  });

  it("datas inválidas, pela metade ou longas demais são recusadas; sem datas vale o período", async () => {
    for (const a of [
      { de: "2027-01-10", ate: null },
      { de: "2027-01-10", ate: "2027-01-09" },
      { de: "10/01", ate: "14/01" },
      { de: "2027-01-01", ate: "2028-06-01" },
    ])
      expect((await livre(a, [])).codigo).toBe("dados_invalidos");
    expect((await livre({ periodo: "amanha", de: null, ate: null }, [])).periodo).toEqual({
      de: "2026-12-26",
      ate: "2026-12-26",
    });
  });
});
