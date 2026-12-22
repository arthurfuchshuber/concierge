/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * PASSO A PASSO DO NOVO ASSINANTE (board da jornada, quadros 2.4 a 9.2; titular, 13/12/2026).
 *
 * Funções de servidor da jornada. Todas agem só na conta do PRÓPRIO titular: a jornada existe enquanto a
 * conta não tem assinatura (sem anúncio ativo), e membros de equipe nunca passam por ela.
 */
import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import type { ScreenContext } from "@/lib/screen-routine";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ACCESS_METHODS, accessModeForMethod, methodFromLockLabel, type AccessMethodId } from "@/lib/property-credentials";

async function admin(): Promise<any> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

async function hasLiveSubscription(db: any, ownerId: string): Promise<boolean> {
  const { data } = await db
    .from("subscriptions")
    .select("id")
    .eq("user_id", ownerId)
    .in("status", ["active", "past_due", "trialing", "unpaid"])
    .limit(1);
  return (data ?? []).length > 0;
}

export type OnboardingState = {
  personalDone: boolean;
  companyDone: boolean;
  cardOk: boolean;
  airbnbAccounts: Array<{ channelId: string; title: string; listings: number | null; imported: number }>;
  mode: "light" | "full";
  modeChosen: boolean;
  imported: number;
  pendingFull: number;
  activated: number;
};

/** Onde a pessoa está na jornada: tudo lido do estado real da conta. */
export const getOnboardingState = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => runGetOnboardingState(undefined, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runGetOnboardingState = createServerOnlyFn(async (_data: undefined, context: ScreenContext): Promise<OnboardingState> => {
    const ownerId = context.userId;
    const db = await admin();
    const [{ data: profile }, { data: company }, { data: card }] = await Promise.all([
      db.from("profiles").select("full_name, cpf, birth_date, phone").eq("id", ownerId).maybeSingle(),
      db.from("account_companies").select("*").eq("owner_id", ownerId).maybeSingle(),
      db.from("account_card_checks").select("status").eq("user_id", ownerId).maybeSingle(),
    ]);
    const filled = (v: unknown) => typeof v === "string" && v.trim().length > 0;
    const personalDone =
      filled(profile?.full_name) && String(profile?.cpf ?? "").replace(/\D/g, "").length === 11 && filled(profile?.birth_date) && filled(profile?.phone);
    let companyDone = company?.is_company !== true;
    if (company?.is_company === true && company.cnpj) {
      const { missingCompanyFields } = await import("@/lib/company-profile.shared");
      companyDone =
        missingCompanyFields({
          cnpj: company.cnpj ?? "",
          situation: company.situation ?? "",
          legalName: company.legal_name ?? "",
          tradeName: company.trade_name ?? "",
          email: company.email ?? "",
          phone: company.phone ?? "",
          cep: company.cep ?? "",
          street: company.street ?? "",
          number: company.number ?? "",
          city: company.city ?? "",
          state: company.state ?? "",
          taxRegime: company.tax_regime ?? "",
          municipalRegistration: company.municipal_registration ?? "",
        }).length === 0;
    } else if (company?.is_company === true) companyDone = false;

    const [{ listAccounts }, { getAccountMode }, { loadSetupItems }] = await Promise.all([
      import("@/lib/airbnb-accounts.server"),
      import("@/lib/channex-mode.server"),
      import("@/lib/onboarding.server"),
    ]);
    const [accounts, mode, items] = await Promise.all([
      listAccounts(db, ownerId).catch(() => []),
      getAccountMode(ownerId),
      loadSetupItems(db, ownerId),
    ]);
    let pendingFull = 0;
    if (mode.mode === "full" && items.length) {
      const { listPendingFullConnections } = await import("@/lib/channex-full-connect.server");
      pendingFull = (await listPendingFullConnections(ownerId).catch(() => [])).length;
    }
    return {
      personalDone,
      companyDone,
      cardOk: card?.status === "ok",
      airbnbAccounts: accounts
        .filter((a) => a.status === "active")
        .map((a) => ({ channelId: a.channelId, title: a.title, listings: a.listings, imported: a.imported })),
      mode: mode.mode === "full" ? "full" : "light",
      modeChosen: !!mode.modeChangedAt,
      imported: items.length,
      pendingFull,
      activated: items.filter((i) => i.activated).length,
    };
  });


/** 7.5: Modo Leve ou Full, escolhido UMA vez (1ª conta do Airbnb) e válido para a conta inteira. O Full é gravado
 * já aqui (titular, 13/12): a conferência das diárias acontece anúncio a anúncio na 8.7, antes de ligar cada um. */
export const chooseOnboardingMode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ mode: z.enum(["light", "full"]) }).parse(d))
  .handler(async ({ data, context }) => {
    const ownerId = context.userId;
    const db = await admin();
    if (await hasLiveSubscription(db, ownerId)) throw new Error("O modo de operação muda em Integrações.");
    const { getAccountMode, saveAccountMode } = await import("@/lib/channex-mode.server");
    const cur = await getAccountMode(ownerId);
    if (cur.modeChangedAt && cur.mode !== data.mode) throw new Error("O modo de operação já foi escolhido. Para mudar, fale com o suporte.");
    await saveAccountMode(ownerId, { operation_mode: data.mode, mode_changed_at: new Date().toISOString() }, ownerId);
    return { ok: true as const };
  });

