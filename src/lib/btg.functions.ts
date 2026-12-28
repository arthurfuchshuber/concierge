import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { z } from "zod";
import type { ScreenContext } from "@/lib/screen-routine";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { PIX_KEY_TYPES, assertPixKeyOfParty, normalizePixKey } from "@/lib/asaas.functions";
import { isValidCNPJ, isValidCPF } from "@/lib/masks";

/**
 * COBRAR, PAGAR E DEVOLVER PELO BTG PACTUAL EMPRESAS (Fase 60, 23/12/2026).
 *
 * As mesmas regras de dinheiro do Asaas: a conta é a de quem age; `requestId` é o id da linha, gravada ANTES da chamada ao
 * banco; repetir o pedido devolve o que já existe; sem resposta, fica "em conferência" (`UNKNOWN`) e nada é reenviado
 * sozinho. A devolução de Pix é uma saída como as outras (`btg_transfers`, tipo `PIX_REVERSAL`) e só marca a cobrança
 * depois que o banco confirma.
 */
export const BTG_LIMITS = { value: 1_000_000, daysAfterDue: 365, finePercent: 10, interestPercent: 10 } as const;
/** Prazo do Banco Central para devolver um Pix recebido. */
const PIX_REFUND_DAYS = 90;

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const digits = (v: string) => v.replace(/\D/g, "");
const twoPlaces = (v: number) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6;
const money = z.number().positive("Informe um valor maior que zero").max(BTG_LIMITS.value, "Valor acima do limite").refine(twoPlaces, "Use até duas casas decimais");
const percent = (max: number) => z.number().min(0).max(max, `O máximo é ${max}%`).refine(twoPlaces, "Use até duas casas decimais").default(0);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe uma data válida").refine((v) => !Number.isNaN(Date.parse(`${v}T12:00:00Z`)) && new Date(`${v}T12:00:00Z`).toISOString().startsWith(v), "Informe uma data válida").refine((v) => v >= today(), "A data não pode ter passado");
const line = (label: string, max: number) => z.string().trim().min(1, `Informe ${label}`).max(max);
const reason = z.string().trim().max(300).optional();

const payer = z.object({
  name: z.string().trim().min(3, "Informe o nome de quem vai pagar").max(120),
  taxId: z.string().transform(digits).refine((v) => isValidCPF(v) || isValidCNPJ(v), "Informe um CPF ou CNPJ válido"),
  email: z.string().trim().toLowerCase().email("Informe um e-mail válido").optional(),
  phone: z.string().transform((v) => digits(v).replace(/^55(?=\d{10,11}$)/, "")).refine((v) => /^\d{10,11}$/.test(v), "Informe o telefone com DDD").optional(),
  postalCode: z.string().transform(digits).refine((v) => v.length === 8, "Informe o CEP com 8 números"),
  street: line("a rua", 120),
  number: line("o número", 20),
  complement: z.string().trim().max(60).optional(),
  neighborhood: line("o bairro", 80),
  city: line("a cidade", 80),
  state: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, "Informe a sigla do estado"),
});

export const parseCreateBtgCharge = (raw: unknown) =>
  z
    .object({
      requestId: z.string().uuid(),
      billingType: z.enum(["BOLEPIX", "BOLETO", "PIX"]).default("BOLEPIX"),
      value: money,
      dueDate: day,
      /** Dias em que ainda dá para pagar depois do vencimento. */
      daysAfterDue: z.number().int().min(0).max(BTG_LIMITS.daysAfterDue).default(30),
      finePercent: percent(BTG_LIMITS.finePercent),
      interestPercentMonthly: percent(BTG_LIMITS.interestPercent),
      discountValue: money.optional(),
      discountDate: day.optional(),
      description: z.string().trim().max(140).default(""),
      payer,
      propertyId: z.string().uuid().optional(),
      reservationId: z.string().uuid().optional(),
      stakeholderType: z.enum(["owner", "provider"]).optional(),
      stakeholderId: z.string().uuid().optional(),
    })
    .refine((d) => !!d.stakeholderId === !!d.stakeholderType, { message: "Informe o tipo do cadastro", path: ["stakeholderType"] })
    .refine((d) => !!d.discountValue === !!d.discountDate, { message: "Informe o valor e a data do desconto", path: ["discountDate"] })
    .refine((d) => !d.discountValue || (d.discountValue < d.value && d.discountDate! <= d.dueDate), { message: "O desconto precisa ser menor que o valor e valer até o vencimento", path: ["discountValue"] })
    .parse(raw);

export const parseExtendBtgChargeDueDate = (raw: unknown) => z.object({ chargeId: z.string().uuid(), newDueDate: day }).parse(raw);
export const parseCancelBtgCharge = (raw: unknown) => z.object({ chargeId: z.string().uuid(), reason }).parse(raw);
export const parseRefundBtgPix = (raw: unknown) => z.object({ requestId: z.string().uuid(), chargeId: z.string().uuid(), amount: money.optional(), reason }).parse(raw);

/** Boleto comum (47 números na linha digitável) ou conta de consumo e tributo (48 números; o código de barras começa com 8). */
export function billKind(raw: string): { type: "BANKSLIP" | "UTILITIES"; field: "digitableLine" | "barcode"; code: string } | null {
  const code = digits(raw);
  const utility = code.startsWith("8");
  if (code.length === 48 && utility) return { type: "UTILITIES", field: "digitableLine", code };
  if (code.length === 47 && !utility) return { type: "BANKSLIP", field: "digitableLine", code };
  if (code.length === 44) return { type: utility ? "UTILITIES" : "BANKSLIP", field: "barcode", code };
  return null;
}
const billCode = z.string().max(120).refine((v) => billKind(v) !== null, "Confira o código do boleto: faltam ou sobram números");

