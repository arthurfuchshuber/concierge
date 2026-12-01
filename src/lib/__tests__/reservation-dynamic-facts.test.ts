/**
 * 100% dos dados da reserva (01/12/2026): todo campo da Channex e do Airbnb tem destino; campo novo vira fato do
 * Dossiê sozinho; senha, valor e contato nunca chegam à IA.
 */
import { describe, expect, it } from "vitest";
import {
  KNOWN_RESERVATION_KEYS,
  buildReservationPlatformData,
  discoverDynamicReservationFacts,
  routeOfKey,
  sanitizePlatformFacts,
} from "@/lib/reservation-dynamic-facts";
import { RESERVATION_CANCELLATION_COLUMNS, RESERVATION_PLATFORM_FORBIDDEN_COLUMNS } from "@/lib/guest-ai/data/projections";

/** Reserva do Airbnb com TODOS os 70 campos que o proxy mandava em 01/12/2026 (valores fictícios). */
const AIRBNB_FULL: Record<string, unknown> = {
  airbnb_collected_tax_amount: 12.5,
  airbnb_collected_tax_details: [{ type: "ISS", amount: 12.5 }],
  base_price: 400,
  booked_at: "2026-11-20T10:00:00Z",
  cancellation_by_host: { applicable_reasons: ["emergency"], penalty_amount_listing_accurate: 50 },
  cancellation_host_fee: 0,
  cancellation_payout: 0,
  cancellation_policy_category: "moderate",
  cancellation_policy_id: 33,
  check_in_datetime: "2026-12-10T15:00:00-03:00",
  check_in_ends_at_datetime: "2026-12-10T23:00:00-03:00",
  check_out_datetime: "2026-12-12T11:00:00-03:00",
  cohost_payout: 10,
  confirmation_code: "HMABC12345",
  created_at: "2026-11-20T10:00:00Z",
  end_date: "2026-12-12",
  exclusive_for_airbnb_booking_snapshot: { activations: ["x"], is_exclusive_for_airbnb: false },
  extra_guest_fee: 0,
  guest_contextual_user_id: "u-1",
  guest_details: { number_of_adults: 2, number_of_children: 1, number_of_infants: 0, number_of_pets: 1 },
  guest_fee_base: 30,
  guest_fee_vat: 0,
  guest_first_name: "Ana",
  guest_id: 313538293,
  guest_joined_at: "2019-05-01",
  guest_last_name: "Souza",
  guest_phone_numbers: ["+55 45 99876-5432"],
  guest_preferred_locale: "pt-BR",
  guest_reputation: { category_ratings: [{ category: "cleanliness", rating: 5 }], review_count: 12, review_score: 4.9 },
  has_active_disaster: false,
  has_temporary_phone_numbers: false,
  host_contextual_user_id: "h-1",
  host_currency: "BRL",
  host_fee_base: 15,
  host_fee_vat: 0,
  host_id: 9,
  instant_booked: true,
  is_airbnborg_stay: false,
  is_guest_verified: true,
  listing_id: 123,
  nights: 2,
  offline_taxes: [],
  paid_out_amount: 0,
  pass_through_tax_amount: 0,
  pass_through_tax_amount_paid_to_host: 0,
  pass_through_tax_details: [],
  payout_amount: 380,
  payout_amount_before_taxes: 390,
  pricing_rule_details: [{ rule: "weekly", amount: -20 }],
  promotion_details: [],
  special_offer_id: null,
  standard_fees_details: [{ type: "cleaning", amount: 80 }],
  start_date: "2026-12-10",
  status_type: "accept",
  suggested_door_code: "4321",
  thread_id: 777,
  time_zone: "America/Sao_Paulo",
  updated_at: "2026-11-21T10:00:00Z",
};

