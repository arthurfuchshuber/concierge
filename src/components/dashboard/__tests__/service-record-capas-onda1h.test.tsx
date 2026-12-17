import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

/** H5.2 Onda 1H: fotos no fluxo de serviço (ServiceRecordTrail, L11) com o hook de verdade e getPropertyCovers simulado. */
const serverCalls: string[][] = [];
let coversFail = false;
const COVERS_FN = vi.hoisted(() => Symbol("covers"));
const optionsMock = vi.fn();
vi.mock("@/lib/property-covers.functions", () => ({ getPropertyCovers: COVERS_FN }));
vi.mock("@/lib/auth-user-sync", () => ({ currentAuthUserIdSync: () => "u1" }));
vi.mock("@/lib/active-account-sync", () => ({ activeAccountIdSync: () => null }));
vi.mock("@/lib/reservation-records.functions", () => ({ getNewRecordOptions: "newRecordOptions" }));
vi.mock("@/lib/service-situations.functions", () => ({
  createServiceSituation: "c", deleteServiceSituation: "d", listServiceSituations: "l", updateServiceSituation: "u",
}));
vi.mock("@/lib/offline/situation-outbox", () => ({ armarSituacao: () => {}, desarmarSituacao: () => {} }));
vi.mock("@/components/dashboard/ManualCleaningButton", () => ({
  ManualCleaningHost: () => null,
  useCanCreateCleaning: () => true,
}));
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
const idsAsked: string[][] = [];
vi.mock("@/hooks/usePropertyCovers", async () => {
  const real = await vi.importActual<typeof import("@/hooks/usePropertyCovers")>("@/hooks/usePropertyCovers");
  return {
    ...real,
    usePropertyCovers: (ids: readonly string[]) => {
      idsAsked.push([...ids]);
      return real.usePropertyCovers(ids);
    },
  };
});
const sheetProps: Array<Record<string, unknown>> = [];
vi.mock("@/components/dashboard/RecordSituationSheet", () => ({
  RecordSituationSheet: (p: Record<string, unknown>) => {
    sheetProps.push(p);
    return <div data-testid="sheet" />;
  },
}));

import { ServiceRecordTrail } from "@/components/dashboard/ServiceSituationUi";

const prop = (id: string, name: string) => ({
  id, name, ownerName: "Arthur", ownerPhone: null, ownerPhoneCountry: null,
  city: null, address: null, mapsUrl: null, garageMapsUrl: null,
});
const srcs = () => Array.from(document.body.querySelectorAll("img")).map((i) => i.getAttribute("src"));
function mount(properties: ReturnType<typeof prop>[]) {
  optionsMock.mockResolvedValue({ properties, reservations: [] });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const ui = (
    <QueryClientProvider client={qc}>
      <ServiceRecordTrail situation={{ id: "damage", name: "Danos" } as never} ownerId={null} onClose={() => {}} onSaved={() => {}} />
    </QueryClientProvider>
  );
  return { ...render(ui), ui };
}
const escolherImovel = async () => fireEvent.click(await screen.findByText("Sem hóspede, só o imóvel"));

afterEach(() => {
  cleanup();
  serverCalls.length = 0;
  sheetProps.length = 0;
  idsAsked.length = 0;
  coversFail = false;
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe("Fluxo de serviço: fotos dos imóveis", () => {
  it("P1 um pedido com ids únicos dos imóveis listados; fotos nos cartões", async () => {
    mount([prop("p1", "Casa A"), prop("p2", "Casa B")]);
    await escolherImovel();
    await waitFor(() => expect(srcs()).toContain("https://img/p1.jpg"));
    expect(serverCalls).toHaveLength(1);
    expect([...serverCalls[0]].sort()).toEqual(["p1", "p2"]);
  });

  it("P2 a busca reduz o conjunto pedido", async () => {
    mount([prop("p1", "Casa A"), prop("p2", "Studio B")]);
    await escolherImovel();
    await waitFor(() => expect(serverCalls.length).toBeGreaterThan(0));
    serverCalls.length = 0;
    fireEvent.change(await screen.findByPlaceholderText(/Buscar/), { target: { value: "Studio" } });
    await waitFor(() => expect(serverCalls.flat()).toContain("p2"));
    expect(serverCalls.flat()).not.toContain("p1");
  });

  it("P2 re-renderizar sem mudar os imóveis não repete o pedido", async () => {
    const { rerender, ui } = mount([prop("p1", "Casa A"), prop("p2", "Casa B")]);
    await escolherImovel();
    await waitFor(() => expect(serverCalls).toHaveLength(1));
    rerender(ui);
    rerender(ui);
    await act(async () => { await Promise.resolve(); });
    expect(serverCalls).toHaveLength(1);
  });

  it("P1 ao abrir a folha o painel fecha e nenhuma capa da lista é pedida de novo; a folha segue sem foto", async () => {
    mount([prop("p1", "Casa A"), prop("p2", "Casa B")]);
    await escolherImovel();
    await waitFor(() => expect(serverCalls).toHaveLength(1));
    fireEvent.click(await screen.findByText("Casa B"));
    fireEvent.click(await screen.findByRole("button", { name: "Continuar" }));
    await screen.findByTestId("sheet");
    await act(async () => { await Promise.resolve(); });
    expect(serverCalls).toHaveLength(1);
    // o conjunto pedido ao hook esvazia quando a folha abre (o painel fecha)
    expect(idsAsked[idsAsked.length - 1]).toEqual([]);
    const last = sheetProps[sheetProps.length - 1];
    expect(last.propertyId).toBe("p2");
    expect(last.propertyPhotoUrl).toBeUndefined();
  });

  it("falha nas capas: a lista continua", async () => {
    coversFail = true;
    mount([prop("p1", "Casa A")]);
    await escolherImovel();
    expect(await screen.findByText("Casa A")).toBeTruthy();
  });
});
