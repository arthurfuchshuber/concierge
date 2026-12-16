/**
 * 7.2.10-A2: o transporte comum ganhou o que o agente da Operational AI precisa (esforço nativo `max`, teto de saída
 * ausente, ferramentas estritas, texto em fluxo, teto de chamadas por resposta) SEM mudar o pedido da Guest AI.
 */
import { describe, expect, it } from "vitest";
import { MODEL_RESERVA, MODEL_TITULAR, catalogSpec } from "@/lib/ai-core/catalog";
import {
  buildChatBody,
  buildResponsesBody,
  createLovableGatewayAgentProvider,
  textDeltaOf,
} from "@/lib/ai-core/providers/lovable-gateway.server";
import type { ProviderRequest } from "@/lib/ai-core/providers/types";

const astra = catalogSpec(MODEL_RESERVA)!.wire === "responses" ? catalogSpec(MODEL_RESERVA)! : catalogSpec(MODEL_TITULAR)!;
const flash = catalogSpec(MODEL_RESERVA)!.wire === "chat" ? catalogSpec(MODEL_RESERVA)! : catalogSpec(MODEL_TITULAR)!;
const tool = { name: "ler", description: "d", parameters: { type: "object", properties: {} } };

const guestReq: ProviderRequest = {
  spec: astra,
  messages: [{ role: "user", content: "oi" }],
  maxOutputTokens: 800,
  reasoningEffort: "low",
  responseFormat: "text",
  temperature: null,
  tools: [tool],
};

describe("pedido da Guest AI inalterado", () => {
  it("responses: teto enviado, ferramenta sem strict", () => {
    const b = buildResponsesBody(guestReq);
    expect(b["max_output_tokens"]).toBe(800);
    expect((b["tools"] as Array<Record<string, unknown>>)[0]).not.toHaveProperty("strict");
  });
  it("chat: teto enviado", () => {
    expect(buildChatBody({ ...guestReq, spec: flash })["max_tokens"]).toBe(800);
  });
});

describe("pedido do agente", () => {
  it("max nativo, teto ausente e ferramenta estrita", () => {
    const b = buildResponsesBody({ ...guestReq, reasoningEffort: "max", maxOutputTokens: null, tools: [{ ...tool, strict: true }] });
    expect(b["reasoning"]).toEqual({ effort: "max" });
    expect(b).not.toHaveProperty("max_output_tokens");
    expect((b["tools"] as Array<Record<string, unknown>>)[0]!["strict"]).toBe(true);
    expect(buildChatBody({ ...guestReq, spec: flash, maxOutputTokens: null })).not.toHaveProperty("max_tokens");
  });

  it("texto em fluxo chega pedaço a pedaço e um ouvinte quebrado não derruba a geração", async () => {
    const evt = (o: unknown) => `data: ${JSON.stringify(o)}\n\n`;
    const parts = [
      evt({ type: "response.output_text.delta", delta: "Olá" }),
      evt({ type: "response.output_text.delta", delta: " mundo" }),
      evt({ type: "response.completed", response: { output_text: "Olá mundo", output: [], usage: { input_tokens: 3, output_tokens: 2 } } }),
    ];
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        for (const p of parts) c.enqueue(new TextEncoder().encode(p));
        c.close();
      },
    });
    const got: string[] = [];
    const provider = createLovableGatewayAgentProvider({ getApiKey: () => "k", fetch: async () => new Response(body, { status: 200 }) });
    const out = await provider.complete(
      {
        ...guestReq,
        maxOutputTokens: null,
        onTextDelta: (d) => {
          got.push(d);
          if (got.length === 1) throw new Error("ouvinte caiu");
        },
      },
      new AbortController().signal,
    );
    expect(got).toEqual(["Olá", " mundo"]);
    expect(out).toMatchObject({ kind: "ok", text: "Olá mundo", finishReason: "stop" });
  });

  it("teto de chamadas por resposta configurável (o padrão da Guest AI continua 6)", async () => {
    const calls = Array.from({ length: 9 }, (_, i) => ({ type: "function_call", call_id: `c${i}`, name: "ler", arguments: "{}" }));
    const raw = `data: ${JSON.stringify({ type: "response.completed", response: { output: calls } })}\n\n`;
    const mk = () => createLovableGatewayAgentProvider({ getApiKey: () => "k", fetch: async () => new Response(raw, { status: 200 }) });
    const many = await mk().complete({ ...guestReq, maxOutputTokens: null, maxToolCalls: 64 }, new AbortController().signal);
    const few = await mk().complete({ ...guestReq, maxOutputTokens: null }, new AbortController().signal);
    expect(many.kind === "ok" && many.toolCalls?.length).toBe(9);
    expect(few.kind === "ok" && few.toolCalls?.length).toBe(6);
  });

  it("textDeltaOf só reconhece pedaço de texto", () => {
    expect(textDeltaOf('data: {"type":"response.output_text.delta","delta":"x"}')).toBe("x");
    expect(textDeltaOf('data: {"type":"response.completed"}')).toBeNull();
    expect(textDeltaOf("data: {quebrado")).toBeNull();
    expect(textDeltaOf("event: x")).toBeNull();
  });
});