const outgoing = { requestId: z.string().uuid(), value: money, scheduleDate: day.optional(), description: z.string().trim().max(140).default(""), propertyId: z.string().uuid().optional() };
const party = { stakeholderType: z.enum(["owner", "provider"]), stakeholderId: z.string().uuid() };
export const parseCreateBtgTransfer = (raw: unknown) =>
  z
    .discriminatedUnion("type", [
      z.object({ type: z.literal("PIX"), ...outgoing, ...party, pixKeyType: z.enum(PIX_KEY_TYPES), pixKey: z.string().trim().min(5).max(120) }),
      z.object({
        type: z.literal("TED"), ...outgoing, ...party,
        bankCode: z.string().transform(digits).refine((v) => v.length === 3, "Informe o código do banco com 3 números"),
        branch: z.string().transform(digits).refine((v) => /^\d{1,5}$/.test(v), "Informe a agência"),
        account: z.string().trim().transform((v) => v.replace(/[^\dXx]/g, "").toUpperCase()).refine((v) => /^\d{2,19}[\dX]$/.test(v), "Informe a conta com o dígito"),
        /** CC conta corrente, PP poupança, PG conta de pagamento. */
        accountType: z.enum(["CC", "PP", "PG"]).default("CC"),
      }),
      z.object({ type: z.literal("BOLETO"), ...outgoing, code: billCode }),
    ])
    .transform((d, ctx) => {
      if (d.type !== "PIX") return d;
      const pixKey = normalizePixKey(d.pixKeyType, d.pixKey);
      if (pixKey) return { ...d, pixKey };
      ctx.addIssue({ code: "custom", message: "A chave Pix não combina com o tipo escolhido", path: ["pixKey"] });
      return z.NEVER;
    })
    .parse(raw);

export const parseLookupBtgBill = (raw: unknown) => z.object({ code: billCode }).parse(raw);
export const parseCheckBtgMovement = (raw: unknown) => z.object({ kind: z.enum(["charge", "transfer"]), id: z.string().uuid() }).parse(raw);
export const parseListBtgMovements = (raw: unknown) => z.object({ limit: z.number().int().min(1).max(200).default(50) }).parse(raw ?? {});
export const parseListBtgReservations = (raw: unknown) => z.object({ propertyId: z.string().uuid() }).parse(raw);
export const parseSyncBtgBankData = (raw: unknown) => z.object({}).parse(raw ?? {});
export const parseDisconnectBtg = (raw: unknown) => z.object({}).parse(raw ?? {});

export const syncBtgBankData = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(parseSyncBtgBankData).handler(async ({ data, context }) => runSyncBtgBankData(data, context));
export const createBtgCharge = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(parseCreateBtgCharge).handler(async ({ data, context }) => runCreateBtgCharge(data, context));
export const extendBtgChargeDueDate = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(parseExtendBtgChargeDueDate).handler(async ({ data, context }) => runExtendBtgChargeDueDate(data, context));
export const cancelBtgCharge = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(parseCancelBtgCharge).handler(async ({ data, context }) => runCancelBtgCharge(data, context));
export const refundBtgPix = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(parseRefundBtgPix).handler(async ({ data, context }) => runRefundBtgPix(data, context));
export const createBtgTransfer = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(parseCreateBtgTransfer).handler(async ({ data, context }) => runCreateBtgTransfer(data, context));
export const lookupBtgBill = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(parseLookupBtgBill).handler(async ({ data, context }) => runLookupBtgBill(data, context));
export const checkBtgMovement = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(parseCheckBtgMovement).handler(async ({ data, context }) => runCheckBtgMovement(data, context));
export const listBtgMovements = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).inputValidator(parseListBtgMovements).handler(async ({ data, context }) => runListBtgMovements(data, context));
export const listBtgReservations = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).inputValidator(parseListBtgReservations).handler(async ({ data, context }) => runListBtgReservations(data, context));
export const disconnectBtg = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(parseDisconnectBtg).handler(async ({ data, context }) => runDisconnectBtg(data, context));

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
  await writeAuditLog("btg", { action, user_id: userId, table_name: table, record_id: id, metadata: { provider: "btg", ...metadata } });
});
const UNSURE = "O BTG Pactual demorou a responder. Não repita o pedido: ele aparece na lista como Em conferência. Toque em Conferir para ver se foi feito.";
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const brDate = (d: string) => d.split("-").reverse().join("/");
const obj = (v: unknown): Row => (v && typeof v === "object" && !Array.isArray(v) ? (v as Row) : {});
const str = (v: unknown) => (typeof v === "string" && v ? v : null);
const amountOf = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const ours = (r: Row) => obj(obj(r["raw_payload"])["conciergeia"]);

const chargeView = (r: Row) => ({
  id: String(r["id"]), status: String(r["status"]), billingType: String(r["billing_type"]), value: Number(r["value"]), dueDate: String(r["due_date"]), previousDueDate: str(r["previous_due_date"]), description: str(r["description"]),
  payerName: str(r["payer_name"]), digitableLine: str(r["digitable_line"]), barcode: str(r["barcode"]), pixCopyPaste: str(r["pix_copy_paste"]),
  paidAt: str(r["paid_at"]), paidAmount: amountOf(r["paid_amount"]), feeAmount: amountOf(r["fee_amount"]), netAmount: amountOf(r["net_amount"]), refundedAmount: Number(r["refunded_amount"] ?? 0),
  /** Só o Pix pode ser devolvido por aqui; boleto pago no código de barras não tem comprovante de Pix. */
  refundable: ["PAID", "PARTIALLY_REFUNDED"].includes(String(r["status"])) && !!r["end_to_end_id"],
  propertyId: str(r["property_id"]), reservationId: str(r["reservation_id"]), test: ours(r)["environment"] === "sandbox", createdAt: String(r["created_at"]),
});
const transferView = (r: Row) => ({
  id: String(r["id"]), status: String(r["status"]), type: String(r["operation_type"]), value: Number(r["value"]), recipientName: str(r["recipient_name"]), pixKey: str(r["pix_key"]), scheduleDate: str(r["schedule_date"]),
  digitableLine: str(r["digitable_line"]), description: str(r["description"]), stakeholderType: str(r["stakeholder_type"]), stakeholderId: str(r["stakeholder_id"]), propertyId: str(r["property_id"]), confirmedAt: str(r["confirmed_at"]),
  chargeId: str(ours(r)["charge_id"]),
  /** O BTG pode exigir que alguém da empresa aprove a saída no aplicativo deles. */
  needsApproval: r["status"] === "PENDING" && ours(r)["needs_approval"] === true,
  test: ours(r)["environment"] === "sandbox", createdAt: String(r["created_at"]),
});

const loadRow = createServerOnlyFn(async (userId: string, kind: "charge" | "transfer", id: string) => {
  const { data, error } = await (await adminDb()).from(kind === "charge" ? "btg_charges" : "btg_transfers").select("*").eq("id", id).eq("account_owner_id", userId).maybeSingle();
  if (error) throw new Error("Não foi possível abrir este registro. Tente novamente.");
  if (!data) throw new Error(kind === "charge" ? "Cobrança não encontrada." : "Pagamento não encontrado.");
  return data as Row;
});
const priorRow = createServerOnlyFn(async (userId: string, table: "btg_charges" | "btg_transfers", id: string) => {
  const { data, error } = await (await adminDb()).from(table).select("id").eq("id", id).eq("account_owner_id", userId).maybeSingle();
  if (error) throw new Error("Não foi possível conferir este pedido. Tente novamente.");
  return !!data;
});

