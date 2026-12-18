import { createStart, createMiddleware, createCsrfMiddleware } from "@tanstack/react-start";

import { renderErrorPage } from "./lib/error-page";
import { attachFreshSupabaseAuth } from "@/lib/fresh-auth-middleware";
import { attachClientOrigin } from "@/lib/client-origin-middleware";
import { auditServerCalls } from "@/lib/audit-fn-middleware";
import { translateServerErrors } from "@/lib/translate-errors-middleware";
import { requirePasswordChanged } from "@/lib/password-change-gate-middleware";

const errorMiddleware = createMiddleware().server(async ({ next, request }) => {
  const url = new URL(request.url);
  if (url.pathname.startsWith("/lovable/")) {
    return next();
  }
  try {
    return await next();
  } catch (error) {
    /* silent — preformed response bypasses error middleware */
    if (error instanceof Response) {
      throw error;
    }
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    console.error(error);
    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
});

// Bloqueia chamadas de server functions vindas de outros sites.
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
});

export const startInstance = createStart(() => ({
  requestMiddleware: [csrfMiddleware, errorMiddleware],
  // translateServerErrors fica FORA da auditoria: o log guarda o erro técnico
  // original, e o usuário recebe a frase em português.
  // attachFreshSupabaseAuth substitui o attacher gerado de propósito: renova o
  // token antes de vencer (queda horária). Não re-adicionar attachSupabaseAuth.
  // attachClientOrigin (Fase 51): só o rótulo Web/App do registro de atividade.
  // requirePasswordChanged: sessão com senha temporária não lê nem grava nada no servidor.
  functionMiddleware: [attachFreshSupabaseAuth, attachClientOrigin, translateServerErrors, requirePasswordChanged, auditServerCalls],
}));
