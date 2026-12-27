/**
 * M1.11 e M7.6.1: `consultar_dossie` lê o Dossiê completo com o cliente da própria pessoa, sem perder os campos de
 * antes. M7.6.5: mesmo imóvel, as duas IAs chegam ao mesmo valor, estado e procedência na mesma audiência.
 */
import { describe, expect, it } from "vitest";
import { buildPlaybook } from "@/lib/playbook-build";
import { primaryDossierTarget } from "@/lib/guest-ai/data/property-access.server";
import { fetchPropertyDossier } from "@/lib/guest-ai/data/property-dossier.server";
import { fetchFeeAuthorization } from "@/lib/guest-ai/data/fee-facts.server";
import { SENSITIVE_PROPERTY_COLUMNS } from "@/lib/guest-ai/data/projections";
import { issue } from "@/lib/guest-ai/trust";
import type { ValidatedTurn } from "@/lib/guest-ai/types";
import {
  P1,
  P2,
  PROTECTED_VALUES,
  PX,
  T1,
  portfolioTables,
} from "@/lib/guest-ai/__tests__/helpers/b22-portfolio";
import {
  readAssistantDossier,
  renderAssistantDossier,
  SECTION_MAX_CHARS,
  TOTAL_MAX_CHARS,
} from "../dossier-reader.server";
import { buildReadOnlyAssistantTools, DOSSIER_SAFE_COLUMNS } from "../tools-readonly.server";
import type { AssistantToolContext } from "../tools.server";

type Row = Record<string, unknown>;
const ALL = [
  "campos_do_dossie",
  "anuncio",
  "avaliacoes",
  "perguntas_frequentes",
  "manuais",
  "regras_de_reserva",
  "precos_do_anuncio",
  "divergencias",
  "cadastro",
];
const OWNER_ONLY = [
  "property_faqs",
  "property_checkout_items",
  "property_emergency_contacts",
  "property_manual_items",
];

const RAW = {
  availability_rule: { default_min_nights: 1, booking_lead_time: 24 },
  pricing_setting: { listing_currency: "BRL", standard_fees: [], guests_included: 2 },
  booking_setting: { instant_booking_allowed_category: "everyone", guest_controls: {} },
  live_listing: {
    availability_rules: { default_min_nights: 3, booking_lead_time: 48, seasonal_min_nights: [] },
    pricing_settings: {
      listing_currency: "BRL",
      standard_fees: [
        {
          fee_type: "PASS_THROUGH_CLEANING_FEE",
          amount: 200,
          amount_type: "flat",
          charge_type: "PER_GROUP",
          charge_period: "PER_BOOKING",
        },
      ],
    },
    booking_settings: {
      instant_booking_allowed_category: "off",
      guest_controls: { allows_pets_as_host: false },
    },
  },
};

function tables(over: Record<string, Row[]> = {}): Record<string, Row[]> {
  const t = portfolioTables();
  t["property_listing_raw_data"] = t["property_listing_raw_data"]!.map((r) => ({
    ...r,
    synced_at: new Date(Date.now() - 3_600_000).toISOString(),
    raw_settings: RAW,
  }));
  t["property_playbook_entries"] = [
    entry("custom:portaria", "Porteiro noturno", "Sr. Antônio, das 22h às 6h", "I"),
    entry("custom:vista", "Vista", "Vista para o rio", "P"),
    entry("custom:cred:alarme", "Código do alarme", "5599", null),
  ];
  return { ...t, ...over };
}
function entry(
  field_key: string,
  custom_label: string,
  value: string,
  custom_audience: string | null,
) {
  return {
    id: field_key,
    property_id: P1,
    field_key,
    custom_label,
    value,
    note: null,
    custom_audience,
    section_num: 5,
  };
}