const loadParty = createServerOnlyFn(async (userId: string, type: "owner" | "provider", id: string) => {
  const { data } = await (await adminDb()).from(type === "owner" ? "property_owners" : "service_providers").select("id, name, doc, pix_key, pix_key_type").eq("id", id).eq("account_owner_id", userId).maybeSingle();
  if (!data) throw new Error("Cadastro não encontrado.");
  return data;
});
const requireOwnPlaces = createServerOnlyFn(async (userId: string, propertyId?: string, reservationId?: string) => {
  const db = await adminDb();
  if (propertyId) {
    const { data } = await db.from("properties").select("id").eq("id", propertyId).eq("owner_id", userId).maybeSingle();
    if (!data) throw new Error("Imóvel não encontrado.");
  }
  if (reservationId) {
    const { data } = await db.from("property_reservations").select("id, property_id, properties!inner(owner_id)").eq("id", reservationId).eq("properties.owner_id", userId).maybeSingle();
    if (!data) throw new Error("Reserva não encontrada.");
    if (propertyId && data.property_id !== propertyId) throw new Error("Esta reserva é de outro imóvel.");
  }
});

export const runSyncBtgBankData = createServerOnlyFn(async (_data: ReturnType<typeof parseSyncBtgBankData>, context: ScreenContext) => {
  await authorize(context.userId);
  const { btgMessage, syncBtg } = await import("@/lib/btg.server");
  try {
    const { saved, balance } = await syncBtg(context.userId, { days: 30 });
    await audit(context.userId, "btg.synced", "btg_accounts", context.userId, { transactions: saved });
    return { ok: true, transactions: saved, balance };
  } catch (e) {
    throw new Error(btgMessage(e, "atualizar as contas"));
  }
});

const BILLING: Record<"BOLEPIX" | "BOLETO" | "PIX", string> = { BOLEPIX: "BANKSLIP_QRCODE", BOLETO: "BANKSLIP", PIX: "DUE_DATE_QRCODE" };

export const runCreateBtgCharge = createServerOnlyFn(async (data: ReturnType<typeof parseCreateBtgCharge>, context: ScreenContext) => {
  const { userId } = context;
  await authorize(userId);
  const id = data.requestId;
  const replay = async () => ({ charge: chargeView(await loadRow(userId, "charge", id)), replayed: true });
  if (await priorRow(userId, "btg_charges", id)) return replay();
  await requireOwnPlaces(userId, data.propertyId, data.reservationId);
  if (data.stakeholderId) await loadParty(userId, data.stakeholderType!, data.stakeholderId);
  const btg = await import("@/lib/btg.server");
  const { ProviderError } = await import("@/lib/provider-http.server");
  let conn: Awaited<ReturnType<typeof btg.requireBtg>>;
  try {
    conn = await btg.requireBtg(userId);
  } catch (e) {
    throw new Error(btg.btgMessage(e, "criar a cobrança"));
  }
  const db = await adminDb();
  const p = data.payer;
  const company = p.taxId.length === 14;
  const expiration = addDays(data.dueDate, data.daysAfterDue);
  const own = { conciergeia: { environment: conn.environment, stakeholder_type: data.stakeholderType ?? null, stakeholder_id: data.stakeholderId ?? null, created_by: userId } };
  const { error } = await db.from("btg_charges").insert({
    id, account_owner_id: userId, btg_charge_id: `pend_${id}`, txid: btg.btgTxId(id), status: "CREATING", billing_type: data.billingType, value: data.value, due_date: data.dueDate, expiration_date: expiration, days_after_due_date: data.daysAfterDue,
    fine_percent: data.finePercent, interest_percent_monthly: data.interestPercentMonthly, discount_value: data.discountValue ?? 0, discount_date: data.discountDate ?? null, description: data.description || null,
    property_id: data.propertyId ?? null, reservation_id: data.reservationId ?? null, stakeholder_id: data.stakeholderType === "provider" ? data.stakeholderId! : null,
    payer_name: p.name, payer_document: p.taxId, payer_document_type: company ? "CNPJ" : "CPF", payer_email: p.email ?? null, payer_phone: p.phone ?? null, payer_street: p.street, payer_number: p.number, payer_complement: p.complement || null,
    payer_neighborhood: p.neighborhood, payer_city: p.city, payer_state: p.state, payer_postal_code: p.postalCode, raw_payload: own,
  });
  if (error?.code === "23505") return replay();
  if (error) throw new Error("Não foi possível registrar a cobrança. Tente novamente.");

  const late = addDays(data.dueDate, 1);
  const slip = data.billingType !== "PIX";
  let created: Row;
  try {
    created = await btg.btgCall(conn, "POST", "/banking/collections", {
      type: BILLING[data.billingType], amount: data.value, dueDate: data.dueDate, overDueDate: expiration, ...(data.description ? { description: data.description } : {}),
      payer: {
        name: p.name, taxId: p.taxId, personType: company ? "J" : "F", ...(p.email ? { email: p.email } : {}),
        ...(p.phone ? { phoneNumber: `+55(${p.phone.slice(0, 2)})${p.phone.slice(2, -4)}-${p.phone.slice(-4)}` } : {}),
        address: { street: p.street, number: p.number, ...(p.complement ? { complement: p.complement } : {}), neighborhood: p.neighborhood, city: p.city, state: p.state, zipCode: p.postalCode },
      },
      interest: data.interestPercentMonthly && data.daysAfterDue ? { type: "PERCENTAGE_PER_MONTH", value: data.interestPercentMonthly, startDate: late } : { type: "NOT_APPLICABLE" },
      fine: data.finePercent && data.daysAfterDue ? { type: "PERCENTAGE", value: data.finePercent, startDate: late } : { type: "NOT_APPLICABLE" },
      ...(data.discountValue ? { discounts: [{ type: "FIXED_VALUE", value: data.discountValue, limitDate: data.discountDate }] } : {}),
      account: { branch: conn.tokens.branch ?? "50", number: conn.tokens.number },
      tags: { conciergeia: id },
      detail: { ...(slip ? { documentNumber: btg.btgTxId(id).slice(0, 10).toUpperCase(), correlationId: id } : {}), ...(data.billingType !== "BOLETO" ? { txId: btg.btgTxId(id) } : {}) },
    });
    if (!str(created["collectionId"])) throw new ProviderError("BTG Pactual", "unknown", null);
  } catch (e) {
    const safe = !(e instanceof ProviderError) || e.nothingHappened;
    await db.from("btg_charges").update({ status: safe ? "FAILED" : "UNKNOWN", updated_at: new Date().toISOString() }).eq("id", id).eq("account_owner_id", userId).eq("status", "CREATING");
    await audit(userId, "btg.charge_create_failed", "btg_charges", id, { value: data.value, reason: e instanceof ProviderError ? e.kind : "internal" });
    throw new Error(safe ? btg.btgMessage(e, "criar a cobrança") : UNSURE);
  }
  const { saveIntegrationRawRecord } = await import("@/lib/integration-raw.server");
  await saveIntegrationRawRecord(userId, "btg", "collection", String(created["collectionId"]), created);
  await btg.applyBtgCharge(userId, conn.environment, asOurs(conn.environment, id, created));
  await audit(userId, "btg.charge_created", "btg_charges", id, { btg_charge_id: created["collectionId"], value: data.value, billing_type: data.billingType, due_date: data.dueDate, environment: conn.environment });
  if (conn.environment === "production") await btg.btgNote(userId, { type: data.stakeholderType, id: data.stakeholderId }, `Cobrança de ${brl(data.value)} criada, com vencimento em ${brDate(data.dueDate)}.`, { record_id: id, status: "PENDING" }, userId);
  return { charge: chargeView(await loadRow(userId, "charge", id)), replayed: false };
});

