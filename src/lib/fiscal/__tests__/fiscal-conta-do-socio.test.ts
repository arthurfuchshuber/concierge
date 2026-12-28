import { describe, expect, it } from "vitest";
import { resolveFiscalAccount } from "../service.server";

/** Notas Fiscais para titular e sócio (regra do titular, 28/12/2026): de qual conta é a empresa de quem chama. */
function db(opts: { own?: number; partnerOf?: string[]; fail?: boolean }) {
  const from = (t: string) => {
    const result = opts.fail
      ? { data: null, error: { message: "fora" } }
      : t === "properties"
        ? { data: Array.from({ length: opts.own ?? 0 }, (_, i) => ({ id: `p${i}` })), error: null }
        : { data: (opts.partnerOf ?? []).map((owner_id) => ({ owner_id })), error: null };
    const api: Record<string, unknown> = {};
    for (const m of ["select", "eq", "limit"]) api[m] = () => api;
    api["then"] = (r: (v: unknown) => unknown) => r(result);
    return api;
  };
  return { from } as never;
}

describe("conta fiscal de quem chama", () => {
  it("titular com imóveis: a própria conta, mesmo sendo sócio em outra", async () => {
    expect(await resolveFiscalAccount(db({ own: 1, partnerOf: ["conta-a"] }), "eu")).toBe("eu");
  });
  it("sócio de uma única conta, sem imóveis próprios: a conta em que é sócio", async () => {
    expect(await resolveFiscalAccount(db({ partnerOf: ["conta-a"] }), "eu")).toBe("conta-a");
  });
  it("sócio de duas contas, sem conta pedida: nenhuma é escolhida", async () => {
    expect(await resolveFiscalAccount(db({ partnerOf: ["conta-a", "conta-b"] }), "eu")).toBe("eu");
  });
  it("leitura que falha: a própria conta, nunca a de outra pessoa", async () => {
    expect(await resolveFiscalAccount(db({ fail: true }), "eu")).toBe("eu");
  });
  it("conta pedida é devolvida para o guarda conferir titular ou sócio", async () => {
    expect(await resolveFiscalAccount(db({}), "eu", "conta-c")).toBe("conta-c");
  });
});
