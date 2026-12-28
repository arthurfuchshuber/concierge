// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({
  impersonation: null as null | { userId: string },
  isOwner: true,
  me: "me-1",
  fiscalStatus: vi.fn(async () => ({ companies: [] })),
  summary: { airbnb_ai: false, clicksign: false, gcal: false, bancos: false, asaas: false, btg: false, fiscal: false },
}));
vi.mock("@/lib/integrations-status.functions", () => ({ getAccountIntegrationsStatus: async () => h.summary }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/stakeholders.functions", () => ({ listStakeholders: vi.fn(async () => ({ rows: [] })) }));
vi.mock("@/lib/btg.functions", () => ({ getMyBtgConfig: async () => ({ available: { sandbox: true, production: true }, connected: false, needsReconnect: false, environment: "production", cnpj: null, accounts: [], webhookActive: false, lastSyncAt: null }), startBtgConnection: vi.fn(), activateBtgWebhook: vi.fn(), syncBtgBankData: vi.fn(), disconnectBtg: vi.fn(), listBtgMovements: vi.fn(), listBtgReservations: vi.fn(), createBtgCharge: vi.fn(), extendBtgChargeDueDate: vi.fn(), cancelBtgCharge: vi.fn(), refundBtgPix: vi.fn(), createBtgTransfer: vi.fn(), lookupBtgBill: vi.fn(), checkBtgMovement: vi.fn() }));
vi.mock("@/lib/properties.functions", () => ({ listMyPropertiesBrief: vi.fn(async () => []) }));
vi.mock("@/lib/asaas.functions", () => ({ getMyAsaasConfig: async () => ({ connected: false, hasOwnKey: false, webhookActive: false, lastEventAt: null }), listAsaasMovements: vi.fn(), createAsaasCharge: vi.fn(), createAsaasTransfer: vi.fn(), cancelAsaasCharge: vi.fn(), checkAsaasMovement: vi.fn(), saveMyAsaasConfig: vi.fn() }));
vi.mock("@/lib/fiscal/fiscal.functions", () => ({ fiscalStatus: h.fiscalStatus, fiscalCompanyPrefill: vi.fn(async () => ({ ok: false, code: "no_cnpj" })) }));
vi.mock("@/lib/channex.functions", () => ({ getChannexStatus: async () => ({ imported: 1 }) }));
vi.mock("@/lib/clicksign.functions", () => ({ getMyClicksignConfig: async () => ({ hasToken: true }) }));
vi.mock("@/lib/google-calendar.functions", () => ({ getMyGoogleCalendarStatus: async () => ({ connected: true }) }));
vi.mock("@/lib/malvo.functions", () => ({ listBankConnections: async () => ({ items: [], accounts: [], transactions: 0 }), getBankConnectToken: vi.fn(), syncBankConnection: vi.fn(), disconnectBank: vi.fn() }));
vi.mock("@/lib/api-keys.functions", () => ({ listApiKeys: () => Promise.resolve({ keys: [], properties: [] }) }));
vi.mock("@/components/admin-pages/ApiKeysPanel", () => ({ ApiKeysPanel: () => null, API_KEYS_QUERY_KEY: ["api-keys"] }));
vi.mock("@/hooks/useImpersonation", () => ({ useImpersonation: () => ({ impersonation: h.impersonation }) }));
vi.mock("@/hooks/useMyPermissions", () => ({ useMyPermissions: () => ({ isOwner: h.isOwner, can: () => true, loading: false, myUserId: h.me }) }));
vi.mock("@/hooks/useIsAdmin", () => ({ useIsAdmin: () => ({ isAdmin: false }) }));
vi.mock("@/components/admin-pages/ClicksignPanel", () => ({ ClicksignPanel: () => null }));
vi.mock("@/components/admin-pages/GoogleCalendarPanel", () => ({ GoogleCalendarPanel: () => null }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { IntegracoesPage } from "../IntegracoesPage";

const page = () => render(<QueryClientProvider client={new QueryClient()}><IntegracoesPage /></QueryClientProvider>);
const INFO = "Apenas o titular da empresa pode ativar e gerenciar o módulo fiscal.";

describe("card Notas Fiscais (NFS-e) na aba Integrações", () => {
  beforeEach(() => {
    cleanup(); vi.clearAllMocks(); h.impersonation = null; h.isOwner = true;
    h.summary = { airbnb_ai: false, clicksign: false, gcal: false, bancos: false, asaas: false, btg: false, fiscal: false };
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
    expect(within(card).getByText("Só o titular altera")).toBeTruthy();
    expect(within(card).queryByRole("button")).toBeNull();
    expect(h.fiscalStatus).not.toHaveBeenCalled();
  });
  it("membro vê o que está ativo na conta (Bancos, Asaas, Notas Fiscais), sem consultar os dados do titular", async () => {
    h.isOwner = false;
    h.summary = { ...h.summary, bancos: true, asaas: true, fiscal: true };
    page();
    for (const nome of ["Bancos", "Asaas PJ", "Notas Fiscais (NFS-e)"]) {
      const card = (await screen.findByText(nome)).closest("div.relative") as HTMLElement;
      await waitFor(() => expect(within(card).getByTestId("integration-status").textContent).toBe("Conectada"));
      expect(within(card).queryByTestId("inactive-strip")).toBeNull();
      // Dados financeiros e da empresa: a equipe vê a situação, não abre a janela.
      expect(within(card).queryByRole("button")).toBeNull();
    }
    expect(h.fiscalStatus).not.toHaveBeenCalled();
  });
  it("membro abre a API do ConciergeIA (é de cada pessoa) e consulta só a Google Agenda", async () => {
    h.isOwner = false;
    page();
    const api = (await screen.findByText("API do ConciergeIA")).closest("div.relative") as HTMLElement;
    const abrir = within(api).getByRole("button", { name: /Conectar/ });
    expect(abrir.closest("[aria-disabled]")).toBeNull();
    expect(abrir.closest(".pointer-events-none")).toBeNull();
    const agenda = (await screen.findByText("Google Agenda")).closest("div.relative") as HTMLElement;
    expect(within(agenda).getByRole("button", { name: /Consultar/ })).toBeTruthy();
    expect(within(agenda).queryByRole("button", { name: /Gerenciar|Conectar/ })).toBeNull();
    // ClickSign conectada: a janela mostra segredo, salvar e desconectar; a equipe só lê a situação.
    const cs = (await screen.findByText("ClickSign")).closest("div.relative") as HTMLElement;
    expect(within(cs).getByTestId("integration-status").textContent).toBe("Conectada");
    expect(within(cs).queryByRole("button")).toBeNull();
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