/** No ambiente de testes o banco devolve sempre o mesmo id: cada registro de teste guarda o seu. */
function asOurs(environment: "sandbox" | "production", id: string, remote: Row): Row {
  if (environment === "production") return remote;
  return {
    ...remote, ...(remote["paymentId"] || remote["batchId"] ? { paymentId: `teste_${id}`, tags: { externalId: id } } : {}),
    ...(remote["collectionId"] ? { collectionId: `teste_${id}`, detail: { ...obj(remote["detail"]), correlationId: id, txId: id.replace(/-/g, "") } } : {}),
  };
}

/** Situação de agora no banco, antes de mexer numa cobrança: a pessoa pode ter pago há um minuto. */
const openCharge = createServerOnlyFn(async (userId: string, chargeId: string, what: string) => {
  const row = await loadRow(userId, "charge", chargeId);
  if (["CREATING", "UNKNOWN", "FAILED"].includes(String(row["status"]))) throw new Error("Esta cobrança não foi confirmada no BTG Pactual. Toque em Conferir primeiro.");
  const btg = await import("@/lib/btg.server");
  try {
    const conn = await btg.requireBtg(userId);
    if (!btg.sameEnvironment(row, conn.environment)) throw new Error("Esta cobrança foi criada em outro ambiente do BTG Pactual.");
    const live = await btg.fetchBtgCharge(conn, String(row["btg_charge_id"]));
    if (conn.environment === "production") await btg.applyBtgCharge(userId, conn.environment, live);
    return { btg, conn, live, row: await loadRow(userId, "charge", chargeId) };
  } catch (e) {
    throw new Error(btg.btgMessage(e, what));
  }
});

export const runExtendBtgChargeDueDate = createServerOnlyFn(async (data: ReturnType<typeof parseExtendBtgChargeDueDate>, context: ScreenContext) => {
  const { userId } = context;
  await authorize(userId);
  const before = await loadRow(userId, "charge", data.chargeId);
  if (before["due_date"] === data.newDueDate) return { charge: chargeView(before), replayed: true };
  const { btg, conn, live, row } = await openCharge(userId, data.chargeId, "prorrogar a cobrança");
  if (!["PENDING", "OVERDUE"].includes(String(row["status"]))) throw new Error("Só dá para prorrogar uma cobrança em aberto.");
  const current = String(row["due_date"]);
  if (data.newDueDate <= current) throw new Error(`Escolha uma data depois de ${brDate(current)}.`);
  const days = Number(row["days_after_due_date"] ?? 0);
  const expiration = addDays(data.newDueDate, days);
  // Multa, juros e desconto são os que estão no banco; só as datas de início acompanham o vencimento novo.
  const late = (rule: unknown) => (obj(rule)["type"] && obj(rule)["type"] !== "NOT_APPLICABLE" ? { ...obj(rule), startDate: addDays(data.newDueDate, 1) } : { type: "NOT_APPLICABLE" });
  const discounts = (Array.isArray(live["discounts"]) ? live["discounts"].map(obj) : []).filter((d) => String(d["limitDate"] ?? "") >= today());
  try {
    const saved = await btg.btgCall(conn, "PUT", `/banking/collections/${encodeURIComponent(String(row["btg_charge_id"]))}`, {
      dueDate: data.newDueDate, overDueDate: expiration, amount: Number(row["value"]), ...(row["description"] ? { description: row["description"] } : {}),
      interest: late(live["interest"]), fine: late(live["fine"]), discounts, ...(live["rebate"] ? { rebate: live["rebate"] } : {}),
    });
    const { saveIntegrationRawRecord } = await import("@/lib/integration-raw.server");
    await saveIntegrationRawRecord(userId, "btg", "collection_update", String(row["btg_charge_id"]), saved);
  } catch (e) {
    throw new Error(btg.btgMessage(e, "prorrogar a cobrança"));
  }
  const now = new Date().toISOString();
  const { data: done, error } = await (await adminDb()).from("btg_charges")
    .update({ due_date: data.newDueDate, previous_due_date: current, due_date_extended_at: now, expiration_date: expiration, updated_at: now, status: "PENDING" })
    .eq("id", data.chargeId).eq("account_owner_id", userId).in("status", ["PENDING", "OVERDUE"]).select("id");
  await audit(userId, "btg.charge_extended", "btg_charges", data.chargeId, { btg_charge_id: row["btg_charge_id"], previous_due_date: current, due_date: data.newDueDate });
  await btg.btgNote(userId, { type: ours(row)["stakeholder_type"], id: ours(row)["stakeholder_id"] }, `Vencimento da cobrança de ${brl(Number(row["value"]))} mudou de ${brDate(current)} para ${brDate(data.newDueDate)}.`, { record_id: data.chargeId }, userId);
  if (error || !done?.length) throw new Error("O vencimento mudou no BTG Pactual, mas a lista não foi atualizada. Toque em Conferir.");
  return { charge: chargeView(await loadRow(userId, "charge", data.chargeId)), replayed: false };
});

