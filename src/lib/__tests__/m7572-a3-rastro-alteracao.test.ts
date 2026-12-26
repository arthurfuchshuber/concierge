/**
 * Oráculo M7.5.7.2 A3 (rastro individual de cada encaminhamento de pedido formal) — casos O01–O33 do parecer do GPT
 * (17/12/2026). IDs fictícios; nenhum dado real.
 */
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { requestGuestAiReply } from "@/lib/guest-ai/slot.server";
import { applyHandoffAlert } from "@/lib/handoff-alert";
import {
  CHANNEL_OUTCOMES,
  FORMAL_CHANGE_EVENT_TYPE,
  FORMAL_ORIGINS,
  PUSH_OUTCOMES,
  buildFormalChangeEvent,
  channelOutcome,
  decisionOrigin,
  finalFormalKinds,
  pushOutcome,
  type FormalChangeEventInput,
} from "@/lib/audit/formal-change-handoff";
import { auditFormalChangeTurn, recordFormalChangeHandoff } from "@/lib/audit/formal-change-handoff.server";

const T = "11111111-1111-4111-8111-111111111111"; // dono
const P = "22222222-2222-4222-8222-222222222222"; // imóvel
const C = "33333333-3333-4333-8333-333333333333"; // conversa
const M = "44444444-4444-4444-8444-444444444444"; // mensagem
const TURN = "55555555-5555-4555-8555-555555555555";
const OTHER = "66666666-6666-4666-8666-666666666666";
const GUEST_TEXT = "Quero mudar minhas datas para 20 a 25, meu email é fulano@example.com";

/* ───────────── slot: tipos finais e origens ───────────── */

const REQ = { surface: "airbnb", conversationId: C, messageId: M, expectedOwnerId: T } as const;
type Res = { text?: string | null; handoffNeeded?: boolean; handoffUrgency?: string | null; formalChangeRequests?: unknown; internalQuestion?: string | null };
const slotDeps = (res: Res, open?: { opened: boolean; code?: string; reason?: string }) => ({
  env: { GUEST_AI_AUTONOMOUS: "on" },
  validate: async () => ({ propertyId: P, reservationId: "r1" }),
  pendingDecision: async () => false,
  humanActive: async () => false,
  detectIncident: () => undefined,
  openDecision: async () => open ?? { opened: false, code: "not_an_exception" },
  generate: async () => ({
    status: "stored",
    suggestionId: TURN,
    state: "available",
    result: { text: "Recebi seu pedido.", handoffNeeded: false, handoffUrgency: null, internalQuestion: null, formalChangeRequests: [], ...res },
  }),
});
const slot = (res: Res, open?: { opened: boolean; code?: string; reason?: string }) => requestGuestAiReply(REQ, slotDeps(res, open) as never);

