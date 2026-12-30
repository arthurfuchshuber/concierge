import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { AssistantToolContext } from "../tools.server";
import { buildAssistantTools } from "../tools.server";
import { buildReadOnlyAssistantTools } from "../tools-readonly.server";
import {
  classifyToolErrorMessage,
  fromDbError,
  hitLimit,
  normalizeToolResult,
  toolError,
  TRUNCATION_NOTE,
} from "../tool-errors";

// M7.1 Operational F1 (15/12/2026): contrato único de erro das ferramentas do Assistente do Painel.

type Row = Record<string, unknown>;
type Fail = { code?: string; message: string };
const RAW = "permission denied for table secret_internal_table (SQLSTATE 42P01) at relation";

// banco falso encadeável com erro injetável por tabela
function fakeDb(tables: Record<string, Row[]>, fail: Record<string, Fail> = {}) {
  return {
    rpc: (fn: string) =>
      Promise.resolve(fail[fn] ? { data: null, error: fail[fn] } : {
        data: fn === "listing_earnings" ? { denied: tables["denied"] ?? [], rows: tables[fn] ?? [] } : (tables[fn] ?? []),
        error: null,
      }),
    from(t: string) {
      let rows = [...(tables[t] ?? [])];
      const result = () => (fail[t] ? { data: null, error: fail[t] } : { data: rows, error: null });
      const q: Record<string, unknown> = {
        select: () => q,
        update: () => q,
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

function ctx(tables: Record<string, Row[]>, fail: Record<string, Fail> = {}): AssistantToolContext {
  return {
    supabase: fakeDb(tables, fail),
    userId: "u1",
    propertyIds: ["p1", "p2"],
    prepared: { current: null },
  } as unknown as AssistantToolContext;
}

const all = (c: AssistantToolContext) => buildAssistantTools(c);
const run = (c: AssistantToolContext, name: string, args: Record<string, unknown>) =>
  all(c)
    .find((t) => t.name === name)!
    .execute(args) as Promise<Record<string, unknown>>;
const runRo = (c: AssistantToolContext, name: string, args: Record<string, unknown>) =>
  buildReadOnlyAssistantTools(c)
    .find((t) => t.name === name)!
    .execute(args) as Promise<Record<string, unknown>>;

const PROPS = [
  { id: "p1", name: "Studio 101", city: "Foz" },
  { id: "p2", name: "Studio 102", city: "Foz" },
];

describe("fromDbError: nunca expõe a mensagem do banco", () => {
  it.each([
    ["42501", "sem_permissao"],
    ["PGRST301", "sem_permissao"],
    ["PGRST116", "indeterminado"],
    ["23505", "estado_atual_impede"],
    ["23503", "dados_invalidos"],
    ["22P02", "dados_invalidos"],
    ["XX000", "falha_leitura"],
    [undefined, "falha_leitura"],
  ])("código %s → %s", (code, esperado) => {
    const e = fromDbError({ code, message: RAW }, "leitura");
    expect(e.codigo).toBe(esperado);
    expect(JSON.stringify(e)).not.toContain("secret_internal_table");
    expect(e.orientacao.length).toBeGreaterThan(20);
  });

  it("gravação desconhecida → falha_gravacao com 'nada foi salvo'", () => {
    const e = fromDbError({ code: "XX000", message: RAW }, "gravacao", "a preferência");
    expect(e.codigo).toBe("falha_gravacao");
    expect(e.orientacao).toMatch(/NADA foi salvo/);
  });

  it("PGRST116 não vira 'não existe'", () => {
    const e = fromDbError({ code: "PGRST116", message: RAW }, "leitura", "a reserva");
    expect(e.erro).not.toMatch(/não existe|inexistente/);
    expect(e.orientacao).toMatch(/Não conclua que o dado não existe/);
  });
});

describe("classificação dos textos que as ferramentas já devolvem", () => {
  // Toda frase fixa `erro: "..."` das ferramentas precisa cair numa família conhecida (nunca 'indeterminado').
  const dir = join(__dirname, "..");
  const files = readdirSync(dir).filter((f) => /^tools.*\.ts$|^tool-timeout\.ts$/.test(f));
  const msgs = new Set<string>();
  for (const f of files) {
    const src = readFileSync(join(dir, f), "utf8");
    for (const m of src.matchAll(/erro:\s*"([^"]+)"/g)) msgs.add(m[1]);
    for (const m of src.matchAll(/export const (MSG_[A-Z_]+) =\s*"([^"]+)"/g)) msgs.add(m[2]);
  }

  it("encontra as frases (sanidade do varredor)", () => {
    expect(msgs.size).toBeGreaterThan(40);
  });

  it("nenhuma frase fixa fica indeterminada", () => {
    const soltas = [...msgs].filter((m) => classifyToolErrorMessage(m) === "indeterminado");
    expect(soltas).toEqual([]);
  });

  it.each([
    ["Você não tem acesso a esse imóvel.", "sem_permissao"],
    ["Imóvel fora do alcance desta pessoa (ou inexistente).", "fora_do_alcance"],
    ["Pendência não encontrada ou sem acesso.", "fora_do_alcance"],
    ["Nenhuma pendência casa com esse filtro.", "fora_do_alcance"],
    ["Período inválido: use YYYY-MM-DD, com 'de' não depois de 'ate'.", "dados_invalidos"],
    ["Essa pendência já está arquivada.", "estado_atual_impede"],
    ["Desligar a reserva instantânea só é possível no Airbnb.", "regra_de_negocio"],
    ["O serviço de clima não respondeu agora.", "servico_externo"],
    ["Não consegui ler as reservas agora.", "falha_leitura"],
    ["Não consegui guardar o arquivo agora. Tente de novo em instantes.", "falha_gravacao"],
    ["tempo_esgotado", "tempo_esgotado"],
    ["algo que ninguém previu", "indeterminado"],
  ])("%s → %s", (msg, code) => {
    expect(classifyToolErrorMessage(msg)).toBe(code);
  });
});

describe("normalizeToolResult", () => {
  it("resultado sem erro passa intacto (mesma referência)", () => {
    const ok = { total: 1, itens: [] };
    expect(normalizeToolResult(ok)).toBe(ok);
    const arr = [1, 2];
    expect(normalizeToolResult(arr)).toBe(arr);
    expect(normalizeToolResult(null)).toBe(null);
  });

  it("erro ganha codigo, recuperavel e orientacao; orientação própria é preservada", () => {
    const a = normalizeToolResult({ erro: "Não consegui ler os imóveis agora." }) as Record<
      string,
      unknown
    >;
    expect(a).toMatchObject({ codigo: "falha_leitura", recuperavel: true });
    expect(String(a.orientacao)).toMatch(/Nunca trate como 'não existe'/);
    const b = normalizeToolResult({
      erro: "Imóvel fora do alcance desta pessoa (ou inexistente).",
      orientacao: "própria",
    }) as Record<string, unknown>;
    expect(b).toMatchObject({ codigo: "fora_do_alcance", orientacao: "própria" });
  });

  it("codigo já definido pela ferramenta vence a classificação do texto", () => {
    const r = normalizeToolResult(toolError("indeterminado", "Não consegui ler tudo.")) as Record<
      string,
      unknown
    >;
    expect(r.codigo).toBe("indeterminado");
  });

  it("resultado de prazo esgotado ganha o código", () => {
    const r = normalizeToolResult({
      erro: "tempo_esgotado",
      ferramenta: "agenda",
      orientacao: "x",
    }) as Record<string, unknown>;
    expect(r).toMatchObject({ codigo: "tempo_esgotado", recuperavel: true, orientacao: "x" });
  });
});

describe("nenhuma mensagem crua do banco nas ferramentas", () => {
  it("o código-fonte não devolve error.message ao modelo", () => {
    const dir = join(__dirname, "..");
    const hits = readdirSync(dir)
      .filter((f) => /^tools.*\.ts$/.test(f))
      .flatMap((f) =>
        readFileSync(join(dir, f), "utf8")
          .split("\n")
          .filter((l) => /erro:\s*[a-zA-Z_.]*error\??\.message/.test(l))
          .map((l) => `${f}: ${l.trim()}`),
      );
    expect(hits).toEqual([]);
  });

  it("listar_pendencias com falha do banco devolve falha_leitura sem o texto do banco", async () => {
    const r = await run(
      ctx({ tasks: [] }, { tasks: { code: "XX000", message: RAW } }),
      "listar_pendencias",
      {
        propertyId: null,
        situacao: "todas",
        busca: null,
      },
    );
    expect(r.codigo).toBe("falha_leitura");
    expect(JSON.stringify(r)).not.toContain("secret_internal_table");
  });

  it("listar_pendencias sem permissão (42501) devolve sem_permissao", async () => {
    const r = await run(
      ctx({ tasks: [] }, { tasks: { code: "42501", message: RAW } }),
      "listar_pendencias",
      {
        propertyId: null,
        situacao: "todas",
        busca: null,
      },
    );
    expect(r.codigo).toBe("sem_permissao");
  });

  it("definir_confirmacao_automatica com falha de gravação diz que nada foi salvo", async () => {
    const r = await run(
      ctx({ profiles: [] }, { profiles: { code: "XX000", message: RAW } }),
      "definir_confirmacao_automatica",
      { ativa: true },
    );
    expect(r.codigo).toBe("falha_gravacao");
    expect(JSON.stringify(r)).not.toContain("secret_internal_table");
  });

  it("reservas_do_imovel com falha do banco devolve falha_leitura", async () => {
    const r = await run(
      ctx({ property_reservations: [] }, { property_reservations: { message: RAW } }),
      "reservas_do_imovel",
      { propertyId: "p1", diasAtras: null, diasAFrente: null },
    );
    expect(r.codigo).toBe("falha_leitura");
  });
});

describe("falha de leitura não vira 'nada encontrado'", () => {
  it("listar_imoveis com busca: falha na leitura ≠ 'nada parecido'", async () => {
    const r = await run(ctx({}, { properties: { message: RAW } }), "listar_imoveis", {
      busca: "studio",
    });
    expect(r.codigo).toBe("falha_leitura");
    expect(r.orientacao).not.toMatch(/Nada parecido/);
  });

  it("listar_imoveis sem busca: falha na leitura ≠ lista vazia", async () => {
    const r = await run(ctx({}, { properties: { message: RAW } }), "listar_imoveis", {
      busca: null,
    });
    expect(r.codigo).toBe("falha_leitura");
    expect(r.imoveis).toBeUndefined();
  });

  it("ação em lote de pendências: falha na leitura ≠ 'nenhuma pendência casa'", async () => {
    const r = await run(
      ctx({ properties: PROPS }, { tasks: { message: RAW } }),
      "preparar_acao_em_lote_pendencias",
      { acao: "arquivar", busca: "lâmpada", imovel: null },
    );
    expect(r.codigo).toBe("falha_leitura");
  });

  it("criar pendência em lote: sem ler as abertas, não prepara (risco de duplicar)", async () => {
    const c = ctx({ properties: PROPS }, { tasks: { message: RAW } });
    const r = await run(c, "preparar_criar_pendencia_em_lote", {
      titulo: "Trocar filtro",
      descricao: null,
      categoria: "maintenance",
      prioridade: "medium",
      prazo: null,
      recorrenciaDias: null,
      mostrarNaLimpeza: null,
      busca: null,
      incluirDuplicados: false,
    });
    expect(r.codigo).toBe("falha_leitura");
    expect((c as unknown as { prepared: { current: unknown } }).prepared.current).toBeNull();
  });

  it("arquivar pendência: falha na leitura ≠ 'não encontrada'", async () => {
    const r = await run(ctx({}, { tasks: { message: RAW } }), "preparar_arquivar_pendencia", {
      taskId: "t1",
      acao: "arquivar",
    });
    expect(r.codigo).toBe("falha_leitura");
  });
});

describe("resultado cortado pelo limite de leitura", () => {
  it("hitLimit", () => {
    expect(hitLimit([1, 2, 3], 3)).toBe(true);
    expect(hitLimit([1, 2], 3)).toBe(false);
    expect(hitLimit(null, 3)).toBe(false);
  });

  it("listar_pendencias com mais de uma página dá o total real e onde continuar (F9)", async () => {
    const tasks = Array.from({ length: 45 }, (_, i) => ({
      id: `t${i}`,
      title: `T${i}`,
      property_id: "p1",
      status: "pending",
    }));
    const r = await run(ctx({ tasks }), "listar_pendencias", {
      propertyId: null,
      situacao: "todas",
      busca: null,
    });
    expect(r).toMatchObject({ total: 45, proximoInicio: 40 });
    expect(r.itens).toHaveLength(40);
    expect(r.truncado).toBeUndefined();
  });

  it("listar_pendencias abaixo do limite não marca truncado", async () => {
    const r = await run(
      ctx({ tasks: [{ id: "t1", title: "x", property_id: "p1", status: "pending" }] }),
      "listar_pendencias",
      { propertyId: null, situacao: "todas", busca: null },
    );
    expect(r.truncado).toBeUndefined();
  });

  it("ação em lote sem achar nada nas 500 primeiras vira indeterminado, não 'nenhuma'", async () => {
    const tasks = Array.from({ length: 500 }, (_, i) => ({
      id: `t${i}`,
      title: `Outra ${i}`,
      property_id: "p1",
      status: "pending",
    }));
    const r = await run(ctx({ tasks, properties: PROPS }), "preparar_acao_em_lote_pendencias", {
      acao: "arquivar",
      busca: "lâmpada",
      imovel: null,
    });
    expect(r.codigo).toBe("indeterminado");
  });
});

describe("conciliação financeira: livro-caixa ilegível não some em silêncio", () => {
  const reservas = [
    {
      id: "r1",
      property_id: "p1",
      checkin_date: "2026-12-02",
      checkout_date: "2026-12-04",
      status: "confirmed",
      source: "channex",
      amount: 500,
      ota_commission: 50,
      cleaning_fee: 80,
      cohost_payout: null,
      host_net_payout: 450,
    },
  ];

  it("falha no livro-caixa gera aviso e impede 'fecha sem discrepância'", async () => {
    const r = await runRo(
      ctx({ property_reservations: reservas }, { owner_ledger_entries: { message: RAW } }),
      "conciliar_financeiro_imovel",
      { propertyId: "p1", de: "2026-12-01", ate: "2026-12-31", taxaGestaoPct: null },
    );
    expect(r.avisos).toEqual(["não consegui ler o livro-caixa: despesas não incluídas"]);
    expect(r.fechaSemDiscrepancia).toBe(false);
  });

  it("casa com anúncio gêmeo: cada anúncio com o faturamento dele; sem leitura ou sem permissão, nunca responde zero", async () => {
    const args = { propertyId: "p1", de: "2026-12-01", ate: "2026-12-31", taxaGestaoPct: 0 };
    const l = {
      channel: "airbnb",
      property_id: "p1",
      listing_id: "1",
      listing_title: "Casa Principal",
      is_twin: false,
      month: "2026-12",
      state: "received",
      currency: "BRL",
      codes: ["c1"],
      host_unknown: [],
      reservation_ids: [],
      net: 500,
      host: 500,
      cohost: 0,
      channel_fee: 50,
      cleaning_fee: 0,
      extras: 0,
      estimated_splits: 0,
    };
    const twin = { ...l, listing_id: "9", listing_title: "Casa Gêmea", is_twin: true, net: 200, host: 200 };
    const usd = { ...l, currency: "USD", net: 9 };
    const tables = { property_reservations: reservas, listing_earnings: [twin, l, usd] };
    const r = await runRo(ctx(tables), "conciliar_financeiro_imovel", args);
    expect(r.porAnuncio).toMatchObject([
      { anuncio: "Casa Principal", gemeo: false, totais: { faturamentoBruto: 550 } },
      { anuncio: "Casa Gêmea", gemeo: true, totais: { faturamentoBruto: 250 } },
    ]);
    expect(r.totais).toMatchObject({ faturamentoBruto: 800, liquidoPagoPeloCanal: 700 });
    expect(r.porMes).toMatchObject([{ mes: "2026-12", bruto: 800 }]);
    expect(r.avisos).toEqual([expect.stringContaining("USD")]);

    const incompleto = await runRo(
      ctx({ ...tables, listing_earnings: [l, { ...l, state: "unrecorded", codes: ["c2"], net: 70 }] }),
      "conciliar_financeiro_imovel",
      args,
    );
    expect(incompleto).toMatchObject({
      totais: { liquidoPagoPeloCanal: 500 },
      semRegistroNoExtrato: { estadias: 1, liquido: 70 },
      totaisCompletos: false,
      fechaSemDiscrepancia: false,
      avisos: [expect.stringContaining("sem registro no extrato")],
    });

    const consolidado = { ...args, imovel_ids: null };
    for (const [tool, a] of [
      ["conciliar_financeiro_imovel", args],
      ["conciliar_financeiro_consolidado", consolidado],
    ] as const) {
      const falha = await runRo(ctx(tables, { listing_earnings: { message: RAW } }), tool, a);
      expect(falha.codigo).toBe("falha_leitura");
      expect(JSON.stringify(falha)).not.toContain("secret_internal_table");
      const ids = tool === "conciliar_financeiro_imovel" ? ["p1"] : ["p1", "p2"];
      const semPermissao = await runRo(ctx({ denied: ids as unknown as Row[] }), tool, a);
      expect(semPermissao.codigo).toBe("sem_permissao");
    }
  });

  it("falha nas reservas devolve falha_leitura do contrato", async () => {
    const r = await runRo(
      ctx({}, { property_reservations: { code: "42501", message: RAW } }),
      "conciliar_financeiro_imovel",
      { propertyId: "p1", de: "2026-12-01", ate: "2026-12-31", taxaGestaoPct: null },
    );
    expect(r.codigo).toBe("sem_permissao");
    expect(JSON.stringify(r)).not.toContain("secret_internal_table");
  });

  it("consolidado com 5000 reservas marca truncado", async () => {
    const muitas = Array.from({ length: 5000 }, (_, i) => ({ ...reservas[0], id: `r${i}` }));
    const r = await runRo(
      ctx({ property_reservations: muitas, owner_ledger_entries: [], properties: PROPS }),
      "conciliar_financeiro_consolidado",
      { de: "2026-12-01", ate: "2026-12-31", imovel_ids: null, taxaGestaoPct: null },
    );
    expect(r.truncado).toBe(true);
    expect(r.avisos).toContain(TRUNCATION_NOTE);
  });
});

describe("leituras secundárias (ajuste do parecer de 15/12)", () => {
  const reserva = [
    {
      id: "r1",
      property_id: "p1",
      checkin_date: "2026-12-02",
      checkout_date: "2026-12-04",
      guest_hint: "Ana",
    },
  ];
  const base = {
    property_reservations: reserva,
    properties: PROPS,
    reservation_records: [],
    tasks: [],
    owner_ledger_entries: [],
  };
  const args = { reservationId: "r1", motivo: "sofá", valorReivindicado: null };

  it("dossiê: falha nos registros devolve erro, não 'estado não comprovado'", async () => {
    const r = await runRo(
      ctx(base, { reservation_records: { message: RAW } }),
      "compilar_dossie_disputa",
      args,
    );
    expect(r.codigo).toBe("falha_leitura");
    expect(JSON.stringify(r)).not.toContain("não comprovado");
  });

  it("dossiê: falha nas despesas vira lacuna de leitura, não 'sem despesa'", async () => {
    const r = await runRo(
      ctx(base, { owner_ledger_entries: { message: RAW } }),
      "compilar_dossie_disputa",
      args,
    );
    const lacunas = r.lacunas as string[];
    expect(lacunas).toContain("não consegui ler as despesas do período: seção não confirmada");
    expect(lacunas.some((l) => l.startsWith("sem despesa"))).toBe(false);
    expect(r.completo).toBe(false);
  });

  it("dossiê: falha nas pendências vira lacuna de leitura", async () => {
    const r = await runRo(ctx(base, { tasks: { message: RAW } }), "compilar_dossie_disputa", args);
    expect(r.lacunas).toContain("não consegui ler as pendências da estadia: seção não confirmada");
    expect(r.completo).toBe(false);
  });

  it("dossiê sem falha não marca incompleto", async () => {
    const r = await runRo(ctx(base), "compilar_dossie_disputa", args);
    expect(r.completo).toBeUndefined();
    expect((r.lacunas as string[]).some((l) => l.startsWith("não consegui"))).toBe(false);
  });

  it("status do Airbnb: falha nas contas devolve erro, não 'zero contas'", async () => {
    const r = await runRo(
      ctx({ airbnb_accounts: [] }, { airbnb_accounts: { message: RAW } }),
      "consultar_status_channex",
      {},
    );
    expect(r.codigo).toBe("falha_leitura");
    expect(r.resumo).toBeUndefined();
  });

  it("status do Airbnb: falha nos anúncios deixa a contagem como não confirmada", async () => {
    const r = await runRo(
      ctx(
        { airbnb_accounts: [{ id: "a1", status: "active", disconnected_at: null }] },
        { property_listing_raw_data: { message: RAW } },
      ),
      "consultar_status_channex",
      {},
    );
    expect(r.resumo).toMatchObject({ contasAtivas: 1, anuncios: null, anunciosComIaLigada: null });
    expect(r.lacunas).toEqual([
      "não consegui ler os anúncios: contagem de anúncios não confirmada",
    ]);
  });
});
