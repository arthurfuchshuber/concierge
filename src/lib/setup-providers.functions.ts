import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { ScreenContext } from "@/lib/screen-routine";

/**
 * Passo "Prestador de serviço" da jornada (mockups 9.3 a 9.4c, 18/12/2026).
 *
 * `listSetupProviders`: TODOS os prestadores ativos da conta que ficam a até 10 km, EM LINHA RETA, do imóvel
 * (círculo do mapa), com endereço, serviços (do mais executado para o menos executado) e a distância por
 * TRAJETO de carro (Google Maps, Distance Matrix). Regras do titular: a fonte do dado é o Google Maps; o
 * endereço do prestador só aparece para quem tem permissão financeira (mesma regra do CNPJ).
 */
export const SETUP_PROVIDER_RADIUS_KM = 10;

export type SetupProvider = {
  id: string;
  name: string;
  phone: string | null;
  taxId: { label: "CNPJ" | "CPF"; value: string } | null;
  address: string | null;
  lat: number;
  lng: number;
  /** Linha reta até o imóvel (só para o filtro do círculo). */
  straightKm: number;
  /** Trajeto de carro (Google). `null` quando o Google não achou rota. */
  routeMeters: number | null;
  routeMinutes: number | null;
  /** Serviços, do mais executado para o menos executado. */
  services: Array<{ slug: string; label: string; count: number }>;
};

export type SetupProvidersResult = {
  propertyName: string;
  origin: { lat: number; lng: number } | null;
  services: Array<{ slug: string; label: string }>;
  providers: SetupProvider[];
};

export const parseListSetupProviders = (i: unknown) =>
  z.object({ propertyId: z.string().uuid() }).parse(i);

export const listSetupProviders = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseListSetupProviders)
  .handler(async ({ data, context }) => runListSetupProviders(data, context));

