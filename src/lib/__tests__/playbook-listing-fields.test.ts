import { describe, expect, it } from "vitest";
import { buildPlaybook, type PlaybookSource } from "@/lib/playbook-build";
import { dossierListingSettings, listingFieldPatch, listingFieldValue, PLAYBOOK_LISTING_FIELDS } from "@/lib/playbook-listing-fields";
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
  it("não expõe campos brutos nem credenciais ao editor das regras", () => {
    expect(dossierListingSettings({ booking_setting: { token: "private", guest_controls: { allows_pets_as_host: false, pin: "private" } }, pricing_setting: { rate: 500 } })).toEqual({ booking_setting: { guest_controls: { allows_pets_as_host: false } }, availability_rule: {} });
  });
});