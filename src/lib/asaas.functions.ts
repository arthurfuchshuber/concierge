import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { z } from "zod";
import type { ScreenContext } from "@/lib/screen-routine";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isValidCNPJ, isValidCPF } from "@/lib/masks";

/**
 * COBRAR E PAGAR PELO ASAAS (Fase 59, 22/12/2026).
 *
 * Regras que valem para todo dinheiro daqui:
 *  - a conta é sempre a de quem age (`userId`) e a chave é a dela;
 *  - `requestId` (gerado na tela) é o id da linha, gravada ANTES da chamada externa: repetir o mesmo pedido devolve o que
 *    já existe e nunca chama o Asaas de novo;
 *  - sem resposta do Asaas, a linha fica "em conferência" (`UNKNOWN`). Nada é repetido sozinho: `checkAsaasMovement` ou o
 *    aviso do Asaas resolve pela nossa referência (`cia:<id>`).
 */
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const money = z.number().positive("Informe um valor maior que zero").max(1_000_000, "Valor acima do limite").refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, "Use até duas casas decimais");
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe uma data válida").refine((v) => !Number.isNaN(Date.parse(`${v}T12:00:00Z`)) && new Date(`${v}T12:00:00Z`).toISOString().startsWith(v), "Informe uma data válida").refine((v) => v >= today(), "A data não pode ter passado");
const digits = (v: string) => v.replace(/\D/g, "");
const taxId = z.string().transform(digits).refine((v) => isValidCPF(v) || isValidCNPJ(v), "Informe um CPF ou CNPJ válido");
const phone = z.string().transform((v) => digits(v).replace(/^55(?=\d{10,11}$)/, "")).refine((v) => v === "" || /^\d{10,11}$/.test(v), "Informe o telefone com DDD");

export const PIX_KEY_TYPES = ["CPF", "CNPJ", "EMAIL", "PHONE", "EVP"] as const;
export type PixKeyType = (typeof PIX_KEY_TYPES)[number];

/** Chave Pix no formato do Asaas, ou `null` quando não combina com o tipo. */
export function normalizePixKey(type: PixKeyType, raw: string): string | null {
  const v = raw.trim();
  if (type === "CPF") return isValidCPF(digits(v)) ? digits(v) : null;
  if (type === "CNPJ") return isValidCNPJ(digits(v)) ? digits(v) : null;
  if (type === "EMAIL") return z.string().email().safeParse(v).success ? v.toLowerCase() : null;
  if (type === "PHONE") {
    const d = digits(v).replace(/^55(?=\d{10,11}$)/, "");
    return /^\d{10,11}$/.test(d) ? d : null;
  }
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) ? v.toLowerCase() : null;
}

/**
 * A chave Pix de um pagamento precisa ser a do cadastro de quem recebe (24/12/2026): CPF/CNPJ igual ao documento da ficha,
 * os outros tipos iguais à chave salva nela. `key` já chega normalizada. Vale para o Asaas e para o BTG Pactual.
 */
export function assertPixKeyOfParty(type: PixKeyType, key: string, party: { doc: string | null; pix_key: string | null; pix_key_type: string | null }): void {
  if (type === "CPF" || type === "CNPJ") {
    if (digits(key) !== digits(party.doc ?? "")) throw new Error("A chave Pix informada não coincide com o CPF/CNPJ cadastrado na ficha.");
    return;
  }
  const plain = (v: string) => (normalizePixKey(type, v) ?? v).toLowerCase().trim();
  const saved = String(party.pix_key ?? "").trim();
  // O tipo também confere: um CPF salvo na ficha tem 11 números e poderia passar por telefone de outra pessoa.
  const sameType = !party.pix_key_type || party.pix_key_type === type;
  if (!saved || !sameType || plain(key) !== plain(saved)) throw new Error("A chave Pix não confere com o cadastro deste proprietário/prestador. Atualize a chave na ficha antes de realizar o pagamento.");
}

