import { OPEN_STORED_TEXT } from "@/lib/guest-ai/__tests__/helpers/open-stored-text";
import { describe, expect, it, vi } from "vitest";
import { isGuestMemoryUnavailable } from "@/lib/guest-memory/unavailable";
import { createSupabaseGuestMemoryStore, runGuestMemoryCycle } from "@/lib/guest-memory/worker.server";

const env = { GUEST_MEMORY_WORKER: "on" };
const pending = { reservationId: "r1", propertyId: "p1", tenantId: "t1", checkoutDate: "2026-11-14" };
const errors = [
  { code: "42P01", message: "missing relation" },
  { code: "42883", message: "missing function" },
  { code: "PGRST205", message: "missing table" },
  { code: "PGRST202", message: "missing RPC" },
  { message: "relation guest_ai_guest_profiles does not exist" },
  { message: "function guest_ai_pending_stay_memories does not exist" },
  { message: "Could not find the table in the schema cache" },
  { message: "Could not find the function" },
];

function fakeAdmin(failAt: string, error: unknown) {
  const calls: string[] = [];
  const admin = {
    from(table: string) {
      const q: any = {
        select() { return q; }, eq() { return q; }, gte() { return q; },
        in: async () => { calls.push(`read:${table}`); return { data: [{ id: "p1", city: "Foz do Iguaçu", country: "Brasil" }], error: null }; },
        limit: async () => { calls.push(`read:${table}`); return { data: [], error: table === failAt ? error : null }; },
        maybeSingle: async () => {
          calls.push(`read:${table}`);
          return { data: table === "guest_ai_guest_profiles" ? null : {}, error: table === failAt ? error : null };
        },
      };
      return q;
    },
    async rpc(name: string) {
      calls.push(name);
      return { data: name === "guest_ai_pending_stay_memories" ? [{ reservation_id: "r1", property_id: "p1", tenant_id: "t1", checkout_date: "2026-11-14" }] : {}, error: name === failAt ? error : null };
    },
  };
  return { admin, calls };
}

