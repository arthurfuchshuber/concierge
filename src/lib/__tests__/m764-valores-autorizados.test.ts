import { describe, expect, it } from "vitest";
import { feeFacts } from "../listing-commercial-facts";
import {
  AUTHORIZED_VALUE_CONTRACT_VERSION,
  centsToDecimal,
  emitFeeValue,
  emitNightlyValue,
  emitOfficialTotal,
  emitReservationSnapshot,
  guestClaim,
  isConfirmedValue,
  isUsableIn,
  toCents,
  type AuthorizedValue,
} from "../authorized-values";

// M7.6.4-C oráculo (V01–V24). Fixtures sintéticas: nenhum dado de hóspede.
const NOW = new Date("2026-12-17T12:00:00Z");
const FRESH = "2026-12-16T12:00:00Z";
const OLD = "2026-12-10T12:00:00Z";
const P = "prop-1";

const raw = (items: unknown[], currency: string | null = "BRL") => ({
  pricing_setting: { standard_fees: items, ...(currency ? { listing_currency: currency } : {}) },
});
const cleaning = (amount = 150) => ({
  fee_type: "PASS_THROUGH_CLEANING_FEE",
  amount,
  amount_type: "flat",
  charge_type: "PER_GROUP",
  charge_period: "PER_BOOKING",
});
const pet = (amount = 40) => ({
  fee_type: "PASS_THROUGH_PET_FEE",
  amount,
  amount_type: "flat",
  charge_type: "PER_PET",
  charge_period: "PER_NIGHT",
});
const facts = (items: unknown[], opts: Partial<Parameters<typeof feeFacts>[0]> = {}) =>
  feeFacts({ rawSettings: raw(items), syncedAt: FRESH, now: NOW, ...opts });
const fee = (f = facts([cleaning(), pet()]), feeType = "PASS_THROUGH_CLEANING_FEE", extra = {}) =>
  emitFeeValue({ propertyId: P, facts: f, feeType, syncedAt: FRESH, now: NOW, ...extra });

const nights = ["2026-12-20", "2026-12-21", "2026-12-22"];
const rates = (a: number, b = a, c = a) => ({
  "2026-12-20": { amount: a, currency: "BRL" },
  "2026-12-21": { amount: b, currency: "BRL" },
  "2026-12-22": { amount: c, currency: "BRL" },
});
const night = (over: Partial<Parameters<typeof emitNightlyValue>[0]> = {}) =>
  emitNightlyValue({
    propertyId: P,
    nights,
    rates: rates(300),
    syncedAt: FRESH,
    readComplete: true,
    now: NOW,
    ...over,
  });

const snap = (over: Partial<Parameters<typeof emitReservationSnapshot>[0]> = {}) =>
  emitReservationSnapshot({
    propertyId: P,
    reservationId: "R1",
    conversationReservationId: "R1",
    status: "confirmed",
    dates: { checkIn: "2026-12-20", checkOut: "2026-12-23" },
    amountKind: "reservation_total",
    amount: 900,
    currency: "BRL",
    syncedAt: FRESH,
    readComplete: true,
    recordId: "rec-1",
    reservationVersion: "v1",
    now: NOW,
    ...over,
  });

const val = (e: ReturnType<typeof fee>): AuthorizedValue => {
  if (!e.ok) throw new Error(`esperava valor, veio ${e.reason}`);
  return e.value;
};
const reason = (e: ReturnType<typeof fee>) => (e.ok ? "OK" : e.reason);

describe("decimais exatos", () => {
  it("toCents/centsToDecimal sem float", () => {
    expect(toCents(150)).toBe(15000);
    expect(toCents(150.5)).toBe(15050);
    expect(toCents(0.1 + 0.2)).toBe(30); // artefato binário de 0.30
    expect(toCents(0.001)).toBeNull();
    expect(toCents(150.123)).toBeNull();
    expect(toCents(-1)).toBeNull();
    expect(toCents(Number.NaN)).toBeNull();
    expect(toCents("150")).toBeNull();
    expect(centsToDecimal(15000)).toBe("150");
    expect(centsToDecimal(15050)).toBe("150.5");
    expect(centsToDecimal(15005)).toBe("150.05");
  });
});

