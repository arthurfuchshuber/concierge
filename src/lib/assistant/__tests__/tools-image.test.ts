import { describe, expect, it } from "vitest";
import { extractImageDataUrl } from "../tools-image.server";

describe("resposta do gerador de imagem", () => {
  it("lê a imagem de `images` e de partes de conteúdo", () => {
    const url = "data:image/png;base64,iVBORw0KGgo=";
    expect(
      extractImageDataUrl({ choices: [{ message: { images: [{ image_url: { url } }] } }] })?.mime,
    ).toBe("image/png");
    expect(
      extractImageDataUrl({
        choices: [{ message: { content: [{ type: "image_url", image_url: { url } }] } }],
      })?.base64,
    ).toBe("iVBORw0KGgo=");
  });
  it("recusa o que não é imagem em base64", () => {
    expect(
      extractImageDataUrl({
        choices: [{ message: { images: [{ image_url: { url: "https://x/y.png" } }] } }],
      }),
    ).toBeNull();
    expect(extractImageDataUrl({ choices: [{ message: { content: "texto" } }] })).toBeNull();
    expect(extractImageDataUrl(null)).toBeNull();
  });
});
