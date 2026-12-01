/**
 * Eventos da plataforma que antes não tinham destino (01/12/2026): pedido de alteração, avaliações e erro de tarifa.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/handoff.server", () => ({
  getPropertyNotifiableUsers: vi.fn(async () => ["u1"]),
  sendHandoffPush: vi.fn(async () => ({ sent: 1, failed: 0 })),
}));
vi.mock("@/lib/saas-admin-push.server", () => ({ notifySaasAdmins: vi.fn(async () => ({ sent: 1, failed: 0 })) }));

import { alterationRequestNote, reviewEntryOf } from "@/lib/channex-platform-events";
import {
  alertRateError,
  applyAlterationRequest,
  applyReviewWebhook,
  syncPendingPlatformEvents,
} from "@/lib/channex-platform-events.server";
import { sendHandoffPush } from "@/lib/handoff.server";
import { notifySaasAdmins } from "@/lib/saas-admin-push.server";

type Row = Record<string, unknown>;

/** Banco falso em memória: tabelas como listas, filtros eq/neq/like/in/gte/contains/limit/order. */
function fakeDb(tables: Record<string, Row[]>) {
  const admin = {
    from(table: string) {
      tables[table] ??= [];
      const rows = tables[table]!;
      const filters: Array<(r: Row) => boolean> = [];
      let patch: Row | null = null;
      let lim = Infinity;
      const get = (r: Row, c: string) => {
        if (c.includes("->>")) {
          const [a, b] = c.split("->>");
          return (r[a!] as Row | null)?.[b!];
        }
        return r[c];
      };
      const run = () => rows.filter((r) => filters.every((f) => f(r))).slice(0, lim);
      const q: Record<string, unknown> = {
        select: () => q,
        update: (p: Row) => ((patch = p), q),
        insert: async (r: Row) => (rows.push({ created_at: new Date().toISOString(), ...r }), { error: null }),
        eq: (c: string, v: unknown) => (filters.push((r) => get(r, c) === v), q),
        neq: (c: string, v: unknown) => (filters.push((r) => get(r, c) !== v), q),
        like: (c: string, v: string) => (filters.push((r) => String(get(r, c) ?? "").startsWith(v.replace("%", ""))), q),
        in: (c: string, v: unknown[]) => (filters.push((r) => v.includes(get(r, c))), q),
        gte: (c: string, v: string) => (filters.push((r) => String(get(r, c) ?? "") >= v), q),
        contains: (c: string, v: Row) =>
          (filters.push((r) => Object.entries(v).every(([k, x]) => (r[c] as Row | null)?.[k] === x)), q),
        order: () => q,
        limit: (n: number) => ((lim = n), q),
        maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
        then(resolve: (v: unknown) => void) {
          if (patch) {
            for (const r of run()) Object.assign(r, patch);
            resolve({ error: null });
          } else resolve({ data: run(), error: null });
        },
      };
      return q;
    },
  };
  return { admin, tables };
}

const reservation = (over: Row = {}): Row => ({
  id: "r1",
  source: "channex",
  external_uid: "b1",
  property_id: "p1",
  checkin_date: "2099-12-10",
  checkout_date: "2099-12-12",
  occupancy: { adults: 2, children: 0, infants: 0 },
  guest_hint: "Ana",
  ota_reviews: null,
  ...over,
});

