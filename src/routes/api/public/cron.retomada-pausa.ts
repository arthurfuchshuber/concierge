import { createFileRoute } from "@tanstack/react-router";

/**
 * Cron da retomada depois da pausa (M7.5.94, agendar a cada 1 min): só a varredura pós-pausa, para a IA voltar logo que
 * os dez minutos terminam. Os outros trabalhos continuam em `cron/pos-pausa`, a cada 5 min, que também a roda: a reserva
 * por mensagem impede as duas de retomarem a mesma. FAIL-CLOSED, como os demais crons (`verifyCronSecret`).
 */
async function handle(request: Request): Promise<Response> {
  const { verifyCronSecret, unauthorizedCronResponse } = await import("@/lib/cron-auth.server");
  if (!verifyCronSecret(request)) return unauthorizedCronResponse();
  const { runPostPauseSweep } = await import("@/lib/post-pause-sweep.server");
  return Response.json(await runPostPauseSweep());
}

export const Route = createFileRoute("/api/public/cron/retomada-pausa")({
  server: {
    handlers: { GET: ({ request }) => handle(request), POST: ({ request }) => handle(request) },
  },
});