describe("A3 · elegibilidade e origens no slot", () => {
  it("O01 dúvida sem pedido formal ⇒ sem rastro", async () => {
    const r = await slot({ formalChangeRequests: [], handoffNeeded: true, internalQuestion: "Dúvida" });
    expect(r?.handoff).toBe(true);
    expect(r?.formalChange).toBeUndefined();
  });
  it("O02 só other_conditions com chegada tardia autônoma ⇒ sem rastro", async () => {
    const r = await slot({ formalChangeRequests: ["other_conditions"] }, { opened: false, code: "autonomous_late_arrival" });
    expect(r?.formalChange).toBeUndefined();
  });
  it("O03 modelo marca datas e handoff ⇒ modelo, modelo_handoff, slot_4b", async () => {
    const r = await slot({ formalChangeRequests: ["dates"], handoffNeeded: true });
    expect(r?.formalChange).toEqual({ kinds: ["dates"], origins: ["modelo", "modelo_handoff", "slot_4b"], turnId: TURN });
  });
  it("O04 cancelamento sem handoff do modelo ⇒ o 4b força (modelo, slot_4b)", async () => {
    const r = await slot({ formalChangeRequests: ["cancellation"] });
    expect(r?.handoff).toBe(true);
    expect(r?.formalChange?.origins).toEqual(["modelo", "slot_4b"]);
  });
  it("O07 decisão aberta sem texto (retorno antecipado do 4a) ⇒ decisao_1_clique, sem slot_4b", async () => {
    const r = await slot({ text: "", formalChangeRequests: ["late_checkout"] }, { opened: true, reason: "Late checkout" });
    expect(r?.formalChange?.origins).toEqual(["modelo", "decisao_1_clique"]);
  });
  it("O08 códigos do 4a: pendente, virada no mesmo dia; autônomo não contribui", async () => {
    const pend = await slot({ text: "", formalChangeRequests: ["late_checkout"] }, { opened: false, code: "pending_exists", reason: "x" });
    expect(pend?.formalChange?.origins).toEqual(["modelo", "decisao_1_clique_pendente"]);
    const ex = await slot({ text: "", formalChangeRequests: ["late_checkout"] }, { opened: false, code: "exists", reason: "x" });
    expect(ex?.formalChange?.origins).toEqual(["modelo", "decisao_1_clique_pendente"]);
    const turn = await slot({ text: "", formalChangeRequests: ["late_checkout"] }, { opened: false, code: "same_day_turnover", reason: "x" });
    expect(turn?.formalChange?.origins).toEqual(["modelo", "virada_mesmo_dia"]);
    expect(decisionOrigin({ opened: false, code: "autonomous_late_arrival" })).toBeNull();
    expect(decisionOrigin({ opened: false, code: "invalid" })).toBeNull();
  });
  it("O09 decisão aberta com texto validado (segue pelo 4b) ⇒ modelo, decisao_1_clique, slot_4b", async () => {
    const r = await slot({ text: "Vou verificar com a equipe.", formalChangeRequests: ["late_checkout"] }, { opened: true, reason: "x" });
    expect(r?.formalChange?.origins).toEqual(["modelo", "decisao_1_clique", "slot_4b"]);
  });
  it("O10 fallback sem modelo acha o pedido ⇒ fallback_sem_modelo, sem modelo", async () => {
    const deps = {
      ...slotDeps({}),
      generate: async () => null,
      loadBurst: async () => ["posso sair às 15h no dia do checkout?"],
      openDecision: async () => ({ opened: true, reason: "Late checkout" }),
    };
    const r = await requestGuestAiReply(REQ, deps as never);
    expect(r?.formalChange?.origins).toEqual(["fallback_sem_modelo", "decisao_1_clique"]);
    expect(r?.formalChange?.origins).not.toContain("modelo");
    expect(r?.formalChange?.turnId).toBeNull();
  });
  it("O28 o rastro não muda texto, motivo nem urgência", async () => {
    const r = await slot({ text: "Recebi.", formalChangeRequests: ["dates"], handoffUrgency: "high", internalQuestion: "Datas" });
    expect(r).toMatchObject({ reply: "Recebi.", handoff: true, handoffReason: "Datas", handoffUrgency: "high" });
  });
});

/* ───────────── construtor puro ───────────── */

const base = (over: Partial<FormalChangeEventInput> = {}): FormalChangeEventInput => ({
  channel: "airbnb",
  tenantId: T,
  propertyId: P,
  conversationId: C,
  messageId: M,
  turnId: TURN,
  handoff: true,
  kinds: ["dates"],
  origins: ["modelo", "slot_4b"],
  urgency: "normal",
  outcome: "encaminhamento_registrado",
  failure: null,
  push: "enviado",
  ...over,
});

