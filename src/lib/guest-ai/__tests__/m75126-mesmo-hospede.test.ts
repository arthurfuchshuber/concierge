/** M7.5.126: conversas do MESMO hóspede em outras reservas, só com identidade comprovada. */
import { describe, expect, it } from "vitest";
import { fetchSameGuestHistory } from "@/lib/guest-ai/data/same-guest.server";
import { issue } from "@/lib/guest-ai/trust";
import type { ValidatedTurn } from "@/lib/guest-ai/types";

type Row = Record<string, unknown>;
const turn = (over: Record<string, unknown> = {}) =>
  issue("turn", { surface: "airbnb", conversationId: "agora", messageId: "m", propertyId: "p1", tenantId: "conta", guestSessionId: "airbnb:1", conversationStatus: "ai", reservationId: "r-agora", guestName: "Ana", messageCreatedAt: null, ...over }) as ValidatedTurn;
const msg = (id: string, conversation_id: string, content: string, sender_type = "guest"): Row => ({ id, conversation_id, content, sender_type, role: sender_type === "guest" ? "user" : "assistant", created_at: "2026-11-02T10:00:00Z", is_internal_note: false, delivery_status: null });
const data = (ota: string | null): Record<string, Row[]> => ({
  properties: [{ id: "p1", owner_id: "conta", name: "Studio 105" }, { id: "p2", owner_id: "conta", name: "Casa Aconchegante", lock_code: "Girassol77" }],
  property_reservations: [
    { id: "r-agora", property_id: "p1", ota_guest_id: ota, "guest_contacts->>ota_guest_id": ota },
    { id: "r-antes", property_id: "p2", "guest_contacts->>ota_guest_id": ota },
    { id: "r-outro", property_id: "p2", "guest_contacts->>ota_guest_id": "airbnb:999" },
  ],
  property_chat_conversations: [{ id: "antes", property_id: "p2", reservation_id: "r-antes" }, { id: "outro", property_id: "p2", reservation_id: "r-outro" }],
  property_chat_messages: [
    msg("1", "antes", "O chuveiro demorou a esquentar."),
    msg("2", "antes", "A senha da porta é Girassol77.", "human"),
    msg("3", "antes", "Trocamos a resistência.", "human"),
    msg("4", "outro", "Sou outra pessoa."),
    msg("5", "antes", "Aviso automático do canal.", "system"),
    msg("6", "antes", "Origem desconhecida.", "robo"),
  ],
  property_playbook_entries: [],
});
function db(ota: string | null, fail?: string, all = data(ota)) {
  return {
    from(t: string) {
      let rows = all[t] ?? [];
      const error = t === fail ? { message: "x" } : null;
      const q: Record<string, unknown> = {};
      const same = () => q;
      Object.assign(q, {
        select: same, order: same, like: same, limit: same, is: same,
        eq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] === v)), q),
        in: (c: string, v: unknown[]) => ((rows = rows.filter((r) => v.includes(r[c]))), q),
        maybeSingle: async () => ({ data: error ? null : (rows[0] ?? null), error }),
        then: (res: (v: unknown) => unknown) => res({ data: error ? null : [...rows].reverse(), error }),
      });
      return q;
    },
  } as never;
}
const read = (ota: string | null, t = turn(), fail?: string) => fetchSameGuestHistory(t, { db: db(ota, fail) });

describe("M7.5.126 conversas do mesmo hóspede", () => {
  it("traz o que a própria pessoa viveu em outra acomodação, sem senha e sem a conversa de outros", async () => {
    const r = await read("airbnb:1");
    const text = JSON.stringify(r);
    expect(text).toContain("chuveiro");
    expect(text).toContain("resistência");
    expect(text).toContain("Casa Aconchegante");
    expect(text).not.toContain("Girassol77");
    expect(text).not.toContain("outra pessoa");
    expect(text).not.toContain("Aviso automático");
    expect(text).not.toContain("Origem desconhecida");
    expect(r).toMatchObject({ partial: false });
  });
  it("sem conta da plataforma, sem reserva ou acompanhante no WhatsApp: nada", async () => {
    expect(await read(null)).toEqual({ status: "sem_identidade" });
    expect(await read("airbnb:1", turn({ reservationId: null }))).toEqual({ status: "sem_identidade" });
    expect(await read("airbnb:1", turn({ surface: "whatsapp", guestSessionId: "wa:5545999990000" }))).toEqual({ status: "sem_identidade" });
  });
  it("teto de estadias batido é declarado como leitura incompleta", async () => {
    const all = data("airbnb:1");
    for (let i = 0; i < 13; i += 1) all["property_reservations"]!.push({ id: `x${i}`, property_id: "p2", "guest_contacts->>ota_guest_id": "airbnb:1" });
    expect(await fetchSameGuestHistory(turn(), { db: db("airbnb:1", undefined, all) })).toMatchObject({ partial: true });
  });
  it.each([
    ["unidades", "properties", 300, (i: number) => ({ id: `u${i}`, owner_id: "conta", name: `Unidade ${i}` })],
    ["conversas", "property_chat_conversations", 24, (i: number) => ({ id: `c${i}`, property_id: "p2", reservation_id: "r-antes" })],
    ["mensagens", "property_chat_messages", 60, (i: number) => msg(`m${i}`, "antes", `Recado ${i}.`)],
  ])("teto de %s batido é declarado como leitura incompleta", async (_n, table, cap, make) => {
    const all = data("airbnb:1");
    for (let i = 0; i <= cap; i += 1) all[table]!.push(make(i));
    expect(await fetchSameGuestHistory(turn(), { db: db("airbnb:1", undefined, all) })).toMatchObject({ status: "found", partial: true });
  });
  it("a resposta pública que a nossa IA deu entra como nossa", async () => {
    const all = data("airbnb:1");
    all["property_chat_messages"]!.push(msg("7", "antes", "Pode usar o ventilador do quarto.", "ai"));
    const r = await fetchSameGuestHistory(turn(), { db: db("airbnb:1", undefined, all) });
    expect(r).toMatchObject({ messages: expect.arrayContaining([expect.objectContaining({ who: "nos", text: "Pode usar o ventilador do quarto." })]) });
  });
  it("sem conferir as senhas, o texto não sai", async () => {
    expect(await read("airbnb:1", turn(), "property_playbook_entries")).toMatchObject({ messages: [] });
  });
});