export const parseCreateAsaasCharge = (raw: unknown) =>
  z
    .object({
      requestId: z.string().uuid(),
      stakeholderType: z.enum(["owner", "provider"]).optional(),
      stakeholderId: z.string().uuid().optional(),
      customer: z.object({ name: z.string().trim().min(3, "Informe o nome").max(120), taxId, email: z.string().trim().toLowerCase().email("Informe um e-mail válido").optional(), phone: phone.optional() }).optional(),
      propertyId: z.string().uuid().optional(),
      reservationId: z.string().uuid().optional(),
      billingType: z.enum(["UNDEFINED", "PIX", "BOLETO", "CREDIT_CARD"]).default("UNDEFINED"),
      value: money,
      dueDate: day,
      description: z.string().trim().max(500).default(""),
    })
    .refine((d) => !!d.stakeholderId === !!d.stakeholderType, { message: "Informe o tipo do cadastro", path: ["stakeholderType"] })
    .refine((d) => !!d.stakeholderId !== !!d.customer, { message: "Escolha um cadastro ou informe quem vai pagar", path: ["customer"] })
    .parse(raw);

export const parseCreateAsaasTransfer = (raw: unknown) =>
  z
    .object({
      requestId: z.string().uuid(),
      stakeholderType: z.enum(["owner", "provider"]),
      stakeholderId: z.string().uuid(),
      value: money,
      pixKeyType: z.enum(PIX_KEY_TYPES),
      pixKey: z.string().trim().min(5).max(120),
      scheduleDate: day.optional(),
      description: z.string().trim().max(140).default(""),
    })
    .transform((d, ctx) => {
      const pixKey = normalizePixKey(d.pixKeyType, d.pixKey);
      if (pixKey) return { ...d, pixKey };
      ctx.addIssue({ code: "custom", message: "A chave Pix não combina com o tipo escolhido", path: ["pixKey"] });
      return z.NEVER;
    })
    .parse(raw);

export const parseCancelAsaasCharge = (raw: unknown) => z.object({ id: z.string().uuid(), reason: z.string().trim().min(5, "Conte o motivo do cancelamento").max(300) }).parse(raw);
export const parseCheckAsaasMovement = (raw: unknown) => z.object({ kind: z.enum(["charge", "transfer"]), id: z.string().uuid() }).parse(raw);
export const parseListAsaasMovements = (raw: unknown) => z.object({ limit: z.number().int().min(1).max(200).default(50) }).parse(raw ?? {});

export const createAsaasCharge = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(parseCreateAsaasCharge).handler(async ({ data, context }) => runCreateAsaasCharge(data, context));
export const cancelAsaasCharge = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(parseCancelAsaasCharge).handler(async ({ data, context }) => runCancelAsaasCharge(data, context));
export const createAsaasTransfer = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(parseCreateAsaasTransfer).handler(async ({ data, context }) => runCreateAsaasTransfer(data, context));
export const checkAsaasMovement = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(parseCheckAsaasMovement).handler(async ({ data, context }) => runCheckAsaasMovement(data, context));
export const listAsaasMovements = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).inputValidator(parseListAsaasMovements).handler(async ({ data, context }) => runListAsaasMovements(data, context));

type Row = Record<string, unknown>;
const adminDb = createServerOnlyFn(async () => (await import("@/integrations/supabase/client.server")).supabaseAdmin);
const authorize = createServerOnlyFn(async (userId: string) => {
  const { enforce } = await import("@/lib/permissions/permission.enforce.server");
  await enforce(userId, "integracoes.write", {});
  // Da EMPRESA (28/12/2026): esta integração grava na conta de quem age, então só o titular a conecta e opera.
  // Quem é só da equipe cairia numa conexão "pessoal" que a empresa não enxerga; sócio entra quando a rotina resolver a conta.
  const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
  const { COMPANY_OWNER_ONLY_MESSAGE } = await import("@/lib/account-management.server");
  if ((await resolveAuthorizedAccountOwnerId(await adminDb(), userId, null)) !== userId) throw new Error(COMPANY_OWNER_ONLY_MESSAGE);
});
const audit = createServerOnlyFn(async (userId: string, action: string, table: string, id: string, metadata: Row) => {
  const { writeAuditLog } = await import("@/lib/audit-log.server");
  await writeAuditLog("asaas", { action, user_id: userId, table_name: table, record_id: id, metadata: { provider: "asaas", ...metadata } });
});
const UNSURE = "O Asaas demorou a responder. Não repita o pedido: ele aparece na lista como Em conferência. Toque em Conferir para ver se foi feito.";