describe("C1 taxa individual", () => {
  it("V01 taxa declarada, fresca, moeda válida: emite com a base EXATA da fonte", () => {
    const v = val(fee());
    expect(v.value).toBe("150");
    expect(v.currency).toBe("BRL");
    expect(v.basis).toBe("per_booking");
    expect(v.phrase).toBe("R$ 150,00 por reserva");
    expect(v.contractVersion).toBe(AUTHORIZED_VALUE_CONTRACT_VERSION);
    expect(v.validity.expiresAt).toBe("2026-12-19T12:00:00.000Z");
    expect(v.fingerprint).toContain("listing_fee");
  });
  it("V01b pet é por animal POR NOITE (não só por animal)", () => {
    const v = val(fee(facts([cleaning(), pet(40.5)]), "PASS_THROUGH_PET_FEE"));
    expect(v.basis).toBe("per_pet_per_night");
    expect(v.phrase).toBe("R$ 40,50 por animal, por noite");
    expect(v.value).toBe("40.5");
  });
  it("V02 sem moeda: não informa", () => {
    const f = feeFacts({ rawSettings: raw([cleaning()], null), syncedAt: FRESH, now: NOW });
    expect(reason(fee(f))).toBe("fee_state_unknown");
  });
  it("V03 sync vencida ou pausada: não informa", () => {
    expect(reason(fee(facts([cleaning()], { syncedAt: OLD })))).toBe(
      "read_incomplete_or_not_synced",
    );
    expect(reason(fee(facts([cleaning()], { syncPaused: true })))).toBe(
      "read_incomplete_or_not_synced",
    );
    // o frescor também é reconferido pelo emissor, mesmo com fatos antigos "ok"
    expect(reason(fee(facts([cleaning()]), "PASS_THROUGH_CLEANING_FEE", { syncedAt: OLD }))).toBe(
      "sync_not_fresh",
    );
    expect(
      reason(fee(facts([cleaning()]), "PASS_THROUGH_CLEANING_FEE", { syncPaused: true })),
    ).toBe("sync_not_fresh");
  });
  it("V04 leitura incompleta: não informa", () => {
    expect(reason(fee(facts([cleaning(), "lixo"])))).toBe("read_incomplete_or_not_synced");
    expect(
      reason(
        fee(
          feeFacts({ rawSettings: raw([cleaning()]), readFailed: true, syncedAt: FRESH, now: NOW }),
        ),
      ),
    ).toBe("read_incomplete_or_not_synced");
  });
  it("V04b zero declarado, ausente, duplicada e modalidade desconhecida não viram valor", () => {
    expect(reason(fee(facts([cleaning(0)])))).toBe("fee_state_declared_zero");
    expect(reason(fee(facts([pet()]), "PASS_THROUGH_CLEANING_FEE"))).toBe("fee_state_absent");
    expect(reason(fee(facts([cleaning(), cleaning(200)])))).toBe("fee_state_unknown");
    expect(reason(fee(facts([cleaning()]), "PASS_THROUGH_XYZ"))).toBe("fee_not_unique");
  });
  it("V05 base só como unidade; combinação desconhecida, percentual ou moeda divergente não emitem", () => {
    expect(reason(fee(facts([{ ...cleaning(), charge_type: "PER_ROOM" }])))).toBe("basis_unknown");
    expect(reason(fee(facts([{ ...cleaning(), charge_period: undefined }])))).toBe("basis_unknown");
    expect(reason(fee(facts([{ ...cleaning(), amount_type: "percent" }])))).toBe(
      "amount_type_not_flat",
    );
    expect(reason(fee(facts([{ ...cleaning(), amount_type: undefined }])))).toBe(
      "amount_type_not_flat",
    );
    expect(
      reason(fee(facts([cleaning()]), "PASS_THROUGH_CLEANING_FEE", { listingCurrency: "USD" })),
    ).toBe("currency_mismatch");
    expect(reason(fee(facts([cleaning(150.123)])))).toBe("amount_invalid");
  });
});

