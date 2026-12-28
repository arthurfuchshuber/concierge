/**
 * FASE 59: autonomia das integrações externas. Banco em memória e `fetch` simulado: prova as nossas regras (não repetir,
 * não vazar entre contas, não perder dado), não a API real dos fornecedores.
 */
import { createHmac } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const h = vi.hoisted(() => ({
  tables: {} as Record<string, Array<Record<string, unknown>>>,
  unique: {
    asaas_charges: [["id"], ["asaas_payment_id"]],
    asaas_transfers: [["id"], ["asaas_transfer_id"]],
    clicksign_documents: [["id"], ["account_owner_id", "document_key"]],
    integration_raw_records: [["account_owner_id", "provider", "entity_type", "remote_id"]],
  } as Record<string, string[][]>,
  audit: [] as Array<Record<string, unknown>>,
  security: [] as string[],
  enforce: vi.fn(async (_u: string, _a: string, _r: unknown) => undefined),
  calls: [] as Array<{ method: string; url: string; body: unknown }>,
  reply: ((_m: string, _u: string, _b: unknown) => ({ status: 200, body: {} })) as (m: string, u: string, b: unknown) => { status: number; body: unknown } | "timeout",
}));

vi.mock("@tanstack/react-start", () => {
  const chain = { middleware: () => chain, inputValidator: () => chain, handler: (fn: unknown) => fn };
  return { createServerFn: () => chain, createServerOnlyFn: <T,>(fn: T) => fn, createMiddleware: () => ({ server: () => ({}) }) };
});
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/permissions/permission.enforce.server", () => ({ enforce: h.enforce }));
vi.mock("@/lib/member-permissions.server", () => ({ requireMemberPermission: async (_db: unknown, user: string, owner: string) => { if (user !== owner) throw new Error("Você não tem permissão."); } }));
vi.mock("@/lib/audit-log.server", () => ({ writeAuditLog: async (_t: string, row: Record<string, unknown>) => void h.audit.push(row) }));
vi.mock("@/lib/audit/platform.server", () => ({ auditSecurity: async (e: string) => void h.security.push(e), auditIntegration: async () => undefined }));
vi.mock("@/lib/whatsapp.server", () => ({ encryptToken: (v: string) => `enc:${v}`, decryptToken: (v: string) => v.replace(/^enc:/, "") }));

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
      gte: () => q, order: () => q,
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
const asaas = await import("@/lib/asaas.functions");
const asaasServer = await import("@/lib/asaas.server");
const contracts = await import("@/lib/clicksign-contracts.functions");
const alteration = await import("@/lib/reservation-alteration.functions");
const raw = await import("@/lib/integration-raw.server");
const { ProviderError, kindOfStatus } = await import("@/lib/provider-http.server");
const { INTEGRATIONS, integrationById } = await import("@/lib/integrations/registry.server");
const { receiveAccountWebhook } = await import("@/lib/integrations/webhook-router.server");
const mirror = await import("@/lib/google-calendar-mirror.server");
const { hasOpenAlteration, alterationRequestNote } = await import("@/lib/channex-platform-events");

const OWNER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const PARTY = "33333333-3333-4333-8333-333333333333";
const REQ = "44444444-4444-4444-8444-444444444444";
const ctx = { userId: OWNER, supabase: supabaseAdmin } as never;
const otherCtx = { userId: OTHER, supabase: supabaseAdmin } as never;
const future = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
const t = (name: string): Row[] => (h.tables[name] ??= []) as Row[];
const posts = (part: string) => h.calls.filter((c) => c.method === "POST" && c.url.includes(part));

beforeEach(() => {
  h.audit.length = 0;
  h.security.length = 0;
  h.calls.length = 0;
  h.enforce.mockReset();
  h.enforce.mockResolvedValue(undefined);
  h.tables = {
    host_integration_credentials: [
      { owner_id: OWNER, provider: "asaas", api_token_encrypted: "enc:chave-asaas", webhook_secret: "segredo-asaas" },
      { owner_id: OWNER, provider: "clicksign", api_token_encrypted: "enc:chave-cs", webhook_secret: "segredo-cs" },
    ],
    service_providers: [{ id: PARTY, account_owner_id: OWNER, name: "Maria Limpezas", doc: "52998224725", email: "maria@exemplo.com", phone: "45999990000" }],
    property_owners: [],
  };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: { method: string; body?: string }) => {
    const body = init.body ? JSON.parse(init.body) : undefined;
    h.calls.push({ method: init.method, url, body });
    const r = h.reply(init.method, url, body);
    if (r === "timeout") throw new Error("aborted");
    return new Response(JSON.stringify(r.body), { status: r.status });
  }));
});