const loadParty = createServerOnlyFn(async (userId: string, type: "owner" | "provider", id: string) => {
  const { data } = await (await adminDb())
    .from(type === "owner" ? "property_owners" : "service_providers")
    .select("id, name, doc, email, phone, pix_key, pix_key_type")
    .eq("id", id)
    .eq("account_owner_id", userId)
    .maybeSingle();
  if (!data) throw new Error("Cadastro não encontrado.");
  return data;
});

/** Cliente do Asaas pelo CPF/CNPJ; cria se ainda não existir. Repetir não duplica. */
const resolveCustomer = createServerOnlyFn(async (userId: string, key: string, who: { name: string; taxId: string; email?: string | null; phone?: string | null; ref: string }) => {
  const { asaasCall } = await import("@/lib/asaas.server");
  const { saveIntegrationRawRecord } = await import("@/lib/integration-raw.server");
  const found = await asaasCall(key, "GET", `/v3/customers?cpfCnpj=${who.taxId}&limit=10`);
  const existing = (Array.isArray(found["data"]) ? (found["data"] as Row[]) : []).find((c) => !c["deleted"]);
  const customer = existing ?? (await asaasCall(key, "POST", "/v3/customers", {
    name: who.name,
    cpfCnpj: who.taxId,
    ...(who.email ? { email: who.email } : {}),
    ...(who.phone ? { mobilePhone: who.phone } : {}),
    externalReference: who.ref,
    // Os avisos automáticos do Asaas podem ter custo: o titular liga lá se quiser.
    notificationDisabled: true,
  }));
  if (!customer["id"]) throw new Error("customer_without_id");
  await saveIntegrationRawRecord(userId, "asaas", "customer", String(customer["id"]), customer);
  return String(customer["id"]);
});

const chargeView = (r: Row) => ({
  id: String(r["id"]), status: String(r["status"]), billingType: String(r["billing_type"]), value: Number(r["value"]), dueDate: String(r["due_date"]),
  description: (r["description"] as string | null) ?? null, invoiceUrl: (r["invoice_url"] as string | null) ?? null, bankSlipUrl: (r["bank_slip_url"] as string | null) ?? null,
  pixCopyPaste: (r["pix_copy_paste"] as string | null) ?? null, pixQrCode: (r["pix_qr_code"] as string | null) ?? null, createdAt: String(r["created_at"]),
  payerName: ((r["payload"] as { conciergeia?: { payer_name?: string } } | null)?.conciergeia?.payer_name) ?? null,
});
const transferView = (r: Row) => ({
  id: String(r["id"]), status: String(r["status"]), value: Number(r["value"]), pixKey: (r["pix_key"] as string | null) ?? null, pixKeyType: (r["pix_key_type"] as string | null) ?? null,
  scheduleDate: (r["schedule_date"] as string | null) ?? null, stakeholderType: (r["stakeholder_type"] as string | null) ?? null, stakeholderId: (r["stakeholder_id"] as string | null) ?? null,
  payeeName: ((r["payload"] as { conciergeia?: { payee_name?: string } } | null)?.conciergeia?.payee_name) ?? null,
  /** O Asaas pode exigir que o titular aprove a saída no aplicativo deles. */
  needsApproval: (r["payload"] as { authorized?: boolean } | null)?.authorized === false && r["status"] === "PENDING", createdAt: String(r["created_at"]),
});

const loadMovement = createServerOnlyFn(async (userId: string, kind: "charge" | "transfer", id: string) => {
  const { data, error } = await (await adminDb()).from(kind === "charge" ? "asaas_charges" : "asaas_transfers").select("*").eq("id", id).eq("account_owner_id", userId).maybeSingle();
  if (error) throw new Error("Não foi possível abrir este registro. Tente novamente.");
  if (!data) throw new Error(kind === "charge" ? "Cobrança não encontrada." : "Transferência não encontrada.");
  return data as Row;
});