describe("C2 diária", () => {
  it("V05c diária uniforme: só 'por noite', nunca total", () => {
    const v = val(night());
    expect(v.usage).toBe("nightly_rate");
    expect(v.phrase).toBe("R$ 300,00 por noite");
    expect(v.scope.dates).toEqual(nights);
    expect(v.phrase).not.toMatch(/900|total/i);
  });
  it("V06 noite sem tarifa: não informa", () => {
    expect(reason(night({ rates: { ...rates(300), "2026-12-21": null } }))).toBe(
      "night_without_rate",
    );
    expect(reason(night({ rates: { "2026-12-20": { amount: 300, currency: "BRL" } } }))).toBe(
      "night_without_rate",
    );
  });
  it("V07 média só rotulada e só se exata em centavos", () => {
    const v = val(night({ rates: rates(300, 330, 300) }));
    expect(v.usage).toBe("nightly_average");
    expect(v.phrase).toBe("R$ 310,00 por noite em média nessas datas");
    // soma 1001 centavos / 3 não é exata: nada emitido (sem arredondar)
    expect(reason(night({ rates: rates(100, 100, 100.01) }))).toBe("average_not_exact");
  });
  it("V08 a diária nunca vira total da estadia", () => {
    const v = val(night());
    expect(v.category).toBe("nightly");
    expect(v.value).toBe("300");
    expect(v.basis).toBe("per_night");
  });
  it("V15 moeda misturada ou inválida: não informa", () => {
    expect(
      reason(night({ rates: { ...rates(300), "2026-12-21": { amount: 300, currency: "USD" } } })),
    ).toBe("currency_mixed");
    expect(
      reason(night({ rates: { ...rates(300), "2026-12-21": { amount: 300, currency: "real" } } })),
    ).toBe("invalid_currency");
  });
  it("V03b/V04c calendário vencido, pausado ou com leitura incompleta: não informa", () => {
    expect(reason(night({ syncedAt: OLD }))).toBe("sync_not_fresh_or_incomplete");
    expect(reason(night({ syncPaused: true }))).toBe("sync_not_fresh_or_incomplete");
    expect(reason(night({ readComplete: false }))).toBe("sync_not_fresh_or_incomplete");
  });
  it("noites inválidas ou repetidas: não informa", () => {
    expect(reason(night({ nights: [] }))).toBe("nights_invalid");
    expect(reason(night({ nights: ["20/12/2026"] }))).toBe("nights_invalid");
    expect(reason(night({ nights: ["2026-12-20", "2026-12-20"] }))).toBe("nights_duplicate");
  });
});

describe("C3 total", () => {
  it("V10 total sem fonte oficial: bloqueado (sempre, até existir a fonte)", () => {
    expect(emitOfficialTotal()).toEqual({ ok: false, reason: "official_total_source_unavailable" });
    expect(emitOfficialTotal({ total: 1200 })).toEqual({
      ok: false,
      reason: "official_total_source_unavailable",
    });
  });
});

describe("hóspede x confirmado", () => {
  it("V12 valor citado pelo hóspede é de outra origem e nunca é confirmado", () => {
    const g = guestClaim("achei por R$ 100", "100", "BRL");
    expect(isConfirmedValue(g)).toBe(false);
    expect(isConfirmedValue(val(fee()))).toBe(true);
    expect(isConfirmedValue(null)).toBe(false);
  });
});

