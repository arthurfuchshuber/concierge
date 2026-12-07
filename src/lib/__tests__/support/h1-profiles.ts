import type { Row } from "./h1-memdb";

/**
 * H1 — perfis e dados-base compartilhados pelos testes de caracterização. Espelham a consulta Q4 de produção
 * (07/12/2026): titular; agente sem permissões explícitas; agente que também é prestador, sem permissões e só com o
 * imóvel atribuído; agente com operation_edit. Os demais (negado, inativo, sem vínculo, admin SaaS, outra conta)
 * cobrem as bordas.
 */
export const P = {
  OWNER_A: "a0000000-0000-4000-8000-000000000001",
  AGENT_EDIT: "a0000000-0000-4000-8000-000000000002", // operation_view + operation_edit
  AGENT_NONE: "a0000000-0000-4000-8000-000000000003", // ativo, todos os imóveis, sem linhas de permissão
  AGENT_PROVIDER: "a0000000-0000-4000-8000-000000000004", // ativo, prestador, só PROP_A1 atribuído
  AGENT_DENIED: "a0000000-0000-4000-8000-000000000005", // linhas granted=false
  AGENT_INACTIVE: "a0000000-0000-4000-8000-000000000006", // inativo, com permissões gravadas
  OUTSIDER: "a0000000-0000-4000-8000-000000000007", // autenticado sem vínculo
  SAAS_ADMIN: "a0000000-0000-4000-8000-000000000008",
  OWNER_B: "b0000000-0000-4000-8000-000000000001",
  PROVIDER_B_USER: "b0000000-0000-4000-8000-000000000004",
} as const;

export const ID = {
  PROP_A1: "a0000000-0000-4000-8000-0000000000a1",
  PROP_A2: "a0000000-0000-4000-8000-0000000000a2",
  PROP_B: "b0000000-0000-4000-8000-0000000000b1",
  RES_A1_DONE: "a0000000-0000-4000-8000-00000000f001", // check-in concluído
  RES_A1_PENDING: "a0000000-0000-4000-8000-00000000f003", // check-in pendente (prestador alcança)
  RES_A1_NOSHOW: "a0000000-0000-4000-8000-00000000f004", // marcado "não compareceu"
  RES_A2: "a0000000-0000-4000-8000-00000000f002",
  RES_B: "b0000000-0000-4000-8000-00000000f001",
  MANUAL_A1: "a0000000-0000-4000-8000-00000000e0a1",
  MANUAL_B: "b0000000-0000-4000-8000-00000000e0b1",
  SP_PROVIDER_A: "a0000000-0000-4000-8000-00000000c5a1", // prestador = AGENT_PROVIDER
  SP_OTHER_A: "a0000000-0000-4000-8000-00000000c5a2", // outro prestador da conta A, sem usuário
  SP_CANCELED_A: "a0000000-0000-4000-8000-00000000c5a3", // prestador da conta A cancelado
  SP_B: "b0000000-0000-4000-8000-00000000c5b1", // prestador da conta B
  SP_MISSING: "a0000000-0000-4000-8000-00000000c5ff", // não existe
} as const;

