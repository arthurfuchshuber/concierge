import type { EarningsRow } from "@/lib/listing-earnings";
import { describe, expect, it, vi } from "vitest";
import { readStatementSummary } from "@/lib/public-api/read.server";
import {
  compareStatement,
  monthlyTotals,
  parseAirbnbStatementCsv,
  StatementFileError,
  type StoredLine,
} from "@/lib/channel-statement-file.server";
import {
  importAirbnbStatement,
  recordPayoutNotice,
  type StatementDb,
} from "@/lib/channel-statement.server";

/** Extrato dos canais: leitura do arquivo do Airbnb, conferência, importação repetida e aviso automático. Dados fictícios. */
const HEADER =
  "\uFEFFData,Disponível por data,Tipo,Código de confirmação,Status da reserva,Data de início,Data de término,Noites,Hóspede,Anúncio,Informações,Moeda,Valor,Pago,Taxa de serviço,Taxa de limpeza,Ganhos brutos";
const CSV = [
  HEADER,
  '05/10/2026,05/17/2026,Payout,,,,,,,,"Transferir para Fulano",BRL,,"1.250,50",,,',
  '05/10/2026,,Reserva,HMAAAAAAA1,,05/09/2026,05/12/2026,3,Ana,Casa Principal,,BRL,"1.000,50",,30.00,100.00,1030.50',
  "05/10/2026,,Cota do coanfitrião,HMAAAAAAA1,,05/09/2026,05/12/2026,3,Ana,Casa Principal,,BRL,-150.00,,,,",
  "05/11/2026,,Reserva,HMAAAAAAA2,,05/10/2026,05/12/2026,2,Bia,Casa Principal,,BRL,200.00,,,,",
  "05/11/2026,,Reserva,HMAAAAAAA2,,05/10/2026,05/12/2026,2,Bia,Casa Principal,,BRL,200.00,,,,",
  "06/01/2026,,Tipo Que Não Existia,,,,,,,,,BRL,-10.10,,,,",
].join("\n");

type Row = Record<string, unknown>;
/** Banco mínimo em memória: insere uma vez por chave, como o `on conflict do nothing`. */
function fakeDb(tables: Record<string, Row[]>): StatementDb & { tables: Record<string, Row[]> } {
  return {
    tables,
    // Dublê da função do banco (a real é testada em extrato-dos-canais.db.test.ts): acrescenta o que falta.
    rpc: async (_fn: string, a: Record<string, unknown>) => {
      const rows = (tables["channel_statement_entries"] ??= []);
      for (const l of a["p_lines"] as Row[])
        if (!rows.some((x) => x["line_key"] === l["line_key"]))
          rows.push({
            ...l,
            account_owner_id: a["p_owner"],
            channel: a["p_channel"],
            profile_key: a["p_profile_key"],
            source: "file",
          });
      return { data: null, error: null };
    },
    from(table: string) {
      const rows = (tables[table] ??= []);
      let picked = rows;
      const q = {
        select: () => q,
        order: () => q,
        limit: (n: number) => ((picked = picked.slice(0, n)), q),
        eq: (k: string, v: unknown) => ((picked = picked.filter((r) => r[k] === v)), q),
        gte: () => q,
        lte: () => q,
        in: (k: string, v: unknown[]) => ((picked = picked.filter((r) => v.includes(r[k]))), q),
        gt: (k: string, v: number) => ((picked = picked.filter((r) => Number(r[k]) > v)), q),
        range: async (a: number, b: number) => ({ data: picked.slice(a, b + 1), error: null }),
        maybeSingle: async () => ({ data: picked[0] ?? null, error: null }),
        single: async () => ({ data: picked[0], error: null }),
        insert: (row: Row) => (rows.push({ id: "imp", ...row }), q),
        upsert: async (list: Row[]) => {
          for (const r of list)
            if (
              !rows.some(
                (x) => x["line_key"] === r["line_key"] && x["profile_key"] === r["profile_key"],
              )
            )
              rows.push(r);
          return { error: null };
        },
        then: (ok: (v: unknown) => unknown) =>
          Promise.resolve({ data: picked, error: null }).then(ok),
      };
      return q;
    },
  };
}
const input = { accountOwnerId: "o", profileKey: "1", profileLabel: "Perfil", csv: CSV };

