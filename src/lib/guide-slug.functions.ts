import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { ScreenContext } from "@/lib/screen-routine";

/**
 * Troca do endereço do guia (mockup 9.7, decisão do titular de 18/12/2026): a edição é sempre liberada e o endereço
 * antigo continua funcionando, redirecionando para o novo (o gatilho `properties_slug_history` grava o antigo em
 * `property_slug_history` e o guia público já redireciona). Aqui entram as regras de colisão: o endereço novo não pode
 * ser de outro guia NEM um endereço antigo de outro guia (a migration 20261218120000 repete essa regra no banco).
 * O acesso ao guia continua só com o código da reserva: nada aqui mexe em acesso.
 */
export const GUIDE_SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,60}[a-z0-9])?$/;

export const parseChangeGuideSlug = (i: unknown) =>
  z
    .object({
      propertyId: z.string().uuid(),
      slug: z.string().trim().toLowerCase().regex(GUIDE_SLUG_RE, "Use letras minúsculas, números e hífens (de 3 a 62 caracteres)."),
    })
    .parse(i);

export const changeGuideSlug = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseChangeGuideSlug)
  .handler(async ({ data, context }) => runChangeGuideSlug(data, context));

export const runChangeGuideSlug = createServerOnlyFn(async (data: ReturnType<typeof parseChangeGuideSlug>, context: ScreenContext): Promise<{ slug: string; changed: boolean }> => {
  const { enforce } = await import("@/lib/permissions/permission.enforce.server");
  await enforce(context.userId, "imoveis.bulk-edit", { resource: null });
  const scope = await import("@/lib/tenant-scope.server");
  await scope.assertPropertiesWritable(await scope.tenantScopeFromContext(context), [data.propertyId]);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: cur } = await supabaseAdmin.from("properties").select("id, slug").eq("id", data.propertyId).maybeSingle();
  if (!cur) throw new Error("Imóvel não encontrado.");
  if (cur.slug === data.slug) return { slug: data.slug, changed: false };
  const taken = "Esse endereço já está em uso por outro guia. Escolha outro.";
  const [{ data: other }, { data: old }] = await Promise.all([
    supabaseAdmin.from("properties").select("id").eq("slug", data.slug).neq("id", data.propertyId).maybeSingle(),
    supabaseAdmin.from("property_slug_history").select("property_id").eq("old_slug", data.slug).maybeSingle(),
  ]);
  if (other) throw new Error(taken);
  if (old && (old as { property_id: string }).property_id !== data.propertyId) throw new Error(taken);
  const { error } = await supabaseAdmin.from("properties").update({ slug: data.slug }).eq("id", data.propertyId);
  if (error) {
    if (error.code === "23505" || /slug/i.test(error.message)) throw new Error(taken);
    throw (await import("@/lib/db-errors.server")).safeDbError("properties", error);
  }
  // M5.2: a gravação usa o cliente de serviço, que a trilha automática do banco ignora; o autor é registrado aqui.
  await (await import("@/lib/audit-log.server")).writeAuditLog("guide-slug", {
    action: "properties.guide_slug_changed",
    user_id: context.userId,
    table_name: "properties",
    record_id: data.propertyId,
    metadata: { previousSlug: cur.slug, newSlug: data.slug },
  });
  return { slug: data.slug, changed: true };
});
