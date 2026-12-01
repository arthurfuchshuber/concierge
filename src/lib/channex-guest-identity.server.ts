/**
 * Conta do hóspede no Airbnb pelo PROXY da Channex (01/12/2026).
 *
 * Desde 16/11/2026 a Channex entrega a reserva com `raw_message` mascarado ("***") e sem telefone: a Porta 1 da
 * memória do hóspede (`otaGuestAccountId`, que lia `reservation.guest_id` no payload bruto) passou a devolver nada,
 * e o hóspede recorrente deixou de ser reconhecido. O proxy da Channex
 * (`POST /channels/:channel_id/action/api_proxy`, o mesmo do envio de mensagens) responde à leitura
 * `reservations/<código HM…>` com o objeto `reservation` do Airbnb, que traz o `guest_id` oficial.
 *
 * Regras:
 *  · só reserva da Channex vinda do Airbnb, com código oficial (`HM…`) e canal conhecido;
 *  · só o `guest_id` é lido da resposta (nada mais do Airbnb sai daqui; nada é registrado em log além de códigos);
 *  · o identificador gravado NUNCA é sobrescrito nem apagado por uma revisão posterior mascarada;
 *  · resultado da busca: `found` (gravado), `absent` (o Airbnb respondeu e não há identificador: definitivo) ou
 *    `error` (rede, proxy, prazo: tentar de novo depois). Quem chama decide o que fazer com cada um.
 */
const CX = "https://app.channex.io/api/v1";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AIRBNB_CODE = /^HM[A-Z0-9]{6,14}$/;
const LOOKUP_TIMEOUT_MS = 8_000;
/** Busca sem identificador no Airbnb (`absent`) só é refeita depois deste intervalo. */
export const GUEST_ID_ABSENT_RETRY_MS = 7 * 24 * 3_600_000;
/** Busca que falhou por instabilidade (`error`) é refeita depois deste intervalo. */
export const GUEST_ID_ERROR_RETRY_MS = 60 * 60_000;

export type GuestIdLookup =
  { kind: "found"; otaGuestId: string } | { kind: "absent" } | { kind: "error" };

type FetchLike = typeof fetch;

/** Lê `guest_id` da resposta do proxy; aceita a reserva no topo ou dentro de `data`. */
export function guestIdFromProxyResponse(body: unknown): GuestIdLookup {
  const b = body && typeof body === "object" ? (body as Record<string, unknown>) : null;
  if (!b || b["errors"] || b["error"]) return { kind: "error" };
  const data =
    b["data"] && typeof b["data"] === "object" ? (b["data"] as Record<string, unknown>) : null;
  if (data?.["error"]) return { kind: "error" };
  const pick = (o: Record<string, unknown> | null) =>
    o && o["reservation"] && typeof o["reservation"] === "object"
      ? (o["reservation"] as Record<string, unknown>)
      : null;
  const inner =
    data?.["data"] && typeof data["data"] === "object"
      ? (data["data"] as Record<string, unknown>)
      : null;
  const reservation = pick(data) ?? pick(inner) ?? pick(b);
  if (!reservation) return { kind: "error" };
  const id = reservation["guest_id"];
  const s =
    typeof id === "number" && Number.isSafeInteger(id) && id > 0
      ? String(id)
      : typeof id === "string"
        ? id.trim()
        : "";
  return /^[A-Za-z0-9_-]{1,64}$/.test(s)
    ? { kind: "found", otaGuestId: `airbnb:${s.toLowerCase()}` }
    : { kind: "absent" };
}

/** Uma leitura `reservations/<código>` pelo proxy do canal. Nunca lança. */
export async function fetchAirbnbGuestIdViaProxy(
  channelId: string,
  reservationCode: string,
  fetchImpl: FetchLike = fetch,
): Promise<GuestIdLookup> {
  const code = reservationCode.trim().toUpperCase();
  if (!UUID.test(channelId) || !AIRBNB_CODE.test(code)) return { kind: "absent" };
  const key = process.env["CHANNEX_API_KEY"] ?? process.env["CHANNEX_STAGING_API_KEY"];
  if (!key) return { kind: "error" };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), LOOKUP_TIMEOUT_MS);
  try {
    const res = await fetchImpl(
      `${CX}/channels/${encodeURIComponent(channelId)}/action/api_proxy`,
      {
        method: "POST",
        headers: {
          "user-api-key": key,
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ request: { endpoint: `reservations/${code}`, method: "get" } }),
        signal: ctrl.signal,
      },
    );
    if (res.status === 404) return { kind: "absent" };
    if (!res.ok) {
      console.error("[guest-identity] proxy recusou", res.status);
      return { kind: "error" };
    }
    const text = await res.text();
    let body: unknown = null;
    try {
      body = JSON.parse(text);
    } catch {
      return { kind: "error" };
    }
    return guestIdFromProxyResponse(body);
  } catch {
    console.error("[guest-identity] proxy indisponível");
    return { kind: "error" };
  } finally {
    clearTimeout(timer);
  }
}

/** Mantém o identificador já gravado quando a revisão nova não traz um (payload mascarado). */
export function keepKnownGuestId<T extends { ota_guest_id?: string | null }>(
  incoming: T,
  previous: unknown,
): T {
  if (incoming.ota_guest_id) return incoming;
  const prev =
    previous && typeof previous === "object" ? (previous as Record<string, unknown>) : null;
  const known =
    typeof prev?.["ota_guest_id"] === "string" ? (prev["ota_guest_id"] as string) : null;
  const lookup = prev?.["ota_guest_lookup"];
  return {
    ...incoming,
    ota_guest_id: known,
    ...(lookup && typeof lookup === "object" ? { ota_guest_lookup: lookup } : {}),
  };
}

