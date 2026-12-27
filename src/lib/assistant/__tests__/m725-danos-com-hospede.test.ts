import { describe, expect, it } from "vitest";
import type { AssistantToolContext } from "../tools.server";
import { buildReadOnlyAssistantTools } from "../tools-readonly.server";
import { DAMAGE_READ_LIMIT } from "../damage-portfolio";

// M7.2 · 7.2.5 + M3.10 (25/12/2026): a consulta de danos já traz hóspede, saída e item, sem ida por ocorrência.

type Row = Record<string, unknown>;
type Fault = "erro" | "nula";

/** Banco falso com filtros de verdade; conta as leituras por tabela e simula falha ou resposta sem lista. */
function fakeDb(tables: Record<string, Row[]>, faults: Record<string, Fault>, reads: string[]) {
  return {
    from(t: string) {
      reads.push(t);
      let rows = [...(tables[t] ?? [])];
      const keep = (f: (r: Row) => boolean) => ((rows = rows.filter(f)), q);
      const q: Record<string, unknown> = {
        select: () => q,
        like: () => q,
        order: (c: string, o?: { ascending?: boolean }) => {
          if (c === "created_at" && o?.ascending === false)
            rows.sort((a, b) => String(b[c]).localeCompare(String(a[c])));
          return q;
        },
        in: (c: string, v: unknown[]) => keep((r) => v.includes(r[c])),
        eq: (c: string, v: unknown) => keep((r) => r[c] === v),
        gte: (c: string, v: string) => keep((r) => String(r[c]) >= v),
        lt: (c: string, v: string) => keep((r) => String(r[c]) < v),
        limit: (n: number) => ((rows = rows.slice(0, n)), q),
        then: (res: (v: unknown) => unknown) =>
          res(
            faults[t] === "erro"
              ? { data: null, error: { message: "x" } }
              : { data: faults[t] === "nula" ? null : rows, error: null },
          ),
      };
      return q;
    },
  };
}

const PROPS = [
  { id: "p1", name: "Studio 101" },
  { id: "p2", name: "Casa Verde" },
];
const rec = (id: string, over: Row = {}): Row => ({
  id,
  property_id: "p1",
  reservation_id: "r1",
  task_id: "t1",
  situation_id: null,
  group_id: null,
  kind: "text",
  body: "Mancha grande no assento",
  created_at: "2026-12-05T10:00:00Z",
  is_resolution: false,
  category: "damage",
  ...over,
});
const task = (id: string, status = "pending", over: Row = {}): Row => ({
  id,
  status,
  title: "Sofá manchado",
  description: "Lavar ou trocar a capa",
  resolution_note: null,
  ...over,
});
const stay = (id: string, over: Row = {}): Row => ({
  id,
  property_id: "p1",
  checkin_date: "2026-12-01",
  checkout_date: "2026-12-05",
  guest_hint: "Hóspede Um",
  ...over,
});
const baixa = (reservation_id: string, over: Row = {}): Row => ({
  reservation_id,
  kind: "checkout",
  status: "done",
  done_at: "2026-12-05T14:00:00Z",
  ...over,
});
const base = (over: Record<string, Row[]> = {}): Record<string, Row[]> => ({
  properties: PROPS,
  reservation_records: [rec("a")],
  tasks: [task("t1")],
  property_reservations: [stay("r1")],
  guest_arrival_status: [baixa("r1")],
  ...over,
});
const ALL = { de: null, ate: null, imovel_ids: null, somente_em_aberto: null, a_partir_de: null };

async function run(
  tables: Record<string, Row[]>,
  args: Row = {},
  faults: Record<string, Fault> = {},
) {
  const reads: string[] = [];
  const ctx = {
    supabase: fakeDb(tables, faults, reads),
    userId: "u1",
    propertyIds: ["p1", "p2"],
  } as unknown as AssistantToolContext;
  const tool = buildReadOnlyAssistantTools(ctx).find(
    (t) => t.name === "consultar_danos_portfolio",
  )!;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const r = (await tool.execute({ ...ALL, ...args })) as Record<string, any>;
  return { r, reads };
}

