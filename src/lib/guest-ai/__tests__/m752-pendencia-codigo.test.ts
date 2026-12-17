/**
 * M7.5.2 ACCESS-METHOD, ajuste 4 (parecer do GPT, 17/12/2026): entrada autônoma sem código cadastrado a até 24 h do
 * check-in ⇒ UMA pendência para a equipe, idempotente por reserva, sem handoff. Oráculo:
 *  1. política pura: só `autonomous_unconfigured`, vetos (sem reserva, cancelada/no-show, fora da pré-estadia, sem
 *     horário, mais de 24 h antes), prazo = data local do check-in;
 *  2. executor: off/piloto/sombra não escrevem; `live` escreve pela porta;
 *  3. escrita: idempotente por reserva + título em qualquer estado; falha de leitura não cria;
 *  4. o turno chama a pendência com ou sem decisão do modelo e nunca a transforma em handoff.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { ACCESS_SETUP_TITLE, evaluateAccessSetupPending } from "@/lib/guest-ai/ops/access-setup";
import { runAccessSetupPending } from "@/lib/guest-ai/ops/executor.server";
import { writeAccessSetupTask } from "@/lib/guest-ai-access-setup-task.server";
import type { AccessMethodResolution } from "@/lib/guest-ai/data/credentials.server";

const UNCONF: AccessMethodResolution = {
  method: "autonomous_unconfigured",
  configuration: "unconfigured",
  source: "official",
  officialCategory: "smartlock",
  conflict: null,
} as never;
const CHECKIN = "2026-12-18T18:00:00.000Z"; // 15:00 em São Paulo
const STAY = { reservationId: "r1", status: "confirmed", checkInAt: CHECKIN, timezone: "America/Sao_Paulo" };
const H = 3600_000;
const at = (hoursBefore: number) => Date.parse(CHECKIN) - hoursBefore * H;

describe("1) política pura", () => {
  it("23 h antes do check-in: pendência com prazo na data local do check-in", () => {
    const r = evaluateAccessSetupPending({ access: UNCONF, phase: "pre_stay", stay: STAY, nowMs: at(23) });
    expect(r).toEqual({ ok: true, task: expect.objectContaining({ reservationId: "r1", dueDate: "2026-12-18", title: ACCESS_SETUP_TITLE }) });
    if (r.ok) expect(r.task.description).not.toMatch(/\d{4,}|senha/i);
  });
  it("exatamente 24 h antes entra; 24 h e 1 min antes ainda não", () => {
    expect(evaluateAccessSetupPending({ access: UNCONF, phase: "pre_stay", stay: STAY, nowMs: at(24) }).ok).toBe(true);
    expect(evaluateAccessSetupPending({ access: UNCONF, phase: "pre_stay", stay: STAY, nowMs: at(24 + 1 / 60) })).toEqual({ ok: false, code: "too_early" });
  });
  it("hóspede atrasado (depois do horário, ainda pré-estadia) continua gerando", () => {
    expect(evaluateAccessSetupPending({ access: UNCONF, phase: "pre_stay", stay: STAY, nowMs: at(-2) }).ok).toBe(true);
  });
  it.each([
    ["autonomous", "not_unconfigured"],
    ["in_person", "not_unconfigured"],
    ["unknown", "not_unconfigured"],
  ] as const)("método %s ⇒ %s", (method, code) => {
    expect(evaluateAccessSetupPending({ access: { ...UNCONF, method } as never, phase: "pre_stay", stay: STAY, nowMs: at(1) })).toEqual({ ok: false, code });
  });
  it("sem detalhe de método ⇒ não gera", () => {
    expect(evaluateAccessSetupPending({ access: null, phase: "pre_stay", stay: STAY, nowMs: at(1) })).toEqual({ ok: false, code: "not_unconfigured" });
  });
  it.each([
    [{ stay: null }, "no_reservation"],
    [{ stay: { ...STAY, status: "cancelled" } }, "reservation_not_active"],
    [{ stay: { ...STAY, status: "no_show" } }, "reservation_not_active"],
    [{ stay: { ...STAY, status: null } }, "reservation_not_active"],
    [{ phase: "in_stay" }, "not_pre_stay"],
    [{ phase: "post_checkout" }, "not_pre_stay"],
    [{ phase: "inquiry" }, "not_pre_stay"],
    [{ stay: { ...STAY, checkInAt: null } }, "no_checkin_time"],
  ] as const)("veto %j ⇒ %s", (patch, code) => {
    const input = { access: UNCONF, phase: "pre_stay" as const, stay: STAY as typeof STAY | null, nowMs: at(1), ...(patch as object) };
    expect(evaluateAccessSetupPending(input as never)).toEqual({ ok: false, code });
  });
});

const TURN = { tenantId: "acc", propertyId: "p1", conversationId: "c", messageId: "m" } as never;

describe("2) executor (modo dos bastidores)", () => {
  const input = { turn: TURN, access: UNCONF, phase: "pre_stay" as const, stay: STAY, nowMs: at(1) };
  it("off não lê nem escreve", async () => {
    const write = vi.fn();
    expect(await runAccessSetupPending(input, { env: { GUEST_AI_OPS_MODE: "off" }, write })).toEqual({ status: "off" });
    expect(write).not.toHaveBeenCalled();
  });
  it("sombra avalia e não escreve", async () => {
    const write = vi.fn();
    expect(await runAccessSetupPending(input, { env: { GUEST_AI_OPS_MODE: "shadow" }, write })).toEqual({ status: "shadow" });
    expect(write).not.toHaveBeenCalled();
  });
  it("live escreve pela porta com a conta e o imóvel do turno", async () => {
    const write = vi.fn(async () => ({ ok: true as const, status: "created" as const }));
    const r = await runAccessSetupPending(input, { env: { GUEST_AI_OPS_MODE: "live" }, write });
    expect(r).toEqual({ status: "written", result: { ok: true, status: "created" } });
    expect(write).toHaveBeenCalledWith({ accountOwnerId: "acc", propertyId: "p1", task: expect.objectContaining({ reservationId: "r1" }) });
  });
  it("live com veto não escreve", async () => {
    const write = vi.fn();
    const r = await runAccessSetupPending({ ...input, nowMs: at(30) }, { env: { GUEST_AI_OPS_MODE: "live" }, write });
    expect(r).toEqual({ status: "refused", code: "too_early" });
    expect(write).not.toHaveBeenCalled();
  });
  it("porta que lança vira erro, nunca exceção", async () => {
    const write = vi.fn(async () => {
      throw new Error("x");
    });
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(await runAccessSetupPending(input, { env: { GUEST_AI_OPS_MODE: "live" }, write })).toEqual({ status: "error" });
    } finally {
      err.mockRestore();
    }
  });
});

describe("3) escrita idempotente", () => {
  function db(opts: { existing?: unknown[]; readError?: boolean; insertError?: boolean } = {}) {
    const filters: Array<[string, unknown]> = [];
    const inserts: unknown[] = [];
    const q = {
      select: () => q,
      eq: (k: string, v: unknown) => (filters.push([k, v]), q),
      limit: async () => ({ data: opts.readError ? null : (opts.existing ?? []), error: opts.readError ? { message: "x" } : null }),
      insert: async (row: unknown) => (inserts.push(row), { error: opts.insertError ? { message: "x" } : null }),
    };
    return { filters, inserts, client: { from: (t: string) => (expect(t).toBe("tasks"), q) } };
  }
  const req = { accountOwnerId: "acc", propertyId: "p1", task: { reservationId: "r1", dueDate: "2026-12-18", title: ACCESS_SETUP_TITLE, description: "d" } };
  it("cria uma pendência alta, presa à reserva, fora do checklist da limpeza", async () => {
    const d = db();
    expect(await writeAccessSetupTask(req, { db: d.client })).toEqual({ ok: true, status: "created" });
    expect(d.filters).toEqual([["account_owner_id", "acc"], ["property_id", "p1"], ["reservation_id", "r1"], ["title", ACCESS_SETUP_TITLE]]);
    expect(d.inserts).toEqual([
      expect.objectContaining({ reservation_id: "r1", priority: "high", category: "other", due_date: "2026-12-18", show_in_cleaning: false, created_by: null }),
    ]);
  });
  it("já existe para a reserva (pendente, feita ou cancelada; o filtro não olha o estado) ⇒ exists, não cria", async () => {
    const d = db({ existing: [{ id: "t1" }] });
    expect(await writeAccessSetupTask(req, { db: d.client })).toEqual({ ok: true, status: "exists" });
    expect(d.inserts).toEqual([]);
    expect(d.filters.map(([k]) => k)).not.toContain("status");
  });
  it("falha de leitura não cria (fail-closed); falha de gravação vira código", async () => {
    const a = db({ readError: true });
    expect(await writeAccessSetupTask(req, { db: a.client })).toEqual({ ok: false, code: "read_failed" });
    expect(a.inserts).toEqual([]);
    expect(await writeAccessSetupTask(req, { db: db({ insertError: true }).client })).toEqual({ ok: false, code: "insert_failed" });
  });
});

describe("4) ligação no turno", () => {
  const src = readFileSync("src/lib/guest-ai/turn/generate.server.ts", "utf8");
  it("a pendência roda fora do ramo da decisão do modelo e antes do registro de não avanço", () => {
    const call = src.indexOf("await accessSetup({ turn, access");
    const record = src.indexOf("// Nenhum sinal chegou à política");
    const decisionElse = src.lastIndexOf("await runReaderFallback();", call);
    expect(call).toBeGreaterThan(decisionElse);
    expect(call).toBeLessThan(record);
  });
  it("não vira handoff nem mexe na resposta ao hóspede", () => {
    const block = src
      .slice(src.indexOf("// M7.5.2: entrada autônoma sem código"), src.indexOf("// Nenhum sinal chegou à política"))
      .split("\n")
      .filter((l) => !l.trim().startsWith("//"))
      .join("\n");
    expect(block).not.toMatch(/handoff|reply|send|decided\s*=/i);
  });
  it("a escrita mora fora de src/lib/guest-ai (módulo somente leitura)", () => {
    const pol = readFileSync("src/lib/guest-ai/ops/access-setup.ts", "utf8");
    expect(pol).not.toMatch(/supabase|from\(/);
    expect(readFileSync("src/lib/guest-ai/ops/executor.server.ts", "utf8")).toContain('await import("@/lib/guest-ai-access-setup-task.server")');
  });
});
