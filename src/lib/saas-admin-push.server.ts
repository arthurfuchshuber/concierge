// Server-only: envia push para todos os admins do SaaS (role=admin em user_roles).
// Importar apenas dentro de handlers de server functions / server routes.
import type { PushPayload } from "@/lib/push.server";
import { loadDeviceSubscriptions, sendToDeviceGroups } from "@/lib/push-devices.server";

export async function notifySaasAdmins(payload: PushPayload): Promise<{ sent: number; failed: number }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const { data: roleRows } = await supabaseAdmin
    .from("user_roles")
    .select("user_id")
    .eq("role", "admin");

  const ids = Array.from(new Set((roleRows ?? []).map((r) => r.user_id as string)));
  if (ids.length === 0) return { sent: 0, failed: 0 };

  // 1 push por aparelho físico
  const devices = await loadDeviceSubscriptions(supabaseAdmin, ids);
  if (devices.length === 0) return { sent: 0, failed: 0 };
  const res = await sendToDeviceGroups(devices, payload);

  if (res.stale.length) {
    await supabaseAdmin.from("push_subscriptions").delete().in("id", res.stale);
  }
  return { sent: res.sent, failed: res.failed };
}

export async function notifySaasAdminsTrialStarted(opts: {
  userId: string;
  productId: string;
  environment: string;
  trialEndsAt: string | null;
}): Promise<void> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const [{ data: profile }, { data: userRes }] = await Promise.all([
      supabaseAdmin.from("profiles").select("full_name, trade_name, phone").eq("id", opts.userId).maybeSingle(),
      supabaseAdmin.auth.admin.getUserById(opts.userId),
    ]);

    const email = userRes?.user?.email ?? null;
    const name = ((profile?.trade_name as string | null)?.trim() || (profile?.full_name as string | null)?.trim()) || email || "Novo cliente";
    const envLabel = opts.environment === "live" ? "" : ` [${opts.environment}]`;
    // Mockup aprovado (07/11/2026): "🎉 Novo Trial: Cliente" + telefone.
    const phone = profile?.phone ? String(profile.phone).trim() : "";

    await notifySaasAdmins({
      title: `🎉 Novo Trial: ${name}${envLabel}`,
      body: phone || "Sem telefone cadastrado",
      data: {
        url: `/admin`,
        tag: `trial-${opts.userId}`,
      },
    });
  } catch (err) {
    console.error("notifySaasAdminsTrialStarted failed", err);
  }
}
