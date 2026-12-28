import { structuredListing, houseRulesText } from "@/lib/listing-structured";
import { leadTimeText } from "@/lib/listing-commercial-facts";
/**
 * Ingestão do anúncio oficial do Airbnb (via Channex) para o repositório
 * central do imóvel (`property_listing_raw_data`). Somente leitura na Channex:
 * nunca envia ARI. Restrito a uma allowlist de anúncios em validação.
 */
import { getChannelCached } from "@/lib/channex-channel-cache.server";
import { untypedTable } from "@/lib/untyped-table";
import { HOUSE_MANUAL_ENTRY, checkoutTaskLines, discoverChannexFacts, extractUnitFromAddress, fullDescriptionText, hostPropertyPatch, houseManualText, mergeHostFacts, type HostCurrent, type HostListing } from "@/lib/airbnb-host-api";
const CHANNEX_BASE = "https://app.channex.io/api/v1";
const AIRBNB_CHANNEL_ID = "9f7f35ab-3b40-4b84-8483-693122d9604b";
const CLAYTON_CHANNEL_ID = "24c871d9-d6fd-46f5-944d-a38b8a4df189";

type PilotListing = { slug: string; channelId: string; roomTypeId?: string; channexPropertyId?: string };

/** Anúncios principais liberados (piloto). airbnb listing id → imóvel oficial. */
export const PILOT_LISTING_CONFIG: Record<string, PilotListing> = {
  "1081915824812637088": { slug: "charmosa", channelId: AIRBNB_CHANNEL_ID },
  "1668247859065922881": { slug: "studio101", channelId: CLAYTON_CHANNEL_ID, roomTypeId: "f5911861-2f36-473a-943d-8c31598c22f6", channexPropertyId: "032fb0bc-9d2d-450f-9d9a-cf8da9b9ad60" },
  "1668250046816777608": { slug: "studio102", channelId: CLAYTON_CHANNEL_ID, roomTypeId: "4151bb96-1bbc-4f75-b54a-e745408a00e1", channexPropertyId: "a9110e74-d7b2-4d72-8b9a-a38f7014f2dc" },
  "1668251215421954022": { slug: "studio103", channelId: CLAYTON_CHANNEL_ID, roomTypeId: "82acb151-c3b5-4b78-bcff-362ed42ac86b", channexPropertyId: "b94a9b9a-899f-438b-a0a2-3e2e84d31017" },
  "1668252578084352769": { slug: "studio104", channelId: CLAYTON_CHANNEL_ID, roomTypeId: "4f33f351-cfa7-46f6-9184-024b8e4cbac3", channexPropertyId: "0376fdc7-aedf-49c3-9ee6-d524fd6d2a6c" },
  "1668254267295787925": { slug: "studio105", channelId: CLAYTON_CHANNEL_ID, roomTypeId: "8b2f3287-551d-4407-b48c-c5ce0727fe7a", channexPropertyId: "45ab6dee-01c4-4c9b-9898-8e43567d1bca" },
};

/** Anúncios gêmeos (mesma unidade física): anúncio secundário → anúncio principal. */
export const LISTING_ALIASES: Record<string, string> = {
  "1792880398875841438": "1668247859065922881", // Apartamento 101 → Studio 101
  "1792882876333057974": "1668250046816777608", // Apartamento 102 → Studio 102
  "1792868987771365608": "1668251215421954022", // Studio 103 Ponte da Amizade → Studio 103
  "901415199481975174": "1081915824812637088", // Belíssima Casa → Casa Charmosa
};

export const primaryListingId = (id: string) => LISTING_ALIASES[id] ?? id;

/** Inclui nos apelidos os pares gêmeos cadastrados pelo sistema (qualquer cliente). */
export async function refreshListingAliases() {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await (supabaseAdmin as any).from("channex_twin_links").select("twin_listing_id, primary_listing_id").eq("status", "active");
    for (const r of (data ?? []) as any[]) LISTING_ALIASES[String(r.twin_listing_id)] = String(r.primary_listing_id);
  } catch (e) {
    console.error("[channex] apelidos de gêmeos", e);
  }
}

/** Versão assíncrona: sempre considera os pares mais recentes do banco. */
export async function resolvePrimaryListingId(id: string) {
  await refreshListingAliases();
  return primaryListingId(id);
}

/** Compat: airbnb listing id → slug. */
export const PILOT_LISTINGS: Record<string, string> = Object.fromEntries(
  Object.entries(PILOT_LISTING_CONFIG).map(([id, c]) => [id, c.slug]),
);

export type Fact = { key: string; title: string; content: string };

export async function channexGet<T>(path: string): Promise<T> {
  const key = process.env["CHANNEX_API_KEY"] ?? process.env["CHANNEX_STAGING_API_KEY"];
  if (!key) throw new Error("Conexão com o Airbnb não configurada.");
  const res = await fetch(`${CHANNEX_BASE}${path}`, { headers: { "user-api-key": key, Accept: "application/json" } });
  if (!res.ok) throw new Error(`Channex ${res.status}`);
  return (await res.json()) as T;
}

const yn = (v: unknown) => (v === true ? "permitido" : v === false ? "não permitido" : null);
const brl = (v: unknown) => (typeof v === "number" ? `R$ ${v.toFixed(2).replace(".", ",")}` : null);

export const FEE_LABEL: Record<string, string> = {
  PASS_THROUGH_CLEANING_FEE: "Taxa de limpeza",
  PASS_THROUGH_SHORT_TERM_CLEANING_FEE: "Taxa de limpeza para estadias curtas",
  PASS_THROUGH_PET_FEE: "Taxa pet",
  PASS_THROUGH_MANAGEMENT_FEE: "Taxa de administração / gestão",
  PASS_THROUGH_COMMUNITY_FEE: "Taxa comunitária / condomínio",
  PASS_THROUGH_RESORT_FEE: "Taxa de resort",
  PASS_THROUGH_LINEN_FEE: "Taxa de roupa de cama",
};
const PERIOD: Record<string, string> = { PER_BOOKING: "por reserva", PER_NIGHT: "por noite" };
const CHARGE: Record<string, string> = { PER_GROUP: "por grupo", PER_PET: "por pet", PER_PERSON: "por hóspede" };

/** Palavras comuns dos tipos de taxa, para o nome de uma taxa nova sair em português. */
const FEE_WORD: Record<string, string> = {
  CLEANING: "limpeza", SHORT: "curta", TERM: "", PET: "pet", MANAGEMENT: "administração", COMMUNITY: "comunitária",
  RESORT: "resort", LINEN: "roupa de cama", SERVICE: "serviço", BOOKING: "reserva", ELECTRICITY: "energia",
  WATER: "água", GAS: "gás", HEATING: "aquecimento", PARKING: "estacionamento", TOURIST: "turística", CITY: "municipal",
  TAX: "imposto", AMENITY: "comodidades", POOL: "piscina", TOWEL: "toalhas", LAUNDRY: "lavanderia", EXTRA: "extra",
  GUEST: "hóspede", ADDITIONAL: "adicional", EARLY: "antecipado", LATE: "tardio", CHECKIN: "check-in", CHECKOUT: "check-out",
  INTERNET: "internet", KEY: "chave", ADMIN: "administração", ADMINISTRATIVE: "administrativa", MAINTENANCE: "manutenção",
};
/**
 * Nome legível de qualquer taxa `PASS_THROUGH_*`: as conhecidas pelo `FEE_LABEL`; as demais sem o prefixo, sem `_FEE`,
 * com sublinhados virando espaços e as palavras comuns traduzidas ("PASS_THROUGH_PARKING_FEE" → "Taxa de estacionamento").
 */
export function feeLabel(type: unknown): string {
  const t = String(type ?? "").trim().toUpperCase();
  if (FEE_LABEL[t]) return FEE_LABEL[t];
  const words = t.replace(/^PASS_THROUGH_/, "").replace(/_?FEE$/, "").split(/[_\s]+/).filter(Boolean)
    .map((w) => FEE_WORD[w] ?? w.toLowerCase()).filter(Boolean);
  return words.length ? `Taxa de ${words.join(" ")}` : "Taxa do anúncio";
}

/** Valor na moeda do anúncio: R$ para BRL (ou sem moeda informada); outras moedas com o código ("USD 10,00"). */
export function money(v: unknown, currency?: unknown): string | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  if (!Number.isFinite(n)) return null;
  const code = typeof currency === "string" && /^[A-Za-z]{3}$/.test(currency.trim()) ? currency.trim().toUpperCase() : "BRL";
  const txt = n.toFixed(2).replace(".", ",");
  return code === "BRL" ? `R$ ${txt}` : `${code} ${txt}`;
}

