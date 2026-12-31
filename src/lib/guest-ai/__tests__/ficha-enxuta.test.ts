import { describe, expect, it } from "vitest";
import { compactEntries, compactSheetEnabled } from "@/lib/guest-ai/compact-sheet";
import { normalizePropertyDossier } from "@/lib/guest-ai/dossier/normalize";

const fact = (key: string, value: string) => ({ id: `listing:fact:${key}`, value });

describe("ficha sem ruído técnico (E1)", () => {
  it("sai só o técnico da integração", () => {
    const out = compactEntries([
      fact("extra_images", "category: listing, extra_medium_url: https://x/y.jpg"),
      fact("extra_channex_listing_id", "1081915824812637088"),
      fact("extra_pricing_settings_default_pass_through_taxes_collection_type", "stacked airbnb collected tax"),
      fact("extra_channex_booking_setting_cancellation_policy_settings_eligible_cancellation_policies", "flexible, moderate"),
      fact("extra_synchronization_category", "sync_all"),
    ]);
    expect(out).toEqual([]);
  });

  it("valor, regra, horário e preço ficam como estavam", () => {
    const kept = [
      { id: "f:wifi", value: "rede da casa" },
      fact("regras_publicas", "Sem festas"),
      fact("extra_booking_settings_check_out_time", "10"),
      fact("extra_pricing_settings_standard_fees", "amount: 130, fee_type: pass through cleaning fee"),
      fact("extra_pricing_settings_pass_through_taxes_collection_type", "stacked airbnb collected tax"),
      fact("extra_locked_attributes", "listing.amenities.coffee_maker"),
      fact("extra_descriptions_locale", "pt"),
      fact("extra_booking_settings_guest_controls_allows_pets_as_host", "Não"),
      fact("extra_booking_settings_cancellation_policy_settings_lts_cancellation_policy_id", "cancel long term fair"),
    ];
    expect(compactEntries(kept)).toEqual(kept);
  });

  it("cômodos perdem só os números internos", () => {
    const [rooms] = compactEntries([fact("extra_rooms", "id: 238, is_private: Sim, listing_id: 861, room_type: bedroom; id: 239, is_private: Não, listing_id: 861, room_type: kitchen")]);
    expect(rooms!.value).toBe("is_private: Sim, room_type: bedroom; is_private: Não, room_type: kitchen");
  });

  it("desligada por padrão; só on liga", () => {
    expect(compactSheetEnabled({})).toBe(false);
    expect(compactSheetEnabled({ GUEST_AI_COMPACT_SHEET: "on" })).toBe(true);
  });
});

describe("fatos curtos com o mesmo valor não se engolem", () => {
  it("animais e fumar continuam os dois; texto longo igual segue unificado", () => {
    const longo = "Proibido realizar festas ou eventos no imóvel, em qualquer horário.";
    const f = (key: string, title: string, content: string) => ({ key, title, content });
    const d = normalizePropertyDossier({
      target: { propertyId: "p1", tenantId: "t1", role: "primary", audiences: ["P"], purpose: "reservation_context" },
      retrievedAt: "2026-12-31T00:00:00Z",
      sources: {
        property: { id: "p1" },
        faqs: [],
        checkout: [],
        emergency: [],
        manuals: [],
        recommendations: [],
        entries: [],
        listingNormalized: { facts: [f("a", "Permite animais", "Não"), f("b", "Permite fumar", "Não"), f("c", "Regras", longo), f("d", "Avisos", longo)] },
      },
      buildPlaybook: () => [],
    } as never);
    expect(d.entries.map((e) => e.label)).toEqual(["Permite animais", "Permite fumar", "Regras"]);
  });
});
