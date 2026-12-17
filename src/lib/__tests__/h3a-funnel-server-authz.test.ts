import { beforeEach, describe, expect, it, vi } from "vitest";
import { callAs, client, effectiveWrites, reset, state, type Row } from "./support/h1-memdb";
import { baseTables, ID, P } from "./support/h1-profiles";

/**
 * H3-a (07/12/2026) — correções do funil NO SERVIDOR, com a matriz de perfis pedida pelo titular.
 *
 *  A. upsertArrivalStatus não muda etapa (ver h1-upsert-arrival-status.test.ts);
 *  B. "Limpeza não será realizada" (advanceArrival `skipCleaning`, concludeManualCleaning `skip`) exige gestão;
 *  C. reconciliação do painel: a sessão só lê (escopo pela RLS dela), o client de serviço grava, restrito;
 *  D. setCleaningAssignment: gestão sempre (inclusive `providerId: null`), prestador da conta e vigente, reserva e
 *     registro do guia do PRÓPRIO imóvel.
 * Gestão = `requireOperationEditForProperty`: titular; membro ativo com operation_edit que vê o imóvel; admin SaaS
 * membro ativo da conta (D-H3-4). `clients_manage` sozinho não basta (D-H3-3). Falha fechada.
 *
 * Roda os handlers REAIS contra o banco em memória (support/h1-memdb.ts), que imita a RLS de produção.
 */

vi.mock("@tanstack/react-start", async () => (await import("./support/h1-memdb")).serverFnMock());
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", async () => ({
  supabaseAdmin: (await import("./support/h1-memdb")).client("admin", null),
}));
vi.mock("@/lib/host-milestone/standby.server", () => ({ releaseStandbyCheckins: async () => {} }));
vi.mock("@/lib/ops-push.server", () => ({
  notifyCleaningDone: async () => {},
  notifyCleaningReady: async () => {},
  notifyGuestCheckinReleased: async () => {},
  notifyStaffArrivalStep: async () => {},
}));
vi.mock("@/lib/guest-push.server", () => ({ notifyGuestCheckinReleased: async () => {} }));

const D = await import("@/lib/dashboard.functions");
const M = await import("@/lib/manual-cleaning.functions");
const A = await import("@/lib/cleaning-assign.functions");
const { requireOperationEditForProperty } = await import("@/lib/operation-authz.server");
const R = await import("@/lib/stay-reconciliation.server");

// Perfis além dos da H1 (support/h1-profiles.ts).
const X = {
  ADMIN_MEMBER: "a0000000-0000-4000-8000-000000000009", // admin SaaS E membro ativo da conta A
  AGENT_CLIENTS: "a0000000-0000-4000-8000-00000000000a", // ativo, todos os imóveis, SÓ clients_manage
  AGENT_EDIT_A2: "a0000000-0000-4000-8000-00000000000b", // operation_edit, mas só vê PROP_A2
  CANCELED_PROVIDER: "a0000000-0000-4000-8000-00000000000c", // membro ativo cujo cadastro de prestador está cancelado
  SP_INACTIVE_A: "a0000000-0000-4000-8000-00000000c5a4",
  SP_PAUSED_A: "a0000000-0000-4000-8000-00000000c5a5",
  SP_CANCELED_USER_A: "a0000000-0000-4000-8000-00000000c5a6",
  LOG_A1: "a0000000-0000-4000-8000-0000000010a1",
  LOG_A2: "a0000000-0000-4000-8000-0000000010a2",
} as const;

