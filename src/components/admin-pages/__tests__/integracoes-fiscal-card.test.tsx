// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({
  impersonation: null as null | { userId: string },
  isOwner: true,
  isPartner: false,
  gcalConnected: true,
  me: "me-1",
  fiscalStatus: vi.fn(async () => ({ companies: [] })),
  summary: { airbnb_ai: false, clicksign: false, bancos: false, asaas: false, btg: false, fiscal: false },
}));
vi.mock("@/lib/integrations-status.functions", () => ({ getAccountIntegrationsStatus: async () => h.summary }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/stakeholders.functions", () => ({ listStakeholders: vi.fn(async () => ({ rows: [] })) }));
vi.mock("@/lib/btg.functions", () => ({ getMyBtgConfig: async () => ({ available: { sandbox: true, production: true }, connected: false, needsReconnect: false, environment: "production", cnpj: null, accounts: [], webhookActive: false, lastSyncAt: null }), startBtgConnection: vi.fn(), activateBtgWebhook: vi.fn(), syncBtgBankData: vi.fn(), disconnectBtg: vi.fn(), listBtgMovements: vi.fn(), listBtgReservations: vi.fn(), createBtgCharge: vi.fn(), extendBtgChargeDueDate: vi.fn(), cancelBtgCharge: vi.fn(), refundBtgPix: vi.fn(), createBtgTransfer: vi.fn(), lookupBtgBill: vi.fn(), checkBtgMovement: vi.fn() }));
vi.mock("@/lib/properties.functions", () => ({ listMyPropertiesBrief: vi.fn(async () => []) }));
vi.mock("@/lib/asaas.functions", () => ({ getMyAsaasConfig: async () => ({ connected: false, hasOwnKey: false, webhookActive: false, lastEventAt: null }), listAsaasMovements: vi.fn(), createAsaasCharge: vi.fn(), createAsaasTransfer: vi.fn(), cancelAsaasCharge: vi.fn(), checkAsaasMovement: vi.fn(), saveMyAsaasConfig: vi.fn() }));
vi.mock("@/lib/fiscal/fiscal.functions", () => ({ fiscalStatus: h.fiscalStatus, fiscalCompanyPrefill: vi.fn(async () => ({ ok: false, code: "no_cnpj" })), fiscalServicesList: vi.fn(async () => ({ items: [] })) }));
vi.mock("@/lib/channex.functions", () => ({ getChannexStatus: async () => ({ imported: 1 }) }));
vi.mock("@/lib/clicksign.functions", () => ({ getMyClicksignConfig: async () => ({ hasToken: true }) }));
vi.mock("@/lib/google-calendar.functions", () => ({ getMyGoogleCalendarStatus: async () => ({ connected: h.gcalConnected }) }));
vi.mock("@/lib/malvo.functions", () => ({ listBankConnections: async () => ({ items: [], accounts: [], transactions: 0 }), getBankConnectToken: vi.fn(), syncBankConnection: vi.fn(), disconnectBank: vi.fn() }));
vi.mock("@/lib/api-keys.functions", () => ({ listApiKeys: () => Promise.resolve({ keys: [], properties: [] }) }));
vi.mock("@/components/admin-pages/ApiKeysPanel", () => ({ ApiKeysPanel: () => null, API_KEYS_QUERY_KEY: ["api-keys"] }));
vi.mock("@/hooks/useImpersonation", () => ({ useImpersonation: () => ({ impersonation: h.impersonation }) }));
vi.mock("@/hooks/useMyPermissions", () => ({ useMyPermissions: () => ({ isOwner: h.isOwner, isPartner: h.isPartner, can: () => true, loading: false, myUserId: h.me }) }));
vi.mock("@/hooks/useIsAdmin", () => ({ useIsAdmin: () => ({ isAdmin: false }) }));
vi.mock("@/components/admin-pages/ClicksignPanel", () => ({ ClicksignPanel: () => null }));
vi.mock("@/components/admin-pages/GoogleCalendarPanel", () => ({ GoogleCalendarPanel: () => null }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { IntegracoesPage } from "../IntegracoesPage";

const page = () => render(<QueryClientProvider client={new QueryClient()}><IntegracoesPage /></QueryClientProvider>);
const INFO = "Apenas o titular ou um sócio da empresa pode ativar e gerenciar o módulo fiscal.";

describe("card Notas Fiscais (NFS-e) na aba Integrações", () => {
  beforeEach(() => {
    cleanup(); vi.clearAllMocks(); h.impersonation = null; h.isOwner = true; h.isPartner = false; h.gcalConnected = true;
    h.summary = { airbnb_ai: false, clicksign: false, bancos: false, asaas: false, btg: false, fiscal: false };
  });

  it("titular sem conta selecionada: card visível e status consultado", async () => {
    page();
    expect(await screen.findByText("Notas Fiscais (NFS-e)")).toBeTruthy();
    await waitFor(() => expect(h.fiscalStatus).toHaveBeenCalled());
  });
  it("admin com a PRÓPRIA conta auto-selecionada (sg-impersonate = o próprio id): continua titular", async () => {
    h.impersonation = { userId: h.me };
    page();
    expect(await screen.findByText("Notas Fiscais (NFS-e)")).toBeTruthy();
    await waitFor(() => expect(h.fiscalStatus).toHaveBeenCalled());
  });
  it("conta de terceiro: o card aparece, mas só informativo", async () => {
    h.impersonation = { userId: "outra-conta" };
    page();
    const card = (await screen.findByText("Notas Fiscais (NFS-e)")).closest("div.relative") as HTMLElement;
    fireEvent.click(within(card).getByRole("button", { name: /Conectar/ }));
    expect(await screen.findByText(INFO)).toBeTruthy();
  });
  it("não titular (membro): card visível com a situação escrita, sem botão morto", async () => {
    h.isOwner = false;
    page();
    const card = (await screen.findByText("Notas Fiscais (NFS-e)")).closest("div.relative") as HTMLElement;
    expect(within(card).getByTestId("integration-status").textContent).toBe("Inativa");
    expect(within(card).getByText("Titular ou sócio altera")).toBeTruthy();
    expect(within(card).queryByRole("button")).toBeNull();
    expect(h.fiscalStatus).not.toHaveBeenCalled();
  });
  it("sócio: consulta a situação fiscal e abre Notas Fiscais para ativar e gerenciar (28/12/2026)", async () => {
    h.isOwner = false;
    h.isPartner = true;
    page();
    const card = (await screen.findByText("Notas Fiscais (NFS-e)")).closest("div.relative") as HTMLElement;
    await waitFor(() => expect(h.fiscalStatus).toHaveBeenCalled());
    fireEvent.click(within(card).getByRole("button", { name: /Gerenciar|Conectar/ }));
    await waitFor(() => expect(screen.queryByText(INFO)).toBeNull());
    expect(within(card).queryByTestId("owner-only-note")).toBeNull();
  });
  it("membro vê o que está ativo na conta (Bancos, Asaas, Notas Fiscais), sem consultar os dados do titular", async () => {
    h.isOwner = false;
    h.summary = { ...h.summary, bancos: true, asaas: true, fiscal: true };
    page();
    for (const nome of ["Contas Bancárias PJ", "Asaas PJ", "Notas Fiscais (NFS-e)"]) {
      const card = (await screen.findByText(nome)).closest("div.relative") as HTMLElement;
      await waitFor(() => expect(within(card).getByTestId("integration-status").textContent).toBe("Conectada"));
      expect(within(card).queryByTestId("inactive-strip")).toBeNull();
      // Dados financeiros e da empresa: a equipe vê a situação, não abre a janela.
      expect(within(card).queryByRole("button")).toBeNull();
    }
    expect(h.fiscalStatus).not.toHaveBeenCalled();
  });
  it("membro cuida do que é dele (API do ConciergeIA e Google Agenda) e só consulta o que é da empresa", async () => {
    h.isOwner = false;
    h.summary = { ...h.summary, airbnb_ai: true, bancos: true };
    page();
    const api = (await screen.findByText("API do ConciergeIA")).closest("div.relative") as HTMLElement;
    const abrir = within(api).getByRole("button", { name: /Conectar/ });
    expect(abrir.closest("[aria-disabled]")).toBeNull();
    expect(abrir.closest(".pointer-events-none")).toBeNull();
    // Agenda pessoal: a pessoa gerencia a própria conexão, sem depender do titular.
    const agenda = (await screen.findByText("Google Agenda")).closest("div.relative") as HTMLElement;
    expect(within(agenda).getByRole("button", { name: /Gerenciar/ })).toBeTruthy();
    // Da empresa: ClickSign e IA no Airbnb abrem só para consulta; Bancos mostra só a situação.
    for (const nome of ["ClickSign", "IA no Airbnb"]) {
      const card = (await screen.findByText(nome)).closest("div.relative") as HTMLElement;
      expect(within(card).getByTestId("integration-status").textContent).toBe("Conectada");
      expect(within(card).getByRole("button", { name: /Consultar/ })).toBeTruthy();
      expect(within(card).queryByRole("button", { name: /Gerenciar|Conectar/ })).toBeNull();
    }
    const bancos = (await screen.findByText("Contas Bancárias PJ")).closest("div.relative") as HTMLElement;
    expect(within(bancos).queryByRole("button")).toBeNull();
    expect(within(bancos).getByTestId("owner-only-note").textContent).toBe("Titular ou sócio altera");
  });
  it("sócio altera Bancos, IA no Airbnb e ClickSign; Asaas segue só com o titular", async () => {
    h.isOwner = false;
    h.isPartner = true;
    h.summary = { ...h.summary, airbnb_ai: true, bancos: true };
    page();
    for (const nome of ["Contas Bancárias PJ", "IA no Airbnb"]) {
      const card = (await screen.findByText(nome)).closest("div.relative") as HTMLElement;
      expect(within(card).getByRole("button", { name: /Gerenciar/ })).toBeTruthy();
    }
    const cs = (await screen.findByText("ClickSign")).closest("div.relative") as HTMLElement;
    expect(within(cs).getByRole("button", { name: /Gerenciar|Conectar/ })).toBeTruthy();
    const asaas = (await screen.findByText("Asaas PJ")).closest("div.relative") as HTMLElement;
    expect(within(asaas).queryByRole("button", { name: /Gerenciar|Conectar/ })).toBeNull();
    expect(within(asaas).getByText("Só o titular altera")).toBeTruthy();
  });
  it("Google Agenda mostra só a conexão de quem está logado, nunca a do titular", async () => {
    h.isOwner = false;
    h.gcalConnected = false;
    page();
    const agenda = (await screen.findByText("Google Agenda")).closest("div.relative") as HTMLElement;
    expect(within(agenda).getByTestId("integration-status").textContent).toBe("Inativa");
    expect(within(agenda).getByRole("button", { name: /Conectar/ })).toBeTruthy();
  });
  it("titular: toda integração traz a situação escrita e o botão de sempre", async () => {
    page();
    const cs = (await screen.findByText("ClickSign")).closest("div.relative") as HTMLElement;
    expect(within(cs).getByTestId("integration-status").textContent).toBe("Conectada");
    expect(within(cs).getByRole("button", { name: /Gerenciar/ })).toBeTruthy();
    const fiscal = (await screen.findByText("Notas Fiscais (NFS-e)")).closest("div.relative") as HTMLElement;
    expect(within(fiscal).getByTestId("integration-status").textContent).toBe("Inativa");
    expect(within(fiscal).getByRole("button", { name: /Conectar/ })).toBeTruthy();
  });
});
