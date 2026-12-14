import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/channex-channel-cache.server", () => ({ getChannelCached: vi.fn() }));

import { ensureChannelCohostSettings } from "@/lib/airbnb-accounts.server";

type Call = { method: string; url: string; body: unknown };

function mockChannex(settings: Record<string, unknown> | null) {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: { method?: string; body?: string }) => {
      calls.push({ method: init?.method ?? "GET", url, body: init?.body ? JSON.parse(init.body) : undefined });
      return { ok: true, status: 200, json: async () => ({ data: { attributes: { settings } } }) };
    }),
  );
  return calls;
}

describe("ensureChannelCohostSettings", () => {
  beforeEach(() => {
    process.env["CHANNEX_API_KEY"] = "test-key";
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("turns both flags on when they are off, keeping the other channel settings", async () => {
    const calls = mockChannex({ cohost_payout_calculations: false, allow_payout_update: false, other: 1 });
    await ensureChannelCohostSettings("ch-1");
    const put = calls.find((c) => c.method === "PUT");
    expect(put?.url).toContain("/channels/ch-1");
    expect(put?.body).toEqual({
      channel: { settings: { cohost_payout_calculations: true, allow_payout_update: true, other: 1 } },
    });
  });

  it("does nothing when both flags are already on", async () => {
    const calls = mockChannex({ cohost_payout_calculations: true, allow_payout_update: true });
    await ensureChannelCohostSettings("ch-1");
    expect(calls.some((c) => c.method === "PUT")).toBe(false);
  });

  it("never throws when Channex fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) })));
    await expect(ensureChannelCohostSettings("ch-1")).resolves.toBeUndefined();
  });
});
