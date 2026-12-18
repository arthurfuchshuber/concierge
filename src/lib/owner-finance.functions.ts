import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import type { ScreenContext } from "@/lib/screen-routine";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

// ---------------------------------------------------------------------------
// Ficha do proprietário: lançamentos financeiros (a receber / a pagar) e
// documentos avulsos (PDF anexado direto, sem passar pelo ClickSign).
// ---------------------------------------------------------------------------

const Scope = z.object({
  ownerId: z.string().uuid(),
  accountOwnerId: z.string().uuid().optional().nullable(),
});

async function scope(
  supabase: Parameters<
    typeof import("@/lib/account-scope.server").resolveAuthorizedAccountOwnerId
  >[0],
  userId: string,
  data: z.infer<typeof Scope>,
) {
  const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
  const accountId = await resolveAuthorizedAccountOwnerId(supabase, userId, data.accountOwnerId);
  // O proprietário precisa pertencer à conta.
  const { data: owner } = await supabase
    .from("property_owners")
    .select("id")
    .eq("id", data.ownerId)
    .eq("account_owner_id", accountId)
    .maybeSingle();
  if (!owner) throw new Error("Proprietário não encontrado.");
  return accountId;
}

/**
 * Escrita no financeiro do proprietário: titular, admin SaaS ou membro com `clients_manage`.
 * H2: a conferência roda sobre a conta resolvida no servidor (a mesma usada no filtro da escrita) e falha
 * fechada (`requireOwnerFinanceWrite`).
 */
async function writeScope(
  supabase: Parameters<typeof scope>[0],
  userId: string,
  data: z.infer<typeof Scope>,
) {
  const accountId = await scope(supabase, userId, data);
  const { requireOwnerFinanceWrite } = await import("@/lib/owner-finance-authz.server");
  await requireOwnerFinanceWrite(supabase, userId, accountId);
  return accountId;
}

/**
 * Trilha de auditoria do financeiro do proprietário (Fase 5, 08/12/2026). Melhor esforço: nunca aborta a ação
 * (que já foi autorizada e gravada); falha vira `console.warn` (ver `audit-log.server.ts`).
 */
async function auditLedger(row: import("@/lib/audit-log.server").AuditRow) {
  const { writeAuditLog } = await import("@/lib/audit-log.server");
  await writeAuditLog("owner-finance-audit", row);
}

/** H2: UPDATE/DELETE que não alcançou nenhuma linha (RLS ou id de outra conta) não é sucesso. */
function requireOneRow(rows: unknown[] | null, what: string) {
  if (!rows || rows.length === 0) throw new Error(`${what} não encontrado.`);
}

export type LedgerEntry = {
  id: string;
  direction: "receivable" | "payable";
  description: string;
  amount: number;
  due_date: string;
  paid_at: string | null;
  property_id: string | null;
  created_at: string;
};

export const parseListOwnerLedger = (i: unknown) => Scope.parse(i);
export const listOwnerLedger = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseListOwnerLedger)
  .handler(async ({ data, context }) => runListOwnerLedger(data, context));

/** Corpo da rotina acima, fora do server function para a API do ConciergeIA chamar a MESMA rotina da tela. */
export const runListOwnerLedger = createServerOnlyFn(async (data: ReturnType<typeof parseListOwnerLedger>, context: ScreenContext) => {
    const { supabase, userId } = context;
    const accountId = await scope(supabase, userId, data);
    const { data: rows, error } = await supabase
      .from("owner_ledger_entries")
      .select("id, direction, description, amount, due_date, paid_at, property_id, created_at")
      .eq("account_owner_id", accountId)
      .eq("stakeholder_id", data.ownerId)
      .order("due_date", { ascending: false });
    if (error) throw new Error(error.message);
    return {
      entries: (rows ?? []).map((r) => ({ ...r, amount: Number(r.amount) })) as LedgerEntry[],
    };
  });

const EntryInput = Scope.extend({
  id: z.string().uuid().optional(),
  direction: z.enum(["receivable", "payable"]),
  description: z.string().trim().min(1, "Informe a descrição.").max(160),
  amount: z.number().finite().min(0).max(999_999_999),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  propertyId: z.string().uuid().optional().nullable(),
  paid: z.boolean(),
});

