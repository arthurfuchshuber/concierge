/* eslint-disable @typescript-eslint/no-explicit-any */
import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import type { ScreenContext } from "@/lib/screen-routine";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

import { availableLimitOf, billDueOf, usedLimitOf } from "@/lib/bank-card-bill";
import { forecastOf } from "@/lib/bank-card-forecast";
import { bankReturnOrigin } from "@/lib/bank-return";
import { acceptsConnector, malvoClientUserId, parseMalvoClientUserId, scopeOfInstitution, PERSONAL_BANK_TYPE, type BankScope } from "@/lib/bank-scope";

// CONTAS BANCÁRIAS PJ × PF (29/12/2026, regra do titular; `bank-scope.ts`).
// PJ: da empresa. Titular, sócio e administrador conectam e enxergam; `ownerId` é a conta em tela e tudo é gravado
//     SEMPRE sob o titular, nunca sob o membro.
// PF: de cada pessoa. Vale só quem está logado (`ownerId` é ignorado): ninguém, nem o titular nem o administrador,
//     abre a conta pessoal de outra pessoa.
// A API do ConciergeIA usa os validadores `parse*`: sem `scope` vale PJ (a rotina roda como o titular da conta); com
// `scope: "pf"` a API roda a rotina em nome de QUEM CRIOU A CHAVE (`runAction`, ações `personal`), nunca do titular,
// para a chave de um membro alcançar só a conta pessoal dele.

const scopeField = { scope: z.enum(["pj", "pf"]).default("pj") };
type Scoped<T> = T & { scope?: BankScope };

/** Dono das linhas no alcance pedido, sempre decidido no servidor. */
async function resolveBankOwner(context: ScreenContext, scope: BankScope, requestedOwnerId?: string | null): Promise<string> {
  if (scope === "pf") return context.userId;
  const { resolveManagedAccountOwnerId } = await import("@/lib/account-management.server");
  return resolveManagedAccountOwnerId(context.supabase, context.userId, requestedOwnerId);
}

export const parseListBankConnections = (raw: unknown) => z.object({ ownerId: z.string().uuid().nullish(), scope: z.enum(["pj", "pf"]).optional() }).parse(raw ?? {});
export const listBankConnections = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) => z.object({ ownerId: z.string().uuid().nullish(), ...scopeField }).parse(raw ?? {}))
  .handler(async ({ data, context }) => runListBankConnections(data, context));

/** Corpo da rotina acima, fora do server function para a API do ConciergeIA chamar a MESMA rotina da tela. */
export const runListBankConnections = createServerOnlyFn(async (input: Scoped<ReturnType<typeof parseListBankConnections>>, context: ScreenContext) => {
    const scope: BankScope = input.scope ?? "pj";
    const userId = await resolveBankOwner(context, scope, input.ownerId);
    // Cliente de serviço: a proteção de linha esconde do sócio as linhas do titular. Toda consulta filtra dono e
    // alcance no código, porque as contas pessoais do titular ficam sob o mesmo dono das contas da empresa.
    const { supabaseAdmin: supabase } = await import("@/integrations/supabase/client.server");
    const itemsQuery = supabase
      .from("malvo_items")
      .select("malvo_item_id, connector_name, status, execution_status, last_updated_at, consent_expires_at, environment, last_synced_at")
      .eq("account_owner_id", userId)
      .is("deleted_at", null);
    const { data: items, error } = await (scope === "pf"
      ? itemsQuery.eq("institution_type", PERSONAL_BANK_TYPE)
      : itemsQuery.or(`institution_type.is.null,institution_type.neq.${PERSONAL_BANK_TYPE}`)
    ).order("created_at");
    if (error) throw new Error("Não foi possível ler as contas bancárias. Tente novamente.");
    const ids = (items ?? []).map((i) => i.malvo_item_id);
    if (!ids.length) return { items: [], accounts: [], transactions: 0 };
    const [accounts, tx] = await Promise.all([
      supabase
        .from("malvo_accounts")
        .select("malvo_account_id, malvo_item_id, name, marketing_name, type, subtype, number, bank_data, balance, balance_payload, credit_data, currency_code, balance_updated_at")
        .eq("account_owner_id", userId)
        .in("malvo_item_id", ids),
      supabase.from("malvo_transactions").select("id", { count: "exact", head: true }).eq("account_owner_id", userId).in("malvo_item_id", ids).is("deleted_at", null),
    ]);
    if (accounts.error) throw new Error("Não foi possível ler as contas bancárias. Tente novamente.");
    // Do registro do saldo só sai o vencimento da fatura usada como valor do cartão (ver `bank-card-bill.ts`).
    // Dos dados do cartão só sai o limite disponível (o resto traz os cartões adicionais).
    const rows = (accounts.data ?? []).map(({ balance_payload, credit_data, ...a }) => ({
      ...a,
      bill_due_date: billDueOf(balance_payload),
      available_limit: availableLimitOf(credit_data),
      // Limite em uso (total − disponível): o banco atualiza na hora da compra; não é a fatura.
      used_limit: usedLimitOf(credit_data),
      // Ciclo aberto do cartão: soma parcial do que o banco já lançou e ainda não faturou (`bank-card-forecast.ts`).
      open_cycle: forecastOf(balance_payload),
    }));
    return { items: items ?? [], accounts: rows, transactions: tx.count ?? 0 };
  });

