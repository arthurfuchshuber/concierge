// @vitest-environment jsdom
/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/** H5.2 Onda 1b-4: fotos da sincronização/importação do Airbnb (L16/L17) com o hook real e getPropertyCovers simulado. */
const serverCalls: string[][] = [];
type Mode = "ok" | "fail" | "none" | "bad" | "badMain" | "goodAlt";
let mode: Mode = "ok";
const GATE = vi.hoisted(() => ({ hold: null as null | Promise<void> }));
const LISTINGS = vi.hoisted(() => ({ list: [] as any[] }));
const STATE = vi.hoisted(() => ({ hook: { perm: { allowed: true, loading: false }, q: { data: undefined as unknown, isLoading: false, isFetching: false, refetch: () => undefined } } }));
const COVERS_FN = vi.hoisted(() => Symbol("covers"));
vi.mock("@/lib/property-covers.functions", () => ({ getPropertyCovers: COVERS_FN }));
vi.mock("@/lib/auth-user-sync", () => ({ currentAuthUserIdSync: () => "u1" }));
vi.mock("@/lib/active-account-sync", () => ({ activeAccountIdSync: () => null }));
vi.mock("@/hooks/useImpersonation", () => ({ useImpersonation: () => ({ impersonation: null }) }));
vi.mock("../useUnsyncedProperties", () => ({ useUnsyncedProperties: () => STATE.hook }));
vi.mock("../AirbnbAccountFlow", () => ({ AirbnbAccountFlow: () => null }));
vi.mock("@/components/PhoneActionButton", () => ({ PhoneActionButton: () => null }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: any) => <a>{children}</a> }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/airbnb-account.functions", () => ({
  importAirbnbListings: "a:import", listAirbnbAccountListings: "a:list", listAirbnbAccounts: "a:accounts", setAirbnbListingActive: "a:active",
}));
vi.mock("@/lib/window-restore", async () => {
  const { useState } = await import("react");
  return { useRestorableState: (_k: unknown, initial: unknown) => useState(initial) };
});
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
          alternatives: mode === "badMain" || mode === "goodAlt" ? [{ url: `https://img/${id}-alt.jpg`, kind: "signed", expiresAt: exp }] : [],
        }));
      };
    }
    if (fn === "a:list") return async () => ({ connected: true, listings: LISTINGS.list });
    if (fn === "a:accounts") return async () => [];
    return async () => ({ ok: true });
  },
}));

import { SyncRequiredGate } from "../SyncRequiredGate";
import { ReimportWindow } from "../OwnerPropertiesPanel";

let seq = 0;
let T = "";
const id = (n: string) => `${T}${n}`;
const fresh = () => { T = `t${++seq}`; };
const imgs = () => Array.from(document.body.querySelectorAll("img")).map((i) => i.getAttribute("src")).filter((s) => s?.startsWith("https://img/") || s?.startsWith("https://ext/"));
const owner = { name: "Dono", phone: null, phone_country: null };
function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const el = (u: React.ReactElement) => <QueryClientProvider client={qc}>{u}</QueryClientProvider>;
  return { el, ...render(el(ui)) };
}
const prop = (pid: string, name: string) => ({ id: pid, name, city: null, ownerName: "Livia", ownerPhone: null, ownerPhoneCountry: null, address: null });
// Como no teste de boot: a janela abre quando a consulta compartilhada muda de "carregando" para "com dados".
function loadingGate() {
  STATE.hook = { perm: { allowed: true, loading: false }, q: { data: undefined, isLoading: true, isFetching: true, refetch: () => undefined } };
  return <SyncRequiredGate />;
}
function gate(props: any[]) {
  STATE.hook = { perm: { allowed: true, loading: false }, q: { data: { properties: props, availableListings: 2, blocking: true } as unknown, isLoading: false, isFetching: false, refetch: () => undefined } };
  return <SyncRequiredGate />;
}

async function openList() {
  const btn = await screen.findByRole("button", { name: /Imóveis pendentes/ });
  if (btn.getAttribute("aria-expanded") !== "true") fireEvent.click(btn);
}
function mountGate(props: any[]) {
  const w = wrap(loadingGate());
  w.rerender(w.el(gate(props)));
  return w;
}

afterEach(() => {
  cleanup();
  serverCalls.length = 0;
  mode = "ok";
  GATE.hold = null;
});

