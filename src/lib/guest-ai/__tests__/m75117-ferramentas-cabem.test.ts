/**
 * 31/12/2026: a 8ª ferramenta de consulta, somada à de passagem, passou do teto do gateway e todo pedido passou a ser
 * recusado antes da rede. Toda ferramenta declarável precisa caber num pedido só.
 */
import { describe, expect, it } from "vitest";

import { HANDOFF_TOOL } from "@/lib/ai-core/elasticity";
import { LIMITS } from "@/lib/ai-core/contracts";
import { GUEST_TOOLS } from "@/lib/guest-ai/tools/registry";

describe("ferramentas do hóspede", () => {
  it("todas, mais a de passagem, cabem num pedido", () => {
    expect(HANDOFF_TOOL.name).toBeTruthy();
    expect(GUEST_TOOLS.size + 1).toBeLessThanOrEqual(LIMITS.maxTools);
  });
  it("cada descrição cabe no teto do gateway (passar dele recusa o pedido inteiro)", () => {
    for (const t of [...[...GUEST_TOOLS.values()].map((g) => g.spec), HANDOFF_TOOL]) expect(t.description.length, t.name).toBeLessThanOrEqual(1_024);
  });
});
