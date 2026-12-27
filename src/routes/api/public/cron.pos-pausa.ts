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
  const { runPostPauseSweep, releaseExpiredTakeovers } = await import("@/lib/post-pause-sweep.server");
  const sweep = await runPostPauseSweep();
  // M7.5.68: turno que o servidor encerrou no meio (ou que nem começou) ganha uma nova vez; na segunda, a equipe é avisada
  const { runDeadTurnResume } = await import("@/lib/dead-turn-resume.server");
  const deadTurns = await runDeadTurnResume();
  // M7.5.49: conversa em "Humano" que ninguém está atendendo volta à IA (sem mensagem e sem modelo)
  const takeovers = await releaseExpiredTakeovers();
  // M7.1-CREDS-04 (desligada por padrão): conversas à espera de uma credencial que voltou ao cadastro
  const { runCredentialResume } = await import("@/lib/credential-resume.server");
  // M7.5.58: fala da equipe sobre entrada ou saída que a IA não conseguiu ler na hora
  const { runHostMilestoneRereads } = await import("@/lib/host-milestone/unread.server");
  const hostMilestones = await runHostMilestoneRereads();
  return Response.json({ ...sweep, deadTurns, takeovers, hostMilestones, credentialResume: await runCredentialResume() });
}

export const Route = createFileRoute("/api/public/cron/pos-pausa")({
  server: { handlers: { GET: ({ request }) => handle(request), POST: ({ request }) => handle(request) } },
});
