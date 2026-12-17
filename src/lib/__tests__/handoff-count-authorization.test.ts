import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ScreenContext } from "@/lib/screen-routine";

const OWNER = "a0000000-0000-4000-8000-000000000001";
const MEMBER = "a0000000-0000-4000-8000-000000000002";
const PROPERTY = "a0000000-0000-4000-8000-000000000003";
const CONVERSATION = "a0000000-0000-4000-8000-000000000004";
const OTHER = "b0000000-0000-4000-8000-000000000001";
const state = vi.hoisted(() => ({
  scope: vi.fn(), feature: vi.fn(), granted: false,
  tables: [] as string[], filters: [] as Array<[string, unknown]>,
  permissionCalls: [] as Array<Record<string, unknown>>,
}));

vi.mock("@tanstack/react-start", () => ({
  createServerOnlyFn: <T,>(fn: T) => fn,
  createServerFn: () => {
    const chain = {
      middleware: () => chain, inputValidator: () => chain,
      handler: (fn: unknown) => fn,
    };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/account-scope.server", () => ({ resolveAuthorizedAccountOwnerId: state.scope }));
vi.mock("@/lib/plan-guard.server", () => ({ assertFeature: state.feature }));

// The real member guard uses this RPC; a denied member still has property access.
const db = {
  rpc: async (_name: string, args: Record<string, unknown>) => {
    state.permissionCalls.push(args);
    return { data: state.granted, error: null };
  },
  from: (table: string) => {
    state.tables.push(table);
    const result = table === "properties"
      ? { data: [{ id: PROPERTY }], count: 1, error: null }
      : { data: [{ id: CONVERSATION }], count: 1, error: null };
    const chain = {
      select: () => chain,
      eq: (key: string, value: unknown) => { state.filters.push([key, value]); return chain; },
      in: (key: string, value: unknown) => { state.filters.push([key, value]); return chain; },
      limit: () => chain,
      then: (resolve: (value: typeof result) => unknown) => Promise.resolve(result).then(resolve),
    };
    return chain;
  },
};
const context = (userId: string): ScreenContext => ({ supabase: db as unknown as ScreenContext["supabase"], userId });
const { runCountPendingHandoffs } = await import("@/lib/handoff.functions");
const { runCountHandoffQueues } = await import("@/lib/atendimento.functions");

beforeEach(() => {
  state.scope.mockReset().mockResolvedValue(OWNER);
  state.feature.mockReset().mockResolvedValue(undefined);
  state.granted = false;
  state.tables = [];
  state.filters = [];
  state.permissionCalls = [];
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

const counters = [
  { name: "pending dock", run: runCountPendingHandoffs, empty: { count: 0, ids: [] } },
  { name: "all queues", run: runCountHandoffQueues, empty: { mine: 0, human: 0, ai: 0, resolved: 0 } },
];

for (const counter of counters) {
  describe(counter.name, () => {
    it("denies a property-visible member without chat_view before reading any rows", async () => {
      const result = await counter.run({ accountOwnerId: OWNER }, context(MEMBER));
      expect(result).toMatchObject(counter.empty);
      expect(state.tables).toEqual([]);
      expect(state.permissionCalls).toEqual([{ _user_id: MEMBER, _owner_id: OWNER, _permission: "chat_view" }]);
    });
    it("allows the account owner and retains account/property filters", async () => {
      const result = await counter.run({ accountOwnerId: OWNER }, context(OWNER));
      expect(result).not.toMatchObject(counter.empty);
      expect(state.filters).toContainEqual(["owner_id", OWNER]);
      expect(state.filters).toContainEqual(["property_id", [PROPERTY]]);
      expect(state.feature).toHaveBeenCalledWith(db, OWNER, "humanHandoff", { ownerId: OWNER });
    });
    it("allows an explicitly permitted member", async () => {
      state.granted = true;
      const result = await counter.run({ accountOwnerId: OWNER }, context(MEMBER));
      expect(result).not.toMatchObject(counter.empty);
      expect(state.tables).toContain("property_chat_conversations");
    });
    it("denies when the account plan does not allow Atendimento", async () => {
      state.granted = true;
      state.feature.mockRejectedValue(new Error("Plan unavailable"));
      expect(await counter.run({ accountOwnerId: OWNER }, context(OWNER))).toMatchObject(counter.empty);
      expect(state.tables).toEqual([]);
    });
    it("denies an unauthorized account before checking permission or reading", async () => {
      state.scope.mockRejectedValue(new Error("Account denied"));
      expect(await counter.run({ accountOwnerId: OTHER }, context(MEMBER))).toMatchObject(counter.empty);
      expect(state.tables).toEqual([]);
      expect(state.permissionCalls).toEqual([]);
    });
    it("checks permissions against the resolved account, not the caller's chosen id", async () => {
      expect(await counter.run({ accountOwnerId: OTHER }, context(MEMBER))).toMatchObject(counter.empty);
      expect(state.permissionCalls[0]?.["_owner_id"]).toBe(OWNER);
      expect(state.tables).toEqual([]);
    });
  });
}