export const getBankConnectToken = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({ itemId: z.string().max(100).optional(), ownerId: z.string().uuid().nullish(), ...scopeField }).parse(i ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { createConnectToken } = await import("@/lib/malvo.server");
    const owner = await resolveBankOwner(context, data.scope, data.ownerId);
    if (data.itemId) await assertOwnItem(owner, data.itemId, data.scope);
    // `startedAt`: a tela devolve este instante ao perguntar se a conexão já terminou (`finishBankConnection`).
    const startedAt = new Date().toISOString();
    // Para onde o banco devolve a pessoa: o próprio endereço de onde ela abriu a janela, se for um endereço nosso.
    const { getRequest } = await import("@tanstack/react-start/server");
    const request = getRequest();
    const returnOrigin = bankReturnOrigin([request?.headers.get("origin"), request?.headers.get("referer"), request?.url]);
    return { connectToken: await createConnectToken(owner, data.itemId, data.scope, returnOrigin), startedAt };
  });

/**
 * A tela que espera a conexão chama isto de tempos em tempos: a conexão termina no servidor (aviso do Malvo), sem
 * depender do retorno da janela, que se perde quando o banco devolve a pessoa por outra página.
 */
export const finishBankConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ ownerId: z.string().uuid().nullish(), since: z.string().datetime(), ...scopeField }).parse(i))
  .handler(async ({ data, context }) => {
    const { finishPendingConnections } = await import("@/lib/malvo.server");
    const owner = await resolveBankOwner(context, data.scope, data.ownerId);
    return finishPendingConnections({ scope: data.scope, userId: owner }, data.since);
  });

/** A conexão é deste dono E deste alcance (uma conta pessoal nunca é aberta pela janela da empresa, nem o contrário). A conferência usa o cliente administrativo: a RLS esconde as linhas do titular de um sócio. */
async function assertOwnItem(ownerId: string, itemId: string, scope: BankScope) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("malvo_items")
    .select("malvo_item_id, institution_type")
    .eq("malvo_item_id", itemId)
    .eq("account_owner_id", ownerId)
    .maybeSingle();
  if (!data || scopeOfInstitution(data.institution_type) !== scope) throw new Error("Conexão bancária não encontrada.");
}

/** Chamado logo após o widget concluir (best-effort; o webhook continua sendo a fonte da verdade). */
export const parseSyncBankConnection = (i: unknown) =>
    z.object({ itemId: z.string().min(1).max(100), ownerId: z.string().uuid().nullish(), scope: z.enum(["pj", "pf"]).optional() }).parse(i);
export const syncBankConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ itemId: z.string().min(1).max(100), ownerId: z.string().uuid().nullish(), ...scopeField }).parse(i))
  .handler(async ({ data, context }) => runSyncBankConnection(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runSyncBankConnection = createServerOnlyFn(async (data: Scoped<ReturnType<typeof parseSyncBankConnection>>, context: ScreenContext) => {
    const { holdsConnectIntent, malvoFetch, syncMalvoItem } = await import("@/lib/malvo.server");
    const scope: BankScope = data.scope ?? "pj";
    const owner = await resolveBankOwner(context, scope, data.ownerId);
    // Checa o dono real ignorando RLS: item de outra conta (ou do outro alcance) é rejeitado mesmo invisível ao chamador.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: known } = await supabaseAdmin
      .from("malvo_items")
      .select("account_owner_id, institution_type")
      .eq("malvo_item_id", data.itemId)
      .maybeSingle();
    if (known && (known.account_owner_id !== owner || scopeOfInstitution(known.institution_type) !== scope)) {
      throw new Error("Conexão bancária não encontrada.");
    }
    if (!known) {
      // Conexão recém-criada: só aceita se for desta pessoa/conta e deste alcance. Vale o que o Malvo disser; como
      // ele não devolve o dono, vale o pedido de conexão guardado quando esta pessoa abriu a janela.
      const item = await malvoFetch(`/items/${encodeURIComponent(data.itemId)}`);
      const stated = parseMalvoClientUserId(item?.clientUserId);
      const mine = !!item && (stated ? stated.scope === scope && stated.userId === owner : await holdsConnectIntent({ scope, userId: owner }, item));
      if (!mine) throw new Error("Conexão bancária não encontrada.");
      if (!acceptsConnector(scope, item.connector?.type)) {
        // `syncMalvoItem` encerra a autorização no Malvo e não guarda nada.
        await syncMalvoItem(data.itemId, malvoClientUserId(scope, owner));
        throw new Error(scope === "pf" ? "Aqui só entram contas de pessoa física. A conexão não foi guardada." : "Aqui só entram contas da empresa (PJ). A conexão não foi guardada.");
      }
    }
    return syncMalvoItem(data.itemId, malvoClientUserId(scope, owner));
  });


export const parseDisconnectBank = (i: unknown) =>
    z.object({ itemId: z.string().min(1).max(100), ownerId: z.string().uuid().nullish(), scope: z.enum(["pj", "pf"]).optional() }).parse(i);
export const disconnectBank = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ itemId: z.string().min(1).max(100), ownerId: z.string().uuid().nullish(), ...scopeField }).parse(i))
  .handler(async ({ data, context }) => runDisconnectBank(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runDisconnectBank = createServerOnlyFn(async (data: Scoped<ReturnType<typeof parseDisconnectBank>>, context: ScreenContext) => {
    const scope: BankScope = data.scope ?? "pj";
    const owner = await resolveBankOwner(context, scope, data.ownerId);
    await assertOwnItem(owner, data.itemId, scope);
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

