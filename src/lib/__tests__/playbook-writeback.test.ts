import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", () => {
  const make = () => {
    const b: Record<string, unknown> = {};
    b.middleware = () => b;
    b.inputValidator = () => b;
    b.handler = () => async () => null;
    return b;
  };
  return { createServerFn: () => make(), createServerOnlyFn: <T,>(fn: T) => fn };
});
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
const pushOrRestore = vi.fn();
vi.mock("@/lib/listing-writeback.server", () => ({ pushOrRestore }));

import { writebackToListing } from "@/lib/playbook.functions";

describe("Dossiê → Airbnb (horários)", () => {
  beforeEach(() => {
    pushOrRestore.mockReset();
    pushOrRestore.mockResolvedValue({ ok: true, sent: ["booking_setting"], errors: [] });
  });
  it("horário de check-in alterado no Dossiê vai ao anúncio", async () => {
    const r = await writebackToListing("p1", { checkin_time: "15:00:00" }, { checkin_time: "14:00" }, "u1");
    expect(pushOrRestore).toHaveBeenCalledWith({ propertyId: "p1", patch: { checkin_time: "14:00" }, userId: "u1", source: "dossie" });
    expect(r).toEqual({ ok: true, errors: [] });
  });
  it("mesmo valor não envia nada (sem loop)", async () => {
    expect(await writebackToListing("p1", { checkout_time: "11:00:00" }, { checkout_time: "11:00" }, "u1")).toBeUndefined();
    expect(pushOrRestore).not.toHaveBeenCalled();
  });
  it("falha do Airbnb não lança", async () => {
    pushOrRestore.mockRejectedValue(new Error("rede"));
    await expect(writebackToListing("p1", { checkout_time: "11:00" }, { checkout_time: "10:00" }, "u1")).resolves.toBeUndefined();
  });
});
