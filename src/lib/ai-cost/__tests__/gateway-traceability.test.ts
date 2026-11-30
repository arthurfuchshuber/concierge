// RASTREABILIDADE NO GATEWAY DA IA DE ATENDIMENTO: cada tentativa abre e liquida no livro, com a origem que o chamador
// declarou; nada vai à rede sem registro; nenhuma tentativa some. Transporte falso (nenhuma chamada real ao provedor).
import { describe, expect, it } from "vitest";
import {
  generateGuestLlm,
  requestInputTokenBound,
  validateLlmRequest,
  type GatewayDeps,
} from "@/lib/guest-ai/llm/gateway.server";
import type { LlmRequest } from "@/lib/guest-ai/llm/contracts";
import type { LlmProvider, ProviderOutcome } from "@/lib/guest-ai/llm/providers/types";
import { estimateCostUsd, modelSpec } from "@/lib/guest-ai/llm/models";
import { pricingFor, worstCaseCost, type AttemptOpenResult } from "../ledger";
import { recordingLedger } from "./recording-ledger";

const AT = Date.parse("2026-12-01T12:00:00Z");
const FLASH = "google/gemini-3.8-flash";
const ASTRA = "openai/gpt-6-astra";
const TURN = "0b8a2c0e-5a51-4f0a-9d5e-3a1f6c9e2b11";
const req = (over: Partial<LlmRequest> = {}): LlmRequest => ({
  purpose: "guest_reply",
  cost: { origin: "guest_reply.generation", turnId: TURN },
  model: FLASH,
  messages: [
    { role: "system", content: "Você é o concierge." },
    { role: "user", content: "Que horas é o check-in?" },
  ],
  maxOutputTokens: 512,
  ...over,
});
const ok = (
  usage: ProviderOutcome["usage"] = { inputTokens: 1000, outputTokens: 500, reasoningTokens: 120 },
  text = "Às 15h.",
): ProviderOutcome => ({ kind: "ok", text, finishReason: "stop", usage, requestId: "req-ok" });
const err = (code: string, httpStatus: number | null, retryable = false): ProviderOutcome => ({
  kind: "error",
  error: { code, retryable, httpStatus } as never,
  usage: null,
  requestId: null,
});

function harness(
  script: Array<ProviderOutcome | "hang">,
  answer?: Parameters<typeof recordingLedger>[0],
) {
  const seen: string[] = [];
  let i = 0;
  const provider: LlmProvider = {
    id: "fake",
    async complete(r, signal) {
      seen.push(r.spec.id);
      const step = script[Math.min(i++, script.length - 1)]!;
      if (step === "hang")
        return new Promise<ProviderOutcome>((_, reject) =>
          signal.addEventListener("abort", () => reject(new Error("AbortError")), { once: true }),
        );
      return step;
    },
  };
  const ledger = recordingLedger(answer);
  const deps: GatewayDeps = {
    provider,
    costLedger: ledger,
    wallClock: () => AT,
    log: () => undefined,
  };
  return { seen, ledger, deps };
}
const reserve = (r: LlmRequest) =>
  worstCaseCost(
    pricingFor("lovable-gateway", r.model, AT),
    requestInputTokenBound(validateLlmRequest(r)!),
    r.maxOutputTokens,
  )!;

