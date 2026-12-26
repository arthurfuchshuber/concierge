/**
 * Gemini Helium como principal das duas IAs, por configuração (decisão do titular, 26/12/2026). Oráculo:
 *  1. sem chave, nada muda; cada IA tem a sua chave e valor desconhecido volta ao 3.8;
 *  2. `auto` no Helium vai no patamar `medium` (o do 3.8), sem temperatura; no 3.8 o pedido continua igual;
 *  3. o provedor recusa o Helium ⇒ o mesmo pedido, com as ferramentas, segue no 3.8, nas duas IAs;
 *  4. sem corrida paralela, saída com espaço e o teto em dólar do turno comportando o maior pedido já visto.
 * Nenhuma chamada externa: transporte falso.
 */
import { describe, expect, it } from "vitest";
import { TEST_COST } from "@/lib/ai-cost/__tests__/test-cost";
import {
  breakerKey,
  catalogSpec,
  MODEL_HELIUM,
  MODEL_RESERVA,
  MODEL_TITULAR,
} from "@/lib/ai-core/catalog";
import type { ProviderOutcome, ProviderRequest } from "@/lib/ai-core/providers/types";
import { buildChatBody, parseChatPayload } from "@/lib/ai-core/providers/lovable-gateway.server";
import { failure } from "@/lib/ai-core/errors";
import { CircuitBreaker } from "@/lib/ai-core/router/breaker";
import { primaryModelId, usablePrimary } from "@/lib/ai-core/router/primary";
import { guestRouterEnabled } from "@/lib/guest-ai/turn/router-flag";
import { TURN_MAX_COST_USD, turnMaxOutputTokens, turnModelId } from "@/lib/guest-ai/turn/contracts";
import { generateGuestLlm } from "@/lib/guest-ai/llm/gateway.server";
import { estimateCostUsd } from "@/lib/guest-ai/llm/models";
import {
  createTurnGenerator,
  TURN_TOOL_ROUND_RESERVE_TOKENS,
} from "@/lib/guest-ai/turn/generator.server";
import { pricingFor } from "@/lib/ai-cost/ledger";
import { guestAiVersion } from "@/lib/guest-ai/turn/version-mark";
import { AI_MODELS } from "@/lib/llm/models";

const helium = catalogSpec(MODEL_HELIUM)!;
const flash = catalogSpec(MODEL_RESERVA)!;
const ok = (text = '{"ok":true}'): ProviderOutcome => ({
  kind: "ok",
  text,
  finishReason: "stop",
  usage: { inputTokens: 10, outputTokens: 5 },
  requestId: null,
});
const recusa = (status: 400 | 404 | 422): ProviderOutcome => ({
  kind: "error",
  error: failure(status === 404 ? "model_unavailable" : "bad_request", status),
  usage: null,
  requestId: null,
});
const TOOL = {
  name: "consultar",
  description: "consulta",
  parameters: { type: "object", properties: {} },
};