describe("7.2.5 · o que cada ocorrência traz", () => {
  it("D01 hóspede, entrada, saída, item, detalhe e relato numa consulta só", async () => {
    const { r } = await run(base());
    expect(r.ocorrencias).toEqual([
      {
        imovel: "Studio 101",
        propertyId: "p1",
        data: "2026-12-05",
        reservationId: "r1",
        reservaConfirmada: true,
        hospede: "Hóspede Um",
        entrada: "2026-12-01",
        saida: "2026-12-05",
        saidaConfirmadaEm: "2026-12-05",
        item: "Sofá manchado",
        detalhe: "Lavar ou trocar a capa",
        descricao: "Mancha grande no assento",
        midias: 0,
        pendencia: "aberta",
        situacao: "aberta",
        resolvida: false,
        resolucao: null,
      },
    ]);
    expect(r.lacunas).toEqual([]);
  });

  it("D02 foto, texto e resolução da mesma situação são uma ocorrência", async () => {
    const s = { situation_id: "s1" };
    const { r } = await run(
      base({
        reservation_records: [
          rec("a", { ...s, kind: "photo", body: null, task_id: null }),
          rec("b", s),
          rec("c", {
            ...s,
            is_resolution: true,
            body: "Capa trocada",
            created_at: "2026-12-06T10:00:00Z",
          }),
        ],
      }),
    );
    expect(r.ocorrencias).toHaveLength(1);
    expect(r.ocorrencias[0]).toMatchObject({
      midias: 1,
      item: "Sofá manchado",
      descricao: "Mancha grande no assento",
      situacao: "concluida",
      resolucao: "Capa trocada",
    });
  });

  it("D03 reserva de OUTRO imóvel nunca empresta hóspede nem datas", async () => {
    const { r } = await run(base({ property_reservations: [stay("r1", { property_id: "p2" })] }));
    expect(r.ocorrencias[0]).toMatchObject({
      hospede: null,
      entrada: null,
      saida: null,
      saidaConfirmadaEm: null,
    });
    expect(r.lacunas.join()).toContain("não pude confirmar");
  });

  it("D04 sem reserva ligada: nulo e lacuna dita", async () => {
    const { r } = await run(base({ reservation_records: [rec("a", { reservation_id: null })] }));
    expect(r.ocorrencias[0].hospede).toBeNull();
    expect(r.lacunas.join()).toContain("1 ocorrência(s) sem reserva ligada");
  });

  it("D18 check-out confirmado às 23h30 de Brasília e dano registrado às 22h caem no dia certo", async () => {
    const { r } = await run(
      base({
        reservation_records: [rec("a", { created_at: "2026-12-06T01:00:00Z" })],
        guest_arrival_status: [baixa("r1", { done_at: "2026-12-06T02:30:00Z" })],
      }),
      { de: "2026-12-05", ate: "2026-12-05" },
    );
    expect(r.ocorrencias[0]).toMatchObject({ data: "2026-12-05", saidaConfirmadaEm: "2026-12-05" });
  });

  it("não comparecimento ou baixa ainda pendente não contam como saída confirmada", async () => {
    for (const status of ["no_show", "pending"]) {
      const { r } = await run(base({ guest_arrival_status: [baixa("r1", { status })] }));
      expect(r.ocorrencias[0]).toMatchObject({ saida: "2026-12-05", saidaConfirmadaEm: null });
    }
  });

  it("D17 CPF e telefone no relato e no detalhe saem mascarados", async () => {
    const { r } = await run(
      base({
        reservation_records: [rec("a", { body: "CPF 123.456.789-09" })],
        tasks: [task("t1", "pending", { description: "Ligar para (45) 99999-1234" })],
      }),
    );
    expect(JSON.stringify(r)).not.toMatch(/123\.456\.789-09|99999-1234/);
  });
});

describe("7.2.5 · leitura que falha nunca vira ausência", () => {
  it.each(["erro", "nula"] as const)(
    "D05/D06 reservas ou check-outs com resposta %s",
    async (f) => {
      const semReservas = (await run(base(), {}, { property_reservations: f })).r;
      expect(semReservas.ocorrencias[0]).toMatchObject({
        item: "Sofá manchado",
        hospede: null,
        saida: null,
      });
      expect(semReservas.lacunas).toEqual([
        "não consegui ler as reservas: hóspede e datas não confirmados",
      ]);
      const semBaixas = (await run(base(), {}, { guest_arrival_status: f })).r;
      expect(semBaixas.ocorrencias[0]).toMatchObject({
        saida: "2026-12-05",
        saidaConfirmadaEm: null,
      });
      expect(semBaixas.lacunas.join()).toContain("baixa dos check-outs");
    },
  );

  it("D07 registros com resposta sem lista: falha de leitura, nunca 'nenhum dano'", async () => {
    const { r } = await run(base(), {}, { reservation_records: "nula" });
    expect(r.codigo).toBe("falha_leitura");
    expect(r).not.toHaveProperty("ocorrencias");
  });
});

describe("7.2.5 · situação", () => {
  const quatro = base({
    reservation_records: ["t1", "t2", "t3", "t4"].map((t, i) => rec(`a${i}`, { task_id: t })),
    // t4 não volta na leitura (sem acesso ou apagada)
    tasks: [task("t1"), task("t2", "done"), task("t3", "canceled")],
  });

  it("D08/D09/D10 arquivada e concluída fora das abertas; ilegível à parte, nunca escondida", async () => {
    const { r } = await run(quatro);
    expect(r.contagens).toEqual({ abertas: 1, concluidas: 1, arquivadas: 1, naoConfirmadas: 1 });
    expect(r.rankingImoveis).toEqual([
      { imovel: "Studio 101", propertyId: "p1", ocorrencias: 4, emAberto: 1, naoConfirmadas: 1 },
    ]);
    const abertas = (await run(quatro, { somente_em_aberto: true })).r;
    expect(abertas.ocorrencias.map((o: Row) => o.situacao)).toEqual(["aberta", "nao_confirmada"]);
    // as contagens continuam sendo do conjunto inteiro
    expect(abertas.contagens).toEqual(r.contagens);
  });
});

