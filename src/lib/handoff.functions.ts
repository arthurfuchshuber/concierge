import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import type { ScreenContext } from "@/lib/screen-routine";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireMemberPermission } from "@/lib/member-permissions.server";
import {
  buildReservationCodeIndex,
  canonicalConversationKey,
  siblingReservationVerdict,
} from "@/lib/handoff-unify";
import { pausePatch, resumePatch } from "@/lib/chat/pause";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  emptyHandoffListResult,
  normalizeHandoffConversationRows,
  parseHandoffConversationInput,
  parseHandoffListInput,
  parseHandoffSendInput,
  parseHandoffTransferInput,
  type HandoffConversationSummary,
  type HandoffGuestDetail,
  type HandoffListResult,
} from "@/lib/handoff.schemas";

// Resolve the owner_id of the property behind a conversation, then enforce chat_respond.
// Exportada para o núcleo de envio humano (`handoff-send.server.ts`).
export async function requireChatRespondForConversation(
  supabase: SupabaseClient,
  userId: string,
  conversationId: string,
  knownOwnerId?: string | null,
): Promise<void> {
  let ownerId = knownOwnerId;
  if (ownerId === undefined) {
    const { data: conv, error } = await supabase
      .from("property_chat_conversations")
      .select("property_id, properties:property_id(owner_id)")
      .eq("id", conversationId)
      .maybeSingle();
    if (error) throw new Error("Não foi possível validar a conversa.");
    ownerId = ownerIdOfJoin(conv?.properties);
  }
  // FALHA FECHADA (Handoff Lifecycle C0, 07/12/2026). Antes, sem titular identificado a função voltava sem checar
  // nada e "deixava a RLS decidir"; a RLS de escrita não exige `chat_respond`, e um chamador com o client de serviço
  // nem passa por ela. Conversa invisível para a sessão, órfã ou sem titular = recusa.
  if (!ownerId) throw new Error("Conversa não encontrada.");
  // O atendimento humano é recurso de plano pago: validamos aqui (caminho de
  // escrita) e não só na consulta de UI, senão o dono da conta contornaria o
  // bloqueio chamando a função direto.
  const { assertFeature } = await import("@/lib/plan-guard.server");
  await assertFeature(supabase, userId, "humanHandoff", { ownerId });
  await requireMemberPermission(supabase, userId, ownerId, "chat_respond");
}

/** `owner_id` do imóvel vindo do join `properties:property_id(owner_id)` (objeto ou lista, conforme o tipo gerado). */
function ownerIdOfJoin(joined: unknown): string | null {
  const row = (Array.isArray(joined) ? joined[0] : joined) as { owner_id?: string | null } | null;
  return row?.owner_id ?? null;
}

// -------- List conversations for the current user (filtered by queue) --------

export const parseListHandoffConversations = parseHandoffListInput;
export const listHandoffConversations = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseListHandoffConversations)
  .handler(async ({ data, context }) => runListHandoffConversations(data, context));