describe("1) a chave de cada IA", () => {
  it("sem chave as duas seguem no 3.8; cada chave só muda a sua IA", () => {
    expect([primaryModelId("assistant", {}), primaryModelId("guest", {}), turnModelId({})]).toEqual(
      [MODEL_RESERVA, MODEL_RESERVA, MODEL_RESERVA],
    );
    const painel = { ASSISTANT_AI_PRIMARY_MODEL: MODEL_HELIUM };
    expect([primaryModelId("assistant", painel), turnModelId(painel)]).toEqual([
      MODEL_HELIUM,
      MODEL_RESERVA,
    ]);
    const hospede = { GUEST_AI_PRIMARY_MODEL: ` ${MODEL_HELIUM} ` };
    expect([primaryModelId("assistant", hospede), turnModelId(hospede)]).toEqual([
      MODEL_RESERVA,
      MODEL_HELIUM,
    ]);
  });
  it("valor desconhecido ou o GPT como principal ⇒ 3.8", () => {
    for (const v of ["", "helium", "x/y", MODEL_TITULAR])
      expect(primaryModelId("guest", { GUEST_AI_PRIMARY_MODEL: v })).toBe(MODEL_RESERVA);
  });
  it("uma configuração só valendo: a chave do principal prevalece sobre `GUEST_AI_MODEL`", () => {
    const env = { GUEST_AI_MODEL: MODEL_TITULAR, GUEST_AI_ROUTER: "on" };
    expect([turnModelId(env), guestRouterEnabled(env)]).toEqual([MODEL_TITULAR, false]);
    const comChave = { ...env, GUEST_AI_PRIMARY_MODEL: MODEL_HELIUM };
    expect([turnModelId(comChave), guestRouterEnabled(comChave)]).toEqual([MODEL_HELIUM, true]);
    expect(turnModelId({ ...env, GUEST_AI_PRIMARY_MODEL: MODEL_RESERVA })).toBe(MODEL_RESERVA);
  });
  it("é principal, não modelo fixado: o router do hóspede continua podendo ligar", () => {
    expect(
      guestRouterEnabled({ GUEST_AI_ROUTER: "on", GUEST_AI_PRIMARY_MODEL: MODEL_HELIUM }),
    ).toBe(true);
  });
  it("cada turno do hóspede fica marcado com outra versão, para comparar com o 3.8", async () => {
    const [antes, depois] = await Promise.all([
      guestAiVersion({}),
      guestAiVersion({ GUEST_AI_PRIMARY_MODEL: MODEL_HELIUM }),
    ]);
    expect([antes.model, depois.model]).toEqual([MODEL_RESERVA, MODEL_HELIUM]);
    expect(depois.code).not.toBe(antes.code);
  });
  it("nenhuma função convencional passa a usar o Helium", () => {
    expect(Object.values(AI_MODELS)).not.toContain(MODEL_HELIUM);
  });
});

describe("2) o pedido enviado", () => {
  const body = (spec: typeof helium, reasoningEffort: "auto" | "low" | "high" | "none") =>
    buildChatBody({
      spec,
      messages: [{ role: "user", content: "oi" }],
      maxOutputTokens: 100,
      reasoningEffort,
      responseFormat: "text",
      temperature: 0.3,
    });
  it("Helium: `auto` vai no patamar `medium`, nível pedido prevalece, temperatura nunca vai", () => {
    expect(body(helium, "auto")).toMatchObject({ model: MODEL_HELIUM, reasoning_effort: "medium" });
    expect(body(helium, "low")["reasoning_effort"]).toBe("low");
    expect(body(helium, "high")["reasoning_effort"]).toBe("high");
    expect(body(helium, "auto")).not.toHaveProperty("temperature");
  });
  it("3.8: `auto` continua sem enviar nada", () => {
    expect(body(flash, "auto")).not.toHaveProperty("reasoning_effort");
    expect(body(flash, "auto")["temperature"]).toBe(0.3);
  });
});

describe("3) provedor recusa o Helium", () => {
  const guest = async (model: string, primeira: ProviderOutcome) => {
    const vistos: string[] = [];
    const r = await generateGuestLlm(
      {
        purpose: "guest_reply",
        model,
        messages: [{ role: "user", content: "oi" }],
        maxOutputTokens: 100,
        reasoningEffort: "auto",
        tools: [TOOL],
        toolChoice: "auto",
        cost: TEST_COST,
      },
      {
        provider: {
          id: "f",
          complete: async (q: ProviderRequest) => (
            vistos.push(q.spec.id),
            vistos.length === 1 ? primeira : ok()
          ),
        },
        log: () => {},
      },
    );
    return { r, vistos };
  };
  it("hóspede: 400, 404, 422 e queda do provedor seguem no 3.8 na mesma chamada, com ferramentas", async () => {
    for (const falha of [
      recusa(400),
      recusa(404),
      recusa(422),
      {
        kind: "error",
        error: failure("provider_unavailable", 503),
        usage: null,
        requestId: null,
      } as ProviderOutcome,
    ]) {
      const { r, vistos } = await guest(MODEL_HELIUM, falha);
      expect(r.ok).toBe(true);
      expect(vistos).toEqual([MODEL_HELIUM, MODEL_RESERVA]);
    }
  });
  it("hóspede: a recusa 400 do Astra e do 3.8 continua sendo falha fechada", async () => {
    for (const m of [MODEL_TITULAR, MODEL_RESERVA]) {
      const { r, vistos } = await guest(m, recusa(400));
      expect(r.ok).toBe(false);
      expect(vistos).toEqual([m]);
    }
  });
});