/** Cancela o que ainda não foi pago. Dinheiro recebido só volta por `refundBtgPix`. */
export const runCancelBtgCharge = createServerOnlyFn(async (data: ReturnType<typeof parseCancelBtgCharge>, context: ScreenContext) => {
  const { userId } = context;
  await authorize(userId);
  const before = await loadRow(userId, "charge", data.chargeId);
  if (before["status"] === "CANCELED") return { charge: chargeView(before), replayed: true };
  const { btg, conn, row } = await openCharge(userId, data.chargeId, "cancelar a cobrança");
  if (row["status"] !== "CANCELED") {
    if (!["PENDING", "OVERDUE"].includes(String(row["status"]))) throw new Error("Esta cobrança já foi paga e não pode ser cancelada. Para devolver o valor, use Devolver Pix.");
    try {
      await btg.btgCall(conn, "DELETE", `/banking/collections/${encodeURIComponent(String(row["btg_charge_id"]))}`);
    } catch (e) {
      throw new Error(btg.btgMessage(e, "cancelar a cobrança"));
    }
  }
  const now = new Date().toISOString();
  const { error } = await (await adminDb()).from("btg_charges").update({ status: "CANCELED", canceled_at: now, canceled_reason: data.reason ?? null, updated_at: now })
    .eq("id", data.chargeId).eq("account_owner_id", userId).in("status", ["PENDING", "OVERDUE", "CANCELED"]);
  await audit(userId, "btg.charge_canceled", "btg_charges", data.chargeId, { btg_charge_id: row["btg_charge_id"], value: row["value"], reason: data.reason ?? null });
  await btg.btgNote(userId, { type: ours(row)["stakeholder_type"], id: ours(row)["stakeholder_id"] }, `Cobrança de ${brl(Number(row["value"]))} cancelada.${data.reason ? ` Motivo: ${data.reason}` : ""}`, { record_id: data.chargeId, status: "CANCELED" }, userId);
  if (error) throw new Error("A cobrança foi cancelada no BTG Pactual, mas a lista não foi atualizada. Toque em Conferir.");
  return { charge: chargeView(await loadRow(userId, "charge", data.chargeId)), replayed: false };
});

type Payment = { id: string; value: number; date: string; type: string; detail: Row; description: string };
/** Envia UM pagamento já registrado. O banco também recebe o nosso id como chave contra repetição. */
const sendPayment = createServerOnlyFn(async (userId: string, conn: import("@/lib/btg.server").BtgConnection, p: Payment, what: string) => {
  const btg = await import("@/lib/btg.server");
  const { ProviderError } = await import("@/lib/provider-http.server");
  const { saveIntegrationRawRecord } = await import("@/lib/integration-raw.server");
  const db = await adminDb();
  let created: Row;
  try {
    created = await btg.btgCall(conn, "POST", "/banking/payments", {
      items: [{
        type: p.type, detail: p.detail, amount: p.value, paymentDate: p.date, debitParty: { branchCode: conn.tokens.branch ?? "50", number: conn.tokens.number }, internalDescription: `cia:${p.id}`,
        ...(p.description ? { description: p.description } : {}), tags: { externalId: p.id },
      }],
    }, { "x-idempotency-key": p.id });
  } catch (e) {
    const safe = !(e instanceof ProviderError) || e.nothingHappened;
    await db.from("btg_transfers").update({ status: safe ? "FAILED" : "UNKNOWN", updated_at: new Date().toISOString() }).eq("id", p.id).eq("account_owner_id", userId).eq("status", "CREATING");
    await audit(userId, "btg.transfer_failed", "btg_transfers", p.id, { value: p.value, type: p.type, reason: e instanceof ProviderError ? e.kind : "internal" });
    throw new Error(safe ? btg.btgMessage(e, what) : UNSURE);
  }
  await saveIntegrationRawRecord(userId, "btg", "payment_order", p.id, created);
  // O banco aceitou o lote. O id do pagamento pode vir aqui, na consulta logo abaixo ou no aviso automático.
  const row = await loadRow(userId, "transfer", p.id);
  await db.from("btg_transfers").update({ raw_payload: { ...obj(row["raw_payload"]), order: created, conciergeia: { ...ours(row), needs_approval: created["operationNeedsApproval"] === true } } as never }).eq("id", p.id).eq("account_owner_id", userId);
  const inline = [created, ...["data", "items", "payments"].flatMap((k) => (Array.isArray(created[k]) ? (created[k] as unknown[]).map(obj) : []))].find((r) => str(r["paymentId"]));
  let found: Row | null = inline ?? null;
  if (!found && conn.environment === "production") found = await findPayment(conn, p.id, p.date).catch(() => null);
  const base = found ? { ...found, tags: { ...obj(found["tags"]), externalId: p.id } } : { status: "CREATED", tags: { externalId: p.id } };
  const applied = await btg.applyBtgPayment(userId, conn.environment, asOurs(conn.environment, p.id, { ...base, status: str(base["status" as never]) ?? "CREATED" }));
  await audit(userId, "btg.transfer_created", "btg_transfers", p.id, { btg_transfer_id: applied?.["btg_transfer_id"] ?? null, value: p.value, type: p.type, needs_approval: created["operationNeedsApproval"] === true });
});

/** Procura no banco o pagamento com o nosso id. */
const findPayment = createServerOnlyFn(async (conn: import("@/lib/btg.server").BtgConnection, id: string, date: string): Promise<Row | null> => {
  const { btgCall } = await import("@/lib/btg.server");
  for (let page = 1; page <= 20; page++) {
    const query = new URLSearchParams({ pageSize: "100", pageNumber: String(page), minPaymentDate: addDays(date, -7), maxPaymentDate: addDays(date, 7) });
    const r = await btgCall(conn, "GET", `/banking/payments?${query}`);
    const rows = (Array.isArray(r["data"]) ? (r["data"] as unknown[]) : []).map(obj);
    const hit = rows.find((x) => obj(x["tags"])["externalId"] === id || x["internalDescription"] === `cia:${id}`);
    if (hit) return hit;
    if (rows.length < 100) return null;
  }
  return null;
});

