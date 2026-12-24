/**
 * FASE 60: conector BTG Pactual Empresas. Banco em memória e `fetch` simulado com os formatos da documentação oficial: prova as
 * nossas regras (não repetir, não vazar entre contas, não perder dado, dinheiro só com certeza), não a API real do banco.
 */
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const h = vi.hoisted(() => ({
  tables: {} as Record<string, Array<Record<string, unknown>>>,
  unique: {
    btg_charges: [["id"], ["account_owner_id", "btg_charge_id"]],
    btg_transfers: [["id"], ["account_owner_id", "btg_transfer_id"]],
    integration_raw_records: [["account_owner_id", "provider", "entity_type", "remote_id"]],
  } as Record<string, string[][]>,
  audit: [] as Array<Record<string, unknown>>,
  security: [] as string[],
  enforce: vi.fn(async (_u: string, _a: string, _r: unknown) => undefined),
  calls: [] as Array<{ method: string; url: string; body: unknown; headers: Record<string, string> }>,
  reply: (() => null) as (m: string, u: string, b: Record<string, unknown>) => { status: number; body: unknown } | "timeout" | null,
}));

vi.mock("@tanstack/react-start", () => {
  const chain = { middleware: () => chain, inputValidator: () => chain, handler: (fn: unknown) => fn };
  return { createServerFn: () => chain, createServerOnlyFn: <T,>(fn: T) => fn, createMiddleware: () => ({ server: () => ({}) }) };
});
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/permissions/permission.enforce.server", () => ({ enforce: h.enforce }));
vi.mock("@/lib/audit-log.server", () => ({ writeAuditLog: async (_t: string, row: Record<string, unknown>) => void h.audit.push(row) }));
vi.mock("@/lib/audit/platform.server", () => ({ auditSecurity: async (e: string) => void h.security.push(e), auditIntegration: async (e: string) => void h.audit.push({ action: e }) }));

vi.mock("@/integrations/supabase/client.server", () => {
  const value = (row: Record<string, unknown>, col: string): unknown => {
    const parts = col.split(/->>?/);
    return parts.reduce<unknown>((v, k) => (v && typeof v === "object" ? (v as Record<string, unknown>)[k] : undefined), row);
  };
  const from = (table: string) => {
    const rows = (h.tables[table] ??= []);
    const filters: Array<(r: Record<string, unknown>) => boolean> = [];
    let op: "select" | "insert" | "update" | "delete" | "upsert" = "select";
    let input: Array<Record<string, unknown>> = [];
    let conflict: string[] = ["id"];
    let max = Infinity;
    const run = (): { data: Array<Record<string, unknown>> | null; error: { code: string } | null; count: number } => {
      const hit = () => rows.filter((r) => filters.every((f) => f(r)));
      if (op === "insert" || op === "upsert") {
        const saved: Array<Record<string, unknown>> = [];
        for (const item of input) {
          const same = (cols: string[]) => rows.find((r) => cols.every((c) => item[c] !== undefined && r[c] === item[c]));
          if (op === "upsert") {
            const prior = same(conflict);
            if (prior) { Object.assign(prior, structuredClone(item)); saved.push(prior); continue; }
          } else if ((h.unique[table] ?? [["id"]]).some((u) => same(u))) return { data: null, error: { code: "23505" }, count: 0 };
          const row = { id: crypto.randomUUID(), created_at: new Date().toISOString(), ...structuredClone(item) };
          rows.push(row);
          saved.push(row);
        }
        return { data: saved, error: null, count: saved.length };
      }
      const found = hit();
      if (op === "update") for (const r of found) Object.assign(r, structuredClone(input[0]));
      if (op === "delete") for (const r of found) rows.splice(rows.indexOf(r), 1);
      const out = found.slice(0, max).map((r) => structuredClone(r));
      return { data: out, error: null, count: found.length };
    };
    const q: Record<string, unknown> = {
      select: () => q,
      insert: (v: never) => { op = "insert"; input = ([] as never[]).concat(v); return q; },
      upsert: (v: never, o?: { onConflict?: string }) => { op = "upsert"; input = ([] as never[]).concat(v); conflict = (o?.onConflict ?? "id").split(",").map((s) => s.trim()); return q; },
      update: (v: Record<string, unknown>) => { op = "update"; input = [v]; return q; },
      delete: () => { op = "delete"; return q; },
      eq: (c: string, v: unknown) => { filters.push((r) => value(r, c) === v); return q; },
      neq: (c: string, v: unknown) => { filters.push((r) => value(r, c) !== v); return q; },
      in: (c: string, v: unknown[]) => { filters.push((r) => v.includes(value(r, c))); return q; },
      is: (c: string, v: unknown) => { filters.push((r) => (value(r, c) ?? null) === v); return q; },
      lt: (c: string, v: string) => { filters.push((r) => String(value(r, c)) < v); return q; },
      gte: (c: string, v: string) => { filters.push((r) => String(value(r, c)) >= v); return q; },
      lte: (c: string, v: string) => { filters.push((r) => String(value(r, c)) <= v); return q; },
      order: () => q,
      limit: (n: number) => { max = n; return q; },
      range: () => q,
      maybeSingle: async () => { const r = run(); return { ...r, data: r.data?.[0] ?? null }; },
      then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve().then(run).then(ok, no),
    };
    return q;
  };
  return { supabaseAdmin: { from } };
});

const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
const btg = await import("@/lib/btg.functions");
const server = await import("@/lib/btg.server");
const { decryptToken, encryptToken } = await import("@/lib/whatsapp.server");
const { INTEGRATIONS } = await import("@/lib/integrations/registry.server");
const { receiveAccountWebhook } = await import("@/lib/integrations/webhook-router.server");

