/**
 * M7.5.65: a palavra só levanta dúvida sobre a SAÍDA; quem resolve é uma segunda leitura da IA. Fato (dia, fase, reserva,
 * trecho, card) segue valendo sozinho. Política e executor reais; leitor, banco e escrita falsos.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OpsState } from "@/lib/guest-ai/data/ops-state.server";
import { departureConfirmed, opsHistoryEntries, runOps, type DepartureSignals, type OpsRunInput } from "@/lib/guest-ai/ops/executor.server";
import type { GuestEta, HospitalityMilestoneKind } from "@/lib/guest-ai/orchestrator/contracts";
import type { ValidatedTurn } from "@/lib/guest-ai/types";
import { readGuestFacts, type SilentPorts } from "@/lib/guest-silent-facts.server";

const h = vi.hoisted(() => ({
  read: vi.fn(async (_: unknown): Promise<unknown> => ({ signals: null, reason: "reader_timeout" })),
  newer: vi.fn(async (..._: unknown[]) => "none"),
}));
vi.mock("@/lib/guest-ai/turn/ops-extractor.server", () => ({ readOpsSignals: h.read }));
vi.mock("@/lib/guest-ai/data/newer-guest-message.server", () => ({ hasNewerGuestMessage: h.newer }));

const LAST_DAY = new Date("2026-11-13T13:00:00Z");
const DAY_BEFORE = new Date("2026-11-12T13:00:00Z");
const TURN = {
  surface: "airbnb",
  conversationId: "c1",
  messageId: "m1",
  propertyId: "p1",
  tenantId: "t1",
  reservationId: "r1",
} as unknown as ValidatedTurn;
const card = {
  status: "pending",
  doneAt: null,
  arrivalTimeOverride: null,
  arrivalTimeSource: null,
  mutedUntil: null,
  lateCheckoutTime: null,
  lateCheckoutApprovedAt: null,
};
const STATE: OpsState = {
  conversation: { status: "ai", assignedTo: null, handoffReason: null, handoffUrgency: null, aiPaused: false, pausedUntil: null },
  reservation: { id: "r1", status: "confirmed", checkinDate: "2026-11-10", checkoutDate: "2026-11-13" },
  cards: { checkin: { ...card, status: "done", doneAt: "x" }, checkout: { ...card } },
  property: { checkinTime: "15:00", checkinTimeMax: null, checkoutTime: "11:00", checkoutTimeMin: null },
};
const REF = "hist:guest:m1";
const marco = (kind: HospitalityMilestoneKind) => ({ kind, evidence: [REF] });
const LEFT: DepartureSignals = { hospitalityMilestone: marco("checkout_confirmed"), guestEtas: [] };
/** A segunda leitura cita o texto inteiro por padrão; `quote` e `evidence` mudam o apoio dela. */
const NOTHING: DepartureSignals = { hospitalityMilestone: null, guestEtas: [] };
const eta = (quote: string, time: string): GuestEta => ({ card: "checkout", date: "2026-11-13", time, evidence: [REF], quote });

const historyOf = (text: string) => ({
  status: "available",
  entries: [
    { ref: REF, messageId: "m1", speaker: "guest", text, channel: "airbnb", at: "2026-11-13T12:59:00Z", media: null, delivery: "delivered", current: true },
  ],
});
/** O hóspede diz `text`; a IA que respondeu entendeu saída (ou a previsão dada). `second` é a segunda leitura. */
async function run(
  text: string,
  second: DepartureSignals | null | "padrao",
  o: { now?: Date; signals?: DepartureSignals; state?: OpsState; confirmed?: OpsRunInput["confirmed"] } = {},
) {
  const applied: string[] = [];
  const codes: unknown[] = [];
  const reread = vi.fn(async () => (second && second !== "padrao" ? { milestoneQuote: text, ...second } : null));
  await runOps(
    {
      turn: TURN,
      decision: { milestoneQuote: text, ...(o.signals ?? LEFT) },
      history: historyOf(text) as never,
      phase: "in_stay",
      timezone: "America/Sao_Paulo",
      suggestionId: "s1",
      ...(o.confirmed ? { confirmed: o.confirmed } : {}),
    },
    {
      env: { GUEST_AI_OPS_MODE: "live" },
      now: () => o.now ?? LAST_DAY,
      loadState: async () => o.state ?? STATE,
      rpc: {
        call: async (fn: string, a: Record<string, unknown>) => {
          if (fn === "guest_ai_ops_record") codes.push(a["p_code"]);
          return { data: { result: fn.endsWith("record") ? "recorded" : fn.endsWith("claim") ? "claimed" : "finished", id: "x" }, error: null };
        },
      } as never,
      apply: async (r) => (applied.push(r.action), { ok: true, cardAfter: {} }),
      ...(second === "padrao" ? {} : { rereadDeparture: reread }),
    },
  );
  return { applied, codes, rereads: reread.mock.calls.length };
}

