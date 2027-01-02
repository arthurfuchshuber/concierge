/** M7.5.130: ponto com a equipe em uma frase, elogio não se agradece duas vezes, ressalva interna não vira texto. */
import { describe, expect, it } from "vitest";
import { PRINCIPLE_PROMPT_SECTIONS } from "@/lib/guest-ai/system-prompt-principles";
import { calculatePropertyDistance } from "@/lib/guest-ai/tools/google-routes";

const text = JSON.stringify(PRINCIPLE_PROMPT_SECTIONS);

describe("M7.5.130", () => {
  it("o que depende da equipe não é explicado nem prometido ao hóspede", () => {
    expect(text).toContain("no máximo uma frase curta");
    expect(text).toContain("sem prometer solução, retorno ou prazo");
  });
  it("cortesia já acolhida não se repete", () => {
    expect(text).toContain("já acolheu não se agradece de novo");
  });
  it("ressalva de ferramenta e feriado não viram frase solta", () => {
    expect(text).toContain("sem frase de ressalva sobre trânsito");
    expect(text).toContain("um feriado só vira frase quando muda o que a pessoa vai fazer");
    expect(JSON.stringify(calculatePropertyDistance)).not.toContain("deve ser apresentado assim");
  });
});
