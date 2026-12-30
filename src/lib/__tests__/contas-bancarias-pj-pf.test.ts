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
  accounts: [] as Record<string, unknown>[],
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
    gte: (c: string, v: string) => (tests.push((r) => String(r[c]) >= v), q),
    lte: (c: string, v: string) => (tests.push((r) => String(r[c]) <= v), q),
    limit: () => q,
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
import { createConnectToken, finishPendingConnections, syncMalvoItem } from "../malvo.server";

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
  h.accounts = [];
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
    if (path.startsWith("/accounts?")) return Response.json({ results: h.accounts, totalPages: 1 });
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
  it("sem alcance informado vale PJ; a API só passa \"pf\" nas ações pessoais, em nome de quem criou a chave", async () => {
    const out = await runListBankConnections({}, ctx(OWNER));
    expect(JSON.stringify(out)).not.toContain("pf-titular");
    expect(parseListBankConnections({})).not.toHaveProperty("scope");
    expect(parseListBankConnections({ scope: "pf" })).toMatchObject({ scope: "pf" });
    expect(parseSyncBankConnection({ itemId: "x", scope: "pf" })).toMatchObject({ scope: "pf" });
    expect(parseDisconnectBank({ itemId: "x", scope: "pf" })).toMatchObject({ scope: "pf" });
    expect(() => parseDisconnectBank({ itemId: "x", scope: "todos" })).toThrow();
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

/**
 * O Malvo NÃO devolve o dono da conexão (nem na conexão, nem no aviso; conferido em 29/12/2026). Quando o banco
 * devolve a pessoa por outra página, a janela também não avisa a tela. A conexão tem de terminar sozinha no
 * servidor, pelo pedido guardado quando a pessoa abriu a janela.
 */
describe("a conexão termina sozinha no servidor, sem depender da janela", () => {
  const OTHER = "33333333-3333-4333-8333-333333333333";
  const novo = (type: string, extra: Row = {}): Row => ({ id: "novo", clientUserId: null, createdAt: new Date().toISOString(), connector: { id: 9, name: "Banco", type }, ...extra });
  const saved = () => h.tables["malvo_items"]!.find((i) => i["malvo_item_id"] === "novo");

  it("abrir a janela guarda o pedido de conexão e manda o dono também dentro de `options`", async () => {
    await createConnectToken(MEMBER, undefined, "pf");
    expect(h.tables["malvo_raw_records"]).toMatchObject([{ entity_type: "connect_intent", account_owner_id: MEMBER, payload: { scope: "pf", userId: MEMBER } }]);
    const body = h.http.find((c) => c.path === "/connect_token")!.body as Row;
    expect(body["options"]).toMatchObject({ clientUserId: `pf:${MEMBER}`, connectorTypes: ["PERSONAL_BANK"] });
  });
  it("o token registra para onde o banco devolve a pessoa; sem endereço do app, nada é registrado", async () => {
    await createConnectToken(MEMBER, undefined, "pf", "https://conciergeia.app");
    await createConnectToken(OWNER, "pj-nubank", "pj", "https://conciergeia.app");
    await createConnectToken(MEMBER, undefined, "pf", null);
    const [pf, pj, none] = h.http.filter((c) => c.path === "/connect_token").map((c) => (c.body as Row)["options"] as Row);
    expect(pf!["oauthRedirectUri"]).toBe("https://conciergeia.app/banco/retorno?alcance=pf");
    expect(pj!["oauthRedirectUri"]).toBe("https://conciergeia.app/banco/retorno?alcance=pj");
    expect(none).not.toHaveProperty("oauthRedirectUri");
  });
  it("atualizar uma conexão que já existe não cria pedido novo", async () => {
    await createConnectToken(OWNER, "pj-nubank", "pj");
    expect(h.tables["malvo_raw_records"] ?? []).toHaveLength(0);
  });
  it("só com o aviso do Malvo (sem dono informado) a conta pessoal é guardada sob quem abriu a janela", async () => {
    await createConnectToken(MEMBER, undefined, "pf");
    h.remote["novo"] = novo("PERSONAL_BANK");
    await syncMalvoItem("novo", null);
    expect(saved()).toMatchObject({ account_owner_id: MEMBER, institution_type: "PERSONAL_BANK" });
  });
  it("o mesmo vale para o banco da empresa: fica sob o titular", async () => {
    await createConnectToken(OWNER, undefined, "pj");
    h.remote["novo"] = novo("BUSINESS_BANK");
    await syncMalvoItem("novo", "");
    expect(saved()).toMatchObject({ account_owner_id: OWNER, institution_type: "BUSINESS_BANK" });
  });
  it("sem pedido de conexão ninguém vira dono: a conexão não é guardada", async () => {
    h.remote["novo"] = novo("PERSONAL_BANK");
    await expect(syncMalvoItem("novo", null)).rejects.toThrow("Conexão sem empresa vinculada.");
    expect(saved()).toBeUndefined();
  });
  it("pedido vencido (janela aberta há mais tempo do que o token vale) não conta", async () => {
    await createConnectToken(MEMBER, undefined, "pf");
    h.remote["novo"] = novo("PERSONAL_BANK", { createdAt: new Date(Date.now() + 40 * 60_000).toISOString() });
    await expect(syncMalvoItem("novo", null)).rejects.toThrow("Conexão sem empresa vinculada.");
  });
  it("um pedido só e instituição de outro tipo: recusada, encerrada no Malvo e a recusa fica marcada para a tela", async () => {
    await createConnectToken(MEMBER, undefined, "pf");
    h.remote["novo"] = novo("BUSINESS_BANK");
    expect(await syncMalvoItem("novo", null)).toEqual({ refused: true });
    expect(saved()).toBeUndefined();
    expect(h.http).toContainEqual({ method: "DELETE", path: "/items/novo", body: null });
    expect(await finishPendingConnections({ scope: "pf", userId: MEMBER }, new Date(Date.now() - 60_000).toISOString())).toEqual({ refused: true });
    expect(await finishPendingConnections({ scope: "pj", userId: MEMBER }, new Date(Date.now() - 60_000).toISOString())).toEqual({ refused: false });
  });
  it("duas janelas abertas ao mesmo tempo (empresa e pessoal): cada conexão vai para o pedido do seu tipo", async () => {
    await createConnectToken(OWNER, undefined, "pj");
    await createConnectToken(MEMBER, undefined, "pf");
    h.remote["novo"] = novo("PERSONAL_BANK");
    await syncMalvoItem("novo", null);
    expect(saved()).toMatchObject({ account_owner_id: MEMBER });
  });
  it("duas pessoas conectando conta pessoal ao mesmo tempo: o CPF do titular da conta decide", async () => {
    await createConnectToken(MEMBER, undefined, "pf");
    await createConnectToken(OTHER, undefined, "pf");
    h.tables["profiles"] = [{ id: MEMBER, cpf: "11122233344" }, { id: OTHER, cpf: "555.666.777-88" }];
    h.accounts = [{ id: "acc-novo", itemId: "novo", taxNumber: "555.666.777-88" }];
    h.remote["novo"] = novo("PERSONAL_BANK");
    await syncMalvoItem("novo", null);
    expect(saved()).toMatchObject({ account_owner_id: OTHER });
  });
  it("empate sem CPF que decida: ninguém recebe a conta de outra pessoa", async () => {
    await createConnectToken(MEMBER, undefined, "pf");
    await createConnectToken(OTHER, undefined, "pf");
    h.tables["profiles"] = [{ id: MEMBER, cpf: null }, { id: OTHER, cpf: null }];
    h.accounts = [{ id: "acc-novo", itemId: "novo", taxNumber: "555.666.777-88" }];
    h.remote["novo"] = novo("PERSONAL_BANK");
    await expect(syncMalvoItem("novo", null)).rejects.toThrow("Conexão sem empresa vinculada.");
    expect(saved()).toBeUndefined();
  });
  it("retorno da janela: quem abriu traz a sua conexão; quem não abriu janela nenhuma não traz", async () => {
    await createConnectToken(MEMBER, undefined, "pf");
    h.remote["novo"] = novo("PERSONAL_BANK");
    await expect(runSyncBankConnection({ itemId: "novo", scope: "pf" }, ctx(OWNER))).rejects.toThrow("Conexão bancária não encontrada.");
    await runSyncBankConnection({ itemId: "novo", scope: "pf" }, ctx(MEMBER));
    expect(saved()).toMatchObject({ account_owner_id: MEMBER });
  });
  it("aviso que ficou na fila: a tela que espera conclui só a conexão de quem a pediu", async () => {
    await createConnectToken(MEMBER, undefined, "pf");
    h.remote["novo"] = novo("PERSONAL_BANK");
    h.tables["malvo_webhook_events"] = [{ malvo_item_id: "novo", status: "pending", created_at: new Date().toISOString() }];
    const since = new Date(Date.now() - 60_000).toISOString();
    await finishPendingConnections({ scope: "pf", userId: OWNER }, since);
    expect(saved()).toBeUndefined();
    await finishPendingConnections({ scope: "pf", userId: MEMBER }, since);
    expect(saved()).toMatchObject({ account_owner_id: MEMBER });
  });
});