/** "Taxa pet: R$ 50,00 por reserva, por pet" — valor, período e tipo de cobrança. */
export function feeLine(f: Record<string, any>, currency?: unknown): string | null {
  const value = money(f.amount, currency);
  if (!value) return null;
  const rest = [PERIOD[f.charge_period] ?? null, CHARGE[f.charge_type] ?? null].filter(Boolean).join(", ");
  return `${feeLabel(f.fee_type)}: ${value}${rest ? ` ${rest}` : ""}`;
}
/** Fator do Airbnb (0,9 = 10% de desconto). */
const discount = (factor: unknown) => {
  const f = typeof factor === "number" ? factor : Number(factor);
  if (!Number.isFinite(f) || f <= 0 || f >= 1) return null;
  return `${Math.round((1 - f) * 100)}% de desconto (fator ${String(f).replace(".", ",")})`;
};

const WEEKDAY = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
const dayName = (d: unknown) => {
  const n = typeof d === "number" ? d : Number((d as { day_of_week?: unknown } | null)?.day_of_week ?? d);
  return Number.isInteger(n) && n >= 0 && n <= 6 ? WEEKDAY[n] : null;
};
/** Restrições por dia da semana do anúncio (Airbnb: 0 = domingo). */
export function weekdayRestrictionLines(a: Record<string, any>): string[] {
  const out: string[] = [];
  const days = (v: unknown) => (Array.isArray(v) ? [...new Set(v.map(dayName).filter(Boolean))] : []);
  const cin = days(a.day_of_week_check_in);
  if (cin.length && cin.length < 7) out.push(`Check-in só em: ${cin.join(", ")}`);
  const cout = days(a.day_of_week_check_out);
  if (cout.length && cout.length < 7) out.push(`Check-out só em: ${cout.join(", ")}`);
  for (const m of Array.isArray(a.day_of_week_min_nights) ? a.day_of_week_min_nights : []) {
    const d = dayName(m);
    const min = Number(m?.min_nights);
    if (d && Number.isInteger(min) && min > 0) out.push(`Chegada em ${d}: mínimo ${min} noite(s)`);
  }
  const tv = a.turnover_days;
  const tvDays = typeof tv === "number" ? tv : Number(tv?.days);
  if (Number.isInteger(tvDays) && tvDays > 0) out.push(`Dias bloqueados entre reservas (preparação): ${tvDays}`);
  return out;
}

/**
 * Tarefas de check-out oficiais do Airbnb pela Channex (ação do canal, changelog de 10/12/2024). Somente leitura,
 * uma chamada por anúncio; resposta em forma desconhecida, erro ou vazio = `null` (nunca apaga o que já existe).
 * Devolve os itens como a Channex entregou (`raw`, vai para `raw_settings.checkout_tasks`) e o resposta inteira (`payload`).
 */
export async function fetchChannexCheckoutTasks(channelId: string, listingId: string): Promise<{ raw: unknown; lines: string[]; payload: unknown } | null> {
  if (!/^[0-9a-f-]{8,}$/i.test(channelId) || !/^\d{3,}$/.test(listingId)) return null;
  const payload = await channexGet<unknown>(`/channels/${channelId}/action/get_checkout_tasks?listing_id=${listingId}`).catch(() => null);
  const raw = checkoutTasksNode(payload);
  const lines = checkoutTaskLines(raw).slice(0, 30);
  return lines.length ? { raw, lines, payload } : null;
}

/**
 * DETALHES OFICIAIS DO ANÚNCIO PELA AÇÃO DA CHANNEX (Fase 46, 12/12/2026): `GET /channels/:id/action/listing_details?listing_id=`
 * devolve o objeto completo do anúncio autenticado com o Airbnb (Wi-Fi, check-in, tarefas de saída, manual da casa, fotos,
 * cômodos, andar, coordenadas). É a fonte PRIMÁRIA dos dados do anfitrião; a API direta do Airbnb (token do canal, hoje
 * mascarado) fica só como reserva. A resposta inteira vai sem filtro para `channex_raw_records` (`channel_listing_details`).
 * Ids inválidos, erro da Channex ou resposta vazia ⇒ `null` (nada é apagado).
 */
export async function fetchChannexListingDetails(channelId: string, listingId: string): Promise<Record<string, any> | null> {
  if (!/^[0-9a-f-]{8,}$/i.test(channelId) || !/^\d{3,}$/.test(listingId)) return null;
  const json = await channexGet<{ data: { listing: Record<string, any> } }>(
    `/channels/${channelId}/action/listing_details?listing_id=${encodeURIComponent(listingId)}`,
  ).catch((e) => {
    console.warn("[channex-listing-details]", listingId, e instanceof Error ? e.message : e);
    return null;
  });
  const { listingDetailsNode } = await import("@/lib/airbnb-host-api");
  const listing = listingDetailsNode(json);
  if (!listing) return null;
  const { saveRawRecords } = await import("@/lib/channex-raw.server");
  await saveRawRecords([{ entity_type: "channel_listing_details", channex_id: listingId, parent_id: channelId, payload: json, source: "listing_details" }]).catch(
    (e) => console.warn("[channex-listing-details] bruto", listingId, e instanceof Error ? e.message : e),
  );
  return listing;
}

/**
 * Dados do anfitrião no formato canônico `HostListing`: 1º a ação `listing_details` da Channex; só se ela não responder,
 * a API direta do Airbnb. Nunca lança.
 */
export async function fetchHostListingPreferChannex(channelId: string, listingId: string): Promise<HostListing | null> {
  return (await fetchLiveListing(channelId, listingId)).host;
}

/**
 * UMA leitura de `listing_details` para os dois usos: dados do anfitrião (`host`) e os blocos de preços/taxas,
 * disponibilidade e regras como estão no Airbnb agora (`live`, gravado em `raw_settings.live_listing`). Nunca lança.
 */
export async function fetchLiveListing(channelId: string, listingId: string): Promise<{ host: HostListing | null; live: LiveListing | null }> {
  const details = await fetchChannexListingDetails(channelId, listingId).catch(() => null);
  if (details) {
    const { hostListingFromChannexDetails } = await import("@/lib/airbnb-host-api");
    const h = hostListingFromChannexDetails(listingId, { data: { listing: details } });
    if (h) return { host: h, live: liveListingBlocks(details) };
  }
  const { fetchAirbnbHostListingData } = await import("@/lib/airbnb-host-api.server");
  const host = await fetchAirbnbHostListingData(channelId, listingId).catch((e) => {
    console.warn("[host-listing] api do anfitrião", listingId, e instanceof Error ? e.message : e);
    return null;
  });
  return { host, live: liveListingBlocks(details) };
}

/**
 * ENVIO DAS TAREFAS DE SAÍDA AO AIRBNB (Fase 46.1, formato confirmado pelo suporte da Channex em 13/12/2026):
 * `POST /channels/:id/action/update_checkout_tasks?listing_id=:listing_id` com corpo `{ checkout_tasks }` apenas (o
 * `listing_id` vai só na query). Lista de linhas vira o formato oficial (`buildCheckoutTasksPayload`, chaves em
 * snake_case minúsculo `{ return_keys: { is_present, task_detail } }`); recusa volta como erro em linguagem simples.
 */
export async function updateChannexCheckoutTasks(
  channelId: string,
  listingId: string,
  tasks: Record<string, any> | string[],
): Promise<{ ok: boolean; error?: string; payload?: Record<string, any>; response?: unknown; status?: number | null }> {
  if (!/^[0-9a-f-]{8,}$/i.test(channelId) || !/^\d{3,}$/.test(listingId)) return { ok: false, error: "Este anúncio não está conectado para receber alterações." };
  const { buildCheckoutTasksPayload } = await import("@/lib/airbnb-host-api");
  const payload = Array.isArray(tasks) ? buildCheckoutTasksPayload(tasks) : tasks;
  const { channexRequest } = await import("@/lib/channex-ari.server");
  const res = await channexRequest({
    operation: "update_checkout_tasks",
    method: "POST",
    path: `/channels/${channelId}/action/update_checkout_tasks?listing_id=${encodeURIComponent(listingId)}`,
    body: { checkout_tasks: payload },
  });
  if (!res.ok) return { ok: false, error: "O Airbnb não aceitou as tarefas de check-out agora. Tente de novo em instantes.", payload, response: res.json, status: res.status };
  return { ok: true, payload, response: res.json, status: res.status };
}

/** Nó com a lista de tarefas em qualquer das formas conhecidas (`data`, `data.attributes`, `check_out_tasks`, `checkout_tasks`, `tasks`). */
export function checkoutTasksNode(json: unknown): unknown {
  const seen = new Set<unknown>();
  const pick = (n: unknown, depth: number): unknown => {
    if (!n || typeof n !== "object" || depth > 4 || seen.has(n)) return null;
    seen.add(n);
    const o = n as Record<string, unknown>;
    for (const k of ["check_out_tasks", "checkout_tasks", "tasks"]) if (o[k] && typeof o[k] === "object") return o[k];
    for (const k of ["data", "attributes", "result"]) {
      const v = o[k];
      if (Array.isArray(v)) return v;
      const inner = pick(v, depth + 1);
      if (inner) return inner;
    }
    return null;
  };
  return pick(json, 0);
}

/** Antecedência mínima do Airbnb vem em HORAS (0 a 24, 48, 72 ou 168); dias inteiros são mostrados em dias. */
export function leadTimeLine(v: unknown): string | null {
  return leadTimeText(v);
}

