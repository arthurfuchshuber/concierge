/**
 * M7.5.80 (27/12/2026): a palavra da equipe fecha a ocorrência da IA também quando ela escreve direto no Airbnb, que é por
 * onde a equipe fala. MONTAGEM REAL: a chegada da mensagem e o leitor rodam sem dependência injetada; só o banco e o
 * provedor do modelo são falsos.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assemblyDb, turnRpcs, type Row, type Tables } from "@/lib/guest-ai/__tests__/helpers/montagem-real";

const edge = vi.hoisted(() => ({ client: null as unknown, reader: null as unknown, prompts: [] as string[] }));
vi.mock("@/integrations/supabase/client.server", () => ({
  get supabaseAdmin() {
    return edge.client;
  },
}));
vi.mock("@/lib/guest-ai/llm/providers/lovable-gateway.server", () => ({
  createLovableGatewayProvider: () => ({
    id: "falso",
    complete: async (r: { messages: Array<{ content: unknown }> }) => {
      const prompt = r.messages.map((m) => String(m.content)).join("\n");
      if (prompt.startsWith("Você acompanha a conversa central")) edge.prompts.push(prompt);
      return { kind: "ok", text: JSON.stringify(edge.reader), finishReason: "stop", usage: { inputTokens: 9, outputTokens: 9, totalTokens: 18 }, requestId: "r" };
    },
  }),
}));
vi.mock("@/lib/host-milestone/host-milestone.server", () => ({ processHostMilestone: async () => undefined, settleAgreementsOf: async () => undefined }));
import { pauseOnHostMessage } from "@/lib/channex-messages.server";

const id = (p: string) => `${p}0000000-0000-4000-8000-000000000001`;
const CONV = id("c"), PROP = id("b"), OWNER = id("a"), RES = id("d");
const DONE = "O carro já foi retirado da vaga de vocês.";
const incident = (over: Row = {}): Row => ({
  id: "i1", property_id: PROP, conversation_id: CONV, reservation_id: RES, status: "open", severity: "normal", category: "garagem", summary: "Vaga ocupada",
  opened_at: "2026-12-27T20:00:00.000Z", resolved_at: null, reopened_count: 0, ...over,
});
let t: Tables;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-27T21:00:00.000Z") });
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  edge.prompts.length = 0;
  edge.reader = { action: "resolve", incidentId: "i1", reason: "a equipe disse que resolveu" };
  t = {
    properties: [{ id: PROP, owner_id: OWNER, name: "Studio Um" }],
    property_chat_conversations: [{ id: CONV, property_id: PROP, reservation_id: RES, guest_session_id: "airbnb:t1", status: "needs_human", properties: { owner_id: OWNER } }],
    property_chat_messages: [
      { id: "g1", conversation_id: CONV, role: "user", sender_type: "guest", channel: "airbnb", content: "Estão usando a nossa vaga", is_internal_note: false, created_at: "2026-12-27T19:59:00.000Z" },
    ],
    guest_ai_incidents: [incident()],
  };
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Uma fala do anfitrião escrita direto no Airbnb. */
async function hostSays(text: string, automated = false) {
  edge.client = assemblyDb(t, turnRpcs()).client;
  await pauseOnHostMessage({ messageId: "h1", otaMessageId: null, text, sender: "host", threadId: "t1", bookingId: null, channexPropertyId: null, guestName: null } as never, automated);
  await new Promise((ok) => setTimeout(ok, 30));
  return t["guest_ai_incidents"]![0]!;
}

describe("a equipe escreve direto no Airbnb", () => {
  it("diz que resolveu ⇒ a ocorrência da IA fecha pela equipe, e o leitor viu a fala dela", async () => {
    expect(await hostSays(DONE)).toMatchObject({ status: "resolved", resolved_by: "human" });
    expect(edge.prompts).toHaveLength(1);
    expect(edge.prompts[0]).toContain(`EQUIPE] ${DONE}`);
  });
  it("ainda está cuidando ⇒ continua aberta", async () => {
    edge.reader = { action: "none" };
    expect(await hostSays("Estamos verificando.")).toMatchObject({ status: "open" });
    expect(edge.prompts).toHaveLength(1);
  });
  it("a fala da equipe nunca abre ocorrência", async () => {
    edge.reader = { action: "open", summary: "Outra coisa", severity: "normal", category: "tv", needsPerson: "proven" };
    await hostSays("A TV também está com defeito.");
    expect(t["guest_ai_incidents"]).toHaveLength(1);
  });
  it("sem ocorrência aberta ⇒ nenhuma leitura, nenhum custo", async () => {
    t["guest_ai_incidents"] = [incident({ status: "resolved", resolved_at: "2026-12-27T20:30:00.000Z" })];
    await hostSays(DONE);
    expect(edge.prompts).toEqual([]);
  });
  it("mensagem programada não é a palavra da equipe ⇒ nenhuma leitura", async () => {
    expect(await hostSays(DONE, true)).toMatchObject({ status: "open" });
    expect(edge.prompts).toEqual([]);
  });
});
