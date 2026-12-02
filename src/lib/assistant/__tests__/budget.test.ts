import { describe, expect, it, vi } from "vitest";
import { AI_COST_ORIGINS, aiCostDomain } from "@/lib/ai-cost/origins";
import {
  assistantBudgetStatus,
  budgetExhaustedMessage,
  propertyFromPath,
  type AssistantBudgetState,
} from "../budget";
import { readAssistantBudget, recordAssistantTurnCost, turnCostRow } from "../budget.server";

const S = (spentUsd: number): AssistantBudgetState => ({
  limitUsd: 2.5,
  elasticCapUsd: 7.5,
  spentUsd,
});

describe("orçamento do assistente (teto base elástico até 3x)", () => {
  it("origem do assistente tem domínio próprio; a IA de atendimento não muda", () => {
    expect(aiCostDomain("panel.assistant")).toBe("panel_assistant");
    expect(Object.values(AI_COST_ORIGINS).filter((o) => o.domain === "guest_ai")).toHaveLength(11);
  });
  it("ok → elástico → bloqueado nos limites exatos", () => {
    expect(assistantBudgetStatus(S(0))).toBe("ok");
    expect(assistantBudgetStatus(S(2.49))).toBe("ok");
    expect(assistantBudgetStatus(S(2.5))).toBe("elastic");
    expect(assistantBudgetStatus(S(7.49))).toBe("elastic");
    expect(assistantBudgetStatus(S(7.5))).toBe("blocked");
  });
  it("mensagem de teto esgotado é clara, em português, sem código", () => {
    const m = budgetExhaustedMessage(S(7.6));
    expect(m).toContain("US$ 7,60");
    expect(m).toContain("US$ 7,50");
    expect(m).toContain("nada foi feito");
    expect(m).not.toMatch(/budget|exception|error/i);
  });
  it("imóvel da tela só vale se estiver no alcance da pessoa", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    expect(propertyFromPath(`/admin/properties/${id}`, [id])).toBe(id);
    expect(propertyFromPath(`/admin/properties/${id}`, [])).toBeNull();
    expect(propertyFromPath("/admin/dashboard", [id])).toBeNull();
  });
});

describe("livro por turno e leitura do estado", () => {
  const input = {
    userId: "user-A",
    accountId: "acc-1",
    propertyId: null,
    threadId: "th-1",
    modelId: "google/gemini-3.8-flash",
    steps: 2,
    inputTokens: 1000,
    outputTokens: 200,
    latencyMs: 1234,
    budgetStatus: "ok" as const,
  };
  it("grava user_id, conta, tokens, modelo, latência e custo técnico", () => {
    const row = turnCostRow(input, Date.parse("2026-12-02T12:00:00Z"));
    expect(row).toMatchObject({
      user_id: "user-A",
      account_id: "acc-1",
      model_id: "google/gemini-3.8-flash",
      input_tokens: 1000,
      output_tokens: 200,
      latency_ms: 1234,
      budget_status: "ok",
    });
    expect(row["calculated_cost_usd"]).toBeGreaterThan(0);
    expect(row["cost_basis"]).toBe("calculated");
  });
  it("modelo sem preço fica 'not_priced' e nulo; turno barrado custa zero", () => {
    const np = turnCostRow({ ...input, modelId: "x/modelo-desconhecido" }, Date.now());
    expect(np["calculated_cost_usd"]).toBeNull();
    expect(np["cost_basis"]).toBe("not_priced");
    const blocked = turnCostRow(
      { ...input, modelId: null, blocked: true, budgetStatus: "blocked" },
      Date.now(),
    );
    expect(blocked).toMatchObject({
      calculated_cost_usd: 0,
      cost_basis: "blocked",
      budget_status: "blocked",
    });
  });
  it("conta sem atribuição registra o motivo, nunca presume", () => {
    expect(turnCostRow({ ...input, accountId: null }, Date.now())).toMatchObject({
      account_id: null,
      unattributed_reason: "user_account_not_single",
    });
  });
  it("lê o estado do banco; função ausente ou falha deixam o turno seguir (null)", async () => {
    const ok = await readAssistantBudget("acc-1", {
      rpc: async () => ({
        data: [{ limit_usd: "2.50", elastic_cap_usd: "7.50", spent_usd: "1.1" }],
        error: null,
      }),
      insert: async () => ({ error: null }),
    });
    expect(ok).toEqual({ limitUsd: 2.5, elasticCapUsd: 7.5, spentUsd: 1.1 });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const missing = await readAssistantBudget("acc-1", {
      rpc: async () => ({ data: null, error: { code: "PGRST202" } }),
      insert: async () => ({ error: null }),
    });
    expect(missing).toBeNull();
    expect(await readAssistantBudget(null)).toBeNull();
  });
  it("falha ao registrar o turno não derruba nada", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const insert = vi.fn(async () => ({ error: { message: "x" } }));
    expect(
      await recordAssistantTurnCost(input, {
        rpc: async () => ({ data: null, error: null }),
        insert,
      }),
    ).toBe(false);
    expect(insert).toHaveBeenCalledOnce();
  });
});