/** Saídas de verdade que a leitura por palavra recusava. */
const SAIRAM = [
  "Já saímos, não esquecemos nada",
  "Saímos agora, amanhã mando a avaliação",
  "Já fomos embora, a praia estava linda",
  "Saímos, se precisar de algo me chama",
];

beforeEach(() => {
  h.read.mockReset().mockResolvedValue({ signals: null, reason: "reader_timeout" });
  h.newer.mockReset().mockResolvedValue("none");
});

describe("saída no dia", () => {
  it.each(SAIRAM)("%s: a segunda leitura confirma e a baixa acontece", async (text) => {
    expect(await run(text, LEFT)).toEqual({ applied: ["checkout_done"], codes: [], rereads: 1 });
  });
  it.each(["Saímos para jantar", "Ainda não saímos", "Se sairmos mais cedo tudo bem"])(
    "%s: a segunda leitura não viu saída, nada é baixado e o motivo fica registrado",
    async (text) => {
      const r = await run(text, NOTHING);
      expect(r.applied).toEqual([]);
      expect(r.codes[0]).toMatch(/^lexical_/);
    },
  );
  it("sem segunda leitura, a dúvida não vira baixa", async () => {
    expect((await run(SAIRAM[0]!, null)).applied).toEqual([]);
  });
  it("sem dúvida de palavra não há segunda leitura", async () => {
    expect(await run("Já saímos", LEFT)).toEqual({ applied: ["checkout_done"], codes: [], rereads: 0 });
  });
});

describe("a segunda leitura se apoia na mesma fala", () => {
  const text = SAIRAM[0]!;
  it("recorte diferente da mesma mensagem libera", async () => {
    expect((await run(text, { ...LEFT, milestoneQuote: "Já saímos" })).applied).toEqual(["checkout_done"]);
  });
  it.each([
    ["outra mensagem", { evidence: ["hist:guest:m0"], milestoneQuote: "Já saímos" }],
    ["trecho que não está na mensagem", { evidence: [REF], milestoneQuote: "Fizemos o check-out" }],
    ["sem trecho", { evidence: [REF], milestoneQuote: null }],
  ])("%s: não libera", async (_n, { evidence, milestoneQuote }) => {
    const second = { hospitalityMilestone: { kind: "checkout_confirmed" as const, evidence }, milestoneQuote, guestEtas: [] };
    expect((await run(text, second)).applied).toEqual([]);
  });
  it("duas mensagens citadas pelas duas leituras, cada trecho numa delas: não libera", () => {
    const entry = (id: string, text: string) => ({ ...historyOf(text).entries[0]!, ref: `hist:guest:${id}`, messageId: id });
    const h = opsHistoryEntries({ status: "available", entries: [entry("m1", "Já saímos"), entry("m2", "Obrigada por tudo")] } as never);
    const cite = (milestoneQuote: string, ...ids: string[]) => ({
      hospitalityMilestone: { kind: "checkout_confirmed" as const, evidence: ids.map((i) => `hist:guest:${i}`) },
      milestoneQuote,
      guestEtas: [],
    });
    const first = cite("Já saímos", "m1", "m2");
    const turn = { history: h, sinceMessageId: "m1" };
    expect(departureConfirmed("checkout_done", first, cite("Obrigada por tudo", "m1", "m2"), turn)).toBe(false);
    expect(departureConfirmed("checkout_done", first, cite("saímos", "m1", "m2"), turn)).toBe(true);
    // a equipe respondeu no meio: a fala anterior já não é do turno atual
    const team = { ...h[0]!, ref: "hist:team:t1", messageId: "t1", speaker: "team" as const };
    expect(departureConfirmed("checkout_done", first, cite("Já saímos", "m1"), { history: [h[0]!, team, h[1]!] })).toBe(false);
  });
  it("saí e volto à noite: não é saída", async () => {
    expect((await run("Saí agora para trabalhar, volto à noite", NOTHING)).applied).toEqual([]);
  });
});

describe("fato nunca é resolvido por leitura", () => {
  it("card já baixado, reserva cancelada e dia errado seguem recusados mesmo confirmados", async () => {
    const done = { ...STATE, cards: { ...STATE.cards!, checkout: { ...card, status: "done", doneAt: "x" } } };
    expect(await run(SAIRAM[0]!, LEFT, { state: done })).toMatchObject({ applied: [], codes: ["card_done"] });
    const cancelled = { ...STATE, reservation: { ...STATE.reservation!, status: "cancelled" } };
    expect(await run(SAIRAM[0]!, LEFT, { state: cancelled })).toMatchObject({ applied: [], codes: ["reservation_not_active"] });
    expect(await run(SAIRAM[0]!, LEFT, { now: new Date("2026-11-14T13:00:00Z") })).toMatchObject({ applied: [], codes: ["not_checkout_day"] });
  });
});

