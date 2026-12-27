/**
 * PUSHES DE RESERVA (titular, 04/12/2026) — formato puro e testável. Tabela aprovada na diretiva:
 *  título padronizado; corpo com o imóvel numa linha (34 caracteres, `truncateLine`) e, abaixo, os detalhes
 *  operacionais; tag única por evento (o sistema operacional substitui, não duplica); clique leva à tela certa.
 * Proprietário nunca aparece (regra dos pushes de 07/11/2026). Mensagem comum de hóspede conduzida pela IA não gera
 * push: isso continua só no handoff (`handoff.server.ts`).
 */
import type { PushPayload } from "@/lib/push.server";
import { truncateLine } from "@/lib/push-format";
import { formatStayRange } from "@/lib/stay-range";

export type BookingEvent =
  | { kind: "new"; reservationId: string; guest: string | null; checkin: string; checkout: string; /** Líquido total da reserva (`noticeTotal`), nunca a parte de um só. */ amount: number | null; currency: string | null }
  | { kind: "request"; code: string; conversationId: string | null; guest: string | null; checkin: string; checkout: string }
  | { kind: "accepted"; code: string; guest: string | null; checkin: string; checkout: string }
  | { kind: "declined"; code: string; conversationId: string | null; guest: string | null; checkin: string; checkout: string }
  | { kind: "cancelled"; reservationId: string; guest: string | null; checkin: string; checkout: string }
  | {
      kind: "changed";
      reservationId: string;
      guest: string | null;
      before: { checkin: string; checkout: string; guests: number | null };
      after: { checkin: string; checkout: string; guests: number | null };
      at: number;
    };

const guestOf = (g: string | null | undefined) => (g ?? "").replace(/\s+/g, " ").trim() || "Hóspede";

/** "R$ 318,07" (BRL); outra moeda ⇒ código + valor; sem valor ⇒ null. */
export function formatMoney(amount: number | null | undefined, currency: string | null | undefined): string | null {
  if (typeof amount !== "number" || !Number.isFinite(amount)) return null;
  const v = amount.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const c = (currency ?? "BRL").toUpperCase();
  return c === "BRL" ? `R$ ${v}` : `${c} ${v}`;
}

const conversationUrl = (id: string | null) => (id ? `/admin/atendimento?conv=${id}` : "/admin/atendimento");

export function bookingPush(propertyName: string | null, ev: BookingEvent): PushPayload {
  const line1 = truncateLine(propertyName || "Imóvel");
  const range = (a: string, b: string) => formatStayRange(a, b);
  const body = (line2: string) => `${line1}\n${line2}`;
  switch (ev.kind) {
    case "new": {
      const money = formatMoney(ev.amount, ev.currency);
      return {
        title: "Nova Reserva no Airbnb",
        body: body([`Hóspede: ${guestOf(ev.guest)}`, range(ev.checkin, ev.checkout), money].filter(Boolean).join(" • ")),
        data: { url: "/admin/dashboard?janela=checkins", tag: `booking:new:${ev.reservationId}` },
      };
    }
    case "request":
      return {
        title: "Pedido de Reserva Pendente",
        body: body(`${guestOf(ev.guest)} • ${range(ev.checkin, ev.checkout)} • Aguarda aprovação`),
        data: { url: conversationUrl(ev.conversationId), tag: `booking:request:${ev.code}`, ...(ev.conversationId ? { conversationId: ev.conversationId } : {}) },
      };
    case "accepted":
      return {
        title: "Pedido de Reserva Aceito",
        body: body(`${guestOf(ev.guest)} • ${range(ev.checkin, ev.checkout)} • Confirmada`),
        data: { url: "/admin/dashboard?janela=checkins", tag: `booking:accepted:${ev.code}` },
      };
    case "declined":
      return {
        title: "Pedido de Reserva Recusado",
        body: body(`${guestOf(ev.guest)} • ${range(ev.checkin, ev.checkout)}`),
        data: { url: conversationUrl(ev.conversationId), tag: `booking:declined:${ev.code}`, ...(ev.conversationId ? { conversationId: ev.conversationId } : {}) },
      };
    case "cancelled":
      return {
        title: "Reserva Cancelada no Airbnb",
        body: body(`Hóspede: ${guestOf(ev.guest)} • ${range(ev.checkin, ev.checkout)} • Datas liberadas`),
        data: { url: "/admin/dashboard", tag: `booking:cancelled:${ev.reservationId}` },
      };
    case "changed": {
      const parts: string[] = [];
      if (ev.before.checkin !== ev.after.checkin || ev.before.checkout !== ev.after.checkout)
        parts.push(`De: ${range(ev.before.checkin, ev.before.checkout)} → Para: ${range(ev.after.checkin, ev.after.checkout)}`);
      if (ev.before.guests !== ev.after.guests && ev.after.guests !== null)
        parts.push(`${ev.before.guests ?? "?"} → ${ev.after.guests} ${ev.after.guests === 1 ? "hóspede" : "hóspedes"}`);
      return {
        title: "Reserva Alterada no Airbnb",
        body: body([`Hóspede: ${guestOf(ev.guest)}`, ...parts].join(" • ")),
        data: { url: "/admin/dashboard", tag: `booking:changed:${ev.reservationId}:${ev.at}` },
      };
    }
  }
}

/** Total de pessoas de uma ocupação da Channex ({ adults, children, infants }); sem dado ⇒ null. */
export function occupancyTotal(o: unknown): number | null {
  if (!o || typeof o !== "object") return null;
  const r = o as Record<string, unknown>;
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : Number(v) || 0);
  const total = n(r["adults"]) + n(r["children"]);
  return total > 0 ? total : null;
}
