import { describe, expect, it } from "vitest";
import { classifyRegional } from "@/lib/atendimento-ai.server";
import { buildingFactStatement } from "@/lib/guest-ai/building-facts";
import { PRINCIPLE_PROMPT_SECTIONS } from "@/lib/guest-ai/system-prompt-principles";

// 01/01/2027: "a energia em nossos studios retornou" não virou fato do prédio e outro hóspede ouviu que faltava luz.
describe("M7.5.121: o que a equipe informou vale no prédio, e o mais recente vence", () => {
  it("o classificador recebe o alcance declarado, sem ampliar por dedução", async () => {
    let system = "";
    const r = await classifyRegional(
      { conversationId: "c", guestContext: "", city: "Cidade", marked: [], teamText: "A energia em nossas unidades voltou." },
      {
        llm: async (m) => {
          system = String(m[0]!.content);
          return { ok: true, json: { estado: "predio", kind: "energia", ai_text: "A energia voltou nas nossas acomodações.", contem_acesso: false } };
        },
      },
    );
    expect(r?.state).toBe("building");
    expect(system).toContain("o alcance que a fala declara");
    expect(system).toContain("nunca se amplia por dedução");
  });
  it("o fato do prédio pesa mais que a cidade e que notícia anterior", () => {
    const s = buildingFactStatement({ kind: "energia", text: "A energia voltou.", at: "2027-01-01T00:00:00Z" }, new Date("2027-01-01T04:00:00Z"));
    expect(s).toContain("pesa mais que a situação da cidade");
    expect(s).toContain("não o desmente");
  });
  it("o roteiro começa pelo que a equipe informou", () => {
    expect(JSON.stringify(PRINCIPLE_PROMPT_SECTIONS)).toContain("Situação do local começa pelo que a equipe informou");
  });
});
