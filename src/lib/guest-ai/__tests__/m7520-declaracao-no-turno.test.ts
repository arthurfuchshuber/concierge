/**
 * M7.5.20, parte 2: a declaração ligada ao turno. Cadeia e geração reais, só o provedor do modelo é falso.
 * Ligada por padrão (M7.5.57); `GUEST_AI_STAY_CLAIMS=off` ⇒ tudo como antes. Ligada, só a nova tentativa depois da
 * acusação muda.
 */
import { describe, expect, it } from "vitest";
import { buildOccupancy, type CalendarRow } from "@/lib/guest-ai/calendar-occupancy";
import { parseDecision } from "@/lib/guest-ai/orchestrator/decision";
import type { ConversationContext } from "@/lib/guest-ai/orchestrator/contracts";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import { generateGuestAiTurn, type GenerationTrace } from "@/lib/guest-ai/turn/generate.server";
import { guestAiVersion } from "@/lib/guest-ai/turn/version-mark";
import { stayClaimsEnabled } from "@/lib/guest-ai/validation/stay-claims";
import type { ProviderOutcome, ProviderRequest } from "@/lib/guest-ai/llm/providers/types";
import { ctx, history, turn, v6 } from "./helpers/b23-chain";
import { okJson } from "./helpers/turn-provider";

const night: CalendarRow = {
  id: "a",
  property_id: "p",
  status: "confirmed",
  source: "channex",
  checkin_date: "2026-12-28",
  checkout_date: "2026-12-29",
};
const calendar = {
  status: "available",
  ...buildOccupancy([night], {
    propertyId: "p",
    today: "2026-12-24",
    windowStart: "2026-12-24",
    windowEnd: "2027-01-31",
  }),
};
const WARNS = "A noite de 28/12 já está ocupada por aqui";
const REAL = `No anúncio você seleciona a entrada em 27/12 e a saída em 29/12. ${WARNS}.`;
const WARNED = [{ says: "occupied", checkin: "2026-12-28", checkout: "2026-12-29", quote: WARNS }];
const HEADING = "## O que a resposta diz sobre as noites";

async function run(
  bodies: Record<string, unknown>[],
  flag: string | undefined,
  withCalendar = true,
) {
  const prompts: string[] = [];
  const traces: GenerationTrace[] = [];
  const stored: Array<{ state: string; result: string }> = [];
  const base = ctx();
  const context = (withCalendar
    ? { ...base, guest: { ...base.guest, calendar } }
    : base) as unknown as ConversationContext;
  const provider = {
    id: "fake",
    async complete(req: ProviderRequest): Promise<ProviderOutcome> {
      prompts.push(JSON.stringify(req));
      return okJson(bodies[Math.min(prompts.length, bodies.length) - 1]);
    },
  };
  await generateGuestAiTurn(
    { surface: "guide_chat", conversationId: "c1", messageId: "m1", expectedOwnerId: "t1" },
    {
      db: {
        from: () => {
          throw new Error("sem banco");
        },
      },
      store: {
        claim: async () => ({ kind: "claimed", suggestionId: "s-1", attempt: 1, reclaimed: false }),
        state: async () => ({ state: "generating", attempt: 1 }),
        store: async (i: { state: string }) => {
          stored.push({ state: i.state, result: JSON.stringify(i) });
          return { kind: "stored" };
        },
      },
      env: flag === undefined ? {} : { GUEST_AI_STAY_CLAIMS: flag },
      validateTurnScope: async () => turn(),
      loadOwnership: async () => ({
        status: "identified",
        row: {
          id: "c1",
          status: "ai",
          assigned_to: null,
          handoff_reason: null,
          handoff_urgency: null,
          handoff_at: null,
          resolved_at: null,
          ai_paused: false,
          paused_until: null,
        },
      }),
      ports: () => ({
        loadContext: async () => context,
        loadHistory: async () => history(),
        loadDossiers: async () => null,
        loadStayAuthorizationSource: async () => {
          throw new Error("sem_fonte");
        },
        loadSenderIdentitySource: async () => ({
          lookup: "ok",
          conversationListingId: null,
          reservationListingId: null,
          listings: [],
          twins: [],
          prefs: [],
          accounts: [],
        }),
      }),
      provider,
      log: () => {},
      extractOps: async () => null,
      recordTrace: async (t: GenerationTrace) => void traces.push(t),
    } as never,
  );
  return { prompts, trace: traces[0]!, stored: stored[0]! };
}

