import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { checkinAlreadyConfirmed } from "@/lib/no-show-pairing";
import { planAllowsTeamAccess } from "@/lib/permissions/team-plan";

const NOW = Date.parse("2026-12-26T12:00:00Z");
const FUTURE = "2027-01-25T00:00:00Z";
const PAST = "2026-12-01T00:00:00Z";

describe("não compareceu nunca sobrescreve check-in confirmado", () => {
  it("check-in concluído (status ou data) bloqueia", () => {
    expect(checkinAlreadyConfirmed({ status: "done", done_at: null })).toBe(true);
    expect(checkinAlreadyConfirmed({ status: "pending", done_at: "2026-12-25T20:40:34Z" })).toBe(true);
  });
  it("check-in pendente ou inexistente segue permitido", () => {
    expect(checkinAlreadyConfirmed({ status: "pending", done_at: null })).toBe(false);
    expect(checkinAlreadyConfirmed(null)).toBe(false);
  });
  it("a rotina confere antes de gravar", () => {
    const src = readFileSync("src/lib/dashboard.functions.ts", "utf8");
    const check = src.indexOf("throw new Error(MSG_NO_SHOW_AFTER_CHECKIN)");
    expect(check).toBeGreaterThan(-1);
    expect(check).toBeLessThan(src.indexOf('status: "no_show",\n      concluded_at: nowIso'));
  });
});

describe("reativar membro exige plano vigente", () => {
  it("plano ativo, em atraso tolerado, teste em curso e cancelado ainda no período liberam", () => {
    expect(planAllowsTeamAccess({ status: "active", current_period_end: FUTURE }, NOW)).toBe(true);
    expect(planAllowsTeamAccess({ status: "past_due", current_period_end: null }, NOW)).toBe(true);
    expect(planAllowsTeamAccess({ status: "trialing", trial_ends_at: FUTURE }, NOW)).toBe(true);
    expect(planAllowsTeamAccess({ status: "canceled", current_period_end: FUTURE }, NOW)).toBe(true);
  });
  it("plano vencido, teste encerrado, cancelado fora do período ou sem plano recusam", () => {
    expect(planAllowsTeamAccess({ status: "active", current_period_end: PAST }, NOW)).toBe(false);
    expect(planAllowsTeamAccess({ status: "trialing", trial_ends_at: PAST }, NOW)).toBe(false);
    expect(planAllowsTeamAccess({ status: "trialing", created_at: PAST }, NOW)).toBe(false);
    expect(planAllowsTeamAccess({ status: "canceled", current_period_end: PAST }, NOW)).toBe(false);
    expect(planAllowsTeamAccess({ status: "canceled", current_period_end: null }, NOW)).toBe(false);
    expect(planAllowsTeamAccess({ status: "incomplete" }, NOW)).toBe(false);
  });
});

describe("vínculo de contrato importado só com cadastro da própria conta", () => {
  it("o cadastro escolhido é conferido antes do vínculo", () => {
    const src = readFileSync("src/lib/clicksign-import.functions.ts", "utf8");
    const guard = src.indexOf('.eq("account_owner_id", userId)\n          .maybeSingle()');
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(src.indexOf("linked++"));
  });
});
