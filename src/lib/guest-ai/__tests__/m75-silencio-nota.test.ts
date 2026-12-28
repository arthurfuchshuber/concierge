/**
 * M7.5.1 e M7.5.52 · momento da reserva. O código só confere FATOS (reserva recém-feita, pedido enviado, `?`, mídia,
 * vetos do modelo); nenhuma palavra decide. Quem envia ou cala é a releitura da IA (casos do turno inteiro em
 * `turn-generate.test.ts`). Textos anonimizados.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { TEST_COST } from "@/lib/ai-cost/__tests__/test-cost";
import type { ModelDecision } from "@/lib/guest-ai/orchestrator/contracts";
import type {
  LlmProvider,
  ProviderOutcome,
  ProviderRequest,
} from "@/lib/guest-ai/llm/providers/types";
import type { HistoryResult } from "@/lib/guest-ai/history";
import {
  BOOKING_MOMENT_RULE,
  SILENCE_REREAD_RESERVE_MS,
  SILENCE_REREAD_RETRY_TIMEOUT_MS,
  decideSilence,
  type SilenceRereadReason,
  SILENCE_REREAD_SYSTEM,
  buildSilenceRereadInput,
  rereadSilence,
  type SilenceRereadInput,
} from "@/lib/guest-ai/turn/silence-reread.server";
import { fakeProvider, okJson } from "./helpers/turn-provider";
import { bookingMoment, canRereadBookingNote } from "@/lib/guest-ai/validation/booking-note";

const reply = (over: Partial<ModelDecision> = {}): ModelDecision =>
  ({
    reply: "Boa noite! Que ótimo, estaremos esperando.",
    strategy: "answer",
    shouldReply: true,
    intents: ["other"],
    formalChangeRequests: [],
    hospitalityMilestone: null,
    handoff: { needed: false, question: null, urgency: null },
    commitments: [],
    commitmentKinds: [],
    credentialIntent: "none",
    groundedOn: [],
    ...over,
  }) as unknown as ModelDecision;

type Msg = string | { text: string; media: true };
const hist = (...guest: Msg[]): HistoryResult & { status: "available" } =>
  ({
    status: "available",
    conversationId: "c",
    currentMessageId: "m" + guest.length,
    counts: {},
    entries: [
      {
        ref: "hist:system:h1",
        messageId: "s1",
        speaker: "system",
        channel: "airbnb",
        at: "2026-12-26T12:00:00Z",
        text: "Reserva confirmada?",
        media: null,
        delivery: "delivered",
        current: false,
      },
      ...guest.map((g, i) => ({
        ref: `hist:guest:h${i + 2}`,
        messageId: "m" + (i + 1),
        speaker: "guest",
        channel: "airbnb",
        at: "2026-12-26T12:01:00Z",
        text: typeof g === "string" ? g : g.text,
        media:
          typeof g === "string"
            ? null
            : { kind: "image", durationMs: null, derivedText: { status: "missing" } },
        delivery: "delivered",
        current: i === guest.length - 1,
      })),
    ],
  }) as unknown as HistoryResult & { status: "available" };

const NOTE = "Vamos passar o final de ano em família na cidade e precisamos de hospedagem";

describe("momento da reserva: só fatos", () => {
  const m = (over: Partial<Parameters<typeof bookingMoment>[0]> = {}) =>
    bookingMoment({
      phase: "pre_stay",
      linked: true,
      bookedMinutesAgo: 1,
      inquiryKind: "none",
      ...over,
    });
  it("reserva vinculada: 0 a 180 min, antes ou durante a estadia", () => {
    for (const bookedMinutesAgo of [0, 1, 180]) expect(m({ bookedMinutesAgo })).toBe("reservada");
    expect(m({ phase: "in_stay" })).toBe("reservada");
    for (const bookedMinutesAgo of [
      180.5,
      600,
      -1,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      null,
      undefined,
    ])
      expect(m({ bookedMinutesAgo })).toBeNull();
    for (const phase of ["post_stay", "inquiry", null] as never[]) expect(m({ phase })).toBeNull();
  });
  it("sem reserva: pedido enviado ou evento ainda ausente; consulta nunca", () => {
    const un = (inquiryKind: "inquiry" | "reservation_request" | "none") =>
      m({ linked: false, phase: "inquiry", bookedMinutesAgo: null, inquiryKind });
    expect(un("reservation_request")).toBe("pedido");
    expect(un("none")).toBe("pedido");
    expect(un("inquiry")).toBeNull();
    const request = {
      linked: false,
      phase: "inquiry",
      bookedMinutesAgo: null,
      inquiryKind: "reservation_request",
    } as const;
    for (const requestOutcome of ["pending", "accepted", undefined] as const)
      expect(m({ ...request, requestOutcome })).toBe("pedido");
    expect(m({ ...request, requestOutcome: "declined" })).toBeNull();
  });
});

describe("o que pode ir à releitura", () => {
  it("nenhuma palavra barra nem concede", () => {
    for (const t of [
      NOTE,
      "Obrigado!",
      "Preciso de um berço",
      "Quanto fica a diária",
      "Vamos levar um cachorro",
    ])
      expect(canRereadBookingNote(reply(), hist(t))).toBe(true);
    expect(readFileSync("src/lib/guest-ai/validation/booking-note.ts", "utf8")).not.toMatch(
      /RegExp|\.match\(|\.test\(/,
    );
  });
  it("qualquer ? ou mídia do turno (rajada inteira) impede; ? em mensagem nossa não conta", () => {
    expect(canRereadBookingNote(reply(), hist(NOTE))).toBe(true);
    expect(canRereadBookingNote(reply(), hist("Olá, tudo bem?", NOTE))).toBe(false);
    expect(canRereadBookingNote(reply(), hist(NOTE, "Tem garagem?"))).toBe(false);
    expect(canRereadBookingNote(reply(), hist({ text: NOTE, media: true }))).toBe(false);
  });
  it.each([
    ["problema", { intents: ["problem_report"] }],
    ["emergência", { intents: ["emergency"] }],
    ["alteração", { intents: ["formal_change_request"], formalChangeRequests: ["guest_count"] }],
    ["encaminhamento", { handoff: { needed: true, question: "?", urgency: "normal" } }],
    ["compromisso", { commitments: ["x"] }],
    ["credencial", { credentialIntent: "would_deliver" }],
    ["contrato sem silêncio", { shouldReply: undefined }],
  ])("nunca: %s", (_n, over) => {
    expect(canRereadBookingNote(reply(over as unknown as Partial<ModelDecision>), hist(NOTE))).toBe(
      false,
    );
  });
});

describe("o que a IA recebe para julgar", () => {
  const input = (over: Partial<SilenceRereadInput> = {}): SilenceRereadInput => ({
    entries: hist(NOTE).entries,
    draft: "A reserva está confirmada.",
    phase: "pre_stay",
    reservationLinked: true,
    bookingMoment: "reservada",
    now: new Date("2026-12-26T12:02:00Z"),
    traceId: "t",
    cost: TEST_COST,
    remainingMs: () => 20_000,
    signal: new AbortController().signal,
    ...over,
  });
  const payload = (i: SilenceRereadInput) => {
    const u = buildSilenceRereadInput(i)!;
    return JSON.parse(u.slice(u.indexOf("{")));
  };
  it("o fato do momento e a situação entram; conversa comum fica como era", () => {
    expect(payload(input())).toMatchObject({
      momento_da_reserva: true,
      situacao: "hospede_com_reserva",
    });
    expect(payload(input({ reservationLinked: false, bookingMoment: "pedido" })).situacao).toBe(
      "pedido_de_reserva",
    );
    expect(payload(input({ bookingMoment: null }))).not.toHaveProperty("momento_da_reserva");
  });
  it("a regra do momento só acompanha o momento", async () => {
    const seen: string[] = [];
    const provider = {
      id: "fake",
      complete: async (r: { messages: Array<{ content: unknown }> }) => (
        seen.push(JSON.stringify(r.messages[0]!.content)),
        {
          kind: "ok",
          text: '{"decisao":"calar","motivo":"x"}',
          finishReason: "stop",
          usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
          requestId: "r",
        }
      ),
    } as never;
    expect((await rereadSilence(input(), { provider })).verdict).toBe("silence");
    await rereadSilence(input({ bookingMoment: null }), { provider });
    expect(seen[0]).toContain("MOMENTO DA RESERVA");
    expect(seen[1]).not.toContain("MOMENTO DA RESERVA");
    expect(BOOKING_MOMENT_RULE).toContain("com ou sem ponto de interrogação");
    expect(SILENCE_REREAD_SYSTEM).toContain("Na dúvida real, ENVIAR");
  });

  it("quem já está no local ou chegando agora para entrar recebe resposta (texto da regra)", () => {
    expect(BOOKING_MOMENT_RULE).toMatch(
      /Já estar no local, ou estar chegando agora para entrar.*ENVIAR/,
    );
  });
  it("resposta a pergunta nossa pendente chega com a pergunta e quem a fez", () => {
    const h = hist("Umas 21h");
    const entries = [
      { ...h.entries[0]!, speaker: "legacy_ai", text: "A que horas vocês chegam?" },
      h.entries[1]!,
    ] as typeof h.entries;
    expect(canRereadBookingNote(reply(), { ...h, entries })).toBe(true);
    const p = payload(input({ entries }));
    expect(p.ultima_mensagem_nossa.quem).toBe("ia");
    expect(JSON.stringify(p.mensagens)).toContain("A que horas vocês chegam?");
  });
});

describe("a conversa longa cabe na releitura (28/12: histórico grande falhava por tamanho, e raciocínio cortava a decisão)", () => {
  it("10 mensagens acentuadas no tamanho máximo e a regra do momento passam, com folga para o raciocínio", async () => {
    const one = hist(NOTE).entries.at(-1)!;
    const entries = Array.from({ length: 12 }, (_, i) => ({
      ...one,
      ref: `hist:guest:h${i}`,
      text: "ã".repeat(900),
    }));
    let out = 0;
    const p = fakeProvider(okJson({ decisao: "calar", motivo: "x" }));
    const provider = {
      id: "fake",
      complete: async (r: ProviderRequest) => (
        (out = r.maxOutputTokens),
        (p.complete as (r: ProviderRequest) => Promise<ProviderOutcome>)(r)
      ),
    } as LlmProvider;
    const r = await rereadSilence(
      {
        entries,
        draft: "ã".repeat(900),
        phase: "inquiry",
        reservationLinked: false,
        bookingMoment: "pedido",
        now: new Date("2026-12-28T17:00:00Z"),
        traceId: "t",
        cost: TEST_COST,
        remainingMs: () => 60_000,
        signal: new AbortController().signal,
      },
      { provider, log: () => {} },
    );
    expect(r.reason).toBe("reread_silence");
    expect(out).toBeGreaterThanOrEqual(800);
  });
});

describe("segunda tentativa da releitura", () => {
  const args = { signal: true, hasReply: true, handoffOrDecision: false };
  const out =
    (verdict: "keep" | "silence" | "failed", reason: SilenceRereadReason) => async () => ({
      verdict,
      reason,
    });
  it("no máximo uma, só para falha passageira, com os dois motivos registrados", async () => {
    for (const reason of [
      "reread_timeout",
      "reread_invalid_output",
      "reread_model_failed",
    ] as const) {
      expect(
        await decideSilence({
          ...args,
          reread: out("failed", reason),
          retry: out("silence", "reread_silence"),
        }),
      ).toEqual({
        silence: true,
        telemetry: { verdict: "silence", reason: "reread_silence", firstFailure: reason },
      });
    }
    const again = vi.fn(out("failed", "reread_timeout"));
    expect(
      await decideSilence({ ...args, reread: out("failed", "reread_model_failed"), retry: again }),
    ).toEqual({
      silence: false,
      telemetry: {
        verdict: "failed",
        reason: "reread_timeout",
        firstFailure: "reread_model_failed",
      },
    });
    expect(again).toHaveBeenCalledTimes(1);
  });
  it("decidiu, ou falhou por prazo, orçamento ou histórico ⇒ nenhuma segunda tentativa", async () => {
    const retry = vi.fn(out("silence", "reread_silence"));
    for (const first of [
      out("keep", "reread_keep"),
      out("silence", "reread_silence"),
      out("failed", "reread_deadline"),
      out("failed", "reread_budget"),
      out("failed", "reread_no_history"),
    ])
      await decideSilence({ ...args, reread: first, retry });
    expect(retry).not.toHaveBeenCalled();
  });
  it("curta e sem tocar nos 8 s do turno: sem folga, nem chama o modelo", async () => {
    const go = async (remaining: number) => {
      let calls = 0;
      // provedor que não responde: só o prazo encerra a chamada
      const provider = {
        id: "fake",
        complete: () => ((calls += 1), new Promise<ProviderOutcome>(() => {})),
      } as unknown as LlmProvider;
      const t0 = Date.now();
      const r = await rereadSilence(
        {
          entries: hist(NOTE).entries,
          draft: "Olá!",
          phase: "pre_stay",
          reservationLinked: true,
          bookingMoment: "reservada",
          now: new Date("2026-12-26T12:02:00Z"),
          traceId: "t",
          cost: TEST_COST,
          remainingMs: () => remaining,
          signal: new AbortController().signal,
          maxTimeoutMs: SILENCE_REREAD_RETRY_TIMEOUT_MS,
        },
        { provider, log: () => {} },
      );
      return { reason: r.reason, calls, ms: Date.now() - t0 };
    };
    const slow = await go(60_000);
    expect(slow).toMatchObject({ reason: "reread_timeout", calls: 1 });
    expect(slow.ms).toBeLessThan(SILENCE_REREAD_RETRY_TIMEOUT_MS + 1_500);
    expect(await go(SILENCE_REREAD_RESERVE_MS + 1_000)).toMatchObject({
      reason: "reread_deadline",
      calls: 0,
    });
  }, 10_000);
});
