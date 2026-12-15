import { describe, expect, it } from "vitest";
import { distanceKm, filterNearbyProviders, NEARBY_PROVIDER_RADIUS_KM } from "@/lib/nearby-providers";
import { addressQuery, hasAddress, validCoords } from "@/lib/address-coords.server";

const casa = { lat: -27.5954, lng: -48.548 }; // Florianópolis
const p = (id: string, name: string, lat: number | null, lng: number | null) => ({ id, name, phone: null, lat, lng });

describe("prestadores num raio de 10 km", () => {
  it("usa 10 km", () => expect(NEARBY_PROVIDER_RADIUS_KM).toBe(10));
  it("calcula distância aproximada", () => {
    expect(distanceKm(casa, { lat: -27.5954, lng: -48.458 })).toBeGreaterThan(8.5);
    expect(distanceKm(casa, { lat: -27.5954, lng: -48.458 })).toBeLessThan(9.5);
  });
  it("filtra por raio e ordena em ordem alfabética (pt-BR, sem diferenciar acento)", () => {
    const r = filterNearbyProviders(casa, [
      p("1", "Rafael Lima", -27.6, -48.55),
      p("2", "Juliana Costa", -27.59, -48.54),
      p("3", "Álvaro Dias", -27.58, -48.53),
      p("4", "Longe Demais", -23.55, -46.63),
      p("5", "Sem Coordenadas", null, null),
    ]);
    expect(r.map((x) => x.name)).toEqual(["Álvaro Dias", "Juliana Costa", "Rafael Lima"]);
  });
  it("quem está a mais de 10 km fica de fora", () => {
    const r = filterNearbyProviders(casa, [p("1", "A", -27.5954, -48.43)]);
    expect(r).toHaveLength(0);
  });
});

describe("coordenadas de endereço", () => {
  it("monta a consulta e valida", () => {
    expect(addressQuery({ address: "Rua A, 10", city: "Florianópolis", state: "SC", cep: "88000-000" })).toBe(
      "Rua A, 10, Florianópolis, SC, CEP 88000000, Brasil",
    );
    expect(hasAddress({})).toBe(false);
    expect(hasAddress({ city: "Florianópolis", state: "SC" })).toBe(true);
    expect(validCoords(-27.5, -48.5)).toEqual({ lat: -27.5, lng: -48.5 });
    expect(validCoords(120, 0)).toBeNull();
    expect(validCoords(Number.NaN, 0)).toBeNull();
  });
});