/** Banco falso com projeção e caminho JSON (`apelido:coluna->a->>b`). `hidden` = o que a RLS esconde desta pessoa. */
function fakeDb(t: Record<string, Row[]>, opts: { hidden?: string[]; fail?: string[] } = {}) {
  const selects: string[] = [];
  const project = (r: Row, col: string) => {
    const [alias, path] = col.includes(":") ? col.split(":") : [col, col];
    const v = path!.split(/->>?/).reduce<unknown>((o, k) => (o as Row | null | undefined)?.[k], r);
    return [alias, v ?? null];
  };
  const from = (table: string) => {
    let cols: string[] = [];
    const eq: Array<[string, unknown]> = [];
    const inside: Array<[string, unknown[]]> = [];
    const prefix: Array<[string, string]> = [];
    const result = () =>
      opts.fail?.includes(table)
        ? { data: null, error: { message: "x" } }
        : {
            data: (opts.hidden?.includes(table) ? [] : (t[table] ?? []))
              .filter((r) => eq.every(([k, v]) => r[k] === v))
              .filter((r) => inside.every(([k, v]) => v.includes(r[k])))
              .filter((r) => prefix.every(([k, v]) => String(r[k]).startsWith(v)))
              .map((r) => Object.fromEntries(cols.map((c) => project(r, c)))),
            error: null,
          };
    const q: Row = {};
    q["select"] = (c: string) => {
      selects.push(`${table}: ${c}`);
      cols = c.split(",").map((x) => x.trim());
      return q;
    };
    q["eq"] = (k: string, v: unknown) => (eq.push([k, v]), q);
    q["like"] = (k: string, v: string) => (prefix.push([k, v.replace("%", "")]), q);
    q["in"] = (k: string, v: unknown[]) => (inside.push([k, v]), q);
    for (const op of ["order", "limit", "is", "abortSignal"]) q[op] = () => q;
    q["maybeSingle"] = async () => {
      const r = result();
      return r.error ? r : { data: r.data![0] ?? null, error: null };
    };
    q["then"] = (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) =>
      Promise.resolve(result()).then(ok, ko);
    return q;
  };
  return { db: { from } as never, selects };
}

const MEMBER = "membro-1";
async function consult(
  o: {
    userId?: string;
    id?: string;
    secoes?: string[] | null;
    itens?: string[] | null;
    continuar?: string | null;
    t?: Record<string, Row[]>;
    hidden?: string[];
    fail?: string[];
  } = {},
) {
  const { db, selects } = fakeDb(o.t ?? tables(), o);
  const tool = buildReadOnlyAssistantTools({
    supabase: db,
    userId: o.userId ?? T1,
    propertyIds: [P1, P2],
    prepared: { current: null },
  } as unknown as AssistantToolContext).find((x) => x.name === "consultar_dossie")!;
  const out = (await tool.execute({
    propertyId: o.id ?? P1,
    secoes: o.secoes === undefined ? ALL : o.secoes,
    itens: o.itens ?? null,
    continuar_em: o.continuar ?? null,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  })) as any;
  return { out, selects, text: JSON.stringify(out) };
}

