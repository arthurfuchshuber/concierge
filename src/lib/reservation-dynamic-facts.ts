/**
 * AUTO-DESCOBERTA DE CAMPOS DA RESERVA (PURO, 01/12/2026, diretiva do titular: "ABSOLUTAMENTE 100% dos dados
 * precisam ser mapeados e aproveitados; cada campo novo da Channex ou do Airbnb entra sozinho no Dossiê").
 *
 * Espelha `discoverDynamicHostFacts` (anúncio) para a RESERVA. Fontes:
 *  - `channex`: a revisão da reserva (webhook/histórico; `raw_payload`, plana ou `{ attributes }`);
 *  - `airbnb`: a reserva completa do Airbnb lida pelo proxy da Channex (`reservations/<código HM>`).
 *
 * Toda chave é varrida (objetos aninhados até `MAX_DEPTH`, listas de primitivos e de objetos). Cada caminho cai
 * em UM destino, nesta ordem (nada some sem destino):
 *  1. `fixed`      — já tem fluxo próprio (datas, ocupação/pets, canal, idioma, identificador, telefone…);
 *  2. `credential` — termo de senha/código na chave (code, pin, password, passcode, secret, senha, token, door…):
 *                    NUNCA vira fato para a IA; vai para `restricted.credential` (visão interna da equipe);
 *  3. `financial`  — repasse, taxa, comissão, preço, imposto, promoção…: vai para `restricted.financial`
 *                    (módulo financeiro), bloqueio permanente para a IA;
 *  4. `contact`    — telefone, e-mail, endereço, sobrenome, documento: só no bruto e em `guest_contacts`;
 *  5. `technical`  — ids, carimbos de sistema, versões, flags de confirmação da Channex: ruído para o Dossiê;
 *  6. `masked`     — valor mascarado (`***`) ou vazio: não há o que mostrar;
 *  7. `fact`       — TODO o resto vira o fato `extra_<caminho>` do Dossiê da estadia.
 *
 * Chave fora de `KNOWN_RESERVATION_KEYS` (catálogo do que cada fonte mandava em 01/12/2026) volta em `newKeys`,
 * para quem grava registrar a novidade. O fato é gerado mesmo assim: campo novo entra sem mudar código.
 * Só nomes de chave são classificados aqui; nenhum valor é registrado em log.
 */

export type ReservationFactSource = "channex" | "airbnb";

export interface ReservationDynamicFact {
  key: string;
  title: string;
  value: string;
  source: ReservationFactSource;
  /** Autocura (02/12/2026): o dado veio mascarado/ausente e foi recomposto por outra fonte. */
  healed?: true;
  healed_from?: string;
}

export interface ReservationOccupancy {
  adults: number | null;
  children: number | null;
  infants: number | null;
  pets: number | null;
}

export interface ReservationDiscovery {
  facts: ReservationDynamicFact[];
  restricted: { credential: Record<string, unknown>; financial: Record<string, unknown> };
  /** Caminhos que nunca foram vistos nesta fonte (catálogo de 01/12/2026). */
  newKeys: string[];
  /** Destino de cada caminho visto (auditoria e testes). */
  routes: Record<string, RouteKind>;
  occupancy: ReservationOccupancy | null;
}

export type RouteKind = "fixed" | "credential" | "financial" | "contact" | "technical" | "masked" | "fact";

const MAX_DEPTH = 3;
const MAX_VALUE_CHARS = 500;
const MAX_LIST_ITEMS = 20;
const MAX_FACTS = 300;