describe("gateway da IA de atendimento × livro de custos", () => {
  it("chamada concluída: uma tentativa aberta ANTES da rede e liquidada com o consumo do provedor e o preço do catálogo", async () => {
    const order: string[] = [];
    const h = harness([ok()]);
    const open = h.ledger.open.bind(h.ledger);
    h.ledger.open = async (i) => (order.push("open"), open(i));
    const complete = h.deps.provider!.complete.bind(h.deps.provider);
    h.deps.provider = {
      id: "fake",
      complete: async (r, s) => (order.push("network"), complete(r, s)),
    };
    const r = await generateGuestLlm(req(), h.deps);
    expect(r.ok).toBe(true);
    expect(order).toEqual(["open", "network"]);
    expect(h.ledger.opened).toHaveLength(1);
    expect(h.ledger.opened[0]).toMatchObject({
      attemptNo: 1,
      cost: { origin: "guest_reply.generation", turnId: TURN },
      route: "lovable-gateway",
      modelId: FLASH,
      wire: "chat",
      reservedCostUsd: reserve(req()).text,
    });
    expect(h.ledger.opened[0]!.pricing).toMatchObject({
      priced: true,
      rates: { input: { price: "0.75" }, output: { price: "3.75" } },
    });
    expect(h.ledger.settled).toEqual([
      expect.objectContaining({
        attemptId: "att-1",
        outcome: "ok",
        consumption: "measured",
        usageSource: "provider",
        usage: expect.objectContaining({
          inputTokens: 1000,
          outputTokens: 500,
          reasoningTokens: 120,
        }),
        errorCode: null,
        providerRequestId: "req-ok",
      }),
    ]);
    expect(r.telemetry.costUsd).toBe(0.002625); // 1.000 × 0,75 + 500 × 3,75 por 1M
    expect(r.telemetry.costUsd).toBe(estimateCostUsd(modelSpec(FLASH)!, 1000, 500, AT));
  });

  it("retry após falha do provedor: duas tentativas da MESMA chamada, cada uma registrada; a incerta conta pelo pior caso", async () => {
    const h = harness([err("provider_unavailable", 503, true), ok()]);
    const r = await generateGuestLlm(req(), h.deps);
    expect(r.ok).toBe(true);
    expect(
      h.ledger.opened.map((o) => [o.callId === h.ledger.opened[0]!.callId, o.attemptNo]),
    ).toEqual([
      [true, 1],
      [true, 2],
    ]);
    expect(
      h.ledger.settled.map((s) => [
        s.attemptId,
        s.outcome,
        s.consumption,
        s.errorCode,
        s.httpStatus ?? null,
      ]),
    ).toEqual([
      ["att-1", "error", "unknown", "provider_unavailable", 503],
      ["att-2", "ok", "measured", null, null],
    ]);
    expect(r.telemetry.attempts).toBe(2);
    expect(r.telemetry.costUsd).toBeCloseTo(reserve(req()).usd + 0.002625, 10);
  });

  it("recusa sem consumo (429, 402, 401, 404, 400): registrada com custo zero, sem nova tentativa às cegas", async () => {
    for (const [code, status] of [
      ["rate_limited", 429],
      ["billing", 402],
      ["auth", 401],
      ["model_unavailable", 404],
      ["bad_request", 400],
    ] as const) {
      const h = harness([err(code, status)]);
      const r = await generateGuestLlm(req(), h.deps);
      expect(r.ok).toBe(false);
      expect(h.ledger.settled).toEqual([
        expect.objectContaining({
          outcome: "error",
          consumption: "none",
          errorCode: code,
          httpStatus: status,
        }),
      ]);
      expect(r.telemetry.costUsd).toBe(0);
    }
  });

  it("timeout e cancelamento: a tentativa interrompida não some; fica liquidada como resultado incerto (pior caso)", async () => {
    const h = harness(["hang"]);
    const r = await generateGuestLlm(req({ timeoutMs: 1_000 }), h.deps);
    expect(!r.ok && r.error.code).toBe("timeout");
    expect(h.ledger.settled).toEqual([
      expect.objectContaining({
        attemptId: "att-1",
        outcome: "timeout",
        consumption: "unknown",
        errorCode: "timeout",
      }),
    ]);
    expect(r.telemetry.costUsd).toBeCloseTo(reserve(req()).usd, 10);

    const ctrl = new AbortController();
    const h2 = harness(["hang"]);
    const p = generateGuestLlm(req({ signal: ctrl.signal }), h2.deps);
    setTimeout(() => ctrl.abort(), 20);
    const r2 = await p;
    expect(!r2.ok && r2.error.code).toBe("aborted");
    expect(h2.ledger.settled).toEqual([
      expect.objectContaining({ outcome: "aborted", consumption: "unknown" }),
    ]);
  });

  it("consumo parcial: resposta truncada ou inválida já foi processada; o consumo informado é registrado com o código da falha", async () => {
    const h = harness([
      {
        kind: "ok",
        text: "pela met",
        finishReason: "length",
        usage: { inputTokens: 900, outputTokens: 512 },
        requestId: null,
      },
    ]);
    const r = await generateGuestLlm(req(), h.deps);
    expect(!r.ok && r.error.code).toBe("truncated_response");
    expect(h.ledger.settled[0]).toMatchObject({
      outcome: "error",
      consumption: "measured",
      errorCode: "truncated_response",
      usage: { inputTokens: 900, outputTokens: 512 },
    });
    expect(r.telemetry.costUsd).toBe(estimateCostUsd(modelSpec(FLASH)!, 900, 512, AT));
    // provedor não informou o consumo: fica marcado como ESTIMADO, nunca como contagem do provedor
    const h2 = harness([ok(null)]);
    await generateGuestLlm(req(), h2.deps);
    expect(h2.ledger.settled[0]).toMatchObject({
      consumption: "measured",
      usageSource: "estimated",
    });
  });

  it("troca para o modelo reserva: a 2ª tentativa leva o modelo e o preço DELA", async () => {
    const h = harness([err("provider_unavailable", 500, true), ok()]);
    const r = await generateGuestLlm(req({ model: ASTRA }), h.deps);
    expect(r.ok).toBe(true);
    expect(h.seen).toEqual([ASTRA, FLASH]);
    expect(
      h.ledger.opened.map((o) => [
        o.modelId,
        o.wire,
        o.pricing.priced && o.pricing.rates.input!.price,
      ]),
    ).toEqual([
      [ASTRA, "responses", "10"],
      [FLASH, "chat", "0.75"],
    ]);
    expect(r.telemetry.costUsd).toBeCloseTo(reserve(req({ model: ASTRA })).usd + 0.002625, 10);
  });

  it("valor informado pelo provedor na resposta fica ao lado do custo calculado, sem substituí-lo", async () => {
    const h = harness([ok({ inputTokens: 1000, outputTokens: 500, providerCostUsd: 0.0031 })]);
    const r = await generateGuestLlm(req(), h.deps);
    expect(h.ledger.settled[0]).toMatchObject({
      providerCostUsd: "0.0031",
      providerCostSource: "gateway_response_usage",
    });
    expect(r.telemetry.costUsd).toBe(0.002625);
  });

  it("sem registro não há chamada: livro indisponível, recusa do banco ou orçamento esgotado ⇒ nada vai à rede", async () => {
    for (const [answer, code] of [
      [{ kind: "error" }, "cost_ledger_unavailable"],
      [{ kind: "invalid", reason: "scope" }, "cost_ledger_unavailable"],
      [{ kind: "budget_daily_exceeded" }, "budget_daily_exceeded"],
    ] as Array<[AttemptOpenResult, string]>) {
      const h = harness([ok()], () => answer);
      const r = await generateGuestLlm(req(), h.deps);
      expect(!r.ok && r.error.code).toBe(code);
      expect(h.seen).toEqual([]);
      expect(h.ledger.settled).toEqual([]);
      expect(r.telemetry).toMatchObject({ attempts: 0, costUsd: 0 });
    }
  });

  it("origem ausente ou fora da lista e modelo sem preço em vigor: recusa antes de abrir qualquer tentativa", async () => {
    for (const bad of [
      { cost: undefined },
      { cost: { origin: "inventada" } },
      { cost: { origin: "guest_reply.generation" } },
    ] as unknown as Partial<LlmRequest>[]) {
      const h = harness([ok()]);
      const r = await generateGuestLlm(req(bad), h.deps);
      expect(!r.ok && r.error.code).toBe("invalid_request");
      expect(h.seen).toEqual([]);
      expect(h.ledger.opened).toEqual([]);
    }
    const h = harness([ok()]);
    const r = await generateGuestLlm(req(), {
      ...h.deps,
      wallClock: () => Date.parse("2026-11-01T00:00:00Z"),
    });
    expect(!r.ok && r.error.code).toBe("price_unavailable");
    expect(h.seen).toEqual([]);
    expect(h.ledger.opened).toEqual([]);
  });

  it("migration do livro ainda não aplicada: a chamada segue como antes (único caso sem registro, e ele é explícito)", async () => {
    const h = harness([ok()], () => ({ kind: "not_installed" }));
    const r = await generateGuestLlm(req(), h.deps);
    expect(r.ok).toBe(true);
    expect(h.seen).toEqual([FLASH]);
    expect(h.ledger.settled).toEqual([]);
    expect(r.telemetry.costUsd).toBe(0.002625);
  });

  it("o pior caso reservado cobre qualquer consumo real do pedido (entrada em bytes + todo o teto de saída)", () => {
    const r = req({
      messages: [{ role: "user", content: "ação çã".repeat(500) }],
      maxOutputTokens: 4_096,
    });
    const bound = requestInputTokenBound(validateLlmRequest(r)!);
    expect(bound).toBeGreaterThanOrEqual(new TextEncoder().encode("ação çã".repeat(500)).length);
    expect(reserve(r).usd).toBeGreaterThanOrEqual(
      estimateCostUsd(modelSpec(FLASH)!, bound, 4_096, AT),
    );
  });
});

