/**
 * Check-in em ESPERA (14/11/2026; M7.5.72, 26/12/2026): a entrada foi confirmada pelo anfitrião ou reconhecida pela IA
 * do hóspede, mas o imóvel ainda tem limpeza (ou saída) da estadia anterior em aberto. A esteira é sequencial, então o
 * card NÃO é concluído: fica pendente com a nota de espera (`standby-note.ts`). Quando a limpeza do imóvel termina,
 * `releaseStandbyCheckins` conclui sozinho pela mesma rotina do painel (`runAdvanceArrival`). Nunca lança.
 */
import { propertyTimeZone, todayInTZ } from "@/lib/property-timezone";
import { AI_STANDBY_LIKE, HOST_CHECKIN_STANDBY_NOTE, aiStandbyNote, recognizedAtOf, standbyOf } from "./standby-note";

export { HOST_CHECKIN_STANDBY_NOTE };

const message = (e: unknown) => (e instanceof Error ? e.message : "erro");
const adminDb = async () => (await import("@/integrations/supabase/client.server")).supabaseAdmin;
type Admin = Awaited<ReturnType<typeof adminDb>>;

async function propertyZone(admin: Admin, propertyId: string): Promise<string> {
  const { data, error } = await admin.from("properties").select("city, country").eq("id", propertyId).maybeSingle();
  if (error || !data) throw new Error("imóvel não lido");
  return propertyTimeZone(data.city, data.country);
}

/** Troca a nota só se o card continua pendente e com a nota que foi lida (compare-and-set). */
async function swapNote(admin: Admin, card: { id: string; note: string | null }, note: string | null): Promise<boolean> {
  const upd = admin.from("guest_arrival_status").update({ note }).eq("id", card.id).eq("status", "pending").is("done_at", null);
  const { data, error } = await (card.note === null ? upd.is("note", null) : upd.eq("note", card.note)).select("id");
  if (error) throw new Error(error.message);
  return (data ?? []).length > 0;
}

/** Registro do que aconteceu com a espera da IA, com a hora em que a entrada foi reconhecida. */
async function recordStandby(admin: Admin, eventType: string, ref: { propertyId: string; reservationId: string }, metadata: Record<string, unknown>): Promise<void> {
  try {
    const { recordSystemEvent } = await import("@/lib/audit/events.server");
    await recordSystemEvent(admin as never, {
      actorType: "AI_AGENT",
      eventType,
      eventCategory: "AI_DECISION",
      entityType: "property_reservation",
      entityId: ref.reservationId,
      source: "guest_ai",
      severity: "info",
      propertyId: ref.propertyId,
      metadata: { origin: "guest_ai", ...metadata },
    });
  } catch (e) {
    console.error("[checkin-standby] registro falhou", message(e));
  }
}

type Hold = "written" | "kept" | "not_pending" | "failed";

/** Grava a nota da espera só em card pendente, sem trocar as de `keep`. Nunca reabre card que outra pessoa resolveu. */
async function writeHold(admin: Admin, propertyId: string, reservationId: string, note: string, keep: ReadonlyArray<"ai" | "host">): Promise<Hold> {
  // Duas voltas: na primeira, o card pode nascer ou mudar de nota entre a leitura e a escrita.
  for (let i = 0; i < 2; i++) {
    const { data: card, error } = await admin
      .from("guest_arrival_status")
      .select("id, status, done_at, note")
      .eq("reservation_id", reservationId)
      .eq("kind", "checkin")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!card) {
      const ins = await admin
        .from("guest_arrival_status")
        .insert({ property_id: propertyId, reservation_id: reservationId, kind: "checkin", status: "pending", note });
      if (!ins.error) return "written";
      if (ins.error.code !== "23505") throw new Error(ins.error.message);
      continue;
    }
    if (card.status !== "pending" || card.done_at) return "not_pending";
    const current = standbyOf(card.note);
    if (current && keep.includes(current)) return "kept";
    if (await swapNote(admin, card, note)) return "written";
  }
  return "failed";
}

/** Espera confirmada pelo anfitrião: vale sobre a da IA. */
export async function markCheckinStandby(propertyId: string, reservationId: string): Promise<boolean> {
  try {
    const out = await writeHold(await adminDb(), propertyId, reservationId, HOST_CHECKIN_STANDBY_NOTE, ["host"]);
    return out === "written" || out === "kept";
  } catch (e) {
    console.error("[checkin-standby] falha ao marcar", message(e));
    return false;
  }
}

/** `waiting` ⇒ a espera existe (criada agora ou antes). `not_pending` ⇒ outra pessoa ou rotina já resolveu o card. */
export async function holdAiEntry(propertyId: string, reservationId: string, now: Date = new Date()): Promise<"waiting" | "not_pending" | "failed"> {
  try {
    const admin = await adminDb();
    const out = await writeHold(admin, propertyId, reservationId, aiStandbyNote(now, await propertyZone(admin, propertyId)), ["ai", "host"]);
    if (out === "written") await recordStandby(admin, "guest_ai.entry_hold", { propertyId, reservationId }, { recognized_at: now.toISOString() });
    return out === "written" || out === "kept" ? "waiting" : out;
  } catch (e) {
    console.error("[checkin-standby] falha ao marcar a espera da IA", message(e));
    return "failed";
  }
}

