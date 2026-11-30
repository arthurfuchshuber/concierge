// CHAMADA MEDIDA das funcionalidades convencionais: cada tentativa HTTP abre e liquida no livro; sem registro não sai.
import { describe, expect, it } from "vitest";
import {
  AiCostLedgerError,
  meteredFetch,
  readUsageFromBody,
  type MeteredCall,
} from "../metered-fetch.server";
import { recordingLedger } from "./recording-ledger";

const AT = Date.parse("2026-12-01T12:00:00Z");
const URL_CHAT = "https://ai.gateway.lovable.dev/v1/chat/completions";
const P1 = "00000000-0000-4000-8000-0000000000a1";
const call = (over: Partial<MeteredCall> = {}): MeteredCall => ({
  cost: { origin: "guide.daily_tip", propertyId: P1 },
  model: "google/gemini-3.8-flash",
  wire: "chat",
  ...over,
});
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
const fetcher = (script: Array<Response | Error>) => {
  let i = 0;
  const seen: string[] = [];
  const fn = (async (url: string) => {
    seen.push(url);
    const step = script[Math.min(i++, script.length - 1)]!;
    if (step instanceof Error) throw step;
    return step;
  }) as unknown as typeof fetch;
  return { fn, seen };
};
const CHAT = {
  choices: [{ message: { content: "ok" } }],
  usage: {
    prompt_tokens: 300,
    completion_tokens: 40,
    total_tokens: 340,
    completion_tokens_details: { reasoning_tokens: 12 },
    prompt_tokens_details: { cached_tokens: 100 },
  },
};

