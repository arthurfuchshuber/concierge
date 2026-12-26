/**
 * M7.5.66: "em 8 min chegamos" é previsão, e o horário é uma conta. A hora que não está escrita no trecho vira dúvida,
 * resolvida por uma segunda leitura da IA; o resto continua conferido por fato. Política e executor reais.
 */
import { describe, expect, it, vi } from "vitest";
import type { OpsState } from "@/lib/guest-ai/data/ops-state.server";
import { runOps, signalConfirmed, type ReadSignals } from "@/lib/guest-ai/ops/executor.server";
import { quotesAnAmountOfTime, quotesClockTime } from "@/lib/guest-ai/ops/lexical";
import type { OpsHistoryEntry } from "@/lib/guest-ai/ops/policy";
import type { ValidatedTurn } from "@/lib/guest-ai/types";

const TURN = { surface: "airbnb", conversationId: "c1", messageId: "m1", propertyId: "p1", tenantId: "t1", reservationId: "r1" } as unknown as ValidatedTurn;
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
  cards: { checkin: { ...card }, checkout: { ...card } },
  property: { checkinTime: "15:00", checkinTimeMax: null, checkoutTime: "11:00", checkoutTimeMin: null },
};
const REF = "hist:guest:m1";
const eta = (quote: string, time: string, over: Partial<{ card: "checkin" | "checkout"; date: string }> = {}): ReadSignals => ({
  hospitalityMilestone: null,
  guestEtas: [{ card: "checkin", date: "2026-11-10", time, evidence: [REF], quote, ...over }],
});
/** Hóspede escreve às 17:47 do dia da entrada (ou no instante dado). */
async function run(text: string, first: ReadSignals, second: ReadSignals | null, at = "2026-11-10T20:47:00Z") {
  const applied: string[] = [];
  const codes: unknown[] = [];
  const reread = vi.fn(async () => second);
  await runOps(
    {
      turn: TURN,
      decision: { milestoneQuote: null, ...first },
      history: {
        status: "available",
        entries: [{ ref: REF, messageId: "m1", speaker: "guest", text, channel: "airbnb", at, media: null, delivery: "delivered", current: true }],
      } as never,
      phase: "in_stay",
      timezone: "America/Sao_Paulo",
      suggestionId: "s1",
    },
    {
      env: { GUEST_AI_OPS_MODE: "live" },
      now: () => new Date(Date.parse(at) + 20_000),
      loadState: async () => STATE,
      rpc: {
        call: async (fn: string, a: Record<string, unknown>) => {
          if (fn === "guest_ai_ops_record") codes.push(a["p_code"]);
          return { data: { result: fn.endsWith("record") ? "recorded" : fn.endsWith("claim") ? "claimed" : "finished", id: "x" }, error: null };
        },
      } as never,
      apply: async (r) => (applied.push(r.action), { ok: true, cardAfter: {} }),
      reread,
    },
  );
  return { applied, codes, rereads: reread.mock.calls.length };
}

describe("horário que é uma conta", () => {
  it.each([
    ["Em 8min chegamos :)", "17:55"],
    ["Olá, acredito que chegamos em uma hora", "18:47"],
    ["Llegaremos en dos horas", "19:47"],
    ["We are half an hour away", "18:17"],
  ])("%s: a segunda leitura confirma e a previsão entra", async (text, time) => {
    expect(await run(text, eta(text, time), eta(text, time))).toEqual({ applied: ["eta_checkin"], codes: [], rereads: 1 });
  });
  it("saída contada em tempo também", async () => {
    const text = "Calculo que en media hora salimos";
    const s = eta(text, "10:20", { card: "checkout", date: "2026-11-13" });
    expect((await run(text, s, s, "2026-11-13T12:50:00Z")).applied).toEqual(["eta_checkout"]);
  });
  it("arredondamento de até 15 min é o mesmo horário; mais que isso, outro dia, nada ou falha não", async () => {
    const text = "Chegamos em uma hora";
    const first = eta(text, "18:47");
    expect((await run(text, first, eta(text, "19:00"))).applied).toEqual(["eta_checkin"]);
    for (const second of [
      eta(text, "19:15"),
      eta(text, "18:47", { date: "2026-11-11" }),
      eta(text, "18:47", { card: "checkout" }),
      { hospitalityMilestone: null, guestEtas: [] },
      null,
    ])
      expect(await run(text, first, second)).toMatchObject({ applied: [], codes: ["time_not_in_quote"] });
  });
});

