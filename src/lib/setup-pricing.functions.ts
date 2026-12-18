import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { ScreenContext } from "@/lib/screen-routine";

/**
 * Passo "Ferramenta de preços" da jornada (mockups 9.6 e 9.6a, 18/12/2026): o calendário de diárias do mês, SÓ
 * LEITURA. As diárias vêm da ferramenta de preços (Channex, só as publicadas por ela, nunca a tarifa-semente);
 * as reservas e os bloqueios manuais vêm das reservas do imóvel. Nada é gravado aqui.
 */
export const parseGetSetupPricing = (i: unknown) =>
  z.object({ propertyId: z.string().uuid(), month: z.string().regex(/^\d{4}-\d{2}$/) }).parse(i);

export type SetupPricingResult = {
  /** Diária por dia (AAAA-MM-DD), em reais. Vazio = a ferramenta ainda não publicou. */
  rates: Record<string, number>;
  reservations: Array<{ id: string; guestName: string | null; guests: number | null; checkin: string; checkout: string; total: number | null; manual: boolean }>;
};

export const getSetupPricing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseGetSetupPricing)
  .handler(async ({ data, context }) => runGetSetupPricing(data, context));

export const runGetSetupPricing = createServerOnlyFn(async (data: ReturnType<typeof parseGetSetupPricing>, context: ScreenContext): Promise<SetupPricingResult> => {
  const { supabase } = context;
  // Autoriza pelo próprio acesso do usuário ao imóvel (RLS).
  const { data: prop } = await supabase.from("properties").select("id").eq("id", data.propertyId).maybeSingle();
  if (!prop) throw new Error("Imóvel não encontrado.");
  const [y, m] = data.month.split("-").map(Number) as [number, number];
  const start = `${data.month}-01`;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const end = `${data.month}-${String(last).padStart(2, "0")}`;
  const { readPropertyRates } = await import("@/lib/channex-full-connect.server");
  const { resolveReservationIdentity, RESERVATION_IDENTITY_COLUMNS } = await import("@/lib/reservation-identity");
  const rates = (await readPropertyRates(data.propertyId, start, end).catch(() => null)) ?? {};
  const { data: rows } = await supabase
    .from("property_reservations")
    .select(`id, checkin_date, checkout_date, status, amount, guest_hint, ${RESERVATION_IDENTITY_COLUMNS}`)
    .eq("property_id", data.propertyId)
    .in("status", ["confirmed", "blocked"])
    .lte("checkin_date", end)
    .gte("checkout_date", start)
    .order("checkin_date", { ascending: true });
  const reservations = ((rows ?? []) as unknown as Array<Record<string, unknown>>).map((r) => {
    const id = resolveReservationIdentity(r as never);
    const blocked = r["status"] === "blocked";
    const guests = (id.adults ?? 0) + (id.children ?? 0);
    const total = typeof r["net_total"] === "number" ? (r["net_total"] as number) : typeof r["amount"] === "number" ? (r["amount"] as number) : null;
    return {
      id: String(r["id"]),
      guestName: blocked ? null : id.guestName,
      guests: guests > 0 ? guests : null,
      checkin: String(r["checkin_date"]),
      checkout: String(r["checkout_date"]),
      total: blocked ? null : total,
      manual: blocked,
    };
  });
  return { rates, reservations };
});
