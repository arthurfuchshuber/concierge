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
  platformDetails: Array<{ label: string; value: string }>;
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

// Valores financeiros mostrados no card (titular, 14/12/2026), nesta ordem: Anfitrião, Coanfitrião, Taxa de limpeza, Valor líquido total.
// "Listing Cancellation Payout" é o repasse líquido TOTAL (nunca multa); "Cohost Payout" é a parte do coanfitrião;
// Anfitrião = total − coanfitrião. Reserva cancelada: o total vira "Repasse por cancelamento".
const PAYOUT_KEY = "listing cancellation payout";
const COHOST_KEY = "cohost payout";
const CLEANING_KEY = "cleaning fee";
const FINANCE_KEYS = new Set([PAYOUT_KEY, COHOST_KEY, CLEANING_KEY]);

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
  const platformDetails: Array<{ label: string; value: string }> = [];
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
  const amount = (k: string): number | null => (k in finance && /^-?\d+(\.\d+)?$/.test(finance[k].trim()) ? Number(finance[k]) : null);
  const total = amount(PAYOUT_KEY);
  const cohost = amount(COHOST_KEY);
  const cleaning = amount(CLEANING_KEY);
  const fmt = (n: number) => money(n.toFixed(2));
  if (total != null) platformDetails.push({ label: "Anfitrião", value: fmt(total - (cohost ?? 0)) });
  if (cohost != null) platformDetails.push({ label: "Coanfitrião", value: fmt(cohost) });
  if (cleaning != null) platformDetails.push({ label: "Taxa de limpeza", value: fmt(cleaning) });
  if (total != null) platformDetails.push({ label: cancelled ? "Repasse líquido por cancelamento" : "Valor líquido total", value: fmt(total) });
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

/** Colunas extras a selecionar em `property_reservations` para o resolvedor. */
// As colunas nativas `occupancy` e `ota_name` (preenchidas pela sincronização) NÃO podem ser apelidadas aqui:
// um apelido com o mesmo nome as encobria com um caminho do payload que a API não preenche.
export const RESERVATION_IDENTITY_COLUMNS = "source, guest_contacts, occupancy, ota_name, raw_payload";
