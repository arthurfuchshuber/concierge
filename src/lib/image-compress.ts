/**
 * Compressão de FOTOS no próprio celular antes do envio (12/10/2026; ajustada
 * em 08/12/2026 para rede móvel fraca). Fotos de 8-12 MB viram ~250-450 KB
 * com nitidez de sobra para comprovar avaria, mancha ou detalhe (lado maior
 * 1920px, JPEG/WebP 0,80). Antes eram 2560px / 0,85 / até 1,5 MB sem
 * compressão: 3-4 fotos de vistoria somavam ~5 MB e o envio estourava o prazo
 * de silêncio no 4G/3G. Qualquer falha devolve o arquivo original — nunca
 * impede um envio. Vídeos e PNG não passam por aqui.
 */
export const MAX_LADO = 1920;
/** Acima disto a foto é reduzida; abaixo, segue como está. */
export const LIMITE_BYTES = 800_000;
export const QUALIDADE = 0.8;

export async function comprimirImagem(blob: Blob, mime: string): Promise<Blob> {
  if (typeof document === "undefined") return blob;
  if (mime !== "image/jpeg" && mime !== "image/webp") return blob;
  if (blob.size <= LIMITE_BYTES) return blob;
  try {
    const bmp = await createImageBitmap(blob, { imageOrientation: "from-image" } as ImageBitmapOptions);
    const escala = Math.min(1, MAX_LADO / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * escala);
    const h = Math.round(bmp.height * escala);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return blob;
    ctx.drawImage(bmp, 0, 0, w, h);
    bmp.close?.();
    const out = await new Promise<Blob | null>((r) => canvas.toBlob(r, mime, QUALIDADE));
    return out && out.size < blob.size ? out : blob;
  } catch {
    /* silent — image compression failure falls back to raw blob */
    return blob;
  }
}