const OWNER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const PARTY = "33333333-3333-4333-8333-333333333333";
const REQ = "44444444-4444-4444-8444-444444444444";
const REFUND = "55555555-5555-4555-8555-555555555555";
const REFUND2 = "66666666-6666-4666-8666-666666666666";
const PROPERTY = "77777777-7777-4777-8777-777777777777";
const PROPRIETOR = "88888888-8888-4888-8888-888888888888";
const CNPJ = "11222333000181";
const ACCOUNT = `${CNPJ}-208-50-8774087`;
const E2E = "E1234567820261223120000000000001";
const ctx = { userId: OWNER, supabase: supabaseAdmin } as never;
const otherCtx = { userId: OTHER, supabase: supabaseAdmin } as never;
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const t = (name: string): Row[] => (h.tables[name] ??= []) as Row[];
const calls = (method: string, part: string) => h.calls.filter((c) => c.method === method && c.url.includes(part));
const jwt = (claims: Row) => `h.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.s`;
const TXID = REQ.replace(/-/g, "");

const connect = (over: Row = {}, environment = "production", owner = OWNER) => {
  t("host_integration_credentials").push({
    owner_id: owner, provider: "btg", environment, status: "active", webhook_secret: "codigo-do-aviso", last_verified_at: new Date().toISOString(),
    api_token_encrypted: encryptToken(JSON.stringify({ accessToken: "acesso-1", refreshToken: "renova-1", expiresAt: Date.now() + 3_600_000, accountId: ACCOUNT, cnpj: environment === "sandbox" ? "30306294000145" : CNPJ, branch: "50", number: "8774087", ...over })),
  });
};
const movement = (over: Row = {}) => ({ id: "mov_1", type: "credit", category: { name: "PIX", description: "Pix" }, description: "Pix recebido", dateHour: `${day(0)}T10:00:00-03:00`, amount: 150.5, txId: TXID, endToEndId: E2E, ...over });
let statement: Row[] = [];
let live: Row = {};

beforeEach(() => {
  vi.stubEnv("BTG_CLIENT_ID", "app-1");
  vi.stubEnv("BTG_CLIENT_SECRET", "segredo-do-app");
  vi.stubEnv("WHATSAPP_ENCRYPTION_KEY", "chave-de-teste");
  h.audit.length = h.security.length = h.calls.length = 0;
  h.enforce.mockReset();
  h.enforce.mockResolvedValue(undefined);
  h.reply = () => null;
  statement = [];
  live = {};
  h.tables = {
    service_providers: [{ id: PARTY, account_owner_id: OWNER, name: "Maria Limpezas", doc: "52998224725" }],
    properties: [{ id: PROPERTY, owner_id: OWNER, owner_contact_id: PROPRIETOR }],
  };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: { method: string; body?: string; headers: Record<string, string> }) => {
    const token = url.includes("/oauth2/");
    const body = (!init.body ? {} : token ? Object.fromEntries(new URLSearchParams(init.body)) : JSON.parse(init.body)) as Row;
    h.calls.push({ method: init.method, url, body, headers: init.headers });
    if (token) await new Promise((r) => setTimeout(r, 10));
    const r = h.reply(init.method, url, body) ?? bank(init.method, url, body);
    if (r === "timeout") throw new Error("aborted");
    return new Response(r.status === 204 ? null : JSON.stringify(r.body), { status: r.status });
  }));
});
afterEach(() => vi.unstubAllEnvs());

/** O banco simulado, com os formatos da documentação. */
function bank(m: string, u: string, b: Row): { status: number; body: unknown } {
  const ok = (body: unknown) => ({ status: 200, body });
  if (u.includes("/oauth2/token")) return ok({ access_token: jwt({ "empresas.btgpactual.com/accounts": CNPJ }), refresh_token: "renova-2", expires_in: 86_400, scope: "x" });
  if (u.endsWith("/webhooks")) return ok(m === "GET" ? { data: [] } : { webhookId: "wh_1", secret: b["secret"], key: "k" });
  if (u.endsWith("/banking/accounts")) return ok({ data: [{ accountId: ACCOUNT, taxId: CNPJ, bankCode: "208", branchCode: "50", number: "8774087", campoNovo: 1 }] });
  if (u.includes("/balances")) return ok({ available: { amount: 1000.1 }, blocked: { amount: 50.2 } });
  if (u.includes("/statements")) return ok({ _links: {}, data: { dailyMovements: [{ date: day(0), movements: statement }] } });
  if (m === "POST" && u.endsWith("/banking/collections")) return (live = { collectionId: "col_1", status: "CREATED", ...b, campoNovo: { x: 1 }, detail: { ...b["detail"], barCode: "20891", digitableLine: "20890001", emv: "PIX-COPIA" } }), ok(live);
  if (u.includes("/banking/collections/")) {
    if (m === "DELETE") return (live = { ...live, status: "CANCELED" }), { status: 204, body: null };
    if (m === "PUT") live = { ...live, ...b };
    return ok(live);
  }
  if (u.includes("/banking/collections?")) return ok({ data: live["collectionId"] ? [live] : [] });
  if (m === "POST" && u.endsWith("/banking/payments")) return ok({ items: [{ paymentId: "pay_1", status: "CREATED", ...b["items"][0] }] });
  if (u.includes("/banking/payments/barcodes")) return ok({ data: [{ amount: 200, interest: 5, fine: 0, discount: 0, dueDate: day(2), payee: { socialName: "Companhia de Luz", taxId: CNPJ } }] });
  if (u.includes("/banking/payments?")) return ok({ data: [] });
  return { status: 404, body: {} };
}

const payer = { name: "João Hóspede", taxId: "529.982.247-25", postalCode: "85851-000", street: "Av. Brasil", number: "10", neighborhood: "Centro", city: "Foz do Iguaçu", state: "pr", phone: "(45) 99999-0000" };
const charge = (over: Row = {}) => btg.parseCreateBtgCharge({ requestId: REQ, value: 150.5, dueDate: day(5), finePercent: 2, interestPercentMonthly: 1, payer, ...over });
const event = (body: unknown, secret = "codigo-do-aviso", owner = OWNER) =>
  receiveAccountWebhook("btg", new Request(`https://x.app/api/public/webhooks/btg?o=${owner}`, { method: "POST", headers: { authorization: `Bearer ${secret}` }, body: JSON.stringify(body) }));
