import { afterEach, describe, expect, it, vi } from "vitest";
import { prepareAvatarImage } from "../avatar-image";

afterEach(() => vi.unstubAllGlobals());
function browser(width: number, height: number, output: Blob | null) {
  const revoke = vi.fn();
  const draw = vi.fn();
  const canvas = { width: 0, height: 0, getContext: () => ({ drawImage: draw }), toBlob: (done: (blob: Blob | null) => void) => done(output) };
  vi.stubGlobal("URL", { createObjectURL: () => "blob:test", revokeObjectURL: revoke });
  vi.stubGlobal("Image", class {
    naturalWidth = width; naturalHeight = height; onload = () => {};
    set src(_value: string) { this.onload(); }
  });
  vi.stubGlobal("document", { createElement: () => canvas });
  return { canvas, revoke, draw };
}
describe("phone avatar preparation", () => {
  it.each(["image/jpeg", "image/png", "image/webp"])("reduces 12MP %s regardless of compressed byte size", async (type) => {
    const original = new Blob(["small compressed photo"], { type });
    const output = new Blob(["resized"], { type: "image/png" });
    const { canvas, revoke, draw } = browser(4000, 3000, output);
    expect(await prepareAvatarImage(original)).toBe(output);
    expect(canvas.width).toBe(1024); expect(canvas.height).toBe(768);
    expect(draw).toHaveBeenCalledOnce(); expect(revoke).toHaveBeenCalledWith("blob:test");
  });
  it("keeps a small image unchanged", async () => {
    const original = new Blob(["photo"], { type: "image/jpeg" });
    const { draw } = browser(800, 600, null);
    expect(await prepareAvatarImage(original)).toBe(original);
    expect(draw).not.toHaveBeenCalled();
  });
  it("never falls back to oversized original when conversion fails", async () => {
    const { revoke } = browser(3000, 4000, null);
    await expect(prepareAvatarImage(new Blob(["photo"]))).rejects.toThrow("Escolha uma foto menor");
    expect(revoke).toHaveBeenCalledOnce();
  });
});