const asaasOk = (over: (m: string, u: string, b: Row) => { status: number; body: unknown } | "timeout" | null = () => null) => {
  h.reply = (m, u, b) => {
    const custom = over(m, u, (b ?? {}) as Row);
    if (custom) return custom;
    if (u.includes("/v3/customers")) return { status: 200, body: m === "GET" ? { data: [] } : { id: "cus_1" } };
    if (u.includes("/finance/balance")) return { status: 200, body: { balance: 1000 } };
    if (u.includes("/pixQrCode")) return { status: 200, body: { payload: "PIX", encodedImage: "IMG" } };
    if (m === "POST" && u.endsWith("/v3/payments")) return { status: 200, body: { id: "pay_1", status: "PENDING", customer: "cus_1", invoiceUrl: "https://asaas/i", campoNovo: { x: 1 }, ...(b as Row) } };
    if (m === "POST" && u.endsWith("/v3/transfers")) return { status: 200, body: { id: "tra_1", status: "PENDING", ...(b as Row) } };
    return { status: 200, body: {} };
  };
};
const charge = (over: Row = {}) => asaas.parseCreateAsaasCharge({ requestId: REQ, stakeholderType: "provider", stakeholderId: PARTY, billingType: "PIX", value: 150.5, dueDate: future(5).slice(0, 10), ...over });
const transfer = (over: Row = {}) => asaas.parseCreateAsaasTransfer({ requestId: REQ, stakeholderType: "provider", stakeholderId: PARTY, value: 200, pixKeyType: "CPF", pixKey: "529.982.247-25", ...over });

describe("Asaas: cobrar", () => {
  it("cria a cobrança, guarda o conteúdo inteiro e registra a trilha", async () => {
    asaasOk();
    const r = await asaas.runCreateAsaasCharge(charge(), ctx);
    expect(r).toMatchObject({ replayed: false, charge: { id: REQ, status: "PENDING", value: 150.5, payerName: "Maria Limpezas", pixCopyPaste: "PIX" } });
    expect(h.audit.map((a) => a["action"])).toContain("asaas.charge_created");
    const vault = t("integration_raw_records").find((x) => x.entity_type === "payment");
    expect(vault?.payload.campoNovo).toEqual({ x: 1 });
  });
  it("o mesmo pedido de novo devolve a mesma cobrança e não chama o Asaas outra vez", async () => {
    asaasOk();
    await asaas.runCreateAsaasCharge(charge(), ctx);
    const r = await asaas.runCreateAsaasCharge(charge(), ctx);
    expect(r.replayed).toBe(true);
    expect(posts("/v3/payments")).toHaveLength(1);
  });
  it("sem resposta: fica em conferência e repetir NÃO cobra de novo; Conferir acha a verdadeira", async () => {
    asaasOk((m, u) => (m === "POST" && u.endsWith("/v3/payments") ? "timeout" : null));
    await expect(asaas.runCreateAsaasCharge(charge(), ctx)).rejects.toThrow("Em conferência");
    expect(t("asaas_charges")[0]!.status).toBe("UNKNOWN");
    await asaas.runCreateAsaasCharge(charge(), ctx);
    expect(posts("/v3/payments")).toHaveLength(1);
    asaasOk((m, u) => (m === "GET" && u.includes("/v3/payments?") ? { status: 200, body: { data: [{ id: "pay_9", status: "PENDING", customer: "cus_1", value: 150.5, externalReference: `cia:${REQ}` }] } } : null));
    expect(await asaas.runCheckAsaasMovement({ kind: "charge", id: REQ }, ctx)).toEqual({ found: true, status: "PENDING" });
    expect(t("asaas_charges")).toHaveLength(1);
  });
  it("recusada pelo Asaas: vira não criada, com frase simples e sem o texto do fornecedor", async () => {
    asaasOk((m, u) => (m === "POST" && u.endsWith("/v3/payments") ? { status: 400, body: { errors: [{ description: "invalid_dueDate xyz" }] } } : null));
    const err = await asaas.runCreateAsaasCharge(charge(), ctx).catch((e: Error) => e.message);
    expect(err).not.toMatch(/xyz|400|invalid/);
    expect(t("asaas_charges")[0]!.status).toBe("FAILED");
  });
  it("sem permissão, cadastro de outra conta e entrada inválida são negados antes de qualquer chamada", async () => {
    asaasOk();
    h.enforce.mockRejectedValueOnce(new Error("Sem permissão."));
    await expect(asaas.runCreateAsaasCharge(charge(), ctx)).rejects.toThrow("Sem permissão.");
    await expect(asaas.runCreateAsaasCharge(charge(), otherCtx)).rejects.toThrow("Cadastro não encontrado.");
    for (const bad of [{ value: 0 }, { value: 10.999 }, { dueDate: "2020-01-01" }, { dueDate: "2027-02-30" }, { requestId: "x" }]) expect(() => charge(bad), JSON.stringify(bad)).toThrow();
    expect(h.calls).toHaveLength(0);
  });
  it("cancela só o que está em aberto; paga no último minuto não é cancelada", async () => {
    asaasOk();
    await asaas.runCreateAsaasCharge(charge(), ctx);
    asaasOk((m, u) => (m === "GET" && u.endsWith("/v3/payments/pay_1") ? { status: 200, body: { id: "pay_1", status: "RECEIVED", customer: "cus_1", value: 150.5 } } : null));
    await expect(asaas.runCancelAsaasCharge({ id: REQ, reason: "engano" }, ctx)).rejects.toThrow("já foi paga");
    expect(h.calls.some((c) => c.method === "DELETE")).toBe(false);
    t("asaas_charges")[0]!.status = "PENDING";
    asaasOk((m, u) => (m === "GET" && u.endsWith("/v3/payments/pay_1") ? { status: 200, body: { id: "pay_1", status: "PENDING", customer: "cus_1", value: 150.5 } } : null));
    expect((await asaas.runCancelAsaasCharge({ id: REQ, reason: "engano" }, ctx)).charge.status).toBe("DELETED");
    expect((await asaas.runCancelAsaasCharge({ id: REQ, reason: "engano" }, ctx)).replayed).toBe(true);
    expect(h.calls.filter((c) => c.method === "DELETE")).toHaveLength(1);
    await expect(asaas.runCancelAsaasCharge({ id: REQ, reason: "engano" }, otherCtx)).rejects.toThrow("não encontrada");
  });
});