describe("pedido de alteração da reserva", () => {
  it("texto: só o que muda (datas, hóspedes), sem valores; resolvido tem texto próprio", () => {
    const cur = { checkin: "2099-12-10", checkout: "2099-12-12", occupancy: { adults: 2 } };
    expect(alterationRequestNote(cur, { arrival_date: "2099-12-11", departure_date: "2099-12-14", occ_adults: 3, total_payout: 900 }, false)).toBe(
      "Pedido de alteração da reserva enviado pelo Airbnb, aguardando o anfitrião aceitar ou recusar na plataforma: entrada 10/12/2099 → 11/12/2099; saída 12/12/2099 → 14/12/2099; hóspedes 2 → 3.",
    );
    expect(alterationRequestNote(cur, { arrival_date: "2099-12-10" }, false)).toBe(
      "Pedido de alteração da reserva enviado pelo Airbnb, aguardando o anfitrião aceitar ou recusar na plataforma.",
    );
    expect(alterationRequestNote(cur, {}, true)).toBe("Pedido de alteração da reserva resolvido no Airbnb.");
  });

  it("registra na conversa da reserva, encaminha à equipe com push e não repete o mesmo registro", async () => {
    const { admin, tables } = fakeDb({
      property_reservations: [reservation()],
      property_chat_conversations: [{ id: "c1", reservation_id: "r1", guest_session_id: "airbnb:t1", status: "ai", guest_name: "Ana" }],
      property_chat_messages: [],
      properties: [{ id: "p1", name: "Studio 101" }],
    });
    const payload = { event: "alteration_request", payload: { id: "a1", resolved: false, bms: { booking_id: "b1", departure_date: "2099-12-13" } } };
    expect(await applyAlterationRequest(admin, payload)).toBe("noted");
    expect(tables["property_chat_messages"]).toHaveLength(1);
    expect(tables["property_chat_messages"]![0]).toMatchObject({ sender_type: "system", channel: "airbnb" });
    expect(String(tables["property_chat_messages"]![0]!["content"])).toContain("saída 12/12/2099 → 13/12/2099");
    expect(tables["property_chat_conversations"]![0]).toMatchObject({ status: "needs_human" });
    expect(sendHandoffPush).toHaveBeenCalledTimes(1);
    expect(await applyAlterationRequest(admin, payload)).toBe("skipped");
    expect(tables["property_chat_messages"]).toHaveLength(1);
  });

  it("conversa já assumida por alguém não é rebaixada; estadia encerrada ou reserva desconhecida ⇒ nada", async () => {
    const { admin, tables } = fakeDb({
      property_reservations: [reservation()],
      property_chat_conversations: [{ id: "c1", reservation_id: "r1", guest_session_id: "airbnb:t1", status: "assigned" }],
      property_chat_messages: [],
      properties: [],
    });
    await applyAlterationRequest(admin, { payload: { bms: { booking_id: "b1", occ_adults: 4 } } }, new Date("2099-12-01T12:00:00Z"));
    expect(tables["property_chat_conversations"]![0]!["status"]).toBe("assigned");
    expect(await applyAlterationRequest(admin, { payload: { bms: { booking_id: "b1", occ_adults: 5 } } }, new Date("2100-01-01T12:00:00Z"))).toBe("skipped");
    expect(await applyAlterationRequest(admin, { payload: { bms: { booking_id: "zz" } } })).toBe("skipped");
  });
});

const reviewPayload = (over: Row = {}, meta: Row = {}) => ({
  event: "review",
  payload: {
    id: "rev1",
    booking_id: "b1",
    content: "Public review: Lugar ótimo\nPrivate feedback: faltou toalha",
    overall_score: 9.5,
    scores: [{ category: "clean", score: 10 }],
    reply: { reply: "Obrigado!" },
    ota_meta: { reviewer_role: "guest", public_review: "Lugar ótimo", private_feedback: "faltou toalha", submitted_at: "2099-12-13T10:00:00Z", hidden: false },
    ...over,
    ...(Object.keys(meta).length ? { ota_meta: { reviewer_role: "guest", submitted_at: "2099-12-13T10:00:00Z", ...meta } } : {}),
  },
});

