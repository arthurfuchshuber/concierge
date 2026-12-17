// M7.6.2 / M7.6.3 · oráculo dos fatos comerciais do anúncio (pets, taxas, antecedência). Funções puras.
import { describe, expect, it } from "vitest";
import { buildDynamicRestrictions } from "@/lib/guest-ai/calendar-occupancy";
import { leadTimeLine } from "@/lib/channex-listing.server";
import {
  KNOWN_FEE_TYPES,
  PET_FEE_TYPE,
  SYNC_STALE_AFTER_HOURS,
  feeFacts,
  isSyncFresh,
  leadTimeFact,
  leadTimeText,
  petPolicy,
} from "@/lib/listing-commercial-facts";

const NOW = new Date("2026-12-17T12:00:00Z");
const fresh = "2026-12-17T10:00:00Z";
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();

const fee = (fee_type: string, amount: unknown, extra: Record<string, unknown> = {}) => ({
  fee_type,
  amount,
  amount_type: "flat",
  charge_type: fee_type === PET_FEE_TYPE ? "PER_PET" : "PER_GROUP",
  charge_period: "PER_BOOKING",
  fee_unit_type: "UNIT",
  offline: false,
  ...extra,
});
const raw = (opts: { pets?: unknown; fees?: unknown; currency?: unknown }) => ({
  booking_setting: {
    guest_controls: opts.pets === undefined ? {} : { allows_pets_as_host: opts.pets },
  },
  pricing_setting: {
    standard_fees: opts.fees,
    listing_currency: "currency" in opts ? opts.currency : "BRL",
    cleaning_fee: null,
    security_deposit: null,
  },
});
const facts = (rs: unknown, o: Partial<Parameters<typeof feeFacts>[0]> = {}) =>
  feeFacts({ rawSettings: rs, syncedAt: fresh, now: NOW, ...o });
const get = (f: ReturnType<typeof feeFacts>, t: string) => f.fees.find((x) => x.feeType === t)!;

describe("M7.6.2 · petPolicy", () => {
  it("P01 true sem conflito ⇒ yes (com a taxa de pet positiva)", () => {
    const r = petPolicy({ rawSettings: raw({ pets: true, fees: [fee(PET_FEE_TYPE, 50)] }) });
    expect(r.state).toBe("yes");
    expect(r.evidence).toContain("pet_fee_present");
  });
  it("P02 false sem conflito ⇒ no", () => {
    expect(
      petPolicy({
        rawSettings: raw({ pets: false, fees: [fee("PASS_THROUGH_CLEANING_FEE", 100)] }),
      }).state,
    ).toBe("no");
  });
  it("P03 flag null ⇒ unknown", () => {
    expect(petPolicy({ rawSettings: raw({ pets: null, fees: [] }) }).state).toBe("unknown");
  });
  it("P04 flag ausente ⇒ unknown (nunca no)", () => {
    const r = petPolicy({ rawSettings: raw({ fees: [] }) });
    expect(r.state).toBe("unknown");
    expect(r.evidence).toContain("flag_absent");
  });
  it("P05 string 'true' e número 1 ⇒ unknown (booleano estrito)", () => {
    expect(petPolicy({ rawSettings: raw({ pets: "true", fees: [] }) }).state).toBe("unknown");
    expect(petPolicy({ rawSettings: raw({ pets: 1, fees: [] }) }).state).toBe("unknown");
  });
  it("P06 raw_settings nulo ou inválido ⇒ unknown", () => {
    for (const rs of [null, undefined, "x", 3, []])
      expect(petPolicy({ rawSettings: rs }).state).toBe("unknown");
  });
  it("P07 conflito flag × taxa nos dois sentidos ⇒ unknown, nunca resolvido por precedência", () => {
    const a = petPolicy({ rawSettings: raw({ pets: false, fees: [fee(PET_FEE_TYPE, 50)] }) });
    const b = petPolicy({
      rawSettings: raw({ pets: true, fees: [fee("PASS_THROUGH_CLEANING_FEE", 100)] }),
    });
    expect(a.state).toBe("unknown");
    expect(a.evidence).toContain("conflict");
    expect(b.state).toBe("unknown");
    expect(b.evidence).toContain("conflict");
  });
  it("P08 falha de leitura ⇒ unknown, mesmo com flag aparentemente válida", () => {
    expect(petPolicy({ rawSettings: raw({ pets: false, fees: [] }), readFailed: true }).state).toBe(
      "unknown",
    );
  });
  it("P09 sem lista de taxas, a flag sozinha decide e registra que não há sinal secundário", () => {
    const r = petPolicy({ rawSettings: raw({ pets: true, fees: undefined }) });
    expect(r.state).toBe("yes");
    expect(r.evidence).toContain("secondary_signal_unavailable");
  });
  it("P10 taxa de pet inválida ou duplicada ⇒ unknown com conflito", () => {
    expect(
      petPolicy({ rawSettings: raw({ pets: true, fees: [fee(PET_FEE_TYPE, "50")] }) }).state,
    ).toBe("unknown");
    expect(
      petPolicy({
        rawSettings: raw({ pets: true, fees: [fee(PET_FEE_TYPE, 50), fee(PET_FEE_TYPE, 60)] }),
      }).state,
    ).toBe("unknown");
  });
});

