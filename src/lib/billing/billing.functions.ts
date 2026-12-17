/**
 * Funções de servidor da assinatura (Stripe, cobrança por anúncio conectado ativo).
 *
 * Toda ação resolve a conta pelo `resolveAuthorizedAccountOwnerId` (titular, membro ativo ou admin
 * SaaS). Contratar e gerenciar o cartão são ações do titular (ou admin SaaS), nunca de membro.
 */
import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import type { ScreenContext } from "@/lib/screen-routine";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { PlanFeatures } from "@/lib/billing/plan";

export type BillingSubscription = {
  id: string;
  status: string;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  billingPaused: boolean;
  listingQuantity: number | null;
  isManual: boolean;
  /** Assinatura com cobrança real na Stripe (liberação manual = false). */
  hasStripeBilling: boolean;
  trialEndsAt: string | null;
  maxGuidesOverride: number | null;
  adminNotes: string | null;
  environment: string;
  createdAt: string;
};

export type PaymentRow = {
  id: string;
  /** paid | failed | open */
  status: string;
  createdAt: string;
  /** Centavos. */
  amount: number;
  currency: string;
  invoiceUrl: string | null;
};

export type PaymentMethodSummary = {
  type: string;
  brand: string | null;
  last4: string | null;
  expiryMonth: number | null;
  expiryYear: number | null;
  cardholderName: string | null;
};

const OwnerInput = z.object({ ownerId: z.string().uuid().nullish() }).optional();

const SUB_COLUMNS =
  "id, status, current_period_start, current_period_end, cancel_at_period_end, billing_paused, listing_quantity, is_manual, stripe_subscription_id, trial_ends_at, max_guides_override, admin_notes, environment, created_at";

function toBillingSubscription(r: any): BillingSubscription {
  return {
    id: r.id,
    status: r.status,
    currentPeriodStart: r.current_period_start ?? null,
    currentPeriodEnd: r.current_period_end ?? null,
    cancelAtPeriodEnd: !!r.cancel_at_period_end,
    billingPaused: !!r.billing_paused,
    listingQuantity: r.listing_quantity ?? null,
    isManual: !!r.is_manual,
    hasStripeBilling: !!r.stripe_subscription_id,
    trialEndsAt: r.trial_ends_at ?? null,
    maxGuidesOverride: r.max_guides_override ?? null,
    adminNotes: r.admin_notes ?? null,
    environment: r.environment,
    createdAt: r.created_at,
  };
}

async function ownerFor(context: any, ownerId?: string | null): Promise<string> {
  const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
  return resolveAuthorizedAccountOwnerId(context.supabase, context.userId, ownerId ?? null);
}

async function assertTitularOrAdmin(context: any, ownerId: string): Promise<void> {
  if (ownerId === context.userId) return;
  const { data: isAdmin } = await context.supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: "admin",
  });
  if (!isAdmin) throw new Error("Apenas o titular da conta pode gerenciar a assinatura.");
}

/**
 * Billing figures (contract terms, statement, card check, admin notes) are for whoever answers
 * for the account: titular, co-titular (active member with role `owner`) or SaaS admin.
 * Other team members only get what unlocks the panel (access, status, features).
 */
async function canSeeBillingDetails(context: any, ownerId: string): Promise<boolean> {
  if (ownerId === context.userId) return true;
  const [{ data: isAdmin }, { data: member }] = await Promise.all([
    context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
    context.supabase
      .from("account_members")
      .select("role")
      .eq("owner_id", ownerId)
      .eq("member_user_id", context.userId)
      .eq("status", "active")
      .maybeSingle(),
  ]);
  return !!isAdmin || (member as { role?: string } | null)?.role === "owner";
}

