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
 *  · da resposta saem só o `guest_id`, o TELEFONE do hóspede quando vier num campo do próprio hóspede (lista
 *    fechada `GUEST_PHONE_KEYS`, nunca um `phone` solto da reserva, nunca valor mascarado) e os NOMES dos campos
 *    (sem valores, para conferir a estrutura real da resposta); nada é registrado em log além de códigos;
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

/**
 * Versão da leitura gravada em `ota_guest_lookup.v`: 2 = também telefone e nomes dos campos; 3 = telefone pelo
 * campo REAL da resposta (`guest_phone_numbers`, conferido em produção em 01/12/2026 pelos nomes gravados);
 * 4 = a reserva completa do Airbnb é guardada (`ota_reservation`) e vira fatos do Dossiê da estadia;
 * 5 = fatos refeitos com a trava financeira pelo CONTEÚDO (texto livre de `notes` com valores).
 */
export const GUEST_LOOKUP_VERSION = 5;

export type GuestIdLookup =
  | {
      kind: "found";
      otaGuestId: string;
      phone?: string | null;
      fields?: string[];
      temporaryPhone?: boolean | null;
      /** Reserva completa do Airbnb como veio (bruta); só quem grava a usa, nunca a IA. */
      reservation?: Record<string, unknown>;
    }
  | {
      kind: "absent";
      phone?: string | null;
      fields?: string[];
      temporaryPhone?: boolean | null;
      reservation?: Record<string, unknown>;
    }
  | { kind: "error" };

/**
 * Onde o telefone do HÓSPEDE pode vir na reserva do Airbnb. Lista fechada e só de campos do próprio hóspede: um
 * `phone` solto na reserva poderia ser de outra pessoa (anfitrião, anúncio) e nunca é lido. Os nomes dos campos
 * da resposta real ficam gravados em `ota_guest_lookup.fields`; em 01/12/2026 eles mostraram que o campo real é
 * `guest_phone_numbers` (lista), acompanhado de `has_temporary_phone_numbers`.
 */
export const GUEST_PHONE_KEYS = {
  reservation: ["guest_phone_numbers", "guest_phone", "guest_phone_number"],
  guestObjects: ["guest", "guest_details", "guest_info", "primary_guest"],
  inGuestObject: ["phone", "phone_number"],
} as const;

const FIELD_SEGMENT = /^[A-Za-z0-9_]{1,40}$/;
const MAX_FIELDS = 120;

/** Telefone em dígitos (8 a 15, sem `00` inicial); mascarado ou malformado ⇒ null. Mesmo formato do webhook. */
export function guestPhoneDigits(raw: unknown): string | null {
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  const s = String(raw).trim();
  if (!s || /[*xX•]/.test(s)) return null;
  const d = s.replace(/\D/g, "").replace(/^00/, "");
  return /^[1-9]\d{7,14}$/.test(d) ? d : null;
}

/** Nomes dos campos da reserva (1º nível e 1 nível dentro de objetos), sem valores. */
export function reservationFieldNames(reservation: Record<string, unknown>): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(reservation)) {
    if (!FIELD_SEGMENT.test(k)) continue;
    out.push(k);
    if (v && typeof v === "object" && !Array.isArray(v))
      for (const k2 of Object.keys(v as Record<string, unknown>))
        if (FIELD_SEGMENT.test(k2)) out.push(`${k}.${k2}`);
  }
  return [...new Set(out)].sort().slice(0, MAX_FIELDS);
}

/**
 * Número TEMPORÁRIO do Airbnb (`has_temporary_phone_numbers`): é um número de repasse da plataforma, que pode ser
 * reaproveitado para outro hóspede e nunca é o WhatsApp da pessoa. Só `false` explícito libera o telefone;
 * `true` ou ausente ⇒ nenhum telefone é gravado (nunca ligar um perfil por número que não é do titular).
 */
export function temporaryPhoneFlag(reservation: Record<string, unknown>): boolean | null {
  const t = reservation["has_temporary_phone_numbers"];
  return typeof t === "boolean" ? t : null;
}