/** Devolve um Pix recebido, inteiro ou em parte, para a mesma conta que pagou. */
export const runRefundBtgPix = createServerOnlyFn(async (data: ReturnType<typeof parseRefundBtgPix>, context: ScreenContext) => {
  const { userId } = context;
  await authorize(userId);
  const id = data.requestId;
  const answer = async (replayed: boolean) => ({ charge: chargeView(await loadRow(userId, "charge", data.chargeId)), refund: transferView(await loadRow(userId, "transfer", id)), replayed });
  if (await priorRow(userId, "btg_transfers", id)) return answer(true);
  const charge = await loadRow(userId, "charge", data.chargeId);
  if (charge["status"] === "REFUNDED") throw new Error("Esta cobrança já foi devolvida por inteiro.");
  if (!["PAID", "PARTIALLY_REFUNDED"].includes(String(charge["status"]))) throw new Error("Só dá para devolver uma cobrança paga.");
  const endToEndId = str(charge["end_to_end_id"]);
  if (!endToEndId) throw new Error("Não há comprovante de Pix nesta cobrança. Se foi paga por Pix agora há pouco, toque em Sincronizar agora. Boleto pago pelo código de barras não pode ser devolvido por aqui.");
  if (charge["paid_at"] && Date.now() - Date.parse(String(charge["paid_at"])) > PIX_REFUND_DAYS * 86_400_000) throw new Error(`O prazo para devolver um Pix é de ${PIX_REFUND_DAYS} dias e já passou.`);
  const btg = await import("@/lib/btg.server");
  let conn: Awaited<ReturnType<typeof btg.requireBtg>>;
  try {
    conn = await btg.requireBtg(userId);
  } catch (e) {
    throw new Error(btg.btgMessage(e, "devolver o Pix"));
  }
  if (!btg.sameEnvironment(charge, conn.environment)) throw new Error("Esta cobrança foi criada em outro ambiente do BTG Pactual.");
  const toCents = (v: unknown) => Math.round(Number(v) * 100);
  const received = toCents(charge["paid_amount"] ?? charge["value"]);
  /** Já devolvido ou a caminho: enquanto há dúvida, o valor fica reservado. */
  const committed = async () => (await btg.btgReversals(userId, data.chargeId)).filter((r) => r["id"] !== id && (r["status"] === "CONFIRMED" || btg.BTG_IN_FLIGHT.includes(String(r["status"])))).reduce((s, r) => s + toCents(r["value"]), 0);
  const available = received - (await committed());
  const amount = data.amount === undefined ? available : toCents(data.amount);
  if (available <= 0) throw new Error("O valor desta cobrança já foi devolvido ou está sendo devolvido.");
  if (amount > available) throw new Error(`Dá para devolver até ${brl(available / 100)}.`);
  const db = await adminDb();
  const { error } = await db.from("btg_transfers").insert({
    id, account_owner_id: userId, btg_transfer_id: `pend_${id}`, status: "CREATING", operation_type: "PIX_REVERSAL", value: amount / 100, description: data.reason ?? null, recipient_name: str(charge["payer_name"]), property_id: str(charge["property_id"]), reservation_id: str(charge["reservation_id"]),
    authorized_by: userId, schedule_date: today(), raw_payload: { conciergeia: { environment: conn.environment, charge_id: data.chargeId, reason: data.reason ?? null } },
  });
  if (error?.code === "23505") return answer(true);
  if (error) throw new Error("Não foi possível registrar a devolução. Nada foi devolvido.");
  // Dois pedidos ao mesmo tempo: confere de novo com a própria linha já gravada. Na dúvida, nenhum dos dois sai.
  if ((await committed()) + amount > received) {
    await db.from("btg_transfers").update({ status: "FAILED" }).eq("id", id).eq("account_owner_id", userId);
    throw new Error("Outra devolução desta cobrança está em andamento. Nada foi devolvido agora.");
  }
  await audit(userId, "btg.pix_refund_requested", "btg_charges", data.chargeId, { refund_id: id, amount: amount / 100, reason: data.reason ?? null });
  await sendPayment(userId, conn, { id, value: amount / 100, date: today(), type: "PIX_REVERSAL", detail: { originalEndToEndId: endToEndId }, description: data.reason?.slice(0, 140) ?? "" }, "devolver o Pix");
  return answer(false);
});

/** Paga por Pix ou TED um proprietário ou prestador cadastrado, ou um boleto ou conta de consumo pelo código. */
export const runCreateBtgTransfer = createServerOnlyFn(async (data: ReturnType<typeof parseCreateBtgTransfer>, context: ScreenContext) => {
  const { userId } = context;
  await authorize(userId);
  const id = data.requestId;
  const answer = async (replayed: boolean) => ({ transfer: transferView(await loadRow(userId, "transfer", id)), replayed });
  if (await priorRow(userId, "btg_transfers", id)) return answer(true);
  await requireOwnPlaces(userId, data.propertyId);
  const who = data.type === "BOLETO" ? null : await loadParty(userId, data.stakeholderType, data.stakeholderId);
  const doc = digits(who?.doc ?? "");
  if (who && !isValidCPF(doc) && !isValidCNPJ(doc)) throw new Error("Complete o CPF ou CNPJ no cadastro antes de pagar.");
  if (who && data.type === "PIX") assertPixKeyOfParty(data.pixKeyType, data.pixKey, who);
  const btg = await import("@/lib/btg.server");
  const { ProviderError } = await import("@/lib/provider-http.server");
  const date = data.scheduleDate ?? today();
  let conn: Awaited<ReturnType<typeof btg.requireBtg>>;
  let bill: Awaited<ReturnType<typeof readBill>> = null;
  try {
    conn = await btg.requireBtg(userId);
    if (data.type === "BOLETO") bill = await readBill(conn, data.code);
    if (date === today() && conn.environment === "production") {
      const balance = Number(obj((await btg.btgCall(conn, "GET", `/banking/accounts/${encodeURIComponent(conn.tokens.accountId)}/balances`))["available"])["amount"]);
      if (Number.isFinite(balance) && balance < data.value) throw new Error("O saldo no BTG Pactual não cobre este pagamento.");
    }
  } catch (e) {
    throw new Error(e instanceof ProviderError && e.kind === "unknown" ? "O BTG Pactual demorou a responder e nada foi pago. Tente novamente." : btg.btgMessage(e, "fazer o pagamento"));
  }
  if (bill?.value && Math.abs(bill.value - data.value) > 0.005 && Math.abs(bill.total - data.value) > 0.005) throw new Error(`O valor deste boleto no banco é ${brl(bill.total)}. Confira antes de pagar.`);
  const code = data.type === "BOLETO" ? billKind(data.code)! : null;
  const operation = code ? (code.type === "UTILITIES" ? "CONCESSIONARIA" : "BOLETO") : data.type;
  const { error } = await (await adminDb()).from("btg_transfers").insert({
    id, account_owner_id: userId, btg_transfer_id: `pend_${id}`, status: "CREATING", operation_type: operation, value: data.value, description: data.description || null, schedule_date: date, property_id: data.propertyId ?? null, authorized_by: userId,
    recipient_name: who?.name ?? bill?.payee ?? null, recipient_document: who ? doc : (bill?.payeeDocument ?? null),
    ...(data.type !== "BOLETO" ? { stakeholder_type: data.stakeholderType, stakeholder_id: data.stakeholderId } : {}),
    ...(data.type === "PIX" ? { pix_key: data.pixKey, pix_key_type: data.pixKeyType } : {}),
    ...(data.type === "TED" ? { bank_code: data.bankCode, branch_code: data.branch, account_number: data.account, account_type: data.accountType } : {}),
    ...(code ? { [code.field === "barcode" ? "barcode" : "digitable_line"]: code.code, bill_due_date: bill?.dueDate ?? null } : {}),
    raw_payload: { conciergeia: { environment: conn.environment } },
  });
  if (error?.code === "23505") return answer(true);
  if (error) throw new Error("Não foi possível registrar o pagamento. Nada foi pago.");
  // Trilha ANTES do dinheiro sair: quem autorizou, quanto e para quem.
  await audit(userId, "btg.transfer_requested", "btg_transfers", id, { value: data.value, type: operation, stakeholder_id: who?.id ?? null, schedule_date: date });
  const detail =
    data.type === "PIX"
      ? { key: { value: data.pixKeyType === "PHONE" ? `+55${data.pixKey}` : data.pixKey }, creditParty: { name: who!.name, taxId: doc } }
      : data.type === "TED"
        ? { creditParty: { name: who!.name, taxId: doc, account: { type: data.accountType, number: data.account, branch: data.branch, bankCode: data.bankCode } } }
        : { [code!.field]: code!.code };
  await sendPayment(userId, conn, { id, value: data.value, date, type: data.type === "PIX" ? "PIX_KEY" : data.type === "TED" ? "TED" : code!.type, detail, description: data.description }, "fazer o pagamento");
  if (who && conn.environment === "production") await btg.btgNote(userId, { type: (data as { stakeholderType?: string }).stakeholderType, id: who.id }, `Pagamento de ${brl(data.value)} por ${data.type === "TED" ? "TED" : "Pix"} enviado ao BTG Pactual.`, { record_id: id }, userId);
  return answer(false);
});

