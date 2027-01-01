/** M7.5.127: distância até outra acomodação nossa pelo nome, sem o modelo ver endereço nem coordenada. */
import { describe, expect, it, vi } from "vitest";
import { calculatePropertyDistance } from "@/lib/guest-ai/tools/google-routes";
import { fetchOwnPlace } from "@/lib/guest-ai/data/property-origin.server";
import { issue } from "@/lib/guest-ai/trust";
import type { ValidatedTurn } from "@/lib/guest-ai/types";

const row = (id: string, name: string, over: Record<string, unknown> = {}) => ({ id, owner_id: "conta", name, lat: -25.5, lng: -54.5, archived_at: null, ...over });
const db = (rows: unknown[]) => {
  const q: Record<string, unknown> = {};
  Object.assign(q, { select: () => q, eq: () => q, is: () => q, limit: () => Promise.resolve({ data: rows, error: null }) });
  return { from: () => q } as never;
};
const turn = issue("turn", { surface: "airbnb", conversationId: "c", messageId: "m", propertyId: "aqui", tenantId: "conta", guestSessionId: "airbnb:1", conversationStatus: "ai", reservationId: null, guestName: null, messageCreatedAt: null }) as ValidatedTurn;
const rows = [
  row("a", "Casa Aconchegante Próx. a Avenida das Cataratas", { lat: -25.55 }),
  row("b", "Casa Charmosa Próx. a Avenida das Cataratas"),
  row("c", "Suíte sem ponto cadastrado", { lat: null, lng: null }),
  row("d", "Chalé de outra conta", { owner_id: "outra" }),
  row("e", "Apartamento arquivado no centro", { archived_at: "2026-01-01" }),
];
const find = (name: string) => fetchOwnPlace(turn, name, { db: db(rows) });

describe("M7.5.127 ponto de outra acomodação nossa", () => {
  it("acha pelo nome, sem acento nem caixa, e pelo nome encurtado quando é um só", async () => {
    expect(await find("casa aconchegante prox. a avenida das cataratas")).toEqual({ lat: -25.55, lng: -54.5 });
    expect(await find("Casa Aconchegante")).toEqual({ lat: -25.55, lng: -54.5 });
  });
  it("nome que serve a duas, ou sem coordenadas, não vira distância inventada", async () => {
    expect(await find("Avenida das Cataratas")).toBe("sem_ponto");
    expect(await find("Suíte sem ponto cadastrado")).toBe("sem_ponto");
  });
  it("outra conta, arquivado ou lugar qualquer não são nossos", async () => {
    expect(await find("Chalé de outra conta")).toBeNull();
    expect(await find("Apartamento arquivado no centro")).toBeNull();
    expect(await find("Aeroporto de Foz do Iguaçu")).toBeNull();
  });
});

describe("M7.5.127 a ferramenta não inventa distância", () => {
  it("nome nosso ambíguo ou sem ponto nunca chega ao Google", async () => {
    const http = vi.fn();
    const res = await calculatePropertyDistance.execute(
      { destination: "Avenida das Cataratas" },
      { origin: { lat: -25.5, lng: -54.5 }, city: "Foz do Iguaçu", region: "PR", country: "BR", ownPlace: async () => "sem_ponto" as const } as never,
      { http, signal: new AbortController().signal } as never,
    );
    expect(res).toEqual({ ok: false, erro: "sem_rota" });
    expect(http).not.toHaveBeenCalled();
  });
});
