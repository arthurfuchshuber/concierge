import { describe, expect, it } from "vitest";
import { listingTitle, roomTypeName, stableStringify } from "./channex-entity-sync.server";

describe("channex entity sync", () => {
  it("extrai o nome público do anúncio", () => {
    expect(listingTitle("45900000001 101.Proprietário Exemplo · Studio n° 101 Completo Próx. ao Paraguai")).toBe(
      "Studio n° 101 Completo Próx. ao Paraguai",
    );
    expect(listingTitle("Conforto no centro de Foz - 3 Quartos")).toBe("Conforto no centro de Foz - 3 Quartos");
  });
  it("nomeia o quarto como [Nome interno] - [Título do anúncio]", () => {
    expect(roomTypeName("45999990006 Anfitrião Exemplo · Casa Charmosa Próx. a Avenida das Cataratas")).toBe(
      "45999990006 Anfitrião Exemplo - Casa Charmosa Próx. a Avenida das Cataratas",
    );
    expect(roomTypeName("Conforto no centro de Foz - 3 Quartos")).toBe("Conforto no centro de Foz - 3 Quartos");
  });
  it("detecta mudança independente da ordem das chaves", () => {
    expect(stableStringify({ a: 1, b: 2 })).toBe(stableStringify({ b: 2, a: 1 }));
    expect(stableStringify({ a: 1 })).not.toBe(stableStringify({ a: 2 }));
  });
});

import { namingFor } from "./channex-entity-sync.server";
describe("namingFor", () => {
  const raw = "45999990006 Anfitrião Exemplo · Casa Charmosa Próx. a Avenida das Cataratas";
  it("propriedade exclusiva: propriedade = nome interno, quarto = título público", () => {
    expect(namingFor(raw, true)).toEqual({ property: "45999990006 Anfitrião Exemplo", room: "Casa Charmosa Próx. a Avenida das Cataratas" });
  });
  it("propriedade compartilhada: não renomeia propriedade, quarto composto", () => {
    expect(namingFor(raw, false)).toEqual({ property: null, room: "45999990006 Anfitrião Exemplo - Casa Charmosa Próx. a Avenida das Cataratas" });
  });
});
