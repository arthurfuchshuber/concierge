/**
 * M7.5.39 (parte C) — SEGUNDA LEITURA DA ENTRADA: a IA respondeu e não registrou a entrada no dia dela. O leitor confere de
 * novo, em segundo plano. Geração, política e executor REAIS; modelo e banco são falsos. O julgamento do modelo só se
 * confirma em produção.
 */
import { describe, expect, it, vi } from "vitest";
import type { OpsState } from "@/lib/guest-ai/data/ops-state.server";
import { runOps } from "@/lib/guest-ai/ops/executor.server";
import type { OpsRefusalCode } from "@/lib/guest-ai/ops/contracts";
import { generateGuestAiTurn, type TurnGenerateDeps } from "@/lib/guest-ai/turn/generate.server";
import type { StayPhase } from "@/lib/guest-ai/types";
import { silentKinds } from "@/lib/guest-silent-facts";
import { rereadEntry, type SilentPorts } from "@/lib/guest-silent-facts.server";
import { ctx, history, turn, v6 } from "@/lib/guest-ai/__tests__/helpers/b23-chain";
import { fakeProvider, okJson } from "@/lib/guest-ai/__tests__/helpers/turn-provider";

const TZ = "America/Sao_Paulo";
const NOW = "2026-11-03T22:00:00Z";
const CARD = { status: "pending", doneAt: null, arrivalTimeOverride: null, arrivalTimeSource: null, mutedUntil: null, lateCheckoutTime: null, lateCheckoutApprovedAt: null };
const STATE = {
  conversation: { status: "ai", assignedTo: null, handoffReason: null, handoffUrgency: null, aiPaused: false, pausedUntil: null },
  reservation: { id: "r1", status: "confirmed", checkinDate: "2026-11-03", checkoutDate: "2026-11-06" },
  cards: { checkin: CARD, checkout: null },
  property: { checkinTime: "15:00", checkinTimeMax: null, checkoutTime: "11:00", checkoutTimeMin: null },
} as unknown as OpsState;
const cardDone = { ...STATE, cards: { checkin: { ...CARD, status: "done", doneAt: NOW }, checkout: null } } as OpsState;
const TURN = { ...turn(), reservationId: "r1" } as ReturnType<typeof turn>;

const WIFI = "Oi, qual a senha do wifi?";
const e = (id: string, speaker: string, text: string, at: string) => ({ ref: `hist:${speaker}:${id}`, messageId: id, speaker, text, channel: "airbnb", at, media: null, delivery: "delivered", current: false });
const talk = () => ({
  status: "available",
  entries: [
    e("a1", "guest", "Chegamos", "2026-11-03T21:20:00Z"),
    e("t1", "team", "Conseguiram encontrar a anfitriã com as chaves?", "2026-11-03T21:20:30Z"),
    e(TURN.messageId, "guest", WIFI, "2026-11-03T21:59:30Z"),
    e("t2", "team", "Já te passo!", "2026-11-03T21:59:50Z"),
  ],
});
const entered = { signals: { hospitalityMilestone: { kind: "checkin_confirmed", evidence: [`hist:guest:${TURN.messageId}`] }, milestoneQuote: "qual a senha do wifi", guestEtas: [] }, reason: null };
const abstained = { signals: null, reason: "reader_abstain_access_unresolved" };

function bench(over: Partial<SilentPorts> = {}, states: OpsState[] = [STATE]) {
  const log = { reads: 0, applied: 0, codes: [] as string[] };
  const claimed = new Set<string>();
  let s = 0;
  const ports: SilentPorts = {
    enabled: () => true,
    validate: async () => { throw new Error("o turno já veio validado"); },
    newerGuestMessage: async () => "none",
    loadState: async () => states[Math.min(s++, states.length - 1)]!,
    loadContext: async () => ({ phase: "in_stay", timezone: TZ, checkInAt: null, checkOutAt: null, loadArrivalSteps: async () => null }),
    loadHistory: async () => talk() as never,
    undoEntryHold: async () => {},
    claimRead: async () => "claimed",
    read: async () => (log.reads++, entered as never),
    run: async (input, st, now) => {
      expect(input).toMatchObject({ only: ["checkin_done"], suggestionId: "s1" });
      return runOps(input, {
        env: { GUEST_AI_OPS_MODE: "live" },
        loadState: async () => st,
        now: () => now,
        apply: async () => (log.applied++, { ok: true, cardAfter: {} }),
        rpc: {
          call: async (fn: string, a: Record<string, unknown>) => {
            if (fn !== "guest_ai_ops_claim") return { data: { result: "finished" }, error: null };
            const key = `${a.p_trigger_message_id}:${a.p_action}`;
            const again = claimed.has(key);
            claimed.add(key);
            return { data: { result: again ? "exists" : "claimed", id: "x" }, error: null };
          },
        },
      } as never);
    },
    record: async () => {},
    ...over,
  };
  const go = (code: OpsRefusalCode | null = "response_no_signal", now = NOW) =>
    rereadEntry({ turn: TURN, code, suggestionId: "s1" }, ports, async (i) => void log.codes.push(i.code), { now: () => Date.parse(now), schedule: () => () => {} });
  return { log, go };
}

