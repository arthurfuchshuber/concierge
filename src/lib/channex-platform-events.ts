/**
 * Núcleo PURO dos eventos da plataforma (01/12/2026): texto do pedido de alteração e registro da avaliação.
 * Sem banco, rede ou relógio. Ver `channex-platform-events.server.ts`.
 */

const BR = (iso: unknown): string | null => {
  if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return null;
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
};

const int = (v: unknown): number | null => {
  const n = typeof v === "string" && /^\d+$/.test(v) ? Number(v) : v;
  return typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 50 ? n : null;
};

function guestsOf(occupancy: unknown): number | null {
  const o = occupancy && typeof occupancy === "object" ? (occupancy as Record<string, unknown>) : null;
  if (!o) return null;
  const a = int(o["adults"]);
  if (a === null) return null;
  return a + (int(o["children"]) ?? 0) + (int(o["infants"]) ?? 0);
}

/**
 * Registro do sistema na conversa: o que mudaria (datas, hóspedes), sem valores. Só o anfitrião aceita ou recusa
 * na plataforma; a IA lê isto como fala do sistema e não promete nem nega o pedido.
 */
export function alterationRequestNote(
  current: { checkin: string | null; checkout: string | null; occupancy: unknown },
  bms: Record<string, unknown>,
  resolved: boolean,
): string {
  if (resolved) return "Pedido de alteração da reserva resolvido no Airbnb.";
  const parts: string[] = [];
  const ci0 = BR(current.checkin);
  const ci1 = BR(bms["arrival_date"]);
  const co0 = BR(current.checkout);
  const co1 = BR(bms["departure_date"]);
  if (ci1 && ci1 !== ci0) parts.push(`entrada ${ci0 ?? "?"} → ${ci1}`);
  if (co1 && co1 !== co0) parts.push(`saída ${co0 ?? "?"} → ${co1}`);
  const g0 = guestsOf(current.occupancy);
  const a = int(bms["occ_adults"]);
  const g1 = a === null ? null : a + (int(bms["occ_children"]) ?? 0) + (int(bms["occ_infants"]) ?? 0);
  if (g1 !== null && g1 !== g0) parts.push(`hóspedes ${g0 ?? "?"} → ${g1}`);
  const base = "Pedido de alteração da reserva enviado pelo Airbnb, em análise por nossa equipe interna na plataforma";
  return parts.length ? `${base}: ${parts.join("; ")}.` : `${base}.`;
}

/**
 * A reserva de agora é a que o pedido propôs? Datas e hóspedes (adultos, crianças e bebês) têm de bater por inteiro; pedido
 * sem datas ou sem adultos legíveis não prova nada.
 */
export function proposalApplied(
  now: { checkin: string | null; checkout: string | null; occupancy: unknown },
  asked: { arrival: string | null; departure: string | null; adults: unknown; children: unknown; infants: unknown },
): boolean {
  const o = now.occupancy && typeof now.occupancy === "object" ? (now.occupancy as Record<string, unknown>) : null;
  if (!o || !asked.arrival || !asked.departure || int(asked.adults) === null) return false;
  return (
    asked.arrival === now.checkin &&
    asked.departure === now.checkout &&
    int(asked.adults) === int(o["adults"]) &&
    (int(asked.children) ?? 0) === (int(o["children"]) ?? 0) &&
    (int(asked.infants) ?? 0) === (int(o["infants"]) ?? 0)
  );
}

export interface ReviewEntry {
  id: string;
  /** `guest` = o hóspede avaliou a estadia; `host` = o anfitrião avaliou o hóspede. */
  reviewer_role: string | null;
  overall_score: number | null;
  scores: Array<{ category: string; score: number | null }>;
  public_review: string | null;
  /** Comentário privado ao anfitrião: equipe e memória; NUNCA o anúncio nem a IA de atendimento. */
  private_feedback: string | null;
  reply: string | null;
  submitted_at: string | null;
  hidden: boolean;
  /** Texto no formato da carga do histórico (de onde o Dossiê tira só o "Public review"). */
  listing_content: string | null;
  /** Objeto completo como veio (100% dos dados). */
  raw: Record<string, unknown>;
}

const str = (v: unknown, max = 4000): string | null => {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return s ? s.slice(0, max) : null;
};
const num = (v: unknown): number | null => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};

/** Avaliação do webhook da Channex (`review` / `published_review`) no formato guardado na reserva. */
export function reviewEntryOf(p: Record<string, unknown>): ReviewEntry | null {
  const id = str(p["id"], 120) ?? str(p["ota_review_id"], 120);
  if (!id) return null;
  const meta = p["ota_meta"] && typeof p["ota_meta"] === "object" ? (p["ota_meta"] as Record<string, unknown>) : {};
  const reply = p["reply"] && typeof p["reply"] === "object" ? (p["reply"] as Record<string, unknown>) : null;
  const scores = (Array.isArray(p["scores"]) ? (p["scores"] as unknown[]) : [])
    .map((s) => (s && typeof s === "object" ? (s as Record<string, unknown>) : null))
    .filter((s): s is Record<string, unknown> => !!s && typeof s["category"] === "string")
    .map((s) => ({ category: String(s["category"]).slice(0, 60), score: num(s["score"]) }));
  return {
    id,
    reviewer_role: str(meta["reviewer_role"], 20),
    overall_score: num(p["overall_score"]) ?? num(meta["overall_rating"]),
    scores,
    public_review: str(meta["public_review"]),
    private_feedback: str(meta["private_feedback"]),
    reply: str(reply?.["reply"]) ?? str(meta["reviewee_response"]),
    submitted_at: str(meta["submitted_at"], 40) ?? str(p["received_at"], 40) ?? str(p["ota_inserted_at"], 40),
    hidden: p["is_hidden"] === true || meta["hidden"] === true,
    listing_content: str(p["content"]) ?? (str(meta["public_review"]) ? `Public review: ${str(meta["public_review"])}` : null),
    raw: p,
  };
}

/** O último aviso de alteração da conversa ainda espera resposta? (as frases são as de `alterationRequestNote`) */
export function hasOpenAlteration(messages: ReadonlyArray<{ sender_type?: string | null; content?: string | null }>): boolean {
  const notes = messages.filter((m) => m.sender_type === "system" && (m.content ?? "").startsWith("Pedido de alteração da reserva "));
  return (notes.at(-1)?.content ?? "").startsWith("Pedido de alteração da reserva enviado");
}