const credit = (over: Row = {}) => ({ webhookId: "wh_1", event: "transactions.credit", data: { accountId: ACCOUNT, creditDebitIndicator: "CREDIT", amount: 150.5, date: new Date().toISOString(), relatedParty: { name: "João Hóspede", taxId: "52998224725", bankCode: "260" }, payload: { txId: TXID, endToEndId: E2E }, ...over } });
const paidCharge = async () => {
  await btg.runCreateBtgCharge(charge(), ctx);
  statement = [movement()];
  expect((await event(credit())).status).toBe(200);
};

describe("autorização", () => {
  const stateOf = (url: string) => new URL(url).searchParams.get("state")!;
  it("monta o endereço oficial e assina conta, ambiente e validade", () => {
    const url = new URL(server.buildBtgAuthUrl(OWNER, "production", "n1"));
    expect(url.origin + url.pathname).toBe("https://id.btgpactual.com/oauth2/authorize");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ response_type: "code", client_id: "app-1" });
    expect(url.searchParams.get("redirect_uri")).toMatch(/\/api\/public\/webhooks\/btg\/callback$/);
    expect(url.searchParams.get("scope")).toContain("brn:btg:empresas:banking:payments");
    expect(server.verifyBtgState(url.searchParams.get("state"))).toEqual({ ownerId: OWNER, environment: "production", nonce: "n1" });
    expect(new URL(server.buildBtgAuthUrl(OWNER, "sandbox")).host).toBe("id.sandbox.btgpactual.com");
  });
  it("estado adulterado, vencido ou de outra conta não vale", () => {
    const state = stateOf(server.buildBtgAuthUrl(OWNER, "production", "n1"));
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(state.split(".")[0]!, "base64url").toString()), o: OTHER })).toString("base64url");
    for (const bad of [null, "", "a.b", `${state}x`, `${forged}.${state.split(".")[1]}`, `${state}.z`]) expect(server.verifyBtgState(bad)).toBeNull();
    vi.useFakeTimers({ now: Date.now() + 11 * 60_000 });
    expect(server.verifyBtgState(state)).toBeNull();
    vi.useRealTimers();
  });
  const back = (state: string, cookie: string, code: string | null = "c1") =>
    server.finishBtgAuthorization(new Request(`https://x.app/api/public/webhooks/btg/callback?state=${encodeURIComponent(state)}${code ? `&code=${code}` : ""}`, { headers: { cookie } }));
  it("conecta: troca o código, guarda cifrado, traz contas e extrato, cadastra os avisos", async () => {
    statement = [movement()];
    const res = await back(stateOf(server.buildBtgAuthUrl(OWNER, "production", "n1")), `${server.BTG_STATE_COOKIE}=n1`);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toMatch(/\/admin\/integracoes\?btg=connected$/);
    const cred = t("host_integration_credentials")[0]!;
    expect(cred.api_token_encrypted).not.toContain("renova-2");
    expect(JSON.parse(decryptToken(cred.api_token_encrypted))).toMatchObject({ refreshToken: "renova-2", cnpj: CNPJ, accountId: ACCOUNT, webhookId: "wh_1" });
    expect(t("btg_accounts")).toHaveLength(1);
    expect(t("malvo_transactions")).toHaveLength(1);
    expect(calls("POST", "/oauth2/token")[0]!.headers["Authorization"]).toBe(`Basic ${Buffer.from("app-1:segredo-do-app").toString("base64")}`);
    expect(JSON.stringify(t("integration_raw_records"))).not.toMatch(/renova-2|codigo|segredo-do-app/);
  });
  it("link começado em outro navegador é recusado, sem trocar o código e com rastro", async () => {
    const state = stateOf(server.buildBtgAuthUrl(OWNER, "production", "n1"));
    for (const cookie of ["", `${server.BTG_STATE_COOKIE}=outro`]) expect((await back(state, cookie)).headers.get("location")).toContain("btg=error");
    expect((await back(state, `${server.BTG_STATE_COOKIE}=n1`, null)).headers.get("location")).toContain("btg=denied");
    expect(h.calls).toHaveLength(0);
    expect(t("host_integration_credentials")).toHaveLength(0);
    expect(h.security).toEqual(["webhook_signature_invalid", "webhook_signature_invalid"]);
  });
  it("renova o token 5 minutos antes de vencer, uma vez só mesmo com pedidos ao mesmo tempo", async () => {
    expect(server.btgTokenExpiring(Date.now() + 299_000)).toBe(true);
    expect(server.btgTokenExpiring(Date.now() + 301_000)).toBe(false);
    connect({ expiresAt: Date.now() + 200_000 });
    const [a, b] = await Promise.all([server.requireBtg(OWNER), new Promise((r) => setTimeout(r)).then(() => server.requireBtg(OWNER))]);
    expect(calls("POST", "/oauth2/token")).toHaveLength(1);
    expect(a.tokens.refreshToken).toBe("renova-2");
    expect(b.tokens.accessToken).toBe(a.tokens.accessToken);
    expect(JSON.parse(decryptToken(t("host_integration_credentials")[0]!.api_token_encrypted)).cnpj).toBe(CNPJ);
  });
  it("renovação recusada marca a conexão como vencida e pede para reconectar; banco fora do ar não", async () => {
    connect({ expiresAt: 0 });
    h.reply = (_m, u) => (u.includes("/oauth2/") ? { status: 503, body: {} } : null);
    await expect(server.requireBtg(OWNER)).rejects.toThrow();
    expect(t("host_integration_credentials")[0]!.status).toBe("active");
    h.reply = (_m, u) => (u.includes("/oauth2/") ? { status: 400, body: { error: "invalid_grant" } } : null);
    await expect(server.requireBtg(OWNER)).rejects.toThrow("Conecte de novo");
    expect(t("host_integration_credentials")[0]!.status).toBe("expired");
  });
  it("conta parada tem só a autorização renovada, sem ler dado nenhum", async () => {
    connect();
    expect(await server.renewIdleBtgTokens()).toEqual({ renewed: 0 });
    t("host_integration_credentials")[0]!.last_verified_at = new Date(Date.now() - 3 * 86_400_000).toISOString();
    expect(await server.renewIdleBtgTokens()).toEqual({ renewed: 1 });
    expect(h.calls.every((c) => c.url.includes("/oauth2/token"))).toBe(true);
  });
});