function seed() {
  const t = baseTables();
  t.user_roles!.push({ user_id: X.ADMIN_MEMBER, role: "admin" });
  t.account_members!.push(
    { owner_id: P.OWNER_A, member_user_id: X.ADMIN_MEMBER, status: "active", all_properties: true },
    {
      owner_id: P.OWNER_A,
      member_user_id: X.AGENT_CLIENTS,
      status: "active",
      all_properties: true,
    },
    {
      owner_id: P.OWNER_A,
      member_user_id: X.AGENT_EDIT_A2,
      status: "active",
      all_properties: false,
    },
    {
      owner_id: P.OWNER_A,
      member_user_id: X.CANCELED_PROVIDER,
      status: "active",
      all_properties: false,
    },
  );
  t.property_assignments!.push(
    { user_id: X.AGENT_EDIT_A2, property_id: ID.PROP_A2, status: "active" },
    { user_id: X.CANCELED_PROVIDER, property_id: ID.PROP_A1, status: "active" },
  );
  t.account_member_permissions!.push(
    {
      owner_id: P.OWNER_A,
      member_user_id: X.AGENT_CLIENTS,
      permission: "clients_manage",
      granted: true,
    },
    {
      owner_id: P.OWNER_A,
      member_user_id: X.AGENT_EDIT_A2,
      permission: "operation_edit",
      granted: true,
    },
  );
  t.service_providers!.push(
    { id: X.SP_INACTIVE_A, account_owner_id: P.OWNER_A, status: "inactive", name: "Inativo A" },
    { id: X.SP_PAUSED_A, account_owner_id: P.OWNER_A, status: "paused", name: "Pausado A" },
    {
      id: X.SP_CANCELED_USER_A,
      account_owner_id: P.OWNER_A,
      member_user_id: X.CANCELED_PROVIDER,
      status: "canceled",
      name: "Prestador cancelado A",
    },
  );
  t.guide_access_logs!.push(
    {
      id: X.LOG_A1,
      property_id: ID.PROP_A1,
      checkin_date: "2026-12-05",
      checkout_date: "2026-12-09",
    },
    {
      id: X.LOG_A2,
      property_id: ID.PROP_A2,
      checkin_date: "2026-12-07",
      checkout_date: "2026-12-10",
    },
  );
  reset(t);
}
beforeEach(seed);

const row = (id: string) => state.tables.guest_arrival_status!.find((r) => r.id === id) as Row;
const rowsOf = (pred: (r: Row) => boolean) => state.tables.guest_arrival_status!.filter(pred);

/** Quem tem a autoridade de gestão em PROP_A1, e quem não tem. */
const MANAGERS = [
  ["titular", P.OWNER_A],
  ["admin SaaS membro ativo", X.ADMIN_MEMBER],
  ["membro com operation_edit", P.AGENT_EDIT],
] as const;
const NOT_MANAGERS = [
  ["admin SaaS NÃO membro", P.SAAS_ADMIN],
  ["membro sem operation_edit", P.AGENT_NONE],
  ["membro com operation_edit negado", P.AGENT_DENIED],
  ["membro só com clients_manage", X.AGENT_CLIENTS],
  ["membro com operation_edit que não vê o imóvel", X.AGENT_EDIT_A2],
  ["prestador ativo", P.AGENT_PROVIDER],
  ["prestador cancelado", X.CANCELED_PROVIDER],
  ["membro inativo", P.AGENT_INACTIVE],
  ["sem vínculo", P.OUTSIDER],
  ["titular de outra conta", P.OWNER_B],
  ["usuário de outra conta", P.PROVIDER_B_USER],
] as const;

