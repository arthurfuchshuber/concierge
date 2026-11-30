// Memória do hóspede × PREÇO DO CATÁLOGO (Etapa Financeira 1). O teto por chamada da memória (US$ 0,02 para o pior caso
// das DUAS tentativas do Gateway) foi dimensionado com o cadastro de preços antigo. Com o preço de tabela oficial, a parte
// FIXA do pedido já passa do teto: nenhuma estadia chega ao modelo. O teto NÃO foi alterado (decisão que cabe ao titular);
// este teste registra o efeito para que ele não passe despercebido. Hoje a memória está desligada em produção.
import { describe, expect, it } from "vitest";
import { estimateCostUsd, modelSpec } from "@/lib/guest-ai/llm/models";
import { GUEST_MEMORY_SYSTEM_PROMPT, buildStayMemoryPrompt } from "@/lib/guest-memory/prompt";
import { emptyConsolidated } from "@/lib/guest-memory/contracts";
import {
  GUEST_MEMORY_GATEWAY_ATTEMPTS,
  GUEST_MEMORY_MAX_CALL_COST_USD,
  GUEST_MEMORY_MAX_OUTPUT_TOKENS,
} from "@/lib/guest-memory/worker.server";

const FLASH = "google/gemini-3.8-flash";
const IN_2026 = Date.parse("2026-12-01T00:00:00Z");

describe("memória do hóspede com o preço do catálogo", () => {
  it("o teto por chamada continua US$ 0,02 para as duas tentativas", () => {
    expect(GUEST_MEMORY_MAX_CALL_COST_USD).toBe(0.02);
    expect(GUEST_MEMORY_GATEWAY_ATTEMPTS).toBe(2);
  });

  it("só o texto fixo do pedido e o teto de saída já custam mais que o teto de uma tentativa", () => {
    const fixed = new TextEncoder().encode(GUEST_MEMORY_SYSTEM_PROMPT).length;
    const perAttempt = estimateCostUsd(
      modelSpec(FLASH)!,
      fixed,
      GUEST_MEMORY_MAX_OUTPUT_TOKENS,
      IN_2026,
    );
    expect(perAttempt).toBeGreaterThan(
      GUEST_MEMORY_MAX_CALL_COST_USD / GUEST_MEMORY_GATEWAY_ATTEMPTS,
    );
  });

  it("por isso o pedido não é montado, nem para uma estadia sem conversa: a chamada é recusada antes da rede", () => {
    const prompt = buildStayMemoryPrompt(
      {
        previousNotes: [],
        previousAssessment: emptyConsolidated(),
        previousStays: [],
        stay: { checkinDate: "2026-12-01", checkoutDate: "2026-12-03" },
        facts: [],
        messages: [],
      } as never,
      {
        modelId: FLASH,
        maxOutputTokens: GUEST_MEMORY_MAX_OUTPUT_TOKENS,
        maxCallCostUsd: GUEST_MEMORY_MAX_CALL_COST_USD / GUEST_MEMORY_GATEWAY_ATTEMPTS,
      },
    );
    expect(prompt).toBeNull();
  });
});
