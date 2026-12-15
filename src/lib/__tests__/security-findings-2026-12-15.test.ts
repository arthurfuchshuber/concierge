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