describe("consultar_dossie", () => {
  it("não perde nenhum campo de antes; sem seções pedidas, devolve cadastro e resumo", async () => {
    const { out } = await consult({ secoes: null });
    expect(Object.keys(out.dossie)).toEqual(DOSSIER_SAFE_COLUMNS.split(", "));
    expect(out.dossie).toMatchObject({ id: P1, checkin_time: "15:00", wifi_ssid: "Rede-1" });
    expect(out).not.toHaveProperty("secoes");
    expect(out.secoes_disponiveis.map((s: Row) => s["secao"])).toEqual(ALL);
    expect(out.capacidade).toMatchObject({ quartos: 1, banheiros: 1 });
    expect(out.divergencias_entre_fontes.join()).toContain("checkout_time");
  });

  it("titular: anúncio, avaliações, perguntas, manuais e linhas internas", async () => {
    const { out } = await consult();
    const s = out.secoes;
    for (const k of ALL) expect(s[k].estado).toBe("lido");
    expect(JSON.stringify(s.anuncio)).toContain("REGRA-LISTING-P1");
    expect(JSON.stringify(s.avaliacoes)).toContain("Ótima estadia P1");
    expect(s.campos_do_dossie.itens).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ rotulo: "Porteiro noturno", publico: "interno" }),
        expect.objectContaining({ rotulo: "Vista", publico: "publico" }),
      ]),
    );
    expect(JSON.stringify(s.campos_do_dossie)).toContain("Desligar o ar");
  });

  it("regras e preços vêm dos contratos, com a leitura ao vivo do Airbnb", async () => {
    const { out } = await consult();
    expect(out.secoes.regras_de_reserva).toMatchObject({
      minNights: { estado: "confirmado", valor: 3 },
      leadTimeHours: { estado: "confirmado", valor: 48 },
      seasonalMinNights: { estado: "nao_existe_no_anuncio" },
      instantBooking: { estado: "confirmado", valor: "off" },
      petsAllowed: { estado: "confirmado", valor: false },
      maxNights: { estado: "desconhecido" },
    });
    expect(out.secoes.precos_do_anuncio.taxas[0]).toMatchObject({
      modalidade: "PASS_THROUGH_CLEANING_FEE",
      estado: "confirmado",
      valor: { amount: 200, currency: "BRL" },
    });
  });

  it("membro: o que só o titular lê é 'não visível', nunca 'não existe'", async () => {
    const { out } = await consult({ userId: MEMBER, hidden: OWNER_ONLY });
    for (const k of ["perguntas_frequentes", "manuais"]) {
      expect(out.secoes[k].estado).toBe("nao_visivel");
      expect(out.secoes[k].aviso).toContain("não diga que não existe");
    }
    expect(out.campos_nao_comprovados.map((g: Row) => [g["campo"], g["estado"]])).toEqual([
      ["checklist de saída", "nao_visivel"],
      ["contatos de emergência", "nao_visivel"],
    ]);
    expect(out.secoes.anuncio.estado).toBe("lido");
    expect(out.secoes.campos_do_dossie.estado).toBe("lido_em_parte");
    expect(out.secoes.campos_do_dossie.aviso).toContain(
      "checklist de saída, contatos de emergência",
    );
  });

  it("titular sem nada cadastrado: vazio", async () => {
    const { out } = await consult({ hidden: OWNER_ONLY });
    expect(out.secoes.perguntas_frequentes.estado).toBe("vazio");
    expect(out).not.toHaveProperty("campos_nao_comprovados");
  });

  it("falha numa fonte não derruba as outras nem vira ausência", async () => {
    const { out } = await consult({ fail: ["property_faqs", "property_listing_raw_data"] });
    expect(out.dossie.id).toBe(P1);
    for (const k of ["perguntas_frequentes", "anuncio", "regras_de_reserva"])
      expect(out.secoes[k].estado).toBe("nao_lido");
    expect(out.secoes.manuais.estado).toBe("lido");
    const base = await consult({ fail: ["properties"] });
    expect(base.out).toHaveProperty("erro");
    expect(base.out).not.toHaveProperty("dossie");
  });

  it("fora do alcance da pessoa: recusa sem consultar nada", async () => {
    const { out, selects } = await consult({ id: PX });
    expect(out).toHaveProperty("erro");
    expect(selects).toEqual([]);
  });

  it("nenhum segredo: nem coluna de senha, nem credencial cadastrada, nem senha em texto livre", async () => {
    const { out, selects, text } = await consult();
    // M7.5.61: a conferência lê as colunas numa consulta só dela; nenhuma outra leitura as pede, e o valor não sai
    const conference = selects.filter((x) => /\block_code\b/.test(x));
    expect(conference).toHaveLength(1);
    for (const c of SENSITIVE_PROPERTY_COLUMNS)
      expect(selects.filter((x) => x !== conference[0]).join("\n")).not.toMatch(
        new RegExp(`\\b${c}\\b`),
      );
    expect(Object.keys(out.dossie)).toEqual(DOSSIER_SAFE_COLUMNS.split(", "));
    for (const v of [...PROTECTED_VALUES, "5599", "Praia2024", "Netflix55"])
      expect(text).not.toContain(v);
    expect(selects.join("\n")).not.toMatch(/raw_settings(,|$)/m);
    expect(out.secoes.perguntas_frequentes.itens[0].trecho_protegido).toBe(true);
    expect(text).toContain("Credencial cadastrada");
    expect(text).not.toContain("PRIVADO-P1");
  });

  it("M7.5.61: valor cadastrado escrito num campo comum sai mascarado; número de campo próprio fica", async () => {
    const withText = (value: string) =>
      tables({
        property_playbook_entries: [entry("custom:portaria", "Porteiro", value, "I")],
        properties: tables()["properties"]!.map((p) =>
          p["id"] === P1 ? { ...p, lock_code: "4821", apartment_number: "4821" } : p,
        ),
      });
    const porteiro = (out: { secoes: { campos_do_dossie: { itens: Row[] } } }) =>
      out.secoes.campos_do_dossie.itens.find((i) => i["rotulo"] === "Porteiro")!;
    const hit = await consult({ t: withText("Aperte 4821 e gire.") });
    expect(porteiro(hit.out)).toMatchObject({ trecho_protegido: true });
    expect(porteiro(hit.out)["valor"]).toMatch(/^Aperte \[.+\] e gire\.$/);
    expect(hit.out.dossie.apartment_number).toBe("4821");
    expect(
      hit.out.secoes.cadastro.itens.find((i: Row) => i["rotulo"] === "apartment_number"),
    ).toMatchObject({ valor: "4821" });
    const plain = porteiro((await consult({ t: withText("Atende até 22:00.") })).out);
    expect(plain["valor"]).toBe("Atende até 22:00.");
    expect(plain).not.toHaveProperty("trecho_protegido");
  });

  it("campos do Dossiê: fonte que falhou nunca vira vazio", async () => {
    const some = await consult({ fail: ["property_playbook_entries"] });
    expect(some.out.secoes.campos_do_dossie.estado).toBe("lido_em_parte");
    expect(some.out.secoes.campos_do_dossie.aviso).toContain("campos preenchidos no Dossiê");
    const read = await readAssistantDossier({
      db: fakeDb(tables(), { fail: ["property_playbook_entries"] }).db,
      userId: T1,
      propertyId: P1,
      cadastroColumns: ["id"],
      now: new Date(),
    });
    if (!read.ok) throw new Error(read.reason);
    const empty = { ...read.data, internal: [], dossier: { ...read.data.dossier, entries: [] } };
    const state = (sources: object) =>
      (
        renderAssistantDossier(
          { ...empty, sources: { ...empty.sources, ...sources } },
          ["campos_do_dossie"],
          null,
        ) as { secoes: Record<string, { estado: string }> }
      ).secoes.campos_do_dossie.estado;
    expect(state({})).toBe("nao_lido");
    expect(state({ entries: "vazio", checkout: "nao_visivel" })).toBe("nao_visivel");
    expect(state({ entries: "vazio" })).toBe("vazio");
  });

  it("mais de um anúncio no imóvel: nenhum é escolhido", async () => {
    const t = tables();
    const row = t["property_listing_raw_data"]!.find((r) => r["property_id"] === P1)!;
    t["property_listing_raw_data"] = [...t["property_listing_raw_data"]!, { ...row, id: "outro" }];
    const { out, text } = await consult({ t });
    for (const k of ["anuncio", "avaliacoes", "regras_de_reserva", "precos_do_anuncio"]) {
      expect(out.secoes[k].estado).toBe("ambiguo");
      expect(Object.keys(out.secoes[k])).toEqual(["estado", "aviso"]);
    }
    expect(out.anuncio_ambiguo).toContain("mais de um anúncio");
    expect(out.anuncio_sincronizado_em).toBeNull();
    expect(text).not.toContain("REGRA-LISTING-P1");
    expect(text).not.toContain("Ótima estadia P1");
  });

  /** Fatos grandes em todas as seções de texto do anúncio. */
  function heavy(contents: string[]) {
    const t = tables();
    const row = t["property_listing_raw_data"]!.find((r) => r["property_id"] === P1)!;
    row["normalized"] = {
      ...(row["normalized"] as Row),
      facts: contents.map((content, i) => ({
        key: `extra_teste_${i}`,
        title: `Teste ${i}`,
        content,
      })),
    };
    return t;
  }
  async function walk(
    o: Parameters<typeof consult>[0] & { t: Record<string, Row[]> },
    section: string,
  ) {
    const read: Row[] = [];
    let continuar: string | null = null;
    for (let n = 0; n < 60; n += 1) {
      const { out, text } = await consult({ ...o, secoes: [section], continuar });
      expect(text.length).toBeLessThanOrEqual(TOTAL_MAX_CHARS);
      read.push(...out.secoes[section].itens);
      continuar = out.secoes[section].continuar_em ?? null;
      if (!continuar) return read;
    }
    throw new Error("a leitura não terminou");
  }

  it("seção grande: o que ficou de fora é dito, e `continuar_em` lê tudo, uma vez só", async () => {
    const t = heavy(Array.from({ length: 40 }, (_, i) => `Fato ${i} ` + "texto ".repeat(400)));
    const { out } = await consult({ t, secoes: ["anuncio"] });
    const s = out.secoes.anuncio;
    expect(s.secao_incompleta).toBe(true);
    expect(JSON.stringify(s).length).toBeLessThanOrEqual(SECTION_MAX_CHARS);
    const read = await walk({ t }, "anuncio");
    const total = out.secoes_disponiveis.find((x: Row) => x["secao"] === "anuncio").itens;
    expect(read).toHaveLength(total);
    expect(new Set(read.map((i) => i["id"])).size).toBe(total);
    const missing = s.itens_nao_mostrados.find((x: Row) => String(x["id"]).includes("extra_teste"));
    const again = await consult({ t, secoes: ["anuncio"], itens: [missing.id] });
    expect(again.out.secoes.anuncio.itens).toHaveLength(1);
    expect(again.out.secoes.anuncio.itens[0]).toMatchObject({ id: missing.id });
  });

  it("item maior que o teto sai em partes numeradas, sem perder nada", async () => {
    const big = Array.from({ length: 4_000 }, (_, i) => `linha ${i}`).join("\n");
    const t = heavy(["curto", big]);
    const id = ((await walk({ t }, "anuncio")).find((i) => i["parte"]) as Row)["id"] as string;
    const parts = await walk({ t, itens: [id] }, "anuncio");
    expect(parts.length).toBeGreaterThan(5);
    expect(parts.map((p) => p["parte"])).toEqual(
      parts.map((_, i) => `${i + 1} de ${parts.length}`),
    );
    expect(parts.map((p) => p["valor"]).join("")).toContain(big);
  });

  it("teto TOTAL, com todas as seções, índice e divergências cheios", async () => {
    const t = heavy(Array.from({ length: 900 }, (_, i) => `Fato ${i} ` + "texto\n".repeat(200)));
    const prop = t["properties"]!.find((r) => r["id"] === P1)!;
    prop["house_rules"] = "Regra longa. ".repeat(5_000);
    t["property_faqs"] = Array.from({ length: 300 }, (_, i) => ({
      ...t["property_faqs"]![0],
      property_id: P1,
      id: `faq-${i}`,
      question: `Pergunta ${i} ` + "x".repeat(300),
      answer: `${i} ` + `resposta ${i} `.repeat(200),
    }));
    const { out, text } = await consult({ t });
    expect(text.length).toBeLessThanOrEqual(TOTAL_MAX_CHARS);
    for (const k of ALL) expect(out.secoes[k].estado).not.toBe("vazio");
    for (const k of ["anuncio", "perguntas_frequentes"]) {
      expect(out.secoes[k].continuar_em).toBeTruthy();
      expect(out.secoes[k].outros_itens_nao_mostrados).toBeGreaterThan(0);
    }
    expect(out.dossie.house_rules).toContain('secoes=["cadastro"]');
    const rules = await walk({ t, itens: ["house_rules"] }, "cadastro");
    expect(rules.map((p) => p["valor"]).join("")).toBe(prop["house_rules"]);
    // Volume de propósito enorme: leva ~4 s numa máquina livre, colado no limite padrão de 5 s.
  }, 30_000);

  it("divergências que não cabem no resumo são lidas na seção própria; continuação inválida é recusada", async () => {
    const read = await readAssistantDossier({
      db: fakeDb(tables()).db,
      userId: T1,
      propertyId: P1,
      cadastroColumns: ["id"],
      now: new Date(),
    });
    if (!read.ok) throw new Error(read.reason);
    const conflicts = Array.from({ length: 50 }, (_, i) => `divergência ${i} ` + "y".repeat(100));
    const data = { ...read.data, dossier: { ...read.data.dossier, conflicts } };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const out = renderAssistantDossier(data, ["divergencias"], null) as any;
    expect(out.divergencias_entre_fontes.length).toBeLessThan(50);
    expect(out.outras_divergencias).toContain("divergencias");
    expect(out.secoes.divergencias.itens).toHaveLength(50);
    expect((await consult({ continuar: "senhas#0" })).out).toHaveProperty("erro");
  });
});

