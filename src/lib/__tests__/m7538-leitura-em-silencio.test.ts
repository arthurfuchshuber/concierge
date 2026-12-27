/**
 * M7.5.38 — LEITURA EM SILÊNCIO: com a equipe atendendo, a IA lê o hóspede no dia da entrada e no da saída e dá a baixa,
 * sem responder. Política e executor REAIS; modelo, banco e canais são falsos. Nada toca a produção nem gasta IA.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/ops-push.server", () => ({
  notifyStaffArrivalStep: vi.fn(async () => {}),
  notifyCleaningReady: vi.fn(async () => {}),
  notifyCleaningDone: vi.fn(async () => {}),
  notifyGuestCheckinReleased: vi.fn(async () => {}),
}));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));

import type { OpsState } from "@/lib/guest-ai/data/ops-state.server";
import { runOps, type OpsRunInput } from "@/lib/guest-ai/ops/executor.server";
import type { ValidatedTurn } from "@/lib/guest-ai/types";
import { SILENT_READS_PER_DAY, silentBurstStart, silentKinds } from "@/lib/guest-silent-facts";
import {
  SILENT_LIMIT_EVENT,
  SILENT_READ_EVENT,
  claimDailyRead,
  readGuestFacts,
  type SilentPorts,
} from "@/lib/guest-silent-facts.server";
import { eventIdOf } from "@/lib/audit/events.server";
import { runAdvanceArrival } from "@/lib/dashboard.functions";

const TZ = "America/Sao_Paulo";
const NOW = "2026-11-10T19:00:00Z"; // 16:00 locais, dia da entrada
const TURN = {
  surface: "airbnb",
  conversationId: "c1000000-0000-4000-8000-000000000001",
  messageId: "e1000000-0000-4000-8000-000000000001",
  propertyId: "b1000000-0000-4000-8000-000000000001",
  tenantId: "a1000000-0000-4000-8000-000000000001",
  guestSessionId: "airbnb:x",
  conversationStatus: "assigned",
  reservationId: "d1000000-0000-4000-8000-000000000001",
  messageCreatedAt: null,
} as unknown as ValidatedTurn;
const REQ = { surface: "airbnb" as const, conversationId: TURN.conversationId, messageId: TURN.messageId, expectedOwnerId: TURN.tenantId };

const CARD = {
  status: "pending",
  doneAt: null,
  arrivalTimeOverride: null,
  arrivalTimeSource: null,
  mutedUntil: null,
  lateCheckoutTime: null,
  lateCheckoutApprovedAt: null,
};
const state = (over: Partial<OpsState> = {}): OpsState => ({
  conversation: { status: "assigned", assignedTo: null, handoffReason: null, handoffUrgency: null, aiPaused: true, pausedUntil: "2027-01-01T00:00:00Z" },
  reservation: { id: TURN.reservationId!, status: "confirmed", checkinDate: "2026-11-10", checkoutDate: "2026-11-13" },
  cards: { checkin: { ...CARD }, checkout: { ...CARD } },
  property: { checkinTime: "15:00", checkinTimeMax: null, checkoutTime: "11:00", checkoutTimeMin: null },
  ...over,
});
const resumed = () => state({ conversation: { ...state().conversation!, aiPaused: false, pausedUntil: null } });
const entry = (id: string, speaker: string, text: string, at: string, current = false) => ({
  ref: `hist:${speaker}:${id}`,
  messageId: id,
  speaker,
  text,
  channel: "airbnb",
  at,
  media: null,
  delivery: "delivered",
  current,
});
const HISTORY = {
  status: "available",
  entries: [
    entry("t0", "team", "Oi! Estou por aqui.", "2026-11-10T18:00:00Z"),
    entry(TURN.messageId, "guest", "Já entramos, obrigado!", "2026-11-10T18:59:50Z", true),
  ],
};
const reading = (kind: string | null = "checkin_confirmed", over: Record<string, unknown> = {}) => ({
  signals: kind
    ? { hospitalityMilestone: { kind, evidence: [`hist:guest:${TURN.messageId}`] }, milestoneQuote: "Já entramos", guestEtas: [], ...over }
    : null,
  reason: kind ? null : "reader_abstain_not_entry",
});

/** Leitor, banco e escrita falsos; `runOps` real com RPC e porta `apply` observáveis. */
function bench(over: Partial<SilentPorts> = {}, states: OpsState[] = [state()]) {
  const log = { reads: 0, applied: [] as string[], rpc: [] as string[], records: [] as unknown[][], runs: [] as OpsRunInput[], claims: [] as string[] };
  let s = 0;
  const claimed = new Set<string>();
  const ports: SilentPorts = {
    enabled: () => true,
    validate: async () => TURN,
    newerGuestMessage: async () => "none",
    loadState: async () => states[Math.min(s++, states.length - 1)]!,
    loadContext: async () => ({ phase: "in_stay", timezone: TZ, checkInAt: null, checkOutAt: null, loadArrivalSteps: async () => "Porta com código" }),
    loadHistory: async () => HISTORY as never,
    undoEntryHold: async () => {},
    claimRead: async (_t, day) => (log.claims.push(day), "claimed"),
    read: async () => (log.reads++, reading() as never),
    run: async (input, st, now) => {
      log.runs.push(input);
      return runOps(input, {
        env: { GUEST_AI_OPS_MODE: "live" },
        loadState: async () => st,
        now: () => now,
        rpc: {
          call: async (fn: string, a: Record<string, unknown>) => {
            log.rpc.push(fn);
            if (fn === "guest_ai_ops_finish") return { data: { result: "finished" }, error: null };
            if (fn !== "guest_ai_ops_claim") return { data: { result: "recorded" }, error: null };
            const key = `${a.p_trigger_message_id}:${a.p_action}`;
            if (claimed.has(key)) return { data: { result: "exists", id: "x" }, error: null };
            claimed.add(key);
            return { data: { result: "claimed", id: "x" }, error: null };
          },
        },
        apply: async (r: { action: string }) => (log.applied.push(r.action), { ok: true, cardAfter: {} }),
      } as never);
    },
    record: async (_t, outcome, code) => void log.records.push([outcome, code]),
    ...over,
  };
  const go = (now = NOW) => readGuestFacts(REQ, ports, { now: () => Date.parse(now), quiet: async () => {}, schedule: () => () => {} });
  return { log, ports, go };
}