describe("reservation_snapshot", () => {
  it("V13 valor da reserva carrega o significado exato (amountKind) e a frase própria", () => {
    const v = val(snap());
    expect(v.amountKind).toBe("reservation_total");
    expect(v.phrase).toBe("valor total da reserva: R$ 900,00");
    expect(v.source).toBe("reservation_snapshot");
    // não é tarifa pública nem diária
    expect(v.category).toBe("reservation");
    expect(v.usage).toBe("reservation_amount");
    expect(
      isUsableIn(v, { propertyId: P, reservationId: "R1", amountKind: "public_rate", now: NOW }),
    ).toBe(false);
  });
  it("V14 repasse do anfitrião nunca é emitido ao hóspede", () => {
    expect(reason(snap({ amountKind: "host_payout" }))).toBe("host_payout_not_guest_visible");
  });
  it("V19 reserva cancelada, alterada ou encerrada: não é condição vigente", () => {
    for (const status of ["cancelled", "altered", "checked_out", "declined", "unknown"])
      expect(reason(snap({ status }))).toBe("reservation_not_current");
  });
  it("V20 snapshot de outra reserva que a da conversa: bloqueia", () => {
    expect(reason(snap({ reservationId: "R2" }))).toBe("reservation_mismatch");
    expect(reason(snap({ reservationId: "", conversationReservationId: "" }))).toBe(
      "reservation_mismatch",
    );
  });
  it("V21 amountKind errado ou ambíguo: bloqueia", () => {
    expect(reason(snap({ amountKind: "total" }))).toBe("amount_kind_unknown");
    expect(reason(snap({ amountKind: "" }))).toBe("amount_kind_unknown");
  });
  it("V22 snapshot vencido, pausado ou incompleto: bloqueia", () => {
    expect(reason(snap({ syncedAt: OLD }))).toBe("sync_not_fresh_or_incomplete");
    expect(reason(snap({ syncPaused: true }))).toBe("sync_not_fresh_or_incomplete");
    expect(reason(snap({ readComplete: false }))).toBe("sync_not_fresh_or_incomplete");
  });
  it("saldo vem da fonte: valor/moeda inválidos não emitem", () => {
    expect(reason(snap({ amountKind: "balance_due", amount: Number.NaN }))).toBe("amount_invalid");
    expect(reason(snap({ currency: "R$" }))).toBe("invalid_currency");
  });
});

