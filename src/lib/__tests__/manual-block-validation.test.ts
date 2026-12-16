import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { parseManualBlockInput } from "@/lib/manual-block-validation";

afterEach(() => vi.restoreAllMocks());

describe("private rejected-block diagnostics", () => {
  it.each(["create", "update"] as const)("never logs caller input for %s", (action) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const schema = z.object({ propertyId: z.string().uuid(), note: z.string().max(2) });
    const input = { propertyId: "private@example.com", note: "secret-token-and-phone" };
    expect(() => parseManualBlockInput(schema, input, action)).toThrow("campo: propertyId");
    expect(log).toHaveBeenCalledWith("[manual-block] invalid input", { action, issueCount: 2 });
    expect(JSON.stringify(log.mock.calls)).not.toContain(input.propertyId);
    expect(JSON.stringify(log.mock.calls)).not.toContain(input.note);
  });
  it("returns valid input without logging", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(parseManualBlockInput(z.object({ note: z.string() }), { note: "valid" }, "create")).toEqual({ note: "valid" });
    expect(log).not.toHaveBeenCalled();
  });
  it("never reflects arbitrary validation paths", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => parseManualBlockInput(z.record(z.string(), z.number()), { "secret@example.com": "bad" }, "create")).toThrow("campo: dados");
  });
});