describe("teto do turno cumulativo entre rodadas", () => {
  it("a rodada seguinte parte do que as anteriores já custaram; sem folga, nada vai à rede", async () => {
    const { createTurnGenerator } = await import("@/lib/guest-ai/turn/generator.server");
    const prompt = {
      system: "s",
      messages: [{ role: "user" as const, content: "x".repeat(2_000) }],
    } as never;
    const make = (spentBeforeUsd: number) => {
      const h = harness([ok({ inputTokens: 700, outputTokens: 100 }, '{"ok":true}')]);
      const g = createTurnGenerator({
        cost: { origin: "guest_reply.generation", turnId: TURN },
        modelId: FLASH,
        maxOutputTokens: 1_024,
        reasoningEffort: "low",
        remainingMs: () => 20_000,
        beforeNetwork: async () => true,
        traceId: TURN,
        provider: h.deps.provider,
        maxTurnCostUsd: 0.02,
        spentBeforeUsd,
      });
      return { h, g };
    };
    const first = make(0);
    await first.g.generate(prompt, new AbortController().signal);
    expect(first.h.seen).toHaveLength(1);
    expect(first.g.telemetry().costUsd).toBeGreaterThan(0);
    // a mesma rodada, com o turno já tendo gasto quase todo o teto: bloqueia antes da rede
    const second = make(0.0195);
    await expect(second.g.generate(prompt, new AbortController().signal)).rejects.toMatchObject({
      code: "budget_turn_exceeded",
    });
    expect(second.h.seen).toEqual([]);
    // e o custo que a rodada informa é só o dela (o total do turno é a soma das rodadas)
    const third = make(0.005);
    await third.g.generate(prompt, new AbortController().signal);
    expect(third.g.telemetry().costUsd).toBe(first.g.telemetry().costUsd);
  });
});

describe("prazo vencido durante a abertura da tentativa", () => {
  it("nada vai à rede e, se a abertura se completar depois, a tentativa é liquidada SEM consumo", async () => {
    const h = harness([ok()]);
    let release: (v: { kind: "opened"; attemptId: string }) => void = () => {};
    h.ledger.open = async (i) => {
      h.ledger.opened.push(i);
      return new Promise((resolve) => (release = resolve));
    };
    const r = await generateGuestLlm(req({ timeoutMs: 1_000 }), h.deps);
    expect(!r.ok && r.error.code).toBe("timeout");
    expect(h.seen).toEqual([]);
    expect(r.telemetry).toMatchObject({ attempts: 0, costUsd: 0 });
    release({ kind: "opened", attemptId: "att-tardia" });
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(h.ledger.settled).toEqual([
      { attemptId: "att-tardia", outcome: "aborted", consumption: "none", errorCode: "not_sent" },
    ]);
  });
});
