import { createFileRoute } from "@tanstack/react-router";
// Comparação canônica em tempo constante (Fase 47, 13/12/2026): `!==` vazava, pelo tempo de resposta, quantos
// caracteres iniciais do segredo o chamador acertou.
import { safeEqual } from "@/lib/cron-auth.server";
import { securePublicHandler } from "@/lib/public-response-security.server";
import type { TurnWait } from "@/lib/turn-queue-metric.server";

/**
 * TURNO DA IA EM REQUISIÇÃO PRÓPRIA (17/11/2026). Disparado pelo banco (`dispatch_guest_ai_turn`, pg_net com espera
 * de 150 s) logo depois que o webhook grava a mensagem do hóspede. Roda o MESMO turno do webhook
 * (`runAirbnbAiTurn`: geração, barreira pré-envio, encaminhamento, entrega) com os prazos de `LONG_TURN`.
 * Com `surface: "guide_chat"` (M7.5.23), é a retomada do chat do guia; sem `surface`, é o Airbnb, como sempre.
 * FAIL-CLOSED: sem `CRON_SECRET` ou com cabeçalho diferente ⇒ 401; corpo inválido ⇒ 400. O segredo é comparado
 * em tempo constante (`safeEqual`) e toda resposta sai com `no-store` + `nosniff` (Fase 47).
 */
async function handle(request: Request): Promise<Response> {
  // M7.5.69: hora da chegada, antes de qualquer leitura ou preparo
  const arrivedAt = Date.now();
  const secret = process.env["CRON_SECRET"];
  const given = request.headers.get("x-cron-secret") ?? request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!secret || !safeEqual(given, secret)) return new Response("unauthorized", { status: 401 });
  let body: unknown = null;
  try {
    body = await request.json();
  } catch {
    return new Response("invalid_json", { status: 400 });
  }
  const { readDispatchedAt, readWaits, trackTurnQueue } = await import("@/lib/turn-queue-metric.server");
  const dispatchedAt = readDispatchedAt(body, arrivedAt);
  const surface = (body as { surface?: unknown } | null)?.surface;
  if (surface !== undefined) {
    const { parseGuideResume, runGuideResumeTurn } = await import("@/lib/guide-turn.server");
    const resume = parseGuideResume(body);
    if (!resume) return new Response("invalid_turn", { status: 400 });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const ids = { surface: "guide_chat" as const, conversationId: resume.conversationId, messageId: resume.messageId };
    const left = await trackTurnQueue(supabaseAdmin, { ...ids, propertyId: null, tenantId: null }, dispatchedAt, arrivedAt);
    try {
      const outcome = await runGuideResumeTurn(supabaseAdmin, resume);
      console.log("[retomada-guia]", outcome, resume.conversationId);
    } catch (e) {
      console.error("[ia/turno] retomada do guia falhou", resume.conversationId, e);
      return Response.json({ ok: false }, { status: 500 });
    } finally {
      await left();
    }
    return Response.json({ ok: true });
  }
  const { parseAirbnbTurnPayload, runAirbnbAiTurn } = await import("@/lib/channex-messages.server");
  const turn = parseAirbnbTurnPayload(body);
  if (!turn) return new Response("invalid_turn", { status: 400 });
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const ids = { surface: "airbnb" as const, conversationId: turn.convId, messageId: turn.guestMessageId ?? "" };
  const left = await trackTurnQueue(supabaseAdmin, { ...ids, propertyId: turn.propertyId, tenantId: turn.ownerId }, dispatchedAt, arrivedAt, readWaits(body));
  const waits: TurnWait[] = [];
  const started = Date.now();
  try {
    await runAirbnbAiTurn(supabaseAdmin, turn, { longTurn: true, onWait: (w) => waits.push(w) });
  } catch (e) {
    console.error("[ia/turno] turno falhou", turn.convId, e);
    return Response.json({ ok: false, ms: Date.now() - started }, { status: 500 });
  } finally {
    await left(waits);
  }
  return Response.json({ ok: true, ms: Date.now() - started });
}

export const Route = createFileRoute("/api/public/ia/turno")({
  server: { handlers: { POST: securePublicHandler("ia/turno", ({ request }: { request: Request }) => handle(request)) } },
});