const seg = (re: string) => new RegExp(`(^|_)(${re})(_|$)`);
/** Termos de credencial. Vale para QUALQUER segmento do caminho. */
const CREDENTIAL = seg("code|codes|pin|pins|password|passwords|passcode|passcodes|passwd|secret|secrets|senha|senhas|token|tokens|door|lock|keycode|otp");
const FINANCIAL = seg(
  "payout|payouts|fee|fees|commission|commissions|tax|taxes|vat|price|prices|pricing|amount|amounts|paid|payment|payments|cost|costs|currency|promotion|promotions|discount|discounts|refund|refunds|penalty|penalties|deposit|deposits|guarantee|revenue|earning|earnings|charge|charges|invoice|invoices|rates|money|cash|balance",
);
const CONTACT = seg("phone|phones|phone_numbers|email|emails|mail|address|addresses|zip|postal|postcode|street|surname|last_name|lastname|document|documents|passport|cpf|birth|birthday|ssn");
const TECH_LAST = /^(id|ids|uuid|hash|_bookingid|_revisionid|system_id|revision_id|booking_id|unique_id|live_feed_event_id|converter_version|acknowledge_status|has_unacked_revisions|is_crs_revision|is_imported|created_at|updated_at|inserted_at|raw_message|amount_type)$/;
const TECH_ID = /(_id|_ids|_uuid|_hash)$/;

/** Caminhos com fluxo próprio, por fonte (já chegam à IA ou ao cadastro por outro caminho). */
export const RESERVATION_FIXED_KEYS: Record<ReservationFactSource, ReadonlySet<string>> = {
  channex: new Set([
    "arrival_date",
    "departure_date",
    "status",
    "ota_name",
    "ota_reservation_code",
    "occupancy",
    "occupancy.adults",
    "occupancy.children",
    "occupancy.infants",
    "occupancy.ages",
    "customer.name",
    "customer.language",
    "meta.thread_id",
    "meta.listing_id",
    "rooms",
  ]),
  airbnb: new Set([
    "start_date",
    "end_date",
    "nights",
    "booked_at",
    "confirmation_code",
    "guest_id",
    "guest_first_name",
    "guest_phone_numbers",
    "has_temporary_phone_numbers",
    "thread_id",
    "listing_id",
    "guest_details",
    "guest_details.number_of_adults",
    "guest_details.number_of_children",
    "guest_details.number_of_infants",
    "guest_details.number_of_pets",
  ]),
};

/** Catálogo do que cada fonte mandava em 01/12/2026 (conferido em produção). Fora daqui = novidade. */
export const KNOWN_RESERVATION_KEYS: Record<ReservationFactSource, ReadonlySet<string>> = {
  channex: new Set(
    "rooms[].amount rooms[].booking_room_id rooms[].checkin_date rooms[].checkout_date rooms[].days rooms[].guests rooms[].is_cancelled rooms[].meta rooms[].occupancy rooms[].ota_commission rooms[].ota_unique_id rooms[].rate_plan_id rooms[].room_type_id rooms[].services rooms[].taxes _bookingId _revisionId acknowledge_status agent amount arrival_date arrival_hour booking_id channel_id currency customer customer.address customer.city customer.country customer.language customer.mail customer.meta customer.name customer.phone customer.surname customer.zip departure_date deposits guarantee has_unacked_revisions id inserted_at is_crs_revision meta meta.amount_type meta.cohost_payout meta.converter_version meta.is_imported meta.listing_id meta.thread_id notes occupancy occupancy.adults occupancy.ages occupancy.children occupancy.infants ota_commission ota_name ota_reservation_code payment_collect payment_type property_id raw_message revision_id rooms secondary_ota services status system_id unique_id".split(
      " ",
    ),
  ),
  airbnb: new Set(
    "airbnb_collected_tax_amount airbnb_collected_tax_details base_price booked_at cancellation_by_host cancellation_by_host.applicable_reasons cancellation_by_host.penalty_amount_listing_accurate cancellation_host_fee cancellation_payout cancellation_policy_category cancellation_policy_id check_in_datetime check_in_ends_at_datetime check_out_datetime cohost_payout confirmation_code created_at end_date exclusive_for_airbnb_booking_snapshot exclusive_for_airbnb_booking_snapshot.activations exclusive_for_airbnb_booking_snapshot.is_exclusive_for_airbnb extra_guest_fee guest_contextual_user_id guest_details guest_details.number_of_adults guest_details.number_of_children guest_details.number_of_infants guest_details.number_of_pets guest_fee_base guest_fee_vat guest_first_name guest_id guest_joined_at guest_last_name guest_phone_numbers guest_preferred_locale guest_reputation guest_reputation.category_ratings guest_reputation.review_count guest_reputation.review_score has_active_disaster has_temporary_phone_numbers host_contextual_user_id host_currency host_fee_base host_fee_vat host_id instant_booked is_airbnborg_stay is_guest_verified listing_id nights offline_taxes paid_out_amount pass_through_tax_amount pass_through_tax_amount_paid_to_host pass_through_tax_details payout_amount payout_amount_before_taxes pricing_rule_details promotion_details special_offer_id standard_fees_details start_date status_type suggested_door_code thread_id time_zone updated_at".split(
      " ",
    ),
  ),
};

