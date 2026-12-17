import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/** H5.2 Onda 1I: fotos em Credenciais rápidas (L15) com o hook de verdade e getPropertyCovers simulado. */
const serverCalls: string[][] = [];
let coversMode: "ok" | "fail" | "bad" | "none" | "reverse" = "ok";
const COVERS_FN = vi.hoisted(() => Symbol("covers"));
const h = vi.hoisted(() => ({ props: [] as unknown[], saved: [] as unknown[] }));
vi.mock("@/lib/property-covers.functions", () => ({ getPropertyCovers: COVERS_FN }));
vi.mock("@/lib/auth-user-sync", () => ({ currentAuthUserIdSync: () => "u1" }));
vi.mock("@/lib/active-account-sync", () => ({ activeAccountIdSync: () => null }));
vi.mock("@/hooks/useImpersonation", () => ({ useImpersonation: () => ({ impersonation: null }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() } }));
vi.mock("@/lib/property-credentials.functions", () => ({
  listPropertiesMissingCredentials: vi.fn(async () => ({ count: 0, propertyIds: [] })),
  getQuickCredentialsData: "quick",
  savePropertyAccess: "save",
}));
vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => {
    if (fn === COVERS_FN) {
      return async ({ data }: { data: { propertyIds: string[] } }) => {
        serverCalls.push(data.propertyIds);
        if (coversMode === "fail") throw new Error("capas fora do ar");
        const ids = coversMode === "reverse" ? [...data.propertyIds].reverse() : data.propertyIds;
        return ids.map((id) => ({
          propertyId: id,
          cover:
            coversMode === "none"
              ? null
              : { url: coversMode === "bad" ? "" : `https://img/${id}.jpg`, kind: "signed", expiresAt: new Date(Date.now() + 15 * 60_000).toISOString() },
          alternatives: [],
        }));
      };
    }
    if (fn === "quick") return async () => h.props;
    return async ({ data }: { data: unknown }) => {
      h.saved.push(data);
      return { ok: true, saved: ["lock_code"] };
    };
  },
}));

import { QuickCredentialsDialog } from "@/components/dashboard/QuickCredentialsDialog";

const prop = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
  id, name, city: "Cidade", owner: { name: "Dono", phone: null, country: null }, method: null,
  lockInstructions: "", wifiSsid: "", hasLockCode: false, hasWifiPassword: false,
  wifiSuggestion: { ssid: "Rede", password: "senha" }, ...extra,
});
const srcs = () => Array.from(document.body.querySelectorAll("img")).map((i) => i.getAttribute("src")).filter((s) => s?.startsWith("https://img/"));
let seq = 0;
let T = "";
const P = (n: string | number) => `${T}p${n}`;
function mount(raw: string[], open = true) {
  T = `t${++seq}`;
  const ids = raw.map((i) => `${T}${i}`);
  h.props = ids.map((id) => prop(id, `Casa ${id}`));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const ui = (o: boolean, p = ids) => (
    <QueryClientProvider client={qc}>
      <QuickCredentialsDialog open={o} onOpenChange={() => {}} propertyIds={p} />
    </QueryClientProvider>
  );
  return { ...render(ui(open)), ui };
}

afterEach(() => {
  cleanup();
  serverCalls.length = 0;
  h.saved = [];
  coversMode = "ok";
});

describe("Credenciais rápidas: fotos dos imóveis", () => {
  it("O-UI-1 fechada não pede capas", async () => {
    mount(["p1", "p2"], false);
    await act(async () => { await Promise.resolve(); });
    expect(serverCalls).toHaveLength(0);
  });

  it("O-UI-2 aberta: UM pedido com ids únicos e ordenados e cada foto no seu cartão", async () => {
    mount(["p2", "p1"]);
    await waitFor(() => expect(srcs()).toContain(`https://img/${P(1)}.jpg`));
    expect(srcs()).toContain(`https://img/${P(2)}.jpg`);
    expect(serverCalls).toHaveLength(1);
    expect(serverCalls[0]).toEqual([P(1), P(2)]);
  });

  it("O-UI-11 resposta fora de ordem associa a foto pelo id", async () => {
    coversMode = "reverse";
    mount(["p1", "p2"]);
    await waitFor(() => expect(srcs().length).toBe(2));
    const dialog = await screen.findByRole("dialog");
    const card = (name: string) => within(dialog).getByText(name).closest("div[class]")!.parentElement!.parentElement!;
    expect(card(`Casa ${P(1)}`).querySelector("img")?.getAttribute("src")).toBe(`https://img/${P(1)}.jpg`);
  });

  it.each(["fail", "none", "bad"] as const)("O-UI-10/15 capas '%s': a janela segue funcional, com ícone no lugar da foto, e salva", async (mode) => {
    coversMode = mode;
    mount(["p1"]);
    const dialog = await screen.findByRole("dialog");
    await within(dialog).findByText(`Casa ${P(1)}`);
    await waitFor(() => expect(serverCalls.length).toBeGreaterThan(0));
    expect(srcs().filter(Boolean)).toHaveLength(0);
    fireEvent.change(within(dialog).getByLabelText("Código da Porta"), { target: { value: "4821" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar Credenciais" }));
    await waitFor(() => expect(h.saved).toEqual([expect.objectContaining({ propertyId: P(1), lockCode: "4821" })]));
  });

  it("O-UI-5 mais de 50 imóveis: lotes de até 50 sem id repetido", async () => {
    mount(Array.from({ length: 120 }, (_, i) => `p${String(i).padStart(3, "0")}`));
    await waitFor(() => expect(serverCalls.flat().length).toBe(120));
    expect(Math.max(...serverCalls.map((c) => c.length))).toBeLessThanOrEqual(50);
    expect(new Set(serverCalls.flat()).size).toBe(120);
  });

  it("O-UI-6 novo render com o mesmo conjunto não pede de novo", async () => {
    const { rerender, ui } = mount(["p1", "p2"]);
    await waitFor(() => expect(serverCalls).toHaveLength(1));
    rerender(ui(true));
    await act(async () => { await Promise.resolve(); });
    expect(serverCalls).toHaveLength(1);
  });

  it("O-UI-13/14 fechar e reabrir com outro conjunto não mostra a foto do conjunto anterior", async () => {
    const { rerender, ui } = mount(["p1"]);
    await waitFor(() => expect(srcs()).toContain(`https://img/${P(1)}.jpg`));
    rerender(ui(false));
    h.props = [prop(P(9), `Casa ${P(9)}`)];
    rerender(ui(true, [P(9)]));
    await screen.findByText(`Casa ${P(9)}`);
    expect(srcs()).not.toContain(`https://img/${P(1)}.jpg`);
    await waitFor(() => expect(srcs()).toContain(`https://img/${P(9)}.jpg`));
  });
});
