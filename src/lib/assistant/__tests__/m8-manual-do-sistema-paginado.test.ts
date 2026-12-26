import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * M8 (26/12/2026): a tabela passou de 1.000 linhas e a leitura sem páginas enxergava só parte dela. Trechos iguais eram
 * refeitos a cada rodada (custo) e trechos que já não existem no código nunca saíam da busca do Assistente.
 */
type Doc = { doc_key: string; content_hash: string; kind: string; title: string; content: string; source_path: null };
const st = vi.hoisted(() => ({ docs: [] as unknown[], embed: vi.fn() }));
vi.mock("@/generated/system-knowledge", () => ({ get SYSTEM_KNOWLEDGE() { return st.docs; } }));
vi.mock("@/lib/llm/gateway.server", () => ({
  EMPTY_USAGE: {}, mergeUsage: () => ({}), embedOne: vi.fn(), embedTexts: st.embed,
}));

import { reindexSystemKnowledge } from "@/lib/assistant/system-knowledge.server";

const doc = (n: number, hash = "h"): Doc => ({ doc_key: `rule:${String(n).padStart(5, "0")}`, content_hash: hash, kind: "rule", title: "t", content: "c", source_path: null });
const range = (n: number, from = 0) => Array.from({ length: n }, (_, i) => doc(i + from));

/** Banco simulado com o teto real de 1.000 linhas por resposta e a ordem em que as linhas foram gravadas. */
function fakeDb(stored: Doc[], opts: { failPage?: number; failDelete?: number; cap?: number } = {}) {
  const rows = new Map(stored.map((d) => [d.doc_key, d.content_hash]));
  const calls = { pages: 0, deletes: [] as number[] };
  const from = () => {
    let after = ""; let sorted = false; let limit = Infinity;
    const q = {
      select: () => q,
      order: () => { sorted = true; return q; },
      limit: (n: number) => { limit = n; return q; },
      gt: (_c: string, v: string) => { after = v; return q; },
      then: (ok: (v: unknown) => unknown) => {
        calls.pages++;
        if (calls.pages === opts.failPage) return Promise.resolve({ data: null, error: { message: "fora do ar" } }).then(ok);
        let list = [...rows].filter(([k]) => k > after);
        if (sorted) list = list.sort(([a], [b]) => (a < b ? -1 : 1));
        const data = list.slice(0, Math.min(limit, opts.cap ?? 1000)).map(([doc_key, content_hash]) => ({ doc_key, content_hash }));
        return Promise.resolve({ data, error: null }).then(ok);
      },
      upsert: async (list: Doc[]) => { for (const d of list) rows.set(d.doc_key, d.content_hash); return { error: null }; },
      delete: () => ({
        in: async (_c: string, keys: string[]) => {
          calls.deletes.push(keys.length);
          if (calls.deletes.length === opts.failDelete) return { error: { message: "recusado" } };
          for (const k of keys) rows.delete(k);
          return { error: null };
        },
      }),
    };
    return q;
  };
  return { client: { from } as never, rows, calls };
}

beforeEach(() => {
  st.embed.mockReset().mockImplementation(async (texts: string[]) => ({ vectors: texts.map(() => [0]), usage: {} }));
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  return () => vi.restoreAllMocks();
});

describe("releitura do manual do sistema", () => {
  it("com mais de 1.000 trechos iguais não refaz nem exclui nada", async () => {
    st.docs = range(2500);
    const db = fakeDb([...range(2500)].reverse());
    expect(await reindexSystemKnowledge(db.client)).toMatchObject({ total: 2500, updated: 0, removed: 0, removalBlocked: false });
    expect(st.embed).not.toHaveBeenCalled();
  });

  it("funciona também se o banco devolver páginas menores que as pedidas", async () => {
    st.docs = range(700);
    const db = fakeDb(range(700), { cap: 300 });
    expect((await reindexSystemKnowledge(db.client)).updated).toBe(0);
  });

  it("caso real (1.735 no código, 3.027 gravados): limpa os velhos e a segunda rodada custa zero", async () => {
    st.docs = [...range(1734), doc(1734, "novo")];
    const db = fakeDb(range(3027));
    expect(await reindexSystemKnowledge(db.client)).toMatchObject({ updated: 1, removed: 1292, removalBlocked: false });
    expect(db.rows.size).toBe(1735);
    expect(Math.max(...db.calls.deletes)).toBeLessThanOrEqual(50);
    st.embed.mockClear();
    const deletes = db.calls.deletes.length;
    expect(await reindexSystemKnowledge(db.client)).toMatchObject({ updated: 0, removed: 0 });
    expect(st.embed).not.toHaveBeenCalled();
    expect(db.calls.deletes).toHaveLength(deletes);
  });

  it.each([1, 2])("falha na página %i encerra sem refazer nem excluir", async (failPage) => {
    st.docs = range(1200);
    const db = fakeDb(range(2000), { failPage });
    await expect(reindexSystemKnowledge(db.client)).rejects.toThrow("fora do ar");
    expect(st.embed).not.toHaveBeenCalled();
    expect(db.calls.deletes).toHaveLength(0);
  });

  it("lote de exclusão recusado: a rodada falha dizendo onde parou, e a seguinte termina", async () => {
    st.docs = range(200);
    const db = fakeDb(range(320), { failDelete: 2 });
    await expect(reindexSystemKnowledge(db.client)).rejects.toThrow("50 de 120");
    expect(db.calls.deletes).toHaveLength(2);
    expect(await reindexSystemKnowledge(db.client)).toMatchObject({ removed: 70 });
    expect(db.rows.size).toBe(200);
  });

  it("lista do código vazia: nada é lido, refeito nem excluído", async () => {
    st.docs = [];
    const db = fakeDb(range(10));
    expect(await reindexSystemKnowledge(db.client)).toMatchObject({ removed: 0, removalBlocked: true });
    expect(db.rows.size).toBe(10);
    expect(db.calls.pages).toBe(0);
  });

  it("lista do código com menos da metade do gravado: atualiza o que mudou, mas não exclui", async () => {
    st.docs = [...range(48), doc(48, "novo")];
    const db = fakeDb(range(100));
    expect(await reindexSystemKnowledge(db.client)).toMatchObject({ updated: 1, removed: 0, removalBlocked: true });
    expect(db.rows.size).toBe(100);
  });
});
