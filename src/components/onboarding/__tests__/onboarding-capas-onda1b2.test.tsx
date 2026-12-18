// @vitest-environment jsdom
/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/** H5.2 Onda 1b-2: miniaturas do onboarding (L12 lista, L13 acesso, L18 pendências) com o hook real e getPropertyCovers simulado. */
const serverCalls: string[][] = [];
type Mode = "ok" | "fail" | "none" | "bad";
let mode: Mode = "ok";
const DATA = vi.hoisted(() => ({ setup: [] as any[], pending: [] as any[], access: {} as any }));
const COVERS_FN = vi.hoisted(() => Symbol("covers"));
vi.mock("@/lib/property-covers.functions", () => ({ getPropertyCovers: COVERS_FN }));
vi.mock("@/lib/auth-user-sync", () => ({ currentAuthUserIdSync: () => "u1" }));
vi.mock("@/lib/active-account-sync", () => ({ activeAccountIdSync: () => null }));
vi.mock("@/hooks/useImpersonation", () => ({ useImpersonation: () => ({ impersonation: null }) }));
vi.mock("@/lib/onboarding.functions", () => ({ listSetupItems: "o:list", getAccessSetup: "o:access", saveAccessSetup: "o:save" }));
vi.mock("@/lib/billing/billing.functions", () => ({ activateProperties: "b:act" }));
vi.mock("@/lib/properties.functions", () => ({ bulkUpdateProperties: "p:bulk" }));
vi.mock("@/lib/stakeholders.functions", () => ({ linkPropertyToProvider: "s:link", listNearbyProviders: "s:near" }));
vi.mock("@/lib/channex-full-connect.functions", () => ({ getPendingFullConnections: "f:pending", confirmFullConnectionFn: "f:confirm", importIcalBlocksFn: "f:ical" }));
vi.mock("@/components/stakeholders/useUnsyncedProperties", () => ({ useUnsyncedProperties: () => ({ perm: { allowed: true }, q: { isLoading: false } }) }));
vi.mock("@/lib/window-restore", async () => {
  const { useState } = await import("react");
  return { useRestorableState: (_k: unknown, initial: unknown) => useState(initial) };
});
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => {
    if (fn === COVERS_FN) {
      return async ({ data }: { data: { propertyIds: string[] } }) => {
        serverCalls.push(data.propertyIds);
        if (mode === "fail") throw new Error("capas fora do ar");
        const exp = new Date(Date.now() + 15 * 60_000).toISOString();
        return data.propertyIds.map((id) => ({
          propertyId: id,
          cover: mode === "none" ? null : { url: mode === "bad" ? "" : `https://img/${id}.jpg`, kind: "signed", expiresAt: exp },
          alternatives: [],
        }));
      };
    }
    if (fn === "o:list") return async () => ({ items: DATA.setup });
    if (fn === "o:access") return async () => DATA.access;
    if (fn === "f:pending") return async () => ({ items: DATA.pending, apiKey: null });
    return async () => ({ ok: true });
  },
}));

import { StepConfigurar } from "@/components/onboarding/StepConfigurar";
import { FullConnectGate } from "@/components/stakeholders/FullConnectGate";

let seq = 0;
let T = "";
const id = (n: string) => `${T}${n}`;
const imgs = () => Array.from(document.body.querySelectorAll("img")).map((i) => i.getAttribute("src")).filter((s) => s?.startsWith("https://img/"));
const setupItem = (pid: string, name: string) => ({
  id: pid, name, city: null, ownerName: null, slug: null, activated: false, checkinTime: null, checkoutTime: null,
  checklist: { horarios: false, acesso: false, limpeza: false, precos: null, guia: false }, done: 0, total: 4, ready: false,
});
const pend = (pid: string, name: string) => ({ propertyId: pid, propertyName: name, listingId: "L" + pid, unitCode: "U" + pid, error: null, ownerName: null, ownerPhone: null, ownerPhoneCountry: null });
function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const el = (u: React.ReactElement) => <QueryClientProvider client={qc}>{u}</QueryClientProvider>;
  return { el, ...render(el(ui)) };
}
function fresh() {
  T = `t${++seq}`;
}

afterEach(() => {
  cleanup();
  serverCalls.length = 0;
  mode = "ok";
});