/** Títulos em português dos campos já conhecidos; o resto ganha título a partir da chave. */
const TITLES: Record<string, string> = {
  arrival_hour: "Horário de chegada informado",
  notes: "Observações da reserva",
  agent: "Agente da reserva",
  secondary_ota: "Canal secundário",
  services: "Serviços da reserva",
  "customer.country": "País do hóspede",
  "customer.city": "Cidade do hóspede",
  "customer.meta": "Dados adicionais do hóspede",
  check_in_datetime: "Entrada prevista pelo Airbnb",
  check_in_ends_at_datetime: "Fim da janela de entrada (Airbnb)",
  check_out_datetime: "Saída prevista pelo Airbnb",
  guest_preferred_locale: "Idioma preferido do hóspede (Airbnb)",
  guest_joined_at: "Hóspede no Airbnb desde",
  is_guest_verified: "Hóspede com identidade verificada (Airbnb)",
  "guest_reputation.review_count": "Avaliações recebidas pelo hóspede (Airbnb)",
  "guest_reputation.review_score": "Nota média do hóspede (Airbnb)",
  "guest_reputation.category_ratings": "Notas do hóspede por categoria (Airbnb)",
  instant_booked: "Reserva instantânea",
  is_airbnborg_stay: "Estadia Airbnb.org",
  has_active_disaster: "Região com desastre ativo (Airbnb)",
  status_type: "Situação da reserva no Airbnb",
  time_zone: "Fuso da reserva (Airbnb)",
  cancellation_policy_category: "Política de cancelamento (Airbnb)",
  "cancellation_by_host.applicable_reasons": "Motivos aceitos para cancelamento pelo anfitrião (Airbnb)",
  "exclusive_for_airbnb_booking_snapshot.is_exclusive_for_airbnb": "Anúncio exclusivo do Airbnb",
  "exclusive_for_airbnb_booking_snapshot.activations": "Ativações de exclusividade do Airbnb",
};

/**
 * VALOR com dado financeiro em texto livre (caso real de 01/12/2026: `notes` da Channex trazia "Listing Base Price:
 * 450.00 … Cohost Payout: … Cleaning Fee: …"). A trava pela CHAVE não pega isso; esta pega pelo conteúdo.
 */
const FINANCIAL_TEXT =
  /\b(payout|payouts|fee|fees|price|prices|commission|tax|taxes|vat|repasse|taxa|taxas|comiss[aã]o|pre[cç]o|di[aá]ria|valor|amount|paid|cost|r\$|us\$|usd|brl|eur)\b|\b(r\$|us\$)/i;
export function valueLooksFinancial(text: string): boolean {
  return FINANCIAL_TEXT.test(text);
}
/** "Rótulo: valor Rótulo: valor" ⇒ pares (rótulo em snake_case). Sem o padrão ⇒ null. */
export function labeledPairs(text: string): Array<{ label: string; value: string }> | null {
  const re = /([A-Za-zÀ-ú][A-Za-zÀ-ú ]{1,60}?):\s*(.*?)(?=\s+[A-ZÀ-Ú][A-Za-zÀ-ú ]{1,60}?:|$)/g;
  const out: Array<{ label: string; value: string }> = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const label = m[1]!.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
    if (label) out.push({ label, value: m[2]!.trim() });
  }
  return out.length >= 2 ? out : null;
}