/** Assinatura efetiva da conta + o que ela libera. */
export const parseGetAccountBilling = (d: { ownerId?: string | null } | undefined) => OwnerInput.parse(d);
export const getAccountBilling = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseGetAccountBilling)
  .handler(async ({ data, context }) => runGetAccountBilling(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runGetAccountBilling = createServerOnlyFn(async (data: ReturnType<typeof parseGetAccountBilling>, context: ScreenContext) => {
    const ownerId = await ownerFor(context, data?.ownerId);
    const seesDetails = await canSeeBillingDetails(context, ownerId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { resolveOwnerPlanAdmin } = await import("@/lib/plan-guard.server");
    const [{ data: rows, error }, plan] = await Promise.all([
      (supabaseAdmin as any)
        .from("subscriptions")
        .select(SUB_COLUMNS)
        .eq("user_id", ownerId)
        .order("created_at", { ascending: false }),
      resolveOwnerPlanAdmin(supabaseAdmin as never, ownerId),
    ]);
    if (error) throw new Error("Não foi possível carregar a assinatura da conta.");
    const { stripeEnvOrNull } = await import("@/lib/billing/stripe.server");
    const env = stripeEnvOrNull();
    const list = (rows ?? []) as any[];
    const match =
      list.find((r) => r.environment === env && r.stripe_subscription_id) ??
      list.find((r) => r.is_manual) ??
      list[0] ??
      null;

    const { loadBillingTerms } = await import("@/lib/billing/billing-terms.server");
    const { loadConnectedListings } = await import("@/lib/billing/connected-listings.server");
    const L = await import("@/lib/billing/listing-billing");
    const [terms, listings, cardRow, snaps] = await Promise.all([
      loadBillingTerms(supabaseAdmin, ownerId),
      loadConnectedListings(supabaseAdmin, ownerId),
      (supabaseAdmin as any)
        .from("account_card_checks")
        .select("status, checked_at, failure_message")
        .eq("user_id", ownerId)
        .maybeSingle()
        .then(
          (r: any) =>
            (r?.data ?? null) as {
              status: string;
              checked_at: string | null;
              failure_message: string | null;
            } | null,
        ),
      // Registro do corte de cada mês (dia 25): o extrato usa o valor exato gravado naquele mês.
      (supabaseAdmin as any)
        .from("billing_period_snapshots")
        .select("period_date, active_listings, monthly_cents")
        .eq("owner_id", ownerId)
        .order("period_date", { ascending: false })
        .limit(24)
        .then((r: any) => (r?.data ?? []) as Array<{ period_date: string; active_listings: number; monthly_cents: number }>),
    ]);
    const count = listings.length;
    const sub = match ? toBillingSubscription(match) : null;
    const now = Date.now();
    const trialUntil =
      sub?.status === "trialing" && sub.trialEndsAt && Date.parse(sub.trialEndsAt) > now
        ? sub.trialEndsAt
        : null;
    const courtesyUntil =
      trialUntil ??
      (terms.billingStartsAt && Date.parse(terms.billingStartsAt) > now
        ? terms.billingStartsAt
        : null);
    const nextChargeAt = sub?.hasStripeBilling
      ? (trialUntil ?? (sub.billingPaused ? null : sub.currentPeriodEnd))
      : null;
    if (!seesDetails) {
      // Team member: only what gates the panel. No contract terms, statement, card or admin notes.
      return {
        ownerId,
        subscription: sub
          ? {
              ...sub,
              currentPeriodEnd: null,
              listingQuantity: null,
              trialEndsAt: null,
              maxGuidesOverride: null,
              adminNotes: null,
            }
          : null,
        hasAccess: plan.hasAccess,
        status: plan.status,
        maxGuides: plan.maxGuides,
        features: plan.features as PlanFeatures,
        cardCheck: { status: "missing" as "ok" | "failed" | "missing", checkedAt: null, failureMessage: null },
        billing: null,
      };
    }
    return {
      ownerId,
      subscription: sub,
      hasAccess: plan.hasAccess,
      status: plan.status,
      maxGuides: plan.maxGuides,
      features: plan.features as PlanFeatures,
      /** Cartão obrigatório: resultado da última verificação (dia 20) ou do último cadastro. */
      cardCheck: {
        status: (cardRow?.status === "ok" || cardRow?.status === "failed"
          ? cardRow.status
          : "missing") as "ok" | "failed" | "missing",
        checkedAt: cardRow?.checked_at ?? null,
        failureMessage: cardRow?.failure_message ?? null,
      },
      billing: {
        activeListings: count,
        billedUnits: count > 0 ? L.billedUnits(count, terms) : 0,
        unitCents: L.displayUnitCents(Math.max(1, count), terms),
        monthlyCents: L.monthlyTotalCents(count, terms),
        /** Condição negociada (mostra "Condição Especial Negociada"). */
        custom: L.hasCustomPricing(terms) || terms.courtesy,
        courtesy: terms.courtesy,
        minUnits: terms.minUnits ?? L.MIN_BILLABLE_LISTINGS,
        /** Carência: sem cobrança até esta data (sempre um dia 25). */
        courtesyUntil,
        /** Próxima cobrança real (dia 25 do ciclo; null com a cobrança pausada por zero anúncios). */
        nextChargeAt,
        anchorDay: L.BILLING_ANCHOR_DAY,
        /**
         * Histórico para as faturas isentas passadas: cada mês usa a quantidade de anúncios que já
         * estavam conectados naquela data (e as condições do contrato), nunca o valor ATUAL do plano.
         */
        history: {
          connectedAt: listings.map((l) => l.connectedAt).filter((d): d is string => !!d),
          unconnectedCount: listings.filter((l) => !l.connectedAt).length,
          snapshots: snaps.map((x: { period_date: string; active_listings: number; monthly_cents: number }) => ({ periodDate: x.period_date, activeListings: x.active_listings, monthlyCents: x.monthly_cents })),
          terms: {
            unitCents: terms.unitCents,
            minUnits: terms.minUnits,
            courtesy: terms.courtesy,
            billingStartsAt: terms.billingStartsAt,
          },
        },
      },
    };
  });


/** Garante um cliente na Stripe para a conta (reaproveita o existente; leva CPF/CNPJ e e-mail). */
async function ensureStripeCustomer(ownerId: string): Promise<string> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { stripeRequest, stripeEnv } = await import("@/lib/billing/stripe.server");
  const db = supabaseAdmin as any;
  const { data: prev } = await db
    .from("subscriptions")
    .select("stripe_customer_id")
    .eq("user_id", ownerId)
    .eq("environment", stripeEnv())
    .not("stripe_customer_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (prev?.stripe_customer_id) return prev.stripe_customer_id as string;

  const found = await stripeRequest<{ data: Array<{ id: string }> }>("GET", "/customers/search", {
    query: `metadata['user_id']:'${ownerId}'`,
    limit: 1,
  }).catch(() => ({ data: [] as Array<{ id: string }> }));
  if (found.data[0]) return found.data[0].id;

  const [{ data: profile }, { data: authUser }] = await Promise.all([
    db.from("profiles").select("full_name, cpf, phone").eq("id", ownerId).maybeSingle(),
    db.auth.admin.getUserById(ownerId),
  ]);
  const doc = String(profile?.cpf ?? "").replace(/\D/g, "");
  const taxId =
    doc.length === 11
      ? { type: "br_cpf", value: doc.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") }
      : doc.length === 14
        ? {
            type: "br_cnpj",
            value: doc.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5"),
          }
        : null;
  const created = await stripeRequest<{ id: string }>(
    "POST",
    "/customers",
    {
      email: authUser?.user?.email ?? undefined,
      name: profile?.full_name ?? undefined,
      preferred_locales: ["pt-BR"],
      metadata: { user_id: ownerId, app: "conciergeia" },
      ...(taxId ? { tax_id_data: [taxId] } : {}),
    },
    { idempotencyKey: `customer:${ownerId}` },
  );
  return created.id;
}

function originUrl(path: string): Promise<string> {
  return import("@tanstack/react-start/server").then(({ getRequest }) => {
    const origin = new URL(getRequest().url).origin;
    const url = new URL(path.startsWith("/") && !path.startsWith("//") ? path : "/", origin);
    if (url.origin !== origin) return new URL("/", origin).toString();
    return url.toString();
  });
}

/**
 * Abre o checkout da Stripe (página hospedada). Quantidade = anúncios ativos (mínimo 1; o piso
 * de R$ 477 já está na tabela). Após o pagamento, o webhook grava a assinatura e a fila acerta a
 * quantidade com a contagem real.
 */
export const createCheckoutSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { ownerId?: string | null; returnPath?: string } | undefined) =>
    z
      .object({
        ownerId: z.string().uuid().nullish(),
        returnPath: z
          .string()
          .regex(/^\/(?![/\\])[A-Za-z0-9/_\-?=&.]*$/)
          .max(200)
          .optional(),
      })
      .optional()
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const ownerId = await ownerFor(context, data?.ownerId);
    await assertTitularOrAdmin(context, ownerId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { stripeRequest, stripeEnv } = await import("@/lib/billing/stripe.server");
    const { loadConnectedListings } = await import("@/lib/billing/connected-listings.server");

    const { data: live } = await (supabaseAdmin as any)
      .from("subscriptions")
      .select("id")
      .eq("user_id", ownerId)
      .eq("environment", stripeEnv())
      .not("stripe_subscription_id", "is", null)
      .in("status", ["active", "past_due", "trialing", "unpaid"])
      .limit(1);
    if ((live ?? []).length)
      throw new Error("A conta já tem uma assinatura ativa. Gerencie pelo botão de cartão.");

    const { loadBillingTerms, priceIdForTerms, ensureCourtesyCoupon, courtesyEndSeconds } =
      await import("@/lib/billing/billing-terms.server");
    const { nextBillingAnchor } = await import("@/lib/billing/listing-billing");
    const terms = await loadBillingTerms(supabaseAdmin, ownerId);
    const [priceId, customer, listings] = await Promise.all([
      priceIdForTerms(ownerId, terms),
      ensureStripeCustomer(ownerId),
      loadConnectedListings(supabaseAdmin, ownerId),
    ]);
    const now = Math.floor(Date.now() / 1000);
    const trialEnd = courtesyEndSeconds(terms, now);
    const back = data?.returnPath ?? "/admin/administrativo?tab=assinatura";
    const sep = back.includes("?") ? "&" : "?";
    const session = await stripeRequest<{ url: string }>("POST", "/checkout/sessions", {
      mode: "subscription",
      customer,
      client_reference_id: ownerId,
      locale: "pt-BR",
      // Cartão válido é obrigatório em qualquer situação (cortesia e carência inclusive).
      payment_method_collection: "always",
      line_items: [{ price: priceId, quantity: Math.max(1, listings.length) }],
      ...(terms.courtesy ? { discounts: [{ coupon: await ensureCourtesyCoupon() }] } : {}),
      subscription_data: {
        metadata: { user_id: ownerId, app: "conciergeia" },
        // Vencimento único no dia 25: hoje paga o proporcional até o dia 25 (ou nada, na carência).
        ...(trialEnd
          ? { trial_end: trialEnd }
          : {
              billing_cycle_anchor: nextBillingAnchor(now),
              proration_behavior: "create_prorations",
            }),
      },
      metadata: { user_id: ownerId },
      success_url: await originUrl(`${back}${sep}checkout=success`),
      cancel_url: await originUrl(`${back}${sep}checkout=canceled`),
    });
    const { auditBilling } = await import("@/lib/audit/platform.server");
    await auditBilling("checkout_opened", {
      userId: ownerId,
      description: `Checkout aberto com ${listings.length} anúncio(s) ativo(s).`,
      metadata: { activeListings: listings.length },
    });
    return { url: session.url };
  });

let portalConfigCache: string | null = null;

/**
 * Configuração do portal do cliente: só cartão, dados de cobrança e faturas. A quantidade é
 * controlada pelo sistema (anúncios ativos) e nunca pelo portal.
 */
async function portalConfigurationId(): Promise<string> {
  if (portalConfigCache) return portalConfigCache;
  const { stripeRequest } = await import("@/lib/billing/stripe.server");
  const list = await stripeRequest<{
    data: Array<{ id: string; active: boolean; metadata: Record<string, string> }>;
  }>("GET", "/billing_portal/configurations", { active: true, limit: 100 });
  const mine = list.data.find((c) => c.metadata?.app === "conciergeia");
  if (mine) return (portalConfigCache = mine.id);
  const created = await stripeRequest<{ id: string }>(
    "POST",
    "/billing_portal/configurations",
    {
      business_profile: { headline: "ConciergeIA — Assinatura por Anúncio" },
      features: {
        customer_update: { enabled: true, allowed_updates: ["email", "address", "tax_id"] },
        invoice_history: { enabled: true },
        payment_method_update: { enabled: true },
        subscription_cancel: { enabled: false },
        subscription_update: { enabled: false },
      },
      metadata: { app: "conciergeia" },
    },
    { idempotencyKey: "portal-config:conciergeia:v1" },
  );
  return (portalConfigCache = created.id);
}

/** Portal da Stripe para trocar cartão e baixar faturas. */
export const createPortalSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { ownerId?: string | null; returnPath?: string } | undefined) =>
    z
      .object({
        ownerId: z.string().uuid().nullish(),
        returnPath: z
          .string()
          .regex(/^\/(?![/\\])[A-Za-z0-9/_\-?=&.]*$/)
          .max(200)
          .optional(),
      })
      .optional()
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const ownerId = await ownerFor(context, data?.ownerId);
    await assertTitularOrAdmin(context, ownerId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { stripeRequest, stripeEnv } = await import("@/lib/billing/stripe.server");
    const { data: sub } = await (supabaseAdmin as any)
      .from("subscriptions")
      .select("stripe_customer_id")
      .eq("user_id", ownerId)
      .eq("environment", stripeEnv())
      .not("stripe_customer_id", "is", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!sub?.stripe_customer_id) {
      throw new Error("Esta conta não tem cobrança recorrente ativa — não há cartão a gerenciar.");
    }
    const session = await stripeRequest<{ url: string }>("POST", "/billing_portal/sessions", {
      customer: sub.stripe_customer_id,
      configuration: await portalConfigurationId(),
      locale: "pt-BR",
      return_url: await originUrl(data?.returnPath ?? "/admin/administrativo?tab=assinatura"),
    });
    return { url: session.url };
  });