describe("A3 · construtor do evento", () => {
  it("O05 tipos fora da lista, vazios ou não-lista ⇒ sem evento; repetição some", () => {
    expect(buildFormalChangeEvent(base({ kinds: ["foo"] }))).toBeNull();
    expect(buildFormalChangeEvent(base({ kinds: [] }))).toBeNull();
    expect(buildFormalChangeEvent(base({ kinds: "dates" }))).toBeNull();
    expect(finalFormalKinds(["dates", "foo", "dates"])).toEqual(["dates"]);
  });
  it("O05b origens vazias ou todas fora da lista ⇒ evento continua (o encaminhamento aconteceu) com origins []", () => {
    // Contrato: a elegibilidade é tipo formal final + encaminhamento. Origem ausente é defeito do chamador, não motivo
    // para apagar o rastro de um encaminhamento real; o evento sai com origins [] (detectável em consulta), sem inventar origem.
    for (const origins of [[], ["foo", "aprovado"], "modelo", null]) {
      const ev = buildFormalChangeEvent(base({ origins }))!;
      expect(ev).not.toBeNull();
      expect(ev.metadata.origins).toEqual([]);
    }
    expect(buildFormalChangeEvent(base({ origins: ["foo", "slot_4b"] }))!.metadata.origins).toEqual(["slot_4b"]);
  });
  it("O06 sem encaminhamento ⇒ sem evento", () => {
    expect(buildFormalChangeEvent(base({ handoff: false }))).toBeNull();
  });
  it("forma do evento: tipo, categoria, ator, ids do canal, correlação = turno", () => {
    const ev = buildFormalChangeEvent(base())!;
    expect(ev).toMatchObject({
      event_type: FORMAL_CHANGE_EVENT_TYPE,
      event_category: "AI_DECISION",
      actor_type: "AI_AGENT",
      entity_type: "property_chat_message",
      entity_id: M,
      correlation_id: TURN,
      tenant_id: T,
      property_id: P,
      conversation_id: C,
      source: "guest_ai",
      channel: "airbnb",
      severity: "notice",
      reason: null,
      description: null,
    });
    expect(ev.metadata).toEqual({
      kinds: ["dates"],
      origins: ["modelo", "slot_4b"],
      urgency: "normal",
      channel_outcome: "encaminhamento_registrado",
      push: "enviado",
      contract_version: 1,
    });
  });
  it("O26 retry da mesma mensagem mantém entity_id e correlation_id; turno inválido ⇒ nulo", () => {
    expect(buildFormalChangeEvent(base())!.entity_id).toBe(buildFormalChangeEvent(base())!.entity_id);
    expect(buildFormalChangeEvent(base())!.correlation_id).toBe(TURN);
    expect(buildFormalChangeEvent(base({ turnId: "x" }))!.correlation_id).toBeNull();
  });
  it("A2: result success para desfechos da regra; failure só em falha técnica", () => {
    for (const o of CHANNEL_OUTCOMES) {
      const ev = buildFormalChangeEvent(base({ outcome: o, failure: o === "falha_encaminhamento" ? "gravacao_falhou" : null }))!;
      expect(ev.result).toBe(o === "falha_encaminhamento" ? "failure" : "success");
    }
  });
  it("O27 privacidade: objeto novo só com chaves permitidas; texto do hóspede nunca entra", () => {
    const dirty = base({
      origins: ["modelo", "hacker", GUEST_TEXT],
      urgency: GUEST_TEXT,
      ...({ handoffReason: GUEST_TEXT, guestName: "Fulano", email: "fulano@example.com", metadata: { texto: GUEST_TEXT } } as object),
    });
    const ev = buildFormalChangeEvent(dirty)!;
    expect(Object.keys(ev.metadata).sort()).toEqual(["channel_outcome", "contract_version", "kinds", "origins", "push", "urgency"]);
    expect(ev.metadata.origins).toEqual(["modelo"]);
    expect(ev.metadata.urgency).toBe("normal");
    const json = JSON.stringify(ev);
    expect(json).not.toContain("example.com");
    expect(json).not.toContain("Quero mudar");
    expect(json).not.toContain("Fulano");
  });
  it("ids que não são uuid ⇒ sem evento (nunca grava associação torta)", () => {
    expect(buildFormalChangeEvent(base({ tenantId: "x" }))).toBeNull();
    expect(buildFormalChangeEvent(base({ messageId: "" }))).toBeNull();
  });
  it("O29 nenhuma enumeração do evento é aprovação ou recusa", () => {
    const all = [...CHANNEL_OUTCOMES, ...PUSH_OUTCOMES, ...FORMAL_ORIGINS].join(" ");
    expect(all).not.toMatch(/aprov|recus|negad|aceit/i);
  });
});

