import { describe, expect, it, vi } from "vitest";
import { PRICE_CATALOG_VERSION } from "@/lib/ai-pricing/catalog";
import { TURN_DEFAULT_LISTING_DAILY_COST_USD, TURN_MAX_COST_USD } from "@/lib/guest-ai/turn/contracts";
import {
  calculatedCostUsd,
  isValidCostContext,
  openPayload,
  pricingFor,
  settlePayload,
  worstCaseCost,
  type AttemptOpenInput,
} from "../ledger";
import { NOT_INSTALLED_RECHECK_MS, createAiCostLedger, type AiCostRpc } from "../ledger.server";
import { AI_COST_ORIGINS, aiCostDomain, isAiCostOrigin } from "../origins";
import { tenantOfUser, userCostContext } from "../tenant.server";

const AT = Date.parse("2026-12-01T00:00:00Z");
const FLASH = "google/gemini-3.8-flash";
const C1 = "00000000-0000-4000-8000-0000000000c1";
const input = (over: Partial<AttemptOpenInput> = {}): AttemptOpenInput => ({
  callId: "11111111-1111-4111-8111-111111111111",
  attemptNo: 1,
  cost: { origin: "incident.detection", conversationId: C1 },
  route: "lovable-gateway",
  modelId: FLASH,
  wire: "chat",
  pricing: pricingFor("lovable-gateway", FLASH, AT),
  reservedCostUsd: "0.01",
  traceId: null,
  ...over,
});