const isMasked = (s: string) => /^[*•x\s.-]*$/i.test(s) && /[*•]/.test(s);

function primitiveText(v: unknown): string | null {
  if (typeof v === "boolean") return v ? "sim" : "não";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : null;
  if (typeof v === "string") {
    const s = v.replace(/\s+/g, " ").trim();
    if (!s || isMasked(s)) return null;
    return s.length > MAX_VALUE_CHARS ? `${s.slice(0, MAX_VALUE_CHARS - 1)}…` : s;
  }
  return null;
}

/** Valor útil de lista: primitivos unidos; objetos viram "chave: valor" (só primitivos, sem credenciais). */
function listText(arr: unknown[]): string | null {
  const parts: string[] = [];
  for (const x of arr.slice(0, MAX_LIST_ITEMS)) {
    if (x && typeof x === "object" && !Array.isArray(x)) {
      const inner = Object.entries(x as Record<string, unknown>)
        .filter(([k]) => !CREDENTIAL.test(k.toLowerCase()) && !FINANCIAL.test(k.toLowerCase()) && !CONTACT.test(k.toLowerCase()))
        .map(([k, v]) => {
          const t = primitiveText(v);
          return t === null ? null : `${k}: ${t}`;
        })
        .filter((s): s is string => !!s);
      if (inner.length) parts.push(inner.join(", "));
    } else {
      const t = primitiveText(x);
      if (t !== null) parts.push(t);
    }
  }
  if (!parts.length) return null;
  const s = parts.join("; ");
  return s.length > MAX_VALUE_CHARS ? `${s.slice(0, MAX_VALUE_CHARS - 1)}…` : s;
}

/** Destino de um caminho pelo NOME (sem olhar o valor). Exportado para os testes e para a auditoria. */
export function routeOfKey(source: ReservationFactSource, path: string): Exclude<RouteKind, "masked" | "fact"> | null {
  const lower = path.toLowerCase();
  const parts = lower.split(".");
  const last = parts[parts.length - 1]!;
  if (RESERVATION_FIXED_KEYS[source].has(path)) return "fixed";
  if (parts.some((p) => CREDENTIAL.test(p))) return "credential";
  if (parts.some((p) => FINANCIAL.test(p))) return "financial";
  if (parts.some((p) => CONTACT.test(p)) || (parts[0] === "customer" && parts.length > 1 && !["country", "city", "meta"].includes(parts[1]!)))
    return "contact";
  if (TECH_LAST.test(last) || TECH_ID.test(last)) return "technical";
  return null;
}

function titleOf(path: string, source: ReservationFactSource): string {
  if (TITLES[path]) return TITLES[path]!;
  const words = path.replace(/[._]+/g, " ").trim();
  return `${words.charAt(0).toUpperCase()}${words.slice(1)} (${source === "airbnb" ? "Airbnb" : "Channex"})`;
}

const intOrNull = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 50 ? v : null);

