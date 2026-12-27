import { beforeEach, describe, expect, it, vi } from "vitest";

// Prestador cancelado perde o acesso à conta (27/12/2026): quem perde, quem mantém e o que acontece quando uma gravação falha.
type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  fail: new Set<string>(),
  /** Mudança feita por outra pessoa logo depois de o acesso ser retirado. */
  afterRevoke: null as null | (() => void),
  /** Roda logo depois de uma ficha virar "cancelada". */
  afterCancel: null as null | (() => void),
  notices: [] as unknown[],
  audits: [] as unknown[],
  db: {} as Record<string, unknown>,
}));

vi.mock("@tanstack/react-start", () => {
  const b: Record<string, unknown> = { handler: () => async () => undefined };
  b.middleware = () => b;
  b.inputValidator = () => b;
  return { createServerFn: () => b, createServerOnlyFn: <T>(fn: T) => fn };
});
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/permissions/permission.enforce.server", () => ({ enforce: async () => undefined }));
vi.mock("@/lib/account-scope.server", () => ({ resolveAuthorizedAccountOwnerId: async () => "titular" }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: h.db }));
vi.mock("@/lib/access-notice.server", () => ({ sendAccessRemovedNotice: async (n: unknown) => void h.notices.push(n) }));
vi.mock("@/lib/audit-log.server", () => ({ writeAuditLog: async (_t: string, r: unknown) => (h.audits.push(r), true) }));

import { ACCESS_NOT_RESTORED, ACCESS_REMOVAL_FAILED, ACCESS_STILL_ACTIVE, CANCELLATION_NOT_SAVED, cancelProviderWithAccess, cancellationCutoff, promoteDueProviderCancellations } from "@/lib/provider-cancellation.server";
import { runResolveScheduledCancellation, runSetStakeholderStatus } from "@/lib/stakeholders.functions";

let clock = 0;
Object.assign(h.db, {
  auth: { admin: { getUserById: async (id: string) => ({ data: { user: { email: `${id}@exemplo.test` } }, error: null }) } },
  from(table: string) {
    const filters: Array<(r: Row) => boolean> = [];
    let patch: Row | null = null;
    let insert: Row | null = null;
    const run = () => {
      if (h.fail.has(`${table}:${patch ? "update" : insert ? "insert" : "select"}`)) return { data: null, error: { message: "recusado" } };
      const all = (h.tables[table] ??= []);
      if (insert) return (all.push(insert), { data: null, error: null });
      const rows = all.filter((r) => filters.every((f) => f(r)));
      if (patch) rows.forEach((r) => Object.assign(r, patch, { updated_at: `v${++clock}` }));
      const out = { data: rows.map((r) => ({ ...r })), error: null };
      if (table === "account_members" && patch?.status === "revoked" && rows.length) h.afterRevoke?.();
      if (table === "service_providers" && patch?.status === "canceled" && rows.length) h.afterCancel?.();
      return out;
    };
    const c: Record<string, unknown> = {
      select: () => c,
      limit: () => c,
      update: (p: Row) => ((patch = p), c),
      insert: (r: Row) => ((insert = r), c),
      eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), c),
      neq: (k: string, v: unknown) => (filters.push((r) => r[k] !== v), c),
      not: (k: string) => (filters.push((r) => r[k] != null), c),
      in: (k: string, v: unknown[]) => (filters.push((r) => v.includes(r[k])), c),
      lt: (k: string, v: string) => (filters.push((r) => String(r[k]) < v), c),
      lte: (k: string, v: string) => (filters.push((r) => String(r[k]) <= v), c),
      maybeSingle: async () => {
        const r = run();
        return { data: (r.data as Row[] | null)?.[0] ?? null, error: r.error };
      },
      then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve(run()).then(ok, no),
    };
    return c;
  },
});

const ctx = (userId = "operador") => ({ supabase: h.db, userId }) as never;
const setStatus = (status: "canceled" | "active", changed_at = "2020-01-10", id = "p1", kind: "provider" | "owner" = "provider") =>
  runSetStakeholderStatus({ kind, id, status, changed_at, accountOwnerId: null } as never, ctx());
const member = (id: string) => h.tables.account_members!.find((m) => m.member_user_id === id)!;
const ficha = (id = "p1") => h.tables.service_providers!.find((p) => p.id === id)!;

