/**
 * M7.1-OPS-01 · o prazo do turno é UM SÓ para os canais (guia e Airbnb). Incidente de 22/12/2026: o chat do guia
 * ficava com teto de 30 s e o Airbnb de 95 s (produção, 14 dias: guia 4 de 13 turnos falharam por tempo; Airbnb 0 de 364).
 * Sem IA e sem rede: o relógio é falso e a geração nunca termina.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { requestGuestAiReply } from "@/lib/guest-ai/slot.server";
import { LONG_TURN } from "@/lib/guest-ai/turn/contracts";

const SRC = path.resolve(__dirname, "../..");
const read = (f: string) => readFileSync(path.join(SRC, f), "utf8");

const realWait = ((st) => (ms: number) => new Promise<void>((r) => st(r, ms)))(globalThis.setTimeout);

describe("o prazo de turno longo vale para o guia como para o Airbnb", () => {
  it("fronteira: as duas rotas chamam requestGuestAiReply com longTurn", () => {
    const guide = read("routes/api/public/guide-chat.ts");
    const call = guide.slice(guide.indexOf("requestGuestAiReply({"), guide.indexOf("requestGuestAiReply({") + 700);
    expect(call).toMatch(/surface: "guide_chat"/);
    expect(call).toMatch(/^\s*longTurn: true,/m);
    const airbnb = read("lib/channex-messages.server.ts");
    const aCall = airbnb.slice(airbnb.indexOf("requestGuestAiReply({"), airbnb.indexOf("requestGuestAiReply({") + 500);
    expect(aCall).toMatch(/^\s*longTurn: opts\.longTurn === true/m);
  });

  describe("no slot", () => {
    afterEach(() => vi.useRealTimers());
    const base = {
      env: { GUEST_AI_AUTONOMOUS: "on" },
      validate: async () => ({ propertyId: "p1" }),
      humanActive: async () => false,
      pendingDecision: async () => false,
      loadBurst: async () => ["oi"],
      generate: () => new Promise(() => {}),
      openDecision: async () => ({ opened: false, reason: "" }),
    };
    const REQ = { surface: "guide_chat" as const, conversationId: "c1", messageId: "m1", expectedOwnerId: "o1" };

    async function settlesAt(longTurn: boolean, probes: number[]): Promise<boolean[]> {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      let done = false;
      void requestGuestAiReply({ ...REQ, longTurn }, base as never).then(() => (done = true));
      // deixa as importações dinâmicas do slot terminarem (o relógio do teto só começa depois delas)
      await realWait(400);
      const out: boolean[] = [];
      let at = 0;
      for (const t of probes) {
        await vi.advanceTimersByTimeAsync(t - at);
        at = t;
        await realWait(200); // deixa o fallback terminar (importações reais)
        out.push(done);
      }
      return out;
    }

    it("sem turno longo a contingência vem aos 30 s; com turno longo, só aos 95 s", async () => {
      expect(LONG_TURN.fallbackMs).toBe(95_000);
      expect(await settlesAt(false, [29_000, 31_000])).toEqual([false, true]);
      expect(await settlesAt(true, [31_000, 94_000, 96_000])).toEqual([false, false, true]);
    }, 20_000);
  });
});