/** Dados do boleto no banco. `null` quando o banco não reconhece o código (comum em contas de consumo). */
const readBill = createServerOnlyFn(async (conn: import("@/lib/btg.server").BtgConnection, raw: string) => {
  const { btgCall } = await import("@/lib/btg.server");
  const { ProviderError } = await import("@/lib/provider-http.server");
  const { saveIntegrationRawRecord } = await import("@/lib/integration-raw.server");
  const { code } = billKind(raw)!;
  let found: Row;
  try {
    found = await btgCall(conn, "GET", `/banking/payments/barcodes?codes=${code}`);
  } catch (e) {
    if (e instanceof ProviderError && (e.kind === "rejected" || e.kind === "not_found")) return null;
    throw e;
  }
  await saveIntegrationRawRecord(conn.owner, "btg", "bill", code, found);
  const b = obj(Array.isArray(found["data"]) ? found["data"][0] : null);
  const value = amountOf(b["amount"]);
  if (value === null) return null;
  const extra = (k: string) => amountOf(b[k]) ?? 0;
  const payee = obj(b["payee"]);
  return { value, total: Math.round((value + extra("interest") + extra("fine") - extra("discount")) * 100) / 100, dueDate: str(b["dueDate"])?.slice(0, 10) ?? null, payee: str(payee["fantasyName"]) ?? str(payee["socialName"]), payeeDocument: str(payee["taxId"]) };
});

export const runLookupBtgBill = createServerOnlyFn(async (data: ReturnType<typeof parseLookupBtgBill>, context: ScreenContext) => {
  await authorize(context.userId);
  const { btgMessage, requireBtg } = await import("@/lib/btg.server");
  try {
    const bill = await readBill(await requireBtg(context.userId), data.code);
    return { found: !!bill, value: bill?.total ?? null, dueDate: bill?.dueDate ?? null, payee: bill?.payee ?? null };
  } catch (e) {
    throw new Error(btgMessage(e, "consultar o boleto"));
  }
});

/** Pergunta ao banco a situação real. Resolve o "em conferência" sem criar nada. */
export const runCheckBtgMovement = createServerOnlyFn(async (data: ReturnType<typeof parseCheckBtgMovement>, context: ScreenContext) => {
  const { userId } = context;
  await authorize(userId);
  const row = await loadRow(userId, data.kind, data.id);
  const btg = await import("@/lib/btg.server");
  const { saveIntegrationRawRecord } = await import("@/lib/integration-raw.server");
  let live: Row | null = null;
  try {
    const conn = await btg.requireBtg(userId);
    if (!btg.sameEnvironment(row, conn.environment)) throw new Error("Este registro foi criado em outro ambiente do BTG Pactual.");
    const remoteId = String(row[data.kind === "charge" ? "btg_charge_id" : "btg_transfer_id"]);
    const known = !remoteId.startsWith("pend_");
    if (data.kind === "charge") {
      if (known) live = await btg.fetchBtgCharge(conn, remoteId);
      else if (conn.environment === "production") {
        const slip = row["billing_type"] !== "PIX";
        const from = String(row["created_at"]).slice(0, 10);
        for (let page = 1; page <= 20 && !live; page++) {
          const query = new URLSearchParams({ pageSize: "100", pageNumber: String(page), types: BILLING[row["billing_type"] as keyof typeof BILLING] ?? "", ...(slip ? { correlationId: data.id } : { startCreatedAt: addDays(from, -1) }) });
          const r = await btg.btgCall(conn, "GET", `/banking/collections?${query}`);
          const rows = (Array.isArray(r["data"]) ? (r["data"] as unknown[]) : []).map(obj);
          live = rows.find((x) => obj(x["detail"])["correlationId"] === data.id || obj(x["tags"])["conciergeia"] === data.id || obj(x["detail"])["txId"] === btg.btgTxId(data.id)) ?? null;
          if (rows.length < 100) break;
        }
        if (live) await saveIntegrationRawRecord(userId, "btg", "collection", String(live["collectionId"]), live);
      }
      if (live) await btg.applyBtgCharge(userId, conn.environment, asOurs(conn.environment, data.id, live));
    } else {
      if (known) live = await btg.btgCall(conn, "GET", `/banking/payments/${encodeURIComponent(remoteId)}`);
      else if (conn.environment === "production") live = await findPayment(conn, data.id, str(row["schedule_date"])?.slice(0, 10) ?? today());
      if (live) {
        await saveIntegrationRawRecord(userId, "btg", "payment", str(live["paymentId"]) ?? remoteId, live);
        await btg.applyBtgPayment(userId, conn.environment, asOurs(conn.environment, data.id, { ...live, paymentId: str(live["paymentId"]) ?? (known ? remoteId : null), tags: { ...obj(live["tags"]), externalId: data.id } }));
      }
    }
  } catch (e) {
    throw new Error(btg.btgMessage(e, "conferir a situação"));
  }
  // Não achar NÃO prova que não aconteceu: continua em conferência, e a tela diz isso.
  return { found: !!live, status: String((await loadRow(userId, data.kind, data.id))["status"]) };
});

