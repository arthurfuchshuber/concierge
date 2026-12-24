import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkinAlreadyConfirmed } from "@/lib/no-show-pairing";

const read = (p: string) => readFileSync(p, "utf8");

describe("city recommendations are written only with editor write access", () => {
  it("the server applies the guide editor write permission before generating", () => {
    const src = read("src/lib/city-references.functions.ts");
    const body = src.slice(src.indexOf("export const runGenerateCityReferences"), src.indexOf("async function runCityGeneration("));
    const gate = body.indexOf('enforce(context.userId, "imoveis.editor.write", { propertyId: data.propertyId');
    expect(gate).toBeGreaterThan(-1);
    expect(gate).toBeLessThan(body.indexOf("return runCityGeneration("));
  });
});

describe("a removed administrator leaves no live invitation", () => {
  it("removing the admin role cancels the pending invitations that person sent", () => {
    const src = read("src/lib/admin-subs.functions.ts");
    const body = src.slice(src.indexOf("export const adminRevokeSaasAdmin"), src.indexOf("export type AdminInviteRow"));
    expect(body).toMatch(/"admin_invites"\)\s*\.update\(\{ status: "revoked"[^}]*\}\)\s*\.eq\("invited_by", data\.userId\)\s*\.eq\("status", "pending"\)/);
  });
});

describe("a confirmed check-in is never overwritten by a no-show", () => {
  it("treats done status or a done timestamp as confirmed, and nothing else", () => {
    expect(checkinAlreadyConfirmed([{ status: "done", done_at: null }])).toBe(true);
    expect(checkinAlreadyConfirmed([{ status: "pending", done_at: "2026-12-24T10:00:00Z" }])).toBe(true);
    expect(checkinAlreadyConfirmed([{ status: "pending", done_at: null }, { status: "no_show", done_at: null }])).toBe(false);
    expect(checkinAlreadyConfirmed([])).toBe(false);
    expect(checkinAlreadyConfirmed(null)).toBe(false);
  });

  it("the no-show routine checks it before writing", () => {
    const src = read("src/lib/dashboard.functions.ts");
    const body = src.slice(src.indexOf("export const runMarkNoShow"), src.indexOf("// ----- Agenda macro de ocupação"));
    const gate = body.indexOf("if (checkinAlreadyConfirmed(current as never)) throw new Error(MSG_NO_SHOW_AFTER_CHECKIN)");
    expect(gate).toBeGreaterThan(-1);
    expect(gate).toBeLessThan(body.indexOf('status: "no_show"'));
  });
});

describe("a removed team member leaves no live invitation", () => {
  it("deactivating, removing and the team screen all cancel that person's pending invitations", () => {
    const center = read("src/lib/permissions/permission.center.mutations.server.ts");
    expect(center.match(/await revokePendingInvitesIssuedBy\(ctx\.tenantId, input\.targetUserId\)/g)?.length).toBe(2);
    expect(center).toMatch(/\.eq\("owner_id", tenantId\)\s*\.eq\("invited_by", issuerUserId\)\s*\.eq\("status", "pending"\)/);
    expect(read("src/lib/team.functions.ts")).toContain("await revokePendingInvitesIssuedBy(ownerId, removed.member_user_id as string)");
  });
});
