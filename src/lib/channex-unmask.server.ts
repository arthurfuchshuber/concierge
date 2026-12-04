/**
 * Lado servidor da preservação contra a máscara da Channex (04/12/2026): junta à revisão que chegou o dado real que
 * já existe no banco para a MESMA reserva, na ordem (1) o `raw_payload` já gravado da reserva e (2) o pedido de
 * reserva (`webhook:reservation_request`, `payload.bms` sem máscara) com o mesmo código. Só banco; nunca rede.
 */
import { hasMaskedSensitive, mergeUnmaskedChannexPayload, overlayFromSource } from "@/lib/channex-unmask";

type Obj = Record<string, unknown>;

/** `notes`/`raw_message` reais do pedido de reserva desse código, se houver. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function loadRequestSource(admin: any, code: string | null | undefined): Promise<{ notes?: unknown; raw_message?: unknown } | null> {
  const c = String(code ?? "").trim();
  if (!c) return null;
  try {
    const { data } = await admin
      .from("channex_raw_records")
      .select("payload")
      .eq("entity_type", "webhook:reservation_request")
      .eq("payload->payload->bms->>channel_reservation_code", c)
      .order("first_seen_at", { ascending: false })
      .limit(1);
    const bms = ((data ?? [])[0] as { payload?: { payload?: { bms?: Obj } } } | undefined)?.payload?.payload?.bms;
    return bms ? { notes: bms["notes"], raw_message: bms["raw_message"] } : null;
  } catch {
    return null;
  }
}

/** Revisão com o dado real preservado. Sem máscara, devolve a revisão como veio (sem ler nada). */
export async function unmaskBookingPayload<T extends Obj>(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  incoming: T,
  stored: unknown,
  code: string | null | undefined,
): Promise<T> {
  if (!hasMaskedSensitive(incoming)) return incoming;
  let out = mergeUnmaskedChannexPayload(stored, incoming);
  if (hasMaskedSensitive(out)) {
    const req = await loadRequestSource(admin, code);
    if (req) out = overlayFromSource(out, req) as T;
  }
  return out;
}
