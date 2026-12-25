import { describe, expect, it } from "vitest";
import {
  accountStamp,
  buildMemoryTool,
  countStored,
  MEMORY_MAX_CHARS,
  memoryAccount,
  memoryBlock,
  recallable,
  recallConversation,
  visibleHistory,
  type MemoryAccount,
  type MemoryRow,
} from "@/lib/assistant/conversation-memory";
import { compareAssistantMessages } from "@/lib/assistant/turn-trace";

type Row = Record<string, unknown>;
type Err = { message: string };

/** Banco falso que respeita filtro, ordem e limite, e guarda as consultas feitas. */
function fakeDb(tables: Record<string, Row[]>, errors: Record<string, Err> = {}) {
  const filters: string[] = [];
  const from = (table: string) => {
    let rows = [...(tables[table] ?? [])];
    const sorts: Array<[string, boolean]> = [];
    let max = Infinity;
    const done = () => {
      if (errors[table]) return { data: null, count: null, error: errors[table] };
      const out = rows.sort((a, b) => {
        for (const [k, asc] of sorts) {
          const x = String(a[k]);
          const y = String(b[k]);
          if (x !== y) return (x < y ? -1 : 1) * (asc ? 1 : -1);
        }
        return 0;
      });
      return { data: out.slice(0, max), count: out.length, error: null };
    };
    const q = {
      select: () => q,
      eq: (k: string, v: unknown) => {
        filters.push(`${table}.${k}=${String(v)}`);
        const path = k.split("->>");
        rows = rows.filter((r) => (path[1] ? (r[path[0]!] as Row)?.[path[1]] : r[k]) === v);
        return q;
      },
      or: (f: string) => {
        const want = /^meta->>account\.eq\.(\w+),meta->>account\.is\.null$/.exec(f)![1];
        rows = rows.filter((r) =>
          [want, undefined].includes((r["meta"] as Row)["account"] as string),
        );
        return q;
      },
      lte: (k: string, v: string) => {
        rows = rows.filter((r) => String(r[k]) <= v);
        return q;
      },
      order: (k: string, o: { ascending: boolean }) => {
        sorts.push([k, o.ascending]);
        return q;
      },
      limit: (n: number) => {
        max = n;
        return q;
      },
      then: (ok: (v: unknown) => unknown) => ok(done()),
    };
    return q;
  };
  return { db: { from }, filters };
}

const at = (n: number) =>
  new Date(Date.UTC(2026, 10, 1, 12, n)).toISOString().replace("Z", "+00:00");
const msg = (n: number, over: Row = {}): Row => ({
  id: `m${String(n).padStart(4, "0")}`,
  thread_id: "t1",
  user_id: "u1",
  role: n % 2 ? "user" : "assistant",
  content: `mensagem ${n}`,
  meta: { account: "a1" },
  created_at: at(n),
  ...over,
});
const ONE: MemoryAccount = { account: "a1", single: true };
type Page = {
  mensagens: Array<{ texto: string; situacao?: string; trecho_protegido?: boolean }>;
  proximo_cursor: string | null;
  parte_nao_disponivel?: string;
  erro?: string;
};
const recall = (
  rows: Row[],
  over: Partial<Parameters<typeof recallConversation>[0]> = {},
  errors = {},
) =>
  recallConversation({
    db: fakeDb({ assistant_messages: rows }, errors).db,
    userId: "u1",
    account: ONE,
    visibleIds: [],
    cursor: null,
    ...over,
  }) as unknown as Promise<Page>;
async function readAll(rows: Row[], over: Partial<Parameters<typeof recallConversation>[0]> = {}) {
  const pages: Page[] = [];
  let cursor: string | null = null;
  do {
    const p: Page = await recall(rows, { ...over, cursor });
    pages.push(p);
    cursor = p.proximo_cursor;
  } while (cursor && pages.length < 50);
  return pages;
}

