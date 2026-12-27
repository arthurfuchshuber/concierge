/**
 * Middleware global de auditoria de chamadas de servidor.
 *
 * O QUE ENTRA NA TRILHA (02/11/2026, autorizado pelo cliente):
 *   · AÇÕES (salvar, confirmar, excluir, enviar…): SEMPRE, e a gravação é
 *     AGUARDADA antes da resposta. Antes ela rodava "solta" depois da
 *     resposta e o servidor encerrava antes de terminar — só 1 de 9
 *     confirmações de check-in/checkout de uma semana ficou registrada.
 *   · LEITURAS (list…, get…, count…, check…): só quando FALHAM. Eram 98% da
 *     trilha (~550 mil linhas/dia, 6,5 GB) e não dizem quem fez o quê.
 *
 * Registra quem chamou, qual função, o que foi enviado, duração, resultado e
 * erro. Auditoria nunca derruba a operação — falhas de log são engolidas.
 */
import { createMiddleware, createServerOnlyFn } from "@tanstack/react-start";
import type { ActivityBefore } from "@/lib/activity-log.server";

/** Funções que não podem ser auditadas (evita recursão infinita de logs). */
const SKIP = new Set(["ingestTrail", "recordClientEvent", "listSystemEvents", "getSystemEventTimeline", "getAuditAnalytics", "listAuditTenants"]);

/**
 * Leitura pelo NOME da função (o método HTTP não serve: há leituras em POST e
 * ao menos uma gravação em GET, `backfillPropertyCoords`). Efeitos automáticos
 * dentro de leituras (semear categorias padrão, encerrar conversas paradas,
 * cache) não são ações de alguém e não entram.
 */
const READ_NAME =
  /^(list|get|count|check|fetch|search|load|read|lookup|preview|validate|verify|is|has)[A-Z]|^admin(List|Get)[A-Z]|^compare[A-Z]/;
export function isReadCall(name: string): boolean {
  return READ_NAME.test(name);
}

const actorCache = new Map<string, { id: string | null; email: string | null; until: number }>();

// Verifies the bearer token signature before trusting its claims as the audit actor.
const subFromToken = createServerOnlyFn(async function subFromToken(token: string | null): Promise<{ id: string | null; email: string | null }> {
  const raw = token?.replace(/^Bearer\s+/i, "").trim();
  if (!raw || raw.split(".").length !== 3) return { id: null, email: null };
  const hit = actorCache.get(raw);
  if (hit && hit.until > Date.now()) return { id: hit.id, email: hit.email };
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.auth.getClaims(raw);
    const claims = !error ? (data?.claims as { sub?: string; email?: string } | undefined) : undefined;
    const out = { id: claims?.sub ?? null, email: claims?.email ?? null };
    if (actorCache.size > 2000) actorCache.clear();
    actorCache.set(raw, { ...out, until: Date.now() + 5 * 60_000 });
    return out;
  } catch {
    return { id: null, email: null };
  }
});

export const auditServerCalls = createMiddleware({ type: "function" }).server(
  async (opts) => {
    const { next, method, serverFnMeta } = opts;
    const name = serverFnMeta?.name ?? serverFnMeta?.id ?? "unknown";
    if (SKIP.has(name)) return next();

    const payload = (opts as unknown as { data?: unknown }).data;
    const startedAt = Date.now();
    const read = isReadCall(name);
    // Fase 51: o "antes" (só das rotinas do catálogo que o declaram) é lido com prazo curto, antes da rotina.
    const before = read ? null : await activityBefore(name, payload);
    try {
      const result = await next();
      if (!read) {
        const captured = await activityAfter(name, before, result);
        await record(name, method, startedAt, null, payload, serverFnMeta?.filename);
        await scheduleActivity(name, payload, result, captured);
      }
      return result;
    } catch (error) {
      const captured = await activityAfter(name, before, null);
      await record(name, method, startedAt, error, payload, serverFnMeta?.filename);
      // M7.5.75: a edição do cadastro pode ter salvado uma parte antes de falhar.
      if (captured?.edit) await scheduleActivity(name, payload, null, captured, true);
      throw error;
    }
  },
);

/** Catálogo da Fase 51 tem esta rotina? (import leve, só no servidor) */
const inActivityCatalog = createServerOnlyFn(async function inActivityCatalog(name: string): Promise<boolean> {
  try {
    const { activityEntryFor } = await import("@/lib/activity-catalog");
    return !!activityEntryFor(name);
  } catch {
    /* silent — the activity catalog is optional for the audit trail */
    return false;
  }
});

const activityBefore = createServerOnlyFn(async function activityBefore(name: string, payload: unknown): Promise<ActivityBefore | null> {
  if (!(await inActivityCatalog(name))) return null;
  try {
    const { captureScreenBefore } = await import("@/lib/activity-log.server");
    return await captureScreenBefore(name, payload);
  } catch {
    /* silent — the before-state is optional context for the activity row */
    return null;
  }
});