/** Converte as configurações do anúncio em fatos legíveis para a IA. */
export function normalizeListing(meta: Record<string, unknown>, rawSettings: Record<string, any>): Fact[] {
  // Configurações vigentes: cópia da Channex com a leitura ao vivo do Airbnb por cima (taxas editadas direto no
  // Airbnb só existem nessa leitura). A descoberta automática continua olhando só a cópia da Channex.
  const s = effectiveListingSettings(rawSettings);
  const { live_listing: _live, ...channexOnly } = rawSettings ?? {};
  const facts: Fact[] = [];
  const add = (key: string, title: string, lines: Array<string | null | undefined>) => {
    const content = lines.filter(Boolean).join("\n");
    if (content) facts.push({ key, title, content });
  };
  const b = s.booking_setting ?? {};
  const g = b.guest_controls ?? {};
  const p = s.pricing_setting ?? {};
  const a = s.availability_rule ?? {};

  add("identificacao", "Identificação", [
    meta.title ? `Título do anúncio: ${String(meta.title)}` : null,
    meta.city ? `Cidade: ${String(meta.city)}` : null,
    Array.isArray(meta.occupancies) && meta.occupancies.length ? `Capacidade máxima: ${Math.max(...(meta.occupancies as number[]))} hóspedes` : null,
  ]);
  add("horarios", "Horários de check-in e check-out", [
    b.check_in_time_start ? `Check-in a partir das ${b.check_in_time_start}h${b.check_in_time_end ? ` até as ${b.check_in_time_end}h` : ""}` : null,
    b.check_out_time != null ? `Check-out até as ${b.check_out_time}h` : null,
  ]);
  add("regras", "Regras da casa", [
    yn(g.allows_children_as_host) ? `Crianças: ${yn(g.allows_children_as_host)}` : null,
    yn(g.allows_infants_as_host) ? `Bebês: ${yn(g.allows_infants_as_host)}` : null,
    yn(g.allows_pets_as_host) ? `Animais de estimação: ${yn(g.allows_pets_as_host)}${g.pet_capacity ? ` (até ${g.pet_capacity})` : ""}` : null,
    yn(g.allows_events_as_host) ? `Festas e eventos: ${yn(g.allows_events_as_host)}` : null,
    yn(g.allows_smoking_as_host) ? `Fumar: ${yn(g.allows_smoking_as_host)}` : null,
    g.children_not_allowed_details ? `Detalhe sobre crianças: ${g.children_not_allowed_details}` : null,
  ]);
  for (const [i, e] of ((b.listing_expectations_for_guests ?? []) as Array<{ type?: string; added_details?: string }>).entries()) {
    const label = e.type === "surveillance" ? "Câmeras de segurança" : `Aviso ao hóspede (${e.type ?? "geral"})`;
    add(`aviso_${i}`, label, [e.added_details ?? "Declarado no anúncio."]);
  }
  if (b.instant_book_welcome_message) add("boas_vindas", "Mensagem de reserva/regras ao hóspede", [String(b.instant_book_welcome_message)]);
  const cp = b.cancellation_policy_settings ?? {};
  add("cancelamento", "Política de cancelamento", [
    cp.cancellation_policy_category ? `Categoria: ${cp.cancellation_policy_category}` : null,
    cp.non_refundable_price_factor ? `Opção não reembolsável com fator ${cp.non_refundable_price_factor}` : null,
  ]);
  add("precos", "Parâmetros de preço do anúncio (referência; preço final varia por data)", [
    p.default_daily_price != null ? `Diária base: ${brl(p.default_daily_price)}` : null,
    p.guests_included ? `Hóspedes incluídos na diária: ${p.guests_included}` : null,
    p.price_per_extra_person ? `Por hóspede adicional: ${brl(p.price_per_extra_person)} por noite` : null,
    p.weekend_price ? `Diária de fim de semana: ${brl(p.weekend_price)}` : null,
    discount(p.weekly_price_factor) ? `Desconto semanal: ${discount(p.weekly_price_factor)}` : null,
    discount(p.monthly_price_factor) ? `Desconto mensal: ${discount(p.monthly_price_factor)}` : null,
    p.security_deposit ? `Caução: ${brl(p.security_deposit)}` : null,
    ...(Array.isArray(p.standard_fees) ? (p.standard_fees as Array<Record<string, any>>) : []).map((f) => (f && typeof f === "object" ? feeLine(f, p.listing_currency ?? p.currency) : null)),
  ]);
  add("estadia", "Estadia mínima, máxima e antecedência", [
    a.default_min_nights ? `Mínimo padrão: ${a.default_min_nights} noite(s)` : null,
    a.default_max_nights ? `Máximo: ${a.default_max_nights} noites` : null,
    leadTimeLine(a.booking_lead_time),
    a.max_days_notice ? `Reservas abertas até ${a.max_days_notice} dias no futuro` : null,
    a.instant_booking_allowed_category ? `Reserva instantânea: ${a.instant_booking_allowed_category === "everyone" ? "para todos" : a.instant_booking_allowed_category}` : null,
    ...((a.seasonal_min_nights ?? []) as Array<{ start_date: string; end_date: string; min_nights: number }>)
      .slice()
      .sort((x, y) => x.start_date.localeCompare(y.start_date))
      .map((x) => `De ${x.start_date} a ${x.end_date}: mínimo ${x.min_nights} noite(s)`),
    ...weekdayRestrictionLines(a),
  ]);
  // Tarefas de check-out oficiais do anúncio, lidas pela ação da Channex e guardadas em `raw_settings.checkout_tasks`.
  add("tarefas_checkout", "Instruções de Check-out do Anúncio", checkoutTaskLines(s.checkout_tasks).map((t) => `• ${t}`));
  // Auto-descoberta: o que a Channex trouxer de novo vira fato `extra_channex_*` com etiqueta dinâmica.
  const known = new Set(facts.map((f) => f.key));
  for (const f of discoverChannexFacts(meta, channexOnly)) if (!known.has(f.key)) facts.push(f);
  return facts;
}

/** Sincroniza apenas os anúncios piloto. Retorna o que foi gravado. */
export async function syncPilotListings(): Promise<Array<{ listingId: string; propertyId: string; facts: number }>> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  type Ch = { data: { attributes: { properties: string[]; rate_plans: Array<{ rate_plan_id: string; settings: Record<string, any> }> } } };
  const channels = new Map<string, { channel: Ch; metas: Array<Record<string, unknown>> }>();
  for (const channelId of new Set(Object.values(PILOT_LISTING_CONFIG).map((c) => c.channelId))) {
    const [channel, listings] = await Promise.all([
      getChannelCached(channelId) as Promise<Ch>,
      channexGet<{ data: { listing_id_dictionary: { values: Array<Record<string, unknown>> } } }>(`/channels/${channelId}/action/listings`),
    ]);
    channels.set(channelId, { channel, metas: listings.data?.listing_id_dictionary?.values ?? [] });
  }
  const out: Array<{ listingId: string; propertyId: string; facts: number }> = [];

  const { data: pausedRows } = await supabaseAdmin
    .from("property_listing_raw_data" as never)
    .select("airbnb_listing_id")
    .not("sync_paused_at" as never, "is", null);
  const paused = new Set(((pausedRows ?? []) as Array<{ airbnb_listing_id: string | null }>).map((r) => String(r.airbnb_listing_id)));

  for (const [listingId, cfg] of Object.entries(PILOT_LISTING_CONFIG)) {
    if (paused.has(listingId)) continue; // anúncio desativado na ficha do proprietário: não sincroniza
    const slug = cfg.slug;
    const ctx = channels.get(cfg.channelId);
    if (!ctx) continue;
    const { channel, metas } = ctx;
    const { data: prop } = await supabaseAdmin.from("properties").select("id, owner_id").eq("slug", slug).maybeSingle();
    if (!prop) continue;
    // Sem mapeamento de tarifa (não somos PMS): reaproveita as últimas configurações lidas.
    const { data: prev } = await supabaseAdmin
      .from("property_listing_raw_data" as never)
      .select("raw_settings, channex_rate_plan_id, channex_room_type_id, listing_meta, normalized")
      .eq("property_id", prop.id)
      .maybeSingle();
    const prevRow = prev as { raw_settings?: Record<string, any>; channex_rate_plan_id?: string; channex_room_type_id?: string } | null;
    const live = channel.data.attributes.rate_plans.find((r) => String(r.settings?.listing_id) === listingId);
    // Sem mapeamento: ainda grava identidade + anúncio público (somente leitura).
    const rp = live ?? { rate_plan_id: prevRow?.channex_rate_plan_id ?? "", settings: prevRow?.raw_settings ?? {} };
    const meta = metas.find((m) => String(m.id) === listingId) ?? {};

    const ratePlan = live
      ? await channexGet<{ data: { relationships?: { room_type?: { data?: { id: string } } } } }>(`/rate_plans/${rp.rate_plan_id}`).catch(() => null)
      : null;
    // A Channex não entrega descrição nem comodidades: lê do anúncio público do Airbnb.
    const pub = await fetchPublicListing(listingId).catch(() => null);
    const prevHost = ((prev as { normalized?: { host_listing?: HostListing } } | null)?.normalized?.host_listing) ?? null;
    // A leitura ao vivo guardada (taxas e regras do Airbnb) sobrevive à ressincronização.
    const rawSettings = withLiveListing(rp.settings, null, prevRow?.raw_settings);
    const facts = buildListingFacts(meta, rawSettings, pub, prevHost);
    const { error } = await supabaseAdmin.from("property_listing_raw_data" as never).upsert(
      {
        property_id: prop.id,
        owner_id: prop.owner_id,
        channex_channel_id: cfg.channelId,
        channex_property_id: cfg.channexPropertyId ?? channel.data.attributes.properties[0] ?? null,
        channex_room_type_id: ratePlan?.data?.relationships?.room_type?.data?.id ?? cfg.roomTypeId ?? prevRow?.channex_room_type_id ?? null,
        channex_rate_plan_id: rp.rate_plan_id || null,
        airbnb_listing_id: listingId,
        listing_meta: meta,
        raw_settings: rawSettings,
        normalized: { ...(((prev as { normalized?: Record<string, unknown> } | null)?.normalized) ?? {}), facts, public_listing: pub, ...structuredListing(effectiveListingSettings(rawSettings), Boolean((((prev as { normalized?: Record<string, any> } | null)?.normalized) ?? {})["cohosts"]?.length)) },
        synced_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      } as never,
      { onConflict: "property_id" },
    );
    if (error) throw new Error(error.message);

    out.push({ listingId, propertyId: prop.id as string, facts: facts.length });
  }
  return out;
}