describe("Asaas: pagar", () => {
  it("dois toques ao mesmo tempo pagam uma vez só", async () => {
    asaasOk();
    // Os dois toques ficam parados na consulta de saldo, já depois da conferência "este pedido existe?", e só então seguem
    // juntos: é a janela real da corrida, decidida pela reserva única no banco. (Disparar os dois no mesmo instante fazia o
    // vitest entregar o módulo de verdade, sem simulação, ao segundo `import()` simultâneo, e o teste falhava por isso.)
    const send = globalThis.fetch;
    let waiting = 0;
    let release = () => {};
    const gate = new Promise<void>((ok) => { release = ok; });
    vi.stubGlobal("fetch", async (url: string, init: { method: string; body?: string }) => {
      if (url.includes("/finance/balance")) { waiting += 1; await gate; }
      return send(url, init as RequestInit);
    });
    const first = asaas.runCreateAsaasTransfer(transfer(), ctx);
    await vi.waitFor(() => expect(waiting).toBe(1));
    const second = asaas.runCreateAsaasTransfer(transfer(), ctx);
    await vi.waitFor(() => expect(waiting).toBe(2));
    expect(t("asaas_transfers")).toHaveLength(0);
    release();
    const r = await Promise.all([first, second]);
    expect(r.filter((x) => !x.replayed)).toHaveLength(1);
    expect(posts("/v3/transfers")).toHaveLength(1);
    expect(posts("/v3/transfers")[0]!.body).toMatchObject({ pixAddressKey: "52998224725", externalReference: `cia:${REQ}` });
  });
  it("a trilha é gravada ANTES de o dinheiro sair", async () => {
    let before: unknown[] = [];
    asaasOk((m, u) => { if (m === "POST" && u.endsWith("/v3/transfers")) before = h.audit.map((a) => a["action"]); return null; });
    await asaas.runCreateAsaasTransfer(transfer(), ctx);
    expect(before).toEqual(["asaas.transfer_requested"]);
  });
  it("saldo insuficiente ou consulta sem resposta: nada é pago", async () => {
    asaasOk((_m, u) => (u.includes("/finance/balance") ? { status: 200, body: { balance: 10 } } : null));
    await expect(asaas.runCreateAsaasTransfer(transfer(), ctx)).rejects.toThrow("não cobre");
    asaasOk((_m, u) => (u.includes("/finance/balance") ? "timeout" : null));
    await expect(asaas.runCreateAsaasTransfer(transfer(), ctx)).rejects.toThrow("nada foi transferido");
    expect(posts("/v3/transfers")).toHaveLength(0);
  });
  it("sem resposta no envio: não repete sozinho e continua em conferência se o Asaas não mostrar", async () => {
    asaasOk((m, u) => (m === "POST" && u.endsWith("/v3/transfers") ? "timeout" : m === "GET" && u.includes("/v3/transfers?") ? { status: 200, body: { data: [], hasMore: false } } : null));
    await expect(asaas.runCreateAsaasTransfer(transfer(), ctx)).rejects.toThrow("Em conferência");
    expect(await asaas.runCheckAsaasMovement({ kind: "transfer", id: REQ }, ctx)).toEqual({ found: false, status: "UNKNOWN" });
    expect(posts("/v3/transfers")).toHaveLength(1);
  });
  it("conta sem chave própria nunca usa a chave da empresa", async () => {
    vi.stubEnv("ASAAS_API_KEY", "chave-da-empresa");
    expect(await asaasServer.asaasKeyFor(OTHER)).toBeNull();
    vi.unstubAllEnvs();
  });
  it("chave Pix precisa combinar com o tipo", () => {
    expect(() => transfer({ pixKey: "11111111111" })).toThrow();
    expect(() => transfer({ pixKeyType: "EMAIL", pixKey: "nao-e-email" })).toThrow();
    expect(asaas.normalizePixKey("EMAIL", "A@B.com")).toBe("a@b.com");
  });
});