export const runCreateAsaasCharge = createServerOnlyFn(async (data: ReturnType<typeof parseCreateAsaasCharge>, context: ScreenContext) => {
  const { userId } = context;
  await authorize(userId);
  const db = await adminDb();
  const { data: prior } = await db.from("asaas_charges").select("id").eq("id", data.requestId).eq("account_owner_id", userId).maybeSingle();
  if (prior) return { charge: chargeView(await loadMovement(userId, "charge", data.requestId)), replayed: true };

  const asaas = await import("@/lib/asaas.server");
  const { ProviderError, providerMessage } = await import("@/lib/provider-http.server");
  let payer: { name: string; taxId: string; email?: string | null; phone?: string | null };
  if (data.customer) payer = data.customer;
  else {
    const p = await loadParty(userId, data.stakeholderType!, data.stakeholderId!);
    const doc = digits(p.doc ?? "");
    if (!isValidCPF(doc) && !isValidCNPJ(doc)) throw new Error("Complete o CPF ou CNPJ no cadastro antes de cobrar.");
    payer = { name: p.name, taxId: doc, email: p.email, phone: p.phone ? digits(p.phone) : null };
  }
  if (data.propertyId) {
    const { data: ok } = await db.from("properties").select("id").eq("id", data.propertyId).eq("owner_id", userId).maybeSingle();
    if (!ok) throw new Error("Imóvel não encontrado.");
  }
  if (data.reservationId) {
    const { data: ok } = await db.from("property_reservations").select("id, properties!inner(owner_id)").eq("id", data.reservationId).eq("properties.owner_id", userId).maybeSingle();
    if (!ok) throw new Error("Reserva não encontrada.");
  }
  const key = await asaas.requireAsaasKey(userId);
  let customer: string;
  try {
    customer = await resolveCustomer(userId, key, { ...payer, ref: data.stakeholderId ? `cia:${data.stakeholderType}:${data.stakeholderId}` : `cia:payer:${data.requestId}` });
  } catch (e) {
    throw new Error(e instanceof ProviderError && e.kind === "unknown" ? "O Asaas demorou a responder e nenhuma cobrança foi criada. Tente novamente." : providerMessage(e, "Asaas", "criar a cobrança"));
  }
  const ours = { conciergeia: { stakeholder_type: data.stakeholderType ?? null, stakeholder_id: data.stakeholderId ?? null, payer_name: payer.name } };
  const { error: reserveError } = await db.from("asaas_charges").insert({
    id: data.requestId, account_owner_id: userId, asaas_payment_id: `pend_${data.requestId}`, customer_id: customer, billing_type: data.billingType,
    value: data.value, due_date: data.dueDate, description: data.description || null, status: "CREATING", property_id: data.propertyId ?? null, reservation_id: data.reservationId ?? null, payload: ours,
  });
  if (reserveError?.code === "23505") return { charge: chargeView(await loadMovement(userId, "charge", data.requestId)), replayed: true };
  if (reserveError) throw new Error("Não foi possível registrar a cobrança. Tente novamente.");

  let created: Record<string, unknown>;
  try {
    created = await asaas.asaasCall(key, "POST", "/v3/payments", {
      customer, billingType: data.billingType, value: data.value, dueDate: data.dueDate, description: data.description || undefined, externalReference: `cia:${data.requestId}`,
    });
    if (!created["id"]) throw new ProviderError("Asaas", "unknown", null);
  } catch (e) {
    const safe = e instanceof ProviderError && e.nothingHappened;
    await db.from("asaas_charges").update({ status: safe ? "FAILED" : "UNKNOWN", updated_at: new Date().toISOString() }).eq("id", data.requestId).eq("account_owner_id", userId).eq("status", "CREATING");
    await audit(userId, "asaas.charge_create_failed", "asaas_charges", data.requestId, { value: data.value, reason: e instanceof ProviderError ? e.kind : "internal" });
    throw new Error(safe ? providerMessage(e, "Asaas", "criar a cobrança") : UNSURE);
  }
  const { saveIntegrationRawRecord } = await import("@/lib/integration-raw.server");
  await saveIntegrationRawRecord(userId, "asaas", "payment", String(created["id"]), created);
  await asaas.applyAsaasMovement(userId, "charge", "CREATED_HERE", created);
  if (data.billingType === "PIX" || data.billingType === "UNDEFINED") {
    try {
      const pix = await asaas.asaasCall(key, "GET", `/v3/payments/${encodeURIComponent(String(created["id"]))}/pixQrCode`);
      await db.from("asaas_charges").update({ pix_copy_paste: (pix["payload"] as string) ?? null, pix_qr_code: (pix["encodedImage"] as string) ?? null }).eq("id", data.requestId).eq("account_owner_id", userId);
    } catch {
      /* silent — the charge exists and its payment link still offers Pix */
    }
  }
  await audit(userId, "asaas.charge_created", "asaas_charges", data.requestId, { asaas_payment_id: created["id"], value: data.value, billing_type: data.billingType, due_date: data.dueDate, ...ours.conciergeia });
  await asaas.stakeholderNote(userId, { type: data.stakeholderType, id: data.stakeholderId }, `Cobrança de ${brl(data.value)} criada, com vencimento em ${brDate(data.dueDate)}.`, { record_id: data.requestId, status: "PENDING" }, userId);
  return { charge: chargeView(await loadMovement(userId, "charge", data.requestId)), replayed: false };
});

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const brDate = (d: string) => d.split("-").reverse().join("/");

