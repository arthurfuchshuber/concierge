import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { inviteResendDue } from "../invite-resend";

vi.mock("@tanstack/react-router", () => ({ createFileRoute: () => (config: unknown) => config }));
const deletes = vi.hoisted(() => ({ keys: [] as Array<[string, string]>, calls: 0 }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {
  from: () => ({ delete: () => {
    deletes.calls++;
    const chain = { eq: (key: string, value: string) => { deletes.keys.push([key, value]); return chain; } };
    return chain;
  } }),
} }));

describe("security pass 8", () => {
  it("missing browser keys cannot delete a guest notification subscription", async () => {
    const { Route } = await import("@/routes/api/public/guest-push");
    const route = Route as unknown as { server: { handlers: { POST: (input: { request: Request }) => Promise<Response> } } };
    deletes.calls = 0;
    const result = await route.server.handlers.POST({ request: new Request("https://app.example/api/public/guest-push", {
      method: "POST", body: JSON.stringify({ action: "unsubscribe", sessionId: "a-long-enough-but-arbitrary-session", endpoint: "https://fcm.googleapis.com/test" }),
    }) });
    expect(result.status).toBe(400);
    expect(deletes.calls).toBe(0);
  });
  it("unsubscribe matches browser keys as well as endpoint and session", async () => {
    const { Route } = await import("@/routes/api/public/guest-push");
    const route = Route as unknown as { server: { handlers: { POST: (input: { request: Request }) => Promise<Response> } } };
    deletes.keys = [];
    const result = await route.server.handlers.POST({ request: new Request("https://app.example/api/public/guest-push", {
      method: "POST", body: JSON.stringify({ action: "unsubscribe", sessionId: "a-long-enough-but-arbitrary-session", endpoint: "https://fcm.googleapis.com/test", keys: { p256dh: "browser-key", auth: "browser-secret" } }),
    }) });
    expect(result.status).toBe(200);
    expect(deletes.keys).toContainEqual(["p256dh", "browser-key"]);
    expect(deletes.keys).toContainEqual(["auth", "browser-secret"]);
  });
  it("invites cannot be resent before one hour, with unreadable timestamps, or with future timestamps", () => {
    const now = Date.parse("2026-12-16T14:00:00Z");
    expect(inviteResendDue("2026-12-16T13:00:01Z", now)).toBe(false);
    expect(inviteResendDue("2026-12-16T13:00:00Z", now)).toBe(true);
    expect(inviteResendDue(undefined, now)).toBe(false);
    expect(inviteResendDue("invalid", now)).toBe(false);
    expect(inviteResendDue("2026-12-17T13:00:00Z", now)).toBe(false);
  });
  it("Maps failures never log request queries or provider bodies", () => {
    const src = readFileSync("src/lib/maps.functions.ts", "utf8");
    const gateway = src.slice(src.indexOf("async function gatewayFetch"), src.indexOf("type GeoComponent"));
    expect(gateway).toContain('console.error("[Maps Gateway] request failed", res.status)');
    expect(gateway).not.toContain("res.clone().text()");
    expect(gateway).not.toMatch(/console\.error\([^;]*\$\{path\}/);
  });
  it("single and bulk resend claim the same pending row version before dispatch", () => {
    const src = readFileSync("src/lib/team.functions.ts", "utf8");
    for (const start of ["export const resendTeamInvite", "export const resendAllPendingInvites"]) {
      const fn = src.slice(src.indexOf(start), src.indexOf(start) + 6000);
      expect(fn.indexOf('.eq("updated_at", inv.updated_at)')).toBeGreaterThan(0);
      expect(fn.indexOf('.eq("updated_at", inv.updated_at)')).toBeLessThan(fn.indexOf("await sendAccountInviteEmail"));
    }
  });
});