describe("chamada medida ao gateway de IA", () => {
  it("resposta com consumo: abre antes da rede, liquida com os tokens do provedor e devolve a resposta original intacta", async () => {
    const ledger = recordingLedger();
    const f = fetcher([json(CHAT, 200, { "x-request-id": "gw-1" })]);
    const { res } = await meteredFetch(URL_CHAT, { method: "POST", body: "{}" }, call(), {
      ledger,
      fetchImpl: f.fn,
      now: () => AT,
    });
    expect(await res.json()).toEqual(CHAT);
    expect(ledger.opened).toEqual([
      expect.objectContaining({
        attemptNo: 1,
        cost: { origin: "guide.daily_tip", propertyId: P1 },
        route: "lovable-gateway",
        modelId: "google/gemini-3.8-flash",
        wire: "chat",
        reservedCostUsd: null,
      }),
    ]);
    expect(ledger.opened[0]!.pricing).toMatchObject({ priced: true });
    expect(ledger.settled).toEqual([
      expect.objectContaining({
        attemptId: "att-1",
        outcome: "ok",
        consumption: "measured",
        usageSource: "provider",
        usage: { inputTokens: 300, outputTokens: 40, reasoningTokens: 12, cachedInputTokens: 100 },
        providerRequestId: "gw-1",
        providerCostUsd: null,
      }),
    ]);
  });

  it("modelo sem preço no catálogo: é chamado e registrado como sem preço, com o consumo informado (nunca valor presumido)", async () => {
    const ledger = recordingLedger();
    const f = fetcher([
      json({
        text: "olá",
        usage: { type: "tokens", input_tokens: 80, output_tokens: 9, total_tokens: 89 },
      }),
    ]);
    await meteredFetch(
      "https://ai.gateway.lovable.dev/v1/audio/transcriptions",
      { method: "POST" },
      call({
        cost: { origin: "audio.transcription", propertyId: P1 },
        model: "openai/gpt-4o-transcribe",
        wire: "audio_transcription",
      }),
      { ledger, fetchImpl: f.fn, now: () => AT },
    );
    expect(ledger.opened[0]!.pricing).toEqual({ priced: false, reason: "unknown_model" });
    expect(ledger.settled[0]).toMatchObject({
      consumption: "measured",
      usage: { inputTokens: 80, outputTokens: 9 },
    });
  });

  it("4xx = recusa sem consumo; 5xx = incerto; com nova tentativa, cada tentativa HTTP é uma tentativa no livro", async () => {
    const l1 = recordingLedger();
    const r1 = await meteredFetch(URL_CHAT, {}, call(), {
      ledger: l1,
      fetchImpl: fetcher([json({ error: "x" }, 429)]).fn,
      now: () => AT,
    });
    expect(r1.res.status).toBe(429);
    expect(l1.settled).toEqual([
      expect.objectContaining({
        outcome: "error",
        consumption: "none",
        errorCode: "http_429",
        httpStatus: 429,
      }),
    ]);

    const l2 = recordingLedger();
    const f2 = fetcher([json({}, 503), json(CHAT)]);
    const r2 = await meteredFetch(URL_CHAT, {}, call(), {
      ledger: l2,
      fetchImpl: f2.fn,
      now: () => AT,
      retries: 1,
      backoffMs: 1,
    });
    expect(r2.res.status).toBe(200);
    expect(l2.opened.map((o) => [o.attemptNo, o.callId === l2.opened[0]!.callId])).toEqual([
      [1, true],
      [2, true],
    ]);
    expect(l2.settled.map((s) => [s.outcome, s.consumption])).toEqual([
      ["error", "unknown"],
      ["ok", "measured"],
    ]);

    const l3 = recordingLedger();
    const r3 = await meteredFetch(URL_CHAT, {}, call(), {
      ledger: l3,
      fetchImpl: fetcher([json({}, 500)]).fn,
      now: () => AT,
    });
    expect(r3.res.status).toBe(500);
    expect(l3.settled).toEqual([
      expect.objectContaining({ consumption: "unknown", httpStatus: 500 }),
    ]);
  });

  it("queda de rede e cancelamento: a tentativa fica registrada como incerta e o erro segue para quem chamou", async () => {
    const l1 = recordingLedger();
    await expect(
      meteredFetch(URL_CHAT, {}, call(), {
        ledger: l1,
        fetchImpl: fetcher([new Error("ECONNRESET")]).fn,
        now: () => AT,
      }),
    ).rejects.toThrow("ECONNRESET");
    expect(l1.settled).toEqual([
      expect.objectContaining({ outcome: "error", consumption: "unknown", errorCode: "network" }),
    ]);
    const ctrl = new AbortController();
    ctrl.abort();
    const l2 = recordingLedger();
    await expect(
      meteredFetch(URL_CHAT, { signal: ctrl.signal }, call(), {
        ledger: l2,
        fetchImpl: fetcher([new Error("AbortError")]).fn,
        now: () => AT,
        retries: 1,
      }),
    ).rejects.toThrow();
    expect(l2.opened).toHaveLength(1); // cancelado por quem chamou: sem nova tentativa
    expect(l2.settled).toEqual([
      expect.objectContaining({ outcome: "aborted", consumption: "unknown" }),
    ]);
  });

  it("resposta sem consumo informado: custo desconhecido, marcado como tal", async () => {
    const ledger = recordingLedger();
    await meteredFetch(URL_CHAT, {}, call(), {
      ledger,
      fetchImpl: fetcher([json({ choices: [] })]).fn,
      now: () => AT,
    });
    expect(ledger.settled).toEqual([
      expect.objectContaining({ outcome: "ok", consumption: "unknown" }),
    ]);
  });

  it("fluxo (Responses): a liquidação é de quem lê o fluxo, uma única vez", async () => {
    const ledger = recordingLedger();
    const { res, settle } = await meteredFetch(
      "https://ai.gateway.lovable.dev/v1/responses",
      {},
      call({
        cost: { origin: "panel.assistant", tenantId: P1 },
        model: "openai/gpt-6-astra",
        wire: "responses",
      }),
      {
        ledger,
        fetchImpl: fetcher([new Response("data: {}\n\n", { status: 200 })]).fn,
        now: () => AT,
        deferSettle: true,
      },
    );
    expect(res.ok).toBe(true);
    expect(ledger.settled).toEqual([]);
    await settle({
      outcome: "ok",
      consumption: "measured",
      usageSource: "provider",
      usage: { inputTokens: 5000, outputTokens: 700 },
    });
    await settle({ outcome: "error", consumption: "unknown" });
    expect(ledger.settled).toEqual([
      expect.objectContaining({
        attemptId: "att-1",
        outcome: "ok",
        usage: { inputTokens: 5000, outputTokens: 700 },
      }),
    ]);
  });

  it("sem registro não sai: origem inválida, livro indisponível ou recusa do banco ⇒ erro próprio e NENHUMA chamada de rede", async () => {
    const f = fetcher([json(CHAT)]);
    await expect(
      meteredFetch(URL_CHAT, {}, call({ cost: { origin: "inventada" } as never }), {
        ledger: recordingLedger(),
        fetchImpl: f.fn,
      }),
    ).rejects.toBeInstanceOf(AiCostLedgerError);
    await expect(
      meteredFetch(URL_CHAT, {}, call({ cost: { origin: "guide.daily_tip" } }), {
        ledger: recordingLedger(),
        fetchImpl: f.fn,
      }),
    ).rejects.toMatchObject({ code: "invalid_cost_context" });
    await expect(
      meteredFetch(URL_CHAT, {}, call(), {
        ledger: recordingLedger(() => ({ kind: "error" })),
        fetchImpl: f.fn,
      }),
    ).rejects.toMatchObject({ code: "ledger_unavailable" });
    await expect(
      meteredFetch(URL_CHAT, {}, call(), {
        ledger: recordingLedger(() => ({ kind: "invalid", reason: "property" })),
        fetchImpl: f.fn,
      }),
    ).rejects.toMatchObject({ code: "ledger_unavailable" });
    expect(f.seen).toEqual([]);
    // migration ainda não aplicada: segue como antes, sem liquidação
    const pending = recordingLedger(() => ({ kind: "not_installed" }));
    expect(
      (
        await meteredFetch(URL_CHAT, {}, call(), {
          ledger: pending,
          fetchImpl: f.fn,
          now: () => AT,
        })
      ).res.status,
    ).toBe(200);
    expect(pending.settled).toEqual([]);
  });

  it("leitura do consumo: os dois formatos do gateway, embeddings sem saída e custo informado pelo provedor", () => {
    expect(
      readUsageFromBody(
        {
          usage: {
            input_tokens: 10,
            output_tokens: 3,
            output_tokens_details: { reasoning_tokens: 2 },
            input_tokens_details: { cached_tokens: 4 },
          },
        },
        "responses",
      ),
    ).toEqual({
      usage: { inputTokens: 10, outputTokens: 3, reasoningTokens: 2, cachedInputTokens: 4 },
      providerCostUsd: null,
    });
    expect(
      readUsageFromBody({ usage: { prompt_tokens: 25, total_tokens: 25 } }, "embeddings"),
    ).toEqual({ usage: { inputTokens: 25, outputTokens: 0 }, providerCostUsd: null });
    expect(
      readUsageFromBody(
        { usage: { prompt_tokens: 25, completion_tokens: 5, cost: 0.00012 } },
        "chat",
      )?.providerCostUsd,
    ).toBe("0.00012");
    for (const none of [
      null,
      {},
      { usage: null },
      { usage: { prompt_tokens: 25 } },
      { usage: { completion_tokens: -1, prompt_tokens: 1 } },
    ])
      expect(readUsageFromBody(none, "chat")).toBeNull();
  });
});