describe("Asaas: avisos fora de ordem", () => {
  it.each([
    ["RECEIVED", "PAYMENT_OVERDUE", "OVERDUE", "RECEIVED"],
    ["RECEIVED", "PAYMENT_CONFIRMED", "CONFIRMED", "RECEIVED"],
    ["PENDING", "PAYMENT_RECEIVED", "RECEIVED", "RECEIVED"],
    ["RECEIVED", "PAYMENT_DELETED", null, "RECEIVED"],
    ["PENDING", "PAYMENT_DELETED", null, "DELETED"],
    ["DELETED", "PAYMENT_UPDATED", "PENDING", "DELETED"],
    ["DELETED", "PAYMENT_RESTORED", "PENDING", "PENDING"],
    ["REFUNDED", "PAYMENT_RECEIVED", "RECEIVED", "REFUNDED"],
  ])("cobrança %s + %s (%s) = %s", (now, event, incoming, next) => expect(asaasServer.nextChargeStatus(now, event, incoming)).toBe(next));
  it.each([["DONE", "PENDING", "DONE"], ["FAILED", "DONE", "FAILED"], ["BANK_PROCESSING", "PENDING", "BANK_PROCESSING"], ["PENDING", "DONE", "DONE"]])("pagamento %s + %s = %s", (now, incoming, next) =>
    expect(asaasServer.nextTransferStatus(now, incoming)).toBe(next));
  it("aviso repetido não duplica linha nem anotação na ficha", async () => {
    asaasOk();
    await asaas.runCreateAsaasCharge(charge(), ctx);
    const notes = t("stakeholder_events").length;
    const event = { id: "evt_1", event: "PAYMENT_RECEIVED", payment: { id: "pay_1", status: "RECEIVED", customer: "cus_1", value: 150.5, externalReference: `cia:${REQ}` } };
    await asaasServer.applyAsaasEvent(OWNER, event);
    await asaasServer.applyAsaasEvent(OWNER, event);
    expect(t("asaas_charges")).toHaveLength(1);
    expect(t("asaas_charges")[0]).toMatchObject({ status: "RECEIVED", payload: { conciergeia: { payer_name: "Maria Limpezas" } } });
    expect(t("stakeholder_events")).toHaveLength(notes + 1);
  });
});

describe("ClickSign: contratos", () => {
  const KEY = "55555555-5555-4555-8555-555555555555";
  const SIGNER = "66666666-6666-4666-8666-666666666666";
  const contract = (over: Row = {}) =>
    contracts.parseUploadAndSendClicksignDocument({
      requestId: REQ, fileName: "Contrato.pdf", pdfBase64: Buffer.from("%PDF-1.4 teste").toString("base64"), stakeholderType: "provider", stakeholderId: PARTY, deadlineAt: future(30),
      signers: [{ name: "Maria Silva", email: "maria@exemplo.com", documentation: "529.982.247-25" }], ...over,
    });
  const ok = (fail?: (m: string, u: string) => boolean) => {
    h.reply = (m, u) => {
      if (fail?.(m, u)) return { status: 422, body: { errors: ["detalhe interno"] } };
      if (u.includes("/api/v1/documents") && m === "POST") return { status: 201, body: { document: { key: KEY, status: "running", campo_novo: 7 } } };
      if (u.includes("/api/v1/signers")) return { status: 201, body: { signer: { key: SIGNER } } };
      if (u.includes("/api/v1/lists")) return { status: 201, body: { list: { request_signature_key: "rk" } } };
      return { status: 200, body: { document: { key: KEY, status: "running" } } };
    };
  };
  it("envia, avisa o signatário e registra; repetir não cria outro contrato", async () => {
    ok();
    expect(await contracts.runUploadAndSendClicksignDocument(contract(), ctx)).toMatchObject({ id: REQ, status: "running", replayed: false, notNotified: [] });
    expect((await contracts.runUploadAndSendClicksignDocument(contract(), ctx)).replayed).toBe(true);
    expect(posts("/api/v1/documents")).toHaveLength(1);
    expect(posts("/api/v1/notifications")).toHaveLength(1);
    expect(h.audit.map((a) => a["action"])).toEqual(["clicksign.document_sent"]);
  });
  it("falha no signatário desfaz o contrato: ninguém recebe documento pela metade", async () => {
    ok((_m, u) => u.includes("/api/v1/signers"));
    const err = await contracts.runUploadAndSendClicksignDocument(contract(), ctx).catch((e: Error) => e.message);
    expect(err).not.toContain("detalhe interno");
    expect(h.calls.some((c) => c.method === "PATCH" && c.url.includes(`${KEY}/cancel`))).toBe(true);
    expect(t("clicksign_documents")).toHaveLength(0);
    expect(posts("/api/v1/notifications")).toHaveLength(0);
  });
  it("cancelar exige motivo, respeita a conta e não cancela contrato assinado", async () => {
    ok();
    t("clicksign_documents").push({ id: REQ, account_owner_id: OWNER, document_key: KEY, name: "C.pdf", status: "running", signers: [] });
    expect(() => contracts.parseCancelClicksignDocument({ id: REQ, reason: " " })).toThrow();
    await expect(contracts.runCancelClicksignDocument({ id: REQ, reason: "engano" }, otherCtx)).rejects.toThrow("não encontrado");
    await contracts.runCancelClicksignDocument({ id: REQ, reason: "engano" }, ctx);
    expect(t("clicksign_documents")[0]).toMatchObject({ status: "canceled", cancellation_reason: "engano", canceled_by: OWNER });
    t("clicksign_documents")[0]!.status = "closed";
    await expect(contracts.runCancelClicksignDocument({ id: REQ, reason: "engano" }, ctx)).rejects.toThrow("já foi assinado");
  });
  it("recusa o que o ClickSign não aceita antes de enviar", () => {
    const s = { name: "Maria Silva", email: "a@b.com" };
    for (const bad of [{ pdfBase64: Buffer.from("texto").toString("base64") }, { deadlineAt: future(120) }, { deadlineAt: future(-1) }, { signers: [] }, { signers: [s, s] }, { signers: [{ ...s, auth: "whatsapp" }] }, { signers: [{ ...s, documentation: "11222333000181" }] }])
      expect(() => contract(bad), JSON.stringify(bad).slice(0, 60)).toThrow();
  });
});

