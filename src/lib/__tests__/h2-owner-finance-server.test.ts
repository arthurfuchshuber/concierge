import { beforeEach, describe, expect, it, vi } from "vitest";
import { callAs, effectiveWrites, reset, state } from "./support/h1-memdb";

/**
 * H2 (07/12/2026) — escrita no financeiro do proprietário no SERVIDOR (owner-finance.functions.ts).
 *
 * Handlers REAIS contra o banco em memória com a RLS de PRODUÇÃO de hoje (Q8: titular OU qualquer membro ativo).
 * Ou seja: estes testes provam que o servidor barra sozinho, mesmo antes de a migration da H2 ser aplicada.
 * A regra no banco (políticas novas) é testada no Postgres real em supabase/tests/db/h2-owner-finance.db.test.ts.
 */

vi.mock("@tanstack/react-start", async () => (await import("./support/h1-memdb")).serverFnMock());
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", async () => ({
  supabaseAdmin: (await import("./support/h1-memdb")).client("admin", null),
}));

const F = await import("@/lib/owner-finance.functions");
const { requireOwnerFinanceWrite } = await import("@/lib/owner-finance-authz.server");

const OWNER_A = "a0000000-0000-4000-8000-000000000001";
const MANAGER = "a0000000-0000-4000-8000-000000000009"; // clients_manage
const AGENT_EDIT = "a0000000-0000-4000-8000-000000000002"; // só operation_edit
const AGENT_NONE = "a0000000-0000-4000-8000-000000000003";
const AGENT_DENIED = "a0000000-0000-4000-8000-000000000005"; // clients_manage = false
const AGENT_INACTIVE = "a0000000-0000-4000-8000-000000000006";
const OUTSIDER = "a0000000-0000-4000-8000-000000000007";
const SAAS_ADMIN = "a0000000-0000-4000-8000-000000000008";
const OWNER_B = "b0000000-0000-4000-8000-000000000001";
const STAKE_A = "a0000000-0000-4000-8000-00000000057a";
const STAKE_B = "b0000000-0000-4000-8000-00000000057b";
const LEDGER_A = "a0000000-0000-4000-8000-00000000e001";
const LEDGER_B = "b0000000-0000-4000-8000-00000000e001";
const LOOSE_A = "a0000000-0000-4000-8000-00000000d001";
const DOC_UUID = "c0000000-0000-4000-8000-000000000001";

const member = (uid: string, status = "active") => ({
  id: `m-${uid}`,
  owner_id: OWNER_A,
  member_user_id: uid,
  status,
  all_properties: true,
});
const perm = (uid: string, permission: string, granted: boolean) => ({
  owner_id: OWNER_A,
  member_user_id: uid,
  permission,
  granted,
});

beforeEach(() =>
  reset({
    property_owners: [
      { id: STAKE_A, account_owner_id: OWNER_A },
      { id: STAKE_B, account_owner_id: OWNER_B },
    ],
    user_roles: [{ user_id: SAAS_ADMIN, role: "admin" }],
    account_members: [
      member(MANAGER),
      member(AGENT_EDIT),
      member(AGENT_NONE),
      member(AGENT_DENIED),
      member(AGENT_INACTIVE, "inactive"),
    ],
    account_member_permissions: [
      perm(MANAGER, "clients_manage", true),
      perm(AGENT_EDIT, "operation_edit", true),
      perm(AGENT_DENIED, "clients_manage", false),
      perm(AGENT_INACTIVE, "clients_manage", true),
    ],
    owner_ledger_entries: [
      {
        id: LEDGER_A,
        account_owner_id: OWNER_A,
        stakeholder_id: STAKE_A,
        direction: "payable",
        description: "Limpeza",
        amount: 120,
        due_date: "2026-12-01",
        paid_at: null,
      },
      {
        id: LEDGER_B,
        account_owner_id: OWNER_B,
        stakeholder_id: STAKE_B,
        direction: "receivable",
        description: "Repasse",
        amount: 900,
        due_date: "2026-12-01",
        paid_at: null,
      },
    ],
    owner_loose_documents: [
      {
        id: LOOSE_A,
        account_owner_id: OWNER_A,
        stakeholder_id: STAKE_A,
        name: "Contrato",
        storage_path: `${OWNER_A}/${STAKE_A}/${DOC_UUID}.pdf`,
      },
    ],
  }),
);

