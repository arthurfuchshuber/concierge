import { describe, expect, it, vi } from "vitest";
import { encode as png } from "fast-png";
import { encode as jpeg } from "jpeg-js";
import { encode as webp } from "@stacksjs/ts-webp";
import { AVATAR_MAX_BYTES, validateAvatarImage } from "../avatar-image.server";
const base64 = (b: Uint8Array) => Buffer.from(b).toString("base64");
const image = { width: 2, height: 2, data: new Uint8Array(16).fill(255) };
const fixtures = [
  ["image/png", png({ ...image, channels: 4, depth: 8 })],
  ["image/jpeg", jpeg(image, 80).data],
  ["image/webp", webp(image, { lossless: true })],
  ["image/webp", webp(image, { lossless: false })],
] as const;
describe("avatar actual byte validation", () => {
  for (const [mime, bytes] of fixtures) {
    it(`decodes valid ${mime} (${bytes.length} bytes)`, () => {
      expect(validateAvatarImage(base64(bytes), mime).contentType).toBe(mime);
    });
    it(`rejects truncated ${mime} (${bytes.length} bytes)`, () => {
      expect(() => validateAvatarImage(base64(bytes.subarray(0, Math.floor(bytes.length / 2))), mime)).toThrow();
    });
    it(`rejects appended HTML ${mime} (${bytes.length} bytes)`, () => {
      const appended = Buffer.concat([bytes, Buffer.from("<script>alert(1)</script>")]);
      expect(() => validateAvatarImage(base64(appended), mime)).toThrow();
    });
  }
  it.each(["<html>not an image</html>", '<svg xmlns="http://www.w3.org/2000/svg"></svg>'])("rejects disguised markup", (text) => {
    expect(() => validateAvatarImage(Buffer.from(text).toString("base64"), "image/png")).toThrow();
  });
  it("rejects mismatched MIME, malformed base64 and oversized input", () => {
    expect(() => validateAvatarImage(base64(fixtures[0][1]), "image/jpeg")).toThrow();
    expect(() => validateAvatarImage("not%base64!", "image/png")).toThrow();
    expect(() => validateAvatarImage(base64(new Uint8Array(AVATAR_MAX_BYTES + 1)), "image/png")).toThrow();
  });
  it("rejects damaged PNG CRC", () => {
    const broken = new Uint8Array(fixtures[0][1]); broken[29] = (broken[29] ?? 0) ^ 255;
    expect(() => validateAvatarImage(base64(broken), "image/png")).toThrow();
  });
  it("keeps oversized PNG dimension errors actionable before decoding", () => {
    const oversized = new Uint8Array(fixtures[0][1]);
    const view = new DataView(oversized.buffer);
    view.setUint32(16, 4000); view.setUint32(20, 3000);
    expect(() => validateAvatarImage(base64(oversized), "image/png")).toThrow("4 milhões de pixels");
  });
  it("keeps oversized JPEG dimension errors actionable before allocating pixels", () => {
    const oversized = new Uint8Array(fixtures[1][1]);
    const marker = oversized.findIndex((value, i) => value === 255 && oversized[i + 1] === 192);
    expect(marker).toBeGreaterThan(0);
    const view = new DataView(oversized.buffer);
    view.setUint16(marker + 5, 3000); view.setUint16(marker + 7, 4000);
    expect(() => validateAvatarImage(base64(oversized), "image/jpeg")).toThrow("4 milhões de pixels");
  });
});