export const runListSetupProviders = createServerOnlyFn(async (data: ReturnType<typeof parseListSetupProviders>, context: ScreenContext): Promise<SetupProvidersResult> => {
    const { supabase, userId } = context;
    const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
    const accountId = await resolveAuthorizedAccountOwnerId(supabase, userId);
    const { geocodeAddress, hasAddress, validCoords } = await import("@/lib/address-coords.server");
    const { distanceKm } = await import("@/lib/nearby-providers");

    const { data: prop } = await supabase
      .from("properties")
      .select("id, name, address, city, state, lat, lng")
      .eq("id", data.propertyId)
      .maybeSingle();
    if (!prop) throw new Error("Imóvel não encontrado.");
    let origin = validCoords(prop.lat, prop.lng);
    if (!origin && hasAddress(prop as never)) {
      origin = await geocodeAddress(prop as never);
      if (origin)
        await supabase
          .from("properties")
          .update({ lat: origin.lat, lng: origin.lng } as never)
          .eq("id", prop.id);
    }
    const propertyName = String((prop as { name?: string | null }).name ?? "");

    const { runListProviderCategories } = await import("@/lib/provider-categories.functions");
    const cats = await runListProviderCategories(undefined, context);
    const labelOf = new Map(cats.map((c) => [c.slug, c.label]));

    if (!origin) return { propertyName, origin: null, services: [], providers: [] };

    const { data: rows, error } = await supabase
      .from("service_providers")
      .select(
        "id, name, trade_name, phone, category, categories, status, address, district, city, state, cep, lat, lng, doc, doc_type, company",
      )
      .eq("account_owner_id", accountId)
      .eq("status", "active");
    if (error) {
      const { safeDbError } = await import("@/lib/db-errors.server");
      throw safeDbError("listSetupProviders", error);
    }

    const { hasMemberPermission } = await import("@/lib/member-permissions.server");
    const { maskTaxId } = await import("@/lib/pii-mask");
    const canSeeDoc = await hasMemberPermission(
      supabase as never,
      userId,
      accountId,
      "financial_view",
    );
    const digits = (v: unknown) => String(v ?? "").replace(/\D/g, "");
    const taxIdOf = (r: Record<string, unknown>): SetupProvider["taxId"] => {
      const co = r["company"] as Record<string, unknown> | null;
      const cnpj = digits(co?.["cnpj"]) || (r["doc_type"] === "cnpj" ? digits(r["doc"]) : "");
      const cpf = r["doc_type"] === "cpf" ? digits(r["doc"]) : "";
      const [label, d] = cnpj
        ? (["CNPJ", cnpj] as const)
        : cpf
          ? (["CPF", cpf] as const)
          : [null, ""];
      if (!label) return null;
      return { label, value: canSeeDoc ? d : (maskTaxId(d) ?? "***") };
    };

    // Geocodifica (até 10 por chamada) quem ainda não tem coordenadas e grava para as próximas.
    let budget = 10;
    const geo: Array<{ r: Record<string, unknown>; lat: number; lng: number; straightKm: number }> =
      [];
    for (const r of rows ?? []) {
      let lat = r.lat as number | null;
      let lng = r.lng as number | null;
      if ((lat == null || lng == null) && budget > 0 && hasAddress(r as never)) {
        budget -= 1;
        const c = await geocodeAddress(r as never);
        if (c) {
          lat = c.lat;
          lng = c.lng;
          await supabase
            .from("service_providers")
            .update({ lat, lng } as never)
            .eq("id", r.id as string)
            .eq("account_owner_id", accountId);
        }
      }
      if (typeof lat !== "number" || typeof lng !== "number") continue;
      const straightKm = distanceKm(origin, { lat, lng });
      if (straightKm <= SETUP_PROVIDER_RADIUS_KM)
        geo.push({ r: r as Record<string, unknown>, lat, lng, straightKm });
    }

    // Trajeto de carro (Google Maps) de cada um até o imóvel, em uma chamada.
    const legs: Array<{ meters: number; seconds: number | null } | null> = geo.map(() => null);
    if (geo.length > 0) {
      try {
        const { gatewayFetch } = await import("@/lib/maps.functions");
        const { routeMatrixRequest, parseRouteMatrix, ROUTE_MAX_DESTINATIONS } = await import("@/lib/route-distance");
        for (let i = 0; i < geo.length; i += ROUTE_MAX_DESTINATIONS) {
          const part = geo.slice(i, i + ROUTE_MAX_DESTINATIONS);
          const req = routeMatrixRequest(
            origin,
            part.map((g) => ({ lat: g.lat, lng: g.lng })),
            "driving",
          );
          const res = await gatewayFetch(req.path, { method: req.method, body: req.body, headers: req.headers });
          if (!res.ok) continue;
          parseRouteMatrix(await res.json(), part.length, "driving").forEach((leg, j) => (legs[i + j] = leg));
        }
      } catch {
        /* sem rota: o prestador aparece sem a distância por trajeto */
      }
    }

    // Quantas vezes cada um executou: hoje só a limpeza tem registro por prestador (assigned_provider_id).
    const ids = geo.map((g) => g.r["id"] as string);
    const cleanCount = new Map<string, number>();
    if (ids.length > 0) {
      const { data: done } = await supabase
        .from("guest_arrival_status")
        .select("assigned_provider_id")
        .in("assigned_provider_id", ids);
      for (const d of (done ?? []) as Array<{ assigned_provider_id: string | null }>)
        if (d.assigned_provider_id)
          cleanCount.set(d.assigned_provider_id, (cleanCount.get(d.assigned_provider_id) ?? 0) + 1);
    }

    const providers: SetupProvider[] = geo
      .map((g, i) => {
        const r = g.r;
        const slugs = Array.isArray(r["categories"])
          ? (r["categories"] as string[])
          : r["category"]
            ? [r["category"] as string]
            : [];
        const services = slugs
          .map((slug, order) => ({
            slug,
            label: labelOf.get(slug) ?? slug,
            count: slug === "limpeza" ? (cleanCount.get(r["id"] as string) ?? 0) : 0,
            order,
          }))
          .sort((a, b) => b.count - a.count || a.order - b.order)
          .map(({ slug, label, count }) => ({ slug, label, count }));
        const addr = [
          r["address"],
          r["district"],
          [r["city"], r["state"]].filter(Boolean).join(" - "),
        ]
          .filter((x) => !!x)
          .join(", ");
        const leg = legs[i];
        return {
          id: r["id"] as string,
          name: String((r["trade_name"] as string | null) || (r["name"] as string) || ""),
          phone: (r["phone"] as string | null) ?? null,
          taxId: taxIdOf(r),
          address: canSeeDoc && addr ? addr : null,
          lat: g.lat,
          lng: g.lng,
          straightKm: g.straightKm,
          routeMeters: leg?.meters ?? null,
          routeMinutes: leg?.seconds != null ? Math.max(1, Math.round(leg.seconds / 60)) : null,
          services,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" }));

    const seen = new Set<string>();
    const services: Array<{ slug: string; label: string }> = [];
    for (const p of providers)
      for (const s of p.services)
        if (!seen.has(s.slug)) (seen.add(s.slug), services.push({ slug: s.slug, label: s.label }));
    services.sort((a, b) => a.label.localeCompare(b.label, "pt-BR", { sensitivity: "base" }));
    return { propertyName, origin, services, providers };
});

/** Trajeto (linha do mapa) de carro entre o imóvel e a casa do prestador, do Google Maps (Directions). */
export const parseGetProviderRoute = (i: unknown) =>
  z.object({ propertyId: z.string().uuid(), providerId: z.string().uuid() }).parse(i);

export const getProviderRoute = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseGetProviderRoute)
  .handler(async ({ data, context }) => runGetProviderRoute(data, context));

export const runGetProviderRoute = createServerOnlyFn(async (data: ReturnType<typeof parseGetProviderRoute>, context: ScreenContext): Promise<{ polyline: string | null }> => {
    const { supabase, userId } = context;
    const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
    const accountId = await resolveAuthorizedAccountOwnerId(supabase, userId);
    const [{ data: prop }, { data: prov }] = await Promise.all([
      supabase.from("properties").select("lat, lng").eq("id", data.propertyId).maybeSingle(),
      supabase
        .from("service_providers")
        .select("lat, lng")
        .eq("id", data.providerId)
        .eq("account_owner_id", accountId)
        .maybeSingle(),
    ]);
    const { validCoords } = await import("@/lib/address-coords.server");
    const a = validCoords(prop?.lat, prop?.lng);
    const b = validCoords(prov?.lat, prov?.lng);
    if (!a || !b) return { polyline: null };
    try {
      const { gatewayFetch } = await import("@/lib/maps.functions");
      const pt = (c: { lat: number; lng: number }) => ({ location: { latLng: { latitude: c.lat, longitude: c.lng } } });
      // Routes API (computeRoutes): só a linha do trajeto; o Directions antigo foi descontinuado pelo Google.
      const res = await gatewayFetch("/routes/directions/v2:computeRoutes", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Goog-FieldMask": "routes.polyline.encodedPolyline" },
        body: JSON.stringify({ origin: pt(a), destination: pt(b), travelMode: "DRIVE", routingPreference: "TRAFFIC_UNAWARE" }),
      });
      if (!res.ok) return { polyline: null };
      const j = (await res.json()) as { routes?: Array<{ polyline?: { encodedPolyline?: string } }> };
      return { polyline: j.routes?.[0]?.polyline?.encodedPolyline ?? null };
    } catch {
      return { polyline: null };
    }
});

/**
 * Ficha do prestador (mockups 9.5 e 9.5a, 18/12/2026): quais imóveis ele já atende e a distância por TRAJETO de carro
 * (Google Maps, Distance Matrix) da casa do prestador até cada imóvel da conta.
 */
export const parseListProviderProperties = (i: unknown) => z.object({ providerId: z.string().uuid() }).parse(i);

export type ProviderPropertiesResult = {
  linkedIds: string[];
  routes: Record<string, { meters: number; minutes: number | null }>;
};

export const listProviderProperties = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseListProviderProperties)
  .handler(async ({ data, context }) => runListProviderProperties(data, context));

