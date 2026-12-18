import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const maybeSingle = vi.fn().mockResolvedValue({ data: null, error: null });
  const createUser = vi.fn();
  return { maybeSingle, createUser };
});

vi.mock("@tanstack/react-start", () => ({
  createServerOnlyFn: <T,>(fn: T) => fn,
  createServerFn: () => ({
    inputValidator: () => ({ handler: (handler: unknown) => handler }),
  }),
}));
vi.mock("@tanstack/react-start/server", () => ({ getCookie: vi.fn(), setCookie: vi.fn(), setResponseHeader: vi.fn() }));
vi.mock("@/lib/guide-preview.server", () => ({ verifyGuidePreviewToken: async () => false, issueGuidePreviewProof: async () => null }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    auth: { admin: { createUser: mocks.createUser } },
    from: () => {
      const builder = {
        select: () => builder,
        eq: () => builder,
        maybeSingle: mocks.maybeSingle,
      };
      return builder;
    },
  },
}));

describe("public guide reads never provision deleted demonstration accounts", () => {
  it("returns not_found for a deleted guide without creating an auth user", async () => {
    const { getPublicGuide } = await import("@/lib/guide.functions");
    const handler = getPublicGuide as unknown as (input: { data: { slug: string } }) => Promise<unknown>;
    const result = await handler({ data: { slug: "removed-guide" } });
    expect(result).toEqual({ status: "not_found" });
    expect(mocks.maybeSingle).toHaveBeenCalledTimes(2);
    expect(mocks.createUser).not.toHaveBeenCalled();
  });
});