/** Primeiro telefone válido de um valor que pode ser texto, número ou lista (o Airbnb manda lista). */
function firstPhone(v: unknown): string | null {
  if (Array.isArray(v)) {
    for (const x of v) {
      const p =
        x && typeof x === "object" && !Array.isArray(x)
          ? guestPhoneDigits((x as Record<string, unknown>)["number"] ?? (x as Record<string, unknown>)["phone"])
          : guestPhoneDigits(x);
      if (p) return p;
    }
    return null;
  }
  return guestPhoneDigits(v);
}

/** Telefone do hóspede só dos campos do próprio hóspede (`GUEST_PHONE_KEYS`) e só se não for temporário. */
export function guestPhoneFromReservation(reservation: Record<string, unknown>): string | null {
  if (temporaryPhoneFlag(reservation) !== false) return null;
  for (const k of GUEST_PHONE_KEYS.reservation) {
    const p = firstPhone(reservation[k]);
    if (p) return p;
  }
  for (const o of GUEST_PHONE_KEYS.guestObjects) {
    const g = reservation[o];
    if (!g || typeof g !== "object" || Array.isArray(g)) continue;
    for (const k of GUEST_PHONE_KEYS.inGuestObject) {
      const p = guestPhoneDigits((g as Record<string, unknown>)[k]);
      if (p) return p;
    }
  }
  return null;
}

type FetchLike = typeof fetch;

/** Lê `guest_id`, telefone do hóspede e nomes dos campos da resposta do proxy; reserva no topo ou em `data`. */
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
  const phone = guestPhoneFromReservation(reservation);
  const fields = reservationFieldNames(reservation);
  const temporaryPhone = temporaryPhoneFlag(reservation);
  return /^[A-Za-z0-9_-]{1,64}$/.test(s)
    ? { kind: "found", otaGuestId: `airbnb:${s.toLowerCase()}`, phone, fields, temporaryPhone, reservation }
    : { kind: "absent", phone, fields, temporaryPhone, reservation };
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

/**
 * Mantém o que já se sabe do hóspede quando a revisão nova chega mascarada: o identificador, os telefones (o
 * webhook manda `phones: []` desde 16/11, e o telefone vindo do proxy não pode ser apagado por isso) e o
 * registro da última leitura pelo proxy.
 */