export type { PublicListing } from "@/lib/airbnb-public-parse";
import { parsePublicListingHtml, type PublicListing } from "@/lib/airbnb-public-parse";
import { effectiveListingSettings, isCompleteLiveListing, liveListingBlocks, withLiveListing, type LiveListing } from "@/lib/listing-writeback";

/** Lê a página pública do anúncio (descrição, comodidades, capacidade, cômodos, regras, segurança, capa). Somente leitura. */
async function fetchPublicListing(listingId: string): Promise<PublicListing | null> {
  // Leitura nativa (custo zero): até 2 tentativas com timeout, para o scrap não falhar à toa.
  let html: string | null = null;
  for (let i = 0; i < 2 && !html; i++) {
    const res = await fetch(`https://www.airbnb.com.br/rooms/${listingId}`, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36", "Accept-Language": "pt-BR,pt;q=0.9" },
      signal: AbortSignal.timeout(12_000),
    }).catch(() => null);
    if (res?.ok) html = await res.text().catch(() => null);
  }
  return html ? parsePublicListingHtml(html) : null;
}

/** Slug da categoria oficial (`Cozinha e sala de jantar` → `cozinha_e_sala_de_jantar`), igual às chaves da API do anfitrião. */
export function amenityCategorySlug(category: string): string {
  return category
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
}

/** Limite de legendas de foto no Dossiê (evita inchaço): só legendas úteis, sem repetir. */
export const MAX_PHOTO_CAPTION_FACTS = 30;

/** Legendas úteis: texto próprio (não só o nome do cômodo nem genéricas tipo "Imagem 3"), uma vez cada. */
export function usefulPhotoCaptions(photos: PublicListing["photos"]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const ph of photos ?? []) {
    const c = (ph.caption ?? "").trim();
    if (c.length < 8 || /^(imagem|image|foto|photo|listing image)\s*\d*$/i.test(c)) continue;
    if (ph.room && c.toLowerCase() === ph.room.toLowerCase()) continue;
    const k = c.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(ph.room ? `• ${ph.room}: ${c}` : `• ${c}`);
    if (out.length >= MAX_PHOTO_CAPTION_FACTS) break;
  }
  return out;
}

/**
 * Fatos do anúncio para o Dossiê: Channex (oficial) + página pública, uma vez por chave (a primeira fonte vence:
 * a Channex antes da página pública), e por cima a API do anfitrião, que substitui as mesmas chaves.
 */
export function buildListingFacts(
  meta: Record<string, unknown>,
  settings: Record<string, any> | null | undefined,
  pub: PublicListing | null | undefined,
  host: HostListing | null | undefined,
) {
  const seen = new Set<string>();
  const base = [...normalizeListing(meta, settings ?? {}), ...(pub ? publicFacts(pub) : [])].filter((f) => (seen.has(f.key) ? false : (seen.add(f.key), true)));
  return mergeHostFacts(base, host ?? null);
}

export function publicFacts(p: PublicListing): Fact[] {
  const out: Fact[] = [];
  p.descriptions.forEach((d, i) => out.push({ key: `descricao_${i}`, title: "Descrição do anúncio no Airbnb (inclui o que o hóspede recebe)", content: d }));
  const cats = p.amenityCategories ?? [];
  if (cats.length) {
    // Categoria oficial do anúncio: uma linha por comodidade oferecida; a lista plana deixa de repetir os mesmos itens.
    const bySlug = new Map<string, { title: string; lines: string[] }>();
    for (const c of cats) {
      const slug = amenityCategorySlug(c.category);
      const lines = c.items.filter((i) => i.available).map((i) => `• ${i.name}`);
      if (!slug || !lines.length) continue;
      const cur = bySlug.get(slug) ?? { title: c.category, lines: [] };
      for (const l of lines) if (!cur.lines.includes(l)) cur.lines.push(l);
      bySlug.set(slug, cur);
    }
    for (const [slug, v] of bySlug) out.push({ key: `comodidade_${slug}`, title: `Comodidades: ${v.title} (anúncio Airbnb)`, content: v.lines.join("\n") });
  } else if (p.amenities.length) out.push({ key: "comodidades", title: "Comodidades oferecidas (anúncio Airbnb)", content: p.amenities.join("\n") });
  if (p.unavailable.length) out.push({ key: "comodidades_ausentes", title: "Comodidades NÃO oferecidas (anúncio Airbnb)", content: p.unavailable.join("\n") });
  const cap = [
    p.spaceType,
    p.guests != null ? `${p.guests} hóspedes` : "",
    p.bedrooms != null ? `${p.bedrooms} quarto(s)` : "",
    p.beds != null ? `${p.beds} cama(s)` : "",
    p.bathrooms != null ? `${p.bathrooms} banheiro(s)` : "",
  ].filter(Boolean).join(" · ");
  if (cap) out.push({ key: "capacidade_publica", title: "Espaço e capacidade (anúncio Airbnb)", content: cap });
  if (p.roomsBeds?.length) out.push({ key: "onde_dormir", title: "Onde você vai dormir (anúncio Airbnb)", content: p.roomsBeds.map((r) => `${r.room}: ${r.beds}`).join("\n") });
  if (p.houseRules) out.push({ key: "regras_publicas", title: "Regras da casa (anúncio Airbnb)", content: p.houseRules });
  if (p.safety) out.push({ key: "seguranca_publica", title: "Segurança e propriedade (anúncio Airbnb)", content: p.safety });
  if (p.quietHours) out.push({ key: "horario_silencio", title: "Horário de silêncio (anúncio Airbnb)", content: p.quietHours });
  if (p.checkoutTasks?.length) out.push({ key: "tarefas_checkout", title: "Antes do checkout (anúncio Airbnb)", content: p.checkoutTasks.map((t) => `• ${t}`).join("\n") });
  const selos = [
    p.isGuestFavorite ? "Anúncio é Preferido dos hóspedes" : null,
    p.rating != null ? `Nota média geral: ${p.rating.toFixed(2).replace(".", ",")} de 5` : null,
    p.reviewCount != null ? `Total de avaliações: ${p.reviewCount}` : null,
    ...(p.ratingDistribution ?? []).map((d) => `Avaliações com ${d.stars} ${d.stars === 1 ? "estrela" : "estrelas"}: ${Math.round(d.percentage)}%`),
    ...(p.categoryRatings ?? []).map((r) => `Nota de ${r.category}: ${r.rating}`),
  ].filter(Boolean);
  if (selos.length) out.push({ key: "selos_anuncio", title: "Selos e notas do anúncio (Airbnb)", content: selos.join("\n") });
  if (p.highlights?.length) out.push({ key: "destaques_anuncio", title: "Destaques do anúncio (Airbnb)", content: p.highlights.map((h) => `• ${h}`).join("\n") });
  const legendas = usefulPhotoCaptions(p.photos);
  if (legendas.length) out.push({ key: "fotos_legendas", title: "Fotos do anúncio e o que mostram (Airbnb)", content: legendas.join("\n") });
  return out;
}

/** Tarefas de saída do anúncio público em texto para `properties.checkout_instructions`. */
export function publicCheckoutText(p: PublicListing | null | undefined): string | null {
  const t = (p?.checkoutTasks ?? []).map((x) => `• ${x}`).join("\n").trim();
  return t ? t.slice(0, 10_000) : null;
}

