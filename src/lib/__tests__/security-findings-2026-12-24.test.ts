/**
 * Achados do scanner de 24/12/2026: Pix só sai para a chave do cadastro de quem recebe (BTG e Asaas), a chave é salva na
 * ficha, a homologação do BTG nunca alcança a produção e a demonstração da landing não corta. Desde 25/12/2026 também:
 * contrato do ClickSign só para o contato da ficha, dica do dia sem revelar o plano do anfitrião e tradução só para o
 * hóspede com conversa naquele guia. Banco em memória, `fetch` simulado.
 */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({ tables: {} as Record<string, Array<Record<string, unknown>>>, calls: [] as Array<{ method: string; url: string; body: Record<string, unknown> | undefined }>, model: vi.fn() }));

vi.mock("@tanstack/react-start", () => {
  const chain = { middleware: () => chain, inputValidator: () => chain, handler: (fn: unknown) => fn };
  return { createServerFn: () => chain, createServerOnlyFn: <T,>(fn: T) => fn, createMiddleware: () => ({ server: () => ({}) }) };
});
vi.mock("@tanstack/react-start/server", () => ({ getRequest: () => new Request("https://app.test/"), getRequestIP: () => "203.0.113.7" }));
// A porta da reserva ativa tem teste próprio (guia-somente-reserva-ativa.test.ts); aqui o hóspede está hospedado.
vi.mock("@/lib/guide-identification.server", () => ({ canUseGuide: async () => true }));
vi.mock("@/lib/ai-cost/metered-fetch.server", () => ({ AI_GATEWAY_BASE_URL: "https://ia.test", meteredFetch: h.model }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/permissions/permission.enforce.server", () => ({ enforce: async () => undefined }));
vi.mock("@/lib/account-scope.server", () => ({ resolveAuthorizedAccountOwnerId: async (_db: unknown, userId: string) => userId }));
vi.mock("@/lib/account-management.server", () => ({ COMPANY_OWNER_ONLY_MESSAGE: "Por enquanto, só o titular da conta conecta e opera esta integração." }));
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
      neq: (c: string, v: unknown) => { filters.push((r) => r[c] !== v); return q; },
      delete: () => { write = () => { const gone = rows.filter((r) => filters.every((f) => f(r))); h.tables[table] = rows.filter((r) => !gone.includes(r)); return gone; }; return q; },
      upsert: (v: Row) => { write = () => { rows.push(v); return [v]; }; return q; },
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
const contracts = await import("@/lib/clicksign-contracts.functions");
const { getDailyTip } = await import("@/lib/daily-tip.functions");
const { translateMessage } = await import("@/lib/translate.functions");
const { signGuestPass } = await import("@/lib/guest-pass.server");
const { __resetPublicRateForTests } = await import("@/lib/public-rate-limit.server");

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
  expect(css).toMatch(/\.kvid\{[^}]*width:100%;max-width:1120px;height:auto;aspect-ratio:1120\/700/);
  expect(css).toMatch(/@media \(max-width:1240px\)\{\s*\[data-clip-play\]\{container-type:inline-size\}/);
  expect(readFileSync("src/components/landing/LandingDesktop.tsx", "utf8")).not.toMatch(/\bwidth: "1120px"/);
});

describe("ClickSign: contrato só para o contato da ficha", () => {
  const KEY = "55555555-5555-4555-8555-555555555555";
  const SIGNER = "66666666-6666-4666-8666-666666666666";
  const STRANGER = "77777777-7777-4777-8777-777777777777";
  const REFUSED = "O contrato só pode ser enviado para o e-mail ou telefone cadastrado na ficha deste proprietário/prestador.";
  const person = (email: string, phone_number = "") => ({ name: "Maria Silva", email, phone_number });
  const send = (signers: Row[], over: Row = {}) =>
    contracts.runUploadAndSendClicksignDocument(
      contracts.parseUploadAndSendClicksignDocument({
        requestId: REQ, fileName: "Contrato.pdf", pdfBase64: Buffer.from("%PDF-1.4 teste").toString("base64"), stakeholderType: "provider", stakeholderId: PARTY,
        deadlineAt: new Date(Date.now() + 30 * 86_400_000).toISOString(), signers, ...over,
      }),
      ctx,
    );
  let live: Row[] = [];
  beforeEach(() => {
    h.tables["host_integration_credentials"]!.push({ owner_id: OWNER, provider: "clicksign", api_token_encrypted: "chave-cs" });
    Object.assign(party(), { email: " Maria@Exemplo.com ", phone: "+55 (45) 98888-7777" });
    h.tables["property_owners"] = [{ id: PARTY, account_owner_id: OWNER, name: "João", email: "joao@exemplo.com", phone: null }];
    live = [];
    vi.stubGlobal("fetch", async (url: string, init: { method: string; body?: string }) => {
      h.calls.push({ method: init.method, url, body: init.body ? JSON.parse(init.body) : undefined });
      const body = url.includes("/signers") ? { signer: { key: SIGNER } } : url.includes("/lists") ? { list: { request_signature_key: "rk" } } : { document: { key: KEY, status: "running", signers: live } };
      return new Response(JSON.stringify(body), { status: 200 });
    });
  });

  it.each([
    ["contato diferente", { }, [person("golpe@exemplo.com", "11911112222")]],
    ["ficha sem e-mail e sem telefone", { email: null, phone: null }, [person("golpe@exemplo.com")]],
    ["ficha com contato em branco", { email: " ", phone: "" }, [person("golpe@exemplo.com")]],
  ])("recusa %s sem gravar nem chamar o ClickSign", async (_n, saved, signers) => {
    Object.assign(party(), saved);
    await expect(send(signers)).rejects.toThrow(REFUSED);
    expect(h.tables["clicksign_documents"] ?? []).toHaveLength(0);
    expect(h.calls).toHaveLength(0);
  });
  it("não aceita o contato de outra ficha", async () => {
    await expect(send([person("maria@exemplo.com")], { stakeholderType: "owner" })).rejects.toThrow(REFUSED);
    await expect(send([person("joao@exemplo.com")])).rejects.toThrow(REFUSED);
    expect(h.calls).toHaveLength(0);
  });
  it.each([
    ["e-mail igual", "provider", [person("MARIA@exemplo.com")]],
    ["telefone igual", "provider", [person("outro@exemplo.com", "(45) 98888-7777")]],
    ["e-mail igual ao do proprietário", "owner", [person("joao@exemplo.com")]],
    ["a pessoa da ficha junto de uma testemunha", "provider", [{ ...person("testemunha@exemplo.com"), sign_as: "witness" }, person("maria@exemplo.com")]],
  ])("envia com %s", async (_n, stakeholderType, signers) => {
    expect(await send(signers, { stakeholderType })).toMatchObject({ status: "running", notNotified: [] });
    expect(posts().filter((c) => c.url.includes("/notifications"))).toHaveLength(signers.length);
  });
  it("limita a mensagem a 300 caracteres, sem contar espaços nas pontas", async () => {
    expect(() => send([person("maria@exemplo.com")], { message: "a".repeat(301) })).toThrow("300 caracteres");
    expect(() => contracts.parseResendClicksignNotification({ id: REQ, signerKey: SIGNER, message: "a".repeat(301) })).toThrow("300 caracteres");
    await send([person("maria@exemplo.com")], { message: `  ${"a".repeat(300)}  ` });
    expect(posts().find((c) => c.url.includes("/notifications"))!.body!["message"]).toBe("a".repeat(300));
  });
  it("reenvia só a quem está no contrato guardado, e só na conta dona", async () => {
    await send([person("maria@exemplo.com")]);
    h.calls.length = 0;
    live = [{ key: SIGNER, name: "Maria Silva", email: "maria@exemplo.com" }, { key: STRANGER, name: "Outra Pessoa", email: "golpe@exemplo.com", request_signature_key: "rk2" }];
    const resend = (signerKey: string, who = ctx) => contracts.runResendClicksignNotification(contracts.parseResendClicksignNotification({ id: REQ, signerKey }), who);
    await expect(resend(STRANGER)).rejects.toThrow("Signatário não encontrado neste contrato.");
    await expect(resend(SIGNER, { userId: PARTY, supabase: supabaseAdmin } as never)).rejects.toThrow("Contrato não encontrado.");
    expect(posts()).toHaveLength(0);
    const seen = await contracts.runGetClicksignContract({ id: REQ }, ctx);
    expect(seen.signers.map((s) => s.canResend)).toEqual([true, false]);
    expect(await resend(SIGNER)).toEqual({ ok: true, channel: "email" });
    expect(posts()).toHaveLength(1);
  });
});

describe("Guia do hóspede: dica do dia e tradução", () => {
  const PROP = "88888888-8888-4888-8888-888888888888";
  const pass = (verified = true) => signGuestPass(`guide:${PROP}`, "Ana", 1, verified);
  const tip = (over: Row = {}) => (getDailyTip as unknown as (a: unknown) => Promise<Row | null>)({ data: { propertyId: PROP, lang: "pt", pass: pass(), ...over } });
  const answer = (content: string) => ({ res: new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 }) });
  beforeEach(() => {
    vi.stubEnv("GUEST_PASS_SECRET", "segredo-de-teste");
    vi.stubEnv("LOVABLE_API_KEY", "chave-ia");
    vi.useFakeTimers({ toFake: ["Date"] });
    // Um dia por teste: os tetos diários ficam na memória do módulo.
    day += 86_400_000;
    vi.setSystemTime(day);
    __resetPublicRateForTests();
    h.model.mockReset();
    h.tables["properties"] = [{ id: PROP, slug: "casa", published: true, name: "Casa", city: "Curitiba", country: "Brasil", lat: null, lng: null, owner_id: OWNER }];
    h.tables["subscriptions"] = [{ id: "s", user_id: OWNER, status: "active", billing_paused: false }];
    return () => void vi.useRealTimers();
  });
  let day = Date.parse("2027-02-01T15:00:00Z");

  it.each([["sem assinatura", []], ["cancelada", [{ user_id: OWNER, status: "canceled", billing_paused: false }]], ["pausada", [{ user_id: OWNER, status: "active", billing_paused: true }]]])(
    "%s: entrega a dica da cidade, sem IA e sem guardar no dia",
    async (_n, subs) => {
      h.tables["subscriptions"] = subs;
      expect(await tip()).toEqual({ greeting: "Olá!", title: "Um bom dia para explorar", body: "Aproveite o dia para explorar os pontos turísticos e a gastronomia local de Curitiba!", weather: null });
      expect((await tip({ lang: "en" }))!["body"]).toContain("in Curitiba");
      expect(h.model).not.toHaveBeenCalled();
      expect(h.tables["property_daily_tips"] ?? []).toHaveLength(0);
    },
  );
  it("com assinatura, falha da IA ou teto do dia dão a mesma resposta de quem não tem assinatura", async () => {
    h.model.mockRejectedValue(new Error("fora do ar"));
    const failed = await tip();
    const capped = await tip();
    expect(h.model).toHaveBeenCalledTimes(1);
    h.tables["subscriptions"] = [];
    const unsubscribed = await tip();
    expect(failed).toEqual(unsubscribed);
    expect(capped).toEqual(unsubscribed);
  });
  it("com assinatura, gera pela IA e guarda; sem passe do guia não responde nada", async () => {
    h.model.mockResolvedValue(answer(JSON.stringify({ greeting: "Boa tarde!", title: "Sol", body: "Passeie." })));
    expect(await tip()).toMatchObject({ body: "Passeie." });
    expect(h.tables["property_daily_tips"]).toHaveLength(1);
    expect(await tip({ pass: null })).toBeNull();
  });

  const translate = (guest: Row | null) => (translateMessage as unknown as (a: unknown) => Promise<Row>)({ data: { text: "Olá", targetLang: "en", guest } });
  it("traduz só com conversa daquela sessão naquele imóvel publicado, e no máximo 15 por hora", async () => {
    h.model.mockImplementation(async () => answer("Hello"));
    const chat = { id: "c", property_id: PROP, guest_session_id: "sessao-ana" };
    const guest = { slug: "casa", sessionId: "sessao-ana", pass: pass() };
    const refused = (g: Row | null) => expect(translate(g)).rejects.toThrow("Tradução indisponível para esta sessão.");
    await refused(guest);
    h.tables["property_chat_conversations"] = [{ ...chat, property_id: "outro-imovel" }];
    await refused(guest);
    h.tables["property_chat_conversations"] = [chat];
    await refused(null);
    await refused({ ...guest, sessionId: "sessao-outra" });
    await refused({ ...guest, pass: pass(false) });
    h.tables["properties"]![0]!["published"] = false;
    await refused(guest);
    expect(h.model).not.toHaveBeenCalled();
    h.tables["properties"]![0]!["published"] = true;
    for (let i = 0; i < 15; i++) expect(await translate(guest)).toEqual({ translated: "Hello", targetLang: "en" });
    await expect(translate(guest)).rejects.toThrow("Muitas traduções");
    expect(h.model).toHaveBeenCalledTimes(15);
  });
});
