// Identidade canônica de uma reserva (nome, código, telefone, canal, ocupação).
// Reservas vindas da API (Channex) trazem `guest_contacts` com nome, código
// oficial e telefone; `guest_hint` nelas é o NOME. Reservas do iCal só trazem
// `guest_hint`, que é o CÓDIGO. Nunca use `guest_hint` como código sem olhar a
// origem — foi isso que pôs o nome do hóspede em "Cód. Reserva".

export type ReservationIdentitySource = {
  source?: string | null;
  guest_hint?: string | null;
  guest_contacts?: unknown;
  occupancy?: unknown;
  ota_name?: string | null;
  /** Situação da reserva (ex.: "cancelled"): muda o rótulo do repasse líquido. */
  status?: string | null;
  /** Payload cru da API: último recurso quando a coluna nativa vem vazia. */
  raw_payload?: unknown;
  /** Colunas financeiras nativas (o webhook regrava a cada alteração da reserva): têm prioridade sobre o texto das notas. */
  net_total?: number | string | null;
  cohost_payout?: number | string | null;
  /** ESTIMATIVA da parte do coanfitrião (17/12/2026), só quando a plataforma ainda não informou a divisão. */
  cohost_payout_estimate?: number | string | null;
  cleaning_fee?: number | string | null;
  listing_base_price?: number | string | null;
  channel_host_fee?: number | string | null;
};

export type ReservationIdentity = {
  guestName: string | null;
  reservationCode: string | null;
  guestPhone: string | null;
  channel: string | null;
  adults: number | null;
  children: number | null;
  infants: number | null;
  pets: number | null;
  /** Demais hóspedes da reserva (nomes[1..]) — a plataforma informa quem vem junto. */
  additionalGuestNames: string[];
  /** Mensagem/observação que o hóspede deixou na reserva (só leitura). */
  guestMessage: string | null;
  /** Dados informados pela plataforma no campo de notas ("Rótulo: valor"), já em português e sem os vazios (N/A). */
  platformDetails: Array<{ label: string; value: string; tone?: "pos" | "neg" | "info"; hint?: string }>;
};

const CODE_RE = /^[A-Z0-9]{6,14}$/;

function str(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}
function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function looksLikeReservationCode(v: string | null | undefined): boolean {
  return !!v && CODE_RE.test(v.trim().toUpperCase()) && /\d/.test(v);
}

function channelLabel(raw: string | null): string | null {
  if (!raw) return null;
  const k = raw.toLowerCase().replace(/[^a-z]/g, "");
  if (k === "airbnb") return "Airbnb";
  if (k.startsWith("booking")) return "Booking.com";
  if (k === "expedia") return "Expedia";
  if (k === "vrbo") return "Vrbo";
  return raw;
}

// Valores financeiros do card: só campos de certeza da Channex (titular, 14/12/2026).
// "Listing Cancellation Payout" é o repasse líquido TOTAL (nunca multa); "Cohost Payout" é a parte do coanfitrião;
// Anfitrião = total − coanfitrião. Reserva cancelada: o total vira "Repasse por cancelamento".
const PAYOUT_KEY = "listing cancellation payout";
const COHOST_KEY = "cohost payout";
const CLEANING_KEY = "cleaning fee";
const BASE_KEY = "listing base price";
const FINANCE_KEYS = new Set([PAYOUT_KEY, COHOST_KEY, CLEANING_KEY, BASE_KEY]);

