import { AI_CORE_PRINCIPLES } from "@/lib/ai-principles";
/**
 * Caso Marcelo (04/12/2026): pedido de reserva (Request to Book) pendente tratado como consulta aberta — a IA mandou
 * "concluir a reserva por aqui" e, depois, disse que a reserva "já está confirmada"; respostas prolixas e bajuladoras.
 */
import { describe, expect, it } from "vitest";
import { composeTurnPrompt } from "@/lib/guest-ai/composer";
import { normalizeHistory } from "@/lib/guest-ai/history";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import { GUEST_PERSONA, personaPrinciples } from "@/lib/guest-ai/persona";
import type { InquiryDetails } from "@/lib/guest-ai/types";
import { loadInquiryDetails, parseReservationRequestPayload } from "@/lib/guest-ai-inquiry/store.server";
import {
  checkReplyAgainstDecision,
  claimsBookingConfirmed,
  hasEmptyFlattery,
  hasSacJargon,
  invitesToBookOnPendingRequest,
} from "@/lib/guest-ai/validation/commitment-text";
import { conversationContext, CONV, MSG, row, TEST_GUARD } from "./helpers/b21-fixtures";

const THREAD = "10000000-0000-4000-8000-000000000001";
/** Webhook real reduzido (sem valores além do necessário). */
const request = (over: { resolved?: boolean; status_type?: string; instant_booked?: boolean } = {}) => ({
  event: "reservation_request",
  payload: {
    resolved: over.resolved ?? false,
    message_thread_id: THREAD,
    bms: {
      amount: "318.07",
      currency: "BRL",
      status: "new",
      channel_reservation_code: "HMTESTE012",
      rooms: [{ checkin_date: "2026-12-09", checkout_date: "2026-12-11", occ_adults: 2, occ_children: 2, occ_infants: 0 }],
      raw_message: {
        reservation: {
          nights: 2,
          status_type: over.status_type ?? "pending",
          instant_booked: over.instant_booked ?? false,
          confirmation_code: "HMTESTE012",
          guest_details: { number_of_pets: 0, number_of_adults: 2, number_of_infants: 0, number_of_children: 2 },
        },
      },
    },
  },
});

describe("leitura do pedido de reserva", () => {
  it("datas, hóspedes, código e pendência a partir do webhook real", () => {
    expect(parseReservationRequestPayload(request(), "2026-12-04T20:32:38Z")).toMatchObject({
      checkinDate: "2026-12-09",
      checkoutDate: "2026-12-11",
      nights: 2,
      guests: 4,
      adults: 2,
      children: 2,
      infants: 0,
      pets: 0,
      kind: "reservation_request",
      confirmationCode: "HMTESTE012",
      isPendingApproval: true,
      status: "pending",
    });
  });
  it("resolvido ou aceito ⇒ não pendente; sem status_type, instant_booked false decide", () => {
    expect(parseReservationRequestPayload(request({ resolved: true }))!.isPendingApproval).toBe(false);
    expect(parseReservationRequestPayload(request({ status_type: "accept" }))!.isPendingApproval).toBe(false);
    const semStatus = request();
    delete (semStatus.payload.bms.raw_message.reservation as Record<string, unknown>).status_type;
    expect(parseReservationRequestPayload(semStatus)!.isPendingApproval).toBe(true);
  });
  it("raw_message em texto JSON também é lido; sem datas válidas ⇒ null", () => {
    const r = request();
    (r.payload.bms as Record<string, unknown>).raw_message = JSON.stringify(r.payload.bms.raw_message);
    expect(parseReservationRequestPayload(r)!.isPendingApproval).toBe(true);
    const bad = request();
    bad.payload.bms.rooms[0]!.checkout_date = "2026-12-08";
    expect(parseReservationRequestPayload(bad)).toBeNull();
    expect(parseReservationRequestPayload(null)).toBeNull();
  });
  it("loadInquiryDetails lê consulta OU pedido, o mais recente da conversa", async () => {
    const rows = [{ entity_type: "webhook:reservation_request", payload: request(), first_seen_at: "2026-12-04T20:32:38Z" }];
    const q: Record<string, unknown> = {};
    q.select = () => q;
    q.in = () => q;
    q.eq = () => q;
    q.order = () => q;
    q.limit = () => Promise.resolve({ data: rows, error: null });
    const r = await loadInquiryDetails({ from: () => q }, `airbnb:${THREAD}`);
    expect(r).toMatchObject({ kind: "reservation_request", isPendingApproval: true, requestOutcome: "pending" });
  });
  it("aceite/recusa (só com o código) encerram a pendência — caso Marcelo: aceito às 20:33, antes das respostas da IA", async () => {
    const reqRow = { entity_type: "webhook:reservation_request", payload: request(), first_seen_at: "2026-12-04T20:32:38Z" };
    const db = (outcome: string) => {
      let n = 0;
      const q: Record<string, unknown> = {};
      q.select = () => q;
      q.in = () => q;
      q.eq = () => q;
      q.order = () => q;
      q.limit = () => Promise.resolve({ data: n++ === 0 ? [reqRow] : [{ entity_type: outcome, first_seen_at: "2026-12-04T20:33:22Z" }], error: null });
      return { from: () => q };
    };
    expect(await loadInquiryDetails(db("webhook:accepted_reservation"), `airbnb:${THREAD}`)).toMatchObject({ isPendingApproval: false, requestOutcome: "accepted" });
    expect(await loadInquiryDetails(db("webhook:declined_reservation"), `airbnb:${THREAD}`)).toMatchObject({ isPendingApproval: false, requestOutcome: "declined" });
  });
});

