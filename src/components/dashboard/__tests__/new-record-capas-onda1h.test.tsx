import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

/** H5.2 Onda 1H: fotos em Novo registro (L11) com o hook de verdade e getPropertyCovers simulado. */
const serverCalls: string[][] = [];
let coversFail = false;
const COVERS_FN = vi.hoisted(() => Symbol("covers"));
const optionsMock = vi.fn();
vi.mock("@/lib/property-covers.functions", () => ({ getPropertyCovers: COVERS_FN }));
vi.mock("@/lib/auth-user-sync", () => ({ currentAuthUserIdSync: () => "u1" }));
vi.mock("@/lib/active-account-sync", () => ({ activeAccountIdSync: () => null }));
vi.mock("@/lib/reservation-records.functions", () => ({ getNewRecordOptions: "newRecordOptions" }));
vi.mock("@/hooks/useImpersonation", () => ({ useImpersonation: () => ({ impersonation: null }) }));
vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => {
    if (fn === COVERS_FN) {
      return async ({ data }: { data: { propertyIds: string[] } }) => {
        serverCalls.push(data.propertyIds);
        if (coversFail) throw new Error("capas fora do ar");
        return data.propertyIds.map((id) => ({
          propertyId: id,
          cover: { url: `https://img/${id}.jpg`, kind: "signed", expiresAt: new Date(Date.now() + 15 * 60_000).toISOString() },
          alternatives: [],
        }));
      };
    }
    return (a?: unknown) => optionsMock(a);
  },
}));
const sheetProps: Array<Record<string, unknown>> = [];
vi.mock("@/components/dashboard/RecordSituationSheet", () => ({
  RecordSituationSheet: (p: Record<string, unknown>) => {
    sheetProps.push(p);
    return <div data-testid="sheet" />;
  },
}));

import { NewRecordButton } from "@/components/dashboard/NewRecordButton";

const prop = (id: string, name: string) => ({
  id, name, ownerName: "Arthur", ownerPhone: null, ownerPhoneCountry: null,
  city: null, address: null, mapsUrl: null, garageMapsUrl: null,
});
const srcs = (c: HTMLElement) => Array.from(document.body.querySelectorAll("img")).map((i) => i.getAttribute("src"));
function mount(properties: ReturnType<typeof prop>[], reservations: unknown[] = []) {
  optionsMock.mockResolvedValue({ properties, reservations });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const ui = (
    <QueryClientProvider client={qc}>
      <NewRecordButton />
    </QueryClientProvider>
  );
  return { ...render(ui), ui };
}
async function openImovel() {
  fireEvent.click(screen.getByRole("button", { name: "Novo registro" }));
  fireEvent.click(await screen.findByText("Sem hóspede, só o imóvel"));
}

afterEach(() => {
  cleanup();
  serverCalls.length = 0;
  sheetProps.length = 0;
  coversFail = false;
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe("Novo registro: fotos dos imóveis", () => {
  it("O-UI-6/12 painel fechado não pede capas", async () => {
    mount([prop("p1", "Casa A"), prop("p2", "Casa B")]);
    await act(async () => { await Promise.resolve(); });
    expect(serverCalls).toHaveLength(0);
  });

  it("O-UI-1/2 aberto no passo do imóvel: UM pedido com ids únicos dos imóveis listados e fotos nos cartões", async () => {
    const { container } = mount([prop("p1", "Casa A"), prop("p2", "Casa B")]);
    await openImovel();
    await waitFor(() => expect(srcs(container)).toContain("https://img/p1.jpg"));
    expect(serverCalls).toHaveLength(1);
    expect([...serverCalls[0]].sort()).toEqual(["p1", "p2"]);
    expect(srcs(container)).toContain("https://img/p2.jpg");
  });

  it("O-UI-5 mais de 50 imóveis: lotes de até 50, sem id repetido, todos cobertos", async () => {
    mount(Array.from({ length: 120 }, (_, i) => prop(`p${i}`, `Casa ${i}`)));
    await openImovel();
    await waitFor(() => expect(serverCalls.flat().length).toBe(120));
    expect(Math.max(...serverCalls.map((c) => c.length))).toBeLessThanOrEqual(50);
    expect(new Set(serverCalls.flat()).size).toBe(120);
  });

  it("O-UI-11 a busca reduz o conjunto pedido aos imóveis que ficaram na lista", async () => {
    mount([prop("p1", "Casa A"), prop("p2", "Studio B")]);
    await openImovel();
    await waitFor(() => expect(serverCalls.length).toBeGreaterThan(0));
    serverCalls.length = 0;
    fireEvent.change(await screen.findByPlaceholderText(/Buscar/), { target: { value: "Studio" } });
    await waitFor(() => expect(serverCalls.flat()).toContain("p2"));
    expect(serverCalls.flat()).not.toContain("p1");
  });

  it("O-UI-2b vínculo Reserva: pede só os imóveis das reservas listadas e a foto aparece no cartão", async () => {
    mount(
      [prop("p1", "Casa A"), prop("p2", "Casa B"), prop("p3", "Casa C")],
      [{ id: "res1", propertyId: "p2", label: "Hóspede X", checkin: "2026-12-20", checkout: "2026-12-22" }],
    );
    fireEvent.click(screen.getByRole("button", { name: "Novo registro" }));
    fireEvent.click(await screen.findByText("Ligado a uma estadia"));
    await waitFor(() => expect(serverCalls.flat()).toEqual(["p2"]));
    await waitFor(() => expect(srcs(document.body)).toContain("https://img/p2.jpg"));
  });

  it("O-UI-15 falha nas capas: a lista continua e o novo registro funciona", async () => {
    coversFail = true;
    mount([prop("p1", "Casa A")]);
    await openImovel();
    expect(await screen.findByText("Casa A")).toBeTruthy();
  });
});