export const runListBtgMovements = createServerOnlyFn(async (data: ReturnType<typeof parseListBtgMovements>, context: ScreenContext) => {
  const db = await adminDb();
  const [c, t] = await Promise.all([
    db.from("btg_charges").select("*").eq("account_owner_id", context.userId).order("created_at", { ascending: false }).limit(data.limit),
    db.from("btg_transfers").select("*").eq("account_owner_id", context.userId).order("created_at", { ascending: false }).limit(data.limit),
  ]);
  if (c.error || t.error) throw new Error("Não foi possível carregar as movimentações. Tente novamente.");
  return { charges: (c.data ?? []).map((r) => chargeView(r as Row)), transfers: (t.data ?? []).map((r) => transferView(r as Row)) };
});

/** Reservas de um imóvel da conta, das mais novas para as mais antigas, para ligar a uma cobrança. */
export const runListBtgReservations = createServerOnlyFn(async (data: ReturnType<typeof parseListBtgReservations>, context: ScreenContext) => {
  await requireOwnPlaces(context.userId, data.propertyId);
  const { data: rows, error } = await (await adminDb()).from("property_reservations").select("id, guest_hint, checkin_date, checkout_date, status").eq("property_id", data.propertyId).gte("checkout_date", addDays(today(), -120)).order("checkin_date", { ascending: false }).limit(200);
  if (error) throw new Error("Não foi possível carregar as reservas. Tente novamente.");
  return { reservations: (rows ?? []).filter((r) => !/cancel/i.test(r.status)).map((r) => ({ id: r.id, guest: r.guest_hint, checkin: r.checkin_date, checkout: r.checkout_date })) };
});

export const runDisconnectBtg = createServerOnlyFn(async (_data: ReturnType<typeof parseDisconnectBtg>, context: ScreenContext) => {
  await authorize(context.userId);
  const { disconnectBtgAccount } = await import("@/lib/btg.server");
  await disconnectBtgAccount(context.userId);
  const { auditIntegration } = await import("@/lib/audit/platform.server");
  await auditIntegration("integration_disconnected", { userId: context.userId, integration: "btg", description: "BTG Pactual desconectado da conta.", severity: "notice" });
  return { ok: true };
});

// ── Conexão (só pela tela: depende do login no banco) ────────────────────────

export const getMyBtgConfig = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { userId } = context;
  const btg = await import("@/lib/btg.server");
  const db = await adminDb();
  const [cred, accounts] = await Promise.all([
    db.from("host_integration_credentials").select("status, environment, last_sync_at, webhook_last_event_at").eq("owner_id", userId).eq("provider", "btg").maybeSingle(),
    db.from("btg_accounts").select("btg_account_id, company_id, branch_code, account_number, account_digit, balance_available, balance_blocked, balance_total, balance_updated_at, environment").eq("account_owner_id", userId).eq("status", "ACTIVE").order("btg_account_id"),
  ]);
  if (cred.error || accounts.error) throw new Error("Não foi possível abrir a conexão do BTG Pactual. Tente novamente.");
  const environment = cred.data?.environment === "sandbox" ? ("sandbox" as const) : ("production" as const);
  const conn = cred.data ? await btg.loadBtgConnection(userId).catch(() => null) : null;
  const mine = (accounts.data ?? []).filter((a) => a.environment === environment);
  const twins = cred.data && environment === "production" ? await btg.btgOpenFinanceNumbers(userId) : new Set<string>();
  return {
    available: { sandbox: btg.btgConfigured("sandbox"), production: btg.btgConfigured("production") },
    connected: !!cred.data, needsReconnect: !!cred.data && (cred.data.status === "expired" || !conn), environment, cnpj: conn?.tokens.cnpj ?? null,
    accounts: mine.map((a) => ({
      id: a.btg_account_id, branch: a.branch_code, number: `${a.account_number}-${a.account_digit}`, available: Number(a.balance_available), blocked: Number(a.balance_blocked), total: Number(a.balance_total), updatedAt: a.balance_updated_at,
      viaOpenFinance: twins.has(`${a.account_number}${a.account_digit}`.replace(/\D/g, "").replace(/^0+/, "")),
    })),
    webhookActive: !!conn?.tokens.webhookId || !!cred.data?.webhook_last_event_at, lastSyncAt: cred.data?.last_sync_at ?? null,
  };
});

/** Começa a autorização: devolve o endereço do banco e guarda no navegador o número que a volta precisa apresentar. */
export const startBtgConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) => z.object({ environment: z.enum(["sandbox", "production"]) }).parse(raw))
  .handler(async ({ data, context }) => {
    await authorize(context.userId);
    const { BTG_STATE_COOKIE, buildBtgAuthUrl, newBtgNonce } = await import("@/lib/btg.server");
    const { setCookie } = await import("@tanstack/react-start/server");
    const nonce = newBtgNonce();
    const url = buildBtgAuthUrl(context.userId, data.environment, nonce);
    setCookie(BTG_STATE_COOKIE, nonce, { httpOnly: true, secure: true, sameSite: "lax", path: "/api/public/webhooks/btg", maxAge: 600 });
    return { url };
  });

/** Cadastra de novo os avisos automáticos. Se o banco não aceitar pela API, entrega endereço e código para o portal deles. */
export const activateBtgWebhook = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { userId } = context;
  await authorize(userId);
  const btg = await import("@/lib/btg.server");
  let active: boolean;
  try {
    active = await btg.registerBtgWebhook(userId);
  } catch (e) {
    throw new Error(btg.btgMessage(e, "ligar os avisos automáticos"));
  }
  await audit(userId, "btg.webhook_requested", "host_integration_credentials", userId, { active });
  if (active) return { active, manual: null };
  const { data } = await (await adminDb()).from("host_integration_credentials").select("webhook_secret").eq("owner_id", userId).eq("provider", "btg").maybeSingle();
  return { active, manual: data?.webhook_secret ? { url: btg.btgWebhookUrl(userId), token: data.webhook_secret } : null };
});
