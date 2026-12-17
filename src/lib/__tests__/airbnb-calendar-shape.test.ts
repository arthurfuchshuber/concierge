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
    expect(s["currencyCodes"]).toEqual(["BRL"]);
    expect(s["priceKeysPresent"]).toEqual(expect.arrayContaining(["daily_price", "native_price", "amount"]));
    expect(json).toContain("daily_price.amount");
  });
  it("não vaza preço, data, identificador nem texto", () => {
    for (const v of ["777123", "777124", "999881", "999882", "2031-03-01", "2031-03-02", "LST-CANARIO-55"]) expect(json).not.toContain(v);
  });
  it("só aceita código de moeda ISO em maiúsculas; outro texto é ignorado", () => {
    const x = describeCalendarShape({ days: [{ date: "2031-03-01", price: 1, currency: "real brasileiro" }, { date: "2031-03-02", price: 2, currency_code: "usd" }] })!;
    expect(x["currencyCodes"]).toEqual([]);
  });
  it("resposta inesperada: nulo ou só as chaves de topo", () => {
    expect(describeCalendarShape(null)).toBeNull();
    expect(describeCalendarShape("x")).toBeNull();
    expect(describeCalendarShape({ foo: 1 })).toEqual({ topKeys: ["foo"], container: null, days: null });
  });
  it("não altera a leitura de preços existente", () => {
    expect(parseAirbnbCalendarPrices(body)?.get("2031-03-01")).toBe(777123);
  });
});
