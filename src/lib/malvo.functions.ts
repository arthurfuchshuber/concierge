/* eslint-disable @typescript-eslint/no-explicit-any */
import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import type { ScreenContext } from "@/lib/screen-routine";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

// Dados bancários da empresa: o titular, os membros ativos da conta e o admin SaaS conectam e enxergam.
// `ownerId` é a conta em tela; o servidor valida o acesso e grava SEMPRE sob o titular, nunca sob o membro.

export const parseListBankConnections = (raw: unknown) => z.object({ ownerId: z.string().uuid().nullish() }).parse(raw ?? {});
export const listBankConnections = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseListBankConnections)
  .handler(async ({ data, context }) => runListBankConnections(data, context));

/** Corpo da rotina acima, fora do server function para a API do ConciergeIA chamar a MESMA rotina da tela. */
export const runListBankConnections = createServerOnlyFn(async (input: ReturnType<typeof parseListBankConnections>, context: ScreenContext) => {
    // Mesma resolução de conta das demais integrações (titular, membro ativo ou admin SaaS):
    // o status de Bancos/Asaas PJ tem que refletir a conta que está na tela.
    const { resolveManagedAccountOwnerId } = await import("@/lib/account-management.server");
    const userId = await resolveManagedAccountOwnerId(context.supabase, context.userId, input.ownerId);
    const supabase =
      userId === context.userId
        ? context.supabase
        : ((await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as typeof context.supabase);
    const [{ data: items }, { data: accounts }] = await Promise.all([
      supabase
        .from("malvo_items")
        .select("malvo_item_id, connector_name, status, execution_status, last_updated_at, consent_expires_at, environment, last_synced_at")
        .eq("account_owner_id", userId)
        .is("deleted_at", null)
        .order("created_at"),
      supabase
        .from("malvo_accounts")
        .select("malvo_account_id, malvo_item_id, name, marketing_name, type, subtype, number, bank_data, balance, currency_code, balance_updated_at")
        .eq("account_owner_id", userId),
    ]);
    const { count } = await supabase
      .from("malvo_transactions")
      .select("id", { count: "exact", head: true })
      .eq("account_owner_id", userId)
      .is("deleted_at", null);
    return { items: items ?? [], accounts: accounts ?? [], transactions: count ?? 0 };
  });

export const getBankConnectToken = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({ itemId: z.string().max(100).optional(), ownerId: z.string().uuid().nullish() }).parse(i ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { createConnectToken } = await import("@/lib/malvo.server");
    const { resolveManagedAccountOwnerId } = await import("@/lib/account-management.server");
    const owner = await resolveManagedAccountOwnerId(context.supabase, context.userId, data.ownerId);
    if (data.itemId) await assertOwnItem(owner, data.itemId);
    return { connectToken: await createConnectToken(owner, data.itemId) };
  });

/** `ownerId` já foi autorizado por resolveManagedAccountOwnerId; a RLS esconde as linhas do titular de um membro, então a conferência usa o cliente administrativo. */
async function assertOwnItem(ownerId: string, itemId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("malvo_items")
    .select("malvo_item_id")
    .eq("malvo_item_id", itemId)
    .eq("account_owner_id", ownerId)
    .maybeSingle();
  if (!data) throw new Error("Conexão bancária não encontrada.");
}

/** Chamado logo após o widget concluir (best-effort; o webhook continua sendo a fonte da verdade). */
export const parseSyncBankConnection = (i: unknown) =>
    z.object({ itemId: z.string().min(1).max(100), ownerId: z.string().uuid().nullish() }).parse(i);
export const syncBankConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseSyncBankConnection)
  .handler(async ({ data, context }) => runSyncBankConnection(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runSyncBankConnection = createServerOnlyFn(async (data: ReturnType<typeof parseSyncBankConnection>, context: ScreenContext) => {
    const { malvoFetch, syncMalvoItem } = await import("@/lib/malvo.server");
    const { resolveManagedAccountOwnerId } = await import("@/lib/account-management.server");
    const owner = await resolveManagedAccountOwnerId(context.supabase, context.userId, data.ownerId);
    // Checa o dono real ignorando RLS: item de outra conta é rejeitado mesmo invisível ao chamador.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: known } = await supabaseAdmin
      .from("malvo_items")
      .select("account_owner_id")
      .eq("malvo_item_id", data.itemId)
      .maybeSingle();
    if (known && (known as { account_owner_id: string }).account_owner_id !== owner) {
      throw new Error("Conexão bancária não encontrada.");
    }
    if (!known) {
      // Conexão recém-criada: só aceita se o próprio Malvo disser que é deste usuário.
      const item = await malvoFetch(`/items/${encodeURIComponent(data.itemId)}`);
      if (!item || item.clientUserId !== owner) throw new Error("Conexão bancária não encontrada.");
    }
    return syncMalvoItem(data.itemId, owner);
  });


export const parseDisconnectBank = (i: unknown) =>
    z.object({ itemId: z.string().min(1).max(100), ownerId: z.string().uuid().nullish() }).parse(i);
export const disconnectBank = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseDisconnectBank)
  .handler(async ({ data, context }) => runDisconnectBank(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runDisconnectBank = createServerOnlyFn(async (data: ReturnType<typeof parseDisconnectBank>, context: ScreenContext) => {
    const { resolveManagedAccountOwnerId } = await import("@/lib/account-management.server");
    const owner = await resolveManagedAccountOwnerId(context.supabase, context.userId, data.ownerId);
    await assertOwnItem(owner, data.itemId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { isAsaasItem, isBtgItem } = await import("@/lib/bank-account-label");
    if (isBtgItem(data.itemId)) {
      const { disconnectBtgAccount } = await import("@/lib/btg.server");
      await disconnectBtgAccount(owner);
      const { auditIntegration } = await import("@/lib/audit/platform.server");
      await auditIntegration("integration_disconnected", { userId: context.userId, integration: "btg", description: "BTG Pactual desconectado da conta.", severity: "notice" });
      return { ok: true };
    }
    const asaas = isAsaasItem(data.itemId);
    // O Asaas não está no Open Finance: não há conexão para encerrar lá, só a chave guardada aqui (Fase 59).
    if (asaas) {
      const { error } = await supabaseAdmin.from("host_integration_credentials").delete().eq("owner_id", owner).eq("provider", "asaas");
      if (error) throw new Error("Não foi possível desconectar o Asaas. Tente novamente.");
    } else {
      const { malvoFetch } = await import("@/lib/malvo.server");
      await malvoFetch(`/items/${encodeURIComponent(data.itemId)}`, { method: "DELETE" });
    }
    await supabaseAdmin
      .from("malvo_items")
      .update({ deleted_at: new Date().toISOString() } as never)
      .eq("malvo_item_id", data.itemId)
      .eq("account_owner_id", owner);
    if (asaas) {
      const { auditIntegration } = await import("@/lib/audit/platform.server");
      await auditIntegration("integration_disconnected", { userId: context.userId, integration: "asaas", description: "Asaas desconectado da conta.", severity: "notice" });
    }
    return { ok: true };
  });

