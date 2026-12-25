import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

// M5.2: o gatilho do banco (`log_table_change`) ignora o que chega pelo cliente de serviço e conta com o registro
// explícito do servidor. Aqui: ação de pessoa feita por esse caminho grava quem agiu, só depois de dar certo.
const h = vi.hoisted(() => ({
  audit: vi.fn(async (_tag: string, _row: Record<string, unknown>) => true),
  results: {} as Record<string, { data?: unknown; error?: unknown }>,
}));

vi.mock("@tanstack/react-start", () => ({
  createServerOnlyFn: <T>(fn: T) => fn,
  createServerFn: () => {
    const chain = {
      middleware: () => chain,
      inputValidator: () => chain,
      handler: (f: unknown) => f,
    };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/audit-log.server", () => ({ writeAuditLog: h.audit }));
vi.mock("@/lib/permissions/permission.enforce.server", () => ({ enforce: async () => undefined }));
vi.mock("@/lib/tenant-scope.server", () => ({
  assertPropertiesWritable: async () => undefined,
  tenantScopeFromContext: async () => ({}),
}));
vi.mock("@/integrations/supabase/client.server", () => {
  const from = (table: string) => {
    let op = "select";
    const answer = () => ({ data: null, error: null, ...(h.results[`${table}.${op}`] ?? {}) });
    const q: Record<string, unknown> = {
      then: (ok: (v: unknown) => unknown) => Promise.resolve(answer()).then(ok),
      single: async () => answer(),
      maybeSingle: async () => answer(),
    };
    for (const m of ["eq", "is", "in", "order", "limit"]) q[m] = () => q;
    // A procura por outro imóvel com o mesmo endereço é a única com `neq`.
    q.neq = () => ((op = "select_other"), q);
    q.select = () => q;
    for (const m of ["insert", "update", "delete", "upsert"]) q[m] = () => ((op = m), q);
    return q;
  };
  return { supabaseAdmin: { from } };
});

const USER = "11111111-1111-4111-8111-111111111111";
const PROP = "22222222-2222-4222-8222-222222222222";
const REF = "33333333-3333-4333-8333-333333333333";
const GROUP = "44444444-4444-4444-8444-444444444444";
const context = {
  userId: USER,
  supabase: { rpc: async () => ({ data: true, error: null }) },
} as never;

beforeEach(() => {
  h.audit.mockClear();
  h.results = {};
});

describe("autor registrado nas ações feitas com o cliente de serviço", () => {
  it("endereço do guia: grava quem trocou, só quando trocou", async () => {
    const { runChangeGuideSlug } = await import("@/lib/guide-slug.functions");
    h.results["properties.select"] = { data: { id: PROP, slug: "antigo" } };
    expect(
      await runChangeGuideSlug({ propertyId: PROP, slug: "antigo" } as never, context),
    ).toEqual({ slug: "antigo", changed: false });
    h.results["properties.update"] = { error: { code: "XX000", message: "recusado" } };
    await expect(
      runChangeGuideSlug({ propertyId: PROP, slug: "novo" } as never, context),
    ).rejects.toThrow();
    expect(h.audit).not.toHaveBeenCalled();
    h.results["properties.update"] = {};
    expect(await runChangeGuideSlug({ propertyId: PROP, slug: "novo" } as never, context)).toEqual({
      slug: "novo",
      changed: true,
    });
    expect(h.audit.mock.calls[0]![1]).toMatchObject({
      action: "properties.guide_slug_changed",
      user_id: USER,
      record_id: PROP,
      metadata: { previousSlug: "antigo", newSlug: "novo" },
    });
  });

  it("ponto da cidade: guarda os campos mudados, nunca o conteúdo", async () => {
    const { runUpdateCityReference } = await import("@/lib/city-references.functions");
    h.results["city_references.select"] = { data: { id: REF, property_id: PROP, city_key: "x" } };
    await runUpdateCityReference(
      { id: REF, patch: { note: "texto do anfitrião" } } as never,
      context,
    );
    expect(h.audit).toHaveBeenCalledOnce();
    expect(h.audit.mock.calls[0]![1]).toMatchObject({
      action: "city_references.update",
      user_id: USER,
      record_id: REF,
      metadata: { changed_keys: ["note"] },
    });
    expect(JSON.stringify(h.audit.mock.calls)).not.toContain("texto do anfitrião");
  });

  it("ponto da cidade: recusa do banco não vira registro de sucesso", async () => {
    const { runUpdateCityReference, runBulkDeleteCityReferences } =
      await import("@/lib/city-references.functions");
    h.results["city_references.select"] = { data: { id: REF, property_id: PROP, city_key: "x" } };
    h.results["city_references.update"] = { error: { message: "recusado" } };
    await expect(
      runUpdateCityReference({ id: REF, patch: { note: "a" } } as never, context),
    ).rejects.toThrow();
    await expect(runBulkDeleteCityReferences({ ids: [REF] } as never, context)).rejects.toThrow();
    expect(h.audit).not.toHaveBeenCalled();
  });

  it("excluir pontos: guarda quais e se foi definitivo", async () => {
    const { runBulkDeleteCityReferences } = await import("@/lib/city-references.functions");
    h.results["city_references.select"] = { data: { id: REF, property_id: PROP, city_key: "x" } };
    expect(await runBulkDeleteCityReferences({ ids: [REF] } as never, context)).toEqual({
      ok: true,
      deleted: 1,
    });
    expect(h.audit.mock.calls[0]![1]).toMatchObject({
      action: "city_references.exclude",
      user_id: USER,
      metadata: { ids: [REF], permanent: false },
    });
  });

  it("grupo de guias: a resposta é a de sempre e o registro diz se o banco aceitou", async () => {
    const { runRenameCityGroup } = await import("@/lib/city-reference-groups.functions");
    expect(await runRenameCityGroup({ groupId: GROUP, name: "Novo" } as never, context)).toEqual({
      ok: true,
    });
    h.results["city_reference_groups.update"] = { error: { message: "recusado" } };
    expect(await runRenameCityGroup({ groupId: GROUP, name: "Novo" } as never, context)).toEqual({
      ok: true,
    });
    expect(
      h.audit.mock.calls.map((c) => (c[1].metadata as { completed: boolean }).completed),
    ).toEqual([true, false]);
  });
});

describe("guarda: tabela da trilha automática gravada pelo cliente de serviço", () => {
  const TABLES =
    "properties|property_recommendations|property_faqs|property_manual_items|property_checkout_items|property_emergency_contacts|city_references|city_reference_groups|city_reference_group_members|poi_categories|poi_tags|host_knowledge|host_behavior|host_faqs|sigma_city_\\w+|subscriptions|user_roles";
  // Sem registro próprio de propósito: rotina automática, ou quem chama já registra.
  const EXCEPTIONS: Record<string, string> = {
    "src/lib/airbnb-accounts.server.ts": "quem chama registra (airbnb-account.functions)",
    "src/lib/airbnb-cover.server.ts": "rotina automática de capas",
    "src/lib/airbnb.functions.ts": "rotina automática de leitura do anúncio",
    "src/lib/billing/billing-sync.server.ts": "cópia do estado da Stripe; eventos em auditBilling",
    "src/lib/billing/billing.functions.ts": "primeira ativação registrada em auditBilling",
    "src/lib/channex-entity-sync.server.ts": "sincronização automática",
    "src/lib/channex-listing.server.ts": "leitura do anúncio; quem chama registra",
    "src/lib/ical-blocks.server.ts": "cada bloqueio importado já é registrado com o autor",
    "src/lib/maps.functions.ts": "atualização de dados do Google",
    "src/lib/property-geo.server.ts": "localização calculada pelo sistema",
  };
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) return f === "__tests__" || f === "generated" ? [] : files(p);
      return /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) ? [p] : [];
    });

  it("todo arquivo registra o autor ou está na lista com motivo", () => {
    const write = new RegExp(
      `(?:supabaseAdmin|admin|db)(?: as any\\))?\\s*\\.from\\(\\s*["'](?:${TABLES})["'](?: as \\w+)?\\s*\\)\\s*\\.(?:insert|update|upsert|delete)\\(`,
    );
    const missing = files("src").filter((p) => {
      const src = readFileSync(p, "utf8");
      return write.test(src) && !src.includes("writeAuditLog(");
    });
    expect(missing.sort()).toEqual(Object.keys(EXCEPTIONS).sort());
  });
});
