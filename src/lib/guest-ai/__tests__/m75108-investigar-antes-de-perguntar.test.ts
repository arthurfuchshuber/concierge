/**
 * M7.5.108 (30/12/2026) · quando investigar e quando perguntar. Prova o TEXTO que o modelo recebe (parecer do GPT); o
 * comportamento só se confirma no uso real. Caso de origem (cenário, nunca linha do roteiro): a pessoa avisa que está sem
 * um serviço, a busca traz um indício sem data da região e não há sinal de perigo: a resposta acolhe, diz o indício como
 * indício, não dá alerta genérico e não devolve à pessoa o que a busca e a equipe podem verificar.
 */
import { describe, expect, it } from "vitest";
import { AI_CORE_PRINCIPLES } from "@/lib/ai-principles";
import { PRINCIPLES as PANEL } from "@/lib/assistant/principles";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import type { StayPhase } from "@/lib/guest-ai/types";

const PHASES: Array<StayPhase | undefined> = [undefined, "inquiry", "pre_stay", "in_stay", "post_checkout"];
const prompts = (["airbnb", "whatsapp", "guide_chat"] as const).flatMap((s) => PHASES.map((phase) => buildSystemPrompt(s, { phase })));

describe("M7.5.108 · princípio de condução no núcleo das duas IAs", () => {
  it("investigar antes de perguntar, perguntar só o que decide e depende da pessoa, acolher antes", () => {
    for (const p of [...prompts, PANEL]) {
      expect(p).toContain("Investigue com os recursos disponíveis (contexto, fontes, busca, cadastro e dados da situação) antes de perguntar a quem conversa");
      expect(p).toContain("Pergunte apenas o que for necessário para decidir como avançar e que só a pessoa possa informar");
      expect(p).toContain("Antes de perguntar, acolha a situação; do que apurou, leve junto só o que ajuda a pessoa naquele momento.");
      expect(p).toContain("Quando uma situação puder decorrer de uma condição externa ou compartilhada, a investigação e a condução são suas");
      expect(p).toContain("Não transfira a quem conversa verificações que você pode fazer, nem à equipe a condução do que não depende de ação humana. Distinga o que está confirmado, o que é provável e o que segue desconhecido. Isso não substitui o acolhimento nem a ação imediata diante de risco.");
    }
    expect(AI_CORE_PRINCIPLES.match(/Investigue com os recursos disponíveis/g)).toHaveLength(1);
  });
  it("não é lista de temas nem frase pronta: sem energia, luz ou água no princípio", () => {
    const line = AI_CORE_PRINCIPLES.split("\n").find((l) => l.includes("Investigue com os recursos disponíveis"))!;
    expect(line).not.toMatch(/energia|luz|água|vazamento|queimado/i);
  });
});