describe("M7.6.5: as duas IAs, o mesmo imóvel", () => {
  const now = new Date();
  const turn = issue("turn", {
    surface: "guide_chat",
    conversationId: "c1",
    messageId: "m1",
    propertyId: P1,
    tenantId: T1,
    guestSessionId: "s",
    conversationStatus: "ai",
    reservationId: "r1",
    messageCreatedAt: null,
  }) as ValidatedTurn;

  it("mesmos fatos, valores, procedência, capacidade, conflitos e taxa", async () => {
    const { db } = fakeDb(tables());
    const guest = await fetchPropertyDossier(primaryDossierTarget(turn, ["P", "G"]), {
      db,
      now: () => now,
      buildPlaybook: buildPlaybook as never,
    });
    const read = await readAssistantDossier({
      db,
      userId: T1,
      propertyId: P1,
      cadastroColumns: ["id"],
      now,
    });
    if (!read.ok) throw new Error(read.reason);
    const { dossier, pricing } = read.data;
    expect(guest.entries.length).toBeGreaterThan(10);
    for (const k of [
      "entries",
      "manuals",
      "capacity",
      "conflicts",
      "unknown",
      "resolved",
      "listingSyncedAt",
    ] as const)
      expect(dossier[k]).toEqual(guest[k]);

    const { authorized } = await fetchFeeAuthorization(turn, { now }, { db });
    const cleaning = pricing.fees.find((f) => f.feeType === "PASS_THROUGH_CLEANING_FEE")!.fact;
    expect(authorized).toHaveLength(1);
    expect(cleaning).toMatchObject({ state: "confirmed", value: { amount: 200 } });
    expect(JSON.stringify(authorized)).toContain("200");
  });
});
