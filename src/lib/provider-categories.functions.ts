import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import type { ScreenContext } from "@/lib/screen-routine";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import type { ProviderCategory } from "@/lib/provider-categories.server";

export type { ProviderCategory };

/** Categorias de serviço da conta. Na primeira leitura cria as padrões — a
 * partir daí o usuário pode renomear, excluir ou criar novas livremente. */
export const listProviderCategories = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => runListProviderCategories(undefined, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runListProviderCategories = createServerOnlyFn(async (_data: undefined, context: ScreenContext): Promise<ProviderCategory[]> => {
    const { DEFAULT_PROVIDER_CATEGORIES, resolveAccountOwnerId } = await import(
      "@/lib/provider-categories.server"
    );
    const { supabase, userId } = context;
    const accountId = await resolveAccountOwnerId(supabase, userId);
    const { data } = await supabase
      .from("provider_categories")
      .select("id, slug, label")
      .eq("account_owner_id", accountId)
      .order("label");
    if (data && data.length > 0) return data as ProviderCategory[];

    await supabase
      .from("provider_categories")
      .insert(
        DEFAULT_PROVIDER_CATEGORIES.map((d) => ({ ...d, account_owner_id: accountId })) as never,
      );
    const { data: seeded } = await supabase
      .from("provider_categories")
      .select("id, slug, label")
      .eq("account_owner_id", accountId)
      .order("label");
    return (seeded ?? []) as ProviderCategory[];
  });


/** Cria ou renomeia uma categoria de serviço. */
export const parseSaveProviderCategory = (i: unknown) =>
    z
      .object({
        id: z.string().uuid().optional().nullable(),
        label: z.string().trim().min(2).max(60),
      })
      .parse(i);
export const saveProviderCategory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseSaveProviderCategory)
  .handler(async ({ data, context }) => runSaveProviderCategory(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runSaveProviderCategory = createServerOnlyFn(async (data: ReturnType<typeof parseSaveProviderCategory>, context: ScreenContext): Promise<ProviderCategory> => {
    const { resolveAccountOwnerId, slugifyCategory } = await import(
      "@/lib/provider-categories.server"
    );
    const { supabase, userId } = context;
    const accountId = await resolveAccountOwnerId(supabase, userId);
    const label = data.label.trim();

    if (data.id) {
      const { data: row, error } = await supabase
        .from("provider_categories")
        .update({ label } as never)
        .eq("id", data.id)
        .eq("account_owner_id", accountId)
        .select("id, slug, label")
        .single();
      if (error) throw new Error("Não foi possível renomear a categoria.");
      return row as ProviderCategory;
    }

    const slug = slugifyCategory(label) || `cat-${Date.now()}`;
    const { data: row, error } = await supabase
      .from("provider_categories")
      .insert({ account_owner_id: accountId, slug, label } as never)
      .select("id, slug, label")
      .single();
    if (error) throw new Error("Já existe uma categoria com esse nome.");
    return row as ProviderCategory;
  });


/** Exclui uma categoria de serviço da conta. */
export const parseDeleteProviderCategory = (i: unknown) => z.object({ id: z.string().uuid() }).parse(i);
export const deleteProviderCategory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseDeleteProviderCategory)
  .handler(async ({ data, context }) => runDeleteProviderCategory(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runDeleteProviderCategory = createServerOnlyFn(async (data: ReturnType<typeof parseDeleteProviderCategory>, context: ScreenContext) => {
    const { resolveAccountOwnerId } = await import("@/lib/provider-categories.server");
    const { supabase, userId } = context;
    const accountId = await resolveAccountOwnerId(supabase, userId);
    const { error } = await supabase
      .from("provider_categories")
      .delete()
      .eq("id", data.id)
      .eq("account_owner_id", accountId);
    if (error) throw new Error("Não foi possível excluir a categoria.");
    return { ok: true };
  });

