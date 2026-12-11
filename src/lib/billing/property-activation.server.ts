/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * ATIVAÇÃO E DESATIVAÇÃO DE IMÓVEIS NA COBRANÇA (Fase 40, 11/12/2026).
 *
 * Cada unidade gerenciada (imóvel físico ou gêmeo) tem um histórico em `property_activation_ledger`
 * (tabela criada pelo titular, sem migration neste repositório):
 *  - ATIVAÇÃO: se a unidade passa do máximo já pago no ciclo, a cobrança proporcional até o próximo dia 25 sai
 *    NA HORA numa fatura avulsa só dela (para poder ser estornada sozinha). A 1ª ativação histórica fica marcada.
 *  - DESATIVAÇÃO: a 1ª ativação, nunca estornada antes, desativada em até 7 dias corridos, tem o valor
 *    integral estornado no cartão (`evaluatePropertyRefund`) e sai do máximo pago do ciclo; senão só registra
 *    a desativação e o motivo.
 *
 * Quem coordena é `syncListingBilling` (fila do banco, uma conta por vez): ela compara as unidades ativas com as
 * ativações abertas, chama as funções daqui e só depois mexe na quantidade da assinatura — com
 * `proration_behavior: none` para o que já foi cobrado aqui, nunca cobrando duas vezes.
 * As chaves de idempotência da Stripe são por assinatura + ciclo + unidade: repetir é seguro.
 */
import { evaluatePropertyRefund, managedUnitKey, type RefundReason } from "@/lib/billing/listing-billing";

/** Nomes das colunas do livro (um lugar só, para ajustar ao DDL aplicado pelo titular). */
export const LEDGER = {
  table: "property_activation_ledger",
  id: "id",
  owner: "owner_id",
  property: "property_id",
  kind: "unit_kind",
  twinLink: "twin_link_id",
  title: "title",
  activatedAt: "activated_at",
  deactivatedAt: "deactivated_at",
  isFirst: "is_first_activation",
  chargeCents: "charge_cents",
  invoice: "stripe_invoice_id",
  charge: "stripe_charge_id",
  refundedAt: "refunded_at",
  refundId: "stripe_refund_id",
  refundEligible: "refund_eligible",
  refundReason: "refund_reason",
} as const;

export type UnitKind = "primary" | "twin";

export type LedgerRow = {
  id: string;
  propertyId: string;
  unitKind: UnitKind;
  twinLinkId: string | null;
  activatedAt: string;
  deactivatedAt: string | null;
  isFirstActivation: boolean;
  chargeCents: number;
  stripeChargeId: string | null;
  refundedAt: string | null;
};

async function admin(): Promise<any> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

function toRow(r: any): LedgerRow {
  return {
    id: String(r[LEDGER.id]),
    propertyId: String(r[LEDGER.property]),
    unitKind: r[LEDGER.kind] === "twin" ? "twin" : "primary",
    twinLinkId: r[LEDGER.twinLink] ? String(r[LEDGER.twinLink]) : null,
    activatedAt: String(r[LEDGER.activatedAt]),
    deactivatedAt: r[LEDGER.deactivatedAt] ? String(r[LEDGER.deactivatedAt]) : null,
    isFirstActivation: !!r[LEDGER.isFirst],
    chargeCents: Number(r[LEDGER.chargeCents] ?? 0) || 0,
    stripeChargeId: r[LEDGER.charge] ? String(r[LEDGER.charge]) : null,
    refundedAt: r[LEDGER.refundedAt] ? String(r[LEDGER.refundedAt]) : null,
  };
}

export const ledgerUnitKey = (r: Pick<LedgerRow, "unitKind" | "propertyId" | "twinLinkId">) =>
  managedUnitKey({ kind: r.unitKind, propertyId: r.propertyId, twinLinkId: r.twinLinkId });

/** Todo o histórico da conta. Erro de leitura LANÇA: sem histórico confiável não se cobra nem se estorna. */
export async function loadLedger(db: any, ownerId: string): Promise<LedgerRow[]> {
  const { data, error } = await db.from(LEDGER.table).select("*").eq(LEDGER.owner, ownerId).order(LEDGER.activatedAt, { ascending: true });
  if (error) throw new Error(`Falha ao ler o histórico de ativações: ${error.message}`);
  return ((data ?? []) as any[]).map(toRow);
}

/** Contexto da cobrança vindo da sincronização (assinatura já lida da Stripe). */
export type ActivationBillingContext = {
  subscriptionId: string;
  customerId: string;
  periodStart: number;
  periodEnd: number;
  /** Valor desta unidade calculado por `calculatePropertyActivationCharge` (0 = dentro do já pago). */
  chargeCents: number;
  /** Histórico já lido (evita reler a cada unidade). */
  ledger?: LedgerRow[];
};

export type ActivationResult = {
  recorded: boolean;
  isFirstActivation: boolean;
  chargeCents: number;
  stripeInvoiceId: string | null;
  stripeChargeId: string | null;
  skipped?: "already_open";
};

