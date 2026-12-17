import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  callAs,
  canAccessProperty,
  client,
  effectiveWrites,
  reset,
  state,
  type Row,
} from "./support/h1-memdb";
import { baseTables, ID, P } from "./support/h1-profiles";

/**
 * H3-c S1/S3 (17/12/2026) — autoridade de escrita das datas oficiais e do horário previsto de chegada do guia.
 *
 *  C1 `updateGuestStayDates`: datas oficiais são GESTÃO (D-H3-5, titular 07/12). Sempre exige
 *     `requireOperationEditForProperty` (titular; membro ativo com operation_edit que vê o imóvel; admin SaaS membro
 *     ativo da conta), com ou sem "Não compareceu". A gravação é do client de serviço, DEPOIS da autorização, presa
 *     ao registro e ao imóvel. Falha fechada.
 *  C2 `updateGuestArrivalTime`: horário previsto é EXECUÇÃO (D-H3b-2, titular 17/12). Toda a equipe que vê o imóvel
 *     altera, pela sessão (RLS). Quem não vê recebe "Registro não encontrado." e nada é gravado.
 *  S3 `listStayDateEditablePropertyIds`: a tela só mostra "Usar Airbnb" onde C1 aceitaria.
 *
 * O privilégio por coluna no banco (S2) é provado em supabase/tests/db/h3c-s2-guide-access-logs.db.test.ts.
 * Roda os handlers REAIS contra o banco em memória (support/h1-memdb.ts), que imita a RLS de produção.
 */

vi.mock("@tanstack/react-start", async () => (await import("./support/h1-memdb")).serverFnMock());
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", async () => ({
  supabaseAdmin: (await import("./support/h1-memdb")).client("admin", null),
}));
vi.mock("@/lib/account-scope.server", async () => {
  const { state: st } = await import("./support/h1-memdb");
  return {
    // conta ativa: a pedida, ou a do titular, ou a primeira conta em que a pessoa é membro ativo
    resolveAuthorizedAccountOwnerId: async (
      _sb: unknown,
      uid: string,
      requested: string | null,
    ) => {
      if (requested) return requested;
      if ((st.tables.properties ?? []).some((p) => p.owner_id === uid)) return uid;
      const m = (st.tables.account_members ?? []).find(
        (x) => x.member_user_id === uid && x.status === "active",
      );
      return (m?.owner_id as string | undefined) ?? uid;
    },
  };
});
vi.mock("@/lib/permissions/property-scope.server", async () => {
  const { canAccessProperty: sees } = await import("./support/h1-memdb");
  return {
    filterVisiblePropertyIds: async (uid: string, ids: string[]) =>
      ids.filter((id) => sees(uid, id)),
  };
});

const D = await import("@/lib/dashboard.functions");

const X = {
  ADMIN_MEMBER: "a0000000-0000-4000-8000-000000000009", // admin SaaS E membro ativo da conta A
  AGENT_EDIT_A2: "a0000000-0000-4000-8000-00000000000b", // operation_edit, mas só vê PROP_A2
  LOG_A1: "a0000000-0000-4000-8000-0000000010a1",
  LOG_A2: "a0000000-0000-4000-8000-0000000010a2",
  LOG_B: "b0000000-0000-4000-8000-0000000010b1",
} as const;

function seed() {
  const t = baseTables();
  t.user_roles!.push({ user_id: X.ADMIN_MEMBER, role: "admin" });
  t.account_members!.push(
    { owner_id: P.OWNER_A, member_user_id: X.ADMIN_MEMBER, status: "active", all_properties: true },
    {
      owner_id: P.OWNER_A,
      member_user_id: X.AGENT_EDIT_A2,
      status: "active",
      all_properties: false,
    },
  );
  t.property_assignments!.push({
    user_id: X.AGENT_EDIT_A2,
    property_id: ID.PROP_A2,
    status: "active",
  });
  t.account_member_permissions!.push({
    owner_id: P.OWNER_A,
    member_user_id: X.AGENT_EDIT_A2,
    permission: "operation_edit",
    granted: true,
  });
  t.guide_access_logs!.push(
    {
      id: X.LOG_A1,
      property_id: ID.PROP_A1,
      checkin_date: "2026-12-05",
      checkout_date: "2026-12-09",
      guest_arrival_time: "15:00",
    },
    {
      id: X.LOG_A2,
      property_id: ID.PROP_A2,
      checkin_date: "2026-12-07",
      checkout_date: "2026-12-10",
      guest_arrival_time: null,
    },
    {
      id: X.LOG_B,
      property_id: ID.PROP_B,
      checkin_date: "2026-12-07",
      checkout_date: "2026-12-10",
      guest_arrival_time: null,
    },
  );
  reset(t);
}
beforeEach(seed);

