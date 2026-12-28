import { beforeEach, describe, expect, it, vi } from "vitest";

/** A sessão do usuário não lê a chave nem o segredo, então o banco recusa o upsert feito por ela: quem grava é o servidor. */
const state = vi.hoisted(() => ({ enforce: vi.fn(), upsert: vi.fn(), csFetch: vi.fn() }));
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
vi.mock("@/lib/permissions/permission.enforce.server", () => ({ enforce: state.enforce }));
vi.mock("@/lib/clicksign.server", () => ({ csFetch: state.csFetch }));
vi.mock("@/lib/whatsapp.server", () => ({
  encryptToken: (t: string) => `cifrado:${t}`,
  decryptToken: (t: string) => t,
}));
vi.mock("@/lib/audit/platform.server", () => ({ auditIntegration: vi.fn() }));
// Quem está logado é o titular: a conta resolvida é a dele mesmo.
vi.mock("@/lib/account-management.server", () => ({ resolveManagedAccountOwnerId: async (_db: unknown, userId: string) => userId }));
vi.mock("@/integrations/supabase/client.server", () => {
  const read = {
    select: () => read,
    eq: () => read,
    maybeSingle: async () => ({ data: { webhook_secret: "segredo-atual" }, error: null }),
    upsert: state.upsert,
  };
  return { supabaseAdmin: { from: () => read } };
});

const { saveMyClicksignConfig } = await import("@/lib/clicksign.functions");
const save = saveMyClicksignConfig as unknown as (a: unknown) => Promise<unknown>;
const sessionFrom = vi.fn();
const call = () =>
  save({
    data: { apiToken: "chave-de-teste", environment: "production" },
    context: { userId: "titular", supabase: { from: sessionFrom } },
  });

beforeEach(() => {
  vi.clearAllMocks();
  state.enforce.mockResolvedValue(undefined);
  state.csFetch.mockResolvedValue({});
  state.upsert.mockResolvedValue({ error: null });
});

describe("salvar a chave do ClickSign", () => {
  it("grava pelo servidor, na conta de quem está logado, e mantém o segredo já existente", async () => {
    await call();
    expect(sessionFrom).not.toHaveBeenCalled();
    expect(state.upsert).toHaveBeenCalledTimes(1);
    expect(state.upsert.mock.calls[0]![0]).toMatchObject({
      owner_id: "titular",
      provider: "clicksign",
      api_token_encrypted: "cifrado:chave-de-teste",
      webhook_secret: "segredo-atual",
      status: "active",
    });
  });

  it("sem permissão nas integrações, nada é gravado", async () => {
    state.enforce.mockRejectedValue(new Error("Acesso negado"));
    await expect(call()).rejects.toThrow("Acesso negado");
    expect(state.upsert).not.toHaveBeenCalled();
  });
});