describe("chave ligada", () => {
  it("acusada, a IA declara o aviso na 2ª tentativa e a resposta segue", async () => {
    const r = await run([v6({ reply: REAL }), v6({ reply: REAL, stayClaims: WARNED })], "on");
    expect(r.prompts).toHaveLength(2);
    expect(r.prompts[0]).not.toContain(HEADING);
    expect(r.prompts[1]).toContain(HEADING);
    expect(r.trace.final_kind).toBe("reply");
    expect(r.stored.result).toContain(WARNS);
    expect(JSON.stringify(r.trace)).toContain("noite_explicada:t2=2026-12-28");
  });
  it("acusação nascida só na 2ª tentativa também pede a declaração na 3ª", async () => {
    const r = await run(
      [{ resposta: "oi" }, v6({ reply: REAL }), v6({ reply: REAL, stayClaims: WARNED })],
      "on",
    );
    expect(r.prompts.map((p) => p.includes(HEADING))).toEqual([false, false, true]);
    expect(r.trace.final_kind).toBe("reply");
  });
  it.each([
    ["ausente", {}],
    ["malformada", { stayClaims: "ocupada" }],
    ["de outro imóvel", { stayClaims: [{ ...WARNED[0], unit: "u2" }] }],
    ["falsa", { stayClaims: [{ ...WARNED[0], checkin: "2026-12-29", checkout: "2026-12-30" }] }],
    ["livre com noite ocupada", { stayClaims: [{ ...WARNED[0], says: "free" }] }],
  ])(
    "declaração %s nas três: falha registrada, que vai para a equipe, e nada é enviado",
    async (_, over) => {
      const r = await run([v6({ reply: REAL }), v6({ reply: REAL, ...over })], "on");
      expect(r.prompts).toHaveLength(3);
      expect(r.trace.final_kind).toBe("refused");
      expect(JSON.stringify(r.trace)).toContain("noite_colidida:t3=2026-12-28");
      // `generation_failed` é o estado que o canal leva à equipe (slot-autonomous.test.ts); silêncio seria `no_suggestion`
      expect(r.stored.state).toBe("generation_failed");
    },
  );
  it("sem acusação, o turno é idêntico ao da chave desligada", async () => {
    const on = await run([v6()], "on");
    const off = await run([v6()], "off");
    expect(on.prompts).toEqual(off.prompts);
  });
  it("outra recusa não pede a declaração", async () => {
    const r = await run([{ resposta: "oi" }], "on");
    expect(r.prompts.some((p) => p.includes(HEADING))).toBe(false);
  });
});

describe("chave desligada", () => {
  it.each(["off", " OFF "])(
    "valor %s: a nova tentativa não muda e a chave extra é recusada",
    async (flag) => {
      const r = await run([v6({ reply: REAL }), v6({ reply: REAL, stayClaims: WARNED })], flag);
      expect(r.prompts.some((p) => p.includes("stayClaims"))).toBe(false);
      expect(r.trace.final_kind).toBe("refused");
      expect(stayClaimsEnabled({ GUEST_AI_STAY_CLAIMS: flag })).toBe(false);
    },
  );
  it("roteiro e leitura da decisão iguais aos de antes", () => {
    const note = "semantic_block text_calendar_collision";
    expect(buildSystemPrompt("airbnb", undefined, { retryNote: note, stayClaims: false })).toBe(
      buildSystemPrompt("airbnb", undefined, { retryNote: note }),
    );
    expect(parseDecision(v6({ stayClaims: [] }))).toMatchObject({
      ok: false,
      error: { code: "unexpected_field" },
    });
    expect(parseDecision(v6())).toEqual(parseDecision(v6(), { stayClaims: false }));
  });
});

describe("ligada por padrão (M7.5.57)", () => {
  it.each([undefined, "", "on", "true"])(
    "valor %s: a IA declara o aviso e a resposta sai",
    async (flag) => {
      const r = await run([v6({ reply: REAL }), v6({ reply: REAL, stayClaims: WARNED })], flag);
      expect(r.trace.final_kind).toBe("reply");
      expect(stayClaimsEnabled({ GUEST_AI_STAY_CLAIMS: flag })).toBe(true);
    },
  );
  it("oferecer a noite ocupada continua sem sair", async () => {
    const offer = "Pode reservar a noite de 28/12 direto no anúncio.";
    const claim = [
      {
        says: "free",
        checkin: "2026-12-28",
        checkout: "2026-12-29",
        quote: "Pode reservar a noite de 28/12",
      },
    ];
    const r = await run([v6({ reply: offer }), v6({ reply: offer, stayClaims: claim })], undefined);
    expect(r.trace.final_kind).toBe("refused");
    expect(r.stored.state).toBe("generation_failed");
  });
  it("a versão registrada no turno distingue ligada de desligada", async () => {
    const on = await guestAiVersion({});
    const off = await guestAiVersion({ GUEST_AI_STAY_CLAIMS: "off" });
    expect(on.keys["GUEST_AI_STAY_CLAIMS"]).toBe("on");
    expect(off.code).not.toBe(on.code);
  });
});