const log = (id: string) => state.tables.guide_access_logs!.find((r) => r.id === id) as Row;
const dates = (uid: string, data: Row) => callAs(D.updateGuestStayDates, data, uid);
const time = (uid: string, data: Row) => callAs(D.updateGuestArrivalTime, data, uid);

const MANAGERS = [
  ["titular", P.OWNER_A],
  ["admin SaaS membro ativo", X.ADMIN_MEMBER],
  ["membro com operation_edit", P.AGENT_EDIT],
] as const;
/** Veem PROP_A1, mas não têm gestão. */
const TEAM_NOT_MANAGERS = [
  ["membro sem operation_edit (só visualiza)", P.AGENT_NONE],
  ["membro com operation_edit negado", P.AGENT_DENIED],
  ["prestador ativo atribuído ao imóvel", P.AGENT_PROVIDER],
] as const;
/** Não veem PROP_A1. */
const OUTSIDE = [
  ["admin SaaS NÃO membro", P.SAAS_ADMIN],
  ["membro com operation_edit que não vê o imóvel", X.AGENT_EDIT_A2],
  ["membro inativo", P.AGENT_INACTIVE],
  ["sem vínculo", P.OUTSIDER],
  ["titular de outra conta", P.OWNER_B],
  ["usuário de outra conta", P.PROVIDER_B_USER],
] as const;

