import { createFileRoute } from "@tanstack/react-router";
import { safeEqual } from "@/lib/cron-auth.server";

/**
 * Webhook do Asaas (envio sequencial). Endereço da conta da empresa; as demais usam `/api/public/asaas-webhook?o=<conta>`.
 * Valida o token `asaas-access-token` e, a cada aviso, atualiza a cobrança ou transferência e
 * puxa só o extrato recente (incremental, idempotente). Substitui a busca periódica.
 */
export const Route = createFileRoute("/api/public/webhooks/asaas")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Endereço genérico do contrato universal (`/webhooks/<fornecedor>?o=<conta>`): cada conta tem o seu código.
        if (new URL(request.url).searchParams.has("o")) {
          const { receiveAccountWebhook } = await import("@/lib/integrations/webhook-router.server");
          return receiveAccountWebhook("asaas", request);
        }
        const secret = process.env["ASAAS_WEBHOOK_SECRET"];
        const token = request.headers.get("asaas-access-token") ?? "";
        if (!secret || !safeEqual(token, secret)) return new Response("Unauthorized", { status: 401 });
        try {
          const body: unknown = await request.json().catch(() => null);
          if (body && typeof body === "object") {
            const { applyAsaasEvent, touchIntegration, COMPANY_OWNER_ID } = await import("@/lib/asaas.server");
            await applyAsaasEvent(COMPANY_OWNER_ID, body as Record<string, unknown>);
            await touchIntegration(COMPANY_OWNER_ID, "asaas");
          }
          const { syncAsaas } = await import("@/lib/asaas.server");
          await syncAsaas();
          return Response.json({ received: true });
        } catch (err) {
          console.error("[webhook:asaas]", err instanceof Error ? err.message : "erro");
          // 500 faz o Asaas reenviar (fila sequencial), sem perder o aviso.
          return Response.json({ received: false }, { status: 500 });
        }
      },
    },
  },
});
