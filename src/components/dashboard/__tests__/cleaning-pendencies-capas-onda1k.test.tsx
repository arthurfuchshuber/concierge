import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

/** H5.2 Onda 1K: fotos da janela de pendências de limpeza (L19) com o hook real e getPropertyCovers simulado. */
const serverCalls: string[][] = [];
type Mode = "ok" | "fail" | "none" | "bad" | "badMain";
let mode: Mode = "ok";
const COVERS_FN = vi.hoisted(() => Symbol("covers"));
vi.mock("@/lib/property-covers.functions", () => ({ getPropertyCovers: COVERS_FN }));
vi.mock("@/lib/auth-user-sync", () => ({ currentAuthUserIdSync: () => "u1" }));
vi.mock("@/lib/active-account-sync", () => ({ activeAccountIdSync: () => null }));
vi.mock("@/hooks/useImpersonation", () => ({ useImpersonation: () => ({ impersonation: null }) }));
vi.mock("@/integrations/supabase/client", () => {
  const q: Record<string, unknown> = {};
  for (const k of ["select", "eq", "order", "limit", "in"]) q[k] = () => q;
  q.maybeSingle = async () => ({ data: null });
  q.then = (r: (v: unknown) => unknown) => r({ data: [] });
  return { supabase: { from: () => q, storage: { from: () => ({ createSignedUrl: async () => ({ data: null }) }) }, auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) } } };
});
const named = vi.hoisted(() => (prefix: string) => new Proxy({}, { has: () => true, get: (_t, k) => (k === "then" || k === "__esModule" ? undefined : `${prefix}:${String(k)}`) }));
vi.mock("@/lib/tasks.functions", () => named("tasks"));
vi.mock("@/lib/reservation-records.functions", () => named("rec"));
const TASKS = vi.hoisted(() => ({ list: [] as unknown[], status: [] as unknown[], giveBack: [] as unknown[] }));
vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => {
    if (fn === COVERS_FN) {
      return async ({ data }: { data: { propertyIds: string[] } }) => {
        serverCalls.push(data.propertyIds);
        if (mode === "fail") throw new Error("capas fora do ar");
        return data.propertyIds.map((id) => ({
          propertyId: id,
          cover:
            mode === "none"
              ? null
              : { url: mode === "bad" || mode === "badMain" ? "" : `https://img/${id}.jpg`, kind: "signed", expiresAt: new Date(Date.now() + 15 * 60_000).toISOString() },
          alternatives: mode === "badMain" ? [{ url: `https://img/${id}-alt.jpg`, kind: "signed", expiresAt: new Date(Date.now() + 15 * 60_000).toISOString() }] : [],
        }));
      };
    }
    if (fn === "tasks:listTasks") return async () => ({ tasks: TASKS.list });
    if (fn === "tasks:setTaskStatus") return async (a: unknown) => { TASKS.status.push(a); return { ok: true }; };
    if (fn === "tasks:returnTaskToProvider") return async (a: unknown) => { TASKS.giveBack.push(a); return { ok: true }; };
    return async () => [];
  },
}));

import { CleaningPendencyStrip } from "@/components/dashboard/CleaningPendencies";

let seq = 0;
let T = "";
const P = (n = "") => `${T}prop${n}`;
const row = (propertyId: string, reservationId = "r1") =>
  ({ logId: "l1", reservationId, propertyId, propertyName: "Casa X", ownerName: "Dono", guestName: "G" }) as never;
const task = (reservationId = "r1") => ({
  id: "t1", title: "Dano: porta", category: "maintenance", status: "pending", showInCleaning: true, reservationId, logId: null,
});
const imgs = () => Array.from(document.body.querySelectorAll("img")).map((i) => i.getAttribute("src")).filter((s) => s?.startsWith("https://img/"));
function mount(propertyId?: string, tasks: unknown[] = [task()]) {
  T = `t${++seq}`;
  TASKS.list = tasks;
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const ui = (r: unknown) => (
    <QueryClientProvider client={qc}>
      <CleaningPendencyStrip row={r as never} />
    </QueryClientProvider>
  );
  const first = row(propertyId ?? P());
  return { qc, ui, first, ...render(ui(first)) };
}
async function openWindow() {
  fireEvent.click(await screen.findByRole("button", { name: /Pendências de Limpeza!/ }));
}

afterEach(() => {
  cleanup();
  serverCalls.length = 0;
  TASKS.status.length = 0;
  TASKS.giveBack.length = 0;
  mode = "ok";
});

