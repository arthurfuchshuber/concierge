/**
 * M7.5.107 (29/12/2026) · defeito pequeno contado por quem está saindo vira pendência, em vez de se perder.
 */
import { describe, expect, it } from "vitest";
import { evaluateDeferredMaintenance, type DeferredMaintenanceInput } from "@/lib/guest-ai/ops/deferred-maintenance";
import { runDeferredMaintenance, type DeferredMaintenanceRunInput, type DeferredMaintenanceTrace } from "@/lib/guest-ai/ops/executor.server";
import { writeDeferredMaintenanceTask } from "@/lib/guest-ai-maintenance-task.server";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import type { OpsState } from "@/lib/guest-ai/data/ops-state.server";

const TEXT = "Já saímos. As pilhas do controle estão fracas";
const signal = { item: "pilhas do controle fracas", evidence: ["hist:guest:h1"], quote: "As pilhas do controle estão fracas" };
const entries = [{ ref: "hist:guest:h1", messageId: "m1", speaker: "guest" as const, text: TEXT, at: "2026-12-28T09:24:40Z" }];
const reservation = { id: "r1", status: "confirmed", checkinDate: "2026-12-26", checkoutDate: "2026-12-28" };
const input = (over: Partial<DeferredMaintenanceInput> = {}): DeferredMaintenanceInput => ({
  signal, handoffUrgency: null, phase: "post_checkout", today: "2026-12-28", reservation, history: entries, ...over,
});
const IN_CLEANING = "Verificar no próximo checkout: Pilhas do controle fracas";
const NOW = "Verificar no imóvel: Pilhas do controle fracas";

function fakeDb(cards: { data: unknown; error: unknown }, existing: Array<{ title: string }> = []) {
  const inserted: Array<Record<string, unknown>> = [];
  const reads: string[] = [];
  const from = (table: string) => {
    reads.push(table);
    const q = {
      select: () => q,
      eq: () => q,
      like: () => Promise.resolve({ data: existing, error: null }),
      insert: (row: Record<string, unknown>) => (inserted.push(row), Promise.resolve({ error: null })),
      then: (ok: (v: unknown) => unknown) => Promise.resolve(cards).then(ok),
    };
    return q;
  };
  return { db: { from }, inserted, reads };
}
async function write(cards: { data: unknown; error: unknown }, existing: Array<{ title: string }> = [], over: Partial<DeferredMaintenanceInput> = {}) {
  const ev = evaluateDeferredMaintenance(input(over));
  if (!ev.ok) throw new Error(ev.code);
  const f = fakeDb(cards, existing);
  return { ...f, r: await writeDeferredMaintenanceTask({ accountOwnerId: "o1", propertyId: "p1", task: ev.task }, { db: f.db }) };
}

describe("onde a pendência entra", () => {
  it.each([["cartão sem conclusão", [{ concluded_at: null }]], ["sem cartão ainda", []]])("limpeza daquela saída aberta (%s) ⇒ entra nela", async (_, data) => {
    const { inserted } = await write({ data, error: null });
    expect(inserted).toMatchObject([{ title: IN_CLEANING, due_date: "2026-12-28", show_in_cleaning: true, priority: "low", reservation_id: "r1" }]);
  });
  it("limpeza já concluída ⇒ pendência de hoje, baixa, fora do checklist", async () => {
    const { inserted } = await write({ data: [{ concluded_at: "2026-12-28T22:24:35Z" }], error: null }, [], { today: "2026-12-29" });
    expect(inserted).toMatchObject([{ title: NOW, due_date: "2026-12-29", show_in_cleaning: false, priority: "low", category: "maintenance", reservation_id: "r1" }]);
  });
  it("sem conseguir ler a limpeza ⇒ pendência de hoje, à vista", async () => {
    expect((await write({ data: null, error: { code: "x" } })).inserted).toMatchObject([{ title: NOW, show_in_cleaning: false }]);
  });
  it("na estadia nada muda: nem consulta a limpeza", async () => {
    const { inserted, reads } = await write({ data: [{ concluded_at: "2026-12-28T22:24:35Z" }], error: null }, [], { phase: "in_stay" });
    expect(inserted).toMatchObject([{ title: IN_CLEANING, show_in_cleaning: true }]);
    expect(reads).not.toContain("guest_arrival_status");
  });
  it.each([IN_CLEANING, NOW])("o mesmo defeito já pendente (%s) não repete", async (title) => {
    const { r, inserted } = await write({ data: [{ concluded_at: "2026-12-28T22:24:35Z" }], error: null }, [{ title }]);
    expect(r).toEqual({ ok: true, status: "exists" });
    expect(inserted).toEqual([]);
  });
  it("o teto de 5 por reserva soma as duas formas e ignora pendência da equipe", async () => {
    const five = [1, 2, 3].map((n) => ({ title: `Verificar no imóvel: item ${n}` })).concat([4, 5].map((n) => ({ title: `Verificar no próximo checkout: item ${n}` })));
    expect((await write({ data: [], error: null }, five)).r).toEqual({ ok: true, status: "limit_reached" });
    const team = five.slice(1).concat([{ title: "Verificar no estoque" }]);
    expect((await write({ data: [], error: null }, team)).r).toEqual({ ok: true, status: "created" });
  });
});

