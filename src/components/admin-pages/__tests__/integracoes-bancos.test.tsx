// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, cleanup, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const { bankData, state } = vi.hoisted(() => ({
  state: { empty: false, impersonating: false, pf: { items: [], accounts: [], transactions: 0 } as { items: unknown[]; accounts: unknown[]; transactions: number } },
  bankData: {
    items: [
      { malvo_item_id: "btg", connector_name: "BTG Empresas", status: "UPDATED", environment: "PRODUCTION" },
      { malvo_item_id: "nu", connector_name: "Nubank Empresas", status: "UPDATED", environment: "PRODUCTION" },
      { malvo_item_id: "asaas", connector_name: "Asaas PJ", status: "UPDATED", environment: "asaas_api" },
    ],
    accounts: [
      { malvo_account_id: "1", malvo_item_id: "btg", type: "BANK", subtype: "CHECKING_ACCOUNT", number: "0050/00877408-7", bank_data: null },
      { malvo_account_id: "2", malvo_item_id: "nu", type: "BANK", subtype: "CHECKING_ACCOUNT", number: "0001/409849764-4", bank_data: null },
      { malvo_account_id: "3", malvo_item_id: "asaas", type: "BANK", subtype: "CHECKING_ACCOUNT", number: null, bank_data: null },
    ],
    transactions: 0,
  },
}));

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/stakeholders.functions", () => ({ listStakeholders: vi.fn(async () => ({ rows: [] })) }));
vi.mock("@/lib/btg.functions", () => ({ getMyBtgConfig: async () => ({ available: { sandbox: true, production: true }, connected: false, needsReconnect: false, environment: "production", cnpj: null, accounts: [], webhookActive: false, lastSyncAt: null }), startBtgConnection: vi.fn(), activateBtgWebhook: vi.fn(), syncBtgBankData: vi.fn(), disconnectBtg: vi.fn(), listBtgMovements: vi.fn(), listBtgReservations: vi.fn(), createBtgCharge: vi.fn(), extendBtgChargeDueDate: vi.fn(), cancelBtgCharge: vi.fn(), refundBtgPix: vi.fn(), createBtgTransfer: vi.fn(), lookupBtgBill: vi.fn(), checkBtgMovement: vi.fn() }));
vi.mock("@/lib/properties.functions", () => ({ listMyPropertiesBrief: vi.fn(async () => []) }));
vi.mock("@/lib/asaas.functions", () => ({ getMyAsaasConfig: async () => ({ connected: false, hasOwnKey: false, webhookActive: false, lastEventAt: null }), listAsaasMovements: vi.fn(), createAsaasCharge: vi.fn(), createAsaasTransfer: vi.fn(), cancelAsaasCharge: vi.fn(), checkAsaasMovement: vi.fn(), saveMyAsaasConfig: vi.fn() }));
vi.mock("@/components/admin-pages/FiscalPanel", () => ({ FiscalPanel: () => null, FISCAL_STATUS_KEY: ["fiscal-status"] }));
vi.mock("@/lib/fiscal/fiscal.functions", () => ({ fiscalStatus: "fiscalStatus" }));
vi.mock("@/lib/channex.functions", () => ({ getChannexStatus: "getChannexStatus" }));
vi.mock("@/lib/clicksign.functions", () => ({ getMyClicksignConfig: () => Promise.resolve({ hasToken: true }) }));
vi.mock("@/lib/google-calendar.functions", () => ({ getMyGoogleCalendarStatus: () => Promise.resolve({ connected: true }) }));
vi.mock("@/lib/malvo.functions", () => ({
  // PJ = contas da empresa; PF = contas pessoais de quem está logado (`state.pf`).
  listBankConnections: (a?: { data?: { scope?: string } }) =>
    Promise.resolve(a?.data?.scope === "pf" ? state.pf : state.empty ? { items: [], accounts: [], transactions: 0 } : bankData),
  getBankConnectToken: vi.fn(),
  syncBankConnection: vi.fn(),
  disconnectBank: vi.fn(),
}));
vi.mock("@/lib/api-keys.functions", () => ({ listApiKeys: () => Promise.resolve({ keys: [], properties: [] }) }));
vi.mock("@/components/admin-pages/ApiKeysPanel", () => ({ ApiKeysPanel: () => null, API_KEYS_QUERY_KEY: ["api-keys"] }));
vi.mock("@/hooks/useImpersonation", () => ({
  useImpersonation: () => ({ impersonation: state.impersonating ? { userId: "other", name: "Outra", email: null } : null }),
}));
vi.mock("@/hooks/useMyPermissions", () => ({ useMyPermissions: () => ({ isOwner: true, can: () => true, loading: false }) }));
vi.mock("@/lib/integrations-status.functions", () => ({ getAccountIntegrationsStatus: () => Promise.resolve({ airbnb_ai: false, clicksign: false, bancos: false, asaas: false, btg: false, fiscal: false }) }));
vi.mock("@/hooks/useIsAdmin", () => ({ useIsAdmin: () => ({ isAdmin: false }) }));
vi.mock("@/components/admin-pages/ClicksignPanel", () => ({ ClicksignPanel: () => null }));
vi.mock("@/components/admin-pages/GoogleCalendarPanel", () => ({ GoogleCalendarPanel: () => null }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { IntegracoesPage } from "../IntegracoesPage";

function renderPage() {
  const qc = new QueryClient();
  return render(<QueryClientProvider client={qc}><IntegracoesPage /></QueryClientProvider>);
}

describe("IntegracoesPage (celular) — Bancos e Asaas PJ", () => {
  beforeEach(() => {
    cleanup();
    state.empty = false;
    state.impersonating = false;
    state.pf = { items: [], accounts: [], transactions: 0 };
  });

  it("mostra subtítulos em todos os cards e as contas dos bancos, sem a etiqueta 'Ativa'", async () => {
    renderPage();
    await waitFor(() => expect(screen.queryAllByTestId("integration-skeleton")).toHaveLength(0));
    expect(screen.getByText("Contas Bancárias PJ")).toBeTruthy();
    expect(screen.getByText("Contas da empresa")).toBeTruthy();
    expect(screen.getByText("Contratos digitais")).toBeTruthy();
    expect(screen.getByText("Agendas do Gmail")).toBeTruthy();
    expect(screen.getByText("Extrato e transações")).toBeTruthy();
    // abre recolhido: as contas só aparecem depois de expandir
    expect(screen.queryByText("BTG Empresas")).toBeNull();
    fireEvent.click(await screen.findByLabelText("Expandir bancos"));
    expect(screen.getByText("BTG Empresas")).toBeTruthy();
    expect(screen.getByText("Ag. 0050 · 00877408-7")).toBeTruthy();
    expect(screen.getByText("Nubank Empresas")).toBeTruthy();
    expect(screen.getByText("Ag. 0001 · 409849764-4")).toBeTruthy();
    expect(screen.queryByText("Ativa")).toBeNull();
  });

  it("cards inativos ganham a faixa cinza lateral", async () => {
    state.empty = true;
    renderPage();
    await waitFor(() => expect(screen.queryAllByTestId("integration-skeleton")).toHaveLength(0));
    expect(screen.queryAllByTestId("inactive-strip").length).toBeGreaterThan(0);
  });

  it("a seta expande e recolhe a lista de bancos (abre recolhida)", async () => {
    renderPage();
    await waitFor(() => expect(screen.getByLabelText("Expandir bancos")).toBeTruthy());
    expect(screen.queryByText("BTG Empresas")).toBeNull();
    fireEvent.click(screen.getByLabelText("Expandir bancos"));
    expect(screen.getByText("BTG Empresas")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Recolher bancos"));
    expect(screen.queryByText("BTG Empresas")).toBeNull();
  });

  it("sem nenhum dado, Bancos e Asaas PJ aparecem mesmo assim (inativos, com 'Conectar')", async () => {
    state.empty = true;
    renderPage();
    await waitFor(() => expect(screen.queryAllByTestId("integration-skeleton")).toHaveLength(0));
    expect(screen.getByText("Contas Bancárias PJ")).toBeTruthy();
    expect(screen.getByText("Asaas PJ")).toBeTruthy();
    expect(screen.queryByLabelText("Recolher bancos")).toBeNull();
    expect(screen.getAllByText("Conectar").length).toBeGreaterThanOrEqual(2);
  });

  it("Contas Bancárias PF é um card próprio, de cada pessoa: mostra só as contas pessoais de quem está logado", async () => {
    state.pf = {
      items: [{ malvo_item_id: "pf1", connector_name: "Nubank", status: "UPDATED", environment: "PRODUCTION" }],
      accounts: [{ malvo_account_id: "9", malvo_item_id: "pf1", type: "BANK", subtype: "CHECKING_ACCOUNT", number: "0001/123456-7", bank_data: null }],
      transactions: 0,
    };
    renderPage();
    await waitFor(() => expect(screen.queryAllByTestId("integration-skeleton")).toHaveLength(0));
    expect(screen.getByText("Contas Bancárias PJ")).toBeTruthy();
    expect(screen.getByText("Contas Bancárias PF")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Expandir contas pessoais"));
    expect(screen.getByText("Ag. 0001 · 123456-7")).toBeTruthy();
    // A lista da empresa segue recolhida e separada.
    expect(screen.queryByText("BTG Empresas")).toBeNull();
  });

  it("sem conta pessoal conectada, o card PF fica inativo com 'Conectar', mesmo com os bancos da empresa ativos", async () => {
    renderPage();
    await waitFor(() => expect(screen.queryAllByTestId("integration-skeleton")).toHaveLength(0));
    const card = screen.getByText("Contas Bancárias PF").closest("div.relative") as HTMLElement;
    expect(card.querySelector('[data-testid="integration-status"]')?.textContent).toBe("Inativa");
    expect(screen.queryByLabelText("Expandir contas pessoais")).toBeNull();
  });

  it("vendo outra conta, os cards continuam visíveis mas sem os dados bancários da sessão logada", async () => {
    state.impersonating = true;
    renderPage();
    await waitFor(() => expect(screen.queryAllByTestId("integration-skeleton")).toHaveLength(0));
    expect(screen.getByText("Contas Bancárias PJ")).toBeTruthy();
    expect(screen.getByText("Asaas PJ")).toBeTruthy();
    expect(screen.queryByText("BTG Empresas")).toBeNull();
  });
});
