import { describe, expect, it } from "vitest";
import { extractGeneratedImage, extractImageDataUrl } from "../tools-image.server";

describe("resposta do gerador de imagem", () => {
  it("lê `data[0].b64_json` da rota de imagens e reconhece o formato", () => {
    const png = "iVBORw0KGgoAAAANSUhEUg==";
    expect(extractGeneratedImage({ data: [{ b64_json: png }] })).toEqual({
      mime: "image/png",
      base64: png,
    });
    expect(extractGeneratedImage({ data: [{ b64_json: "/9j/4AAQSkZJRgABAQ==" }] })?.mime).toBe(
      "image/jpeg",
    );
    expect(extractGeneratedImage({ data: [{ b64_json: "UklGRiQAAABXRUJQ" }] })?.mime).toBe(
      "image/webp",
    );
  });
  it("recusa resposta sem imagem", () => {
    expect(extractGeneratedImage({ data: [{ url: "https://x/y.png" }] })).toBeNull();
    expect(extractGeneratedImage({ data: [] })).toBeNull();
    expect(extractGeneratedImage({ data: [{ b64_json: "curto" }] })).toBeNull();
    expect(extractGeneratedImage(null)).toBeNull();
  });
  it("plano B (chat): lê data URL de `images` e de partes de conteúdo", () => {
    const url = "data:image/png;base64,iVBORw0KGgo=";
    expect(
      extractImageDataUrl({ choices: [{ message: { images: [{ image_url: { url } }] } }] })?.mime,
    ).toBe("image/png");
    expect(
      extractImageDataUrl({
        choices: [{ message: { content: [{ type: "image_url", image_url: { url } }] } }],
      })?.base64,
    ).toBe("iVBORw0KGgo=");
    expect(
      extractImageDataUrl({
        choices: [{ message: { images: [{ image_url: { url: "https://x/y.png" } }] } }],
      }),
    ).toBeNull();
  });
});
