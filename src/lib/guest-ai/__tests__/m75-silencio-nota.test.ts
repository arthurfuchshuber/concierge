/**
 * Oráculo da M7.5.1 (GUEST-BOOKING-CONFIRMATION-SILENCE-01). O silêncio da nota escrita no ato da reserva não
 * depende do rótulo do modelo: o texto do turno concede (sem `?`, mídia ou marcador léxico); o modelo só pode impedir.
 */
import { describe, expect, it } from "vitest";
import type { ModelDecision } from "@/lib/guest-ai/orchestrator/contracts";
import type { HistoryResult } from "@/lib/guest-ai/history";
import { bookingNoteOnlyText, bookingNoteSilence } from "@/lib/guest-ai/validation/booking-note";

const reply = (over: Partial<ModelDecision> = {}): ModelDecision =>
  ({
    reply: "Boa noite! Que ótimo, estaremos esperando.",
    strategy: "answer",
    shouldReply: true,
    intents: ["informational_query"],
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

const run = (h: HistoryResult, over: Partial<ModelDecision> = {}, bookedMinutesAgo: number | null = 5) =>
  bookingNoteSilence(reply(over), { bookedMinutesAgo, history: h, phase: "pre_stay" }).strategy;

const P1 = "Boa noite! Chegamos na sexta, eu e minha esposa. Obrigado";

describe("M7.5.1 · nota da reserva silencia sem depender do rótulo do modelo", () => {
  it("sonda P1: modelo rotula informational_query ⇒ silêncio", () => {
    expect(run(hist(P1))).toBe("silence");
  });
  it("sonda P1b: modelo sem intenções ⇒ silêncio", () => {
    expect(run(hist(P1), { intents: [] })).toBe("silence");
  });
  it.each([
    "Conseguimos, obrigada",
    "Oi! Acabei de reservar, viemos para o casamento de uma amiga. Obrigada!",
    "Boa tarde. Somos um casal tranquilo, vamos respeitar todas as regras da casa.",
    "Reserva feita! Ansiosos pela viagem 😊",
    "Olá, sou o Pedro. Vou com minha mãe e minha filha.",
  ])("nota sem pedido ⇒ silêncio: %j", (t) => {
    expect(run(hist(t))).toBe("silence");
    expect(run(hist(t), { intents: ["acknowledgment"] })).toBe("silence");
  });

  it.each([
    ["toalha extra", "Vou precisar de toalha extra"],
    ["cachorro", "Vamos levar um cachorro pequeno"],
    ["pet", "Temos um pet bem calmo"],
    ["fechadura", "A fechadura não abriu"],
    ["ajuda urgente", "Preciso de ajuda urgente"],
    ["alterar reserva", "Quero alterar a reserva para domingo"],
    ["obrigada mas ainda não entramos", "Obrigada, mas ainda não conseguimos entrar"],
    ["pergunta sem ponto", "Gostaria de saber o horário do check-in"],
    ["palavra de pergunta sem ponto", "Qual o endereço certinho"],
    ["mais pessoas", "Vamos ser mais duas pessoas"],
    ["chegar cedo", "Se der queremos chegar mais cedo"],
    ["senha", "Me manda a senha da porta por favor"],
    ["wi-fi", "Me passa o wifi"],
    ["cobrança", "Fui cobrado duas vezes"],
    ["visita", "Uma visita vai passar a tarde com a gente"],
  ])("nunca silencia: %s", (_n, t) => {
    expect(run(hist(t))).toBe("answer");
    // nem quando o modelo erra o rótulo para nota
    expect(run(hist(t), { intents: ["acknowledgment", "other"] })).toBe("answer");
  });

  it("mídia nunca silencia; pergunta com ? nunca silencia; rajada com pedido mantém a resposta", () => {
    expect(run(hist({ text: P1, media: true }))).toBe("answer");
    expect(run(hist("Obrigado! Tudo certo?"))).toBe("answer");
    expect(run(hist(P1, "Ah, vamos levar um gato"))).toBe("answer");
  });

  it.each([
    ["pedido", { intents: ["operational_request"] }],
    ["problema", { intents: ["problem_report"] }],
    ["emergência", { intents: ["emergency"] }],
    ["alteração", { intents: ["formal_change_request"], formalChangeRequests: ["guest_count"] }],
    ["encaminhamento", { handoff: { needed: true, question: "?", urgency: "normal" } }],
    ["compromisso", { commitments: ["x"] }],
    ["credencial", { credentialIntent: "would_deliver" }],
  ])("o modelo ainda pode impedir o silêncio: %s", (_n, over) => {
    expect(run(hist(P1), over as Partial<ModelDecision>)).toBe("answer");
  });

  it("janela: 0 a 180 min elegível; fora, negativo, NaN, infinito ou ausente ⇒ responde", () => {
    expect(run(hist(P1), {}, 0)).toBe("silence");
    expect(run(hist(P1), {}, 180)).toBe("silence");
    for (const m of [180.5, 181, 600, -1, Number.NaN, Number.POSITIVE_INFINITY, null]) expect(run(hist(P1), {}, m)).toBe("answer");
  });

  it("fase: só pre_stay; in_stay, post_stay, fase nula ou ausente ⇒ responde", () => {
    const h = hist(P1);
    expect(bookingNoteSilence(reply(), { bookedMinutesAgo: 5, history: h, phase: "pre_stay" }).strategy).toBe("silence");
    for (const phase of ["in_stay", "post_stay", "inquiry", null, undefined]) {
      expect(bookingNoteSilence(reply(), { bookedMinutesAgo: 5, history: h, phase }).strategy).toBe("answer");
    }
  });

  it.each([
    "Quem vai nos receber",
    "Por que precisamos enviar os documentos",
    "Aonde devemos ir",
    "Quanto fica a diária",
    "De quem é o contato",
    "Cadê o endereço",
    "O que tem perto",
  ])("pergunta sem ponto não silencia (com e sem ?): %j", (t) => {
    expect(run(hist(t))).toBe("answer");
    expect(run(hist(t + "?"))).toBe("answer");
    expect(run(hist(t), { intents: ["acknowledgment"] })).toBe("answer");
  });

  it("peça pura", () => {
    expect(bookingNoteOnlyText(P1)).toBe(true);
    expect(bookingNoteOnlyText("Pode ficar tranquilo com as regras. Obrigado.")).toBe(true);
    expect(bookingNoteOnlyText("Pode me mandar a localização")).toBe(false);
    expect(bookingNoteOnlyText("")).toBe(false);
  });
});
