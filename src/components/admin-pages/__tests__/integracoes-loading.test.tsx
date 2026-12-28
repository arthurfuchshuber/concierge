// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const { resolvers, deferred } = vi.hoisted(() => {
  const resolvers: Record<string, (v: unknown) => void> = {};
  const deferred = (k: string) => () => new Promise((res) => { resolvers[k] = res as (v: unknown) => void; });
  return { resolvers, deferred };
});

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/stakeholders.functions", () => ({ listStakeholders: vi.fn(async () => ({ rows: [] })) }));
vi.mock("@/lib/btg.functions", () => ({ getMyBtgConfig: async () => ({ available: { sandbox: true, production: true }, connected: false, needsReconnect: false, environment: "production", cnpj: null, accounts: [], webhookActive: false, lastSyncAt: null }), startBtgConnection: vi.fn(), activateBtgWebhook: vi.fn(), syncBtgBankData: vi.fn(), disconnectBtg: vi.fn(), listBtgMovements: vi.fn(), listBtgReservations: vi.fn(), createBtgCharge: vi.fn(), extendBtgChargeDueDate: vi.fn(), cancelBtgCharge: vi.fn(), refundBtgPix: vi.fn(), createBtgTransfer: vi.fn(), lookupBtgBill: vi.fn(), checkBtgMovement: vi.fn() }));
vi.mock("@/lib/properties.functions", () => ({ listMyPropertiesBrief: vi.fn(async () => []) }));
vi.mock("@/lib/asaas.functions", () => ({ getMyAsaasConfig: async () => ({ connected: false, hasOwnKey: false, webhookActive: false, lastEventAt: null }), listAsaasMovements: vi.fn(), createAsaasCharge: vi.fn(), createAsaasTransfer: vi.fn(), cancelAsaasCharge: vi.fn(), checkAsaasMovement: vi.fn(), saveMyAsaasConfig: vi.fn() }));
vi.mock("@/components/admin-pages/FiscalPanel", () => ({ FiscalPanel: () => null, FISCAL_STATUS_KEY: ["fiscal-status"] }));
vi.mock("@/lib/fiscal/fiscal.functions", () => ({ fiscalStatus: "fiscalStatus" }));
vi.mock("@/lib/channex.functions", () => ({ getChannexStatus: "getChannexStatus" }));
vi.mock("@/lib/clicksign.functions", () => ({ getMyClicksignConfig: deferred("cs") }));
vi.mock("@/lib/google-calendar.functions", () => ({ getMyGoogleCalendarStatus: deferred("gcal") }));
vi.mock("@/lib/malvo.functions", () => ({
  listBankConnections: () => Promise.resolve({ items: [], accounts: [], transactions: 0 }),
  getBankConnectToken: vi.fn(),
  syncBankConnection: vi.fn(),
  disconnectBank: vi.fn(),
}));
vi.mock("@/lib/api-keys.functions", () => ({ listApiKeys: () => Promise.resolve({ keys: [], properties: [] }) }));
vi.mock("@/components/admin-pages/ApiKeysPanel", () => ({ ApiKeysPanel: () => null, API_KEYS_QUERY_KEY: ["api-keys"] }));
vi.mock("@/hooks/useImpersonation", () => ({ useImpersonation: () => ({ impersonation: null }) }));
vi.mock("@/hooks/useMyPermissions", () => ({ useMyPermissions: () => ({ isOwner: true, can: () => true, loading: false }) }));
vi.mock("@/lib/integrations-status.functions", () => ({ getAccountIntegrationsStatus: () => Promise.resolve({ airbnb_ai: false, clicksign: false, gcal: false, bancos: false, asaas: false, btg: false, fiscal: false }) }));
vi.mock("@/hooks/useIsAdmin", () => ({ useIsAdmin: () => ({ isAdmin: false }) }));
vi.mock("@/components/admin-pages/ClicksignPanel", () => ({ ClicksignPanel: () => null }));
vi.mock("@/components/admin-pages/GoogleCalendarPanel", () => ({ GoogleCalendarPanel: () => null }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { IntegracoesPage, useIntegrationStatusQueries } from "../IntegracoesPage";

function renderPage() {
  const qc = new QueryClient();
  return { qc, ...render(<QueryClientProvider client={qc}><IntegracoesPage /></QueryClientProvider>) };
}

describe("IntegracoesPage — sem flash de cards desconectados", () => {
  beforeEach(() => { cleanup(); for (const k of Object.keys(resolvers)) delete resolvers[k]; });

  it("na primeira carga mostra só skeletons: sem 'Conectar', sem 'Não conectada', sem faixa verde", () => {
    const { container } = renderPage();
    expect(screen.getAllByTestId("integration-skeleton").length).toBeGreaterThan(0);
    expect(screen.queryByText("Conectar")).toBeNull();
    expect(screen.queryByText("Não conectada")).toBeNull();
    expect(container.querySelector(".bg-success")).toBeNull();
  });

  it("skeleton mobile usa a mesma casca e altura h-[128px]", () => {
    renderPage();
    const sk = screen.getAllByTestId("integration-skeleton").find((e) => e.className.includes("h-[128px]"))!;
    for (const c of ["h-[128px]", "rounded-[12px]", "border-border/70", "bg-card", "py-3.5", "pl-[17px]", "pr-3.5"]) {
      expect(sk.className).toContain(c);
    }
  });

  it("ao responder, vira card ativo com 'Gerenciar' e faixa verde; inativos mostram 'Conectar'", async () => {
    const { container } = renderPage();
    resolvers.cs({ hasToken: true });
    resolvers.gcal({ connected: false });
    await waitFor(() => expect(screen.queryAllByTestId("integration-skeleton")).toHaveLength(0));
    expect(screen.getAllByText("Gerenciar").length).toBeGreaterThan(0);
    expect(container.querySelector(".bg-success.edge-bar-b")).not.toBeNull();
    expect(screen.getAllByText("Conectar").length).toBeGreaterThan(0);
  });

  it("BTG fica por último como 'Em breve': botão apagado, sem 'Conectar' e sem abrir janela", async () => {
    renderPage();
    resolvers.cs({ hasToken: false });
    resolvers.gcal({ connected: false });
    const soon = (await screen.findByRole("button", { name: "Em breve" })).closest("button")!;
    const card = soon.closest(".bg-card")!;
    expect(card.textContent).toContain("BTG Pactual Empresas");
    expect(card.textContent).not.toContain("Conectar");
    expect(card.parentElement!.lastElementChild).toBe(card);
    expect(soon.disabled).toBe(true);
    soon.click();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("pré-carregada pelo Administrativo: ao abrir a aba já mostra os cards, sem skeleton", async () => {
    const qc = new QueryClient();
    function Prefetch() {
      useIntegrationStatusQueries();
      return null;
    }
    render(<QueryClientProvider client={qc}><Prefetch /></QueryClientProvider>);
    await waitFor(() => expect(resolvers.gcal).toBeDefined());
    resolvers.cs({ hasToken: true });
    resolvers.gcal({ connected: false });
    await waitFor(() => expect(qc.getQueryData(["gcal-status", null])).toBeDefined());
    cleanup();
    render(<QueryClientProvider client={qc}><IntegracoesPage /></QueryClientProvider>);
    expect(screen.queryAllByTestId("integration-skeleton")).toHaveLength(0);
    expect(screen.getAllByText("Gerenciar").length).toBeGreaterThan(0);
  });
});