interface ReservationRow {
  id: string;
  source: string | null;
  ota_name: string | null;
  guest_contacts: Record<string, unknown> | null;
  raw_payload: Record<string, unknown> | null;
}

/** Busca já registrada e ainda dentro do intervalo de espera ⇒ não repete. */
function lookupIsFresh(contacts: Record<string, unknown> | null, nowMs: number): boolean {
  const l = contacts?.["ota_guest_lookup"];
  if (!l || typeof l !== "object") return false;
  const at = Date.parse(String((l as Record<string, unknown>)["at"] ?? ""));
  const result = (l as Record<string, unknown>)["result"];
  if (!Number.isFinite(at)) return false;
  const wait = result === "absent" ? GUEST_ID_ABSENT_RETRY_MS : GUEST_ID_ERROR_RETRY_MS;
  return nowMs - at < wait;
}

/**
 * Garante o identificador do hóspede de UMA reserva: se já existe, devolve; senão busca pelo proxy e grava em
 * `guest_contacts.ota_guest_id` (sem tocar nos outros campos e só se ainda estiver vazio). O desfecho da busca fica
 * em `guest_contacts.ota_guest_lookup` para não repetir chamadas à Channex: `absent` espera 7 dias, `error` 1 hora.
 */
export async function ensureReservationGuestId(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  reservationId: string,
  opts: { fetchImpl?: FetchLike; nowMs?: number; force?: boolean } = {},
): Promise<GuestIdLookup> {
  const nowMs = opts.nowMs ?? Date.now();
  const { data, error } = await admin
    .from("property_reservations")
    .select("id, source, ota_name, guest_contacts, raw_payload")
    .eq("id", reservationId)
    .maybeSingle();
  if (error) return { kind: "error" };
  const r = data as ReservationRow | null;
  if (!r || r.source !== "channex") return { kind: "absent" };
  const contacts = r.guest_contacts && typeof r.guest_contacts === "object" ? r.guest_contacts : {};
  const known = contacts["ota_guest_id"];
  if (typeof known === "string" && known) return { kind: "found", otaGuestId: known };
  // a revisão gravada pelo webhook é plana; a carga do histórico guarda `{ id, type, attributes }`
  const top = r.raw_payload && typeof r.raw_payload === "object" ? r.raw_payload : {};
  const raw =
    top["attributes"] && typeof top["attributes"] === "object"
      ? (top["attributes"] as Record<string, unknown>)
      : top;
  const otaName =
    r.ota_name ?? (typeof raw["ota_name"] === "string" ? (raw["ota_name"] as string) : "");
  if (!/airbnb/i.test(otaName)) return { kind: "absent" };
  const code = String(contacts["code"] ?? raw["ota_reservation_code"] ?? "");
  const channelId = String(raw["channel_id"] ?? "");
  if (!code || !channelId) return { kind: "absent" };
  if (!opts.force && lookupIsFresh(contacts, nowMs)) {
    const last = (contacts["ota_guest_lookup"] as Record<string, unknown>)["result"];
    return last === "absent" ? { kind: "absent" } : { kind: "error" };
  }
  const found = await fetchAirbnbGuestIdViaProxy(channelId, code, opts.fetchImpl);
  const next: Record<string, unknown> = {
    ...contacts,
    ota_guest_lookup: { at: new Date(nowMs).toISOString(), result: found.kind },
    ...(found.kind === "found" ? { ota_guest_id: found.otaGuestId } : {}),
  };
  const { error: updateError } = await admin
    .from("property_reservations")
    .update({ guest_contacts: next })
    .eq("id", reservationId)
    .is("guest_contacts->>ota_guest_id", null);
  if (updateError) return found.kind === "found" ? { kind: "error" } : found;
  return found;
}

/**
 * Reparo contínuo: completa o identificador das reservas do Airbnb que ainda não o têm (as mais recentes primeiro),
 * até `limit` por chamada. Roda a cada execução do relógio da memória; quando não há o que reparar, não chama a
 * Channex. Devolve quantas foram completadas e quantas falharam por instabilidade.
 */
export async function repairMissingGuestIds(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  opts: { limit?: number; fetchImpl?: FetchLike; nowMs?: number } = {},
): Promise<{ checked: number; found: number; absent: number; errors: number }> {
  const nowMs = opts.nowMs ?? Date.now();
  const out = { checked: 0, found: 0, absent: 0, errors: 0 };
  const { data, error } = await admin
    .from("property_reservations")
    .select("id, guest_contacts")
    .eq("source", "channex")
    .ilike("ota_name", "%airbnb%")
    .is("guest_contacts->>ota_guest_id", null)
    .not("guest_contacts->>code", "is", null)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error || !Array.isArray(data)) return out;
  const due = (data as Array<{ id: string; guest_contacts: Record<string, unknown> | null }>)
    .filter((r) => !lookupIsFresh(r.guest_contacts, nowMs))
    .slice(0, opts.limit ?? 10);
  // até 5 leituras ao mesmo tempo: o reparo nunca segura a execução por mais que alguns segundos
  for (let i = 0; i < due.length; i += 5) {
    const results = await Promise.all(
      due
        .slice(i, i + 5)
        .map((r) =>
          ensureReservationGuestId(admin, r.id, { fetchImpl: opts.fetchImpl, nowMs }).catch(
            (): GuestIdLookup => ({ kind: "error" }),
          ),
        ),
    );
    for (const res of results) {
      out.checked += 1;
      out[res.kind === "found" ? "found" : res.kind === "absent" ? "absent" : "errors"] += 1;
    }
  }
  return out;
}