describe("7.2.5 · ajustes do parecer do GPT (25/12/2026)", () => {
  it.each([null, "", "blocked"])(
    "situação %j da pendência é não confirmada, nunca aberta",
    async (status) => {
      const { r } = await run(base({ tasks: [task("t1", "pending", { status })] }));
      expect(r.ocorrencias[0]).toMatchObject({
        pendencia: "nao_confirmada",
        situacao: "nao_confirmada",
      });
      expect(r.contagens).toEqual({ abertas: 0, concluidas: 0, arquivadas: 0, naoConfirmadas: 1 });
    },
  );

  it("reserva confirmada sem data de saída não é chamada de reserva não confirmada", async () => {
    const { r } = await run(base({ property_reservations: [stay("r1", { checkout_date: null })] }));
    expect(r.ocorrencias[0]).toMatchObject({
      reservaConfirmada: true,
      hospede: "Hóspede Um",
      saida: null,
    });
    expect(r.lacunas).toEqual(["1 ocorrência(s) com reserva sem data de saída gravada"]);
  });
});

describe("7.2.5 · período, tamanho e número de leituras", () => {
  it("D11 sem período lê todos os registros, inclusive os antigos", async () => {
    const { r } = await run(
      base({ reservation_records: [rec("a"), rec("b", { created_at: "2024-01-10T10:00:00Z" })] }),
    );
    expect(r.totalOcorrencias).toBe(2);
    expect(r.periodo).toEqual({ de: null, ate: null });
  });

  it("D12 só uma das pontas do período é recusado, sem ler nada", async () => {
    for (const args of [{ de: "2026-12-01" }, { ate: "2026-12-01" }]) {
      const { r, reads } = await run(base(), args);
      expect(r.erro).toMatch(/Período inválido/);
      expect(reads).toEqual([]);
    }
  });

  it("D13 acima do limite de leitura: sem total, contagem nem ranking", async () => {
    const { r } = await run(
      base({
        reservation_records: Array.from({ length: DAMAGE_READ_LIMIT + 1 }, (_, i) => rec(`a${i}`)),
      }),
    );
    expect(r).toMatchObject({
      truncado: true,
      totalOcorrencias: null,
      contagens: null,
      rankingImoveis: null,
    });
  });

  it("D14 a lista continua sem repetir nem pular, sempre abaixo do teto do resultado", async () => {
    const n = 130;
    const tables = base({
      reservation_records: Array.from({ length: n }, (_, i) =>
        rec(`a${i}`, { task_id: `t${i}`, reservation_id: `r${i}`, body: "x".repeat(400) }),
      ),
      tasks: Array.from({ length: n }, (_, i) =>
        task(`t${i}`, "pending", { title: `Item ${i}`, description: "y".repeat(400) }),
      ),
      property_reservations: Array.from({ length: n }, (_, i) => stay(`r${i}`)),
      guest_arrival_status: [],
    });
    const vistos: string[] = [];
    let inicio: number | null = null;
    for (let volta = 0; volta < 30; volta++) {
      const { r } = await run(tables, { a_partir_de: inicio });
      expect(JSON.stringify(r).length).toBeLessThan(20_000);
      vistos.push(...r.ocorrencias.map((o: Row) => String(o.item)));
      inicio = r.proximoInicio ?? null;
      if (inicio === null) break;
    }
    expect(vistos).toHaveLength(n);
    expect(new Set(vistos).size).toBe(n);
  });

  it("D15 leituras não crescem por ocorrência: 7 até 100 ligadas, e só mais um lote por tabela acima disso", async () => {
    const conta = async (n: number) => {
      const ids = Array.from({ length: n }, (_, i) => i);
      const { r, reads } = await run(
        base({
          reservation_records: ids.map((i) =>
            rec(`a${i}`, { task_id: `t${i}`, reservation_id: `r${i}` }),
          ),
          tasks: ids.map((i) => task(`t${i}`)),
          property_reservations: ids.map((i) => stay(`r${i}`)),
          guest_arrival_status: ids.map((i) => baixa(`r${i}`)),
        }),
      );
      expect(r.contagens.abertas).toBe(n);
      expect(r.lacunas).toEqual([]);
      return reads.length;
    };
    // M7.5.61: duas são da conferência com o cadastro, fixas
    expect(await conta(1)).toBe(7);
    expect(await conta(16)).toBe(7);
    expect(await conta(200)).toBe(10);
  });
});
