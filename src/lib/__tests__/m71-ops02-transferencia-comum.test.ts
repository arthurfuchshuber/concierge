/** M7.1-OPS-02, etapa 2: a transferência comum aos dois canais (fila e push) não esconde falha nem perde dado do canal. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  alert: null as unknown,
  alertError: null as Error | null,
  push: null as Record<string, unknown> | null,
  pushResult: { sent: 1, failed: 2 } as unknown,
  pushError: null as Error | null,
}));

vi.mock("@/lib/handoff-alert", () => ({
  applyHandoffAlert: async (_: unknown, input: { reason: string; urgency: string | null }) => {
    h.alert = input;
    if (h.alertError) throw h.alertError;
    return { push: true, reason: input.reason, urgency: "high", persistence: "gravado" };
  },
}));
vi.mock("@/lib/handoff.server", () => ({
  getPropertyNotifiableUsers: async () => ["ana", "bia"],
  sendHandoffPush: async (_: unknown, p: Record<string, unknown>) => {
    h.push = p;
    if (h.pushError) throw h.pushError;
    return h.pushResult;
  },
}));

const { alertTeam } = await import("@/lib/guest-turn-handoff.server");
const { notifyGuideHandoff } = await import("@/lib/guide-turn.server");

const base = {
  conversationId: "c1",
  property: { id: "p1", name: "Casa" },
  reason: "Falta a senha.",
  urgency: "normal",
  guestMessage: "Oi",
  guest: async () => ({ name: "Hóspede", checkinDate: "2030-01-01" }),
  notifiedUserIds: ["ana"],
  pushFailureLog: "push falhou",
};

beforeEach(() => {
  Object.assign(h, { alert: null, alertError: null, push: null, pushError: null });
  vi.spyOn(console, "error")
    .mockReset()
    .mockImplementation(() => {});
});

describe("transferência comum", () => {
  it("grava com a opção do canal, avisa quem falta e conta o que falhou", async () => {
    const out = await alertTeam({}, { ...base, keepAssigned: true });
    const asked = { conversationId: "c1", reason: "Falta a senha.", urgency: "normal" };
    expect(h.alert).toEqual({ ...asked, excludeAssigned: true });
    expect(h.push).toMatchObject({ userIds: ["bia"], urgency: "high", checkinDate: "2030-01-01" });
    expect(out.pushAttempt).toEqual({ kind: "sent", sent: 1, failed: 2 });
    await alertTeam({}, { ...base, extra: { ai_paused: false } });
    expect(h.alert).toEqual({ ...asked, extra: { ai_paused: false } });
  });

  it("falha do push: a transferência vale, a falha volta para o canal e vai para o log", async () => {
    h.pushError = new Error("push fora");
    const out = await alertTeam({}, base);
    expect(out.plan.persistence).toBe("gravado");
    expect(out.pushAttempt).toEqual({ kind: "threw" });
    expect(console.error).toHaveBeenCalledWith("push falhou", h.pushError);
  });

  it("falha ao ler o hóspede conta como falha do push", async () => {
    const guest = async () => Promise.reject(new Error("banco fora"));
    expect((await alertTeam({}, { ...base, guest })).pushAttempt).toEqual({ kind: "threw" });
    expect(h.push).toBeNull();
  });

  it("falha da gravação sobe para o canal, sem push", async () => {
    h.alertError = new Error("banco fora");
    await expect(alertTeam({}, base)).rejects.toThrow("banco fora");
    expect(h.push).toBeNull();
  });
});

describe("chat do guia", () => {
  it("usa o nome que o hóspede informou e a data do acesso ao guia", async () => {
    const chain: Record<string, unknown> = {
      maybeSingle: async () => ({ data: { guest_name: "NOME", checkin_date: "2030-02-02" } }),
    };
    for (const m of ["select", "eq", "order", "limit"]) chain[m] = () => chain;
    await notifyGuideHandoff(
      { from: () => chain },
      {
        ai: null,
        prop: { id: "p1", name: "Casa", owner_id: "o1" },
        conversationId: "c1",
        trigger: null,
        guestName: "Nome",
        guestMessage: "Oi",
        notifiedUserIds: [],
      },
      "x",
      null,
    );
    expect(h.push).toMatchObject({ guestName: "Nome", checkinDate: "2030-02-02" });
    expect(h.alert).toMatchObject({ extra: { ai_paused: false } });
  });
});