describe("M7.6.2 · petPolicy com lista de taxas ilegível (parecer do GPT, ajuste A)", () => {
  it("P11 flag false + item ilegível e sem PET identificável ⇒ unknown (ausência não provada)", () => {
    const r = petPolicy({ rawSettings: raw({ pets: false, fees: [null] }) });
    expect(r.state).toBe("unknown");
    expect(r.evidence).toContain("incomplete_read");
  });
  it("P12 flag true + item ilegível e sem PET identificável ⇒ unknown", () => {
    expect(
      petPolicy({ rawSettings: raw({ pets: true, fees: ["lixo", { amount: 1 }] }) }).state,
    ).toBe("unknown");
  });
  it("P13 flag false + PET positivo, mesmo com outro item ilegível ⇒ unknown por conflito", () => {
    const r = petPolicy({ rawSettings: raw({ pets: false, fees: [null, fee(PET_FEE_TYPE, 50)] }) });
    expect(r.state).toBe("unknown");
    expect(r.evidence).toContain("conflict");
  });
  it("P14 flag true + PET positivo, mesmo com outro item ilegível ⇒ yes", () => {
    expect(
      petPolicy({ rawSettings: raw({ pets: true, fees: [null, fee(PET_FEE_TYPE, 50)] }) }).state,
    ).toBe("yes");
  });
  it("P15 lista completa sem PET: flag false segue no; flag true segue unknown por conflito", () => {
    expect(
      petPolicy({ rawSettings: raw({ pets: false, fees: [fee("PASS_THROUGH_CLEANING_FEE", 90)] }) })
        .state,
    ).toBe("no");
    expect(
      petPolicy({ rawSettings: raw({ pets: true, fees: [fee("PASS_THROUGH_CLEANING_FEE", 90)] }) })
        .state,
    ).toBe("unknown");
  });
});

