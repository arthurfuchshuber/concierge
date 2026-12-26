/**
 * Previsão cobrada só para hóspede conferido (26/12/2026).
 * Regra: sem `paid`, o provedor cobrado (Google Weather pelo conector do Maps) nunca é chamado;
 * a previsão continua saindo da fonte gratuita.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

const mapsHttp = vi.fn();
vi.mock("@/lib/guest-ai/tools/google-maps.server", () => ({ productionMapsHttp: (...a: unknown[]) => mapsHttp(...a) }));

const freeNow = { current: { temperature_2m: 27.4, weather_code: 1, wind_speed_10m: 9, time: "2026-12-26T12:00" } };
const freeDays = {
  daily: {
    time: ["2026-12-26", "2026-12-27"],
    temperature_2m_min: [20, 21],
    temperature_2m_max: [30, 31],
    weather_code: [1, 2],
    precipitation_sum: [0, 1],
    precipitation_probability_max: [10, 20],
    wind_speed_10m_max: [9, 12],
  },
};

describe("clima: provedor cobrado só com identificação conferida", () => {
  beforeEach(() => {
    vi.resetModules();
    mapsHttp.mockReset();
    mapsHttp.mockResolvedValue({ ok: false, json: async () => ({}) });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => ({ ok: true, json: async () => (String(url).includes("daily=") ? freeDays : freeNow) })),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it("sem identificação conferida não chama o provedor cobrado e ainda devolve a previsão", async () => {
    const { getWeatherNow, getWeatherDays } = await import("../weather-provider.server");
    const now = await getWeatherNow(-25.51, -54.58, 1000, { paid: false });
    const days = await getWeatherDays(-25.51, -54.58, 10, 1000, { paid: false });
    expect(mapsHttp).not.toHaveBeenCalled();
    expect(now?.tempC).toBe(27.4);
    expect(days?.map((d) => d.date)).toEqual(["2026-12-26", "2026-12-27"]);
  });

  it("com identificação conferida (padrão) o provedor cobrado é consultado", async () => {
    const { getWeatherNow, getWeatherDays } = await import("../weather-provider.server");
    await getWeatherNow(-25.52, -54.59, 1000);
    await getWeatherDays(-25.52, -54.59, 10, 1000, { paid: true });
    expect(mapsHttp).toHaveBeenCalledTimes(2);
  });

  it("a rota pública do guia decide `paid` pelo passe com reserva conferida", () => {
    const src = readFileSync("src/lib/live-weather.functions.ts", "utf8");
    expect(src).toMatch(/verifyGuestPassInfo\(data\.pass, `guide:\$\{data\.propertyId\}`\)\?\.verified === true/);
    expect(src).toMatch(/getWeatherNow\(lat, lng, 8000, \{ paid \}\)/);
    expect(src).toMatch(/getWeatherDays\(lat, lng, 10, 8000, \{ paid \}\)/);
  });
});