describe("uso no contexto (isUsableIn)", () => {
  const nightly = () => val(night());
  it("V23 diária de uma data não vale para outra data", () => {
    expect(isUsableIn(nightly(), { propertyId: P, dates: nights, now: NOW })).toBe(true);
    expect(
      isUsableIn(nightly(), {
        propertyId: P,
        dates: ["2026-12-24", "2026-12-25", "2026-12-26"],
        now: NOW,
      }),
    ).toBe(false);
    expect(isUsableIn(nightly(), { propertyId: P, dates: nights.slice(0, 2), now: NOW })).toBe(
      false,
    );
    expect(isUsableIn(nightly(), { propertyId: P, now: NOW })).toBe(false);
  });
  it("V24 taxa de um imóvel não vale para outro", () => {
    expect(isUsableIn(val(fee()), { propertyId: P, now: NOW })).toBe(true);
    expect(isUsableIn(val(fee()), { propertyId: "prop-2", now: NOW })).toBe(false);
  });
  it("V22b o frescor é reconferido NO USO (expira em 72 h da sincronização)", () => {
    const v = val(fee());
    expect(isUsableIn(v, { propertyId: P, now: new Date("2026-12-19T12:00:00Z") })).toBe(true);
    expect(isUsableIn(v, { propertyId: P, now: new Date("2026-12-19T12:00:01Z") })).toBe(false);
  });
  it("versão de contrato diferente ou objeto adulterado não vale", () => {
    const v = val(fee());
    expect(isUsableIn({ ...v, contractVersion: 0 }, { propertyId: P, now: NOW })).toBe(false);
    expect(
      isUsableIn(
        { ...v, validity: { ...v.validity, readComplete: false } },
        { propertyId: P, now: NOW },
      ),
    ).toBe(false);
  });
  const RN = {
    reservationId: "R1",
    status: "confirmed",
    version: "v1",
    checkIn: "2026-12-20",
    checkOut: "2026-12-23",
  };
  const rctx = (over: Record<string, unknown> = {}) => ({
    propertyId: P,
    reservationId: "R1",
    amountKind: "reservation_total" as const,
    reservationNow: RN,
    now: NOW,
    ...over,
  });
  it("snapshot só vale na MESMA reserva e com o MESMO amountKind", () => {
    const v = val(snap());
    expect(isUsableIn(v, rctx())).toBe(true);
    expect(isUsableIn(v, rctx({ reservationId: "R2" }))).toBe(false);
    expect(isUsableIn(v, rctx({ amountKind: "paid_amount" }))).toBe(false);
    expect(isUsableIn(v, { propertyId: P, now: NOW })).toBe(false);
  });
  it("V25 snapshot da mesma reserva com DATAS alteradas não vale", () => {
    const v = val(snap());
    expect(isUsableIn(v, rctx({ reservationNow: { ...RN, checkOut: "2026-12-24" } }))).toBe(false);
    expect(isUsableIn(v, rctx({ reservationNow: { ...RN, checkIn: "2026-12-21" } }))).toBe(false);
  });
  it("V26 reserva cancelada/alterada DEPOIS da emissão (prova de atualidade no uso)", () => {
    const v = val(snap());
    expect(isUsableIn(v, rctx({ reservationNow: { ...RN, status: "cancelled" } }))).toBe(false);
    expect(isUsableIn(v, rctx({ reservationNow: { ...RN, version: "v2" } }))).toBe(false);
    expect(isUsableIn(v, rctx({ reservationNow: undefined }))).toBe(false);
    expect(reason(snap({ reservationVersion: "" }))).toBe("reservation_version_missing");
  });
  it("V30 objeto copiado ou alterado depois da emissão não vale (imutável)", () => {
    const v = val(fee());
    expect(() => {
      (v as { value: string }).value = "1";
    }).toThrow();
    expect(() => {
      (v.scope as { propertyId: string }).propertyId = "x";
    }).toThrow();
    expect(() => (v.evidence as string[]).push("x")).toThrow();
    expect(isUsableIn({ ...v }, { propertyId: P, now: NOW })).toBe(false);
    expect(isUsableIn({ ...v, phrase: "R$ 1,00 por reserva" }, { propertyId: P, now: NOW })).toBe(
      false,
    );
    expect(isUsableIn(v, { propertyId: P, now: NOW })).toBe(true);
  });
});