describe("Airbnb: pedido de alteração", () => {
  const RES = "77777777-7777-4777-8777-777777777777";
  const LIVE = "88888888-8888-4888-8888-888888888888";
  const decided = (status: string) => ({ data: { id: LIVE, attributes: { event: "alteration_request", payload: { status } } } });
  beforeEach(() => {
    vi.stubEnv("CHANNEX_API_KEY", "k");
    t("property_reservations").push({ id: RES, external_uid: "bk1", source: "channex", checkin_date: "2027-01-10", checkout_date: "2027-01-12", properties: { owner_id: OWNER } });
    t("channex_raw_records").push({ entity_type: "webhook:alteration_request", channex_property_id: "p1", payload: { payload: { bms: { booking_id: "bk1" } } } });
    h.reply = (m) => (m === "GET" ? { status: 200, body: { data: [{ id: LIVE, attributes: { event: "alteration_request", payload: { bms: { booking_id: "bk1", arrival_date: "2027-01-11", departure_date: "2027-01-13", occ_adults: 2, occ_children: 0, occ_infants: 0 } } } }, { id: "x", attributes: { event: "alteration_request", payload: { bms: { booking_id: "outra" } } } }] } } : { status: 200, body: decided("DECLINED") });
  });
  it("mostra só o pedido desta reserva e responde pelo caminho oficial, com trilha", async () => {
    expect((await alteration.runListReservationAlterations({ reservationId: RES }, ctx)).requests).toEqual([{ requestId: LIVE, checkin: "2027-01-11", checkout: "2027-01-13", guests: 2 }]);
    await alteration.runResolveReservationAlteration({ reservationId: RES, requestId: LIVE, decision: "decline" }, ctx);
    expect(posts(`/live_feed/${LIVE}/resolve`)[0]!.body).toEqual({ resolution: { accept: "decline" } });
    expect(h.audit[0]).toMatchObject({ action: "reservation.alteration_decline", record_id: RES });
  });
  it("resposta sem a decisão: relê o pedido e só então confirma", async () => {
    const list = h.reply;
    h.reply = (m, url, body) => (m === "POST" ? { status: 200, body: {} } : url.endsWith(LIVE) ? { status: 200, body: decided("ACCEPTED") } : list(m, url, body));
    expect(await alteration.runResolveReservationAlteration({ reservationId: RES, requestId: LIVE, decision: "accept" }, ctx)).toEqual({ ok: true, decision: "accept" });
  });
  it.each([
    ["CANCELED", "já tinha sido respondido", "other"],
    ["", "ainda não confirmou", "unknown"],
  ])("decisão %s no Airbnb não vira sucesso", async (status, message, result) => {
    const list = h.reply;
    h.reply = (m, url, body) => (m === "POST" || url.endsWith(LIVE) ? { status: 200, body: decided(status) } : list(m, url, body));
    await expect(alteration.runResolveReservationAlteration({ reservationId: RES, requestId: LIVE, decision: "accept" }, ctx)).rejects.toThrow(message);
    expect(h.audit[0]).toMatchObject({ metadata: { result } });
  });
  it("outra conta e pedido de outra reserva são negados sem responder nada", async () => {
    await expect(alteration.runResolveReservationAlteration({ reservationId: RES, requestId: LIVE, decision: "accept" }, otherCtx)).rejects.toThrow("permissão");
    await expect(alteration.runResolveReservationAlteration({ reservationId: RES, requestId: PARTY, decision: "accept" }, ctx)).rejects.toThrow("já foi respondido");
    expect(posts("/resolve")).toHaveLength(0);
  });
  it("o cartão aparece só enquanto o último aviso está em aberto", () => {
    const open = { sender_type: "system", content: alterationRequestNote({ checkin: null, checkout: null, occupancy: null }, {}, false) };
    const done = { sender_type: "system", content: alterationRequestNote({ checkin: null, checkout: null, occupancy: null }, {}, true) };
    expect(hasOpenAlteration([open])).toBe(true);
    expect(hasOpenAlteration([open, done])).toBe(false);
    expect(hasOpenAlteration([{ ...open, sender_type: "guest" }])).toBe(false);
  });
});