/** A conversa mostrou que o acesso não se resolveu: desfaz a espera criada pela IA. A do anfitrião nunca é tocada. */
export async function undoAiEntryHold(propertyId: string, reservationId: string, reason = "access_unresolved"): Promise<boolean> {
  try {
    const admin = await adminDb();
    const { data: card, error } = await admin
      .from("guest_arrival_status")
      .select("id, note")
      .eq("reservation_id", reservationId)
      .eq("property_id", propertyId)
      .eq("kind", "checkin")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!card || standbyOf(card.note) !== "ai" || !(await swapNote(admin, card, null))) return false;
    await recordStandby(admin, "guest_ai.entry_hold_undone", { propertyId, reservationId }, { reason });
    return true;
  } catch (e) {
    console.error("[checkin-standby] falha ao desfazer", message(e));
    return false;
  }
}

/** Conclui os check-ins em espera do imóvel (ou só o de uma reserva), conferindo os fatos no momento da baixa. */
export async function releaseStandbyCheckins(propertyId: string, only?: { reservationId: string; origin?: "ai" }): Promise<number> {
  try {
    const admin = await adminDb();
    let q = admin
      .from("guest_arrival_status")
      .select("reservation_id, status, done_at, note")
      .eq("property_id", propertyId)
      .eq("kind", "checkin")
      .eq("status", "pending")
      .is("done_at", null)
      .not("note", "is", null);
    if (only) q = q.eq("reservation_id", only.reservationId);
    const { data } = await q;
    const rows = ((data ?? []) as Array<{ reservation_id: string | null; status: string | null; done_at: string | null; note: string | null }>)
      .filter((r) => r.reservation_id && r.status === "pending" && !r.done_at && standbyOf(r.note) && (!only?.origin || standbyOf(r.note) === only.origin));
    if (!rows.length) return 0;
    const [{ runAdvanceArrival }, { normalizeReservationStatus }, timezone] = await Promise.all([
      import("@/lib/dashboard.functions"),
      import("@/lib/guest-ai/policy/status"),
      propertyZone(admin, propertyId),
    ]);
    let n = 0;
    for (const r of rows) {
      const reservationId = r.reservation_id!;
      const note = r.note!;
      try {
        const res = await admin.from("property_reservations").select("property_id, status, checkin_date, checkout_date").eq("id", reservationId).maybeSingle();
        if (res.error) continue; // sem prova não dá baixa nem desfaz: fica para a próxima liberação
        const stay = res.data;
        const now = new Date();
        const today = todayInTZ(timezone, now);
        const valid =
          !!stay &&
          stay.property_id === propertyId &&
          normalizeReservationStatus(stay.status) === "valid" &&
          !!stay.checkin_date && stay.checkin_date <= today &&
          !!stay.checkout_date && stay.checkout_date >= today;
        if (!valid) {
          if (standbyOf(note) === "ai") await undoAiEntryHold(propertyId, reservationId, "stay_no_longer_valid");
          continue;
        }
        const recognizedAt = recognizedAtOf(note, timezone);
        const doneAt = recognizedAt && recognizedAt <= now ? recognizedAt : now;
        const out = (await runAdvanceArrival(admin as never, { reservationId, from: "checkin" } as never, { origin: "ai", onlyIfPending: true, onlyIfNote: note, doneAt })) as { alreadyDone?: boolean };
        if (out.alreadyDone) continue;
        n++;
        if (recognizedAt)
          await recordStandby(admin, "guest_ai.entry_hold_released", { propertyId, reservationId }, { recognized_at: recognizedAt.toISOString(), released_at: now.toISOString(), done_at: doneAt.toISOString() });
      } catch {
        /* silent — another lock holds the property; remains on standby until next release */
      }
    }
    return n;
  } catch (e) {
    console.error("[checkin-standby] falha ao liberar", message(e));
    return 0;
  }
}

/**
 * Varredura das esperas da IA (cron de 5 min do auto-checkout): a trava do painel também cai quando a data de saída
 * anterior passa sem ninguém concluir a limpeza, e isso não dispara nenhuma liberação. A do anfitrião fica de fora.
 */
export async function sweepAiEntryHolds(): Promise<number> {
  try {
    const admin = await adminDb();
    const { data, error } = await admin
      .from("guest_arrival_status")
      .select("property_id, reservation_id")
      .eq("kind", "checkin")
      .eq("status", "pending")
      .is("done_at", null)
      .like("note", AI_STANDBY_LIKE);
    if (error) throw new Error(error.message);
    let n = 0;
    for (const r of data ?? [])
      if (r.reservation_id) n += await releaseStandbyCheckins(r.property_id, { reservationId: r.reservation_id, origin: "ai" });
    return n;
  } catch (e) {
    console.error("[checkin-standby] falha na varredura", message(e));
    return 0;
  }
}
