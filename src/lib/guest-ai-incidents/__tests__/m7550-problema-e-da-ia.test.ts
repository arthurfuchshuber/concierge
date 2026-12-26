/**
 * M7.5.50, etapa 1 (26/12/2026, titular): o problema é da IA até ficar constatado que a conversa não resolve.
 * Leitor e transferência REAIS; o modelo e o push são falsos.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LlmMessage } from "@/lib/guest-ai/llm/contracts";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import { buildDetectorMessages, parseDetectorOutput } from "../contracts";
import { INCIDENT_READING_EVENT, rereadAfterReplyFailure, runIncidentDetector } from "../detector.server";

const push = vi.hoisted(() => ({ sent: [] as Array<{ urgency: string | null; reason: string }> }));
vi.mock("@/lib/handoff.server", () => ({
  getPropertyNotifiableUsers: async () => ["u1"],
  sendHandoffPush: async (_db: unknown, o: { urgency: string | null; reason: string }) => (push.sent.push({ urgency: o.urgency, reason: o.reason }), { sent: 1, failed: 0 }),
}));

type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;
/** Banco em memória com filtros de verdade e `insert().select().maybeSingle()`. */
function db(tables: Tables) {
  return {
    from(t: string) {
      const rows = (tables[t] ??= []);
      const tests: Array<(r: Row) => boolean> = [];
      let patch: Row | null = null;
      let added: Row[] | null = null;
      let desc = false;
      let max = Infinity;
      const run = () => {
        if (added) return { data: added, error: null };
        const hit = rows.filter((r) => tests.every((f) => f(r)));
        if (desc) hit.sort((a, b) => String(b["created_at"]).localeCompare(String(a["created_at"])));
        if (patch) hit.forEach((r) => Object.assign(r, patch));
        return { data: hit.slice(0, max).map((r) => ({ ...r })), error: null };
      };
      const q: Record<string, unknown> = {
        select: () => q,
        order: (_c: string, o?: { ascending?: boolean }) => ((desc = o?.ascending === false), q),
        limit: (n: number) => ((max = n), q),
        update: (p: Row) => ((patch = p), q),
        insert: (r: Row | Row[]) => {
          added = (Array.isArray(r) ? r : [r]).map((x, i) => ({ id: `${t}-${rows.length + i + 1}`, status: "open", opened_at: "2026-12-26T12:00:01Z", ...x }));
          rows.push(...added);
          return q;
        },
        eq: (c: string, v: unknown) => (tests.push((r) => (r[c] ?? null) === v), q),
        neq: (c: string, v: unknown) => (tests.push((r) => r[c] !== v), q),
        is: (c: string, v: null) => (tests.push((r) => (r[c] ?? null) === v), q),
        in: (c: string, v: unknown[]) => (tests.push((r) => v.includes(r[c])), q),
        gte: (c: string, v: unknown) => (tests.push((r) => String(r[c]) >= String(v)), q),
        or: (e: string) => {
          const p = e.split(",").map((x) => x.split(".eq."));
          tests.push((r) => p.some(([c, v]) => r[c!] === v));
          return q;
        },
        maybeSingle: async () => ({ data: run().data[0] ?? null, error: null }),
        then: (ok: (v: unknown) => unknown) => Promise.resolve(run()).then(ok),
      };
      return q;
    },
  } as never;
}

const m = (id: string, who: "guest" | "ai" | "human", min: number, content: string): Row => ({
  id, conversation_id: "c1", role: who === "guest" ? "user" : "assistant", sender_type: who, channel: "airbnb", content,
  is_internal_note: false, attachment_transcript: null, created_at: `2026-12-26T12:${String(min).padStart(2, "0")}:00Z`,
});
const answer = (o: unknown, during?: () => void) =>
  vi.fn(async (_m: LlmMessage[]) => (during?.(), { ok: true, text: JSON.stringify(o), finishReason: "stop" }) as never);
const open = (over: Row = {}) => ({ action: "open", summary: "TV não conecta", severity: "normal", category: "internet", ...over });