describe("3b) no meio das consultas, sem queda invisível", () => {
  const pede: ProviderOutcome = {
    kind: "ok",
    text: "",
    finishReason: "tool_calls",
    toolCalls: [
      {
        id: "c1",
        name: "query_portfolio",
        arguments: JSON.stringify({ checkin: "2026-12-27", checkout: "2026-12-28", guests: 2 }),
      },
    ],
    usage: { inputTokens: 100, outputTokens: 10 },
    requestId: null,
  };
  it.each([400, 404, 422] as const)(
    "hóspede, HTTP %s depois da consulta: conclui no 3.8, sem repetir a consulta, com a queda registrada",
    async (status) => {
      const vistos: ProviderRequest[] = [];
      let consultas = 0;
      const respostas = [
        pede,
        recusa(status),
        {
          ...pede,
          toolCalls: [
            {
              ...pede.toolCalls![0]!,
              id: "c2",
              arguments: JSON.stringify({
                checkin: "2026-12-29",
                checkout: "2026-12-30",
                guests: 2,
              }),
            },
          ],
        } as ProviderOutcome,
        ok(),
      ];
      const g = createTurnGenerator({
        cost: TEST_COST,
        modelId: MODEL_HELIUM,
        maxOutputTokens: turnMaxOutputTokens(MODEL_HELIUM),
        reasoningEffort: "auto",
        remainingMs: () => 60_000,
        beforeNetwork: async () => true,
        traceId: "t",
        provider: { id: "f", complete: async (q) => (vistos.push(q), respostas.shift() ?? ok()) },
        log: () => {},
        loadToolContext: async () =>
          ({
            origin: null,
            city: "Foz do Iguaçu",
            region: "PR",
            country: "Brasil",
            surface: "airbnb",
            today: "2026-12-26",
            portfolio: async () => ((consultas += 1), []),
            evidenceScope: { tenantId: "t1" },
          }) as never,
        toolAvailability: { weather: false, flights: false, webSearch: false } as never,
      });
      await g.generate(
        { system: "json", messages: [{ role: "user", content: "oi" }] } as never,
        new AbortController().signal,
      );
      // recusado uma vez, o Helium não é tentado de novo na rodada seguinte
      expect(vistos.map((v) => v.spec.id)).toEqual([
        MODEL_HELIUM,
        MODEL_HELIUM,
        MODEL_RESERVA,
        MODEL_RESERVA,
      ]);
      expect(vistos[2]!.messages).toEqual(vistos[1]!.messages); // o mesmo pedido, com o resultado já lido
      expect(consultas).toBeLessThanOrEqual(2); // uma por pedido do modelo, nenhuma pela recusa
      expect(g.telemetry()).toMatchObject({
        model: MODEL_RESERVA,
        fallbacks: [
          {
            from: MODEL_HELIUM,
            to: MODEL_RESERVA,
            code: status === 404 ? "model_unavailable" : "bad_request",
            httpStatus: status,
          },
        ],
      });
    },
  );
  it("a assinatura que o Helium manda na chamada de ferramenta volta igual para ele e nunca vai a outro modelo", () => {
    const extra = { google: { thought_signature: "ASSINATURA" } };
    const payload = {
      choices: [
        {
          message: {
            content: null,
            tool_calls: [
              {
                id: "g1",
                type: "function",
                extra_content: extra,
                function: { name: "consultar", arguments: "{}" },
              },
            ],
          },
          finish_reason: "tool_calls",
        },
      ],
    };
    const toolCalls = parseChatPayload(payload, 5, MODEL_HELIUM)!.toolCalls!;
    const pedido = (spec: typeof helium) =>
      JSON.stringify(
        buildChatBody({
          spec,
          messages: [
            { role: "user", content: "oi" },
            { role: "assistant", content: "", toolCalls },
            { role: "tool", toolCallId: "g1", content: "{}" },
          ],
          maxOutputTokens: 100,
          reasoningEffort: "auto",
          responseFormat: "text",
          temperature: null,
        }),
      );
    expect(pedido(helium)).toContain(JSON.stringify({ extra_content: extra }).slice(1, -1));
    expect(pedido(flash)).not.toContain("ASSINATURA");
    // 3.8: nada muda, o metadado continua sendo descartado
    expect(parseChatPayload(payload, 5)!.toolCalls![0]).not.toHaveProperty("extra");
  });
});

