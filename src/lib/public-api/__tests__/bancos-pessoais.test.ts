/**
 * CONTAS BANCÁRIAS PF NA API (29/12/2026). Regra do titular: "a API precisa liberar todo e qualquer dado que AQUELE
 * USUÁRIO possa ter acesso". A chave vale pela pessoa que a criou: a conta pessoal é dela, nunca do titular da conta.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const OWNER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const MEMBER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";

vi.mock("@/lib/audit-log.server", () => ({ writeAuditLog: vi.fn(async () => true) }));
vi.mock("@/lib/account-scope.server", () => ({ resolveAuthorizedAccountOwnerId: async () => OWNER }));
vi.mock("@/lib/account-management.server", () => ({ isAccountPartner: async () => false, COMPANY_MANAGER_ONLY_MESSAGE: "Apenas o titular, um sócio ou o administrador da conta pode alterar esta integração." }));
const screen = vi.hoisted(() => ({ run: vi.fn(async (_data: unknown, _ctx: { supabase: unknown; userId: string }) => ({ ok: true }) as unknown) }));
vi.mock("@/lib/malvo.functions", async () => {
  const { z } = await import("zod");
  const scope = z.enum(["pj", "pf"]).optional();
  const item = (i: unknown) => z.object({ itemId: z.string(), ownerId: z.string().uuid().nullish(), scope }).parse(i);
  return {
    parseListBankConnections: (i: unknown) => z.object({ ownerId: z.string().uuid().nullish(), scope }).parse(i ?? {}),
    runListBankConnections: screen.run,
    parseSyncBankConnection: item,
    runSyncBankConnection: screen.run,
    parseDisconnectBank: item,
    runDisconnectBank: screen.run,
  };
});

import { __resetPublicRateForTests } from "@/lib/public-rate-limit.server";
import { actionsFor } from "../actions";
import { runAction } from "../actions.server";
import { apiPersonId, authenticateApiRequest, type ApiCaller, type ApiDb, type CeilingLoader } from "../auth.server";
import { ApiRuleError, ApiScopeError } from "../handler.server";
import { generateApiKey, hashApiKey } from "../key-format";
import { resourcesFor } from "../registry";
import { API_SCOPES, type ApiScope } from "../scopes";

const emptyDb: ApiDb = {
  from: () => {
    const q: Record<string, unknown> = { select: () => q, in: () => q, eq: () => q, then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok) };
    return q;
  },
};
const caller = (over: Partial<ApiCaller> = {}): ApiCaller => ({ keyId: "k1", ownerId: OWNER, scopes: [...API_SCOPES] as ApiScope[], propertyIds: null, ...over });
const call = (name: string, body: Record<string, unknown>, over: Partial<ApiCaller> = {}) => runAction({ db: emptyDb, caller: caller(over), propertyIds: [], name, body });
const ranAs = () => (screen.run.mock.calls.at(-1) as [Record<string, unknown>, { userId: string }]);

beforeEach(() => {
  screen.run.mockClear();
  __resetPublicRateForTests();
});

describe("ações de bancos pela API: a conta pessoal é de quem criou a chave", () => {
  it("a pessoa da chave é quem a criou; sem autor, é o titular", () => {
    expect(apiPersonId({ ownerId: OWNER, memberUserId: MEMBER })).toBe(MEMBER);
    expect(apiPersonId({ ownerId: OWNER })).toBe(OWNER);
  });

  it("sem scope (ou pj) a rotina roda como o titular da conta, como antes", async () => {
    await call("listBankConnections", {}, { memberUserId: MEMBER });
    expect(ranAs()[1].userId).toBe(OWNER);
    expect(ranAs()[0]).not.toHaveProperty("scope");
    await call("syncBankConnection", { itemId: "x", scope: "pj" });
    expect(ranAs()[1].userId).toBe(OWNER);
  });

  it("scope pf: chave do titular roda como o titular; chave de membro roda como o MEMBRO, nunca como o titular", async () => {
    await call("listBankConnections", { scope: "pf" });
    expect(ranAs()[1].userId).toBe(OWNER);
    for (const [name, body] of [["listBankConnections", {}], ["syncBankConnection", { itemId: "x" }], ["disconnectBank", { itemId: "x" }]] as const) {
      await call(name, { ...body, scope: "pf" }, { memberUserId: MEMBER });
      expect(ranAs()[1].userId).toBe(MEMBER);
      expect(ranAs()[0]).toMatchObject({ scope: "pf" });
    }
  });

  it("travas da empresa não valem para a conta pessoal: membro que não é sócio e chave restrita a imóveis", async () => {
    await expect(call("disconnectBank", { itemId: "x" }, { memberUserId: MEMBER })).rejects.toBeInstanceOf(ApiRuleError);
    await expect(call("syncBankConnection", { itemId: "x" }, { propertyIds: [] })).rejects.toBeInstanceOf(ApiRuleError);
    expect(screen.run).not.toHaveBeenCalled();
    await call("disconnectBank", { itemId: "x", scope: "pf" }, { memberUserId: MEMBER, propertyIds: [] });
    expect(ranAs()[1].userId).toBe(MEMBER);
  });

  it("membro só com o alcance individual: pf roda, a empresa é recusada e o catálogo diz isso", async () => {
    const own = { memberUserId: MEMBER, scopes: [] as ApiScope[], personalScopes: ["banks:read", "banks:write"] as ApiScope[] };
    await expect(call("listBankConnections", {}, own)).rejects.toBeInstanceOf(ApiScopeError);
    await expect(call("syncBankConnection", { itemId: "x", scope: "pj" }, own)).rejects.toBeInstanceOf(ApiScopeError);
    await expect(call("syncBtgBankData", { scope: "pf" }, own)).rejects.toBeInstanceOf(ApiScopeError);
    expect(screen.run).not.toHaveBeenCalled();
    await call("listBankConnections", { scope: "pf" }, own);
    expect(ranAs()[1].userId).toBe(MEMBER);
    await expect(call("listBankConnections", { scope: "pf" }, { ...own, personalScopes: [] })).rejects.toBeInstanceOf(ApiScopeError);

    const catalog = actionsFor(own.scopes, own.personalScopes);
    expect(catalog.filter((a) => a.allowed).map((a) => a.action).sort()).toEqual(["disconnectBank", "listBankConnections", "syncBankConnection"]);
    expect(catalog.filter((a) => a.allowed).every((a) => (a as { personal_only?: boolean }).personal_only === true)).toBe(true);
    const routes = resourcesFor(own.scopes, own.personalScopes).filter((r) => r.allowed && r.permission !== null);
    expect(routes.map((r) => r.path)).toEqual(["/banks", "/banks/transactions"]);
  });
});

describe("entrada das rotas: o alcance individual só abre as rotas que entregam o que é da pessoa", () => {
  async function dbWith(key: string, scopes: string[]): Promise<ApiDb> {
    const row = { id: "key-1", owner_id: OWNER, key_hash: await hashApiKey(key), scopes, property_ids: null, expires_at: null, revoked_at: null, last_used_at: null, created_by: MEMBER };
    return {
      from: () => {
        const q: Record<string, unknown> = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: row, error: null }), update: () => ({ eq: async () => ({ error: null }) }) };
        return q;
      },
    };
  }
  const req = (key: string) => new Request("https://x/api/public/v1/banks", { headers: { authorization: `Bearer ${key}` } });
  const ceiling = (scopes: ApiScope[]): CeilingLoader => async () => ({ scopes, propertyIds: null });

  it("membro que abre Integrações mas não vê os bancos da empresa: /banks abre só com o alcance individual", async () => {
    const key = generateApiKey();
    const db = await dbWith(key, ["banks:read", "banks:write", "integrations:read", "finance:read"]);
    const load = ceiling(["integrations:read"]);
    const open = await authenticateApiRequest(req(key), "banks:read", db, Date.now(), load, { personal: true });
    expect(open.ok).toBe(true);
    if (open.ok) {
      expect(open.caller.scopes).toEqual(["integrations:read"]);
      expect(open.caller.personalScopes?.slice().sort()).toEqual(["banks:read", "banks:write"]);
      expect(open.caller.memberUserId).toBe(MEMBER);
    }
    // Rota da empresa com o mesmo escopo (BTG, por exemplo) NÃO abre com o alcance individual.
    const company = await authenticateApiRequest(req(key), "banks:read", db, Date.now(), load);
    expect(company.ok).toBe(false);
    if (!company.ok) expect(company.response.status).toBe(403);
  });

  it("sem a permissão marcada na chave, ou sem abrir Integrações, não há alcance individual", async () => {
    const key = generateApiKey();
    const semMarcar = await authenticateApiRequest(req(key), "banks:read", await dbWith(key, ["integrations:read"]), Date.now(), ceiling(["integrations:read"]), { personal: true });
    expect(semMarcar.ok).toBe(false);
    const semTela = await authenticateApiRequest(req(key), "banks:read", await dbWith(key, ["banks:read"]), Date.now(), ceiling(["properties:read"]), { personal: true });
    expect(semTela.ok).toBe(false);
  });

  it("membro que já vê os bancos da empresa não ganha alcance individual à parte", async () => {
    const key = generateApiKey();
    const res = await authenticateApiRequest(req(key), "banks:read", await dbWith(key, ["banks:read"]), Date.now(), ceiling(["banks:read", "integrations:read"]), { personal: true });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.caller.personalScopes).toBeUndefined();
  });
});
