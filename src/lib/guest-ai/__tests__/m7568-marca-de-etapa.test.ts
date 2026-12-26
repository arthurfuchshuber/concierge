/** M7.5.68: a marca de etapa sai uma vez, antes do modelo, e nunca atrasa nem derruba o turno. Motor real, modelo falso. */
import { describe, expect, it, vi } from "vitest";
import { generateGuestAiTurn, type ModelStageInput, type TurnGenerateDeps } from "@/lib/guest-ai/turn/generate.server";
import { CONV, ctx, history, turn, v6 } from "./helpers/b23-chain";
import { fakeProvider, okJson } from "./helpers/turn-provider";

async function run(recordStage: (i: ModelStageInput) => Promise<void>, order: string[] = []) {
  const outputs = [
    v6({ reply: "Posso ver.", intents: ["formal_change_request"], formalChangeRequests: [], groundedOn: [] }),
    v6({ reply: "O check-in é a partir das 15h.", intents: ["informational_query"], formalChangeRequests: [], groundedOn: [] }),
  ];
  const provider = fakeProvider((n) => (order.push("modelo"), okJson(outputs[Math.min(n, 2) - 1])));
  const states: string[] = [];
  await generateGuestAiTurn({ surface: "guide_chat", conversationId: CONV, messageId: "m1", expectedOwnerId: "t1" }, {
    db: { from: () => { throw new Error("sem banco real"); } },
    store: {
      claim: async () => ({ kind: "claimed", suggestionId: "s1", attempt: 1, reclaimed: false }),
      state: async () => ({ state: "generating", attempt: 1 }),
      store: async (i: { state: string }) => (states.push(i.state), { kind: "stored" }),
    },
    env: {},
    provider,
    log: () => {},
    longTurn: true,
    extractOps: async () => null,
    recordTrace: async () => {},
    recordStage,
    validateTurnScope: async () => turn({}),
    loadOwnership: async () => ({ status: "none" }),
    ports: () => ({
      loadContext: async () => ctx({} as never),
      loadHistory: async () => history("Que horas é a entrada?"),
      loadDossiers: async () => null,
      loadStayAuthorizationSource: async () => { throw new Error("sem_fonte"); },
      loadSenderIdentitySource: async () => ({ lookup: "ok", conversationListingId: null, reservationListingId: null, listings: [], twins: [], prefs: [], accounts: [] }),
    }),
  } as unknown as TurnGenerateDeps);
  return { states, order };
}

describe("marca de etapa", () => {
  it("uma por turno, antes do modelo, só com identificadores e tempo", async () => {
    const seen: ModelStageInput[] = [];
    const order: string[] = [];
    const r = await run(async (i) => (order.push("marca"), void seen.push(i)), order);
    expect(r.order[0]).toBe("marca");
    expect(r.order.filter((o) => o === "marca")).toHaveLength(1);
    expect(r.order.filter((o) => o === "modelo").length).toBeGreaterThan(1);
    expect(seen[0]).toMatchObject({ suggestionId: "s1", attempt: 1, elapsedMs: expect.any(Number) });
    expect(r.states).toEqual(["available"]);
  });
  it.each([
    ["falha", async () => { throw new Error("x"); }],
    ["não responde", () => new Promise<void>(() => {})],
  ])("gravação que %s não muda a resposta", async (_n, write) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await run(write as never)).states).toEqual(["available"]);
  });
});