const scopeA = { ownerId: STAKE_A, accountOwnerId: OWNER_A };
const entry = {
  ...scopeA,
  direction: "payable",
  description: "Material",
  amount: 50,
  dueDate: "2026-12-10",
  paid: false,
};
const PDF = Buffer.from("%PDF-1.4 teste").toString("base64");

/** Cada ação de escrita, com o efeito que ela teria. */
const ACTIONS: Array<[string, (uid: string) => Promise<unknown>]> = [
  ["INSERT (saveOwnerLedgerEntry sem id)", (u) => callAs(F.saveOwnerLedgerEntry, entry, u)],
  [
    "UPDATE (saveOwnerLedgerEntry com id)",
    (u) => callAs(F.saveOwnerLedgerEntry, { ...entry, id: LEDGER_A }, u),
  ],
  [
    "liquidação (setOwnerLedgerPaid)",
    (u) => callAs(F.setOwnerLedgerPaid, { ...scopeA, id: LEDGER_A, paid: true }, u),
  ],
  [
    "estorno da liquidação (setOwnerLedgerPaid paid=false)",
    (u) => callAs(F.setOwnerLedgerPaid, { ...scopeA, id: LEDGER_A, paid: false }, u),
  ],
  [
    "DELETE (deleteOwnerLedgerEntry)",
    (u) => callAs(F.deleteOwnerLedgerEntry, { ...scopeA, id: LEDGER_A }, u),
  ],
  [
    "upload de documento (uploadOwnerLooseDoc)",
    (u) => callAs(F.uploadOwnerLooseDoc, { ...scopeA, name: "Recibo.pdf", base64: PDF }, u),
  ],
  [
    "exclusão de documento (deleteOwnerLooseDoc)",
    (u) => callAs(F.deleteOwnerLooseDoc, { id: LOOSE_A }, u),
  ],
];

const noWrites = () => {
  expect(effectiveWrites("owner_ledger_entries")).toEqual([]);
  expect(effectiveWrites("owner_loose_documents")).toEqual([]);
  expect(state.storage).toEqual([]);
};

describe("H2 · servidor: quem escreve", () => {
  for (const [name, run] of ACTIONS)
    it.each([
      ["titular", OWNER_A],
      ["membro com clients_manage", MANAGER],
    ])(`%s: ${name} permitido`, async (_n, uid) => {
      await expect(run(uid)).resolves.toBeTruthy();
    });
});

describe("H2 · servidor: quem é recusado ANTES de qualquer escrita (banco e storage)", () => {
  // RLS da memdb = produção de hoje (qualquer membro ativo escreve): a recusa é do servidor.
  for (const [name, run] of ACTIONS) {
    it.each([
      ["membro sem permissão", AGENT_NONE],
      ["membro com clients_manage negada", AGENT_DENIED],
      ["membro só com operation_edit", AGENT_EDIT],
    ])(`%s: ${name} → "Sem permissão"`, async (_n, uid) => {
      await expect(run(uid)).rejects.toThrow(/Sem permissão/);
      noWrites();
    });
    it.each([
      ["membro inativo", AGENT_INACTIVE],
      ["sem vínculo", OUTSIDER],
      ["titular de outra conta", OWNER_B],
    ])(`%s: ${name} recusado`, async (_n, uid) => {
      await expect(run(uid)).rejects.toThrow(
        /Acesso negado|Proprietário não encontrado|Documento não encontrado|Sem permissão/,
      );
      noWrites();
    });
  }
});

describe("H2 · admin SaaS (alcance inalterado)", () => {
  it("passa pela regra do servidor; a escrita continua sujeita à RLS da sessão", async () => {
    await expect(
      requireOwnerFinanceWrite(
        (await import("./support/h1-memdb")).client("user", SAAS_ADMIN) as never,
        SAAS_ADMIN,
        OWNER_A,
      ),
    ).resolves.toBeUndefined();
    // Sem vínculo com A, a RLS (antes e depois da H2) recusa a escrita: nada muda para o admin.
    await expect(callAs(F.saveOwnerLedgerEntry, entry, SAAS_ADMIN)).rejects.toThrow(
      /row-level security|Proprietário não encontrado/,
    );
    await expect(
      callAs(F.setOwnerLedgerPaid, { ...scopeA, id: LEDGER_A, paid: true }, SAAS_ADMIN),
    ).rejects.toThrow(/Proprietário não encontrado|Lançamento não encontrado/);
    noWrites();
  });
});

