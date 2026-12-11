/**
 * Sincroniza a assinatura da Stripe com os anúncios conectados ativos da conta.
 *
 * Entradas:
 *  - fila `billing_sync_queue`, alimentada por gatilhos do banco sempre que um anúncio entra, sai,
 *    é pausado/arquivado ou um gêmeo muda (qualquer caminho do código, sem depender de lembrar de
 *    chamar aqui). O gatilho já dispara o processamento na hora; o cron só refaz o que falhou.
 *  - webhooks da Stripe na renovação (`invoice.upcoming` / `invoice.created`) como última barreira.
 *
 * A decisão é de `decideBillingAction` (regra pura, testada). Aqui só há I/O.
 */
import {
  calculatePropertyActivationCharge,
  cycleMaxFromMetadata,
  decideBillingAction,
  type BillingDecision,
  type StripeUpdateStep,
} from "@/lib/billing/listing-billing";
import { applyTermsToSubscription, loadBillingTerms } from "@/lib/billing/billing-terms.server";
import {
  customerId,
  retrieveSubscription,
  stripeEnv,
  stripeRequest,
  subscriptionItem,
  subscriptionPeriod,
  type StripeSubscription,
} from "@/lib/billing/stripe.server";

const LIVE_STATUSES = ["active", "past_due", "trialing", "unpaid", "incomplete"];

async function admin(): Promise<any> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

/** Linha da assinatura Stripe vigente da conta (ignora liberações manuais). */
async function findStripeSubscriptionRow(db: any, ownerId: string) {
  const { data, error } = await db
    .from("subscriptions")
    .select("id, stripe_subscription_id, status")
    .eq("user_id", ownerId)
    .eq("environment", stripeEnv())
    .not("stripe_subscription_id", "is", null)
    .in("status", LIVE_STATUSES)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`Falha ao ler a assinatura: ${error.message}`);
  return data as { id: string; stripe_subscription_id: string; status: string } | null;
}

function stepParams(itemId: string, step: StripeUpdateStep): Record<string, any> {
  const p: Record<string, any> = {};
  if (step.quantity !== undefined) {
    if (step.quantity < 1) throw new Error("Blindagem: quantidade < 1 nunca é enviada à Stripe.");
    p.items = [{ id: itemId, quantity: step.quantity }];
  }
  if (step.prorationBehavior) p.proration_behavior = step.prorationBehavior;
  if (step.pause === true) p.pause_collection = { behavior: "void" };
  if (step.pause === false) p.pause_collection = "";
  if (step.metadata) p.metadata = step.metadata;
  return p;
}

export type SyncResult = {
  ownerId: string;
  subscriptionId: string | null;
  activeListings: number | null;
  decision: BillingDecision["kind"] | "no_subscription";
  reason: string;
};