/** Cancela uma cobrança que ainda não foi paga. Devolver dinheiro recebido é estorno, e não sai por aqui. */
export const runCancelAsaasCharge = createServerOnlyFn(async (data: ReturnType<typeof parseCancelAsaasCharge>, context: ScreenContext) => {
  const { userId } = context;
  await authorize(userId);
  let row = await loadMovement(userId, "charge", data.id);
  if (row["status"] === "DELETED") return { charge: chargeView(row), replayed: true };
  if (["CREATING", "UNKNOWN", "FAILED"].includes(String(row["status"]))) throw new Error("Esta cobrança não foi confirmada no Asaas. Toque em Conferir antes de cancelar.");
  const asaas = await import("@/lib/asaas.server");
  const { providerMessage } = await import("@/lib/provider-http.server");
  const key = await asaas.requireAsaasKey(userId);
  const path = `/v3/payments/${encodeURIComponent(String(row["asaas_payment_id"]))}`;
  try {
    // Confere agora no Asaas: a pessoa pode ter pago há um minuto.
    const live = await asaas.asaasCall(key, "GET", path);
    if (live["id"]) await asaas.applyAsaasMovement(userId, "charge", "LOOKUP", live, { trusted: true });
    row = await loadMovement(userId, "charge", data.id);
    if (row["status"] !== "DELETED") {
      if (!["PENDING", "OVERDUE"].includes(String(row["status"]))) throw new Error("already_paid");
      await asaas.asaasCall(key, "DELETE", path);
    }
  } catch (e) {
    if (e instanceof Error && e.message === "already_paid") throw new Error("Esta cobrança já foi paga ou está em análise e não pode ser cancelada. Para devolver o valor, faça o estorno no Asaas.");
    throw new Error(providerMessage(e, "Asaas", "cancelar a cobrança"));
  }
  const { error } = await (await adminDb()).from("asaas_charges").update({ status: "DELETED", updated_at: new Date().toISOString() }).eq("id", data.id).eq("account_owner_id", userId);
  await audit(userId, "asaas.charge_canceled", "asaas_charges", data.id, { asaas_payment_id: row["asaas_payment_id"], value: row["value"], reason: data.reason });
  const ours = (row["payload"] as { conciergeia?: Row } | null)?.conciergeia;
  await asaas.stakeholderNote(userId, { type: ours?.["stakeholder_type"], id: ours?.["stakeholder_id"] }, `Cobrança de ${brl(Number(row["value"]))} cancelada. Motivo: ${data.reason}`, { record_id: data.id, status: "DELETED" }, userId);
  if (error) throw new Error("A cobrança foi cancelada no Asaas, mas a lista não foi atualizada. Toque em Conferir.");
  return { charge: chargeView(await loadMovement(userId, "charge", data.id)), replayed: false };
});

