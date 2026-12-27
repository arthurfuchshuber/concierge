/**
 * M7.5.23 etapa 2b: no chat do guia, a equipe entra ENQUANTO a IA gera e o rascunho não sai. Rota e barreira reais;
 * a geração, o aviso à equipe e o banco são falsos.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({
  conv: {} as Record<string, unknown>,
  messages: [] as Array<Record<string, unknown>>,
  ai: null as Record<string, unknown> | null,
  during: () => {},
  onAlert: () => {},
  reads: 0,
  failReads: [] as number[],
  alerts: [] as string[],
  pushes: 0,
  barred: [] as boolean[],
  problems: [] as unknown[],
  silent: [] as unknown[],
}));

// Hóspede com reserva ativa conferida: a porta tem teste próprio (guia-somente-reserva-ativa.test.ts).
vi.mock("@/lib/guide-identification.server", () => ({
  canUseGuide: async () => true,
  hasGuideIdentification: async () => true,
  guideIdentificationCookie: (id: string) => `sg-identified-${id}`,
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (opts: unknown) => ({ options: opts }),
}));
vi.mock("@tanstack/react-start/server", () => ({ getCookie: () => undefined }));
vi.mock("@/lib/guest-pass.server", () => ({
  verifyGuestPassInfo: () => ({ verified: true, name: "Hóspede" }),
}));
vi.mock("@/lib/guest-access.server", () => ({}));
vi.mock("@/lib/plan-guard.server", () => ({
  resolveOwnerPlanAdmin: async () => ({ features: { guestChat: true } }),
}));
vi.mock("@/lib/guest-ai/slot.server", () => ({
  NO_AI_HANDOFF_REASON: "sem IA",
  requestGuestAiReply: async () => (h.during(), h.ai),
}));
vi.mock("@/lib/guest-silent-facts.server", () => ({
  readGuestFactsInSilence: async (_: unknown, r: unknown) => void h.silent.push(r),
}));
vi.mock("@/lib/handoff-alert", () => ({
  applyHandoffAlert: async (_: unknown, i: { reason: string }) => (
    h.alerts.push(i.reason),
    h.onAlert(),
    { push: true, urgency: "normal", persistence: "gravado" }
  ),
}));
vi.mock("@/lib/handoff.server", () => ({
  pushGuestMessage: async () => [],
  getPropertyNotifiableUsers: async () => ["u"],
  sendHandoffPush: async () => (h.pushes++, { sent: 1, failed: 0 }),
}));
vi.mock("@/lib/audit/formal-change-handoff.server", () => ({
  auditFormalChangeTurn: async (_: unknown, i: { barred: boolean }) => void h.barred.push(i.barred),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      const q: Row = {};
      let after = "";
      let inserted: Row | null = null;
      for (const k of ["select", "eq", "neq", "in", "order", "limit"]) q[k] = () => q;
      q.gte = (_: string, v: string) => ((after = v), q);
      q.update = (patch: Row) => {
        for (const [k, v] of Object.entries(patch)) if (v !== undefined) h.conv[k] = v;
        return q;
      };
      q.insert = (r: Row) => {
        // o motivo de a resposta não ter saído (M8) tem prova própria, na matriz de paridade
        if (r.event_type === "guest_ai.reply_not_sent") return q;
        if (table === "ai_system_events") return (h.problems.push(r.metadata), q);
        inserted = { id: `m${h.messages.length}`, created_at: stamp(h.messages.length), ...r };
        h.messages.push(inserted);
        return q;
      };
      q.single = async () => ({ data: inserted, error: null });
      q.maybeSingle = async () => {
        if (table === "properties")
          return { data: { id: "p1", owner_id: "o1", name: "Casa", published: true }, error: null };
        if (table === "property_chat_conversations") return { data: { ...h.conv }, error: null };
        return { data: null, error: null };
      };
      q.then = (ok: (v: unknown) => unknown) => {
        // Só a barreira lista mensagens (`gte created_at`).
        const failed = !!after && h.failReads.includes(++h.reads);
        const data = h.messages.filter((m) => m.id !== "m0" && String(m.created_at) >= after);
        return Promise.resolve(
          failed ? { data: null, error: { code: "x" } } : { data, error: null },
        ).then(ok);
      };
      return q;
    },
  },
}));

import { Route } from "@/routes/api/public/guide-chat";
import { __resetPublicRateForTests } from "@/lib/public-rate-limit.server";

const stamp = (n: number) => new Date(Date.parse("2026-12-20T12:00:00Z") + n * 1000).toISOString();
const add = (sender_type: string, content: string, extra: Row = {}) =>
  void h.messages.push({
    id: `x${h.messages.length}`,
    role: sender_type === "guest" ? "user" : "assistant",
    sender_type,
    content,
    is_internal_note: false,
    created_at: stamp(h.messages.length),
    ...extra,
  });
const teamWrites = () => add("human", "Já estou vendo isso.");
const aiTexts = () => h.messages.filter((m) => m.sender_type === "ai").map((m) => m.content);

let session = 0;
async function ask() {
  const handlers = (
    Route as unknown as {
      options: { server: { handlers: Record<string, (a: unknown) => Promise<Response>> } };
    }
  ).options.server.handlers;
  const res = await handlers.POST({
    request: new Request("https://x/api/public/guide-chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        slug: "casa",
        sessionId: `sessao-de-teste-${++session}`,
        message: "Qual é a senha do wifi?",
      }),
    }),
  });
  const out = (await res.json()) as {
    reply: string;
    humanMode?: boolean;
    handoff: boolean;
    guestMessageAt?: string;
  };
  expect(typeof out.guestMessageAt).toBe("string");
  return out;
}

beforeEach(() => {
  __resetPublicRateForTests();
  Object.assign(h, {
    conv: { id: "c1", status: "ai", ai_paused: false, paused_until: null, assigned_to: null },
    messages: [],
    ai: { reply: "A senha está no guia.", handoff: false },
    during: () => {},
    onAlert: () => {},
    reads: 0,
    failReads: [],
    alerts: [],
    pushes: 0,
    barred: [],
    problems: [],
    silent: [],
  });
});

describe("chat do guia: conferência antes de responder", () => {
  it("B5: ninguém entrou ⇒ responde como hoje, com e sem encaminhamento", async () => {
    expect(await ask()).toMatchObject({ reply: "A senha está no guia.", handoff: false });
    expect(aiTexts()).toEqual(["A senha está no guia."]);
    expect(h.alerts).toEqual([]);
    h.messages = [];
    const formalChange = { kinds: ["x"], origins: ["y"] };
    h.ai = {
      reply: "Vou verificar.",
      handoff: true,
      handoffReason: "Falta a senha.",
      formalChange,
    };
    expect(await ask()).toMatchObject({ reply: "Vou verificar.", handoff: true });
    expect([h.alerts, h.pushes, h.barred]).toEqual([["Falta a senha."], 1, [false]]);
  });

  it("M7.5.38: com a conversa pausada pela equipe, a IA não responde e só lê em silêncio; com a IA no comando, não lê", async () => {
    await ask();
    expect(h.silent).toEqual([]);
    h.messages = [];
    Object.assign(h.conv, { ai_paused: true, paused_until: "2099-01-01T00:00:00Z" });
    expect(await ask()).toMatchObject({ reply: "", humanMode: true });
    expect([aiTexts(), h.alerts, h.pushes]).toEqual([[], [], 0]);
    expect(h.silent).toEqual([
      { surface: "guide_chat", conversationId: "c1", messageId: "m0", expectedOwnerId: "o1" },
    ]);
  });

  it("B1: a equipe escreve durante a geração ⇒ nada gravado, nenhum aviso; fica o rastro do pedido formal", async () => {
    const formalChange = { kinds: ["x"], origins: ["y"] };
    h.ai = { reply: "Vou verificar.", handoff: true, handoffReason: "x", formalChange };
    h.during = teamWrites;
    expect(await ask()).toMatchObject({ reply: "", humanMode: true });
    expect([aiTexts(), h.alerts, h.pushes, h.barred]).toEqual([[], [], 0, [true]]);
  });

  it("B2: alguém assume ou pausa durante a geração ⇒ nada gravado", async () => {
    h.during = () => Object.assign(h.conv, { status: "assigned", assigned_to: "ana" });
    expect(await ask()).toMatchObject({ reply: "", humanMode: true });
    h.conv = { id: "c1", status: "ai", ai_paused: false, assigned_to: null };
    h.during = () =>
      Object.assign(h.conv, {
        ai_paused: true,
        paused_until: new Date(Date.now() + 600_000).toISOString(),
      });
    expect(await ask()).toMatchObject({ reply: "", humanMode: true });
    expect([aiTexts(), h.alerts]).toEqual([[], []]);
  });

  it("conversa que já estava assumida, com a pausa vencida ⇒ a IA continua respondendo (regra de hoje)", async () => {
    Object.assign(h.conv, { status: "assigned", assigned_to: "ana" });
    expect((await ask()).reply).toBe("A senha está no guia.");
    h.messages = [];
    h.during = () => Object.assign(h.conv, { assigned_to: "bia" });
    expect(await ask()).toMatchObject({ reply: "", humanMode: true });
  });

  it("nota interna da equipe não conta como fala ao hóspede", async () => {
    h.during = () => add("human", "nota", { is_internal_note: true });
    expect((await ask()).reply).toBe("A senha está no guia.");
  });

  it("B3: o hóspede manda outra mensagem ⇒ a resposta antiga sai sem gravar, avisar nem ligar o modo humano", async () => {
    h.ai = { reply: "Vou verificar.", handoff: true, handoffReason: "x" };
    h.during = () => add("guest", "Deixa, achei.");
    const r = await ask();
    expect(r.reply).toBe("");
    expect(r.humanMode).toBeUndefined();
    expect([aiTexts(), h.alerts, h.pushes]).toEqual([[], [], 0]);
  });

  it("outro turno já respondeu ⇒ descarte final: sem repetir, avisar a equipe nem registrar encaminhamento", async () => {
    const formalChange = { kinds: ["x"], origins: ["y"] };
    const handoff = { reply: "Vou verificar.", handoff: true, handoffReason: "x", formalChange };
    for (const ai of [{ reply: "Oi.", handoff: false }, handoff, null]) {
      Object.assign(h, { messages: [], ai, during: () => add("ai", "Outra resposta") });
      const r = await ask();
      expect(r).toMatchObject({ reply: "", handoff: false });
      expect(r.humanMode).toBeUndefined();
      expect([aiTexts(), h.alerts, h.pushes, h.barred]).toEqual([["Outra resposta"], [], 0, []]);
    }
  });

  it("outro turno responde entre o aviso e a gravação ⇒ a última conferência não repete nem avisa de novo", async () => {
    h.ai = { reply: "Vou verificar.", handoff: true, handoffReason: "x" };
    h.onAlert = () => add("ai", "Outra resposta");
    expect((await ask()).reply).toBe("");
    expect([aiTexts(), h.alerts, h.pushes]).toEqual([["Outra resposta"], ["x"], 1]);
  });

  it("B4/B7: a leitura falha na primeira ou na última conferência ⇒ equipe avisada uma vez, sem texto", async () => {
    for (const failReads of [[1], [2], [1, 2]]) {
      Object.assign(h, { messages: [], alerts: [], reads: 0, failReads });
      const r = await ask();
      expect(r).toMatchObject({ reply: "", handoff: true });
      expect(r.humanMode).toBeUndefined();
      expect(aiTexts()).toEqual([]);
      expect(h.alerts).toEqual([
        "Não foi possível confirmar quem está atendendo — responder ao hóspede.",
      ]);
    }
  });

  it("a equipe escreve entre o aviso e a gravação ⇒ a última conferência descarta o texto", async () => {
    h.ai = { reply: "Vou verificar.", handoff: true, handoffReason: "x" };
    h.onAlert = teamWrites;
    expect(await ask()).toMatchObject({ reply: "", humanMode: true });
    expect([aiTexts(), h.alerts]).toEqual([[], ["x"]]);
  });

  it("M7.1-CREDS-04: a credencial que faltava é registrada uma vez; com a equipe na conversa, nada", async () => {
    h.ai = {
      reply: "",
      handoff: true,
      handoffReason: "x",
      credentialPending: { requested: ["access"], present: [], turnId: null, partial: false },
    };
    await ask();
    expect(h.problems).toMatchObject([{ origin_message_id: "m0", requested: ["access"] }]);
    Object.assign(h, { messages: [], problems: [], reads: 0, during: teamWrites });
    await ask();
    expect(h.problems).toEqual([]);
  });

  it("M7.5.24 (etapa 4): o problema transferido é registrado uma vez; com a corrida, nada é registrado", async () => {
    const ai = {
      reply: "Vou verificar.",
      handoff: true,
      handoffReason: "x",
      problemTransfer: { turnId: null, relatedCaseId: null },
    };
    h.ai = ai;
    await ask();
    expect(h.problems).toEqual([
      { origin_message_id: "m0", related_case_id: null, contract_version: 1 },
    ]);
    const race = async (over: Row) => {
      Object.assign(h, {
        messages: [],
        problems: [],
        reads: 0,
        failReads: [],
        during: () => {},
        ai,
      });
      Object.assign(h, over);
      await ask();
      return h.problems;
    };
    expect(await race({ during: teamWrites })).toEqual([]);
    expect(await race({ during: () => add("guest", "Deixa, achei.") })).toEqual([]);
    expect(await race({ during: () => add("ai", "Outra resposta") })).toEqual([]);
    expect(await race({ failReads: [1] })).toEqual([]);
  });
});

describe("M7.5.88: o hóspede fecha o guia enquanto a IA escreve", () => {
  it("o turno fica sob o waitUntil do Worker e a resposta é gravada, sem segurar o início do streaming", async () => {
    const { createLifecycle, withRequestLifecycle } = await import("@/lib/background.server");
    let write!: () => void;
    const writing = new Promise<void>((ok) => (write = ok));
    h.ai = writing.then(() => ({ reply: "A senha está no guia.", handoff: false })) as never;
    const kept: Promise<unknown>[] = [];
    const { POST } = (
      Route as unknown as {
        options: { server: { handlers: Record<string, (a: unknown) => Promise<Response>> } };
      }
    ).options.server.handlers;
    const request = new Request("https://x/api/public/guide-chat", {
      method: "POST",
      body: JSON.stringify({
        slug: "casa",
        sessionId: "sessao-que-fecha",
        message: "Qual é a senha?",
        stream: true,
      }),
    });
    const res = await withRequestLifecycle(
      createLifecycle((p) => void kept.push(p)),
      () => POST({ request }),
    );
    expect([kept.length, aiTexts()]).toEqual([1, []]);
    await res.body!.cancel();
    write();
    await kept[0];
    expect(aiTexts()).toEqual(["A senha está no guia."]);
  });
});