let t: Tables;
const incidents = () => t["guest_ai_incidents"] ?? [];
const conv = () => t["property_chat_conversations"]![0]!;
const trail = () => (t["ai_system_events"] ?? []).filter((e) => e["event_type"] === INCIDENT_READING_EVENT).map((e) => e["metadata"]);
const read = (llm: ReturnType<typeof answer>, messageId = "g1") => runIncidentDetector({ conversationId: "c1", trigger: "guest", messageId }, { db: db(t), llm, enabled: true });

beforeEach(() => {
  push.sent.length = 0;
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  t = {
    property_chat_conversations: [{ id: "c1", property_id: "p1", reservation_id: "r1", guest_name: "Hóspede", properties: { owner_id: "t1" }, status: "ai", handoff_at: null, handoff_urgency: null, handoff_reason: null }],
    property_chat_messages: [m("g1", "guest", 0, "A TV não conecta")],
  };
});

describe("leitura do campo", () => {
  it.each(["risk", "proven", "not_yet"])("%s é aceito", (v) => {
    expect(parseDetectorOutput(JSON.stringify(open({ needsPerson: v })), { open: [], resolved: [] })).toMatchObject({ action: "open", needsPerson: v });
  });
  it.each([undefined, null, "talvez", true, ["not_yet"], "NOT_YET "])("%j não vira `not_yet`: fica sem valor", (v) => {
    expect(parseDetectorOutput(JSON.stringify(open({ needsPerson: v })), { open: [], resolved: [] })).not.toHaveProperty("needsPerson");
  });
});

describe("abertura", () => {
  it("ainda cabe orientação ⇒ nada abre, a conversa segue com a IA e ninguém é avisado", async () => {
    expect(await read(answer(open({ needsPerson: "not_yet" })))).toEqual({ status: "skipped", reason: "not_yet" });
    expect(incidents()).toEqual([]);
    expect(conv()).toMatchObject({ status: "ai", handoff_reason: null });
    expect(push.sent).toEqual([]);
    expect(trail()).toEqual([{ needs_person: "not_yet", incident_severity: "normal", contract_version: 1 }]);
  });
  it("não conseguir entrar também: enquanto cabe orientação, a grave não abre", async () => {
    await read(answer(open({ severity: "grave", category: "acesso", needsPerson: "not_yet" })));
    expect(incidents()).toEqual([]);
    expect(conv()["status"]).toBe("ai");
  });
  it("constatado e normal ⇒ abre e avisa a equipe, com urgência NORMAL", async () => {
    expect(await read(answer(open({ needsPerson: "proven" })))).toMatchObject({ status: "applied", action: "open" });
    expect(incidents()).toHaveLength(1);
    expect(conv()).toMatchObject({ status: "needs_human", handoff_urgency: "normal", handoff_reason: "Ocorrência: TV não conecta" });
    expect(push.sent).toEqual([{ urgency: "normal", reason: "Ocorrência: TV não conecta" }]);
  });
  it.each(["proven", "risk"])("grave (%s) ⇒ urgência alta", async (needsPerson) => {
    await read(answer(open({ severity: "grave", needsPerson })));
    expect(conv()).toMatchObject({ status: "needs_human", handoff_urgency: "high" });
  });
  it.each([["normal", "normal"], ["grave", "high"], ["???", "normal"]])("campo ausente, gravidade %s ⇒ abre com urgência %s", async (severity, urgency) => {
    await read(answer(open({ severity })));
    expect(incidents()).toHaveLength(1);
    expect(conv()["handoff_urgency"]).toBe(urgency);
  });
  it("segura e depois constata: a mesma conversa abre na fala em que a orientação não resolveu", async () => {
    await read(answer(open({ needsPerson: "not_yet" })));
    t["property_chat_messages"]!.push(m("a1", "ai", 1, "Tente reiniciar o aparelho"), m("g2", "guest", 3, "Já fiz e continua igual"));
    const llm = answer(open({ needsPerson: "proven" }));
    await read(llm, "g2");
    expect(incidents()).toHaveLength(1);
    // o leitor recebe o que a IA já orientou e o que o hóspede respondeu
    const seen = String(llm.mock.calls[0]![0][1]!.content);
    expect(seen).toContain("IA] Tente reiniciar o aparelho");
    expect(seen).toContain("HÓSPEDE] Já fiz e continua igual");
    expect(trail().map((x) => (x as Row)["needs_person"])).toEqual(["not_yet", "proven"]);
  });
});

