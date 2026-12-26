import { describe, expect, it, vi } from "vitest";
import { buildDetectorMessages, entryStateFromCard, incidentGate, parseDetectorOutput, type IncidentView } from "../contracts";
import { rereadAfterReplyFailure, runIncidentDetector } from "../detector.server";
import { memoryDb, type Row } from "./helpers/memory-db";

const inc = (over: Partial<IncidentView> = {}): IncidentView => ({ id: "i1", summary: "Ar-condicionado do quarto não gela", severity: "normal", category: "ar-condicionado", status: "open", ...over });
const known = { open: ["i1"], resolved: ["r1"] };

describe("incidentes · leitura da decisão do modelo", () => {
  it("abre com resumo, gravidade e categoria; gravidade inválida vira normal", () => {
    expect(parseDetectorOutput('{"action":"open","summary":"Chuveiro sem água quente","severity":"grave","category":"Chuveiro"}', known)).toEqual({ action: "open", summary: "Chuveiro sem água quente", severity: "grave", category: "chuveiro" });
    expect(parseDetectorOutput('{"action":"open","summary":"x","severity":"???"}', known)).toMatchObject({ severity: "normal" });
  });
  it("aceita JSON dentro de cerca de código", () => {
    expect(parseDetectorOutput('```json\n{"action":"resolve","incidentId":"i1","reason":"O técnico já consertou"}\n```', known)).toMatchObject({ action: "resolve", incidentId: "i1", reason: "O técnico já consertou" });
  });
  it("resolver ou reabrir um id desconhecido, lixo e abrir sem resumo ⇒ none", () => {
    expect(parseDetectorOutput('{"action":"resolve","incidentId":"zzz"}', known)).toEqual({ action: "none" });
    expect(parseDetectorOutput('{"action":"reopen","incidentId":"i1"}', known)).toEqual({ action: "none" }); // i1 está aberto, não resolvido
    expect(parseDetectorOutput("não sei", known)).toEqual({ action: "none" });
    expect(parseDetectorOutput('{"action":"open","summary":"  "}', known)).toEqual({ action: "none" });
  });
});

describe("incidentes · travas do código", () => {
  it("sem prova declarada, a fala do hóspede não fecha nem a normal; a da equipe fecha qualquer uma", () => {
    const g = inc({ severity: "grave" });
    expect(incidentGate({ action: "resolve", incidentId: "i1", reason: "ok" }, { trigger: "guest", open: [g] }).allowed).toBe(false);
    expect(incidentGate({ action: "resolve", incidentId: "i1", reason: "ok" }, { trigger: "team", open: [g] })).toEqual({ allowed: true, resolvedBy: "human" });
    expect(incidentGate({ action: "resolve", incidentId: "i1", reason: "ok" }, { trigger: "guest", open: [inc()] })).toEqual({ allowed: false, reason: "unproven" });
  });
  it("reabrir só por fala do hóspede; limite de 5 chamados abertos", () => {
    expect(incidentGate({ action: "reopen", incidentId: "r1", reason: "" }, { trigger: "team", open: [] }).allowed).toBe(false);
    expect(incidentGate({ action: "reopen", incidentId: "r1", reason: "" }, { trigger: "guest", open: [] }).allowed).toBe(true);
    const five = [1, 2, 3, 4, 5].map((n) => inc({ id: `i${n}` }));
    expect(incidentGate({ action: "open", summary: "x", severity: "normal", category: null }, { trigger: "guest", open: five }).allowed).toBe(false);
  });
  it("o prompt traz os canais, quem falou e os chamados", () => {
    const m = buildDetectorMessages({ trigger: "guest", entry: "unknown", open: [inc()], recentlyResolved: [], messages: [{ speaker: "guest", channel: "whatsapp", at: "2026-11-15T10:00:00Z", text: "o ar não gela" }, { speaker: "team", channel: "airbnb", at: "2026-11-15T10:05:00Z", text: "vamos verificar" }] });
    const u = String(m[1]!.content);
    expect(u).toContain("HÓSPEDE");
    expect(u).toContain("whatsapp");
    expect(u).toContain("EQUIPE");
    expect(u).toContain("id i1");
  });
});