describe("leitura do arquivo", () => {
  const lines = parseAirbnbStatementCsv(CSV);

  it("guarda todas as linhas, com a original inteira, e nenhum tipo é descartado", () => {
    expect(lines.map((l) => l.entry_type)).toEqual([
      "bank_transfer",
      "reservation",
      "cohost_share",
      "reservation",
      "reservation",
      "other",
    ]);
    expect(lines[1]).toMatchObject({
      entry_date: "2026-05-10",
      amount: 1000.5,
      service_fee: 30,
      cleaning_fee: 100,
      nights: 3,
      listing_title: "Casa Principal",
    });
    expect(lines[1]!.raw).toMatchObject({ Data: "05/10/2026", Hóspede: "Ana", Valor: "1.000,50" });
  });

  it("linhas idênticas no mesmo arquivo continuam sendo duas", () => {
    expect(lines[3]!.line_key).not.toBe(lines[4]!.line_key);
  });

  it("total do mês soma tudo menos a transferência bancária", () => {
    expect(lines[0]).toMatchObject({ amount: null, transferred_amount: 1250.5 });
    expect(monthlyTotals(lines)).toEqual({ "2026-05 BRL": 1250.5, "2026-06 BRL": -10.1 });
  });

  it("para em data de outro formato, linha sem valor ou arquivo errado, em vez de adivinhar", () => {
    expect(() => parseAirbnbStatementCsv(CSV.replace("06/01/2026", "31/12/2026"))).toThrow(
      StatementFileError,
    );
    expect(() => parseAirbnbStatementCsv(CSV.replace("-10.10", ""))).toThrow(/sem valor/);
    expect(() => parseAirbnbStatementCsv("a,b\n1,2")).toThrow(StatementFileError);
  });
});

describe("prova de período inteiro", () => {
  const covers = { from: "2026-05-01", to: "2026-05-31", totals: { BRL: 1250.5 } };
  it("aceita só quando a soma das linhas é o total do canal, moeda por moeda", async () => {
    expect(
      await importAirbnbStatement(fakeDb({}), { ...input, coverage: covers, dryRun: true }),
    ).toMatchObject({ coverage_proven: true });
    for (const totals of [{ BRL: 1250.51 }, { USD: 1250.5 }, { BRL: 1250.5, USD: 1 }, {}]) {
      await expect(
        importAirbnbStatement(fakeDb({}), {
          ...input,
          coverage: { ...covers, totals: totals as Record<string, number> },
        }),
      ).rejects.toThrow(StatementFileError);
    }
  });

  it("a ordem das linhas no arquivo não muda a identidade delas", () => {
    const [head, ...rows] = CSV.split("\n");
    const keys = (csv: string) =>
      parseAirbnbStatementCsv(csv)
        .map((l) => l.line_key)
        .sort();
    expect(keys([head, ...rows.reverse()].join("\n"))).toEqual(keys(CSV));
  });
});

describe("conferência", () => {
  const file = parseAirbnbStatementCsv(CSV);
  const stored = (o: Partial<StoredLine>): StoredLine => ({
    line_key: "x",
    source: "notice",
    entry_date: "2026-05-10",
    entry_type: "reservation",
    confirmation_code: "HMAAAAAAA1",
    currency: "BRL",
    amount: 1000.5,
    ...o,
  });

  it("aviso igual ao arquivo não é diferença; valor diferente ou ausente é apontado", () => {
    expect(compareStatement(file, [stored({})]).differences).toEqual([]);
    expect(compareStatement(file, [stored({ amount: 990 })]).differences).toMatchObject([
      { kind: "notice_amount", statement_amount: 990, file_amount: 1000.5 },
    ]);
    expect(
      compareStatement(file, [stored({ confirmation_code: "HMZZZZZZZ9" })]).differences,
    ).toMatchObject([{ kind: "notice_not_in_file" }]);
  });

  it("linha que o extrato tem e o arquivo não traz é apontada só dentro do período do arquivo", () => {
    expect(compareStatement(file, [stored({ source: "file" })]).differences).toMatchObject([
      { kind: "not_in_file" },
    ]);
    expect(
      compareStatement(file, [stored({ source: "file", entry_date: "2025-01-01" })]).differences,
    ).toEqual([]);
  });
});

