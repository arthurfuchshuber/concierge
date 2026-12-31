import { describe, expect, it } from "vitest";
import { applyPhaseScope, buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import type { StayPhase } from "@/lib/guest-ai/types";

const PHASES: StayPhase[] = ["inquiry", "pre_stay", "in_stay", "post_checkout", "cancelled", "no_show", "unknown"];
const sys = (phase?: StayPhase) => buildSystemPrompt("airbnb", phase ? { phase } : {});

describe("prompt por fase (16/11/2026)", () => {
  it("nenhuma marca de escopo chega ao modelo, em nenhuma fase nem canal", () => {
    for (const ch of ["airbnb", "whatsapp", "guide_chat"] as const)
      for (const phase of [...PHASES, undefined]) expect(buildSystemPrompt(ch, { phase })).not.toMatch(/\u0001/);
  });

  it("sem fase ou fase desconhecida ⇒ prompt inteiro (nunca falta regra por dúvida)", () => {
    expect(sys("unknown")).toBe(sys());
    for (const phase of PHASES) expect(sys().length).toBeGreaterThanOrEqual(sys(phase).length);
  });

  it("filtro puro: só tira linhas marcadas de outro escopo e remove as marcas", () => {
    const t = ["comum", "\u0001consulta\u0001só consulta", "  \u0001reserva_ativa\u0001  * subitem ativo"].join("\n");
    expect(applyPhaseScope(t, "inquiry")).toBe(["comum", "só consulta"].join("\n"));
    expect(applyPhaseScope(t, "in_stay")).toBe(["comum", "    * subitem ativo"].join("\n"));
    expect(applyPhaseScope(t, null)).toBe(["comum", "só consulta", "    * subitem ativo"].join("\n"));
  });
});
