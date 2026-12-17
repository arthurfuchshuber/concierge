import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  serverOnly: new Set<unknown>(), enforce: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({
  createServerOnlyFn: <T,>(fn: T): T => { state.serverOnly.add(fn); return fn; },
  createServerFn: () => {
    const chain = {
      middleware: () => chain, inputValidator: () => chain,
      handler: (fn: unknown) => fn,
    };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/permissions/permission.enforce.server", () => ({ enforce: state.enforce }));

const { runSyncClicksignDocuments, runGetClicksignDocumentFile } = await import("@/lib/clicksign.functions");

beforeEach(() => { state.enforce.mockReset(); });

describe("ClickSign server-only helpers", () => {
  it("keeps synchronization behind the framework server-only boundary", () => {
    expect(state.serverOnly.has(runSyncClicksignDocuments)).toBe(true);
  });
  it("keeps file retrieval behind the framework server-only boundary", () => {
    expect(state.serverOnly.has(runGetClicksignDocumentFile)).toBe(true);
  });
  it("still denies synchronization before touching credentials when permission fails", async () => {
    state.enforce.mockRejectedValue(new Error("Access denied"));
    const from = vi.fn();
    await expect(runSyncClicksignDocuments({ overwriteContractStart: false }, {
      userId: "owner", supabase: { from },
    })).rejects.toThrow("Access denied");
    expect(state.enforce).toHaveBeenCalledWith("owner", "integracoes.write", {});
    expect(from).not.toHaveBeenCalled();
  });
  it("still checks document and account before retrieving any file", async () => {
    const eq = vi.fn();
    const chain = {
      select: () => chain,
      eq: (key: string, value: string) => { eq(key, value); return chain; },
      maybeSingle: async () => ({ data: null, error: null }),
    };
    const from = vi.fn(() => chain);
    await expect(runGetClicksignDocumentFile({ id: "document" }, {
      userId: "owner", supabase: { from },
    })).rejects.toThrow("Documento não encontrado.");
    expect(from).toHaveBeenCalledWith("clicksign_documents");
    expect(eq).toHaveBeenCalledWith("id", "document");
    expect(eq).toHaveBeenCalledWith("account_owner_id", "owner");
  });
});