/** Aplica a regra para UMA conta. Seguro para repetir: o estado vem sempre fresco da Stripe. */
export async function syncListingBilling(ownerId: string, trigger: string): Promise<SyncResult> {
  const db = await admin();
  const row = await findStripeSubscriptionRow(db, ownerId);
  if (!row) {
    return { ownerId, subscriptionId: null, activeListings: null, decision: "no_subscription", reason: "conta sem assinatura Stripe ativa" };
  }

  const { loadConnectedListings } = await import("@/lib/billing/connected-listings.server");
  const [initial, listings, terms] = await Promise.all([
    retrieveSubscription(row.stripe_subscription_id),
    loadConnectedListings(db, ownerId),
    loadBillingTerms(db, ownerId),
  ]);
  // Preço/cortesia da condição comercial vigente antes de mexer na quantidade.
  const sub = await applyTermsToSubscription(initial, terms);
  const item = subscriptionItem(sub);
  const period = subscriptionPeriod(sub);
  const zeroSince = Number(sub.metadata?.zero_since ?? "");
  const now = Math.floor(Date.now() / 1000);

  // Fase 40: livro de ativações por unidade (estorno de 7 dias na 1ª ativação + cobrança avulsa por unidade).
  // Sem livro legível, segue a regra anterior (proporcional da Stripe), nunca deixa de cobrar nem cobra 2 vezes.
  const PA = await import("@/lib/billing/property-activation.server");
  let ledger: Awaited<ReturnType<typeof PA.loadLedger>> | null = null;
  try {
    ledger = await PA.loadLedger(db, ownerId);
  } catch (e) {
    /* silent — missing/unreadable activation ledger falls back to Stripe proration (logged) */
    console.warn("[billing] livro de ativações indisponível; cobrança proporcional da Stripe", ownerId, e instanceof Error ? e.message : String(e));
  }
  let refundedUnits = 0;
  if (ledger) {
    const activeKeys = new Set(listings.map((l) => l.unitKey));
    for (const r of ledger.filter((x) => !x.deactivatedAt && !activeKeys.has(PA.ledgerUnitKey(x)))) {
      const res = await PA.recordPropertyDeactivation(ownerId, r.propertyId, r.unitKind, r.twinLinkId, { ledger });
      if (res.refunded) refundedUnits += 1;
    }
  }
  // Unidade estornada sai do máximo pago do ciclo: reativar no mesmo ciclo volta a cobrar.
  const cycleMaxPaid = Math.max(1, cycleMaxFromMetadata(sub.metadata, period.start, item.quantity) - refundedUnits);

  const decision = decideBillingAction(
    listings.length,
    {
      status: sub.status,
      quantity: item.quantity,
      paused: !!sub.pause_collection,
      zeroSince: Number.isFinite(zeroSince) && zeroSince > 0 ? zeroSince : null,
      periodStart: period.start,
      periodEnd: period.end,
      cycleMaxPaid,
    },
    now,
    terms,
  );

  if (ledger) {
    const openKeys = new Set(ledger.filter((x) => !x.deactivatedAt).map((x) => PA.ledgerUnitKey(x)));
    const fresh = listings
      .filter((l) => !openKeys.has(l.unitKey))
      .sort((a, b) => String(a.connectedAt ?? "").localeCompare(String(b.connectedAt ?? "")));
    const increase = decision.kind === "update_same_cycle" && decision.steps.some((st) => st.prorationBehavior === "always_invoice");
    const perUnit = increase
      ? calculatePropertyActivationCharge({ paidUnits: cycleMaxPaid, activeUnitsAfter: listings.length, nowSeconds: now, periodStart: period.start, periodEnd: period.end, terms }).perUnitCents
      : [];
    // As unidades mais novas são as que passam do já pago; se faltar unidade nova para atribuir o valor
    // (histórico incompleto), a Stripe cobra o proporcional como antes.
    const perUnitFits = perUnit.length <= fresh.length;
    const firstCharged = fresh.length - (perUnitFits ? perUnit.length : 0);
    for (const [i, u] of fresh.entries()) {
      const chargeCents = perUnitFits && i >= firstCharged ? (perUnit[i - firstCharged] ?? 0) : 0;
      await PA.recordPropertyActivation(ownerId, u.propertyId, u.kind, u.twinLinkId, u.name, {
        subscriptionId: sub.id,
        customerId: customerId(sub),
        periodStart: period.start,
        periodEnd: period.end,
        chargeCents,
        ledger,
      }, now);
    }
    if (increase && perUnitFits) {
      // Já cobrado unidade a unidade acima: a quantidade sobe sem novo proporcional da Stripe.
      for (const st of decision.steps) if (st.prorationBehavior === "always_invoice") st.prorationBehavior = "none";
    } else if (increase) {
      console.warn("[billing] ativações sem unidade nova suficiente; proporcional da Stripe", ownerId, perUnit.length, fresh.length);
    }
  }

  let latest: StripeSubscription = sub;
  for (const [i, step] of decision.steps.entries()) {
    // Mesma decisão sobre o mesmo estado = mesma chave: duas execuções simultâneas não cobram duas vezes.
    const key = [sub.id, period.start, item.quantity, sub.pause_collection ? "p" : "a", decision.kind, i, step.quantity ?? "-"].join(":");
    latest = await stripeRequest<StripeSubscription>(
      "POST",
      `/subscriptions/${encodeURIComponent(sub.id)}`,
      stepParams(item.id, step),
      { idempotencyKey: `listing-sync:${key}` },
    );
  }

  if (decision.charge) {
    // Reativação após ciclo não pago: cobra hoje o proporcional até o próximo dia 25.
    const c = decision.charge;
    const key = `listing-charge:${sub.id}:${period.start}:${c.amountCents}`;
    const cus = customerId(sub);
    await stripeRequest(
      "POST",
      "/invoiceitems",
      {
        customer: cus,
        subscription: sub.id,
        amount: c.amountCents,
        currency: "brl",
        description: c.description,
        period: { start: c.periodStart, end: c.periodEnd },
        metadata: { app: "conciergeia", kind: "reactivation_prorated", user_id: ownerId },
      },
      { idempotencyKey: `${key}:item` },
    );
    const inv = await stripeRequest<{ id: string }>(
      "POST",
      "/invoices",
      {
        customer: cus,
        subscription: sub.id,
        collection_method: "charge_automatically",
        pending_invoice_items_behavior: "include",
        auto_advance: true,
        metadata: { app: "conciergeia", kind: "reactivation_prorated", user_id: ownerId },
      },
      { idempotencyKey: `${key}:invoice` },
    );
    await stripeRequest("POST", `/invoices/${encodeURIComponent(inv.id)}/finalize`, {}, { idempotencyKey: `${key}:finalize` });
    await stripeRequest("POST", `/invoices/${encodeURIComponent(inv.id)}/pay`, {}, { idempotencyKey: `${key}:pay` }).catch((err) => {
      // Cartão recusado: a fatura fica em aberto e a Stripe segue as retentativas configuradas.
      console.error("[billing] cobrança proporcional não paga na hora", sub.id, err instanceof Error ? err.message : err);
    });
  }

  if (decision.steps.length || decision.charge) {
    await upsertSubscriptionFromStripe(latest);
    const { auditBilling } = await import("@/lib/audit/platform.server");
    await auditBilling("listing_quantity_synced", {
      userId: ownerId,
      entityId: sub.id,
      description: `Cobrança por anúncio: ${decision.reason} (${listings.length} anúncio(s) ativo(s)).`,
      metadata: { trigger, decision: decision.kind, activeListings: listings.length, previousQuantity: item.quantity },
      severity: decision.kind === "noop" ? "info" : "notice",
    });
  }

  return { ownerId, subscriptionId: sub.id, activeListings: listings.length, decision: decision.kind, reason: decision.reason };
}