describe("importação", () => {
  it("só conferir não grava; repetir o mesmo arquivo não cria nada", async () => {
    const db = fakeDb({});
    expect(await importAirbnbStatement(db, { ...input, dryRun: true })).toMatchObject({
      lines_total: 6,
      lines_new: 6,
      unknown_types: ["Tipo Que Não Existia"],
    });
    expect(db.tables["channel_statement_entries"]).toHaveLength(0);
    await importAirbnbStatement(db, input);
    expect(db.tables["channel_statement_entries"]).toHaveLength(6);
    expect(await importAirbnbStatement(db, input)).toMatchObject({ lines_new: 0, differences: [] });
    expect(db.tables["channel_statement_entries"]).toHaveLength(6);
  });
});

describe("aviso automático de pagamento", () => {
  const seed = () =>
    fakeDb({
      properties: [{ id: "p", owner_id: "o" }],
      channel_statement: [
        {
          account_owner_id: "o",
          channel: "airbnb",
          source: "file",
          property_id: "p",
          entry_type: "reservation",
          amount: 10,
          profile_key: "dono",
          profile_label: "Dono",
        },
        {
          account_owner_id: "o",
          channel: "airbnb",
          source: "file",
          property_id: "p",
          entry_type: "cohost_share",
          amount: 2,
          profile_key: "gestor",
          profile_label: "Gestor",
        },
      ],
    });
  const notice = {
    propertyId: "p",
    code: "HMAAAAAAA1",
    netTotal: 1000,
    cohostPayout: 200,
    paidOut: 800,
    currency: "BRL",
    stayStart: null,
    stayEnd: null,
    nowMs: Date.parse("2026-12-21T01:00:00Z"),
  };

  it("vira linhas provisórias nos dois perfis, no dia de Brasília, e repetir não soma de novo", async () => {
    const db = seed();
    await recordPayoutNotice(db, notice);
    await recordPayoutNotice(db, notice);
    const rows = db.tables["channel_statement_entries"]!;
    expect(
      rows.map((r) => [
        r["profile_key"],
        r["entry_type"],
        r["amount"],
        r["entry_date"],
        r["source"],
      ]),
    ).toEqual([
      ["dono", "reservation", 1000, "2026-12-20", "notice"],
      ["dono", "cohost_share", -200, "2026-12-20", "notice"],
      ["gestor", "cohost_share", 200, "2026-12-20", "notice"],
    ]);
  });

  it("sai com o nome do anúncio da reserva: o gêmeo nunca vira o principal, e sem prova fica sem nome", async () => {
    const titles = async (extra: Record<string, Row[]>) => {
      const db = seed();
      Object.assign(db.tables, extra);
      await recordPayoutNotice(db, notice);
      return [...new Set(db.tables["channel_statement_entries"]!.map((r) => r["listing_title"]))];
    };
    const reservation = {
      channel_statement_reservations: [
        { account_owner_id: "o", confirmation_code: "HMAAAAAAA1", reservation_id: "r" },
      ],
    };
    const file = { account_owner_id: "o", channel: "airbnb", source: "file", amount: 0 };
    const twin = { channel_reservation_listing: [{ reservation_id: "r", listing_id: "9" }] };
    expect(
      await titles({
        ...reservation,
        ...twin,
        channel_statement: [
          { ...file, listing_id: "1", listing_title: "Casa Principal" },
          { ...file, listing_id: "9", listing_title: "Casa Gêmea" },
        ],
      }),
    ).toEqual(["Casa Gêmea"]);
    // Anúncio que ainda não apareceu em arquivo: o nome público vem do cadastro do canal, sem o prefixo interno.
    expect(
      await titles({
        ...reservation,
        ...twin,
        channex_raw_records: [
          {
            entity_type: "channel_listing",
            channex_id: "9",
            payload: { title: "45 Fulano · Casa Gêmea" },
          },
        ],
      }),
    ).toEqual(["Casa Gêmea"]);
    expect(
      await titles({
        ...reservation,
        channel_reservation_listing: [{ reservation_id: "r", listing_id: null }],
      }),
    ).toEqual([null]);
    expect(await titles({})).toEqual([null]);
  });

  it("erro de leitura em qualquer consulta do nome: aviso gravado sem nome, sem tentar a fonte seguinte", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const sources = [
      "channel_statement_reservations",
      "channel_reservation_listing",
      "channel_statement",
      "channex_raw_records",
    ];
    for (const [i, broken] of sources.entries()) {
      warn.mockClear();
      const db = seed();
      Object.assign(db.tables, {
        channel_statement_reservations: [
          { account_owner_id: "o", confirmation_code: "HMAAAAAAA1", reservation_id: "r" },
        ],
        channel_reservation_listing: [{ reservation_id: "r", listing_id: "9" }],
        channex_raw_records: [
          { entity_type: "channel_listing", channex_id: "9", payload: { title: "Casa Gêmea" } },
        ],
      });
      const asked: string[] = [];
      let naming = false;
      const from = (table: string) => {
        naming ||= table === sources[0];
        if (!naming || !sources.includes(table)) return db.from(table);
        asked.push(table);
        if (table !== broken) return db.from(table);
        const failed = { data: null, error: { message: "falhou" } };
        const q: Record<string, unknown> = {
          then: (ok: (v: unknown) => unknown) => Promise.resolve(failed).then(ok),
        };
        for (const k of ["select", "eq", "order", "limit", "maybeSingle"]) q[k] = () => q;
        return q;
      };
      await recordPayoutNotice({ from }, notice);
      const saved = db.tables["channel_statement_entries"]!;
      expect(saved.length).toBeGreaterThan(0);
      expect(saved.every((r) => r["listing_title"] === null)).toBe(true);
      expect(asked).toEqual(sources.slice(0, i + 1));
      expect(warn).toHaveBeenCalledOnce();
    }
    warn.mockRestore();
  });

  it("divisão que não fecha com o depósito não é inventada; sem valor pago, nada é gravado", async () => {
    const db = seed();
    await recordPayoutNotice(db, { ...notice, cohostPayout: 50 });
    expect(db.tables["channel_statement_entries"]!.map((r) => r["amount"])).toEqual([800]);
    expect(await recordPayoutNotice(db, { ...notice, paidOut: null })).toBe(0);
  });
});

