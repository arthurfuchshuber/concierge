import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * FASE 53 (18/12/2026) — CONCESSÃO AUTOMÁTICA DE LEITURA E ESCRITA.
 *
 * Contrato (espelho da função SQL `public.has_member_permission` conferida em produção em 18/12/2026):
 *  1. co-titular (`role = 'owner'`) ativo: 100% das permissões, mesmo com linha revogada;
 *  2. operador (`role = 'agent'`) ativo: toda permissão que não foi revogada, INCLUSIVE permissão nova do catálogo;
 *  3. prestador de serviço (`service_providers.member_user_id`): só `operation_view`; nada administrativo, financeiro
 *     ou do Dossiê, mesmo com linha gravada como concedida (salvaguarda da Fase 52);
 *  4. chave de API criada com permissão total reconhece sozinha os escopos novos.
 */

type Row = Record<string, unknown>;
const db = { tables: {} as Record<string, Row[]>, failSelect: new Set<string>() };

function fakeClient() {
  const t = (name: string) => (db.tables[name] ??= []);
  return {
    from(table: string) {
      const filters: Array<(r: Row) => boolean> = [];
      let single = false;
      let limit = Infinity;
      let upsert: { rows: Row[]; onConflict: string[]; ignore: boolean } | null = null;
      const run = () => {
        if (upsert) {
          for (const row of upsert.rows) {
            const hit = t(table).find((r) => upsert!.onConflict.every((k) => r[k] === row[k]));
            if (hit && upsert.ignore) continue;
            if (hit) Object.assign(hit, row);
            else t(table).push({ ...row });
          }
          return { data: null, error: null };
        }
        if (db.failSelect.has(table))
          return { data: null, error: { message: `falha simulada lendo ${table}` } };
        const data = t(table)
          .filter((r) => filters.every((f) => f(r)))
          .slice(0, limit)
          .map((r) => ({ ...r }));
        return { data: single ? (data[0] ?? null) : data, error: null };
      };
      const b: Record<string, unknown> = {
        select: () => b,
        eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), b),
        in: (k: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[k])), b),
        order: () => b,
        limit: (n: number) => ((limit = n), b),
        maybeSingle: () => ((single = true), b),
        upsert: (rows: Row | Row[], o?: { onConflict?: string; ignoreDuplicates?: boolean }) => (
          (upsert = {
            rows: Array.isArray(rows) ? rows : [rows],
            onConflict: (o?.onConflict ?? "id").split(","),
            ignore: !!o?.ignoreDuplicates,
          }),
          b
        ),
        then: (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) =>
          Promise.resolve(run()).then(ok, ko),
      };
      return b;
    },
    /** Transcrição literal da função SQL de produção (18/12/2026), usada como oráculo independente do TypeScript. */
    rpc(fn: string, a: Record<string, string>) {
      if (fn !== "has_member_permission") return Promise.resolve({ data: null, error: null });
      return Promise.resolve({
        data: sqlHasMemberPermission(a._user_id!, a._owner_id!, a._permission!),
        error: null,
      });
    },
  };
}

function sqlHasMemberPermission(userId: string, ownerId: string, permission: string): boolean {
  if (!userId || !ownerId) return false;
  if (userId === ownerId) return true;
  const m = (db.tables.account_members ?? []).find(
    (r) => r.owner_id === ownerId && r.member_user_id === userId && r.status === "active",
  );
  if (!m) return false;
  const isProvider = (db.tables.service_providers ?? []).some((r) => r.member_user_id === userId);
  if (isProvider) return permission === "operation_view";
  if (m.role === "owner") return true;
  const row = (db.tables.account_member_permissions ?? []).find(
    (r) => r.owner_id === ownerId && r.member_user_id === userId && r.permission === permission,
  );
  if (row) return row.granted === true;
  if (m.role === "agent") return true;
  if (m.role === "viewer") return permission.endsWith("_view");
  return false;
}