// banco falso mínimo: encadeamento que devolve os dados por tabela
function fakeDb(state: { open: unknown[]; resolved: unknown[]; messages: unknown[]; siblings?: unknown[]; card?: unknown; cardThrows?: boolean }) {
  const writes: Array<{ table: string; op: string; row?: unknown }> = [];
  const db = {
    from(table: string) {
      const q: Record<string, unknown> & { _filters: Record<string, unknown> } = { _filters: {} };
      const chain = new Proxy(q, {
        get(_t, prop: string) {
          if (prop === "then") return undefined;
          if (prop === "insert") return (row: unknown) => { writes.push({ table, op: "insert", row }); return chain; };
          if (prop === "update") return (row: unknown) => { writes.push({ table, op: "update", row }); return chain; };
          if (prop === "eq") return (k: string, v: unknown) => { q._filters[k] = v; return chain; };
          if (prop === "maybeSingle") return async () => {
            if (table === "property_chat_conversations") return { data: { id: "c1", property_id: "p1", reservation_id: "res1", guest_name: "Ana", properties: { owner_id: "t1" } }, error: null };
            if (table === "guest_ai_incidents" && writes.some((w) => w.op === "insert")) return { data: { id: "new1" }, error: null };
            if (table === "guest_arrival_status") {
              if (state.cardThrows) throw new Error("db");
              return { data: state.card ?? null, error: null };
            }
            return { data: null, error: null };
          };
          if (prop === "select" || prop === "or" || prop === "in" || prop === "gte" || prop === "neq" || prop === "order") return () => chain;
          if (prop === "limit") return async () => {
            if (table === "guest_ai_incidents") return { data: q._filters["status"] === "resolved" ? state.resolved : state.open, error: null };
            if (table === "property_chat_messages") return { data: state.messages, error: null };
            if (table === "property_chat_conversations") return { data: state.siblings ?? [{ id: "c1" }, { id: "c2" }], error: null };
            return { data: [], error: null };
          };
          return undefined;
        },
      });
      return chain;
    },
  };
  return { db: db as never, writes };
}
const msg = (role: string, sender: string, content: string, at: string, channel = "whatsapp") => ({ role, sender_type: sender, channel, content, created_at: at, attachment_transcript: null });
const llmJson = (o: unknown) => vi.fn(async () => ({ ok: true, text: JSON.stringify(o), finishReason: "stop" }) as never);

describe("incidentes · detector", () => {
  it("hóspede relata defeito ⇒ abre o chamado e avisa a equipe", async () => {
    const { db, writes } = fakeDb({ open: [], resolved: [], messages: [msg("user", "guest", "O ar-condicionado não gela", "2026-11-15T10:00:00Z")] });
    const notify = vi.fn(async () => {});
    const llm = llmJson({ action: "open", summary: "Ar-condicionado não gela", severity: "normal", category: "ar-condicionado" });
    const r = await runIncidentDetector({ conversationId: "c1", trigger: "guest", messageId: "m1" }, { db, llm, notifyOpened: notify, enabled: true });
    expect(r).toEqual({ status: "applied", action: "open", incidentId: "new1" });
    expect(writes.find((w) => w.op === "insert" && w.table === "guest_ai_incidents")?.row).toMatchObject({ property_id: "p1", conversation_id: "c1", reservation_id: "res1", severity: "normal" });
    expect(notify).toHaveBeenCalledOnce();
  });
  it("a equipe fala e não há chamado aberto ⇒ nem chama o modelo", async () => {
    const { db } = fakeDb({ open: [], resolved: [], messages: [msg("assistant", "human", "ok", "2026-11-15T10:00:00Z")] });
    const llm = llmJson({ action: "none" });
    expect(await runIncidentDetector({ conversationId: "c1", trigger: "team" }, { db, llm, enabled: true })).toEqual({ status: "skipped", reason: "no_open_incident" });
    expect(llm).not.toHaveBeenCalled();
  });
  it("equipe confirma que consertou ⇒ chamado fecha (resolved_by human em grave)", async () => {
    const open = [{ id: "i1", summary: "Vazamento no banheiro", severity: "grave", category: "vazamento", status: "open" }];
    const { db, writes } = fakeDb({ open, resolved: [], messages: [msg("assistant", "human", "O encanador consertou o vazamento hoje", "2026-11-15T12:00:00Z", "airbnb")] });
    const llm = llmJson({ action: "resolve", incidentId: "i1", reason: "O encanador consertou o vazamento" });
    // update sem linhas devolvidas pelo banco falso ⇒ error; o que importa aqui é a decisão aplicada ao banco
    await runIncidentDetector({ conversationId: "c1", trigger: "team" }, { db, llm, enabled: true });
    expect(writes.find((w) => w.op === "update")?.row).toMatchObject({ status: "resolved", resolved_by: "human" });
  });
  it("hóspede diz que está tudo certo, mas o chamado é grave ⇒ continua aberto", async () => {
    const open = [{ id: "i1", summary: "Cheiro de gás", severity: "grave", category: "gás", status: "open" }];
    const { db, writes } = fakeDb({ open, resolved: [], messages: [msg("user", "guest", "agora está tudo certo", "2026-11-15T12:00:00Z")] });
    const llm = llmJson({ action: "resolve", incidentId: "i1", reason: "hóspede disse que está tudo certo" });
    expect(await runIncidentDetector({ conversationId: "c1", trigger: "guest" }, { db, llm, enabled: true })).toEqual({ status: "blocked", reason: "unproven" });
    expect(writes.length).toBe(0);
  });
  it("modelo fora do ar, resposta inválida ou desligado ⇒ nunca lança e nada muda", async () => {
    const { db, writes } = fakeDb({ open: [], resolved: [], messages: [msg("user", "guest", "oi", "2026-11-15T10:00:00Z")] });
    const bad = vi.fn(async () => ({ ok: false }) as never);
    expect(await runIncidentDetector({ conversationId: "c1", trigger: "guest" }, { db, llm: bad, enabled: true })).toEqual({ status: "error" });
    expect(await runIncidentDetector({ conversationId: "c1", trigger: "guest" }, { db, llm: llmJson({ action: "none" }), enabled: true })).toEqual({ status: "none" });
    expect(await runIncidentDetector({ conversationId: "c1", trigger: "guest" }, { db, enabled: false })).toEqual({ status: "skipped", reason: "off" });
    expect(writes.length).toBe(0);
  });
});

