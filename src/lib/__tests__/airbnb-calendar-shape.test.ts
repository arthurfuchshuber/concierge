import { describe, expect, it } from "vitest";
import { describeCalendarShape, parseAirbnbCalendarPrices } from "@/lib/airbnb-host-api.server";

// M7.6.4-F2 (diagnóstico): a forma da resposta é descrita SEM nenhum valor. Fixtures sintéticas.
const body = {
  calendar: {
    days: [
      { date: "2031-03-01", daily_price: { amount: 777123, currency: "BRL" }, native_price: 999881, available: true, listing_id: "LST-CANARIO-55" },
      { date: "2031-03-02", daily_price: { amount: 777124, currency: "BRL" }, native_price: 999882, available: false, listing_id: "LST-CANARIO-55" },
    ],
  },
};
describe("describeCalendarShape · só a forma, nunca valores", () => {
  const s = describeCalendarShape(body)!;
  const json = JSON.stringify(s);
  it("descreve contêiner, contagem, campos e moeda ISO", () => {
    expect(s["container"]).toBe("calendar.days");
    expect(s["dayCount"]).toBe(2);
    expect(s["currencyLikeCodes"]).toEqual(["BRL"]);
    expect(s["priceKeysPresent"]).toEqual(expect.arrayContaining(["daily_price", "native_price", "amount"]));
    expect(json).toContain("daily_price.amount");
  });
  it("não vaza preço, data, identificador nem texto", () => {
    for (const v of ["777123", "777124", "999881", "999882", "2031-03-01", "2031-03-02", "LST-CANARIO-55"]) expect(json).not.toContain(v);
  });
  it("só aceita código de moeda ISO em maiúsculas; outro texto é ignorado", () => {
    const x = describeCalendarShape({ days: [{ date: "2031-03-01", price: 1, currency: "real brasileiro" }, { date: "2031-03-02", price: 2, currency_code: "usd" }] })!;
    expect(x["currencyLikeCodes"]).toEqual([]);
  });
  it("resposta inesperada: nulo ou só as chaves de topo", () => {
    expect(describeCalendarShape(null)).toBeNull();
    expect(describeCalendarShape("x")).toBeNull();
    expect(describeCalendarShape({ foo: 1 })).toEqual({ topKeys: ["foo"], container: null, days: null, keysIgnored: 0 });
  });
  it("chaves dinâmicas (data, identificador, número, maiúsculas) NUNCA são gravadas; só contadas", () => {
    const dyn = {
      "LST-CANARIO-77": 1,
      "2031-03-05": 2,
      listing_998877: 3,
      calendar: {
        days: [{ date: "x", "2031-04-01": { price: 5 }, nightly_price: 9, "ID-ZZ-4242": "a", Price: 1, ok_key: 1 }],
      },
    };
    const y = describeCalendarShape(dyn)!;
    const j = JSON.stringify(y);
    for (const v of ["CANARIO", "2031", "998877", "ZZ-4242", "Price"]) expect(j).not.toContain(v);
    expect(y["keysIgnored"] as number).toBeGreaterThanOrEqual(5);
    expect(y["topKeys"]).toEqual(["calendar"]);
    expect(Object.keys(y["dayKeys"] as object).sort()).toEqual(["date", "nightly_price", "ok_key"]);
  });
  it("amostra: dayCount conta o array inteiro e sampledDays é no máximo 400", () => {
    const many = { days: Array.from({ length: 450 }, () => ({ price: 1 })) };
    const z = describeCalendarShape(many)!;
    expect(z["dayCount"]).toBe(450);
    expect(z["sampledDays"]).toBe(400);
  });
  it("não altera a leitura de preços existente", () => {
    expect(parseAirbnbCalendarPrices(body)?.get("2031-03-01")).toBe(777123);
  });
});