/** Varre um objeto de reserva e devolve fatos, dados restritos, novidades e ocupação (incluindo pets). */
export function discoverDynamicReservationFacts(
  source: ReservationFactSource,
  payload: Record<string, unknown> | null | undefined,
): ReservationDiscovery {
  const out: ReservationDiscovery = {
    facts: [],
    restricted: { credential: {}, financial: {} },
    newKeys: [],
    routes: {},
    occupancy: null,
  };
  if (!payload || typeof payload !== "object") return out;
  const known = KNOWN_RESERVATION_KEYS[source];

  const visit = (obj: Record<string, unknown>, prefix: string, depth: number) => {
    for (const [k, v] of Object.entries(obj)) {
      if (!/^[A-Za-z0-9_]{1,64}$/.test(k)) continue;
      const path = prefix ? `${prefix}.${k}` : k;
      // o catálogo cobre 1º e 2º nível; abaixo disso, o pai conhecido já cobre
      if (depth <= 2 && !known.has(path)) out.newKeys.push(path);
      const route = routeOfKey(source, path);
      if (route === "credential" || route === "financial") {
        out.routes[path] = route;
        out.restricted[route][path] = v;
        continue;
      }
      // Ingestão universal (02/12/2026): campo técnico também vira fato; só `raw_message` fica de fora, porque é a
      // reserva do Airbnb inteira em texto e já é lida como a fonte "airbnb" (`airbnbFromRevision`).
      if (route === "technical" && path !== "raw_message") {
        out.routes[path] = "fact";
        const text = Array.isArray(v) ? listText(v) : v && typeof v === "object" ? listText([v]) : primitiveText(v);
        if (text !== null && out.facts.length < MAX_FACTS)
          out.facts.push({ key: `extra_${path.replace(/\./g, "_").toLowerCase()}`, title: titleOf(path, source), value: text, source });
        else if (text === null) out.routes[path] = "masked";
        continue;
      }
      if (route === "fixed" || route === "contact" || route === "technical") {
        out.routes[path] = route;
        // objeto com fluxo próprio: os filhos seguem a regra de cada um (filho novo vira fato, nunca some)
        if (route === "fixed" && v && typeof v === "object" && !Array.isArray(v) && depth < MAX_DEPTH)
          visit(v as Record<string, unknown>, path, depth + 1);
        // quartos da Channex (diárias já mapeadas): campo novo dentro deles é apontado como novidade
        if (route === "fixed" && Array.isArray(v))
          for (const item of v)
            if (item && typeof item === "object" && !Array.isArray(item))
              for (const ck of Object.keys(item as Record<string, unknown>)) {
                const cp = `${path}[].${ck}`;
                if (!known.has(cp) && !out.newKeys.includes(cp)) out.newKeys.push(cp);
              }
        continue;
      }
      if (v && typeof v === "object" && !Array.isArray(v) && depth < MAX_DEPTH) {
        visit(v as Record<string, unknown>, path, depth + 1);
        continue;
      }
      // abaixo do limite de profundidade o objeto vira texto "chave: valor" (nada fica para trás)
      const text = Array.isArray(v) ? listText(v) : v && typeof v === "object" ? listText([v]) : primitiveText(v);
      if (text === null) {
        out.routes[path] = "masked";
        continue;
      }
      // texto livre "Rótulo: valor …": cada rótulo segue a regra de chave (financeiro/credencial ao restrito)
      const pairs = typeof v === "string" ? labeledPairs(text) : null;
      if (pairs) {
        for (const pr of pairs) {
          const sub = `${path}.${pr.label}`;
          const r2 = routeOfKey(source, sub);
          const val = primitiveText(pr.value);
          if (r2 === "credential" || r2 === "financial") {
            out.routes[sub] = r2;
            out.restricted[r2][sub] = pr.value;
          } else if (val === null || /^n\/?a$/i.test(val)) {
            out.routes[sub] = "masked";
          } else if (valueLooksFinancial(`${pr.label} ${val}`)) {
            out.routes[sub] = "financial";
            out.restricted.financial[sub] = pr.value;
          } else if (r2 === "contact" || r2 === "technical") {
            out.routes[sub] = r2;
          } else {
            out.routes[sub] = "fact";
            if (out.facts.length < MAX_FACTS)
              out.facts.push({ key: `extra_${sub.replace(/\./g, "_").toLowerCase()}`, title: titleOf(sub, source), value: val, source });
          }
        }
        out.routes[path] = "fact";
        continue;
      }
      // valor solto com termo financeiro ⇒ restrito (nunca a IA), mesmo com chave neutra
      if (valueLooksFinancial(text)) {
        out.routes[path] = "financial";
        out.restricted.financial[path] = v;
        continue;
      }
      out.routes[path] = "fact";
      if (out.facts.length < MAX_FACTS)
        out.facts.push({ key: `extra_${path.replace(/\./g, "_").toLowerCase()}`, title: titleOf(path, source), value: text, source });
    }
  };
  visit(payload, "", 1);

  if (source === "airbnb") {
    const gd = payload["guest_details"];
    if (gd && typeof gd === "object" && !Array.isArray(gd)) {
      const g = gd as Record<string, unknown>;
      out.occupancy = {
        adults: intOrNull(g["number_of_adults"]),
        children: intOrNull(g["number_of_children"]),
        infants: intOrNull(g["number_of_infants"]),
        pets: intOrNull(g["number_of_pets"]),
      };
    }
  }
  return out;
}