describe("contas e extrato", () => {
  it("grava saldo disponível, bloqueado e total; ler de novo não duplica lançamento", async () => {
    connect();
    statement = [movement(), movement({ id: "mov_2", type: "debit", amount: 3.5, description: "Tarifa", txId: null }), movement({ id: null, type: "debit", amount: 1, txId: null })];
    await btg.runSyncBtgBankData({}, ctx);
    const r = await btg.runSyncBtgBankData({}, ctx);
    expect(r).toMatchObject({ ok: true, transactions: 3, balance: 1050.3 });
    expect(t("btg_accounts")).toHaveLength(1);
    expect(t("btg_accounts")[0]).toMatchObject({ balance_available: 1000.1, balance_blocked: 50.2, balance_total: 1050.3, account_number: "877408", account_digit: "7" });
    expect(t("btg_transactions")).toHaveLength(3);
    expect(t("btg_transactions").map((x) => x.amount)).toEqual([150.5, -3.5, -1]);
    expect(t("btg_transactions").every((x) => x.fitid && x.raw_payload)).toBe(true);
    expect(t("malvo_transactions")).toHaveLength(3);
    expect(JSON.stringify(t("malvo_accounts")[0]!.malvo_account_id)).not.toContain("8774087");
    expect(t("integration_raw_records").find((x) => x.entity_type === "account")!.payload.campoNovo).toBe(1);
  });
  it("conta que já chega pelo Open Finance não entra duas vezes no painel, nem se isso acontecer depois", async () => {
    connect();
    statement = [movement()];
    await btg.runSyncBtgBankData({}, ctx);
    expect(t("malvo_accounts")).toHaveLength(1);
    t("malvo_items").push({ malvo_item_id: "of-1", account_owner_id: OWNER, connector_name: "BTG Empresas", deleted_at: null });
    t("malvo_accounts").push({ malvo_account_id: "of-a", malvo_item_id: "of-1", account_owner_id: OWNER, number: "0050/00877408-7", bank_data: null });
    await btg.runSyncBtgBankData({}, ctx);
    expect(t("malvo_accounts").map((a) => a.malvo_account_id)).toEqual(["of-a"]);
    expect(t("malvo_items").find((i) => i.malvo_item_id === `btg:${OWNER}`)!.deleted_at).toBeTruthy();
    expect(t("btg_transactions")).toHaveLength(1);
  });
  it("ambiente de testes nunca entra no painel financeiro", async () => {
    connect({}, "sandbox");
    statement = [movement()];
    await btg.runSyncBtgBankData({}, ctx);
    expect(h.calls[0]!.url).toContain("https://api.sandbox.empresas.btgpactual.com/");
    expect(h.calls[0]!.headers["x-response"]).toBe("success");
    expect(t("btg_transactions")[0]!.btg_transaction_id).toBe("teste_mov_1");
    expect(t("malvo_transactions")).toHaveLength(0);
  });
  it("sem permissão ou sem conexão, nada é chamado", async () => {
    await expect(btg.runSyncBtgBankData({}, ctx)).rejects.toThrow("Conecte o BTG Pactual");
    connect();
    h.enforce.mockRejectedValueOnce(new Error("Sem permissão."));
    await expect(btg.runSyncBtgBankData({}, ctx)).rejects.toThrow("Sem permissão.");
    await expect(btg.runSyncBtgBankData({}, otherCtx)).rejects.toThrow("Conecte o BTG Pactual");
    expect(h.calls).toHaveLength(0);
  });
});