export const saveOwnerLedgerEntry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => EntryInput.parse(i))
  .handler(async ({ data, context }) => runSaveOwnerLedgerEntry(data, context));

/**
 * Corpo de `saveOwnerLedgerEntry`, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA
 * rotina da tela. `context.supabase` é a sessão de quem está logado (tela) ou o cliente de serviço com o titular da
 * chave (API, que confere a conta e o proprietário antes de chegar aqui). Nenhuma regra muda entre os dois caminhos.
 */
export async function runSaveOwnerLedgerEntry(
  data: z.infer<typeof EntryInput>,
  context: { supabase: Parameters<typeof scope>[0]; userId: string },
) {
  const { supabase, userId } = context;
  const accountId = await writeScope(supabase, userId, data);
  if (data.propertyId) {
    const { data: p } = await supabase
      .from("properties")
      .select("id")
      .eq("id", data.propertyId)
      .eq("owner_id", accountId)
      .maybeSingle();
    if (!p) throw new Error("Imóvel não encontrado.");
  }
  const base = {
    direction: data.direction,
    description: data.description,
    amount: data.amount,
    due_date: data.dueDate,
    property_id: data.propertyId ?? null,
  };
  if (data.id) {
    // Preserva a data de pagamento original se já estava pago e continua pago.
    const { data: cur } = await supabase
      .from("owner_ledger_entries")
      .select("paid_at, direction, description, amount, due_date, property_id")
      .eq("id", data.id)
      .eq("account_owner_id", accountId)
      .maybeSingle();
    const paid_at = data.paid ? (cur?.paid_at ?? new Date().toISOString()) : null;
    const { data: upd, error } = await supabase
      .from("owner_ledger_entries")
      .update({ ...base, paid_at })
      .eq("id", data.id)
      .eq("account_owner_id", accountId)
      .eq("stakeholder_id", data.ownerId)
      .select("id");
    if (error) throw new Error(error.message);
    requireOneRow(upd, "Lançamento");
    await auditLedger({
      action: "owner_ledger_entry_update",
      user_id: userId,
      table_name: "owner_ledger_entries",
      record_id: data.id,
      old_data: cur
        ? {
            direction: cur.direction,
            description: cur.description,
            amount: Number(cur.amount),
            due_date: cur.due_date,
            property_id: cur.property_id,
            paid: !!cur.paid_at,
          }
        : null,
      new_data: {
        direction: data.direction,
        description: data.description,
        amount: data.amount,
        dueDate: data.dueDate,
        propertyId: data.propertyId ?? null,
        paid: data.paid,
      },
      metadata: { account_owner_id: accountId, stakeholder_id: data.ownerId },
    });
    return { id: data.id };
  }
  const { data: ins, error } = await supabase
    .from("owner_ledger_entries")
    .insert({
      ...base,
      account_owner_id: accountId,
      stakeholder_id: data.ownerId,
      paid_at: data.paid ? new Date().toISOString() : null,
      created_by: userId,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  await auditLedger({
    action: "owner_ledger_entry_create",
    user_id: userId,
    table_name: "owner_ledger_entries",
    record_id: ins.id as string,
    new_data: {
      direction: data.direction,
      description: data.description,
      amount: data.amount,
      dueDate: data.dueDate,
      propertyId: data.propertyId ?? null,
      paid: data.paid,
    },
    metadata: { account_owner_id: accountId, stakeholder_id: data.ownerId },
  });
  return { id: ins.id as string };
}

export const setOwnerLedgerPaid = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    Scope.extend({ id: z.string().uuid(), paid: z.boolean() }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const accountId = await writeScope(supabase, userId, data);
    const { data: upd, error } = await supabase
      .from("owner_ledger_entries")
      .update({ paid_at: data.paid ? new Date().toISOString() : null })
      .eq("id", data.id)
      .eq("account_owner_id", accountId)
      .eq("stakeholder_id", data.ownerId)
      .select("id");
    if (error) throw new Error(error.message);
    requireOneRow(upd, "Lançamento");
    await auditLedger({
      action: "owner_ledger_entry_paid_toggle",
      user_id: userId,
      table_name: "owner_ledger_entries",
      record_id: data.id,
      new_data: { paid: data.paid },
      metadata: { account_owner_id: accountId, stakeholder_id: data.ownerId },
    });
    return { ok: true };
  });

export const deleteOwnerLedgerEntry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => Scope.extend({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => runDeleteOwnerLedgerEntry(data, context));

/** Corpo de `deleteOwnerLedgerEntry`, fora do server function para a API do ConciergeIA chamar a MESMA rotina da tela. */
export async function runDeleteOwnerLedgerEntry(
  data: z.infer<typeof Scope> & { id: string },
  context: { supabase: Parameters<typeof scope>[0]; userId: string },
) {
  const { supabase, userId } = context;
  const accountId = await writeScope(supabase, userId, data);
  // Retrato do lançamento ANTES de apagar, para a trilha de auditoria.
  const { data: cur } = await supabase
    .from("owner_ledger_entries")
    .select("direction, description, amount, due_date, property_id, paid_at")
    .eq("id", data.id)
    .eq("account_owner_id", accountId)
    .eq("stakeholder_id", data.ownerId)
    .maybeSingle();
  const { data: del, error } = await supabase
    .from("owner_ledger_entries")
    .delete()
    .eq("id", data.id)
    .eq("account_owner_id", accountId)
    .eq("stakeholder_id", data.ownerId)
    .select("id");
  if (error) throw new Error(error.message);
  requireOneRow(del, "Lançamento");
  await auditLedger({
    action: "owner_ledger_entry_delete",
    user_id: userId,
    table_name: "owner_ledger_entries",
    record_id: data.id,
    old_data: cur
      ? {
          direction: cur.direction,
          description: cur.description,
          amount: Number(cur.amount),
          due_date: cur.due_date,
          property_id: cur.property_id,
          paid: !!cur.paid_at,
        }
      : null,
    metadata: { account_owner_id: accountId, stakeholder_id: data.ownerId },
  });
  return { ok: true };
}

// ------------------------- documentos avulsos -------------------------

type LooseDoc = { id: string; name: string; size_bytes: number | null; created_at: string };

const BUCKET = "owner-documents";
const MAX_BYTES = 15 * 1024 * 1024;

export const parseListOwnerLooseDocs = (i: unknown) => Scope.parse(i);
export const listOwnerLooseDocs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseListOwnerLooseDocs)
  .handler(async ({ data, context }) => runListOwnerLooseDocs(data, context));

/** Corpo da rotina acima, fora do server function para a API do ConciergeIA chamar a MESMA rotina da tela. */
export const runListOwnerLooseDocs = createServerOnlyFn(async (data: ReturnType<typeof parseListOwnerLooseDocs>, context: ScreenContext) => {
    const { supabase, userId } = context;
    const accountId = await scope(supabase, userId, data);
    const { data: rows, error } = await supabase
      .from("owner_loose_documents")
      .select("id, name, size_bytes, created_at")
      .eq("account_owner_id", accountId)
      .eq("stakeholder_id", data.ownerId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return { docs: (rows ?? []) as LooseDoc[] };
  });

export const uploadOwnerLooseDoc = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    Scope.extend({
      name: z.string().trim().min(1).max(200),
      base64: z.string().min(8),
    }).parse(i),
  )
  .handler(async ({ data, context }) => runUploadOwnerLooseDoc(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export async function runUploadOwnerLooseDoc(
  data: z.infer<typeof Scope> & { name: string; base64: string },
  context: { supabase: Parameters<typeof scope>[0]; userId: string },
) {
    const { supabase, userId } = context;
    // H2 (F4-01): exige clients_manage ANTES de qualquer gravação no storage.
    const accountId = await writeScope(supabase, userId, data);
    const buf = Buffer.from(data.base64, "base64");
    if (buf.length === 0 || buf.length > MAX_BYTES) {
      throw new Error("O PDF precisa ter até 15 MB.");
    }
    if (buf.subarray(0, 5).toString("latin1") !== "%PDF-") {
      throw new Error("O arquivo precisa ser um PDF.");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const path = `${accountId}/${data.ownerId}/${crypto.randomUUID()}.pdf`;
    const up = await supabaseAdmin.storage
      .from(BUCKET)
      .upload(path, buf, { contentType: "application/pdf", upsert: false });
    if (up.error) throw new Error(up.error.message);
    const { data: ins, error } = await supabase
      .from("owner_loose_documents")
      .insert({
        account_owner_id: accountId,
        stakeholder_id: data.ownerId,
        name: data.name.replace(/\.pdf$/i, ""),
        storage_path: path,
        size_bytes: buf.length,
        created_by: userId,
      })
      .select("id")
      .single();
    if (error) {
      await supabaseAdmin.storage.from(BUCKET).remove([path]);
      throw new Error(error.message);
    }
    return { id: ins.id as string };
}

export const getOwnerLooseDocFile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => runGetOwnerLooseDocFile(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export async function runGetOwnerLooseDocFile(
  data: { id: string },
  context: { supabase: Parameters<typeof scope>[0]; userId: string },
) {
    const { supabase } = context;
    // RLS garante que só a conta (ou membro) enxerga o registro.
    const { data: doc } = await supabase
      .from("owner_loose_documents")
      .select("storage_path, account_owner_id, stakeholder_id")
      .eq("id", data.id)
      .maybeSingle();
    if (!doc) throw new Error("Documento não encontrado.");
    // O caminho gravado na linha é editável: só baixa se estiver na pasta da própria conta/ficha.
    const expectedPrefix = `${doc.account_owner_id}/${doc.stakeholder_id}/`;
    const path = String(doc.storage_path ?? "");
    if (
      !path.startsWith(expectedPrefix) ||
      !/^[0-9a-f-]{36}\.pdf$/i.test(path.slice(expectedPrefix.length))
    )
      throw new Error("Arquivo indisponível.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const dl = await supabaseAdmin.storage.from(BUCKET).download(path);
    if (dl.error || !dl.data) throw new Error("Arquivo indisponível.");
    const base64 = Buffer.from(await dl.data.arrayBuffer()).toString("base64");
    return { base64 };
}

export const deleteOwnerLooseDoc = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => runDeleteOwnerLooseDoc(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export async function runDeleteOwnerLooseDoc(
  data: { id: string },
  context: { supabase: Parameters<typeof scope>[0]; userId: string },
) {
    const { supabase, userId } = context;
    const { data: doc } = await supabase
      .from("owner_loose_documents")
      .select("name, storage_path, account_owner_id, stakeholder_id")
      .eq("id", data.id)
      .maybeSingle();
    if (!doc) throw new Error("Documento não encontrado.");
    const expectedPrefix = `${doc.account_owner_id}/${doc.stakeholder_id}/`;
    const path = String(doc.storage_path ?? "");
    const pathOk =
      path.startsWith(expectedPrefix) &&
      /^[0-9a-f-]{36}\.pdf$/i.test(path.slice(expectedPrefix.length));
    // H2 (F4-01): a conta conferida é a do REGISTRO lido do banco, não um valor enviado pelo navegador.
    const { requireOwnerFinanceWrite } = await import("@/lib/owner-finance-authz.server");
    await requireOwnerFinanceWrite(supabase, userId, String(doc.account_owner_id ?? ""));
    const { data: del, error } = await supabase
      .from("owner_loose_documents")
      .delete()
      .eq("id", data.id)
      .eq("account_owner_id", doc.account_owner_id)
      .select("id");
    if (error) throw new Error(error.message);
    // Sem linha apagada (RLS recusou), o arquivo no storage nunca é removido.
    requireOneRow(del, "Documento");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (pathOk) await supabaseAdmin.storage.from(BUCKET).remove([path]);
    await auditLedger({
      action: "owner_loose_doc_delete",
      user_id: userId,
      table_name: "owner_loose_documents",
      record_id: data.id,
      old_data: { name: doc.name, storage_path: doc.storage_path },
      metadata: { account_owner_id: doc.account_owner_id, stakeholder_id: doc.stakeholder_id },
    });
    return { ok: true };
}