/* ───────────── desfecho e push ───────────── */

describe("A3 · desfecho real do canal e do push", () => {
  it("O11–O16 desfechos", () => {
    expect(channelOutcome({ barred: false, persistence: "gravado", sameOpenHandoff: false })).toEqual({ outcome: "encaminhamento_registrado", failure: null });
    expect(channelOutcome({ barred: false, persistence: "gravado", sameOpenHandoff: true, sameProblem: true }).outcome).toBe("mesmo_problema_fundido");
    expect(channelOutcome({ barred: false, persistence: "gravado", sameOpenHandoff: true, sameProblem: false }).outcome).toBe("problema_novo");
    expect(channelOutcome({ barred: false, persistence: "assumido_sem_gravar" }).outcome).toBe("atendente_ja_assumiu");
    expect(channelOutcome({ barred: true }).outcome).toBe("barrado_humano");
    for (const f of ["gravacao_falhou", "nao_confirmado", "disputa_esgotada"] as const) {
      expect(channelOutcome({ barred: false, persistence: f })).toEqual({ outcome: "falha_encaminhamento", failure: f });
    }
    expect(channelOutcome({ barred: false, persistence: null })).toEqual({ outcome: "falha_encaminhamento", failure: "nao_confirmado" });
  });
  it("O12/O15/O17–O19 push", () => {
    expect(pushOutcome({ barred: true, planPush: true, sameProblem: false, attempt: { kind: "not_attempted" } })).toBe("nao_aplicavel");
    expect(pushOutcome({ barred: false, planPush: false, sameProblem: true, attempt: { kind: "not_attempted" } })).toBe("suprimido_mesmo_problema");
    expect(pushOutcome({ barred: false, planPush: true, sameProblem: false, attempt: { kind: "sent", sent: 2, failed: 1 } })).toBe("enviado");
    expect(pushOutcome({ barred: false, planPush: true, sameProblem: false, attempt: { kind: "sent", sent: 0, failed: 0 } })).toBe("sem_destinatario");
    expect(pushOutcome({ barred: false, planPush: true, sameProblem: false, attempt: { kind: "sent", sent: 0, failed: 3 } })).toBe("falhou");
    expect(pushOutcome({ barred: false, planPush: true, sameProblem: false, attempt: { kind: "threw" } })).toBe("falhou");
  });
});

describe("A3 · applyHandoffAlert devolve a persistência (aditivo)", () => {
  const client = (prev: unknown, upd: { data: unknown; error: unknown }) => ({
    from: () => {
      const q: Record<string, unknown> = {};
      const chain = () => q;
      Object.assign(q, {
        select: (cols: string) => (cols === "id" ? Promise.resolve(upd) : q),
        eq: chain,
        is: chain,
        neq: chain,
        update: chain,
        maybeSingle: async () => ({ data: prev, error: null }),
      });
      return q;
    },
  });
  it("gravado, assumido, falha", async () => {
    const free = { status: "open", handoff_at: null, handoff_urgency: null, handoff_reason: null };
    expect((await applyHandoffAlert(client(free, { data: [{ id: C }], error: null }), { conversationId: C, reason: "Pedido de alteração formal: datas", urgency: "normal", log: () => {} })).persistence).toBe("gravado");
    const assigned = { ...free, status: "assigned" };
    const a = await applyHandoffAlert(client(assigned, { data: [], error: null }), { conversationId: C, reason: "x y z", urgency: "normal", excludeAssigned: true, log: () => {} });
    expect(a.persistence).toBe("assumido_sem_gravar");
    const f = await applyHandoffAlert(client(free, { data: null, error: { message: "boom" } }), { conversationId: C, reason: "x y z", urgency: "normal", log: () => {} });
    expect(f).toMatchObject({ persistence: "gravacao_falhou", push: true });
  });
});