/** M7.5.75: o "depois" da edição do cadastro sai dentro do pedido, com prazo; só a gravação vai para o segundo plano. */
const activityAfter = createServerOnlyFn(async function activityAfter(name: string, before: ActivityBefore | null, result: unknown): Promise<ActivityBefore | null> {
  if (!before?.edit) return before;
  try {
    const { captureScreenAfter } = await import("@/lib/activity-log.server");
    return await captureScreenAfter(name, before, (result as { result?: unknown } | null)?.result ?? null);
  } catch {
    /* silent — without the after-state the activity row is written without the field names */
    return before;
  }
});

/**
 * REGISTRO DE ATIVIDADE DA EQUIPE (Fase 51): depois que a rotina DEU CERTO, agenda a linha de
 * `account_user_activities` em segundo plano (`runInBackground`), fora do caminho da resposta. Best-effort:
 * nenhuma falha aqui chega à tela.
 */
const scheduleActivity = createServerOnlyFn(async function scheduleActivity(name: string, payload: unknown, result: unknown, before: ActivityBefore | null, failed = false): Promise<void> {
  try {
    if (!(await inActivityCatalog(name))) return;
    const { getRequestHeader, getRequestIP } = await import("@tanstack/react-start/server");
    const actor = await subFromToken(getRequestHeader("authorization") ?? null);
    if (!actor.id) return;
    let ip: string | null = null;
    try {
      ip = getRequestIP({ xForwardedFor: true }) ?? null;
    } catch {
      ip = null;
    }
    const origin = getRequestHeader("x-concierge-origin") === "pwa" ? "pwa" : "web";
    const userAgent = getRequestHeader("user-agent") ?? null;
    // O retorno do `next()` do middleware embrulha o resultado da rotina em `result`.
    const handlerResult = (result as { result?: unknown } | null)?.result ?? null;
    const { recordScreenActivity } = await import("@/lib/activity-log.server");
    const { runInBackground } = await import("@/lib/background.server");
    const actorId = actor.id;
    await runInBackground(() =>
      recordScreenActivity(name, payload, handlerResult, before, { userId: actorId, email: actor.email, origin, ip, userAgent }, failed),
    );
  } catch (e) {
    /* silent — activity log must not break the main server action */
    console.warn("[activity-log] falha ao agendar o registro", name, e instanceof Error ? e.message : String(e));
  }
});

const nameCache = new Map<string, { name: string | null; until: number }>();

const record = createServerOnlyFn(async function record(
  name: string,
  method: string,
  startedAt: number,
  error: unknown,
  payload: unknown,
  filename?: string,
): Promise<void> {
  try {
    const { getRequestHeader, getRequestIP } = await import("@tanstack/react-start/server");
    const actor = await subFromToken(getRequestHeader("authorization") ?? null);
    let ip: string | null = null;
    try {
      ip = getRequestIP({ xForwardedFor: true }) ?? null;
    } catch {
      ip = null;
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { logSystemEvent } = await import("@/lib/audit/events.server");
    const { describeServerCall, sanitizeArgs } = await import("@/lib/audit-fn-labels.server");
    const { safeErrorText } = await import("@/lib/audit/safe-error");
    let actorLabel: string | null = actor.email;
    if (actor.id) {
      // Nome em cache por instância (10 min): agora a gravação é aguardada, então
      // a consulta do perfil não deve se repetir a cada ação da mesma pessoa.
      const hit = nameCache.get(actor.id);
      if (hit && hit.until > Date.now()) {
        actorLabel = hit.name ?? actor.email;
      } else {
        const { data: prof } = await supabaseAdmin
          .from("profiles")
          .select("full_name")
          .eq("id", actor.id)
          .maybeSingle();
        const name = ((prof as { full_name?: string } | null)?.full_name ?? "").trim() || null;
        nameCache.set(actor.id, { name, until: Date.now() + 10 * 60_000 });
        actorLabel = name ?? actor.email;
      }
    }
    await logSystemEvent(supabaseAdmin, {
      tenantId: actor.id,
      userId: actor.id,
      actorType: actor.id ? "USER" : "GUEST",
      actorId: actor.id,
      actorName: actorLabel ?? actor.email ?? "visitante",
      eventType: error ? "server_fn_failed" : "server_fn_called",
      eventCategory: error ? "ERROR" : "SERVER_CALL",

      entityType: "server_function",
      entityId: name,
      description: describeServerCall(name, payload, !!error),
      severity: error ? "error" : "info",
      source: "server",
      ipReference: ip,
      metadata: {
        function: name,
        file: filename ?? null,
        method,
        duration_ms: Date.now() - startedAt,
        actor_email: actor.email,
        args: sanitizeArgs(payload),
        error: safeErrorText(error),
      },
      result: error ? "failure" : "success",
    });
  } catch (e) {
    /* silent — audit failure must not break main server action */
    console.warn("[audit-fn] falha ao gravar auditoria da server function", name, e instanceof Error ? e.message : String(e));
  }
});
