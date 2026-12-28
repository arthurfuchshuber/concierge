import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// Regra do titular (28/12/2026): vale a informação mais recente; o que o Airbnb não deixa enviar vira aviso com
// atalho para a tela certa do anúncio.

const h = vi.hoisted(() => ({
  properties: [] as unknown[],
  accepted: [] as unknown[],
  rechecked: [] as unknown[],
}));

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@/lib/listing-divergence.functions", () => ({
  listListingDivergences: vi.fn(async () => ({ properties: h.properties })),
  acceptListingValue: vi.fn(async ({ data }: { data: unknown }) => {
    h.accepted.push(data);
    return { ok: true };
  }),
  recheckListingDivergences: vi.fn(async ({ data }: { data: unknown }) => {
    h.rechecked.push(data);
    return { ok: true, remaining: 0 };
  }),
}));
vi.mock("@/hooks/useImpersonation", () => ({ useImpersonation: () => ({ impersonation: null }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() } }));

import { ListingDivergenceBanner } from "@/components/dashboard/ListingDivergenceBanner";

const P1 = "11111111-1111-4111-8111-111111111111";
const P2 = "22222222-2222-4222-8222-222222222222";
const URL = "https://www.airbnb.com.br/hosting/listings/editor/861064410587298479/arrival/wifi-details";
const wifi = { column: "wifi_ssid", label: "Nome da rede Wi-Fi", dossier: "PousadadoGaucho", airbnb: "Marcos", secret: false, since: "2026-12-27T23:26:17.000Z", ambiguous: false, refused: false, url: URL };
const senha = { column: "wifi_password", label: "Senha do Wi-Fi", dossier: null, airbnb: null, secret: true, since: "2026-12-27T23:26:18.000Z", ambiguous: false, refused: false, url: URL };
const chegada = { column: "address_note", label: "Como chegar", dossier: "Portão branco", airbnb: "Portão verde", secret: false, since: "2026-12-28T10:00:00.000Z", ambiguous: true, refused: false, url: null };

const wrap = (ui: React.ReactNode) =>
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);

beforeEach(() => {
  h.properties = [
    { propertyId: P1, name: "Studio n° 3", items: [wifi, senha] },
    { propertyId: P2, name: "Casa Charmosa", items: [chegada] },
  ];
  h.accepted = [];
  h.rechecked = [];
  sessionStorage.clear();
});

describe("aviso de diferenças com o Airbnb", () => {
  it("sem diferença, nada é desenhado", async () => {
    h.properties = [];
    const { container } = wrap(<ListingDivergenceBanner />);
    await waitFor(() => expect(container.querySelector("[data-listing-divergence-banner]")).toBeNull());
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("no Dashboard conta as informações e os imóveis da conta", async () => {
    wrap(<ListingDivergenceBanner />);
    const status = await screen.findByRole("status");
    expect(status.textContent).toContain("3 informações diferentes do Airbnb em 2 imóveis");
    expect(status.className).toContain("bg-warning/10");
  });

  it("no Dossiê mostra só o imóvel aberto", async () => {
    wrap(<ListingDivergenceBanner propertyId={P2} />);
    const status = await screen.findByRole("status");
    expect(status.textContent).toContain("1 informação diferente do Airbnb em 1 imóvel");
  });

  it("a janela mostra os dois valores, o atalho do Airbnb e nunca a senha", async () => {
    wrap(<ListingDivergenceBanner />);
    fireEvent.click(await screen.findByRole("button", { name: "Ver Diferenças" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Diferenças com o Airbnb")).toBeTruthy();
    expect(within(dialog).getByText("PousadadoGaucho")).toBeTruthy();
    expect(within(dialog).getByText("Marcos")).toBeTruthy();
    expect(within(dialog).getByText("A senha do Dossiê é diferente da que está no anúncio.")).toBeTruthy();
    const links = within(dialog).getAllByRole("link", { name: /Abrir no Airbnb/ });
    expect(links).toHaveLength(2); // "Como chegar" veio sem atalho
    expect(links[0]?.getAttribute("href")).toBe(URL);
    expect(links[0]?.getAttribute("target")).toBe("_blank");
    expect(links[0]?.getAttribute("rel")).toBe("noopener noreferrer");
    expect(within(dialog).getByText("Conferir")).toBeTruthy();
  });

  it("\"Usar o do Airbnb\" e \"Já Ajustei no Airbnb\" chamam a rotina do imóvel e do campo certos", async () => {
    wrap(<ListingDivergenceBanner />);
    fireEvent.click(await screen.findByRole("button", { name: "Ver Diferenças" }));
    const dialog = await screen.findByRole("dialog");
    const studio = within(dialog).getByRole("region", { name: "Studio n° 3" });
    fireEvent.click(within(studio).getAllByRole("button", { name: "Usar o do Airbnb" })[0]!);
    await waitFor(() => expect(h.accepted).toEqual([{ propertyId: P1, column: "wifi_ssid" }]));
    await waitFor(() => expect(within(studio).getByRole("button", { name: "Já Ajustei no Airbnb" }).hasAttribute("disabled")).toBe(false));
    fireEvent.click(within(studio).getByRole("button", { name: "Já Ajustei no Airbnb" }));
    await waitFor(() => expect(h.rechecked).toEqual([{ propertyId: P1 }]));
  });
});
