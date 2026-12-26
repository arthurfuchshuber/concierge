/** Leitura no banco que decide disponibilidade: até 3 tentativas curtas e, se todas falharem, ERRO (nunca lista vazia). */
export async function readOrThrow<T>(
  read: () => PromiseLike<{ data: T | null; error: { message: string } | null }>,
  what: string,
  delayMs = 250,
): Promise<T | null> {
  let last = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, delayMs * 3 ** (attempt - 1)));
    try {
      const { data, error } = await read();
      if (!error) return data;
      last = error.message;
    } catch (e) {
      last = e instanceof Error ? e.message : String(e);
    }
  }
  throw new Error(`Falha ao ler ${what}: ${last}`);
}
