/** Clima do Google (Weather API pelo conector do Maps): caminhos, leitura da resposta e tradução do tipo. Puro, sem rede. */
import { describe, expect, it, vi } from "vitest";
import {
  currentConditionsPath,
  forecastDaysPath,
  publicAlertsPath,
  googleTypeToWmo,
  parseGoogleCurrent,
  parseGoogleForecastDays,
} from "@/lib/weather-google";
import { getWeatherForecast, parseGoogleWeather } from "@/lib/guest-ai/tools/weather";
import { fakeMaps } from "@/lib/guest-ai/tools/__tests__/fake-maps";

const CURRENT = {
  currentTime: "2026-12-18T15:00:00Z",
  temperature: { degrees: 27.6, unit: "CELSIUS" },
  feelsLikeTemperature: { degrees: 30.2, unit: "CELSIUS" },
  weatherCondition: { type: "PARTLY_CLOUDY" },
  wind: { speed: { value: 12.4, unit: "KILOMETERS_PER_HOUR" } },
};
const DAYS = {
  forecastDays: [
    {
      displayDate: { year: 2026, month: 12, day: 18 },
      maxTemperature: { degrees: 31.2, unit: "CELSIUS" },
      minTemperature: { degrees: 21.4, unit: "CELSIUS" },
      daytimeForecast: {
        weatherCondition: { type: "LIGHT_RAIN" },
        precipitation: {
          probability: { percent: 60 },
          qpf: { quantity: 3.5, unit: "MILLIMETERS" },
        },
        wind: { speed: { value: 20, unit: "KILOMETERS_PER_HOUR" } },
      },
      nighttimeForecast: {
        weatherCondition: { type: "CLEAR" },
        precipitation: { probability: { percent: 10 }, qpf: { quantity: 2, unit: "MILLIMETERS" } },
        wind: { speed: { value: 8, unit: "KILOMETERS_PER_HOUR" } },
      },
    },
    {
      displayDate: { year: 2026, month: 12, day: 19 },
      maxTemperature: { degrees: 30, unit: "CELSIUS" },
    },
  ],
};

describe("clima do Google: caminhos e tipos", () => {
  it("caminhos do conector: coordenadas, dias e pageSize (a API devolve 5 por página se não pedir)", () => {
    expect(currentConditionsPath(-25.5163, -54.5854)).toBe(
      "/weather/v1/currentConditions:lookup?location.latitude=-25.5163&location.longitude=-54.5854",
    );
    expect(forecastDaysPath(-25.5163, -54.5854, 7)).toBe(
      "/weather/v1/forecast/days:lookup?location.latitude=-25.5163&location.longitude=-54.5854&days=7&pageSize=7",
    );
    expect(forecastDaysPath(0, 0, 99)).toContain("days=10&pageSize=10");
    expect(forecastDaysPath(0, 0, 0)).toContain("days=1&pageSize=1");
  });

  it("tipo do Google → código WMO usado pelos textos e alertas do sistema; sem equivalente ⇒ null", () => {
    expect(googleTypeToWmo("CLEAR")).toBe(0);
    expect(googleTypeToWmo("MOSTLY_CLEAR")).toBe(1);
    expect(googleTypeToWmo("PARTLY_CLOUDY")).toBe(2);
    expect(googleTypeToWmo("CLOUDY")).toBe(3);
    expect(googleTypeToWmo("LIGHT_RAIN")).toBe(61);
    expect(googleTypeToWmo("RAIN")).toBe(63);
    expect(googleTypeToWmo("HEAVY_RAIN")).toBe(65);
    expect(googleTypeToWmo("RAIN_SHOWERS")).toBe(80);
    expect(googleTypeToWmo("HEAVY_RAIN_SHOWERS")).toBe(82);
    expect(googleTypeToWmo("SCATTERED_THUNDERSTORMS")).toBe(95);
    expect(googleTypeToWmo("LIGHT_SNOW")).toBe(73);
    expect(googleTypeToWmo("WINDY")).toBeNull();
    expect(googleTypeToWmo(undefined)).toBeNull();
  });
});

describe("clima do Google: leitura da resposta", () => {
  it("agora: temperatura, sensação, vento e condição; sem temperatura ⇒ null", () => {
    expect(parseGoogleCurrent(CURRENT)).toEqual({
      tempC: 27.6,
      feelsLikeC: 30.2,
      code: 2,
      windKmh: 12.4,
      observedAt: "2026-12-18T15:00:00Z",
    });
    expect(
      parseGoogleCurrent({ temperature: { degrees: 80, unit: "FAHRENHEIT" } })?.tempC,
    ).toBeCloseTo(26.67, 1);
    expect(parseGoogleCurrent({})).toBeNull();
    expect(parseGoogleCurrent(null)).toBeNull();
  });

  it("dias: data no fuso do local, mín/máx, chuva somada (dia + noite), chance máxima e vento máximo; dia incompleto é ignorado", () => {
    expect(parseGoogleForecastDays(DAYS)).toEqual([
      {
        date: "2026-12-18",
        minC: 21.4,
        maxC: 31.2,
        code: 61,
        precipMm: 5.5,
        precipProbPct: 60,
        windKmh: 20,
      },
    ]);
    expect(parseGoogleForecastDays({})).toEqual([]);
    expect(parseGoogleForecastDays(null)).toEqual([]);
  });
});

describe("ferramenta de clima da IA: Google primeiro, Open-Meteo de reserva", () => {
  const CTX = { origin: { lat: -25.5163, lng: -54.5854 } } as never;
  const signal = new AbortController().signal;

  it("mesmo contrato do Open-Meteo, com a fonte informada", () => {
    expect(parseGoogleWeather(CURRENT, DAYS, 3)).toEqual({
      fuso: null,
      agora: { temperatura_c: 28, sensacao_c: 30, condicao: "parcialmente nublado", vento_kmh: 12 },
      dias: [{ data: "2026-12-18", min_c: 21, max_c: 31, chance_chuva_pct: 60, condicao: "chuva" }],
    });
    expect(parseGoogleWeather({}, {}, 3)).toBeNull();
  });

  it("Google responde ⇒ não usa o Open-Meteo", async () => {
    const http = vi.fn(async (path: string) => ({
      ok: true,
      status: 200,
      json: async () => (path.includes("currentConditions") ? CURRENT : DAYS),
    }));
    const external = vi.fn();
    const r = await getWeatherForecast.execute({ days: 2 }, CTX, { http, external, signal });
    expect(r).toMatchObject({ ok: true, fonte: "google" });
    expect(http.mock.calls.map((c) => c[0])).toEqual([
      currentConditionsPath(-25.5163, -54.5854),
      forecastDaysPath(-25.5163, -54.5854, 2),
      publicAlertsPath(-25.5163, -54.5854),
    ]);
    expect(external).not.toHaveBeenCalled();
  });

  it("Google recusa (404 do conector) ⇒ cai no Open-Meteo, como antes", async () => {
    const { http } = fakeMaps();
    const external = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        current: { temperature_2m: 25, weather_code: 0 },
        daily: {
          time: ["2026-12-18"],
          temperature_2m_min: [20],
          temperature_2m_max: [30],
          weather_code: [0],
        },
      }),
    }));
    const r = await getWeatherForecast.execute({ days: 1 }, CTX, {
      http,
      external: external as never,
      signal,
    });
    expect(r).toMatchObject({ ok: true, fonte: "open-meteo" });
    expect(external).toHaveBeenCalledTimes(1);
  });
});