describe("H2 · alvo da verificação = alvo da escrita", () => {
  it("conta de outra pessoa no payload é recusada", async () => {
    await expect(
      callAs(F.saveOwnerLedgerEntry, { ...entry, accountOwnerId: OWNER_B }, MANAGER),
    ).rejects.toThrow(/Acesso negado/);
    await expect(
      callAs(
        F.uploadOwnerLooseDoc,
        { ownerId: STAKE_B, accountOwnerId: OWNER_B, name: "x", base64: PDF },
        MANAGER,
      ),
    ).rejects.toThrow(/Acesso negado/);
    noWrites();
  });
  it("proprietário (ficha) de outra conta com a conta A é recusado", async () => {
    await expect(
      callAs(F.saveOwnerLedgerEntry, { ...entry, ownerId: STAKE_B }, MANAGER),
    ).rejects.toThrow(/Proprietário não encontrado/);
    noWrites();
  });
  it("id de lançamento de outra conta não é alterado, liquidado nem apagado, e não vira 'sucesso'", async () => {
    await expect(
      callAs(F.saveOwnerLedgerEntry, { ...entry, id: LEDGER_B }, MANAGER),
    ).rejects.toThrow(/Lançamento não encontrado/);
    await expect(
      callAs(F.setOwnerLedgerPaid, { ...scopeA, id: LEDGER_B, paid: true }, MANAGER),
    ).rejects.toThrow(/Lançamento não encontrado/);
    await expect(
      callAs(F.deleteOwnerLedgerEntry, { ...scopeA, id: LEDGER_B }, MANAGER),
    ).rejects.toThrow(/Lançamento não encontrado/);
    expect(state.tables.owner_ledger_entries!.find((r) => r.id === LEDGER_B)).toMatchObject({
      paid_at: null,
      description: "Repasse",
    });
    noWrites();
  });
  it("exclusão de documento confere a conta do REGISTRO (o navegador só manda o id)", async () => {
    await expect(callAs(F.deleteOwnerLooseDoc, { id: LOOSE_A }, AGENT_NONE)).rejects.toThrow(
      /Sem permissão/,
    );
    expect(state.tables.owner_loose_documents).toHaveLength(1);
    expect(state.storage).toEqual([]);
  });
  it("se o banco não apagar a linha, o arquivo no storage NÃO é removido", async () => {
    // Simula a RLS da H2 recusando o DELETE: a linha some da visão só para a escrita (0 linhas).
    const { client } = await import("./support/h1-memdb");
    const c = client("user", OWNER_A);
    const from = c.from.bind(c);
    const patched = {
      ...c,
      from: (t: string) => {
        const b = from(t) as Record<string, unknown>;
        if (t !== "owner_loose_documents") return b;
        const del = b.delete as () => unknown;
        const eq = b.eq as (k: string, v: unknown) => unknown;
        b.delete = () => (del(), eq("id", "__recusado_pela_rls__"), b);
        return b;
      },
    };
    const handler = F.deleteOwnerLooseDoc as unknown as (a: unknown) => Promise<unknown>;
    await expect(
      handler({ data: { id: LOOSE_A }, context: { supabase: patched, userId: OWNER_A } }),
    ).rejects.toThrow(/Documento não encontrado/);
    expect(state.storage).toEqual([]);
  });
});

describe("H2 · falha na consulta de autorização nunca concede", () => {
  it("RPC indisponível: membro com clients_manage é recusado e nada é gravado (sem fallback)", async () => {
    state.rpcError = "rpc indisponível";
    for (const [, run] of ACTIONS) {
      await expect(run(MANAGER)).rejects.toThrow(/Não foi possível validar|Acesso negado/);
    }
    noWrites();
  });
  it("RPC indisponível: o titular segue operando (autoridade implícita não depende da consulta)", async () => {
    state.rpcError = "rpc indisponível";
    await expect(callAs(F.saveOwnerLedgerEntry, entry, OWNER_A)).resolves.toHaveProperty("id");
    await expect(
      callAs(F.setOwnerLedgerPaid, { ...scopeA, id: LEDGER_A, paid: true }, OWNER_A),
    ).resolves.toEqual({ ok: true });
  });
  it("requireOwnerFinanceWrite: conta vazia ou usuário vazio nunca passam", async () => {
    const { client } = await import("./support/h1-memdb");
    for (const [uid, acc] of [
      [OWNER_A, ""],
      ["", OWNER_A],
      [OWNER_A, null],
    ] as const)
      await expect(
        requireOwnerFinanceWrite(client("user", uid) as never, uid, acc),
      ).rejects.toThrow(/Sem permissão/);
  });
});