describe("Google Agenda: operação espelhada", () => {
  const row = (over: Row = {}) => ({ logId: PARTY, reservationId: REQ, date: "2027-01-10", guestName: "Ana", guestPhone: "+5545999990000", reservationCode: "HMABC", propertyName: "Casa 1", propertyAddress: "Rua A", standardTime: "15:00", ...over }) as never;
  const build = (over: Row = {}) => mirror.buildMirrorEvents({ checkins: [], checkouts: [], manual: [], providers: new Map(), site: "https://x", ...over });
  it("leva hóspede, telefone e link da reserva; saída gera também a limpeza com o prestador", () => {
    const [ci] = build({ checkins: [row()] });
    expect(ci!.event.description).toContain("+5545999990000");
    expect(ci!.event.description).toContain("details/HMABC");
    const out = build({ checkouts: [row()], providers: new Map([[REQ, "Maria"]]) });
    expect(out.map((e) => e.type)).toEqual(["checkout", "cleaning"]);
    expect(out[1]!.event.summary).toContain("Maria");
  });
  it("sem horário conhecido vira dia inteiro, e a mesma estadia repetida vira um evento", () => {
    const e = build({ checkins: [row({ standardTime: null }), row({ standardTime: null })] });
    expect(e).toHaveLength(1);
    expect(e[0]!.event).toMatchObject({ start: "2027-01-10", end: "2027-01-11" });
  });
  it("o id do evento é sempre o mesmo e muda por conta", () => {
    expect(mirror.mirrorEventId(OWNER, "checkin", REQ)).toBe(mirror.mirrorEventId(OWNER, "checkin", REQ));
    expect(mirror.mirrorEventId(OWNER, "checkin", REQ)).not.toBe(mirror.mirrorEventId(OTHER, "checkin", REQ));
    expect(mirror.mirrorEventId(OWNER, "checkin", REQ)).toMatch(/^cia[0-9a-v]+$/);
  });
});

describe("Cofre bruto: elasticidade", () => {
  it("campo novo entra sozinho no conteúdo e no catálogo, com a data em que apareceu", async () => {
    await raw.saveIntegrationRawRecord(OWNER, "fornecedor_futuro", "item", "1", { a: 1 });
    await raw.saveIntegrationRawRecord(OWNER, "fornecedor_futuro", "item", "1", { a: 1, novo: { profundo: [{ z: true }] } });
    const rows = t("integration_raw_records");
    expect(rows.filter((r) => r.entity_type === "item")).toHaveLength(1);
    expect(Object.keys(rows.find((r) => r.entity_type === "_schema")!.payload.fields)).toEqual(["a", "novo.profundo[].z"]);
  });
  it("esconde segredos e nada mais; falha do banco não derruba a ação", async () => {
    expect(raw.cleanPayload({ access_token: "s", nested: [{ senha: "x", valor: 2 }], nome: "a\u0000b" })).toEqual({ access_token: "[oculto]", nested: [{ senha: "[oculto]", valor: 2 }], nome: "ab" });
    const boom = vi.spyOn(supabaseAdmin, "from").mockImplementation(() => { throw new Error("fora do ar"); });
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await raw.saveIntegrationRawRecord(OWNER, "asaas", "x", "1", {})).toBe(false);
    boom.mockRestore();
    quiet.mockRestore();
  });
  it("contas não se misturam", async () => {
    await raw.saveIntegrationRawRecord(OWNER, "asaas", "x", "1", { de: "A" });
    await raw.saveIntegrationRawRecord(OTHER, "asaas", "x", "1", { de: "B" });
    expect(t("integration_raw_records").filter((r) => r.entity_type === "x").map((r) => r.payload.de)).toEqual(["A", "B"]);
  });
});

