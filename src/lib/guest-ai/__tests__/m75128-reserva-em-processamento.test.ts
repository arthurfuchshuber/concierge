/** M7.5.128: sem consulta, pedido ou reserva no Airbnb, a IA recebe a hipótese de reserva em processamento. */
import { describe, expect, it } from "vitest";
import { composeTurnPrompt } from "@/lib/guest-ai/composer";
import { normalizeHistory } from "@/lib/guest-ai/history";
import { PRINCIPLE_PROMPT_SECTIONS } from "@/lib/guest-ai/system-prompt-principles";
import { conversationContext, CONV, MSG, row, TEST_GUARD } from "./helpers/b21-fixtures";

const compose = (over: Record<string, unknown>) => {
  const context = conversationContext({ phase: "inquiry", stay: null, audiences: ["P"] });
  context.guest = { ...context.guest, inquiry: null, ...over } as never;
  const history = normalizeHistory([row({ id: MSG, created_at: "2026-11-03T10:00:00.000000+00:00", content: "Oi, reserva para outra pessoa" })], { conversationId: CONV, currentMessageId: MSG });
  const r = composeTurnPrompt({ context, history }, { guard: TEST_GUARD });
  if (r.kind !== "prompt") throw new Error(r.kind);
  return r.prompt.messages[0]!.content as string;
};

describe("M7.5.128", () => {
  it("leitura sem nenhum evento leva a hipótese à IA", () => {
    expect(compose({ inquiryAbsent: true })).toContain('"id":"ctx:reserva_em_processamento"');
  });
  it("leitura que falhou, ou fase com reserva, não levam hipótese nenhuma", () => {
    expect(compose({})).not.toContain("ctx:reserva_em_processamento");
    expect(compose({ inquiryAbsent: true, phase: "pre_stay" })).not.toContain("ctx:reserva_em_processamento");
  });
  it("o princípio da consulta cobre quem menciona uma reserva que o sistema não tem", () => {
    const text = JSON.stringify(PRINCIPLE_PROMPT_SECTIONS);
    expect(text).toContain("ctx:reserva_em_processamento");
    expect(text).toContain("sem evento não é sem reserva");
  });
});
