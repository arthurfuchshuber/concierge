import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Regra do titular (28/12/2026): as integrações são da conta; quem não pode mexer vê só se cada uma está
 * ativa ou inativa. Prestador de serviço fica fora; nenhum dado da integração sai junto.
 */
const h = vi.hoisted(() => ({
  tables: {} as Record<string, { data: unknown[] | null; error: unknown }>,
  resolve: vi.fn(async (_s: unknown, _u: string, requested?: string | null) => requested ?? "owner"),
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => { const c: Record<string, unknown> = {}; c["middleware"] = () => c; c["inputValidator"] = () => c; c["handler"] = () => c; return c; },
  createServerOnlyFn: (fn: unknown) => fn,
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/account-scope.server", () => ({ resolveAuthorizedAccountOwnerId: h.resolve }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      const q: Record<string, unknown> = {};
      for (const m of ["select", "eq", "in", "is", "or", "limit"]) q[m] = () => q;
      q["then"] = (ok: (v: unknown) => unknown) => Promise.resolve(h.tables[table] ?? { data: [], error: null }).then(ok);
      return q;
    },
  },
}));

import { runGetAccountIntegrationsStatus } from "../integrations-status.functions";

const call = (userId: string) => runGetAccountIntegrationsStatus({ ownerId: "owner" }, { supabase: {} as never, userId });
const rows = (data: unknown[]) => ({ data, error: null });

describe("situação das integrações da conta", () => {
  beforeEach(() => { h.tables = {}; h.resolve.mockClear(); });

  it("membro da equipe vê o que está ativo e o que não está", async () => {
    h.tables = {
      host_integration_credentials: rows([{ provider: "clicksign", status: "active", api_token_encrypted: "x" }]),
      malvo_items: rows([{ malvo_item_id: "nubank" }, { malvo_item_id: "asaas" }]),
      airbnb_accounts: rows([{ id: "a1" }]),
      fiscal_companies: rows([{ connection_id: "c1", status: "active" }]),
      fiscal_provider_connections: rows([{ id: "c1", status: "active" }]),
    };
    expect(await call("membro")).toEqual({ airbnb_ai: true, clicksign: true, bancos: true, asaas: true, btg: false, fiscal: true });
  });

  it("a Google Agenda não entra na situação da conta: é de cada pessoa", async () => {
    h.tables = { app_user_connections: rows([{ user_id: "owner" }]) };
    expect(await call("membro")).not.toHaveProperty("gcal");
  });

  it("conta sem nada conectado: tudo inativo", async () => {
    expect(await call("membro")).toEqual({ airbnb_ai: false, clicksign: false, bancos: false, asaas: false, btg: false, fiscal: false });
  });

  it("empresa fiscal pendente não conta como ativa", async () => {
    h.tables = { fiscal_companies: rows([{ connection_id: "c1", status: "pending" }]), fiscal_provider_connections: rows([{ id: "c1", status: "active" }]) };
    expect((await call("membro")).fiscal).toBe(false);
  });

  it("devolve só sim/não: nenhuma chave, conta ou saldo", async () => {
    h.tables = { host_integration_credentials: rows([{ provider: "clicksign", status: "active", api_token_encrypted: "segredo" }]) };
    const out = await call("membro");
    expect(Object.values(out).every((v) => typeof v === "boolean")).toBe(true);
    expect(JSON.stringify(out)).not.toContain("segredo");
  });

  it("prestador de serviço é recusado", async () => {
    h.tables = { service_providers: rows([{ id: "p1" }]) };
    await expect(call("prestador")).rejects.toThrow("Acesso negado");
  });

  it("quem não é da conta é recusado antes de qualquer leitura", async () => {
    h.resolve.mockRejectedValueOnce(new Error("Acesso negado à conta solicitada."));
    await expect(call("estranho")).rejects.toThrow("Acesso negado");
  });

  it("leitura que falhou não vira 'inativa'", async () => {
    h.tables = { malvo_items: { data: null, error: { message: "x" } } };
    await expect(call("membro")).rejects.toThrow("Não foi possível ler");
  });
});