/* ───────────── gravador ───────────── */

type Row = Record<string, unknown>;
function fakeDb(opts: {
  msgConv?: string;
  convProp?: string;
  propOwner?: string;
  existing?: Row[];
  insertError?: unknown;
  readError?: boolean;
} = {}) {
  const inserts: Row[] = [];
  const writes: string[] = [];
  const existing = [...(opts.existing ?? [])];
  const table = (name: string) => {
    const filters: Record<string, unknown> = {};
    const q: Record<string, unknown> = {};
    Object.assign(q, {
      select: () => q,
      eq: (k: string, v: unknown) => ((filters[k] = v), q),
      limit: async () =>
        name === "ai_system_events"
          ? { data: existing.filter((r) => r.entity_id === filters.entity_id && r.event_type === filters.event_type), error: null }
          : { data: [], error: null },
      maybeSingle: async () => {
        if (opts.readError) return { data: null, error: { message: "x" } };
        if (name === "property_chat_messages") return { data: { id: filters.id, conversation_id: opts.msgConv ?? C }, error: null };
        if (name === "property_chat_conversations") return { data: { id: filters.id, property_id: opts.convProp ?? P }, error: null };
        if (name === "properties") return { data: { id: filters.id, owner_id: opts.propOwner ?? T }, error: null };
        return { data: null, error: null };
      },
      insert: async (row: Row) => {
        writes.push(`insert:${name}`);
        if (opts.insertError) return { data: null, error: opts.insertError };
        inserts.push(row);
        existing.push(row);
        return { data: null, error: null };
      },
      update: () => (writes.push(`update:${name}`), q),
      delete: () => (writes.push(`delete:${name}`), q),
      upsert: () => (writes.push(`upsert:${name}`), q),
    });
    return q;
  };
  return { db: { from: table }, inserts, writes, existing };
}

