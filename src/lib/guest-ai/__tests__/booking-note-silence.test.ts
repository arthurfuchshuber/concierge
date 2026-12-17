import { describe, expect, it } from "vitest";
import type { ModelDecision } from "@/lib/guest-ai/orchestrator/contracts";
import type { HistoryResult } from "@/lib/guest-ai/history";
import { bookingNoteSilence } from "@/lib/guest-ai/validation/booking-note";

const reply = (over: Partial<ModelDecision> = {}): ModelDecision =>
  ({
    reply: "Boa noite, Felipe. Sejam muito bem-vindos.",
    strategy: "answer",
    shouldReply: true,
    intents: ["acknowledgment", "other"],
    formalChangeRequests: [],
    hospitalityMilestone: null,
    handoff: { needed: false, question: null, urgency: null },
    commitments: [],
    commitmentKinds: [],
    credentialIntent: "none",
    groundedOn: [],
    ...over,
  }) as unknown as ModelDecision;

const hist = (...guest: Array<string | { text: string; media: true }>): HistoryResult =>
  ({
    status: "available",
    conversationId: "c",
    currentMessageId: "m" + guest.length,
    counts: {},
    entries: [
      { ref: "hist:system:h1", messageId: "s1", speaker: "system", channel: "airbnb", at: "", text: "Reserva confirmada", media: null, delivery: "delivered", current: false },
      ...guest.map((g, i) => ({
        ref: `hist:guest:h${i + 2}`,
        messageId: "m" + (i + 1),
        speaker: "guest",
        channel: "airbnb",
        at: "",
        text: typeof g === "string" ? g : g.text,
        media: typeof g === "string" ? null : { kind: "image", durationMs: null, derivedText: { status: "missing" } },
        delivery: "delivered",
        current: i === guest.length - 1,
      })),
    ],
  }) as unknown as HistoryResult;

const FELIPE = "Boa noite. Tudo bem? Somos três funcionários públicos que estamos indo para a cidade a trabalho. Pode ficar tranquilo com relação à todas as regras. Obrigado.";
const NOTA = "Boa noite. Somos três funcionários públicos indo a trabalho. Pode ficar tranquilo com as regras. Obrigado.";

describe("nota no ato da reserva vira silêncio (casos Simone e Felipe, 17/11/2026)", () => {
  it("afirmação sem pergunta, reserva recém-feita ⇒ silêncio", () => {
    const d = bookingNoteSilence(reply(), { bookedMinutesAgo: 1, history: hist(NOTA), phase: "pre_stay" });
    expect(d.strategy).toBe("silence");
    expect(d.reply).toBe("");
    expect(d.shouldReply).toBe(false);
  });

  it("'tudo bem?' é pergunta: a nota do Felipe segue para resposta breve (titular, 17/11/2026)", () => {
    expect(bookingNoteSilence(reply(), { bookedMinutesAgo: 1, history: hist(FELIPE), phase: "pre_stay" }).strategy).toBe("answer");
  });

  it("pergunta de verdade segue para o modelo decidir", () => {
    expect(bookingNoteSilence(reply(), { bookedMinutesAgo: 1, history: hist("Boa noite, tudo bem? Que horas é o check-in?"), phase: "pre_stay" }).strategy).toBe("answer");
  });

  it("fora da janela da reserva recém-feita não age", () => {
    expect(bookingNoteSilence(reply(), { bookedMinutesAgo: null, history: hist(NOTA), phase: "pre_stay" }).strategy).toBe("answer");
  });

  it.each([
    ["pedido", { intents: ["operational_request"] }],
    ["alteração (pet, mais pessoas)", { intents: ["formal_change_request"], formalChangeRequests: ["guest_count"] }],
    ["encaminhamento", { handoff: { needed: true, question: "?", urgency: "normal" } }],
    ["compromisso", { commitments: ["x"] }],
    ["credencial", { credentialIntent: "would_deliver" }],
  ])("nunca silencia %s", (_n, over) => {
    expect(bookingNoteSilence(reply(over as Partial<ModelDecision>), { bookedMinutesAgo: 1, history: hist(NOTA), phase: "pre_stay" }).strategy).not.toBe("silence");
  });

  it("M7.5.1: rótulo 'informational_query' numa nota sem pergunta não impede mais o silêncio (o texto decide)", () => {
    expect(bookingNoteSilence(reply({ intents: ["informational_query"] } as Partial<ModelDecision>), { bookedMinutesAgo: 1, history: hist(NOTA), phase: "pre_stay" }).strategy).toBe("silence");
  });

  it("mensagem com foto não é silenciada", () => {
    expect(bookingNoteSilence(reply(), { bookedMinutesAgo: 1, history: hist({ text: NOTA, media: true }), phase: "pre_stay" }).strategy).toBe("answer");
  });

  it("rajada: qualquer mensagem do turno com pergunta mantém a resposta", () => {
    expect(bookingNoteSilence(reply(), { bookedMinutesAgo: 2, history: hist(NOTA, "Tem garagem?"), phase: "pre_stay" }).strategy).toBe("answer");
  });
});

describe("âncora de tempo (ctx:agora)", () => {
  it("dá data, hora e dia da semana no fuso do imóvel e os dias até a entrada", async () => {
    const { timeAnchor, timeAnchorFact } = await import("@/lib/guest-ai/time-anchor");
    const a = timeAnchor("2026-11-17T21:46:00Z", "America/Sao_Paulo")!;
    expect(a).toEqual({ localDate: "2026-11-17", localTime: "18:46", weekday: "terça-feira" });
    const f = timeAnchorFact(a, { timeZone: "America/Sao_Paulo", checkInAt: "2026-11-25T18:00:00Z", checkOutAt: "2026-12-01T14:00:00Z" });
    expect(f).toMatchObject({ data_de_entrada: "2026-11-25", dias_ate_entrada: 8, data_de_saida: "2026-12-01", dias_desde_saida: -14 });
    const q = timeAnchorFact(a, { timeZone: "America/Sao_Paulo", inquiryCheckin: "2026-11-18", inquiryCheckout: "2026-11-20" });
    expect(q).toMatchObject({ dias_ate_entrada: 1 });
    expect(timeAnchor("2026-11-17T21:46:00Z", null)).toBeNull();
  });
});
