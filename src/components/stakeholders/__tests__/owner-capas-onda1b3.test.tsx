// @vitest-environment jsdom
/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/** H5.2 Onda 1b-3: fotos das telas do proprietário (L4/L5) com o hook real e getPropertyCovers simulado. */
const serverCalls: string[][] = [];
type Mode = "ok" | "fail" | "none" | "bad" | "badMain";
let mode: Mode = "ok";
const GATE = vi.hoisted(() => ({ hold: null as null | Promise<void> }));
const LISTINGS = vi.hoisted(() => ({ list: [] as any[] }));
const COVERS_FN = vi.hoisted(() => Symbol("covers"));
vi.mock("@/lib/property-covers.functions", () => ({ getPropertyCovers: COVERS_FN }));
vi.mock("@/lib/auth-user-sync", () => ({ currentAuthUserIdSync: () => "u1" }));
vi.mock("@/lib/active-account-sync", () => ({ activeAccountIdSync: () => null }));
vi.mock("@/hooks/useImpersonation", () => ({ useImpersonation: () => ({ impersonation: null }) }));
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
          alternatives: mode === "badMain" ? [{ url: `https://img/${id}-alt.jpg`, kind: "signed", expiresAt: exp }] : [],
        }));
      };
    }
    if (fn === "a:list") return async () => ({ connected: true, listings: LISTINGS.list });
    return async () => ({ ok: true });
  },
}));

import { OwnerPropertiesPanel, ReimportWindow } from "@/components/stakeholders/OwnerPropertiesPanel";
import { PropertyInfoDialog } from "@/components/stakeholders/PropertyInfoDialog";
import { PropertyInstructionsDialog } from "@/components/stakeholders/PropertyInstructionsDialog";

let seq = 0;
let T = "";
const id = (n: string) => `${T}${n}`;
const fresh = () => { T = `t${++seq}`; };
const imgs = () => Array.from(document.body.querySelectorAll("img")).map((i) => i.getAttribute("src")).filter((s) => s?.startsWith("https://img/") || s?.startsWith("https://ext/"));
const prop = (pid: string, name: string) => ({ id: pid, name, slug: pid, published: false, city: "Foz", state: "PR", owner_contact_id: "o1" });
const owner = { name: "Dono", phone: null, phone_country: null };
function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const el = (u: React.ReactElement) => <QueryClientProvider client={qc}>{u}</QueryClientProvider>;
  return { el, ...render(el(ui)) };
}
const panel = (props: any[], acct: any[] = props) => (
  <OwnerPropertiesPanel
    properties={props} accountProperties={acct} connections={[]} ownersById={{}} ownerId="o1" owner={owner}
    busy={false} otherOwners={undefined} onOpen={() => {}} onTransfer={() => {}} onChanged={() => {}}
  />
);

afterEach(() => {
  cleanup();
  serverCalls.length = 0;
  mode = "ok";
  GATE.hold = null;
});

describe("Painel de imóveis do proprietário: fotos pelo servidor", () => {
  it("O-UI-1/2 um pedido com ids únicos e ordenados; cada cartão com a foto do id certo", async () => {
    fresh();
    wrap(panel([prop(id("b"), "Casa B"), prop(id("a"), "Casa A")]));
    await waitFor(() => expect(imgs()).toContain(`https://img/${id("a")}.jpg`));
    expect(imgs()).toContain(`https://img/${id("b")}.jpg`);
    expect(serverCalls).toEqual([[id("a"), id("b")]]);
  });

  it("O-UI-3 janela de ativar anúncio mostra a foto do imóvel confirmado (e ativar segue funcionando)", async () => {
    fresh();
    wrap(panel([prop(id("a"), "Casa A")]));
    await waitFor(() => expect(imgs()).toContain(`https://img/${id("a")}.jpg`));
    const before = imgs().length;
    fireEvent.click(screen.getByRole("button", { name: /Ações do imóvel Casa A/ }));
    fireEvent.click(await screen.findByRole("switch", { name: "Ativar anúncio" }));
    await screen.findByText("Ativar este anúncio?");
    expect(imgs().length).toBeGreaterThan(before);
    expect(screen.getByRole("button", { name: "Sim, ativar anúncio" })).toBeTruthy();
    // regressão: a janela de ativar usa o ícone de cadeado do lucide (sem ele a janela quebrava)
    expect(document.body.querySelector("svg.lucide-lock")).toBeTruthy();
  });

  it("O-UI-9 principal inválida usa a alternativa", async () => {
    fresh();
    mode = "badMain";
    wrap(panel([prop(id("a"), "Casa A")]));
    await waitFor(() => expect(imgs()).toContain(`https://img/${id("a")}-alt.jpg`));
  });

  it.each(["fail", "none", "bad"] as const)("O-UI-6 capas '%s': cartão sem foto e o menu de ações abre", async (m) => {
    fresh();
    mode = m;
    wrap(panel([prop(id("a"), "Casa A")]));
    const card = await screen.findByRole("button", { name: /Ações do imóvel Casa A/ });
    await waitFor(() => expect(serverCalls.length).toBeGreaterThan(0));
    await act(async () => { await new Promise((r) => setTimeout(r, 80)); });
    expect(imgs()).toHaveLength(0);
    fireEvent.click(card);
    expect(screen.getAllByText(/Casa A/).length).toBeGreaterThan(0);
  });

  it("O-UI-7 outra lista não herda a foto", async () => {
    fresh();
    const a = wrap(panel([prop(id("a"), "Casa A")]));
    await waitFor(() => expect(imgs()).toContain(`https://img/${id("a")}.jpg`));
    a.unmount();
    fresh();
    mode = "none";
    wrap(panel([prop(id("z"), "Casa Z")]));
    await screen.findByRole("button", { name: /Ações do imóvel Casa Z/ });
    await act(async () => { await new Promise((r) => setTimeout(r, 80)); });
    expect(imgs()).toHaveLength(0);
  });

  it("O-UI-8 resposta lenta da lista anterior não aparece depois da troca", async () => {
    fresh();
    let release: () => void = () => {};
    GATE.hold = new Promise<void>((r) => { release = r; });
    const slow = id("aslow");
    const next = id("b");
    const w = wrap(panel([prop(slow, "Casa A")]));
    await waitFor(() => expect(serverCalls).toContainEqual([slow]));
    w.rerender(w.el(panel([prop(next, "Casa B")])));
    await waitFor(() => expect(imgs()).toContain(`https://img/${next}.jpg`));
    await act(async () => { release(); await new Promise((r) => setTimeout(r, 50)); });
    expect(imgs()).toEqual([`https://img/${next}.jpg`]);
  });
});

