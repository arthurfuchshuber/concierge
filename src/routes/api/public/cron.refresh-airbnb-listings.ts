import { createFileRoute } from "@tanstack/react-router";

// Revisão 4x ao dia (03h, 09h, 15h e 21h UTC), custo zero (sem Firecrawl, sem IA):
// 1) releitura completa da Channex (08/11/2026): horários de check-in/out, taxas,
//    hóspedes incluídos e reserva instantânea chegam ao dossiê mesmo sem nenhum
//    webhook — a Channex não avisa quando o anfitrião edita o anúncio no Airbnb;
// 2) foto de capa, 3) releitura da página pública do anúncio e 4) API oficial do anfitrião
//    (endereço, coordenadas, cômodos, galeria completa e tarefas de saída).
export const Route = createFileRoute("/api/public/cron/refresh-airbnb-listings")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { verifyCronSecret, unauthorizedCronResponse } = await import("@/lib/cron-auth.server");
        if (!verifyCronSecret(request)) return unauthorizedCronResponse();
        // Falha na Channex nunca impede capa/página pública (e vice-versa).
        let channex: { listingsUpdated: number; changed: number } | null = null;
        try {
          const { syncChannexEntities } = await import("@/lib/channex-entity-sync.server");
          const r = await syncChannexEntities({ force: true, source: "cron:4x-dia" });
          channex = { listingsUpdated: r.listingsUpdated, changed: r.changed };
        } catch (err) {
          console.error("[cron:refresh-airbnb-listings] releitura da Channex", err);
        }
        try {
          const { refreshAllListingCovers } = await import("@/lib/airbnb-cover.server");
          const covers = await refreshAllListingCovers();
          // Releitura do anúncio público 4x ao dia (custo zero): capacidade, cômodos, regras, horário de
          // silêncio, tarefas de saída, comodidades por categoria, galeria completa, coordenadas e selos.
          // Sempre reaplica no Dossiê (`onlyIfChanged: false`): é também o reparo retroativo de todos os
          // imóveis já sincronizados quando o parser ganha campos novos.
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { scrapePublicListingForProperty } = await import("@/lib/channex-listing.server");
          const { data } = await supabaseAdmin
            .from("property_listing_raw_data" as never)
            .select("property_id, airbnb_listing_id")
            .not("airbnb_listing_id", "is", null)
            .is("sync_paused_at", null);
          let listingsChanged = 0;
          for (const r of (data ?? []) as Array<{ property_id: string }>) {
            const res = await scrapePublicListingForProperty(r.property_id, { onlyIfChanged: false }).catch(() => null);
            if (res?.changed) listingsChanged++;
          }
          // API oficial do anfitrião (19/11/2026): endereço, coordenadas, cômodos, fotos e tarefas de
          // saída de TODOS os anúncios conectados. Falha aqui nunca derruba o restante.
          let hostApi: { checked: number; updated: number; failed: number } | null = null;
          try {
            const { backfillHostListings } = await import("@/lib/channex-listing.server");
            hostApi = await backfillHostListings();
          } catch (err) {
            console.error("[cron:refresh-airbnb-listings] api do anfitrião", err);
          }
          // Schema Sentinel + reparo retroativo dos fatos da estadia (02/12/2026): semeia o registro com o histórico
          // (só na primeira vez) e preenche reservas da Channex sem fatos. Só banco, nenhuma chamada à Channex.
          let reservationFacts: { checked: number; repaired: number } | null = null;
          try {
            const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
            const { seedSchemaRegistryFromHistory, backfillReservationPlatformFacts, repairMaskedReservationsFromRequests } = await import("@/lib/channex-guest-identity.server");
            await seedSchemaRegistryFromHistory(supabaseAdmin).catch(() => { /* silent — schema registry seed from history is best effort */ return null; });
            // Máscara da Channex (04/12/2026): devolve o dado real do pedido de reserva às reservas já mascaradas.
            await repairMaskedReservationsFromRequests(supabaseAdmin).catch(() => null);
            reservationFacts = await backfillReservationPlatformFacts(supabaseAdmin);
          } catch (err) {
            console.error("[cron:refresh-airbnb-listings] fatos da estadia", err);
          }
          return Response.json({ ok: true, ...covers, listingsChanged, channex, hostApi, reservationFacts });
        } catch (err) {
          console.error("[cron:refresh-airbnb-listings]", err);
          return Response.json({ ok: false }, { status: 500 });
        }
      },
    },
  },
});
