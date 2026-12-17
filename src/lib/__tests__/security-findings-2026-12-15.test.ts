import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { mustChangePasswordFromAuthHeader } from "@/lib/password-change-gate";
import { rotaInternaSegura } from "@/lib/offline/sw-register";

const read = (p: string) => readFileSync(p, "utf8");
const token = (claims: unknown) =>
  `Bearer h.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.s`;

describe("temporary password gate (server)", () => {
  it("refuses a session still on a temporary password", () => {
    expect(mustChangePasswordFromAuthHeader(token({ user_metadata: { must_change_password: true } }))).toBe(true);
  });
  it("lets every other session through", () => {
    expect(mustChangePasswordFromAuthHeader(token({ user_metadata: { must_change_password: false } }))).toBe(false);
    expect(mustChangePasswordFromAuthHeader(token({ sub: "x" }))).toBe(false);
    expect(mustChangePasswordFromAuthHeader(null)).toBe(false);
    expect(mustChangePasswordFromAuthHeader("Bearer garbage")).toBe(false);
  });
  it("the mark only the server writes is enough, and editing the personal one never opens the gate", () => {
    expect(mustChangePasswordFromAuthHeader(token({ app_metadata: { must_change_password: true } }))).toBe(true);
    expect(
      mustChangePasswordFromAuthHeader(
        token({ app_metadata: { must_change_password: true }, user_metadata: { must_change_password: false } }),
      ),
    ).toBe(true);
  });
  it("the dialog never clears the mark by itself", () => {
    const dialog = read("src/components/admin/ForcePasswordChangeDialog.tsx");
    expect(dialog).not.toContain("must_change_password: false");
    expect(dialog).toContain("/api/complete-password-change");
    const route = read("src/routes/api/complete-password-change.ts");
    expect(route).toMatch(/updateUserById\(userId, \{\s*password,/);
  });
  it("is mounted for every server function", () => {
    expect(read("src/start.ts")).toMatch(/functionMiddleware: \[[^\]]*requirePasswordChanged/);
  });
});

describe("owner contacts never cross accounts", () => {
  it("inventory and Atendimento property lists read only the account's own contacts", () => {
    const inv = read("src/lib/airbnb-account.functions.ts");
    const lookups = inv.split('.from("property_owners")').slice(1);
    for (const l of lookups) expect(l.slice(0, 260)).toContain('.eq("account_owner_id", accountId)');
    expect(read("src/lib/atendimento.functions.ts")).toMatch(
      /from\("property_owners"\)[\s\S]{0,200}\.eq\("account_owner_id", ownerId\)/,
    );
  });
});

describe("billing details are for titular, co-titular or SaaS admin", () => {
  it("team members get no terms, statement, card check or admin notes", () => {
    const src = read("src/lib/billing/billing.functions.ts");
    const block = src.slice(src.indexOf("if (!seesDetails) {"), src.indexOf("return {\n      ownerId,\n      subscription: sub,"));
    expect(block).toContain("billing: null");
    expect(block).toContain("adminNotes: null");
    expect(block).toContain('status: "missing"');
  });
});

describe("assistant export link", () => {
  it("lasts 15 minutes", () => {
    const src = read("src/lib/assistant/tools-write.server.ts");
    expect(src).toContain("const EXPORT_LINK_TTL_S = 15 * 60;");
    expect(src).not.toMatch(/createSignedUrl\(path, 3600/);
  });
});

describe("resumed route never leaves the app", () => {
  it("accepts only internal paths", () => {
    expect(rotaInternaSegura("/admin/dashboard")).toBe(true);
    expect(rotaInternaSegura("/g/studio-101?x=1")).toBe(true);
    expect(rotaInternaSegura("//evil.example")).toBe(false);
    expect(rotaInternaSegura("/\\evil.example")).toBe(false);
    expect(rotaInternaSegura("/a\\b")).toBe(false);
    expect(rotaInternaSegura("https://evil.example")).toBe(false);
    expect(rotaInternaSegura(null)).toBe(false);
  });
});

describe("invoices and saved card are billing details", () => {
  it("both check canSeeBillingDetails before touching Stripe", () => {
    const src = read("src/lib/billing/billing.functions.ts");
    for (const name of ["listMyPayments", "getAccountPaymentMethod"]) {
      const body = src.slice(src.indexOf(`export const ${name} =`));
      expect(body.indexOf("canSeeBillingDetails(context, ownerId)")).toBeGreaterThan(0);
      expect(body.indexOf("canSeeBillingDetails(context, ownerId)")).toBeLessThan(body.indexOf("customerOf(ownerId)"));
    }
  });
});

describe("only the host returns a task to the provider", () => {
  it("checks owner, operation_edit or admin before clearing the report", () => {
    const src = read("src/lib/tasks.functions.ts");
    const body = src.slice(src.indexOf("export const returnTaskToProvider ="), src.indexOf("// ----- Criar -----"));
    expect(body).toContain('"operation_edit"');
    expect(body.indexOf("Sem permissão para esta ação.")).toBeLessThan(body.indexOf("provider_report_status: null"));
  });
});

describe("security pass 3 (16/12/2026)", () => {
  it("a reservation code never opens a PIN-protected guide without the PIN proof", () => {
    const src = read("src/lib/guide.functions.ts");
    const fn = src.slice(src.indexOf("export const revealGuideAccessCodes"));
    expect(fn.indexOf('verifyPinCookie(\n          "pin"')).toBeGreaterThan(0);
    expect(fn.indexOf('verifyPinCookie(\n          "pin"')).toBeLessThan(fn.indexOf("lookupReservationByCode"));
  });
  it("profile photos are signed only inside the profile owner's folder, for 15 minutes", async () => {
    const { freshAvatarUrl, AVATAR_LINK_TTL_S } = await import("@/lib/avatar-url.server");
    const asked: string[] = [];
    const admin = {
      storage: {
        from: () => ({
          createSignedUrl: async (p: string) => {
            asked.push(p);
            return { data: { signedUrl: `signed:${p}` }, error: null };
          },
        }),
      },
    };
    const mine = "https://x/storage/v1/object/sign/avatars/u1/avatar-1.png?token=a";
    const other = "https://x/storage/v1/object/sign/avatars/u2/avatar-9.png?token=a";
    expect(await freshAvatarUrl(admin, mine, "u1")).toBe("signed:u1/avatar-1.png");
    expect(await freshAvatarUrl(admin, other, "u1")).toBeNull();
    expect(await freshAvatarUrl(admin, "https://x/storage/v1/object/sign/avatars/u1/../u2/a.png", "u1")).toBeNull();
    expect(asked).toEqual(["u1/avatar-1.png"]);
    expect(AVATAR_LINK_TTL_S).toBe(900);
  });
  it("nobody edits their own permissions in the permission center", () => {
    const src = read("src/lib/permissions/permission.center.mutations.server.ts");
    const calls = src.split("await assertSameTenant(ctx.tenantId, input.targetUserId);").length - 1;
    expect(calls).toBeGreaterThan(0);
    expect(src.split("assertNotSelf(ctx, input.targetUserId);").length - 1).toBe(calls);
    expect(src).toContain("targetUserId === ctx.actorId && ctx.actorId !== ctx.tenantId");
  });
  it("team permissions are written by the server after the plan check, never straight by the browser session", () => {
    const src = read("src/lib/member-permissions.functions.ts");
    const fn = src.slice(src.indexOf("export const updateMemberPermission"), src.indexOf("export const getMyPermissions"));
    expect(fn).toContain("await permDb");
    expect(fn).not.toMatch(/await supabase\s*\.from\("account_member_permissions"\)\s*\.upsert/);
  });
  it("invites never tell the inviter whether the e-mail already has an account", () => {
    const src = read("src/lib/team.functions.ts");
    expect(src).not.toMatch(/return \{[^}]*existingUser:/);
  });
  it("importing a listing checks the permission in the chosen account, and only connection managers claim accounts", () => {
    const src = read("src/lib/airbnb-account.functions.ts");
    const pair = src.slice(src.indexOf("export const syncAirbnbPair"), src.indexOf("export const setAirbnbListingActive"));
    expect(pair.indexOf('accountId, "clients_manage"')).toBeGreaterThan(0);
    expect(pair.indexOf('accountId, "clients_manage"')).toBeLessThan(pair.indexOf("createFromListing("));
    expect(src).toContain("listAccounts(admin, accountId, claim)");
  });
  it("private media links last 15 minutes", () => {
    expect(read("src/components/dashboard/CleaningPendencies.tsx")).not.toMatch(/createSignedUrl\([^)]*3600\)/);
    expect(read("src/lib/assistant/tools-readonly.server.ts")).not.toMatch(/createSignedUrls\(paths, 3600\)/);
  });
});

describe("security pass 4 (16/12/2026)", () => {
  it("importing listings requires the permission in the chosen account", () => {
    const src = read("src/lib/airbnb-account.functions.ts");
    const fn = src.slice(src.indexOf("export const importAirbnbListings"), src.indexOf("export type UnsyncedProperty"));
    const guard = fn.indexOf('requireMemberPermission(context.supabase as never, context.userId, accountId, "clients_manage")');
    expect(guard).toBeGreaterThan(0);
    expect(guard).toBeLessThan(fn.indexOf("createFromListing("));
  });
  it("stay dates of a no-show record change only for who may undo the no-show", () => {
    const src = read("src/lib/dashboard.functions.ts");
    const fn = src.slice(src.indexOf("export const updateGuestStayDates"));
    const guard = fn.indexOf("requireOperationEditForProperty(");
    expect(fn.indexOf('.eq("status", "no_show")')).toBeGreaterThan(0);
    expect(guard).toBeGreaterThan(0);
    expect(guard).toBeLessThan(fn.indexOf(".update(patch)"));
  });
});

describe("security pass 5 (16/12/2026)", () => {
  it("a push address owned by another guest session is not taken over without the same keys", () => {
    const src = read("src/routes/api/public/guest-push.ts");
    const guard = src.indexOf("dono.guest_session_id !== b.sessionId");
    expect(guard).toBeGreaterThan(0);
    expect(src).toContain("dono.p256dh !== b.keys.p256dh || dono.auth !== b.keys.auth");
    expect(guard).toBeLessThan(src.indexOf('{ onConflict: "endpoint" }'));
  });
  it("reservation file links recheck access and the open window renews them", () => {
    const src = read("src/lib/reservation-records.functions.ts");
    expect(src).toContain("reservationMediaLinks(supabase, paths, userId)");
    expect(src).not.toContain("createSignedUrls(");
    expect(read("src/components/dashboard/ReservationRecords.tsx")).toContain("refetchInterval: open ? 4 * 60_000 : false");
  });
});

describe("security pass 6 (16/12/2026)", () => {
  it("a manually added place takes rating and review count from Google, never from the browser", () => {
    const src = read("src/lib/city-references.functions.ts");
    const fn = src.slice(src.indexOf("export const addManualCityReference"));
    expect(fn).toContain("fetchPlaceDetails(data.place_id)");
    expect(fn).not.toContain("data.rating");
    expect(fn).not.toContain("data.user_ratings_total");
  });
  it("bulk invite resend has a per-invite cooldown and a cap per round", () => {
    const src = read("src/lib/team.functions.ts");
    const fn = src.slice(src.indexOf("export const resendAllPendingInvites"), src.indexOf("export const removeTeamMember"));
    expect(src).toContain("const RESEND_COOLDOWN_MS = 60 * 60_000;");
    expect(src).toContain("const RESEND_ALL_MAX = 50;");
    expect(fn).toContain("due.slice(0, Math.min(RESEND_ALL_MAX, left))");
    expect(fn).toContain("assertInviteSendQuota(ownerId)");
    expect(fn.indexOf("RESEND_COOLDOWN_MS")).toBeLessThan(fn.indexOf("sendAccountInviteEmail("));
  });
});