describe("segunda leitura", () => {
  it("chegou, e depois pediu o wifi ⇒ uma baixa, mesmo com a resposta da IA já na conversa", async () => {
    const b = bench();
    expect(await b.go()).toBe("applied");
    expect(b.log).toEqual({ reads: 1, applied: 1, codes: [] });
    expect(await b.go()).toBe("not_applied");
    expect(b.log.applied).toBe(1);
  });
  it("o leitor não vê a entrada (baixas erradas de dezembro) ⇒ sem baixa, com o motivo DELE na auditoria do card", async () => {
    for (const text of ["Estou na frente", "Cheguei agora aqui na frente", "acabei de chegar mas a senha não está funcionando", "Em 8min chegamos :)", "Estou no endereço errado"]) {
      const b = bench({
        loadHistory: async () => ({ status: "available", entries: [e(TURN.messageId, "guest", text, "2026-11-03T21:59:30Z")] }) as never,
        read: async () => abstained as never,
      });
      expect(await b.go(), text).toBe("no_milestone");
      expect([b.log.applied, b.log.codes], text).toEqual([0, ["reader_abstain_access_unresolved"]]);
    }
  });
  it("o trecho citado não está na fala ⇒ a política barra e o motivo fica", async () => {
    const b = bench({ read: async () => ({ ...entered, signals: { ...entered.signals, milestoneQuote: "já entramos" } }) as never });
    expect(await b.go()).toBe("refused");
    expect([b.log.applied, b.log.codes]).toEqual([0, ["quote_not_in_message"]]);
  });
  it("card já baixado, antes ou durante a leitura ⇒ nada é gravado de novo", async () => {
    const before = bench({}, [cardDone]);
    expect(await before.go()).toBe("not_eligible");
    expect(before.log.reads).toBe(0);
    const during = bench({}, [STATE, cardDone]);
    expect(await during.go()).toBe("not_eligible");
    expect([during.log.reads, during.log.applied]).toEqual([1, 0]);
  });
  it("fala mais nova, antes ou durante a leitura ⇒ a mais nova cuida", async () => {
    let n = 0;
    for (const b of [bench({ newerGuestMessage: async () => "newer" }), bench({ newerGuestMessage: async () => (n++ ? "newer" : "none") })]) {
      expect(await b.go()).toBe("newer_message");
      expect([b.log.applied, b.log.codes]).toEqual([0, ["reader_newer_message"]]);
    }
  });
  it("teto do dia (o mesmo da leitura em silêncio) ⇒ não lê e mantém o motivo da resposta", async () => {
    const b = bench({ claimRead: async () => "limit" });
    expect(await b.go("evidence_not_current")).toBe("daily_limit");
    expect([b.log.reads, b.log.codes]).toEqual([0, ["evidence_not_current"]]);
  });
  it("falhas não lançam, e turno que já tem linha de auditoria não ganha outra", async () => {
    const boom = async () => { throw new Error("x"); };
    const b = bench({ read: boom });
    expect(await b.go()).toBe("failed");
    expect(b.log.codes).toEqual(["response_no_signal"]);
    const quiet = bench({ read: async () => abstained as never });
    await quiet.go(null);
    expect(quiet.log.codes).toEqual([]);
  });
  it("só a entrada, no dia dela e com a estadia aberta; não exige pausa e não serve para a saída", () => {
    const at = (now: string, phase: StayPhase = "in_stay", st = STATE) => silentKinds(st, { phase, timezone: TZ, now: new Date(now), mode: "after_reply" });
    expect(at(NOW)).toEqual(["checkin"]);
    expect(at("2026-11-04T07:59:00Z")).toEqual(["checkin"]);
    expect(at("2026-11-04T08:01:00Z")).toEqual([]);
    expect(at(NOW, "pre_stay")).toEqual([]);
    expect(at("2026-11-06T13:00:00Z", "in_stay", { ...STATE, cards: { checkin: CARD, checkout: CARD } } as unknown as OpsState)).toEqual([]);
  });
});

