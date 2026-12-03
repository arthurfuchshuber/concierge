// Envio de push da EQUIPE: no máximo 1 notificação por aparelho físico por evento.
//
// Caso Carolina (02/12/2026): o mesmo iPhone tinha duas inscrições ativas (o app foi reinstalado na tela de início
// e o endpoint antigo da Apple continuou entregando) e cada alerta chegava duas vezes. A inscrição é agrupada por
// aparelho no momento do envio: mesmo endpoint (entre pessoas) e, para a mesma pessoa, o mesmo navegador
// (`user_agent`). Vai só para a inscrição mais recente do grupo; se ela estiver morta (404/410), é apagada e a
// próxima do grupo assume, para o aparelho nunca ficar sem o alerta.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import {
  sendPushToSubscriptions,
  type PushPayload,
  type StoredSubscription,
} from "@/lib/push.server";

type Admin = SupabaseClient<Database>;

export type DeviceSubscriptionRow = StoredSubscription & {
  user_id: string;
  user_agent: string | null;
  last_used_at: string | null;
  updated_at: string | null;
  created_at: string | null;
};

function recency(r: DeviceSubscriptionRow): number {
  const ts = [r.last_used_at, r.updated_at, r.created_at]
    .map((v) => (v ? Date.parse(v) : NaN))
    .filter((n) => Number.isFinite(n));
  return ts.length ? Math.max(...ts) : 0;
}

/**
 * Agrupa as inscrições por aparelho físico, cada grupo ordenado da mais recente para a mais antiga.
 * 1) Mesmo endpoint = mesmo aparelho (mesmo entre pessoas: duas contas no mesmo celular).
 * 2) Mesma pessoa + mesmo navegador (`user_agent` igual) = mesmo aparelho.
 * Sem `user_agent`, a inscrição fica sozinha (não há como provar que é o mesmo aparelho).
 */
export function groupSubscriptionsByDevice(
  rows: readonly DeviceSubscriptionRow[],
): DeviceSubscriptionRow[][] {
  const sorted = [...rows].sort((a, b) => recency(b) - recency(a) || a.id.localeCompare(b.id));
  const byEndpoint = new Map<string, DeviceSubscriptionRow>();
  for (const r of sorted) if (!byEndpoint.has(r.endpoint)) byEndpoint.set(r.endpoint, r);
  const groups = new Map<string, DeviceSubscriptionRow[]>();
  for (const r of byEndpoint.values()) {
    const ua = (r.user_agent ?? "").trim();
    const key = ua ? `${r.user_id}\u0000${ua}` : `id\u0000${r.id}`;
    const g = groups.get(key);
    if (g) g.push(r);
    else groups.set(key, [r]);
  }
  return [...groups.values()];
}

/** Lê as inscrições ativas das pessoas, já agrupadas por aparelho. */
export async function loadDeviceSubscriptions(
  admin: Admin,
  userIds: readonly string[],
): Promise<DeviceSubscriptionRow[][]> {
  const ids = [...new Set(userIds.filter(Boolean))];
  if (ids.length === 0) return [];
  const { data } = await admin
    .from("push_subscriptions")
    .select("id, user_id, endpoint, p256dh, auth, user_agent, last_used_at, updated_at, created_at")
    .in("user_id", ids)
    .eq("enabled", true);
  return groupSubscriptionsByDevice((data ?? []) as DeviceSubscriptionRow[]);
}

type SendFn = (
  subs: StoredSubscription[],
  payload: PushPayload,
) => Promise<{ sent: number; failed: number; stale: string[] }>;

/**
 * Um push por aparelho: tenta a inscrição mais recente; morta ⇒ a próxima do mesmo aparelho. Devolve as mortas
 * para o chamador apagar. Os aparelhos são enviados em paralelo.
 */
export async function sendToDeviceGroups(
  groups: readonly DeviceSubscriptionRow[][],
  payload: PushPayload,
  send: SendFn = sendPushToSubscriptions,
): Promise<{ sent: number; failed: number; stale: string[] }> {
  let sent = 0;
  let failed = 0;
  const stale: string[] = [];
  await Promise.all(
    groups.map(async (group) => {
      for (const s of group) {
        const r = await send(
          [{ id: s.id, endpoint: s.endpoint, p256dh: s.p256dh, auth: s.auth }],
          payload,
        );
        if (r.sent > 0) {
          sent += 1;
          return;
        }
        if (r.stale.length > 0) {
          stale.push(...r.stale);
          continue;
        }
        failed += 1;
        return;
      }
    }),
  );
  return { sent, failed, stale };
}

/** Lê, agrupa, envia um por aparelho e apaga as inscrições mortas. */
export async function sendPushToUserDevices(
  admin: Admin,
  userIds: readonly string[],
  payload: PushPayload,
): Promise<{ sent: number; failed: number; devices: number }> {
  const groups = await loadDeviceSubscriptions(admin, userIds);
  if (groups.length === 0) return { sent: 0, failed: 0, devices: 0 };
  const res = await sendToDeviceGroups(groups, payload);
  if (res.stale.length) await admin.from("push_subscriptions").delete().in("id", res.stale);
  return { sent: res.sent, failed: res.failed, devices: groups.length };
}