/** Fatos da reserva gravados para a IA: revisão da Channex + reserva do Airbnb (Airbnb vence chave repetida). */
export interface ReservationPlatformFacts {
  v: 1;
  /** Marca da autocura (02/12/2026): a gravação já passou pela cadeia de recomposição. */
  heal_v?: 1;
  at: string;
  facts: ReservationDynamicFact[];
  occupancy: ReservationOccupancy | null;
}

export function buildReservationPlatformData(
  revision: Record<string, unknown> | null,
  airbnb: Record<string, unknown> | null,
  nowIso: string,
  healed: Array<{ path: string; value: unknown; healed_from: string }> = [],
): {
  facts: ReservationPlatformFacts;
  restricted: ReservationDiscovery["restricted"];
  newKeys: Array<{ source: ReservationFactSource; key: string }>;
} {
  const rev = revision && typeof revision === "object"
    ? (revision["attributes"] && typeof revision["attributes"] === "object" ? (revision["attributes"] as Record<string, unknown>) : revision)
    : null;
  const a = discoverDynamicReservationFacts("channex", rev);
  const b = discoverDynamicReservationFacts("airbnb", airbnb);
  const byKey = new Map<string, ReservationDynamicFact>();
  for (const f of [...a.facts, ...b.facts]) byKey.set(f.key, f);
  // Autocura: o recomposto segue a MESMA classificação pela chave (credencial nunca vira fato; financeiro vai ao
  // restrito; contato fica no bruto); o que é fato entra marcado `healed` com a fonte anotada e nunca sobrescreve
  // um fato lido diretamente.
  const healedFinancial: Record<string, unknown> = {};
  for (const h of healed) {
    const r = routeOfKey("channex", h.path);
    if (r === "credential" || r === "contact") continue;
    const text = primitiveText(h.value);
    if (text === null) continue;
    if (r === "financial" || valueLooksFinancial(`${h.path} ${text}`)) {
      healedFinancial[`channex.${h.path}`] = { value: h.value, healed: true, healed_from: h.healed_from };
      continue;
    }
    const key = `extra_${h.path.replace(/[.\[\]]+/g, "_").replace(/_+$/, "").toLowerCase()}`;
    if (byKey.has(key)) continue;
    byKey.set(key, { key, title: titleOf(h.path, "channex"), value: text, source: "channex", healed: true, healed_from: h.healed_from });
  }
  return {
    facts: { v: 1, heal_v: 1, at: nowIso, facts: [...byKey.values()].slice(0, MAX_FACTS), occupancy: b.occupancy },
    restricted: {
      credential: { ...a.restricted.credential, ...prefixKeys("airbnb", b.restricted.credential) },
      financial: { ...prefixKeys("channex", a.restricted.financial), ...prefixKeys("airbnb", b.restricted.financial), ...healedFinancial },
    },
    newKeys: [
      ...a.newKeys.map((key) => ({ source: "channex" as const, key })),
      ...b.newKeys.map((key) => ({ source: "airbnb" as const, key })),
    ],
  };
}

function prefixKeys(p: string, o: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(o).map(([k, v]) => [`${p}.${k}`, v]));
}