const validCoord = (v: unknown, lim: number) => typeof v === "number" && Number.isFinite(v) && v !== 0 && Math.abs(v) <= lim;

/**
 * Complemento do anúncio público aos campos nativos do imóvel (PURO, testável).
 * Só preenche o que está vazio (coordenadas, instruções de saída, Wi-Fi) e só troca a galeria
 * quando ela está vazia ou é inteira do Airbnb — fotos enviadas pelo usuário nunca são apagadas.
 * A API do anfitrião, quando trouxe o mesmo campo (`patch`), sempre prevalece.
 */
export function publicPropertyPatch(
  pub: PublicListing | null | undefined,
  cur: { lat?: number | null; lng?: number | null; checkout_instructions?: string | null; wifi_ssid?: string | null; wifi_password?: string | null; gallery_images?: string[] | null },
  patch: Record<string, unknown>,
  hostHasPhotos: boolean,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!pub) return out;
  if (!("lat" in patch) && !("lng" in patch) && !(validCoord(cur.lat, 90) && validCoord(cur.lng, 180)) && validCoord(pub.latitude, 90) && validCoord(pub.longitude, 180)) {
    out["lat"] = pub.latitude;
    out["lng"] = pub.longitude;
  }
  const co = publicCheckoutText(pub);
  if (co && !("checkout_instructions" in patch) && !(cur.checkout_instructions ?? "").trim()) out["checkout_instructions"] = co;
  const w = pub.detectedWifi;
  if (w && !("wifi_ssid" in patch) && !("wifi_password" in patch) && !(cur.wifi_ssid ?? "").trim() && !(cur.wifi_password ?? "").trim()) {
    out["wifi_ssid"] = w.ssid.slice(0, 120);
    out["wifi_password"] = w.password.slice(0, 120);
  }
  const urls = (pub.photos ?? []).map((ph) => ph.url).filter(Boolean);
  if (!hostHasPhotos && urls.length) {
    const gallery = (cur.gallery_images ?? []).filter(Boolean);
    const onlyAirbnb = gallery.every((u) => /muscache\.com\//.test(u));
    if (onlyAirbnb && JSON.stringify(gallery) !== JSON.stringify(urls)) out["gallery_images"] = urls;
  }
  return out;
}


const hhmm = (v: unknown) => {
  const t = String(v ?? "").trim();
  if (!t) return null;
  return /^\d{1,2}$/.test(t) ? `${t.padStart(2, "0")}:00` : /^\d{1,2}:\d{2}$/.test(t) ? `${t.padStart(5, "0")}` : null;
};

/**
 * Airbnb é a fonte soberana: SUBSTITUI integralmente os campos visíveis do imóvel
 * (`properties`) e os títulos dos anúncios gêmeos (`channex_twin_links`).
 * Só grava o que o anúncio informou (campo ausente não zera o existente).
 * Somente leitura na Channex: nunca envia ARI/preço.
 */
