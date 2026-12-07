import { beforeEach, describe, expect, it, vi } from "vitest";
import { callAs, effectiveWrites, reset, state } from "./support/h1-memdb";

/**
 * H1 — CARACTERIZAÇÃO (07/12/2026) do financeiro do proprietário no SERVIDOR (owner-finance.functions.ts).
 * Handlers reais contra o banco em memória com a RLS de Q8 (titular OU qualquer membro ativo, sem clients_manage).
 * `it.fails` = contrato esperado que hoje não vale (gap com ID); `it.todo` = aguarda decisão do titular.
 */

vi.mock("@tanstack/react-start", async () => (await import("./support/h1-memdb")).serverFnMock());
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", async () => ({
  supabaseAdmin: (await import("./support/h1-memdb")).client("admin", null),
}));

const F = await import("@/lib/owner-finance.functions");

const OWNER_A = "a0000000-0000-4000-8000-000000000001";
const AGENT_MANAGE = "a0000000-0000-4000-8000-000000000002"; // clients_manage
const AGENT_NONE = "a0000000-0000-4000-8000-000000000003"; // ativo, sem permissões
const AGENT_PROVIDER = "a0000000-0000-4000-8000-000000000004"; // ativo, prestador, sem permissões
const AGENT_INACTIVE = "a0000000-0000-4000-8000-000000000006"; // inativo com clients_manage gravado
const OUTSIDER = "a0000000-0000-4000-8000-000000000007";
const SAAS_ADMIN = "a0000000-0000-4000-8000-000000000008";
const OWNER_B = "b0000000-0000-4000-8000-000000000001";
const STAKE_A = "a0000000-0000-4000-8000-00000000057a";
const STAKE_B = "b0000000-0000-4000-8000-00000000057b";
const PROP_A1 = "a0000000-0000-4000-8000-0000000000a1";
const LEDGER_A = "a0000000-0000-4000-8000-00000000e001";
const LOOSE_A = "a0000000-0000-4000-8000-00000000d001";
const DOC_UUID = "c0000000-0000-4000-8000-000000000001";