describe("quando a IA lê em silêncio (só fatos)", () => {
  const at = (now: string, st = state(), phase = "in_stay", timezone: string | null = TZ) => silentKinds(st, { phase: phase as never, timezone, now: new Date(now) });
  it("dia da entrada, madrugada seguinte e dia da saída, no fuso do imóvel", () => {
    expect(at(NOW)).toEqual(["checkin"]);
    expect(at("2026-11-11T07:59:00Z")).toEqual(["checkin"]); // 04:59 do dia seguinte
    expect(at("2026-11-11T08:01:00Z")).toEqual([]); // 05:01
    expect(at("2026-11-13T14:00:00Z")).toEqual(["checkout"]);
    // 01:30 UTC do dia 14 ainda é dia 13 no imóvel; 02:00 UTC do dia 10 ainda é dia 9
    expect(at("2026-11-14T01:30:00Z")).toEqual(["checkout"]);
    expect(at("2026-11-10T02:00:00Z")).toEqual([]);
    expect(at("2026-11-12T15:00:00Z")).toEqual([]);
  });
  it("sem pausa de pessoa, sem fuso, sem reserva ativa ou com o card já baixado ⇒ não lê", () => {
    expect(at(NOW, resumed())).toEqual([]);
    expect(at(NOW, state({ conversation: { ...state().conversation!, pausedUntil: "2026-11-10T18:00:00Z" } }))).toEqual([]);
    expect(at(NOW, state({ conversation: null }))).toEqual([]);
    expect(at(NOW, state(), "in_stay", null)).toEqual([]);
    expect(at(NOW, state({ reservation: null }))).toEqual([]);
    expect(at(NOW, state({ reservation: { ...state().reservation!, status: "cancelled" } }))).toEqual([]);
    expect(at(NOW, state({ cards: null }))).toEqual([]);
    for (const status of ["done", "no_show"])
      expect(at(NOW, state({ cards: { checkin: { ...CARD, status }, checkout: null } })), status).toEqual([]);
  });
  it("falas seguidas do hóspede viram um conjunto só, mesmo com a equipe no meio", () => {
    const g = (id: string, s: number, speaker = "guest") => ({ messageId: id, speaker, at: new Date(Date.parse(NOW) + s * 1000).toISOString() });
    expect(silentBurstStart([g("a", 0), g("b", 100), g("t", 105, "team"), g("c", 118)], "c")).toBe("b");
    // a equipe responde logo depois da fala: a contagem parte da fala, não do fim da conversa
    expect(silentBurstStart([g("a", 0), g("b", 10), g("t", 12, "team")], "b")).toBe("a");
    // conta para trás a partir da mensagem que disparou, não da última do histórico
    expect(silentBurstStart([g("a", 0), g("b", 100)], "a")).toBe("a");
    expect(silentBurstStart([g("a", 0), g("b", 31)], "b")).toBe("b");
    expect(silentBurstStart([g("a", 0), g("t", 5, "team")], "t")).toBeNull();
  });
});

