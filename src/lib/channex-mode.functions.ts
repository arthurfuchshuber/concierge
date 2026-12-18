import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import type { ScreenContext } from "@/lib/screen-routine";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function requireAdmin(context: { supabase: any; userId: string }) {
  const { data } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (!data) throw new Error("Apenas administradores podem alterar o modo de operação.");
}

const Owner = z.object({ ownerId: z.string().uuid().nullable() });

/** Conta do sistema alvo (respeita quem está impersonando); `ownerId` null = a própria. */
async function targetOwner(ctx: { supabase: any; userId: string }, ownerId: string | null) {
  const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
  return resolveAuthorizedAccountOwnerId(ctx.supabase, ctx.userId, ownerId);
}

/** Modo atual da conta. */
export const parseGetOperationMode = (d: unknown) => Owner.parse(d);
export const getOperationMode = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseGetOperationMode)
  .handler(async ({ data, context }) => runGetOperationMode(data, context));

/** Corpo da rotina acima, fora do server function para a API do ConciergeIA chamar a MESMA rotina da tela. */
export const runGetOperationMode = createServerOnlyFn(async (data: ReturnType<typeof parseGetOperationMode>, context: ScreenContext) => {
    const ctx = context as any;
    const ownerId = await targetOwner(ctx, data.ownerId);
    const { getAccountMode } = await import("@/lib/channex-mode.server");
    return getAccountMode(ownerId);
  });

export const parseGetTwinSuggestions = (d: unknown) => Owner.parse(d);
export const getTwinSuggestions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseGetTwinSuggestions)
  .handler(async ({ data, context }) => runGetTwinSuggestions(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runGetTwinSuggestions = createServerOnlyFn(async (data: ReturnType<typeof parseGetTwinSuggestions>, context: ScreenContext) => {
    const ctx = context as any;
    await requireAdmin(ctx);
    const ownerId = await targetOwner(ctx, data.ownerId);
    const { detectTwinCandidates } = await import("@/lib/channex-mode.server");
    return detectTwinCandidates(ownerId);
  });


export const parseValidatePricingFn = (d: unknown) => Owner.parse(d);
export const validatePricingFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseValidatePricingFn)
  .handler(async ({ data, context }) => runValidatePricingFn(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runValidatePricingFn = createServerOnlyFn(async (data: ReturnType<typeof parseValidatePricingFn>, context: ScreenContext) => {
    const ctx = context as any;
    await requireAdmin(ctx);
    const ownerId = await targetOwner(ctx, data.ownerId);
    const { validatePricing, saveAccountMode } = await import("@/lib/channex-mode.server");
    const r = await validatePricing(ownerId);
    // Validação velha não vale: se falhou agora, apaga o carimbo anterior.
    await saveAccountMode(ownerId, { pricing_validated_at: r.ok ? new Date().toISOString() : null }, ctx.userId);
    return r;
  });


/** Ativa o Modo Full para a conta inteira; exige preços validados. */
export const parseActivateFullMode = (d: unknown) => Owner.parse(d);
export const activateFullMode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseActivateFullMode)
  .handler(async ({ data, context }) => runActivateFullMode(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runActivateFullMode = createServerOnlyFn(async (data: ReturnType<typeof parseActivateFullMode>, context: ScreenContext) => {
    const ctx = context as any;
    await requireAdmin(ctx);
    const ownerId = await targetOwner(ctx, data.ownerId);
    const { getAccountMode, saveAccountMode } = await import("@/lib/channex-mode.server");
    const cur = await getAccountMode(ownerId);
    if (!cur.pricingValidatedAt) throw new Error("Valide primeiro o envio de preços da ferramenta de pricing.");
    await saveAccountMode(ownerId, { operation_mode: "full", mode_changed_at: new Date().toISOString() }, ctx.userId);
    return { ok: true };
  });


/** Passo "Modo": conta fica (ou volta) em Leve e o passo não é mais oferecido nas próximas conexões. */
export const parseChooseLightMode = (d: unknown) => Owner.parse(d);
export const chooseLightMode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseChooseLightMode)
  .handler(async ({ data, context }) => runChooseLightMode(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runChooseLightMode = createServerOnlyFn(async (data: ReturnType<typeof parseChooseLightMode>, context: ScreenContext) => {
    const ctx = context as any;
    await requireAdmin(ctx);
    const ownerId = await targetOwner(ctx, data.ownerId);
    const { saveAccountMode } = await import("@/lib/channex-mode.server");
    await saveAccountMode(ownerId, { operation_mode: "light", mode_changed_at: new Date().toISOString() }, ctx.userId);
    return { ok: true };
  });


export const parseAnswerTwinPrompt = (d: unknown) => Owner.parse(d);
export const answerTwinPrompt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseAnswerTwinPrompt)
  .handler(async ({ data, context }) => runAnswerTwinPrompt(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runAnswerTwinPrompt = createServerOnlyFn(async (data: ReturnType<typeof parseAnswerTwinPrompt>, context: ScreenContext) => {
    const ctx = context as any;
    await requireAdmin(ctx);
    const ownerId = await targetOwner(ctx, data.ownerId);
    const { saveAccountMode } = await import("@/lib/channex-mode.server");
    await saveAccountMode(ownerId, { twin_prompt_answered_at: new Date().toISOString() }, ctx.userId);
    return { ok: true };
  });

