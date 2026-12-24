import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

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