describe("F6 · releitura da conversa", () => {
  it("devolve em ordem de leitura, sem as que já estão à vista", async () => {
    const out = await recall([msg(1), msg(2), msg(3), msg(4)], { visibleIds: ["m0003", "m0004"] });
    expect(out.mensagens.map((m) => m.texto)).toEqual(["mensagem 1", "mensagem 2"]);
    expect(out.proximo_cursor).toBeNull();
  });

  it("teto por página sem cortar mensagem, e o cursor lê tudo uma única vez", async () => {
    const rows = Array.from({ length: 30 }, (_, i) =>
      msg(i + 1, { content: `${i + 1}:${"x".repeat(5_000)}` }),
    );
    const pages = await readAll(rows);
    expect(pages.length).toBeGreaterThan(5);
    for (const p of pages) {
      expect(p.mensagens.reduce((s, m) => s + m.texto.length, 0)).toBeLessThanOrEqual(
        MEMORY_MAX_CHARS,
      );
      expect(p.mensagens.every((m) => m.texto.length > 5_000)).toBe(true);
    }
    const read = pages
      .reverse()
      .flatMap((p) => p.mensagens.map((m) => Number(m.texto.split(":")[0])));
    expect(read).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
  });

  it("empate de horário no fim da página não perde nem repete mensagem", async () => {
    const rows = Array.from({ length: 12 }, (_, i) =>
      msg(i + 1, { created_at: at(1), content: `${i + 1}:${"x".repeat(9_000)}` }),
    );
    const read = (await readAll(rows)).flatMap((p) =>
      p.mensagens.map((m) => m.texto.split(":")[0]),
    );
    expect(read).toHaveLength(12);
    expect(new Set(read).size).toBe(12);
  });

  it("mais linhas do que uma leitura do banco traz: continua até o fim", async () => {
    const rows = Array.from({ length: 1_450 }, (_, i) => msg(i + 1));
    const pages = await readAll(rows);
    expect(pages.flatMap((p) => p.mensagens)).toHaveLength(1_450);
  });

  it("mensagem sozinha maior que o teto vem inteira", async () => {
    const out = await recall([msg(1), msg(2, { content: "y".repeat(MEMORY_MAX_CHARS + 10) })]);
    expect(out.mensagens).toHaveLength(1);
    expect(out.mensagens[0]!.texto).toHaveLength(MEMORY_MAX_CHARS + 10);
    expect(out.proximo_cursor).not.toBeNull();
  });

  it("só a própria pessoa: o filtro é explícito, além do RLS", async () => {
    const fake = fakeDb({
      assistant_messages: [msg(1), msg(2, { user_id: "u2", content: "de outra pessoa" })],
    });
    const out = await recallConversation({
      db: fake.db,
      userId: "u1",
      account: ONE,
      visibleIds: [],
      cursor: null,
    });
    expect(JSON.stringify(out)).not.toContain("de outra pessoa");
    expect(fake.filters).toContain("assistant_messages.user_id=u1");
  });

  it("só a conta do turno: a de outra conta fica de fora e a IA sabe que há parte não disponível", async () => {
    const rows = [
      msg(1, { meta: { account: "a2" }, content: "da conta antiga" }),
      msg(2),
      msg(3, { meta: { account: null }, content: "sem conta legível" }),
    ];
    const out = await recall(rows);
    expect(out.mensagens.map((m) => m.texto)).toEqual(["mensagem 2"]);
    expect(out.parte_nao_disponivel).toContain("não achou");
    expect(JSON.stringify(out)).not.toContain("conta antiga");
  });

  it("mensagem antiga sem conta só entra no vínculo único; estar nas duas contas não mistura conversa", () => {
    const both = { account: "a1", single: false };
    expect(recallable({}, ONE)).toBe(true);
    expect(recallable(null, both)).toBe(false);
    expect(recallable({ account: "a1" }, both)).toBe(true);
    expect(recallable({ account: "a2" }, both)).toBe(false);
  });

  it("histórico vazio não é falha; leitura que falha nunca vira 'não há'", async () => {
    expect(await recall([])).toMatchObject({ mensagens: [], proximo_cursor: null });
    const failed = await recall([msg(1)], {}, { assistant_messages: { message: "x" } });
    expect(failed.erro).toBeTruthy();
    expect(failed.mensagens).toBeUndefined();
    expect((await recall([msg(1)], { account: null })).erro).toBeTruthy();
    expect((await recall([msg(1)], { cursor: "ontem" })).erro).toContain("Cursor inválido");
  });

  it("lembrança não é fato nem autorização: aviso, ação só preparada e senha antiga protegida", async () => {
    const out = await recall([
      msg(1, {
        meta: { account: "a1", pendingAction: { kind: "x" } },
        content: "Vou criar a pendência.",
      }),
      msg(2, { content: "A senha da fechadura é 482913." }),
    ]);
    expect((out as unknown as { aviso: string }).aviso).toContain("não autoriza ação");
    expect(out.mensagens[0]!.situacao).toContain("não prova que foi feita");
    expect(JSON.stringify(out)).not.toContain("482913");
    expect(out.mensagens[1]!.trecho_protegido).toBe(true);
  });

  it("a ferramenta aceita cursor nulo e repassa a leitura", async () => {
    const tool = buildMemoryTool({
      db: fakeDb({ assistant_messages: [msg(1)] }).db,
      userId: "u1",
      account: Promise.resolve(ONE),
      visibleIds: [],
    });
    expect((await tool.execute({ cursor: null })) as Page).toMatchObject({
      mensagens: [{ texto: "mensagem 1" }],
    });
  });
});