const PENDING: InquiryDetails = {
  checkinDate: "2026-12-09", checkoutDate: "2026-12-11", nights: 2, guests: 4, adults: 2, children: 2, infants: 0, pets: 0,
  payoutAmount: 318.07, currency: "BRL", status: "pending", receivedAt: null,
  kind: "reservation_request", confirmationCode: "HMTESTE012", isPendingApproval: true,
};
const compose = (inquiry: InquiryDetails) => {
  const context = conversationContext({ phase: "inquiry", stay: null, audiences: ["P"] });
  context.guest = { ...context.guest, inquiry } as never;
  const history = normalizeHistory([row({ id: MSG, created_at: "2026-12-04T20:32:32.000000+00:00", content: "Hola anfitrión" })], { conversationId: CONV, currentMessageId: MSG });
  const r = composeTurnPrompt({ context, history }, { guard: TEST_GUARD });
  if (r.kind !== "prompt") throw new Error(r.kind);
  return r.prompt.messages[0]!.content as string;
};

describe("contexto e prompt", () => {
  it("pedido pendente ⇒ fato ctx:pedido_reserva_pendente, sem valor de repasse", () => {
    const u = compose(PENDING);
    expect(u).toContain('"id":"ctx:pedido_reserva_pendente"');
    expect(u).toContain('"status":"aguardando_aprovacao_do_anfitriao"');
    expect(u).toContain("HMTESTE012");
    expect(u).not.toContain("318");
  });
  it("pedido aceito ⇒ ctx:pedido_reserva_aceito; recusado ⇒ ctx:pedido_reserva_recusado; nenhum é pendente", () => {
    const aceito = compose({ ...PENDING, isPendingApproval: false, requestOutcome: "accepted" });
    expect(aceito).toContain('"id":"ctx:pedido_reserva_aceito"');
    expect(aceito).not.toContain("ctx:pedido_reserva_pendente");
    expect(compose({ ...PENDING, isPendingApproval: false, requestOutcome: "declined" })).toContain('"id":"ctx:pedido_reserva_recusado"');
  });
  it("consulta comum ⇒ sem o fato", () => {
    expect(compose({ ...PENDING, kind: "inquiry", isPendingApproval: false, confirmationCode: null })).not.toContain("ctx:pedido_reserva_pendente");
  });
  it("a regra de conduta está no prompt da fase de consulta e não nas fases de reserva", () => {
    expect(buildSystemPrompt("airbnb", GUEST_PERSONA, { phase: "inquiry" })).toMatch(/ctx:pedido_reserva_pendente: o hóspede JÁ enviou o pedido/);
    expect(buildSystemPrompt("airbnb", GUEST_PERSONA, { phase: "in_stay" })).not.toContain("ctx:pedido_reserva_pendente");
  });
});

