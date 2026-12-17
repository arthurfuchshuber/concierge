import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

// jsdom não tem ResizeObserver (a barra de filtros usa a regra anti-corte).
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const coverIdsAsked: string[][] = [];
let coverSets = new Map<string, { url: string; expiresAt: number }[]>();
vi.mock("@/hooks/usePropertyCovers", () => ({
  // O botão "Novo registro" (dentro de Registros) também usa as capas; este teste só mede a lista.
  usePropertyCovers: () => new Map(),
  usePropertyCoverSets: (ids: readonly string[]) => {
    coverIdsAsked.push([...ids]);
    return coverSets;
  },
}));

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
  useServerFn: (fn: string) => {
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
function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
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

describe("H5.2 Onda 1G: fotos dos imóveis em Registros", () => {
  it("O-UI-3/5/6 um único pedido com ids únicos dos imóveis presentes, sem N+1 por cartão", async () => {
    coverIdsAsked.length = 0;
    coverSets = new Map();
    answer([
      rec(),
      rec({ id: "r2", groupId: "r2" }),
      rec({ id: "r3", groupId: "r3", propertyId: "prop2", propertyName: "Studio 105", ownerName: "Clayton" }),
    ]);
    render(<RecordsWorkspace />, { wrapper });
    await waitFor(() => expect(screen.getAllByText(/Studio 105/).length).toBeGreaterThan(0));
    const asked = coverIdsAsked.filter((ids) => ids.length > 0);
    expect(asked.length).toBeGreaterThan(0);
    for (const ids of asked) expect([...ids].sort()).toEqual(["prop1", "prop2"]);
    for (const ids of coverIdsAsked) expect(new Set(ids).size).toBe(ids.length);
    // nenhuma chamada do hook pede ids fora do conjunto da tela
    for (const ids of coverIdsAsked) for (const id of ids) expect(["prop1", "prop2"]).toContain(id);
  });

  it("O-UI-7 sem registros, nenhum id é pedido", async () => {
    coverIdsAsked.length = 0;
    coverSets = new Map();
    answer([]);
    render(<RecordsWorkspace />, { wrapper });
    await waitFor(() => expect(listMock).toHaveBeenCalled());
    for (const ids of coverIdsAsked) expect(ids).toEqual([]);
  });

  it("O-UI-1 Por imóvel: o cartão mostra a foto do imóvel vinda do conjunto; sem foto não quebra", async () => {
    coverIdsAsked.length = 0;
    coverSets = new Map([["prop1", [{ url: "https://img/principal.jpg", expiresAt: Date.now() + 600_000 }, { url: "https://img/galeria.jpg", expiresAt: Date.now() + 600_000 }]]]);
    answer([rec(), rec({ id: "r3", groupId: "r3", propertyId: "prop2", propertyName: "Studio 105", ownerName: "Clayton" })]);
    const { container } = render(<RecordsWorkspace />, { wrapper });
    await waitFor(() => expect(screen.getAllByText(/Studio 105/).length).toBeGreaterThan(0));
    const imgs = Array.from(container.querySelectorAll("img")).map((i) => i.getAttribute("src"));
    expect(imgs).toContain("https://img/principal.jpg");
    expect(imgs.filter((s) => s === "https://img/principal.jpg").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Studio 105/).length).toBeGreaterThan(0);
  });
});