describe("3c) circuito separado", () => {
  it("o circuito do Helium aberto não bloqueia o 3.8, que assume; e a do 3.8 não bloqueia o Helium", () => {
    const b = new CircuitBreaker({ onEvent: () => {} });
    for (let i = 0; i < 3; i++) b.acquire(breakerKey(helium))!.settle("fail");
    const pode = (k: string) => b.canUse(k);
    expect([pode(breakerKey(helium)), pode(breakerKey(flash))]).toEqual([false, true]);
    expect(usablePrimary(MODEL_HELIUM, pode).id).toBe(MODEL_RESERVA);
    expect(usablePrimary(MODEL_RESERVA, pode).id).toBe(MODEL_RESERVA);
    for (let i = 0; i < 3; i++) b.acquire(breakerKey(flash))!.settle("fail");
    expect(usablePrimary(MODEL_HELIUM, pode).id).toBe(MODEL_HELIUM); // os dois fora: a rota de sempre decide (GPT)
  });
  it("hóspede: com o circuito do Helium aberto, a chamada vai ao 3.8 e isso fica registrado", async () => {
    const breaker = new CircuitBreaker({ onEvent: () => {} });
    for (let i = 0; i < 3; i++) breaker.acquire(breakerKey(helium))!.settle("fail");
    const vistos: string[] = [];
    const r = await generateGuestLlm(
      {
        purpose: "guest_reply",
        model: MODEL_HELIUM,
        messages: [{ role: "user", content: "oi" }],
        maxOutputTokens: 100,
        reasoningEffort: "auto",
        cost: TEST_COST,
      },
      {
        provider: { id: "f", complete: async (q) => (vistos.push(q.spec.id), ok()) },
        log: () => {},
        breaker,
      },
    );
    expect(vistos).toEqual([MODEL_RESERVA]);
    expect(r.telemetry).toMatchObject({
      model: MODEL_RESERVA,
      fallback: { from: MODEL_HELIUM, code: "breaker_open", httpStatus: null },
    });
  });
});

describe("4) consumo", () => {
  it("preço do Helium no catálogo: o do 3.8 em janeiro, com a leitura de cache pela metade", () => {
    const jan = Date.parse("2027-01-02T00:00:00Z");
    expect(pricingFor(helium.provider, MODEL_HELIUM, jan).priced).toBe(true);
    expect(estimateCostUsd(helium, 1_000_000, 0, jan)).toBeCloseTo(
      estimateCostUsd(flash, 1_000_000, 0, jan),
      8,
    );
    expect(estimateCostUsd(helium, 0, 1_000_000, jan)).toBeCloseTo(
      estimateCostUsd(flash, 0, 1_000_000, jan),
      8,
    );
  });
  it("o maior pedido já visto (213 mil bytes) com uma consulta cabe no teto do turno, com a saída cheia", () => {
    const at = Date.parse("2026-12-27T00:00:00Z");
    const out = turnMaxOutputTokens(MODEL_HELIUM);
    expect(out).toBe(8_192);
    expect(turnMaxOutputTokens(MODEL_RESERVA)).toBe(4_096);
    const total =
      estimateCostUsd(helium, 214_000, out, at) +
      estimateCostUsd(helium, 214_000 + TURN_TOOL_ROUND_RESERVE_TOKENS, out, at);
    expect(total).toBeLessThan(TURN_MAX_COST_USD);
  });
  it("hóspede: demora do Helium não abre corrida paralela com o 3.8", async () => {
    const vistos: string[] = [];
    const g = createTurnGenerator({
      cost: TEST_COST,
      modelId: MODEL_HELIUM,
      maxOutputTokens: turnMaxOutputTokens(MODEL_HELIUM),
      reasoningEffort: "auto",
      remainingMs: () => 5_000, // corrida abriria em 2,5 s
      beforeNetwork: async () => true,
      traceId: "t",
      provider: {
        id: "f",
        complete: async (q) => (
          vistos.push(`${q.spec.id}:${q.maxOutputTokens}`),
          await new Promise((r) => setTimeout(r, 2_800)),
          ok()
        ),
      },
      log: () => {},
    });
    await g.generate(
      { system: "json", messages: [{ role: "user", content: "oi" }] } as never,
      new AbortController().signal,
    );
    expect(vistos).toEqual([`${MODEL_HELIUM}:8192`]);
  });
});