export async function applyListingToProperty(args: {
  propertyId: string;
  listingId: string;
  meta: Record<string, unknown>;
  settings?: Record<string, any> | null;
  pub?: PublicListing | null;
  /** Dados cadastrais da API oficial do anfitrião (endereço, coordenadas, cômodos, fotos, tarefas de saída). */
  host?: HostListing | null;
  /**
   * Reflexo de um envio NOSSO ao Airbnb (aceito ou recusado): os campos ENVIADOS, em que o anúncio é a referência. Os
   * demais seguem a informação mais recente (`listing-latest-wins.ts`), como nas leituras periódicas, que não passam isto.
   */
  sovereign?: readonly string[];
  /** Campos em que a pessoa escolheu "usar o do Airbnb" numa diferença em aberto. */
  accept?: readonly string[];
  /** Imóvel recém-criado a partir deste anúncio: os valores iniciais do sistema dão lugar aos do anúncio. */
  newProperty?: boolean;
}): Promise<{
  title: string;
  /** A leitura chegou ao Dossiê; `false` = o imóvel foi editado sem parar durante a gravação e nada foi sobrescrito. */
  applied: boolean;
  /** A impressão da leitura foi guardada (falha registrada em `saveSyncState`). */
  stateSaved: boolean;
}> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { listingTitle } = await import("@/lib/channex-entity-sync.server");
  const cleanTitle = listingTitle(args.host?.name ?? args.meta.title);
  const b = (args.settings?.booking_setting ?? {}) as Record<string, any>;
  const patch: Record<string, unknown> = {};
  if (cleanTitle) patch["name"] = cleanTitle;
  const cin = hhmm(b.check_in_time_start);
  if (cin) patch["checkin_time"] = cin;
  const cout = hhmm(b.check_out_time);
  if (cout) patch["checkout_time"] = cout;
  const occ = Array.isArray(args.meta.occupancies) ? (args.meta.occupancies as unknown[]).map(Number).filter((n) => Number.isFinite(n) && n > 0) : [];
  const guests = occ.length ? Math.max(...occ) : Number(args.settings?.pricing_setting?.guests_included) || null;
  if (guests) patch["airbnb_guest_count"] = Math.min(200, guests);
  // Campos estruturados (17/10/2026): janela de check-in, reserva instantânea,
  // política padrão e regras. Sempre refletem o anúncio; textos livres do
  // anfitrião só são preenchidos quando estão vazios.
  const st = structuredListing(args.settings, false);
  if (st.checkin_window.end) patch["checkin_time_max"] = st.checkin_window.end;
  if (st.instant_booking_enabled !== null) patch["airbnb_instant_booking"] = st.instant_booking_enabled;
  if (st.cancellation_policy_default) patch["airbnb_cancellation_category"] = st.cancellation_policy_default;
  {
    const { data: cur } = await supabaseAdmin
      .from("properties")
      .select("airbnb_cancellation_policy, airbnb_house_rules")
      .eq("id", args.propertyId)
      .maybeSingle();
    const c = cur as { airbnb_cancellation_policy?: string | null; airbnb_house_rules?: string | null } | null;
    // Valor do anúncio; quem decide se entra é a regra da informação mais recente, adiante.
    if (st.cancellation_policy_label && c?.airbnb_cancellation_policy !== st.cancellation_policy_label) patch["airbnb_cancellation_policy"] = st.cancellation_policy_label;
    const hr = houseRulesText(st.house_rules);
    if (hr && c?.airbnb_house_rules !== hr) patch["airbnb_house_rules"] = hr;
  }
  if (args.pub) {
    patch["airbnb_description_full"] = args.pub.descriptions.join("\n\n").slice(0, 20_000);
    // Mesmo formato do editor do imóvel: { name, category, available }.
    // Com as categorias oficiais do anúncio, cada item leva a sua categoria (ausências declaradas inclusive).
    const cats = args.pub.amenityCategories ?? [];
    patch["airbnb_amenities"] = (
      cats.length
        ? cats.flatMap((c) => c.items.map((i) => ({ name: i.name.slice(0, 120), category: c.category.slice(0, 80), available: i.available })))
        : [
            ...args.pub.amenities.map((name) => ({ name: name.slice(0, 120), category: null, available: true })),
            ...args.pub.unavailable.map((name) => ({ name: name.slice(0, 120), category: null, available: false })),
          ]
    ).slice(0, 300);
    // Espaço, capacidade e cômodos (27/10/2026): o anúncio é soberano; ausente não zera o salvo.
    const pb = args.pub;
    if (pb.bedrooms != null) patch["airbnb_bedroom_count"] = Math.min(200, Math.round(pb.bedrooms));
    if (pb.beds != null) patch["airbnb_bed_count"] = Math.min(200, Math.round(pb.beds));
    if (pb.bathrooms != null) patch["airbnb_bathroom_count"] = Math.min(200, pb.bathrooms);
    if (pb.guests != null && !patch["airbnb_guest_count"]) patch["airbnb_guest_count"] = Math.min(200, pb.guests);
    if (pb.roomsBeds?.length) patch["airbnb_rooms_beds"] = pb.roomsBeds.slice(0, 30);
    if (pb.houseRules) patch["airbnb_house_rules"] = pb.houseRules.slice(0, 10_000);
    if (pb.safety) patch["airbnb_safety_info"] = pb.safety.slice(0, 5_000);
    // Nota média geral: o anúncio é soberano; anúncio sem nota visível não apaga a já salva.
    if (pb.rating != null) patch["airbnb_rating"] = Math.round(pb.rating * 100) / 100;
    if (pb.spaceType) patch["short_description"] = pb.spaceType.slice(0, 200);
    patch["airbnb_listing_last_synced_at"] = new Date().toISOString();
  }
  {
    // Campos nativos: aqui se monta o que o ANÚNCIO informa (localização, instruções, capacidade, cômodos, galeria
    // completa: uma foto diferente troca a galeria inteira). O que de fato entra no imóvel é decidido adiante pela
    // regra da informação mais recente (28/12/2026). Sem fotos da API, a capa pública só preenche o vazio.
    const { data: curRow } = await supabaseAdmin
      .from("properties")
      .select("lat, lng, address, city, state, country, checkin_instructions, checkout_instructions, address_note, maps_url, apartment_floor, apartment_number, in_condominium, parking_spots, hero_image_url, gallery_images, airbnb_guest_count, airbnb_bedroom_count, airbnb_bed_count, airbnb_bathroom_count, airbnb_rooms_beds, wifi_ssid, wifi_password, checkin_time, checkin_time_max, checkout_time")
      .eq("id", args.propertyId)
      .maybeSingle();
    const cur = (curRow ?? {}) as HostCurrent;
    if (args.host) {
      const fromHost = hostPropertyPatch(args.host, cur);
      // Campo que a API do anfitrião informa e já está igual no Dossiê: a versão da página pública (cômodos contados de
      // outro jeito, por exemplo) não toma o lugar dela.
      for (const c of Object.keys(hostPropertyPatch(args.host, {}))) if (!(c in fromHost)) delete patch[c];
      Object.assign(patch, fromHost);
      // Descrição COMPLETA (todas as seções) e regras escritas pelo anfitrião somadas às estruturadas.
      const full = fullDescriptionText(args.host);
      if (full) patch["airbnb_description_full"] = full.slice(0, 20_000);
      if (args.host.houseRules) {
        const base = String(patch["airbnb_house_rules"] ?? args.pub?.houseRules ?? houseRulesText(structuredListing(args.settings, false).house_rules) ?? "").trim();
        patch["airbnb_house_rules"] = (base.includes(args.host.houseRules) ? base : [base, `Orientações do anfitrião:\n${args.host.houseRules}`].filter(Boolean).join("\n\n")).slice(0, 10_000);
      }
      const url = `https://www.airbnb.com.br/rooms/${args.listingId}`;
      if (/^\d{5,}$/.test(args.listingId)) patch["airbnb_listing_url"] = url;
      patch["airbnb_listing_last_synced_at"] = new Date().toISOString();
    }
    if (!args.host) {
      // Sem API: unidade/vaga a partir do endereço salvo ("Apto 101", "Studio n° 4").
      const u = extractUnitFromAddress(cur.address);
      if (u.unit && !cur.apartment_number) patch["apartment_number"] = u.unit;
      if (u.unit && cur.in_condominium !== true) patch["in_condominium"] = true;
      if (u.parking && !(cur.parking_spots ?? []).length) patch["parking_spots"] = [u.parking];
    }
    if (!args.host?.photos.length) {
      const { fetchListingCover } = await import("@/lib/airbnb-cover.server");
      const cover = args.pub?.cover ?? (await fetchListingCover(args.listingId).catch(() => null));
      const fromAirbnb = (u?: string | null) => !u || /muscache\.com\//.test(u);
      if (cover && fromAirbnb(cur.hero_image_url)) patch["hero_image_url"] = cover;
      if (cover && !(cur.gallery_images ?? []).filter(Boolean).length) patch["gallery_images"] = [cover];
    }
    // Anúncio público (galeria completa, coordenadas, tarefas de saída, Wi-Fi escrito no texto): só no Dossiê
    // do imóvel (`properties`), nunca no Guia Digital; só preenche o vazio e a API do anfitrião prevalece.
    Object.assign(patch, publicPropertyPatch(args.pub, cur, patch, Boolean(args.host?.photos.length)));
  }
  {
    // M7.1-CREDS-02: o anúncio nunca grava máscara como credencial (ex.: Wi-Fi lido do texto); o valor anterior fica.
    const { withoutInvalidCredentials } = await import("@/lib/credential-write-guard");
    const clean = withoutInvalidCredentials(patch);
    for (const k of Object.keys(patch)) if (!(k in clean)) delete patch[k];
  }
  // VALE A INFORMAÇÃO MAIS RECENTE (titular, 28/12/2026): o que foi editado no Dossiê depois da última leitura do
  // anúncio não é sobrescrito; só entra o que mudou no anúncio depois. Regra em `listing-latest-wins.ts`.
  const manual = houseManualText(args.host)?.slice(0, 20_000);
  const { openDossierMerge } = await import("@/lib/listing-latest-wins.server");
  const { withoutInvalidCredentials: validView } = await import("@/lib/credential-write-guard");
  type Merge = Awaited<ReturnType<typeof openDossierMerge>>;
  let merge: Merge | null = null;
  let first: Merge | null = null;
  let applied = false;
  let row: Record<string, unknown> | null = null;
  let manualCurrent: { value: string | null; updated_at?: string } | null = null;
  // A equipe pode gravar entre a leitura e a gravação desta sincronização: só grava se o imóvel continua como foi lido;
  // se mudou, compara de novo com o que a equipe deixou.
  for (let attempt = 0; attempt < 4 && !applied; attempt++) {
    if (manual) {
      const { data: cur, error } = await supabaseAdmin
        .from("property_playbook_entries")
        .select("value, updated_at")
        .eq("property_id", args.propertyId)
        .eq("field_key", HOUSE_MANUAL_ENTRY.fieldKey)
        .maybeSingle();
      if (error) throw new Error("Não foi possível ler o Manual da casa para comparar com o anúncio.");
      manualCurrent = (cur as { value: string | null; updated_at?: string } | null) ?? null;
    }
    const next: Merge = await openDossierMerge({
      propertyId: args.propertyId,
      listingId: args.listingId,
      patch,
      hostView: args.host ? validView(hostPropertyPatch(args.host, {})) : {},
      manual: manual ? { listing: manual, dossier: manualCurrent?.value ?? null } : null,
      source: args.host ? "full" : "channel",
      ...(args.host?.rooms.length && args.pub?.roomsBeds?.length ? { alternatives: { airbnb_rooms_beds: args.pub.roomsBeds.slice(0, 30) } } : {}),
      ...(args.sovereign ? { sovereign: args.sovereign } : {}),
      ...(args.accept?.length ? { accept: args.accept } : {}),
      ...(args.newProperty ? { newProperty: true } : {}),
      ...(first ? { firstSeen: first.current } : {}),
    });
    merge = next;
    first ??= next;
    const columns = Object.keys(next.patch);
    if (!columns.length) {
      applied = true;
      break;
    }
    let write = supabaseAdmin.from("properties").update(next.patch as never).eq("id", args.propertyId);
    if (next.readAt) write = write.eq("updated_at", next.readAt);
    const { data: saved, error } = await write.select(["id", ...columns].join(", "));
    if (error) throw new Error(error.message);
    row = ((saved ?? []) as unknown as Array<Record<string, unknown>>)[0] ?? null;
    applied = row !== null || !next.readAt;
  }
  let stateSaved = false;
  if (merge && applied) {
    // Manual da casa do anúncio no campo "Manual da casa" do Dossiê (a etiqueta escolhida pelo usuário é preservada).
    // Sem manual no anúncio, nada é apagado. Mesma condição: só grava se continua como foi lido.
    let manualWritten = true;
    if (manual && merge.writeManual) {
      if (!manualCurrent) {
        const { error } = await supabaseAdmin.from("property_playbook_entries").insert({
          property_id: args.propertyId,
          field_key: HOUSE_MANUAL_ENTRY.fieldKey,
          custom_label: HOUSE_MANUAL_ENTRY.label,
          custom_audience: HOUSE_MANUAL_ENTRY.audience,
          section_num: HOUSE_MANUAL_ENTRY.section,
          value: manual,
        } as never);
        manualWritten = !error;
        if (error) console.warn("[latest-wins] Manual da casa não gravado; a próxima leitura compara de novo", args.propertyId, error.message);
      } else {
        let write = supabaseAdmin
          .from("property_playbook_entries")
          .update({ value: manual } as never)
          .eq("property_id", args.propertyId)
          .eq("field_key", HOUSE_MANUAL_ENTRY.fieldKey);
        if (manualCurrent.updated_at) write = write.eq("updated_at", manualCurrent.updated_at);
        const { data: saved, error } = await write.select("id");
        manualWritten = !error && Boolean(saved?.length);
        if (!manualWritten) console.warn("[latest-wins] Manual da casa não gravado; a próxima leitura compara de novo", args.propertyId, error?.message ?? "editado durante a leitura");
      }
    }
    stateSaved = (await merge.commit({ row, manualWritten })).saved;
    // O que a conexão aceita (horários, política, reserva instantânea) e ficou com o Dossiê segue para o Airbnb.
    if (!args.sovereign) await merge.pushWritable();
  } else {
    console.error("[latest-wins] imóvel editado durante todas as tentativas; o Dossiê ficou como está e a próxima leitura compara de novo", args.propertyId);
  }
  if (cleanTitle) {
    const tw = supabaseAdmin.from("channex_twin_links" as never) as any;
    await tw.update({ primary_title: cleanTitle }).eq("primary_listing_id", args.listingId);
    await untypedTable(supabaseAdmin, "channex_twin_links").update({ twin_title: cleanTitle }).eq("twin_listing_id", args.listingId);
  }
  // Pipeline ativo do imóvel (03/12/2026): coordenadas, bairro e CEP na ingestão, sem esperar o Dossiê ser aberto.
  // Idempotente (`f:_geo`) e à prova de falha: o Google fora do ar nunca derruba a sincronização do anúncio.
  try {
    const { runPropertyDataPipeline } = await import("@/lib/property-sync-pipeline.server");
    await runPropertyDataPipeline(args.propertyId, { source: "ingestao" });
  } catch (err) {
    console.warn("[enrichPropertyGeo] falha na ingestão:", err);
  }
  return { title: cleanTitle, applied, stateSaved };
}

