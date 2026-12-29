import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * CONTAS BANCÁRIAS PJ × PF (regra do titular, 29/12/2026).
 * PJ: da empresa; só titular, sócio ou administrador conecta; a janela do Malvo só lista bancos de empresa.
 * PF: de cada usuário; a própria pessoa conecta e só ela vê; a janela do Malvo só lista bancos de pessoa física.
 */
type Row = Record<string, unknown>;
const OWNER = "11111111-1111-4111-8111-111111111111";
const MEMBER = "22222222-2222-4222-8222-222222222222";

const h = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  managed: vi.fn(async (_s: unknown, userId: string, requested?: string | null) => requested ?? userId),
  http: [] as Array<{ method: string; path: string; body: unknown }>,
  remote: {} as Record<string, unknown>,
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => { const c: Record<string, unknown> = {}; c["middleware"] = () => c; c["inputValidator"] = () => c; c["handler"] = () => c; return c; },
  createServerOnlyFn: (fn: unknown) => fn,
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/account-management.server", () => ({ resolveManagedAccountOwnerId: h.managed }));
vi.mock("@/lib/cron-auth.server", () => ({ safeEqual: (a: string, b: string) => a === b }));

/** Banco de mentira que APLICA os filtros: um filtro esquecido na rotina aparece como dado a mais no teste. */
function query(table: string) {
  const tests: Array<(r: Row) => boolean> = [];
  let op: "select" | "update" | "upsert" = "select";
  let patch: Row = {};
  let single = false;
  const run = () => {
    const all = (h.tables[table] ??= []);
    if (op === "upsert") {
      for (const r of [patch].flat() as Row[]) {
        const key = table === "malvo_items" ? "malvo_item_id" : table === "malvo_accounts" ? "malvo_account_id" : table === "malvo_transactions" ? "malvo_transaction_id" : "malvo_id";
        const i = all.findIndex((x) => x[key] === r[key]);
        if (i >= 0) all[i] = { ...all[i], ...r };
        else all.push({ ...r });
      }
      return { data: null, error: null, count: null };
    }
    const hit = all.filter((r) => tests.every((t) => t(r)));
    if (op === "update") { for (const r of hit) Object.assign(r, patch); return { data: null, error: null, count: null }; }
    return { data: single ? (hit[0] ?? null) : hit, error: null, count: hit.length };
  };
  const q: Record<string, unknown> = {
    select: () => q,
    order: () => q,
    eq: (c: string, v: unknown) => (tests.push((r) => r[c] === v), q),
    is: (c: string, v: unknown) => (tests.push((r) => (r[c] ?? null) === v), q),
    in: (c: string, v: unknown[]) => (tests.push((r) => v.includes(r[c])), q),
    or: (expr: string) => {
      if (expr !== "institution_type.is.null,institution_type.neq.PERSONAL_BANK") throw new Error(`filtro não previsto: ${expr}`);
      tests.push((r) => (r["institution_type"] ?? null) !== "PERSONAL_BANK");
      return q;
    },
    update: (p: Row) => ((op = "update"), (patch = p), q),
    upsert: (p: Row) => ((op = "upsert"), (patch = p), q),
    maybeSingle: () => ((single = true), q),
    then: (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve().then(run).then(ok, ko),
  };
  return q;
}
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: (t: string) => query(t) } }));

import { acceptsConnector, connectorTypesFor, malvoClientUserId, parseMalvoClientUserId, scopeOfInstitution } from "../bank-scope";
import { parseDisconnectBank, parseListBankConnections, parseSyncBankConnection, runDisconnectBank, runListBankConnections, runSyncBankConnection } from "../malvo.functions";
import { createConnectToken, syncMalvoItem } from "../malvo.server";

const ctx = (userId: string) => ({ supabase: {} as never, userId });
const item = (id: string, owner: string, type: string | null): Row => ({ malvo_item_id: id, account_owner_id: owner, institution_type: type, connector_name: id, deleted_at: null });
const account = (id: string, itemId: string, owner: string): Row => ({ malvo_account_id: id, malvo_item_id: itemId, account_owner_id: owner, balance: 10 });

beforeEach(() => {
  h.tables = {
    malvo_items: [item("pj-nubank", OWNER, "BUSINESS_BANK"), item("asaas", OWNER, "BUSINESS_BANK"), item("pf-titular", OWNER, "PERSONAL_BANK"), item("pf-membro", MEMBER, "PERSONAL_BANK"), item("antigo", OWNER, null)],
    malvo_accounts: [account("a-pj", "pj-nubank", OWNER), account("a-pf-titular", "pf-titular", OWNER), account("a-pf-membro", "pf-membro", MEMBER)],
    malvo_transactions: [
      { id: 1, malvo_item_id: "pj-nubank", account_owner_id: OWNER, deleted_at: null },
      { id: 2, malvo_item_id: "pf-titular", account_owner_id: OWNER, deleted_at: null },
      { id: 3, malvo_item_id: "pf-titular", account_owner_id: OWNER, deleted_at: null },
    ],
  };
  h.managed.mockClear();
  h.http = [];
  h.remote = {};
  process.env["MALVO_CLIENT_ID"] = "id";
  process.env["MALVO_CLIENT_SECRET"] = "secret";
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    const path = String(url).replace("https://api.malvo.io", "");
    const method = init.method ?? "GET";
    const body = init.body ? JSON.parse(String(init.body)) : null;
    if (path === "/auth") return Response.json({ apiKey: "k" });
    h.http.push({ method, path, body });
    if (path === "/connect_token") return Response.json({ accessToken: "tok" });
    if (method === "DELETE") return new Response(null, { status: 204 });
    const m = /^\/items\/([^/?]+)$/.exec(path);
    if (m) return h.remote[m[1]!] ? Response.json(h.remote[m[1]!]) : new Response("", { status: 404 });
    return Response.json({ results: [], totalPages: 1 });
  });
});