/** Paga por Pix um proprietário ou prestador cadastrado. */
export const runCreateAsaasTransfer = createServerOnlyFn(async (data: ReturnType<typeof parseCreateAsaasTransfer>, context: ScreenContext) => {
  const { userId } = context;
  await authorize(userId);
  const db = await adminDb();
  const { data: prior } = await db.from("asaas_transfers").select("id").eq("id", data.requestId).eq("account_owner_id", userId).maybeSingle();
  if (prior) return { transfer: transferView(await loadMovement(userId, "transfer", data.requestId)), replayed: true };
  const party = await loadParty(userId, data.stakeholderType, data.stakeholderId);
  assertPixKeyOfParty(data.pixKeyType, data.pixKey, party);
  const asaas = await import("@/lib/asaas.server");
  const { ProviderError, providerMessage } = await import("@/lib/provider-http.server");
  const key = await asaas.requireAsaasKey(userId);
  if (!data.scheduleDate || data.scheduleDate === today()) {
    let balance: number;
    try {
      balance = Number((await asaas.asaasCall(key, "GET", "/v3/finance/balance"))["balance"]);
    } catch (e) {
      throw new Error(e instanceof ProviderError && e.kind === "unknown" ? "O Asaas demorou a responder e nada foi transferido. Tente novamente." : providerMessage(e, "Asaas", "fazer a transferência"));
    }
    if (balance < data.value) throw new Error("O saldo no Asaas não cobre esta transferência.");
  }
  const { error: reserveError } = await db.from("asaas_transfers").insert({
    id: data.requestId, account_owner_id: userId, asaas_transfer_id: `pend_${data.requestId}`, value: data.value, operation_type: "PIX", pix_key: data.pixKey, pix_key_type: data.pixKeyType,
    schedule_date: data.scheduleDate ?? null, status: "CREATING", stakeholder_type: data.stakeholderType, stakeholder_id: data.stakeholderId, authorized_by: userId, payload: { conciergeia: { payee_name: party.name } },
  });
  if (reserveError?.code === "23505") return { transfer: transferView(await loadMovement(userId, "transfer", data.requestId)), replayed: true };
  if (reserveError) throw new Error("Não foi possível registrar a transferência. Nada foi pago.");
  // Trilha ANTES do dinheiro sair: quem autorizou, quanto e para quem.
  await audit(userId, "asaas.transfer_requested", "asaas_transfers", data.requestId, { value: data.value, pix_key_type: data.pixKeyType, stakeholder_type: data.stakeholderType, stakeholder_id: data.stakeholderId, schedule_date: data.scheduleDate ?? null });
  let created: Record<string, unknown>;
  try {
    created = await asaas.asaasCall(key, "POST", "/v3/transfers", {
      value: data.value, operationType: "PIX", pixAddressKey: data.pixKey, pixAddressKeyType: data.pixKeyType, description: data.description || undefined,
      ...(data.scheduleDate && data.scheduleDate !== today() ? { scheduleDate: data.scheduleDate } : {}), externalReference: `cia:${data.requestId}`,
    });
    if (!created["id"]) throw new ProviderError("Asaas", "unknown", null);
  } catch (e) {
    const safe = e instanceof ProviderError && e.nothingHappened;
    await db.from("asaas_transfers").update({ status: safe ? "FAILED" : "UNKNOWN" }).eq("id", data.requestId).eq("account_owner_id", userId).eq("status", "CREATING");
    await audit(userId, "asaas.transfer_failed", "asaas_transfers", data.requestId, { value: data.value, reason: e instanceof ProviderError ? e.kind : "internal" });
    throw new Error(safe ? providerMessage(e, "Asaas", "fazer a transferência") : UNSURE);
  }
  const { saveIntegrationRawRecord } = await import("@/lib/integration-raw.server");
  await saveIntegrationRawRecord(userId, "asaas", "transfer", String(created["id"]), created);
  await asaas.applyAsaasMovement(userId, "transfer", "CREATED_HERE", created);
  await audit(userId, "asaas.transfer_created", "asaas_transfers", data.requestId, { asaas_transfer_id: created["id"], value: data.value, status: created["status"] ?? null });
  await asaas.stakeholderNote(userId, { type: data.stakeholderType, id: data.stakeholderId }, `Transferência de ${brl(data.value)} por Pix enviada ao Asaas.`, { record_id: data.requestId, status: created["status"] ?? null }, userId);
  return { transfer: transferView(await loadMovement(userId, "transfer", data.requestId)), replayed: false };
});