describe("avaliações", () => {
  it("entrada guarda tudo (privado incluído, objeto completo) e separa o texto do anúncio", () => {
    const e = reviewEntryOf(reviewPayload().payload as Row)!;
    expect(e).toMatchObject({ id: "rev1", reviewer_role: "guest", overall_score: 9.5, private_feedback: "faltou toalha", public_review: "Lugar ótimo", reply: "Obrigado!", hidden: false });
    expect(e.raw).toMatchObject({ booking_id: "b1" });
  });

  it("liga à reserva e atualiza as avaliações do anúncio (Dossiê) sem duplicar", async () => {
    const { admin, tables } = fakeDb({
      property_reservations: [reservation()],
      property_listing_raw_data: [{ property_id: "p1", normalized: { reviews: [{ id: "old", content: "x", received_at: "2099-01-01" }], other: 1 } }],
    });
    expect(await applyReviewWebhook(admin, reviewPayload())).toBe("linked");
    expect(await applyReviewWebhook(admin, reviewPayload())).toBe("linked");
    const r = tables["property_reservations"]![0]!;
    expect(Object.keys(r["ota_reviews"] as Row)).toEqual(["rev1"]);
    const n = tables["property_listing_raw_data"]![0]!["normalized"] as { reviews: Row[]; other: number };
    expect(n.other).toBe(1);
    expect(n.reviews.map((x) => x["id"])).toEqual(["rev1", "old"]);
    expect(n.reviews[0]).toMatchObject({ score: 9.5, reply: "Obrigado!" });
  });

  it("avaliação do ANFITRIÃO sobre o hóspede ou oculta: só na reserva, nunca no anúncio", async () => {
    const { admin, tables } = fakeDb({
      property_reservations: [reservation()],
      property_listing_raw_data: [{ property_id: "p1", normalized: { reviews: [] } }],
    });
    await applyReviewWebhook(admin, reviewPayload({ id: "h1" }, { reviewer_role: "host", public_review: "Hóspede exemplar" }));
    await applyReviewWebhook(admin, reviewPayload({ id: "g2", is_hidden: true }));
    expect(Object.keys(tables["property_reservations"]![0]!["ota_reviews"] as Row).sort()).toEqual(["g2", "h1"]);
    expect((tables["property_listing_raw_data"]![0]!["normalized"] as { reviews: Row[] }).reviews).toEqual([]);
  });

  it("autocura reaplica avaliações de webhook que ainda não estão na reserva", async () => {
    const { admin, tables } = fakeDb({
      property_reservations: [reservation()],
      property_listing_raw_data: [{ property_id: "p1", normalized: {} }],
      channex_raw_records: [
        { entity_type: "webhook:review", payload: reviewPayload(), first_seen_at: "2099-12-13" },
        { entity_type: "webhook:published_review", payload: reviewPayload({ id: "rev2" }), first_seen_at: "2099-12-14" },
      ],
    });
    expect(await syncPendingPlatformEvents(admin)).toEqual({ reviews: 2 });
    expect(await syncPendingPlatformEvents(admin)).toEqual({ reviews: 0 });
    expect(Object.keys(tables["property_reservations"]![0]!["ota_reviews"] as Row).sort()).toEqual(["rev1", "rev2"]);
  });
});

describe("erro de tarifa no canal", () => {
  it("alerta + push aos administradores, no máximo um por imóvel e tipo a cada 6 h", async () => {
    const { admin, tables } = fakeDb({ ai_alerts: [], channex_raw_records: [] });
    const payload = { event: "rate_error", payload: { error_type: "price_too_low", property_id: "cx1" } };
    expect(await alertRateError(admin, payload)).toBe(true);
    expect(await alertRateError(admin, payload)).toBe(false);
    expect(await alertRateError(admin, { payload: { error_type: "price_too_low", property_id: "cx2" } })).toBe(true);
    expect(tables["ai_alerts"]).toHaveLength(2);
    expect(tables["ai_alerts"]![0]).toMatchObject({ kind: "channex_rate_error_price_too_low", severity: "warning" });
    expect(notifySaasAdmins).toHaveBeenCalledTimes(2);
  });
});