describe("leitura e baixa", () => {
  it("entrada contada com a equipe atendendo ⇒ uma baixa, só do marco, sem mais nada", async () => {
    const b = bench();
    expect(await b.go()).toBe("applied");
    expect(b.log.applied).toEqual(["checkin_done"]);
    expect(b.log.claims).toEqual(["2026-11-10"]);
    expect(b.log.runs[0]).toMatchObject({ only: ["checkin_done"], suggestionId: null, decision: { guestEtas: [] } });
    expect(b.log.records).toEqual([["applied", null]]);
  });
  it("saída contada no dia da saída ⇒ baixa da saída", async () => {
    const history = { ...HISTORY, entries: [entry(TURN.messageId, "guest", "Já saímos, obrigado!", "2026-11-13T12:59:50Z", true)] };
    const b = bench(
      {
        loadHistory: async () => history as never,
        read: async () => reading("checkout_confirmed", { milestoneQuote: "Já saímos" }) as never,
        loadContext: async () => ({ phase: "in_stay", timezone: TZ, checkInAt: null, checkOutAt: null, loadArrivalSteps: async () => null }),
      },
      [state({ cards: { checkin: { ...CARD, status: "done", doneAt: NOW }, checkout: { ...CARD } } })],
    );
    expect(await b.go("2026-11-13T13:00:00Z")).toBe("applied");
    expect(b.log.applied).toEqual(["checkout_done"]);
  });
  it("não elegível, fala superada, teto ou contagem sem resposta ⇒ o modelo nem é chamado", async () => {
    const cases: Array<[Partial<SilentPorts>, OpsState[], string]> = [
      [{}, [resumed()], "not_eligible"],
      [{ newerGuestMessage: async () => "newer" }, [state()], "newer_message"],
      [{ claimRead: async () => "limit" }, [state()], "daily_limit"],
      [{ claimRead: async () => "unavailable" }, [state()], "unavailable"],
      [{ loadHistory: async () => ({ status: "unavailable" }) as never }, [state()], "unavailable"],
      [{ enabled: () => false }, [state()], "off"],
      [{ validate: async () => ({ ...TURN, reservationId: null }) as never }, [state()], "off"],
      [{ validate: async () => { throw new Error("outro imóvel"); } }, [state()], "scope_refused"],
    ];
    for (const [over, st, expected] of cases) {
      const b = bench(over, st);
      expect(await b.go(), expected).toBe(expected);
      expect([b.log.reads, b.log.rpc, b.log.records], expected).toEqual([0, [], []]);
    }
  });
  it("a mensagem que disparou não está no histórico ⇒ unavailable, sem reservar a vaga e sem chamar o modelo", async () => {
    const team = entry("t0", "team", "Oi!", "2026-11-10T18:00:00Z");
    const old = entry("g0", "guest", "Já entramos, obrigado!", "2026-11-10T18:59:00Z", true);
    for (const entries of [[], [team], [team, old], [{ ...HISTORY.entries[1]!, speaker: "team" }]]) {
      const b = bench({ loadHistory: async () => ({ status: "available", entries }) as never });
      expect(await b.go()).toBe("unavailable");
      expect([b.log.claims, b.log.reads, b.log.rpc]).toEqual([[], 0, []]);
    }
  });
  it("a equipe responde logo depois da fala do hóspede ⇒ continua lendo e dá a baixa", async () => {
    const entries = [...HISTORY.entries, entry("t1", "team", "Que bom!", "2026-11-10T18:59:55Z")];
    const b = bench({ loadHistory: async () => ({ status: "available", entries }) as never });
    expect(await b.go()).toBe("applied");
    expect(b.log.applied).toEqual(["checkin_done"]);
  });
  it("a IA retoma, a equipe baixa ou chega outra fala DURANTE a leitura ⇒ nada é gravado", async () => {
    const teamDone = state({ cards: { checkin: { ...CARD, status: "done", doneAt: NOW }, checkout: null } });
    for (const later of [resumed(), teamDone, state({ reservation: null })]) {
      const b = bench({}, [state(), later]);
      expect(await b.go()).toBe("not_eligible");
      expect([b.log.reads, b.log.rpc]).toEqual([1, []]);
      expect(b.log.records).toEqual([["not_eligible", "eligibility_lost"]]);
    }
    for (const second of ["newer", "unknown"] as const) {
      let n = 0;
      const b = bench({ newerGuestMessage: async () => (n++ ? second : "none") });
      expect(await b.go()).toBe(second === "newer" ? "newer_message" : "unavailable");
      expect(b.log.rpc).toEqual([]);
    }
  });
  it("sem marco, marco de outro dia ou recusado pela política ⇒ registra o motivo e NÃO ocupa a chave da ação", async () => {
    const none = bench({ read: async () => reading(null) as never });
    expect(await none.go()).toBe("no_milestone");
    expect(none.log.records).toEqual([["no_milestone", "reader_abstain_not_entry"]]);
    const other = bench({ read: async () => reading("checkout_confirmed") as never });
    expect(await other.go()).toBe("refused");
    const noProof = bench({ read: async () => reading("checkin_confirmed", { milestoneQuote: "frase que ninguém disse" }) as never });
    expect(await noProof.go()).toBe("refused");
    for (const b of [none, other, noProof]) expect([b.log.rpc, b.log.applied]).toEqual([[], []]);
  });
  it("a mesma mensagem lida duas vezes ⇒ uma baixa só", async () => {
    const b = bench();
    expect(await b.go()).toBe("applied");
    expect(await b.go()).toBe("not_applied");
    expect(b.log.applied).toEqual(["checkin_done"]);
  });
  it("falha do leitor, do executor, do registro ou do prazo nunca lança nem baixa duas vezes", async () => {
    const boom = async () => { throw new Error("x"); };
    const reader = bench({ read: boom });
    expect(await reader.go()).toBe("failed");
    expect([reader.log.rpc, reader.log.records]).toEqual([[], [["failed", "unexpected"]]]);
    expect(await bench({ run: boom }).go()).toBe("failed");
    expect(await bench({ run: async () => ({ status: "error" }) }).go()).toBe("failed");
    expect(await bench({ run: async () => ({ status: "ok", failed: 1 }) }).go()).toBe("failed");
    expect(await bench({ record: boom }).go()).toBe("failed");
    expect(await bench({ loadState: boom }).go()).toBe("failed");
    const partial = bench({ run: async () => ({ status: "done", applied: 1, failed: 1 }) });
    expect([await partial.go(), partial.log.records]).toEqual(["applied", [["applied", "audit_incomplete"]]]);
    // prazo estourado durante a leitura: mesmo com sinal bom, não grava
    let fire = () => {};
    const late = bench({ read: async () => (fire(), reading() as never) });
    expect(await readGuestFacts(REQ, late.ports, { now: () => Date.parse(NOW), quiet: async () => {}, schedule: (fn) => ((fire = fn), () => {}) })).toBe("failed");
    expect(late.log.rpc).toEqual([]);
  });
  it("sem as etapas de chegada, lê assim mesmo", async () => {
    let steps: unknown = "x";
    const b = bench({
      loadContext: async () => ({ phase: "in_stay", timezone: TZ, checkInAt: null, checkOutAt: null, loadArrivalSteps: async () => { throw new Error("x"); } }),
      read: async (i) => ((steps = i.arrivalSteps), reading() as never),
    });
    expect(await b.go()).toBe("applied");
    expect(steps).toBeNull();
  });
});