describe("incidentes · contexto do leitor (M7.5.26)", () => {
  const GUIDE = msg("assistant", "system", "Seu guia digital: https://exemplo.com/guia. Senha da porta: 482913", "2026-12-24T11:03:00Z", "airbnb");
  const ASK = msg("user", "guest", "O aplicativo não abre", "2026-12-24T20:52:00Z", "airbnb");
  const DONE = { status: "done", done_at: "2026-12-24T21:00:00Z" };
  const run = async (state: { messages: unknown[]; card?: unknown; cardThrows?: boolean }, trigger: "guest" | "team" = "guest", open: unknown[] = []) => {
    const { db, writes } = fakeDb({ open, resolved: [], ...state });
    const llm = llmJson({ action: "none" });
    const r = await runIncidentDetector({ conversationId: "c1", trigger }, { db, llm, enabled: true });
    const call = (llm.mock.calls as unknown as Array<[Array<{ content: unknown }>]>)[0];
    return { r, llm, writes, system: String(call?.[0][0]?.content ?? ""), user: String(call?.[0][1]?.content ?? "") };
  };

  it("a mensagem automática chega ao leitor como SISTEMA, na ordem e com segredo mascarado", async () => {
    const { user } = await run({ messages: [ASK, GUIDE] }); // o banco devolve da mais nova para a mais antiga
    expect(user).toMatch(/SISTEMA\] Seu guia digital[\s\S]*HÓSPEDE\] O aplicativo não abre/);
    expect(user).not.toContain("482913");
  });
  it("mensagem automática por último não muda o disparo", async () => {
    const later = { ...GUIDE, created_at: "2026-12-24T20:53:00Z" };
    expect((await run({ messages: [later, ASK] })).llm).toHaveBeenCalledOnce();
    const ai = msg("assistant", "ai", "Vou te ajudar", "2026-12-24T20:52:30Z", "airbnb");
    const afterAi = await run({ messages: [later, ai, ASK] });
    expect(afterAi.r).toEqual({ status: "skipped", reason: "last_is_ai" });
    expect(afterAi.llm).not.toHaveBeenCalled();
  });
  it("só mensagem automática, ou equipe sem chamado aberto ⇒ nem chama o modelo", async () => {
    const only = await run({ messages: [GUIDE] });
    expect(only.r).toEqual({ status: "skipped", reason: "no_messages" });
    expect(only.llm).not.toHaveBeenCalled();
    expect((await run({ messages: [GUIDE, ASK] }, "team")).llm).not.toHaveBeenCalled();
  });
  it("a entrada vai com origem e limite; falha ou ausência vira desconhecida e o leitor segue", async () => {
    expect((await run({ messages: [ASK], card: DONE })).user).toContain("confirmada: sim, segundo o registro de check-in (o registro pode estar errado)");
    expect((await run({ messages: [ASK], card: { status: "pending", done_at: null } })).user).toContain("não prova que o hóspede está fora");
    for (const state of [{ messages: [ASK] }, { messages: [ASK], cardThrows: true }]) {
      const out = await run(state);
      expect(out.user).toContain("confirmada: desconhecida");
      expect(out.r).toEqual({ status: "none" });
    }
  });
  it("card inconsistente é desconhecido", () => {
    expect(entryStateFromCard({ status: "done", doneAt: null })).toBe("unknown");
    expect(entryStateFromCard({ status: "pending", doneAt: "2026-12-24T21:00:00Z" })).toBe("unknown");
    expect(entryStateFromCard({ status: "outro", doneAt: null })).toBe("unknown");
    expect(entryStateFromCard(null)).toBe("unknown");
  });
  it("o registro de entrada não bloqueia: ocorrência decidida pelo modelo abre em qualquer estado", async () => {
    for (const card of [DONE, { status: "pending", done_at: null }, null]) {
      const { db } = fakeDb({ open: [], resolved: [], messages: [ASK], card });
      const llm = llmJson({ action: "open", summary: "Hóspede sem conseguir entrar", severity: "grave", category: "acesso" });
      expect(await runIncidentDetector({ conversationId: "c1", trigger: "guest" }, { db, llm, notifyOpened: async () => {}, enabled: true })).toMatchObject({ status: "applied", action: "open" });
    }
  });
  it("none não grava nada nem avisa a equipe", async () => {
    expect((await run({ messages: [ASK, GUIDE], card: DONE })).writes).toEqual([]);
  });
  it("a instrução separa imóvel, nosso serviço e lado do hóspede, e mantém grave quem não consegue entrar", async () => {
    const { system } = await run({ messages: [ASK] });
    expect(system).toContain("categoria guia");
    expect(system).toContain("Só do lado do hóspede");
    expect(system).toContain("Constatado que o hóspede não consegue entrar, a ocorrência é grave");
  });
  it("M7.5.8: o leitor sabe que lê antes da resposta; pedir ou não acertar o acesso ainda não é impedimento; condução esgotada e risco seguem graves", () => {
    // com e sem propostas é a mesma instrução
    for (const proposals of [undefined, { declined: new Set<string>() }]) {
      const system = String(buildDetectorMessages({ trigger: "guest", entry: "not_confirmed", open: [], recentlyResolved: [], messages: [], ...(proposals ? { proposals } : {}) })[0]!.content);
      expect(system).toContain("antes de ela ser respondida");
      expect(system).toContain("ainda não é não conseguir entrar, mesmo já na porta");
      expect(system).toContain("ele fez o que foi orientado e continua igual");
      expect(system).toContain("Risco à segurança ou à saúde de alguém não espera nada disso");
      expect(system.indexOf("a ocorrência é grave, venha de onde vier")).toBeLessThan(system.indexOf("antes de ela ser respondida"));
    }
  });
});

