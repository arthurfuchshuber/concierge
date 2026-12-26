import { beforeEach, describe, expect, it, vi } from "vitest";

/** O servidor confere a mesma permissão que a tela já exige; quem tem a permissão continua recebendo a lista. */
const state = vi.hoisted(() => ({
  allowed: true,
  enforced: true,
  checked: [] as unknown[],
  reads: [] as string[],
}));
vi.mock("@tanstack/react-start", () => ({
  createServerOnlyFn: <T>(fn: T): T => fn,
  createServerFn: () => {
    const chain = {
      middleware: () => chain,
      inputValidator: () => chain,
      handler: (fn: unknown) => fn,
    };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/account-scope.server", () => ({
  resolveAuthorizedAccountOwnerId: async () => "conta",
}));
vi.mock("@/lib/permissions/permission.enforce.server", () => ({
  checkAccess: async (user: string, permission: string, ctx: { required?: string }) => {
    state.checked.push([user, permission, ctx.required]);
    return { allowed: state.allowed, enforced: state.enforced };
  },
  enforce: async (user: string, operation: string) => {
    state.checked.push([user, operation]);
    if (!state.allowed) throw new Error("Acesso negado.");
  },
}));

const rows: Record<string, unknown[]> = {
  properties: [
    { id: "imovel", name: "Casa", city: null, address: null, owner_contact_id: "pessoa" },
  ],
  property_owners: [
    {
      id: "pessoa",
      name: "Proprietário",
      trade_name: null,
      phone: "1",
      phone_country: null,
      status_changed_at: "2026-12-01T00:00:00Z",
    },
  ],
};
const client = {
  from: (table: string) => {
    state.reads.push(table);
    const chain: Record<string, unknown> = new Proxy(
      {},
      {
        get: (_t, prop) =>
          prop === "then"
            ? (ok: (v: unknown) => unknown) => ok({ data: rows[table] ?? [], error: null })
            : prop === "maybeSingle" || prop === "single"
              ? async () => ({ data: null, error: null })
              : () => chain,
      },
    );
    return chain;
  },
};
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: client }));

const { runListUnsyncedProperties } = await import("@/lib/airbnb-account.functions");
const { runListPendingCancellations } = await import("@/lib/stakeholders.functions");
const context = { userId: "membro", supabase: client } as never;

beforeEach(() => {
  state.allowed = true;
  state.enforced = true;
  state.checked = [];
  state.reads = [];
});

describe("imóveis sem sincronização", () => {
  const list = () => runListUnsyncedProperties({ accountOwnerId: null } as never, context);

  it("quem pode vincular imóveis recebe a lista com o proprietário", async () => {
    const res = await list();
    expect(state.checked).toEqual([
      ["membro", "tenant.stakeholders.proprietarios.imoveis", "WRITE"],
    ]);
    expect(res.properties).toMatchObject([{ id: "imovel", ownerName: "Proprietário" }]);
  });
  it("sem a permissão a lista vem vazia, sem erro e sem ler cadastros", async () => {
    state.allowed = false;
    await expect(list()).resolves.toMatchObject({ properties: [], blocking: false });
    expect(state.reads).toEqual([]);
  });
  it("conta que ainda não aplica as permissões segue como antes", async () => {
    state.allowed = false;
    state.enforced = false;
    expect((await list()).properties).toHaveLength(1);
  });
});

describe("cancelamentos agendados", () => {
  it("quem edita cadastros recebe a lista", async () => {
    const res = await runListPendingCancellations(undefined, context);
    expect(state.checked).toEqual([["membro", "stakeholders.write"]]);
    expect(res.pending).toContainEqual(
      expect.objectContaining({ kind: "owner", id: "pessoa", name: "Proprietário" }),
    );
  });
  it("sem a permissão recusa antes de qualquer leitura", async () => {
    state.allowed = false;
    await expect(runListPendingCancellations(undefined, context)).rejects.toThrow("Acesso negado");
    expect(state.reads).toEqual([]);
  });
});
