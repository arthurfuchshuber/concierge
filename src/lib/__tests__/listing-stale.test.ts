import { describe, it, expect, vi } from "vitest";
vi.mock("@/lib/airbnb-public-parse", () => ({ parsePublicListingHtml: () => null }));
import { isListingStale } from "@/lib/channex-listing.server";

describe("releitura automática do anúncio", () => {
  const now = Date.parse("2026-10-30T18:00:00Z");
  it("nunca checado = antigo", () => expect(isListingStale(null, now)).toBe(true));
  it("checado há 29 minutos = fresco", () => expect(isListingStale("2026-10-30T17:31:00Z", now)).toBe(false));
  it("checado há 30 minutos = antigo", () => expect(isListingStale("2026-10-30T17:30:00Z", now)).toBe(true));
});