describe("Avisos por fornecedor", () => {
  const req = (provider: string, body: string, headers: Record<string, string>, owner = OWNER) => receiveAccountWebhook(provider, new Request(`https://x/api/public/webhooks/${provider}?o=${owner}`, { method: "POST", body, headers }));
  const body = JSON.stringify({ id: "evt_2", event: "TRANSFER_DONE", transfer: { id: "tra_7", status: "DONE", value: 5 } });
  it("aceita o código certo e aplica o aviso", async () => {
    asaasOk();
    expect((await req("asaas", body, { "asaas-access-token": "segredo-asaas" })).status).toBe(200);
    expect(t("asaas_transfers")[0]).toMatchObject({ asaas_transfer_id: "tra_7", status: "DONE", account_owner_id: OWNER });
    expect(t("host_integration_credentials")[0]!.webhook_last_event_at).toBeTruthy();
  });
  it("código errado, ausente ou conta sem conexão: mesma negativa, com rastro e sem efeito", async () => {
    const attempts: Array<[Record<string, string>, string]> = [[{ "asaas-access-token": "errado" }, OWNER], [{}, OWNER], [{ "asaas-access-token": "segredo-asaas" }, OTHER]];
    for (const [headers, owner] of attempts) expect((await req("asaas", body, headers, owner)).status).toBe(401);
    expect(h.security).toHaveLength(3);
    expect(t("asaas_transfers")).toHaveLength(0);
  });
  it("ClickSign confere a assinatura do conteúdo", async () => {
    const cs = JSON.stringify({ event: { name: "sign" }, document: { key: "k1", status: "running" } });
    const sig = `sha256=${createHmac("sha256", "segredo-cs").update(cs).digest("hex")}`;
    expect((await req("clicksign", cs, { "content-hmac": sig })).status).toBe(200);
    expect((await req("clicksign", `${cs} `, { "content-hmac": sig })).status).toBe(401);
  });
  it("fornecedor desconhecido ou com porta própria não entra por aqui", async () => {
    for (const p of ["inexistente", "focus_nfe", "gcal", "channex", "__proto__"]) expect((await req(p, "{}", {})).status, p).toBe(404);
  });
});

describe("Contrato universal", () => {
  it("todo adaptador cumpre o contrato e recusa ação desconhecida", async () => {
    for (const [id, a] of Object.entries(INTEGRATIONS)) {
      expect(a.id).toBe(id);
      for (const m of ["testConnection", "sync", "handleWebhook", "executeAction"] as const) expect(typeof a[m], `${id}.${m}`).toBe("function");
      for (const load of Object.values(a.actions)) expect(await load()).toMatchObject({ parse: expect.any(Function), run: expect.any(Function) });
      await expect(a.executeAction(ctx, "constructor", {})).rejects.toThrow("não existe");
    }
    expect(integrationById("toString")).toBeNull();
  });
  it("todo fornecedor gravado no cofre tem adaptador, e ação externa nova passa pela trilha", () => {
    const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? (/__tests__|node_modules|generated/.test(f) ? [] : files(p)) : /\.tsx?$/.test(f) ? [p] : []; });
    const code = files(resolve(__dirname, "../..")).map((p) => readFileSync(p, "utf8"));
    const used = new Set(code.flatMap((c) => [...c.matchAll(/saveIntegrationRawRecords?\(\s*[\w.]+,\s*"([a-z_]+)"/g)].map((m) => m[1]!)));
    expect([...used].sort()).toEqual(expect.arrayContaining(["asaas", "clicksign", "focus_nfe"]));
    for (const p of used) expect(integrationById(p), p).not.toBeNull();
    for (const f of ["asaas.functions.ts", "clicksign-contracts.functions.ts", "google-calendar.functions.ts", "reservation-alteration.functions.ts", "fiscal/service.server.ts"])
      expect(readFileSync(resolve(__dirname, "..", f), "utf8"), f).toContain("writeAuditLog(");
  });
  it("só a recusa clara do fornecedor permite tentar de novo", () => {
    expect([400, 401, 404, 422, 429].map((s) => new ProviderError("x", kindOfStatus(s), s).nothingHappened)).toEqual([true, true, true, true, true]);
    expect([408, 409, 500, 502, 504].map((s) => new ProviderError("x", kindOfStatus(s), s).nothingHappened)).toEqual([false, false, false, false, false]);
  });
});

