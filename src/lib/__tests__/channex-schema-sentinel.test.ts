import { describe, expect, it } from "vitest";
import { flattenPayload, healMissing, observeSchema, type SchemaEntry } from "@/lib/channex-schema-sentinel";
import { buildReservationPlatformData, planPlatformBackfill } from "@/lib/reservation-dynamic-facts";

const T = (n: number) => `2026-11-${String(n).padStart(2, "0")}T12:00:00.000Z`;

/** Payload real pós-16/11 (notas mascaradas), reduzido. */
const masked = {
  notes: "***",
  amount: "341.86",
  ota_commission: "76.14",
  arrival_hour: "15:00",
  meta: { amount_type: "Payout Amount", cohost_payout: "113.30", listing_id: "1665210090065917709" },
  customer: { name: "Ana", language: "***" },
  raw_message: JSON.stringify({ reservation: { guest_preferred_locale: "pt-BR", guest_last_name: "***" } }),
  rooms: [{ amount: "341.86", days: { "2026-12-03": "161.86" }, services: [{ type: "Cleaning Fee", name: "Cleaning Fee", total_price: "180.00" }] }],
};
const before = { ...masked, notes: "Listing Base Price: 238.00\nCleaning Fee: 180.00\n", customer: { name: "Ana", language: "pt" } };

function learn(payloads: Array<Record<string, unknown>>): Map<string, SchemaEntry> {
  const reg = new Map<string, SchemaEntry>();
  payloads.forEach((p, i) => {
    for (const u of observeSchema("channex", reg, flattenPayload(p), T(i + 1), { alerts: false }).updates) reg.set(u.path, u);
  });
  return reg;
}

describe("Schema Sentinel — retrato do payload", () => {
  it("todo nó vira caminho com estado; JSON interno do Airbnb (raw_message) também é aberto", () => {
    const snap = flattenPayload(masked);
    expect(snap.get("notes")).toBe("masked");
    expect(snap.get("customer.language")).toBe("masked");
    expect(snap.get("rooms[].services[].total_price")).toBe("filled");
    expect(snap.get("rooms[].days.<data>")).toBe("filled");
    expect(snap.get("raw_message.reservation.guest_last_name")).toBe("masked");
    // só nomes e estados: nenhum valor
    expect(JSON.stringify([...snap])).not.toContain("341.86");
  });
});

describe("Schema Sentinel — campo novo", () => {
  it("chave inédita é registrada como novidade e já vira fato no Dossiê", () => {
    const reg = learn([before, before, before]);
    const novo = { ...before, guest_vibe: "tranquilo" };
    const r = observeSchema("channex", reg, flattenPayload(novo), T(10));
    expect(r.newPaths).toEqual(["guest_vibe"]);
    const built = buildReservationPlatformData(novo, null, T(10));
    expect(built.facts.facts.find((f) => f.key === "extra_guest_vibe")?.value).toBe("tranquilo");
    expect(built.newKeys).toContainEqual({ source: "channex", key: "guest_vibe" });
  });
});

