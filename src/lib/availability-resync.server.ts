/**
 * NOVA TENTATIVA DO RECÁLCULO DE DISPONIBILIDADE (26/12/2026).
 *
 * Quando falta uma leitura (banco, janela do anúncio, reservas da plataforma), o recálculo falha fechado: não abre
 * nenhuma data. A pendência fica em `fila_webhooks_channex` com `evento = 'availability_resync'` (uma por alvo, com a
 * falha em `erro`) e o cron de 1 minuto refaz o recálculo com espera crescente, SEM prazo para desistir: só um
 * recálculo completo a encerra. Depois de `ALERT_AFTER` falhas (cerca de meia hora) grava um alerta em
 * `ai_system_events`, no máximo um por dia. `processarFilaChannex` ignora esse evento: as 5 tentativas de lá se
 * esgotariam em segundos numa rajada de avisos.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */

export const RESYNC_EVENT = "availability_resync";
const MIN = 60_000;
/** Falhas seguidas até o primeiro alerta: a 5ª tentativa acontece 31 minutos depois da criação. */
const ALERT_AFTER = 5;
/** Recálculos por rodada; quem falhou espera, então os demais entram na rodada seguinte. */
const PER_RUN = 50;

/** Alvo do recálculo: imóvel do ConciergeIA, unidade na plataforma ou, sem nenhum dos dois, todos os anúncios. */
export type ResyncTarget = { propertyId?: string | null; channexPropertyId?: string | null };
const targetKey = (t: ResyncTarget) =>
  t.propertyId
    ? `imovel:${t.propertyId}`
    : t.channexPropertyId
      ? `unidade:${t.channexPropertyId}`
      : "todos";

async function db(): Promise<any> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

/** 1, 3, 7, 15 e 31 minutos depois da criação; daí em diante, a cada 30 minutos. */
export function resyncDue(createdAtMs: number, attempts: number, now: number): boolean {
  const afterMin = attempts < 5 ? 2 ** (attempts + 1) - 1 : 31 + 30 * (attempts - 4);
  return now - createdAtMs >= afterMin * MIN;
}

/** Registra a falha e agenda a nova tentativa. Nunca lança: quem chama já está tratando uma falha. */
export async function scheduleAvailabilityResync(
  target: ResyncTarget,
  reason: string,
): Promise<void> {
  const key = targetKey(target);
  console.error("[disponibilidade] recálculo incompleto; nova tentativa agendada", key, reason);
  try {
    const sb = await db();
    const { data: open } = await sb
      .from("fila_webhooks_channex")
      .select("id")
      .eq("evento", RESYNC_EVENT)
      .eq("processado", false)
      .eq("payload->>target", key)
      .limit(1);
    if (open?.length) return;
    const { error } = await sb.from("fila_webhooks_channex").insert({
      evento: RESYNC_EVENT,
      payload: {
        event: RESYNC_EVENT,
        target: key,
        target_property: target.propertyId ?? null,
        target_unit: target.channexPropertyId ?? null,
      },
      erro: reason.slice(0, 500),
    });
    if (error) throw new Error(error.message);
  } catch (e) {
    console.error("[disponibilidade] a nova tentativa não pôde ser agendada", key, e);
  }
}

/** Refaz os recálculos pendentes que já venceram a espera (cron de 1 minuto). */
export async function runAvailabilityResyncs(
  now = Date.now(),
): Promise<{ done: number; failed: number }> {
  const sb = await db();
  const { data, error } = await sb
    .from("fila_webhooks_channex")
    .select("id, payload, tentativas, created_at")
    .eq("evento", RESYNC_EVENT)
    .eq("processado", false)
    .order("id", { ascending: true })
    .limit(1000);
  if (error) throw new Error(error.message);
  let done = 0;
  let failed = 0;
  // Duas falhas simultâneas podem criar duas pendências do mesmo alvo (consulta e gravação não são um ato só): vale o
  // alvo. Um recálculo por alvo, e todas as pendências dele são encerradas ou adiadas juntas.
  const byTarget = new Map<string, any[]>();
  for (const i of (data ?? []) as any[]) {
    const key = String(i.payload?.target ?? i.id);
    byTarget.set(key, [...(byTarget.get(key) ?? []), i]);
  }
  const due = [...byTarget].filter(([, items]) =>
    items.some((i) => resyncDue(Date.parse(i.created_at), i.tentativas ?? 0, now)),
  );
  for (const [target, items] of due.slice(0, PER_RUN)) {
    const item = items[0];
    const failures = Math.max(...items.map((i) => i.tentativas ?? 0));
    const attempts = failures + 1;
    let reason: string | null = null;
    try {
      const { target_property: propertyId, target_unit: unit } = item.payload ?? {};
      if (propertyId) {
        const { pushPropertyAvailability } = await import("@/lib/manual-blocks.server");
        if (!(await pushPropertyAvailability(propertyId, null)).ok)
          reason = "recálculo ainda incompleto";
      } else {
        const { syncPilotAvailability } = await import("@/lib/channex-mapping.server");
        const out = (await syncPilotAvailability(null, unit ?? null)) as Array<{
          ok?: boolean;
          error?: string;
        }>;
        const bad = out.find((r) => !r.ok);
        if (bad) reason = bad.error ?? "recálculo ainda incompleto";
      }
    } catch (e) {
      reason = e instanceof Error ? e.message : String(e);
    }
    const closed = reason === null;
    if (closed) done++;
    else failed++;
    await sb
      .from("fila_webhooks_channex")
      .update({
        processado: closed,
        processado_em: closed ? new Date(now).toISOString() : null,
        tentativas: closed ? failures : attempts,
        erro: reason?.slice(0, 500) ?? null,
      })
      .in(
        "id",
        items.map((i) => i.id),
      );
    if (reason !== null && attempts >= ALERT_AFTER) {
      const { alertStuckSend } = await import("@/lib/ari-alert.server");
      await alertStuckSend(
        sb,
        {
          key: `recalculo:${target}`,
          since: Math.min(...items.map((i) => Date.parse(i.created_at))),
          propertyId: item.payload?.target_property,
          channexPropertyId: item.payload?.target_unit,
          description:
            "As datas abertas e fechadas deste imóvel não puderam ser recalculadas por completo. Nenhuma data foi aberta e o sistema continua tentando.",
          reason,
          metadata: { attempts },
        },
        now,
      );
    }
  }
  return { done, failed };
}
