/**
 * Achados do scanner de 24/12/2026: Pix só sai para a chave do cadastro de quem recebe (BTG e Asaas), a chave é salva na
 * ficha, a homologação do BTG nunca alcança a produção e a demonstração da landing não corta. Banco em memória, `fetch` simulado.
 */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({ tables: {} as Record<string, Array<Record<string, unknown>>>, calls: [] as Array<{ method: string; url: string; body: Record<string, unknown> | undefined }> }));

vi.mock("@tanstack/react-start", () => {
  const chain = { middleware: () => chain, inputValidator: () => chain, handler: (fn: unknown) => fn };
  return { createServerFn: () => chain, createServerOnlyFn: <T,>(fn: T) => fn, createMiddleware: () => ({ server: () => ({}) }) };
});
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/permissions/permission.enforce.server", () => ({ enforce: async () => undefined }));
vi.mock("@/lib/account-scope.server", () => ({ resolveAuthorizedAccountOwnerId: async (_db: unknown, userId: string) => userId }));
vi.mock("@/lib/audit-log.server", () => ({ writeAuditLog: async () => undefined }));
vi.mock("@/lib/address-coords.server", () => ({ hasAddress: () => false, geocodeAddress: async () => null }));
vi.mock("@/lib/integration-raw.server", () => ({ saveIntegrationRawRecord: async () => undefined, saveIntegrationRawRecords: async () => undefined }));
vi.mock("@/lib/whatsapp.server", () => ({ encryptToken: (v: string) => v, decryptToken: (v: string) => v }));
vi.mock("@/integrations/supabase/client.server", () => {
  const from = (table: string) => {
    const rows = (h.tables[table] ??= []);
    const filters: Array<(r: Row) => boolean> = [];
    let write: (() => Row[]) | null = null;
    const run = () => ({ data: structuredClone(write ? write() : rows.filter((r) => filters.every((f) => f(r)))), error: null });
    const one = async () => ({ data: run().data[0] ?? null, error: null });
    const q: Row = {
      select: () => q, order: () => q, limit: () => q,
      eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return q; },
      in: (c: string, v: unknown[]) => { filters.push((r) => v.includes(r[c])); return q; },
      insert: (v: Row) => { write = () => { const row = { id: "novo", created_at: new Date().toISOString(), ...v }; rows.push(row); return [row]; }; return q; },
      update: (v: Row) => { write = () => rows.filter((r) => filters.every((f) => f(r))).map((r) => Object.assign(r, v)); return q; },
      maybeSingle: one, single: one,
      then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve().then(run).then(ok, no),
    };
    return q;
  };
  return { supabaseAdmin: { from } };
});

const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
const asaas = await import("@/lib/asaas.functions");
const btg = await import("@/lib/btg.functions");
const btgServer = await import("@/lib/btg.server");
const stakeholders = await import("@/lib/stakeholders.functions");

const OWNER = "11111111-1111-4111-8111-111111111111";
const PARTY = "33333333-3333-4333-8333-333333333333";
const REQ = "44444444-4444-4444-8444-444444444444";
const EVP = "123e4567-e89b-42d3-a456-426614174000";
const TEST_COMPANY = "30306294000145";
const ctx = { userId: OWNER, supabase: supabaseAdmin } as never;
const party = () => h.tables["service_providers"]![0]!;
const posts = () => h.calls.filter((c) => c.method === "POST");
const connection = (over: Row = {}, tokens: Row = {}) => ({
  owner_id: OWNER, provider: "btg", environment: "sandbox", status: "active", last_verified_at: "2026-12-24T00:00:00Z",
  api_token_encrypted: JSON.stringify({ accessToken: "a", refreshToken: "r", expiresAt: Date.now() + 3_600_000, accountId: "conta", cnpj: TEST_COMPANY, branch: "50", number: "1", ...tokens }), ...over,
});
const useBtg = (row: Row) => void (h.tables["host_integration_credentials"] = [row]);

beforeEach(() => {
  vi.unstubAllEnvs();
  vi.stubEnv("BTG_CLIENT_ID", "app");
  vi.stubEnv("BTG_CLIENT_SECRET", "segredo");
  h.calls.length = 0;
  h.tables = {
    host_integration_credentials: [connection(), { owner_id: OWNER, provider: "asaas", api_token_encrypted: "chave-asaas" }],
    service_providers: [{ id: PARTY, account_owner_id: OWNER, name: "Maria", doc: "529.982.247-25", pix_key: null, pix_key_type: null, city: "Curitiba", state: "PR" }],
  };
  vi.stubGlobal("fetch", async (url: string, init: { method: string; body?: string }) => {
    h.calls.push({ method: init.method, url, body: init.body ? JSON.parse(init.body) : undefined });
    return new Response(JSON.stringify(url.includes("/finance/balance") ? { balance: 9_999 } : { id: "tra_1", status: "PENDING", ...(init.body ? JSON.parse(init.body) : {}) }), { status: 200 });
  });
});

const base = { requestId: REQ, stakeholderType: "provider", stakeholderId: PARTY, value: 200 };
const NOT_DOC = "A chave Pix informada não coincide com o CPF/CNPJ cadastrado na ficha.";
const NOT_KEY = "A chave Pix não confere com o cadastro deste proprietário/prestador. Atualize a chave na ficha antes de realizar o pagamento.";

