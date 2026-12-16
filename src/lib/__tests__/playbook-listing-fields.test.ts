import { describe, expect, it } from "vitest";
import { buildPlaybook, type PlaybookSource } from "@/lib/playbook-build";
import { dossierListingSettings, listingFieldPatch, listingFieldValue, listingRowAlwaysVisible, PLAYBOOK_LISTING_EXTRA_FIELDS, PLAYBOOK_LISTING_FIELDS } from "@/lib/playbook-listing-fields";
import { buildWriteback, mergeIntoSettings } from "@/lib/listing-writeback";

const source: PlaybookSource = { property: {}, entries: [], faqs: [], checkout: [], emergency: [], manuals: [], providers: [], listingEditable: true,
  listingSettings: { booking_setting: { instant_booking_allowed_category: "everyone", guest_controls: { allows_pets_as_host: true, allows_children_as_host: false, allows_infants_as_host: true, allows_smoking_as_host: false, allows_events_as_host: false, pet_capacity: 2 } }, availability_rule: { default_min_nights: 3, default_max_nights: 30 } } };

describe("regras editáveis exclusivamente no Dossiê", () => {
  for (const field of PLAYBOOK_LISTING_FIELDS) {
    it(`${field.key}: edição explícita gera envio e leitura do mesmo dado canônico`, () => {
      const settings = source.listingSettings ?? {};
      const id = `f:${field.key}`;
      const current = listingFieldValue(settings, id);
      const draft = field.kind === "boolean" ? String(!current) : "5";
      const rows = buildPlaybook(source).flatMap((section) => section.rows);
      const row = rows.find((item) => item.id === id);
      expect(row?.edit).toBe(field.kind === "boolean" ? "bool" : "int");
      expect(rows.filter((item) => item.id === id)).toHaveLength(1);
      const built = buildWriteback({ channelId: "channel", mappingId: "mapping", current: settings, patch: listingFieldPatch(id, draft) });
      expect(built.errors).toEqual([]);
      expect(built.requests).toHaveLength(1);
      const request = built.requests[0];
      if (!request) throw new Error("Missing request");
      const reflected = mergeIntoSettings(settings, request);
      expect(listingFieldValue(reflected, id)).toBe(field.kind === "boolean" ? draft === "true" : 5);
      expect(buildWriteback({ channelId: "channel", mappingId: "mapping", current: reflected, patch: listingFieldPatch(id, draft) }).requests).toEqual([]);
    });
  }
  it("não converte ausência de regra em permissão", () => {
    expect(listingFieldValue({}, "f:criancas_permitidas")).toBeNull();
    const row = buildPlaybook({ ...source, listingSettings: {} }).flatMap((section) => section.rows).find((item) => item.id === "f:criancas_permitidas");
    expect(row?.raw).toBe("");
    expect(row?.empty).toBe(true);
  });
  it("pausa não oferece edição externa", () => {
    const row = buildPlaybook({ ...source, listingEditable: false }).flatMap((section) => section.rows).find((item) => item.id === "f:fumar");
    expect(row?.edit).toBeNull();
  });
  it("não interpreta texto livre como autorização", () => {
    expect(() => listingFieldPatch("f:animais_de_estimacao", "pode trazer pets")).toThrow();
    expect(() => listingFieldPatch("f:estadia_minima", "3.5")).toThrow();
  });
  it("não expõe credenciais, identificadores nem o que é da ferramenta de preços ao editor das regras", () => {
    // Desde 16/12/2026 um campo simples e não sensível do anúncio (`rate`) vira linha editável; o resto segue fora.
    expect(dossierListingSettings({ booking_setting: { token: "private", listing_id: "9", guest_controls: { allows_pets_as_host: false, pin: "private" } }, pricing_setting: { rate: 500, default_daily_price: 300, weekend_price: 1000 } }))
      .toEqual({ booking_setting: { guest_controls: { allows_pets_as_host: false } }, availability_rule: {}, pricing_setting: { rate: 500 } });
  });
});
describe("payload incompleto ou inválido do anúncio (04/12/2026)", () => {
  it.each([
    ["nulo", null],
    ["indefinido", undefined],
    ["texto", "x"],
    ["lista", []],
    ["sem grupos", {}],
    ["booking_setting nulo", { booking_setting: null, availability_rule: null }],
    ["guest_controls texto", { booking_setting: { guest_controls: "?" }, availability_rule: "?" }],
    ["tipos trocados", { booking_setting: { guest_controls: { allows_pets_as_host: "true", pet_capacity: "2" } }, availability_rule: { default_min_nights: 2.5 } }],
  ])("%s ⇒ estado neutro, sem exceção", (_, settings) => {
    for (const field of PLAYBOOK_LISTING_FIELDS) expect(listingFieldValue(settings, `f:${field.key}`)).toBeNull();
    expect(dossierListingSettings(settings)).toEqual({ booking_setting: { guest_controls: {} }, availability_rule: {} });
    const rows = buildPlaybook({ ...source, listingSettings: (settings ?? {}) as Record<string, unknown> }).flatMap((s) => s.rows);
    for (const field of PLAYBOOK_LISTING_FIELDS) {
      const row = rows.find((r) => r.id === `f:${field.key}`);
      expect(row?.empty).toBe(true);
      expect(row?.raw).toBe("");
    }
  });
  it("valor parcial: o que veio aparece, o resto fica neutro", () => {
    const s = { booking_setting: { guest_controls: { allows_pets_as_host: false } } };
    expect(listingFieldValue(s, "f:animais_de_estimacao")).toBe(false);
    expect(listingFieldValue(s, "f:estadia_minima")).toBeNull();
  });
  it("rejeita valor fora do padrão com mensagem amigável", () => {
    expect(() => listingFieldPatch("f:fumar", "sim")).toThrow("Escolha Permitido ou Não permitido.");
    expect(() => listingFieldPatch("f:fumar", "")).toThrow("Escolha Permitido ou Não permitido.");
    expect(() => listingFieldPatch("f:limite_de_pets", "dois")).toThrow("Informe um número inteiro.");
    expect(() => listingFieldPatch("f:limite_de_pets", "-1")).toThrow("Informe um número inteiro.");
    expect(() => listingFieldPatch("f:estadia_minima", "0")).toThrow("Informe um número entre 1 e 1125.");
    expect(() => listingFieldPatch("f:estadia_maxima", "1126")).toThrow("Informe um número entre 1 e 1125.");
    expect(() => listingFieldPatch("f:desconhecido", "1")).toThrow("Campo do anúncio desconhecido.");
  });
  it("estadia máxima de 1125 noites (padrão do Airbnb) pode ser regravada", () => {
    expect(listingFieldPatch("f:estadia_maxima", "1125")).toEqual({ availability: { default_max_nights: 1125 } });
  });
});