beforeEach(() =>
  reset({
    properties: [{ id: PROP_A1, owner_id: OWNER_A }],
    property_owners: [
      { id: STAKE_A, account_owner_id: OWNER_A },
      { id: STAKE_B, account_owner_id: OWNER_B },
    ],
    user_roles: [{ user_id: SAAS_ADMIN, role: "admin" }],
    account_members: [
      {
        id: "m1",
        owner_id: OWNER_A,
        member_user_id: AGENT_MANAGE,
        status: "active",
        all_properties: true,
      },
      {
        id: "m2",
        owner_id: OWNER_A,
        member_user_id: AGENT_NONE,
        status: "active",
        all_properties: true,
      },
      {
        id: "m3",
        owner_id: OWNER_A,
        member_user_id: AGENT_PROVIDER,
        status: "active",
        all_properties: false,
      },
      {
        id: "m4",
        owner_id: OWNER_A,
        member_user_id: AGENT_INACTIVE,
        status: "inactive",
        all_properties: true,
      },
    ],
    account_member_permissions: [
      {
        owner_id: OWNER_A,
        member_user_id: AGENT_MANAGE,
        permission: "clients_manage",
        granted: true,
      },
      {
        owner_id: OWNER_A,
        member_user_id: AGENT_INACTIVE,
        permission: "clients_manage",
        granted: true,
      },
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

describe("H1 · writeScope do livro-caixa (save / setPaid / delete)", () => {
  it("titular e membro com clients_manage escrevem", async () => {
    for (const uid of [OWNER_A, AGENT_MANAGE]) {
      await expect(callAs(F.saveOwnerLedgerEntry, entry, uid)).resolves.toHaveProperty("id");
      await expect(
        callAs(F.setOwnerLedgerPaid, { ...scopeA, id: LEDGER_A, paid: true }, uid),
      ).resolves.toEqual({ ok: true });
    }
    await expect(
      callAs(F.deleteOwnerLedgerEntry, { ...scopeA, id: LEDGER_A }, AGENT_MANAGE),
    ).resolves.toEqual({ ok: true });
    expect(state.tables.owner_ledger_entries!.find((r) => r.id === LEDGER_A)).toBeUndefined();
  });

  it("membro sem clients_manage e prestador são recusados ANTES de qualquer escrita", async () => {
    for (const uid of [AGENT_NONE, AGENT_PROVIDER]) {
      await expect(callAs(F.saveOwnerLedgerEntry, entry, uid)).rejects.toThrow(/Sem permissão/);
      await expect(
        callAs(F.setOwnerLedgerPaid, { ...scopeA, id: LEDGER_A, paid: true }, uid),
      ).rejects.toThrow(/Sem permissão/);
      await expect(
        callAs(F.deleteOwnerLedgerEntry, { ...scopeA, id: LEDGER_A }, uid),
      ).rejects.toThrow(/Sem permissão/);
    }
    expect(effectiveWrites("owner_ledger_entries")).toEqual([]);
  });

  it("inativo, sem vínculo e outra conta não alcançam a conta A", async () => {
    for (const uid of [AGENT_INACTIVE, OUTSIDER, OWNER_B])
      await expect(callAs(F.saveOwnerLedgerEntry, entry, uid)).rejects.toThrow(
        /Acesso negado|Proprietário não encontrado/,
      );
    expect(effectiveWrites("owner_ledger_entries")).toEqual([]);
  });

  it("proprietário de outra conta não é aceito com a conta A", async () => {
    await expect(
      callAs(F.saveOwnerLedgerEntry, { ...entry, ownerId: STAKE_B }, OWNER_A),
    ).rejects.toThrow(/Proprietário não encontrado/);
  });

  it("admin SaaS passa pelo writeScope (a escrita segue sujeita à RLS da sessão)", async () => {
    // Admin não é membro: na RLS de Q8 o insert é recusado pelo banco — a trava do servidor não é a barreira.
    await expect(callAs(F.saveOwnerLedgerEntry, entry, SAAS_ADMIN)).rejects.toThrow(
      /row-level security|Proprietário não encontrado/,
    );
  });

  it.todo(
    "F4-02 · listOwnerLedger por membro sem clients_manage (aguarda decisão D-F4-A sobre quem lê o financeiro)",
  );
  it.todo(
    "F4-03 · uma única regra para o financeiro: enum clients_manage × árvore financeiro.write (aguarda D-F4-B)",
  );
});

describe("H1 · documentos avulsos (upload / delete) — gap F4-01 (corrigido na H2)", () => {
  it("controle: titular e membro com clients_manage enviam e apagam", async () => {
    await expect(
      callAs(F.uploadOwnerLooseDoc, { ...scopeA, name: "Recibo.pdf", base64: PDF }, AGENT_MANAGE),
    ).resolves.toHaveProperty("id");
    await expect(callAs(F.deleteOwnerLooseDoc, { id: LOOSE_A }, OWNER_A)).resolves.toEqual({
      ok: true,
    });
    expect(state.storage.map((s) => s.op)).toEqual(["upload", "remove"]);
  });
  it("sem vínculo e outra conta não enviam nem apagam", async () => {
    for (const uid of [OUTSIDER, OWNER_B]) {
      await expect(
        callAs(F.uploadOwnerLooseDoc, { ...scopeA, name: "x", base64: PDF }, uid),
      ).rejects.toThrow();
      await expect(callAs(F.deleteOwnerLooseDoc, { id: LOOSE_A }, uid)).rejects.toThrow(
        /Documento não encontrado/,
      );
    }
    expect(state.storage).toEqual([]);
    expect(state.tables.owner_loose_documents).toHaveLength(1);
  });
  it("F4-01 (corrigido na H2) · membro sem clients_manage não envia documento financeiro do proprietário", async () => {
    await expect(
      callAs(F.uploadOwnerLooseDoc, { ...scopeA, name: "x", base64: PDF }, AGENT_NONE),
    ).rejects.toThrow(/Sem permissão/);
  });
  it("F4-01 (corrigido na H2) · prestador sem clients_manage não apaga documento (nem o arquivo no storage)", async () => {
    await expect(callAs(F.deleteOwnerLooseDoc, { id: LOOSE_A }, AGENT_PROVIDER)).rejects.toThrow(
      /Sem permissão/,
    );
  });
  it("o caminho gravado fora da pasta da ficha nunca é apagado do storage (contrato a preservar)", async () => {
    state.tables.owner_loose_documents![0]!.storage_path = `${OWNER_B}/${STAKE_B}/${DOC_UUID}.pdf`;
    await callAs(F.deleteOwnerLooseDoc, { id: LOOSE_A }, OWNER_A);
    expect(state.storage).toEqual([]);
  });
});
