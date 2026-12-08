import { createFileRoute } from "@tanstack/react-router";

/**
 * Cron da varredura pós-pausa (agendar a cada 5 min): a IA volta nas mensagens do hóspede que chegaram durante a
 * pausa humana e ficaram sem resposta. FAIL-CLOSED: sem `CRON_SECRET` ou com segredo diferente ⇒ 401
 * padronizado (`verifyCronSecret`, tempo constante; Bearer ou `x-cron-secret`).
 */
async function handle(request: Request): Promise<Response> {
  // Guarda canônica dos crons (Fase 4, 08/12/2026): comparação em tempo constante, Bearer ou `x-cron-secret`.
  const { verifyCronSecret, unauthorizedCronResponse } = await import("@/lib/cron-auth.server");
  if (!verifyCronSecret(request)) return unauthorizedCronResponse();
  const { runPostPauseSweep } = await import("@/lib/post-pause-sweep.server");
  return Response.json(await runPostPauseSweep());
}

export const Route = createFileRoute("/api/public/cron/pos-pausa")({
  server: { handlers: { GET: ({ request }) => handle(request), POST: ({ request }) => handle(request) } },
});
