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
  it.each([{ kind: "transferred", urgent: false }, { kind: "conducting" }] as const)("ainda cabe orientação e a resposta deu $kind ⇒ nada abre, e o rastro guarda os dois (M7.5.89)", async (verdict) => {
    let settle: (v: typeof verdict) => void = () => undefined;
    const reply = new Promise<typeof verdict>((ok) => (settle = ok));
    const seen: unknown[] = [];
    const onReading = (v: unknown) => {
      seen.push(v); // a leitura chega antes de a resposta terminar
      settle(verdict);
    };
    await runIncidentDetector({ conversationId: "c1", trigger: "guest", messageId: "g1", reply, onReading }, { db: db(t), llm: answer(open({ needsPerson: "not_yet" })), enabled: true });
    expect(seen).toEqual(["not_yet"]);
    expect(incidents()).toEqual([]);
    expect(trail()).toEqual([{ needs_person: "not_yet", incident_severity: "normal", reply: verdict.kind, contract_version: 1 }]);
  });
  it("leitura de outra mensagem, mais nova, não chega à resposta desta (M7.5.89)", async () => {
    t["property_chat_messages"]!.push(m("g2", "guest", 1, "E o chuveiro também"));
    const seen: unknown[] = [];
    await runIncidentDetector({ conversationId: "c1", trigger: "guest", messageId: "g1", onReading: (v) => seen.push(v) }, { db: db(t), llm: answer(open({ needsPerson: "not_yet" })), enabled: true });
    expect(seen).toEqual([]);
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
  it("com risco a alguém, abre mesmo com fala nova no meio", async () => {
    const llm = answer(open({ severity: "grave", needsPerson: "risk" }), () => t["property_chat_messages"]!.push(m("g2", "guest", 2, "Alô?")));
    await read(llm);
    expect(llm).toHaveBeenCalledTimes(1);
    expect(incidents()).toHaveLength(1);
    expect(conv()["handoff_urgency"]).toBe("high");
  });
  it("a resposta da IA que saiu no meio não segura o que está constatado", async () => {
    const llm = answer(open({ needsPerson: "proven" }), () => t["property_chat_messages"]!.push(m("a1", "ai", 2, "Vou ver isso")));
    await read(llm);
    expect(llm).toHaveBeenCalledTimes(1);
    expect(incidents()).toHaveLength(1);
  });
  it("a resposta falhou ⇒ `not_yet` não vale: a releitura abre a grave", async () => {
    await rereadAfterReplyFailure(db(t), { tenantId: "t1", propertyId: "p1", conversationId: "c1", messageId: "g1" }, { db: db(t), llm: answer(open({ severity: "grave", needsPerson: "not_yet" })), enabled: true });
    expect(incidents()).toHaveLength(1);
  });
});

describe("risco é sempre grave", () => {
  it.each(["normal", undefined, "???"])("gravidade %j com risco ⇒ grave e urgência alta", async (severity) => {
    await read(answer(open({ severity, needsPerson: "risk" })));
    expect(incidents()).toMatchObject([{ severity: "grave" }]);
    expect(conv()["handoff_urgency"]).toBe("high");
  });
  it("na releitura de falha também abre", async () => {
    await rereadAfterReplyFailure(db(t), { tenantId: "t1", propertyId: "p1", conversationId: "c1", messageId: "g1" }, { db: db(t), llm: answer(open({ needsPerson: "risk" })), enabled: true });
    expect(incidents()).toMatchObject([{ severity: "grave" }]);
  });
});

