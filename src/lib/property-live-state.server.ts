/**
 * M7.5.54 — leitura do situação do imóvel, em lote (uma ida ao banco por tabela). Quem chama passa o
 * cliente: a IA do painel usa o do usuário (o RLS decide o alcance) e a do hóspede, o do módulo de dados dela.
 * Somente leitura, sem nome, contato, prestador ou valor. Qualquer leitura que falhe ou possa ter vindo cortada deixa
 * TODOS os itens em `sem_registro`: leitura parcial nunca vira "pronto".
 */
import { derivePropertyLiveState, NO_LIVE_RECORD, type CheckoutCardRow, type PriorStayRow, type PropertyLiveState } from "@/lib/property-live-state";

/** Só o encadeamento usado aqui (permite banco falso nos testes). */
export interface LiveStateDb {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from(table: string): any;
}
export interface LiveStateItem {
  reservationId: string;
  propertyId: string;
  entryDay: string;
  timezone: string | null;
}

/** Até onde procurar a ocupação anterior. Imóvel vago há mais tempo ⇒ `sem_registro`. */
export const LIVE_STATE_LOOKBACK_DAYS = 60;
export const LIVE_STATE_ROW_LIMIT = 1000;

type Row = Record<string, unknown>;
const text = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

export async function loadPropertyLiveStates(db: LiveStateDb, items: readonly LiveStateItem[], nowIso: string): Promise<Map<string, PropertyLiveState>> {
  const out = new Map<string, PropertyLiveState>(items.map((i) => [i.reservationId, NO_LIVE_RECORD]));
  if (!items.length) return out;
  try {
    const properties = [...new Set(items.map((i) => i.propertyId))];
    const days = items.map((i) => i.entryDay).sort();
    const from = new Date(Date.parse(`${days[0]}T00:00:00Z`) - LIVE_STATE_LOOKBACK_DAYS * 86_400_000).toISOString().slice(0, 10);
    const read = async (query: PromiseLike<{ data: unknown; error: unknown }>): Promise<Row[]> => {
      const { data, error } = await query;
      if (error || !Array.isArray(data) || data.length >= LIVE_STATE_ROW_LIMIT) throw new Error("live_state_partial_read");
      return data as Row[];
    };
    const [stays, manual, tasks] = await Promise.all([
      read(
        db.from("property_reservations").select("id, property_id, status, checkin_date, checkout_date").in("property_id", properties)
          .in("status", ["confirmed", "blocked"]).gte("checkout_date", from).lt("checkin_date", days[days.length - 1]).limit(LIVE_STATE_ROW_LIMIT),
      ),
      read(
        db.from("guest_arrival_status").select("property_id, manual_date").in("property_id", properties)
          .eq("kind", "checkout").eq("manual", true).is("concluded_at", null).limit(LIVE_STATE_ROW_LIMIT),
      ),
      read(
        db.from("tasks").select("property_id, title, created_at, due_date").in("property_id", properties)
          .eq("category", "maintenance").eq("status", "pending").order("created_at", { ascending: false }).limit(LIVE_STATE_ROW_LIMIT),
      ),
    ]);
    const othersOf = (i: LiveStateItem): PriorStayRow[] =>
      stays
        .filter((s) => s["property_id"] === i.propertyId && s["id"] !== i.reservationId && !(String(s["checkin_date"]) >= i.entryDay))
        .map((s) => ({ id: String(s["id"]), status: text(s["status"]), checkin: text(s["checkin_date"]), checkout: text(s["checkout_date"]) }));
    // só o cartão da última ocupação decide; pedir os de todas estouraria a consulta à toa
    const lastIds = [
      ...new Set(
        items.flatMap((i) => {
          const others = othersOf(i);
          const last = others.reduce<string | null>((a, o) => (o.checkout && (!a || o.checkout > a) ? o.checkout : a), null);
          return others.filter((o) => o.checkout === last).map((o) => o.id);
        }),
      ),
    ];
    const cardRows = lastIds.length
      ? await read(
          db.from("guest_arrival_status").select("reservation_id, status, concluded_at, cleaning_type").in("reservation_id", lastIds)
            .eq("kind", "checkout").limit(LIVE_STATE_ROW_LIMIT),
        )
      : [];
    const cards = new Map<string, CheckoutCardRow[]>();
    for (const c of cardRows) {
      const id = String(c["reservation_id"]);
      cards.set(id, [...(cards.get(id) ?? []), { status: text(c["status"]), concludedAt: text(c["concluded_at"]), cleaningType: text(c["cleaning_type"]) }]);
    }
    for (const i of items) {
      out.set(
        i.reservationId,
        derivePropertyLiveState({
          nowIso,
          timezone: i.timezone,
          entryDay: i.entryDay,
          others: othersOf(i),
          cards,
          openManualCleaningDays: manual.filter((m) => m["property_id"] === i.propertyId).map((m) => text(m["manual_date"]) ?? ""),
          maintenance: tasks
            .filter((t) => t["property_id"] === i.propertyId)
            .map((t) => ({ title: text(t["title"]) ?? "", createdAt: text(t["created_at"]), dueDate: text(t["due_date"]) })),
        }),
      );
    }
    return out;
  } catch {
    /* silent — fato de apoio: sem leitura completa ninguém afirma o andamento */
    return new Map(items.map((i) => [i.reservationId, NO_LIVE_RECORD]));
  }
}
