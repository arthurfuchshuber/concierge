// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildClientRow, type ClientFacts } from "@/lib/saas-clients";

const { listFn, contactFn } = vi.hoisted(() => ({ listFn: vi.fn(), contactFn: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (f: unknown) => f }));
vi.mock("@/lib/admin-subs.functions", () => ({
  adminListClients: listFn,
  adminGetClientWhatsapp: contactFn,
}));
import { ClientesPage } from "@/components/admin-pages/ClientesPage";

const now = Date.now();
const ago = (d: number) => new Date(now - d * 86_400_000).toISOString();
const row = (o: Partial<ClientFacts>) =>
  buildClientRow(
    {
      id: "a",
      name: "Casa Mar",
      city: "Natal / RN",
      createdAt: ago(100),
      cardOk: true,
      airbnb: [{ active: true, disconnectedAt: null }],
      imported: true,
      firstActivatedAt: ago(96),
      activeListings: 4,
      deactivated30d: 0,
      lastUseAt: ago(0),
      daily: Array(30).fill(1),
      activePeople: 1,
      teamSize: 2,
      aiConversations: 0,
      aiHandoffs: 0,
      subscription: null,
      ...o,
    },
    now,
  );
const show = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <ClientesPage />
    </QueryClientProvider>,
  );
const names = () =>
  screen
    .getAllByRole("row")
    .slice(1)
    .map((r) => r.getAttribute("aria-label"));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("página Clientes", () => {
  const two = {
    at: new Date(now).toISOString(),
    clients: [row({}), row({ id: "b", name: "Litoral", lastUseAt: ago(9), deactivated30d: 2 })],
  };

  it("cartão de número filtra a lista e a busca reage a cada letra", async () => {
    listFn.mockResolvedValue(two);
    show();
    await screen.findByText("Casa Mar");
    expect(names()).toEqual(["Abrir a ficha de Litoral", "Abrir a ficha de Casa Mar"]);
    fireEvent.click(screen.getByRole("button", { name: "Em risco: 1, 4 anúncios" }));
    expect(names()).toEqual(["Abrir a ficha de Litoral"]);
    fireEvent.click(screen.getByRole("button", { name: "Em risco: 1, 4 anúncios" }));
    fireEvent.change(screen.getByLabelText("Buscar cliente"), { target: { value: "c" } });
    expect(names()).toEqual(["Abrir a ficha de Casa Mar"]);
  });

  it("abre a ficha pelo teclado, com os sinais e o WhatsApp do titular da conta", async () => {
    listFn.mockResolvedValue(two);
    contactFn.mockResolvedValue({ number: "5547999990000" });
    show();
    fireEvent.keyDown(await screen.findByRole("row", { name: "Abrir a ficha de Litoral" }), {
      key: "Enter",
    });
    const file = await screen.findByRole("dialog", { name: "Litoral" });
    expect(within(file).getByText("Última atividade há 9 dias")).toBeTruthy();
    expect(within(file).getByText("2 anúncios desativados em 30 dias")).toBeTruthy();
    const link = await within(file).findByRole("link", { name: "Falar no WhatsApp" });
    expect(link.getAttribute("href")).toBe("https://wa.me/5547999990000");
    expect(contactFn).toHaveBeenCalledWith({ data: { userId: "b" } });
  });

  it("sem telefone, o botão do WhatsApp não aparece", async () => {
    listFn.mockResolvedValue(two);
    contactFn.mockResolvedValue({ number: null });
    show();
    fireEvent.click(await screen.findByRole("row", { name: "Abrir a ficha de Casa Mar" }));
    await waitFor(() => expect(contactFn).toHaveBeenCalled());
    expect(screen.queryByRole("link", { name: "Falar no WhatsApp" })).toBeNull();
  });

  it("falha mostra o aviso e tenta de novo", async () => {
    listFn.mockRejectedValueOnce(new Error("x")).mockResolvedValue(two);
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Casa Mar")).toBeTruthy();
  });
});

describe("página Clientes: só o administrador da plataforma", () => {
  it("as duas funções conferem o administrador antes de ler qualquer dado", () => {
    const src = readFileSync("src/lib/admin-subs.functions.ts", "utf8");
    for (const fn of ["adminListClients", "adminGetClientWhatsapp"]) {
      const body = src.slice(src.indexOf(`export const ${fn}`)).split(".handler(")[1];
      expect(body.indexOf("await assertAdmin(context.supabase, context.userId)")).toBeGreaterThan(
        0,
      );
      expect(body.indexOf("await assertAdmin(")).toBeLessThan(body.indexOf("supabaseAdmin"));
    }
  });
});