describe("M7.6.3 · feeFacts", () => {
  it("T01 valor positivo ⇒ declared_value com tudo preservado, sem arredondar (centavos incluídos)", () => {
    const f = get(
      facts(raw({ fees: [fee("PASS_THROUGH_CLEANING_FEE", 123.45)] })),
      "PASS_THROUGH_CLEANING_FEE",
    );
    expect(f).toMatchObject({
      state: "declared_value",
      amount: 123.45,
      amountType: "flat",
      chargeType: "PER_GROUP",
      chargePeriod: "PER_BOOKING",
      feeUnitType: "UNIT",
      offline: false,
      currency: "BRL",
    });
  });
  it("T02 zero declarado ⇒ declared_zero (não é ausente)", () => {
    expect(
      get(facts(raw({ fees: [fee("PASS_THROUGH_LINEN_FEE", 0)] })), "PASS_THROUGH_LINEN_FEE").state,
    ).toBe("declared_zero");
  });
  it("T03b leitura completa ⇒ overall ok (e só ela)", () => {
    expect(facts(raw({ fees: [fee("PASS_THROUGH_CLEANING_FEE", 100)] })).overall).toBe("ok");
  });
  it("T03 array vazio lido com sucesso ⇒ todas as modalidades conhecidas absent", () => {
    const f = facts(raw({ fees: [] }));
    expect(f.overall).toBe("ok");
    expect(f.fees.map((x) => x.feeType)).toEqual([...KNOWN_FEE_TYPES]);
    expect(f.fees.every((x) => x.state === "absent")).toBe(true);
  });
  it("T04 array ausente ou inválido ⇒ tudo unknown (nunca absent)", () => {
    for (const fees of [undefined, null, "x", {}]) {
      const f = facts(raw({ fees }));
      expect(f.overall).toBe("unknown");
      expect(f.fees.every((x) => x.state === "unknown")).toBe(true);
    }
    expect(facts(null).overall).toBe("unknown");
  });
  it("T05 amount string, NaN, Infinity ou objeto ⇒ unknown, nunca valor declarado", () => {
    for (const amount of ["100", Number.NaN, Number.POSITIVE_INFINITY, {}, null, undefined]) {
      const f = get(
        facts(raw({ fees: [fee("PASS_THROUGH_CLEANING_FEE", amount)] })),
        "PASS_THROUGH_CLEANING_FEE",
      );
      expect(f.state).toBe("unknown");
      expect(f.amount).toBeUndefined();
    }
  });
  it("T06 amount negativo ⇒ unknown", () => {
    expect(
      get(facts(raw({ fees: [fee("PASS_THROUGH_CLEANING_FEE", -5)] })), "PASS_THROUGH_CLEANING_FEE")
        .state,
    ).toBe("unknown");
  });
  it("T07 modalidade desconhecida mantém o nome exato com state unknown", () => {
    const f = facts(raw({ fees: [fee("PASS_THROUGH_NEW_THING_FEE", 10)] }));
    const x = f.fees.find((y) => y.feeType === "PASS_THROUGH_NEW_THING_FEE");
    expect(x).toMatchObject({ state: "unknown", evidence: ["unknown_modality"] });
  });
  it("T08 limpeza e limpeza de estadia curta nunca se fundem", () => {
    const f = facts(
      raw({
        fees: [
          fee("PASS_THROUGH_CLEANING_FEE", 100),
          fee("PASS_THROUGH_SHORT_TERM_CLEANING_FEE", 70),
        ],
      }),
    );
    expect(get(f, "PASS_THROUGH_CLEANING_FEE").amount).toBe(100);
    expect(get(f, "PASS_THROUGH_SHORT_TERM_CLEANING_FEE").amount).toBe(70);
    const only = facts(raw({ fees: [fee("PASS_THROUGH_CLEANING_FEE", 100)] }));
    expect(get(only, "PASS_THROUGH_SHORT_TERM_CLEANING_FEE").state).toBe("absent");
  });
  it("T09 campos legados cleaning_fee/security_deposit null não alimentam o contrato (nem zero nem ausente)", () => {
    const rs: any = raw({ fees: [fee("PASS_THROUGH_CLEANING_FEE", 100)] });
    rs.pricing_setting.cleaning_fee = 0;
    rs.pricing_setting.security_deposit = 999;
    const f = facts(rs);
    expect(get(f, "PASS_THROUGH_CLEANING_FEE").amount).toBe(100);
    expect(get(f, "PASS_THROUGH_SECURITY_DEPOSIT").state).toBe("absent");
  });
  it("T10 sincronização pausada ⇒ not_synced em tudo, mesmo com dado fresco", () => {
    const f = facts(raw({ fees: [fee("PASS_THROUGH_CLEANING_FEE", 100)] }), { syncPaused: true });
    expect(f.overall).toBe("not_synced");
    expect(f.fees.every((x) => x.state === "not_synced")).toBe(true);
  });
  it("T11 fronteira das 72 h: exatamente 72 h ainda vale; acima disso, not_synced; marca ausente ou inválida, not_synced", () => {
    const rs = raw({ fees: [fee("PASS_THROUGH_CLEANING_FEE", 100)] });
    expect(get(facts(rs, { syncedAt: hoursAgo(72) }), "PASS_THROUGH_CLEANING_FEE").state).toBe(
      "declared_value",
    );
    expect(get(facts(rs, { syncedAt: hoursAgo(72.01) }), "PASS_THROUGH_CLEANING_FEE").state).toBe(
      "not_synced",
    );
    for (const syncedAt of [null, undefined, "", "lixo"])
      expect(facts(rs, { syncedAt }).overall).toBe("not_synced");
  });
  it("T12 moeda ausente ou inválida ⇒ unknown com missing_currency; valor bruto só para diagnóstico", () => {
    for (const currency of [undefined, null, "", "brl", "REAIS", 5]) {
      const f = get(
        facts(raw({ fees: [fee("PASS_THROUGH_CLEANING_FEE", 100)], currency })),
        "PASS_THROUGH_CLEANING_FEE",
      );
      expect(f.state).toBe("unknown");
      expect(f.evidence).toEqual(["missing_currency"]);
      expect(f.amount).toBeUndefined();
      expect(f.diagnosticRawAmount).toBe(100);
    }
  });
  it("T13 leitura falha nunca vira absent, mesmo com a lista de taxas vazia no objeto parcial recebido", () => {
    const f = facts(raw({ fees: [] }), { readFailed: true });
    expect(f.overall).toBe("unknown");
    expect(f.fees.every((x) => x.state === "unknown")).toBe(true);
  });
  it("T14 item ilegível no array impede afirmar ausência das demais (incomplete_read), sem afetar o que foi lido", () => {
    const f = facts(raw({ fees: [fee("PASS_THROUGH_CLEANING_FEE", 100), "lixo", { amount: 3 }] }));
    expect(get(f, "PASS_THROUGH_CLEANING_FEE").state).toBe("declared_value");
    expect(get(f, "PASS_THROUGH_LINEN_FEE")).toMatchObject({
      state: "unknown",
      evidence: ["incomplete_read"],
    });
    expect(f.evidence).toContain("incomplete_read");
    expect(f.overall).toBe("unknown");
  });
  it("T15 modalidade repetida ⇒ unknown (conflito), nunca soma nem escolhe uma", () => {
    const f = facts(
      raw({ fees: [fee("PASS_THROUGH_CLEANING_FEE", 100), fee("PASS_THROUGH_CLEANING_FEE", 120)] }),
    );
    expect(get(f, "PASS_THROUGH_CLEANING_FEE")).toMatchObject({
      state: "unknown",
      evidence: ["duplicated_modality"],
    });
  });
  it("T16 zero declarado não exige moeda", () => {
    expect(
      get(
        facts(raw({ fees: [fee("PASS_THROUGH_LINEN_FEE", 0)], currency: undefined })),
        "PASS_THROUGH_LINEN_FEE",
      ).state,
    ).toBe("declared_zero");
  });
});