vi.mock("@tanstack/react-start", () => ({
  createServerOnlyFn: <T>(fn: T) => fn,
  createServerFn: () => {
    const b: Record<string, unknown> = {};
    b.middleware = () => b;
    b.inputValidator = () => b;
    b.handler = (fn: unknown) => fn;
    return b;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: fakeClient() }));
vi.mock("@/lib/account-scope.server", () => ({
  resolveAuthorizedAccountOwnerId: async () => OWNER,
}));
vi.mock("@/lib/admin-users.server", () => ({ listAllAuthUsers: async () => [] }));
vi.mock("@/lib/audit-log.server", () => ({ writeAuditLog: async () => {} }));

const { MEMBER_PERMISSIONS, runGetMyPermissions, runListMemberPermissions } =
  await import("@/lib/member-permissions.functions");
const { requireMemberPermission } = await import("@/lib/member-permissions.server");
const { resolveMemberPermission, resolveMemberPermissionMap } =
  await import("@/lib/member-permission-resolver");
const { seedAllPermissionsForMember } = await import("@/lib/member-permissions-seed.server");
const scopes = await import("@/lib/public-api/scopes");
const { authenticateApiRequest } = await import("@/lib/public-api/auth.server");
const { generateApiKey, hashApiKey } = await import("@/lib/public-api/key-format");

const OWNER = "00000000-0000-4000-8000-000000000001";
const COOWNER = "00000000-0000-4000-8000-000000000002";
const AGENT = "00000000-0000-4000-8000-000000000003";
const AGENT_REVOKED = "00000000-0000-4000-8000-000000000004";
const PROVIDER = "00000000-0000-4000-8000-000000000005";
const VIEWER = "00000000-0000-4000-8000-000000000006";
const INACTIVE = "00000000-0000-4000-8000-000000000007";
const OUTSIDER = "00000000-0000-4000-8000-000000000008";

/** Permissões administrativas, financeiras e do Dossiê/biblioteca que o prestador nunca pode ter. */
const PROVIDER_FORBIDDEN = MEMBER_PERMISSIONS.filter((p) => p !== "operation_view");

const allRows = (uid: string, granted = true) =>
  MEMBER_PERMISSIONS.map((permission) => ({
    owner_id: OWNER,
    member_user_id: uid,
    permission,
    granted,
  }));

beforeEach(() => {
  db.failSelect = new Set();
  db.tables = {
    account_members: [
      { owner_id: OWNER, member_user_id: COOWNER, role: "owner", status: "active" },
      { owner_id: OWNER, member_user_id: AGENT, role: "agent", status: "active" },
      { owner_id: OWNER, member_user_id: AGENT_REVOKED, role: "agent", status: "active" },
      { owner_id: OWNER, member_user_id: PROVIDER, role: "agent", status: "active" },
      { owner_id: OWNER, member_user_id: VIEWER, role: "viewer", status: "active" },
      { owner_id: OWNER, member_user_id: INACTIVE, role: "agent", status: "inactive" },
    ],
    account_member_permissions: [
      // co-titular com revogações gravadas: não valem para co-titular
      ...allRows(COOWNER, false),
      // operador com reparo retroativo (14 linhas concedidas) e uma revogação explícita do titular
      ...allRows(AGENT_REVOKED).map((r) =>
        r.permission === "financial_view" ? { ...r, granted: false } : r,
      ),
      // prestador com linhas concedidas por engano: a salvaguarda ignora
      ...allRows(PROVIDER),
    ],
    service_providers: [
      { id: "sp-1", account_owner_id: OWNER, member_user_id: PROVIDER, name: "Prestador" },
    ],
    profiles: [],
  };
});

const my = (uid: string) => runGetMyPermissions({ ownerId: OWNER }, { userId: uid } as never);

describe("Fase 53 · 1. co-titular (role owner) recebe 100% das permissões", () => {
  it("getMyPermissions devolve true em todas as permissões, mesmo com linhas revogadas", async () => {
    const r = await my(COOWNER);
    for (const p of MEMBER_PERMISSIONS) expect(r.permissions[p], p).toBe(true);
    expect(Object.keys(r.permissions).sort()).toEqual([...MEMBER_PERMISSIONS].sort());
  });
  it("o titular da conta também recebe 100%", async () => {
    const r = await runGetMyPermissions({ ownerId: OWNER }, { userId: OWNER } as never);
    expect(r.isOwner).toBe(true);
    for (const p of MEMBER_PERMISSIONS) expect(r.permissions[p], p).toBe(true);
  });
  it("o servidor (função SQL e caminho de reserva) deixa o co-titular ler e escrever tudo", async () => {
    for (const p of MEMBER_PERMISSIONS) {
      await expect(
        requireMemberPermission(fakeClient() as never, COOWNER, OWNER, p),
        p,
      ).resolves.toBeUndefined();
    }
  });
  it("a matriz da tela Equipe mostra o co-titular com tudo concedido", async () => {
    const r = await runListMemberPermissions({}, {
      supabase: fakeClient(),
      userId: OWNER,
    } as never);
    for (const p of MEMBER_PERMISSIONS) expect(r.matrix[COOWNER]![p], p).toBe(true);
  });
});

describe("Fase 53 · 2. operador (role agent) recebe toda permissão nova", () => {
  it("sem nenhuma linha gravada, todas as permissões do catálogo resolvem true", async () => {
    const r = await my(AGENT);
    for (const p of MEMBER_PERMISSIONS) expect(r.permissions[p], p).toBe(true);
  });
  it("permissão NOVA adicionada ao catálogo (sem linha para ninguém) nasce concedida", () => {
    const catalog = [...MEMBER_PERMISSIONS, "recurso_novo_view", "recurso_novo_edit"] as const;
    const explicit = Object.fromEntries(MEMBER_PERMISSIONS.map((p) => [p, true]));
    const map = resolveMemberPermissionMap(
      catalog,
      { isAccountOwner: false, memberRole: "agent", isServiceProvider: false },
      explicit,
    );
    expect(map.recurso_novo_view).toBe(true);
    expect(map.recurso_novo_edit).toBe(true);
    expect(sqlEquivalent("recurso_novo_edit", "agent", false, undefined)).toBe(true);
  });
  it("revogação explícita do titular continua valendo; o resto segue concedido", async () => {
    const r = await my(AGENT_REVOKED);
    expect(r.permissions.financial_view).toBe(false);
    for (const p of MEMBER_PERMISSIONS.filter((x) => x !== "financial_view"))
      expect(r.permissions[p], p).toBe(true);
    await expect(
      requireMemberPermission(fakeClient() as never, AGENT_REVOKED, OWNER, "financial_view"),
    ).rejects.toThrow(/Sem permissão/);
  });
  it("a matriz da tela Equipe reflete true por padrão e false só no que foi revogado", async () => {
    const r = await runListMemberPermissions({}, {
      supabase: fakeClient(),
      userId: OWNER,
    } as never);
    for (const p of MEMBER_PERMISSIONS) expect(r.matrix[AGENT]![p], p).toBe(true);
    expect(r.matrix[AGENT_REVOKED]!.financial_view).toBe(false);
    expect(r.matrix[AGENT_REVOKED]!.operation_edit).toBe(true);
  });
  it("leitor (viewer) continua só com as permissões de ver; inativo e estranho não recebem nada", async () => {
    const v = await my(VIEWER);
    for (const p of MEMBER_PERMISSIONS) expect(v.permissions[p], p).toBe(p.endsWith("_view"));
    for (const uid of [INACTIVE, OUTSIDER]) {
      const r = await my(uid);
      for (const p of MEMBER_PERMISSIONS) expect(r.permissions[p], `${uid} ${p}`).toBe(false);
    }
  });
  it("falha de leitura nunca vira 'tudo liberado' (falha fechada)", async () => {
    db.failSelect.add("account_member_permissions");
    const r = await my(AGENT_REVOKED);
    for (const p of MEMBER_PERMISSIONS) expect(r.permissions[p], p).toBe(false);
  });
});

describe("Fase 53 · 3. prestador de serviço continua bloqueado (não regressão da Fase 52)", () => {
  it("getMyPermissions: só operation_view; administrativo, financeiro e Dossiê false mesmo com linhas concedidas", async () => {
    const r = await my(PROVIDER);
    expect(r.permissions.operation_view).toBe(true);
    for (const p of PROVIDER_FORBIDDEN) expect(r.permissions[p], p).toBe(false);
    for (const p of [
      "clients_manage",
      "trial_manage",
      "pricing_override",
      "financial_view",
      "library_view",
      "library_edit",
    ] as const)
      expect(r.permissions[p], p).toBe(false);
  });
  it("o servidor recusa (Sem permissão) toda ação fora da operação, pela função SQL", async () => {
    for (const p of PROVIDER_FORBIDDEN)
      await expect(
        requireMemberPermission(fakeClient() as never, PROVIDER, OWNER, p),
        p,
      ).rejects.toThrow(/Sem permissão/);
    await expect(
      requireMemberPermission(fakeClient() as never, PROVIDER, OWNER, "operation_view"),
    ).resolves.toBeUndefined();
  });
  it("o caminho de reserva (função SQL indisponível) aplica a mesma salvaguarda", async () => {
    const broken = {
      ...fakeClient(),
      rpc: () => Promise.resolve({ data: null, error: { message: "permission denied" } }),
    };
    for (const p of PROVIDER_FORBIDDEN)
      await expect(requireMemberPermission(broken as never, PROVIDER, OWNER, p), p).rejects.toThrow(
        /Sem permissão/,
      );
    await expect(
      requireMemberPermission(broken as never, PROVIDER, OWNER, "operation_view"),
    ).resolves.toBeUndefined();
    // e o operador comum continua passando pelo caminho de reserva
    await expect(
      requireMemberPermission(broken as never, AGENT, OWNER, "operation_edit"),
    ).resolves.toBeUndefined();
  });
  it("a matriz da tela Equipe mostra o prestador só com 'Ver operação' e o marca como prestador", async () => {
    const r = await runListMemberPermissions({}, {
      supabase: fakeClient(),
      userId: OWNER,
    } as never);
    for (const p of PROVIDER_FORBIDDEN) expect(r.matrix[PROVIDER]![p], p).toBe(false);
    expect(r.serviceProviderIds).toContain(PROVIDER);
  });
  it("permissão nova do catálogo também NÃO chega ao prestador", () => {
    for (const p of ["recurso_novo_view", "recurso_novo_edit", "financial_edit"])
      expect(
        resolveMemberPermission(p, {
          isAccountOwner: false,
          memberRole: "agent",
          isServiceProvider: true,
          explicitGrant: true,
        }),
        p,
      ).toBe(false);
  });
  it("ao entrar na conta, o prestador NÃO recebe linhas de permissão", async () => {
    db.tables.account_member_permissions = [];
    const res = await seedAllPermissionsForMember(fakeClient(), OWNER, PROVIDER);
    expect(res).toEqual({ seeded: false, reason: "service_provider" });
    expect(db.tables.account_member_permissions).toHaveLength(0);
  });
});

describe("Fase 53 · convite: co-titular e operador já nascem com todas as permissões gravadas", () => {
  it("operador e co-titular recebem as 14 linhas concedidas", async () => {
    db.tables.account_member_permissions = [];
    for (const uid of [AGENT, COOWNER]) {
      expect(await seedAllPermissionsForMember(fakeClient(), OWNER, uid)).toEqual({
        seeded: true,
        count: MEMBER_PERMISSIONS.length,
      });
      const rows = db.tables.account_member_permissions!.filter((r) => r.member_user_id === uid);
      expect(rows.map((r) => r.permission).sort()).toEqual([...MEMBER_PERMISSIONS].sort());
      expect(rows.every((r) => r.granted === true)).toBe(true);
    }
  });
  it("nunca sobrescreve uma revogação já gravada", async () => {
    await seedAllPermissionsForMember(fakeClient(), OWNER, AGENT_REVOKED);
    const row = db.tables.account_member_permissions!.find(
      (r) => r.member_user_id === AGENT_REVOKED && r.permission === "financial_view",
    );
    expect(row?.granted).toBe(false);
  });
  it("leitor, inativo e o próprio titular não recebem linhas", async () => {
    db.tables.account_member_permissions = [];
    expect(await seedAllPermissionsForMember(fakeClient(), OWNER, VIEWER)).toEqual({
      seeded: false,
      reason: "role_not_seeded",
    });
    expect(await seedAllPermissionsForMember(fakeClient(), OWNER, INACTIVE)).toEqual({
      seeded: false,
      reason: "not_active_member",
    });
    expect(await seedAllPermissionsForMember(fakeClient(), OWNER, OWNER)).toEqual({
      seeded: false,
      reason: "not_active_member",
    });
    expect(db.tables.account_member_permissions).toHaveLength(0);
  });
});

describe("Fase 53 · regra TypeScript = função SQL (todas as combinações)", () => {
  it("resolver e transcrição da função SQL decidem igual", () => {
    const perms = [...MEMBER_PERMISSIONS, "recurso_novo_view", "recurso_novo_edit"];
    for (const role of [null, "owner", "agent", "viewer", "unknown"])
      for (const provider of [false, true])
        for (const grant of [undefined, true, false])
          for (const p of perms)
            expect(
              resolveMemberPermission(p, {
                isAccountOwner: false,
                memberRole: role,
                isServiceProvider: provider,
                explicitGrant: grant,
              }),
              `${role} ${provider} ${grant} ${p}`,
            ).toBe(sqlEquivalent(p, role, provider, grant));
  });
});

/** Mesma decisão da função SQL para um membro avulso (sem banco). */
function sqlEquivalent(
  permission: string,
  role: string | null,
  provider: boolean,
  grant: boolean | undefined,
): boolean {
  db.tables = {
    account_members: role
      ? [{ owner_id: OWNER, member_user_id: AGENT, role, status: "active" }]
      : [],
    service_providers: provider ? [{ member_user_id: AGENT }] : [],
    account_member_permissions:
      grant === undefined
        ? []
        : [{ owner_id: OWNER, member_user_id: AGENT, permission, granted: grant }],
  };
  return sqlHasMemberPermission(AGENT, OWNER, permission);
}

describe("Fase 53 · 4. chave de API mestra reconhece escopos novos", () => {
  it("chave com todos os escopos da lista congelada vale para TODO escopo do catálogo atual", () => {
    expect(scopes.effectiveScopes([...scopes.FULL_ACCESS_BASELINE_SCOPES])).toEqual([
      ...scopes.API_SCOPES,
    ]);
  });
  it("escopo novo adicionado ao catálogo é reconhecido sem regerar a chave", () => {
    const catalog = [...scopes.API_SCOPES, "novo:read", "novo:write"];
    const eff = scopes.effectiveScopesFor([...scopes.FULL_ACCESS_BASELINE_SCOPES], catalog);
    expect(eff).toContain("novo:read");
    expect(eff).toContain("novo:write");
  });
  it("chave parcial (falta um escopo) NÃO ganha escopo novo nem o que não foi marcado", () => {
    const partial = scopes.FULL_ACCESS_BASELINE_SCOPES.filter((s) => s !== "finance:write");
    const eff = scopes.effectiveScopesFor(partial, [...scopes.API_SCOPES, "novo:read"]);
    expect(eff).not.toContain("novo:read");
    expect(eff).not.toContain("finance:write");
    expect(scopes.effectiveScopes(["properties:read", "lixo:read"])).toEqual(["properties:read"]);
  });
  it("a lista congelada tem os 39 escopos de 18/12/2026, todos existentes no catálogo", () => {
    expect(scopes.FULL_ACCESS_BASELINE_SCOPES).toHaveLength(39);
    for (const s of scopes.FULL_ACCESS_BASELINE_SCOPES) expect(scopes.isApiScope(s), s).toBe(true);
  });

  async function authWith(stored: string[], scope: (typeof scopes.API_SCOPES)[number]) {
    const key = generateApiKey();
    const keyRow = {
      id: "k1",
      owner_id: OWNER,
      scopes: stored,
      property_ids: null,
      expires_at: null,
      revoked_at: null,
      last_used_at: new Date().toISOString(),
      key_hash: await hashApiKey(key),
    };
    const apiDb = {
      from: () => {
        const b: Record<string, unknown> = {
          select: () => b,
          eq: () => b,
          update: () => b,
          maybeSingle: () => Promise.resolve({ data: keyRow, error: null }),
        };
        return b;
      },
    };
    const req = new Request("https://x.test/api/public/v1/anything", {
      headers: {
        authorization: `Bearer ${key}`,
        "x-forwarded-for": `10.0.0.${Math.floor(Math.random() * 250)}`,
      },
    });
    return authenticateApiRequest(req, scope, apiDb as never);
  }

  it("autenticação: chave mestra passa em todo escopo; chave parcial recebe 403 no que falta", async () => {
    for (const s of scopes.API_SCOPES) {
      const r = await authWith([...scopes.FULL_ACCESS_BASELINE_SCOPES], s);
      expect(r.ok, s).toBe(true);
      if (r.ok) expect(r.caller.scopes).toEqual([...scopes.API_SCOPES]);
    }
    const partial = await authWith(
      scopes.FULL_ACCESS_BASELINE_SCOPES.filter((s) => s !== "team:write"),
      "team:write",
    );
    expect(partial.ok).toBe(false);
    if (!partial.ok) expect(partial.response.status).toBe(403);
  });
});