describe("A3 · gravador (só INSERT, lê o erro, melhor esforço)", () => {
  const ev = () => buildFormalChangeEvent(base())!;
  it("grava uma vez", async () => {
    const f = fakeDb();
    expect(await recordFormalChangeHandoff(f.db, ev())).toBe("gravado");
    expect(f.inserts).toHaveLength(1);
    expect(f.writes).toEqual(["insert:ai_system_events"]);
  });
  it("O20 erro devolvido sem exceção ⇒ falhou + log", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const f = fakeDb({ insertError: { code: "42501", message: "rls" } });
    expect(await recordFormalChangeHandoff(f.db, ev())).toBe("falhou");
    expect(warn.mock.calls.some((c) => String(c[0]).startsWith("[a3-audit] falhou insert"))).toBe(true);
    warn.mockRestore();
  });
  it("O21 reprocesso com o mesmo desfecho ⇒ ja_existia, sem insert", async () => {
    const f = fakeDb({ existing: [{ entity_id: M, event_type: FORMAL_CHANGE_EVENT_TYPE, metadata: { channel_outcome: "encaminhamento_registrado" } }] });
    expect(await recordFormalChangeHandoff(f.db, ev())).toBe("ja_existia");
    expect(f.inserts).toHaveLength(0);
  });
  it("O22 primeiro desfecho (falha) prevalece; reprocesso bem-sucedido só vai ao log", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const f = fakeDb({ existing: [{ entity_id: M, event_type: FORMAL_CHANGE_EVENT_TYPE, metadata: { channel_outcome: "falha_encaminhamento" } }] });
    expect(await recordFormalChangeHandoff(f.db, ev())).toBe("ja_existia");
    expect(f.inserts).toHaveLength(0);
    expect(warn.mock.calls.some((c) => /divergencia .*primeiro=falha_encaminhamento agora=encaminhamento_registrado/.test(String(c[0])))).toBe(true);
    warn.mockRestore();
  });
  // O23: idempotência de MELHOR ESFORÇO (ler antes de inserir), sem unicidade transacional no banco (sem índice
  // único nem migration nesta entrega). Em concorrência arbitrária pode haver duplicata; o que se garante é que ela é
  // detectável numa leitura posterior e que nenhum evento existente é atualizado ou apagado. O limite de 2 linhas abaixo
  // vale só para ESTE cenário controlado (duas execuções), não é garantia geral.
  it("O23 corrida (melhor esforço): duplicata possível e detectável depois; nada é perdido, alterado ou apagado", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const f = fakeDb();
    const [a, b] = await Promise.all([recordFormalChangeHandoff(f.db, ev()), recordFormalChangeHandoff(f.db, ev())]);
    expect([a, b].every((s) => s === "gravado" || s === "ja_existia")).toBe(true);
    expect(f.inserts.length).toBeGreaterThanOrEqual(1);
    expect(f.inserts.length).toBeLessThanOrEqual(2);
    expect(new Set(f.inserts.map((r) => `${r.entity_id}|${r.event_type}`)).size).toBe(1);
    // o gravador só insere: nenhuma escrita além de INSERT
    expect(f.writes.every((w) => w === "insert:ai_system_events")).toBe(true);
    // uma terceira execução enxerga a duplicata e sinaliza
    if (f.inserts.length === 2) {
      await recordFormalChangeHandoff(f.db, ev());
      expect(warn.mock.calls.some((c) => String(c[0]).includes("duplicidade"))).toBe(true);
    }
    warn.mockRestore();
  });
  it("O23b duplicata já existente (2 linhas) ⇒ ja_existia, nenhum insert, log duplicidade (determinístico)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const row = { entity_id: M, event_type: FORMAL_CHANGE_EVENT_TYPE, metadata: { channel_outcome: "encaminhamento_registrado" } };
    const f = fakeDb({ existing: [row, { ...row }] });
    expect(await recordFormalChangeHandoff(f.db, ev())).toBe("ja_existia");
    expect(f.inserts).toHaveLength(0);
    expect(f.writes).toHaveLength(0);
    expect(warn.mock.calls.some((c) => String(c[0]).includes("duplicidade"))).toBe(true);
    warn.mockRestore();
  });
  it("O24 mensagem de outra conversa, conversa de outro imóvel, dono diferente ⇒ rejeitado, nada gravado", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    for (const o of [{ msgConv: OTHER }, { convProp: OTHER }, { propOwner: OTHER }]) {
      const f = fakeDb(o);
      expect(await recordFormalChangeHandoff(f.db, ev())).toBe("rejeitado_integridade");
      expect(f.inserts).toHaveLength(0);
    }
    warn.mockRestore();
  });
  it("O25 leitura de integridade falha ⇒ falhou, nunca grava sem conferir", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const f = fakeDb({ readError: true });
    expect(await recordFormalChangeHandoff(f.db, ev())).toBe("falhou");
    expect(f.inserts).toHaveLength(0);
    warn.mockRestore();
  });
  it("cliente que lança ⇒ falhou, nunca propaga", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await recordFormalChangeHandoff({ from: () => { throw new Error("x"); } }, ev())).toBe("falhou");
    warn.mockRestore();
  });
});