describe("incidentes · releitura quando a IA falha (M7.5.8)", () => {
  const ASK = { id: "m1", ...msg("user", "guest", "Cheguei e não sei a senha", "2026-12-24T20:00:00Z", "airbnb") };
  const GRAVE = { action: "open", summary: "Hóspede sem conseguir entrar", severity: "grave", category: "acesso" };
  const P = { tenantId: "t1", propertyId: "p1", conversationId: "c1", messageId: "m1" };
  const run = async (o: { answer?: unknown; messages?: unknown[]; open?: unknown[]; claims?: Row[]; failClaim?: boolean; llm?: ReturnType<typeof llmJson>; times?: number }) => {
    const { db, writes } = fakeDb({ open: o.open ?? [], resolved: [], messages: o.messages ?? [ASK] });
    const llm = o.llm ?? llmJson(o.answer ?? GRAVE);
    const notify = vi.fn(async () => {});
    const tables = { ai_system_events: o.claims ?? [] };
    const claims = memoryDb(tables, o.failClaim ? { insert: ["ai_system_events"] } : {});
    for (let i = 0; i < (o.times ?? 1); i++) await rereadAfterReplyFailure(claims, P, { db, llm, notifyOpened: notify, enabled: true });
    return { llm, notify, opened: writes.filter((w) => w.op === "insert" && w.table === "guest_ai_incidents"), writes, events: tables.ai_system_events };
  };
  it("a IA falhou e a releitura confirma o impedimento ⇒ abre a grave e avisa a equipe", async () => {
    const r = await run({});
    expect(r.opened).toHaveLength(1);
    expect(r.opened[0]!.row).toMatchObject({ severity: "grave", opened_message_id: "m1" });
    expect(r.notify).toHaveBeenCalledOnce();
    const system = String((r.llm.mock.calls as unknown as Array<[Array<{ content: unknown }>]>)[0]![0][0]!.content);
    expect(system).toContain("a última fala do hóspede ficou sem resposta");
    expect(system).not.toContain("antes de ela ser respondida");
  });
  it("só uma releitura por mensagem", async () => {
    const r = await run({ answer: { action: "none" }, times: 2 });
    expect(r.llm).toHaveBeenCalledOnce();
    expect(r.events).toHaveLength(1);
  });
  it("não confirma, ou decide outra coisa ⇒ nada muda", async () => {
    const open = [{ id: "i1", summary: "Ar não gela", severity: "normal", status: "open" }];
    for (const answer of [{ action: "none" }, { ...GRAVE, severity: "normal" }, { action: "resolve", incidentId: "i1", reason: "ok" }]) {
      const r = await run({ answer, open });
      expect(r.llm).toHaveBeenCalledOnce();
      expect(r.writes).toEqual([]);
    }
  });
  it("releitura falha ⇒ nada muda e fica o registro técnico", async () => {
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    const r = await run({ llm: vi.fn(async () => ({ ok: false }) as never) });
    expect(r.writes).toEqual([]);
    expect(log).toHaveBeenCalledWith("[guest-ai:incidents] releitura", { status: "error" });
    log.mockRestore();
  });
  it("vez não gravada ⇒ não lê", async () => {
    const r = await run({ failClaim: true });
    expect(r.llm).not.toHaveBeenCalled();
  });
  it("a fala já foi respondida, ou já abriu ocorrência ⇒ não lê de novo", async () => {
    const team = msg("assistant", "human", "A senha é a do guia", "2026-12-24T20:01:00Z", "airbnb");
    const ai = msg("assistant", "ai", "A senha é a do guia", "2026-12-24T20:01:00Z", "airbnb");
    const opened = { id: "i1", summary: "x", severity: "grave", status: "open", opened_message_id: "m1" };
    for (const o of [{ messages: [team, ASK] }, { messages: [ai, ASK] }, { open: [opened] }]) {
      const r = await run(o);
      expect(r.llm).not.toHaveBeenCalled();
      expect(r.writes).toEqual([]);
    }
  });
  it("o hóspede escreveu de novo antes da releitura ⇒ não julga a fala mais nova como se tivesse ficado sem resposta", async () => {
    const newer = { id: "m2", ...msg("user", "guest", "E o Wi-Fi?", "2026-12-24T20:01:00Z", "airbnb") };
    const r = await run({ messages: [newer, ASK] });
    expect(r.llm).not.toHaveBeenCalled();
    expect(r.writes).toEqual([]);
  });
  it("alguém falou enquanto a releitura corria ⇒ não abre", async () => {
    for (const m of [msg("user", "guest", "Alô?", "2026-12-24T20:01:00Z", "airbnb"), msg("assistant", "human", "Já te ajudo", "2026-12-24T20:01:00Z", "airbnb")]) {
      const messages: unknown[] = [ASK];
      const llm = vi.fn(async () => {
        messages.unshift({ id: "m2", ...m });
        return { ok: true, text: JSON.stringify(GRAVE), finishReason: "stop" } as never;
      });
      const r = await run({ messages, llm });
      expect(llm).toHaveBeenCalledOnce();
      expect(r.opened).toEqual([]);
    }
  });
  it("a primeira leitura abriu enquanto a releitura corria ⇒ não duplica", async () => {
    const open: unknown[] = [];
    const llm = vi.fn(async () => {
      open.push({ id: "i1", summary: "x", severity: "grave", status: "open", opened_message_id: "m1" });
      return { ok: true, text: JSON.stringify(GRAVE), finishReason: "stop" } as never;
    });
    const r = await run({ open, llm });
    expect(llm).toHaveBeenCalledOnce();
    expect(r.opened).toEqual([]);
  });
  it("a primeira leitura segue abrindo na hora o impedimento real", async () => {
    const { db, writes } = fakeDb({ open: [], resolved: [], messages: [msg("user", "guest", "A senha que mandaram não abre", "2026-12-24T20:00:00Z")] });
    await runIncidentDetector({ conversationId: "c1", trigger: "guest", messageId: "m1" }, { db, llm: llmJson(GRAVE), notifyOpened: async () => {}, enabled: true });
    expect(writes.filter((w) => w.op === "insert" && w.table === "guest_ai_incidents")).toHaveLength(1);
  });
});
