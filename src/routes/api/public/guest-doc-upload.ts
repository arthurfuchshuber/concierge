import { createFileRoute } from "@tanstack/react-router";
// Cabeçalhos defensivos (no-store + nosniff) e recusa padronizada de acesso ao guia (Fase 47, 13/12/2026).
import { securePublicHandler, guideAccessDeniedResponse } from "@/lib/public-response-security.server";
import { z } from "zod";
import { AI_MODELS } from "@/lib/llm/models";
import { parseJsonObject } from "@/lib/safe-json";

// Upload de documento pessoal pelo hóspede durante o formulário de primeiro acesso.
// A IA (Gemini vision) faz a checagem de legibilidade e retorna feedback.

const MAX_BYTES = 12 * 1024 * 1024; // 12 MB

const ALLOWED_MIME: Record<string, true> = {
  "image/jpeg": true,
  "image/png": true,
  "image/webp": true,
  "image/heic": true,
  "image/heif": true,
  "application/pdf": true,
};

const Meta = z.object({
  slug: z.string().regex(/^[a-z0-9-]{1,64}$/),
});

function extFromMime(mime: string): string {
  const map: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/heic": "heic",
    "image/heif": "heif",
    "application/pdf": "pdf",
  };
  return map[mime] ?? "bin";
}

