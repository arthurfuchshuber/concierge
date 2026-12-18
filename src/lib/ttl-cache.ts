/**
 * Cache curto em memória (por instância do servidor) para consultas pagas ao Google.
 * Só guarda resultado que deu certo; quem chama decide o que entra. Tamanho limitado (descarta o mais antigo).
 */
export interface TtlCache<T> {
  get(key: string): T | undefined;
  set(key: string, value: T): void;
  clear(): void;
}

export function createTtlCache<T>(ttlMs: number, max = 300): TtlCache<T> {
  const map = new Map<string, { at: number; value: T }>();
  return {
    get(key) {
      const hit = map.get(key);
      if (!hit) return undefined;
      if (Date.now() - hit.at < ttlMs) return hit.value;
      map.delete(key);
      return undefined;
    },
    set(key, value) {
      if (map.size >= max) map.delete(map.keys().next().value as string);
      map.set(key, { at: Date.now(), value });
    },
    clear: () => map.clear(),
  };
}
