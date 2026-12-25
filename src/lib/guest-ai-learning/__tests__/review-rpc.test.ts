import { describe, expect, it, vi } from "vitest";
import { reviewLearningEntry } from "../review-rpc.server";
import type { ScreenContext } from "@/lib/screen-routine";

const input = { id: "l1", action: "approve" as const, note: "nota" };
const args = { p_id: "l1", p_action: "approve", p_note: "nota" };
const ctx = (rpc: unknown) => ({ supabase: { rpc }, userId: "dono" }) as unknown as ScreenContext;

describe("reviewLearningEntry", () => {
  it("na tela decide pela sessão e nunca chama a função interna", async () => {
    const rpc = vi.fn(async () => ({ data: "approved", error: null }));
    const admin = vi.fn();
    expect(await reviewLearningEntry(ctx(rpc), input, admin)).toBe("approved");
    expect(rpc).toHaveBeenCalledWith("guest_ai_learning_review", args);
    expect(admin).not.toHaveBeenCalled();
  });

  it("sem sessão (API) usa a função interna com o titular como autor", async () => {
    const internal = vi.fn(async () => ({ data: "approved", error: null }));
    const rpc = vi.fn(async () => ({ data: null, error: { message: "no_reviewer" } }));
    expect(await reviewLearningEntry(ctx(rpc), input, async () => ({ rpc: internal }))).toBe("approved");
    expect(internal).toHaveBeenCalledWith("internal_guest_ai_learning_review", { p_actor: "dono", ...args });
  });

  it("recusa de autorização na sessão não é contornada, e a da função interna chega a quem chamou", async () => {
    const admin = vi.fn();
    await expect(reviewLearningEntry(ctx(async () => ({ data: null, error: { message: "not_authorized" } })), input, admin)).rejects.toThrow("not_authorized");
    expect(admin).not.toHaveBeenCalled();
    const denied = async () => ({ rpc: async () => ({ data: null, error: { message: "not_authorized" } }) });
    await expect(reviewLearningEntry(ctx(async () => ({ data: null, error: { message: "no_reviewer" } })), input, denied)).rejects.toThrow("not_authorized");
  });
});