describe("A3 · ponto único dos canais", () => {
  const reply = { handoff: true, handoffUrgency: "high", formalChange: { kinds: ["dates"], origins: ["modelo", "slot_4b"], turnId: TURN } };
  it("O15 barrado por humano: grava barrado_humano, push não aplicável, result success", async () => {
    const f = fakeDb();
    expect(
      await auditFormalChangeTurn(f.db, { channel: "airbnb", tenantId: T, propertyId: P, conversationId: C, messageId: M, reply, barred: true, plan: null, push: { kind: "not_attempted" } }),
    ).toBe("gravado");
    expect(f.inserts[0]).toMatchObject({ result: "success", metadata: { channel_outcome: "barrado_humano", push: "nao_aplicavel", urgency: "high" } });
  });
  it("mesmo problema: fundido + push suprimido; guia usa channel guide_chat", async () => {
    const f = fakeDb();
    await auditFormalChangeTurn(f.db, {
      channel: "guide_chat",
      tenantId: T,
      propertyId: P,
      conversationId: C,
      messageId: M,
      reply,
      barred: false,
      plan: { push: false, sameOpenHandoff: true, sameProblem: true, persistence: "gravado" },
      push: { kind: "not_attempted" },
    });
    expect(f.inserts[0]).toMatchObject({ channel: "guide_chat", metadata: { channel_outcome: "mesmo_problema_fundido", push: "suprimido_mesmo_problema" } });
  });
  it("sem rastro do slot ⇒ nada; O28 gravador que falha não lança", async () => {
    const f = fakeDb();
    expect(await auditFormalChangeTurn(f.db, { channel: "airbnb", tenantId: T, propertyId: P, conversationId: C, messageId: M, reply: { handoff: true }, barred: false, plan: null, push: { kind: "not_attempted" } })).toBeNull();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(
      auditFormalChangeTurn({ from: () => { throw new Error("x"); } }, { channel: "airbnb", tenantId: T, propertyId: P, conversationId: C, messageId: M, reply, barred: false, plan: { push: true, sameOpenHandoff: false, sameProblem: false, persistence: "gravado" }, push: { kind: "sent", sent: 1, failed: 0 } }),
    ).resolves.toBe("falhou");
    warn.mockRestore();
  });
});

/* ───────────── varreduras de código ───────────── */

describe("A3 · imutabilidade operacional e fiação dos canais", () => {
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  it("O31 o módulo de auditoria só insere (sem update, delete, upsert, rpc, SQL)", () => {
    for (const f of ["src/lib/audit/formal-change-handoff.server.ts", "src/lib/audit/formal-change-handoff.ts"]) {
      const src = strip(readFileSync(f, "utf8"));
      expect(src).not.toMatch(/\.(update|delete|upsert|rpc)\(/);
      expect(src).not.toMatch(/\b(UPDATE|DELETE FROM|TRUNCATE)\b/);
    }
    const srv = strip(readFileSync("src/lib/audit/formal-change-handoff.server.ts", "utf8"));
    expect(srv.match(/\.insert\(/g)).toHaveLength(1);
    expect(srv).toMatch(/from\("ai_system_events"\)\.insert\(ev\)/);
  });
  it("O32 Airbnb grava antes do retorno da barreira humana e depois do push; guia depois do push; pós-pausa usa o mesmo turno", () => {
    const air = readFileSync("src/lib/channex-messages.server.ts", "utf8");
    const bar = air.indexOf("resposta da IA descartada: humano na conversa");
    const ret = air.indexOf("return;", bar);
    const aud = air.indexOf("recordFormalChange(admin, origin, ai, { barred: true", bar);
    expect(bar).toBeGreaterThan(0);
    expect(aud).toBeGreaterThan(bar);
    expect(aud).toBeLessThan(ret);
    const push = air.indexOf("await alertAirbnbHandoff(admin, p, reason, urgency)", bar); // fila e push
    expect(push).toBeGreaterThan(bar);
    expect(air.indexOf("recordFormalChange(admin, origin, ai, { barred: false, plan, push: pushAttempt })", push)).toBeGreaterThan(push);
    const guide = readFileSync("src/lib/guide-turn.server.ts", "utf8");
    const gp = guide.indexOf("await alertTeam(supabaseAdmin, {"); // fila e push
    expect(gp).toBeGreaterThan(0);
    expect(guide.indexOf("recordFormalChange(supabaseAdmin, originOf(turn), ai, {\n    barred: false", gp)).toBeGreaterThan(gp);
    expect(readFileSync("src/lib/post-pause-sweep.server.ts", "utf8")).toMatch(/dispatchAirbnbAiTurn\(d, t\)/);
  });
  it("o módulo guest-ai continua sem escrever em ai_system_events", () => {
    const slotSrc = readFileSync("src/lib/guest-ai/slot.server.ts", "utf8");
    expect(slotSrc).not.toMatch(/ai_system_events/);
  });
});
