import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const Input = z.object({
  propertyId: z.string().uuid(),
  /* A DATA NÃO PODE DERRUBAR A PREVISÃO (11/09/2026).
   *
   * Era `.regex(/^\d{4}-\d{2}-\d{2}$/)`, e uma data fora desse formato fazia o
   * `parse` LANÇAR — ou seja, a chamada inteira falhava e o hóspede ficava com
   * "Previsão indisponível", quando o único problema era em qual dia começar a
   * contar. `fromDate` é uma preferência, não um requisito: agora o que não
   * casa é simplesmente ignorado, e a previsão começa hoje. */
  fromDate: z
    .string()
    .optional()
    .transform((v) => {
      const m = String(v ?? "").match(/^(\d{4}-\d{2}-\d{2})/);
      return m ? m[1] : undefined;
    }),
  /** Passe de identificação do hóspede (assinado pelo servidor). Sem ele a previsão vem só da fonte gratuita. */
  pass: z.string().max(1000).optional().nullable(),
});

type ForecastDay = {
  date: string; // YYYY-MM-DD
  tempMin: number;
  tempMax: number;
  icon: string;
  label: string;
};

export type LiveWeather = {
  tempC: number;
  label: string;
  icon: string;
  observedAt: string;
  forecast: ForecastDay[]; // 3 dias (checkin + 2)
} | null;

const WEATHER_MAP: Record<number, { label: string; icon: string }> = {
  0: { label: "Céu limpo", icon: "☀️" },
  1: { label: "Sol", icon: "🌤️" },
  2: { label: "Parc. nublado", icon: "⛅" },
  3: { label: "Nublado", icon: "☁️" },
  45: { label: "Neblina", icon: "🌫️" },
  48: { label: "Neblina", icon: "🌫️" },
  51: { label: "Garoa", icon: "🌦️" },
  53: { label: "Garoa", icon: "🌦️" },
  55: { label: "Garoa", icon: "🌦️" },
  61: { label: "Chuva", icon: "🌧️" },
  63: { label: "Chuva forte", icon: "🌧️" },
  65: { label: "Chuva forte", icon: "⛈️" },
  71: { label: "Neve", icon: "🌨️" },
  73: { label: "Neve", icon: "🌨️" },
  75: { label: "Neve", icon: "🌨️" },
  80: { label: "Pancadas", icon: "🌦️" },
  81: { label: "Pancadas", icon: "🌦️" },
  82: { label: "Temporal", icon: "⛈️" },
  95: { label: "Tempestade", icon: "⛈️" },
  96: { label: "Tempestade", icon: "⛈️" },
  99: { label: "Tempestade", icon: "⛈️" },
};

export const getLiveWeather = createServerFn({ method: "POST" })
  .inputValidator((i: unknown) => Input.parse(i))
  .handler(async ({ data }): Promise<LiveWeather> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: prop } = await supabaseAdmin
      .from("properties")
      .select("lat, lng, city, country")
      .eq("id", data.propertyId)
      .eq("published", true)
      .maybeSingle();
    if (!prop) return null;

    /* PREVISÃO COBRADA SÓ PARA HÓSPEDE CONFERIDO (26/12/2026, lov_finding_8f9285a9bebec986).
     * O guia é público, então qualquer pessoa com o id de um imóvel publicado chamava o Google Weather, que é
     * cobrado. Agora o provedor cobrado só é alcançado com passe do guia assinado pelo servidor E com a reserva
     * conferida por código; os demais continuam vendo a previsão, vinda do cache ou da fonte gratuita. Passe
     * ausente, vencido, de outro imóvel ou ilegível = gratuito (nunca derruba a previsão). */
    let paid = false;
    try {
      const { verifyGuestPassInfo } = await import("@/lib/guest-pass.server");
      paid = verifyGuestPassInfo(data.pass, `guide:${data.propertyId}`)?.verified === true;
    } catch {
      /* silent — pass verification unavailable, forecast falls back to the free provider */
    }

    let lat: number | null = prop.lat != null ? Number(prop.lat) : null;
    let lng: number | null = prop.lng != null ? Number(prop.lng) : null;

    // Fallback: geocode by city name via open-meteo geocoding when property has no coords.
    if ((lat == null || lng == null) && prop.city) {
      try {
        const q = encodeURIComponent(String(prop.city));
        const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${q}&count=1&language=pt&format=json`;
        const gr = await fetch(geoUrl, { signal: AbortSignal.timeout(3000) });
        if (gr.ok) {
          const gj = (await gr.json()) as {
            results?: Array<{ latitude?: number; longitude?: number }>;
          };
          const first = gj.results?.[0];
          if (first && typeof first.latitude === "number" && typeof first.longitude === "number") {
            lat = first.latitude;
            lng = first.longitude;
          }
        }
      } catch {
        /* silent — geocoding service lookup failed, fallback to direct coordinates */
      }
    }
    if (lat == null || lng == null) return null;

    try {
      /* Google Weather pelo conector do Maps (Open-Meteo só de reserva), `weather-provider.server.ts`.
       * O tempo de AGORA falhar não pode levar a previsão junto: são dois blocos independentes, e a previsão
       * dos próximos dias é justamente a parte que o hóspede usa para decidir o passeio. */
      const { getWeatherNow, getWeatherDays } = await import("@/lib/weather-provider.server");
      const [now, days] = await Promise.all([getWeatherNow(lat, lng, 8000, { paid }),
        getWeatherDays(lat, lng, 10, 8000, { paid }),
      ]);
      const temAgora = !!now && now.tempC !== null;
      const m = WEATHER_MAP[now?.code ?? 0] ?? { label: "Tempo estável", icon: "🌤️" };

      const forecast: ForecastDay[] = [];
      if (days && days.length > 0) {
        // Índice de início: data do check-in se estiver no intervalo, senão hoje.
        let startIdx = 0;
        if (data.fromDate) {
          const idx = days.findIndex((d) => d.date === data.fromDate);
          if (idx >= 0) startIdx = idx;
        }
        for (let i = startIdx; i < startIdx + 3 && i < days.length; i++) {
          const d = days[i]!;
          if (d.minC === null || d.maxC === null) continue;
          const wm = WEATHER_MAP[d.code ?? 0] ?? { label: "—", icon: "🌤️" };
          forecast.push({
            date: d.date,
            tempMin: Math.round(d.minC),
            tempMax: Math.round(d.maxC),
            icon: wm.icon,
            label: wm.label,
          });
        }
      }

      if (!temAgora && forecast.length === 0) return null;

      return {
        // Sem o bloco "agora", o primeiro dia da previsão é a melhor aproximação (melhor que um quadrante vazio).
        tempC: temAgora ? Math.round(now!.tempC as number) : (forecast[0]?.tempMax ?? 0),
        label: temAgora ? m.label : (forecast[0]?.label ?? "Clima local"),
        icon: temAgora ? m.icon : (forecast[0]?.icon ?? "🌤️"),
        observedAt: now?.observedAt ?? new Date().toISOString(),
        forecast,
      };
    } catch {
      /* silent — weather fetch failure returns null */
      return null;
    }
  });
