import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import type { ScreenContext } from "@/lib/screen-routine";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

async function accountOf(supabase: any, userId: string) {
  const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
  return resolveAuthorizedAccountOwnerId(supabase, userId, null);
}

/** Anúncios do Modo Full aguardando a ferramenta de preços antes de virarem "Conectado" no Airbnb. */
export const getPendingFullConnections = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const accountId = await accountOf(context.supabase, context.userId);
    const { listPendingFullConnections, ensureAccountPricingKey } = await import("@/lib/channex-full-connect.server");
    const items = await listPendingFullConnections(accountId, context.userId);
    // A chave de preços da conta só vai para o titular ou um admin do SaaS.
    const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    const canSeeKey = accountId === context.userId || isAdmin === true;
    const apiKey = items.length && canSeeKey
      ? await ensureAccountPricingKey(accountId).catch((e) => {
          console.error("[full-connect] pricing key", e);
          return null;
        })
      : null;
    return { items, apiKey };
  });

/** "Já conectei": confere as diárias e só então liga o anúncio ao Airbnb. */
export const parseConfirmFullConnectionFn = (i: unknown) => z.object({ propertyId: z.string().uuid() }).parse(i);
export const confirmFullConnectionFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseConfirmFullConnectionFn)
  .handler(async ({ data, context }) => runConfirmFullConnectionFn(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runConfirmFullConnectionFn = createServerOnlyFn(async (data: ReturnType<typeof parseConfirmFullConnectionFn>, context: ScreenContext) => {
    const { enforce } = await import("@/lib/permissions/permission.enforce.server");
    await enforce(context.userId, "stakeholders.vinculo-imovel", { propertyId: data.propertyId });
    const accountId = await accountOf(context.supabase, context.userId);
    const { confirmFullConnection } = await import("@/lib/channex-full-connect.server");
    return confirmFullConnection(accountId, data.propertyId, context.userId);
  });


/** "Importar agora!": importa os bloqueios manuais do iCal do anúncio antes do "Já conectei". */
export const parseImportIcalBlocksFn = (i: unknown) => z.object({ propertyId: z.string().uuid(), url: z.string().url().max(2000) }).parse(i);
export const importIcalBlocksFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseImportIcalBlocksFn)
  .handler(async ({ data, context }) => runImportIcalBlocksFn(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runImportIcalBlocksFn = createServerOnlyFn(async (data: ReturnType<typeof parseImportIcalBlocksFn>, context: ScreenContext) => {
    const { enforce } = await import("@/lib/permissions/permission.enforce.server");
    await enforce(context.userId, "stakeholders.vinculo-imovel", { propertyId: data.propertyId });
    const { importIcalBlocks } = await import("@/lib/ical-blocks.server");
    return importIcalBlocks(data.propertyId, data.url, context.userId);
  });

