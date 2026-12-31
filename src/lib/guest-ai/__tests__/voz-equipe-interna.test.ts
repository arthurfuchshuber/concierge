import { describe, expect, it } from "vitest";
import { alterationRequestNote } from "@/lib/channex-platform-events";

/** Voz única da IA de atendimento (06/12/2026, caso Pedro · Studio 102): nada de "anfitrião" como terceiro. */
describe("nota de sistema do pedido de alteração", () => {
  it("fala em nossa equipe interna, nunca no anfitrião", () => {
    const note = alterationRequestNote({ checkin: null, checkout: null, occupancy: null }, {}, false);
    expect(note).toMatch(/^Pedido de alteração da reserva enviado pelo Airbnb, em análise por nossa equipe interna na plataforma/);
    expect(note).not.toMatch(/anfitri/i);
  });
});