describe("campos editáveis do Airbnb ficam sempre à vista (16/12/2026)", () => {
  const ids = [...PLAYBOOK_LISTING_FIELDS, ...PLAYBOOK_LISTING_EXTRA_FIELDS].map((f) => `f:${f.key}`);
  it("anúncio sem nenhum valor: toda linha editável nasce vazia e mesmo assim fica na tela", () => {
    const rows = buildPlaybook({ ...source, listingSettings: {} }).flatMap((s) => s.rows);
    for (const id of ids) {
      const row = rows.find((r) => r.id === id);
      expect(row?.empty, id).toBe(true);
      expect(row && listingRowAlwaysVisible(row), id).toBe(true);
    }
  });
  it("taxa zerada conta como vazia e continua na tela", () => {
    const settings = { pricing_setting: { standard_fees: [{ fee_type: "PASS_THROUGH_CLEANING_FEE", amount: 0 }] } };
    const row = buildPlaybook({ ...source, listingSettings: settings }).flatMap((s) => s.rows).find((r) => r.id === "f:taxa_de_limpeza");
    expect(row?.empty).toBe(true);
    expect(row && listingRowAlwaysVisible(row)).toBe(true);
  });
  it("anúncio sem edição (pausado): a linha vazia segue oculta", () => {
    const rows = buildPlaybook({ ...source, listingEditable: false, listingSettings: {} }).flatMap((s) => s.rows);
    for (const id of ids) expect(listingRowAlwaysVisible(rows.find((r) => r.id === id)!), id).toBe(false);
  });
  it("campo que não é do anúncio segue a regra de ocultar quando vazio", () => {
    const rows = buildPlaybook({ ...source, listingSettings: {} }).flatMap((s) => s.rows);
    const others = rows.filter((r) => r.empty && !ids.includes(r.id));
    expect(others.length).toBeGreaterThan(0);
    for (const r of others) expect(listingRowAlwaysVisible(r), r.id).toBe(false);
  });
});