/** 9.0a / 9.1: imóveis importados com o checklist de ativação de cada um. */
export const listSetupItems = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => runListSetupItems(undefined, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runListSetupItems = createServerOnlyFn(async (_data: undefined, context: ScreenContext) => {
    const { loadSetupItems } = await import("@/lib/onboarding.server");
    return { items: await loadSetupItems(await admin(), context.userId) };
  });


async function ownProperty(db: any, ownerId: string, propertyId: string) {
  const { data, error } = await db
    .from("properties")
    .select("id, name, city, state, hero_image_url, owner_contact_id, lock_label, access_mode, lock_code, gate_code, checkin_instructions, lock_instructions, wifi_ssid, wifi_password, airbnb_listing_url, checkin_time, checkout_time")
    .eq("id", propertyId)
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (error || !data) throw new Error("Imóvel não encontrado.");
  return data;
}

export type AccessSetup = {
  id: string;
  name: string;
  city: string | null;
  ownerName: string | null;
  /** Sem URL de foto: só informa se o imóvel tem foto principal própria (a tela decide a miniatura pelo resolvedor de capas). */
  hasOwnHero: boolean;
  method: AccessMethodId | null;
  /** O método veio do próprio anúncio do Airbnb. */
  methodFromAirbnb: boolean;
  checkinInstructions: string;
  wifiSsid: string;
  wifiPassword: string;
  hasLockCode: boolean;
  hasGateCode: boolean;
  /** Só o titular chega aqui (`ownProperty`): os códigos já salvos preenchem os campos da 9.0. */
  lockCode: string;
  gateCode: string;
  airbnbUrl: string | null;
  checkinTime: string | null;
  checkoutTime: string | null;
};

/** 9.0 / 9.2: o que veio do Airbnb para o imóvel e os códigos de acesso (só para o titular do imóvel). */
export const parseGetAccessSetup = (d: unknown) => z.object({ propertyId: z.string().uuid() }).parse(d);
export const getAccessSetup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseGetAccessSetup)
  .handler(async ({ data, context }) => runGetAccessSetup(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runGetAccessSetup = createServerOnlyFn(async (data: ReturnType<typeof parseGetAccessSetup>, context: ScreenContext): Promise<AccessSetup> => {
    const db = await admin();
    const p = await ownProperty(db, context.userId, data.propertyId);
    const [{ data: raw }, owner] = await Promise.all([
      db.from("property_listing_raw_data").select("normalized").eq("property_id", p.id).maybeSingle(),
      p.owner_contact_id
        ? db.from("property_owners").select("name, trade_name").eq("id", p.owner_contact_id).eq("account_owner_id", context.userId).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);
    const { airbnbCategoryOf, methodFromAirbnbCategory, cityLabel } = await import("@/lib/onboarding.server");
    const saved = methodFromLockLabel(p.lock_label);
    const fromAirbnb = methodFromAirbnbCategory(airbnbCategoryOf(raw?.normalized));
    const s = (v: unknown) => (typeof v === "string" ? v.trim() : "");
    return {
      id: String(p.id),
      name: String(p.name ?? "Imóvel"),
      city: cityLabel(p.city, p.state),
      ownerName: owner?.data ? String(owner.data.trade_name || owner.data.name || "") || null : null,
      hasOwnHero: !!s(p.hero_image_url),
      method: saved ?? fromAirbnb,
      methodFromAirbnb: !saved && !!fromAirbnb,
      checkinInstructions: s(p.checkin_instructions) || s(p.lock_instructions),
      wifiSsid: s(p.wifi_ssid),
      wifiPassword: s(p.wifi_password),
      hasLockCode: !!s(p.lock_code),
      hasGateCode: !!s(p.gate_code),
      lockCode: s(p.lock_code),
      gateCode: s(p.gate_code),
      airbnbUrl: s(p.airbnb_listing_url) || null,
      checkinTime: s(p.checkin_time).slice(0, 5) || null,
      checkoutTime: s(p.checkout_time).slice(0, 5) || null,
    };
  });


/** 9.0 "Salvar e continuar": método de entrada + códigos opcionais (portão e porta). Campo vazio = mantém. */
export const parseSaveAccessSetup = (d: unknown) =>
    z
      .object({
        propertyId: z.string().uuid(),
        method: z.enum(ACCESS_METHODS.map((m) => m.id) as [AccessMethodId, ...AccessMethodId[]]),
        lockCode: z.string().max(200).optional(),
        gateCode: z.string().max(200).optional(),
      })
      .parse(d);
export const saveAccessSetup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseSaveAccessSetup)
  .handler(async ({ data, context }) => runSaveAccessSetup(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runSaveAccessSetup = createServerOnlyFn(async (data: ReturnType<typeof parseSaveAccessSetup>, context: ScreenContext) => {
    const db = await admin();
    const p = await ownProperty(db, context.userId, data.propertyId);
    const usesCode = ACCESS_METHODS.find((m) => m.id === data.method)!.usesCode;
    const patch: Record<string, unknown> = {};
    const label = ACCESS_METHODS.find((m) => m.id === data.method)!.label;
    // O método é o que marca o item "Acesso do hóspede" como concluído no checklist.
    // Imóvel recém-importado no passo a passo: o nome do método vai para `lock_label` (linha "Ponto da porta").
    patch.lock_label = label;
    const mode = accessModeForMethod(data.method, p.access_mode);
    if (mode !== p.access_mode) patch.access_mode = mode;
    if (usesCode) {
      const t = (v?: string) => (v && v.trim() ? v.trim() : null);
      if (t(data.lockCode)) patch.lock_code = t(data.lockCode);
      if (t(data.gateCode)) patch.gate_code = t(data.gateCode);
    }
    (await import("@/lib/credential-write-guard")).assertCredentialsWritable(patch); // M7.1-CREDS-02
    const { error } = await db.from("properties").update(patch).eq("id", p.id);
    if (error) throw new Error("Não conseguimos salvar agora. Tente de novo.");
    const { writeAuditLog } = await import("@/lib/audit-log.server");
    await writeAuditLog("onboarding-access-audit", {
      action: "property.credentials.update",
      user_id: context.userId,
      table_name: "properties",
      record_id: p.id,
      metadata: { fields: Object.keys(patch), method: data.method, source: "passo-a-passo" },
    });
    return { ok: true as const };
  });


/**
 * 2.5 "Cancelar e excluir conta": só enquanto a conta está no passo a passo (sem assinatura). Desconecta as
 * contas do Airbnb, apaga o cartão guardado na Stripe e exclui o acesso com os dados da conta.
 */
export const deleteMyAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const ownerId = context.userId;
    const db = await admin();
    if (await hasLiveSubscription(db, ownerId))
      throw new Error("Sua conta tem assinatura ativa. Para cancelar, use Administrativo › Assinatura.");
    const { count: memberships } = await db
      .from("account_members")
      .select("id", { count: "exact", head: true })
      .eq("member_user_id", ownerId)
      .neq("status", "revoked");
    if ((memberships ?? 0) > 0) throw new Error("Você participa da equipe de outra conta. Fale com o suporte para excluir seu acesso.");

    const { registry, disconnect } = await import("@/lib/airbnb-accounts.server");
    for (const r of await registry(db, ownerId).catch(() => [])) {
      await disconnect(db, ownerId, r.channex_channel_id).catch((e: unknown) =>
        console.warn("[onboarding] desconectar conta do Airbnb", e instanceof Error ? e.message : String(e)),
      );
    }
    const { data: card } = await db.from("account_card_checks").select("stripe_customer_id").eq("user_id", ownerId).maybeSingle();
    if (card?.stripe_customer_id) {
      const { stripeRequest } = await import("@/lib/billing/stripe.server");
      await stripeRequest("DELETE", `/customers/${encodeURIComponent(card.stripe_customer_id)}`).catch((e: unknown) =>
        console.warn("[onboarding] apagar cliente na Stripe", e instanceof Error ? e.message : String(e)),
      );
    }
    await db.from("properties").delete().eq("owner_id", ownerId);
    const { writeAuditLog } = await import("@/lib/audit-log.server");
    await writeAuditLog("onboarding-delete-audit", {
      action: "account.self_delete",
      user_id: ownerId,
      table_name: "auth.users",
      record_id: ownerId,
      metadata: { source: "passo-a-passo" },
    });
    const { error } = await db.auth.admin.deleteUser(ownerId);
    if (error) {
      console.error("[onboarding] excluir usuário", error.message);
      throw new Error("Não conseguimos excluir sua conta agora. Tente de novo ou fale com o suporte.");
    }
    return { ok: true as const };
  });
