import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callAs, effectiveWrites, reset, state, type Row } from "./support/h1-memdb";

/**
 * H1 — CARACTERIZAÇÃO (07/12/2026) da autorização do funil no SERVIDOR, sem mudar comportamento.
 *
 * Roda os handlers reais (revertArrival, markNoShow, upsertArrivalStatus, concludeManualCleaning,
 * reopenManualCleaning) e a trava `requireOperationEditForProperty` contra o banco em memória
 * (support/h1-memdb.ts), com os perfis da consulta Q4 de produção.
 *
 *  - `it`       = contrato que já vale e precisa continuar valendo;
 *  - `it.fails` = contrato de segurança esperado que hoje NÃO vale (gap do laudo, com ID). Passa enquanto o gap
 *                 existir; a correção o transforma em falha, e aí `it.fails` vira `it`;
 *  - `it.todo`  = contrato que depende de decisão do titular.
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
}));

const D = await import("@/lib/dashboard.functions");
const M = await import("@/lib/manual-cleaning.functions");
const { requireOperationEditForProperty, propertyOfStay } =
  await import("@/lib/operation-authz.server");
const { client } = await import("./support/h1-memdb");

const OWNER_A = "a0000000-0000-4000-8000-000000000001";
const AGENT_EDIT = "a0000000-0000-4000-8000-000000000002"; // operation_view + operation_edit
const AGENT_NONE = "a0000000-0000-4000-8000-000000000003"; // ativo, todos os imóveis, sem linhas de permissão
const AGENT_PROVIDER = "a0000000-0000-4000-8000-000000000004"; // ativo, prestador, só PROP_A1 atribuído
const AGENT_DENIED = "a0000000-0000-4000-8000-000000000005"; // operation_edit granted=false
const AGENT_INACTIVE = "a0000000-0000-4000-8000-000000000006"; // inativo com operation_edit gravado
const OUTSIDER = "a0000000-0000-4000-8000-000000000007"; // sem vínculo
const SAAS_ADMIN = "a0000000-0000-4000-8000-000000000008";
const OWNER_B = "b0000000-0000-4000-8000-000000000001";

const PROP_A1 = "a0000000-0000-4000-8000-0000000000a1";
const PROP_A2 = "a0000000-0000-4000-8000-0000000000a2";
const PROP_B = "b0000000-0000-4000-8000-0000000000b1";
const RES_A1 = "a0000000-0000-4000-8000-00000000f001";
const RES_A2 = "a0000000-0000-4000-8000-00000000f002";
const RES_B = "b0000000-0000-4000-8000-00000000f001";
const MANUAL_A1 = "a0000000-0000-4000-8000-00000000e0a1";

function seed() {
  reset({
    properties: [
      {
        id: PROP_A1,
        owner_id: OWNER_A,
        cleaning_price_normal_cents: 10000,
        cleaning_price_full_cents: 20000,
      },
      { id: PROP_A2, owner_id: OWNER_A },
      { id: PROP_B, owner_id: OWNER_B },
    ],
    user_roles: [{ user_id: SAAS_ADMIN, role: "admin" }],
    account_members: [
      { owner_id: OWNER_A, member_user_id: AGENT_EDIT, status: "active", all_properties: true },
      { owner_id: OWNER_A, member_user_id: AGENT_NONE, status: "active", all_properties: true },
      {
        owner_id: OWNER_A,
        member_user_id: AGENT_PROVIDER,
        status: "active",
        all_properties: false,
      },
      { owner_id: OWNER_A, member_user_id: AGENT_DENIED, status: "active", all_properties: true },
      {
        owner_id: OWNER_A,
        member_user_id: AGENT_INACTIVE,
        status: "inactive",
        all_properties: true,
      },
    ],
    property_assignments: [{ user_id: AGENT_PROVIDER, property_id: PROP_A1, status: "active" }],
    service_providers: [{ id: "sp-1", owner_id: OWNER_A, member_user_id: AGENT_PROVIDER }],
    account_member_permissions: [
      {
        owner_id: OWNER_A,
        member_user_id: AGENT_EDIT,
        permission: "operation_view",
        granted: true,
      },
      {
        owner_id: OWNER_A,
        member_user_id: AGENT_EDIT,
        permission: "operation_edit",
        granted: true,
      },
      {
        owner_id: OWNER_A,
        member_user_id: AGENT_DENIED,
        permission: "operation_edit",
        granted: false,
      },
      {
        owner_id: OWNER_A,
        member_user_id: AGENT_INACTIVE,
        permission: "operation_edit",
        granted: true,
      },
    ],
    property_reservations: [
      { id: RES_A1, property_id: PROP_A1, checkin_date: "2026-12-05", checkout_date: "2026-12-09" },
      { id: RES_A2, property_id: PROP_A2, checkin_date: "2026-12-07", checkout_date: "2026-12-10" },
      { id: RES_B, property_id: PROP_B, checkin_date: "2026-12-05", checkout_date: "2026-12-09" },
    ],
    guide_access_logs: [],
    guest_arrival_status: [
      {
        id: "gas-a1-in",
        property_id: PROP_A1,
        reservation_id: RES_A1,
        kind: "checkin",
        status: "done",
        done_at: "2026-12-05T15:00:00Z",
      },
      {
        id: "gas-a2-in",
        property_id: PROP_A2,
        reservation_id: RES_A2,
        kind: "checkin",
        status: "pending",
      },
      {
        id: "gas-b-in",
        property_id: PROP_B,
        reservation_id: RES_B,
        kind: "checkin",
        status: "done",
      },
      {
        id: MANUAL_A1,
        property_id: PROP_A1,
        kind: "checkout",
        status: "done",
        manual: true,
        manual_cleaning_type: "normal",
        concluded_at: null,
      },
    ],
  });
}
beforeEach(seed);

const row = (id: string) => state.tables.guest_arrival_status!.find((r) => r.id === id) as Row;
const DENIED = /Sem permissão|Registro não encontrado|Limpeza não encontrada/;

// ---------------------------------------------------------------------------------------------------------------
describe("H1 · requireOperationEditForProperty (operation-authz.server.ts)", () => {
  const check = (uid: string, pid: string | null) =>
    requireOperationEditForProperty(client("user", uid) as never, uid, pid);

  it("titular passa sem consultar permissão de membro", async () => {
    await expect(check(OWNER_A, PROP_A1)).resolves.toBeUndefined();
  });
  it("admin SaaS passa (has_role)", async () => {
    state.tables.properties!.push({ id: "p-admin-visible", owner_id: OWNER_A });
    // o admin não é membro: a leitura do imóvel na RLS imitada só vale para a conta; damos visibilidade explícita
    state.tables.account_members!.push({
      owner_id: OWNER_A,
      member_user_id: SAAS_ADMIN,
      status: "active",
      all_properties: true,
    });
    await expect(check(SAAS_ADMIN, PROP_A1)).resolves.toBeUndefined();
  });
  it("membro com operation_edit passa", async () => {
    await expect(check(AGENT_EDIT, PROP_A1)).resolves.toBeUndefined();
  });
  it("membro sem registro, negado, prestador e inativo são recusados", async () => {
    for (const uid of [AGENT_NONE, AGENT_DENIED, AGENT_PROVIDER, AGENT_INACTIVE])
      await expect(check(uid, PROP_A1), uid).rejects.toThrow(/Sem permissão/);
  });
  it("sem vínculo e outra conta são recusados (imóvel invisível ⇒ sem dono ⇒ recusa)", async () => {
    await expect(check(OUTSIDER, PROP_A1)).rejects.toThrow(/Sem permissão/);
    await expect(check(OWNER_B, PROP_A1)).rejects.toThrow(/Sem permissão/);
  });
  it("sem imóvel resolvido falha fechado", async () => {
    await expect(check(OWNER_A, null)).rejects.toThrow(/Registro não encontrado/);
  });
  it("falha da RPC de permissão: o caminho de reserva (service role) mantém operation_edit negado sem linha", async () => {
    state.rpcError = "permission denied for function has_member_permission";
    await expect(check(AGENT_NONE, PROP_A1)).rejects.toThrow(/Sem permissão/);
  });
  // H1-N2 (novo): quando a RPC falha, requireMemberPermission cai num caminho de reserva que aplica
  // MEMBER_PERMISSION_DEFAULTS (operation_view, chat_view, guests_view… = true sem linha). Em produção
  // has_member_permission não tem padrão (Q5): sem linha = false. As duas regras divergem para as *_view.
  it("controle: com a RPC funcionando, membro sem linha não tem operation_view", async () => {
    const { requireMemberPermission } = await import("@/lib/member-permissions.server");
    await expect(
      requireMemberPermission(
        client("user", AGENT_NONE) as never,
        AGENT_NONE,
        OWNER_A,
        "operation_view",
      ),
    ).rejects.toThrow(/Sem permissão/);
  });
  it.fails(
    "H1-N2 · com a RPC falhando, o caminho de reserva também nega operation_view sem linha (sem padrão)",
    async () => {
      state.rpcError = "permission denied for function has_member_permission";
      const { requireMemberPermission } = await import("@/lib/member-permissions.server");
      await expect(
        requireMemberPermission(
          client("user", AGENT_NONE) as never,
          AGENT_NONE,
          OWNER_A,
          "operation_view",
        ),
      ).rejects.toThrow(/Sem permissão/);
    },
  );
  it("propertyOfStay prefere a reserva e cai para o registro do guia", async () => {
    state.tables.guide_access_logs!.push({ id: "log-1", property_id: PROP_A2 });
    const sb = client("user", OWNER_A) as never;
    expect(await propertyOfStay(sb, { reservationId: RES_A1, logId: "log-1" })).toBe(PROP_A1);
    expect(await propertyOfStay(sb, { logId: "log-1" })).toBe(PROP_A2);
    expect(await propertyOfStay(sb, {})).toBeNull();
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("H1 · trava do servidor em revertArrival / markNoShow / reopenManualCleaning (ad8b93d)", () => {
  const revert = (uid: string) =>
    callAs(D.revertArrival, { reservationId: RES_A1, from: "stay" }, uid);
  const noShow = (uid: string) => callAs(D.markNoShow, { reservationId: RES_A2 }, uid);
  const reopen = (uid: string) => callAs(M.reopenManualCleaning, { statusId: MANUAL_A1 }, uid);

  beforeEach(() => {
    row(MANUAL_A1).concluded_at = "2026-12-07T12:00:00Z";
    row(MANUAL_A1).cleaning_type = "normal";
    row(MANUAL_A1).cleaning_done_by = AGENT_PROVIDER;
  });

  it("titular e membro com operation_edit executam", async () => {
    for (const uid of [OWNER_A, AGENT_EDIT]) {
      seed();
      row(MANUAL_A1).concluded_at = "2026-12-07T12:00:00Z";
      await expect(revert(uid)).resolves.toEqual({ ok: true });
      expect(row("gas-a1-in").status).toBe("pending");
      await expect(noShow(uid)).resolves.toEqual({ ok: true });
      expect(row("gas-a2-in").status).toBe("no_show");
      await expect(reopen(uid)).resolves.toEqual({ ok: true });
      expect(row(MANUAL_A1).concluded_at).toBeNull();
    }
  });

  it("quem vê o imóvel mas não tem operation_edit é recusado ANTES de qualquer escrita", async () => {
    for (const uid of [AGENT_NONE, AGENT_DENIED, AGENT_PROVIDER]) {
      await expect(revert(uid), `revert ${uid}`).rejects.toThrow(/Sem permissão/);
      await expect(reopen(uid), `reopen ${uid}`).rejects.toThrow(/Sem permissão/);
    }
    for (const uid of [AGENT_NONE, AGENT_DENIED])
      await expect(noShow(uid), `noShow ${uid}`).rejects.toThrow(/Sem permissão/);
    expect(effectiveWrites("guest_arrival_status")).toEqual([]);
    expect(row("gas-a1-in").status).toBe("done");
    expect(row("gas-a2-in").status).toBe("pending");
    expect(row(MANUAL_A1).concluded_at).not.toBeNull();
  });

  it("sem vínculo, inativo e outra conta não alcançam o registro", async () => {
    for (const uid of [OUTSIDER, AGENT_INACTIVE, OWNER_B]) {
      await expect(revert(uid)).rejects.toThrow(DENIED);
      await expect(noShow(uid)).rejects.toThrow(DENIED);
      await expect(reopen(uid)).rejects.toThrow(DENIED);
    }
    expect(effectiveWrites("guest_arrival_status")).toEqual([]);
  });

  it("titular de outra conta não desfaz etapa da conta A mesmo informando o id certo", async () => {
    await expect(
      callAs(D.revertArrival, { reservationId: RES_A1, from: "stay" }, OWNER_B),
    ).rejects.toThrow(DENIED);
    expect(row("gas-a1-in").status).toBe("done");
  });

  // F1-03: o "Desfazer" de 5 s depois de um avanço chama revertArrival; quem avançou sem operation_edit não
  // desfaz o próprio toque. A política (janela, ator gravado) é decisão do titular (D-F1-C).
  it.todo(
    "F1-03 · quem avançou desfaz o PRÓPRIO avanço dentro da janela curta (aguarda decisão D-F1-C)",
  );
  it.todo(
    "F1-03 · prestador desfaz a PRÓPRIA conclusão de limpeza manual dentro da janela (aguarda D-F1-C)",
  );
});

// ---------------------------------------------------------------------------------------------------------------
describe("H1 · gaps do funil no servidor (F1-02, H1-N1)", () => {
  // H1-N1 (novo, achado nesta fase): upsertArrivalStatus aceita status "pending"/"done" sem nenhuma permissão:
  // desfaz pela própria server function o que revertArrival agora exige operation_edit para desfazer.
  it("controle: titular volta um check-in concluído para pendente por upsertArrivalStatus", async () => {
    await callAs(
      D.upsertArrivalStatus,
      { reservationId: RES_A1, kind: "checkin", status: "pending" },
      OWNER_A,
    );
    expect(row("gas-a1-in").status).toBe("pending");
  });
  it.fails(
    "H1-N1 · upsertArrivalStatus não desfaz check-in concluído sem operation_edit",
    async () => {
      await expect(
        callAs(
          D.upsertArrivalStatus,
          { reservationId: RES_A1, kind: "checkin", status: "pending" },
          AGENT_NONE,
        ),
      ).rejects.toThrow(/Sem permissão/);
    },
  );
  it("upsertArrivalStatus mantém a recusa para quem não vê o imóvel", async () => {
    await expect(
      callAs(
        D.upsertArrivalStatus,
        { reservationId: RES_A1, kind: "checkin", status: "pending" },
        OUTSIDER,
      ),
    ).rejects.toThrow(/Reserva não encontrada/);
    expect(row("gas-a1-in").status).toBe("done");
  });

  // F1-02: concluir/pular limpeza manual não pede permissão além da RLS.
  it("controle: prestador atribuído conclui a limpeza manual do imóvel dele (comportamento a preservar)", async () => {
    await expect(
      callAs(M.concludeManualCleaning, { statusId: MANUAL_A1 }, AGENT_PROVIDER),
    ).resolves.toEqual({ ok: true });
    expect(row(MANUAL_A1).cleaning_done_by).toBe(AGENT_PROVIDER);
    expect(row(MANUAL_A1).cleaning_price_cents).toBe(10000);
  });
  it.fails(
    'F1-02 · agente sem permissão não pula a limpeza manual ("Limpeza não será realizada")',
    async () => {
      await expect(
        callAs(M.concludeManualCleaning, { statusId: MANUAL_A1, skip: true }, AGENT_NONE),
      ).rejects.toThrow(/Sem permissão|permissão/);
    },
  );
  it.fails("F1-02 · prestador não pula a limpeza (pular é governança, não conclusão)", async () => {
    await expect(
      callAs(M.concludeManualCleaning, { statusId: MANUAL_A1, skip: true }, AGENT_PROVIDER),
    ).rejects.toThrow(/Sem permissão|permissão/);
  });
  it("concludeManualCleaning: sem acesso ao imóvel não encontra a limpeza", async () => {
    await expect(
      callAs(M.concludeManualCleaning, { statusId: MANUAL_A1 }, OUTSIDER),
    ).rejects.toThrow(/Limpeza não encontrada/);
  });

  // advanceArrival: o endpoint humano repassa direto ao núcleo, sem autorização por etapa.
  const src = readFileSync("src/lib/dashboard.functions.ts", "utf8");
  const advanceHandler = src.slice(
    src.indexOf("export const advanceArrival"),
    src.indexOf("// ----- Undo a check-advance"),
  );
  it('advanceArrival é o endpoint humano e passa origin "staff" ao núcleo', () => {
    expect(advanceHandler).toMatch(
      /runAdvanceArrival\(context\.supabase, data, \{ byUserId: context\.userId, origin: "staff" \}\)/,
    );
  });
  it.fails("F1-02 · advanceArrival autoriza a etapa antes de chamar o núcleo", () => {
    expect(advanceHandler).toMatch(/authorize|requireOperation|requireMemberPermission/);
  });
  it.todo(
    "F1-02 · prestador conclui SÓ a limpeza atribuída a ele (aguarda D-F1-A: permissão cleaning_complete)",
  );
  it.todo(
    "F1-02 · check-in/checkout pelo painel exigem permissão de avanço (aguarda D-F1-A/B: operation_advance)",
  );
});