/**
 * Sincroniza UM anúncio de qualquer canal da conta (somente leitura na Channex:
 * nunca envia ARI/preço). Grava/atualiza `property_listing_raw_data` e reindexa o imóvel.
 */
export async function syncAccountListing(args: {
  listingId: string;
  channelId: string;
  propertyId: string;
  ownerId: string;
  /** Imóvel recém-criado a partir deste anúncio (ver `applyListingToProperty`). */
  newProperty?: boolean;
}): Promise<{ facts: number; title: string }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  type Ch = {
    data: {
      attributes: {
        properties: string[];
        rate_plans: Array<{ rate_plan_id: string; settings: Record<string, any> }>;
      };
    };
  };
  const [channel, listings] = await Promise.all([
    getChannelCached(args.channelId) as Promise<Ch>,
    channexGet<{ data: { listing_id_dictionary: { values: Array<Record<string, unknown>> } } }>(
      `/channels/${args.channelId}/action/listings`,
    ),
  ]);
  const meta =
    (listings.data?.listing_id_dictionary?.values ?? []).find(
      (m) => String(m.id) === args.listingId,
    ) ?? {};
  const { data: prev } = await supabaseAdmin
    .from("property_listing_raw_data" as never)
    .select(
      "raw_settings, channex_rate_plan_id, channex_room_type_id, channex_property_id, normalized, airbnb_listing_id",
    )
    .eq("property_id", args.propertyId)
    .maybeSingle();
  const prevRow = prev as {
    raw_settings?: Record<string, any>;
    channex_rate_plan_id?: string;
    channex_room_type_id?: string;
    channex_property_id?: string;
    normalized?: Record<string, unknown>;
    airbnb_listing_id?: string | null;
  } | null;
  const live = channel.data.attributes.rate_plans.find(
    (r) => String(r.settings?.listing_id) === args.listingId,
  );
  const rp = live ?? {
    rate_plan_id: prevRow?.channex_rate_plan_id ?? "",
    settings: prevRow?.raw_settings ?? {},
  };
  const ratePlan = live
    ? await channexGet<{
        data: {
          relationships?: {
            room_type?: { data?: { id: string } };
            property?: { data?: { id: string } };
          };
        };
      }>(`/rate_plans/${rp.rate_plan_id}`).catch(() => null)
    : null;
  const [pub, tasks, fresh] = await Promise.all([
    fetchPublicListing(args.listingId).catch(() => null),
    // Tarefas de check-out oficiais já na importação (16/12/2026): antes só chegavam na rodada de 4x/dia.
    fetchChannexCheckoutTasks(args.channelId, args.listingId).catch(() => null),
    // API oficial do anfitrião já no ato da vinculação/importação (19/11/2026).
    // Fase 46: ação `listing_details` da Channex primeiro (o imóvel já nasce com Wi-Fi, check-in e fotos); API direta só de reserva.
    fetchLiveListing(args.channelId, args.listingId).catch((e) => (console.warn("[syncAccountListing] dados do anfitrião", e), { host: null, live: null })),
  ]);
  const host = fresh.host ?? ((prevRow?.normalized as { host_listing?: HostListing } | undefined)?.host_listing ?? null);
  // IMPORTAÇÃO JÁ COM O AIRBNB AO VIVO (16/12/2026): a mesma leitura traz taxas, disponibilidade e regras como estão
  // no anúncio agora. O imóvel nasce com elas (Dossiê, fatos e colunas), sem esperar a rodada de 4x/dia.
  const rawSettings = withLiveListing(rp.settings, fresh.live, prevRow?.raw_settings);
  // Leitura nova das tarefas vale; sem ela, `withLiveListing` já manteve as guardadas (reimportar nunca apaga).
  if (tasks) {
    rawSettings["checkout_tasks"] = tasks.raw;
    const { saveRawRecords } = await import("@/lib/channex-raw.server");
    await saveRawRecords([{ entity_type: "channel_checkout_tasks", channex_id: args.listingId, parent_id: args.channelId, payload: tasks.payload, source: "import" }]).catch(
      (e) => console.warn("[syncAccountListing] tarefas de check-out, bruto", e instanceof Error ? e.message : e),
    );
  }
  const effective = effectiveListingSettings(rawSettings);
  const facts = buildListingFacts(meta, rawSettings, pub, host);
  const { error } = await supabaseAdmin.from("property_listing_raw_data" as never).upsert(
    {
      property_id: args.propertyId,
      owner_id: args.ownerId,
      channex_channel_id: args.channelId,
      channex_property_id:
        ratePlan?.data?.relationships?.property?.data?.id ??
        prevRow?.channex_property_id ??
        channel.data.attributes.properties[0] ??
        null,
      channex_room_type_id:
        ratePlan?.data?.relationships?.room_type?.data?.id ?? prevRow?.channex_room_type_id ?? null,
      channex_rate_plan_id: rp.rate_plan_id || null,
      airbnb_listing_id: args.listingId,
      listing_meta: meta,
      raw_settings: rawSettings,
      normalized: { ...(prevRow?.normalized ?? {}), facts, public_listing: pub, ...(host ? { host_listing: host } : {}), ...structuredListing(effective, Boolean((prevRow?.normalized as any)?.cohosts?.length)) },
      sync_paused_at: null,
      paused_reason: null,
      not_found_at: null,
      // Anúncio recém-conectado já nasce com a IA habilitada; numa ressincronização a escolha do painel é mantida.
      ...(prevRow?.airbnb_listing_id ? {} : { airbnb_ai_enabled: true }),
      synced_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    } as never,
    { onConflict: "property_id" },
  );
  if (error) throw new Error(error.message);
  const { title } = await applyListingToProperty({
    propertyId: args.propertyId,
    listingId: args.listingId,
    meta,
    settings: effective,
    pub,
    host,
    ...(args.newProperty ? { newProperty: true } : {}),
  });
  // Conta/anúncio novo: já puxa o calendário da plataforma (somente importação).
  try {
    const { importCalendarWindow } = await import("@/lib/calendar-import.server");
    await importCalendarWindow(args.propertyId);
  } catch (e) {
    console.error("[syncAccountListing] importação inicial do calendário", e);
  }
  return { facts: facts.length, title };
}

/**
 * Scrap público COMPLETO do anúncio (descrição, comodidades, capa única), sem Channex nem IA — custo zero.
 * Roda ao fim do onboarding/ativação, quando o imóvel já está sincronizado por completo.
 */
export async function scrapePublicListingForProperty(propertyId: string, opts: { onlyIfChanged?: boolean } = {}): Promise<{ ok: boolean; changed?: boolean }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("property_listing_raw_data" as never)
    .select("airbnb_listing_id, listing_meta, raw_settings, normalized")
    .eq("property_id", propertyId)
    .maybeSingle();
  const row = data as { airbnb_listing_id?: string; listing_meta?: Record<string, unknown>; raw_settings?: Record<string, any>; normalized?: Record<string, any> } | null;
  if (!row?.airbnb_listing_id) return { ok: false };
  const lid = String(row.airbnb_listing_id);
  const pub = await fetchPublicListing(lid).catch(() => null);
  // Falha externa nunca reaplica conteúdo antigo nem vira uma mudança bem-sucedida.
  if (!pub) return { ok: false, changed: false };
  const meta = row.listing_meta ?? {};
  const settings = row.raw_settings ?? {};
  const changed = JSON.stringify(row.normalized?.public_listing ?? null) !== JSON.stringify(pub);
  if (opts.onlyIfChanged && !changed) {
    // Carimba a checagem (sem mudança) para o gatilho por evento saber que está fresco.
    await supabaseAdmin
      .from("property_listing_raw_data" as never)
      .update({ normalized: { ...(row.normalized ?? {}), public_checked_at: new Date().toISOString() } } as never)
      .eq("property_id", propertyId);
    return { ok: true, changed: false };
  }
  if (row.normalized) row.normalized = { ...row.normalized, public_checked_at: new Date().toISOString() };
  else row.normalized = { public_checked_at: new Date().toISOString() };
  if (pub) {
    const facts = buildListingFacts(meta, settings, pub, row.normalized?.host_listing ?? null);
    await supabaseAdmin
      .from("property_listing_raw_data" as never)
      .update({ normalized: { ...(row.normalized ?? {}), facts, public_listing: pub }, updated_at: new Date().toISOString() } as never)
      .eq("property_id", propertyId);
  }
  await applyListingToProperty({ propertyId, listingId: lid, meta: meta as Record<string, unknown>, settings: effectiveListingSettings(settings), pub, host: row.normalized?.host_listing ?? null });
  return { ok: Boolean(pub), changed };
}

