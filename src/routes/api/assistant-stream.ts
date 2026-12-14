/**
 * ASSISTENTE DO PAINEL, EM TEMPO REAL (20/09/2026).
 *
 * Pedido: "está demorando MUITO para responder". A medição mostrou 90 segundos
 * numa pergunta simples — e o modelo não era o problema sozinho: a resposta só
 * aparecia depois de pronta. Esta rota entrega o mesmo turno em SSE:
 *
 *   event: stage  → o que está sendo feito ("consultando pendências")
 *   event: delta  → a resposta, conforme é escrita
 *   event: done   → o payload completo (thread, fontes, ação preparada)
 *   event: error  → mensagem de erro, em português
 *
 * NÃO é `/api/public/*`: o chamador precisa mandar o token do usuário no
 * cabeçalho Authorization, exatamente como as server functions do painel. O
 * cliente criado aqui usa esse token, então o RLS continua valendo igual.
 */
import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import { AssistantAskInput } from "@/lib/assistant-run.shared";

/**
 * Prazo de segurança do turno: só existe para nenhuma rodada ficar pendurada para sempre. Fica acima do turno
 * mais longo medido (topo do raciocínio com 12 passos de ferramenta), então nunca corta uma resposta legítima.
 */
const TURN_SAFETY_TIMEOUT_MS = 300_000;

export const Route = createFileRoute("/api/assistant-stream")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const SUPABASE_URL = process.env["SUPABASE_URL"];
        const SUPABASE_PUBLISHABLE_KEY = process.env["SUPABASE_PUBLISHABLE_KEY"];
        if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
          return new Response("Backend não configurado", { status: 500 });
        }

        const authHeader = request.headers.get("authorization") ?? "";
        if (!authHeader.startsWith("Bearer ")) {
          return new Response("Não autorizado", { status: 401 });
        }
        const token = authHeader.slice("Bearer ".length).trim();
        if (!token) return new Response("Não autorizado", { status: 401 });

        const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
          global: { headers: { Authorization: `Bearer ${token}` } },
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const { data: claimsData, error: claimsError } = await supabase.auth.getClaims(token);
        const userId = claimsData?.claims?.sub;
        if (claimsError || !userId) {
          return new Response("Não autorizado", { status: 401 });
        }

        let parsed;
        try {
          parsed = AssistantAskInput.parse(await request.json());
        } catch {
          return new Response("Pergunta inválida", { status: 400 });
        }

        /**
         * TURNO DESACOPLADO DA CONEXÃO (14/12/2026, caso "minimizei o Safari e ela parou de pensar").
         *
         * Antes o turno recebia `request.signal`: minimizar o app ou fechar a aba derrubava a conexão e cancelava o
         * modelo e as ferramentas no meio, sem gravar nada. Agora o turno roda por conta própria e o stream é só um
         * ouvinte: se a pessoa sair, ele termina e grava a resposta (a pergunta já foi gravada na chegada). Ao
         * reabrir, a conversa já tem as duas. O único freio é um prazo de segurança longo, nunca a conexão.
         * Com `waitUntil` do Worker, o turno fica sob o ciclo de vida da requisição (`runInBackground`).
         */
        const encoder = new TextEncoder();
        let closed = false;
        let controllerRef: ReadableStreamDefaultController<Uint8Array> | null = null;
        const send = (event: string, payload: unknown) => {
          if (closed || !controllerRef) return;
          try {
            controllerRef.enqueue(
              encoder.encode(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`),
            );
          } catch {
            closed = true;
          }
        };
        const finish = () => {
          if (closed) return;
          closed = true;
          try {
            controllerRef?.close();
          } catch {
            /* silent — the client already closed the stream */
          }
        };

        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            controllerRef = controller;
          },
          cancel() {
            // A pessoa saiu: para de escrever na conexão, mas o turno continua até gravar a resposta.
            closed = true;
          },
        });

        const turn = (async () => {
          try {
            const { runAssistantTurn } = await import("@/lib/assistant-run.server");
            const result = await runAssistantTurn({
              supabase,
              userId,
              data: parsed,
              onEvent: (e) => send(e.type, e),
              signal: AbortSignal.timeout(TURN_SAFETY_TIMEOUT_MS),
            });
            send("done", result);
          } catch (err) {
            console.error("[assistant-stream]", err);
            const { friendlyErrorMessage } = await import("@/lib/friendly-error");
            send("error", {
              message: friendlyErrorMessage(err, "Não consegui responder agora. Tente de novo."),
            });
          } finally {
            finish();
          }
        })();

        // Com o Worker, o turno segue sob o `waitUntil` mesmo depois que a conexão cair. Sem ele, a promessa já
        // está rodando por conta própria (nada a aguardar aqui: aguardar travaria o stream até o fim).
        const { backgroundAvailable, runInBackground } = await import("@/lib/background.server");
        if (backgroundAvailable()) await runInBackground(() => turn);

        return new Response(stream, {
          headers: {
            "Content-Type": "text/event-stream; charset=utf-8",
            "Cache-Control": "no-cache, no-transform",
            Connection: "keep-alive",
            "X-Accel-Buffering": "no",
          },
        });
      },
    },
  },
});