beforeEach(() => {
  h.fail.clear();
  h.afterRevoke = null;
  h.afterCancel = null;
  h.notices.length = 0;
  h.audits.length = 0;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const m = (member_user_id: string, role = "agent", owner_id = "titular"): Row => ({ id: `m-${owner_id}-${member_user_id}`, owner_id, member_user_id, role, status: "active" });
  h.tables = {
    account_members: [m("prest"), m("colega"), m("socio", "owner"), m("prest", "agent", "outra-conta")],
    service_providers: [
      { id: "p1", account_owner_id: "titular", member_user_id: "prest", status: "active", status_changed_at: "2020-01-01T12:00:00.000Z" },
      { id: "p2", account_owner_id: "titular", member_user_id: null, status: "active", status_changed_at: "2020-01-01T12:00:00.000Z" },
    ],
    property_owners: [],
    stakeholder_events: [],
  };
});

describe("cancelar um prestador retira o acesso dele", () => {
  it("cancelamento que já vale: só ele sai, só desta conta, com histórico, auditoria e aviso", async () => {
    await setStatus("canceled");
    expect(ficha().status).toBe("canceled");
    expect(h.tables.account_members!.map((m) => [m.id, m.status])).toEqual([
      ["m-titular-prest", "revoked"],
      ["m-titular-colega", "active"],
      ["m-titular-socio", "active"],
      ["m-outra-conta-prest", "active"],
    ]);
    expect(h.tables.stakeholder_events!.map((e) => e.message)).toContain("Acesso ao sistema retirado por causa do cancelamento.");
    expect(h.audits).toHaveLength(1);
    expect(h.audits[0]).toMatchObject({ user_id: "operador", action: "provider_access_removed" });
    expect(h.notices).toEqual([{ accountId: "titular", memberUserId: "prest", key: "m-titular-prest" }]);
  });

  it("cancelamento marcado para o futuro não tira o acesso ainda", async () => {
    await setStatus("canceled", "2999-01-10");
    expect(ficha().status).toBe("canceling");
    expect(member("prest").status).toBe("active");
  });

  it("confirmar na janela tira; manter ativo não tira", async () => {
    ficha().status = "canceling";
    await runResolveScheduledCancellation({ kind: "provider", id: "p1", outcome: "active" }, ctx());
    expect(member("prest").status).toBe("active");
    ficha().status = "canceling";
    await runResolveScheduledCancellation({ kind: "provider", id: "p1", outcome: "canceled" }, ctx());
    expect([ficha().status, member("prest").status]).toEqual(["canceled", "revoked"]);
  });

  it("co-titular, prestador sem login e cancelamento de proprietário não perdem nada", async () => {
    ficha().member_user_id = "socio";
    await setStatus("canceled");
    await setStatus("canceled", "2020-01-10", "p2");
    h.tables.property_owners = [{ id: "o1", account_owner_id: "titular", status: "active", email: "colega@exemplo.test" }];
    await setStatus("canceled", "2020-01-10", "o1", "owner");
    expect(h.tables.account_members!.every((m) => m.status === "active")).toBe(true);
    expect(h.notices).toEqual([]);
  });

  it("quem tem outra ficha ativa na conta mantém o acesso", async () => {
    ficha("p2").member_user_id = "prest";
    await setStatus("canceled");
    expect(member("prest").status).toBe("active");
    ficha("p2").status = "canceled";
    ficha().status = "active";
    h.tables.property_owners = [{ id: "o1", account_owner_id: "titular", status: "active", email: "PREST@exemplo.test" }];
    await setStatus("canceled");
    expect(member("prest").status).toBe("active");
  });

  it("acesso devolvido depois não é retirado de novo ao salvar a mesma ficha cancelada", async () => {
    await setStatus("canceled");
    member("prest").status = "active";
    await setStatus("canceled");
    expect(member("prest").status).toBe("active");
  });

  it("voltar a ficha para ativa não devolve o acesso sozinho", async () => {
    await setStatus("canceled");
    await setStatus("active");
    expect([ficha().status, member("prest").status]).toEqual(["active", "revoked"]);
  });

  it.each(["service_providers:select", "property_owners:select", "account_members:update"])("falha em %s: nada muda e a pessoa é avisada", async (f) => {
    h.fail.add(f);
    await expect(setStatus("canceled")).rejects.toThrow(ACCESS_REMOVAL_FAILED);
    expect([ficha().status, member("prest").status]).toEqual(["active", "active"]);
    h.fail.clear();
    await setStatus("canceled");
    expect([ficha().status, member("prest").status]).toEqual(["canceled", "revoked"]);
  });
});