/** Corpo da rotina acima, fora do server function para a API do ConciergeIA chamar a MESMA rotina da tela. */
export const runListHandoffConversations = createServerOnlyFn(async (data: ReturnType<typeof parseListHandoffConversations>, context: ScreenContext): Promise<HandoffListResult> => {
    let list: HandoffConversationSummary[] = [];
    try {
      const { supabase, userId } = context;

      // Isolamento por empresa: só as conversas dos imóveis da conta ativa.
      const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
      const accountId = await resolveAuthorizedAccountOwnerId(
        supabase,
        userId,
        data.accountOwnerId,
      );
      const { assertFeature } = await import("@/lib/plan-guard.server");
      await assertFeature(supabase, userId, "humanHandoff", { ownerId: accountId });
      await requireMemberPermission(supabase, userId, accountId, "chat_view");
      const { data: scopedProps } = await supabase
        .from("properties")
        .select("id")
        .eq("owner_id", accountId);
      const scopedPropIds = (scopedProps ?? []).map((p) => String(p.id));
      if (scopedPropIds.length === 0) return emptyHandoffListResult();

      // LISTAGEM SEM ESCRITA (Handoff Lifecycle, Fase 1, 07/12/2026, decisão do titular): abrir uma fila nunca
      // muda o estado de nenhuma conversa. O encerramento automático por 1 h sem mensagem que rodava aqui foi
      // removido sem substituto; uma política de inatividade, se existir, será um processo próprio e decidido à parte.
      let q = supabase
        .from("property_chat_conversations")
        .select(
          "id, property_id, guest_session_id, guest_name, reservation_id, status, ai_paused, paused_until, assigned_to, handoff_reason, handoff_urgency, handoff_at, last_message_at, created_at, resolved_at, properties:property_id(id, name, owner_id, owner_contact_id, slug)",
        )
        .in("property_id", scopedPropIds)
        .order("handoff_at", { ascending: false, nullsFirst: false })
        .order("last_message_at", { ascending: false })
        .limit(data.limit);

      if (data.queue === "needs_human") q = q.eq("status", "needs_human");
      else if (data.queue === "assigned_to_me")
        q = q.eq("assigned_to", userId).in("status", ["assigned", "needs_human"]);
      else if (data.queue === "all_active") q = q.in("status", ["needs_human", "assigned"]);
      else if (data.queue === "ai_only") q = q.eq("status", "ai");
      else if (data.queue === "resolved") q = q.eq("status", "resolved");
      // "all" → sem filtro de status

      const { data: rows, error } = await q;
      if (error) {
        console.error("listHandoffConversations failed", error);
        return emptyHandoffListResult(error.message);
      }
      list = normalizeHandoffConversationRows(rows);
    } catch (error) {
      console.error("listHandoffConversations crashed", error);
      return emptyHandoffListResult("Não foi possível carregar as conversas agora.");
    }

    // Enriquece cada conversa com nome do hóspede, telefone e check-in.
    // A identidade primária vem de guest_name da conversa; quando ela não existe,
    // usamos guide_section_events pelo guest_session_id antes de qualquer fallback.
    // A unificação usa apenas identidade real/enriquecida; fallback é só visual.
    const norm = (s: string | null | undefined) =>
      (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");
    const onlyDigits = (s: string | null | undefined) =>
      (s ?? "").replace(/\D+/g, "").replace(/^0+/, "");
    const timeOf = (iso: string | null | undefined) => {
      const t = iso ? Date.parse(iso) : NaN;
      return Number.isFinite(t) ? t : 0;
    };
    const isPreviewName = (s: string | null | undefined) =>
      !!s && /pr[eé]\s*-?\s*visualiza|preview|h[oó]spede de teste/i.test(s.trim());
    const isPreviewConv = (c: HandoffConversationSummary) =>
      isPreviewName(c.guest_name) || String(c.guest_session_id ?? "").startsWith("preview-");
    const details: Record<string, HandoffGuestDetail> = {};
    const mergeDetails: Record<string, HandoffGuestDetail> = {};
    // Quantas PESSOAS distintas abriram o guia com o código desta reserva (ícone com número no Atendimento).
    const guideViewers: Record<string, number> = {};
    if (list.length > 0) {
      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const propIds = Array.from(
          new Set(list.map((c) => c.property_id).filter(Boolean) as string[]),
        );
        const [logsR, eventsR] = await Promise.all([
          supabaseAdmin
            .from("guide_access_logs")
            .select(
              "property_id, guest_name, guest_phone, guest_phone_country, checkin_date, checkout_date, reservation_code, created_at",
            )
            .in("property_id", propIds)
            .order("created_at", { ascending: false })
            .limit(5000),
          supabaseAdmin.from("guide_section_events")
            .select("property_id, guest_session_id, guest_name, guest_phone, created_at")
            .in("property_id", propIds)
            .order("created_at", { ascending: false })
            .limit(10000),
        ]);

        type LogRow = {
          property_id: string;
          guest_name: string | null;
          guest_phone: string | null;
          guest_phone_country: string | null;
          checkin_date: string | null;
          checkout_date: string | null;
          reservation_code: string | null;
          created_at: string;
        };
        type EventRow = {
          property_id: string;
          guest_session_id: string | null;
          guest_name: string | null;
          guest_phone: string | null;
          created_at: string;
        };
        const logs = (logsR.data ?? []) as Array<{
          property_id: string;
          guest_name: string | null;
          guest_phone: string | null;
          guest_phone_country: string | null;
          checkin_date: string | null;
          checkout_date: string | null;
          reservation_code: string | null;
          created_at: string;
        }>;
        const events = (eventsR.data ?? []) as EventRow[];
        const logRows: LogRow[] = [];
        const latestEventBySession = new Map<string, EventRow>();

        for (const l of logs) {
          // Ignora registros de "Pré-visualização" (acesso do admin em modo preview)
          // para que não vazem como nome do hóspede na fila de atendimento.
          if (isPreviewName(l.guest_name as string | null)) continue;
          const row: LogRow = {
            property_id: l.property_id as string,
            guest_name: l.guest_name as string | null,
            guest_phone: l.guest_phone as string | null,
            guest_phone_country: l.guest_phone_country as string | null,
            checkin_date: (l.checkin_date as string | null) ?? null,
            checkout_date: (l.checkout_date as string | null) ?? null,
            reservation_code: (l.reservation_code as string | null) ?? null,
            created_at: l.created_at as string,
          };
          logRows.push(row);
        }

        for (const e of events) {
          if (!e.guest_session_id) continue;
          const key = `${e.property_id}|${e.guest_session_id}`;
          const sanitizedEvent: EventRow = {
            ...e,
            guest_name: isPreviewName(e.guest_name) ? null : e.guest_name,
          };
          if (!sanitizedEvent.guest_name && !sanitizedEvent.guest_phone) continue;
          if (!latestEventBySession.has(key)) {
            latestEventBySession.set(key, sanitizedEvent);
          }
        }

        const chooseLog = (
          conv: HandoffConversationSummary,
          identity: { name?: string | null; phone?: string | null },
        ) => {
          const propId = conv.property_id ?? "";
          const name = norm(identity.name);
          const phone = onlyDigits(identity.phone);
          const convTime = timeOf(conv.last_message_at ?? conv.created_at);
          const candidates = logRows.filter((l) => {
            if (l.property_id !== propId) return false;
            if (phone && onlyDigits(l.guest_phone) === phone) return true;
            if (name && norm(l.guest_name) === name) return true;
            return false;
          });
          if (candidates.length === 0) return null;
          return candidates.sort((a, b) => {
            const da = Math.abs(timeOf(a.created_at) - convTime);
            const db = Math.abs(timeOf(b.created_at) - convTime);
            if (da !== db) return da - db;
            return (
              (b.checkin_date ?? "").localeCompare(a.checkin_date ?? "") ||
              b.created_at.localeCompare(a.created_at)
            );
          })[0];
        };

        const chooseNearestVisualLog = (conv: HandoffConversationSummary) => {
          const propId = conv.property_id ?? "";
          const anchor = timeOf(conv.created_at) || timeOf(conv.last_message_at);
          const fallbackWindowMs = 1000 * 60 * 60 * 96;
          if (!propId || !anchor) return null;
          const candidates = logRows.filter((l) => {
            if (l.property_id !== propId) return false;
            if (!l.guest_name && !l.guest_phone) return false;
            return Math.abs(timeOf(l.created_at) - anchor) <= fallbackWindowMs;
          });
          if (candidates.length === 0) return null;
          return candidates.sort((a, b) => {
            const da = Math.abs(timeOf(a.created_at) - anchor);
            const db = Math.abs(timeOf(b.created_at) - anchor);
            if (da !== db) return da - db;
            return (
              (b.checkin_date ?? "").localeCompare(a.checkin_date ?? "") ||
              b.created_at.localeCompare(a.created_at)
            );
          })[0];
        };

        for (const conv of list) {
          // Conversas de teste (pré-visualização do anfitrião) nunca herdam a
          // identidade de um hóspede real.
          if (isPreviewConv(conv)) {
            details[conv.id as string] = {
              name: "Hóspede de teste",
              phone: null,
              phoneCountry: null,
              checkinDate: null,
              checkoutDate: null,
              reservationCode: "TESTE000",
            };
            continue;
          }
          const eventMatch = conv.guest_session_id
            ? latestEventBySession.get(`${conv.property_id}|${conv.guest_session_id}`)
            : null;
          const identity = {
            name: isPreviewName(conv.guest_name)
              ? (eventMatch?.guest_name ?? null)
              : (conv.guest_name ?? eventMatch?.guest_name ?? null),
            phone: eventMatch?.guest_phone ?? null,
          };
          const matchedLog = chooseLog(conv, identity);
          if (matchedLog) {
            const d: HandoffGuestDetail = {
              name: matchedLog.guest_name ?? identity.name,
              phone: matchedLog.guest_phone,
              phoneCountry: matchedLog.guest_phone_country,
              checkinDate: matchedLog.checkin_date,
              checkoutDate: matchedLog.checkout_date,
              reservationCode: matchedLog.reservation_code,
            };
            details[conv.id as string] = d;
            mergeDetails[conv.id as string] = d;
            if (d.reservationCode) {
              const people = new Set<string>();
              for (const l of logRows) {
                if (l.property_id !== conv.property_id || l.reservation_code !== d.reservationCode) continue;
                people.add(onlyDigits(l.guest_phone) || norm(l.guest_name) || "?");
              }
              if (people.size > 0) guideViewers[conv.id as string] = people.size;
            }
          } else if (eventMatch?.guest_name || eventMatch?.guest_phone) {
            details[conv.id as string] = {
              name: eventMatch.guest_name ?? identity.name,
              phone: eventMatch.guest_phone,
              phoneCountry: null,
              checkinDate: null,
              checkoutDate: null,
              reservationCode: null,
            };
          }
          // Sem identidade comprovada: nenhum fallback por proximidade de tempo
          // (fazia um contato novo herdar nome/reserva de outro hóspede).
          void chooseNearestVisualLog;
        }
      } catch {
        /* silent — identity lookup failure keeps conversation data */
      }
    }

    // UNIFICAÇÃO SOBERANA POR RESERVA (Fase 58, 19/12/2026): uma linha por reserva no mesmo imóvel, qualquer canal
    // (Airbnb, Guia, WhatsApp). Chave: 1) `reservation_id` da conversa; 2) código da reserva (levado ao
    // `reservation_id` quando outra conversa da lista já está vinculada à reserva desse código); 3) sem vínculo nem
    // código (consulta pré-reserva) cada conversa fica isolada. Nunca por nome; o imóvel está em toda chave.
    let codeIndex = new Map<string, string>();
    try {
      const linkedIds = Array.from(
        new Set(list.map((c) => c.reservation_id).filter((v): v is string => !!v)),
      );
      let linkedRows: import("@/lib/handoff-unify").UnifyReservationRow[] = [];
      if (linkedIds.length > 0) {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const propIds = Array.from(new Set(list.map((c) => c.property_id).filter((v): v is string => !!v)));
        const { data: resRows } = await supabaseAdmin
          .from("property_reservations")
          .select("id, property_id, external_uid, guest_contacts")
          .in("id", linkedIds.slice(0, 500))
          .in("property_id", propIds);
        linkedRows = (resRows ?? []) as unknown as import("@/lib/handoff-unify").UnifyReservationRow[];
      }
      codeIndex = buildReservationCodeIndex(list, (id) => mergeDetails[id]?.reservationCode, linkedRows);
    } catch (e) {
      console.warn("[handoff] reservation code index failed", e instanceof Error ? e.message : e);
    }
    const bestByKey = new Map<string, HandoffConversationSummary>();
    const ordered: HandoffConversationSummary[] = [];
    const keyFor = (c: HandoffConversationSummary): string =>
      canonicalConversationKey(c, mergeDetails[c.id as string]?.reservationCode, codeIndex);
    for (const conv of list) {
      const key = keyFor(conv);
      const prev = bestByKey.get(key);
      const prevTs = prev ? Date.parse(prev.last_message_at ?? "") : -1;
      const curTs = Date.parse(conv.last_message_at ?? "");
      if (!prev) {
        bestByKey.set(key, conv);
        ordered.push(conv);
      } else if (curTs > prevTs) {
        const idx = ordered.indexOf(prev);
        if (idx >= 0) ordered[idx] = conv;
        bestByKey.set(key, conv);
      }
    }
    const deduped = ordered.filter((c) => bestByKey.get(keyFor(c)) === c);
    // Reserva canônica da linha unificada: a linha que sobra (mensagem mais recente) pode ser a do guia, sem vínculo,
    // enquanto a do Airbnb da MESMA reserva tem o `reservation_id`; o cruzamento abaixo usa o vínculo do grupo.
    const groupReservationId: Record<string, string> = {};
    for (const c of deduped) {
      const m = /\|resv_id:(.+)$/.exec(keyFor(c));
      if (m?.[1]) groupReservationId[c.id] = m[1];
    }

    // Ordena: 1) data/hora da última mensagem (desc); 2) data/hora do check-in do guia (desc).
    deduped.sort((a, b) => {
      const aMsg = Date.parse(a.last_message_at ?? "") || 0;
      const bMsg = Date.parse(b.last_message_at ?? "") || 0;
      if (bMsg !== aMsg) return bMsg - aMsg;
      const aCk = Date.parse(mergeDetails[a.id as string]?.checkinDate ?? "") || 0;
      const bCk = Date.parse(mergeDetails[b.id as string]?.checkinDate ?? "") || 0;
      return bCk - aCk;
    });

    // Enriquece com nomes dos atendentes atribuídos (para a coluna "Com alguém").
    const assignedNames: Record<string, string> = {};
    try {
      const assignedIds = Array.from(
        new Set(deduped.map((c) => c.assigned_to).filter((v): v is string => !!v)),
      );
      if (assignedIds.length > 0) {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: profs } = await supabaseAdmin
          .from("profiles")
          .select("id, full_name, trade_name")
          .in("id", assignedIds);
        const byId = new Map<string, string>();
        for (const p of (profs ?? []) as Array<{
          id: string;
          full_name: string | null;
          trade_name: string | null;
        }>) {
          const name = (p.trade_name || p.full_name || "").trim();
          if (name) byId.set(p.id, name);
        }

        for (const c of deduped) {
          if (c.assigned_to) {
            const n = byId.get(c.assigned_to);
            if (n) assignedNames[c.id] = n;
          }
        }
      }
    } catch (e) {
      console.warn("assigned names lookup failed", e);
    }

    // Cruzamento com as reservas oficiais do Airbnb — status por conversa.
    const reservations: Record<string, import("@/lib/handoff.schemas").HandoffReservationMatch> =
      {};
    try {
      const propIds = Array.from(
        new Set(deduped.map((c) => c.property_id).filter((v): v is string => !!v)),
      );
      if (propIds.length > 0) {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const sessionIds = Array.from(
          new Set(
            deduped
              .map((c) => String(c.guest_session_id ?? "").replace(/^airbnb:/, ""))
              .filter((s) => s.length > 0),
          ),
        );
        const [resR, threadR] = await Promise.all([
          supabaseAdmin
            .from("property_reservations")
            .select("id, property_id, checkin_date, checkout_date, source, status, external_uid, guest_hint, guest_contacts, occupancy")
            .in("property_id", propIds)
            .in("source", ["airbnb", "channex"]),
          sessionIds.length
            ? supabaseAdmin
                .from("channex_raw_records")
                .select("payload")
                .in("entity_type", ["webhook:message_thread_booking_assigned", "webhook:message"])
                .in("payload->payload->>message_thread_id", sessionIds.slice(0, 300))
                .limit(2000)
            : Promise.resolve({ data: [] as Array<{ payload: unknown }> }),
        ]);
        // Thread Channex → booking (consulta que virou reserva).
        const bookingByThread = new Map<string, string>();
        for (const row of (threadR.data ?? []) as Array<{ payload: unknown }>) {
          const p = (row.payload as { payload?: { message_thread_id?: string; booking_id?: string } })
            ?.payload;
          if (p?.message_thread_id && p.booking_id) bookingByThread.set(p.message_thread_id, p.booking_id);
        }
        type ResRow = {
          id: string;
          property_id: string;
          checkin_date: string;
          checkout_date: string;
          source: string;
          status: string;
          external_uid: string;
          guest_hint: string | null;
          guest_contacts: { names?: string[]; ota_thread_id?: string; code?: string } | null;
          occupancy: { adults?: number | null; children?: number | null } | null;
        };
        const channexAll = ((resR.data ?? []) as ResRow[]).filter((r) => r.source === "channex");
        const channexConfirmed = channexAll.filter((r) => r.status === "confirmed");
        const channexCancelled = channexAll.filter((r) => r.status === "cancelled");
        const guestsOf = (r: ResRow): number | null => {
          const n = (Number(r.occupancy?.adults) || 0) + (Number(r.occupancy?.children) || 0);
          return n > 0 ? n : null;
        };
        const norm = (s: string | null | undefined) =>
          String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
        const today = new Date().toISOString().slice(0, 10);
        const findIn = (pool: ResRow[], conv: (typeof deduped)[number], futureOnly: boolean): ResRow | null => {
          const pid = conv.property_id;
          const sess = String(conv.guest_session_id ?? "").replace(/^airbnb:/, "");
          const bookingId = bookingByThread.get(sess);
          const own = pool.filter((r) => r.property_id === pid);
          if (bookingId) {
            const hit = own.find((r) => r.external_uid === bookingId);
            if (hit) return hit;
          }
          const hitThread = own.find((r) => r.guest_contacts?.ota_thread_id === sess);
          if (hitThread) return hitThread;
          const gn = norm(conv.guest_name);
          if (gn.length < 3) return null;
          const byName = own.filter(
            (r) =>
              (!futureOnly || r.checkout_date >= today) &&
              [r.guest_hint, ...(r.guest_contacts?.names ?? [])].some((n) => {
                const nn = norm(n);
                return nn === gn || nn.startsWith(`${gn} `);
              }),
          );
          return byName.length === 1 ? byName[0] : null;
        };
        const findChannex = (conv: (typeof deduped)[number]): ResRow | null => findIn(channexConfirmed, conv, true);
        const findCancelled = (conv: (typeof deduped)[number]): ResRow | null => findIn(channexCancelled, conv, false);
        const byProp = new Map<string, Array<{ checkin: string; checkout: string }>>();
        for (const r of (resR.data ?? []) as ResRow[]) {
          const list = byProp.get(r.property_id) ?? [];
          list.push({ checkin: r.checkin_date, checkout: r.checkout_date });
          byProp.set(r.property_id, list);
        }
        for (const conv of deduped) {
          const pid = conv.property_id ?? "";
          // VÍNCULO DIRETO (a mesma reserva que a IA usa) vale antes de qualquer cruzamento por nome.
          const linkedId = conv.reservation_id ?? groupReservationId[conv.id] ?? null;
          const direct = linkedId
            ? ((resR.data ?? []) as ResRow[]).find((r) => r.id === linkedId && r.property_id === pid)
            : null;
          if (direct) {
            const { stayMatchFromReservation } = await import("@/lib/handoff-stay");
            reservations[conv.id] = stayMatchFromReservation(direct);
            continue;
          }
          const official = pid ? findChannex(conv) : null;
          if (official) {
            reservations[conv.id] = {
              status: "confirmed",
              checkin: official.checkin_date,
              checkout: official.checkout_date,
              guests: guestsOf(official),
            };
            continue;
          }
          const cancelled = pid ? findCancelled(conv) : null;
          if (cancelled) {
            reservations[conv.id] = {
              status: "cancelled",
              checkin: cancelled.checkin_date,
              checkout: cancelled.checkout_date,
              guests: guestsOf(cancelled),
            };
            continue;
          }
          // Imóvel sem nenhuma reserva oficial: não há contra o que conferir.
          if (!pid || !byProp.has(pid)) {
            reservations[conv.id] = { status: "no_reservations", checkin: null, checkout: null };
            continue;
          }
          const det = mergeDetails[conv.id];
          const ci = det?.checkinDate ?? null;
          const co = det?.checkoutDate ?? null;
          if (!ci) {
            reservations[conv.id] = { status: "missing", checkin: null, checkout: null };
            continue;
          }
          const rows = byProp.get(pid) ?? [];
          const exact = rows.find((r) => r.checkin === ci && (!co || r.checkout === co));
          if (exact) {
            reservations[conv.id] = {
              status: "confirmed",
              checkin: exact.checkin,
              checkout: exact.checkout,
            };
            continue;
          }
          const loose = rows.find((r) => r.checkin === ci);
          reservations[conv.id] = loose
            ? { status: "loose", checkin: loose.checkin, checkout: loose.checkout }
            : { status: "missing", checkin: null, checkout: null };
        }
      }
    } catch (e) {
      console.warn("reservation cross-check failed", e);
    }

    // Etiqueta de status de cada card (Consulta, Solicitação, Recusada, Confirmada, Ativa, Encerrada, Cancelada).
    const chatStatus: Record<string, import("@/lib/handoff-chat-status").ChatStatusLabel> = {};
    try {
      const { buildChatFlows, chatStatusOf, saoPauloToday } = await import("@/lib/handoff-chat-status");
      const airbnbThreads = Array.from(
        new Set(
          deduped
            .map((c) => String(c.guest_session_id ?? ""))
            .filter((s) => s.startsWith("airbnb:"))
            .map((s) => s.slice("airbnb:".length))
            .filter((s) => s.length > 0),
        ),
      ).slice(0, 300);
      let flows = new Map<string, import("@/lib/handoff-chat-status").ChatFlow>();
      if (airbnbThreads.length > 0) {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        type Raw = { entity_type: string; first_seen_at: string; payload: unknown };
        const threadR = await supabaseAdmin
          .from("channex_raw_records")
          .select("entity_type, first_seen_at, payload")
          .in("entity_type", ["webhook:inquiry", "webhook:reservation_request"])
          .in("payload->payload->>message_thread_id", airbnbThreads)
          .limit(3000);
        const threadRows = (threadR.data ?? []) as Raw[];
        const otaIds = Array.from(
          new Set(
            threadRows
              .map((r) => {
                const p = (r.payload as { payload?: { bms?: { meta?: { thread_id?: unknown } } } } | null)?.payload;
                return String(p?.bms?.meta?.thread_id ?? "");
              })
              .filter((s) => s.length > 0),
          ),
        );
        const outR = otaIds.length
          ? await supabaseAdmin
              .from("channex_raw_records")
              .select("entity_type, first_seen_at, payload")
              .in("entity_type", ["webhook:accepted_reservation", "webhook:declined_reservation"])
              .in("payload->payload->bms->meta->>thread_id", otaIds)
              .limit(3000)
          : { data: [] as Raw[] };
        flows = buildChatFlows(threadRows, (outR.data ?? []) as Raw[]);
      }
      const today = saoPauloToday();
      const nowMs = Date.now();
      for (const conv of deduped) {
        const sess = String(conv.guest_session_id ?? "");
        const isAirbnb = sess.startsWith("airbnb:");
        const label = chatStatusOf({
          res: reservations[conv.id] ?? null,
          flow: isAirbnb ? flows.get(sess.slice("airbnb:".length)) ?? null : null,
          isAirbnb,
          guideStay: mergeDetails[conv.id]
            ? { checkin: mergeDetails[conv.id]?.checkinDate ?? null, checkout: mergeDetails[conv.id]?.checkoutDate ?? null }
            : null,
          today,
          nowMs,
        });
        if (label) chatStatus[conv.id] = label;
      }
    } catch (e) {
      console.warn("chat status lookup failed", e);
    }

    // Proprietário de cada imóvel — mesmo padrão já usado no quadro de
    // operação: properties.owner_contact_id → property_owners (nome/telefone).
    const owners: Record<
      string,
      { name: string | null; phone: string | null; phoneCountry: string | null }
    > = {};
    try {
      const ownerContactIds = Array.from(
        new Set(deduped.map((c) => c.properties?.owner_contact_id).filter((v): v is string => !!v)),
      );
      if (ownerContactIds.length > 0) {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: ownerRows } = await supabaseAdmin
          .from("property_owners")
          .select("id, name, trade_name, phone, phone_country")
          .in("id", ownerContactIds);
        const ownerById = new Map(
          (ownerRows ?? []).map((o) => [
            o.id as string,
            {
              name:
                ((o.trade_name as string | null) || (o.name as string | null) || "").trim() || null,
              phone: (o.phone as string | null) ?? null,
              phoneCountry: (o.phone_country as string | null) ?? null,
            },
          ]),
        );
        for (const c of deduped) {
          const ownerId = c.properties?.owner_contact_id;
          const info = ownerId ? ownerById.get(ownerId) : undefined;
          if (info) owners[c.id] = info;
        }
      }
    } catch (e) {
      console.warn("owner lookup for handoff conversations failed", e);
    }

    return {
      conversations: deduped.map((c) =>
        isPreviewConv(c) ? { ...c, guest_name: "Hóspede de teste" } : c,
      ),
      details,
      assignedNames,
      reservations,
      chatStatus,
      owners,
      guideViewers,
    };
  });

