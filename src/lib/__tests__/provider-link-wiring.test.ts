import { beforeEach, describe, expect, it, vi } from "vitest";

// Rotina REAL do vínculo entre prestador e imóvel, com banco falso: o que acontece quando uma das gravações não é confirmada.
vi.mock("@tanstack/react-start", () => {
  const make = () => {
    const b: Record<string, unknown> = {};
    b.middleware = () => b;
    b.inputValidator = () => b;
    b.handler = () => async () => undefined;
    return b;
  };
  return { createServerFn: () => make(), createServerOnlyFn: <T>(fn: T) => fn };
});
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/permissions/permission.enforce.server", () => ({ enforce: async () => undefined }));
vi.mock("@/lib/account-scope.server", () => ({ resolveAuthorizedAccountOwnerId: async () => "titular" }));

import { runLinkPropertyToProvider } from "@/lib/stakeholders.functions";

const writes: string[] = [];
let fail: string | null = null;
const supabase = {
  from(table: string) {
    let write = false;
    const mark = (op: string) => () => ((write = true), writes.push(`${table}:${op}`), chain);
    const result = () =>
      write
        ? fail === table
          ? { data: null, error: { message: "recusado" } }
          : { data: [{ id: "1" }], error: null }
        : { data: { id: "x", name: "Casa Exemplo", member_user_id: "prestador" }, error: null };
    const chain: Record<string, unknown> = {
      upsert: mark("upsert"),
      insert: mark("insert"),
      update: mark("update"),
      delete: mark("delete"),
      maybeSingle: async () => result(),
      then: (ok: (v: unknown) => unknown) => Promise.resolve(result()).then(ok),
    };
    chain.select = () => chain;
    chain.eq = () => chain;
    return chain;
  },
};
const link = (value: boolean) =>
  runLinkPropertyToProvider(
    { providerId: "p", propertyId: "i", link: value, accountOwnerId: null },
    { supabase, userId: "titular" } as never,
  );

beforeEach(() => {
  writes.length = 0;
  fail = null;
});

describe("vincular imóvel a prestador", () => {
  it("tudo certo: grava as quatro partes e não devolve aviso", async () => {
    expect(await link(true)).toEqual({ ok: true, warning: null });
    expect(writes).toEqual([
      "property_providers:upsert",
      "account_members:update",
      "property_assignments:upsert",
      "stakeholder_events:insert",
    ]);
  });

  it("parte não confirmada: o vínculo vale, o histórico é gravado e o aviso volta para a tela", async () => {
    fail = "property_assignments";
    for (const value of [true, false]) {
      writes.length = 0;
      const r = await link(value);
      expect(r.ok).toBe(true);
      expect(r.warning).toContain("Casa Exemplo");
      expect(writes.at(-1)).toBe("stakeholder_events:insert");
    }
  });

  it("se o próprio vínculo falha, continua sendo erro e nada mais é gravado", async () => {
    fail = "property_providers";
    await expect(link(true)).rejects.toThrow();
    expect(writes).toEqual(["property_providers:upsert"]);
  });
});
