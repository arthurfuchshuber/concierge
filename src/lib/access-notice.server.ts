// REGRA: toda alteração de acesso é avisada por e-mail ao destinatário. Aviso de "acesso retirado", usado pela equipe e pelo
// cancelamento de prestador. Falha no envio nunca desfaz nem impede a retirada.
export async function sendAccessRemovedNotice(input: { accountId: string; memberUserId: string; key: string }): Promise<void> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [{ data: u }, { data: prof }] = await Promise.all([
      supabaseAdmin.auth.admin.getUserById(input.memberUserId),
      supabaseAdmin.from("profiles").select("full_name, trade_name").eq("id", input.accountId).maybeSingle(),
    ]);
    const email = u?.user?.email;
    if (!email) return;
    const { sendAppEmail } = await import("@/lib/email/send-app-email.server");
    await sendAppEmail({
      templateName: "access-notice",
      recipientEmail: email,
      idempotencyKey: `access-removed-${input.key}-${Date.now()}`,
      templateData: {
        kind: "removed",
        accountName: ((prof?.trade_name as string) || (prof?.full_name as string)) ?? null,
      },
    });
  } catch (e) {
    console.error("[access-notice] falha no envio", e instanceof Error ? e.message : e);
  }
}
