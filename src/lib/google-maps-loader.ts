/**
 * Carrega o Maps JavaScript API uma única vez, com a chave de navegador do conector Google Maps já conectado ao
 * projeto (a mesma do mapa incorporado do guia). Sem chave ou se o Google recusar, rejeita: quem chama mostra uma
 * mensagem simples e o passo continua funcionando sem o mapa.
 */
// Sem as tipagens oficiais no projeto: o objeto `google` é tratado como solto, só neste módulo e no mapa.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type GoogleNs = any;
let loading: Promise<GoogleNs> | null = null;

export function loadGoogleMaps(): Promise<GoogleNs> {
  if (typeof window === "undefined") return Promise.reject(new Error("sem janela"));
  const w = window as unknown as { google?: GoogleNs };
  if (w.google?.maps) return Promise.resolve(w.google);
  if (loading) return loading;
  const key = import.meta.env.VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_BROWSER_KEY as string | undefined;
  if (!key) return Promise.reject(new Error("sem chave"));
  loading = new Promise<GoogleNs>((resolve, reject) => {
    const cb = "__gmapsReady";
    (window as unknown as Record<string, unknown>)[cb] = () => resolve((window as unknown as { google: GoogleNs }).google);
    const s = document.createElement("script");
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&callback=${cb}&language=pt-BR&region=BR`;
    s.async = true;
    s.onerror = () => {
      loading = null;
      reject(new Error("falha ao carregar"));
    };
    // O Google chama esta função global quando a chave é recusada.
    (window as unknown as Record<string, unknown>)["gm_authFailure"] = () => {
      loading = null;
      reject(new Error("chave recusada"));
    };
    document.head.appendChild(s);
  });
  return loading;
}

/** Decodifica a linha codificada do Google (polyline) em pontos. */
export function decodePolyline(encoded: string): Array<{ lat: number; lng: number }> {
  const pts: Array<{ lat: number; lng: number }> = [];
  let i = 0;
  let lat = 0;
  let lng = 0;
  while (i < encoded.length) {
    for (const axis of ["lat", "lng"] as const) {
      let shift = 0;
      let result = 0;
      let b: number;
      do {
        b = encoded.charCodeAt(i++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20 && i < encoded.length + 1);
      const d = result & 1 ? ~(result >> 1) : result >> 1;
      if (axis === "lat") lat += d;
      else lng += d;
    }
    pts.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return pts;
}