describe("cobranças", () => {
  beforeEach(() => connect());
  it("emite o BolePix com multa, juros e endereço, e guarda tudo o que o banco devolveu", async () => {
    const r = await btg.runCreateBtgCharge(charge({ propertyId: PROPERTY }), ctx);
    expect(r).toMatchObject({ replayed: false, charge: { id: REQ, status: "PENDING", billingType: "BOLEPIX", digitableLine: "20890001", barcode: "20891", pixCopyPaste: "PIX-COPIA" } });
    expect(calls("POST", "/collections")[0]!.body).toMatchObject({
      type: "BANKSLIP_QRCODE", amount: 150.5, dueDate: day(5), overDueDate: day(35), account: { branch: "50", number: "8774087" },
      fine: { type: "PERCENTAGE", value: 2, startDate: day(6) }, interest: { type: "PERCENTAGE_PER_MONTH", value: 1 },
      payer: { personType: "F", taxId: "52998224725", phoneNumber: "+55(45)99999-0000", address: { zipCode: "85851000", state: "PR" } }, detail: { txId: TXID, correlationId: REQ },
    });
    expect(t("btg_charges")[0]!.raw_payload).toMatchObject({ campoNovo: { x: 1 }, conciergeia: { environment: "production" } });
    expect(t("integration_raw_records").some((x) => x.entity_type === "_schema")).toBe(true);
    expect(h.audit.map((a) => a["action"])).toContain("btg.charge_created");
  });
  it("o mesmo pedido não cobra duas vezes; sem resposta fica em conferência e Conferir acha a verdadeira", async () => {
    h.reply = (m, u) => (m === "POST" && u.endsWith("/collections") ? "timeout" : null);
    await expect(btg.runCreateBtgCharge(charge(), ctx)).rejects.toThrow("Em conferência");
    expect(t("btg_charges")[0]!.status).toBe("UNKNOWN");
    expect((await btg.runCreateBtgCharge(charge(), ctx)).replayed).toBe(true);
    expect(calls("POST", "/collections")).toHaveLength(1);
    expect(await btg.runCheckBtgMovement({ kind: "charge", id: REQ }, ctx)).toEqual({ found: false, status: "UNKNOWN" });
    live = { collectionId: "col_9", status: "CREATED", amount: 150.5, dueDate: day(5), detail: { correlationId: REQ } };
    expect(await btg.runCheckBtgMovement({ kind: "charge", id: REQ }, ctx)).toEqual({ found: true, status: "PENDING" });
    expect(t("btg_charges")).toHaveLength(1);
  });
  it("entrada inválida, imóvel de outra conta e recusa do banco não criam cobrança", async () => {
    for (const bad of [{ value: 0 }, { finePercent: 11 }, { daysAfterDue: 1.5 }, { dueDate: "2020-01-01" }, { payer: { ...payer, street: "" } }, { payer: { ...payer, taxId: "1" } }, { discountValue: 200, discountDate: day(1) }]) expect(() => charge(bad), JSON.stringify(bad)).toThrow();
    await expect(btg.runCreateBtgCharge(charge({ propertyId: PARTY }), ctx)).rejects.toThrow("Imóvel não encontrado.");
    expect(calls("POST", "/collections")).toHaveLength(0);
    h.reply = (m, u) => (m === "POST" && u.endsWith("/collections") ? { status: 422, body: { errors: [{ message: "xyz" }] } } : null);
    expect(await btg.runCreateBtgCharge(charge(), ctx).catch((e: Error) => e.message)).not.toMatch(/xyz|422/);
    expect(t("btg_charges")[0]!.status).toBe("FAILED");
  });
  it("prorroga guardando o vencimento anterior e mantém multa e juros", async () => {
    await btg.runCreateBtgCharge(charge(), ctx);
    const r = await btg.runExtendBtgChargeDueDate({ chargeId: REQ, newDueDate: day(12) }, ctx);
    expect(r.charge).toMatchObject({ dueDate: day(12), previousDueDate: day(5) });
    expect(t("btg_charges")[0]!.due_date_extended_at).toBeTruthy();
    expect(calls("PUT", "/collections/col_1")[0]!.body).toMatchObject({ dueDate: day(12), overDueDate: day(42), fine: { value: 2, startDate: day(13) }, interest: { value: 1 } });
    expect((await btg.runExtendBtgChargeDueDate({ chargeId: REQ, newDueDate: day(12) }, ctx)).replayed).toBe(true);
    await expect(btg.runExtendBtgChargeDueDate({ chargeId: REQ, newDueDate: day(8) }, ctx)).rejects.toThrow("Escolha uma data depois");
    await expect(btg.runExtendBtgChargeDueDate({ chargeId: REQ, newDueDate: day(20) }, otherCtx)).rejects.toThrow("Cobrança não encontrada.");
  });
  it("cancela a que está em aberto e recusa a que acabou de ser paga", async () => {
    await btg.runCreateBtgCharge(charge(), ctx);
    live = { ...live, status: "PAID" };
    await expect(btg.runCancelBtgCharge({ chargeId: REQ }, ctx)).rejects.toThrow("já foi paga");
    expect(calls("DELETE", "/collections")).toHaveLength(0);
    h.tables["btg_charges"] = [];
    await btg.runCreateBtgCharge(charge(), ctx);
    expect((await btg.runCancelBtgCharge({ chargeId: REQ, reason: "Engano" }, ctx)).charge.status).toBe("CANCELED");
    expect(t("btg_charges")[0]).toMatchObject({ canceled_reason: "Engano" });
    expect((await btg.runCancelBtgCharge({ chargeId: REQ }, ctx)).replayed).toBe(true);
  });
});

describe("avisos do banco", () => {
  beforeEach(() => connect());
  it("código errado ou conta sem conexão: recusa igual, sem gravar", async () => {
    expect((await event(credit(), "errado")).status).toBe(401);
    expect((await event(credit(), "codigo-do-aviso", OTHER)).status).toBe(401);
    expect(t("integration_raw_records")).toHaveLength(0);
    expect(h.security).toHaveLength(2);
  });
  it("Pix recebido: paga a cobrança, guarda o comprovante e o aviso inteiro, e dá baixa no livro-caixa", async () => {
    t("owner_ledger_entries").push({ id: REFUND2, account_owner_id: OWNER, property_id: PROPERTY, direction: "receivable", amount: 150.5, paid_at: null }, { id: REFUND, account_owner_id: OWNER, property_id: PROPERTY, direction: "receivable", amount: 99, paid_at: null });
    await btg.runCreateBtgCharge(charge({ propertyId: PROPERTY }), ctx);
    statement = [movement()];
    const sent = credit();
    await event(sent);
    await event(sent);
    expect(t("btg_charges")[0]).toMatchObject({ status: "PAID", paid_amount: 150.5, end_to_end_id: E2E });
    expect(t("btg_charges")[0]!.raw_payload.detail.barCode).toBe("20891");
    expect(t("owner_ledger_entries").map((e) => !!e.paid_at)).toEqual([true, false]);
    expect(t("owner_ledger_entries")).toHaveLength(2);
    expect(t("btg_transactions")[0]).toMatchObject({ counterpart_name: "João Hóspede" });
    expect(t("integration_raw_records").filter((x) => x.entity_type === "webhook_event")).toHaveLength(1);
    expect(t("host_integration_credentials")[0]!.webhook_last_event_at).toBeTruthy();
  });
  it("aviso antes de o extrato atualizar também paga; situação nunca volta atrás", async () => {
    await btg.runCreateBtgCharge(charge(), ctx);
    await event(credit());
    expect(t("btg_charges")[0]).toMatchObject({ status: "PAID", paid_amount: 150.5 });
    await event({ event: "bank-slips.updated", data: { collectionId: "col_1", campoNovo: 1 } });
    expect(t("btg_charges")[0]!.status).toBe("PAID");
  });
  it("tarifa informada pelo banco entra no líquido; sem tarifa, o líquido fica em branco", async () => {
    await btg.runCreateBtgCharge(charge(), ctx);
    live = { ...live, status: "PAID" };
    await event({ event: "bank-slips.paid", data: { collectionId: "col_1", paidAmount: 150.5, feeAmount: 1.99 } });
    expect(t("btg_charges")[0]).toMatchObject({ status: "PAID", paid_amount: 150.5, fee_amount: 1.99, net_amount: 148.51 });
    h.tables["btg_charges"] = [];
    await paidCharge();
    expect(t("btg_charges")[0]!.net_amount).toBeNull();
  });
  it("falha no meio responde 500 para o banco reenviar", async () => {
    h.reply = (_m, u) => (u.includes("/banking/") ? { status: 503, body: {} } : null);
    expect((await event(credit())).status).toBe(500);
  });
});