describe("origens e contexto do custo", () => {
  it("lista fechada, cada origem com domínio; só a IA de atendimento entra no orçamento existente", () => {
    expect(Object.keys(AI_COST_ORIGINS).length).toBe(24);
    expect(
      isAiCostOrigin("guest_reply.generation") &&
        !isAiCostOrigin("qualquer.coisa") &&
        !isAiCostOrigin(null),
    ).toBe(true);
    const guest = Object.keys(AI_COST_ORIGINS)
      .filter((o) => aiCostDomain(o as never) === "guest_ai")
      .sort();
    expect(guest).toEqual([
      "guest_memory.stay_summary",
      "guest_reply.decision_reply",
      "guest_reply.decision_topic",
      "guest_reply.generation",
      "guest_reply.ops_signals",
      "guest_reply.surroundings",
      "incident.detection",
      "learning.resolved_conversation",
      "learning.team_message",
      "team_assist.instructed_reply",
      "team_assist.regional_classification",
      "team_assist.scope_warning",
    ]);
  });

  it("contexto válido exige origem da lista e ao menos um identificador, ou o motivo explícito da falta", () => {
    expect(isValidCostContext({ origin: "translation.message", propertyId: C1 })).toBe(true);
    expect(
      isValidCostContext({
        origin: "guide.city_news_curation",
        unattributedReason: "platform_shared_city_content",
      }),
    ).toBe(true);
    for (const bad of [
      null,
      {},
      { origin: "x.y", propertyId: C1 },
      { origin: "translation.message" },
      { origin: "translation.message", propertyId: "" },
      { origin: "translation.message", propertyId: "id com espaço" },
      { origin: "translation.message", unattributedReason: "Motivo Livre" },
      { origin: "translation.message", tenantId: 42 },
    ])
      expect(isValidCostContext(bad), JSON.stringify(bad)).toBe(false);
  });

  it("preço aplicado, custo calculado e pior caso vêm do catálogo; sem preço não há número", () => {
    const p = pricingFor("lovable-gateway", FLASH, AT);
    expect(p.priced && p.catalogVersion).toBe(PRICE_CATALOG_VERSION);
    expect(calculatedCostUsd(p, { inputTokens: 1000, outputTokens: 500 })).toBe(0.002625);
    expect(worstCaseCost(p, 20_000, 4_096)).toEqual({ usd: 0.03036, text: "0.03036" });
    expect(worstCaseCost(p, 20_000, null)).toBeNull();
    const none = pricingFor("lovable-gateway", "openai/gpt-4o-transcribe", AT);
    expect(none).toEqual({ priced: false, reason: "unknown_model" });
    expect(calculatedCostUsd(none, { inputTokens: 10, outputTokens: 10 })).toBeNull();
    expect(worstCaseCost(none, 10, 10)).toBeNull();
  });

  it("corpo da abertura leva origem, identificadores, rota, preço aplicado com as chaves das versões e o pior caso", () => {
    expect(openPayload(input(), { dailyCostLimitUsd: 1, turnCostCeilingUsd: 1 })).toEqual({
      ai_call_id: "11111111-1111-4111-8111-111111111111",
      attempt_no: 1,
      origin: "incident.detection",
      tenant_id: null,
      property_id: null,
      reservation_id: null,
      conversation_id: C1,
      turn_id: null,
      message_id: null,
      unattributed_reason: null,
      route: "lovable-gateway",
      upstream_provider: "google",
      model_id: FLASH,
      wire: "chat",
      price_modality: "gemini-developer-api:paid:standard",
      price_input: "0.75",
      price_output: "3.75",
      price_cache_read: "0.075",
      price_keys: {
        input:
          "lovable-gateway|google/gemini-3.8-flash|gemini-developer-api:paid:standard|input|2026-11-29T00:00:00Z|r1",
        output:
          "lovable-gateway|google/gemini-3.8-flash|gemini-developer-api:paid:standard|output|2026-11-29T00:00:00Z|r1",
        cache_read:
          "lovable-gateway|google/gemini-3.8-flash|gemini-developer-api:paid:standard|cache_read|2026-11-29T00:00:00Z|r1",
      },
      catalog_version: PRICE_CATALOG_VERSION,
      reserved_cost_usd: "0.01",
      trace_id: null,
      daily_cost_limit_usd: "1",
      turn_cost_ceiling_usd: "1",
    });
    const unpriced = openPayload(
      input({ pricing: { priced: false, reason: "unknown_model" }, reservedCostUsd: null }),
      null,
    );
    expect(unpriced).toMatchObject({
      price_input: null,
      price_output: null,
      price_keys: null,
      catalog_version: null,
      reserved_cost_usd: null,
      daily_cost_limit_usd: null,
    });
  });

  it("corpo da liquidação nunca inventa consumo: sem contagem, 'measured' vira 'unknown'", () => {
    expect(
      settlePayload({
        attemptId: "a",
        outcome: "ok",
        consumption: "measured",
        usageSource: "provider",
        usage: { inputTokens: 10, outputTokens: 4, reasoningTokens: 1, cachedInputTokens: 2 },
      }),
    ).toMatchObject({
      consumption: "measured",
      usage_source: "provider",
      input_tokens: 10,
      output_tokens: 4,
      reasoning_tokens: 1,
      cached_input_tokens: 2,
      provider_cost_usd: null,
      provider_cost_source: null,
    });
    expect(settlePayload({ attemptId: "a", outcome: "ok", consumption: "measured" })).toMatchObject(
      { consumption: "unknown", input_tokens: null, output_tokens: null, usage_source: null },
    );
    expect(
      settlePayload({
        attemptId: "a",
        outcome: "error",
        consumption: "none",
        errorCode: "rate_limited",
        httpStatus: 429,
      }),
    ).toMatchObject({ consumption: "none", error_code: "rate_limited", http_status: 429 });
    expect(
      settlePayload({
        attemptId: "a",
        outcome: "ok",
        consumption: "measured",
        usage: { inputTokens: 1, outputTokens: 1 },
        providerCostUsd: "0.002",
      }),
    ).toMatchObject({ provider_cost_usd: "0.002", provider_cost_source: "provider_response" });
  });
});

