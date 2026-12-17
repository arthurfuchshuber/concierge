import { describe, expect, it } from "vitest";
import { financePropertyScope } from "../dashboard/finance-property-scope";

const eder = { id: "be3f8ccf-784e-43bf-ad4a-a4d83dd8bf38", providerName: null };
const filters = { ownerFilters: [], cityFilters: [], propertyFilters: [], search: "" };
const service = { propertyId: eder.id, doneByName: "Esther Exemplo", priceCents: 30000, date: "2026-12-05" };

describe("financial property scope preserves historical executor", () => {
  it("Esther-only filter does not restrict properties to her current assignments: R$ 300 remain in Thursday–Wednesday", () => {
    const scope = financePropertyScope([eder], filters);
    expect(scope).toBeUndefined();
    const records = [service].filter((row) => (!scope || scope.includes(row.propertyId)) &&
      row.doneByName === "Esther Exemplo" && row.date >= "2026-12-03" && row.date <= "2026-12-09");
    expect(records).toHaveLength(1);
    expect(records.reduce((sum, row) => sum + row.priceCents, 0)).toBe(30000);
  });

  it("Esther + Éder keeps his property even without a fixed provider", () => {
    expect(financePropertyScope([eder], { ...filters, ownerFilters: ["Eder Exemplo"] })).toEqual([eder.id]);
  });

  it.each(["cityFilters", "propertyFilters"] as const)("%s uses the property scope before provider assignment", (field) => {
    expect(financePropertyScope([eder], { ...filters, [field]: ["selected"] })).toEqual([eder.id]);
  });

  it("search preserves an unassigned matching property", () => {
    expect(financePropertyScope([eder], { ...filters, search: "Casa" })).toEqual([eder.id]);
  });

  it("explicit filters with no matching property return empty, not all properties", () => {
    expect(financePropertyScope([], { ...filters, ownerFilters: ["Outro"] })).toEqual([]);
  });
});