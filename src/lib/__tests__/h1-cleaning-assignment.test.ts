import { beforeEach, describe, expect, it, vi } from "vitest";
import { callAs, effectiveWrites, reset, state, type Row } from "./support/h1-memdb";
import { baseTables, ID, P } from "./support/h1-profiles";

/**
 * F1-07 — CARACTERIZAÇÃO (07/12/2026) de `setCleaningAssignment` (cleaning-assign.functions.ts).
 *
 * CORRIGIDO na H3-a (07/12/2026): a função passou a exigir a autoridade de gestão (`requireOperationEditForProperty`)
 * ANTES de qualquer leitura de alvo, inclusive para retirar (`providerId: null`); confere a situação do prestador
 * (H1-N3) e que a reserva/registro do guia são do imóvel informado (H3-N1). As recusas que antes vinham da barreira
 * INDIRETA (RLS de service_providers ⇒ "não pertence à conta") agora vêm da trava direta ("Sem permissão"). O texto
 * abaixo descreve o estado ANTES da H3-a, mantido como registro.
 *
 * A função não confere nenhuma permissão: só exige que o prestador seja da conta do imóvel, lendo `properties` e
 * `service_providers` com o client do usuário. Quem a barra hoje, para quem não é gestor, é a RLS de
 * service_providers (`can_access_stakeholder_data`: titular, clients_manage ou operation_edit — migration
 * 20260901032916): sem enxergar o prestador, cai em "Este prestador não pertence à conta deste imóvel". Essa
 * barreira é INDIRETA (mensagem errada, depende da política de outra tabela) e não cobre o desdirecionamento
 * (`providerId: null`), que pula a checagem. A RLS de guest_arrival_status (F1-01) também permite gravar
 * assigned_provider_id direto — ver supabase/tests/db.
 *
 * `it` = contrato que já vale; `it.fails` = contrato esperado que hoje não vale (gap com ID); `it.todo` = decisão.
 */

vi.mock("@tanstack/react-start", async () => (await import("./support/h1-memdb")).serverFnMock());
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", async () => ({
  supabaseAdmin: (await import("./support/h1-memdb")).client("admin", null),
}));

const { setCleaningAssignment } = await import("@/lib/cleaning-assign.functions");

beforeEach(() => reset(baseTables()));

const row = (id: string) => state.tables.guest_arrival_status!.find((r) => r.id === id) as Row;
const assign = (uid: string, providerId: string | null, extra: Row = {}) =>
  callAs(
    setCleaningAssignment,
    { propertyId: ID.PROP_A1, reservationId: ID.RES_A1_DONE, providerId, ...extra },
    uid,
  );
const assignManual = (uid: string, providerId: string | null) =>
  callAs(
    setCleaningAssignment,
    { propertyId: ID.PROP_A1, statusId: ID.MANUAL_A1, providerId },
    uid,
  );
const NOT_OF_ACCOUNT = /não pertence à conta deste imóvel/;
const NO_AUTHORITY = /Sem permissão para esta ação/;

describe("F1-07 · titular e gestor autorizado", () => {
  for (const uid of [P.OWNER_A, P.AGENT_EDIT]) {
    it(`${uid === P.OWNER_A ? "titular" : "membro com operation_edit"} direciona e desdireciona a limpeza`, async () => {
      await expect(assign(uid, ID.SP_OTHER_A)).resolves.toEqual({ ok: true });
      expect(row("gas-a1-out").assigned_provider_id).toBe(ID.SP_OTHER_A);
      await expect(assign(uid, null)).resolves.toEqual({ ok: true });
      expect(row("gas-a1-out").assigned_provider_id).toBeNull();
      await expect(assignManual(uid, ID.SP_PROVIDER_A)).resolves.toEqual({ ok: true });
      expect(row(ID.MANUAL_A1).assigned_provider_id).toBe(ID.SP_PROVIDER_A);
    });
  }
});

describe("F1-07 · agente sem permissão", () => {
  it("não direciona para um prestador (H3-a: trava direta de gestão)", async () => {
    await expect(assign(P.AGENT_NONE, ID.SP_OTHER_A)).rejects.toThrow(NO_AUTHORITY);
    await expect(assignManual(P.AGENT_NONE, ID.SP_OTHER_A)).rejects.toThrow(NO_AUTHORITY);
    expect(effectiveWrites("guest_arrival_status")).toEqual([]);
  });
  it("F1-07 · não retira o prestador de uma limpeza (providerId null passa pela mesma trava)", async () => {
    row("gas-a1-out").assigned_provider_id = ID.SP_PROVIDER_A;
    await expect(assign(P.AGENT_NONE, null)).rejects.toThrow(/permissão/);
    expect(row("gas-a1-out").assigned_provider_id).toBe(ID.SP_PROVIDER_A);
  });
});

