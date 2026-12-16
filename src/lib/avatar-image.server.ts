import { decode as decodePng } from "fast-png";
import { decode as decodeJpeg } from "jpeg-js";
import { decode as decodeWebp, getWebpInfo, parseRiff } from "@stacksjs/ts-webp";

export const AVATAR_MAX_BYTES = 3 * 1024 * 1024;
const MAX_PIXELS = 4_000_000;
class AvatarDimensionsError extends Error {
  constructor() { super("Imagem muito grande. Reduza para até 4 milhões de pixels."); }
}
const invalid = () => new Error("Imagem inválida. Use um arquivo PNG, JPEG ou WebP completo.");
function dimensions(width: number, height: number) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width * height > MAX_PIXELS) {
    throw new AvatarDimensionsError();
  }
}
/** Decode actual pixels, never trust the supplied MIME; bound allocation before decoding. */
export function validateAvatarImage(fileBase64: string, contentType: string) {
  if (fileBase64.length > 4 * Math.ceil(AVATAR_MAX_BYTES / 3)) throw new Error("Arquivo maior que 3MB. Use uma imagem menor.");
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(fileBase64) || !fileBase64) throw invalid();
  let bytes: Uint8Array;
  try { bytes = Uint8Array.from(atob(fileBase64), (c) => c.charCodeAt(0)); }
  catch { /* silent — malformed base64 is rejected without exposing caller data */ throw invalid(); }
  if (bytes.length > AVATAR_MAX_BYTES) throw new Error("Arquivo maior que 3MB. Use uma imagem menor.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = (start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end));
  let mime: string;
  let ext: string;
  try {
    if (bytes.length >= 33 && text(1, 4) === "PNG" && bytes[0] === 137) {
      mime = "image/png"; ext = "png";
      dimensions(view.getUint32(16), view.getUint32(20));
      let offset = 8; let ended = false;
      while (offset + 12 <= bytes.length) {
        const length = view.getUint32(offset);
        if (length > bytes.length - offset - 12) throw invalid();
        const kind = text(offset + 4, offset + 8);
        offset += length + 12;
        if (kind === "IEND") { if (length !== 0) throw invalid(); ended = true; break; }
      }
      if (!ended || offset !== bytes.length) throw invalid();
      const image = decodePng(bytes, { checkCrc: true });
      dimensions(image.width, image.height);
    } else if (bytes.length >= 4 && bytes[0] === 255 && bytes[1] === 216) {
      mime = "image/jpeg"; ext = "jpg";
      if (bytes[bytes.length - 2] !== 255 || bytes[bytes.length - 1] !== 217) throw invalid();
      const image = decodeJpeg(bytes, { useTArray: true, tolerantDecoding: false, maxResolutionInMP: 4, maxMemoryUsageInMB: 64 });
      dimensions(image.width, image.height);
    } else if (bytes.length >= 20 && text(0, 4) === "RIFF" && text(8, 12) === "WEBP") {
      mime = "image/webp"; ext = "webp";
      if (view.getUint32(4, true) + 8 !== bytes.length) throw invalid();
      let offset = 12;
      while (offset + 8 <= bytes.length) {
        const length = view.getUint32(offset + 4, true);
        if (length > bytes.length - offset - 8) throw invalid();
        offset += 8 + length + (length % 2);
      }
      if (offset !== bytes.length) throw invalid();
      const info = getWebpInfo(parseRiff(bytes));
      dimensions(info.width, info.height);
      if (info.hasAnimation) throw invalid();
      const image = decodeWebp(bytes);
      dimensions(image.width, image.height);
      if (image.data.length !== image.width * image.height * 4) throw invalid();
    } else throw invalid();
  } catch (error) {
    /* silent — decoder details stay private; known dimension limits remain actionable */
    if (error instanceof AvatarDimensionsError) throw error;
    if (error instanceof Error && error.message.startsWith("maxResolutionInMP limit exceeded")) throw new AvatarDimensionsError();
    throw invalid();
  }
  if (mime !== contentType) throw invalid();
  return { bytes, contentType: mime, ext };
}
