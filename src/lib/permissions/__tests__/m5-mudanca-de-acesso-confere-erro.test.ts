import { beforeEach, describe, expect, it, vi } from "vitest";

// M5.6: recusa do banco numa mudança de acesso nunca vira "sucesso", e o caminho normal continua igual.
const h = vi.hoisted(() => ({ ops: [] as string[], fail: null as string | null }));

vi.mock("@/lib/permissions/permission.enforce.server", () => ({
  requireAccess: async () => ({ allowed: true }),
  PermissionEnforcementError: class extends Error {},
}));
vi.mock("@/lib/permissions/permission.resolve.server", () => ({
  resolveSubjectSnapshot: async () => ({ subject: { userId: "actor", tenantId: "tenant", systemRoles: [], plan: null } }),
  resolveTenantOf: async () => ({ tenantId: "tenant", status: "active", role: "owner" }),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (name: string) => {
      let op = "select";
      const run = () => {
        const key = `${op}:${name}`;
        h.ops.push(key);
        if (h.fail === key) return { data: null, error: { code: "XX000", message: "detalhe interno" } };
        const one = { role: "agent", status: "active", full_name: "Admin" };
        return { data: name === "properties" ? [{ id: "p1" }, { id: "p2" }] : one, error: null };
      };
      const q: Record<string, unknown> = {};
      for (const m of ["select", "eq", "in", "limit", "order"]) q[m] = () => q;
      for (const m of ["insert", "update", "delete", "upsert"]) q[m] = () => ((op = m), q);
      q["single"] = q["maybeSingle"] = async () => run();
      q["then"] = (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve().then(run).then(ok, no);
      return q;
    },
  },
}));

import { removeCenterUser, setCenterAllProperties } from "@/lib/permissions/permission.center.mutations.server";
import { recordAudit } from "@/lib/permissions/permission.repository.server";

const FRIENDLY = /Não conseguimos concluir esta mudança de acesso/;
beforeEach(() => {
  h.ops.length = 0;
  h.fail = null;
});

describe("remover pessoa da conta", () => {
  it("sem erro: apaga permissões, imóveis e vínculo, e registra", async () => {
    expect((await removeCenterUser("actor", { targetUserId: "member" })).ok).toBe(true);
    expect(h.ops.filter((o) => /^(delete|insert)/.test(o))).toEqual([
      "delete:permission_assignments",
      "delete:property_assignments",
      "delete:account_members",
      "insert:permission_audit",
    ]);
  });

  it.each(["delete:permission_assignments", "delete:property_assignments"])("%s recusado: avisa e mantém o vínculo", async (step) => {
    h.fail = step;
    await expect(removeCenterUser("actor", { targetUserId: "member" })).rejects.toThrow(FRIENDLY);
    expect(h.ops).not.toContain("delete:account_members");
    expect(h.ops).not.toContain("insert:permission_audit");
  });
});

describe("todas as residências", () => {
  it.each([true, false])("sem erro (all=%s): grava e registra", async (all) => {
    expect((await setCenterAllProperties("actor", { targetUserId: "member", all })).ok).toBe(true);
    expect(h.ops).toContain("update:account_members");
    expect(h.ops).toContain("insert:permission_audit");
  });

  it("lista de imóveis não lida: a pessoa não perde o acesso que tinha", async () => {
    h.fail = "select:properties";
    await expect(setCenterAllProperties("actor", { targetUserId: "member", all: false })).rejects.toThrow(FRIENDLY);
    expect(h.ops).not.toContain("update:account_members");
  });

  it.each([true, false])("gravação recusada (all=%s): não diz que mudou", async (all) => {
    h.fail = "update:account_members";
    await expect(setCenterAllProperties("actor", { targetUserId: "member", all })).rejects.toThrow(FRIENDLY);
    expect(h.ops).not.toContain("insert:permission_audit");
  });
});

describe("registro de mudança de permissão", () => {
  it("recusa deixa aviso só com o código e não derruba a mudança", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    h.fail = "insert:permission_audit";
    await recordAudit({ tenantId: "tenant", action: "user.remove" });
    expect(log).toHaveBeenCalledWith("[permissions] auditoria recusada pelo banco", { action: "user.remove", code: "XX000" });
    log.mockRestore();
  });
});