describe("livro-caixa da cobrança paga", () => {
  beforeEach(() => connect());
  const entry = (id: string, over: Row = {}) => t("owner_ledger_entries").push({ id, account_owner_id: OWNER, stakeholder_id: PROPRIETOR, property_id: PROPERTY, direction: "receivable", amount: 150.5, due_date: day(5), paid_at: null, ...over });
  const pay = async (over: Row = {}) => {
    await btg.runCreateBtgCharge(charge({ propertyId: PROPERTY, description: "Dano na cortina", ...over }), ctx);
    statement = [movement()];
    expect((await event(credit())).status).toBe(200);
  };
  const actions = () => h.audit.map((a) => a["action"]).filter((a) => String(a).startsWith("btg.ledger"));
  it("há lançamento em aberto igual: dá baixa com a data e o comprovante do banco, sem criar outro", async () => {
    entry(REFUND, { due_date: day(40) });
    entry(REFUND2);
    entry(PARTY, { direction: "payable" });
    await pay();
    const paid = t("owner_ledger_entries").filter((e) => e.paid_at);
    expect(paid.map((e) => e.id)).toEqual([REFUND2]);
    expect(paid[0]!.paid_at).toBe(t("btg_charges")[0]!.paid_at);
    expect(t("owner_ledger_entries")).toHaveLength(3);
    expect(t("btg_charges")[0]!.raw_payload.conciergeia).toMatchObject({ ledger_entry_id: REFUND2, ledger_transaction_id: E2E, ledger_done: true });
    expect(h.audit.find((a) => a["action"] === "btg.ledger_settled")).toMatchObject({ record_id: REFUND2, metadata: { transaction_id: E2E } });
  });
  it("não há lançamento: cria um só, já pago, no proprietário do imóvel, mesmo com aviso repetido", async () => {
    entry(REFUND, { amount: 99 });
    entry(REFUND2, { paid_at: "2026-12-01T00:00:00Z" });
    await pay();
    await event(credit());
    await btg.runSyncBtgBankData({}, ctx);
    const made = t("owner_ledger_entries").filter((e) => e.id === REQ);
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({ account_owner_id: OWNER, stakeholder_id: PROPRIETOR, property_id: PROPERTY, direction: "receivable", description: "Dano na cortina", amount: 150.5, due_date: day(5), paid_at: t("btg_charges")[0]!.paid_at });
    expect(t("owner_ledger_entries")).toHaveLength(3);
    expect(actions()).toEqual(["btg.ledger_created"]);
  });
  it("lançamento apagado depois pela pessoa não volta sozinho", async () => {
    await pay();
    t("owner_ledger_entries").length = 0;
    await event(credit());
    await btg.runSyncBtgBankData({}, ctx);
    expect(t("owner_ledger_entries")).toHaveLength(0);
  });
  it("cobrança sem imóvel ou no ambiente de testes: livro-caixa intacto", async () => {
    entry(REFUND);
    await pay({ propertyId: undefined });
    expect(t("btg_charges")[0]!.status).toBe("PAID");
    expect(t("btg_transactions")).toHaveLength(1);
    expect(t("owner_ledger_entries")).toMatchObject([{ id: REFUND, paid_at: null }]);
    h.tables["btg_charges"] = [];
    h.tables["host_integration_credentials"] = [];
    connect({}, "sandbox");
    await btg.runCreateBtgCharge(charge({ propertyId: PROPERTY }), ctx);
    await btg.runSyncBtgBankData({}, ctx);
    expect(t("btg_charges")[0]!.status).toBe("PAID");
    expect(t("owner_ledger_entries")).toMatchObject([{ id: REFUND, paid_at: null }]);
  });
  it("queda no meio: a próxima sincronização termina, sem duplicar", async () => {
    entry(REFUND2);
    await pay();
    const row = t("btg_charges")[0]!;
    row.raw_payload.conciergeia.ledger_done = false; // a baixa saiu, a marca não
    await btg.runSyncBtgBankData({}, ctx);
    expect(t("owner_ledger_entries")).toHaveLength(1);
    expect(t("btg_charges")[0]!.raw_payload.conciergeia.ledger_done).toBe(true);
  });
  it("duas cobranças iguais e um lançamento: uma dá baixa, a outra cria o seu", async () => {
    entry(REFUND2);
    await pay();
    // A outra cobrança tinha escolhido o mesmo lançamento antes de ele ser baixado.
    const first = t("btg_charges")[0]!;
    t("btg_charges").push({ ...structuredClone(first), id: REFUND, btg_charge_id: "col_2", txid: REFUND.replace(/-/g, ""), status: "PENDING", paid_at: null, end_to_end_id: null, paid_amount: null, raw_payload: { ...first.raw_payload, conciergeia: { environment: "production", ledger_entry_id: REFUND2 } } });
    await server.applyBtgCharge(OWNER, "production", { collectionId: "col_2", status: "PAID" }, { amount: 150.5 });
    expect(t("owner_ledger_entries").map((e) => [e.id, !!e.paid_at])).toEqual([[REFUND2, true], [REFUND, true]]);
  });
  const giveBack = async (status = "CONFIRMED") => event({ event: `payments.${status.toLowerCase()}`, data: { paymentId: "pay_1", type: "PIX_REVERSAL", amount: 150.5, status, tags: { externalId: REFUND } } });
  it("devolvida por inteiro: o lançamento criado sai, o que já existia volta a ficar em aberto; devolução desfeita refaz", async () => {
    await pay();
    await btg.runRefundBtgPix(btg.parseRefundBtgPix({ requestId: REFUND, chargeId: REQ }), ctx);
    expect(t("owner_ledger_entries")).toHaveLength(1);
    await giveBack();
    expect(t("btg_charges")[0]!.status).toBe("REFUNDED");
    expect(t("owner_ledger_entries")).toHaveLength(0);
    await giveBack("REVERTED");
    expect(t("btg_charges")[0]!.status).toBe("PAID");
    expect(t("owner_ledger_entries")).toMatchObject([{ id: REQ, stakeholder_id: PROPRIETOR }]);
    expect(actions()).toEqual(["btg.ledger_created", "btg.ledger_removed", "btg.ledger_created"]);
  });
  it("devolvida por inteiro com lançamento que já existia: ele volta a ficar em aberto", async () => {
    entry(REFUND2);
    await pay();
    await btg.runRefundBtgPix(btg.parseRefundBtgPix({ requestId: REFUND, chargeId: REQ }), ctx);
    await giveBack();
    expect(t("owner_ledger_entries")).toMatchObject([{ id: REFUND2, paid_at: null }]);
  });
});