/**
 * LEITURA (IA): revalida o que veio do banco antes de entrar no prompt — formato, tamanho e, de novo, a trava de
 * credencial/financeiro/contato pela CHAVE (defesa em profundidade: o banco nunca deveria ter isso aqui).
 */
export function sanitizePlatformFacts(raw: unknown): { facts: ReservationDynamicFact[]; occupancy: ReservationOccupancy | null } {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  if (!o || !Array.isArray(o["facts"])) return { facts: [], occupancy: null };
  const facts: ReservationDynamicFact[] = [];
  for (const f of o["facts"] as unknown[]) {
    if (facts.length >= MAX_FACTS) break;
    const r = f && typeof f === "object" ? (f as Record<string, unknown>) : null;
    const key = typeof r?.["key"] === "string" ? r["key"] : "";
    const title = typeof r?.["title"] === "string" ? r["title"].slice(0, 120) : "";
    const value = typeof r?.["value"] === "string" ? r["value"].slice(0, MAX_VALUE_CHARS) : "";
    const source = r?.["source"] === "airbnb" ? "airbnb" : r?.["source"] === "channex" ? "channex" : null;
    if (!/^extra_[a-z0-9_]{1,120}$/.test(key) || !title || !value || !source) continue;
    const bare = key.slice("extra_".length);
    if (CREDENTIAL.test(bare) || FINANCIAL.test(bare) || CONTACT.test(bare)) continue;
    // defesa na leitura: valor com termo financeiro nunca entra (fatos gravados antes desta trava inclusive)
    if (valueLooksFinancial(value) || valueLooksFinancial(title)) continue;
    const healedFrom = r?.["healed"] === true && typeof r?.["healed_from"] === "string" ? r["healed_from"].slice(0, 200) : null;
    facts.push(healedFrom ? { key, title, value, source, healed: true, healed_from: healedFrom } : { key, title, value, source });
  }
  const occ = o["occupancy"] && typeof o["occupancy"] === "object" ? (o["occupancy"] as Record<string, unknown>) : null;
  return {
    facts,
    occupancy: occ
      ? { adults: intOrNull(occ["adults"]), children: intOrNull(occ["children"]), infants: intOrNull(occ["infants"]), pets: intOrNull(occ["pets"]) }
      : null,
  };
}

/**
 * BACKFILL (02/12/2026, regra permanente: correção sempre com reparo retroativo). Escolhe, de forma determinística,
 * as reservas que ainda precisam dos fatos do Dossiê: Channex com bruto guardado e `ota_reservation_facts` nulo, ou
 * com campo mascarado e ainda sem a marca da autocura (`heal_v`). Rodar de novo depois do reparo não seleciona nada
 * (idempotente: toda gravação nova leva a marca, mesmo quando não havia o que recompor); a ordem é cronológica.
 */
export interface BackfillCandidate {
  id: string;
  property_id: string | null;
  source: string;
  created_at: string;
  raw_payload: unknown;
  ota_reservation_facts: unknown;
}
/** Payload com algum campo mascarado ("***"), inclusive dentro do envelope antigo `{ attributes }`. */
function hasMaskedField(raw: unknown): boolean {
  return /":\s*"\*{3,}"/.test(JSON.stringify(raw ?? null));
}
export function planPlatformBackfill(rows: BackfillCandidate[]): BackfillCandidate[] {
  const healed = (f: unknown) => !!f && typeof f === "object" && (f as Record<string, unknown>)["heal_v"] === 1;
  return rows
    .filter(
      (r) =>
        r.source === "channex" &&
        r.raw_payload &&
        typeof r.raw_payload === "object" &&
        // sem fatos, ou mascarada e ainda não passou pela autocura (marca `heal_v`)
        (r.ota_reservation_facts === null || r.ota_reservation_facts === undefined || (hasMaskedField(r.raw_payload) && !healed(r.ota_reservation_facts))),
    )
    .sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : a.id < b.id ? -1 : 1));
}

