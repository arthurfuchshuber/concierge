import { describe, expect, it } from "vitest";
import { LIMITE_BYTES, MAX_LADO, QUALIDADE, comprimirImagem } from "@/lib/image-compress";

// Fotos de vistoria em rede móvel fraca (08/12/2026): 1920px, 0,80, reduz acima de 800 KB.
describe("image-compress", () => {
  it("usa os limites de rede móvel", () => {
    expect(MAX_LADO).toBe(1920);
    expect(LIMITE_BYTES).toBe(800_000);
    expect(QUALIDADE).toBe(0.8);
  });
  it("fora do navegador devolve o arquivo original (nunca impede envio)", async () => {
    const b = new Blob([new Uint8Array(900_000)], { type: "image/jpeg" });
    expect(await comprimirImagem(b, "image/jpeg")).toBe(b);
  });
});