describe("resumo da API: canal, anúncio isolado e total do proprietário", () => {
  const month = {
    account_owner_id: "o",
    channel: "airbnb",
    profile_key: "1",
    profile_label: "Perfil",
    month: "2026-05-01",
    currency: "BRL",
    entry_type: "reservation",
    property_basis: "listing",
    lines: 1,
    amount_to_confirm: 0,
  };
  const earning = (o: Partial<EarningsRow>): EarningsRow => ({
    channel: "airbnb",
    property_id: "p",
    listing_id: "1",
    listing_title: "Casa",
    is_twin: false,
    month: "2026-05",
    state: "received",
    currency: "BRL",
    codes: ["r1"],
    host_unknown: [],
    net: 0,
    host: 0,
    cohost: 0,
    channel_fee: 0,
    cleaning_fee: 0,
    extras: 0,
    estimated_splits: 0,
    ...o,
  });
  const twin = { listing_id: "9", listing_title: "Gêmea", is_twin: true };
  const calls: Array<Record<string, unknown>> = [];
  const read = (q: object = {}, denied: string[] = []) => {
    const db = fakeDb({
      channel_statement_monthly: [
        // O arquivo do coanfitrião não foi importado: no perfil do anfitrião a cota só aparece saindo.
        {
          ...month,
          property_id: "p",
          listing_id: "1",
          listing_key: "casa",
          listing_title: "Casa",
          amount: 100.1,
        },
        {
          ...month,
          property_id: "p",
          listing_id: "1",
          listing_key: "casa",
          listing_title: "Casa",
          entry_type: "cohost_share",
          amount: -40.2,
        },
        {
          ...month,
          property_id: null,
          listing_id: null,
          listing_key: "outra",
          listing_title: "Outra",
          property_basis: "none",
          amount: 5,
        },
      ],
      properties: [{ id: "p", owner_id: "o", owner_contact_id: "dono" }],
      property_owners: [{ id: "dono", account_owner_id: "o", name: "Dono", trade_name: null }],
    });
    const rows = [
      earning({ net: 100.1, host: 59.9, cohost: 40.2, channel_fee: 20 }),
      earning({ month: "2026-06", state: "to_confirm", net: 10, host: 10 }),
      earning({ month: "2026-06", state: "scheduled", net: 77, host: 70, cohost: 7 }),
      earning({ ...twin, codes: ["r2"], net: 30.2, host: 30.2 }),
      earning({ ...twin, codes: ["r3"], state: "unrecorded", net: 500, host: 500 }),
    ];
    return readStatementSummary(
      {
        from: db.from,
        rpc: async (_fn: string, args: Record<string, unknown>) => {
          calls.push(args);
          return { data: { denied, rows }, error: null };
        },
      },
      { ownerId: "o", propertyIds: null } as unknown as Parameters<typeof readStatementSummary>[1],
      {
        from: "2026-05-10",
        to: "2026-06-05",
        channel: null,
        listingId: null,
        propertyIds: ["p"],
        restricted: false,
        ...q,
      },
    );
  };

  it("anúncio e proprietário trazem o valor cheio e as duas partes, mês a mês; o gêmeo fica separado", async () => {
    const r = await read();
    expect(calls.at(-1)).toMatchObject({ p_from: "2026-05-01", p_to: "2026-06-30" });
    expect(r.by_listing.map((l) => [l.listing.title, l.listing.is_twin, l.total, l.host])).toEqual([
      ["Casa", false, 110.1, 69.9],
      ["Gêmea", true, 30.2, 30.2],
    ]);
    const owner = r.by_owner[0]!;
    expect(owner).toMatchObject({
      owner_name: "Dono",
      total: 140.3,
      host: 100.1,
      cohost: 40.2,
      gross: 160.3,
      to_confirm: 10,
      // A mesma reserva paga em maio e em junho conta uma vez no período.
      reservations: 2,
      unrecorded: { reservations: 1, net: 500 },
      complete: false,
      scheduled: { net: 77, host: 70, cohost: 7 },
    });
    expect(owner.by_month.map((m) => [m.month, m.total, m.host, m.scheduled.net])).toEqual([
      ["2026-05", 130.3, 90.1, 0],
      ["2026-06", 10, 10, 77],
    ]);
    // Por perfil é o que o canal mostra; anúncio sem cadastro aparece à parte.
    expect(r.data.map((d) => d.total)).toEqual([64.9]);
    expect(r.unlinked_listings.map((u) => [u.listing_title, u.reason, u.total])).toEqual([
      ["Outra", "no_proof", 5],
    ]);
  });

  it("filtro por anúncio não traz o gêmeo; chave sem imóvel não vê nada; imóvel negado falha em vez de faltar", async () => {
    expect((await read({ listingId: "9" })).by_listing.map((l) => l.total)).toEqual([30.2]);
    const none = await read({ restricted: true, propertyIds: [] });
    expect([none.data, none.by_listing, none.by_owner]).toEqual([[], [], []]);
    await expect(read({}, ["p"])).rejects.toThrow();
  });
});