describe("devolução de Pix", () => {
  beforeEach(async () => {
    connect();
    await paidCharge();
  });
  const refund = (over: Row = {}) => btg.parseRefundBtgPix({ requestId: REFUND, chargeId: REQ, ...over });
  const confirm = (id: string, paymentId = "pay_1") => event({ event: "payments.confirmed", data: { paymentId, type: "PIX_REVERSAL", amount: 50, status: "CONFIRMED", tags: { externalId: id }, detail: { endToEndId: `D-${id}` } } });
  it("em parte: só marca a cobrança depois que o banco confirma, e nunca passa do recebido", async () => {
    await btg.runRefundBtgPix(refund({ amount: 50, reason: "Acordo" }), ctx);
    expect(calls("POST", "/payments")[0]).toMatchObject({ headers: { "x-idempotency-key": REFUND }, body: { items: [{ type: "PIX_REVERSAL", amount: 50, detail: { originalEndToEndId: E2E } }] } });
    expect(t("btg_charges")[0]!.status).toBe("PAID");
    await expect(btg.runRefundBtgPix(refund({ requestId: REFUND2, amount: 101 }), ctx)).rejects.toThrow("Dá para devolver até");
    await confirm(REFUND);
    await confirm(REFUND);
    expect(t("btg_charges")[0]).toMatchObject({ status: "PARTIALLY_REFUNDED", refunded_amount: 50, refund_end_to_end_id: `D-${REFUND}`, refund_reason: "Acordo" });
  });
  it("sem valor devolve o que resta, e o mesmo pedido não sai duas vezes", async () => {
    await btg.runRefundBtgPix(refund(), ctx);
    expect((await btg.runRefundBtgPix(refund(), ctx)).replayed).toBe(true);
    expect(calls("POST", "/payments")).toHaveLength(1);
    await confirm(REFUND);
    expect(t("btg_charges")[0]).toMatchObject({ status: "REFUNDED", refunded_amount: 150.5 });
    await expect(btg.runRefundBtgPix(refund({ requestId: REFUND2 }), ctx)).rejects.toThrow("já foi devolvida");
  });
  it("sem resposta reserva o valor; fora do prazo, sem comprovante ou de outra conta não sai", async () => {
    h.reply = (m, u) => (m === "POST" && u.endsWith("/payments") ? "timeout" : null);
    await expect(btg.runRefundBtgPix(refund(), ctx)).rejects.toThrow("Em conferência");
    await expect(btg.runRefundBtgPix(refund({ requestId: REFUND2 }), ctx)).rejects.toThrow("está sendo devolvido");
    h.tables["btg_transfers"] = [];
    await expect(btg.runRefundBtgPix(refund(), otherCtx)).rejects.toThrow("Cobrança não encontrada.");
    const row = t("btg_charges")[0]!;
    row.paid_at = new Date(Date.now() - 91 * 86_400_000).toISOString();
    await expect(btg.runRefundBtgPix(refund(), ctx)).rejects.toThrow("90 dias");
    row.end_to_end_id = null;
    await expect(btg.runRefundBtgPix(refund(), ctx)).rejects.toThrow("comprovante de Pix");
    expect(calls("POST", "/payments")).toHaveLength(1);
  });
});