describe("teto de leituras por conversa e dia", () => {
  function eventsDb(fail: { select?: boolean; insert?: boolean } = {}) {
    const rows = new Map<string, Record<string, unknown>>();
    const db = {
      from: () => ({
        select: () => ({ in: async (_: string, ids: string[]) => (fail.select ? { data: null, error: { message: "x" } } : { data: ids.filter((i) => rows.has(i)).map((id) => ({ id })), error: null }) }),
        insert: (r: Record<string, unknown>) => {
          const dup = rows.has(String(r.id));
          if (!dup && !fail.insert) rows.set(String(r.id), r);
          const res = { data: null, error: fail.insert ? { code: "x", message: "x" } : dup ? { code: "23505", message: "dup" } : null };
          return Object.assign(Promise.resolve(res), { select: () => Promise.resolve(res) });
        },
      }),
    };
    return { rows, db: db as never, types: () => [...rows.values()].map((r) => r.event_type) };
  }
  it("10 leituras passam; a 11ª não lê e fica registrada uma vez; o dia seguinte recomeça", async () => {
    const e = eventsDb();
    for (let i = 0; i < SILENT_READS_PER_DAY; i++) expect(await claimDailyRead(e.db, TURN, "2026-11-10")).toBe("claimed");
    expect(e.types().filter((t) => t === SILENT_READ_EVENT)).toHaveLength(10);
    expect(await claimDailyRead(e.db, TURN, "2026-11-10")).toBe("limit");
    expect(await claimDailyRead(e.db, TURN, "2026-11-10")).toBe("limit");
    expect(e.types().filter((t) => t === SILENT_LIMIT_EVENT)).toHaveLength(1);
    expect(e.rows.has(eventIdOf(SILENT_LIMIT_EVENT, `${TURN.conversationId}:2026-11-10`))).toBe(true);
    expect(await claimDailyRead(e.db, TURN, "2026-11-11")).toBe("claimed");
    expect(await claimDailyRead(e.db, { ...TURN, conversationId: "outra" } as never, "2026-11-10")).toBe("claimed");
  });
  it("leituras simultâneas disputam as vagas sem passar do teto", async () => {
    const e = eventsDb();
    const r = await Promise.all(Array.from({ length: 14 }, () => claimDailyRead(e.db, TURN, "2026-11-10")));
    expect(r.filter((x) => x === "claimed")).toHaveLength(10);
  });
  it("contagem ou reserva da vaga falhou ⇒ não lê, e não chama isso de teto", async () => {
    expect(await claimDailyRead(eventsDb({ select: true }).db, TURN, "2026-11-10")).toBe("unavailable");
    const e = eventsDb({ insert: true });
    expect(await claimDailyRead(e.db, TURN, "2026-11-10")).toBe("unavailable");
    expect(e.types()).toEqual([]);
  });
});

