/**
 * Oráculo da M7.5.22: nota escrita junto do pedido de reserva não é respondida quando a reserva se confirma durante o
 * turno; consulta, pergunta, encaminhamento e pedido ainda pendente seguem como antes. Textos sintéticos.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BOOKING_NOTE_HOLD_DEADLINE_MS, BOOKING_NOTE_READ_MAX_MS, bookingNoteStep, holdBookingNoteReply, type NoteRequestState } from "@/lib/booking-note-hold";
import { isBookingNoteTurn } from "@/lib/guest-ai/validation/booking-note";
import type { ModelDecision } from "@/lib/guest-ai/orchestrator/contracts";
import type { HistoryResult } from "@/lib/guest-ai/history";

const PENDING: NoteRequestState = { kind: "reservation_request", isPendingApproval: true, requestOutcome: "pending" };
const ACCEPTED: NoteRequestState = { kind: "reservation_request", isPendingApproval: false, requestOutcome: "accepted" };
const DECLINED: NoteRequestState = { kind: "reservation_request", isPendingApproval: false, requestOutcome: "declined" };
const INQUIRY: NoteRequestState = { kind: "inquiry" };

/** Relógio simulado: `at(t)` devolve o estado no instante t (ms desde o início do turno). */
async function hold(at: (t: number) => { linked?: boolean; request?: NoteRequestState }, start = 65_000, deadline = BOOKING_NOTE_HOLD_DEADLINE_MS) {
  let t = start;
  let reads = 0;
  const verdict = await holdBookingNoteReply(deadline, {
    readLinked: async () => (reads++, at(t).linked === true),
    readRequest: async () => at(t).request ?? null,
    now: () => t,
    sleep: async (ms) => void (t += ms),
  });
  return { verdict, reads, t };
}

describe("conferência antes da entrega", () => {
  it("N1/N2 reserva vinculada ou aceite registrado ⇒ silêncio na hora", async () => {
    expect(await hold(() => ({ linked: true }))).toEqual({ verdict: "silence", reads: 1, t: 65_000 });
    expect(await hold(() => ({ request: ACCEPTED }))).toEqual({ verdict: "silence", reads: 1, t: 65_000 });
  });
  it("N3 pendente que vira reserva ou aceite durante a espera ⇒ silêncio", async () => {
    expect(await hold((t) => (t >= 112_000 ? { linked: true } : { request: PENDING }), 20_000)).toMatchObject({ verdict: "silence", t: 113_000 });
    expect((await hold((t) => ({ request: t >= 80_000 ? ACCEPTED : PENDING }))).verdict).toBe("silence");
  });
  it("N4 pendente até o prazo ⇒ envia, sem passar do prazo", async () => {
    const r = await hold(() => ({ request: PENDING }));
    expect(r.verdict).toBe("send");
    expect(r.t).toBe(BOOKING_NOTE_HOLD_DEADLINE_MS);
    expect((await hold(() => ({ request: PENDING }), 123_000)).t).toBe(123_000);
  });
  it("N5/N6 consulta, nenhum evento, recusado ou desfecho desconhecido ⇒ envia sem espera", async () => {
    for (const request of [INQUIRY, null, DECLINED, { kind: "reservation_request", isPendingApproval: false } as NoteRequestState])
      expect(await hold(() => ({ request }))).toEqual({ verdict: "send", reads: 1, t: 65_000 });
    // recusa durante a espera encerra a espera
    expect(await hold((t) => ({ request: t >= 71_000 ? DECLINED : PENDING }))).toMatchObject({ verdict: "send", t: 71_000 });
  });
  it("N7 falha de leitura ⇒ envia", async () => {
    const boom = async () => {
      throw new Error("x");
    };
    expect(await holdBookingNoteReply(9e15, { readLinked: boom, readRequest: async () => ACCEPTED })).toBe("send");
    expect(await holdBookingNoteReply(9e15, { readLinked: async () => false, readRequest: boom })).toBe("send");
  });
  it("N7b leitura que nunca volta ⇒ envia, não prende a resposta", async () => {
    const never = () => new Promise<never>(() => {});
    expect(await holdBookingNoteReply(9e15, { readLinked: never, readRequest: async () => ACCEPTED, readMaxMs: 20 })).toBe("send");
    expect(await holdBookingNoteReply(9e15, { readLinked: async () => false, readRequest: never, readMaxMs: 20 })).toBe("send");
  }, 2_000);
  it("N11 sem turno longo (prazo 0) ⇒ uma conferência só", async () => {
    expect(await hold(() => ({ request: PENDING }), 5_000, 0)).toEqual({ verdict: "send", reads: 1, t: 5_000 });
    expect((await hold(() => ({ request: ACCEPTED }), 5_000, 0)).verdict).toBe("silence");
  });
  it("vínculo prevalece sobre evento antigo", () => {
    expect(bookingNoteStep({ linked: true, request: INQUIRY })).toBe("silence");
  });
  it("o prazo cabe na requisição de 150 s com folga para a entrega", () => {
    // prazo + última leitura + 10 s de barreira e entrega
    expect(BOOKING_NOTE_HOLD_DEADLINE_MS + BOOKING_NOTE_READ_MAX_MS + 10_000).toBeLessThan(150_000);
  });
});

