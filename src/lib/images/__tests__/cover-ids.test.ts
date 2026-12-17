import { describe, expect, it } from "vitest";
import { baseCoverId, coverIdsOf } from "../cover-ids";

describe("coverIdsOf (L7)", () => {
  it("linha de anúncio gêmeo usa o id do imóvel base e não vira id novo", () => {
    expect(baseCoverId("p1__twin__L9")).toBe("p1");
    expect(coverIdsOf([{ id: "p1" }, { id: "p1__twin__L9" }, { id: "p2" }])).toEqual(["p1", "p2"]);
  });
  it("sem repetição, mantendo a ordem da tela", () => {
    expect(coverIdsOf([{ id: "b" }, { id: "a" }, { id: "b" }])).toEqual(["b", "a"]);
  });
  it("vazio e id em branco", () => {
    expect(coverIdsOf([])).toEqual([]);
    expect(coverIdsOf([{ id: "" }, { id: "__twin__x" }])).toEqual([]);
  });
});