describe("auto-descoberta de campos da reserva", () => {
  it("1) campo arbitrário NOVO vira fato do Dossiê da reserva e é registrado como novidade", () => {
    const d = discoverDynamicReservationFacts("airbnb", { ...AIRBNB_FULL, estimated_flight_number: "G3 1450" });
    expect(d.facts).toContainEqual({
      key: "extra_estimated_flight_number",
      title: "Estimated flight number (Airbnb)",
      value: "G3 1450",
      source: "airbnb",
    });
    expect(d.newKeys).toEqual(["estimated_flight_number"]);
    // na Channex também
    const c = discoverDynamicReservationFacts("channex", { arrival_date: "2026-12-10", car_plate_hint: "ABC1D23", guest_preferences: ["andar alto", "berço"] });
    expect(c.facts.map((f) => [f.key, f.value])).toEqual([
      ["extra_car_plate_hint", "ABC1D23"],
      ["extra_guest_preferences", "andar alto; berço"],
    ]);
  });

  it("2) nenhum campo do proxy do Airbnb fica sem destino; todo campo útil vira fato ou tem fluxo próprio", () => {
    const d = discoverDynamicReservationFacts("airbnb", AIRBNB_FULL);
    for (const k of KNOWN_RESERVATION_KEYS.airbnb) {
      const routed = Object.keys(d.routes).some((p) => p === k || p.startsWith(`${k}.`));
      expect(routed, `sem destino: ${k}`).toBe(true);
    }
    expect(d.newKeys).toEqual([]); // o catálogo de 01/12 cobre tudo o que veio
    const keys = d.facts.map((f) => f.key);
    for (const k of [
      "extra_check_in_datetime",
      "extra_check_in_ends_at_datetime",
      "extra_check_out_datetime",
      "extra_guest_preferred_locale",
      "extra_guest_joined_at",
      "extra_is_guest_verified",
      "extra_guest_reputation_review_count",
      "extra_guest_reputation_review_score",
      "extra_guest_reputation_category_ratings",
      "extra_instant_booked",
      "extra_is_airbnborg_stay",
      "extra_has_active_disaster",
      "extra_status_type",
      "extra_time_zone",
      "extra_cancellation_policy_category",
      "extra_cancellation_by_host_applicable_reasons",
      "extra_exclusive_for_airbnb_booking_snapshot_is_exclusive_for_airbnb",
      "extra_exclusive_for_airbnb_booking_snapshot_activations",
    ])
      expect(keys).toContain(k);
    expect(d.facts.find((f) => f.key === "extra_guest_reputation_category_ratings")?.value).toBe("category: cleanliness, rating: 5");
    expect(d.occupancy).toEqual({ adults: 2, children: 1, infants: 0, pets: 1 });
  });

  it("3) senha, valor financeiro e contato nunca viram fato; ficam no restrito certo", () => {
    const d = discoverDynamicReservationFacts("airbnb", { ...AIRBNB_FULL, gate_pin: "8888", wifi_password: "x", door_code_v2: "1" });
    const all = JSON.stringify(d.facts);
    for (const secret of ["4321", "8888", "380", "Souza", "99876"]) expect(all).not.toContain(secret);
    expect(d.restricted.credential).toMatchObject({ suggested_door_code: "4321", gate_pin: "8888", wifi_password: "x", door_code_v2: "1" });
    expect(Object.keys(d.restricted.financial)).toEqual(
      expect.arrayContaining(["payout_amount", "host_fee_base", "cohost_payout", "base_price", "standard_fees_details", "pricing_rule_details", "cancellation_by_host.penalty_amount_listing_accurate", "host_currency"]),
    );
    expect(routeOfKey("airbnb", "guest_last_name")).toBe("contact");
    expect(routeOfKey("channex", "customer.phone")).toBe("contact");
    expect(routeOfKey("channex", "customer.mail")).toBe("contact");
    expect(routeOfKey("airbnb", "new_secret_token")).toBe("credential");
    expect(routeOfKey("airbnb", "estimated_commission")).toBe("financial");
  });

  it("caso real (01/12/2026): `notes` em texto livre com valores ⇒ cada rótulo pela sua regra; nenhum valor vai à IA", () => {
    const notes =
      "Listing Base Price: 450.00 Transient Occupancy Tax Paid Amount: N/A Listing Cancellation Payout: 450.00 Listing Cancellation Host Fee: 67.50 Occupancy Tax Amount Paid To Host: N/A Extra Guest Fee: 0.00 Cohost Payout: 120.00 Number Of Pets: 1 Cleaning Fee: 80.00";
    const d = discoverDynamicReservationFacts("channex", { notes });
    expect(d.facts).toEqual([
      { key: "extra_notes_number_of_pets", title: "Notes number of pets (Channex)", value: "1", source: "channex" },
    ]);
    for (const v of ["450.00", "67.50", "120.00", "80.00"]) expect(JSON.stringify(d.facts)).not.toContain(v);
    expect(Object.keys(d.restricted.financial)).toEqual(
      expect.arrayContaining(["notes.listing_base_price", "notes.listing_cancellation_payout", "notes.cohost_payout", "notes.cleaning_fee", "notes.extra_guest_fee"]),
    );
    // valor solto com termo financeiro, mesmo com chave neutra
    const e = discoverDynamicReservationFacts("airbnb", { remark: "Repasse de R$ 300 ao anfitrião" });
    expect(e.facts).toEqual([]);
    expect(e.restricted.financial).toEqual({ remark: "Repasse de R$ 300 ao anfitrião" });
    // e o que já estava gravado antes da trava é barrado na leitura
    expect(
      sanitizePlatformFacts({ facts: [{ key: "extra_notes", title: "Notes (Channex)", value: notes, source: "channex" }] }).facts,
    ).toEqual([]);
  });

  it("valor mascarado ou vazio não vira fato (a Channex mascara desde 16/11)", () => {
    const d = discoverDynamicReservationFacts("channex", { notes: "***", arrival_hour: "", agent: "Airbnb" });
    expect(d.facts.map((f) => f.key)).toEqual(["extra_agent"]);
    expect(d.routes).toMatchObject({ notes: "masked", arrival_hour: "masked" });
  });

  it("revisão da Channex + reserva do Airbnb: fatos juntos, financeiro e credencial separados, novidades por fonte", () => {
    const b = buildReservationPlatformData(
      { attributes: { arrival_date: "2026-12-10", agent: "x", amount: "500.00", novo_canal_campo: "y" } },
      { ...AIRBNB_FULL, estimated_flight_number: "G3 1450" },
      "2026-12-01T12:00:00.000Z",
    );
    expect(b.facts.facts.map((f) => f.key)).toEqual(expect.arrayContaining(["extra_agent", "extra_novo_canal_campo", "extra_estimated_flight_number"]));
    expect(b.restricted.financial).toMatchObject({ "channex.amount": "500.00", "airbnb.payout_amount": 380 });
    expect(b.restricted.credential).toMatchObject({ "airbnb.suggested_door_code": "4321" });
    expect(b.newKeys).toEqual(
      expect.arrayContaining([
        { source: "channex", key: "novo_canal_campo" },
        { source: "airbnb", key: "estimated_flight_number" },
      ]),
    );
    expect(b.facts.occupancy?.pets).toBe(1);
  });

  it("leitura da IA revalida o que veio do banco (defesa em profundidade)", () => {
    const s = sanitizePlatformFacts({
      facts: [
        { key: "extra_status_type", title: "Situação", value: "accept", source: "airbnb" },
        { key: "extra_suggested_door_code", title: "x", value: "4321", source: "airbnb" },
        { key: "extra_payout_amount", title: "x", value: "380", source: "airbnb" },
        { key: "nao_extra", title: "x", value: "y", source: "airbnb" },
      ],
      occupancy: { adults: 2, children: 0, infants: 0, pets: 1 },
    });
    expect(s.facts.map((f) => f.key)).toEqual(["extra_status_type"]);
    expect(s.occupancy?.pets).toBe(1);
    expect(sanitizePlatformFacts(null)).toEqual({ facts: [], occupancy: null });
  });

  it("a IA só lê a coluna classificada; bruto e restrito nunca entram na projeção", () => {
    const cols = RESERVATION_CANCELLATION_COLUMNS.join(",");
    for (const f of RESERVATION_PLATFORM_FORBIDDEN_COLUMNS) {
      expect(cols.split(",").some((c) => c === f || c.endsWith(`:${f}`) || c.includes(`${f}->`))).toBe(false);
    }
    expect(cols).toContain("platform_facts:ota_reservation_facts");
  });
});
