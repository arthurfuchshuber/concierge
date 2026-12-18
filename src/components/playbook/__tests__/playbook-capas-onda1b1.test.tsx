// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/** H5.2 Onda 1b-1: capa do cabeçalho do Dossiê (L14) com o hook real e getPropertyCovers simulado. */
const serverCalls: string[][] = [];
type Mode = "ok" | "fail" | "none" | "bad" | "badMain";
let mode: Mode = "ok";
const COVERS_FN = vi.hoisted(() => Symbol("covers"));
const GATE = vi.hoisted(() => ({ hold: null as null | Promise<void> }));
const SAVED = vi.hoisted(() => ({ rows: [] as unknown[] }));
vi.mock("@/lib/property-covers.functions", () => ({ getPropertyCovers: COVERS_FN }));
vi.mock("@/lib/auth-user-sync", () => ({ currentAuthUserIdSync: () => "u1" }));
vi.mock("@/lib/active-account-sync", () => ({ activeAccountIdSync: () => null }));
vi.mock("@/hooks/useImpersonation", () => ({ useImpersonation: () => ({ impersonation: null }) }));
vi.mock("@/lib/listing-writeback.functions", () => ({ pushListingSettingsFn: vi.fn(async () => ({ ok: true, sent: [], errors: [] })) }));
vi.mock("@/lib/playbook.functions", () => ({
  getPlaybook: async ({ data }: { data: { propertyId: string } }) => ({
    propertyId: data.propertyId,
    propertyName: "Casa Charmosa",
    owner: { name: "Anfitrião Exemplo", phone: null, country: null },
    source: {
      property: { name: "Casa Charmosa", gate_code: "9999", maps_url: "https://maps.app.goo.gl/x", short_description: "Espaço inteiro: casa", city: "Foz do Iguaçu" },
      faqs: [], checkout: [], emergency: [], manuals: [], providers: [], entries: [],
    },
  }),
  savePlaybookRow: async (a: unknown) => { SAVED.rows.push(a); return { ok: true }; },
  deletePlaybookRow: vi.fn(),
  savePlaybookNote: vi.fn(),
  savePlaybookAudience: vi.fn(async () => ({ ok: true })),
  savePlaybookParts: vi.fn(async () => ({ ok: true })),
  addPlaybookRow: vi.fn(),
  listBulkTargets: vi.fn(async () => []),
  bulkUpdatePlaybookEntries: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => {
    if (fn === COVERS_FN) {
      return async ({ data }: { data: { propertyIds: string[] } }) => {
        serverCalls.push(data.propertyIds);
        if (GATE.hold && data.propertyIds[0].endsWith("slow")) await GATE.hold;
        if (mode === "fail") throw new Error("capas fora do ar");
        const exp = new Date(Date.now() + 15 * 60_000).toISOString();
        return data.propertyIds.map((id) => ({
          propertyId: id,
          cover: mode === "none" ? null : { url: mode === "bad" || mode === "badMain" ? "" : `https://img/${id}.jpg`, kind: "signed", expiresAt: exp },
          alternatives: mode === "badMain" ? [{ url: `https://img/${id}-alt.jpg`, kind: "signed", expiresAt: exp }] : [],
        }));
      };
    }
    return fn;
  },
}));

import { PlaybookPage } from "@/components/playbook/PlaybookPage";

let seq = 0;
const imgs = () => Array.from(document.body.querySelectorAll("img")).map((i) => i.getAttribute("src")).filter((s) => s?.startsWith("https://img/"));
function mount(id: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const ui = (pid: string) => (
    <QueryClientProvider client={qc}>
      <PlaybookPage propertyId={pid} />
    </QueryClientProvider>
  );
  return { ui, ...render(ui(id)) };
}
const pid = () => `pb${++seq}`;

afterEach(() => {
  cleanup();
  serverCalls.length = 0;
  SAVED.rows.length = 0;
  mode = "ok";
});

describe("Dossiê: foto do imóvel pelo servidor", () => {
  it("O-UI-1/2 um único pedido com o id do imóvel e a foto no cabeçalho", async () => {
    const id = pid();
    mount(id);
    await waitFor(() => expect(imgs()).toContain(`https://img/${id}.jpg`));
    expect(serverCalls).toEqual([[id]]);
  });

  it("O-UI-5 principal inválida e alternativa válida: mostra a alternativa", async () => {
    mode = "badMain";
    const id = pid();
    mount(id);
    await waitFor(() => expect(imgs()).toContain(`https://img/${id}-alt.jpg`));
  });

  it.each(["fail", "none", "bad"] as const)("O-UI-3/4 capas '%s': sem foto e o Dossiê segue funcional", async (m) => {
    mode = m;
    mount(pid());
    expect(await screen.findByText("Anfitrião Exemplo")).toBeTruthy();
    await waitFor(() => expect(serverCalls.length).toBeGreaterThan(0));
    await act(async () => { await new Promise((r) => setTimeout(r, 100)); });
    expect(imgs()).toHaveLength(0);
    fireEvent.click(screen.getAllByRole("button", { name: /\d+ campos$/ })[0]);
    expect(screen.getByText("Link do mapa")).toBeTruthy();
  });

  it("O-UI-6 outro imóvel não herda a foto do anterior", async () => {
    const a = pid();
    const b = pid();
    const { rerender, ui } = mount(a);
    await waitFor(() => expect(imgs()).toContain(`https://img/${a}.jpg`));
    rerender(ui(b));
    await waitFor(() => expect(imgs()).toContain(`https://img/${b}.jpg`));
    expect(imgs()).not.toContain(`https://img/${a}.jpg`);
  });

  it("O-UI-8 resposta lenta do imóvel anterior não aparece no novo Dossiê (corrida)", async () => {
    let release: () => void = () => {};
    GATE.hold = new Promise<void>((r) => { release = r; });
    const a = `${pid()}slow`;
    const b = pid();
    const { rerender, ui } = mount(a);
    await waitFor(() => expect(serverCalls).toContainEqual([a]));
    rerender(ui(b));
    await waitFor(() => expect(imgs()).toContain(`https://img/${b}.jpg`));
    await act(async () => { release(); await new Promise((r) => setTimeout(r, 50)); });
    GATE.hold = null;
    expect(imgs()).toEqual([`https://img/${b}.jpg`]);
  });

  it("O-UI-9 foto que falha ao carregar (principal e alternativas) termina sem foto e sem novo pedido", async () => {
    mode = "badMain";
    const id = pid();
    mount(id);
    const img = await waitFor(() => {
      const el = document.body.querySelector(`img[src="https://img/${id}-alt.jpg"]`);
      expect(el).toBeTruthy();
      return el as HTMLImageElement;
    });
    await act(async () => { fireEvent.error(img); await new Promise((r) => setTimeout(r, 50)); });
    expect(serverCalls).toHaveLength(1);
    expect(screen.getByText("Anfitrião Exemplo")).toBeTruthy();
  });
});