export function baseTables(): Record<string, Row[]> {
  const {
    OWNER_A,
    AGENT_EDIT,
    AGENT_NONE,
    AGENT_PROVIDER,
    AGENT_DENIED,
    AGENT_INACTIVE,
    SAAS_ADMIN,
    OWNER_B,
  } = P;
  return {
    properties: [
      {
        id: ID.PROP_A1,
        owner_id: OWNER_A,
        cleaning_price_normal_cents: 10000,
        cleaning_price_full_cents: 20000,
      },
      { id: ID.PROP_A2, owner_id: OWNER_A },
      { id: ID.PROP_B, owner_id: OWNER_B },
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
      {
        owner_id: OWNER_B,
        member_user_id: P.PROVIDER_B_USER,
        status: "active",
        all_properties: true,
      },
    ],
    property_assignments: [{ user_id: AGENT_PROVIDER, property_id: ID.PROP_A1, status: "active" }],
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
        member_user_id: AGENT_DENIED,
        permission: "operation_view",
        granted: false,
      },
      {
        owner_id: OWNER_A,
        member_user_id: AGENT_INACTIVE,
        permission: "operation_edit",
        granted: true,
      },
      {
        owner_id: OWNER_A,
        member_user_id: AGENT_INACTIVE,
        permission: "operation_view",
        granted: true,
      },
    ],
    service_providers: [
      {
        id: ID.SP_PROVIDER_A,
        account_owner_id: OWNER_A,
        member_user_id: AGENT_PROVIDER,
        status: "ativo",
        name: "Prestador A",
      },
      {
        id: ID.SP_OTHER_A,
        account_owner_id: OWNER_A,
        member_user_id: null,
        status: "ativo",
        name: "Outro A",
      },
      {
        id: ID.SP_CANCELED_A,
        account_owner_id: OWNER_A,
        member_user_id: null,
        status: "cancelado",
        name: "Cancelado A",
      },
      {
        id: ID.SP_B,
        account_owner_id: OWNER_B,
        member_user_id: P.PROVIDER_B_USER,
        status: "ativo",
        name: "Prestador B",
      },
    ],
    property_providers: [
      { account_owner_id: OWNER_A, property_id: ID.PROP_A1, provider_id: ID.SP_PROVIDER_A },
      { account_owner_id: OWNER_B, property_id: ID.PROP_B, provider_id: ID.SP_B },
    ],
    property_reservations: [
      {
        id: ID.RES_A1_DONE,
        property_id: ID.PROP_A1,
        checkin_date: "2026-12-05",
        checkout_date: "2026-12-09",
      },
      {
        id: ID.RES_A1_PENDING,
        property_id: ID.PROP_A1,
        checkin_date: "2026-12-07",
        checkout_date: "2026-12-10",
      },
      {
        id: ID.RES_A1_NOSHOW,
        property_id: ID.PROP_A1,
        checkin_date: "2026-12-06",
        checkout_date: "2026-12-08",
      },
      {
        id: ID.RES_A2,
        property_id: ID.PROP_A2,
        checkin_date: "2026-12-07",
        checkout_date: "2026-12-10",
      },
      {
        id: ID.RES_B,
        property_id: ID.PROP_B,
        checkin_date: "2026-12-05",
        checkout_date: "2026-12-09",
      },
    ],
    guide_access_logs: [],
    guest_arrival_status: [
      {
        id: "gas-a1-done",
        property_id: ID.PROP_A1,
        reservation_id: ID.RES_A1_DONE,
        kind: "checkin",
        status: "done",
        done_at: "2026-12-05T15:00:00Z",
      },
      {
        id: "gas-a1-pending",
        property_id: ID.PROP_A1,
        reservation_id: ID.RES_A1_PENDING,
        kind: "checkin",
        status: "pending",
      },
      {
        id: "gas-a1-noshow",
        property_id: ID.PROP_A1,
        reservation_id: ID.RES_A1_NOSHOW,
        kind: "checkin",
        status: "no_show",
        concluded_at: "2026-12-06T23:00:00Z",
      },
      {
        id: "gas-a1-out",
        property_id: ID.PROP_A1,
        reservation_id: ID.RES_A1_DONE,
        kind: "checkout",
        status: "pending",
      },
      {
        id: "gas-b-out",
        property_id: ID.PROP_B,
        reservation_id: ID.RES_B,
        kind: "checkout",
        status: "pending",
      },
      {
        id: ID.MANUAL_A1,
        property_id: ID.PROP_A1,
        kind: "checkout",
        status: "done",
        manual: true,
        manual_cleaning_type: "normal",
        concluded_at: null,
      },
      {
        id: ID.MANUAL_B,
        property_id: ID.PROP_B,
        kind: "checkout",
        status: "done",
        manual: true,
        manual_cleaning_type: "normal",
        concluded_at: null,
      },
    ],
  };
}