describe("Cancelar NFS-e", () => {
  const DOC = "55555555-5555-4555-8555-555555555555";
  const NOTE_REF = "cia-nota-1";
  const WHY = "Serviço lançado em duplicidade";
  /** As rotinas do banco, no mínimo que importa aqui: quem muda cada estado. */
  const rpc = async (fn: string, p: Row) => {
    const op = () => t("fiscal_operations").find((o) => o["id"] === p["p_operation"]) as Row;
    const doc = () => t("fiscal_documents").find((d) => d["id"] === DOC) as Row;
    if (fn === "fiscal_operation_create") {
      const id = crypto.randomUUID();
      t("fiscal_operations").push({ id, owner_id: p["p_owner"], company_id: p["p_company"], document_id: p["p_document"], kind: p["p_kind"], payload: p["p_payload"], payload_hash: "hash", ref: "cia-da-operacao", state: "awaiting_authorization", created_by: p["p_created_by"] });
      doc()["status"] = "cancel_requested";
      return { data: id, error: null };
    }
    if (fn === "fiscal_authorization_issue") return { data: "auth", error: null };
    if (fn === "fiscal_attempt_plan") return { data: p["p_operation"], error: null };
    if (fn === "fiscal_attempt_mark_sent") { (t("fiscal_operations").find((o) => o["id"] === p["p_attempt"]) as Row)["state"] = "in_flight"; return { data: { ok: true }, error: null }; }
    if (fn === "fiscal_document_apply_query" && p["p_result"] === "cancelled") { op()["state"] = "completed"; doc()["status"] = "cancelled"; }
    return { data: null, error: null };
  };
  const db = { from: (table: string) => supabaseAdmin.from(table as never), rpc } as never;
  const provider = (cancel: { status: number; body: unknown } | "timeout", query: { status: number; body: unknown } = { status: 200, body: { status: "autorizado" } }) =>
    vi.fn(async (_url: string, init: { method: string }) => {
      const r = init.method === "DELETE" ? cancel : query;
      if (r === "timeout") throw new Error("socket hang up");
      return { status: r.status, text: async () => JSON.stringify(r.body) };
    });
  const deletes = (f: ReturnType<typeof provider>) => f.mock.calls.filter(([, i]) => i.method === "DELETE");
  const run = async (f: ReturnType<typeof provider>, owner = OWNER) => {
    const s = await import("@/lib/fiscal/service.server");
    return s.runCancelNfse(db, owner, owner, { documentId: DOC, justification: WHY }, f as never);
  };
  beforeEach(() => {
    vi.stubEnv("FISCAL_AUTH_SIGNING_KEY", "k".repeat(40));
    vi.stubEnv("FOCUSNFE_API", "token-de-teste");
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    h.tables["fiscal_documents"] = [{ id: DOC, owner_id: OWNER, company_id: "emp", direction: "issued", document_kind: "nfse", status: "authorized", ref: NOTE_REF }];
    h.tables["fiscal_companies"] = [{ id: "emp", owner_id: OWNER, connection_id: "con" }];
    h.tables["fiscal_provider_connections"] = [{ id: "con", owner_id: null, environment: "production", status: "active", secret_ref: null }];
    h.tables["fiscal_operations"] = [];
  });

  it("confirmado: cancela pela referência da nota e guarda quem, quando e por quê", async () => {
    const f = provider({ status: 200, body: { status: "cancelado" } }, { status: 200, body: { status: "cancelado" } });
    expect((await run(f)).state).toBe("cancelled");
    expect(deletes(f)).toHaveLength(1);
    expect(deletes(f)[0]![0]).toContain(NOTE_REF);
    expect(t("fiscal_documents")[0]).toMatchObject({ status: "cancelled", canceled_by: OWNER, cancellation_justification: WHY });
    expect(h.audit.filter((a) => a["action"] === "fiscal.nfse_cancel")).toHaveLength(1);
    expect((await run(f)).state).toBe("cancelled");
    expect(deletes(f)).toHaveLength(1);
  });
  it("recusado pela prefeitura: a nota volta a valer", async () => {
    const f = provider({ status: 422, body: { status: "erro_cancelamento", mensagem: "detalhe interno" } });
    const r = await run(f);
    expect(r.state).toBe("refused");
    expect(r.message).not.toContain("detalhe interno");
    expect(t("fiscal_documents")[0]).toMatchObject({ status: "authorized" });
    expect(t("fiscal_documents")[0]!["canceled_at"]).toBeUndefined();
  });
  it("sem resposta: fica em confirmação e não envia de novo", async () => {
    const f = provider("timeout");
    expect((await run(f)).state).toBe("confirming");
    expect((await run(f)).state).toBe("confirming");
    expect(deletes(f)).toHaveLength(1);
    expect(t("fiscal_documents")[0]).toMatchObject({ status: "cancel_requested" });
  });
  it("nota de outra conta não é encontrada e nada sai", async () => {
    const f = provider({ status: 200, body: {} });
    await expect(run(f, OTHER)).rejects.toThrow("não encontrada");
    expect(f).not.toHaveBeenCalled();
  });
  it("a justificativa tem de 15 a 255 caracteres", async () => {
    const { parseCancelNfse } = await import("@/lib/fiscal/fiscal.functions");
    const p = (justification: string) => () => parseCancelNfse({ documentId: DOC, justification });
    expect(p("a".repeat(14))).toThrow();
    expect(p("a".repeat(256))).toThrow();
    expect(p("a".repeat(15))).not.toThrow();
    expect(p("a".repeat(255))).not.toThrow();
  });
});
