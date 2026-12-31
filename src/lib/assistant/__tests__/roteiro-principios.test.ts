import { describe, expect, it } from "vitest";
import { PRINCIPLES } from "../principles";
import { assistantPrinciplesEnabled, COMPACT_PRINCIPLES, TOOL_MANUAL, withToolManual } from "../principles-compact";
import { buildAssistantTools } from "../tools.server";
import { AI_CORE_PRINCIPLES } from "@/lib/ai-principles";

const nobody = { supabase: {}, userId: "", propertyIds: [], prepared: { current: null }, attachment: null };

describe("roteiro do painel por princípios (E3)", () => {
  it("desligado por padrão; só on liga", () => {
    expect(assistantPrinciplesEnabled({})).toBe(false);
    expect(assistantPrinciplesEnabled({ ASSISTANT_AI_PRINCIPLES_PROMPT: "on" })).toBe(true);
  });

  it("mantém o núcleo comum e as regras de proteção, num texto bem menor", () => {
    expect(COMPACT_PRINCIPLES).toContain(AI_CORE_PRINCIPLES);
    expect(COMPACT_PRINCIPLES).toContain("AÇÕES CRÍTICAS NUNCA SÃO AUTOMÁTICAS");
    expect(COMPACT_PRINCIPLES).toContain("nunca os copie");
    expect(COMPACT_PRINCIPLES).toContain("não altera");
    expect(COMPACT_PRINCIPLES).toContain("pesquise o preço na internet");
    expect(COMPACT_PRINCIPLES).toContain("conta feita sobre dados consultados vale");
    for (const tool of ["definir_acoes_substituidas", "definir_confirmacao_automatica"]) expect(COMPACT_PRINCIPLES).toContain(tool);
    expect(COMPACT_PRINCIPLES.length).toBeLessThan(PRINCIPLES.length * 0.8);
  });

  it("todo manual pertence a uma ferramenta que existe e vai na descrição dela", () => {
    const tools = buildAssistantTools(nobody as never);
    const names = tools.map((t) => t.name);
    for (const name of Object.keys(TOOL_MANUAL)) expect(names, name).toContain(name);
    const withManual = withToolManual(tools);
    expect(withManual.map((t) => t.name)).toEqual(names);
    expect(withManual.find((t) => t.name === "gerar_imagem")!.description).toContain("comprovantes falsos");
  });
});
