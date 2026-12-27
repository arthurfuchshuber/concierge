import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bookingPush, formatMoney, occupancyTotal } from "@/lib/booking-notifications";
import { PUSH_LINE_MAX } from "@/lib/push-format";

const LONG = "Casa Charmosa Próx. a Avenida das Cataratas";
const line1 = (body: string) => body.split("\n")[0]!;

describe("pushes de reserva — formato", () => {
  it("Nova Reserva: título, imóvel em 34 caracteres, hóspede • datas • valor, tag e destino", () => {
    const p = bookingPush(LONG, { kind: "new", reservationId: "r1", guest: "Viviane Exemplo", checkin: "2026-12-04", checkout: "2026-12-06", amount: 544.7, currency: "BRL" });
    expect(p.title).toBe("Nova Reserva no Airbnb");
    expect(line1(p.body).length).toBeLessThanOrEqual(PUSH_LINE_MAX);
    expect(line1(p.body).endsWith("…")).toBe(true);
    expect(p.body.split("\n")[1]).toBe("Hóspede: Viviane Exemplo • 4–6 de dez. • R$ 544,70");
    expect(p.data).toEqual({ url: "/admin/dashboard?janela=checkins", tag: "booking:new:r1" });
  });
  it("Pedido Pendente: aguarda aprovação, abre a conversa", () => {
    const p = bookingPush("Suíte", { kind: "request", code: "HMTESTE006", conversationId: "c1", guest: "Marcelo", checkin: "2026-12-09", checkout: "2026-12-11" });
    expect(p.title).toBe("Pedido de Reserva Pendente");
    expect(p.body).toBe("Suíte\nMarcelo • 9–11 de dez. • Aguarda aprovação");
    expect(p.data).toEqual({ url: "/admin/atendimento?conv=c1", tag: "booking:request:HMTESTE006", conversationId: "c1" });
  });
  it("Pedido Aceito e Recusado", () => {
    const a = bookingPush("Suíte", { kind: "accepted", code: "X", guest: "Marcelo", checkin: "2026-12-09", checkout: "2026-12-11" });
    expect([a.title, a.body.split("\n")[1], a.data?.tag, a.data?.url]).toEqual(["Pedido de Reserva Aceito", "Marcelo • 9–11 de dez. • Confirmada", "booking:accepted:X", "/admin/dashboard?janela=checkins"]);
    const d = bookingPush("Suíte", { kind: "declined", code: "X", conversationId: null, guest: null, checkin: "2026-11-28", checkout: "2026-12-02" });
    expect([d.title, d.body.split("\n")[1], d.data?.tag, d.data?.url]).toEqual(["Pedido de Reserva Recusado", "Hóspede • 28 de nov. – 2 de dez.", "booking:declined:X", "/admin/atendimento"]);
  });
  it("Cancelada e Alterada", () => {
    const c = bookingPush("Suíte", { kind: "cancelled", reservationId: "r2", guest: "Ana", checkin: "2026-12-04", checkout: "2026-12-06" });
    expect([c.title, c.body.split("\n")[1], c.data?.tag]).toEqual(["Reserva Cancelada no Airbnb", "Hóspede: Ana • 4–6 de dez. • Datas liberadas", "booking:cancelled:r2"]);
    const m = bookingPush("Suíte", {
      kind: "changed",
      reservationId: "r3",
      guest: "Ana",
      before: { checkin: "2026-12-04", checkout: "2026-12-06", guests: 2 },
      after: { checkin: "2026-12-05", checkout: "2026-12-08", guests: 3 },
      at: 1700000000000,
    });
    expect(m.title).toBe("Reserva Alterada no Airbnb");
    expect(m.body.split("\n")[1]).toBe("Hóspede: Ana • De: 4–6 de dez. → Para: 5–8 de dez. • 2 → 3 hóspedes");
    expect(m.data?.tag).toBe("booking:changed:r3:1700000000000");
  });
  it("valor e ocupação", () => {
    expect(formatMoney(1746.64, "BRL")).toBe("R$ 1.746,64");
    expect(formatMoney(10, "usd")).toBe("USD 10,00");
    expect(formatMoney(null, "BRL")).toBeNull();
    expect(occupancyTotal({ adults: 2, children: 2, infants: 1 })).toBe(4);
    expect(occupancyTotal(null)).toBeNull();
  });
  it("nunca cita proprietário", () => {
    const p = bookingPush(LONG, { kind: "new", reservationId: "r", guest: "X", checkin: "2026-12-04", checkout: "2026-12-06", amount: 1, currency: "BRL" });
    expect(p.body).not.toMatch(/Propriet|Pr:/);
  });
});

describe("roteamento e invariantes", () => {
  const src = readFileSync("src/lib/channex-webhook.server.ts", "utf8");
  it("pedido, aceite e recusa têm destino próprio (não caem na releitura genérica de entidades)", () => {
    expect(src).toMatch(/evento === "reservation_request" \|\| evento === "accepted_reservation" \|\| evento === "declined_reservation"/);
    expect(src).toMatch(/await aplicarPedidoDeReserva\(supabaseAdmin, evento, item\.payload\)/);
  });
  it("nova/cancelada/alterada saem da gravação da reserva, só diante de mudança real", () => {
    expect(src).toMatch(/kind: "new"/);
    expect(src).toMatch(/kind: "cancelled"/);
    expect(src).toMatch(/kind: "changed"/);
    expect(src).toMatch(/requestAlreadyAccepted/);
  });
  it("todo valor mostrado é o líquido total (anfitrião + coanfitrião): push, calendário e janela da reserva", () => {
    expect(src).toMatch(/kind: "new",[^\n]*amount: noticeTotal\(completo\)/);
    expect(readFileSync("src/lib/dashboard.functions.ts", "utf8")).toMatch(/amount: r\.net_total \?\? null/);
    const journey = readFileSync("src/lib/reservation-journey.functions.ts", "utf8");
    expect(journey).toMatch(/Number\(payout\.net_total\)/);
    expect(journey).not.toMatch(/payout\.amount/);
  });
  it("mensagem comum do hóspede continua sem push (só handoff ou IA desligada/pausada)", () => {
    const msgs = readFileSync("src/lib/channex-messages.server.ts", "utf8");
    expect(msgs).not.toMatch(/notifyBookingEvent|booking-notifications/);
  });
});
