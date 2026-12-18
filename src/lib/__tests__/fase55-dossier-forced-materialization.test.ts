/**
 * Fase 55 (18/12/2026): materialização universal dos fatos do anúncio, seletores canônicos e contador numérico no
 * Dossiê. Nenhuma chamada real ao Airbnb/Channex: o envio é testado com a rede simulada.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { pushListingSettings } from "@/lib/listing-writeback.server";
import { buildPlaybook, type PlaybookRow, type PlaybookSource } from "@/lib/playbook-build";
import {
  PLAYBOOK_LISTING_EXTRA_FIELDS,
  PLAYBOOK_LISTING_FIELDS,
  listingFieldPatch,
} from "@/lib/playbook-listing-fields";
import {
  FACTS_SHOWN_BY_ROWS,
  residualFactAudience,
  residualListingRows,
} from "@/lib/playbook-residual-facts";
import { listingFactAudience } from "@/lib/guest-ai/data/listing-normalized";
import { apiListingFields, listingDraft } from "@/lib/public-api/listing-fields";
import { apiEditableFields } from "@/lib/public-api/property-fields";
import { dynamicLabelPt } from "@/lib/airbnb-host-api";
import { groupOfRow } from "@/lib/playbook-catalog";
import { choiceAsSegments, clampStep } from "@/lib/dossier-field-controls";
import { buildWriteback } from "@/lib/listing-writeback";

const mocks = vi.hoisted(() => ({
  target: {} as Record<string, unknown>,
  update: vi.fn(),
  request: vi.fn(),
  apply: vi.fn(),
  cache: vi.fn(),
  details: vi.fn(),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => ({
      select: () => {
        const chain: Record<string, unknown> = {
          eq: () => chain,
          maybeSingle: async () => ({ data: mocks.target, error: null }),
          then: (ok: (v: unknown) => unknown) =>
            Promise.resolve({ data: table === "channex_twin_links" ? [] : [], error: null }).then(
              ok,
            ),
        };
        return chain;
      },
      insert: async () => ({ error: null }),
      update: (value: unknown) => {
        mocks.update(value);
        return { eq: async () => ({ error: null }) };
      },
    }),
  },
}));
vi.mock("@/lib/channex-channel-cache.server", () => ({ getChannelCached: mocks.cache }));
vi.mock("@/lib/channex-ari.server", () => ({ channexRequest: mocks.request }));
vi.mock("@/lib/channex-listing.server", () => ({
  applyListingToProperty: mocks.apply,
  fetchChannexListingDetails: mocks.details,
  normalizeListing: () => [],
  publicFacts: () => [],
}));

const SETTINGS = {
  booking_setting: {
    instant_booking_allowed_category: "everyone",
    guest_controls: { allows_pets_as_host: true, pet_capacity: 2 },
  },
  pricing_setting: {
    listing_currency: "BRL",
    default_daily_price: 250,
    guests_included: 2,
    price_per_extra_person: 40,
    standard_fees: [
      {
        fee_type: "PASS_THROUGH_PET_FEE",
        amount: 50,
        charge_period: "PER_BOOKING",
        charge_type: "PER_PET",
      },
    ],
  },
  availability_rule: {
    default_min_nights: 2,
    default_max_nights: 30,
    booking_lead_time: 24,
    max_days_notice: 365,
    turnover_days: 0,
  },
};

const BASE: PlaybookSource = {
  property: { name: "Studio 101", city: "Foz", house_rules: "Proibido som alto depois das 22h." },
  faqs: [],
  checkout: [],
  emergency: [],
  manuals: [],
  providers: [],
  entries: [],
};
const allRows = (src: Partial<PlaybookSource>) =>
  buildPlaybook({ ...BASE, ...src }).flatMap((s) => s.rows.map((r) => ({ ...r, section: s.num })));
const row = (rows: Array<PlaybookRow & { section: number }>, id: string) =>
  rows.find((r) => r.id === id);

const FACTS = [
  {
    key: "identificacao",
    title: "Identificação",
    content: "Título do anúncio: Conta X apelido · Studio 101",
  },
  {
    key: "precos",
    title: "Parâmetros de preço",
    content:
      "Diária base: R$ 250,00\nTaxa pet: R$ 50,00 por reserva, por pet\nDiária de fim de semana: R$ 300,00",
  },
  {
    key: "regras",
    title: "Regras da casa",
    content: "Animais de estimação: Sim (até 2)\nDetalhe sobre crianças: Escadas sem proteção",
  },
  {
    key: "selos_anuncio",
    title: "Selos do anúncio (Airbnb)",
    content: "Anúncio é Preferido dos hóspedes",
  },
  {
    key: "destaques_anuncio",
    title: "Destaques do anúncio (Airbnb)",
    content: "• Vista para o lago\n• Check-in autônomo",
  },
  {
    key: "fotos_legendas",
    title: "Fotos do anúncio e o que mostram (Airbnb)",
    content: "• Sala com sofá-cama",
  },
  {
    key: "regras_publicas",
    title: "Regras da casa (anúncio Airbnb)",
    content: "Proibido som alto depois das 22h.",
  },
  {
    key: "instrucoes_checkin",
    title: "Instruções de Check-in do Anúncio",
    content: "Retire a chave na portaria.\nSenha do portão: 4321",
  },
  { key: "extra_channex_meta_picture_count", title: "Meta picture count (Channex)", content: "12" },
  {
    key: "extra_channex_booking_setting_xyzzy_flag",
    title: "Xyzzy flag (Channex)",
    content: "Sim",
  },
  { key: "extra_door_code", title: "Door code (Airbnb)", content: "9999" },
  { key: "horarios", title: "Horários", content: "Check-in a partir das 15h" },
];

describe("Teste 1: fatos residuais do anúncio viram linha no Dossiê, sem omissão", () => {
  const rows = allRows({ listingFacts: FACTS, listingSettings: SETTINGS, listingEditable: true });
  const text = rows.map((r) => r.raw).join("\n");

  it("todo fato não coberto aparece somente leitura, no grupo de dados do anúncio", () => {
    for (const k of ["selos_anuncio", "destaques_anuncio", "fotos_legendas"]) {
      const r = row(rows, `f:anuncio_fato__${k}`)!;
      expect(r, k).toBeDefined();
      expect(r.edit).toBeNull();
      expect(r.deletable).toBe(false);
      expect(groupOfRow(r.id)).toBe("Outros dados do anúncio");
      expect(r.label).not.toMatch(/\((Airbnb|Channex|anúncio Airbnb)\)/);
    }
    expect(row(rows, "f:extra_channex_meta_picture_count")).toMatchObject({
      value: "12",
      label: "Quantidade de fotos",
      section: 1,
    });
    expect(text).toContain("Vista para o lago");
    expect(text).toContain("Retire a chave na portaria.");
  });

  it("linha que já aparece em outra linha do Dossiê não se repete; o que sobra do fato aparece", () => {
    expect(row(rows, "f:anuncio_fato__regras_publicas")).toBeUndefined();
    expect(row(rows, "f:anuncio_fato__regras")!.raw).toBe(
      "Detalhe sobre crianças: Escadas sem proteção",
    );
    for (const k of FACTS_SHOWN_BY_ROWS)
      expect(
        rows.some((r) => r.id === `f:anuncio_fato__${k}`),
        k,
      ).toBe(false);
  });

  it("credencial nunca vira linha (D9): nem pela chave nem pelo texto", () => {
    expect(text).not.toContain("4321");
    expect(text).not.toContain("9999");
    expect(rows.some((r) => /door_code/.test(r.id))).toBe(false);
  });

  it("rótulo sempre em português: campo sem tradução sai com rótulo genérico", () => {
    expect(row(rows, "f:extra_channex_booking_setting_xyzzy_flag")!.label).toBe(
      "Outro dado do anúncio",
    );
    expect(dynamicLabelPt("extra_channex_availability_rule_allow_rtb_above_max_nights")).toBe(
      "Permitir pedido de reserva acima máximo noites",
    );
  });

  it("Preço Básico fica só para a equipe (audiência que a IA não lê) e a audiência do resto é a mesma da IA", () => {
    expect(row(rows, "f:anuncio_fato__precos__referencia")).toMatchObject({
      au: "I",
      raw: "Diária base: R$ 250,00\nDiária de fim de semana: R$ 300,00",
    });
    expect(row(rows, "f:anuncio_fato__precos")).toBeUndefined();
    for (const k of [
      "como_chegar",
      "instrucoes_checkin",
      "tarefas_checkout",
      "manual_casa_anuncio",
      "selos_anuncio",
      "extra_route_x",
      "extra_wifi_speed",
    ]) {
      expect(residualFactAudience(k), k).toBe(listingFactAudience(k));
    }
    // Montagem da IA (sem configurações do anúncio): o preço de referência nem existe.
    const ai = allRows({ listingFacts: FACTS });
    expect(ai.some((r) => r.id.endsWith("__referencia"))).toBe(false);
    // A IA já recebe todos os fatos direto (normalizePropertyDossier): a montagem dela continua como antes da Fase 55.
    expect(
      ai.some(
        (r) => r.id.startsWith("f:anuncio_fato__") || r.id === "f:extra_channex_meta_picture_count",
      ),
    ).toBe(false);
  });

  it("fato vazio ou repetido não gera linha; função pura não depende da ordem das seções", () => {
    const out = residualListingRows(
      [
        { key: "x_vazio", title: "Vazio", content: "  " },
        { key: "selos_anuncio", title: "Selos", content: "A" },
        { key: "selos_anuncio", title: "Selos", content: "B" },
      ],
      [],
      new Set(),
      { screen: true },
    );
    expect(out).toHaveLength(1);
    expect(out[0]!.value).toBe("A");
  });
});

describe("Teste 2: campos de opções entregam lista fechada e recusam valor inválido", () => {
  const rows = allRows({ listingFacts: [], listingSettings: SETTINGS, listingEditable: true });
  it("toda linha de escolha do anúncio é `choice` com opções em português", () => {
    for (const f of PLAYBOOK_LISTING_EXTRA_FIELDS.filter((x) => x.kind === "choice")) {
      const r = row(rows, `f:${f.key}`)!;
      expect(r.edit, f.key).toBe("choice");
      expect(r.options!.length, f.key).toBeGreaterThanOrEqual(2);
      for (const o of r.options!) expect(o.label, f.key).not.toMatch(/^[A-Z_]+$/);
    }
    for (const f of PLAYBOOK_LISTING_FIELDS.filter((x) => x.kind === "boolean")) {
      expect(row(rows, `f:${f.key}`)!.options!.map((o) => o.value)).toEqual(["true", "false"]);
    }
  });
  it("valor fora da lista é recusado antes de qualquer envio", () => {
    expect(() => listingFieldPatch("f:taxa_pet_periodo", "PER_WEEK")).toThrow(
      /Escolha uma das opções/,
    );
    expect(() => listingFieldPatch("f:reserva_instantanea_para", "ninguem")).toThrow();
    expect(() => listingFieldPatch("f:animais_de_estimacao", "talvez")).toThrow();
    expect(listingFieldPatch("f:taxa_pet_periodo", "PER_NIGHT")).toEqual({
      fees: [{ fee_type: "PASS_THROUGH_PET_FEE", charge_period: "PER_NIGHT" }],
    });
  });
  it("tela: até 4 opções curtas viram botões; listas maiores viram lista com busca", () => {
    expect(
      choiceAsSegments([
        { value: "PER_BOOKING", label: "Por reserva" },
        { value: "PER_NIGHT", label: "Por noite" },
      ]),
    ).toBe(true);
    const lead = PLAYBOOK_LISTING_EXTRA_FIELDS.find((f) => f.key === "antecedencia_minima")!;
    expect(lead.kind === "choice" && choiceAsSegments(lead.options)).toBe(false);
    expect(
      choiceAsSegments([
        { value: "false", label: "Não · casa independente, sem portaria" },
        { value: "true", label: "Sim · em condomínio" },
      ]),
    ).toBe(false);
  });
});

describe("Teste 3: campos de quantidade trazem contador com piso e teto", () => {
  const rows = allRows({ listingFacts: [], listingSettings: SETTINGS, listingEditable: true });
  it("animais 0–1000, estadia mínima e máxima 1–1125", () => {
    expect(row(rows, "f:limite_de_pets")).toMatchObject({
      edit: "int",
      min: 0,
      max: 1000,
      raw: "2",
    });
    expect(row(rows, "f:estadia_minima")).toMatchObject({
      edit: "int",
      min: 1,
      max: 1125,
      raw: "2",
    });
    expect(row(rows, "f:estadia_maxima")).toMatchObject({
      edit: "int",
      min: 1,
      max: 1125,
      raw: "30",
    });
    expect(row(rows, "f:hospedes_incluidos")).toMatchObject({ edit: "int", min: 1, max: 100 });
  });
  it("o contador para no piso e no teto", () => {
    expect(clampStep("0", -1, 0, 1000)).toBe("0");
    expect(clampStep("1125", 1, 1, 1125)).toBe("1125");
    expect(clampStep("2", 1, 1, 1125)).toBe("3");
    expect(clampStep("", 1, 1, 1125)).toBe("1");
  });
  it("valor fora do limite é recusado", () => {
    expect(() => listingFieldPatch("f:estadia_minima", "0")).toThrow(/entre 1 e 1125/);
    expect(() => listingFieldPatch("f:estadia_maxima", "1126")).toThrow(/entre 1 e 1125/);
    expect(() => listingFieldPatch("f:limite_de_pets", "1001")).toThrow(/entre 0 e 1000/);
    expect(() => listingFieldPatch("f:hospedes_incluidos", "101")).toThrow(/entre 1 e 100/);
  });
});

describe("Teste 4: payload exato para animais e noites", () => {
  it("listingFieldPatch", () => {
    expect(listingFieldPatch("f:limite_de_pets", "3")).toEqual({
      guest_controls: { pet_capacity: 3 },
    });
    expect(listingFieldPatch("f:estadia_minima", "4")).toEqual({
      availability: { default_min_nights: 4 },
    });
    expect(listingFieldPatch("f:estadia_maxima", "60")).toEqual({
      availability: { default_max_nights: 60 },
    });
  });
  it("buildWriteback leva animais na configuração de reserva e noites no bloco de disponibilidade inteiro", () => {
    const pets = buildWriteback({
      channelId: "c",
      mappingId: "m",
      current: SETTINGS,
      patch: listingFieldPatch("f:limite_de_pets", "3"),
    });
    expect(pets.errors).toEqual([]);
    expect(pets.requests[0]).toMatchObject({
      path: "/channels/c/execute/update_booking_setting",
      body: {
        channel_rate_plan_id: "m",
        data: {
          instant_booking_allowed_category: "everyone",
          guest_controls: { allows_pets_as_host: true, pet_capacity: 3 },
        },
      },
    });
    const nights = buildWriteback({
      channelId: "c",
      mappingId: "m",
      current: SETTINGS,
      patch: listingFieldPatch("f:estadia_minima", "4"),
    });
    expect(nights.requests[0]).toMatchObject({
      path: "/channels/c/mappings/m/availability_settings",
      body: {
        availability_settings: {
          booking_lead_time: 24,
          max_days_notice: 365,
          default_min_nights: 4,
          default_max_nights: 30,
          turnover_days: 0,
        },
      },
    });
  });
});

describe("Teste 5: o envio confirma, grava e reflete no Dossiê e na API pública", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.target = {
      owner_id: "owner",
      airbnb_listing_id: "123",
      channex_channel_id: "channel",
      channex_rate_plan_id: "rate",
      sync_paused_at: null,
      listing_meta: { title: "Studio" },
      raw_settings: SETTINGS,
      normalized: {},
    };
    mocks.cache.mockResolvedValue({
      data: { attributes: { rate_plans: [{ id: "mapping", rate_plan_id: "rate" }] } },
    });
    mocks.request.mockResolvedValue({ ok: true, status: 200, json: {}, error: null });
    mocks.apply.mockResolvedValue({ title: "Studio" });
  });
  const live = (min: number) => ({
    pricing_settings: SETTINGS.pricing_setting,
    availability_rules: { ...SETTINGS.availability_rule, default_min_nights: min },
    booking_settings: SETTINGS.booking_setting,
  });

  it("estadia mínima: Channex recebe, o banco guarda e o Dossiê/API mostram o valor novo", async () => {
    mocks.details.mockResolvedValueOnce(live(2)).mockResolvedValue(live(4));
    const r = await pushListingSettings({
      propertyId: "p",
      userId: "u",
      patch: listingFieldPatch("f:estadia_minima", "4"),
    });
    expect(r.ok).toBe(true);
    expect(mocks.request).toHaveBeenCalledWith(
      expect.objectContaining({ path: "/channels/channel/mappings/mapping/availability_settings" }),
    );
    const saved = mocks.update.mock.calls
      .map((c) => c[0] as { raw_settings?: Record<string, unknown> })
      .find((v) => v.raw_settings)!;
    expect(saved).toBeDefined();
    const rows = allRows({
      listingFacts: [],
      listingSettings: saved.raw_settings,
      listingEditable: true,
    });
    expect(row(rows, "f:estadia_minima")!.raw).toBe("4");
    const api = apiListingFields(saved.raw_settings, true, null).find(
      (f) => f.field === "estadia_minima",
    )!;
    expect(api).toMatchObject({ kind: "int", value: 4, min: 1, max: 1125, step: 1 });
  });

  it("recusa da Channex não é sucesso e não fecha a edição como salva", async () => {
    mocks.details.mockResolvedValue(live(2));
    mocks.request.mockResolvedValue({
      ok: false,
      status: 422,
      json: { errors: { title: "invalid" } },
      error: "invalid",
    });
    const r = await pushListingSettings({
      propertyId: "p",
      userId: "u",
      patch: listingFieldPatch("f:estadia_minima", "4"),
    });
    expect(r.ok).toBe(false);
  });
});

describe("API pública /v1/properties/{id}/fields: tipo, limites e opções", () => {
  it("quantidades levam int/min/max/step; escolhas levam opções; valor fora é recusado", () => {
    const fields = apiListingFields(SETTINGS, true, null);
    expect(fields.find((f) => f.field === "limite_de_pets")).toMatchObject({
      kind: "int",
      min: 0,
      max: 1000,
      step: 1,
      value: 2,
    });
    expect(fields.find((f) => f.field === "estadia_maxima")).toMatchObject({
      kind: "int",
      min: 1,
      max: 1125,
      step: 1,
    });
    const choice = fields.find((f) => f.field === "taxa_pet_periodo")!;
    expect(choice.kind).toBe("choice");
    expect(choice.options).toEqual([
      { value: "PER_BOOKING", label: "Por reserva" },
      { value: "PER_NIGHT", label: "Por noite" },
    ]);
    expect(() => listingDraft(choice, "PER_WEEK")).toThrow(/uma das opções/);
    expect(() =>
      listingDraft(
        fields.find((f) => f.field === "estadia_minima")!,
        2000,
      ),
    ).toThrow(/entre 1 e 1125/);
    expect(apiEditableFields().find((f) => f.key === "maximo_de_veiculos")).toMatchObject({
      valueType: "int",
      min: 0,
      max: 999,
      step: 1,
    });
  });
});