const fmtDay = (sec: number) => {
  const d = new Date((sec - 3 * 3600) * 1000);
  return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};

/** Fatura avulsa paga na hora; devolve a fatura e a cobrança (ou o pagamento, se a cobrança não vier). */
async function chargeActivationInvoice(
  ownerId: string,
  unitKey: string,
  title: string,
  ctx: ActivationBillingContext,
  nowSeconds: number,
): Promise<{ invoiceId: string; chargeId: string | null }> {
  const { stripeRequest } = await import("@/lib/billing/stripe.server");
  const key = `property-activation:${ctx.subscriptionId}:${ctx.periodStart}:${unitKey}`;
  const meta = { app: "conciergeia", kind: "property_activation", user_id: ownerId, unit_key: unitKey };
  await stripeRequest(
    "POST",
    "/invoiceitems",
    {
      customer: ctx.customerId,
      subscription: ctx.subscriptionId,
      amount: ctx.chargeCents,
      currency: "brl",
      description: `Ativação de ${title.slice(0, 80)} · proporcional de ${fmtDay(nowSeconds)} a ${fmtDay(ctx.periodEnd)}`,
      period: { start: nowSeconds, end: ctx.periodEnd },
      metadata: meta,
    },
    { idempotencyKey: `${key}:item` },
  );
  const inv = await stripeRequest<{ id: string }>(
    "POST",
    "/invoices",
    {
      customer: ctx.customerId,
      subscription: ctx.subscriptionId,
      collection_method: "charge_automatically",
      pending_invoice_items_behavior: "include",
      auto_advance: true,
      metadata: meta,
    },
    { idempotencyKey: `${key}:invoice` },
  );
  await stripeRequest("POST", `/invoices/${encodeURIComponent(inv.id)}/finalize`, {}, { idempotencyKey: `${key}:finalize` });
  await stripeRequest("POST", `/invoices/${encodeURIComponent(inv.id)}/pay`, {}, { idempotencyKey: `${key}:pay` }).catch((err: unknown) => {
    /* silent — declined card leaves the invoice open for Stripe retries; the ledger still records it */
    console.warn("[billing:activation] fatura de ativação não paga na hora", inv.id, err instanceof Error ? err.message : String(err));
  });
  // API 2025-03-31.basil: a fatura não traz mais `charge`; a cobrança vem do pagamento da fatura.
  let chargeId: string | null = null;
  try {
    const full = await stripeRequest<any>("GET", `/invoices/${encodeURIComponent(inv.id)}`, { expand: ["payments.data.payment.payment_intent"] });
    const pay = full?.payments?.data?.[0]?.payment;
    const pi = pay?.payment_intent;
    chargeId = (typeof pi === "object" ? pi?.latest_charge : null) ?? pay?.charge ?? (typeof pi === "string" ? pi : pi?.id) ?? null;
  } catch (err) {
    /* silent — charge id lookup failure only limits a later refund; it is logged */
    console.warn("[billing:activation] cobrança da fatura não localizada", inv.id, err instanceof Error ? err.message : String(err));
  }
  return { invoiceId: inv.id, chargeId };
}

/**
 * Registra a ativação de uma unidade. Com `ctx.chargeCents > 0` cobra na hora (fatura avulsa da unidade).
 * Idempotente: unidade com ativação aberta não é registrada de novo.
 */
