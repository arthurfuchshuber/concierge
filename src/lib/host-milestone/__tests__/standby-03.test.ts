import { beforeEach, describe, expect, it, vi } from "vitest";

const upserts: unknown[] = [];
const applyOpsAction = vi.fn(async () => ({ ok: false, code: "panel_refused" }));

function table(name: string) {
  const data: Record<string, unknown> = {
    property_chat_conversations: { id: "c1", property_id: "p1", reservation_id: "r2" },
    property_reservations: { id: "r2", property_id: "p1", status: "confirmed", checkin_date: "2026-11-14", checkout_date: "2026-11-16" },
    properties: { city: "São Paulo", country: "BR" },
  };
  const rows: Record<string, unknown[]> = {
    guest_arrival_status: [{ reservation_id: "r1", kind: "checkout", status: "pending", done_at: null, manual: false, concluded_at: null }],
  };
  const q: Record<string, unknown> = {};
  const chain = () => q;
  for (const k of ["select", "eq", "is", "in", "order", "limit", "neq"]) q[k] = chain;
  q["maybeSingle"] = async () => ({ data: data[name] ?? null });
  q["upsert"] = async (row: unknown) => { upserts.push(row); return { error: null }; };
  q["then"] = (res: (v: unknown) => unknown) => res({ data: name === "property_reservations" ? [{ id: "r1", checkin_date: "2026-11-10", checkout_date: "2026-11-14" }] : (rows[name] ?? []) });
  return q;
}

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: (n: string) => table(n) } }));
vi.mock("@/lib/guest-ai/ops/executor.server", () => ({ opsMode: () => "live" }));
vi.mock("@/lib/property-timezone", () => ({ propertyTimeZoneOrNull: () => "America/Sao_Paulo" }));
vi.mock("@/lib/guest-ai-ops-apply.server", () => ({ applyOpsAction }));
const chatJson = vi.fn(async (..._: unknown[]): Promise<{ data: unknown }> => ({ data: { milestone: "none", confidence: 0 } }));
vi.mock("@/lib/llm/gateway.server", () => ({ chatJson }));

describe("T-STANDBY-03 · 'Check-in confirmado' com limpeza anterior em aberto", () => {
  beforeEach(() => { upserts.length = 0; applyOpsAction.mockClear(); chatJson.mockClear(); vi.useFakeTimers(); vi.setSystemTime(new Date("2026-11-14T17:00:00Z")); });

  it("grava a nota de standby e o card de check-in continua PENDENTE (nunca done)", async () => {
    const { processHostMilestone } = await import("../host-milestone.server");
    const { HOST_CHECKIN_STANDBY_NOTE } = await import("../standby.server");
    chatJson.mockResolvedValueOnce({ data: { milestone: "checkin_done", confidence: 0.95 } });
    const out = await processHostMilestone({ conversationId: "c1", hostText: "Check-in confirmado.", automated: false });
    expect(out).toBe("standby_cleaning");
    expect(upserts).toEqual([{ property_id: "p1", reservation_id: "r2", kind: "checkin", status: "pending", note: HOST_CHECKIN_STANDBY_NOTE }]);
  });

  it("mensagem automática/programada nunca dá baixa nem entra em standby", async () => {
    const { processHostMilestone } = await import("../host-milestone.server");
    await processHostMilestone({ conversationId: "c1", hostText: "Seu check-in está confirmado!", automated: true });
    expect(upserts).toHaveLength(0);
    expect(applyOpsAction).not.toHaveBeenCalled();
  });

  it.each(["Check-in confirmado.", "Check-in realizado!", "Checkout concluído, obrigado"])("'%s' não dá baixa por si: vale o que a IA entendeu", async (hostText) => {
    const { processHostMilestone } = await import("../host-milestone.server");
    expect(await processHostMilestone({ conversationId: "c1", hostText, automated: false })).toBe("no_milestone");
    expect(chatJson).toHaveBeenCalledTimes(1);
    expect(applyOpsAction).not.toHaveBeenCalled();
  });

  it.each(["Que bom que já se acomodaram, aproveitem!", "Autorizado e liberado, já estão aí dentro né, vi a porta abrir às 14h"])(
    "nenhuma palavra impede a baixa que a IA entendeu: '%s'",
    async (hostText) => {
      const { processHostMilestone } = await import("../host-milestone.server");
      chatJson.mockResolvedValueOnce({ data: { milestone: "checkin_done", confidence: 0.9 } });
      await processHostMilestone({ conversationId: "c1", hostText, automated: false });
      expect(applyOpsAction).toHaveBeenCalledWith({ action: "checkin_done", propertyId: "p1", reservationId: "r2" });
    },
  );

  it("a IA recebe data, hora e datas da estadia; código nunca vai ao modelo", async () => {
    const { processHostMilestone } = await import("../host-milestone.server");
    await processHostMilestone({ conversationId: "c1", hostText: "Check-in confirmado para amanhã, senha 48215", automated: false });
    const sent = JSON.stringify(chatJson.mock.calls[0]);
    expect(sent).toContain("Agora: 2026-11-14 14:00");
    expect(sent).toContain("entrada 2026-11-14, saída 2026-11-16");
    expect(sent).not.toContain("48215");
  });

  it("leitura fora do formato ganha uma nova chamada; nas duas, nada é baixado", async () => {
    const { processHostMilestone } = await import("../host-milestone.server");
    chatJson.mockResolvedValueOnce({ data: null }).mockResolvedValueOnce({ data: { milestone: "checkin_done", confidence: 0.9 } });
    await processHostMilestone({ conversationId: "c1", hostText: "Check-in confirmado.", automated: false });
    expect(applyOpsAction).toHaveBeenCalledTimes(1);
    applyOpsAction.mockClear();
    chatJson.mockResolvedValueOnce({ data: null }).mockResolvedValueOnce({ data: "sim" });
    expect(await processHostMilestone({ conversationId: "c1", hostText: "Check-in confirmado.", automated: false })).toBe("reading_unavailable");
    expect(applyOpsAction).not.toHaveBeenCalled();
  });
});