describe("as travas valem também na saída", () => {
  it.each([
    [{ handoffUrgency: "high" as const }, "urgent_handoff"],
    [{ signal: { ...signal, quote: "o chuveiro queimou" } }, "quote_not_in_message"],
    [{ signal: { ...signal, item: "senha 4521 do cofre" } }, "item_unsafe"],
    [{ reservation: { ...reservation, status: "cancelled" } }, "reservation_not_active"],
    [{ phase: "pre_stay" as const }, "not_in_stay"],
    [{ phase: "inquiry" as const }, "not_in_stay"],
  ])("%o ⇒ %s", (over, code) => {
    expect(evaluateDeferredMaintenance(input(over))).toEqual({ ok: false, code });
  });
});

describe("rastro do desfecho", () => {
  const turn = { propertyId: "p1", tenantId: "o1", conversationId: "c1", messageId: "m1" } as unknown as DeferredMaintenanceRunInput["turn"];
  const state: OpsState = { conversation: null, reservation, cards: null, property: null };
  const run = async (over: Partial<DeferredMaintenanceRunInput["decision"]>, result: unknown = { ok: true, status: "created" }, env = {}) => {
    const seen: DeferredMaintenanceTrace[] = [];
    const tasks: unknown[] = [];
    await runDeferredMaintenance(
      { turn, decision: { handoff: { needed: false, question: null, urgency: null }, deferredMaintenance: signal, ...over }, history: { status: "available", entries } as never, phase: "post_checkout", timezone: "America/Sao_Paulo" },
      { env, now: () => Date.parse("2026-12-29T01:30:00Z"), loadState: async () => state, write: async (q) => (tasks.push(q.task), result as never), record: async (i) => void seen.push(i) },
    );
    return { seen, tasks };
  };
  it.each([
    [{ ok: true, status: "created" }, "created"],
    [{ ok: true, status: "exists" }, "already_exists"],
    [{ ok: true, status: "limit_reached" }, "limit"],
    [{ ok: false, code: "insert_failed" }, "error"],
  ])("%o ⇒ %s", async (result, outcome) => {
    expect((await run({}, result)).seen).toEqual([{ tenantId: "o1", propertyId: "p1", conversationId: "c1", messageId: "m1", phase: "post_checkout", outcome }]);
  });
  it("recusa leva o código, sem o texto do hóspede", async () => {
    const { seen } = await run({ handoff: { needed: true, question: "x", urgency: "high" } });
    expect(seen).toMatchObject([{ outcome: "rejected:urgent_handoff" }]);
    expect(JSON.stringify(seen)).not.toContain("pilhas");
  });
  it("chave desligada também deixa rastro", async () => {
    expect((await run({}, undefined, { GUEST_AI_OPS_MODE: "off" })).seen).toMatchObject([{ outcome: "rejected:off" }]);
  });
  it("declarada fora do formato ⇒ rejected:invalid_signal; sem declaração ⇒ nada", async () => {
    expect((await run({ deferredMaintenance: null, deferredMaintenanceInvalid: true })).seen).toMatchObject([{ outcome: "rejected:invalid_signal" }]);
    expect((await run({ deferredMaintenance: null })).seen).toEqual([]);
  });
  it("hoje é o dia no fuso do imóvel", async () => {
    expect((await run({})).tasks).toMatchObject([{ afterCleaning: { dueDate: "2026-12-28" } }]);
  });
  it("falha ao gravar o rastro não derruba o resultado", async () => {
    const r = await runDeferredMaintenance(
      { turn, decision: { handoff: { needed: false, question: null, urgency: null }, deferredMaintenance: signal }, history: { status: "available", entries } as never, phase: "post_checkout" },
      { env: {}, loadState: async () => state, write: async () => ({ ok: true, status: "created" }), record: () => Promise.reject(new Error("x")) },
    );
    expect(r).toEqual({ status: "written", result: { ok: true, status: "created" } });
  });
});

it("o roteiro diz o que fazer com quem está saindo, e chega a quem já saiu", () => {
  const p = buildSystemPrompt("airbnb", undefined, { phase: "post_checkout" });
  expect(p).toContain("De quem está saindo ou já saiu, agradeça o aviso sem perguntar preferência e declare deferredMaintenance para defeitos menores que não impeçam o uso; o que compromete o uso na próxima estadia ou traz risco deve ser levado à equipe.");
});
