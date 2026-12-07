/**
 * production snapshot — 2026-12-07 — not versioned migration
 *
 * O que o TITULAR leu em PRODUÇÃO (consultas Q1, Q7 e Q8, só leitura, 07/12/2026) e relatou na revisão da H1.
 * Isto NÃO é migration, NÃO é fonte do código e NÃO é aplicado em nenhum banco: serve só para os testes
 * compararem o que o repositório declara com o que produção tem e listarem as divergências.
 * Só entra aqui o que foi relatado; o que não foi relatado fica `null` (nunca inferido).
 */

export type SnapshotPolicy = { table: string; name: string; cmd: string };

export const PRODUCTION_SNAPSHOT_2026_12_07 = {
  source: "production snapshot — 2026-12-07 — not versioned migration",

  /** Q1 — pg_policies de public.guest_arrival_status (nome e comando relatados; expressões não relatadas). */
  guestArrivalStatusPolicies: [
    { table: "public.guest_arrival_status", name: "SaaS admin reads all", cmd: "SELECT" },
    {
      table: "public.guest_arrival_status",
      name: "arrival_status_delete_property_access",
      cmd: "DELETE",
    },
    {
      table: "public.guest_arrival_status",
      name: "arrival_status_insert_property_access",
      cmd: "INSERT",
    },
    {
      table: "public.guest_arrival_status",
      name: "arrival_status_select_property_access",
      cmd: "SELECT",
    },
    {
      table: "public.guest_arrival_status",
      name: "arrival_status_update_property_access",
      cmd: "UPDATE",
    },
  ] satisfies SnapshotPolicy[],

  /** Q8 — políticas do financeiro do proprietário ("permitem todas as operações para qualquer membro da conta"). */
  ownerFinancePolicies: [
    { table: "public.owner_ledger_entries", name: "Account can manage ledger", cmd: "ALL" },
    { table: "public.owner_loose_documents", name: "Account can manage loose docs", cmd: "ALL" },
  ] satisfies SnapshotPolicy[],

  /** Q7 — storage property-images: relatado só o total e o predicado, não os nomes. */
  propertyImagesStorage: {
    policyCount: 4,
    predicate: "primeiro segmento da pasta = auth.uid()",
    names: null,
  },

  /**
   * Q2/Q3 — seis gatilhos na tabela em produção (o repositório cria 5). O sexto é
   * `guard_cleaning_price_change` BEFORE UPDATE OF cleaning_price_cents, que executa a função de mesmo nome.
   * A função EXISTE em produção e NÃO está versionada em nenhuma migration (DRIFT-02). O texto exato de
   * pg_get_functiondef (Q3) está em `guard-cleaning-price-change.production-snapshot-2026-12-07.sql`: é uma
   * fotografia de produção para teste, não código oficial. Os nomes dos outros 5 gatilhos de produção não foram
   * relatados, então a paridade é só de contagem (sem afirmar paridade integral).
   */
  guestArrivalStatusTriggers: {
    count: 6,
    knownTriggers: [
      {
        name: "guard_cleaning_price_change",
        timing: "BEFORE UPDATE OF cleaning_price_cents",
        function: "guard_cleaning_price_change",
        versioned: false,
        fixture: "guard-cleaning-price-change.production-snapshot-2026-12-07.sql",
      },
    ],
  },
} as const;
