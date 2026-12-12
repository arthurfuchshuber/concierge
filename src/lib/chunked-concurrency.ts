/**
 * Concorrência controlada (Fase 44, 12/12/2026): processa `items` em lotes de `size` com `Promise.allSettled`.
 * Um item que falha nunca derruba os outros nem o lote seguinte; o resultado mantém a ordem de entrada.
 * Usado pelo cron 4x/dia para não estourar o tempo do Worker relendo os anúncios um a um.
 */
export async function settleInChunks<T, R>(
  items: readonly T[],
  size: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<Array<PromiseSettledResult<R>>> {
  const step = Math.max(1, Math.floor(size) || 1);
  const out: Array<PromiseSettledResult<R>> = [];
  for (let i = 0; i < items.length; i += step) {
    const chunk = items.slice(i, i + step);
    // `Promise.resolve().then` transforma até um erro síncrono de `fn` em rejeição isolada daquele item.
    out.push(...(await Promise.allSettled(chunk.map((item, j) => Promise.resolve().then(() => fn(item, i + j))))));
  }
  return out;
}