describe("porta do livro para o banco", () => {
  const make = (answers: Array<{ data: unknown; error: { code?: string } | null } | Error>) => {
    const calls: Array<{ fn: string; p: Record<string, unknown> }> = [];
    const alerts: string[] = [];
    let clock = 1_000;
    const rpc: AiCostRpc = async (fn, args) => {
      calls.push({ fn, p: args.p });
      const a = answers[Math.min(calls.length - 1, answers.length - 1)]!;
      if (a instanceof Error) throw a;
      return a;
    };
    const ledger = createAiCostLedger(rpc, {
      env: {},
      now: () => clock,
      alert: (code) => alerts.push(code),
    });
    return { ledger, calls, alerts, tick: (ms: number) => (clock += ms) };
  };

  it("aberta: devolve o identificador da tentativa; a IA de atendimento leva os MESMOS parâmetros de teto da reivindicação do turno", async () => {
    const h = make([{ data: { result: "opened", attempt_id: "att-1" }, error: null }]);
    expect(await h.ledger.open(input())).toEqual({ kind: "opened", attemptId: "att-1" });
    expect(h.calls[0]).toMatchObject({
      fn: "ai_cost_open_attempt",
      p: { daily_cost_limit_usd: "2.5", turn_cost_ceiling_usd: String(TURN_MAX_COST_USD) },
    });
    await h.ledger.open(input({ cost: { origin: "translation.message", propertyId: C1 } }));
    expect(h.calls[1]!.p).toMatchObject({
      daily_cost_limit_usd: null,
      turn_cost_ceiling_usd: null,
    }); // convencional: sem orçamento, e nenhum é criado
  });

  it("orçamento esgotado, recusa do banco e falha: cada uma com o seu desfecho; nada é tratado como sucesso", async () => {
    expect(
      await make([
        { data: { result: "budget_daily_exceeded", attempt_id: "b" }, error: null },
      ]).ledger.open(input()),
    ).toEqual({ kind: "budget_daily_exceeded" });
    const refused = make([{ data: { result: "invalid", reason: "scope" }, error: null }]);
    expect(await refused.ledger.open(input())).toEqual({ kind: "invalid", reason: "scope" });
    expect(refused.alerts).toEqual(["ledger_open_refused"]);
    for (const failure of [
      { data: null, error: { code: "57014" } },
      new Error("rede"),
      { data: { result: "opened" }, error: null },
      { data: null, error: null },
    ]) {
      const h = make([failure]);
      expect((await h.ledger.open(input())).kind).toMatch(/^(error|invalid)$/);
      expect(h.alerts.length).toBe(1);
    }
  });

  it("função inexistente no banco (migration não aplicada): segue como antes, com alerta, e só volta a perguntar depois do intervalo", async () => {
    const h = make([
      { data: null, error: { code: "PGRST202" } },
      { data: { result: "opened", attempt_id: "att-9" }, error: null },
    ]);
    expect(await h.ledger.open(input())).toEqual({ kind: "not_installed" });
    expect(await h.ledger.open(input())).toEqual({ kind: "not_installed" });
    expect(h.calls).toHaveLength(1);
    expect(h.alerts).toEqual(["ledger_not_installed", "ledger_not_installed"]);
    h.tick(NOT_INSTALLED_RECHECK_MS + 1);
    expect(await h.ledger.open(input())).toEqual({ kind: "opened", attemptId: "att-9" });
  });

  it("liquidação nunca lança; falha fica em alerta (a tentativa segue aberta e conta pelo pior caso)", async () => {
    const ok = make([{ data: { result: "settled" }, error: null }]);
    await ok.ledger.settle({ attemptId: "a", outcome: "ok", consumption: "none" });
    expect(ok.alerts).toEqual([]);
    for (const failure of [
      { data: { result: "missing" }, error: null },
      { data: null, error: { code: "08006" } },
      new Error("rede"),
    ]) {
      const h = make([failure]);
      await expect(
        h.ledger.settle({ attemptId: "a", outcome: "ok", consumption: "none" }),
      ).resolves.toBeUndefined();
      expect(h.alerts).toEqual(["ledger_settle_failed"]);
    }
  });
});

describe("conta de um usuário do painel, sem presunção", () => {
  const db = (own: number, memberships: string[]) => ({
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          limit: async () => ({
            data: table === "properties" ? Array.from({ length: own }, () => ({ id: "p" })) : [],
          }),
          eq: async () => ({ data: memberships.map((owner_id) => ({ owner_id })) }),
        }),
      }),
    }),
  });
  it("dono sem outra conta ⇒ a própria; membro de exatamente uma ⇒ essa; qualquer outro caso ⇒ sem atribuição, com o motivo", async () => {
    expect(await tenantOfUser("u1", { db: db(1, []) as never })).toBe("u1");
    expect(await tenantOfUser("u1", { db: db(0, ["o1"]) as never })).toBe("o1");
    expect(await tenantOfUser("u1", { db: db(0, ["o1", "o2"]) as never })).toBeNull();
    expect(await tenantOfUser("u1", { db: db(1, ["o1"]) as never })).toBeNull();
    expect(await tenantOfUser("u1", { db: db(0, []) as never })).toBeNull();
    expect(await userCostContext("panel.assistant", "u1", { db: db(0, ["o1"]) as never })).toEqual({
      origin: "panel.assistant",
      tenantId: "o1",
    });
    expect(
      await userCostContext("panel.assistant", "u1", { db: db(0, ["o1", "o2"]) as never }),
    ).toEqual({ origin: "panel.assistant", unattributedReason: "user_account_not_single" });
    const broken = {
      from: vi.fn(() => {
        throw new Error("banco");
      }),
    };
    expect(await userCostContext("panel.assistant", "u1", { db: broken as never })).toEqual({
      origin: "panel.assistant",
      unattributedReason: "user_account_lookup_failed",
    });
  });
});
