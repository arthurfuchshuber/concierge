import { createFileRoute } from "@tanstack/react-router";
import { rateLimitedResponse, tooManyRequests } from "@/lib/public-rate-limit.server";

/**
 * Versão da build em execução no servidor. O navegador de cada usuário
 * compara este valor com o da build que ele carregou; se mudar, a página
 * é recarregada automaticamente.
 *
 * Rota pública e sem autenticação: limitada a 120 chamadas por minuto por IP (Fase 4, 08/12/2026). Cada aba
 * consulta 1 vez por minuto, então o teto só barra abuso; o 429 não força recarga (`app-version.ts` ignora
 * respostas que não são 200).
 */
export const Route = createFileRoute("/api/public/version")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (tooManyRequests(request, "public-version", 120, 60_000)) {
          return rateLimitedResponse();
        }
        return new Response(
          JSON.stringify({ buildId: __APP_BUILD_ID__ }),
          {
            headers: {
              "content-type": "application/json",
              "cache-control": "no-store, no-cache, must-revalidate",
            },
          },
        );
      },
    },
  },
});
