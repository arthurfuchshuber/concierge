/**
 * Fase 5 (08/12/2026): trilha de auditoria contábil.
 *
 *  - Financeiro do proprietário (handlers REAIS contra o banco em memória da H1): criar, editar, marcar pago,
 *    excluir lançamento e excluir documento avulso gravam em `audit_logs`, com as colunas REAIS da tabela
 *    (`entity_type`, `entity_id`, `metadata`), pelo service role, com o `user_id` do servidor.
 *  - Bloqueios manuais: bloquear, alterar e desbloquear gravam em `audit_logs`.
 *  - Falha na gravação (erro devolvido OU exceção) nunca chega a quem chamou e vira `console.warn`.
 *  - finance-entry assina cada arquivo uma vez só, sem perder registro.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { callAs, client as memClient, reset, state } from "./support/h1-memdb";

vi.mock("@tanstack/react-start", async () => (await import("./support/h1-memdb")).serverFnMock());
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
// Interruptor do service role: "memdb" = banco em memória; "erro" devolve { error }; "lança" estoura exceção.
const adminMode = vi.hoisted(() => ({ value: "memdb" as "memdb" | "erro" | "lança" }));
vi.mock("@/integrations/supabase/client.server", async () => {
  const mem = (await import("./support/h1-memdb")).client("admin", null);
  return {
    supabaseAdmin: {
      ...mem,
      storage: (mem as { storage?: unknown }).storage,
      from: (t: string) => {
        if (t === "audit_logs" && adminMode.value === "erro")
          return {
            insert: async () => ({ error: { message: "permission denied for table audit_logs" } }),
          };
        if (t === "audit_logs" && adminMode.value === "lança")
          return {
            insert: () => {
              throw new Error("rede fora");
            },
          };
        return mem.from(t);
      },
    },
  };
});

// Bloqueios: só o que interessa à auditoria (permissão e modo liberados; gravação simulada).
const blocks = vi.hoisted(() => ({
  create: vi.fn(async () => ({ id: "blk-novo", merged: false, ariQueued: true })),
  update: vi.fn(async () => ({ id: "blk-1", merged: false, ariQueued: true })),
  remove: vi.fn(async () => ({ ariQueued: true })),
}));
vi.mock("@/lib/account-scope.server", async (orig) => ({
  ...(await orig<object>()),
  resolveAuthorizedAccountOwnerId: async (_sb: unknown, userId: string, requested: string | null) =>
    requested ?? userId,
}));
vi.mock("@/lib/dashboard.functions", () => ({ accessiblePropertyIds: async () => [PROP] }));
vi.mock("@/lib/channex-mode.server", () => ({ getAccountMode: async () => ({ mode: "full" }) }));
vi.mock("@/lib/manual-blocks.server", () => ({
  createManualBlock: blocks.create,
  updateManualBlock: blocks.update,
  removeManualBlock: blocks.remove,
}));

const F = await import("@/lib/owner-finance.functions");
const B = await import("@/lib/manual-blocks.functions");
const { writeAuditLog, toAuditLogInsert } = await import("@/lib/audit-log.server");
const { uniqueStoragePaths } = await import("@/lib/finance-entry.functions");

const OWNER_A = "a0000000-0000-4000-8000-000000000001";
const STAKE_A = "a0000000-0000-4000-8000-00000000057a";
const LEDGER_A = "a0000000-0000-4000-8000-00000000e001";
const LOOSE_A = "a0000000-0000-4000-8000-00000000d001";
const DOC_UUID = "c0000000-0000-4000-8000-000000000001";
const PROP = "a0000000-0000-4000-8000-0000000000f1";
const BLOCK = "a0000000-0000-4000-8000-0000000000b1";

const audits = () => (state.tables.audit_logs ?? []) as Array<Record<string, any>>;
const last = () => audits()[audits().length - 1]!;

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  adminMode.value = "memdb";
  vi.clearAllMocks();
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  reset({
    property_owners: [{ id: STAKE_A, account_owner_id: OWNER_A }],
    properties: [{ id: PROP, owner_id: OWNER_A, name: "Casa" }],
    owner_ledger_entries: [
      {
        id: LEDGER_A,
        account_owner_id: OWNER_A,
        stakeholder_id: STAKE_A,
        direction: "payable",
        description: "Limpeza",
        amount: 120,
        due_date: "2026-12-01",
        property_id: null,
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
    property_reservations: [
      {
        id: BLOCK,
        property_id: PROP,
        source: "manual",
        status: "blocked",
        checkin_date: "2026-12-20",
        checkout_date: "2026-12-22",
        raw_summary: "Obra",
      },
    ],
  });
});
afterEach(() => warn.mockRestore());

const scopeA = { ownerId: STAKE_A, accountOwnerId: OWNER_A };
const entry = {
  ...scopeA,
  direction: "payable",
  description: "Material",
  amount: 50,
  dueDate: "2026-12-10",
  paid: false,
};

describe("financeiro do proprietário grava a trilha", () => {
  it("criação: owner_ledger_entry_create com colunas reais e service role", async () => {
    const out = (await callAs(F.saveOwnerLedgerEntry, entry, OWNER_A)) as { id: string };
    const a = last();
    expect(a).toMatchObject({
      action: "owner_ledger_entry_create",
      user_id: OWNER_A,
      entity_type: "owner_ledger_entries",
      entity_id: out.id,
    });
    expect(a.metadata.new_data).toEqual({
      direction: "payable",
      description: "Material",
      amount: 50,
      dueDate: "2026-12-10",
      propertyId: null,
      paid: false,
    });
    expect(a.metadata.account_owner_id).toBe(OWNER_A);
    // Nunca as colunas que a tabela não tem.
    for (const k of ["table_name", "record_id", "old_data", "new_data"])
      expect(a).not.toHaveProperty(k);
    expect(state.writes.find((w) => w.table === "audit_logs")?.client).toBe("admin");
  });

  it("edição: owner_ledger_entry_update com antes e depois", async () => {
    await callAs(
      F.saveOwnerLedgerEntry,
      { ...entry, id: LEDGER_A, amount: 150, paid: true },
      OWNER_A,
    );
    const a = last();
    expect(a).toMatchObject({
      action: "owner_ledger_entry_update",
      entity_id: LEDGER_A,
      user_id: OWNER_A,
    });
    expect(a.metadata.old_data).toMatchObject({
      description: "Limpeza",
      amount: 120,
      due_date: "2026-12-01",
      paid: false,
    });
    expect(a.metadata.new_data).toMatchObject({ description: "Material", amount: 150, paid: true });
  });

  it("pago/não pago: owner_ledger_entry_paid_toggle", async () => {
    await callAs(F.setOwnerLedgerPaid, { ...scopeA, id: LEDGER_A, paid: true }, OWNER_A);
    expect(last()).toMatchObject({ action: "owner_ledger_entry_paid_toggle", entity_id: LEDGER_A });
    expect(last().metadata.new_data).toEqual({ paid: true });
  });

  it("exclusão: lê o lançamento ANTES e grava owner_ledger_entry_delete com old_data", async () => {
    await callAs(F.deleteOwnerLedgerEntry, { ...scopeA, id: LEDGER_A }, OWNER_A);
    expect(state.tables.owner_ledger_entries).toHaveLength(0);
    expect(last()).toMatchObject({ action: "owner_ledger_entry_delete", entity_id: LEDGER_A });
    expect(last().metadata.old_data).toMatchObject({
      direction: "payable",
      description: "Limpeza",
      amount: 120,
      due_date: "2026-12-01",
    });
  });

  it("documento avulso: owner_loose_doc_delete com nome e caminho", async () => {
    await callAs(F.deleteOwnerLooseDoc, { id: LOOSE_A }, OWNER_A);
    expect(last()).toMatchObject({
      action: "owner_loose_doc_delete",
      entity_id: LOOSE_A,
      user_id: OWNER_A,
    });
    expect(last().metadata.old_data).toEqual({
      name: "Contrato",
      storage_path: `${OWNER_A}/${STAKE_A}/${DOC_UUID}.pdf`,
    });
  });

  it("ação recusada não deixa rastro de sucesso", async () => {
    const OUTSIDER = "a0000000-0000-4000-8000-000000000007";
    await expect(
      callAs(F.deleteOwnerLedgerEntry, { ...scopeA, id: LEDGER_A }, OUTSIDER),
    ).rejects.toThrow();
    expect(audits()).toHaveLength(0);
  });
});

describe("bloqueios manuais gravam a trilha", () => {
  const ctx = {
    supabase: memClient("user", OWNER_A),
    userId: OWNER_A,
  };
  const call = (fn: unknown, data: Record<string, unknown>) =>
    (fn as (a: { data: unknown; context: unknown }) => Promise<unknown>)({ data, context: ctx });

  it("bloquear: manual_block_create", async () => {
    await call(B.createManualBlockFn, {
      ownerId: OWNER_A,
      propertyId: PROP,
      from: "2026-12-24",
      to: "2026-12-26",
      note: "Família",
    });
    expect(last()).toMatchObject({
      action: "manual_block_create",
      user_id: OWNER_A,
      entity_type: "property_reservations",
      entity_id: "blk-novo",
    });
    expect(last().metadata.new_data).toEqual({
      propertyId: PROP,
      from: "2026-12-24",
      to: "2026-12-26",
      note: "Família",
    });
  });

  it("alterar: manual_block_update com o período anterior", async () => {
    await call(B.updateManualBlockFn, {
      ownerId: OWNER_A,
      propertyId: PROP,
      id: BLOCK,
      from: "2026-12-20",
      to: "2026-12-23",
      note: null,
    });
    expect(last()).toMatchObject({ action: "manual_block_update", entity_id: BLOCK });
    expect(last().metadata.old_data).toEqual({
      from: "2026-12-20",
      to: "2026-12-22",
      note: "Obra",
    });
    expect(last().metadata.new_data).toEqual({ from: "2026-12-20", to: "2026-12-23", note: null });
  });

  it("desbloquear: manual_block_delete com o imóvel", async () => {
    await call(B.removeManualBlockFn, { ownerId: OWNER_A, propertyId: PROP, id: BLOCK });
    expect(last()).toMatchObject({ action: "manual_block_delete", entity_id: BLOCK });
    expect(last().metadata.propertyId).toBe(PROP);
    expect(last().metadata.old_data).toMatchObject({ from: "2026-12-20", to: "2026-12-22" });
  });
});

describe("falha de auditoria é melhor esforço", () => {
  it.each(["erro", "lança"] as const)(
    "banco com %s: a ação conclui e sai console.warn",
    async (mode) => {
      adminMode.value = mode;
      const out = (await callAs(F.saveOwnerLedgerEntry, entry, OWNER_A)) as { id: string };
      expect(out.id).toBeTruthy();
      expect(state.tables.owner_ledger_entries).toHaveLength(2);
      expect(warn).toHaveBeenCalledWith(
        "[owner-finance-audit] falha ao registrar auditoria",
        expect.objectContaining({ action: "owner_ledger_entry_create" }),
      );
      // O aviso nunca leva o conteúdo do lançamento.
      expect(JSON.stringify(warn.mock.calls)).not.toContain("Material");
    },
  );

  it("bloqueio também conclui quando a auditoria falha", async () => {
    adminMode.value = "erro";
    const ctx = {
      supabase: memClient("user", OWNER_A),
      userId: OWNER_A,
    };
    const res = await (B.removeManualBlockFn as unknown as (a: unknown) => Promise<unknown>)({
      data: { ownerId: OWNER_A, propertyId: PROP, id: BLOCK },
      context: ctx,
    });
    expect(res).toEqual({ ariQueued: true });
    expect(warn).toHaveBeenCalledWith(
      "[manual-block-audit] falha ao registrar auditoria",
      expect.anything(),
    );
  });

  it("writeAuditLog devolve false e nunca lança", async () => {
    const throwing = { from: () => ({ insert: () => Promise.reject(new Error("x")) }) };
    await expect(writeAuditLog("t", { action: "a", user_id: null }, throwing)).resolves.toBe(false);
    const ok = { from: () => ({ insert: async () => ({ error: null }) }) };
    await expect(writeAuditLog("t", { action: "a", user_id: null }, ok)).resolves.toBe(true);
  });

  it("formato antigo vira colunas reais", () => {
    expect(
      toAuditLogInsert({
        action: "x",
        user_id: "u",
        table_name: "t",
        record_id: "r",
        old_data: { a: 1 },
        new_data: { a: 2 },
        metadata: { k: "v" },
      }),
    ).toEqual({
      action: "x",
      user_id: "u",
      entity_type: "t",
      entity_id: "r",
      metadata: { k: "v", old_data: { a: 1 }, new_data: { a: 2 } },
    });
  });

  it.each([
    ["finance-edit.functions.ts", "finance-audit"],
    ["cleaning-price.functions.ts", "cleaning-price-audit"],
    ["cleaning-assign.functions.ts", "cleaning-assign-audit"],
  ])("%s grava pelo gravador único e avisa no catch", (file, tag) => {
    const src = readFileSync(resolve(process.cwd(), "src/lib", file), "utf8");
    expect(src).toContain(`"[${tag}] falha ao gravar log de auditoria"`);
    expect(src).toContain(`writeAuditLog("${tag}"`);
    expect(src).not.toMatch(/from\("audit_logs"\)\.insert/);
    expect(src).not.toMatch(/catch \{\s*\/\*[^*]*best-effort[^*]*\*\/\s*\}/);
  });
});

describe("finance-entry assina cada arquivo uma vez", () => {
  it("remove repetidos e vazios, preservando a ordem dos únicos", () => {
    expect(
      uniqueStoragePaths([
        { storage_path: "a.jpg" },
        { storage_path: null },
        { storage_path: "b.mp4" },
        { storage_path: "a.jpg" },
        { storage_path: "" },
        { storage_path: "c.m4a" },
        { storage_path: "b.mp4" },
      ]),
    ).toEqual(["a.jpg", "b.mp4", "c.m4a"]);
  });
  it("o handler usa a lista sem repetição", () => {
    const src = readFileSync(resolve(process.cwd(), "src/lib/finance-entry.functions.ts"), "utf8");
    expect(src).toContain("const paths = uniqueStoragePaths(files);");
    expect(src).toMatch(/createSignedUrls\(paths,/);
  });
});

describe("serviços extras e limpeza manual usam o gravador único", () => {
  it.each([
    ["service-situations.functions.ts", "service-situations"],
    ["manual-cleaning.functions.ts", "manual-cleaning"],
  ])("%s não grava direto em audit_logs", (file, tag) => {
    const src = readFileSync(resolve(process.cwd(), "src/lib", file), "utf8");
    expect(src).toContain(`writeAuditLog("${tag}"`);
    expect(src).not.toMatch(/from\(["']audit_logs["']\)/);
    expect(src).not.toMatch(/catch \{\s*\/\*[^*]*auditoria nunca derruba[^*]*\*\/\s*\}/);
  });

  it("nenhum arquivo de src/lib fora da IA grava em audit_logs sem o gravador único", async () => {
    const { readdirSync, statSync } = await import("node:fs");
    const root = resolve(process.cwd(), "src/lib");
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = resolve(dir, name);
        if (statSync(full).isDirectory()) {
          if (name === "__tests__" || name.startsWith("guest-ai") || name.startsWith("assistant"))
            continue;
          walk(full);
          continue;
        }
        if (
          !/\.tsx?$/.test(name) ||
          /^(assistant|guest-ai)/.test(name) ||
          name === "audit-log.server.ts"
        )
          continue;
        const src = readFileSync(full, "utf8");
        // Só o padrão quebrado: `.from("audit_logs").insert` (sessão do usuário, sem INSERT). O service role com as
        // colunas reais (`untypedTable(supabaseAdmin, "audit_logs")`, admin-subs e properties) segue permitido.
        if (/\.from\(\s*["']audit_logs["']\s*\)[\s\S]{0,40}?\.insert\(/.test(src))
          offenders.push(full.slice(root.length + 1));
      }
    };
    walk(root);
    expect(offenders).toEqual([]);
  });
});
