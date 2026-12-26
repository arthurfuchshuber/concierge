/** M7.5.49: conversa em "Humano" sem responsável, com a pausa vencida, volta à IA sem o hóspede precisar escrever. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { releaseExpiredTakeovers } from "../post-pause-sweep.server";

const T0 = Date.parse("2026-12-26T12:00:00.000Z");
const at = (min: number) => new Date(T0 + min * 60_000).toISOString();
type Row = Record<string, unknown>;

/** Banco em memória que aplica os filtros de verdade. `onRead` roda depois de cada leitura (corridas). */
function memDb(tables: Record<string, Row[]>, opts: { fail?: string; onRead?: (table: string) => void } = {}) {
  const writes: Array<{ table: string; patch: Row; ids: unknown[] }> = [];
  const from = (table: string) => {
    const tests: Array<(r: Row) => boolean> = [];
    let patch: Row | null = null;
    let max = Infinity;
    const c: Record<string, unknown> = {};
    const on = (n: string, f: (...a: never[]) => void) => (c[n] = (...a: never[]) => (f(...a), c));
    on("select", () => {});
    on("order", () => {});
    on("limit", (n: number) => void (max = n));
    on("eq", (k: string, v: unknown) => void tests.push((r) => r[k] === v));
    on("is", (k: string, v: unknown) => void tests.push((r) => (r[k] ?? null) === v));
    on("like", (k: string, v: string) => void tests.push((r) => String(r[k]).startsWith(v.replace("%", ""))));
    on("or", (e: string) => {
      const alts = e.split(",").map((x) => x.split(".eq.") as [string, string]);
      tests.push((r) => alts.some(([k, v]) => r[k] === v));
    });
    on("update", (p: Row) => void (patch = p));
    c["then"] = (res: (v: unknown) => unknown) => {
      if (opts.fail === table && !patch) return Promise.resolve({ data: [], error: { message: "x" } }).then(res);
      const hit = (tables[table] ?? []).filter((r) => tests.every((t) => t(r))).slice(0, max);
      const data = hit.map((r) => ({ ...r }));
      if (patch) {
        hit.forEach((r) => Object.assign(r, patch));
        writes.push({ table, patch, ids: hit.map((r) => r["id"]) });
      } else opts.onRead?.(table);
      return Promise.resolve({ data, error: null }).then(res);
    };
    return c;
  };
  return { from, writes };
}

const conv = (over: Row = {}): Row => ({
  id: "c1", property_id: "p1", reservation_id: "r1", guest_name: "Hóspede", guest_session_id: "airbnb:t1",
  status: "assigned", assigned_to: null, ai_paused: true, paused_until: at(10), last_message_at: at(0), ...over,
});
const m = (id: string, who: "guest" | "human" | "ai", min: number, over: Row = {}): Row => ({
  id, conversation_id: "c1", role: who === "guest" ? "user" : "assistant", sender_type: who, created_at: at(min), is_internal_note: false, ...over,
});
const incident = (min: number, over: Row = {}): Row => ({
  id: "i1", conversation_id: "c1", reservation_id: "r1", property_id: "p1", status: "open", severity: "normal", summary: "x", opened_at: at(min), ...over,
});

let tables: Record<string, Row[]>;
const run = (opts: Parameters<typeof memDb>[1] = {}, nowMin = 60, env = {}) => {
  const db = memDb(tables, opts);
  return releaseExpiredTakeovers({ db, now: () => T0 + nowMin * 60_000, env }).then((r) => ({ ...r, writes: db.writes, conv: tables["property_chat_conversations"]![0]! }));
};