// ---------------------------------------------------------------------------------------------------------------
describe("H3-a · autoridade de gestão (requireOperationEditForProperty)", () => {
  const check = (uid: string, pid: string | null = ID.PROP_A1) =>
    requireOperationEditForProperty(client("user", uid) as never, uid, pid);

  for (const [name, uid] of MANAGERS)
    it(`${name} passa`, async () => {
      await expect(check(uid)).resolves.toBeUndefined();
    });
  for (const [name, uid] of NOT_MANAGERS)
    it(`${name} é recusado`, async () => {
      await expect(check(uid)).rejects.toThrow(/Sem permissão|Registro não encontrado/);
    });

  it("membro com operation_edit passa no imóvel que vê (PROP_A2) e é recusado no que não vê (PROP_A1)", async () => {
    await expect(check(X.AGENT_EDIT_A2, ID.PROP_A2)).resolves.toBeUndefined();
    await expect(check(X.AGENT_EDIT_A2, ID.PROP_A1)).rejects.toThrow(/Sem permissão/);
  });

  describe("falha na consulta de autorização = recusa", () => {
    const cases: Array<[string, () => void, string[]]> = [
      [
        "leitura do imóvel",
        () => state.failSelect.push({ table: "properties", client: "*" }),
        [P.OWNER_A, P.AGENT_EDIT, X.ADMIN_MEMBER],
      ],
      [
        "has_member_permission",
        () => state.rpcFail.push("has_member_permission"),
        [P.AGENT_EDIT, X.ADMIN_MEMBER, P.AGENT_NONE],
      ],
      [
        "user_can_access_property",
        () => state.rpcFail.push("user_can_access_property"),
        [P.AGENT_EDIT],
      ],
      ["has_role", () => state.rpcFail.push("has_role"), [X.ADMIN_MEMBER, P.AGENT_NONE]],
      [
        "is_account_member",
        () => state.rpcFail.push("is_account_member"),
        [X.ADMIN_MEMBER, P.SAAS_ADMIN],
      ],
    ];
    for (const [what, arm, uids] of cases)
      it(`${what}`, async () => {
        arm();
        for (const uid of uids)
          await expect(check(uid), uid).rejects.toThrow(/Não foi possível validar/);
      });
    it("o titular não depende das RPCs (só da leitura do imóvel)", async () => {
      state.rpcError = "rpc fora do ar";
      await expect(check(P.OWNER_A)).resolves.toBeUndefined();
    });
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("H3-a · B. advanceArrival", () => {
  const adv = (uid: string, data: Row) => callAs(D.advanceArrival, data, uid);
  const checkout = () =>
    rowsOf((r) => r.reservation_id === ID.RES_A1_DONE && r.kind === "checkout")[0] as Row;

  describe("avanço normal (preservado: execução segue aberta a quem vê o imóvel)", () => {
    // sem a estadia "não compareceu" de PROP_A1 (ela trava o check-in seguinte, regra de negócio preservada)
    beforeEach(() => {
      state.tables.guest_arrival_status = state.tables.guest_arrival_status!.filter(
        (r) => r.id !== "gas-a1-noshow",
      );
      state.tables.property_reservations = state.tables.property_reservations!.filter(
        (r) => r.id !== ID.RES_A1_NOSHOW,
      );
    });
    for (const [name, uid] of [
      ["titular", P.OWNER_A],
      ["membro sem operation_edit", P.AGENT_NONE],
      ["prestador ativo", P.AGENT_PROVIDER],
    ] as const)
      it(`${name} faz check-in, check-out e conclui a limpeza com tipo; reenvio é idempotente`, async () => {
        await expect(
          adv(uid, { reservationId: ID.RES_A1_DONE, from: "stay" }),
        ).resolves.toMatchObject({ ok: true });
        expect(checkout()).toMatchObject({ status: "done" });

        await expect(
          adv(uid, { reservationId: ID.RES_A1_DONE, from: "cleaning", cleaningType: "normal" }),
        ).resolves.toMatchObject({ ok: true });
        expect(checkout()).toMatchObject({ cleaning_type: "normal", cleaning_price_cents: 10000 });
        expect(checkout().concluded_at).toEqual(expect.any(String));

        // com a estadia anterior encerrada, o check-in seguinte é liberado
        await expect(
          adv(uid, { reservationId: ID.RES_A1_PENDING, from: "checkin" }),
        ).resolves.toMatchObject({ ok: true });
        expect(row("gas-a1-pending").status).toBe("done");

        // fila offline: o mesmo pedido chega de novo depois do sucesso
        const before = state.writes.length;
        await expect(
          adv(uid, { reservationId: ID.RES_A1_DONE, from: "cleaning", cleaningType: "completa" }),
        ).resolves.toMatchObject({ ok: true, alreadyDone: expect.anything() });
        expect(checkout()).toMatchObject({ cleaning_type: "normal" });
        expect(
          state.writes
            .slice(before)
            .filter((w) => w.table === "guest_arrival_status" && w.rows > 0),
        ).toEqual([]);
      });
  });

  describe('"Limpeza não será realizada" (skipCleaning)', () => {
    const skip = { reservationId: ID.RES_A1_DONE, from: "stay", skipCleaning: true };

    for (const [name, uid] of MANAGERS)
      it(`${name} pula a limpeza; reenvio é idempotente`, async () => {
        await expect(adv(uid, skip)).resolves.toMatchObject({ ok: true });
        expect(checkout()).toMatchObject({
          status: "done",
          cleaning_type: null,
          cleaning_price_cents: null,
        });
        expect(checkout().concluded_at).toEqual(expect.any(String));
        const at = checkout().concluded_at;
        await expect(adv(uid, skip)).resolves.toMatchObject({ ok: true });
        expect(checkout().concluded_at).toBe(at);
      });

    for (const [name, uid] of NOT_MANAGERS)
      it(`${name} NÃO pula a limpeza (nada é gravado)`, async () => {
        await expect(adv(uid, skip)).rejects.toThrow(
          /Sem permissão|Registro não encontrado|Não foi possível/,
        );
        expect(effectiveWrites("guest_arrival_status")).toEqual([]);
        expect(checkout()).toMatchObject({ status: "pending" });
        expect(checkout().concluded_at).toBeUndefined();
      });

    it("reenvio de quem não tem gestão é recusado mesmo depois de o titular já ter pulado", async () => {
      await adv(P.OWNER_A, skip);
      state.writes = [];
      await expect(adv(P.AGENT_NONE, skip)).rejects.toThrow(/Sem permissão/);
      expect(effectiveWrites("guest_arrival_status")).toEqual([]);
    });

    it("pelo registro do guia (logId) vale a mesma trava, no imóvel do registro", async () => {
      await expect(
        adv(P.AGENT_NONE, { logId: X.LOG_A1, from: "stay", skipCleaning: true }),
      ).rejects.toThrow(/Sem permissão/);
      await expect(
        adv(X.AGENT_EDIT_A2, { logId: X.LOG_A2, from: "stay", skipCleaning: true }),
      ).resolves.toMatchObject({ ok: true });
    });

    it("falha na consulta de permissão: não pula", async () => {
      state.rpcFail.push("has_member_permission");
      await expect(adv(P.AGENT_EDIT, skip)).rejects.toThrow(/Não foi possível validar/);
      expect(effectiveWrites("guest_arrival_status")).toEqual([]);
    });
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("H3-a · B. concludeManualCleaning", () => {
  const conclude = (uid: string, skip?: boolean) =>
    callAs(M.concludeManualCleaning, { statusId: ID.MANUAL_A1, ...(skip ? { skip } : {}) }, uid);

  for (const [name, uid] of [
    ["titular", P.OWNER_A],
    ["membro sem operation_edit", P.AGENT_NONE],
    ["prestador ativo", P.AGENT_PROVIDER],
  ] as const)
    it(`${name} conclui a limpeza feita (tipo e preço oficiais); reenvio é idempotente`, async () => {
      await expect(conclude(uid)).resolves.toEqual({ ok: true });
      expect(row(ID.MANUAL_A1)).toMatchObject({
        cleaning_type: "normal",
        cleaning_price_cents: 10000,
        cleaning_done_by: uid,
      });
      const at = row(ID.MANUAL_A1).concluded_at;
      await expect(conclude(uid)).resolves.toEqual({ ok: true });
      expect(row(ID.MANUAL_A1).concluded_at).toBe(at);
    });

  for (const [name, uid] of MANAGERS)
    it(`${name} marca "Limpeza não será realizada"`, async () => {
      await expect(conclude(uid, true)).resolves.toEqual({ ok: true });
      expect(row(ID.MANUAL_A1)).toMatchObject({ cleaning_type: null, cleaning_price_cents: null });
      expect(row(ID.MANUAL_A1).concluded_at).toEqual(expect.any(String));
    });

  for (const [name, uid] of NOT_MANAGERS)
    it(`${name} NÃO marca "Limpeza não será realizada"`, async () => {
      await expect(conclude(uid, true)).rejects.toThrow(
        /Sem permissão|Limpeza não encontrada|Registro não encontrado/,
      );
      expect(effectiveWrites("guest_arrival_status")).toEqual([]);
      expect(row(ID.MANUAL_A1).concluded_at).toBeNull();
    });

  it("pedido de pular sobre limpeza já concluída: quem não tem gestão é recusado (trava antes da idempotência)", async () => {
    await conclude(P.AGENT_PROVIDER);
    await expect(conclude(P.AGENT_PROVIDER, true)).rejects.toThrow(/Sem permissão/);
    await expect(conclude(P.OWNER_A, true)).resolves.toEqual({ ok: true });
    expect(row(ID.MANUAL_A1).cleaning_type).toBe("normal");
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("H3-a · D. setCleaningAssignment", () => {
  const assign = (uid: string, providerId: string | null, extra: Row = {}) =>
    callAs(
      A.setCleaningAssignment,
      { propertyId: ID.PROP_A1, reservationId: ID.RES_A1_DONE, providerId, ...extra },
      uid,
    );
  const out = () => row("gas-a1-out");

  for (const [name, uid] of MANAGERS)
    it(`${name} direciona e retira (reserva, registro do guia e limpeza manual)`, async () => {
      await expect(assign(uid, ID.SP_OTHER_A)).resolves.toEqual({ ok: true });
      expect(out().assigned_provider_id).toBe(ID.SP_OTHER_A);
      await expect(assign(uid, null)).resolves.toEqual({ ok: true });
      expect(out().assigned_provider_id).toBeNull();
      await expect(
        callAs(
          A.setCleaningAssignment,
          { propertyId: ID.PROP_A1, logId: X.LOG_A1, providerId: ID.SP_PROVIDER_A },
          uid,
        ),
      ).resolves.toEqual({ ok: true });
      await expect(
        callAs(
          A.setCleaningAssignment,
          { propertyId: ID.PROP_A1, statusId: ID.MANUAL_A1, providerId: null },
          uid,
        ),
      ).resolves.toEqual({ ok: true });
    });

  for (const [name, uid] of NOT_MANAGERS) {
    it(`${name} NÃO direciona nem retira`, async () => {
      out().assigned_provider_id = ID.SP_PROVIDER_A;
      row(ID.MANUAL_A1).assigned_provider_id = ID.SP_PROVIDER_A;
      await expect(assign(uid, ID.SP_OTHER_A)).rejects.toThrow(
        /Sem permissão|Registro não encontrado/,
      );
      await expect(assign(uid, null)).rejects.toThrow(/Sem permissão|Registro não encontrado/);
      await expect(
        callAs(
          A.setCleaningAssignment,
          { propertyId: ID.PROP_A1, statusId: ID.MANUAL_A1, providerId: null },
          uid,
        ),
      ).rejects.toThrow(/Sem permissão|Registro não encontrado/);
      expect(out().assigned_provider_id).toBe(ID.SP_PROVIDER_A);
      expect(row(ID.MANUAL_A1).assigned_provider_id).toBe(ID.SP_PROVIDER_A);
      expect(effectiveWrites("guest_arrival_status")).toEqual([]);
    });
  }

  describe("destinatário", () => {
    it("prestador cancelado, inativo ou cancelado com usuário são recusados", async () => {
      for (const sp of [ID.SP_CANCELED_A, X.SP_INACTIVE_A, X.SP_CANCELED_USER_A])
        await expect(assign(P.OWNER_A, sp), sp).rejects.toThrow(/cancelado ou inativo/);
      expect(out().assigned_provider_id).toBeUndefined();
    });
    it("prestador pausado segue recebendo (fora do escopo da H3-a)", async () => {
      await expect(assign(P.OWNER_A, X.SP_PAUSED_A)).resolves.toEqual({ ok: true });
    });
    it("admin SaaS membro ativo (que LÊ todos os prestadores) não direciona para prestador de outra conta", async () => {
      await expect(assign(X.ADMIN_MEMBER, ID.SP_B)).rejects.toThrow(/não pertence à conta/);
      expect(out().assigned_provider_id).toBeUndefined();
    });
    it("prestador de outra conta e prestador inexistente são recusados", async () => {
      await expect(assign(P.OWNER_A, ID.SP_B)).rejects.toThrow(/não pertence à conta/);
      await expect(assign(P.OWNER_A, ID.SP_MISSING)).rejects.toThrow(/não pertence à conta/);
      expect(out().assigned_provider_id).toBeUndefined();
    });
    it("providerCanReceiveCleaning: grafias aceitas e recusadas", () => {
      for (const s of ["canceled", "cancelled", "Cancelado", " inactive ", "inativo"])
        expect(A.providerCanReceiveCleaning(s), s).toBe(false);
      for (const s of [
        "active",
        "ativo",
        "paused",
        "canceling",
        "documentation",
        "contract",
        "signature",
      ])
        expect(A.providerCanReceiveCleaning(s), s).toBe(true);
    });
  });

  describe("H3-N1 · a estadia tem de ser do imóvel informado", () => {
    const before = () => state.tables.guest_arrival_status!.length;
    it("reserva de OUTRO imóvel da mesma conta é recusada e não ocupa a chave única", async () => {
      const n = before();
      await expect(assign(P.OWNER_A, ID.SP_OTHER_A, { reservationId: ID.RES_A2 })).rejects.toThrow(
        /não pertence a este imóvel/,
      );
      expect(state.tables.guest_arrival_status!.length).toBe(n);
      expect(rowsOf((r) => r.reservation_id === ID.RES_A2 && r.kind === "checkout")).toEqual([]);
    });
    it("reserva de OUTRA conta é recusada (invisível ⇒ não pertence) e não ocupa a chave única", async () => {
      await expect(assign(P.OWNER_A, null, { reservationId: ID.RES_B })).rejects.toThrow(
        /não pertence a este imóvel/,
      );
      expect(rowsOf((r) => r.reservation_id === ID.RES_B && r.kind === "checkout")).toHaveLength(1); // só a original
      expect(row("gas-b-out").property_id).toBe(ID.PROP_B);
    });
    it("registro do guia de outro imóvel é recusado", async () => {
      await expect(
        callAs(
          A.setCleaningAssignment,
          { propertyId: ID.PROP_A1, logId: X.LOG_A2, providerId: ID.SP_OTHER_A },
          P.OWNER_A,
        ),
      ).rejects.toThrow(/não pertence a este imóvel/);
    });
    it("reserva certa com registro do guia de outro imóvel também é recusada", async () => {
      await expect(assign(P.OWNER_A, ID.SP_OTHER_A, { logId: X.LOG_A2 })).rejects.toThrow(
        /não pertence a este imóvel/,
      );
      expect(out().assigned_provider_id).toBeUndefined();
    });
    it("sem linha de check-out ainda: cria a do PRÓPRIO imóvel", async () => {
      await expect(
        assign(P.OWNER_A, ID.SP_OTHER_A, { reservationId: ID.RES_A1_PENDING }),
      ).resolves.toEqual({ ok: true });
      const created = rowsOf(
        (r) => r.reservation_id === ID.RES_A1_PENDING && r.kind === "checkout",
      );
      expect(created).toHaveLength(1);
      expect(created[0]).toMatchObject({
        property_id: ID.PROP_A1,
        assigned_provider_id: ID.SP_OTHER_A,
      });
    });
    it("linha de check-out da mesma reserva gravada em outro imóvel não é reaproveitada", async () => {
      // dado legado/forjado: linha da reserva A1 com o imóvel A2
      state.tables.guest_arrival_status!.push({
        id: "gas-forged",
        property_id: ID.PROP_A2,
        reservation_id: ID.RES_A1_PENDING,
        kind: "checkout",
        status: "pending",
      });
      await assign(P.OWNER_A, ID.SP_OTHER_A, { reservationId: ID.RES_A1_PENDING });
      expect(row("gas-forged").assigned_provider_id).toBeUndefined();
    });
  });

  describe("falha de leitura = recusa, sem escrita", () => {
    for (const table of [
      "service_providers",
      "property_reservations",
      "guide_access_logs",
      "guest_arrival_status",
    ])
      it(table, async () => {
        state.failSelect.push({ table, client: "user" });
        const data =
          table === "guide_access_logs"
            ? { propertyId: ID.PROP_A1, logId: X.LOG_A1, providerId: ID.SP_OTHER_A }
            : { propertyId: ID.PROP_A1, reservationId: ID.RES_A1_DONE, providerId: ID.SP_OTHER_A };
        await expect(callAs(A.setCleaningAssignment, data, P.OWNER_A)).rejects.toThrow(
          /Não foi possível validar/,
        );
        expect(effectiveWrites("guest_arrival_status")).toEqual([]);
      });
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("H3-a · C. reconciliação do painel", () => {
  const TODAY = "2026-12-07";
  const RES_OLD_A1 = "a0000000-0000-4000-8000-00000000f0a1";
  const RES_NOW_A1 = "a0000000-0000-4000-8000-00000000f0a2";
  const RES_OLD_A2 = "a0000000-0000-4000-8000-00000000f0b1";
  const RES_NOW_A2 = "a0000000-0000-4000-8000-00000000f0b2";
  const RES_LATE_A1 = "a0000000-0000-4000-8000-00000000f0a3";
  const RES_OLD_B = "b0000000-0000-4000-8000-00000000f0c1";
  const RES_NOW_B = "b0000000-0000-4000-8000-00000000f0c2";

  function scenario() {
    const r = (id: string, property_id: string, checkin_date: string, checkout_date: string) => ({
      id,
      property_id,
      source: "channex",
      status: "confirmed",
      checkin_date,
      checkout_date,
    });
    state.tables.property_reservations = [
      r(RES_OLD_A1, ID.PROP_A1, "2026-12-01", "2026-12-04"),
      r(RES_NOW_A1, ID.PROP_A1, "2026-12-05", "2026-12-06"),
      r(RES_LATE_A1, ID.PROP_A1, "2026-12-06", "2026-12-12"), // saída adiada (previsão velha)
      r(RES_OLD_A2, ID.PROP_A2, "2026-12-01", "2026-12-04"),
      r(RES_NOW_A2, ID.PROP_A2, "2026-12-05", "2026-12-09"),
      r(RES_OLD_B, ID.PROP_B, "2026-12-01", "2026-12-04"),
      r(RES_NOW_B, ID.PROP_B, "2026-12-05", "2026-12-09"),
    ];
    const ci = (id: string, property_id: string, reservation_id: string) => ({
      id,
      property_id,
      reservation_id,
      kind: "checkin",
      status: "pending",
      concluded_at: null,
    });
    state.tables.guest_arrival_status = [
      ci("old-a1", ID.PROP_A1, RES_OLD_A1),
      ci("old-a2", ID.PROP_A2, RES_OLD_A2),
      ci("old-b", ID.PROP_B, RES_OLD_B),
      {
        id: "late-a1-out",
        property_id: ID.PROP_A1,
        reservation_id: RES_LATE_A1,
        kind: "checkout",
        status: "done",
        done_at: "2026-12-06T13:00:00Z",
        arrival_date_override: "2026-12-06",
        arrival_date_base: "2026-12-06",
        concluded_at: null,
        cleaning_type: null,
      },
      {
        id: "late-a1-in",
        property_id: ID.PROP_A1,
        reservation_id: RES_LATE_A1,
        kind: "checkin",
        status: "done",
        concluded_at: "2026-12-06T13:00:00Z",
      },
    ];
    state.writes = [];
  }
  beforeEach(scenario);

  const run = async (uid: string, propIds: string[]) => {
    const sb = client("user", uid) as never;
    const writer = await R.reconciliationWriter();
    const superseded = await R.reconcileSupersededStays(sb, propIds, TODAY, {
      writer,
      viewerId: uid,
    });
    const postponed = await R.reconcilePostponedCheckouts(sb, propIds, TODAY, {
      writer,
      viewerId: uid,
    });
    return { superseded, postponed };
  };
  const ALL = [ID.PROP_A1, ID.PROP_A2, ID.PROP_B];

  it("titular: mesmo resultado de antes nos imóveis dele (fecha check-ins superados, reabre a saída adiada)", async () => {
    await expect(run(P.OWNER_A, ALL)).resolves.toEqual({ superseded: 2, postponed: 1 });
    expect(row("old-a1").concluded_at).toEqual(expect.any(String));
    expect(row("old-a2").concluded_at).toEqual(expect.any(String));
    expect(row("late-a1-out")).toMatchObject({
      status: "pending",
      done_at: null,
      arrival_date_override: null,
      arrival_date_base: null,
    });
    expect(row("late-a1-in").concluded_at).toBeNull();
    // conta B: intocada, mesmo com o id dela na lista
    expect(row("old-b").concluded_at).toBeNull();
  });

  it("toda escrita sai pelo client de SERVIÇO; a sessão só lê", async () => {
    await run(P.AGENT_NONE, ALL);
    const writes = state.writes.filter((w) => w.op !== "select" && w.rows > 0);
    expect(writes.length).toBeGreaterThan(0);
    expect(writes.every((w) => w.client === "admin")).toBe(true);
    expect(state.writes.filter((w) => w.client === "user" && w.op !== "select")).toEqual([]);
  });

  it("prestador (vê só PROP_A1): reconcilia só PROP_A1, mesmo pedindo todos os imóveis", async () => {
    await expect(run(P.AGENT_PROVIDER, ALL)).resolves.toEqual({ superseded: 1, postponed: 1 });
    expect(row("old-a1").concluded_at).toEqual(expect.any(String));
    expect(row("old-a2").concluded_at).toBeNull();
    expect(row("old-b").concluded_at).toBeNull();
  });

  it("membro com operation_edit restrito a PROP_A2: só PROP_A2", async () => {
    await expect(run(X.AGENT_EDIT_A2, ALL)).resolves.toEqual({ superseded: 1, postponed: 0 });
    expect(row("old-a2").concluded_at).toEqual(expect.any(String));
    expect(row("old-a1").concluded_at).toBeNull();
    expect(row("late-a1-out").status).toBe("done");
  });

  for (const [name, uid] of [
    ["sem vínculo", P.OUTSIDER],
    ["membro inativo", P.AGENT_INACTIVE],
  ] as const)
    it(`${name}: nada, mesmo informando ids da conta A`, async () => {
      await expect(run(uid, ALL)).resolves.toEqual({ superseded: 0, postponed: 0 });
      expect(state.writes.filter((w) => w.op !== "select" && w.rows > 0)).toEqual([]);
    });

  it("titular de OUTRA conta informando os imóveis da conta A: só a conta dele", async () => {
    await expect(run(P.OWNER_B, ALL)).resolves.toEqual({ superseded: 1, postponed: 0 });
    expect(row("old-b").concluded_at).toEqual(expect.any(String));
    expect(row("old-a1").concluded_at).toBeNull();
    expect(row("late-a1-out").status).toBe("done");
  });

  it("admin SaaS NÃO membro: lê todas as reservas, mas não grava em conta da qual não é membro (como antes)", async () => {
    // "SaaS admin reads all" dá a leitura; a confirmação por user_can_access_property (regra da RLS de escrita do
    // funil, sem admin) mantém a escrita fora das contas dele, igual a quando ele gravava com a própria sessão.
    await expect(run(P.SAAS_ADMIN, ALL)).resolves.toEqual({ superseded: 0, postponed: 0 });
    expect(state.writes.filter((w) => w.op !== "select" && w.rows > 0)).toEqual([]);
  });
  it("admin SaaS membro ativo da conta A: reconcilia a conta A, não a B", async () => {
    await expect(run(X.ADMIN_MEMBER, ALL)).resolves.toEqual({ superseded: 2, postponed: 1 });
    expect(row("old-b").concluded_at).toBeNull();
  });
  it("falha ao confirmar o acesso (user_can_access_property): lança e não grava nada", async () => {
    state.rpcFail.push("user_can_access_property");
    await expect(run(P.OWNER_A, ALL)).rejects.toThrow(/Não foi possível validar/);
    expect(state.writes.filter((w) => w.op !== "select" && w.rows > 0)).toEqual([]);
  });
  it("com writer e sem viewerId: recusa (nunca grava com o client de serviço sem saber quem pediu)", async () => {
    const writer = await R.reconciliationWriter();
    await expect(
      R.reconcileSupersededStays(client("user", P.OWNER_A) as never, ALL, TODAY, { writer }),
    ).rejects.toThrow(/viewerId/);
    expect(state.writes.filter((w) => w.op !== "select" && w.rows > 0)).toEqual([]);
  });

  it("falha ao ler as reservas com a sessão: lança e não grava nada", async () => {
    state.failSelect.push({ table: "property_reservations", client: "user" });
    await expect(run(P.OWNER_A, ALL)).rejects.toBeTruthy();
    expect(state.writes.filter((w) => w.op !== "select" && w.rows > 0)).toEqual([]);
  });

  it("sem `writer` (cron com o client de serviço): comportamento de sempre, num client só", async () => {
    const admin = client("admin", null) as never;
    await expect(R.reconcileSupersededStays(admin, ALL, TODAY)).resolves.toBe(3);
  });

  it("o painel (listDashboardArrivalsBatch) passa o client de serviço como writer; o quadro nunca liga o escritor de serviço", async () => {
    const { readFileSync } = await import("node:fs");
    const dash = readFileSync("src/lib/dashboard.functions.ts", "utf8");
    const board = readFileSync("src/lib/arrival-board.server.ts", "utf8");
    for (const fn of ["reconcileSupersededStays", "reconcilePostponedCheckouts"]) {
      expect(dash).toMatch(
        new RegExp(
          `recon\\.${fn}\\(context\\.supabase as never, propIds, today, \\{\\s*writer,\\s*viewerId: context\\.userId,`,
        ),
      );
      // M7.5.10 G6: o ramo `viewerId` do quadro não tinha chamador (o painel reconcilia antes, com `skipReconcile`)
      // e deixava o escritor de serviço alcançável pelo Assistente. O quadro reconcilia só no client recebido.
      expect(board).toContain(`await ${fn}(supabase, propIds, today);`);
    }
    expect(board).not.toMatch(/reconciliationWriter|viewerId:/);
  });
});
