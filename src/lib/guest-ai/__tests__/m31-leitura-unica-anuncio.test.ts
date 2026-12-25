/**
 * M3.1 (bloco A2): taxas e regras de estadia da Guest AI partem da MESMA leitura do Dossiê
 * (`effectiveListingSettings`: leitura ao vivo do Airbnb por cima da cópia do canal).
 */
import { describe, expect, it } from "vitest";
import { issue } from "@/lib/guest-ai/trust";
import type { ValidatedTurn } from "@/lib/guest-ai/types";
import { fetchFeeAuthorization } from "@/lib/guest-ai/data/fee-facts.server";
import { fetchPropertyOccupancy } from "@/lib/guest-ai/data/property-calendar.server";
import { normalizeListing } from "@/lib/channex-listing.server";

type Row = Record<string, unknown>;
const P = "p1";
const NOW = new Date("2026-12-17T12:00:00Z");
const turn = issue("turn", {
  surface: "airbnb",
  conversationId: "conv",
  messageId: "g1",
  propertyId: P,
  tenantId: "conta",
  guestSessionId: "airbnb:x",
  conversationStatus: "ai",
  reservationId: null,
  guestName: null,
  messageCreatedAt: null,
}) as ValidatedTurn;

/** Banco mínimo encadeável: devolve as linhas já projetadas de cada tabela. */
function fakeDb(tables: Record<string, Row[]>) {
  const from = (table: string) => {
    let rows = [...(tables[table] ?? [])];
    const q: Record<string, unknown> = {};
    for (const op of [
      "select",
      "eq",
      "in",
      "neq",
      "is",
      "not",
      "or",
      "gte",
      "gt",
      "lte",
      "lt",
      "order",
      "limit",
      "abortSignal",
    ])
      q[op] = () => q;
    q["range"] = (a: number, b: number) => ((rows = rows.slice(a, b + 1)), q);
    q["maybeSingle"] = async () => ({ data: rows[0] ?? null, error: null });
    q["then"] = (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) =>
      Promise.resolve({ data: rows, error: null }).then(ok, ko);
    return q;
  };
  return { from } as never;
}

const fee = (amount: number) => ({
  fee_type: "PASS_THROUGH_CLEANING_FEE",
  amount,
  amount_type: "flat",
  charge_type: "PER_GROUP",
  charge_period: "PER_BOOKING",
});
const listing = (over: Row): Row => ({
  property_id: P,
  airbnb_listing_id: "111",
  channex_channel_id: "ch",
  synced_at: "2026-12-17T06:00:00Z",
  sync_paused_at: null,
  not_found_at: null,
  ...over,
});

describe("taxas", () => {
  const amounts = async (over: Row) => {
    const db = fakeDb({ property_listing_raw_data: [listing(over)] });
    return JSON.stringify((await fetchFeeAuthorization(turn, { now: NOW }, { db })).authorized);
  };
  const copy = { standard_fees: [fee(150)], listing_currency: "BRL" };

  it("a taxa editada direto no Airbnb vale por cima da cópia do canal", async () => {
    const live = await amounts({
      ...copy,
      live_pricing: { standard_fees: [fee(260)], listing_currency: "BRL" },
    });
    expect(live).toBe(await amounts({ standard_fees: [fee(260)], listing_currency: "BRL" }));
    expect(live).not.toBe(await amounts(copy));
  });
  it("taxa removida no Airbnb não volta pela cópia antiga", async () => {
    expect(
      await amounts({ ...copy, live_pricing: { standard_fees: [], listing_currency: "BRL" } }),
    ).toBe("[]");
  });
  it("taxa nula na leitura ao vivo é desconhecida: a cópia não autoriza valor", async () => {
    const live_pricing = { standard_fees: null, listing_currency: "BRL" };
    expect(await amounts({ ...copy, live_pricing })).toBe("[]");
    // o Dossiê, que lê o documento inteiro, também não mostra a taxa da cópia
    const raw = { pricing_setting: copy, live_listing: { pricing_settings: live_pricing } };
    expect(JSON.stringify(normalizeListing({}, raw))).not.toContain("150");
  });
  it("campo ausente na leitura ao vivo continua valendo pela cópia", async () => {
    const before = await amounts(copy);
    expect(await amounts({ ...copy, live_pricing: { listing_currency: "BRL" } })).toBe(before);
    expect(await amounts({ ...copy, live_pricing: { standard_fees: [fee(150)] } })).toBe(before);
  });
  it("sem leitura ao vivo, ou com valores iguais, o resultado é o de antes", async () => {
    const before = await amounts(copy);
    expect(before).toContain("150");
    expect(await amounts({ ...copy, live_pricing: null })).toBe(before);
    expect(
      await amounts({
        ...copy,
        live_pricing: { standard_fees: [fee(150)], listing_currency: "BRL" },
      }),
    ).toBe(before);
  });
});

describe("regras de estadia", () => {
  const requested = async (over: Row) => {
    const db = fakeDb({
      property_chat_messages: [
        {
          id: "g1",
          conversation_id: "conv",
          role: "user",
          sender_type: "guest",
          is_internal_note: false,
          content: "Tem disponibilidade de 20/12 a 21/12?",
        },
      ],
      property_listing_raw_data: [listing(over)],
      properties: [
        {
          id: P,
          name: "Studio",
          city: "Foz do Iguaçu",
          owner_id: "conta",
          owner_contact_id: null,
          archived_at: null,
          airbnb_listing_url: null,
        },
      ],
    });
    return (await fetchPropertyOccupancy(turn, { today: "2026-12-17" }, { db, prices: null }))
      .requested;
  };
  const copy = { availability_rule: { default_min_nights: 1, max_days_notice: 365 } };

  it("o mínimo lido ao vivo vale por cima da cópia do canal", async () => {
    expect(await requested(copy)).toMatchObject({ minNights: 1, bookable: "sim" });
    expect(
      await requested({ ...copy, live_availability_rules: { default_min_nights: 3 } }),
    ).toMatchObject({
      minNights: 3,
      bookable: "nao",
    });
  });
  it("campo que a leitura ao vivo não traz continua valendo pela cópia", async () => {
    const r = await requested({
      availability_rule: { default_min_nights: 1, max_days_notice: 2 },
      live_availability_rules: { default_min_nights: 1 },
    });
    expect(r).toMatchObject({ withinBookingWindow: false, bookable: "nao" });
  });
  it("sem leitura ao vivo, ou com valores iguais, o resultado é o de antes", async () => {
    const before = await requested(copy);
    expect(await requested({ ...copy, live_availability_rules: null })).toEqual(before);
    expect(await requested({ ...copy, live_availability_rules: copy.availability_rule })).toEqual(
      before,
    );
  });
});