describe("Configuração dos imóveis (L12): miniaturas pelo servidor", () => {
  it("O-UI-1/2 um pedido com ids únicos e ordenados; cada miniatura com o id certo", async () => {
    fresh();
    DATA.setup = [setupItem(id("b"), "Casa B"), setupItem(id("a"), "Casa A"), setupItem(id("b"), "Casa B2")];
    wrap(<StepConfigurar onActivated={() => {}} />);
    await waitFor(() => expect(imgs()).toContain(`https://img/${id("a")}.jpg`));
    expect(serverCalls).toEqual([[id("a"), id("b")]]);
    expect(imgs()).toContain(`https://img/${id("b")}.jpg`);
  });

  it.each(["fail", "none", "bad"] as const)("O-UI-3/4/7 capas '%s': miniatura padrão e o card continua clicável", async (m) => {
    fresh();
    mode = m;
    DATA.setup = [setupItem(id("a"), "Casa A"), setupItem(id("x"), "Casa X")];
    wrap(<StepConfigurar onActivated={() => {}} />);
    await screen.findByRole("button", { name: /Configurar Casa A/ });
    await waitFor(() => expect(serverCalls.length).toBeGreaterThan(0));
    await act(async () => { await new Promise((r) => setTimeout(r, 80)); });
    expect(imgs()).toHaveLength(0);
    expect(screen.getByRole("button", { name: /Configurar Casa A/ })).toBeTruthy();
  });

  it("O-UI-5 outra lista não herda foto", async () => {
    fresh();
    DATA.setup = [setupItem(id("a"), "Casa A"), setupItem(id("x"), "Casa X")];
    const first = wrap(<StepConfigurar onActivated={() => {}} />);
    await waitFor(() => expect(imgs()).toContain(`https://img/${id("a")}.jpg`));
    first.unmount();
    fresh();
    mode = "none";
    DATA.setup = [setupItem(id("z"), "Casa Z"), setupItem(id("y"), "Casa Y")];
    wrap(<StepConfigurar onActivated={() => {}} />);
    await screen.findByRole("button", { name: /Configurar Casa Z/ });
    await act(async () => { await new Promise((r) => setTimeout(r, 80)); });
    expect(imgs()).toHaveLength(0);
  });

  it.each([true, false])("O-LEI-4 acesso (L13) com foto própria=%s: miniatura só quando o imóvel tem foto principal própria", async (own) => {
    fresh();
    DATA.setup = [setupItem(id("a"), "Casa A"), setupItem(id("x"), "Casa X")];
    DATA.access = {
      id: id("a"), name: "Casa A", city: null, ownerName: null, hasOwnHero: own, method: "fechadura_digital", methodFromAirbnb: false,
      checkinInstructions: "", wifiSsid: "", wifiPassword: "", hasLockCode: false, hasGateCode: false, hasWifiPassword: false,
      lockCode: "", gateCode: "", checkinTime: null, checkoutTime: null,
    };
    wrap(<StepConfigurar onActivated={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: /Configurar Casa A/ }));
    await screen.findByText(/Como o hóspede entra/);
    await act(async () => { await new Promise((r) => setTimeout(r, 120)); });
    if (own) expect(imgs()).toContain(`https://img/${id("a")}.jpg`);
    else expect(imgs()).toHaveLength(0);
  });
});

describe("Finalize a ativação (L18): miniaturas pelo servidor", () => {
  it("O-UI-1/2 um pedido com ids únicos e ordenados; foto do id certo", async () => {
    fresh();
    DATA.pending = [pend(id("b"), "Casa B"), pend(id("a"), "Casa A")];
    wrap(<FullConnectGate />);
    await waitFor(() => expect(imgs()).toContain(`https://img/${id("a")}.jpg`));
    expect(serverCalls).toEqual([[id("a"), id("b")]]);
  });

  it.each(["fail", "none", "bad"] as const)("O-UI-3/4/7 capas '%s': sem foto e o botão de conectar segue", async (m) => {
    fresh();
    mode = m;
    DATA.pending = [pend(id("a"), "Casa A")];
    wrap(<FullConnectGate />);
    expect(await screen.findByRole("button", { name: /^Já conectei$/ })).toBeTruthy();
    await waitFor(() => expect(serverCalls.length).toBeGreaterThan(0));
    await act(async () => { await new Promise((r) => setTimeout(r, 80)); });
    expect(imgs()).toHaveLength(0);
  });
});