describe("F6 · conta do turno", () => {
  const accountOf = (properties: Row[], account_members: Row[], errors = {}) =>
    memoryAccount(fakeDb({ properties, account_members }, errors).db, "u1");
  const link = (owner_id: string, status = "active") => ({
    owner_id,
    status,
    member_user_id: "u1",
  });

  it("titular com vínculo na própria conta = uma conta só", async () => {
    expect(await accountOf([{ id: "p", owner_id: "u1" }], [link("u1")])).toEqual({
      account: "u1",
      single: true,
    });
  });
  it("a conta é a mesma que fixa os imóveis do turno; vínculo com outra conta, mesmo antigo, tira o 'único'", async () => {
    expect(await accountOf([{ id: "p", owner_id: "u1" }], [link("u1"), link("a2")])).toEqual({
      account: "u1",
      single: false,
    });
    expect(await accountOf([], [link("a1"), link("a2", "revoked")])).toEqual({
      account: "a1",
      single: false,
    });
    expect(await accountOf([], [link("a1")])).toEqual({ account: "a1", single: true });
  });
  it("conta conhecida com vínculos não lidos segue valendo; sem saber a conta, desconhecida", async () => {
    const fail = { account_members: { message: "x" } };
    expect(await accountOf([{ id: "p", owner_id: "u1" }], [], fail)).toEqual({
      account: "u1",
      single: false,
    });
    expect(await accountOf([], [link("a1")], fail)).toBeNull();
    expect(await accountOf([], [link("a1")], { properties: { message: "x" } })).toBeNull();
    expect(await accountOf([], [])).toEqual({ account: "u1", single: true });
  });
  it("falha de leitura = desconhecido, e a mensagem nova é gravada sem a marca", async () => {
    const unknown = accountOf([], [], { account_members: { message: "x" } });
    expect(await unknown).toBeNull();
    expect(await accountStamp(unknown)).toEqual({});
    expect(await accountStamp(new Promise(() => {}))).toEqual({});
    expect(await accountStamp(Promise.resolve(ONE))).toEqual({ account: "a1" });
  });
});

describe("F6 · o modelo sabe o que não está vendo", () => {
  it("conta o que há além do visível e deixa a distinção para o sentido da mensagem", async () => {
    const stored = await countStored(
      fakeDb({ assistant_messages: [msg(1), msg(2), msg(3)] }).db,
      "u1",
      ONE,
    );
    expect(stored).toEqual({ count: 3, since: at(1) });
    const text = memoryBlock({ count: 73, since: at(1) }, 10, 1);
    expect(text).toContain("outras 62 mensagens anteriores, desde 01/11/2026");
    expect(text).toContain("assunto distinto");
    expect(text).toContain("relembrar_conversa");
  });
  it("sem nada além do visível, o prompt não muda; sem contagem, avisa que pode haver", async () => {
    expect(memoryBlock({ count: 3, since: at(1) }, 2, 1)).toBe("");
    expect(memoryBlock(null, 10, 1)).toContain("Pode haver mensagens anteriores");
    expect(
      await countStored(fakeDb({}, { assistant_messages: { message: "x" } }).db, "u1", ONE),
    ).toBeNull();
  });
  it("a ordem usada no cursor é a mesma do histórico", () => {
    const q = { id: "b", role: "user", created_at: at(1) };
    const a = { id: "a", role: "assistant", created_at: at(1) };
    expect(compareAssistantMessages(q, a)).toBeLessThan(0);
  });
});

describe("F6 · o que o modelo já recebe no começo do turno", () => {
  // duas contas, conversas intercaladas na mesma tela
  const mixed = Array.from({ length: 40 }, (_, i) =>
    msg(i + 1, {
      meta: { account: i % 2 ? "a2" : "a1" },
      content: `${i % 2 ? "a2" : "a1"}:${i + 1}`,
    }),
  );
  const seen = (rows: Row[], account: MemoryAccount | null) =>
    visibleHistory(rows as unknown as MemoryRow[], account, 10).map((r) => r.content);

  it("só a conta do turno, e ainda assim as 10 mais recentes dela, em ordem", () => {
    expect(seen(mixed, { account: "a1", single: false })).toEqual(
      Array.from({ length: 10 }, (_, i) => `a1:${21 + i * 2}`),
    );
  });
  it("conta desconhecida não libera histórico; vínculos não lidos liberam só as marcadas", () => {
    expect(seen(mixed, null)).toEqual([]);
    const rows = [msg(1), msg(2, { meta: {} })];
    expect(seen(rows, { account: "a1", single: false })).toEqual(["mensagem 1"]);
    expect(seen(rows, ONE)).toHaveLength(2);
  });
  it("a contagem e o 'desde quando' são os da mesma conta", async () => {
    const db = fakeDb({ assistant_messages: [...mixed, msg(0, { meta: {} })] }).db;
    expect(await countStored(db, "u1", { account: "a2", single: false })).toEqual({
      count: 20,
      since: at(2),
    });
    expect(await countStored(db, "u1", ONE)).toEqual({ count: 21, since: at(0) });
    expect(await countStored(db, "u1", null)).toBeNull();
  });
});
