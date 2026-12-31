import { describe, expect, it } from "vitest";
import { parseMoney } from "../csv-table.server";

describe("valores em dinheiro dos arquivos dos canais", () => {
  it("converte os dois formatos de número, inclusive misturados", () => {
    expect(
      [
        "1.250,50",
        "1,250.50",
        "1250.50",
        "129,31",
        "-1836.72",
        "R$ 1.250",
        "1.234.567",
        "0.00",
        "",
        "N/A",
      ].map(parseMoney),
    ).toEqual([1250.5, 1250.5, 1250.5, 129.31, -1836.72, 1250, 1234567, 0, null, null]);
  });
});
