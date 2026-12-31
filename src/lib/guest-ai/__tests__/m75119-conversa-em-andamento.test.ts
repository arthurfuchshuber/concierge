/** Titular, 31/12: em curto espaço de tempo a IA continua a conversa, sem cumprimentar de novo. */
import { describe, expect, it } from "vitest";

import { ONGOING_CONVERSATION_LINE, spokeToGuestRecently, stripOpeningGreeting } from "@/lib/guest-ai/ack-silence";
import { buildDecisionReplyPrompt, type DecisionReplyInput } from "@/lib/guest-ai-decision-reply.server";

const NOW = new Date("2026-12-31T22:00:00Z");
const msg = (sender_type: string, minutes: number, extra: Record<string, unknown> = {}) => ({
  sender_type,
  created_at: new Date(NOW.getTime() - minutes * 60_000).toISOString(),
  ...extra,
});

describe("conversa em andamento", () => {
  it("vale a nossa fala de até 30 min; nota interna, falha e fala do hóspede não contam", () => {
    expect(spokeToGuestRecently([msg("guest", 1), msg("ai", 8)], NOW)).toBe(true);
    expect(spokeToGuestRecently([msg("human", 29)], NOW)).toBe(true);
    expect(spokeToGuestRecently([msg("ai", 45), msg("guest", 2)], NOW)).toBe(false);
    expect(spokeToGuestRecently([msg("human", 3, { is_internal_note: true }), msg("ai", 3, { delivery_status: "failed" })], NOW)).toBe(false);
  });
  it("tira o cumprimento repetido da resposta", () => {
    expect(stripOpeningGreeting("Olá, Ana, boa tarde! A luz voltou na rua.")).toBe("A luz voltou na rua.");
  });
  it("a resposta após a decisão da equipe recebe a orientação só quando a conversa está em andamento", () => {
    const base = { conversationId: "c", triggerMessageId: null, kind: "other", intent: "approve", time: null, officialCheckin: null, officialCheckout: null, guestName: "Ana", guestMessage: "oi", propertyName: "Casa", voice: { channel: "airbnb", country: "BR" }, forbiddenValues: [] } as unknown as DecisionReplyInput;
    const system = (i: DecisionReplyInput) => String(buildDecisionReplyPrompt(i)[0]!.content);
    expect(system(base)).not.toContain(ONGOING_CONVERSATION_LINE);
    expect(system({ ...base, ongoing: true })).toContain(ONGOING_CONVERSATION_LINE);
  });
});