describe("fato segue valendo sozinho", () => {
  it("hora escrita no trecho não pede leitura e não tem tolerância", async () => {
    const text = "Chegamos às 19h";
    expect(await run(text, eta(text, "19:00"), null)).toEqual({ applied: ["eta_checkin"], codes: [], rereads: 0 });
    const turn = { history: [{ ref: REF, messageId: "m1", speaker: "guest" as const, text } as OpsHistoryEntry] };
    expect(signalConfirmed("eta_checkin", eta(text, "19:00"), eta(text, "19:00"), turn)).toBe(true);
    expect(signalConfirmed("eta_checkin", eta(text, "19:00"), eta(text, "19:10"), turn)).toBe(false);
  });
  it("antes do horário oficial, fora do dia ou trecho inventado: recusado mesmo confirmado", async () => {
    const text = "Chegamos em uma hora";
    const early = eta(text, "14:00");
    expect(await run(text, early, early, "2026-11-10T16:00:00Z")).toMatchObject({ applied: [], codes: ["eta_out_of_bounds"] });
    const other = eta(text, "18:47", { date: "2026-11-12" });
    expect(await run(text, other, other)).toMatchObject({ applied: [], codes: ["eta_date_mismatch"] });
    const invented = eta("chego em duas horas", "19:47");
    expect(await run("Imagina, não há pelo que se desculpar!", invented, invented)).toMatchObject({ applied: [], codes: ["quote_not_in_message"], rereads: 0 });
  });
});

describe("a origem do horário", () => {
  it.each(["Chegamos logo", "Já já estamos aí", "Bom dia! Tudo bem?", "Uma boa tarde para vocês", "Estamos saindo dos correios"])(
    "%s: sem quantidade de tempo, recusa sem segunda leitura",
    async (text) => {
      const s = eta(text, "18:47");
      expect(await run(text, s, s)).toEqual({ applied: [], codes: ["time_not_in_quote"], rereads: 0 });
    },
  );
  it.each(["em 8min", "daqui 1h", "em 30'", "uma hora", "half an hour", "in an hour", "en media hora", "uns vinte minutos", "às sete", "ao meio-dia"])(
    "%s traz quantidade de tempo",
    (q) => expect(quotesAnAmountOfTime(q)).toBe(true),
  );
  it.each(["chego às 19h", "o voo pousa às 14:30", "at 7 pm", "às sete da noite", "a las 7", "chegamos meia-noite"])("%s: relógio", (q) =>
    expect(quotesClockTime(q)).toBe(true),
  );
  it.each(["em 8min chegamos", "daqui 1h", "em 1h30", "in 2 hours", "en media hora", "em uma hora", "daqui a umas 2 horas"])("%s: duração", (q) =>
    expect(quotesClockTime(q)).toBe(false),
  );
  it("com relógio no trecho, só o mesmo horário exato", async () => {
    const text = "Chego às 19h";
    expect((await run(text, eta(text, "20:00"), eta(text, "20:10"))).applied).toEqual([]);
    const flight = "O voo pousa às 17h, chego uma hora depois";
    expect((await run(flight, eta(flight, "18:00"), eta(flight, "18:10"))).applied).toEqual([]);
    expect((await run(flight, eta(flight, "18:00"), eta(flight, "18:00"))).applied).toEqual(["eta_checkin"]);
  });
  it("virada da noite de entrada: 23:55 e 00:05 estão a 10 min; na saída, não", async () => {
    const text = "Chegamos em uma hora";
    const night = "2026-11-11T01:58:00Z"; // 22:58 do dia da entrada
    for (const date of ["2026-11-10", "2026-11-11"])
      expect((await run(text, eta(text, "23:55"), eta(text, "00:05", { date }), night)).applied).toEqual(["eta_checkin"]);
    const out = (time: string) => eta(text, time, { card: "checkout", date: "2026-11-13" });
    const turn = { history: [{ ref: REF, messageId: "m1", speaker: "guest" as const, text } as OpsHistoryEntry] };
    expect(signalConfirmed("eta_checkout", out("23:55"), out("00:05"), turn)).toBe(false);
  });
});
