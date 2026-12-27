/**
 * M7.5.24 · etapa 1 — a equipe escreve ENQUANTO a IA gera: o rascunho antigo não sai. Caminho real de envio do canal
 * (`runAirbnbAiTurn`) com a barreira REAL; só a geração, o aviso e o banco são falsos.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  sent: [] as string[],
  messages: [] as Array<Record<string, unknown>>,
  alerts: 0,
  problems: [] as unknown[],
  pendings: [] as unknown[],
  persistence: "gravado",
  taken: {} as Record<string, unknown>,
  during: () => {},
  onAlert: () => {},
}));
vi.mock("@/lib/guest-ai/slot.server", () => ({
  NO_AI_HANDOFF_REASON: "x",
  requestGuestAiReply: async () => {
    h.during();
    return {
      reply: "Nossa equipe volta a falar com você sobre esse ponto.",
      handoff: true,
      handoffReason: "Hóspede cobra retorno.",
      problemTransfer: { turnId: null, relatedCaseId: null },
      credentialPending: { requested: ["access"], present: [], turnId: null, partial: false },
    };
  },
}));
vi.mock("@/lib/handoff-alert", () => ({
  applyHandoffAlert: async () => (
    h.alerts++,
    h.onAlert(),
    { push: false, urgency: "normal", persistence: h.persistence }
  ),
}));

const U = "11111111-1111-4111-8111-111111111111";
const admin = {
  from: (table: string) => {
    const q: Record<string, unknown> = {};
    for (const k of ["select", "eq", "is", "in", "order", "limit", "update", "gte", "neq"])
      q[k] = () => q;
    q["maybeSingle"] = async () => ({
      data:
        table === "property_chat_conversations"
          ? { id: U, status: "ai", ai_paused: false, paused_until: null, assigned_to: null, ...h.taken }
          : null,
      error: null,
    });
    q["single"] = async () => ({ data: { id: "sent" }, error: null });
    q["insert"] = (r: {
      content?: string;
      entity_type?: string;
      event_type?: string;
      metadata?: unknown;
    }) => (
      r?.event_type === "guest_ai.credential_pending" && h.pendings.push(r.metadata),
      r?.entity_type === "guest_ai_problem" && h.problems.push(r.metadata),
      typeof r?.content === "string" && h.sent.push(r.content),
      q
    );
    q["then"] = (ok: (v: unknown) => unknown) =>
      Promise.resolve({
        data: table === "property_chat_messages" ? h.messages : [],
        error: null,
      }).then(ok);
    return q;
  },
  rpc: async () => ({ data: null, error: null }),
};
const run = async () =>
  (await import("@/lib/channex-messages.server")).runAirbnbAiTurn(admin, {
    convId: U,
    threadId: "t",
    guestName: "H",
    guestContent: "E o meu caso?",
    propertyId: U,
    ownerId: U,
    propertyName: "I",
    guestMessageId: U,
    guestCreatedAt: "2026-12-24T12:00:00Z",
  });
const teamWrites = () =>
  void h.messages.push({
    id: "h1",
    role: "assistant",
    sender_type: "human",
    is_internal_note: false,
    created_at: "2026-12-24T12:00:09Z",
  });

describe("equipe escreve durante a geração", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 200 }));
    Object.assign(h, {
      sent: [],
      messages: [],
      alerts: 0,
      problems: [],
      pendings: [],
      persistence: "gravado",
      taken: {},
      during: () => {},
      onAlert: () => {},
    });
  });
  it("ninguém escreveu ⇒ o texto sai (controle)", async () => {
    await run();
    expect(h.sent).toHaveLength(1);
  });
  it("a equipe escreveu enquanto a IA gerava ⇒ nada sai e a equipe não é avisada de novo", async () => {
    h.during = teamWrites;
    await run();
    expect(h.sent).toEqual([]);
    expect(h.alerts).toBe(0);
  });
  it("a equipe escreveu entre o aviso e o envio ⇒ a última conferência descarta o texto", async () => {
    h.onAlert = teamWrites;
    await run();
    expect(h.alerts).toBe(1);
    expect(h.sent).toEqual([]);
  });
  it("M7.5.87: a equipe assume, sem escrever, depois que o cartão saiu ⇒ a resposta pronta não sai", async () => {
    h.during = () => void (h.taken = { status: "assigned", assigned_to: U });
    await run();
    expect(h.sent).toEqual([]);
  });
  it("etapa 4: o problema transferido é registrado uma vez, com a mensagem de origem", async () => {
    await run();
    expect(h.problems).toEqual([
      { origin_message_id: U, related_case_id: null, contract_version: 1 },
    ]);
    // M7.1-CREDS-04: a credencial que faltava, pelo mesmo caminho
    expect(h.pendings).toMatchObject([{ origin_message_id: U, requested: ["access"] }]);
  });
  it("etapa 4: sem transferência comprovada, com a equipe na conversa ou com mensagem mais nova, nada é registrado", async () => {
    h.persistence = "gravacao_falhou";
    await run();
    h.persistence = "gravado";
    h.during = teamWrites;
    await run();
    h.messages = [];
    h.during = () =>
      void h.messages.push({
        id: "m2",
        role: "user",
        sender_type: "guest",
        is_internal_note: false,
        created_at: "2026-12-24T12:00:09Z",
      });
    await run();
    expect(h.problems).toEqual([]);
    expect(h.pendings).toEqual([]);
  });
});