describe("fala nova durante a leitura: UMA releitura", () => {
  /** 1ª leitura constata; durante ela o hóspede escreve `said`; a 2ª responde `second`. */
  const twice = (said: string, second: unknown, during?: () => void) => {
    let n = 0;
    return vi.fn(async (_m: LlmMessage[]) => {
      if (n++ === 0) {
        t["property_chat_messages"]!.push(m("g2", "guest", 2, said));
        return { ok: true, text: JSON.stringify(open({ needsPerson: "proven" })), finishReason: "stop" } as never;
      }
      during?.();
      if (second instanceof Error) throw second;
      return (typeof second === "object" && second && "ok" in second ? second : { ok: true, text: typeof second === "string" ? second : JSON.stringify(second), finishReason: "stop" }) as never;
    });
  };
  it("fala neutra ⇒ a releitura vê a fala nova e abre", async () => {
    const llm = twice("Ok?", open({ needsPerson: "proven" }));
    expect(await read(llm)).toMatchObject({ status: "applied", action: "open" });
    expect(llm).toHaveBeenCalledTimes(2);
    expect(String(llm.mock.calls[1]![0][1]!.content)).toContain("HÓSPEDE] Ok?");
    expect(incidents()).toHaveLength(1);
  });
  it("a fala nova resolve ⇒ não abre", async () => {
    expect(await read(twice("Consegui, obrigado", { action: "none" }))).toEqual({ status: "skipped", reason: "superseded" });
    expect(incidents()).toEqual([]);
    expect(conv()["status"]).toBe("ai");
  });
  it("a releitura acha que ainda cabe orientação ⇒ não abre", async () => {
    expect(await read(twice("Vou tentar", open({ needsPerson: "not_yet" })))).toEqual({ status: "skipped", reason: "not_yet" });
    expect(incidents()).toEqual([]);
  });
  it.each([["erro", { ok: false, code: "timeout" }], ["exceção", new Error("rede")], ["texto ilegível", "não sei"], ["cortada", { ok: true, text: '{"action":"none"}', finishReason: "length" }]])("a releitura falha (%s) ⇒ vale o que estava constatado", async (_n, second) => {
    expect(await read(twice("Ok?", second))).toMatchObject({ status: "applied", action: "open" });
    expect(incidents()).toHaveLength(1);
  });
  it("a releitura encontra risco ⇒ grave, com urgência alta", async () => {
    await read(twice("Está saindo fumaça", open({ summary: "Fumaça no aparelho", needsPerson: "risk" })));
    expect(incidents()).toMatchObject([{ severity: "grave", summary: "Fumaça no aparelho" }]);
    expect(conv()["handoff_urgency"]).toBe("high");
  });
  it("não há terceira leitura, mesmo com mais uma fala no meio", async () => {
    const llm = twice("Ok?", open({ needsPerson: "proven" }), () => t["property_chat_messages"]!.push(m("g3", "guest", 4, "Oi?")));
    await read(llm);
    expect(llm).toHaveBeenCalledTimes(2);
    expect(incidents()).toHaveLength(1);
  });
  it("a leitura da fala nova abriu enquanto a releitura corria ⇒ um chamado só, um aviso só", async () => {
    let other: Promise<unknown> = Promise.resolve();
    const gate = twice("Ok?", open({ needsPerson: "proven" }));
    const llm = vi.fn(async (x: LlmMessage[]) => {
      if (gate.mock.calls.length === 1) await (other = read(answer(open({ needsPerson: "proven" })), "g2"));
      return gate(x);
    });
    expect(await read(llm)).toEqual({ status: "skipped", reason: "already_open" });
    expect(await other).toMatchObject({ status: "applied", action: "open" });
    expect(incidents()).toHaveLength(1);
    expect(push.sent).toHaveLength(1);
  });
  it("na ordem inversa também: a releitura abriu antes de a leitura da fala nova terminar", async () => {
    const llm = answer(open({ needsPerson: "proven" }), () => incidents().push({ id: "i9", conversation_id: "c1", property_id: "p1", status: "open", severity: "normal", summary: "TV", opened_at: "2026-12-26T12:01:00Z" }));
    t["guest_ai_incidents"] = [];
    expect(await read(llm)).toEqual({ status: "skipped", reason: "already_open" });
    expect(incidents()).toHaveLength(1);
  });
  it("a grave não se perde porque uma normal abriu no meio", async () => {
    t["guest_ai_incidents"] = [];
    await read(answer(open({ severity: "grave", needsPerson: "proven" }), () => incidents().push({ id: "i9", conversation_id: "c1", property_id: "p1", status: "open", severity: "normal", summary: "TV", opened_at: "2026-12-26T12:01:00Z" })));
    expect(incidents().map((x) => x["severity"])).toEqual(["normal", "grave"]);
  });
  it("chamado que a leitura já conhecia não impede outro assunto", async () => {
    t["guest_ai_incidents"] = [{ id: "i9", conversation_id: "c1", property_id: "p1", status: "open", severity: "normal", summary: "Falta toalha", opened_at: "2026-12-26T11:00:00Z" }];
    await read(answer(open({ needsPerson: "proven" })));
    expect(incidents()).toHaveLength(2);
  });
  it.each([["fala neutra", { action: "none" }, "resolved"], ["voltou a reclamar", { action: "reopen", incidentId: "i9" }, "open"]])("resolvido recente, %s ⇒ %s", async (said, second, status) => {
    t["guest_ai_incidents"] = [{ id: "i9", conversation_id: "c1", property_id: "p1", status: "resolved", severity: "normal", summary: "TV", opened_at: "2026-12-26T11:00:00Z", resolved_at: new Date().toISOString() }];
    await read(twice(said, second));
    expect(incidents()).toMatchObject([{ id: "i9", status }]);
  });
});

describe("instruções", () => {
  it("problema antigo ainda sem chamado abre; o resolvido só volta se ele reclamar de novo", () => {
    expect(system()).toContain("apontou, agora ou antes nesta conversa, uma ocorrência que continua sem solução");
    expect(system()).toContain("uma fala neutra não reabre");
  });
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
    expect(sys).toContain("Diante de perigo imediato claramente comunicado, priorize a proteção das pessoas e a contenção do dano");
    expect(sys).toContain("(answer_and_handoff, urgência high)");
  });
});
