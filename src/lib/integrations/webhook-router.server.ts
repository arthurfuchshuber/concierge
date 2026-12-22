import { integrationById } from "./registry.server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BODY = 1_000_000;

/**
 * Entrada única dos avisos por conta: `/api/public/webhooks/<fornecedor>?o=<conta>`.
 * Validação em tempo constante → cofre bruto e efeito no adaptador → sinal para as telas abertas relerem.
 * Conta inexistente, integração desligada e assinatura errada recebem a MESMA resposta, com rastro de segurança.
 */
export async function receiveAccountWebhook(provider: string, request: Request): Promise<Response> {
  const adapter = integrationById(provider);
  if (!adapter || adapter.webhook.kind !== "account") return new Response("Not found", { status: 404 });
  const denied = () => new Response("Unauthorized", { status: 401 });
  const owner = new URL(request.url).searchParams.get("o") ?? "";
  if (!UUID.test(owner)) return denied();
  const raw = await request.text();
  if (raw.length > MAX_BODY) return new Response("Payload too large", { status: 413 });

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: cred, error } = await supabaseAdmin
    .from("host_integration_credentials")
    .select("webhook_secret")
    .eq("owner_id", owner)
    .eq("provider", adapter.id)
    .maybeSingle();
  // Banco fora do ar não é assinatura errada: 503 faz o fornecedor tentar de novo.
  if (error) return new Response("Unavailable", { status: 503 });
  const secret = cred?.webhook_secret ?? "";
  if (!secret || !adapter.webhook.verify(request, raw, secret)) {
    const { auditSecurity } = await import("@/lib/audit/platform.server");
    await auditSecurity(secret ? "webhook_signature_invalid" : "webhook_unconfigured_host", {
      description: `Aviso de ${adapter.name} recusado.`,
      entityType: "webhook",
      entityId: adapter.id,
      severity: "warning",
      metadata: { requested_owner_id: owner },
    });
    return denied();
  }

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return new Response("Invalid JSON", { status: 400 });

  try {
    await adapter.handleWebhook(owner, payload as Record<string, unknown>);
    await supabaseAdmin.from("host_integration_credentials").update({ webhook_last_event_at: new Date().toISOString() }).eq("owner_id", owner).eq("provider", adapter.id);
    return Response.json({ received: true });
  } catch (e) {
    console.error(`[webhook:${adapter.id}]`, e instanceof Error ? e.message.slice(0, 120) : "erro");
    // 500 faz o fornecedor reenviar; aplicar o mesmo aviso de novo não muda nada.
    return Response.json({ received: false }, { status: 500 });
  }
}
