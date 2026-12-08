import { createFileRoute } from "@tanstack/react-router";

/**
 * Cron do vigia de encaminhamentos sem resposta (agendar a cada 5 min). FAIL-CLOSED: sem `CRON_SECRET` configurado
 * ou com segredo diferente ⇒ 401 padronizado (`verifyCronSecret`, tempo constante). Aceita `Authorization: Bearer`
 * ou `x-cron-secret`, como os demais crons do projeto.
 */
async function handle(request: Request): Promise<Response> {
  // Guarda canônica dos crons (Fase 4, 08/12/2026): comparação em tempo constante, Bearer ou `x-cron-secret`.
  const { verifyCronSecret, unauthorizedCronResponse } = await import("@/lib/cron-auth.server");
  if (!verifyCronSecret(request)) return unauthorizedCronResponse();
  const { runHandoffWatchdog } = await import("@/lib/handoff-watchdog.server");
  const out = await runHandoffWatchdog();
  return Response.json(out);
}

export const Route = createFileRoute("/api/public/cron/handoff-watchdog")({
  server: { handlers: { GET: ({ request }) => handle(request), POST: ({ request }) => handle(request) } },
});