async function checkLegibilityWithGemini(base64: string, mime: string, propertyId: string): Promise<{ legible: boolean; reason: string }> {
  const apiKey = process.env.LOVABLE_API_KEY;
  if (!apiKey) return { legible: true, reason: "" };
  try {
    const { AI_GATEWAY_BASE_URL, meteredFetch } = await import("@/lib/ai-cost/metered-fetch.server");
    const { res } = await meteredFetch(`${AI_GATEWAY_BASE_URL}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: AI_MODELS.documents,
        messages: [
          {
            role: "system",
            content:
              "Você é um verificador de qualidade de fotos de documentos pessoais (RG, CNH, passaporte, CPF). Responda APENAS em JSON válido no formato {\"legible\": boolean, \"reason\": string}. legible=true somente se: (a) parece um documento pessoal, (b) todos os textos principais estão nítidos e legíveis, (c) sem reflexos ou cortes graves, (d) enquadramento adequado. Em português. reason curto (máx 120 chars).",
          },
          {
            role: "user",
            content: [
              { type: "text", text: "Este documento está legível para envio à portaria?" },
              { type: "image_url", image_url: { url: `data:${mime};base64,${base64}` } },
            ],
          },
        ],
        temperature: 0.1,
      }),
    }, { cost: { origin: "document.guest_document_check", propertyId }, model: AI_MODELS.documents, wire: "chat" });
    if (!res.ok) return { legible: true, reason: "" };
    const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const raw = json.choices?.[0]?.message?.content ?? "";
    const cleaned = raw.replace(/```json|```/g, "").trim();
    const parsed = parseJsonObject<{ legible?: boolean; reason?: string }>(cleaned) ?? {};
    return {
      legible: parsed.legible !== false,
      reason: typeof parsed.reason === "string" ? parsed.reason.slice(0, 200) : "",
    };
  } catch {
    return { legible: true, reason: "" };
  }
}

import { tooManyRequests, rateLimitedResponse } from "@/lib/public-rate-limit.server";

export const Route = createFileRoute("/api/public/guest-doc-upload")({
  server: {
    handlers: {
      POST: securePublicHandler("guest-doc-upload:POST", async ({ request }: { request: Request }) => {
        // Upload anônimo com custo de storage + visão de IA: limita por IP.
        if (tooManyRequests(request, "guest-doc-upload", 10, 60_000)) return rateLimitedResponse();
        let form: FormData;
        try {
          form = await request.formData();
        } catch {
          return new Response(JSON.stringify({ error: "invalid_form" }), { status: 400 });
        }
        const parsed = Meta.safeParse({ slug: form.get("slug") });
        if (!parsed.success) {
          return new Response(JSON.stringify({ error: "invalid_meta" }), { status: 400 });
        }
        const file = form.get("file");
        if (!(file instanceof File)) {
          return new Response(JSON.stringify({ error: "no_file" }), { status: 400 });
        }
        if (file.size > MAX_BYTES) {
          return new Response(JSON.stringify({ error: "file_too_large" }), { status: 413 });
        }
        const mime = (file.type || "").toLowerCase();
        if (!ALLOWED_MIME[mime]) {
          return new Response(JSON.stringify({ error: "mime_not_allowed" }), { status: 415 });
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: prop } = await supabaseAdmin
          .from("properties")
          .select("id, published, access_mode, pin_code")
          .eq("slug", parsed.data.slug)
          .eq("published", true)
          .maybeSingle();
        // ANTI-ENUMERAÇÃO (Fase 47): inexistente e bloqueado por PIN respondem igual.
        if (!prop) return guideAccessDeniedResponse();

        // PASSE DE IDENTIFICAÇÃO (25/09/2026): só hóspede identificado aciona
        // a conferência paga do documento.
        const { verifyGuestPassInfo, GUEST_PASS_MISSING } = await import("@/lib/guest-pass.server");
        const passInfo = verifyGuestPassInfo(
          request.headers.get("x-guest-pass"),
          `guide:${(prop as { id: string }).id}`,
        );
        // Só hóspede com código de reserva ativo conferido na 1ª etapa envia documento.
        // O formulário ainda não foi concluído aqui, então a reserva é relida pelo código do próprio passe.
        const { lookupReservationByCode } = await import("@/lib/guest-access.server");
        const activeStay =
          !!passInfo?.verified &&
          !!passInfo.code &&
          (await lookupReservationByCode(parsed.data.slug, (prop as { id: string }).id, passInfo.code)).ok;
        if (!activeStay) {
          return new Response(JSON.stringify({ error: "needs_pass", message: GUEST_PASS_MISSING }), { status: 401 });
        }

        // Guia com PIN: só quem já provou o PIN envia documento (cookie assinado).
        const p = prop as { id: string; access_mode?: string | null; pin_code?: string | null };
        if (p.access_mode === "pin") {
          const { getCookie } = await import("@tanstack/react-start/server");
          const guestAccess = await import("@/lib/guest-access.server");
          const pinOk = await guestAccess.verifyPinCookie(
            "pin",
            p.id,
            p.pin_code ?? null,
            getCookie(guestAccess.pinCookieName("pin", p.id)) ?? null,
          );
          if (!pinOk) return guideAccessDeniedResponse();
        }

        // Teto de custo do dia (storage + visão de IA) por imóvel, por origem
        // da chamada e global — a rota é aberta e cada envio custa dinheiro.
        const { allowPaidGuestUse, allowDailyBudget, clientIpFrom } = await import(
          "@/lib/public-rate-limit.server"
        );
        if (!allowDailyBudget(`guest-doc:ip:${clientIpFrom(request)}`, 30)) {
          return new Response(JSON.stringify({ error: "rate_limited" }), { status: 429 });
        }
        if (!allowPaidGuestUse({ scope: "guest-doc", propertyId: p.id, perProperty: 60, global: 600 })) {
          return new Response(JSON.stringify({ error: "rate_limited" }), { status: 429 });
        }



        const ext = extFromMime(mime);
        const objectId = crypto.randomUUID();
        const path = `${prop.id}/${objectId}.${ext}`;
        const buffer = new Uint8Array(await file.arrayBuffer());
        const { error: upErr } = await supabaseAdmin.storage
          .from("guest-documents")
          .upload(path, buffer, { contentType: mime, upsert: false });
        if (upErr) {
          return new Response(JSON.stringify({ error: "upload_failed" }), { status: 500 });
        }

        // Checagem paga por IA só para hóspede com código de reserva conferido
        // (25/09/2026). Os demais enviam o documento sem a checagem de nitidez.
        let legibility = { legible: true, reason: "" };
        if (mime.startsWith("image/") && mime !== "image/heic" && mime !== "image/heif") {
          let bin = "";
          const chunk = 0x8000;
          for (let i = 0; i < buffer.length; i += chunk) {
            bin += String.fromCharCode(...buffer.subarray(i, i + chunk));
          }
          const base64 = btoa(bin);
          legibility = await checkLegibilityWithGemini(base64, mime, prop.id);
        }

        return new Response(
          JSON.stringify({
            path,
            name: file.name ?? null,
            mime,
            size: file.size,
            legible: legibility.legible,
            reason: legibility.reason,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }),
    },
  },
});
