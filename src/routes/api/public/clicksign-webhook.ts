import { createFileRoute } from "@tanstack/react-router";
import { createHmac } from "crypto";
import { z } from "zod";
// Comparação canônica em tempo constante (Fase 6, 08/12/2026): sem cópia local.
import { safeEqual } from "@/lib/cron-auth.server";

const UUID = z.string().uuid();

export const Route = createFileRoute("/api/public/clicksign-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const ownerId = new URL(request.url).searchParams.get("o") ?? "";
        if (!UUID.safeParse(ownerId).success) {
          return new Response("Invalid signature", { status: 401 });
        }

        const rawBody = await request.text();
        if (rawBody.length > 1_000_000) return new Response("Payload too large", { status: 413 });

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        const { data: cred } = await supabaseAdmin
          .from("host_integration_credentials")
          .select("webhook_secret")
          .eq("owner_id", ownerId)
          .eq("provider", "clicksign")
          .maybeSingle();

        const secret = (cred?.webhook_secret as string | null) ?? null;
        if (!secret) {
          // FAIL-CLOSED AUDITADO (Fase 47, 13/12/2026): conta sem credencial da ClickSign (ou id que não existe)
          // também deixa rastro, com a MESMA resposta da assinatura inválida. Varredura de ids de anfitrião fica
          // registrada e não distingue conta existente de inexistente.
          const { auditSecurity } = await import("@/lib/audit/platform.server");
          await auditSecurity("webhook_unconfigured_host", {
            description: "Webhook da ClickSign recusado: nenhuma credencial configurada para a conta informada.",
            entityType: "webhook",
            entityId: "clicksign",
            severity: "warning",
            metadata: { requested_owner_id: ownerId },
          });
          return new Response("Invalid signature", { status: 401 });
        }

        const header =
          request.headers.get("content-hmac") ??
          request.headers.get("Content-Hmac") ??
          "";
        const received = header.replace(/^sha256=/i, "").trim();
        const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
        if (!received || !safeEqual(received, expected)) {
          const { auditSecurity } = await import("@/lib/audit/platform.server");
          await auditSecurity("webhook_signature_invalid", {
            description: "Webhook da ClickSign recusado por assinatura inválida.",
            entityType: "webhook",
            entityId: "clicksign",
            severity: "warning",
          });
          return new Response("Invalid signature", { status: 401 });
        }

        let payload: Record<string, unknown>;
        try {
          payload = JSON.parse(rawBody) as Record<string, unknown>;
        } catch {
          return new Response("Invalid JSON", { status: 400 });
        }

        const doc = (payload["document"] ?? {}) as Record<string, unknown>;
        const key = typeof doc["key"] === "string" ? (doc["key"] as string) : null;

        if (key) {
          const downloads = (doc["downloads"] as Record<string, unknown> | undefined) ?? {};
          const signersRaw = doc["signers"] ?? [];
          const signers = Array.isArray(signersRaw) ? signersRaw : [];

          const { data: existing } = await supabaseAdmin
            .from("clicksign_documents")
            .select("id, status, stakeholder_type, stakeholder_id")
            .eq("account_owner_id", ownerId)
            .eq("document_key", key)
            .maybeSingle();

          const values = {
            account_owner_id: ownerId,
            document_key: key,
            name: (doc["filename"] as string) ?? (doc["path"] as string) ?? "Documento ClickSign",
            status: (doc["status"] as string) ?? "unknown",
            signers: signers as never,
            url_original: (downloads["original_file_url"] as string) ?? null,
            url_signed: (downloads["signed_file_url"] as string) ?? null,
            finished_at: (doc["finished_at"] as string) ?? null,
            raw: doc as never,
            synced_at: new Date().toISOString(),
          };

          if (existing) {
            await supabaseAdmin.from("clicksign_documents").update(values).eq("id", existing.id);
          } else {
            await supabaseAdmin.from("clicksign_documents").insert(values);
          }

          // Registra o evento na linha do tempo do cadastro vinculado.
          const stType = existing?.stakeholder_type as string | null;
          const stId = existing?.stakeholder_id as string | null;
          const prevStatus = (existing?.status as string | null) ?? null;
          if (stId && stType && stType !== "guest" && prevStatus !== values.status) {
            await supabaseAdmin.from("stakeholder_events").insert({
              account_owner_id: ownerId,
              stakeholder_type: stType,
              stakeholder_id: stId,
              kind: "clicksign",
              message: `Contrato "${values.name}" atualizado pelo ClickSign: ${prevStatus ?? "—"} → ${values.status}.`,
              metadata: {
                source: "clicksign_webhook",
                document_key: key,
                document_name: values.name,
                status: values.status,
                previous_status: prevStatus,
                signed_url: values.url_signed,
                finished_at: values.finished_at,
                at: new Date().toISOString(),
              } as never,
            });
          }
        }


        await supabaseAdmin
          .from("host_integration_credentials")
          .update({ webhook_last_event_at: new Date().toISOString() })
          .eq("owner_id", ownerId)
          .eq("provider", "clicksign");

        return new Response("ok");
      },
    },
  },
});
