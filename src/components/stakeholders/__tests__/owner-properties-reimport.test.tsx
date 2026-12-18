import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const fns = vi.hoisted(() => ({
  importAirbnbListings: vi.fn(),
  listAirbnbAccountListings: vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({
  createServerOnlyFn: <T,>(fn: T) => fn,
  useServerFn: (f: unknown) => f,
  createMiddleware: () => ({ server: () => ({}), client: () => ({}) }),
  createServerFn: () => ({
    middleware: () => ({ handler: () => null, inputValidator: () => ({ handler: () => null }) }),
  }),
}));
vi.mock("@tanstack/react-router", () => ({ Link: () => null }));
vi.mock("@/lib/airbnb-account.functions", () => ({
  importAirbnbListings: fns.importAirbnbListings,
  listAirbnbAccountListings: fns.listAirbnbAccountListings,
  listAirbnbAccounts: vi.fn(),
  setAirbnbListingActive: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { ReimportWindow } from "../OwnerPropertiesPanel";

const base = {
  city: "Foz do Iguaçu",
  channelId: "ch-1-aaaa",
  paused: false,
  notFound: false,
  ownerName: null,
  ownerPhone: null,
  ownerPhoneCountry: null,
  externalImageUrl: null,
};

const LISTINGS = [
  { ...base, listingId: "NEW1", title: "21999990542 Alexandre Exemplo · Studio Vista Lago", imported: false, propertyId: null },
  { ...base, listingId: "OLD1", title: "Casa Charmosa", imported: true, propertyId: "p-1" },
];

function renderWindow() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={qc}>
      <ReimportWindow
        open
        onClose={onClose}
        accountProperties={[]}
        ownersById={{}}
        owner={{ name: "Eder Exemplo", phone: null, phone_country: null }}
        ownerId="11111111-1111-4111-8111-111111111111"
        accountOwnerId="22222222-2222-4222-8222-222222222222"
        onImported={vi.fn()}
      />
    </QueryClientProvider>,
  );
  return { onClose };
}

describe("ReImportar anúncios (Ficha do Proprietário)", () => {
  beforeEach(() => {
    cleanup();
    fns.importAirbnbListings.mockReset();
    fns.listAirbnbAccountListings.mockReset();
    fns.listAirbnbAccountListings.mockResolvedValue({ connected: true, listings: LISTINGS });
  });

  it("mostra o nome do imóvel em destaque e o prefixo interno como texto secundário", async () => {
    renderWindow();
    expect(await screen.findByText("Studio Vista Lago")).toBeTruthy();
    expect(screen.getByText("21999990542 Alexandre Exemplo")).toBeTruthy();
    expect(screen.queryByText("Eder Exemplo")).toBeNull();
  });

  it("abre o grupo 'Disponíveis para importar (1)' mesmo com um único anúncio novo", async () => {
    renderWindow();
    expect(await screen.findByText("Disponíveis para importar (1)")).toBeTruthy();
    expect(screen.getByText("Já importados no sistema (1)")).toBeTruthy();
  });

  it("importa com { accountOwnerId, items: [{ listingId, ownerId }] }", async () => {
    fns.importAirbnbListings.mockResolvedValue({ imported: 1, failed: [] });
    renderWindow();
    fireEvent.click(await screen.findByText("Studio Vista Lago"));
    expect(screen.getByText("Eder Exemplo")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Importar 1 anúncio/ }));
    await waitFor(() => expect(fns.importAirbnbListings).toHaveBeenCalled());
    expect(fns.importAirbnbListings.mock.calls[0][0]).toEqual({
      data: {
        accountOwnerId: "22222222-2222-4222-8222-222222222222",
        items: [{ listingId: "NEW1", ownerId: "11111111-1111-4111-8111-111111111111" }],
      },
    });
  });
});