describe("baixa condicional no painel (`onlyIfPending`)", () => {
  /** Banco com UMA linha do card, que a equipe pode concluir entre a leitura e a escrita da IA. */
  function cardDb(row: Record<string, unknown> | null, race?: () => void) {
    const h = { row, writes: [] as string[] };
    const db = {
      from(table: string) {
        const f: Record<string, unknown> = {};
        let op = "select";
        let body: Record<string, unknown> = {};
        const q: Record<string, unknown> = {};
        const chain = () => q;
        const run = () => {
          if (table !== "guest_arrival_status") return { data: [], error: null };
          if (op === "select") {
            const data = h.row ? [{ ...h.row }] : [];
            return { data, error: null };
          }
          race?.();
          race = undefined;
          if (op === "insert") {
            if (h.row) return { data: null, error: { code: "23505", message: "dup" } };
            h.row = { ...body };
          } else if (op === "update") {
            const hit = h.row && Object.entries(f).every(([k, v]) => !(k in h.row!) || h.row![k] === v);
            if (!hit) return { data: [], error: null };
            Object.assign(h.row!, body);
          } else if (body.kind === "checkin") h.row = { ...h.row, ...body };
          h.writes.push(op);
          return { data: [{ id: "k" }], error: null };
        };
        Object.assign(q, {
          select: chain, or: chain, in: chain, limit: chain, order: chain, neq: chain, not: chain, gte: chain, lte: chain,
          eq: (k: string, v: unknown) => ((f[k] = v), q),
          is: (k: string, v: unknown) => ((f[k] = v), q),
          maybeSingle: async () => ({ data: { property_id: "p1", checkin_date: "2026-11-10", checkout_date: "2099-11-13" }, error: null }),
          update: (b: Record<string, unknown>) => ((op = "update"), (body = b), q),
          insert: (b: Record<string, unknown>) => ((op = "insert"), (body = b), q),
          upsert: (b: Record<string, unknown>) => ((op = "upsert"), (body = b), q),
          then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve().then(run).then(res, rej),
        });
        return q;
      },
    };
    return { h, db: db as never };
  }
  const go = (db: never) => runAdvanceArrival(db, { reservationId: "r1", from: "checkin" } as never, { origin: "ai", onlyIfPending: true, skipPropertyLock: true } as never) as Promise<{ alreadyDone?: boolean }>;
  const base = { kind: "checkin", reservation_id: "r1", status: "pending", done_at: null, note: null };
  it("card pendente ou sem linha ⇒ baixa", async () => {
    for (const row of [{ ...base }, null]) {
      const c = cardDb(row);
      expect((await go(c.db)).alreadyDone).toBeFalsy();
      expect(c.h.row).toMatchObject({ status: "done" });
    }
  });
  it("a equipe baixa entre a leitura e a escrita ⇒ a IA não reescreve", async () => {
    const c = cardDb({ ...base }, () => Object.assign(c.h.row!, { status: "done", done_at: "2026-11-10T18:59:59Z", note: "Confirmado pela equipe" }));
    expect((await go(c.db)).alreadyDone).toBe(true);
    expect([c.h.row, c.h.writes]).toMatchObject([{ note: "Confirmado pela equipe", done_at: "2026-11-10T18:59:59Z" }, []]);
    const fresh = cardDb(null, () => (fresh.h.row = { ...base, status: "done", done_at: "z" }));
    expect((await go(fresh.db)).alreadyDone).toBe(true);
    expect(fresh.h.writes).toEqual([]);
  });
});