async function customerOf(
  ownerId: string,
): Promise<{ customer: string | null; subscription: string | null }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { stripeEnvOrNull } = await import("@/lib/billing/stripe.server");
  const env = stripeEnvOrNull();
  if (!env) return { customer: null, subscription: null };
  const { data } = await (supabaseAdmin as any)
    .from("subscriptions")
    .select("stripe_customer_id, stripe_subscription_id")
    .eq("user_id", ownerId)
    .eq("environment", env)
    .not("stripe_customer_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (data?.stripe_customer_id)
    return {
      customer: data.stripe_customer_id as string,
      subscription: data.stripe_subscription_id ?? null,
    };
  // Conta isenta: o cliente na Stripe existe só para guardar o cartão obrigatório.
  const { data: card } = await (supabaseAdmin as any)
    .from("account_card_checks")
    .select("stripe_customer_id")
    .eq("user_id", ownerId)
    .eq("environment", env)
    .maybeSingle();
  return { customer: card?.stripe_customer_id ?? null, subscription: null };
}

/** Extrato da conta: faturas da Stripe (anuladas por pausa de cobrança ficam de fora). */
export const parseListMyPayments = (d: { ownerId?: string | null } | undefined) => OwnerInput.parse(d);
export const listMyPayments = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseListMyPayments)
  .handler(async ({ data, context }) => runListMyPayments(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runListMyPayments = createServerOnlyFn(async (data: ReturnType<typeof parseListMyPayments>, context: ScreenContext): Promise<{ payments: PaymentRow[] }> => {
    const ownerId = await ownerFor(context, data?.ownerId);
    // Invoices are billing details: titular, co-titular or SaaS admin only (15/12/2026).
    if (!(await canSeeBillingDetails(context, ownerId))) return { payments: [] };
    const { customer } = await customerOf(ownerId);
    if (!customer) return { payments: [] };
    const { stripeRequest } = await import("@/lib/billing/stripe.server");
    try {
      const list = await stripeRequest<{ data: any[] }>("GET", "/invoices", {
        customer,
        limit: 24,
      });
      const payments: PaymentRow[] = list.data
        .filter((inv) => inv.status !== "void" && inv.status !== "draft" && inv.total > 0)
        .map((inv) => ({
          id: inv.id,
          status:
            inv.status === "paid"
              ? "paid"
              : inv.status === "open" && inv.attempt_count > 0
                ? "failed"
                : inv.status,
          createdAt: new Date(
            (inv.status_transitions?.finalized_at ?? inv.created) * 1000,
          ).toISOString(),
          amount: inv.status === "paid" ? inv.amount_paid : inv.amount_due,
          currency: String(inv.currency ?? "brl").toUpperCase(),
          invoiceUrl: inv.hosted_invoice_url ?? null,
        }));
      return { payments };
    } catch {
      return { payments: [] };
    }
  });


/** Cartão em uso na assinatura (só bandeira, final e validade). */
export const parseGetAccountPaymentMethod = (d: { ownerId?: string | null } | undefined) => OwnerInput.parse(d);
export const getAccountPaymentMethod = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseGetAccountPaymentMethod)
  .handler(async ({ data, context }) => runGetAccountPaymentMethod(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runGetAccountPaymentMethod = createServerOnlyFn(async (data: ReturnType<typeof parseGetAccountPaymentMethod>, context: ScreenContext): Promise<{ paymentMethod: PaymentMethodSummary | null }> => {
    const ownerId = await ownerFor(context, data?.ownerId);
    // The saved card is a billing detail: titular, co-titular or SaaS admin only (15/12/2026).
    if (!(await canSeeBillingDetails(context, ownerId))) return { paymentMethod: null };
    const { customer, subscription } = await customerOf(ownerId);
    if (!customer) return { paymentMethod: null };
    const { stripeRequest } = await import("@/lib/billing/stripe.server");
    try {
      let pm: any = null;
      if (subscription) {
        const sub = await stripeRequest<any>(
          "GET",
          `/subscriptions/${encodeURIComponent(subscription)}`,
          {
            expand: ["default_payment_method"],
          },
        );
        pm = sub.default_payment_method;
      }
      if (!pm) {
        const cus = await stripeRequest<any>("GET", `/customers/${encodeURIComponent(customer)}`, {
          expand: ["invoice_settings.default_payment_method"],
        });
        pm = cus.invoice_settings?.default_payment_method;
      }
      if (!pm || typeof pm === "string") return { paymentMethod: null };
      return {
        paymentMethod: {
          type: pm.type ?? "card",
          brand: pm.card?.brand ?? null,
          last4: pm.card?.last4 ?? null,
          expiryMonth: pm.card?.exp_month ?? null,
          expiryYear: pm.card?.exp_year ?? null,
          cardholderName: pm.billing_details?.name ?? null,
        },
      };
    } catch {
      return { paymentMethod: null };
    }
  });


/**
 * Cadastro ou troca do cartão de uma conta SEM assinatura na Stripe (conta isenta): abre a página
 * hospedada da Stripe só para salvar o cartão. Ao voltar, `refreshCardCheck` confere o cartão.
 */
export const startCardSetup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { ownerId?: string | null; returnPath?: string } | undefined) =>
    z
      .object({
        ownerId: z.string().uuid().nullish(),
        returnPath: z
          .string()
          .regex(/^\/(?![/\\])[A-Za-z0-9/_\-?=&.]*$/)
          .max(200)
          .optional(),
      })
      .optional()
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const ownerId = await ownerFor(context, data?.ownerId);
    await assertTitularOrAdmin(context, ownerId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { stripeRequest, stripeEnv } = await import("@/lib/billing/stripe.server");
    const customer = await ensureStripeCustomer(ownerId);
    // Guarda o cliente já agora: o retorno e o webhook o encontram sem depender da assinatura.
    await (supabaseAdmin as any)
      .from("account_card_checks")
      .upsert(
        { user_id: ownerId, environment: stripeEnv(), stripe_customer_id: customer },
        { onConflict: "user_id", ignoreDuplicates: true },
      );
    const base = data?.returnPath ?? "/admin/administrativo?tab=perfil";
    const sep = base.includes("?") ? "&" : "?";
    const session = await stripeRequest<{ url: string }>("POST", "/checkout/sessions", {
      mode: "setup",
      customer,
      currency: "brl",
      payment_method_types: ["card"],
      locale: "pt-BR",
      success_url: await originUrl(`${base}${sep}card=ok`),
      cancel_url: await originUrl(base),
      metadata: { app: "conciergeia", purpose: "card_check", user_id: ownerId },
    });
    return { url: session.url };
  });

/** Confere o cartão da conta agora (volta do cadastro) e devolve o resultado. */
export const refreshCardCheck = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { ownerId?: string | null } | undefined) => OwnerInput.parse(d))
  .handler(async ({ data, context }) => {
    const ownerId = await ownerFor(context, data?.ownerId);
    await assertTitularOrAdmin(context, ownerId);
    const { customer } = await customerOf(ownerId);
    if (!customer) return { status: "missing" as const };
    const { checkAccountCard } = await import("@/lib/billing/card-check.server");
    return { status: await checkAccountCard(ownerId, customer) };
  });

