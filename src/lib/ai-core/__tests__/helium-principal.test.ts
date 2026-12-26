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
import { catalogSpec, MODEL_HELIUM, MODEL_RESERVA, MODEL_TITULAR } from "@/lib/ai-core/catalog";
import type {
  AgentLlmProvider,
  AgentProviderRequest,
  ProviderOutcome,
  ProviderRequest,
} from "@/lib/ai-core/providers/types";
import { withFamilyFallback } from "@/lib/ai-core/providers/family-fallback";
import { buildChatBody } from "@/lib/ai-core/providers/lovable-gateway.server";
import { failure } from "@/lib/ai-core/errors";
import { primaryModelId } from "@/lib/ai-core/router/primary";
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
const recusa = (status: 400 | 404): ProviderOutcome => ({
  kind: "error",
  error: failure(status === 400 ? "bad_request" : "model_unavailable", status),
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
  const req: AgentProviderRequest = {
    spec: helium,
    messages: [{ role: "user", content: "oi" }],
    maxOutputTokens: null,
    reasoningEffort: "auto",
    responseFormat: "text",
    temperature: null,
    tools: [TOOL],
    toolChoice: "auto",
  } as AgentProviderRequest;
  const falso = (respostas: ProviderOutcome[]) => {
    const vistos: AgentProviderRequest[] = [];
    const p: AgentLlmProvider = {
      id: "f",
      complete: async (r) => (vistos.push(r), respostas.shift() ?? ok()),
    };
    return { p, vistos };
  };
  it.each([400, 404] as const)(
    "Painel, HTTP %s: segue no 3.8 com as ferramentas e não tenta o Helium de novo no turno",
    async (status) => {
      const { p, vistos } = falso([recusa(status)]);
      const avisos: string[] = [];
      const w = withFamilyFallback(p, (de, para) => avisos.push(`${de}>${para}`));
      expect((await w.complete(req, new AbortController().signal)).kind).toBe("ok");
      await w.complete(req, new AbortController().signal);
      expect(vistos.map((v) => v.spec.id)).toEqual([MODEL_HELIUM, MODEL_RESERVA, MODEL_RESERVA]);
      expect(vistos[1]!.tools).toEqual([TOOL]);
      expect(avisos).toEqual([`${MODEL_HELIUM}>${MODEL_RESERVA}`]);
    },
  );
  it("Painel: falha do provedor (5xx) não é recusa do modelo, e o 3.8 recusado não tem para onde ir", async () => {
    const a = falso([
      { kind: "error", error: failure("provider_unavailable", 503), usage: null, requestId: null },
    ]);
    expect((await withFamilyFallback(a.p).complete(req, new AbortController().signal)).kind).toBe(
      "error",
    );
    expect(a.vistos).toHaveLength(1);
    const b = falso([recusa(400)]);
    expect(
      (
        await withFamilyFallback(b.p).complete(
          { ...req, spec: flash },
          new AbortController().signal,
        )
      ).kind,
    ).toBe("error");
    expect(b.vistos).toHaveLength(1);
  });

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
  it("hóspede: 400, 404 e queda do provedor seguem no 3.8 na mesma chamada, com ferramentas", async () => {
    for (const falha of [
      recusa(400),
      recusa(404),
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