// M7.1-N2 (26/12/2026): 7 de 7 respostas a pedido pendente repetiam a frase que o próprio roteiro trazia pronta.
// O roteiro dá o fato e as travas; a redação é da IA. Cenários para conferir em conversa real (comportamento, não frase):
// N1 só se apresenta: acolhida, sem obrigação de citar o andamento. N2 pergunta se foi aceito: ainda não houve resposta,
// sem prazo. N3 pergunta da casa: responde à pergunta. N4 quer pagar, reservar de novo ou garantir: o pedido já foi feito,
// sem sugerir que pagamento, reserva ou confirmação estejam concluídos. N5 insiste sem novidade: não repete a explicação.
describe("pedido pendente: o roteiro dá o fato, sem frase para copiar (M7.1-N2)", () => {
  const inquiry = buildSystemPrompt("airbnb", GUEST_PERSONA, { phase: "inquiry" });
  const rule = inquiry.split("\n").find((l) => l.includes("ctx:pedido_reserva_pendente:"))!;
  it("diz o estado comprovado e não traz a frase repetida", () => {
    expect(rule).toContain("ainda não foi aceito nem recusado");
    expect(rule).not.toMatch(/em análise/);
  });
  it("mantém as travas e deixa o andamento para quando importa", () => {
    expect(rule).toContain("Nunca mande reservar, solicitar ou conferir o anúncio, e nunca diga que a reserva está confirmada, aprovada ou garantida");
    expect(rule).toContain("o andamento do pedido só entra quando importa para o que ela quer saber");
    expect(rule).toContain("sem prazo");
    expect(rule).toContain("com ctx:pedido_reserva_recusado não há reserva");
  });
  it("a correção da nova tentativa também não devolve a frase", () => {
    const retry = buildSystemPrompt("airbnb", GUEST_PERSONA, { phase: "inquiry", retryNote: "text_booking_confirmed_on_pending_request" });
    expect(retry).toContain("o pedido ainda não foi aceito");
    expect(retry).not.toMatch(/pedido ainda está em análise/);
  });
});

