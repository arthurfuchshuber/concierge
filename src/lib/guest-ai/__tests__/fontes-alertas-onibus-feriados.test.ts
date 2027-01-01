/**
 * 31/12/2026 · três fontes novas das IAs (pedido do titular, parecer do GPT): alertas oficiais de tempo, transporte
 * público e feriados nacionais.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { alertsCache, getWeatherForecast, googleWeatherCache } from "@/lib/guest-ai/tools/weather";
import {
  NO_TRANSIT_GUIDANCE,
  getTransitRoute,
  parseTransit,
  transitCache,
} from "@/lib/guest-ai/tools/google-transit";
import { toolSpecsFor } from "@/lib/guest-ai/tools/registry";
import { parseGoogleAlerts } from "@/lib/weather-google";
import { isBrazilTimeZone, nationalHolidays, upcomingHolidays } from "@/lib/national-holidays";
import { timeAnchor, timeAnchorFact } from "@/lib/guest-ai/time-anchor";
import { EXTERNAL_TOOLS } from "@/lib/guest-ai-tool-use.server";
import type { GuestToolContext, MapsHttp } from "@/lib/guest-ai/tools/contracts";

const CTX: GuestToolContext = {
  origin: { lat: -25.5163, lng: -54.5854 },
  city: "Foz do Iguaçu",
  region: "PR",
  country: "Brasil",
  surface: "guide_chat",
};
const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
const fail = { ok: false, status: 500, json: async () => null };
const FORECAST = {
  forecastDays: [
    {
      displayDate: { year: 2027, month: 1, day: 1 },
      minTemperature: { degrees: 21 },
      maxTemperature: { degrees: 30 },
    },
  ],
};
const weather = (alerts: () => Promise<Awaited<ReturnType<MapsHttp>>>): MapsHttp =>
  vi.fn(async (path: string) => {
    if (path.includes("publicAlerts")) return alerts();
    return ok(path.includes("forecast/days") ? FORECAST : { temperature: { degrees: 25 } });
  });
const run = (http: MapsHttp) =>
  getWeatherForecast.execute({ days: 1 }, CTX, { http, signal: new AbortController().signal });
const ALERT = {
  alertTitle: { text: "Aviso de tempestade" },
  severity: "SEVERE",
  startTime: "2026-12-31T12:00:00Z",
  expirationTime: "2099-01-01T00:00:00Z",
  dataSource: { publisher: "INMET" },
  instruction: ["Evite áreas abertas."],
};

beforeEach(() => {
  alertsCache.clear();
  googleWeatherCache.clear();
  transitCache.clear();
});

describe("alertas oficiais dentro do clima", () => {
  it("com aviso: título, órgão, validade e instrução como vieram", async () => {
    const r = await run(weather(async () => ok({ weatherAlerts: [ALERT] })));
    expect(r).toMatchObject({
      ok: true,
      alertas_status: "com_alertas",
      alertas_oficiais: [
        {
          titulo: "Aviso de tempestade",
          orgao: "INMET",
          fim: "2099-01-01T00:00:00Z",
          instrucoes: ["Evite áreas abertas."],
        },
      ],
    });
  });
  it("sem aviso é diferente de consulta não concluída, e a previsão sobrevive às duas", async () => {
    expect(await run(weather(async () => ok({ regionCode: "BR" })))).toMatchObject({
      ok: true,
      alertas_status: "sem_alertas",
      alertas_oficiais: [],
    });
    alertsCache.clear();
    expect(await run(weather(async () => fail))).toMatchObject({
      ok: true,
      fonte: "google",
      alertas_status: "indisponivel",
    });
    expect(await run(weather(async () => Promise.reject(new Error("timeout"))))).toMatchObject({
      ok: true,
      alertas_status: "indisponivel",
    });
  });
  it("instrução longa é cortada no fim de frase ou de palavra, nunca no meio", () => {
    const read = (instruction: string) =>
      parseGoogleAlerts({ weatherAlerts: [{ eventType: "x", instruction: [instruction] }] }, 0)![0]!
        .instrucoes[0]!;
    const frase = "Não se abrigue debaixo de árvores. ";
    expect(read(frase.repeat(30))).toBe(`${frase.repeat(11).trim()} …`);
    expect(read("palavra ".repeat(80))).toBe(`${"palavra ".repeat(50).trim()} …`);
    expect(read(frase.trim())).toBe(frase.trim());
  });

  it("aviso vencido não passa", () => {
    expect(
      parseGoogleAlerts(
        { weatherAlerts: [{ ...ALERT, expirationTime: "2026-01-01T00:00:00Z" }] },
        Date.parse("2026-12-31T00:00:00Z"),
      ),
    ).toEqual([]);
  });
  it("o resultado guardado em cache não repete a consulta de aviso", async () => {
    const http = weather(async () => ok({ weatherAlerts: [ALERT] }));
    await run(http);
    await run(http);
    expect(
      (http as ReturnType<typeof vi.fn>).mock.calls.filter(([p]) =>
        String(p).includes("publicAlerts"),
      ),
    ).toHaveLength(1);
  });
});

const ROUTE = {
  routes: [
    {
      distanceMeters: 9000,
      duration: "2100s",
      travelAdvisory: { transitFare: { currencyCode: "BRL", units: "5", nanos: 500000000 } },
      legs: [
        {
          steps: [
            { travelMode: "WALK", distanceMeters: 300 },
            {
              travelMode: "TRANSIT",
              transitDetails: {
                headsign: "Parque Nacional",
                stopCount: 12,
                stopDetails: {
                  departureStop: { name: "Ponto A" },
                  arrivalStop: { name: "Ponto B" },
                  departureTime: "2026-12-31T12:10:00Z",
                },
                localizedValues: {
                  departureTime: { time: { text: "09:10" } },
                  arrivalTime: { time: { text: "09:40" } },
                },
                transitLine: {
                  nameShort: "120",
                  name: "Centro / Cataratas",
                  vehicle: { name: { text: "Ônibus" } },
                },
              },
            },
            { travelMode: "WALK", distanceMeters: 150 },
          ],
        },
      ],
    },
  ],
};

describe("transporte público", () => {
  const exec = (http: MapsHttp) =>
    getTransitRoute.execute({ destination: "Cataratas do Iguaçu" }, CTX, {
      http,
      signal: new AbortController().signal,
    });

  it("linha, pontos, horários, caminhada separada e tarifa", () => {
    expect(parseTransit(ROUTE, Date.parse("2026-12-31T12:00:00Z"))).toMatchObject({
      trechos: [
        {
          linha: "120",
          veiculo: "Ônibus",
          embarque: "Ponto A",
          horario_embarque: "09:10",
          desembarque: "Ponto B",
          paradas: 12,
        },
      ],
      caminhada_ate_o_embarque: "300 m",
      caminhada_ate_o_destino: "150 m",
      duracao_total: "35 min",
      primeiro_embarque_em_min: 10,
      tarifa: "BRL 5.50",
    });
  });
  it("origem é sempre o imóvel", async () => {
    const http = vi.fn(async () => ok(ROUTE));
    await exec(http);
    const body = JSON.parse((http.mock.calls[0] as unknown as [string, { body: string }])[1].body);
    expect(body).toMatchObject({
      travelMode: "TRANSIT",
      origin: { location: { latLng: { latitude: -25.5163, longitude: -54.5854 } } },
    });
  });
  it("sem itinerário é diferente de falha da consulta", async () => {
    expect(await exec(vi.fn(async () => ok({})))).toMatchObject({
      ok: false,
      erro: "sem_rota",
      orientacao: NO_TRANSIT_GUIDANCE,
    });
    expect(
      await exec(
        vi.fn(async () =>
          ok({ routes: [{ legs: [{ steps: [{ travelMode: "WALK", distanceMeters: 500 }] }] }] }),
        ),
      ),
    ).toMatchObject({ ok: false, erro: "sem_rota", orientacao: NO_TRANSIT_GUIDANCE });
    expect(await exec(vi.fn(async () => fail))).toEqual({ ok: false, erro: "indisponivel" });
  });
  it("é oferecida com coordenadas e cada uso fica registrado", () => {
    expect(toolSpecsFor(CTX).map((t) => t.name)).toContain("get_transit_route");
    expect(toolSpecsFor({ ...CTX, origin: null }).map((t) => t.name)).not.toContain(
      "get_transit_route",
    );
    expect(EXTERNAL_TOOLS.has("get_transit_route")).toBe(true);
  });
});

describe("feriados nacionais", () => {
  it("móveis de 2027 e ponto facultativo separado de feriado", () => {
    const y = Object.fromEntries(nationalHolidays(2027).map((h) => [h.data, h.tipo]));
    expect(y["2027-02-09"]).toBe("ponto_facultativo");
    expect(y["2027-03-26"]).toBe("feriado_nacional");
    expect(y["2027-05-27"]).toBe("ponto_facultativo");
    expect(y["2027-11-20"]).toBe("feriado_nacional");
  });
  it("janela de 14 dias atravessa a virada do ano e inclui os limites", () => {
    expect(upcomingHolidays("2026-12-25").map((h) => h.data)).toEqual(["2026-12-25", "2027-01-01"]);
    expect(upcomingHolidays("2026-12-18").map((h) => h.data)).toEqual(["2026-12-25", "2027-01-01"]);
    expect(upcomingHolidays("2026-12-17").map((h) => h.data)).toEqual(["2026-12-25"]);
    expect(upcomingHolidays("2027-07-01")).toEqual([]);
    expect(upcomingHolidays("ontem")).toEqual([]);
  });
  it("o hóspede só recebe o calendário brasileiro em imóvel no Brasil", () => {
    expect(isBrazilTimeZone("America/Sao_Paulo")).toBe(true);
    expect(isBrazilTimeZone("Europe/Lisbon")).toBe(false);
    const a = timeAnchor("2026-12-31T15:00:00Z", "America/Sao_Paulo")!;
    expect(timeAnchorFact(a, { timeZone: "America/Sao_Paulo" })).toHaveProperty(
      "feriados_nacionais_proximos_14_dias",
    );
    expect(timeAnchorFact(a, { timeZone: "Europe/Lisbon" })).not.toHaveProperty(
      "feriados_nacionais_proximos_14_dias",
    );
  });
});