describe("quando a geração pede a segunda leitura", () => {
  async function generated(over: Record<string, unknown>, o: { phase?: StayPhase; now?: string; hang?: boolean } = {}) {
    const phase = o.phase ?? "in_stay";
    const h = history(WIFI, [{ id: "g1", role: "user", sender_type: "guest", content: "Chegamos" }, { id: "s1", content: "Encontraram a anfitriã?" }]);
    const base = ctx();
    const reread = vi.fn((_i: { code: string | null }) => (o.hang ? new Promise(() => {}) : Promise.resolve()));
    const noAdvance = vi.fn(async (_i: { code: string }) => undefined);
    const result = await generateGuestAiTurn(
      { surface: "guide_chat", conversationId: "c1", messageId: "m1", expectedOwnerId: "t1" },
      {
        db: { from: () => { throw new Error("o teste não usa banco real"); } },
        store: { claim: async () => ({ kind: "claimed", suggestionId: "s1", attempt: 1, reclaimed: false }), state: async () => ({ state: "generating", attempt: 1 }), store: async () => ({ kind: "stored" }) },
        env: {},
        longTurn: true,
        now: () => Date.parse(o.now ?? NOW),
        schedule: () => () => {},
        validateTurnScope: async () => turn(),
        loadOwnership: async () => ({ status: "unavailable" }),
        checkNewerGuestMessage: async () => "none",
        ports: () => ({
          loadContext: async () => ctx({ phase, stay: { ...base.guest.stay!, phase, checkInAt: "2026-11-03T18:00:00Z" } }),
          loadHistory: async () => h,
          loadDossiers: async () => null,
          loadStayAuthorizationSource: async () => { throw new Error("sem_fonte"); },
          loadSenderIdentitySource: async () => { throw new Error("sem_fonte"); },
        }),
        provider: fakeProvider(okJson(v6({ reply: "Claro, já te passo.", groundedOn: [], intents: ["informational_query"], ...over }))),
        log: () => {},
        ops: async () => ({ status: "no_signal" }),
        opsNoAdvance: noAdvance,
        entryReread: reread,
        recordTrace: async () => undefined,
      } as unknown as TurnGenerateDeps,
    );
    return { result, reread: reread.mock.calls.map((c) => c[0].code), noAdvance: noAdvance.mock.calls.map((c) => c[0].code) };
  }
  const milestone = (evidence: string[], kind = "checkin_confirmed") => ({ hospitalityMilestone: { kind, evidence }, milestoneQuote: WIFI });

  it("resposta sem marco no dia da entrada ⇒ pede, não espera e não grava o motivo antes (a linha impediria a baixa)", async () => {
    const r = await generated({}, { hang: true });
    expect(r.result).toMatchObject({ status: "stored", result: { text: "Claro, já te passo." } });
    expect([r.reread, r.noAdvance]).toEqual([["response_no_signal"], []]);
  });
  it("marco retirado só por falta de prova ⇒ pede", async () => {
    const r = await generated(milestone(["hist:guest:h1"]));
    expect([r.reread, r.noAdvance]).toEqual([["evidence_not_current"], []]);
  });
  it("marco fora de fase ou resposta que já trouxe a entrada ⇒ não pede", async () => {
    expect((await generated({ ...milestone(["hist:guest:h3"], "checkout_confirmed"), intents: ["departure_confirmation"] }, { phase: "pre_stay" })).reread).toEqual([]);
    expect((await generated(milestone(["hist:guest:h3"]))).reread).toEqual([]);
  });
  it("antes da estadia ou em outro dia ⇒ não pede e o motivo fica como sempre", async () => {
    for (const o of [{ phase: "pre_stay" as const }, { now: "2026-11-05T15:00:00Z" }]) {
      const r = await generated({}, o);
      expect([r.reread, r.noAdvance]).toEqual([[], ["response_no_signal"]]);
    }
  });
});