describe("Schema Sentinel — desvio (mascarado/ausente) gera alerta uma vez", () => {
  const reg = learn([before, before, before, before]);

  it("campo que vinha preenchido e chega «***» vira desvio", () => {
    const r = observeSchema("channex", reg, flattenPayload(masked), T(20));
    const paths = r.drift.map((d) => `${d.path}:${d.kind}`);
    expect(paths).toContain("notes:masked");
    expect(paths).toContain("customer.language:masked");
    const notes = r.updates.find((u) => u.path === "notes")!;
    expect(notes.alerted_at).toBe(T(20));
  });

  it("não repete o alerta enquanto o campo continua mascarado", () => {
    const reg2 = new Map(reg);
    for (const u of observeSchema("channex", reg2, flattenPayload(masked), T(20)).updates) reg2.set(u.path, u);
    expect(observeSchema("channex", reg2, flattenPayload(masked), T(21)).drift.find((d) => d.path === "notes")).toBeUndefined();
  });

  const apply = (r: Map<string, SchemaEntry>, p: Record<string, unknown>, at: string) => {
    const out = observeSchema("channex", r, flattenPayload(p), at);
    for (const u of out.updates) r.set(u.path, u);
    return out;
  };
  const at = (min: number) => new Date(Date.parse(T(20)) + min * 60_000).toISOString();

  it("oscilação curta preenchido ⇄ mascarado (reserva nova) NÃO realerta — caso de 03–04/12/2026", () => {
    const reg2 = new Map(reg);
    expect(apply(reg2, masked, at(0)).drift.some((d) => d.path === "notes")).toBe(true);
    let realertas = 0;
    // 30 reservas novas: cada uma chega preenchida e, segundos depois, mascarada
    for (let i = 1; i <= 30; i += 1) {
      apply(reg2, before, at(i * 60));
      realertas += apply(reg2, masked, at(i * 60 + 1)).drift.filter((d) => d.path === "notes").length;
    }
    expect(realertas).toBe(0);
    expect(reg2.get("notes")!.alerted_at).toBe(at(0));
    expect(reg2.get("notes")!.filled_streak).toBe(0);
  });

  it("5 preenchidos seguidos, mas antes de 24 h: continua sem rearmar", () => {
    const reg2 = new Map(reg);
    apply(reg2, masked, at(0));
    for (let i = 1; i <= 6; i += 1) apply(reg2, before, at(i));
    expect(reg2.get("notes")!.filled_streak).toBe(6);
    expect(reg2.get("notes")!.alerted_at).toBe(at(0));
    expect(apply(reg2, masked, at(10)).drift.some((d) => d.path === "notes")).toBe(false);
  });

  it("estável (5 seguidos e 24 h depois do alerta): rearma, e uma nova perda volta a alertar uma vez", () => {
    const reg2 = new Map(reg);
    apply(reg2, masked, at(0));
    for (let i = 0; i < 5; i += 1) apply(reg2, before, at(24 * 60 + i));
    expect(reg2.get("notes")!.alerted_at).toBeNull();
    expect(apply(reg2, masked, at(25 * 60)).drift.some((d) => d.path === "notes")).toBe(true);
    expect(apply(reg2, masked, at(25 * 60 + 1)).drift.some((d) => d.path === "notes")).toBe(false);
  });

  it("ausência zera a sequência de preenchidos", () => {
    const reg2 = new Map(reg);
    apply(reg2, before, at(0));
    const { arrival_hour: _drop, ...semHora } = before;
    apply(reg2, semHora, at(1));
    expect(reg2.get("arrival_hour")!.filled_streak).toBe(0);
  });

  it("campo que sempre vinha e deixou de ser enviado vira desvio «missing»", () => {
    const { arrival_hour: _drop, ...semHora } = before;
    const r = observeSchema("channex", reg, flattenPayload(semHora), T(30));
    expect(r.drift).toContainEqual({ path: "arrival_hour", kind: "missing", lastFilledAt: T(4) });
  });

  it("lista vazia não acusa os filhos (cancelada sem serviços não é desvio)", () => {
    const cancelada = { ...before, rooms: [{ amount: "0", days: {}, services: [] }] };
    const r = observeSchema("channex", reg, flattenPayload(cancelada), T(31));
    expect(r.drift.some((d) => d.path.startsWith("rooms[].services[]"))).toBe(false);
  });

  it("semeadura/backfill (alerts: false) só aprende, nunca alerta", () => {
    expect(observeSchema("channex", reg, flattenPayload(masked), T(40), { alerts: false }).drift).toEqual([]);
  });
});