describe("campo novo do Airbnb vira linha editável sozinho (16/12/2026)", () => {
  const raw = {
    booking_setting: { instant_booking_allowed_category: "everyone", guest_controls: { allows_pets_as_host: true, channel_token: "segredo" } },
    availability_rule: { default_min_nights: 2, allow_rtb_above_max_nights: false, campo_inedito: 3 },
    pricing_setting: { listing_currency: "BRL", default_daily_price: 290, guests_included: 2, price_per_extra_person: 0,
      standard_fees: [{ fee_type: "PASS_THROUGH_PARKING_FEE", amount: 40, charge_period: "PER_NIGHT" }, { fee_type: "PASS_THROUGH_CLEANING_FEE", amount: 160 }] },
  };
  const rowsOf = (settings: unknown, editable = true) => buildPlaybook({ ...source, listingEditable: editable, listingSettings: dossierListingSettings(settings) }).flatMap((s) => s.rows);

  it("campo sim/não, número novo e taxa nova entram editáveis, uma vez cada", () => {
    const rows = rowsOf(raw);
    const flag = rows.find((r) => r.id === "f:anuncio_campo__availability__allow_rtb_above_max_nights");
    expect(flag).toMatchObject({ label: "Aceitar pedidos acima da estadia máxima", value: "Não", raw: "false", edit: "bool" });
    expect(rows.find((r) => r.id === "f:anuncio_campo__availability__campo_inedito")).toMatchObject({ label: "Campo inedito", raw: "3", edit: "text" });
    expect(rows.find((r) => r.id === "f:anuncio_taxa__pass_through_parking_fee")).toMatchObject({ label: "Taxa: parking", value: "R$ 40,00 por noite", edit: "int" });
    expect(rows.filter((r) => r.id.startsWith("f:anuncio_taxa__"))).toHaveLength(1);
    for (const r of rows.filter((x) => x.id.startsWith("f:anuncio_"))) expect(listingRowAlwaysVisible(r), r.id).toBe(true);
  });
  it("chave sensível nunca chega ao navegador nem vira linha", () => {
    expect(JSON.stringify(dossierListingSettings(raw))).not.toContain("segredo");
    expect(rowsOf(raw).some((r) => r.id.includes("channel_token"))).toBe(false);
  });
  it("quando o Airbnb deixa de expor o campo, a linha some", () => {
    const { campo_inedito: _gone, ...rule } = raw.availability_rule;
    expect(rowsOf({ ...raw, availability_rule: rule }).some((r) => r.id.endsWith("campo_inedito"))).toBe(false);
  });
  it("a edição da linha vira envio ao Airbnb", () => {
    expect(listingFieldPatch("f:anuncio_campo__availability__campo_inedito", "5")).toEqual({ dynamic: [{ block: "availability", key: "campo_inedito", value: "5" }] });
    expect(listingFieldPatch("f:anuncio_taxa__pass_through_parking_fee", "55")).toEqual({ fees: [{ fee_type: "PASS_THROUGH_PARKING_FEE", amount: 55 }] });
    const built = buildWriteback({ channelId: "c", mappingId: "m", current: { ...raw, availability_rule: { ...raw.availability_rule, booking_lead_time: 1, max_days_notice: 270, default_max_nights: 30, turnover_days: 0 } }, patch: listingFieldPatch("f:anuncio_campo__availability__campo_inedito", "5") });
    expect(built.errors).toEqual([]);
    expect((built.requests[0]!.body as { availability_settings: Record<string, unknown> }).availability_settings["campo_inedito"]).toBe(5);
  });
  it("anúncio sem edição: a linha aparece só para leitura", () => {
    expect(rowsOf(raw, false).find((r) => r.id === "f:anuncio_campo__availability__campo_inedito")?.edit).toBeNull();
  });
});
