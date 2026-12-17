import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { INFO_PADRAO } from "../checklist/catalog";
const auth = vi.hoisted(() => ({ guard: () => {} }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: auth.guard }));
vi.mock("@tanstack/react-start/server", () => ({ setResponseHeader: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerOnlyFn: <T,>(fn: T) => fn, createServerFn: () => {
  let validate: (x: unknown) => unknown;
  const chain = {
    middleware: (guards: unknown[]) => { if (!guards.includes(auth.guard)) throw new Error("missing auth"); return chain; },
    inputValidator: (v: (x: unknown) => unknown) => { validate = v; return chain; },
    handler: (h: (x: unknown) => unknown) => (x: {data: unknown; context: unknown}) => h({ ...x, data: validate(x.data) }),
  }; return chain;
} }));
describe("protected checklist generation", () => {
  async function generate(data: unknown, userId: string | null) {
    const { generateChecklist } = await import("../checklist.functions");
    return (generateChecklist as unknown as (x: unknown) => Promise<Array<{ id: string; itens: Array<{nome: string; qtd: number}> }>>)({ data, context: { userId } });
  }
  it("refuses anonymous generation", async () => {
    await expect(generate(INFO_PADRAO, null)).rejects.toThrow("Entre na sua conta");
  });
  it("preserves generated quantities for a signed-in user without subscription", async () => {
    const cats = await generate(INFO_PADRAO, "signed-in-user");
    expect(cats.find(c => c.id === "b")?.itens.find(x => x.nome === "Toalha de banho")?.qtd).toBe(18);
    expect(cats.find(c => c.id === "q")?.itens.find(x => x.nome === "Lençol elástico")?.qtd).toBe(12);
  });
  it("refuses unbounded or fractional caller input", async () => {
    await expect(generate({ ...INFO_PADRAO, hospedes: 1000000 }, "user")).rejects.toThrow();
    await expect(generate({ ...INFO_PADRAO, queen: 0.5 }, "user")).rejects.toThrow();
  });
  it("public catalog cannot import item names or generation rules", () => {
    const publicFile = readFileSync("src/lib/checklist/catalog.ts", "utf8");
    expect(publicFile).not.toContain("montarChecklist");
    expect(publicFile).not.toContain("Lençol elástico");
    expect(readFileSync("src/routes/checklist.tsx", "utf8")).not.toContain("catalog.server");
  });
});