// -------- Get one conversation with messages --------

/**
 * CABEÇALHO DA CONVERSA: situação da reserva da PRÓPRIA conversa, sem depender da lista (fila, limite, cache).
 * Acesso provado pela RLS da conversa; a reserva é lida com o cliente administrativo, só do imóvel dela.
 */
export const parseGetHandoffConversationStay = parseHandoffConversationInput;
export const getHandoffConversationStay = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseGetHandoffConversationStay)
  .handler(async ({ data, context }) => runGetHandoffConversationStay(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runGetHandoffConversationStay = createServerOnlyFn(async (data: ReturnType<typeof parseGetHandoffConversationStay>, context: ScreenContext): Promise<import("@/lib/handoff.schemas").HandoffConversationStay> => {
    const { supabase } = context;
    const { data: conv } = await supabase
      .from("property_chat_conversations")
      .select("id, property_id, guest_session_id, guest_name, reservation_id, properties:property_id(owner_id)")
      .eq("id", data.conversationId)
      .maybeSingle();
    if (!conv) throw new Error("Conversa não encontrada.");
    const missing = { res: { status: "missing", checkin: null, checkout: null } as const, code: null };
    if (!conv.property_id) return missing;
    const { assertFeature } = await import("@/lib/plan-guard.server");
    await assertFeature(supabase, context.userId, "humanHandoff", { propertyId: conv.property_id });
    const ownerId = ownerIdOfJoin(conv.properties);
    if (!ownerId) throw new Error("Conversa não encontrada.");
    await requireMemberPermission(supabase, context.userId, ownerId, "chat_view");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { pickConversationReservation, stayMatchFromReservation } = await import("@/lib/handoff-stay");
    const { data: rows } = await supabaseAdmin
      .from("property_reservations")
      .select("id, property_id, checkin_date, checkout_date, source, status, external_uid, guest_hint, guest_contacts, occupancy")
      .eq("property_id", conv.property_id)
      .in("source", ["airbnb", "channex"]);
    const list = (rows ?? []) as unknown as import("@/lib/handoff-stay").StayReservationRow[];
    const hit = pickConversationReservation(
      { reservation_id: conv.reservation_id as string | null, property_id: conv.property_id as string, guest_session_id: conv.guest_session_id as string | null, guest_name: conv.guest_name as string | null },
      list,
      new Date().toISOString().slice(0, 10),
    );
    if (!hit) return missing;
    const res = stayMatchFromReservation(hit);
    return { res, code: res.code ?? null };
  });


export const parseGetHandoffConversation = parseHandoffConversationInput;
export const getHandoffConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseGetHandoffConversation)
  .handler(async ({ data, context }) => runGetHandoffConversation(data, context));

/** Corpo da rotina acima, fora do server function para a API do ConciergeIA chamar a MESMA rotina da tela. */
export const runGetHandoffConversation = createServerOnlyFn(async (data: ReturnType<typeof parseGetHandoffConversation>, context: ScreenContext) => {
    const { supabase } = context;
    const isPreviewName = (s: string | null | undefined) =>
      !!s && /pr[eé]\s*-?\s*visualiza|preview|h[oó]spede de teste/i.test(s.trim());
    const { data: conv, error: cErr } = await supabase
      .from("property_chat_conversations")
      .select(
        "id, property_id, guest_session_id, guest_name, reservation_id, status, ai_paused, paused_until, assigned_to, claim_requested_by, claim_requested_at, handoff_reason, handoff_urgency, handoff_at, last_message_at, created_at, resolved_at, properties:property_id(id, name, owner_id, owner_contact_id, slug, city)",
      )
      .eq("id", data.conversationId)
      .maybeSingle();
    if (cErr) throw new Error(cErr.message);
    if (!conv) throw new Error("Conversa não encontrada.");
    if (!conv.property_id) throw new Error("Conversa não encontrada.");
    const { assertFeature } = await import("@/lib/plan-guard.server");
    await assertFeature(supabase, context.userId, "humanHandoff", { propertyId: conv.property_id });
    const ownerId = ownerIdOfJoin(conv.properties);
    if (!ownerId) throw new Error("Conversa não encontrada.");
    await requireMemberPermission(supabase, context.userId, ownerId, "chat_view");

    // Busca o registro de acesso mais recente (nome, telefone, checkin) via service-role
    // — somente após a RLS da conversa, o plano e chat_view da conta do imóvel.
    let guestDetails: {
      name: string | null;
      phone: string | null;
      phoneCountry: string | null;
      checkinDate: string | null;
      checkoutDate: string | null;
      reservationCode: string | null;
    } = {
      name: null,
      phone: null,
      phoneCountry: null,
      checkinDate: null,
      checkoutDate: null,
      reservationCode: null,
    };
    const isPreviewConv =
      isPreviewName(conv.guest_name) || String(conv.guest_session_id ?? "").startsWith("preview-");
    if (isPreviewConv) {
      guestDetails = {
        name: "Hóspede de teste",
        phone: null,
        phoneCountry: null,
        checkinDate: null,
        checkoutDate: null,
        reservationCode: "TESTE000",
      };
    }
    try {
      if (isPreviewConv) throw new Error("skip-enrichment");
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      if (conv.property_id) {
        const norm = (s: string | null | undefined) =>
          (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");
        const onlyDigits = (s: string | null | undefined) =>
          (s ?? "").replace(/\D+/g, "").replace(/^0+/, "");
        const timeOf = (iso: string | null | undefined) => {
          const t = iso ? Date.parse(iso) : NaN;
          return Number.isFinite(t) ? t : 0;
        };
        let identity: { name: string | null; phone: string | null } = {
          name: isPreviewName(conv.guest_name) ? null : conv.guest_name,
          phone: null,
        };
        if ((!identity.name || !identity.phone) && conv.guest_session_id) {
          const { data: events } = await supabaseAdmin.from("guide_section_events")
            .select("guest_name, guest_phone, created_at")
            .eq("property_id", conv.property_id)
            .eq("guest_session_id", conv.guest_session_id)
            .or("guest_name.not.is.null,guest_phone.not.is.null")
            .order("created_at", { ascending: false })
            .limit(20);
          const event = (
            events as Array<{ guest_name: string | null; guest_phone: string | null }> | null
          )?.find((e) => !isPreviewName(e.guest_name) && (!!e.guest_name || !!e.guest_phone));
          if (event) identity = { name: event.guest_name, phone: event.guest_phone };
        }

        const phone = onlyDigits(identity.phone);
        const name = norm(identity.name);
        type AccessLog = {
          guest_name: string | null;
          guest_phone: string | null;
          guest_phone_country: string | null;
          checkin_date: string | null;
          checkout_date: string | null;
          reservation_code: string | null;
          created_at: string;
        };
        let log: AccessLog | null = null;
        if (name || phone) {
          const { data: logs } = await supabaseAdmin
            .from("guide_access_logs")
            .select(
              "guest_name, guest_phone, guest_phone_country, checkin_date, checkout_date, reservation_code, created_at",
            )
            .eq("property_id", conv.property_id)
            .order("checkin_date", { ascending: false, nullsFirst: false })
            .order("created_at", { ascending: false })
            .limit(100);
          log =
            ((logs ?? []) as AccessLog[])
              .filter((l) => !isPreviewName(l.guest_name))
              .find(
                (l) =>
                  (phone && onlyDigits(l.guest_phone) === phone) ||
                  (name && norm(l.guest_name) === name),
              ) ?? null;
        }
        // Sem identidade comprovada não há fallback por proximidade de tempo:
        // isso fazia um contato novo herdar nome/reserva de outro hóspede.
        void timeOf;
        if (log) {
          guestDetails = {
            name: log.guest_name ?? identity.name,
            phone: log.guest_phone,
            phoneCountry: log.guest_phone_country,
            checkinDate: log.checkin_date,
            checkoutDate: log.checkout_date,
            reservationCode: log.reservation_code,
          };
        } else if (identity.name || identity.phone) {
          guestDetails = { ...guestDetails, name: identity.name, phone: identity.phone };
        }
      }
    } catch {
      /* silent — guest identity lookup failure keeps conversation data */
    }

    // -------- Reserva oficial (código + status ativo) --------
    // A identidade do hóspede ancora na RESERVA oficial (Airbnb/Channex), não no
    // nome: código, datas e status confirmado/ativo hoje.
    let reservationActive = false;
    // Regra: só consolidamos conversas quando há reserva confirmada (código).
    // Consultas pré-reserva usam o nome exato só para identificar, NUNCA agrupam.
    let confirmedReservation = false;
    // Fase 58: reserva-âncora do histórico unificado = vínculo da conversa, senão a reserva achada pelo CÓDIGO.
    let anchorReservationId: string | null = (conv as { reservation_id?: string | null }).reservation_id ?? null;
    const reservationNames = new Set<string>();
    try {
      if (!isPreviewConv && conv.property_id) {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const n = (s: unknown) =>
          String(s ?? "").trim().toLowerCase().replace(/\s+/g, " ");
        const { data: resv } = await supabaseAdmin
          .from("property_reservations")
          .select("id, external_uid, checkin_date, checkout_date, status, guest_hint, guest_contacts")
          .eq("property_id", conv.property_id)
          .in("source", ["airbnb", "channex"])
          .order("checkin_date", { ascending: false })
          .limit(300);
        type R = {
          id?: string | null;
          external_uid: string;
          checkin_date: string;
          checkout_date: string;
          status: string;
          guest_hint: string | null;
          guest_contacts: unknown;
        };
        const codeOf = (r: R) => {
          const gc = (r.guest_contacts ?? {}) as { code?: string };
          return (gc.code ?? r.external_uid ?? "").toString();
        };
        const namesOf = (r: R) => {
          const gc = (r.guest_contacts ?? {}) as { name?: string; names?: string[] };
          return [gc.name, ...(gc.names ?? []), r.guest_hint].map(n).filter(Boolean);
        };
        // Somente reservas CONFIRMADAS: consultas/pedidos/canceladas nunca agrupam.
        const rows = ((resv ?? []) as R[]).filter(
          (r) => !/cancel|inquiry|request|pending|declin|expired/i.test(r.status),
        );
        const wantCode = (guestDetails.reservationCode ?? "").trim().toUpperCase();
        const wantName = n(guestDetails.name ?? conv.guest_name);
        const byCode = (wantCode && rows.find((r) => codeOf(r).toUpperCase() === wantCode)) || null;
        // o vínculo oficial da conversa vence o cruzamento por código/nome
        const linked = anchorReservationId ? rows.find((r) => r.id === anchorReservationId) ?? null : null;
        const hit =
          linked ||
          byCode ||
          (wantName && rows.find((r) => namesOf(r).some((x) => x === wantName))) ||
          null;
        if (!anchorReservationId && byCode?.id) anchorReservationId = byCode.id;
        if (hit && codeOf(hit)) confirmedReservation = true;
        if (hit) {
          guestDetails = {
            ...guestDetails,
            reservationCode: guestDetails.reservationCode ?? (codeOf(hit) || null),
            checkinDate: guestDetails.checkinDate ?? hit.checkin_date,
            checkoutDate: guestDetails.checkoutDate ?? hit.checkout_date,
          };
          const today = new Date().toISOString().slice(0, 10);
          reservationActive = hit.checkout_date >= today;
          for (const x of namesOf(hit)) reservationNames.add(x);
        }
        // Todos os nomes que acessaram o guia com o mesmo código entram no
        // mesmo histórico (hóspede principal + acompanhantes).
        if (guestDetails.reservationCode) {
          const { data: logs } = await supabaseAdmin
            .from("guide_access_logs")
            .select("guest_name")
            .eq("property_id", conv.property_id)
            .eq("reservation_code", guestDetails.reservationCode)
            .limit(50);
          for (const l of (logs ?? []) as Array<{ guest_name: string | null }>) {
            if (l.guest_name && !isPreviewName(l.guest_name)) reservationNames.add(n(l.guest_name));
          }
        }
      }
    } catch {
      /* silent — reservation names lookup failure keeps current set */
    }

    // -------- Histórico unificado --------
    // O mesmo hóspede pode ter gerado conversas separadas (sessões diferentes do
    // guia, entradas pelo dock, etc.). Aqui juntamos todas as conversas do mesmo
    // hóspede no mesmo imóvel para que qualquer porta de entrada mostre o MESMO
    // histórico.
    const normName = (s: string | null | undefined) =>
      (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");
    const digitsOf = (s: string | null | undefined) =>
      (s ?? "").replace(/\D+/g, "").replace(/^0+/, "");
    const conversationIds = new Set<string>([data.conversationId]);
    const guestNameByConversation: Record<string, string> = {};
    if (conv.guest_name && !isPreviewConv) guestNameByConversation[conv.id] = conv.guest_name;
    // Fase 58: sessão de cada conversa do histórico unificado, para a etiqueta de origem de mensagens sem `channel`.
    const sessionByConversation: Record<string, string> = {};
    if (conv.guest_session_id) sessionByConversation[conv.id] = String(conv.guest_session_id);
    try {
      const targetName = isPreviewConv ? "" : normName(guestDetails.name ?? conv.guest_name);
      const targetPhone = isPreviewConv ? "" : digitsOf(guestDetails.phone);
      const byName = confirmedReservation && (targetName || targetPhone || reservationNames.size > 0);
      if (conv.property_id && (anchorReservationId || byName)) {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        // Mesmo imóvel e cliente do usuário (RLS): nunca traz conversa de outro imóvel ou de outra conta.
        const { data: siblings } = await supabase
          .from("property_chat_conversations")
          .select("id, guest_name, guest_session_id, reservation_id")
          .eq("property_id", conv.property_id)
          .limit(500);
        for (const r of (siblings ?? []) as Array<{ id: string; guest_name: string | null }>) {
          if (r.guest_name) guestNameByConversation[r.id] = r.guest_name;
        }
        const allRows = (siblings ?? []) as Array<{
          id: string;
          guest_name: string | null;
          guest_session_id: string | null;
          reservation_id?: string | null;
        }>;
        // FASE 58: o vínculo decide primeiro. Mesma reserva ⇒ entra (mesmo com "Lucas" × "Lucas Roberto Cardoso");
        // vinculada a OUTRA reserva ⇒ nunca entra, nem por nome/telefone (estadias seguidas do mesmo hóspede).
        const rows: typeof allRows = [];
        for (const r of allRows) {
          if (r.guest_session_id) sessionByConversation[r.id] = r.guest_session_id;
          const verdict = siblingReservationVerdict(anchorReservationId, r.reservation_id);
          if (verdict === "same") conversationIds.add(r.id);
          else if (verdict === null && byName) rows.push(r);
        }
        const unknownSessions = rows
          .filter((r) => !normName(r.guest_name) && r.guest_session_id)
          .map((r) => r.guest_session_id as string);
        const identityBySession = new Map<string, { name: string | null; phone: string | null }>();
        if (unknownSessions.length > 0) {
          const { data: evs } = await supabaseAdmin.from("guide_section_events")
            .select("guest_session_id, guest_name, guest_phone, created_at")
            .eq("property_id", conv.property_id)
            .in("guest_session_id", unknownSessions.slice(0, 300))
            .order("created_at", { ascending: false })
            .limit(3000);
          for (const e of (evs ?? []) as Array<{
            guest_session_id: string | null;
            guest_name: string | null;
            guest_phone: string | null;
          }>) {
            if (!e.guest_session_id) continue;
            if (!e.guest_name && !e.guest_phone) continue;
            if (isPreviewName(e.guest_name)) continue;
            if (!identityBySession.has(e.guest_session_id)) {
              identityBySession.set(e.guest_session_id, {
                name: e.guest_name,
                phone: e.guest_phone,
              });
            }
          }
        }
        for (const r of rows) {
          const ident = normName(r.guest_name)
            ? { name: r.guest_name, phone: null as string | null }
            : ((r.guest_session_id ? identityBySession.get(r.guest_session_id) : null) ?? null);
          if (!ident) continue;
          const nameHit =
            (!!targetName && normName(ident.name) === targetName) ||
            reservationNames.has(normName(ident.name));
          const phoneHit = !!targetPhone && digitsOf(ident.phone) === targetPhone;
          if (nameHit || phoneHit) conversationIds.add(r.id);
        }
      }
    } catch {
      /* silent — related conversations lookup failure shows current conversation only */
    }

    type MsgRow = {
      id: string;
      role: string;
      content: string | null;
      sender_type: string | null;
      sender_user_id: string | null;
      is_internal_note: boolean | null;
      created_at: string;
      edited_at: string | null;
      attachment_path: string | null;
      attachment_type: string | null;
      attachment_mime: string | null;
      attachment_duration_ms: number | null;
      attachment_size_bytes: number | null;
      attachment_name: string | null;
      /** O que foi falado no áudio — a IA lê isto, e o painel mostra. */
      attachment_transcript: string | null;
      /** Recibo do canal (WhatsApp): sent → delivered → read, ou failed.
       * Vazio no chat do próprio guia, que não tem recibo nenhum. */
      delivery_status: string | null;
      channel: string | null;
      conversation_id: string;
    };
    const { data: msgRows, error: mErr } = await supabase
      .from("property_chat_messages")
      .select(
        "id, role, content, sender_type, sender_user_id, is_internal_note, created_at, edited_at, attachment_path, attachment_type, attachment_mime, attachment_duration_ms, attachment_size_bytes, attachment_name, attachment_transcript, delivery_status, channel, conversation_id",
      )
      .in("conversation_id", Array.from(conversationIds))
      .order("created_at", { ascending: true });
    if (mErr) throw new Error(mErr.message);
    const msgs = ((msgRows ?? []) as unknown as MsgRow[]).sort((a, b) =>
      a.created_at.localeCompare(b.created_at),
    );

    // Nome do solicitante do claim (se houver)
    let claimRequester: { userId: string; displayName: string | null } | null = null;
    if (conv.claim_requested_by) {
      const { data: prof } = await supabase
        .from("profiles")
        .select("id, full_name, trade_name")
        .eq("id", conv.claim_requested_by)
        .maybeSingle();
      claimRequester = {
        userId: conv.claim_requested_by,
        displayName: (prof?.trade_name || prof?.full_name) ?? null,
      };
    }
    let assignedProfile: { userId: string; displayName: string | null } | null = null;
    if (conv.assigned_to) {
      const { data: prof } = await supabase
        .from("profiles")
        .select("id, full_name, trade_name")
        .eq("id", conv.assigned_to)
        .maybeSingle();
      assignedProfile = {
        userId: conv.assigned_to,
        displayName: (prof?.trade_name || prof?.full_name) ?? null,
      };
    }

    // Perfis de todos os remetentes humanos (para exibir o nome em negrito nas mensagens).
    const senderIds = Array.from(
      new Set(
        (msgs ?? [])
          .map((m) => (m as { sender_user_id: string | null }).sender_user_id)
          .filter((v): v is string => !!v),
      ),
    );
    const senderProfiles: Record<string, { displayName: string | null }> = {};
    if (senderIds.length > 0) {
      const { data: profs } = await supabase
        .from("profiles")
        .select("id, full_name, trade_name")
        .in("id", senderIds);
      for (const p of profs ?? []) {
        // pessoa da equipe pelo nome dela (mockups ATD: "Arthur"), não pelo nome fantasia da empresa
        senderProfiles[p.id as string] = {
          displayName: ((p.full_name as string) || (p.trade_name as string)) ?? null,
        };
      }
    }

    // Nome do proprietário do imóvel (stakeholder) para exibir no cabeçalho.
    let propertyOwnerName: string | null = null;
    const ownerContactId =
      (conv.properties as { owner_contact_id?: string | null } | null)?.owner_contact_id ?? null;
    if (ownerContactId) {
      const { data: owner } = await supabase
        .from("property_owners")
        .select("name, trade_name")
        .eq("id", ownerContactId)
        .maybeSingle();
      const label = ((owner?.trade_name as string) || (owner?.name as string) || "").trim();
      propertyOwnerName = label || null;
    }

    return {
      conversation: isPreviewName(conv.guest_name) ? { ...conv, guest_name: null } : conv,
      messages: msgs ?? [],
      guestDetails,
      propertyOwnerName,
      claimRequester,
      assignedProfile,
      senderProfiles,
      reservationActive,
      guestNameByConversation,
      sessionByConversation: Object.fromEntries(
        Object.entries(sessionByConversation).filter(([id]) => conversationIds.has(id)),
      ),
    };
  });

// -------- Claim / assign to me (bloqueia se já está com outro atendente) --------

export const parseClaimHandoffConversation = parseHandoffConversationInput;
export const claimHandoffConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseClaimHandoffConversation)
  .handler(async ({ data, context }) => runClaimHandoffConversation(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runClaimHandoffConversation = createServerOnlyFn(async (data: ReturnType<typeof parseClaimHandoffConversation>, context: ScreenContext) => {
    const { supabase, userId } = context;
    await requireChatRespondForConversation(supabase, userId, data.conversationId);

    // Assumir sempre é permitido — se já pertence a outro, registra uma nota interna
    // avisando quem assumiu. A confirmação (popup) é feita no cliente.
    const { data: cur, error: readErr } = await supabase
      .from("property_chat_conversations")
      .select("assigned_to, status")
      .eq("id", data.conversationId)
      .maybeSingle();
    if (readErr) throw new Error(readErr.message);
    if (!cur) throw new Error("Conversa não encontrada.");
    const previousAssignee = cur.assigned_to as string | null;
    const takingOver = previousAssignee && previousAssignee !== userId;

    const { error } = await supabase
      .from("property_chat_conversations")
      .update({
        // ASSUMIR NÃO SILENCIA MAIS A IA (11/09/2026).
        //
        // Aqui era `ai_paused: true` — e como este é o único botão primário da
        // tela, a IA era calada ANTES de qualquer mensagem ser escrita, por
        // tempo indeterminado. Assumir passa a significar só o que a palavra
        // diz: este caso é meu. Silenciar a IA é outra decisão, e acontece
        // quando o atendente de fato fala direto (ver `sendHandoffMessage`).
        status: "assigned",
        assigned_to: userId,
        claim_requested_by: null,
        claim_requested_at: null,
      })
      .eq("id", data.conversationId);
    if (error) throw new Error(error.message);

    if (takingOver) {
      const { data: prof } = await supabase
        .from("profiles")
        .select("full_name, trade_name")
        .eq("id", userId)
        .maybeSingle();
      const who = (prof?.trade_name || prof?.full_name) ?? "Um membro da equipe";
      await supabase.from("property_chat_messages").insert({
        conversation_id: data.conversationId,
        role: "assistant",
        content: `↪ ${who} assumiu esta conversa.`,
        sender_type: "human",
        sender_user_id: userId,
        is_internal_note: true,
      });
    }
    return { ok: true };
  });


// -------- Solicitar acesso a uma conversa já assumida por outro --------

export const requestHandoffClaim = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseHandoffConversationInput)
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    // C0 (07/12/2026): pedir a conversa é ação de atendimento; antes só a RLS (sem `chat_respond`) decidia.
    await requireChatRespondForConversation(supabase, userId, data.conversationId);
    const { data: cur, error: readErr } = await supabase
      .from("property_chat_conversations")
      .select("assigned_to")
      .eq("id", data.conversationId)
      .maybeSingle();
    if (readErr) throw new Error(readErr.message);
    if (!cur) throw new Error("Conversa não encontrada.");
    if (!cur.assigned_to) throw new Error("Conversa livre — assuma diretamente.");
    if (cur.assigned_to === userId) return { ok: true, alreadyMine: true };

    const { error } = await supabase
      .from("property_chat_conversations")
      .update({ claim_requested_by: userId, claim_requested_at: new Date().toISOString() })
      .eq("id", data.conversationId);
    if (error) throw new Error(error.message);

    // Registra nota interna para o atendente atual visualizar o pedido.
    const { data: prof } = await supabase
      .from("profiles")
      .select("full_name, trade_name")
      .eq("id", userId)
      .maybeSingle();
    const who = (prof?.trade_name || prof?.full_name) ?? "Um membro da equipe";
    await supabase.from("property_chat_messages").insert({
      conversation_id: data.conversationId,
      role: "assistant",
      content: `🔔 ${who} solicitou acesso a esta conversa.`,
      sender_type: "human",
      sender_user_id: userId,
      is_internal_note: true,
    });
    return { ok: true };
  });

// -------- Transferir a conversa para outro membro (só quem está atendendo) --------

export const parseTransferHandoffConversation = parseHandoffTransferInput;
export const transferHandoffConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseTransferHandoffConversation)
  .handler(async ({ data, context }) => runTransferHandoffConversation(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runTransferHandoffConversation = createServerOnlyFn(async (data: ReturnType<typeof parseTransferHandoffConversation>, context: ScreenContext) => {
    const { supabase, userId } = context;
    const { data: cur, error: readErr } = await supabase
      .from("property_chat_conversations")
      .select("assigned_to, property_id, properties:property_id(owner_id)")
      .eq("id", data.conversationId)
      .maybeSingle();
    if (readErr) throw new Error(readErr.message);
    if (!cur) throw new Error("Conversa não encontrada.");
    const ownerId = ownerIdOfJoin(cur.properties);
    // C0 (07/12/2026): o AUTOR precisa de `chat_respond` e do plano (antes bastava ser o responsável atual)...
    await requireChatRespondForConversation(supabase, userId, data.conversationId, ownerId);
    if (cur.assigned_to !== userId) {
      throw new Error("Apenas o atendente responsável pode transferir esta conversa.");
    }
    // ...e o DESTINATÁRIO precisa ser da mesma conta, ativo, enxergar o imóvel e ter `chat_respond`.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { checkTransferTarget, TRANSFER_TARGET_ERRORS } =
      await import("@/lib/handoff-authz.server");
    const verdict = await checkTransferTarget(supabaseAdmin as unknown as SupabaseClient, {
      ownerId: ownerId as string,
      propertyId: String(cur.property_id ?? ""),
      toUserId: data.toUserId,
    });
    if (!verdict.ok) throw new Error(TRANSFER_TARGET_ERRORS[verdict.reason]);

    const { data: moved, error } = await supabase
      .from("property_chat_conversations")
      .update({
        assigned_to: data.toUserId,
        status: "assigned",
        ...pausePatch(),
        claim_requested_by: null,
        claim_requested_at: null,
      })
      .eq("id", data.conversationId)
      .select("id");
    if (error) throw new Error(error.message);
    if (!moved || moved.length === 0)
      throw new Error("Não foi possível transferir esta conversa. Nada foi alterado.");

    const { data: prof } = await supabase
      .from("profiles")
      .select("full_name, trade_name")
      .eq("id", data.toUserId)
      .maybeSingle();
    const who = (prof?.trade_name || prof?.full_name) ?? "outro membro";
    await supabase.from("property_chat_messages").insert({
      conversation_id: data.conversationId,
      role: "assistant",
      content: `🔁 Conversa transferida para ${who}.`,
      sender_type: "human",
      sender_user_id: userId,
      is_internal_note: true,
    });
    return { ok: true };
  });


// -------- Cancelar solicitação de acesso pendente (quem solicitou) --------

export const cancelHandoffClaimRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseHandoffConversationInput)
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    // C0 (07/12/2026): cancelar o pedido também é ação de atendimento (antes só a RLS decidia).
    await requireChatRespondForConversation(supabase, userId, data.conversationId);
    const { error } = await supabase
      .from("property_chat_conversations")
      .update({ claim_requested_by: null, claim_requested_at: null })
      .eq("id", data.conversationId)
      .eq("claim_requested_by", userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// -------- Release back to AI --------

export const parseReleaseHandoffConversation = parseHandoffConversationInput;
export const releaseHandoffConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseReleaseHandoffConversation)
  .handler(async ({ data, context }) => runReleaseHandoffConversation(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runReleaseHandoffConversation = createServerOnlyFn(async (data: ReturnType<typeof parseReleaseHandoffConversation>, context: ScreenContext) => {
    const { supabase, userId } = context;
    await requireChatRespondForConversation(supabase, userId, data.conversationId);
    const patch = {
      status: "ai" as const,
      assigned_to: null,
      ...resumePatch(),
      handoff_reason: null,
      handoff_at: null,
      handoff_urgency: null,
      claim_requested_by: null,
      claim_requested_at: null,
    };
    // Transição atômica (M7.5.23): de dois cliques simultâneos, só um encontra a conversa ainda com a equipe ou pausada
    // e ganha o direito de chamar a IA. Quem não ganha (segundo clique, conversa já encerrada) só devolve, como antes.
    const { data: released, error } = await supabase
      .from("property_chat_conversations")
      .update(patch)
      .eq("id", data.conversationId)
      .or("status.in.(needs_human,assigned),ai_paused.eq.true")
      .select("id");
    if (error) throw new Error(error.message);
    if (!released?.length) {
      const { error: again } = await supabase.from("property_chat_conversations").update(patch).eq("id", data.conversationId);
      if (again) throw new Error(again.message);
      return { ok: true };
    }
    // A IA continua o que ficou pendente (última fala do hóspede sem resposta). Nunca atrasa nem derruba a devolução.
    const { runInBackground } = await import("@/lib/background.server");
    const conversationId = data.conversationId;
    await runInBackground(async () => {
      const { resumeAfterRelease } = await import("@/lib/post-pause-sweep.server");
      await resumeAfterRelease(conversationId);
    });
    return { ok: true };
  });


// -------- Resolve --------

export const parseResolveHandoffConversation = parseHandoffConversationInput;
export const resolveHandoffConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseResolveHandoffConversation)
  .handler(async ({ data, context }) => runResolveHandoffConversation(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runResolveHandoffConversation = createServerOnlyFn(async (data: ReturnType<typeof parseResolveHandoffConversation>, context: ScreenContext) => {
    const { supabase, userId } = context;

    /* PERMISSÃO (11/09/2026). Esta era a ÚNICA função de conversa sem a
     * verificação — assumir, transferir e reabrir todas têm. Na prática,
     * qualquer usuário autenticado que enxergasse a conversa pela RLS podia
     * encerrá-la. Encerrar é uma ação de atendimento como as outras. */
    await requireChatRespondForConversation(supabase, userId, data.conversationId);

    const { error } = await supabase
      .from("property_chat_conversations")
      .update({
        status: "resolved",
        resolved_at: new Date().toISOString(),
        ...resumePatch(),
        claim_requested_by: null,
        claim_requested_at: null,
      })
      .eq("id", data.conversationId);
    if (error) throw new Error(error.message);
    // DECISÃO HUMANA (10/11/2026): conversa encerrada ⇒ a decisão pendente expira e libera o silêncio da IA
    {
      const { expirePendingDecisions } = await import("@/lib/guest-ai-decision.server");
      await expirePendingDecisions(data.conversationId);
    }
    // APRENDIZADO CONTÍNUO (10/11/2026): atendimento encerrado pela equipe ⇒ propõe candidatos `pending`
    // em segundo plano (desligado sem GUEST_AI_LEARNING_EXTRACTOR=on; nunca atrasa nem derruba o encerramento)
    if (process.env["GUEST_AI_LEARNING_EXTRACTOR"] === "on") {
      const { runInBackground } = await import("@/lib/background.server");
      const conversationId = data.conversationId;
      await runInBackground(async () => {
        const { learnFromResolvedConversation } = await import("@/lib/guest-ai-learning/extractor.server");
        await learnFromResolvedConversation(conversationId);
      });
    }
    return { ok: true };
  });


// -------- Reabrir conversa resolvida --------

export const parseReopenHandoffConversation = parseHandoffConversationInput;
export const reopenHandoffConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseReopenHandoffConversation)
  .handler(async ({ data, context }) => runReopenHandoffConversation(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runReopenHandoffConversation = createServerOnlyFn(async (data: ReturnType<typeof parseReopenHandoffConversation>, context: ScreenContext) => {
    const { supabase, userId } = context;
    await requireChatRespondForConversation(supabase, userId, data.conversationId);
    const { error } = await supabase
      .from("property_chat_conversations")
      .update({
        status: "assigned",
        assigned_to: userId,
        ...pausePatch(),
        resolved_at: null,
        last_message_at: new Date().toISOString(),
      })
      .eq("id", data.conversationId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });


// -------- Send a human/agent message --------

export const sendHandoffMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseHandoffSendInput)
  .handler(async ({ data, context }) => runSendHandoffMessage(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export async function runSendHandoffMessage(
  data: ReturnType<typeof parseHandoffSendInput>,
  context: { supabase: SupabaseClient; userId: string },
) {
    const { supabase, userId } = context;
    // núcleo único de envio humano (servidor)
    const { sendHumanMessageToConversation } = await import("@/lib/handoff-send.server");
    const sent = await sendHumanMessageToConversation(supabase, userId, data);
    // Chamado de ocorrência: a fala da equipe pode mostrar que o assunto foi resolvido (segundo plano).
    if (!data.internalNote) {
      const { triggerIncidentDetector } = await import("@/lib/guest-ai-incidents/detector.server");
      await triggerIncidentDetector({ conversationId: data.conversationId, trigger: "team", messageId: sent?.messageId ?? null });
      // SITUAÇÃO REGIONAL (26/11/2026): a fala da equipe pode descrever um problema da região ⇒ sugestão de marcar.
      const { runInBackground } = await import("@/lib/background.server");
      const sug = { conversationId: data.conversationId, messageId: sent?.messageId ?? null, text: data.content };
      await runInBackground(async () => {
        const { suggestRegionalFromTeamMessage } = await import("@/lib/regional-suggest.server");
        await suggestRegionalFromTeamMessage(sug);
      });
    }
    // AUTO-APRENDIZADO (10/11/2026; Dossiê dinâmico 02/12/2026): dado cadastral dito pela equipe vai ao Dossiê e dica
    // prática ao Documento Vivo (o anfitrião escrevendo direto no Airbnb segue o mesmo caminho, em channex-messages). Segundo plano: nunca atrasa nem derruba o envio. Nota interna não ensina nada.
    if (!data.internalNote && process.env["GUEST_AI_LEARNING_EXTRACTOR"] === "on") {
      const { runInBackground } = await import("@/lib/background.server");
      const input = { conversationId: data.conversationId, userId, content: data.content, messageId: sent?.messageId ?? null, channel: sent?.channel ?? null };
      await runInBackground(async () => {
        const { learnFromTeamMessage } = await import("@/lib/guest-ai-learning/silent.server");
        await learnFromTeamMessage(input);
      });
    }
    return { ok: true, messageId: sent?.messageId ?? null, channel: sent?.channel ?? null };
}

// -------- Edit / delete a staff message --------

/** Sessão da conversa, só quando a mensagem não traz o canal (registro antigo): define o destino pelo prefixo. */
async function conversationSessionId(
  supabase: SupabaseClient,
  conversationId: string,
  channel: string | null | undefined,
): Promise<string | null> {
  if ((channel ?? "").trim()) return null;
  const { data } = await supabase
    .from("property_chat_conversations")
    .select("guest_session_id")
    .eq("id", conversationId)
    .maybeSingle();
  return ((data as { guest_session_id?: string | null } | null)?.guest_session_id ?? null) || null;
}

export const parseEditHandoffMessage = (d: { conversationId: string; messageId: string; content: string }) => {
    if (!d?.conversationId || !d?.messageId) throw new Error("Mensagem inválida.");
    const content = (d.content ?? "").trim();
    if (!content) throw new Error("A mensagem não pode ficar vazia.");
    return {
      conversationId: d.conversationId,
      messageId: d.messageId,
      content: content.slice(0, 4000),
    };
  };
export const editHandoffMessage = createServerFn({ method: "POST" })
  .inputValidator(parseEditHandoffMessage)
  .middleware([requireSupabaseAuth])
  .handler(async ({ data, context }) => runEditHandoffMessage(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runEditHandoffMessage = createServerOnlyFn(async (data: ReturnType<typeof parseEditHandoffMessage>, context: ScreenContext) => {
    const { supabase, userId } = context;
    await requireChatRespondForConversation(supabase, userId, data.conversationId);

    const { data: msg } = await supabase
      .from("property_chat_messages")
      .select("id, sender_type, conversation_id, channel, is_internal_note")
      .eq("id", data.messageId)
      .maybeSingle();
    if (!msg || msg.conversation_id !== data.conversationId)
      throw new Error("Mensagem não encontrada.");
    if (msg.sender_type === "guest") throw new Error("Não é possível editar mensagens do hóspede.");
    // Canal de destino manda (Airbnb/WhatsApp não permitem editar depois do envio). Notas internas, sim.
    {
      const { messageActions, AIRBNB_IMMUTABLE_ERROR, WHATSAPP_NO_EDIT_ERROR } = await import(
        "@/lib/chat/message-actions"
      );
      const session = await conversationSessionId(supabase, data.conversationId, msg.channel);
      const actions = messageActions({
        channel: msg.channel,
        sessionId: session,
        isNote: !!msg.is_internal_note,
        isGuest: false,
      });
      if (!actions.edit)
        throw new Error(
          actions.destination === "airbnb" ? AIRBNB_IMMUTABLE_ERROR : WHATSAPP_NO_EDIT_ERROR,
        );
    }

    let content = data.content;
    try {
      const { data: propConv } = await supabase
        .from("property_chat_conversations")
        .select(
          "properties:property_id(slug, checkin_time, checkin_time_max, checkout_time, checkout_time_min, wifi_ssid, wifi_password, gate_code, lock_code, pin_code, address, host_name, host_phone, house_rules, checkin_instructions, checkout_instructions, gate_instructions, lock_instructions, marketplace_links)",
        )
        .eq("id", data.conversationId)
        .maybeSingle();
      const joined = propConv?.properties as
        Record<string, unknown> | Record<string, unknown>[] | null;
      const propRow = Array.isArray(joined) ? (joined[0] ?? null) : joined;
      const slug = (propRow?.slug as string | undefined) ?? null;
      const { expandInfoTags, expandTagsAsMarkdown } = await import("@/lib/guide-tags");
      content = expandInfoTags(content, propRow as never, { markdownLinks: true });
      if (slug) content = expandTagsAsMarkdown(content, { slug });
    } catch {
      /* silent — formatting failure preserves original message text */
    }

    const { error } = await supabase
      .from("property_chat_messages")
      .update({ content, edited_at: new Date().toISOString() })
      .eq("id", data.messageId)
      .eq("conversation_id", data.conversationId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });


export const parseDeleteHandoffMessage = (d: { conversationId: string; messageId: string }) => {
    if (!d?.conversationId || !d?.messageId) throw new Error("Mensagem inválida.");
    return { conversationId: d.conversationId, messageId: d.messageId };
  };
export const deleteHandoffMessage = createServerFn({ method: "POST" })
  .inputValidator(parseDeleteHandoffMessage)
  .middleware([requireSupabaseAuth])
  .handler(async ({ data, context }) => runDeleteHandoffMessage(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runDeleteHandoffMessage = createServerOnlyFn(async (data: ReturnType<typeof parseDeleteHandoffMessage>, context: ScreenContext) => {
    const { supabase, userId } = context;
    await requireChatRespondForConversation(supabase, userId, data.conversationId);
    const { data: msg } = await supabase
      .from("property_chat_messages")
      .select("id, sender_type, conversation_id, channel, is_internal_note")
      .eq("id", data.messageId)
      .maybeSingle();
    // Mensagem já apagada (clique duplo / reenvio): trata como sucesso em vez
    // de derrubar a tela com erro.
    if (!msg || msg.conversation_id !== data.conversationId)
      return { ok: true, alreadyDeleted: true };
    if (msg.sender_type === "guest") throw new Error("Não é possível apagar mensagens do hóspede.");
    // Canal de destino manda: Airbnb não permite apagar depois do envio. Qualquer atendente com permissão
    // de responder (conferida acima) apaga mensagens da equipe/IA nos canais que permitem; notas, sempre.
    {
      const { messageActions, AIRBNB_IMMUTABLE_ERROR } = await import("@/lib/chat/message-actions");
      const session = await conversationSessionId(supabase, data.conversationId, msg.channel);
      const actions = messageActions({
        channel: msg.channel,
        sessionId: session,
        isNote: !!msg.is_internal_note,
        isGuest: false,
      });
      if (!actions.delete) throw new Error(AIRBNB_IMMUTABLE_ERROR);
    }
    const { error } = await supabase
      .from("property_chat_messages")
      .delete()
      .eq("id", data.messageId)
      .eq("conversation_id", data.conversationId);
    if (error) throw new Error(error.message);
    // Mensagem da EQUIPE apagada ⇒ o que ela ensinou sai do Documento Vivo na hora (melhor esforço).
    if (msg.sender_type === "human") {
      try {
        const { closeLearningForDeletedMessage } = await import("@/lib/guest-ai-learning/silent.server");
        await closeLearningForDeletedMessage({ messageId: data.messageId, userId });
      } catch {
        /* silent — learning cleanup never blocks message deletion */
      }
    }
    // AUDITORIA (10/11/2026): mensagem da IA apagada pela equipe vira só uma MÉTRICA (evento sem o texto).
    // Mensagens são pontuais: nada disso gera regra, contra-exemplo ou aprendizado para o prompt.
    if (msg.sender_type === "ai") {
      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { logSystemEvent } = await import("@/lib/audit/events.server");
        const { data: conv } = await supabaseAdmin
          .from("property_chat_conversations")
          .select("property_id")
          .eq("id", data.conversationId)
          .maybeSingle();
        await logSystemEvent(supabaseAdmin, aiMessageDeletedEvent({
          userId,
          conversationId: data.conversationId,
          propertyId: (conv as { property_id?: string | null } | null)?.property_id ?? null,
          messageId: data.messageId,
          channel: msg.channel ?? null,
        }));
      } catch (e) {
        /* silent — audit failure never blocks message deletion */
        console.warn("[handoff] falha ao gravar auditoria de mensagem da IA apagada", e instanceof Error ? e.message : String(e));
      }
    }
    return { ok: true };
  });


/** Evento de auditoria da exclusão de mensagem da IA (sem conteúdo da mensagem). */
export function aiMessageDeletedEvent(i: {
  userId: string;
  conversationId: string;
  propertyId: string | null;
  messageId: string;
  channel: string | null;
}) {
  return {
    userId: i.userId,
    actorType: "USER" as const,
    actorId: i.userId,
    eventType: AI_MESSAGE_DELETED_EVENT,
    eventCategory: "AI_DECISION" as const,
    entityType: "property_chat_message",
    entityId: i.messageId,
    action: "delete",
    description: "Mensagem da IA apagada pela equipe",
    source: "handoff",
    channel: i.channel,
    conversationId: i.conversationId,
    propertyId: i.propertyId,
    metadata: { sender_type: "ai" },
    severity: "notice" as const,
    result: "success" as const,
  };
}
export const AI_MESSAGE_DELETED_EVENT = "ai_message_deleted_by_team";

// -------- Count of pending handoffs (for badge/dock) --------

export const parseCountPendingHandoffs = (i: unknown) => ({
    accountOwnerId:
      typeof (i as { accountOwnerId?: unknown })?.accountOwnerId === "string"
        ? (i as { accountOwnerId: string }).accountOwnerId
        : undefined,
  });
export const countPendingHandoffs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseCountPendingHandoffs)
  .handler(async ({ data, context }) => runCountPendingHandoffs(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runCountPendingHandoffs = createServerOnlyFn(async (data: ReturnType<typeof parseCountPendingHandoffs>, context: ScreenContext) => {
    try {
      const { supabase, userId } = context;
      // Mesmo isolamento da listagem: só imóveis da conta ativa.
      const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
      const accountId = await resolveAuthorizedAccountOwnerId(
        supabase,
        userId,
        data.accountOwnerId,
      );
      const { assertFeature } = await import("@/lib/plan-guard.server");
      await assertFeature(supabase, userId, "humanHandoff", { ownerId: accountId });
      await requireMemberPermission(supabase, userId, accountId, "chat_view");
      const { data: scopedProps } = await supabase
        .from("properties")
        .select("id")
        .eq("owner_id", accountId);
      const scopedPropIds = (scopedProps ?? []).map((p) => String(p.id));
      if (scopedPropIds.length === 0) return { count: 0, ids: [] as string[] };
      // Devolve também os IDs: o dock só alerta quando surge uma conversa ainda não vista,
      // nunca por simples oscilação do contador (rajada de webhooks).
      const { data: rows, count, error } = await supabase
        .from("property_chat_conversations")
        .select("id", { count: "exact" })
        .in("property_id", scopedPropIds)
        .eq("status", "needs_human")
        .limit(200);
      if (error) {
        console.error("countPendingHandoffs failed", error);
        return { count: 0, ids: [] as string[], error: error.message };
      }
      return { count: count ?? 0, ids: (rows ?? []).map((r) => String(r.id)) };
    } catch (error) {
      console.error("countPendingHandoffs crashed", error);
      return { count: 0, ids: [] as string[], error: "Não foi possível carregar o contador agora." };
    }
  });


// -------- Check whether current user has access to central de atendimento --------
// (Owner com assinatura ativa, ou membro ativo de tal owner)

export const getAtendimentoAccess = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => ({
    accountOwnerId:
      typeof (i as { accountOwnerId?: unknown } | undefined)?.accountOwnerId === "string"
        ? (i as { accountOwnerId: string }).accountOwnerId
        : undefined,
  }))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { PLAN_KEY } = await import("@/lib/billing/plan");
    // Admin do SaaS: acesso total (inclusive ao impersonar uma conta de cliente).
    const { data: isAdmin } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
    if (isAdmin === true) {
      return { allowed: true as const, as: "admin" as const, plan: PLAN_KEY };
    }
    const { resolveUserPlan } = await import("@/lib/plan-guard.server");
    // Conta ativa (impersonação): o plano consultado é o dela, desde que autorizada.
    let planOwnerId = userId;
    if (data.accountOwnerId && data.accountOwnerId !== userId) {
      const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
      planOwnerId = await resolveAuthorizedAccountOwnerId(supabase, userId, data.accountOwnerId);
    }
    const ownPlan = await resolveUserPlan(supabase, planOwnerId);
    if (ownPlan.hasAccess) {
      return {
        allowed: true as const,
        as: (planOwnerId === userId ? "owner" : "member") as "owner" | "member",
        plan: PLAN_KEY,
      };
    }
    // Membro? Verifica se algum owner ativo tem plano elegível.
    const { data: memberships } = await supabase
      .from("account_members")
      .select("owner_id, role, status")
      .eq("member_user_id", userId)
      .eq("status", "active");
    if (!memberships || memberships.length === 0) {
      return { allowed: false as const, as: null, plan: null };
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    for (const m of memberships) {
      const p = await resolveUserPlan(
        supabaseAdmin as unknown as typeof supabase,
        m.owner_id as string,
      );
      if (p.hasAccess) {
        return { allowed: true as const, as: "member" as const, plan: PLAN_KEY };
      }
    }
    return { allowed: false as const, as: null, plan: null };
  });

// -------- List transfer targets for a conversation (owner + active members) --------

export const parseListConversationTransferTargets = parseHandoffConversationInput;
export const listConversationTransferTargets = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseListConversationTransferTargets)
  .handler(async ({ data, context }) => runListConversationTransferTargets(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runListConversationTransferTargets = createServerOnlyFn(async (data: ReturnType<typeof parseListConversationTransferTargets>, context: ScreenContext) => {
    const { supabase, userId } = context;
    const { data: conv } = await supabase
      .from("property_chat_conversations")
      .select("id, property_id, properties:property_id(owner_id)")
      .eq("id", data.conversationId)
      .maybeSingle();
    const ownerId = ownerIdOfJoin(conv?.properties);
    if (!ownerId) return { targets: [] };
    // Security: only someone allowed to respond in this conversation may see the transfer list.
    await requireChatRespondForConversation(supabase, userId, data.conversationId, ownerId);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: members } = await supabaseAdmin
      .from("account_members")
      .select("member_user_id, role")
      .eq("owner_id", ownerId)
      .eq("status", "active");

    const ids = new Set<string>([
      ownerId,
      ...(members ?? []).map((m) => m.member_user_id as string),
    ]);
    ids.delete(userId); // sem transferir para si mesmo
    // C0 (07/12/2026): a lista mostra só quem o servidor aceita como destinatário (mesma regra da transferência).
    const { checkTransferTarget } = await import("@/lib/handoff-authz.server");
    const propertyId = String((conv as { property_id?: string | null } | null)?.property_id ?? "");
    for (const id of Array.from(ids)) {
      const v = await checkTransferTarget(supabaseAdmin as unknown as SupabaseClient, {
        ownerId,
        propertyId,
        toUserId: id,
      });
      if (!v.ok) ids.delete(id);
    }
    const idList = Array.from(ids);
    if (idList.length === 0) return { targets: [] };

    const { data: profs } = await supabaseAdmin
      .from("profiles")
      .select("id, full_name, trade_name")
      .in("id", idList);
    const nameById = new Map<string, string | null>();
    for (const p of profs ?? [])
      nameById.set(p.id as string, ((p.trade_name as string) || (p.full_name as string)) ?? null);

    const roleById = new Map<string, string>();
    roleById.set(ownerId, "owner");
    for (const m of members ?? []) roleById.set(m.member_user_id as string, m.role as string);

    return {
      targets: idList.map((id) => ({
        userId: id,
        displayName: nameById.get(id) ?? null,
        role: roleById.get(id) ?? "agent",
      })),
    };
  });


// -------- Resolve conversation for proactive contact from cards --------
// Given a property + optional phone/name/reservation, returns the most recent
// conversation that matches (via guide_section_events -> guest_session_id).
// The FloatingHandoffDock uses this to focus the correct conversation when a
// user clicks the chat entry on a dashboard/hospedes card.
export const resolveConversationForGuest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) => {
    const r = (raw ?? {}) as Record<string, unknown>;
    const propertyId = String(r.propertyId ?? "");
    if (!propertyId) throw new Error("propertyId obrigatório");
    return {
      propertyId,
      phone: (r.phone as string | null | undefined) ?? null,
      reservationCode: (r.reservationCode as string | null | undefined) ?? null,
      guestName: (r.guestName as string | null | undefined) ?? null,
    };
  })
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const onlyDigits = (s: string | null) => (s ?? "").replace(/\D+/g, "").replace(/^0+/, "");
    const phone = onlyDigits(data.phone);
    const nameNorm = (data.guestName ?? "").trim().toLowerCase();

    // Segurança: só busca eventos (via admin) de imóveis que o usuário enxerga.
    const { data: visibleProp } = await supabase
      .from("properties")
      .select("id")
      .eq("id", data.propertyId)
      .maybeSingle();
    if (!visibleProp) return { conversationId: null as string | null };

    const sessionIds = new Set<string>();
    if (phone || nameNorm) {
      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: events } = await supabaseAdmin.from("guide_section_events")
          .select("guest_session_id, guest_phone, guest_name, created_at")
          .eq("property_id", data.propertyId)
          .not("guest_session_id", "is", null)
          .order("created_at", { ascending: false })
          .limit(300);
        for (const e of (events ?? []) as Array<{
          guest_session_id: string | null;
          guest_phone: string | null;
          guest_name: string | null;
        }>) {
          if (!e.guest_session_id) continue;
          const pMatch = !!phone && onlyDigits(e.guest_phone) === phone;
          const nMatch = !!nameNorm && (e.guest_name ?? "").trim().toLowerCase() === nameNorm;
          if (pMatch || nMatch) sessionIds.add(e.guest_session_id);
        }
      } catch {
        /* silent — guest session lookup failure keeps matched sessions */
      }
    }

    const { data: convs } = await supabase
      .from("property_chat_conversations")
      .select("id, guest_session_id, guest_name, last_message_at, created_at")
      .eq("property_id", data.propertyId)
      .order("last_message_at", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false })
      .limit(50);
    const rows = (convs ?? []) as Array<{
      id: string;
      guest_session_id: string | null;
      guest_name: string | null;
    }>;
    if (rows.length === 0) return { conversationId: null as string | null };

    if (sessionIds.size > 0) {
      const bySess = rows.find((c) => c.guest_session_id && sessionIds.has(c.guest_session_id));
      if (bySess) return { conversationId: bySess.id };
    }
    if (nameNorm) {
      const byName = rows.find((c) => (c.guest_name ?? "").trim().toLowerCase() === nameNorm);
      if (byName) return { conversationId: byName.id };
    }
    return { conversationId: null as string | null };
  });
