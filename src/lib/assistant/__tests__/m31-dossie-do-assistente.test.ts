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
import { readAssistantDossier, SECTION_MAX_CHARS } from "../dossier-reader.server";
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
    const result = () =>
      opts.fail?.includes(table)
        ? { data: null, error: { message: "x" } }
        : {
            data: (opts.hidden?.includes(table) ? [] : (t[table] ?? []))
              .filter((r) => eq.every(([k, v]) => r[k] === v))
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
    for (const c of SENSITIVE_PROPERTY_COLUMNS)
      expect(selects.join("\n")).not.toMatch(new RegExp(`\\b${c}\\b`));
    for (const v of [...PROTECTED_VALUES, "5599", "Praia2024", "Netflix55"])
      expect(text).not.toContain(v);
    expect(selects.join("\n")).not.toMatch(/raw_settings(,|$)/m);
    expect(out.secoes.perguntas_frequentes.itens[0].trecho_protegido).toBe(true);
    expect(text).toContain("Credencial cadastrada");
    expect(text).not.toContain("PRIVADO-P1");
  });

  it("seção grande: itens inteiros, o que ficou de fora é dito e pode ser lido por id", async () => {
    const t = tables();
    const long = (i: number) => `Fato ${i} ` + "texto ".repeat(700);
    const row = t["property_listing_raw_data"]!.find((r) => r["property_id"] === P1)!;
    row["normalized"] = {
      ...(row["normalized"] as Row),
      facts: Array.from({ length: 6 }, (_, i) => ({
        key: `extra_teste_${i}`,
        title: `Teste ${i}`,
        content: long(i),
      })),
    };
    const { out } = await consult({ t, secoes: ["anuncio"] });
    const s = out.secoes.anuncio;
    expect(s.secao_incompleta).toBe(true);
    expect(JSON.stringify(s.itens).length).toBeLessThan(SECTION_MAX_CHARS + 1000);
    const missing = s.itens_nao_mostrados.find((x: Row) => String(x["id"]).includes("extra_teste"));
    const again = await consult({ t, secoes: ["anuncio"], itens: [missing.id] });
    expect(again.out.secoes.anuncio.itens).toHaveLength(1);
    expect(again.out.secoes.anuncio.itens[0]).toMatchObject({ id: missing.id });
    expect(again.out.secoes.anuncio.itens[0].valor.length).toBeGreaterThan(4000);
    const total = out.secoes_disponiveis.find((x: Row) => x["secao"] === "anuncio").itens;
    expect(s.itens.length + s.itens_nao_mostrados.length).toBe(total);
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