/** Pergunta ao Asaas a situação real. Resolve o "em conferência" sem criar nada. */
export const runCheckAsaasMovement = createServerOnlyFn(async (data: ReturnType<typeof parseCheckAsaasMovement>, context: ScreenContext) => {
  const { userId } = context;
  await authorize(userId);
  const row = await loadMovement(userId, data.kind, data.id);
  const asaas = await import("@/lib/asaas.server");
  const { providerMessage } = await import("@/lib/provider-http.server");
  const key = await asaas.requireAsaasKey(userId);
  const remoteId = String(row[data.kind === "charge" ? "asaas_payment_id" : "asaas_transfer_id"]);
  const base = data.kind === "charge" ? "/v3/payments" : "/v3/transfers";
  let live: Record<string, unknown> | null = null;
  try {
    if (!remoteId.startsWith("pend_")) live = await asaas.asaasCall(key, "GET", `${base}/${encodeURIComponent(remoteId)}`);
    else {
      const ref = `cia:${data.id}`;
      const from = new Date(Date.parse(String(row["created_at"])) - 86_400_000).toISOString().slice(0, 10);
      // Transferências não têm busca pela referência: percorre as do período e compara aqui.
      const query = data.kind === "charge" ? `externalReference=${encodeURIComponent(ref)}` : `dateCreated[ge]=${from}`;
      for (let offset = 0; offset < 2_000 && !live; offset += 100) {
        const page = await asaas.asaasCall(key, "GET", `${base}?${query}&limit=100&offset=${offset}`);
        live = (Array.isArray(page["data"]) ? (page["data"] as Row[]) : []).find((r) => r["externalReference"] === ref) ?? null;
        if (!page["hasMore"]) break;
      }
    }
  } catch (e) {
    throw new Error(providerMessage(e, "Asaas", "conferir a situação"));
  }
  if (live?.["id"]) await asaas.applyAsaasMovement(userId, data.kind, "LOOKUP", live, { trusted: true });
  const after = await loadMovement(userId, data.kind, data.id);
  // Não achar NÃO prova que não aconteceu: continua em conferência, e a tela diz isso.
  return { found: !!live?.["id"], status: String(after["status"]) };
});

export const runListAsaasMovements = createServerOnlyFn(async (data: ReturnType<typeof parseListAsaasMovements>, context: ScreenContext) => {
  const db = await adminDb();
  const [c, t] = await Promise.all([
    db.from("asaas_charges").select("*").eq("account_owner_id", context.userId).order("created_at", { ascending: false }).limit(data.limit),
    db.from("asaas_transfers").select("*").eq("account_owner_id", context.userId).order("created_at", { ascending: false }).limit(data.limit),
  ]);
  if (c.error || t.error) throw new Error("Não foi possível carregar as movimentações. Tente novamente.");
  return { charges: (c.data ?? []).map((r) => chargeView(r)), transfers: (t.data ?? []).map((r) => transferView(r)) };
});

// ── Conexão ──────────────────────────────────────────────────────────────────

