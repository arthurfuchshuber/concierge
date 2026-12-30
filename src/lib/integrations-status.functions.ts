import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { ScreenContext } from "@/lib/screen-routine";
import { asaasItem, isBtgItem, onlyBanks } from "@/lib/bank-account-label";
import { PERSONAL_BANK_TYPE } from "@/lib/bank-scope";

/**
 * O que está ligado na CONTA (28/12/2026, regra do titular: as integrações são da conta; só a API do ConciergeIA
 * e a Google Agenda são de cada pessoa e por isso não entram aqui; quem não pode mexer precisa ao menos VER o que
 * está ativo e o que não está).
 * Só sim/não por integração: nenhuma chave, saldo, conta, CNPJ ou e-mail sai daqui. Quem conecta, edita ou
 * desconecta continua sendo decidido por cada rotina de escrita. Prestador de serviço fica fora (Fase 52).
 */
export type AccountIntegrationsStatus = {
  airbnb_ai: boolean;
  clicksign: boolean;
  bancos: boolean;
  asaas: boolean;
  btg: boolean;
  fiscal: boolean;
};

export const parseAccountIntegrationsStatus = (raw: unknown) => z.object({ ownerId: z.string().uuid().nullish() }).parse(raw ?? {});

export const getAccountIntegrationsStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseAccountIntegrationsStatus)
  .handler(async ({ data, context }) => runGetAccountIntegrationsStatus(data, context));

/** Corpo da rotina acima, fora do server function para poder ser testado e reaproveitado. */
export const runGetAccountIntegrationsStatus = createServerOnlyFn(
  async (input: ReturnType<typeof parseAccountIntegrationsStatus>, context: ScreenContext): Promise<AccountIntegrationsStatus> => {
    const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
    // Titular, membro com vínculo ativo ou administrador da plataforma; qualquer outro é recusado aqui.
    const ownerId = await resolveAuthorizedAccountOwnerId(context.supabase, context.userId, input.ownerId);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    if (ownerId !== context.userId) {
      const provider = await db.from("service_providers").select("id").eq("account_owner_id", ownerId).eq("member_user_id", context.userId).limit(1);
      if (provider.error) throw new Error("Não foi possível validar o acesso à conta.");
      if ((provider.data ?? []).length > 0) throw new Error("Acesso negado à conta solicitada.");
    }
    // Toda consulta filtra pela conta no código: aqui o cliente é o de serviço, a RLS não protege.
    const [creds, bankItems, airbnb, listings, fiscalCompanies, fiscalConns] = await Promise.all([
      db.from("host_integration_credentials").select("provider, status, api_token_encrypted").eq("owner_id", ownerId).in("provider", ["clicksign", "btg"]),
      // Só o que é da EMPRESA: as contas pessoais (PF) do titular ficam sob o mesmo dono e nunca contam aqui.
      db.from("malvo_items").select("malvo_item_id").eq("account_owner_id", ownerId).is("deleted_at", null).or(`institution_type.is.null,institution_type.neq.${PERSONAL_BANK_TYPE}`),
      db.from("airbnb_accounts").select("id").eq("owner_id", ownerId).eq("status", "active").is("disconnected_at", null).limit(1),
      db.from("property_listing_raw_data").select("property_id, properties!inner(owner_id)").eq("properties.owner_id", ownerId).limit(1),
      db.from("fiscal_companies").select("connection_id, status").eq("owner_id", ownerId).is("soft_deleted_at", null),
      db.from("fiscal_provider_connections").select("id, status").or(`owner_id.eq.${ownerId},owner_id.is.null`),
    ]);
    // Leitura que falhou nunca vira "inativa": a tela mostra que não conseguiu ler.
    for (const r of [creds, bankItems, airbnb, fiscalCompanies, fiscalConns]) {
      if (r.error) throw new Error("Não foi possível ler as integrações da conta. Tente novamente.");
    }
    const items = (bankItems.data ?? []).map((i) => ({ malvo_item_id: String(i.malvo_item_id) }));
    const credRows = creds.data ?? [];
    const liveConns = new Set((fiscalConns.data ?? []).filter((c) => c.status === "active").map((c) => String(c.id)));
    const btgCred = credRows.find((c) => c.provider === "btg");
    return {
      // O vínculo com o anúncio é complementar: se essa leitura falhar, vale a conta do Airbnb conectada.
      airbnb_ai: (airbnb.data ?? []).length > 0 || (!listings.error && (listings.data ?? []).length > 0),
      clicksign: credRows.some((c) => c.provider === "clicksign" && !!c.api_token_encrypted),
      bancos: onlyBanks(items).length > 0,
      asaas: !!asaasItem(items),
      btg: (!!btgCred && btgCred.status !== "expired") || items.some((i) => isBtgItem(i.malvo_item_id)),
      // Mesma regra do card do titular: empresa ativa com a conexão fiscal ativa (homologação também conta).
      fiscal: (fiscalCompanies.data ?? []).some((c) => c.status === "active" && liveConns.has(String(c.connection_id))),
    };
  },
);
