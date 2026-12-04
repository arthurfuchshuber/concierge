/**
 * Identidade do hóspede e dados da reserva — SEM LEITURA PELO PROXY (diretiva urgente de 01/12/2026).
 *
 * Alerta oficial da Channex (Andrew Yudin, 01/12/2026): o uso intenso de `action/api_proxy` não é correto e pode
 * levar ao bloqueio de contas; o Airbnb monitora leituras repetidas de reservas pelo token da Channex. Por isso:
 *  · o proxy da Channex é usado EXCLUSIVAMENTE para ENVIAR mensagens de coanfitrião
 *    (`request.endpoint = "messages"`, método POST, em `airbnb-direct-sender.server.ts`);
 *  · é PROIBIDO ler reservas (`reservations/<código>`) ou qualquer outro endpoint da OTA pelo proxy;
 *  · telefone do hóspede: a Channex confirmou que Airbnb e Booking.com deixaram de entregá-lo por decisão de
 *    segurança da OTA (antes de 16/11/2026). Não há busca por API; ele só existe quando o próprio hóspede informa
 *    (Guia/check-in web ou conversa).
 *
 * O que permanece aqui, tudo só com o banco e o payload do próprio webhook:
 *  · `keepKnownGuestId`: revisão mascarada nunca apaga identificador, telefone ou registro histórico já gravados;
 *  · `ensureReservationGuestId`: diz se a reserva já tem identificador (sem rede);
 *  · `persistPlatformData`: fatos do Dossiê da estadia a partir da REVISÃO da Channex (`reservation-dynamic-facts`).
 * `fetchAirbnbGuestIdViaProxy` e `repairMissingGuestIds` ficam como contratos inertes (sem rede), exigidos pela
 * diretiva para que nenhum chamador antigo volte a ler pelo proxy.
 */

export type GuestIdLookup = { kind: "found"; otaGuestId: string } | { kind: "absent" } | { kind: "error" };

/** DESATIVADA (diretiva de 01/12/2026): nunca faz requisição; leitura de reserva pelo proxy é proibida. */
export async function fetchAirbnbGuestIdViaProxy(
  _channelId: string,
  _reservationCode: string,
  _fetchImpl?: unknown,
): Promise<GuestIdLookup> {
  return { kind: "absent" };
}

/**
 * Mantém o que já se sabe do hóspede quando a revisão nova chega mascarada: o identificador, os telefones e o
 * registro histórico da última leitura (nada disso é buscado de novo; só preservado).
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

/** Identificador do hóspede já gravado na reserva (sem rede). Sem identificador ⇒ `absent`. */
export async function ensureReservationGuestId(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  reservationId: string,
  _opts: Record<string, unknown> = {},
): Promise<GuestIdLookup> {
  const { data, error } = await admin
    .from("property_reservations")
    .select("id, source, guest_contacts")
    .eq("id", reservationId)
    .maybeSingle();
  if (error) return { kind: "error" };
  const r = data as { source?: string | null; guest_contacts?: Record<string, unknown> | null } | null;
  const id = r?.guest_contacts?.["ota_guest_id"];
  return typeof id === "string" && id ? { kind: "found", otaGuestId: id } : { kind: "absent" };
}

/** DESATIVADO (diretiva de 01/12/2026): nenhuma leitura de reserva pela Channex. */
export async function repairMissingGuestIds(
  _admin: unknown,
  _opts: Record<string, unknown> = {},
): Promise<{ checked: number; found: number; absent: number; errors: number }> {
  return { checked: 0, found: 0, absent: 0, errors: 0 };
}

/**
 * Reserva do Airbnb que vem DENTRO do próprio payload da revisão (`raw_message`, JSON com `reservation`), quando a
 * Channex não a mascara (mascarada desde 16/11/2026). Nenhuma requisição: só o que já chegou pelo webhook.
 */