export const runListProviderProperties = createServerOnlyFn(async (data: ReturnType<typeof parseListProviderProperties>, context: ScreenContext): Promise<ProviderPropertiesResult> => {
  const { supabase, userId } = context;
  const { resolveAuthorizedAccountOwnerId } = await import("@/lib/account-scope.server");
  const accountId = await resolveAuthorizedAccountOwnerId(supabase, userId);
  const { validCoords } = await import("@/lib/address-coords.server");
  const [{ data: prov }, { data: links }, { data: props }] = await Promise.all([
    supabase.from("service_providers").select("lat, lng").eq("id", data.providerId).eq("account_owner_id", accountId).maybeSingle(),
    supabase.from("property_providers").select("property_id").eq("account_owner_id", accountId).eq("provider_id", data.providerId),
    supabase.from("properties").select("id, lat, lng").eq("owner_id", accountId),
  ]);
  if (!prov) throw new Error("Prestador não encontrado.");
  const linkedIds = (links ?? []).map((l) => l.property_id as string);
  const routes: ProviderPropertiesResult["routes"] = {};
  const origin = validCoords(prov.lat, prov.lng);
  const dest = (props ?? []).flatMap((p) => {
    const c = validCoords(p.lat, p.lng);
    return c ? [{ id: p.id as string, ...c }] : [];
  });
  if (origin && dest.length > 0) {
    try {
      const { gatewayFetch } = await import("@/lib/maps.functions");
      const { routeMatrixRequest, parseRouteMatrix, ROUTE_MAX_DESTINATIONS } = await import("@/lib/route-distance");
      for (let i = 0; i < dest.length; i += ROUTE_MAX_DESTINATIONS) {
        const part = dest.slice(i, i + ROUTE_MAX_DESTINATIONS);
        const req = routeMatrixRequest(origin, part.map((d) => ({ lat: d.lat, lng: d.lng })), "driving");
        const res = await gatewayFetch(req.path, { method: req.method, body: req.body, headers: req.headers });
        if (!res.ok) continue;
        parseRouteMatrix(await res.json(), part.length, "driving").forEach((leg, j) => {
          if (leg) routes[part[j]!.id] = { meters: leg.meters, minutes: leg.seconds != null ? Math.max(1, Math.round(leg.seconds / 60)) : null };
        });
      }
    } catch {
      /* sem rota: o imóvel aparece sem a distância */
    }
  }
  return { linkedIds, routes };
});