describe("pagamentos", () => {
  beforeEach(() => connect());
  const pix = (over: Row = {}) => btg.parseCreateBtgTransfer({ type: "PIX", requestId: REQ, value: 200, stakeholderType: "provider", stakeholderId: PARTY, pixKeyType: "CPF", pixKey: "529.982.247-25", ...over });
  const UTILITY = `8${"3".repeat(47)}`;
  it("Pix: trilha antes do dinheiro, confirmado só pelo banco, recusado vira não pago", async () => {
    const r = await btg.runCreateBtgTransfer(pix(), ctx);
    expect(r.transfer).toMatchObject({ status: "PENDING", recipientName: "Maria Limpezas" });
    expect(calls("POST", "/payments")[0]!.body).toMatchObject({ items: [{ type: "PIX_KEY", amount: 200, detail: { key: { value: "52998224725" } }, tags: { externalId: REQ } }] });
    expect(h.audit.map((a) => a["action"]).indexOf("btg.transfer_requested")).toBeLessThan(h.audit.map((a) => a["action"]).indexOf("btg.transfer_created"));
    expect(t("btg_transfers")[0]!.raw_payload.order).toBeTruthy();
    await event({ event: "payments.confirmed", data: { paymentId: "pay_1", status: "CONFIRMED", authenticationCode: "AUT" } });
    await event({ event: "payments.failed", data: { paymentId: "pay_1", status: "FAILED" } });
    expect(t("btg_transfers")[0]).toMatchObject({ status: "CONFIRMED", authentication_code: "AUT" });
    h.tables["btg_transfers"] = [];
    await btg.runCreateBtgTransfer(pix(), ctx);
    await event({ event: "payments.failed", data: { paymentId: "pay_1", status: "FAILED" } });
    expect(t("btg_transfers")[0]!.status).toBe("REJECTED");
  });
  it("sem resposta nunca reenvia; saldo insuficiente e cadastro alheio não saem", async () => {
    await expect(btg.runCreateBtgTransfer(pix({ value: 5000 }), ctx)).rejects.toThrow("não cobre");
    await expect(btg.runCreateBtgTransfer(pix(), otherCtx)).rejects.toThrow("Cadastro não encontrado.");
    expect(t("btg_transfers")).toHaveLength(0);
    h.reply = (m, u) => (m === "POST" && u.endsWith("/payments") ? "timeout" : null);
    await expect(btg.runCreateBtgTransfer(pix(), ctx)).rejects.toThrow("Em conferência");
    expect((await btg.runCreateBtgTransfer(pix(), ctx)).transfer.status).toBe("UNKNOWN");
    expect(calls("POST", "/payments")).toHaveLength(1);
  });
  it("quando o banco só devolve o lote, fica pendente de aprovação e o aviso completa pelo nosso id", async () => {
    h.reply = (m, u) => (m === "POST" && u.endsWith("/payments") ? { status: 200, body: { batchId: "b1", operationNeedsApproval: true } } : null);
    expect((await btg.runCreateBtgTransfer(pix(), ctx)).transfer).toMatchObject({ status: "PENDING", needsApproval: true });
    await event({ event: "payments.confirmed", data: { paymentId: "pay_7", amount: 200, status: "CONFIRMED", tags: { externalId: REQ } } });
    expect(t("btg_transfers")).toHaveLength(1);
    expect(t("btg_transfers")[0]).toMatchObject({ status: "CONFIRMED", btg_transfer_id: "pay_7" });
  });
  it("conta de consumo: consulta o valor no banco e recusa valor diferente", async () => {
    expect(btg.billKind(UTILITY)).toMatchObject({ type: "UTILITIES", field: "digitableLine" });
    expect(btg.billKind("2".repeat(47))).toMatchObject({ type: "BANKSLIP" });
    expect(btg.billKind("8".repeat(47))).toBeNull();
    expect(await btg.runLookupBtgBill({ code: UTILITY }, ctx)).toEqual({ found: true, value: 205, dueDate: day(2), payee: "Companhia de Luz" });
    const bill = (value: number) => btg.parseCreateBtgTransfer({ type: "BOLETO", requestId: REQ, value, code: UTILITY });
    await expect(btg.runCreateBtgTransfer(bill(180), ctx)).rejects.toThrow("O valor deste boleto");
    expect((await btg.runCreateBtgTransfer(bill(205), ctx)).transfer).toMatchObject({ type: "CONCESSIONARIA", recipientName: "Companhia de Luz" });
    expect(calls("POST", "/payments")[0]!.body).toMatchObject({ items: [{ type: "UTILITIES", detail: { digitableLine: UTILITY } }] });
  });
  it("TED leva banco, agência e conta do favorecido", async () => {
    await btg.runCreateBtgTransfer(btg.parseCreateBtgTransfer({ type: "TED", requestId: REQ, value: 10, stakeholderType: "provider", stakeholderId: PARTY, bankCode: "341", branch: "1234", account: "56789-0" }), ctx);
    expect(calls("POST", "/payments")[0]!.body).toMatchObject({ items: [{ type: "TED", detail: { creditParty: { taxId: "52998224725", account: { type: "CC", number: "567890", branch: "1234", bankCode: "341" } } } }] });
  });
});

describe("contrato universal", () => {
  it("o adaptador tem as ações do conector e recusa ação desconhecida", async () => {
    const a = INTEGRATIONS.btg;
    expect(a.webhook.kind).toBe("account");
    expect(Object.keys(a.actions).sort()).toEqual(["cancel_charge", "charge", "check", "extend_charge", "lookup_bill", "refund_pix", "sync", "transfer"]);
    for (const load of Object.values(a.actions)) expect(typeof (await load()).run).toBe("function");
    await expect(a.executeAction(ctx, "apagar", {})).rejects.toThrow("não existe");
    connect();
    expect(await a.testConnection(ctx)).toMatchObject({ ok: true });
    expect(await a.sync(ctx)).toMatchObject({ updated: 0 });
  });
  it("desconectar apaga a chave e o aviso no banco, e preserva o histórico", async () => {
    connect({ webhookId: "wh_1" });
    statement = [movement()];
    await btg.runSyncBtgBankData({}, ctx);
    h.reply = (m, u) => (m === "DELETE" && u.includes("/webhooks/wh_1") ? { status: 204, body: null } : null);
    await btg.runDisconnectBtg({}, ctx);
    expect(calls("DELETE", "/webhooks/wh_1")).toHaveLength(1);
    expect(t("host_integration_credentials")).toHaveLength(0);
    expect(t("btg_transactions")).toHaveLength(1);
    expect(t("malvo_items")[0]!.deleted_at).toBeTruthy();
  });
  it("a API entrega contas, extrato, cobranças e pagamentos sem documento, número inteiro ou pagador", async () => {
    const api = await import("@/lib/public-api/read.server");
    connect();
    await paidCharge();
    const caller = { keyId: "k", ownerId: OWNER, scopes: [], propertyIds: null };
    const db = supabaseAdmin as never;
    const [account] = await api.readBtgAccounts(db, caller);
    expect(account).toMatchObject({ number_last4: "4087", balance_available: 1000.1, active: true, test: false });
    const range = { from: day(-1), to: day(0), limit: 50, offset: 0 };
    const transactions = await api.readBtgTransactions(db, caller, { ...range, accountId: account!.id });
    expect(transactions.data).toMatchObject([{ id: "mov_1", account_id: account!.id, amount: 150.5, direction: "credit" }]);
    expect((await api.readBtgTransactions(db, { ...caller, ownerId: OTHER }, { ...range, accountId: null })).data).toEqual([]);
    const all = { propertyIds: [], restricted: false, status: "paid", limit: 50, offset: 0 };
    const charges = await api.readBtgCharges(db, caller, all);
    expect(charges.data).toMatchObject([{ id: REQ, btg_id: "col_1", status: "paid", paid_amount: 150.5 }]);
    expect((await api.readBtgCharges(db, caller, { ...all, restricted: true })).data).toEqual([]);
    expect((await api.readBtgCharges(db, caller, { ...all, restricted: true, propertyIds: [PROPERTY] })).data).toEqual([]);
    expect(JSON.stringify([account, transactions, charges])).not.toMatch(/11222333000181|52998224725|8774087|João/);
  });
  it("a chave do aplicativo só é lida do ambiente do servidor", () => {
    const code = readFileSync("src/lib/btg.server.ts", "utf8");
    expect(code).toContain('env["BTG_CLIENT_SECRET"]');
    expect(code).not.toMatch(/VITE_|console\.(log|error)\([^)]*(accessToken|refreshToken|secret)/);
  });
});