describe("ficha mudada por outra pessoa enquanto o cancelamento roda", () => {
  const confirmar = () => runResolveScheduledCancellation({ kind: "provider", id: "p1", outcome: "canceled" }, ctx());
  const reativar = () => void (ficha().status = "active");
  const semRastro = () => {
    expect(h.audits).toEqual([]);
    expect(h.notices).toEqual([]);
  };
  beforeEach(() => void Object.assign(ficha(), { status: "canceling" }));

  it("confirmação da janela: reativada no meio, o acesso volta e nada é anunciado", async () => {
    h.afterRevoke = reativar;
    await expect(confirmar()).rejects.toThrow(CANCELLATION_NOT_SAVED);
    expect([ficha().status, member("prest").status]).toEqual(["active", "active"]);
    expect(h.tables.stakeholder_events).toEqual([]);
    semRastro();
  });

  it("rotina diária: reativada no meio, o acesso volta e nada é anunciado", async () => {
    h.afterRevoke = reativar;
    expect(await promoteDueProviderCancellations()).toEqual({ canceled: 0, failed: 1 });
    expect([ficha().status, member("prest").status]).toEqual(["active", "active"]);
    semRastro();
  });

  it("cancelamento na hora: remarcada no meio, vale o que a outra pessoa gravou", async () => {
    ficha().status = "active";
    h.afterRevoke = () => void (ficha().status = "paused");
    await expect(setStatus("canceled")).rejects.toThrow(CANCELLATION_NOT_SAVED);
    expect([ficha().status, member("prest").status]).toEqual(["paused", "active"]);
    semRastro();
  });

  it("já reativada antes de começar: não toca no acesso", async () => {
    reativar();
    await expect(confirmar()).rejects.toThrow(CANCELLATION_NOT_SAVED);
    expect(member("prest").status).toBe("active");
  });

  it("gravação da ficha recusada: o acesso volta; repetir conclui", async () => {
    h.fail.add("service_providers:update");
    await expect(confirmar()).rejects.toThrow(CANCELLATION_NOT_SAVED);
    expect([ficha().status, member("prest").status]).toEqual(["canceling", "active"]);
    h.fail.clear();
    await confirmar();
    expect([ficha().status, member("prest").status]).toEqual(["canceled", "revoked"]);
  });

  it("outra pessoa cancelou junto: o acesso continua retirado", async () => {
    h.afterRevoke = () => void (ficha().status = "canceled");
    await confirmar();
    expect([ficha().status, member("prest").status]).toEqual(["canceled", "revoked"]);
    expect(h.audits).toHaveLength(1);
  });

  it("não conseguiu devolver: avisa a pessoa e deixa no histórico da ficha", async () => {
    h.afterRevoke = () => {
      reativar();
      h.fail.add("account_members:update");
    };
    await expect(confirmar()).rejects.toThrow(ACCESS_NOT_RESTORED);
    expect(h.tables.stakeholder_events!.map((e) => (e.metadata as Row).source)).toEqual(["access_not_restored"]);
    semRastro();
  });

  it("a equipe mexeu no acesso no meio: vale o que ela fez", async () => {
    h.afterRevoke = () => {
      reativar();
      member("prest").updated_at = "outra-pessoa";
    };
    await expect(confirmar()).rejects.toThrow(CANCELLATION_NOT_SAVED);
    expect(member("prest")).toMatchObject({ status: "revoked", updated_at: "outra-pessoa" });
  });
});

