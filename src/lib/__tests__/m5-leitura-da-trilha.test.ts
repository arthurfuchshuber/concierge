import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { resolveScope } from "@/lib/audit.functions";

type Member = { owner_id: string; member_user_id: string; role: string; status: string };
const MEMBERS: Member[] = [
  { owner_id: "conta", member_user_id: "co-titular", role: "owner", status: "active" },
  { owner_id: "conta", member_user_id: "ex-co-titular", role: "owner", status: "inactive" },
  { owner_id: "conta", member_user_id: "operador", role: "agent", status: "active" },
];

/** Cliente mínimo: aplica de verdade cada filtro pedido sobre os vínculos fictícios. */
const ctx = (userId: string, failing = false) => ({
  userId,
  supabase: {
    rpc: async () => ({ data: userId === "admin" }),
    from: () => {
      let rows = MEMBERS;
      const q = {
        select: () => q,
        eq: (k: string, v: string) => {
          rows = rows.filter((m) => m[k as keyof Member] === v);
          return q;
        },
        maybeSingle: async () =>
          failing
            ? { data: null, error: { message: "falha" } }
            : { data: rows[0] ?? null, error: null },
      };
      return q;
    },
  } as unknown as SupabaseClient,
});

describe("M5 · quem lê a trilha de ações pelo servidor", () => {
  it("titular lê a própria conta, co-titular ativo lê a conta e o administrador escolhe", async () => {
    expect(await resolveScope(ctx("conta"))).toBe("conta");
    expect(await resolveScope(ctx("conta"), "conta")).toBe("conta");
    expect(await resolveScope(ctx("co-titular"), "conta")).toBe("conta");
    expect(await resolveScope(ctx("admin"), "conta")).toBe("conta");
    expect(await resolveScope(ctx("admin"))).toBeNull();
  });

  it("operador, co-titular inativo, pessoa de fora e falha na consulta são recusados", async () => {
    for (const id of ["operador", "ex-co-titular", "de-fora"])
      await expect(resolveScope(ctx(id), "conta")).rejects.toThrow("Forbidden");
    await expect(resolveScope(ctx("co-titular", true), "conta")).rejects.toThrow("Forbidden");
    await expect(resolveScope(ctx("co-titular"), "outra-conta")).rejects.toThrow("Forbidden");
  });
});
