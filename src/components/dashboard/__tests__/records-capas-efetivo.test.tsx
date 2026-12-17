import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

// jsdom não tem ResizeObserver (a barra de filtros usa a regra anti-corte).
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const serverCalls: string[][] = [];
const COVERS_FN = vi.hoisted(() => Symbol("covers"));
vi.mock("@/lib/property-covers.functions", () => ({ getPropertyCovers: COVERS_FN }));
vi.mock("@/lib/auth-user-sync", () => ({ currentAuthUserIdSync: () => "u1" }));
vi.mock("@/lib/active-account-sync", () => ({ activeAccountIdSync: () => null }));
const listMock = vi.fn();
const optionsMock = vi.fn();

vi.mock("@/lib/reservation-records.functions", () => ({
  RECORD_TITLE_MAX: 50,
  SITUATION_MEDIA_MAX: 10,
  getNewRecordOptions: "newRecordOptions",
  listAccountRecords: "listAccountRecords",
  deleteReservationRecord: "del",
  restoreReservationRecord: "restore",
  undoRecordSituation: "undoSituation",
  updateRecordText: "update",
  createRecordSituation: "create",
  transcribeRecordAudio: "transcribe",
}));
vi.mock("@/lib/tasks.functions", () => ({
  listTaskLinkOptions: "options",
  setTaskStatus: "setTaskStatus",
  restoreTask: "restoreTask",
}));
vi.mock("@tanstack/react-start", () => ({
  createServerOnlyFn: <T,>(fn: T) => fn,
  createMiddleware: () => ({ server: () => ({}), middleware: () => ({ server: () => ({}) }) }),
  createServerFn: () => ({
    middleware: () => ({ inputValidator: () => ({ handler: () => async () => ({}) }) }),
    inputValidator: () => ({ handler: () => async () => ({}) }),
    handler: () => async () => ({}),
  }),
  useServerFn: (fn: unknown) => {
    if (fn === COVERS_FN) {
      return async ({ data }: { data: { propertyIds: string[] } }) => {
        serverCalls.push(data.propertyIds);
        return data.propertyIds.map((id) => ({
          propertyId: id,
          cover: { url: `https://img/${id}-principal.jpg`, kind: "signed", expiresAt: new Date(Date.now() + 15 * 60_000).toISOString() },
          alternatives: [{ url: `https://img/${id}-galeria.jpg`, kind: "signed", expiresAt: new Date(Date.now() + 15 * 60_000).toISOString() }],
        }));
      };
    }
    if (fn === "listAccountRecords") return (a?: unknown) => listMock(a);
    if (fn === "options") return (a?: unknown) => optionsMock(a);
    return async () => ({});
  },
}));
vi.mock("@/lib/recurrences.functions", () => ({
  createRecurrences: "createRecurrences",
  listRecurrences: "listRecurrences",
  updateRecurrence: "updateRecurrence",
  skipRecurrenceOccurrence: "skipRecurrenceOccurrence",
  listCheckoutDays: "listCheckoutDays",
}));
vi.mock("@/hooks/useImpersonation", () => ({ useImpersonation: () => ({ impersonation: null }) }));
vi.mock("@/components/dashboard/OperationWorkspace", () => ({
  OperationShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
// O canal ao vivo (17/09/2026) não faz parte do que este teste verifica.
vi.mock("@/hooks/useRealtimeInvalidate", () => ({ useRealtimeInvalidate: () => {} }));

import { RecordsWorkspace } from "@/components/dashboard/RecordsWorkspace";

function rec(over: Record<string, unknown> = {}) {
  return {
    id: "r1", groupId: "r1", kind: "photo", category: "damage", storagePath: "p/x.jpg", url: "https://x/x.jpg",
    mime: "image/jpeg", sizeBytes: 100, durationMs: null, fileName: "A-01", body: "Cobre-leito manchado",
    cardMode: "cleaning", createdByName: "Esther", createdAt: new Date().toISOString(), taskId: "t1",
    taskStatus: "pending", propertyId: "prop1", propertyName: "Casa Charmosa", ownerName: "Arthur",
    isResolution: false, taskTitle: "Dano", reservationKey: "log1", guestName: null, reservationCode: null,
    checkinDate: null, checkoutDate: null, media: [], ...over,
  };
}
function client() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}
function answer(records: unknown[]) {
  listMock.mockResolvedValue({
    records,
    counts: { forgotten: 0, damage: records.length, cleaning_audit: 0, maintenance: 0, other: 0 },
    openCounts: { forgotten: 0, damage: records.length, cleaning_audit: 0, maintenance: 0, other: 0 },
    total: records.length, totalOpen: records.length, truncated: false,
  });
  optionsMock.mockResolvedValue({ properties: [], owners: [], providers: [] });
}
const two = () => [
  rec(),
  rec({ id: "r2", groupId: "r2" }),
  rec({ id: "r3", groupId: "r3", propertyId: "prop2", propertyName: "Studio 105", ownerName: "Clayton" }),
];
const srcs = (c: HTMLElement) => Array.from(c.querySelectorAll("img")).map((i) => i.getAttribute("src"));

afterEach(() => {
  cleanup();
  serverCalls.length = 0;
  window.history.replaceState(null, "", "/");
});

/** H5.2 Onda 1G (parecer do GPT, P2/P3): a chamada EFETIVA ao getPropertyCovers, com o hook de verdade. */
describe("Registros: consulta efetiva das capas", () => {
  it("P2 uma única resolução, só com os imóveis dos cartões, sem repetição e sem consulta por cartão", async () => {
    answer(two());
    render(<QueryClientProvider client={client()}><RecordsWorkspace /></QueryClientProvider>);
    await waitFor(() => expect(serverCalls.length).toBeGreaterThan(0));
    await act(async () => { await Promise.resolve(); });
    expect(serverCalls).toHaveLength(1);
    expect([...serverCalls[0]].sort()).toEqual(["prop1", "prop2"]);
  });

  it("P2 com mais de 50 imóveis: lotes de até 50, nenhum id repetido, todos cobertos", async () => {
    const many = Array.from({ length: 120 }, (_, i) =>
      rec({ id: `r${i}`, groupId: `r${i}`, propertyId: `p${i}`, propertyName: `Imóvel ${i}`, ownerName: "Arthur" }),
    );
    answer(many);
    render(<QueryClientProvider client={client()}><RecordsWorkspace /></QueryClientProvider>);
    await waitFor(() => expect(serverCalls.flat().length).toBe(120));
    expect(Math.max(...serverCalls.map((c) => c.length))).toBeLessThanOrEqual(50);
    expect(new Set(serverCalls.flat()).size).toBe(120);
  });

  it("P2 re-renderizar sem mudar os imóveis não faz nova consulta", async () => {
    answer(two());
    const qc = client();
    const ui = (
      <QueryClientProvider client={qc}>
        <RecordsWorkspace />
      </QueryClientProvider>
    );
    const { rerender } = render(ui);
    await waitFor(() => expect(serverCalls.length).toBe(1));
    rerender(ui);
    rerender(ui);
    await act(async () => { await Promise.resolve(); });
    expect(serverCalls).toHaveLength(1);
  });

  it("P1 a busca reduz os cartões: só o imóvel que ficou na tela é pedido", async () => {
    window.history.replaceState(null, "", "/?q=Studio");
    answer(two());
    render(<QueryClientProvider client={client()}><RecordsWorkspace /></QueryClientProvider>);
    await waitFor(() => expect(serverCalls.length).toBeGreaterThan(0));
    await act(async () => { await Promise.resolve(); });
    expect(serverCalls.flat()).toEqual(["prop2"]);
  });

  it("P3.1/P3.2 principal quebrada cai na galeria; tudo quebrado mantém o cartão íntegro", async () => {
    answer(two());
    const { container } = render(<QueryClientProvider client={client()}><RecordsWorkspace /></QueryClientProvider>);
    await waitFor(() => expect(srcs(container)).toContain("https://img/prop1-principal.jpg"));
    fireEvent.error(container.querySelector('img[src="https://img/prop1-principal.jpg"]') as Element);
    await waitFor(() => expect(srcs(container)).toContain("https://img/prop1-galeria.jpg"));
    fireEvent.error(container.querySelector('img[src="https://img/prop1-galeria.jpg"]') as Element);
    await waitFor(() => expect(srcs(container)).not.toContain("https://img/prop1-galeria.jpg"));
    expect(screen.getAllByText(/Casa Charmosa/).length).toBeGreaterThan(0);
  });

  it("P3.3 Por data: nenhum cartão exibe a foto do imóvel", async () => {
    answer(two());
    const { container } = render(<QueryClientProvider client={client()}><RecordsWorkspace /></QueryClientProvider>);
    await waitFor(() => expect(srcs(container)).toContain("https://img/prop1-principal.jpg"));
    fireEvent.click(screen.getByRole("button", { name: "Filtros dos registros" }));
    fireEvent.click(await screen.findByText("Agrupar"));
    fireEvent.click(await screen.findByText("Por data"));
    await waitFor(() => expect(srcs(container).some((s) => s?.includes("https://img/"))).toBe(false));
  });
});