export async function recordPropertyActivation(
  ownerId: string,
  propertyId: string,
  unitKind: UnitKind,
  twinLinkId: string | null | undefined,
  title: string,
  ctx?: ActivationBillingContext,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<ActivationResult> {
  const db = await admin();
  const ledger = ctx?.ledger ?? (await loadLedger(db, ownerId));
  const unitKey = managedUnitKey({ kind: unitKind, propertyId, twinLinkId: twinLinkId ?? null });
  const history = ledger.filter((r) => ledgerUnitKey(r) === unitKey);
  if (history.some((r) => !r.deactivatedAt)) {
    return { recorded: false, isFirstActivation: false, chargeCents: 0, stripeInvoiceId: null, stripeChargeId: null, skipped: "already_open" };
  }
  const isFirstActivation = history.length === 0;
  const chargeCents = Math.max(0, Math.floor(ctx?.chargeCents ?? 0));
  let invoiceId: string | null = null;
  let chargeId: string | null = null;
  if (ctx && chargeCents > 0) {
    const r = await chargeActivationInvoice(ownerId, unitKey, title, { ...ctx, chargeCents }, nowSeconds);
    invoiceId = r.invoiceId;
    chargeId = r.chargeId;
  }
  const row: Record<string, unknown> = {
    [LEDGER.owner]: ownerId,
    [LEDGER.property]: propertyId,
    [LEDGER.kind]: unitKind,
    [LEDGER.twinLink]: twinLinkId ?? null,
    [LEDGER.title]: title.slice(0, 200),
    [LEDGER.activatedAt]: new Date(nowSeconds * 1000).toISOString(),
    [LEDGER.isFirst]: isFirstActivation,
    [LEDGER.chargeCents]: chargeCents,
    [LEDGER.invoice]: invoiceId,
    [LEDGER.charge]: chargeId,
  };
  let error: { message: string } | null = null;
  try {
    error = (await db.from(LEDGER.table).insert(row))?.error ?? null;
  } catch (e) {
    /* silent — ledger write failure is reported below and never blocks the subscription update */
    error = { message: e instanceof Error ? e.message : String(e) };
  }
  if (error) {
    // Não trava a cobrança da conta (a quantidade da assinatura precisa seguir): a fatura já saiu e é idempotente
    // pela chave; sem o registro, só o estorno automático desta unidade fica impossível — por isso o aviso.
    console.warn("[billing:activation] ativação cobrada/feita sem registro no livro", { ownerId, unitKey, invoiceId, error: error.message });
    return { recorded: false, isFirstActivation, chargeCents, stripeInvoiceId: invoiceId, stripeChargeId: chargeId };
  }
  return { recorded: true, isFirstActivation, chargeCents, stripeInvoiceId: invoiceId, stripeChargeId: chargeId };
}

export type DeactivationResult = {
  recorded: boolean;
  refunded: boolean;
  refundCents: number;
  reason: RefundReason | "no_open_activation";
};

/**
 * Registra a desativação da última ativação aberta da unidade e estorna quando elegível (garantia de 7 dias
 * na 1ª ativação). Estorno pedido à Stripe ANTES de gravar; falha da Stripe lança (a fila refaz).
 */
export async function recordPropertyDeactivation(
  ownerId: string,
  propertyId: string,
  unitKind: UnitKind,
  twinLinkId?: string | null,
  opts: { ledger?: LedgerRow[]; nowMs?: number; actorUserId?: string | null } = {},
): Promise<DeactivationResult> {
  const db = await admin();
  const ledger = opts.ledger ?? (await loadLedger(db, ownerId));
  const unitKey = managedUnitKey({ kind: unitKind, propertyId, twinLinkId: twinLinkId ?? null });
  const history = ledger.filter((r) => ledgerUnitKey(r) === unitKey);
  const open = [...history].reverse().find((r) => !r.deactivatedAt);
  if (!open) return { recorded: false, refunded: false, refundCents: 0, reason: "no_open_activation" };
  const nowMs = opts.nowMs ?? Date.now();
  const evaluation = evaluatePropertyRefund({
    activatedAt: open.activatedAt,
    deactivatedAt: nowMs,
    isFirstActivation: open.isFirstActivation,
    hasPreviousRefund: history.some((r) => !!r.refundedAt),
    chargeCents: open.chargeCents,
  });
  const nowIso = new Date(nowMs).toISOString();
  const patch: Record<string, unknown> = {
    [LEDGER.deactivatedAt]: nowIso,
    [LEDGER.refundEligible]: evaluation.eligible,
    [LEDGER.refundReason]: evaluation.reason,
  };
  let refunded = false;
  if (evaluation.eligible) {
    if (!open.stripeChargeId) {
      // Elegível, mas sem cobrança localizada: nada é estornado às cegas; fica registrado para tratamento manual.
      patch[LEDGER.refundReason] = "first_activation_7_day_window:missing_charge";
      console.warn("[billing:activation] estorno elegível sem cobrança registrada", open.id);
    } else {
      const { stripeRequest } = await import("@/lib/billing/stripe.server");
      const target = open.stripeChargeId.startsWith("pi_") ? { payment_intent: open.stripeChargeId } : { charge: open.stripeChargeId };
      const refund = await stripeRequest<{ id: string }>(
        "POST",
        "/refunds",
        { ...target, amount: evaluation.refundCents, metadata: { app: "conciergeia", kind: "property_activation_refund", user_id: ownerId, ledger_id: open.id } },
        { idempotencyKey: `property-refund:${open.id}` },
      );
      patch[LEDGER.refundedAt] = nowIso;
      patch[LEDGER.refundId] = refund.id;
      refunded = true;
    }
  }
  const { error } = await db.from(LEDGER.table).update(patch).eq(LEDGER.id, open.id);
  if (error) throw new Error(`Falha ao registrar a desativação: ${error.message}`);
  if (refunded) {
    const { writeAuditLog } = await import("@/lib/audit-log.server");
    await writeAuditLog("billing:activation", {
      action: "property_activation_refunded",
      user_id: opts.actorUserId ?? null,
      table_name: LEDGER.table,
      record_id: open.id,
      new_data: { refund_cents: evaluation.refundCents, reason: evaluation.reason },
      metadata: { owner_id: ownerId, property_id: propertyId, unit_kind: unitKind },
    });
  }
  return { recorded: true, refunded, refundCents: refunded ? evaluation.refundCents : 0, reason: evaluation.reason };
}
