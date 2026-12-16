/** Profile-only preparation: keep server allocations bounded without rejecting phone photos. */
export async function prepareAvatarImage(file: Blob): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("Não foi possível abrir a foto. Use um arquivo PNG, JPG ou WEBP válido."));
      image.src = url;
    });
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    if (!width || !height) throw new Error("Não foi possível identificar o tamanho da foto.");
    if (width * height <= 4_000_000) return file;
    const scale = Math.min(1, 1024 / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Não foi possível reduzir a foto neste aparelho. Escolha uma foto menor.");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const resized = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!resized || resized.size > 3 * 1024 * 1024) {
      throw new Error("Não foi possível reduzir a foto para até 3MB. Escolha uma foto menor.");
    }
    return resized;
  } finally {
    URL.revokeObjectURL(url);
  }
}