/**
 * Reaplica no imóvel a ÚLTIMA leitura guardada do anúncio, sem ir à rede, aceitando o valor do Airbnb nos campos
 * informados ("usar o do Airbnb" numa diferença em aberto, 28/12/2026). Os demais campos seguem a regra da informação
 * mais recente.
 */
export async function reapplyStoredListing(propertyId: string, accept: readonly string[]): Promise<boolean> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("property_listing_raw_data" as never)
    .select("airbnb_listing_id, listing_meta, raw_settings, normalized")
    .eq("property_id", propertyId)
    .maybeSingle();
  if (error) throw new Error("Não foi possível consultar o anúncio.");
  const row = data as { airbnb_listing_id?: string; listing_meta?: Record<string, unknown>; raw_settings?: Record<string, any>; normalized?: Record<string, any> } | null;
  if (!row?.airbnb_listing_id) return false;
  await applyListingToProperty({
    propertyId,
    listingId: String(row.airbnb_listing_id),
    meta: row.listing_meta ?? {},
    settings: effectiveListingSettings(row.raw_settings ?? {}),
    pub: (row.normalized?.["public_listing"] as PublicListing | null) ?? null,
    host: (row.normalized?.["host_listing"] as HostListing | null) ?? null,
    accept,
  });
  return true;
}

/**
 * Nota do Airbnb de cada anúncio GÊMEO (26/12/2026, regra do titular: a nota é do anúncio). Lê a página pública do
 * próprio gêmeo e grava só no par; nunca toca a nota do principal nem o Dossiê. Sem nota ou com falha, mantém a salva.
 */
export async function refreshTwinRatings(): Promise<{ checked: number; updated: number; failed: number }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.from("channex_twin_links").select("twin_listing_id, airbnb_rating").eq("status", "active");
  if (error) throw new Error(error.message);
  const rows = data ?? [];
  const { settleInChunks } = await import("@/lib/chunked-concurrency");
  const results = await settleInChunks(rows, 3, async (t) => {
    const pub = await fetchPublicListing(t.twin_listing_id);
    if (!pub) throw new Error("leitura da página pública falhou");
    const rating = pub.rating == null ? null : Math.round(pub.rating * 100) / 100;
    if (rating === null || rating === Number(t.airbnb_rating ?? NaN)) return false;
    const { error: e } = await supabaseAdmin.from("channex_twin_links").update({ airbnb_rating: rating }).eq("twin_listing_id", t.twin_listing_id);
    if (e) throw new Error(e.message);
    return true;
  });
  const failed = results.filter((r) => r.status === "rejected").length;
  if (failed) console.warn("[twins] nota do anúncio gêmeo", { failed, of: rows.length });
  return { checked: rows.length, updated: results.filter((r) => r.status === "fulfilled" && r.value).length, failed };
}

/**
 * Backfill/releitura pela API oficial do anfitrião (19/11/2026): para cada anúncio conectado
 * (`airbnb_listing_id` + `channex_channel_id`, sincronização ativa), lê endereço, coordenadas,
 * cômodos, fotos e tarefas de saída, grava em `normalized.host_listing` + fatos do dossiê e
 * aplica nos campos nativos de `properties`. Somente GET no Airbnb; nada é enviado.
 *
 * MARCA DE LEITURA (M8, 26/12/2026): `synced_at` é renovado aqui mesmo quando nada mudou; antes só mudava com alteração
 * no anúncio, e após 72 h taxas e regras corretas eram tratadas como vencidas. Só renova com prova da rodada:
 * `listing_details` respondeu com os TRÊS blocos e o anúncio está em `channelListingsRead` (canal lido sem falha por
 * `syncChannexEntities`). Leitura reserva, parcial, com falha, anúncio pausado ou chamada sem essa lista não renova.
 */
export async function backfillHostListings(opts: { propertyIds?: string[]; concurrency?: number; channelListingsRead?: readonly string[] } = {}): Promise<{ checked: number; updated: number; failed: number }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let q: any = supabaseAdmin
    .from("property_listing_raw_data" as never)
    .select("property_id, airbnb_listing_id, channex_channel_id, listing_meta, raw_settings, normalized")
    .not("airbnb_listing_id", "is", null)
    .not("channex_channel_id", "is", null)
    .is("sync_paused_at", null);
  if (opts.propertyIds?.length) q = q.in("property_id", opts.propertyIds);
  const { data } = await q;
  type Row = { property_id: string; airbnb_listing_id: string; channex_channel_id: string; listing_meta?: Record<string, unknown>; raw_settings?: Record<string, any>; normalized?: Record<string, any> };
  const rows = (data ?? []) as Row[];
  // Fase 46: fonte primária = ação `listing_details` da Channex, em lotes de 3 (mesmo controle do cron, Fase 44)
  // para proteger o limite de chamadas; cada anúncio é isolado e falha só conta.
  const { settleInChunks } = await import("@/lib/chunked-concurrency");
  const channelRead = new Set(opts.channelListingsRead ?? []);
  const results = await settleInChunks(rows, opts.concurrency ?? 3, async (r) => {
    const readAt = new Date().toISOString();
    // AIRBNB → SISTEMA (15/12/2026): a mesma leitura traz preços/taxas, disponibilidade e regras como estão no Airbnb
    // agora. Ficam em `raw_settings.live_listing`; mudou ⇒ os fatos do anúncio são refeitos a partir dela.
    const details = await fetchChannexListingDetails(r.channex_channel_id, String(r.airbnb_listing_id)).catch(() => null);
    const { hostListingFromChannexDetails } = await import("@/lib/airbnb-host-api");
    const host = (details ? hostListingFromChannexDetails(String(r.airbnb_listing_id), { data: { listing: details } }) : null)
      ?? (await fetchHostListingPreferChannex(r.channex_channel_id, String(r.airbnb_listing_id)));
    if (!host) return false;
    const norm = r.normalized ?? {};
    const live = liveListingBlocks(details);
    const liveChanged = !!live && JSON.stringify(live) !== JSON.stringify(r.raw_settings?.["live_listing"] ?? null);
    if (liveChanged) r.raw_settings = { ...(r.raw_settings ?? {}), live_listing: live };
    const facts = liveChanged
      ? buildListingFacts(r.listing_meta ?? {}, r.raw_settings, (norm.public_listing as PublicListing | null) ?? null, host)
      : mergeHostFacts((norm.facts ?? []) as Fact[], host);
    // `live` só existe quando `listing_details` respondeu: a leitura reserva (API direta) nunca chega aqui como completa.
    const confirmed = isCompleteLiveListing(live) && channelRead.has(String(r.airbnb_listing_id));
    // Pausado durante a leitura: a condição na própria gravação o deixa de fora, e nenhuma linha volta.
    const { data: saved, error } = await supabaseAdmin
      .from("property_listing_raw_data" as never)
      .update({
        ...(liveChanged ? { raw_settings: r.raw_settings } : {}),
        ...(confirmed ? { synced_at: readAt } : {}),
        normalized: { ...norm, facts, host_listing: host },
        updated_at: new Date().toISOString(),
      } as never)
      .eq("property_id", r.property_id)
      .is("sync_paused_at", null)
      .select("property_id");
    if (error) throw new Error(error.message);
    if (!saved?.length) return false;
    await applyListingToProperty({
      propertyId: r.property_id,
      listingId: String(r.airbnb_listing_id),
      meta: r.listing_meta ?? {},
      settings: effectiveListingSettings(r.raw_settings ?? {}),
      pub: (norm.public_listing as PublicListing | null) ?? null,
      host,
    });
    return true;
  });
  let updated = 0, failed = 0;
  results.forEach((res, i) => {
    if (res.status === "fulfilled" && res.value) updated++;
    else {
      failed++;
      if (res.status === "rejected") console.error("[backfillHostListings]", rows[i]?.property_id, res.reason instanceof Error ? res.reason.message : res.reason);
    }
  });
  return { checked: rows.length, updated, failed };
}

/** Releitura por evento: só relê o anúncio público se a última checagem passou de `LISTING_STALE_MS`. Custo zero. */
const LISTING_STALE_MS = 30 * 60_000;
export function isListingStale(checkedAt: string | null | undefined, now = Date.now()): boolean {
  const t = checkedAt ? Date.parse(checkedAt) : NaN;
  return !Number.isFinite(t) || now - t >= LISTING_STALE_MS;
}

export async function refreshListingsIfStale(channexPropertyId: string): Promise<number> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("property_listing_raw_data" as never)
    .select("property_id, normalized")
    .eq("channex_property_id", channexPropertyId)
    .not("airbnb_listing_id", "is", null)
    .is("sync_paused_at", null);
  let n = 0;
  for (const r of (data ?? []) as Array<{ property_id: string; normalized?: { public_checked_at?: string } | null }>) {
    if (!isListingStale(r.normalized?.public_checked_at)) continue;
    await scrapePublicListingForProperty(r.property_id, { onlyIfChanged: true }).catch((e) => console.error("[listing-stale]", e));
    n++;
  }
  return n;
}
