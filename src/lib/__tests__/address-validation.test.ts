/** Address Validation do Google: pedido e leitura das coordenadas (puro, sem rede). */
import { describe, expect, it } from "vitest";
import {
  addressValidationRequest,
  parseValidatedCoords,
  ADDRESS_VALIDATION_PATH,
} from "@/lib/address-validation";

describe("Address Validation", () => {
  it("pedido: país BR, linhas do endereço, cidade, UF e CEP formatado", () => {
    const r = addressValidationRequest({
      address: " Rua Almirante Barroso, 120 ",
      district: "Centro",
      city: "Foz do Iguaçu",
      state: "PR",
      cep: "85851-010",
    });
    expect(r.path).toBe(ADDRESS_VALIDATION_PATH);
    expect(r.method).toBe("POST");
    expect(JSON.parse(r.body)).toEqual({
      address: {
        regionCode: "BR",
        addressLines: ["Rua Almirante Barroso, 120", "Centro"],
        locality: "Foz do Iguaçu",
        administrativeArea: "PR",
        postalCode: "85851-010",
      },
    });
  });

  it("pedido: campos vazios e CEP incompleto não vão ao Google", () => {
    const b = JSON.parse(addressValidationRequest({ address: "Av. Brasil, 10", cep: "858" }).body);
    expect(b).toEqual({ address: { regionCode: "BR", addressLines: ["Av. Brasil, 10"] } });
  });

  it("coordenadas só com precisão de número/prédio", () => {
    const ok = (g: string) => ({
      result: {
        verdict: { geocodeGranularity: g },
        geocode: { location: { latitude: -25.5, longitude: -54.58 } },
      },
    });
    expect(parseValidatedCoords(ok("PREMISE"))).toEqual({ lat: -25.5, lng: -54.58 });
    expect(parseValidatedCoords(ok("SUB_PREMISE"))).toEqual({ lat: -25.5, lng: -54.58 });
    expect(parseValidatedCoords(ok("ROUTE"))).toBeNull();
    expect(parseValidatedCoords(ok("OTHER"))).toBeNull();
  });

  it("resposta sem dado, fora da faixa ou 0,0 ⇒ null (nunca lança)", () => {
    expect(parseValidatedCoords(null)).toBeNull();
    expect(parseValidatedCoords({})).toBeNull();
    const at = (lat: number, lng: number) => ({
      result: {
        verdict: { geocodeGranularity: "PREMISE" },
        geocode: { location: { latitude: lat, longitude: lng } },
      },
    });
    expect(parseValidatedCoords(at(95, 0))).toBeNull();
    expect(parseValidatedCoords(at(0, 0))).toBeNull();
  });
});