describe("regra pura: o que é PJ e o que é PF", () => {
  it("só instituição de pessoa física é PF; o resto (inclusive conexão antiga sem tipo) é da empresa", () => {
    expect(scopeOfInstitution("PERSONAL_BANK")).toBe("pf");
    expect(scopeOfInstitution("BUSINESS_BANK")).toBe("pj");
    expect(scopeOfInstitution(null)).toBe("pj");
  });
  it("a janela do Malvo recebe só o tipo do alcance", () => {
    expect(connectorTypesFor("pj")).toEqual(["BUSINESS_BANK"]);
    expect(connectorTypesFor("pf")).toEqual(["PERSONAL_BANK"]);
  });
  it("PJ recusa pessoa física e investimento; PF só aceita pessoa física", () => {
    expect(acceptsConnector("pj", "BUSINESS_BANK")).toBe(true);
    expect(acceptsConnector("pj", "PERSONAL_BANK")).toBe(false);
    expect(acceptsConnector("pj", "INVESTMENT")).toBe(false);
    expect(acceptsConnector("pf", "PERSONAL_BANK")).toBe(true);
    expect(acceptsConnector("pf", "BUSINESS_BANK")).toBe(false);
    expect(acceptsConnector("pf", null)).toBe(false);
  });
  it("o dono gravado no Malvo carrega o alcance e é lido de volta; formato estranho não tem dono", () => {
    expect(malvoClientUserId("pj", OWNER)).toBe(OWNER);
    expect(parseMalvoClientUserId(malvoClientUserId("pf", MEMBER))).toEqual({ scope: "pf", userId: MEMBER });
    expect(parseMalvoClientUserId(OWNER)).toEqual({ scope: "pj", userId: OWNER });
    expect(parseMalvoClientUserId("pf:qualquer")).toBeNull();
    expect(parseMalvoClientUserId(null)).toBeNull();
  });
});

describe("quem vê o quê", () => {
  it("PJ: titular vê só as contas da empresa, nunca as próprias contas pessoais", async () => {
    const out = await runListBankConnections({ scope: "pj" }, ctx(OWNER));
    expect(out.items.map((i) => i.malvo_item_id).sort()).toEqual(["antigo", "asaas", "pj-nubank"]);
    expect(out.accounts.map((a) => a.malvo_account_id)).toEqual(["a-pj"]);
    expect(out.transactions).toBe(1);
  });
  it("PJ: o sócio que abre a conta do titular não recebe as contas pessoais do titular", async () => {
    const out = await runListBankConnections({ scope: "pj", ownerId: OWNER }, ctx(MEMBER));
    expect(h.managed).toHaveBeenCalledWith(expect.anything(), MEMBER, OWNER);
    expect(JSON.stringify(out)).not.toContain("pf-titular");
  });
  it("PJ: quem não é titular, sócio nem administrador é recusado (a mesma trava de antes)", async () => {
    h.managed.mockRejectedValueOnce(new Error("Apenas o titular, um sócio ou o administrador da conta pode alterar esta integração."));
    await expect(runListBankConnections({ scope: "pj", ownerId: OWNER }, ctx(MEMBER))).rejects.toThrow("Apenas o titular");
  });
  it("PF: qualquer usuário vê só as PRÓPRIAS contas, sem passar pela trava da empresa", async () => {
    const out = await runListBankConnections({ scope: "pf" }, ctx(MEMBER));
    expect(out.items.map((i) => i.malvo_item_id)).toEqual(["pf-membro"]);
    expect(out.accounts.map((a) => a.malvo_account_id)).toEqual(["a-pf-membro"]);
    expect(h.managed).not.toHaveBeenCalled();
  });
  it("PF: pedir a conta de outra pessoa não funciona; vale sempre quem está logado", async () => {
    const out = await runListBankConnections({ scope: "pf", ownerId: OWNER }, ctx(MEMBER));
    expect(out.items.map((i) => i.malvo_item_id)).toEqual(["pf-membro"]);
    const own = await runListBankConnections({ scope: "pf" }, ctx(OWNER));
    expect(own.items.map((i) => i.malvo_item_id)).toEqual(["pf-titular"]);
    expect(own.transactions).toBe(2);
  });
  it("sem alcance informado vale PJ, e os validadores da API não deixam passar o alcance", async () => {
    const out = await runListBankConnections({}, ctx(OWNER));
    expect(JSON.stringify(out)).not.toContain("pf-titular");
    expect(parseListBankConnections({ scope: "pf" })).not.toHaveProperty("scope");
    expect(parseSyncBankConnection({ itemId: "x", scope: "pf" })).not.toHaveProperty("scope");
    expect(parseDisconnectBank({ itemId: "x", scope: "pf" })).not.toHaveProperty("scope");
  });
});