describe("memória não ativada", () => {
  it.each(errors)("detecta relação/função ausente sem depender do texto pessoal: %j", error => {
    expect(isGuestMemoryUnavailable(error)).toBe(true);
  });
  it.each([null, { code: "42501", message: "permission denied" }, new Error("network offline"), { code: "PGRST204", message: "column missing" }])("não mascara outros erros: %j", error => {
    expect(isGuestMemoryUnavailable(error)).toBe(false);
  });
  it.each(["guest_ai_guest_profiles", "guest_ai_guest_identities", "guest_ai_pending_stay_memories", "guest_ai_claim_stay_memory"])("%s ausente termina sem gravar/encerrar fila ou repetir", async target => {
    const { admin, calls } = fakeAdmin(target, { code: "42P01" });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const result = await runGuestMemoryCycle({ store: createSupabaseGuestMemoryStore(admin), env, log: () => undefined });
      expect(result).toMatchObject({ stoppedBy: "not_activated", processed: 0, failed: 0, skipped: 0, costUsd: 0 });
      expect(warn).toHaveBeenCalledTimes(1);
      expect(calls.filter(c => c === target || c === `read:${target}`)).toHaveLength(1);
      expect(calls).not.toContain("guest_ai_finish_stay_memory");
      expect(calls).not.toContain("guest_ai_stay_memory_bind_titular");
      expect(calls).not.toContain("guest_ai_record_stay_summary");
      if (target.startsWith("guest_ai_guest_")) expect(calls.every(c => c.startsWith("read:"))).toBe(true);
    } finally { warn.mockRestore(); }
  });
  it("falha ao ler o fuso dos imóveis não para a fila: vale o horário de Brasília", async () => {
    const { admin } = fakeAdmin("none", null);
    const from = admin.from.bind(admin);
    admin.from = (table: string) => {
      const q = from(table);
      if (table === "properties") q.in = async () => { throw new Error("rede"); };
      return q;
    };
    expect(await createSupabaseGuestMemoryStore(admin).pending(200)).toEqual([{ ...pending, timeZone: null }]);
  });
  it("pending com outro erro continua lançando pending_failed", async () => {
    const { admin } = fakeAdmin("guest_ai_pending_stay_memories", { code: "42501", message: "permission denied" });
    await expect(runGuestMemoryCycle({ store: createSupabaseGuestMemoryStore(admin), env })).rejects.toThrow("pending_failed");
  });
  it("claim com outro erro mantém notClaimed e não sinaliza ausência", async () => {
    const { admin } = fakeAdmin("guest_ai_claim_stay_memory", { code: "42501" });
    expect(await runGuestMemoryCycle({ store: createSupabaseGuestMemoryStore(admin), env, log: () => undefined })).toMatchObject({ stoppedBy: "none", notClaimed: 1, failed: 0 });
  });
  it.each(["bindTitular", "profile", "record", "finish"])("%s ausente não vira falha definitiva e interrompe o lote", async method => {
    const store = {
      pending: vi.fn(async () => [pending, { ...pending, reservationId: "r2" }]),
      claim: vi.fn(async () => ({ kind: "claimed" as const, token: "token", cycle: 1, attempts: 0, aiOn: [] })),
      material: vi.fn(async () => ({ checkinDate: null, checkoutDate: null, checkinTime: null, checkoutTime: null, timeZone: null, checkinCard: null, checkoutCard: null, messages: [] })),
      bindTitular: vi.fn(async () => ({ kind: "bound" as const })),
      storedText: async () => OPEN_STORED_TEXT,
      profile: vi.fn(async () => ({ kind: "ok" as const, memory: { reservationIds: new Set<string>(), notes: [], assessment: {}, stays: [] } })),
      // `titular_mismatch` leva ao encerramento (adiamento), para exercitar o `finish` ausente
      record: vi.fn(async () => (method === "finish" ? ("titular_mismatch" as const) : ("recorded" as const))),
      finish: vi.fn(async () => "finished" as const),
    };
    store[method as "finish"].mockRejectedValueOnce({ code: "PGRST202" });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      expect(await runGuestMemoryCycle({ store, env, log: () => undefined })).toMatchObject({ stoppedBy: "not_activated", failed: 0, skipped: 0 });
      expect(store.claim).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledTimes(1);
      if (method !== "finish") expect(store.finish).not.toHaveBeenCalled();
    } finally { warn.mockRestore(); }
  });
  it.each(["guest_ai_stay_memory_bind_titular", "guest_ai_stay_memory_profile", "guest_ai_record_stay_summary", "guest_ai_finish_stay_memory"])("handler %s preserva erro de ausência", async target => {
    const { admin } = fakeAdmin(target, { code: "42883" });
    const store = createSupabaseGuestMemoryStore(admin);
    const call = target.includes("bind") ? store.bindTitular("r1", "token")
      : target.includes("profile") ? store.profile("r1", "token")
      : target.includes("record") ? store.record({ reservationId: "r1", token: "token", result: {} as never, callSent: true })
      : store.finish("r1", "token", "failed", "llm_timeout", true);
    await expect(call).rejects.toMatchObject({ message: "guest_memory_not_activated" });
  });
  it("handlers devolvem `invalid` para outro erro (nunca confundem com ausência)", async () => {
    const other = fakeAdmin("guest_ai_stay_memory_profile", { code: "42501" });
    expect(await createSupabaseGuestMemoryStore(other.admin).profile("r1", "token")).toEqual({ kind: "invalid" });
    const bind = fakeAdmin("guest_ai_stay_memory_bind_titular", { code: "42501" });
    expect(await createSupabaseGuestMemoryStore(bind.admin).bindTitular("r1", "token")).toEqual({ kind: "invalid" });
  });
});