describe("F1-07 · prestador", () => {
  it("não se atribui uma limpeza (H3-a: trava direta, não depende mais da RLS de service_providers)", async () => {
    await expect(assign(P.AGENT_PROVIDER, ID.SP_PROVIDER_A)).rejects.toThrow(NO_AUTHORITY);
    await expect(assignManual(P.AGENT_PROVIDER, ID.SP_PROVIDER_A)).rejects.toThrow(NO_AUTHORITY);
    expect(row("gas-a1-out").assigned_provider_id).toBeUndefined();
  });
  it("não atribui outro prestador", async () => {
    await expect(assign(P.AGENT_PROVIDER, ID.SP_OTHER_A)).rejects.toThrow(NO_AUTHORITY);
    expect(effectiveWrites("guest_arrival_status")).toEqual([]);
  });
  it("F1-07 · prestador não retira a atribuição de uma limpeza", async () => {
    row(ID.MANUAL_A1).assigned_provider_id = ID.SP_OTHER_A;
    await expect(assignManual(P.AGENT_PROVIDER, null)).rejects.toThrow(/permissão/);
    expect(row(ID.MANUAL_A1).assigned_provider_id).toBe(ID.SP_OTHER_A);
  });
  it("F1-07/D-F1-A · mesmo vendo o próprio cadastro, o prestador não se autoatribui (trava explícita)", async () => {
    // simula a RLS mostrando o cadastro (ex.: política futura): a trava de gestão vem antes e recusa igual
    state.tables.account_member_permissions!.push({
      owner_id: P.OWNER_A,
      member_user_id: P.AGENT_PROVIDER,
      permission: "clients_manage",
      granted: true,
    });
    await expect(assign(P.AGENT_PROVIDER, ID.SP_PROVIDER_A)).rejects.toThrow(NO_AUTHORITY);
    expect(row("gas-a1-out").assigned_provider_id).toBeUndefined();
  });
});

describe("F1-07 · isolamento entre contas", () => {
  it("imóvel de outra conta: titular A não direciona limpeza do imóvel B", async () => {
    await expect(
      callAs(
        setCleaningAssignment,
        { propertyId: ID.PROP_B, reservationId: ID.RES_B, providerId: ID.SP_OTHER_A },
        P.OWNER_A,
      ),
    ).rejects.toThrow(NO_AUTHORITY);
    await expect(
      callAs(
        setCleaningAssignment,
        { propertyId: ID.PROP_B, statusId: ID.MANUAL_B, providerId: null },
        P.OWNER_A,
      ),
    ).rejects.toThrow(NO_AUTHORITY);
    await expect(
      callAs(
        setCleaningAssignment,
        { propertyId: ID.PROP_B, reservationId: ID.RES_B, providerId: null },
        P.OWNER_A,
      ),
    ).rejects.toThrow(NO_AUTHORITY);
    expect(row("gas-b-out").assigned_provider_id).toBeUndefined();
    expect(effectiveWrites("guest_arrival_status")).toEqual([]);
  });
  it("prestador de outra conta: titular A não direciona para o prestador da conta B", async () => {
    await expect(assign(P.OWNER_A, ID.SP_B)).rejects.toThrow(NOT_OF_ACCOUNT);
    expect(row("gas-a1-out").assigned_provider_id).toBeUndefined();
  });
  it("sem vínculo e membro inativo não direcionam", async () => {
    for (const uid of [P.OUTSIDER, P.AGENT_INACTIVE]) {
      await expect(assign(uid, ID.SP_OTHER_A)).rejects.toThrow(NO_AUTHORITY);
      await expect(assignManual(uid, null)).rejects.toThrow(NO_AUTHORITY);
    }
    expect(effectiveWrites("guest_arrival_status")).toEqual([]);
  });
});

describe("F1-07 · destinatário", () => {
  it("prestador inexistente é recusado", async () => {
    await expect(assign(P.OWNER_A, ID.SP_MISSING)).rejects.toThrow(NOT_OF_ACCOUNT);
  });
  it("H1-N3 · prestador cancelado não recebe limpeza (H3-a: a função confere a situação do destinatário)", async () => {
    await expect(assign(P.OWNER_A, ID.SP_CANCELED_A)).rejects.toThrow(/cancelado ou inativo/);
    expect(row("gas-a1-out").assigned_provider_id).toBeUndefined();
  });
});