describe("validador com pedido pendente", () => {
  const d = (reply: string) => ({ reply, commitmentKinds: [], promisedTimes: [], handoff: { needed: false } }) as never;
  const ev = { credentialReleaseAllowed: false, lateCheckoutAuthorizedTime: null, humanOwnershipActive: false } as never;
  const check = (reply: string, pendingRequest = true) =>
    checkReplyAgainstDecision(d(reply), { officialCheckin: "15:00", officialCheckout: "11:00", inquiry: true, pendingRequest } as never, ev).blocks;
  const R1 = "Fique à vontade para conferir as datas da viagem no anúncio e concluir a reserva por aqui!";
  const R2 = "Perfeito, Marcelo! A reserva de 9 a 11 de dezembro já está confirmada por aqui.";
  it("respostas reais do caso são barradas", () => {
    expect(check(R1)).toContain("text_booking_invite_on_pending_request");
    expect(check(R2)).toContain("text_booking_confirmed_on_pending_request");
  });
  it("aceito: a resposta real 'já está confirmada' passa e o convite a reservar é barrado; recusado: 'confirmada' é barrado", () => {
    const withOutcome = (reply: string, requestOutcome: "accepted" | "declined") =>
      checkReplyAgainstDecision(d(reply), { officialCheckin: "15:00", officialCheckout: "11:00", inquiry: true, requestOutcome } as never, ev).blocks;
    expect(withOutcome(R2, "accepted")).not.toContain("text_booking_confirmed_on_pending_request");
    expect(withOutcome(R1, "accepted")).toContain("text_booking_invite_with_stay");
    expect(withOutcome(R2, "declined")).toContain("text_booking_confirmed_on_pending_request");
  });
  it("sem pedido pendente, as mesmas regras não se aplicam", () => {
    expect(check(R2, false)).not.toContain("text_booking_confirmed_on_pending_request");
    expect(check(R1, false)).not.toContain("text_booking_invite_on_pending_request");
  });
  it("resposta correta passa", () => {
    const ok = "Seu pedido para 9 a 11 de dezembro já chegou e está em análise para confirmação. A suíte fica na Avenida das Cataratas, perto do Dreams Park Show.";
    expect(check(ok)).toEqual([]);
  });
  it.each([
    ["assim que a reserva for confirmada, envio as instruções", false],
    ["a reserva ainda não está confirmada", false],
    ["Sua reserva está confirmada!", true],
    ["Confirmamos sua reserva.", true],
    ["Your booking is confirmed.", true],
    ["Tu reserva está confirmada.", true],
  ])("claimsBookingConfirmed(%j) = %s", (t, v) => {
    expect(claimsBookingConfirmed(t)).toBe(v);
  });
  it.each([
    ["Reserve direto pelo anúncio.", true],
    ["Puede completar la reserva en el anuncio.", true],
    ["Feel free to complete your booking.", true],
    ["O check-in é a partir das 15h.", false],
  ])("invitesToBookOnPendingRequest(%j) = %s", (t, v) => {
    expect(invitesToBookOnPendingRequest(t)).toBe(v);
  });
});

describe("poda de tom", () => {
  it("bajulação do caso é barrada; elogio com fato passa", () => {
    expect(hasEmptyFlattery("Olá, Marcelo! Será um prazer receber você e sua família.")).toBe(true);
    expect(hasEmptyFlattery("Será uma alegria receber você para essa data tão especial!")).toBe(true);
    expect(hasEmptyFlattery("Atrações incríveis para a família.")).toBe(true);
    expect(hasEmptyFlattery("A suíte fica a 300 m do Dreams Park Show.")).toBe(false);
  });
  it("encerramentos mecânicos de SAC são barrados", () => {
    for (const t of ["Estou à disposição!", "Fico à sua disposição.", "Conte comigo!", "Fico no aguardo."]) expect(hasSacJargon(t), t).toBe(true);
    expect(hasSacJargon("O estacionamento fica à disposição dos hóspedes.")).toBe(false);
  });
  it("persona sem cerimônia, com concisão proporcional, sem panfletagem e sem cacofonia", () => {
    const all = personaPrinciples().map((p) => `${p.id}: ${p.guidance}`).join("\n");
    expect(all).not.toMatch(/hóspede ilustre/);
    // M7.5.112: tamanho e forma ficam num princípio só, no núcleo comum
    expect(AI_CORE_PRINCIPLES).toMatch(/comunique somente o necessário para avançar/);
    expect(all).toMatch(/match_register: .*fala curta recebe resposta curta/);
    expect(all).toMatch(/no_unsolicited_sales_pitch: Responde ao que foi perguntado e acrescenta só o que muda a decisão/);
    expect(all).toMatch(/boutique_host: .*Nada de bajulação nem adjetivo vazio/);
    expect(all).toMatch(/no_support_catchphrases: .*nem fórmula que só oferece ajuda ou avisa que fica esperando/);
    expect(all).toMatch(/no_cacophony: .*Evita repetir a mesma raiz no mesmo período/);
  });
  it("prompt da consulta: estritamente o que foi perguntado", () => {
    const s = buildSystemPrompt("airbnb", GUEST_PERSONA, { phase: "inquiry" });
    expect(s).toMatch(/Responde ao que foi perguntado e acrescenta só o que muda a decisão/);
    expect(s).toMatch(/conduza com naturalidade a reservar, uma única vez na conversa, sem urgência artificial nem convite em resposta a cortesia, e em uma frase simples/);
  });
});