export const getMyAsaasConfig = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { asaasKeyFor, asaasIds } = await import("@/lib/asaas.server");
  const db = await adminDb();
  const [{ data: cred }, { data: item }, key] = await Promise.all([
    db.from("host_integration_credentials").select("status, webhook_secret, webhook_last_event_at").eq("owner_id", context.userId).eq("provider", "asaas").maybeSingle(),
    db.from("malvo_items").select("deleted_at").eq("malvo_item_id", asaasIds(context.userId).item).maybeSingle(),
    asaasKeyFor(context.userId),
  ]);
  return { connected: !!key && !item?.deleted_at, hasOwnKey: !!cred, webhookActive: !!cred?.webhook_secret, lastEventAt: cred?.webhook_last_event_at ?? null };
});

const WEBHOOK_EVENTS = [
  "PAYMENT_CREATED", "PAYMENT_UPDATED", "PAYMENT_CONFIRMED", "PAYMENT_RECEIVED", "PAYMENT_OVERDUE", "PAYMENT_DELETED", "PAYMENT_RESTORED", "PAYMENT_REFUNDED", "PAYMENT_RECEIVED_IN_CASH_UNDONE",
  "TRANSFER_CREATED", "TRANSFER_PENDING", "TRANSFER_IN_BANK_PROCESSING", "TRANSFER_DONE", "TRANSFER_FAILED", "TRANSFER_CANCELLED",
];

/** Conecta: confere a chave, guarda cifrada, cadastra os avisos automáticos no Asaas e traz o extrato uma vez. */
export const saveMyAsaasConfig = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) => z.object({ apiKey: z.string().trim().min(20, "Cole a chave completa").max(500) }).parse(raw))
  .handler(async ({ data, context }) => {
    const { userId } = context;
    await authorize(userId);
    const asaas = await import("@/lib/asaas.server");
    const { providerMessage } = await import("@/lib/provider-http.server");
    try {
      await asaas.asaasCall(data.apiKey, "GET", "/v3/finance/balance");
    } catch (e) {
      throw new Error(providerMessage(e, "Asaas", "conferir a chave"));
    }
    const { encryptToken } = await import("@/lib/whatsapp.server");
    const { randomBytes } = await import("node:crypto");
    const db = await adminDb();
    const token = randomBytes(24).toString("hex");
    const now = new Date().toISOString();
    const { error } = await db.from("host_integration_credentials").upsert(
      { owner_id: userId, provider: "asaas", environment: "production", status: "active", api_token_encrypted: encryptToken(data.apiKey), webhook_secret: token, last_verified_at: now, last_error: null },
      { onConflict: "owner_id,provider" },
    );
    if (error) throw new Error("Não foi possível guardar a conexão. Tente novamente.");

    const { siteUrl } = await import("@/lib/site-url");
    const url = `${siteUrl()}/api/public/asaas-webhook?o=${userId}`;
    let webhook = false;
    try {
      const { data: user } = await db.auth.admin.getUserById(userId);
      const hook = { name: "ConciergeIA", url, email: user.user?.email, enabled: true, interrupted: false, authToken: token, sendType: "SEQUENTIALLY", events: WEBHOOK_EVENTS };
      const list = await asaas.asaasCall(data.apiKey, "GET", "/v3/webhooks?limit=100");
      const mine = (Array.isArray(list["data"]) ? (list["data"] as Row[]) : []).find((w) => w["url"] === url);
      await asaas.asaasCall(data.apiKey, mine ? "PUT" : "POST", mine ? `/v3/webhooks/${encodeURIComponent(String(mine["id"]))}` : "/v3/webhooks", hook);
      webhook = true;
    } catch {
      /* silent — automatic registration is reported and the person gets the manual address */
    }
    let synced = true;
    try {
      await asaas.syncAsaas({ full: true, owner: userId, activate: true });
    } catch (e) {
      synced = false;
      console.error("[asaas] carga inicial incompleta", e instanceof Error ? e.message : "erro");
    }
    const { auditIntegration } = await import("@/lib/audit/platform.server");
    await auditIntegration("integration_connected", { userId, integration: "asaas", description: "Asaas conectado à conta.", metadata: { webhook, synced } });
    // Endereço e código só saem quando o cadastro automático falhou, uma única vez e só para quem conectou.
    return { ok: true, synced, webhook, manual: webhook ? null : { url, token } };
  });
