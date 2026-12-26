import { beforeEach, describe, expect, it, vi } from "vitest";

/** Reativar membro exige plano vigente; contrato importado só se liga a cadastro da própria conta. */
const state = vi.hoisted(() => ({
  plans: [] as unknown[],
  updates: [] as unknown[],
  target: null as unknown,
  filters: [] as unknown[],
  writes: [] as string[],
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
vi.mock("@/lib/permissions/permission.enforce.server", () => ({
  requireAccess: async () => ({ allowed: true }),
  PermissionEnforcementError: Error,
}));
vi.mock("@/lib/permissions/permission.resolve.server", () => ({
  resolveSubjectSnapshot: async () => ({ subject: { userId: "titular", tenantId: "titular" } }),
  resolveTenantOf: vi.fn(),
}));
vi.mock("@/lib/permissions/permission.repository.server", () => ({
  permissionRepository: { recordAudit: vi.fn(async () => undefined) },
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (name: string) => {
      const chain = {
        select: () => chain,
        eq: () => chain,
        update: (v: unknown) => (state.updates.push(v), chain),
        maybeSingle: async () => ({ data: { role: "agent" }, error: null }),
        then: (ok: (v: unknown) => unknown) =>
          ok({ data: name === "subscriptions" ? state.plans : null, error: null }),
      };
      return chain;
    },
  },
}));

const { planAllowsTeamAccess, MSG_REACTIVATE_NEEDS_PLAN } =
  await import("@/lib/permissions/team-plan");
const { setCenterUserStatus } =
  await import("@/lib/permissions/permission.center.mutations.server");
const { runImportClicksignStakeholders } = await import("@/lib/clicksign-import.functions");

beforeEach(() => {
  state.plans = [];
  state.updates = [];
  state.target = null;
  state.filters = [];
  state.writes = [];
});

const NOW = Date.parse("2026-12-26T12:00:00Z");
const FUTURE = "2027-01-25T00:00:00Z";
const PAST = "2026-12-01T00:00:00Z";

describe("reativar membro exige plano vigente", () => {
  it("plano ativo, em atraso tolerado, teste em curso e cancelado ainda no período liberam", () => {
    expect(planAllowsTeamAccess({ status: "active", current_period_end: FUTURE }, NOW)).toBe(true);
    expect(planAllowsTeamAccess({ status: "past_due", current_period_end: null }, NOW)).toBe(true);
    expect(planAllowsTeamAccess({ status: "trialing", trial_ends_at: FUTURE }, NOW)).toBe(true);
    expect(planAllowsTeamAccess({ status: "canceled", current_period_end: FUTURE }, NOW)).toBe(
      true,
    );
  });
  it("plano vencido, teste encerrado, cancelado fora do período ou sem plano recusam", () => {
    expect(planAllowsTeamAccess({ status: "active", current_period_end: PAST }, NOW)).toBe(false);
    expect(planAllowsTeamAccess({ status: "trialing", trial_ends_at: PAST }, NOW)).toBe(false);
    expect(planAllowsTeamAccess({ status: "trialing", created_at: PAST }, NOW)).toBe(false);
    expect(planAllowsTeamAccess({ status: "canceled", current_period_end: PAST }, NOW)).toBe(false);
    expect(planAllowsTeamAccess({ status: "canceled", current_period_end: null }, NOW)).toBe(false);
    expect(planAllowsTeamAccess({ status: "incomplete" }, NOW)).toBe(false);
  });
});

describe("ativar e inativar pela tela de permissões", () => {
  const set = (status: "active" | "revoked") =>
    setCenterUserStatus("titular", { targetUserId: "membro", status });

  it("com um plano vigente entre os da conta, reativa", async () => {
    state.plans = [
      { status: "canceled", current_period_end: PAST },
      { status: "active", current_period_end: null },
    ];
    await expect(set("active")).resolves.toMatchObject({ ok: true });
    expect(state.updates).toEqual([{ status: "active" }]);
  });
  it("sem plano vigente, recusa e nada é gravado", async () => {
    await expect(set("active")).rejects.toThrow(MSG_REACTIVATE_NEEDS_PLAN);
    expect(state.updates).toEqual([]);
  });
  it("inativar não depende de plano", async () => {
    await expect(set("revoked")).resolves.toMatchObject({ ok: true });
    expect(state.updates).toEqual([{ status: "revoked" }]);
  });
});

describe("vincular contrato importado a um cadastro existente", () => {
  const from = (name: string) => {
    const write = () => (state.writes.push(name), chain);
    const chain = {
      select: () => chain,
      eq: (c: string, v: unknown) => (state.filters.push([name, c, v]), chain),
      is: () => chain,
      limit: () => chain,
      insert: write,
      upsert: write,
      maybeSingle: async () => ({ data: state.target, error: null }),
      then: (ok: (v: unknown) => unknown) => ok({ data: [], error: null }),
    };
    return chain;
  };
  const link = () =>
    runImportClicksignStakeholders(
      {
        decisions: [
          {
            action: "link",
            type: "owner",
            targetType: "owner",
            targetId: "cadastro",
            name: "Pessoa",
            doc: "",
            email: "pessoa@exemplo.com",
            phone: "",
          },
        ],
      } as never,
      { userId: "titular", supabase: { from } } as never,
    );

  it("cadastro da conta é vinculado", async () => {
    state.target = { id: "cadastro" };
    await expect(link()).resolves.toEqual({ created: 0, linked: 1 });
    expect(state.filters).toContainEqual(["property_owners", "account_owner_id", "titular"]);
    expect(state.writes).toEqual(["stakeholder_link_aliases", "stakeholder_events"]);
  });
  it("cadastro que não é da conta é recusado e nada é gravado", async () => {
    await expect(link()).rejects.toThrow("Acesso negado");
    expect(state.writes).toEqual([]);
  });
});