// ---------------------------------------------------------------------------------------------------------------
describe("H3-c C1 · datas oficiais do guia exigem gestão (D-H3-5)", () => {
  const NEW = { logId: X.LOG_A1, checkinDate: "2026-12-06", checkoutDate: "2026-12-10" };

  for (const [name, uid] of MANAGERS)
    it(`${name} corrige as datas; a gravação é do servidor, presa ao registro e ao imóvel`, async () => {
      await expect(dates(uid, NEW)).resolves.toEqual({ ok: true });
      expect(log(X.LOG_A1)).toMatchObject({
        checkin_date: "2026-12-06",
        checkout_date: "2026-12-10",
      });
      const w = effectiveWrites("guide_access_logs");
      expect(w).toHaveLength(1);
      expect(w[0]).toMatchObject({ client: "admin", op: "update", rows: 1 });
    });

  for (const [name, uid] of TEAM_NOT_MANAGERS)
    it(`${name} é recusado, mesmo SEM marca de "Não compareceu", e nada é gravado`, async () => {
      await expect(dates(uid, NEW)).rejects.toThrow("Sem permissão para esta ação.");
      expect(effectiveWrites("guide_access_logs")).toEqual([]);
      expect(log(X.LOG_A1)).toMatchObject({
        checkin_date: "2026-12-05",
        checkout_date: "2026-12-09",
      });
    });

  for (const [name, uid] of OUTSIDE)
    it(`${name} é recusado (não vê o registro ou não tem gestão) e nada é gravado`, async () => {
      await expect(dates(uid, NEW)).rejects.toThrow(
        /Registro não encontrado\.|Sem permissão para esta ação\./,
      );
      expect(effectiveWrites("guide_access_logs")).toEqual([]);
    });

  it("membro com operation_edit corrige no imóvel que vê (PROP_A2)", async () => {
    await expect(
      dates(X.AGENT_EDIT_A2, { logId: X.LOG_A2, checkinDate: "2026-12-08" }),
    ).resolves.toEqual({ ok: true });
    expect(log(X.LOG_A2)).toMatchObject({
      checkin_date: "2026-12-08",
      checkout_date: "2026-12-10",
    });
  });

  it("registro de outra conta: o titular A não alcança (Registro não encontrado.)", async () => {
    await expect(dates(P.OWNER_A, { logId: X.LOG_B, checkinDate: "2026-12-08" })).rejects.toThrow(
      "Registro não encontrado.",
    );
    expect(effectiveWrites("guide_access_logs")).toEqual([]);
  });

  it("com marca de 'Não compareceu' a regra é a mesma (gestão passa, só visualização não)", async () => {
    state.tables.guest_arrival_status!.push({
      id: "gas-ns-c1",
      log_id: X.LOG_A1,
      property_id: ID.PROP_A1,
      kind: "checkin",
      status: "no_show",
    });
    await expect(dates(P.AGENT_NONE, NEW)).rejects.toThrow("Sem permissão para esta ação.");
    await expect(dates(P.AGENT_EDIT, NEW)).resolves.toEqual({ ok: true });
  });

  describe("falha na consulta de autorização = recusa, sem gravação", () => {
    const cases: Array<[string, () => void]> = [
      ["leitura do imóvel", () => state.failSelect.push({ table: "properties", client: "*" })],
      ["has_member_permission", () => state.rpcFail.push("has_member_permission")],
      ["user_can_access_property", () => state.rpcFail.push("user_can_access_property")],
      ["has_role", () => state.rpcFail.push("has_role")],
      ["is_account_member", () => state.rpcFail.push("is_account_member")],
    ];
    for (const [name, inject] of cases)
      it(name, async () => {
        inject();
        for (const [, uid] of [...MANAGERS.slice(1), ...TEAM_NOT_MANAGERS]) {
          const r = await dates(uid, NEW).then(
            () => "ok",
            (e: Error) => e.message,
          );
          // ou recusa por falha de validação, ou (quando a consulta que falhou não estava no caminho dele) a decisão
          // normal; NUNCA uma gravação de quem não é gestor
          if (r === "ok") expect(MANAGERS.map((m) => m[1])).toContain(uid);
          else
            expect(r).toMatch(
              /Não foi possível validar as permissões\.|Sem permissão para esta ação\./,
            );
        }
        const writers = effectiveWrites("guide_access_logs");
        expect(writers.every((w) => w.client === "admin")).toBe(true);
      });
  });

  it("registro trocado de imóvel entre a autorização e a gravação: não grava (gravação presa ao imóvel autorizado)", async () => {
    const base = client("user", P.AGENT_EDIT);
    const racing = {
      ...base,
      rpc(fn: string, args: Record<string, string>) {
        // simula escrita concorrente: durante a autorização, o registro passa para o imóvel de outra conta
        if (fn === "user_can_access_property") log(X.LOG_A1).property_id = ID.PROP_B;
        return base.rpc(fn, args);
      },
    };
    const handler = D.updateGuestStayDates as unknown as (a: {
      data: Row;
      context: unknown;
    }) => Promise<unknown>;
    await expect(
      handler({ data: { ...NEW }, context: { supabase: racing, userId: P.AGENT_EDIT } }),
    ).rejects.toThrow("Registro não encontrado.");
    expect(effectiveWrites("guide_access_logs")).toEqual([]);
    expect(log(X.LOG_A1)).toMatchObject({ checkin_date: "2026-12-05", property_id: ID.PROP_B });
  });

  it("nada para mudar: não grava e não consulta permissão", async () => {
    await expect(dates(P.AGENT_NONE, { logId: X.LOG_A1 })).resolves.toEqual({ ok: true });
    expect(effectiveWrites("guide_access_logs")).toEqual([]);
  });

  it("saída antes da entrada é recusada antes de tudo", async () => {
    await expect(
      dates(P.OWNER_A, { logId: X.LOG_A1, checkinDate: "2026-12-10", checkoutDate: "2026-12-09" }),
    ).rejects.toThrow("Data de saída não pode ser anterior à de entrada.");
    expect(effectiveWrites("guide_access_logs")).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("H3-c C2 · horário previsto de chegada: toda a equipe que vê o imóvel (D-H3b-2)", () => {
  for (const [name, uid] of [...MANAGERS, ...TEAM_NOT_MANAGERS])
    it(`${name} altera o horário, pela sessão`, async () => {
      expect(canAccessProperty(uid, ID.PROP_A1)).toBe(true);
      await expect(time(uid, { logId: X.LOG_A1, time: "18:30" })).resolves.toEqual({ ok: true });
      expect(log(X.LOG_A1).guest_arrival_time).toBe("18:30");
      const w = effectiveWrites("guide_access_logs");
      expect(w).toHaveLength(1);
      expect(w[0]).toMatchObject({
        client: "user",
        op: "update",
        rows: 1,
        payload: { guest_arrival_time: "18:30" },
      });
    });

  for (const [name, uid] of OUTSIDE)
    it(`${name}: "Registro não encontrado." e nada é gravado (antes, o servidor dizia ok sem gravar)`, async () => {
      await expect(time(uid, { logId: X.LOG_A1, time: "18:30" })).rejects.toThrow(
        "Registro não encontrado.",
      );
      expect(effectiveWrites("guide_access_logs")).toEqual([]);
      expect(log(X.LOG_A1).guest_arrival_time).toBe("15:00");
    });

  it("limpar o horário (null) segue a mesma regra", async () => {
    await expect(time(P.AGENT_NONE, { logId: X.LOG_A1, time: null })).resolves.toEqual({
      ok: true,
    });
    expect(log(X.LOG_A1).guest_arrival_time).toBeNull();
  });

  it("o horário só toca a coluna do horário (nunca as datas)", async () => {
    await time(P.AGENT_PROVIDER, { logId: X.LOG_A1, time: "09:00" });
    expect(log(X.LOG_A1)).toMatchObject({
      checkin_date: "2026-12-05",
      checkout_date: "2026-12-09",
    });
    expect(Object.keys(effectiveWrites("guide_access_logs")[0]!.payload as object)).toEqual([
      "guest_arrival_time",
    ]);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("H3-c S3 · a tela só oferece 'Usar Airbnb' onde o servidor aceitaria", () => {
  const list = (uid: string, ownerId: string | null = null) =>
    callAs(D.listStayDateEditablePropertyIds, { ownerId }, uid) as Promise<{
      propertyIds: string[];
    }>;

  it("titular e membro com operation_edit: todos os imóveis da conta que veem", async () => {
    expect((await list(P.OWNER_A)).propertyIds.sort()).toEqual([ID.PROP_A1, ID.PROP_A2].sort());
    expect((await list(P.AGENT_EDIT)).propertyIds).toContain(ID.PROP_A1);
  });

  it("membro com operation_edit só em PROP_A2 (que é o que ele vê)", async () => {
    expect((await list(X.AGENT_EDIT_A2)).propertyIds).toEqual([ID.PROP_A2]);
  });

  for (const [name, uid] of TEAM_NOT_MANAGERS)
    it(`${name}: nenhum imóvel`, async () => {
      expect((await list(uid)).propertyIds).toEqual([]);
    });

  it("falha de validação: nenhum imóvel (falha fechada)", async () => {
    state.rpcFail.push("has_member_permission");
    expect((await list(P.AGENT_EDIT)).propertyIds).toEqual([]);
  });

  it("coerência: cada imóvel listado passa em C1, e um imóvel fora da lista é recusado em C1", async () => {
    for (const [, uid] of [...MANAGERS, ...TEAM_NOT_MANAGERS]) {
      const ids = new Set((await list(uid)).propertyIds);
      const r = await dates(uid, { logId: X.LOG_A1, checkinDate: "2026-12-06" }).then(
        () => true,
        () => false,
      );
      expect(r).toBe(ids.has(ID.PROP_A1));
      seed();
    }
  });
});
