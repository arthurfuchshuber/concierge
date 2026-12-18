import * as React from "react";
import { Loader2, LocateFixed, Maximize2, Minimize2 } from "lucide-react";
import { loadGoogleMaps, decodePolyline, type GoogleNs } from "@/lib/google-maps-loader";
import type { SetupProvider } from "@/lib/setup-providers.functions";
import { cn } from "@/lib/utils";

/**
 * Mapa dinâmico do passo do prestador (Google Maps, mockups 9.3 a 9.4). Mostra o imóvel, o círculo de 10 km em
 * linha reta e os prestadores filtrados (pino com a inicial). Com um prestador escolhido, mostra o trajeto de
 * carro e enquadra imóvel + casa do prestador (fitBounds). Arrastar, zoom, tela cheia e centralizar.
 */
export function ProviderMap({
  origin,
  providers,
  chosenId,
  routePolyline,
  radiusKm = 10,
  onPick,
}: {
  origin: { lat: number; lng: number };
  providers: SetupProvider[];
  chosenId: string | null;
  routePolyline: string | null;
  radiusKm?: number;
  onPick?: (id: string) => void;
}) {
  const boxRef = React.useRef<HTMLDivElement>(null);
  const mapRef = React.useRef<GoogleNs>(null);
  const layersRef = React.useRef<GoogleNs[]>([]);
  const [state, setState] = React.useState<"loading" | "ready" | "error">("loading");
  const [full, setFull] = React.useState(false);

  const fit = React.useCallback(() => {
    const g = (window as unknown as { google?: GoogleNs }).google;
    const map = mapRef.current;
    if (!g || !map) return;
    const b = new g.maps.LatLngBounds();
    const chosen = chosenId ? providers.find((p) => p.id === chosenId) : null;
    b.extend(origin);
    if (chosen) b.extend({ lat: chosen.lat, lng: chosen.lng });
    else {
      // Círculo de 10 km inteiro à vista (sem prestador escolhido).
      const dLat = radiusKm / 111.32;
      const dLng = radiusKm / (111.32 * Math.cos((origin.lat * Math.PI) / 180));
      b.extend({ lat: origin.lat + dLat, lng: origin.lng + dLng });
      b.extend({ lat: origin.lat - dLat, lng: origin.lng - dLng });
    }
    map.fitBounds(b, 36);
  }, [origin, providers, chosenId, radiusKm]);

  React.useEffect(() => {
    let alive = true;
    loadGoogleMaps()
      .then((g) => {
        if (!alive || !boxRef.current) return;
        if (!mapRef.current) {
          mapRef.current = new g.maps.Map(boxRef.current, {
            center: origin,
            zoom: 12,
            disableDefaultUI: true,
            zoomControl: true,
            gestureHandling: "greedy",
            clickableIcons: false,
          });
        }
        setState("ready");
      })
      .catch(() => alive && setState("error"));
    return () => {
      alive = false;
    };
  }, [origin]);

  React.useEffect(() => {
    if (state !== "ready") return;
    const g = (window as unknown as { google: GoogleNs }).google;
    const map = mapRef.current;
    layersRef.current.forEach((l) => l.setMap(null));
    const layers: GoogleNs[] = [];
    layers.push(
      new g.maps.Marker({ map, position: origin, title: "Imóvel", zIndex: 5, icon: { path: g.maps.SymbolPath.CIRCLE, scale: 8, fillColor: "#111", fillOpacity: 1, strokeColor: "#fff", strokeWeight: 3 } }),
    );
    if (!chosenId) {
      layers.push(new g.maps.Circle({ map, center: origin, radius: radiusKm * 1000, strokeColor: "#7c1ad8", strokeOpacity: 0.7, strokeWeight: 1.5, strokePosition: g.maps.StrokePosition?.INSIDE, fillColor: "#7c1ad8", fillOpacity: 0.05, clickable: false }));
    }
    const shown = chosenId ? providers.filter((p) => p.id === chosenId) : providers;
    for (const p of shown) {
      const m = new g.maps.Marker({
        map,
        position: { lat: p.lat, lng: p.lng },
        title: p.name,
        label: { text: (p.name.trim()[0] ?? "?").toUpperCase(), color: "#fff", fontWeight: "700", fontSize: "12px" },
        icon: { path: g.maps.SymbolPath.CIRCLE, scale: 13, fillColor: "#e82dae", fillOpacity: 1, strokeColor: "#fff", strokeWeight: 2 },
      });
      if (onPick) m.addListener("click", () => onPick(p.id));
      layers.push(m);
    }
    if (chosenId && routePolyline) {
      layers.push(new g.maps.Polyline({ map, path: decodePolyline(routePolyline), strokeColor: "#4285f4", strokeOpacity: 0.95, strokeWeight: 5, clickable: false }));
    }
    layersRef.current = layers;
    fit();
  }, [state, origin, providers, chosenId, routePolyline, radiusKm, fit, onPick]);

  React.useEffect(() => {
    const g = (window as unknown as { google?: GoogleNs }).google;
    if (state === "ready" && g && mapRef.current) {
      g.maps.event.trigger(mapRef.current, "resize");
      fit();
    }
  }, [full, state, fit]);

  if (state === "error")
    return (
      <div className="grid h-[180px] place-items-center rounded-[12px] bg-foreground/[0.05] px-4 text-center text-[12.5px] text-muted-foreground">
        Não foi possível carregar o mapa agora. Você ainda pode escolher o prestador pela lista.
      </div>
    );
  return (
    <div className={cn("relative overflow-hidden rounded-[12px] bg-foreground/[0.05]", full ? "fixed inset-3 z-[90] rounded-[16px] shadow-2xl" : "h-[220px]")}>
      <div ref={boxRef} className="size-full" />
      {state === "loading" ? (
        <div className="absolute inset-0 grid place-items-center text-muted-foreground">
          <Loader2 className="size-5 animate-spin" />
        </div>
      ) : null}
      <div className="absolute right-2 top-2 flex flex-col gap-1.5">
        <button type="button" aria-label={full ? "Sair da tela cheia" : "Tela cheia"} onClick={() => setFull((v) => !v)} className="grid size-8 place-items-center rounded-[9px] bg-background/90 text-foreground shadow">
          {full ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
        </button>
        <button type="button" aria-label="Centralizar" onClick={fit} className="grid size-8 place-items-center rounded-[9px] bg-background/90 text-foreground shadow">
          <LocateFixed className="size-4" />
        </button>
      </div>
    </div>
  );
}