describe("Importação do Airbnb (:764): ordem atual preservada", () => {
  const lst = (over: any) => ({ city: null, channelId: "c", paused: false, notFound: false, ownerName: null, ownerPhone: null, ownerPhoneCountry: null, ...over });
  it("O-UI-4 imóvel importado: fotos do imóvel e depois a externa; anúncio novo: só a externa", async () => {
    fresh();
    LISTINGS.list = [
      lst({ listingId: "OLD", title: "Casa Charmosa", imported: true, propertyId: id("a"), externalImageUrl: "https://ext/old.jpg" }),
      lst({ listingId: "NEW", title: "Studio Novo", imported: false, propertyId: null, externalImageUrl: "https://ext/new.jpg" }),
    ];
    const props = [prop(id("a"), "Casa Charmosa")];
    wrap(<ReimportWindow open onClose={() => {}} accountProperties={props as any} ownersById={{}} owner={owner} ownerId="o1" onImported={() => {}} />);
    await waitFor(() => expect(imgs()).toContain(`https://img/${id("a")}.jpg`));
    expect(serverCalls).toEqual([[id("a")]]);
    const srcs = imgs();
    expect(srcs.indexOf(`https://img/${id("a")}.jpg`)).toBeLessThan(srcs.length);
    // a externa do anúncio novo continua aparecendo, e nunca é pedida ao servidor
    await waitFor(() => expect(imgs()).toContain("https://ext/new.jpg"));
    expect(serverCalls.flat()).not.toContain("NEW");
  });

  it("O-UI-4b janela fechada não pede capas", async () => {
    fresh();
    LISTINGS.list = [];
    wrap(<ReimportWindow open={false} onClose={() => {}} accountProperties={[prop(id("a"), "X")] as any} ownersById={{}} owner={owner} ownerId="o1" onImported={() => {}} />);
    await act(async () => { await new Promise((r) => setTimeout(r, 80)); });
    expect(serverCalls).toHaveLength(0);
  });
});

describe("Painel e janela de reimportar compartilham a mesma consulta de capas", () => {
  it("abrir e fechar a janela de reimportar enquanto as capas do painel carregam não derruba a foto do painel", async () => {
    fresh();
    let release: () => void = () => {};
    GATE.hold = new Promise<void>((r) => { release = r; });
    const pid = id("aslow");
    LISTINGS.list = [{ city: null, channelId: "c", paused: false, notFound: false, ownerName: null, ownerPhone: null, ownerPhoneCountry: null, listingId: "OLD", title: "Casa A", imported: true, propertyId: pid, externalImageUrl: null }];
    const props = [prop(pid, "Casa A")];
    const harness = (open: boolean) => (
      <>
        {panel(props)}
        <ReimportWindow open={open} onClose={() => {}} accountProperties={props as any} ownersById={{}} owner={owner} ownerId="o1" onImported={() => {}} />
      </>
    );
    const w = wrap(harness(false));
    await waitFor(() => expect(serverCalls).toContainEqual([pid]));
    w.rerender(w.el(harness(true)));
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    w.rerender(w.el(harness(false)));
    await act(async () => { release(); await new Promise((r) => setTimeout(r, 120)); });
    expect(imgs()).toContain(`https://img/${pid}.jpg`);
  });
});

describe("Diálogos recebem as fotos do pai", () => {
  const p = { id: "p1", name: "Casa A", slug: "casa-a", checkin_time: "15:00", checkin_instructions: "x" } as any;
  it("O-UI-5 informações e instruções mostram a capa recebida; sem fotos, sem erro", () => {
    const a = render(<PropertyInfoDialog property={p} coverUrls={["https://img/dlg1.jpg"]} ownerName="Dono" onOpenChange={() => {}} />);
    expect(imgs()).toContain("https://img/dlg1.jpg");
    a.unmount();
    render(<PropertyInstructionsDialog property={p} kind="checkin" coverUrls={["https://img/dlg2.jpg"]} onOpenChange={() => {}} />);
    expect(imgs()).toContain("https://img/dlg2.jpg");
    cleanup();
    render(<PropertyInfoDialog property={p} ownerName="Dono" onOpenChange={() => {}} />);
    expect(imgs()).toHaveLength(0);
  });
});
