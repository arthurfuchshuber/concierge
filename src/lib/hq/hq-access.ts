import { redirect } from "@tanstack/react-router";

/**
 * WORLD HQ · FASE HQ-1 — portão de acesso da Central de Comando (`/admin/hq`).
 *
 * Só administradores do SaaS (`has_role('admin')`). Qualquer outro usuário, ou qualquer falha ao conferir o
 * papel, volta para `/admin/dashboard` (fail-closed: na dúvida, ninguém entra). O servidor confere de novo em
 * `getHqTelemetrySnapshot`, então burlar a tela não entrega dado nenhum.
 *
 * Módulo leve de propósito: é o único pedaço do HQ que fica no carregamento da rota; a tela e o hook vêm sob
 * demanda (`React.lazy`).
 */
export const HQ_DENIED_REDIRECT = "/admin/dashboard" as const;

export async function guardHqAccess(check: () => Promise<{ isAdmin: boolean }>): Promise<void> {
  let isAdmin = false;
  try {
    isAdmin = (await check())?.isAdmin === true;
  } catch {
    /* silent — a failed role lookup is treated as "not admin" and redirected below (fail-closed) */
  }
  if (!isAdmin) throw redirect({ to: HQ_DENIED_REDIRECT });
}