describe("Autocura", () => {
  it("financeiro com notes mascaradas é recomposto pelo payload estruturado, com a fonte anotada", () => {
    const h = healMissing(masked, ["notes"]);
    const by = Object.fromEntries(h.map((x) => [x.path, x]));
    expect(by["notes.cleaning_fee"]).toMatchObject({ value: 180, healed: true, healed_from: "rooms[].services (Cleaning Fee)" });
    expect(by["notes.cohost_payout"]).toMatchObject({ value: 113.3, healed_from: "meta.cohost_payout" });
    expect(by["notes.listing_base_price"]).toMatchObject({ value: 238 });
  });

  it("sem fonte real, nada é inventado (sem diária-base por diferença)", () => {
    const h = healMissing({ notes: "***", amount: "500.00" }, ["notes"]);
    expect(h.map((x) => x.path)).toEqual(["notes.listing_cancellation_payout"]);
  });

  it("idioma mascarado vem do nó irmão (reserva do Airbnb dentro do payload)", () => {
    expect(healMissing(masked, ["customer.language"])).toEqual([
      { path: "customer.language", value: "pt-BR", healed: true, healed_from: "raw_message.reservation.guest_preferred_locale" },
    ]);
  });

  it("sem irmão, herda do cadastro do anúncio (raw_settings)", () => {
    const h = healMissing({ arrival_hour: "***" }, ["arrival_hour"], { booking_setting: { arrival_hour: "14:00" } });
    expect(h).toEqual([{ path: "arrival_hour", value: "14:00", healed: true, healed_from: "anúncio.booking_setting.arrival_hour" }]);
  });

  it("recomposto entra no Dossiê marcado healed; financeiro recomposto vai ao restrito, nunca à IA", () => {
    const healed = healMissing(masked, ["notes", "customer.language"]);
    const built = buildReservationPlatformData(masked, null, T(5), healed);
    const lang = built.facts.facts.find((f) => f.key === "extra_customer_language")!;
    expect(lang).toMatchObject({ value: "pt-BR", healed: true, healed_from: "raw_message.reservation.guest_preferred_locale" });
    expect(built.restricted.financial["channex.notes.cleaning_fee"]).toMatchObject({ value: 180, healed: true });
    expect(JSON.stringify(built.facts)).not.toMatch(/113\.3|cleaning_fee|cohost/);
  });
});

describe("Backfill retroativo — idempotente", () => {
  const rows = [
    { id: "b", property_id: "p", source: "channex", created_at: T(2), raw_payload: masked, ota_reservation_facts: null },
    { id: "a", property_id: "p", source: "channex", created_at: T(1), raw_payload: before, ota_reservation_facts: null },
    { id: "c", property_id: "p", source: "channex", created_at: T(3), raw_payload: masked, ota_reservation_facts: { v: 1, heal_v: 1, facts: [] } },
    { id: "d", property_id: "p", source: "airbnb", created_at: T(1), raw_payload: null, ota_reservation_facts: null },
  ];

  it("seleciona só Channex com bruto e sem fatos, em ordem cronológica", () => {
    expect(planPlatformBackfill(rows).map((r) => r.id)).toEqual(["a", "b"]);
  });

  it("mascarada com fatos antigos (sem a marca da autocura) também é reparada; com a marca, não", () => {
    const antiga = { id: "e", property_id: "p", source: "channex", created_at: T(4), raw_payload: masked, ota_reservation_facts: { v: 1, facts: [] } };
    const marcada = { ...antiga, id: "f", ota_reservation_facts: { v: 1, heal_v: 1, facts: [] } };
    const limpa = { ...antiga, id: "g", raw_payload: before };
    expect(planPlatformBackfill([antiga, marcada, limpa]).map((r) => r.id)).toEqual(["e"]);
    // envelope antigo { attributes } também é reconhecido
    expect(planPlatformBackfill([{ ...antiga, id: "h", raw_payload: { type: "booking_revision", attributes: masked } }]).map((r) => r.id)).toEqual(["h"]);
  });

  it("rodar de novo depois do reparo não seleciona nada; mesma entrada ⇒ mesmos fatos", () => {
    const repaired = rows.map((r) => (r.id === "a" || r.id === "b" ? { ...r, ota_reservation_facts: buildReservationPlatformData(r.raw_payload as Record<string, unknown>, null, T(9)).facts } : r));
    expect(planPlatformBackfill(repaired)).toEqual([]);
    const a1 = buildReservationPlatformData(masked, null, T(9), healMissing(masked, ["notes"]));
    const a2 = buildReservationPlatformData(masked, null, T(9), healMissing(masked, ["notes"]));
    expect(a2).toEqual(a1);
  });
});