/* ─────────── N8: quem recebe o sinal ─────────── */
const decision = (over: Partial<ModelDecision> = {}): ModelDecision =>
  ({ reply: "Que bom!", strategy: "answer", shouldReply: true, intents: ["other"], formalChangeRequests: [], hospitalityMilestone: null, handoff: { needed: false, question: null, urgency: null }, commitments: [], commitmentKinds: [], credentialIntent: "none", groundedOn: [], ...over }) as unknown as ModelDecision;
const hist = (text: string, media: unknown = null): HistoryResult =>
  ({ status: "available", conversationId: "c", currentMessageId: "m", counts: {}, entries: [{ ref: "r", messageId: "m", speaker: "guest", channel: "airbnb", at: "", text, media, delivery: "delivered", current: true }] }) as unknown as HistoryResult;

describe("N8 só a nota recebe o sinal", () => {
  it.each(["Boa tarde, somos uma família. Agradecemos a disponibilidade.", "Iremos em 3 casais e 2 carros. Conhecer Foz!", "Viagem de última hora, pretendemos fazer compras"])("nota: %s", (t) => {
    expect(isBookingNoteTurn(decision(), hist(t))).toBe(true);
  });
  it.each(["Boa tarde, tudo bem?", "Gostaria de saber o horário", "Vamos levar um cachorro", "Preciso de um berço"])("não é nota: %s", (t) => {
    expect(isBookingNoteTurn(decision(), hist(t))).toBe(false);
  });
  it("mídia ou veto do modelo", () => {
    const t = "Boa tarde, somos uma família.";
    expect(isBookingNoteTurn(decision(), hist(t, { kind: "image" }))).toBe(false);
    for (const over of [{ intents: ["problem_report"] }, { handoff: { needed: true, question: "?", urgency: "normal" } }, { formalChangeRequests: ["dates"] }, { credentialIntent: "would_deliver" }, { commitments: ["x"] }])
      expect(isBookingNoteTurn(decision(over as unknown as Partial<ModelDecision>), hist(t))).toBe(false);
  });
});