describe("duas fichas do mesmo login na mesma conta", () => {
  beforeEach(() => void (ficha("p2").member_user_id = "prest"));

  it("canceladas ao mesmo tempo: o acesso sai, com um só registro e um só aviso", async () => {
    // Pior caso, montado passo a passo: cada passagem confere vendo a outra ficha ativa, as duas gravam, e só então as duas reconferem.
    const cancelar = (id: string, write: (save: () => Promise<{ data: Row[] | null; error: unknown }>) => Promise<{ data: Row[] | null; error: unknown }>) =>
      cancelProviderWithAccess({
        accountId: "titular",
        providerId: id,
        actorId: "operador",
        write: (status) =>
          write(async () => (h.db as never as { from: (t: string) => any }).from("service_providers").update({ status: "canceled" }).eq("id", id).eq("status", status).select("id")),
      });
    let segunda: Promise<void> | undefined;
    let liberar = () => {};
    const asDuasGravaram = new Promise<void>((ok) => (liberar = ok));
    await cancelar("p1", async (save) => {
      await new Promise<void>((segundaGravou) => {
        segunda = cancelar("p2", async (saveB) => {
          const r = await saveB();
          segundaGravou();
          await asDuasGravaram;
          return r;
        });
      });
      const r = await save();
      liberar();
      return r;
    });
    await segunda;
    expect([ficha().status, ficha("p2").status, member("prest").status]).toEqual(["canceled", "canceled", "revoked"]);
    expect(h.audits).toHaveLength(1);
    expect(h.notices).toHaveLength(1);
    expect(h.tables.stakeholder_events!.filter((e) => (e.metadata as Row).source === "access_removed")).toHaveLength(1);
  });

  it("a outra é cancelada entre a conferência e a gravação desta: a reconferência retira", async () => {
    h.afterCancel = () => void (ficha("p2").status = "canceled");
    await setStatus("canceled");
    expect(member("prest").status).toBe("revoked");
    expect(h.audits).toHaveLength(1);
  });

  it("uma depois da outra: só a última retira", async () => {
    await setStatus("canceled");
    expect(member("prest").status).toBe("active");
    await setStatus("canceled", "2020-01-10", "p2");
    expect(member("prest").status).toBe("revoked");
  });

  it("falha na retirada tardia: o cancelamento vale, a pessoa é avisada e fica no histórico", async () => {
    h.afterCancel = () => {
      ficha("p2").status = "canceled";
      h.fail.add("account_members:update");
    };
    await expect(setStatus("canceled")).rejects.toThrow(ACCESS_STILL_ACTIVE);
    expect([ficha().status, member("prest").status]).toEqual(["canceled", "active"]);
    expect(h.tables.stakeholder_events!.map((e) => (e.metadata as Row).source)).toEqual(["access_still_active"]);
    expect(h.audits).toEqual([]);
    expect(h.notices).toEqual([]);
  });
});

describe("cancelamento agendado, na rotina diária", () => {
  it("o dia marcado vale por inteiro, no horário de São Paulo", () => {
    expect(cancellationCutoff(new Date("2026-12-27T01:30:00Z"))).toBe("2026-12-26T03:00:00.000Z"); // 22h30 de 26/12
    expect(cancellationCutoff(new Date("2026-12-27T03:17:00Z"))).toBe("2026-12-27T03:00:00.000Z"); // 0h17 de 27/12
  });

  it("passou o dia: cancela e tira o acesso; ainda no dia: não mexe", async () => {
    Object.assign(ficha(), { status: "canceling", status_changed_at: "2999-01-01T12:00:00.000Z" });
    expect(await promoteDueProviderCancellations()).toEqual({ canceled: 0, failed: 0 });
    expect(member("prest").status).toBe("active");
    ficha().status_changed_at = "2020-01-01T12:00:00.000Z";
    expect(await promoteDueProviderCancellations()).toEqual({ canceled: 1, failed: 0 });
    expect([ficha().status, member("prest").status]).toEqual(["canceled", "revoked"]);
    expect(h.audits[0]).toMatchObject({ user_id: null, metadata: { scheduled: true } });
  });

  it("um que falha fica para a próxima e não para os outros", async () => {
    ficha().status = "canceling";
    ficha("p2").status = "canceling";
    h.fail.add("account_members:update");
    expect(await promoteDueProviderCancellations("titular")).toEqual({ canceled: 1, failed: 1 });
    expect([ficha().status, ficha("p2").status]).toEqual(["canceling", "canceled"]);
    h.fail.clear();
    expect(await promoteDueProviderCancellations("titular")).toEqual({ canceled: 1, failed: 0 });
    expect(member("prest").status).toBe("revoked");
  });
});