// ───────────────────────── Espelho no banco ─────────────────────────

/** Grava/atualiza a linha `subscriptions` a partir do estado real na Stripe. */
export async function upsertSubscriptionFromStripe(sub: StripeSubscription): Promise<void> {
  const db = await admin();
  const env = stripeEnv();
  let userId: string | null = sub.metadata?.user_id ?? null;
  if (!userId) {
    const { data } = await db.from("subscriptions").select("user_id").eq("stripe_subscription_id", sub.id).maybeSingle();
    userId = (data as { user_id?: string } | null)?.user_id ?? null;
  }
  if (!userId) {
    console.error("[billing] assinatura sem user_id nos metadados", { id: sub.id });
    return;
  }
  const item = sub.items?.data?.[0];
  const period = subscriptionPeriod(sub);
  const product = item ? (typeof item.price.product === "string" ? item.price.product : item.price.product.id) : null;
  const row: Record<string, unknown> = {
    user_id: userId,
    stripe_subscription_id: sub.id,
    stripe_customer_id: customerId(sub),
    product_id: product,
    price_id: item?.price.id ?? null,
    listing_quantity: item?.quantity ?? null,
    status: sub.status,
    current_period_start: period.start ? new Date(period.start * 1000).toISOString() : null,
    current_period_end: period.end ? new Date(period.end * 1000).toISOString() : null,
    cancel_at_period_end: !!sub.cancel_at_period_end,
    billing_paused: !!sub.pause_collection,
    trial_ends_at: sub.trial_end ? new Date(sub.trial_end * 1000).toISOString() : null,
    environment: env,
    is_manual: false,
  };
  const { error } = await db.from("subscriptions").upsert(row, { onConflict: "stripe_subscription_id" });
  if (error) throw new Error(`Falha ao gravar a assinatura: ${error.message}`);
  const { invalidateOwnerPlanCache } = await import("@/lib/plan-guard.server");
  invalidateOwnerPlanCache(userId);
}

// ───────────────────────── Fila ─────────────────────────

/** Processa a fila até o orçamento de tempo. Cada conta é tratada por um único processador por vez. */
export async function processBillingQueue(budgetMs = 20_000): Promise<{ processed: number; failed: number }> {
  const db = await admin();
  const started = Date.now();
  let processed = 0;
  let failed = 0;
  while (Date.now() - started < budgetMs) {
    const { data, error } = await db.rpc("claim_billing_sync", { _limit: 10 });
    if (error) throw new Error(`Falha ao ler a fila de cobrança: ${error.message}`);
    const claimed = (data ?? []) as Array<{ owner_id: string; requested_at: string }>;
    if (!claimed.length) break;
    for (const c of claimed) {
      try {
        await syncListingBilling(c.owner_id, "queue");
        await db.rpc("finish_billing_sync", { _owner_id: c.owner_id, _requested_at: c.requested_at, _error: null });
        processed++;
      } catch (err) {
        failed++;
        const msg = err instanceof Error ? err.message : String(err);
        console.error("[billing] sync falhou", c.owner_id, msg);
        await db.rpc("finish_billing_sync", { _owner_id: c.owner_id, _requested_at: c.requested_at, _error: msg.slice(0, 500) });
      }
    }
  }
  return { processed, failed };
}

/** Coloca a conta na fila (para chamadas fora dos gatilhos do banco). */
export async function enqueueBillingSync(ownerId: string): Promise<void> {
  const db = await admin();
  await db.rpc("enqueue_billing_sync", { _owner_id: ownerId });
}