describe("não atropela o que já está em andamento", () => {
  it("`not_yet` não desfaz a transferência pedida pela resposta nem o pedido do hóspede por uma pessoa", async () => {
    Object.assign(conv(), { status: "needs_human", handoff_at: "2026-12-26T12:00:00Z", handoff_urgency: "high", handoff_reason: "Hóspede pediu para falar com uma pessoa" });
    const before = { ...conv() };
    await read(answer(open({ needsPerson: "not_yet" })));
    expect(conv()).toEqual(before);
  });
  it("chamado urgente já aberto não é rebaixado pela ocorrência normal, e o motivo dele permanece", async () => {
    Object.assign(conv(), { status: "needs_human", handoff_at: new Date().toISOString(), handoff_urgency: "high", handoff_reason: "Cheiro de gás na cozinha" });
    await read(answer(open({ needsPerson: "proven" })));
    expect(conv()["handoff_urgency"]).toBe("high");
    expect(conv()["handoff_reason"]).toContain("Cheiro de gás");
    expect(conv()["handoff_reason"]).toContain("Ocorrência: TV não conecta");
  });
  it("conversa assumida por uma pessoa segue com ela", async () => {
    Object.assign(conv(), { status: "assigned", assigned_to: "u9" });
    await read(answer(open({ needsPerson: "proven" })));
    expect(incidents()).toHaveLength(1);
    expect(conv()["status"]).toBe("assigned");
  });
  it("o hóspede escreveu enquanto a leitura corria (\"consegui\") ⇒ não abre: a fala nova tem a própria leitura", async () => {
    const llm = answer(open({ severity: "grave", needsPerson: "proven" }), () => t["property_chat_messages"]!.push(m("g2", "guest", 2, "Consegui, obrigado")));
    expect(await read(llm)).toEqual({ status: "skipped", reason: "superseded" });
    expect(incidents()).toEqual([]);
    expect(conv()["status"]).toBe("ai");
  });
  it("com risco a alguém, abre mesmo com fala nova no meio", async () => {
    const llm = answer(open({ severity: "grave", needsPerson: "risk" }), () => t["property_chat_messages"]!.push(m("g2", "guest", 2, "Alô?")));
    await read(llm);
    expect(incidents()).toHaveLength(1);
    expect(conv()["handoff_urgency"]).toBe("high");
  });
  it("a resposta da IA que saiu no meio não segura o que está constatado", async () => {
    await read(answer(open({ needsPerson: "proven" }), () => t["property_chat_messages"]!.push(m("a1", "ai", 2, "Vou ver isso"))));
    expect(incidents()).toHaveLength(1);
  });
  it("a resposta falhou ⇒ `not_yet` não vale: a releitura abre a grave", async () => {
    await rereadAfterReplyFailure(db(t), { tenantId: "t1", propertyId: "p1", conversationId: "c1", messageId: "g1" }, { db: db(t), llm: answer(open({ severity: "grave", needsPerson: "not_yet" })), enabled: true });
    expect(incidents()).toHaveLength(1);
  });
});

describe("instruções", () => {
  const system = (replyFailed = false) => String(buildDetectorMessages({ trigger: "guest", entry: "unknown", open: [], recentlyResolved: [], messages: [], replyFailed })[0]!.content);
  it("o leitor conduz primeiro em qualquer problema, sem lista de temas, e o relato sozinho não prova", () => {
    expect(system()).toContain("seja qual for o problema");
    expect(system()).toContain("Julgue pela conversa, não pelo tipo de problema");
    expect(system()).toContain("a mesma orientação já se repetiu sem efeito");
    expect(system()).toContain('"needsPerson":"risk|proven|not_yet (open)"');
    expect(system()).not.toContain("é sempre ocorrência grave");
    expect(system(true)).toContain("needsPerson nunca é not_yet");
  });
  it("a resposta tenta resolver antes de mandar ao reparo; risco segue na hora", () => {
    const sys = buildSystemPrompt("airbnb");
    expect(sys).toContain("resolva primeiro na conversa com o que se sabe do imóvel e do aparelho");
    expect(sys).toContain("contenção de segurança primeiro");
  });
});