/* ─────────── canal real (runAirbnbAiTurn) com IA, barreira e entrega simuladas ─────────── */
const h = vi.hoisted(() => ({
  ai: null as null | Record<string, unknown>,
  barrier: [] as Array<{ abort: boolean; reason?: string }>,
  request: null as unknown,
  linked: null as string | null,
  reads: 0,
  sent: [] as string[],
}));
vi.mock("@/lib/guest-ai/slot.server", () => ({ NO_AI_HANDOFF_REASON: "x", requestGuestAiReply: async () => h.ai }));
vi.mock("@/lib/guest-ai/send-barrier", () => ({
  HUMAN_BARRIER_REASONS: new Set(["human_message", "human_ownership"]),
  readSendBarrierState: async () => ({}),
  evaluateSendBarrier: () => h.barrier.shift() ?? { abort: false },
}));
vi.mock("@/lib/guest-ai-inquiry/store.server", () => ({ loadInquiryDetails: async () => (h.reads++, h.request) }));
vi.mock("@/lib/handoff-alert", () => ({ applyHandoffAlert: async () => ({ push: false, urgency: "normal" }) }));

const admin = {
  from: (table: string) => {
    const q: Record<string, unknown> = {};
    for (const k of ["select", "eq", "is", "in", "order", "limit", "update", "gte", "neq"]) q[k] = () => q;
    q["maybeSingle"] = async () => ({ data: table === "property_chat_conversations" ? { reservation_id: h.linked } : null, error: null });
    q["single"] = async () => ({ data: { id: "sent" }, error: null });
    q["insert"] = (r: { content?: string }) => (typeof r?.content === "string" && h.sent.push(r.content), q);
    q["then"] = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok);
    return q;
  },
  rpc: async () => ({ data: null, error: null }),
};
const U = "11111111-1111-4111-8111-111111111111";
const turn = { convId: U, threadId: "t", guestName: "H", guestContent: "nota", propertyId: U, ownerId: U, propertyName: "I", guestMessageId: U, guestCreatedAt: "2026-12-24T12:00:00Z" };
const run = async (opts?: { longTurn: boolean }) => (await import("@/lib/channex-messages.server")).runAirbnbAiTurn(admin, turn, opts);

describe("canal", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 200 }));
    Object.assign(h, { ai: { reply: "Bem-vindos!", handoff: false, bookingNote: true }, barrier: [], request: null, linked: null, reads: 0, sent: [] });
  });
  it("nota com reserva vinculada ou aceite ⇒ nada sai", async () => {
    h.linked = U;
    await run();
    h.linked = null;
    h.request = ACCEPTED;
    await run();
    expect(h.sent).toEqual([]);
  });
  it("nota em consulta ⇒ sai como hoje", async () => {
    h.request = INQUIRY;
    await run();
    expect(h.sent).toEqual(["Bem-vindos!"]);
  });
  it("sem o sinal ⇒ não consulta nem cala, mesmo com reserva vinculada", async () => {
    h.ai = { reply: "O check-in é às 15h.", handoff: false };
    h.linked = U;
    await run();
    expect(h.reads).toBe(0);
    expect(h.sent).toEqual(["O check-in é às 15h."]);
  });
  it("N11 pedido pendente fora do turno longo ⇒ uma conferência e envia, sem espera", async () => {
    h.request = PENDING;
    await run();
    expect(h.reads).toBe(1);
    expect(h.sent).toEqual(["Bem-vindos!"]);
  });
  it("N3 pedido pendente no turno longo, aceito durante a espera ⇒ nada sai", async () => {
    h.request = PENDING;
    const accept = setTimeout(() => (h.request = ACCEPTED), 1_000);
    await run({ longTurn: true });
    clearTimeout(accept);
    expect(h.sent).toEqual([]);
  }, 10_000);
  it("N9 encaminhamento nunca é calado", async () => {
    h.ai = { reply: "Vou confirmar.", handoff: true, bookingNote: true };
    h.linked = U;
    await run();
    expect(h.sent).toEqual(["Vou confirmar."]);
  });
  it("N10 a barreira continua valendo depois da conferência", async () => {
    h.request = INQUIRY;
    h.barrier = [{ abort: false }, { abort: true, reason: "newer_guest_message" }];
    await run();
    expect(h.sent).toEqual([]);
  });
});