describe("fronteiras", () => {
  const src = (f: string) => readFileSync(f, "utf8");
  it("no Airbnb, só lê quando a pausa é da equipe; anúncio com a IA desligada nunca lê, e o turno da IA não começa", () => {
    const block = src("src/lib/channex-messages.server.ts").match(/if \(humanInControl\) \{[\s\S]*?\n {2}\}\n/)![0];
    expect(block).toContain("if (listing.airbnb_ai_enabled && aiPaused) {");
    expect(block).toMatch(/readGuestFactsInSilence\(admin[\s\S]*\n {4}\}\n {4}return;/);
    expect(block).not.toMatch(/AiTurn|deliverTo|push/i);
  });
  it("a leitura não tem caminho para responder, abrir turno ou chamado, mudar a conversa ou avisar", () => {
    const code = src("src/lib/guest-silent-facts.server.ts").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    expect(code).not.toMatch(/\.(insert|update|upsert|delete|rpc)\(/);
    expect(code).not.toMatch(/handoff-alert|handoff\.server|push|requestGuestAiReply|AiTurn|incidents|deliverTo/);
    // M7.5.39: a única gravação própria é a linha de auditoria do card, e só na segunda leitura.
    expect(code.split("export async function rereadEntry(")[0]).not.toContain("recordOpsNoAdvance");
  });
});