describe("M7.6.3 · antecedência em horas", () => {
  it("L01 36 h continua 36 h (nunca vira 1 dia)", () => {
    expect(leadTimeFact(36).hours).toBe(36);
    expect(leadTimeText(36)).toBe("Antecedência mínima: 36 hora(s)");
  });
  it("L02 0 = mesmo dia; múltiplo de 24 = dias, sem alterar o valor original", () => {
    expect(leadTimeText(0)).toBe("Antecedência mínima: nenhuma (aceita reserva para o mesmo dia)");
    expect(leadTimeText(48)).toBe("Antecedência mínima: 2 dia(s)");
    expect(leadTimeFact(48).hours).toBe(48);
  });
  it("L03 inválido ⇒ null (string, negativo, NaN, ausente)", () => {
    for (const v of ["24", -1, Number.NaN, null, undefined, {}]) {
      expect(leadTimeFact(v).hours).toBeNull();
      expect(leadTimeText(v)).toBeNull();
    }
  });
  it("L04 leadTimeLine (texto do anúncio) preservado: delega ao módulo e dá o mesmo texto", () => {
    for (const v of [0, 1, 36, 24, 72, -1, "x", null])
      expect(leadTimeLine(v)).toBe(leadTimeText(v));
  });
});

describe("M7.6.3 · frescor: uma única definição das 72 h (M7.5.5)", () => {
  it("F01 o calendário dinâmico usa a mesma janela e a mesma comparação", () => {
    expect(SYNC_STALE_AFTER_HOURS).toBe(72);
    const rows = [
      {
        date: "2026-12-20",
        min_stay: 1,
        closed_to_arrival: false,
        closed_to_departure: false,
        stop_sell: false,
        synced_at: hoursAgo(72),
      },
    ];
    expect(buildDynamicRestrictions(rows, NOW)?.fresh).toBe(true);
    expect(isSyncFresh(hoursAgo(72), NOW)).toBe(true);
    const old = [{ ...rows[0], synced_at: hoursAgo(72.01) }];
    expect(buildDynamicRestrictions(old, NOW)?.fresh).toBe(false);
    expect(isSyncFresh(hoursAgo(72.01), NOW)).toBe(false);
    expect(isSyncFresh("lixo", NOW)).toBe(false);
    expect(isSyncFresh(null, NOW)).toBe(false);
  });
});