describe("procedência, identidade da leitura atual e relógio (parecer GPT, rodada 2)", () => {
  const deepFreeze = <T extends object>(o: T): T => {
    for (const v of Object.values(o)) if (v && typeof v === "object") deepFreeze(v as object);
    return Object.freeze(o);
  };
  it("V31 objeto FALSO, estruturalmente válido e congelado em profundidade, é recusado", () => {
    const real = val(fee());
    const fake = deepFreeze(JSON.parse(JSON.stringify(real)) as AuthorizedValue);
    expect(isUsableIn(fake, { propertyId: P, now: NOW })).toBe(false);
    expect(isConfirmedValue(fake)).toBe(false);
    expect(isConfirmedValue(real)).toBe(true);
    const invented = deepFreeze({
      ...JSON.parse(JSON.stringify(real)),
      value: "1",
      phrase: "R$ 1,00 por reserva",
    });
    expect(isUsableIn(invented as AuthorizedValue, { propertyId: P, now: NOW })).toBe(false);
  });
  it("V32 leitura atual de OUTRA reserva (versão, status e datas compatíveis) não vale", () => {
    const v = val(snap());
    const RN2 = {
      reservationId: "R1",
      status: "confirmed",
      version: "v1",
      checkIn: "2026-12-20",
      checkOut: "2026-12-23",
    };
    const ctx = {
      propertyId: P,
      reservationId: "R1",
      amountKind: "reservation_total" as const,
      now: NOW,
    };
    expect(isUsableIn(v, { ...ctx, reservationNow: RN2 })).toBe(true);
    expect(isUsableIn(v, { ...ctx, reservationNow: { ...RN2, reservationId: "R2" } })).toBe(false);
    expect(isUsableIn(v, { ...ctx, reservationNow: { ...RN2, reservationId: "" } })).toBe(false);
  });
  it("V33 recordId ausente, vazio ou só espaços: não emite snapshot", () => {
    expect(reason(snap({ recordId: "" }))).toBe("record_id_missing");
    expect(reason(snap({ recordId: "   " }))).toBe("record_id_missing");
    expect(reason(snap({ recordId: undefined as unknown as string }))).toBe("record_id_missing");
  });
  it("V34 relógio inválido no uso: recusa (nunca autoriza)", () => {
    const v = val(fee());
    expect(isUsableIn(v, { propertyId: P, now: new Date("invalid") })).toBe(false);
    expect(isUsableIn(v, { propertyId: P, now: undefined as unknown as Date })).toBe(false);
    expect(isUsableIn(v, { propertyId: P, now: NOW })).toBe(true);
  });
});

describe("robustez numérica, moeda e datas (parecer GPT)", () => {
  it("V27 centavos fora do inteiro seguro: rejeita", () => {
    expect(toCents(1e20)).toBeNull();
    expect(toCents(Number.MAX_SAFE_INTEGER)).toBeNull();
    expect(reason(fee(facts([cleaning(1e17)])))).toBe("amount_invalid");
    expect(reason(night({ rates: rates(9e13, 9e13, 9e13 + 0.01) }))).toBe("average_not_safe");
  });
  it("V28 moeda com formato certo mas inexistente na ISO 4217: rejeita", () => {
    const f = feeFacts({ rawSettings: raw([cleaning()], "ZZZ"), syncedAt: FRESH, now: NOW });
    expect(reason(fee(f))).toBe("invalid_currency");
    expect(
      reason(night({ rates: { ...rates(300), "2026-12-21": { amount: 300, currency: "ZZZ" } } })),
    ).toBe("invalid_currency");
    expect(reason(snap({ currency: "ZZZ" }))).toBe("invalid_currency");
  });
  it("V29 data inexistente e check-out <= check-in: rejeita", () => {
    expect(reason(night({ nights: ["2026-02-30"] }))).toBe("nights_invalid");
    expect(reason(snap({ dates: { checkIn: "2026-02-30", checkOut: "2026-03-02" } }))).toBe(
      "dates_invalid",
    );
    expect(reason(snap({ dates: { checkIn: "2026-12-23", checkOut: "2026-12-23" } }))).toBe(
      "dates_invalid",
    );
    expect(reason(snap({ dates: { checkIn: "2026-12-24", checkOut: "2026-12-23" } }))).toBe(
      "dates_invalid",
    );
  });
});

describe("contrato fechado", () => {
  it("emissores só produzem combinações da tabela fechada e nenhuma emissão traz valor sem evidência", () => {
    const all = [val(fee()), val(night()), val(snap())];
    for (const v of all) {
      expect(v.evidence.length).toBeGreaterThan(0);
      expect(v.value).toMatch(/^\d+(\.\d{1,2})?$/);
      expect(typeof v.value).toBe("string");
    }
  });
  it("V16 valor nunca é arredondado ou alterado na emissão", () => {
    expect(val(fee(facts([cleaning(150.5)]))).value).toBe("150.5");
    expect(val(fee(facts([cleaning(99.99)]))).phrase).toBe("R$ 99,99 por reserva");
    expect(val(fee(facts([cleaning(1234.5)]))).phrase).toBe("R$ 1.234,50 por reserva");
  });
});