describe("M7.5.49 · conversa em Humano que ninguém está atendendo", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    tables = {
      property_chat_conversations: [conv()],
      property_chat_messages: [m("g1", "guest", -5), m("h1", "human", 0)],
      guest_ai_human_decisions: [],
      guest_ai_incidents: [],
    };
  });

  it("equipe falou, a pausa venceu e nada ficou pendente ⇒ volta à IA, sem mensagem", async () => {
    const r = await run();
    expect(r.released).toBe(1);
    expect(r.conv).toMatchObject({ status: "ai", ai_paused: false, paused_until: null });
    expect(r.writes.map((w) => w.table)).toEqual(["property_chat_conversations"]);
  });

  it("pausa ainda vigente ⇒ fica", async () => {
    expect((await run({}, 9)).released).toBe(0);
  });

  it("alguém assumiu no painel ⇒ fica com a pessoa", async () => {
    tables["property_chat_conversations"] = [conv({ assigned_to: "u1" })];
    expect((await run()).writes).toEqual([]);
  });

  it("transferida pela IA (needs_human) ou de outro canal ⇒ não é deste caminho", async () => {
    tables["property_chat_conversations"] = [conv({ status: "needs_human" }), conv({ id: "c2", guest_session_id: "wa:55" })];
    expect((await run()).writes).toEqual([]);
  });

  it("a última fala é do hóspede ⇒ quem cuida é a retomada, que responde", async () => {
    tables["property_chat_messages"]!.push(m("g2", "guest", 3));
    expect((await run()).released).toBe(0);
  });

  it("nota interna depois da fala do hóspede não conta como resposta", async () => {
    tables["property_chat_messages"]!.push(m("g2", "guest", 3), m("n1", "human", 4, { is_internal_note: true }));
    expect((await run()).released).toBe(0);
  });

  it("conversa sem mensagem visível ⇒ não mexe", async () => {
    tables["property_chat_messages"] = [];
    expect((await run()).released).toBe(0);
  });

  it("decisão pendente ⇒ fica; decidida ⇒ sai", async () => {
    tables["guest_ai_human_decisions"] = [{ id: "d1", conversation_id: "c1", status: "pending" }];
    expect((await run()).released).toBe(0);
    tables["guest_ai_human_decisions"][0]!["status"] = "decided";
    expect((await run()).released).toBe(1);
  });

  it("ocorrência aberta DEPOIS da última fala da equipe ⇒ fica; a equipe falou depois ⇒ sai, e a ocorrência segue aberta", async () => {
    tables["guest_ai_incidents"] = [incident(1)];
    expect((await run()).released).toBe(0);
    tables["guest_ai_incidents"] = [incident(-3)];
    expect((await run()).released).toBe(1);
    expect(tables["guest_ai_incidents"][0]).toMatchObject({ status: "open" });
  });

  it("ocorrência da mesma reserva em outra conversa também segura; sem data legível, segura", async () => {
    tables["guest_ai_incidents"] = [incident(2, { conversation_id: "c9" })];
    expect((await run()).released).toBe(0);
    tables["guest_ai_incidents"] = [incident(-3, { opened_at: null })];
    expect((await run()).released).toBe(0);
  });

  it.each(["property_chat_messages", "guest_ai_human_decisions", "guest_ai_incidents", "property_chat_conversations"])("leitura de %s com falha ⇒ não mexe", async (fail) => {
    expect((await run({ fail })).writes).toEqual([]);
  });

  it.each([
    ["chegou mensagem", { last_message_at: at(59) }],
    ["a equipe falou de novo", { paused_until: at(70) }],
    ["alguém assumiu", { assigned_to: "u1" }],
    ["a IA transferiu", { status: "needs_human" }],
  ])("%s entre a leitura e a gravação ⇒ não grava por cima", async (_n, change) => {
    const r = await run({ onRead: (t) => { if (t === "guest_ai_incidents") Object.assign(tables["property_chat_conversations"]![0]!, change); } });
    expect(r.released).toBe(0);
    expect(r.conv).toMatchObject(change);
  });

  it("chave da varredura desligada ⇒ nada", async () => {
    expect((await run({}, 60, { GUEST_AI_POST_PAUSE_SWEEP: "off" })).checked).toBe(0);
  });
});
