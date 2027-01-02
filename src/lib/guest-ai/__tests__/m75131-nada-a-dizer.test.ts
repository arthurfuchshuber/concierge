/**
 * M7.5.131: quando a mensagem não pede nada e já foi atendida, não há o que acrescentar. O cumprimento que acompanha
 * um aceite ou aviso é cortesia; só o cumprimento sozinho é chamado. Vale no roteiro e na releitura de silêncio.
 */
import { describe, it, expect } from "vitest";
import { PRINCIPLE_PROMPT_SECTIONS } from "@/lib/guest-ai/system-prompt-principles";
import { BOOKING_MOMENT_RULE, SILENCE_REREAD_SYSTEM } from "@/lib/guest-ai/turn/silence-reread.server";

const roteiro = JSON.stringify(PRINCIPLE_PROMPT_SECTIONS);

describe("cumprimento que acompanha aceite ou aviso não pede resposta", () => {
  it("o roteiro distingue o cumprimento sozinho do que só acompanha", () => {
    expect(roteiro).toContain("é cortesia, não chamado");
    expect(roteiro).toContain("não revela necessidade");
    expect(roteiro).toContain("quem só cumprimenta recebe de volta uma acolhida");
    expect(roteiro).not.toContain("mesmo depois de um aceite");
  });

  it("a releitura de silêncio segue a mesma regra, também no momento da reserva", () => {
    expect(SILENCE_REREAD_SYSTEM).toContain("ainda que venha com cumprimento");
    expect(SILENCE_REREAD_SYSTEM).toContain("esconde uma necessidade continua pedindo resposta");
    expect(BOOKING_MOMENT_RULE).toContain("Quem só cumprimenta faz um chamado");
    expect(BOOKING_MOMENT_RULE).not.toContain("mesmo depois de um aceite");
  });
});
