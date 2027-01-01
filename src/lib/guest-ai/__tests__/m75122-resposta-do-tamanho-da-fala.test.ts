import { describe, expect, it } from "vitest";
import { PRINCIPLE_PROMPT_SECTIONS } from "@/lib/guest-ai/system-prompt-principles";

/** M7.5.122: o que a IA apurou serve para ela entender; o tamanho da resposta vem da fala do hóspede. */
describe("M7.5.122 resposta do tamanho da fala", () => {
  const roteiro = PRINCIPLE_PROMPT_SECTIONS.map(([, texto]) => texto).join("\n");

  it("o apurado não é o conteúdo da resposta", () => {
    expect(roteiro).toContain("O que apurou é o seu preparo, não o conteúdo da resposta");
    expect(roteiro).toContain("A fala da pessoa dá o tamanho e o assunto da resposta");
  });

  it("não sobra no roteiro o que mandava repassar o apurado", () => {
    expect(roteiro).not.toContain("apure e informe");
    expect(roteiro).not.toContain("compartilhe o que já sabe");
    expect(roteiro).not.toContain("acrescente o que muda a decisão");
  });

  it("preocupação com cancelamento ainda não é pedido", () => {
    expect(roteiro).toContain("Quem só cogita cancelar por preocupação ainda não pediu");
  });
});