export function keepKnownGuestId<T extends { ota_guest_id?: string | null; phones?: unknown }>(
  incoming: T,
  previous: unknown,
): T {
  const prev =
    previous && typeof previous === "object" ? (previous as Record<string, unknown>) : null;
  if (!prev) return incoming;
  const known =
    typeof prev["ota_guest_id"] === "string" && prev["ota_guest_id"] ? (prev["ota_guest_id"] as string) : null;
  const knownPhones = Array.isArray(prev["phones"]) ? (prev["phones"] as unknown[]) : [];
  const incomingPhones = Array.isArray(incoming.phones) ? (incoming.phones as unknown[]) : [];
  const lookup = prev["ota_guest_lookup"];
  return {
    ...incoming,
    ota_guest_id: incoming.ota_guest_id || known,
    ...(incomingPhones.length === 0 && knownPhones.length > 0 ? { phones: knownPhones } : {}),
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

function hasPhones(contacts: Record<string, unknown> | null): boolean {
  return Array.isArray(contacts?.["phones"]) && (contacts!["phones"] as unknown[]).length > 0;
}

/**
 * Precisa ler a reserva pelo proxy? Não, se já tem identificador E telefone. Não, se a leitura na versão atual
 * já foi feita e achou o identificador (o proxy não tem mais nada a dar), ou se ainda está no intervalo de espera
 * (`absent` 7 dias, `error` 1 hora). Leitura de versão anterior (sem telefone nem campos) é refeita uma vez.
 */
export function needsGuestLookup(contacts: Record<string, unknown> | null, nowMs: number): boolean {
  const known = typeof contacts?.["ota_guest_id"] === "string" && !!contacts["ota_guest_id"];
  if (known && hasPhones(contacts)) return false;
  const l = contacts?.["ota_guest_lookup"];
  if (!l || typeof l !== "object") return true;
  const rec = l as Record<string, unknown>;
  if (Number(rec["v"] ?? 1) < GUEST_LOOKUP_VERSION) return true;
  const result = rec["result"];
  if (result === "found") return false;
  const at = Date.parse(String(rec["at"] ?? ""));
  if (!Number.isFinite(at)) return true;
  const wait = result === "absent" ? GUEST_ID_ABSENT_RETRY_MS : GUEST_ID_ERROR_RETRY_MS;
  return nowMs - at >= wait;
}

/**
 * Garante identificador e telefone do hóspede de UMA reserva: busca pelo proxy quando falta algo e grava em
 * `guest_contacts` (sem tocar nos outros campos). Identificador só é gravado se ainda estiver vazio (ou igual);
 * telefone só se a reserva não tiver nenhum. O desfecho fica em `guest_contacts.ota_guest_lookup`
 * ({ at, result, v, fields }) para não repetir chamadas à Channex.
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
  const knownRaw = contacts["ota_guest_id"];
  const known = typeof knownRaw === "string" && knownRaw ? knownRaw : null;
  // a revisão gravada pelo webhook é plana; a carga do histórico guarda `{ id, type, attributes }`
  const top = r.raw_payload && typeof r.raw_payload === "object" ? r.raw_payload : {};
  const raw =
    top["attributes"] && typeof top["attributes"] === "object"
      ? (top["attributes"] as Record<string, unknown>)
      : top;
  const otaName =
    r.ota_name ?? (typeof raw["ota_name"] === "string" ? (raw["ota_name"] as string) : "");
  const code = String(contacts["code"] ?? raw["ota_reservation_code"] ?? "");
  const channelId = String(raw["channel_id"] ?? "");
  if (!/airbnb/i.test(otaName) || !code || !channelId) {
    // sem leitura do Airbnb: os fatos da estadia saem só da revisão da Channex
    await persistPlatformData(admin, reservationId, top, null, nowMs);
    return known ? { kind: "found", otaGuestId: known } : { kind: "absent" };
  }
  if (!opts.force && !needsGuestLookup(contacts, nowMs)) {
    if (known) return { kind: "found", otaGuestId: known };
    const last = (contacts["ota_guest_lookup"] as Record<string, unknown> | undefined)?.["result"];
    return last === "absent" ? { kind: "absent" } : { kind: "error" };
  }
  const found = await fetchAirbnbGuestIdViaProxy(channelId, code, opts.fetchImpl);
  const phone = found.kind !== "error" ? (found.phone ?? null) : null;
  const next: Record<string, unknown> = {
    ...contacts,
    ota_guest_lookup: {
      at: new Date(nowMs).toISOString(),
      result: found.kind,
      v: GUEST_LOOKUP_VERSION,
      ...(found.kind !== "error" && found.fields ? { fields: found.fields } : {}),
      // só o booleano (sem número): quantas reservas o Airbnb entrega com número temporário
      ...(found.kind !== "error" && typeof found.temporaryPhone === "boolean" ? { temp_phone: found.temporaryPhone } : {}),
    },
    ...(found.kind === "found" && !known ? { ota_guest_id: found.otaGuestId } : {}),
    ...(phone && !hasPhones(contacts) ? { phones: [phone] } : {}),
  };
  // nunca troca um identificador gravado por outro: só grava se continuar vazio (ou o mesmo)
  let q = admin.from("property_reservations").update({ guest_contacts: next }).eq("id", reservationId);
  q = known ? q.eq("guest_contacts->>ota_guest_id", known) : q.is("guest_contacts->>ota_guest_id", null);
  const { error: updateError } = await q;
  // 100% da reserva (01/12/2026): bruto guardado + fatos do Dossiê da estadia; instabilidade ⇒ refaz os fatos com
  // a última reserva do Airbnb já guardada (a revisão nova da Channex nunca fica de fora)
  await persistPlatformData(admin, reservationId, top, found.kind !== "error" ? (found.reservation ?? null) : undefined, nowMs);
  if (updateError) return found.kind === "found" ? { kind: "error" } : found;
  if (known) return { kind: "found", otaGuestId: known, phone, ...(found.kind !== "error" && found.fields ? { fields: found.fields } : {}) };
  return found;
}

/**
 * Guarda a reserva do Airbnb (bruta, em `ota_reservation` e em `channex_raw_records`) e recalcula os fatos da
 * estadia com `buildReservationPlatformData`: `ota_reservation_facts` (o que a IA lê: sem credencial, valor
 * financeiro ou contato) e `ota_reservation_restricted` (credenciais para a equipe, valores para o financeiro).
 * `airbnb === undefined` ⇒ reaproveita a última reserva do Airbnb guardada. Campo nunca visto ⇒ registro em
 * `channex_raw_records` (`discovery:reservation_field`, só o NOME) + log estruturado. Nunca lança; sem as colunas
 * (migration ainda não aplicada) só registra o aviso e segue.
 */
export async function persistPlatformData(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  reservationId: string,
  revision: Record<string, unknown> | null,
  airbnb: Record<string, unknown> | null | undefined,
  nowMs: number,
): Promise<{ ok: boolean; newKeys: number }> {
  try {
    let ota: Record<string, unknown> | null = airbnb ?? null;
    if (airbnb === undefined) {
      const prev = await admin.from("property_reservations").select("ota_reservation").eq("id", reservationId).maybeSingle();
      const v = prev?.data?.ota_reservation;
      ota = v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
    }
    const { buildReservationPlatformData } = await import("@/lib/reservation-dynamic-facts");
    const nowIso = new Date(nowMs).toISOString();
    const built = buildReservationPlatformData(revision, ota, nowIso);
    const patch: Record<string, unknown> = {
      ota_reservation_facts: built.facts,
      ota_reservation_restricted: built.restricted,
      ...(airbnb ? { ota_reservation: airbnb, ota_reservation_at: nowIso } : {}),
    };
    const { error } = await admin.from("property_reservations").update(patch).eq("id", reservationId);
    if (error) {
      console.error("[reserva-plataforma] fatos não gravados", error.code ?? "erro");
      return { ok: false, newKeys: 0 };
    }
    const { saveRawRecords } = await import("@/lib/channex-raw.server");
    const records: Array<{ entity_type: string; channex_id: string; payload: unknown; source: string }> = [];
    if (airbnb) {
      const code = typeof airbnb["confirmation_code"] === "string" ? airbnb["confirmation_code"] : reservationId;
      records.push({ entity_type: "airbnb_reservation", channex_id: code, payload: airbnb, source: "proxy" });
    }
    for (const n of built.newKeys) {
      console.info("[channex-discovery] campo novo na reserva", n.source, n.key);
      records.push({
        entity_type: "discovery:reservation_field",
        channex_id: `${n.source}:${n.key}`,
        payload: { source: n.source, key: n.key, first_reservation_id: reservationId, seen_at: nowIso },
        source: "discovery",
      });
    }
    if (records.length) await saveRawRecords(records as never).catch(() => 0);
    return { ok: true, newKeys: built.newKeys.length };
  } catch {
    console.error("[reserva-plataforma] falha ao gravar fatos");
    return { ok: false, newKeys: 0 };
  }
}

/**
 * Reparo contínuo: completa identificador e telefone das reservas do Airbnb que ainda não os têm (as mais
 * recentes primeiro), até `limit` por chamada. Roda a cada execução do relógio da memória; quando não há o que
 * reparar, não chama a Channex. `found` conta as leituras que acharam o hóspede.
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
    .not("guest_contacts->>code", "is", null)
    .or(`guest_contacts->>ota_guest_id.is.null,guest_contacts->ota_guest_lookup->>v.is.null,guest_contacts->ota_guest_lookup->>v.lt.${GUEST_LOOKUP_VERSION}`)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error || !Array.isArray(data)) return out;
  const due = (data as Array<{ id: string; guest_contacts: Record<string, unknown> | null }>)
    .filter((r) => needsGuestLookup(r.guest_contacts, nowMs))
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
