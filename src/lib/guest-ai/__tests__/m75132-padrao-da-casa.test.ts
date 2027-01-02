/**
 * M7.5.132: caso fora do roteiro com o modo habitual registrado se resolve pelo padrão da casa. Acesso novo, dinheiro, reserva e segurança continuam com a equipe.
 */
import { describe, it, expect } from "vitest";
import { PRINCIPLE_PROMPT_SECTIONS } from "@/lib/guest-ai/system-prompt-principles";

const roteiro = JSON.stringify(PRINCIPLE_PROMPT_SECTIONS);

describe("padrão da casa", () => {
  it("responde pelo padrão registrado, sem perguntar à equipe", () => {
    expect(roteiro).toContain("se resolve pelo padrão desta casa");
    expect(roteiro).toContain("um campo não prever a exceção não é falta de informação");
    expect(roteiro).toContain("segue o procedimento de saída");
  });

  it("os limites seguem: acesso novo, dinheiro, reserva e segurança", () => {
    expect(roteiro).toContain("que abra um acesso novo não se conclui assim");
    expect(roteiro).toContain("Dinheiro, reserva, liberar entrada ou credencial, segurança e exceção a regra da casa não se concluem assim");
  });
});