describe("saída antes da data final", () => {
  it("fora da lista de frases, vale o que a segunda leitura disser", async () => {
    const text = "Pegamos a estrada, estamos indo pra casa";
    expect((await run(text, LEFT, { now: DAY_BEFORE })).applied).toEqual(["early_departure"]);
    expect(await run(text, NOTHING, { now: DAY_BEFORE })).toMatchObject({ applied: [], codes: ["early_departure_not_certain"] });
  });
});

describe("previsão de saída", () => {
  const text = "Se der tudo certo saímos às 9h";
  const first: DepartureSignals = { hospitalityMilestone: null, guestEtas: [eta(text, "09:00")] };
  it("confirma com o mesmo horário; horário diferente ou ausente não", async () => {
    expect((await run(text, first, { signals: first })).applied).toEqual(["eta_checkout"]);
    const other: DepartureSignals = { ...first, guestEtas: [eta(text, "10:00")] };
    expect((await run(text, other, { signals: first })).applied).toEqual([]);
    expect((await run(text, LEFT, { signals: first })).applied).toEqual([]);
  });
});

describe("leitor padrão", () => {
  it("lê a mesma conversa, com as datas da reserva, e confirma", async () => {
    h.read.mockResolvedValue({ signals: { ...LEFT, milestoneQuote: "Já saímos" }, reason: null });
    expect((await run(SAIRAM[0]!, "padrao")).applied).toEqual(["checkout_done"]);
    expect(h.read.mock.calls[0]![0]).toMatchObject({ checkOutAt: "2026-11-13T12:00:00Z", phase: "in_stay", cost: { turnId: "s1" } });
  });
  it.each(["newer", "unknown"])("hóspede escreveu de novo, ou não dá para saber (%s): não confirma", async (state) => {
    h.read.mockResolvedValue({ signals: { ...LEFT, milestoneQuote: "Já saímos" }, reason: null });
    h.newer.mockResolvedValue(state);
    expect((await run(SAIRAM[0]!, "padrao")).applied).toEqual([]);
  });
  it("leitor fora do ar: não confirma", async () => {
    h.read.mockRejectedValue(new Error("503"));
    expect((await run(SAIRAM[0]!, "padrao")).applied).toEqual([]);
  });
});

describe("leitura em silêncio, com a equipe atendendo", () => {
  const go = async (text: string, readings: Array<DepartureSignals | null>) => {
    const runs: OpsRunInput[] = [];
    let n = 0;
    const ports: SilentPorts = {
      enabled: () => true,
      validate: async () => TURN,
      newerGuestMessage: async () => "none",
      loadState: async () => ({ ...STATE, conversation: { ...STATE.conversation!, aiPaused: true, pausedUntil: "2027-01-01T00:00:00Z" } }),
      loadContext: async () => ({ phase: "in_stay", timezone: "America/Sao_Paulo", checkInAt: null, checkOutAt: null, loadArrivalSteps: async () => null }),
      loadHistory: async () => historyOf(text) as never,
      claimRead: async () => "claimed",
      read: async () => {
        const s = readings[n++] ?? null;
        return { signals: s ? { ...s, milestoneQuote: text } : null, reason: s ? null : "reader_no_signal" } as never;
      },
      run: async (i) => (runs.push(i), { status: "done", applied: 1, failed: 0 }),
      record: async () => {},
    };
    const outcome = await readGuestFacts(
      { surface: "airbnb", conversationId: "c1", messageId: "m1", expectedOwnerId: "t1" },
      ports,
      { now: () => LAST_DAY.getTime(), quiet: async () => {}, schedule: () => () => {} },
    );
    return { outcome, reads: n, confirmed: runs[0]?.confirmed };
  };
  it("a dúvida pede a segunda leitura, e a baixa leva a confirmação para não ler uma terceira vez", async () => {
    expect(await go(SAIRAM[0]!, [LEFT, LEFT])).toEqual({ outcome: "applied", reads: 2, confirmed: ["checkout_done"] });
    expect(await go(SAIRAM[0]!, [LEFT, NOTHING])).toMatchObject({ outcome: "refused", reads: 2 });
  });
  it("sem dúvida, uma leitura só", async () => {
    expect(await go("Já saímos", [LEFT])).toMatchObject({ outcome: "applied", reads: 1 });
  });
});