describe("Pendências de limpeza: foto do imóvel pelo servidor", () => {
  it("O-UI-1 janela fechada não pede capas; aberta faz UM pedido com o id da linha e mostra a foto", async () => {
    mount();
    await screen.findByRole("button", { name: /Pendências de Limpeza!/ });
    expect(serverCalls).toHaveLength(0);
    await openWindow();
    await waitFor(() => expect(imgs()).toContain(`https://img/${P()}.jpg`));
    expect(serverCalls).toEqual([[P()]]);
  });

  it("O-UI-6 principal inválida e alternativa válida: mostra a alternativa", async () => {
    mode = "badMain";
    mount();
    await openWindow();
    await waitFor(() => expect(imgs()).toContain(`https://img/${P()}-alt.jpg`));
  });

  it.each(["fail", "none", "bad"] as const)("O-UI-3 capas '%s': sem foto e a janela segue funcional", async (m) => {
    mode = m;
    mount();
    await openWindow();
    await waitFor(() => expect(serverCalls.length).toBeGreaterThan(0));
    await act(async () => { await new Promise((r) => setTimeout(r, 100)); });
    expect(imgs()).toHaveLength(0);
    expect(screen.getAllByText(/porta/).length).toBeGreaterThan(0);
  });

  it("O-UI-5 rerender não pede de novo", async () => {
    const { rerender, ui, first } = mount();
    await openWindow();
    await waitFor(() => expect(serverCalls).toHaveLength(1));
    rerender(ui(first));
    await act(async () => { await new Promise((r) => setTimeout(r, 100)); });
    expect(serverCalls).toHaveLength(1);
  });

  it("O-UI-4 trocar para outro imóvel não mostra a foto do anterior", async () => {
    const { rerender, ui } = mount();
    const first = P();
    await openWindow();
    await waitFor(() => expect(imgs()).toContain(`https://img/${first}.jpg`));
    rerender(ui(row(`${first}-outro`)));
    await waitFor(() => expect(imgs()).toContain(`https://img/${first}-outro.jpg`));
    expect(imgs()).not.toContain(`https://img/${first}.jpg`);
  });

  it("O-UI-7 todas as imagens falham ao carregar: sem foto na janela e a janela segue funcional", async () => {
    mount();
    await openWindow();
    await waitFor(() => expect(imgs()).toContain(`https://img/${P()}.jpg`));
    for (const i of Array.from(document.body.querySelectorAll("img")).filter((x) => x.getAttribute("src")?.startsWith("https://img/"))) {
      fireEvent.error(i);
    }
    await waitFor(() => expect(imgs()).toHaveLength(0));
    expect(screen.getAllByText(/porta/).length).toBeGreaterThan(0);
  });

  it("O-UI-14 com as capas indisponíveis, abrir o detalhe da pendência continua funcionando", async () => {
    mode = "fail";
    mount();
    await openWindow();
    await waitFor(() => expect(serverCalls.length).toBeGreaterThan(0));
    fireEvent.click(await screen.findByRole("button", { name: "Detalhes" }));
    expect((await screen.findAllByText(/Detalhe do Dano/)).length).toBeGreaterThan(0);
    expect(imgs()).toHaveLength(0);
  });

  it("O-UI-14b com as capas indisponíveis, CONCLUIR a pendência executa o caminho real (setTaskStatus done)", async () => {
    mode = "fail";
    mount();
    await openWindow();
    await waitFor(() => expect(serverCalls.length).toBeGreaterThan(0));
    fireEvent.click(await screen.findByRole("button", { name: "Detalhes" }));
    fireEvent.click(await screen.findByRole("button", { name: "Concluir pendência" }));
    fireEvent.click(await screen.findByRole("button", { name: "Concluir" }));
    await waitFor(() => expect(TASKS.status).toHaveLength(1));
    expect(TASKS.status[0]).toMatchObject({ data: { taskId: "t1", status: "done" } });
    expect(imgs()).toHaveLength(0);
  });

  it("O-UI-14c com as capas indisponíveis, DEVOLVER ao prestador executa o caminho real (returnTaskToProvider)", async () => {
    mode = "fail";
    mount(undefined, [{ ...(task() as object), providerReport: { status: "resolved", note: "feito", amountCents: null, byName: "Prestador", at: null } }]);
    await openWindow();
    await waitFor(() => expect(serverCalls.length).toBeGreaterThan(0));
    fireEvent.click(await screen.findByRole("button", { name: "Detalhes" }));
    fireEvent.click(await screen.findByRole("button", { name: "Concluir pendência" }));
    fireEvent.click(await screen.findByRole("button", { name: "Devolver ao prestador" }));
    await waitFor(() => expect(TASKS.giveBack).toHaveLength(1));
    expect(TASKS.giveBack[0]).toMatchObject({ data: { taskId: "t1" } });
  });
});