export function airbnbFromRevision(revision: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!revision) return null;
  const a = revision["attributes"] && typeof revision["attributes"] === "object" ? (revision["attributes"] as Record<string, unknown>) : revision;
  const raw = a["raw_message"];
  if (typeof raw !== "string" || !raw.trim().startsWith("{")) return null;
  try {
    const j = JSON.parse(raw) as Record<string, unknown>;
    const r = j["reservation"];
    return r && typeof r === "object" && !Array.isArray(r) ? (r as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * Fatos do Dossiê da estadia a partir da REVISÃO da Channex (payload do próprio webhook), com
 * `buildReservationPlatformData`: `ota_reservation_facts` (o que a IA lê: sem credencial, valor ou contato) e
 * `ota_reservation_restricted` (credenciais para a equipe, valores para o financeiro). A reserva do Airbnb só entra
 * se vier dentro do próprio payload (`airbnbFromRevision`); nunca é buscada nem reaproveitada de leitura antiga. Campo nunca visto ⇒ registro em `channex_raw_records` (`discovery:reservation_field`,
 * só o NOME) + log estruturado. Nunca lança.
 */
export async function persistPlatformData(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  reservationId: string,
  revision: Record<string, unknown> | null,
  nowMs: number = Date.now(),
  opts: { propertyId?: string | null; sentinel?: boolean; observed?: Record<string, unknown> | null } = {},
): Promise<{ ok: boolean; newKeys: number; healed: number; drift: number }> {
  try {
    const { buildReservationPlatformData } = await import("@/lib/reservation-dynamic-facts");
    const nowIso = new Date(nowMs).toISOString();
    const rev = revision && typeof revision === "object"
      ? (revision["attributes"] && typeof revision["attributes"] === "object" ? (revision["attributes"] as Record<string, unknown>) : revision)
      : null;
    // Schema Sentinel (02/12/2026): campo novo / desvio + lista do que precisa de autocura. Webhook = com alertas;
    // backfill = só aprende (`sentinel: false` desliga tudo, inclusive o registro).
    let toHeal: string[] = [];
    let driftCount = 0;
    if (rev && opts.sentinel !== false) {
      // O sentinela observa o que a Channex MANDOU (`observed`); os fatos usam a revisão com o dado real preservado.
      const seen = opts.observed && typeof opts.observed === "object"
        ? (opts.observed["attributes"] && typeof opts.observed["attributes"] === "object" ? (opts.observed["attributes"] as Record<string, unknown>) : opts.observed)
        : rev;
      const { runSchemaSentinel } = await import("@/lib/channex-schema-sentinel.server");
      const r = await runSchemaSentinel(admin, { source: "channex", payload: seen, reservationId, propertyId: opts.propertyId ?? null, nowIso });
      toHeal = r.toHeal;
      driftCount = r.drift.length;
    } else if (rev) {
      const { flattenPayload } = await import("@/lib/channex-schema-sentinel");
      toHeal = [...flattenPayload(rev)].filter(([, st]) => st === "masked").map(([p]) => p);
    }
    // Campo que a preservação já trouxe de volta (dado real) não precisa de autocura.
    if (rev && toHeal.length && opts.observed) {
      const { flattenPayload } = await import("@/lib/channex-schema-sentinel");
      const real = flattenPayload(rev);
      toHeal = toHeal.filter((p) => real.get(p) !== "filled");
    }
    // Autocura em cadeia: nós irmãos do payload → cadastro do anúncio (`raw_settings`).
    let healed: Array<{ path: string; value: unknown; healed_from: string }> = [];
    if (rev && toHeal.length) {
      const { healMissing } = await import("@/lib/channex-schema-sentinel");
      let settings: Record<string, unknown> | null = null;
      if (opts.propertyId) {
        const { data } = await admin.from("property_listing_raw_data").select("raw_settings").eq("property_id", opts.propertyId).maybeSingle();
        settings = ((data as { raw_settings?: Record<string, unknown> } | null)?.raw_settings ?? null) as Record<string, unknown> | null;
      }
      healed = healMissing(rev, toHeal, settings);
      if (healed.length) console.info("[channex-sentinel] autocura", JSON.stringify({ reservation_id: reservationId, fields: healed.map((h) => h.path) }));
    }
    const built = buildReservationPlatformData(revision, airbnbFromRevision(revision), nowIso, healed);
    const { error } = await admin
      .from("property_reservations")
      .update({ ota_reservation_facts: built.facts, ota_reservation_restricted: built.restricted })
      .eq("id", reservationId);
    if (error) {
      console.error("[reserva-plataforma] fatos não gravados", error.code ?? "erro");
      return { ok: false, newKeys: 0, healed: 0, drift: driftCount };
    }
    if (built.newKeys.length) {
      const { saveRawRecords } = await import("@/lib/channex-raw.server");
      const records = built.newKeys.map((n) => {
        console.info("[channex-discovery] campo novo na reserva", n.source, n.key);
        return {
          entity_type: "discovery:reservation_field",
          channex_id: `${n.source}:${n.key}`,
          payload: { source: n.source, key: n.key, last_reservation_id: reservationId, seen_at: nowIso },
          source: "discovery",
        };
      });
      await saveRawRecords(records as never).catch(() => 0);
    }
    return { ok: true, newKeys: built.newKeys.length, healed: healed.length, drift: driftCount };
  } catch {
    console.error("[reserva-plataforma] falha ao gravar fatos");
    return { ok: false, newKeys: 0, healed: 0, drift: 0 };
  }
}

/**
 * REPARO RETROATIVO dos fatos da estadia (02/12/2026): reservas da Channex com bruto e sem `ota_reservation_facts`
 * passam pela MESMA gravação do webhook (`persistPlatformData`, com autocura), sem alertas (o histórico não é
 * novidade). Idempotente: só pega quem ainda está nulo. Roda no cron de 4x/dia; também usada no reparo manual.
 */
export async function backfillReservationPlatformFacts(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  opts: { limit?: number } = {},
): Promise<{ checked: number; repaired: number }> {
  const { planPlatformBackfill } = await import("@/lib/reservation-dynamic-facts");
  // sem fatos + mascaradas ainda sem a marca da autocura (o filtro fino é o `planPlatformBackfill`)
  const cols = "id, property_id, source, created_at, raw_payload, ota_reservation_facts";
  const [semFatos, semMarca] = await Promise.all([
    admin.from("property_reservations").select(cols).eq("source", "channex").is("ota_reservation_facts", null).not("raw_payload", "is", null)
      .order("created_at", { ascending: true }).limit(opts.limit ?? 200),
    admin.from("property_reservations").select(cols).eq("source", "channex").not("raw_payload", "is", null).is("ota_reservation_facts->heal_v", null)
      .not("ota_reservation_facts", "is", null).order("created_at", { ascending: true }).limit(opts.limit ?? 200),
  ]);
  const byId = new Map<string, unknown>();
  for (const r of [...((semFatos.data ?? []) as Array<{ id: string }>), ...((semMarca.data ?? []) as Array<{ id: string }>)]) byId.set(r.id, r);
  const plan = planPlatformBackfill([...byId.values()] as never);
  let repaired = 0;
  for (const r of plan) {
    const res = await persistPlatformData(admin, r.id, r.raw_payload as Record<string, unknown>, Date.now(), { propertyId: r.property_id, sentinel: false });
    if (res.ok) repaired++;
  }
  return { checked: plan.length, repaired };
}

/**
 * REPARO RETROATIVO DA MÁSCARA (04/12/2026, regra permanente do titular): reservas da Channex já gravadas com
 * `notes`/`raw_message` em "***" recebem o dado real que existe no banco para o MESMO código — o pedido de reserva
 * (`webhook:reservation_request`, `payload.bms`). Atualiza o `raw_payload` (e as colunas derivadas dele) e refaz os
 * fatos pela mesma gravação do webhook (sem alertas); o bruto `booking_revision` da reserva também é fundido.
 * Idempotente: depois do reparo a reserva não está mais mascarada e não é selecionada de novo; sem fonte real, nada
 * muda (nada é inventado). Só banco, nenhuma chamada à Channex.
 */
export async function repairMaskedReservationsFromRequests(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  opts: { limit?: number } = {},
): Promise<{ checked: number; repaired: number }> {
  const { hasMaskedSensitive } = await import("@/lib/channex-unmask");
  const { unmaskBookingPayload } = await import("@/lib/channex-unmask.server");
  const { richReservationFields } = await import("@/lib/reservation-rich");
  const { data } = await admin
    .from("property_reservations")
    .select("id, property_id, external_uid, guest_contacts, raw_payload")
    .eq("source", "channex")
    .not("raw_payload", "is", null)
    .or("raw_payload->>notes.eq.***,raw_payload->>raw_message.eq.***")
    .order("created_at", { ascending: true })
    .limit(opts.limit ?? 300);
  const rows = (data ?? []) as Array<{ id: string; property_id: string | null; external_uid: string | null; guest_contacts: { code?: string | null } | null; raw_payload: Record<string, unknown> }>;
  let repaired = 0;
  for (const r of rows) {
    const code = r.guest_contacts?.code ?? (r.raw_payload["ota_reservation_code"] as string | undefined) ?? null;
    const fixed = await unmaskBookingPayload(admin, r.raw_payload, null, code);
    if (JSON.stringify(fixed) === JSON.stringify(r.raw_payload)) continue; // sem fonte real: nada muda
    const { error } = await admin.from("property_reservations").update({ raw_payload: fixed, ...richReservationFields(fixed) }).eq("id", r.id);
    if (error) continue;
    await persistPlatformData(admin, r.id, fixed, Date.now(), { propertyId: r.property_id, sentinel: false });
    if (r.external_uid) {
      const { data: raw } = await admin.from("channex_raw_records").select("channex_id, payload").eq("entity_type", "booking_revision").eq("channex_id", r.external_uid).maybeSingle();
      const rawPayload = (raw as { payload?: Record<string, unknown> } | null)?.payload;
      if (rawPayload && hasMaskedSensitive(rawPayload)) {
        const { overlayFromSource } = await import("@/lib/channex-unmask");
        const base = (fixed["attributes"] && typeof fixed["attributes"] === "object" ? fixed["attributes"] : fixed) as Record<string, unknown>;
        await admin.from("channex_raw_records").update({ payload: overlayFromSource(rawPayload, { notes: base["notes"], raw_message: base["raw_message"] }) }).eq("entity_type", "booking_revision").eq("channex_id", r.external_uid);
      }
    }
    repaired++;
  }
  return { checked: rows.length, repaired };
}

/**
 * Semeadura do Schema Sentinel com o histórico (02/12/2026): percorre os brutos da Channex em ordem cronológica
 * só APRENDENDO (sem alertas). Abre o envelope antigo `{ type, attributes }` (58 brutos de outubro), para o
 * histórico cair nos mesmos caminhos do webhook. Versionada pela marca `schema:seed` (v2): roda uma vez por versão,
 * apaga os caminhos do envelope e regrava os contadores a partir do histórico, preservando os alertas já dados.
 */
const SEED_VERSION = 2;
export async function seedSchemaRegistryFromHistory(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
): Promise<{ seeded: boolean; payloads: number; paths: number }> {
  const { data: marker } = await admin
    .from("channex_raw_records")
    .select("payload")
    .eq("entity_type", "schema:seed")
    .eq("channex_id", "channex")
    .maybeSingle();
  if (Number((marker as { payload?: { version?: number } } | null)?.payload?.version ?? 0) >= SEED_VERSION) return { seeded: false, payloads: 0, paths: 0 };
  const { flattenPayload, observeSchema } = await import("@/lib/channex-schema-sentinel");
  const { saveSchemaEntries } = await import("@/lib/channex-schema-sentinel.server");
  const registry = new Map<string, import("@/lib/channex-schema-sentinel").SchemaEntry>();
  let payloads = 0;
  for (let from = 0; ; from += 200) {
    const { data } = await admin
      .from("property_reservations")
      .select("created_at, raw_payload")
      .eq("source", "channex")
      .not("raw_payload", "is", null)
      .order("created_at", { ascending: true })
      .range(from, from + 199);
    const rows = (data ?? []) as Array<{ created_at: string; raw_payload: Record<string, unknown> }>;
    for (const r of rows) {
      const raw = r.raw_payload;
      const rev = raw && typeof raw["attributes"] === "object" && raw["attributes"] ? (raw["attributes"] as Record<string, unknown>) : raw;
      const { updates } = observeSchema("channex", registry, flattenPayload(rev), r.created_at, { alerts: false });
      for (const u of updates) registry.set(u.path, u);
      payloads++;
    }
    if (rows.length < 200) break;
  }
  // caminhos do envelope antigo nunca foram campos da reserva
  await admin.from("channex_schema_registry").delete().eq("source", "channex").or("path.eq.type,path.eq.attributes,path.like.attributes.%");
  if (registry.size) await saveSchemaEntries(admin, [...registry.values()]);
  const { saveRawRecords } = await import("@/lib/channex-raw.server");
  await saveRawRecords([{ entity_type: "schema:seed", channex_id: "channex", payload: { version: SEED_VERSION, payloads, paths: registry.size, at: new Date().toISOString() }, source: "sentinel" }] as never).catch(() => 0);
  return { seeded: true, payloads, paths: registry.size };
}