describe.each([
  ["Asaas", "asaas_transfers", (pixKeyType: string, pixKey: string) => asaas.runCreateAsaasTransfer(asaas.parseCreateAsaasTransfer({ ...base, pixKeyType, pixKey }), ctx)],
  ["BTG", "btg_transfers", (pixKeyType: string, pixKey: string) => btg.runCreateBtgTransfer(btg.parseCreateBtgTransfer({ type: "PIX", ...base, pixKeyType, pixKey }), ctx)],
] as const)("%s: Pix só para a chave da ficha", (_name, table, pay) => {
  const refused = async (type: string, key: string, message: string) => {
    await expect(pay(type, key)).rejects.toThrow(message);
    expect(h.tables[table] ?? []).toHaveLength(0);
    expect(h.calls).toHaveLength(0);
  };
  it.each([["CPF", "111.444.777-35"], ["CNPJ", "11.222.333/0001-81"]])("recusa %s de outra pessoa sem chamar o banco", (type, key) => refused(type, key, NOT_DOC));
  it.each([["EMAIL", "golpe@exemplo.com"], ["PHONE", "45999990000"], ["EVP", EVP]])("recusa %s quando a ficha não tem chave", (type, key) => refused(type, key, NOT_KEY));
  it.each([["EMAIL", "golpe@exemplo.com", "maria@exemplo.com"], ["PHONE", "45999990000", "45988887777"], ["EVP", EVP, EVP.replace("1", "2")]])("recusa %s diferente da ficha", async (type, key, saved) => {
    Object.assign(party(), { pix_key: saved, pix_key_type: type });
    await refused(type, key, NOT_KEY);
  });
  it("recusa os mesmos números com outro tipo de chave", async () => {
    Object.assign(party(), { pix_key: "52998224725", pix_key_type: "CPF" });
    await refused("PHONE", "52998224725", NOT_KEY);
  });
  it.each([["CPF", "529.982.247-25", null], ["EMAIL", "Maria@Exemplo.com", " maria@exemplo.COM "], ["PHONE", "(45) 98888-7777", "+55 45 98888-7777"], ["EVP", EVP.toUpperCase(), EVP]])("paga %s igual ao cadastro", async (type, key, saved) => {
    if (saved) Object.assign(party(), { pix_key: saved, pix_key_type: type });
    await pay(type, key);
    expect(posts()).toHaveLength(1);
    expect(h.tables[table]).toHaveLength(1);
  });
});

describe("Ficha: salvar a chave Pix", () => {
  const save = (over: Row) => stakeholders.runSaveStakeholder({ kind: "provider", id: PARTY, name: "Maria", person_type: "pf", doc_type: "cpf", doc: "52998224725", city: "Curitiba", state: "PR", status: "active", ...over } as never, ctx as never);
  it("salva normalizada, mantém quando não vem ou vem mascarada, e apaga quando vem vazia", async () => {
    await save({ pix_key: " Maria@Exemplo.com ", pix_key_type: "EMAIL" });
    const saved = { pix_key: "maria@exemplo.com", pix_key_type: "EMAIL" };
    expect(party()).toMatchObject(saved);
    await save({});
    await save({ pix_key: "mar***om", pix_key_type: "EMAIL" });
    expect(party()).toMatchObject(saved);
    await save({ pix_key: "" });
    expect(party()).toMatchObject({ pix_key: null, pix_key_type: null });
  });
  it("recusa chave sem tipo ou que não combina com o tipo", async () => {
    await expect(save({ pix_key: "maria@exemplo.com" })).rejects.toThrow("tipo da chave");
    await expect(save({ pix_key: "maria@exemplo.com", pix_key_type: "EVP" })).rejects.toThrow("não combina");
    expect(party()["pix_key"]).toBeNull();
  });
  it("grava também no cadastro novo", async () => {
    await save({ id: null, pix_key: EVP, pix_key_type: "EVP" });
    expect(h.tables["service_providers"]![1]).toMatchObject({ pix_key: EVP, pix_key_type: "EVP" });
  });
});

describe("BTG: homologação separada da produção", () => {
  it("em homologação só chama o endereço de testes", async () => {
    await btgServer.btgCall(await btgServer.requireBtg(OWNER), "GET", "/banking/accounts");
    expect(h.calls.map((c) => new URL(c.url).host)).toEqual(["api.sandbox.empresas.btgpactual.com"]);
  });
  it.each([
    ["ambiente desconhecido", { environment: "homologacao" }, {}],
    ["conexão de testes marcada como produção", { environment: "production" }, {}],
    ["produção sem autorização confirmada", { environment: "production", last_verified_at: null }, { cnpj: "11222333000181" }],
    ["homologação com empresa real", {}, { cnpj: "11222333000181" }],
  ])("recusa %s", async (_n, row, tokens) => {
    useBtg(connection(row, tokens));
    await expect(btgServer.requireBtg(OWNER)).rejects.toThrow("Conecte de novo");
    expect(h.calls).toHaveLength(0);
  });
  it("produção exige o aplicativo de produção, mesmo com o de testes cadastrado", async () => {
    useBtg(connection({ environment: "production" }, { cnpj: "11222333000181" }));
    expect((await btgServer.requireBtg(OWNER)).environment).toBe("production");
    vi.stubEnv("BTG_CLIENT_ID", "");
    vi.stubEnv("BTG_CLIENT_SECRET", "");
    vi.stubEnv("BTG_SANDBOX_CLIENT_ID", "teste");
    vi.stubEnv("BTG_SANDBOX_CLIENT_SECRET", "teste");
    await expect(btgServer.requireBtg(OWNER)).rejects.toThrow("não foi liberada");
  });
});

it("landing: a demonstração não tem largura rígida", () => {
  const css = readFileSync("src/components/landing/hero-clip.css", "utf8");
  expect(css).toMatch(/\.kvid\{[^}]*max-width:100%/);
  expect(readFileSync("src/components/landing/LandingDesktop.tsx", "utf8")).not.toMatch(/\bwidth: "1120px"/);
});