describe("uma janela nunca mexe na conexão da outra", () => {
  it("conta pessoal não é desconectada nem atualizada pela janela da empresa", async () => {
    await expect(runDisconnectBank({ itemId: "pf-titular", scope: "pj" }, ctx(OWNER))).rejects.toThrow("Conexão bancária não encontrada.");
    await expect(runSyncBankConnection({ itemId: "pf-titular", scope: "pj" }, ctx(OWNER))).rejects.toThrow("Conexão bancária não encontrada.");
    expect(h.http.filter((c) => c.method === "DELETE")).toHaveLength(0);
  });
  it("conta da empresa não é desconectada pela janela pessoal, nem a conta pessoal de outra pessoa", async () => {
    await expect(runDisconnectBank({ itemId: "pj-nubank", scope: "pf" }, ctx(OWNER))).rejects.toThrow("Conexão bancária não encontrada.");
    await expect(runDisconnectBank({ itemId: "pf-membro", scope: "pf" }, ctx(OWNER))).rejects.toThrow("Conexão bancária não encontrada.");
  });
  it("a própria pessoa desconecta a sua conta pessoal", async () => {
    await runDisconnectBank({ itemId: "pf-membro", scope: "pf" }, ctx(MEMBER));
    expect(h.http).toContainEqual({ method: "DELETE", path: "/items/pf-membro", body: null });
    expect(h.tables["malvo_items"]!.find((i) => i["malvo_item_id"] === "pf-membro")!["deleted_at"]).toBeTruthy();
  });
});

describe("conexão nova no Malvo", () => {
  it("o token nasce com o alcance: dono e tipo de instituição", async () => {
    await createConnectToken(MEMBER, undefined, "pf");
    await createConnectToken(OWNER);
    const [pf, pj] = h.http.filter((c) => c.path === "/connect_token").map((c) => c.body as Row);
    expect(pf).toMatchObject({ clientUserId: `pf:${MEMBER}`, connectorTypes: ["PERSONAL_BANK"] });
    expect(pj).toMatchObject({ clientUserId: OWNER, connectorTypes: ["BUSINESS_BANK"] });
  });
  it("banco de empresa conectado pela janela pessoal é recusado: nada é guardado e a autorização é encerrada", async () => {
    h.remote["novo"] = { id: "novo", clientUserId: `pf:${MEMBER}`, connector: { id: 1, name: "Banco Empresas", type: "BUSINESS_BANK" } };
    expect(await syncMalvoItem("novo")).toEqual({ refused: true });
    expect(h.tables["malvo_items"]!.some((i) => i["malvo_item_id"] === "novo")).toBe(false);
    expect(h.http).toContainEqual({ method: "DELETE", path: "/items/novo", body: null });
  });
  it("banco de pessoa física conectado pela janela da empresa também é recusado", async () => {
    h.remote["novo"] = { id: "novo", clientUserId: OWNER, connector: { id: 2, name: "Banco PF", type: "PERSONAL_BANK" } };
    expect(await syncMalvoItem("novo")).toEqual({ refused: true });
    expect(h.tables["malvo_items"]!.some((i) => i["malvo_item_id"] === "novo")).toBe(false);
  });
  it("conta pessoal aceita fica guardada sob a própria pessoa, como PF", async () => {
    h.remote["novo"] = { id: "novo", clientUserId: `pf:${MEMBER}`, connector: { id: 2, name: "Banco PF", type: "PERSONAL_BANK" } };
    await runSyncBankConnection({ itemId: "novo", scope: "pf" }, ctx(MEMBER));
    const saved = h.tables["malvo_items"]!.find((i) => i["malvo_item_id"] === "novo")!;
    expect(saved).toMatchObject({ account_owner_id: MEMBER, institution_type: "PERSONAL_BANK" });
    expect(h.http.filter((c) => c.method === "DELETE")).toHaveLength(0);
  });
  it("ninguém traz para si a conexão pessoal de outra pessoa", async () => {
    h.remote["novo"] = { id: "novo", clientUserId: `pf:${MEMBER}`, connector: { id: 2, name: "Banco PF", type: "PERSONAL_BANK" } };
    await expect(runSyncBankConnection({ itemId: "novo", scope: "pf" }, ctx(OWNER))).rejects.toThrow("Conexão bancária não encontrada.");
    await expect(runSyncBankConnection({ itemId: "novo", scope: "pj" }, ctx(OWNER))).rejects.toThrow("Conexão bancária não encontrada.");
  });
});