/**
 * Janela de cartão dentro do sistema (Stripe Elements): prepara o cadastro do cartão da conta.
 * Serve para conta isenta, conta paga e troca depois de pagamento recusado.
 */
export const createCardSetupIntent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { ownerId?: string | null } | undefined) => OwnerInput.parse(d))
  .handler(async ({ data, context }) => {
    const ownerId = await ownerFor(context, data?.ownerId);
    await assertTitularOrAdmin(context, ownerId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { stripeRequest, stripeEnv } = await import("@/lib/billing/stripe.server");
    const customer = await ensureStripeCustomer(ownerId);
    await (supabaseAdmin as any)
      .from("account_card_checks")
      .upsert(
        { user_id: ownerId, environment: stripeEnv(), stripe_customer_id: customer },
        { onConflict: "user_id", ignoreDuplicates: true },
      );
    const si = await stripeRequest<{ id: string; client_secret: string }>(
      "POST",
      "/setup_intents",
      {
        customer,
        payment_method_types: ["card"],
        usage: "off_session",
        metadata: { app: "conciergeia", purpose: "card_window", user_id: ownerId },
      },
    );
    return { clientSecret: si.client_secret, setupIntentId: si.id };
  });

/**
 * Fecha o cadastro feito na janela: o cartão aprovado vira o padrão do cliente e da assinatura, a
 * fatura recusada em aberto é tentada de novo e o resultado fica gravado como "verificado".
 */
export const finishCardSetup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { ownerId?: string | null; setupIntentId: string } | undefined) =>
    z
      .object({
        ownerId: z.string().uuid().nullish(),
        setupIntentId: z.string().regex(/^seti_[A-Za-z0-9]+$/),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const ownerId = await ownerFor(context, data.ownerId);
    await assertTitularOrAdmin(context, ownerId);
    const { stripeRequest } = await import("@/lib/billing/stripe.server");
    const { customer, subscription } = await customerOf(ownerId);
    if (!customer) throw new Error("Conta sem cadastro de pagamento.");
    // Lê o resultado na Stripe: nunca confia no que o navegador diz.
    const si = await stripeRequest<{
      status: string;
      customer: string | null;
      payment_method: string | null;
      metadata?: Record<string, string>;
    }>("GET", `/setup_intents/${encodeURIComponent(data.setupIntentId)}`);
    if (si.customer !== customer || si.metadata?.user_id !== ownerId)
      throw new Error("Cadastro de cartão inválido.");
    if (si.status !== "succeeded" || !si.payment_method)
      throw new Error("O cartão não foi aprovado.");
    await stripeRequest("POST", `/customers/${encodeURIComponent(customer)}`, {
      invoice_settings: { default_payment_method: si.payment_method },
    });
    if (subscription) {
      await stripeRequest("POST", `/subscriptions/${encodeURIComponent(subscription)}`, {
        default_payment_method: si.payment_method,
      }).catch(() => undefined);
    }
    // Pagamento recusado em aberto: tenta de novo com o cartão novo (a janela de bloqueio sai sozinha).
    const open = await stripeRequest<{ data: Array<{ id: string; attempt_count?: number }> }>(
      "GET",
      "/invoices",
      {
        customer,
        status: "open",
        limit: 5,
      },
    ).catch(() => ({ data: [] as Array<{ id: string; attempt_count?: number }> }));
    for (const inv of open.data) {
      if (!inv.attempt_count) continue;
      await stripeRequest("POST", `/invoices/${encodeURIComponent(inv.id)}/pay`, {
        payment_method: si.payment_method,
      }).catch(() => undefined);
    }
    const { saveCardCheck } = await import("@/lib/billing/card-check.server");
    await saveCardCheck(ownerId, customer, { status: "ok", message: null });
    return { ok: true as const };
  });