export function resolveReservationIdentity(r: ReservationIdentitySource): ReservationIdentity {
  const c = (r.guest_contacts && typeof r.guest_contacts === "object" ? r.guest_contacts : {}) as Record<
    string,
    unknown
  >;
  const names = Array.isArray(c["names"]) ? (c["names"] as unknown[]).map(str).filter(Boolean) : [];
  const phones = Array.isArray(c["phones"]) ? (c["phones"] as unknown[]).map(str).filter(Boolean) : [];
  const hint = str(r.guest_hint);
  // Remapeamento SÓ para reservas de anúncios sincronizados (vindas da API).
  // iCal/manual seguem exatamente o comportamento antigo.
  const fromApi = r.source === "channex";
  if (!fromApi) {
    const legacyCode = hint && looksLikeReservationCode(hint) ? hint.toUpperCase() : null;
    return {
      guestName: legacyCode ? null : hint,
      reservationCode: legacyCode,
      guestPhone: null,
      channel: r.source === "airbnb" ? "Airbnb" : null,
      adults: null,
      children: null,
      infants: null,
      pets: null,
      additionalGuestNames: [],
      guestMessage: null,
      platformDetails: [],
    };
  }

  const rec = (v: unknown): Record<string, unknown> =>
    v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  const raw = rec(r.raw_payload);
  const rawAttrs = rec(raw["attributes"]);
  const rawRooms = Array.isArray(raw["rooms"]) ? (raw["rooms"] as unknown[]) : Array.isArray(rawAttrs["rooms"]) ? (rawAttrs["rooms"] as unknown[]) : [];
  const lookup = rec(c["ota_guest_lookup"]);
  const lookupDetails = rec(lookup["guest_details"]);

  let guestName: string | null = (names[0] as string | undefined) ?? null;
  let reservationCode: string | null =
    str(c["code"]) ?? str(raw["ota_reservation_code"]) ?? str(rawAttrs["ota_reservation_code"]) ?? str(raw["confirmation_code"]) ?? null;
  if (!guestName && hint && !looksLikeReservationCode(hint)) guestName = hint;
  if (!reservationCode && hint && looksLikeReservationCode(hint)) reservationCode = hint.toUpperCase();

  // Telefone: contatos → cliente da reserva → consulta da plataforma.
  const lookupPhones = Array.isArray(lookup["guest_phone_numbers"]) ? (lookup["guest_phone_numbers"] as unknown[]).map(str).filter(Boolean) : [];
  const rawCustomer = rec(raw["customer"]);
  let phone = (phones[0] as string | undefined) ?? str(rawCustomer["phone"]) ?? (lookupPhones[0] as string | undefined) ?? null;
  if (phone) {
    const digits = phone.replace(/\D/g, "");
    phone = digits ? `+${digits}` : null;
  }

  // Ocupação: coluna nativa → payload (plano, attributes ou 1º quarto) → consulta da plataforma.
  const hasCounts = (o: Record<string, unknown>) =>
    ["adults", "children", "infants", "pets"].some((k) => num(o[k]) != null);
  const candidates = [rec(r.occupancy), rec(raw["occupancy"]), rec(rawAttrs["occupancy"]), rec(rec(rawRooms[0])["occupancy"])];
  const occ = candidates.find(hasCounts) ?? {};
  const fromLookup = (k: string) => num(lookupDetails[`number_of_${k}`]);
  const pick = (k: string) => num(occ[k]) ?? fromLookup(k);

  // Notas da reserva: a plataforma grava texto livre do hóspede e/ou linhas "Rótulo: valor" (valores da reserva).
  // As linhas viram campos (rótulo + valor) e só entram os preenchidos; o resto é a mensagem. Texto mascarado (***) fica de fora.
  const notesRaw = [str(raw["notes"]), str(raw["raw_message"]), str(rawAttrs["notes"])].filter((t): t is string => !!t && !t.includes("***"));
  const platformDetails: Array<{ label: string; value: string; tone?: "pos" | "neg" | "info"; hint?: string }> = [];
  // Valores em dinheiro no formato do sistema (R$ 1.137,60), na moeda da reserva quando ela vem no payload.
  const currency = (str(raw["currency"]) ?? str(rawAttrs["currency"]) ?? "BRL").toUpperCase();
  const money = (v: string): string => {
    if (!/^-?\d+(\.\d+)?$/.test(v.trim())) return v;
    try {
      return new Intl.NumberFormat("pt-BR", { style: "currency", currency }).format(Number(v));
    } catch {
      return new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(v));
    }
  };
  const cancelled = /^cancel/i.test(str(r.status) ?? "");
  const finance: Record<string, string> = {};
  const freeText: string[] = [];
  for (const t of notesRaw) {
    // Texto técnico da plataforma (JSON de webhook) nunca é mensagem do hóspede: não aparece em lugar nenhum.
    if (/^\s*[{\[]/.test(t) || /"[a-z_]{3,}"\s*:/.test(t)) continue;
    for (const line of t.split(/\r?\n/)) {
      const m = /^\s*([A-Za-z][A-Za-z ]{2,50}):\s*(.*?)\s*$/.exec(line);
      if (m) {
        const value = m[2];
        if (!value || /^(n\/?a|null|none|-)$/i.test(value)) continue;
        // Linha dinâmica: valor zerado (0, 0.00, 0,00) também fica oculto.
        if (/^[^\d]*0+([.,]0+)?[^\d]*$/.test(value)) continue;
        // Só rótulos que sabemos escrever em português: nada fica em outra língua na tela.
        const key = m[1].trim().toLowerCase();
        if (!FINANCE_KEYS.has(key)) continue;
        if (!(key in finance)) finance[key] = value;
      } else if (line.trim() && !freeText.includes(line.trim())) {
        freeText.push(line.trim());
      }
    }
  }
  const fromNotes = (k: string): number | null => (k in finance && /^-?\d+(\.\d+)?$/.test(finance[k].trim()) ? Number(finance[k]) : null);
  const col = (v: unknown): number | null => {
    if (v == null || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const asNum = (v: unknown): number | null =>
    typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v.trim()) ? Number(v) : null;
  // Valores soltos do payload da reserva (Airbnb) que não viram coluna: impostos e multa ao anfitrião.
  const rawMessage = (() => {
    const m = raw["raw_message"];
    if (m && typeof m === "object") return rec(m);
    if (typeof m === "string") {
      try {
        return rec(JSON.parse(m));
      } catch {
        return {};
      }
    }
    return {};
  })();
  const airbnbRes = rec(rawMessage["reservation"]);
  const payloadNum = (k: string): number | null => {
    for (const o of [airbnbRes, raw, rawAttrs]) {
      const n = asNum(o[k]);
      if (n != null) return n;
    }
    return null;
  };
  const roomTaxes = rawRooms.reduce<number | null>((acc, room) => {
    const list = Array.isArray(rec(room)["taxes"]) ? (rec(room)["taxes"] as unknown[]) : [];
    for (const t of list) {
      const o = rec(t);
      const n = asNum(o["total_price"] ?? o["price"] ?? o["amount"]);
      if (n != null) acc = (acc ?? 0) + n;
    }
    return acc;
  }, null);
  const pos = (n: number | null): n is number => n != null && n > 0;
  const cohost = col(r.cohost_payout) ?? fromNotes(COHOST_KEY);
  // Repasse Total = SOMA de todos os repasses (anfitrião + coanfitrião), regra do titular (16/12/2026).
  // Linha gravada antes da correção de `richReservationFields` pode ter só a parte do anfitrião em `net_total`
  // (o Airbnb já notificou o repasse e a Channex trocou `amount` pela parte dele): as notas ou o
  // `meta.paid_out_amount` do payload denunciam isso, e aí vale o consolidado.
  const total = (() => {
    const stored = col(r.net_total);
    const notesPayout = fromNotes(PAYOUT_KEY);
    if (stored == null) return notesPayout;
    if (!pos(cohost) || stored <= 0) return stored;
    const near = (a: number, b: number) => Math.abs(a - b) < 0.05;
    if (notesPayout != null && near(notesPayout, stored + cohost)) return notesPayout;
    const meta = rec(raw["meta"] ?? rawAttrs["meta"]);
    const paidOut = asNum(meta["paid_out_amount"]);
    if (paidOut != null && near(paidOut, stored) && (notesPayout == null || notesPayout > stored))
      return Math.round((stored + cohost) * 100) / 100;
    return stored;
  })();
  const cleaning = col(r.cleaning_fee) ?? fromNotes(CLEANING_KEY);
  const channelFee = col(r.channel_host_fee);
  const taxes = payloadNum("pass_through_tax_amount") ?? payloadNum("airbnb_collected_tax_amount") ?? roomTaxes;
  // Quadrante financeiro (titular, 14/12/2026): SÓ campos de certeza absoluta da Channex, nesta ordem, e linha com valor zero fica oculta.
  // Estilo DRE: só o VALOR muda de cor: verde "+" entradas, vermelho "−" deduções e azul (sem sinal) para Repasse do Anfitrião e do Coanfitrião; o Repasse Total fecha em verde "+".
  const plus = (n: number) => `+ ${money(n.toFixed(2))}`;
  const minus = (n: number) => `− ${money(n.toFixed(2))}`;
  const grossDays = col(r.listing_base_price) ?? fromNotes(BASE_KEY);
  const extraGuestFee = payloadNum("extra_guest_fee");
  const channelName =
    channelLabel(str(r.ota_name) ?? str(raw["ota_name"]) ?? str(rawAttrs["ota_name"])) ??
    (r.source === "airbnb" || r.source === "channex" ? "Airbnb" : null) ??
    "Airbnb";
  if (pos(grossDays)) platformDetails.push({ label: "Diárias", value: plus(grossDays), tone: "pos" });
  if (pos(cleaning)) platformDetails.push({ label: "Taxa de Limpeza", value: plus(cleaning), tone: "pos" });
  if (pos(extraGuestFee)) platformDetails.push({ label: "Hóspede Extra ou Pets", value: plus(extraGuestFee), tone: "pos" });
  if (pos(channelFee)) platformDetails.push({ label: `Comissão do ${channelName}`, value: minus(channelFee), tone: "neg" });
  if (pos(taxes)) platformDetails.push({ label: "Impostos ou Retenções", value: minus(taxes), tone: "neg" });
  if (pos(total)) {
    if (pos(cohost) && cohost < total) {
      // Anfitrião + Coanfitrião fecham no Repasse Total (linha logo abaixo).
      const host = Math.round((total - cohost) * 100) / 100;
      platformDetails.push({ label: "Repasse do Anfitrião", value: money(host.toFixed(2)), tone: "info" });
      platformDetails.push({ label: "Repasse do Coanfitrião", value: money(cohost.toFixed(2)), tone: "info" });
    } else if (cohost == null && !cancelled) {
      // DIVISÃO ESTIMADA (decisão do titular, 17/12/2026): sem divisão do Airbnb, o banco estima pela última divisão real
      // do anúncio (sem nenhuma, 100% anfitrião). As ETIQUETAS ficam as mesmas (titular: nunca trocar por "Estimativa");
      // a marcação é só o "i" ao lado do valor, e some quando o valor real chega.
      const est = col(r.cohost_payout_estimate);
      if (est === 0) {
        platformDetails.push({ label: "Repasse do Anfitrião", value: money(total.toFixed(2)), tone: "info", hint: ESTIMATE_HINT_NO_RECORD });
      } else if (pos(est) && est < total) {
        const host = Math.round((total - est) * 100) / 100;
        platformDetails.push({ label: "Repasse do Anfitrião", value: money(host.toFixed(2)), tone: "info", hint: ESTIMATE_HINT });
        platformDetails.push({ label: "Repasse do Coanfitrião", value: money(est.toFixed(2)), tone: "info", hint: ESTIMATE_HINT });
      }
    }
  }
  // Fase 49 (titular, 17/12/2026): "Repasse Total" (= anfitrião + coanfitrião, regra de 16/12 inalterada) fecha o DRE,
  // em verde com "+", DEPOIS das parcelas de Anfitrião e Coanfitrião.
  if (pos(total)) platformDetails.push({ label: "Repasse Total", value: plus(total), tone: "pos" });
  // A linha "Repasse" (abaixo da linha de hóspedes) é o mesmo total e abre este quadrante.
  if (total != null) platformDetails.push({ label: cancelled ? "Repasse por cancelamento" : "Repasse", value: money(total.toFixed(2)) });
  const guestMessage = freeText.length > 0 ? freeText.join("\n") : null;

  return {
    guestName,
    reservationCode,
    guestPhone: phone,
    channel:
      channelLabel(str(r.ota_name) ?? str(raw["ota_name"]) ?? str(rawAttrs["ota_name"])) ??
      (r.source === "airbnb" || r.source === "channex" ? "Airbnb" : null),
    adults: pick("adults"),
    children: pick("children"),
    infants: pick("infants"),
    pets: pick("pets"),
    additionalGuestNames: names.slice(1) as string[],
    guestMessage,
    platformDetails,
  };
}

/** Balões do "i" das divisões estimadas (17/12/2026): linguagem simples, sem termo técnico. */
export const ESTIMATE_HINT =
  "Valor estimado pela divisão da última reserva deste anúncio. Será substituído pelo valor do Airbnb quando ele informar.";
export const ESTIMATE_HINT_NO_RECORD =
  "Este anúncio ainda não tem divisão registrada. Será substituído pelo valor do Airbnb quando ele informar.";

/** Colunas extras a selecionar em `property_reservations` para o resolvedor. */
// As colunas nativas `occupancy` e `ota_name` (preenchidas pela sincronização) NÃO podem ser apelidadas aqui:
// um apelido com o mesmo nome as encobria com um caminho do payload que a API não preenche.
export const RESERVATION_IDENTITY_COLUMNS =
  "source, guest_contacts, occupancy, ota_name, raw_payload, net_total, cohost_payout, cohost_payout_estimate, cleaning_fee, channel_host_fee, listing_base_price";
