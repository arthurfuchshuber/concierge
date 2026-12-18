import type { SupabaseClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { guideIdentificationShell, hasGuideIdentification } from "../guide-identification.server";

const mocks = vi.hoisted(() => ({ verify: vi.fn(), lookup: vi.fn(), cookie: vi.fn(), header: vi.fn(), tables: [] as string[] }));
vi.mock("@/lib/guest-access.server", () => ({ verifyGuestToken: mocks.verify, lookupReservationByCode: mocks.lookup }));
vi.mock("@tanstack/react-start", () => ({
  createServerOnlyFn: <T,>(fn: T) => fn, createServerFn: () => ({ inputValidator: () => ({ handler: (h: unknown) => h }) }) }));
vi.mock("@tanstack/react-start/server", () => ({ getCookie: mocks.cookie, setCookie: vi.fn(), setResponseHeader: mocks.header }));
vi.mock("@/lib/guide-preview.server", () => ({ verifyGuidePreviewToken: async () => false, issueGuidePreviewProof: async () => null }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {
  from: (table: string) => {
    mocks.tables.push(table);
    if (table !== "properties") throw new Error(`Protected table queried: ${table}`);
    const chain = { select: () => chain, eq: () => chain, maybeSingle: async () => ({ data: {
      id: "property-a", slug: "guide-a", name: "House", require_access_gate: true, access_mode: "public",
      address: "Private address", checkin_instructions: "Private instructions", host_phone: "Private contact",
    }, error: null }) };
    return chain;
  },
} }));

function adminWithLog(log: { reservation_code: string } | null, error: unknown = null) {
  const eq = vi.fn(() => chain);
  const chain = { select: () => chain, eq, maybeSingle: async () => ({ data: log, error }) };
  return { admin: { from: () => chain } as unknown as SupabaseClient, eq };
}

beforeEach(() => {
  vi.clearAllMocks(); mocks.tables = [];
  mocks.verify.mockResolvedValue({ p: "property-a", l: "log-a", exp: Date.now() + 60000 });
  mocks.lookup.mockResolvedValue({ ok: true });
});

describe("completed guide identification", () => {
  it("all guide content channels share completed-form authorization and no demo bypass", () => {
    for (const file of ["src/lib/guide.functions.ts", "src/routes/api/public/guide-chat.ts", "src/routes/api/public/guide-chat-upload.ts", "src/routes/api/public/guide-transcribe.ts"]) {
      const source = readFileSync(file, "utf8");
      expect(source).toContain("hasGuideIdentification");
      expect(source).toContain("guideIdentificationCookie(prop.id)");
      expect(source).not.toContain("body.demo");
      expect(source).not.toContain("data.demo");
    }
  });
  it("missing proof never queries a form or reservation", async () => {
    const { admin } = adminWithLog(null);
    expect(await hasGuideIdentification(admin, "property-a", "guide-a", null)).toBe(false);
    expect(mocks.verify).not.toHaveBeenCalled(); expect(mocks.lookup).not.toHaveBeenCalled();
  });
  it.each([null, { p: "property-b", l: "log-a", exp: Date.now() + 60000 }, { p: "property-a", l: "log-a", exp: 0 }])("rejects forged, foreign, or expired proof %j", async (proof) => {
    mocks.verify.mockResolvedValue(proof);
    expect(await hasGuideIdentification(adminWithLog(null).admin, "property-a", "guide-a", "proof")).toBe(false);
    expect(mocks.lookup).not.toHaveBeenCalled();
  });
  it("requires the saved form in the same property", async () => {
    const { admin, eq } = adminWithLog(null);
    expect(await hasGuideIdentification(admin, "property-a", "guide-a", "proof")).toBe(false);
    expect(eq).toHaveBeenCalledWith("id", "log-a"); expect(eq).toHaveBeenCalledWith("property_id", "property-a");
  });
  it("database errors deny access", async () => {
    expect(await hasGuideIdentification(adminWithLog({ reservation_code: "ABC" }, { message: "unavailable" }).admin, "property-a", "guide-a", "proof")).toBe(false);
  });
  it("cancelled or no-show stays no longer unlock the guide", async () => {
    mocks.lookup.mockResolvedValue({ ok: false, reason: "no_show" });
    expect(await hasGuideIdentification(adminWithLog({ reservation_code: "ABC" }).admin, "property-a", "guide-a", "proof")).toBe(false);
  });
  it("a valid completed form with an eligible reservation unlocks content", async () => {
    expect(await hasGuideIdentification(adminWithLog({ reservation_code: "ABC" }).admin, "property-a", "guide-a", "proof")).toBe(true);
    expect(mocks.lookup).toHaveBeenCalledWith("guide-a", "property-a", "ABC");
  });
  it("the identification shell never includes private instructions, address, or contact", () => {
    const shell = guideIdentificationShell({ id: "property-a", name: "House", address: "Private", checkin_instructions: "Secret", host_phone: "123", owner_id: "owner" });
    expect(shell["name"]).toBe("House");
    for (const key of ["address", "checkin_instructions", "host_phone", "owner_id"]) expect(shell).not.toHaveProperty(key);
  });
  it("the public handler returns no child content or secrets before identification, even with a demo flag", async () => {
    const { getPublicGuide } = await import("../guide.functions");
    const handler = getPublicGuide as unknown as (input: { data: { slug: string; demo: boolean } }) => Promise<Record<string, unknown>>;
    mocks.cookie.mockReturnValue(undefined);
    const result = await handler({ data: { slug: "guide-a", demo: true } });
    expect(result["status"]).toBe("ok");
    for (const key of ["manual", "recommendations", "emergency", "faqs", "checkout", "cityReferences"]) expect(result[key]).toEqual([]);
    expect(result["property"]).not.toHaveProperty("address");
    expect(result["property"]).not.toHaveProperty("checkin_instructions");
    expect(result["property"]).toMatchObject({ wifi_password: null, lock_code: null, gate_code: null, identificationRequired: true });
    expect(mocks.tables).toEqual(["properties"]);
    expect(mocks.header).toHaveBeenCalledWith("Cache-Control", "no-store");
  });
  it("never exposes an unauthenticated reservation date-match oracle", async () => {
    const guideAccess = await import("../guide-access.functions");
    expect("checkReservationBySlug" in guideAccess).toBe(false);
  });
});