describe("Sincronize seus imóveis (L17): fotos pelo servidor", () => {
  it("O-UI-1/4 um pedido com ids únicos e ordenados; foto do id certo", async () => {
    fresh();
    mountGate([prop(id("b"), "Casa B"), prop(id("a"), "Casa A")]);
    await openList();
    await waitFor(() => expect(imgs()).toContain(`https://img/${id("a")}.jpg`));
    expect(imgs()).toContain(`https://img/${id("b")}.jpg`);
    expect(serverCalls).toEqual([[id("a"), id("b")]]);
  });

  it("principal inválida usa a alternativa", async () => {
    fresh();
    mode = "badMain";
    mountGate([prop(id("a"), "Casa A")]);
    await openList();
    await waitFor(() => expect(imgs()).toContain(`https://img/${id("a")}-alt.jpg`));
  });

  it("principal válida que falha ao carregar cai na alternativa", async () => {
    fresh();
    mode = "goodAlt";
    mountGate([prop(id("a"), "Casa A")]);
    await openList();
    await waitFor(() => expect(imgs()).toContain(`https://img/${id("a")}.jpg`));
    const main = Array.from(document.body.querySelectorAll("img")).find((i) => i.getAttribute("src") === `https://img/${id("a")}.jpg`)!;
    fireEvent.error(main);
    await waitFor(() => expect(imgs()).toContain(`https://img/${id("a")}-alt.jpg`));
  });

  it.each(["fail", "none", "bad"] as const)("O-UI-5 capas '%s': sem foto e a janela segue funcional", async (m) => {
    fresh();
    mode = m;
    mountGate([prop(id("a"), "Casa A")]);
    await openList();
    expect(await screen.findByText("Casa A")).toBeTruthy();
    await waitFor(() => expect(serverCalls.length).toBeGreaterThan(0));
    await act(async () => { await new Promise((r) => setTimeout(r, 80)); });
    expect(imgs()).toHaveLength(0);
    expect(screen.getByText("Sincronize seus imóveis")).toBeTruthy();
  });

  it("O-UI-7 resposta lenta da lista anterior não aparece depois da troca", async () => {
    fresh();
    let release: () => void = () => {};
    GATE.hold = new Promise<void>((r) => { release = r; });
    const slow = id("aslow");
    const next = id("b");
    const w = mountGate([prop(slow, "Casa A")]);
    await openList();
    await waitFor(() => expect(serverCalls).toContainEqual([slow]));
    w.rerender(w.el(gate([prop(next, "Casa B")])));
    await waitFor(() => expect(imgs()).toContain(`https://img/${next}.jpg`));
    await act(async () => { release(); await new Promise((r) => setTimeout(r, 50)); });
    expect(imgs()).toEqual([`https://img/${next}.jpg`]);
  });
});

describe("Anúncios do Airbnb (L16): foto do imóvel e foto externa", () => {
  const lst = (over: any) => ({ city: null, channelId: "c", paused: false, notFound: false, ownerName: null, ownerPhone: null, ownerPhoneCountry: null, ...over });
  const windowFor = (pid: string, ext: string) => {
    LISTINGS.list = [lst({ listingId: "OLD", title: "Casa Charmosa", imported: true, propertyId: pid, externalImageUrl: ext })];
    return <ReimportWindow open onClose={() => {}} accountProperties={[{ id: pid, name: "Casa Charmosa", slug: "c", published: false, city: null, state: null, owner_contact_id: "o1" }] as any} ownersById={{}} owner={owner} ownerId="o1" onImported={() => {}} />;
  };

  it("importado com capa do imóvel: mostra a do imóvel e NUNCA a externa", async () => {
    fresh();
    wrap(windowFor(id("a"), "https://ext/old1.jpg"));
    await waitFor(() => expect(imgs()).toContain(`https://img/${id("a")}.jpg`));
    expect(imgs()).not.toContain("https://ext/old1.jpg");
  });

  it("importado: enquanto o servidor não respondeu, sem foto externa; ao responder sem capa, a externa entra", async () => {
    fresh();
    let release: () => void = () => {};
    GATE.hold = new Promise<void>((r) => { release = r; });
    mode = "none";
    wrap(windowFor(id("aslow"), "https://ext/old2.jpg"));
    await screen.findByText("Casa Charmosa");
    await waitFor(() => expect(serverCalls.length).toBeGreaterThan(0));
    await act(async () => { await new Promise((r) => setTimeout(r, 80)); });
    expect(imgs()).toHaveLength(0);
    await act(async () => { release(); await new Promise((r) => setTimeout(r, 80)); });
    await waitFor(() => expect(imgs()).toContain("https://ext/old2.jpg"));
  });

  it("importado: falha global das capas = sem foto (a externa não representa o imóvel)", async () => {
    fresh();
    mode = "fail";
    wrap(windowFor(id("a"), "https://ext/old3.jpg"));
    await screen.findByText("Casa Charmosa");
    await waitFor(() => expect(serverCalls.length).toBeGreaterThan(0));
    await act(async () => { await new Promise((r) => setTimeout(r, 80)); });
    expect(imgs()).not.toContain("https://ext/old3.jpg");
  });

  it("anúncio sem imóvel: só a externa, que nunca é pedida ao servidor", async () => {
    fresh();
    LISTINGS.list = [lst({ listingId: "NEW", title: "Studio Novo", imported: false, propertyId: null, externalImageUrl: "https://ext/new.jpg" })];
    wrap(<ReimportWindow open onClose={() => {}} accountProperties={[] as any} ownersById={{}} owner={owner} ownerId="o1" onImported={() => {}} />);
    await waitFor(() => expect(imgs()).toContain("https://ext/new.jpg"));
    expect(serverCalls.flat()).not.toContain("NEW");
  });
});