/**
 * ATIVAÇÃO DE IMÓVEIS (jornada do novo assinante, quadros 9.1 e 10.1; decisão do titular, 11/12/2026).
 *
 * Importar não cobra nada: o imóvel só entra na cobrança quando é ATIVADO (`properties.activated_at`).
 *  - 1ª ativação da conta (sem assinatura): cria a assinatura na Stripe com o cartão já validado no
 *    passo a passo (`account_card_checks`), vencimento no dia 25 e o proporcional de hoje até lá.
 *  - Conta que já tem assinatura: marca a ativação e a fila de cobrança ajusta a quantidade
 *    (`syncListingBilling`, com o livro de ativações e o estorno de 7 dias).
 * O servidor confere de novo se cada imóvel está pronto; nada vindo do navegador é aceito sem conferir.
 */
export const parseActivateProperties = (d: unknown) =>
    z.object({ propertyIds: z.array(z.string().uuid()).min(1).max(100) }).parse(d);
export const activateProperties = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseActivateProperties)
  .handler(async ({ data, context }) => runActivateProperties(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runActivateProperties = createServerOnlyFn(async (data: ReturnType<typeof parseActivateProperties>, context: ScreenContext) => {
    const ownerId = await ownerFor(context, null);
    await assertTitularOrAdmin(context, ownerId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const { loadSetupItems } = await import("@/lib/onboarding.server");
    const items = await loadSetupItems(db, ownerId);
    const ids = Array.from(new Set(data.propertyIds));
    const notReady = ids.filter((id) => !items.find((i) => i.id === id)?.ready);
    if (notReady.length)
      throw new Error("Algum imóvel ainda não está pronto. Conclua o checklist antes de ativar.");

    const { stripeRequest, stripeEnv } = await import("@/lib/billing/stripe.server");
    const { data: live } = await db
      .from("subscriptions")
      .select("id, stripe_subscription_id")
      .eq("user_id", ownerId)
      .eq("environment", stripeEnv())
      .not("stripe_subscription_id", "is", null)
      .in("status", ["active", "past_due", "trialing", "unpaid"])
      .limit(1);

    const now = new Date().toISOString();
    const { error: upErr } = await db
      .from("properties")
      .update({ activated_at: now } as never)
      .eq("owner_id", ownerId)
      .in("id", ids)
      .is("activated_at", null);
    if (upErr) {
      console.error("[billing] activated_at", upErr.message);
      throw new Error("Não conseguimos ativar agora. Tente de novo em instantes.");
    }

    if ((live ?? []).length) {
      const { enqueueBillingSync } = await import("@/lib/billing/billing-sync.server");
      await enqueueBillingSync(ownerId);
      return { ok: true as const, created: false };
    }

    // Primeira ativação: a assinatura nasce agora, com o cartão validado no passo a passo.
    try {
      const { customer } = await customerOf(ownerId);
      if (!customer) throw new Error("Cadastre um cartão de crédito antes de ativar.");
      const cus = await stripeRequest<{ invoice_settings?: { default_payment_method?: string | null } }>(
        "GET",
        `/customers/${encodeURIComponent(customer)}`,
      );
      const pm = cus.invoice_settings?.default_payment_method ?? null;
      if (!pm) throw new Error("Cadastre um cartão de crédito antes de ativar.");
      const { loadBillingTerms, priceIdForTerms, ensureCourtesyCoupon, courtesyEndSeconds } =
        await import("@/lib/billing/billing-terms.server");
      const { nextBillingAnchor } = await import("@/lib/billing/listing-billing");
      const { loadConnectedListings } = await import("@/lib/billing/connected-listings.server");
      const terms = await loadBillingTerms(supabaseAdmin, ownerId);
      const [priceId, units] = await Promise.all([
        priceIdForTerms(ownerId, terms),
        loadConnectedListings(supabaseAdmin, ownerId),
      ]);
      const nowSec = Math.floor(Date.now() / 1000);
      const trialEnd = courtesyEndSeconds(terms, nowSec);
      const sub = await stripeRequest<any>(
        "POST",
        "/subscriptions",
        {
          customer,
          default_payment_method: pm,
          items: [{ price: priceId, quantity: Math.max(1, units.length) }],
          ...(terms.courtesy ? { discounts: [{ coupon: await ensureCourtesyCoupon() }] } : {}),
          ...(trialEnd
            ? { trial_end: trialEnd }
            : { billing_cycle_anchor: nextBillingAnchor(nowSec), proration_behavior: "create_prorations" }),
          payment_behavior: "error_if_incomplete",
          metadata: { user_id: ownerId, app: "conciergeia", origin: "first_activation" },
        },
        { idempotencyKey: `first-activation:${ownerId}:${ids.sort().join(",")}` },
      );
      const { upsertSubscriptionFromStripe } = await import("@/lib/billing/billing-sync.server");
      await upsertSubscriptionFromStripe(sub);
      const { auditBilling } = await import("@/lib/audit/platform.server");
      await auditBilling("first_activation", {
        userId: ownerId,
        entityId: sub.id,
        description: `Primeira ativação: ${ids.length} imóvel(is); assinatura criada com o cartão validado.`,
        metadata: { properties: ids.length, units: units.length },
      });
      return { ok: true as const, created: true };
    } catch (e) {
      // Sem assinatura, nenhum imóvel fica marcado como ativo (o cliente tenta de novo).
      await db.from("properties").update({ activated_at: null } as never).eq("owner_id", ownerId).in("id", ids);
      const { friendlyErrorMessage } = await import("@/lib/friendly-error");
      const raw = e instanceof Error ? e.message : "";
      if (/card|cart[aã]o|declin|recus/i.test(raw))
        throw new Error("O cartão foi recusado. Atualize o cartão e tente de novo.");
      throw new Error(friendlyErrorMessage(e, "Não conseguimos ativar agora. Tente de novo em instantes."));
    }
  });

