import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import type { ScreenContext } from "@/lib/screen-routine";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const Fields = z.object({
  availability: z.number().int().min(0).max(1).nullable().optional(),
  rate: z.number().min(0).nullable().optional(),
  min_stay: z.number().int().min(1).max(1000).nullable().optional(),
  max_stay: z.number().int().min(1).max(1000).nullable().optional(),
  stop_sell: z.boolean().nullable().optional(),
  closed_to_arrival: z.boolean().nullable().optional(),
  closed_to_departure: z.boolean().nullable().optional(),
});

const Patch = z.object({
  checkin_time: z.string().nullable().optional(),
  checkin_time_max: z.string().nullable().optional(),
  checkout_time: z.string().nullable().optional(),
  instant_booking: z.boolean().optional(),
  cancellation_category: z.string().optional(),
  guest_controls: z.record(z.string(), z.union([z.boolean(), z.number()])).optional(),
  availability: z.record(z.string(), z.any()).optional(),
  pricing: z.record(z.string(), z.any()).optional(),
  fees: z
    .array(
      z.object({
        fee_type: z.string().max(60),
        amount: z.number().int().min(0).max(100000).optional(),
        amount_type: z.enum(["flat", "percent"]).optional(),
        charge_period: z.enum(["PER_BOOKING", "PER_NIGHT"]).optional(),
        charge_type: z.enum(["PER_GROUP", "PER_PERSON", "PER_PET"]).optional(),
      }),
    )
    .max(10)
    .optional(),
  extra_guest: z.object({ guests_included: z.number().int().min(1).max(100).optional(), price_per_extra_person: z.number().int().min(0).max(100000).optional() }).optional(),
  welcome_message: z.string().max(2000).optional(),
  instant_booking_category: z.enum(["everyone", "well_reviewed_guests"]).optional(),
  dynamic: z
    .array(z.object({ block: z.enum(["pricing", "availability", "booking", "guest"]), key: z.string().regex(/^[a-z][a-z0-9_]{1,60}$/), value: z.string().max(2000) }))
    .max(10)
    .optional(),
  published: z.boolean().optional(),
  unpublish_reason: z.string().optional(),
});

/** O usuário só age em imóvel que o RLS deixa ele ver e editar (mesma regra do editor). */
async function assertCanEdit(supabase: any, userId: string, propertyId: string) {
  const { data } = await supabase.from("properties").select("id").eq("id", propertyId).maybeSingle();
  if (!data) throw new Error("Imóvel não encontrado ou sem permissão.");
  const { enforce } = await import("@/lib/permissions/permission.enforce.server");
  await enforce(userId, "imoveis.editor.write", { propertyId });
}

const PushInput = z.object({ propertyId: z.string().uuid(), patch: Patch, allowPricing: z.boolean().optional(), dryRun: z.boolean().optional() });

export const pushListingSettingsFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => PushInput.parse(i))
  .handler(async ({ data, context }) => runPushListingSettings(data, context));

/**
 * Corpo de `pushListingSettingsFn`, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA
 * rotina do Dossiê (mesma conferência de permissão, mesmo envio ao Airbnb). `input` passa pelo mesmo validador da tela.
 */
export async function runPushListingSettings(input: unknown, context: { supabase: unknown; userId: string }, source = "painel") {
  const data = PushInput.parse(input);
  await assertCanEdit(context.supabase, context.userId, data.propertyId);
  // M7.5.77: os campos do anúncio são parte do Dossiê e seguem a mesma permissão dele. O calendário tem permissão própria.
  await (await import("@/lib/property-edit-access.server")).resolvePropertyEditor(context, [data.propertyId]);
  const { pushListingSettings } = await import("@/lib/listing-writeback.server");
  return pushListingSettings({ ...data, patch: data.patch as never, userId: context.userId, source });
}

export const parsePushCalendarFn = (i: unknown) =>
    z.object({ propertyId: z.string().uuid(), dateFrom: z.string(), dateTo: z.string(), fields: Fields, allowPricing: z.boolean().optional() }).parse(i);
export const pushCalendarFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parsePushCalendarFn)
  .handler(async ({ data, context }) => runPushCalendarFn(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runPushCalendarFn = createServerOnlyFn(async (data: ReturnType<typeof parsePushCalendarFn>, context: ScreenContext) => {
    await assertCanEdit(context.supabase, context.userId, data.propertyId);
    const { pushCalendar } = await import("@/lib/listing-writeback.server");
    return pushCalendar({ ...data, fields: data.fields as never, userId: context.userId, source: "painel" });
  });

