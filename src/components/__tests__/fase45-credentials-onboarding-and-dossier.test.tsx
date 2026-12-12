import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// Fase 45: cofre de credenciais no onboarding (aviso + janela "Credenciais rápidas") e comodidades públicas
// por categoria na seção 3 do Dossiê.

const h = vi.hoisted(() => ({
  missing: { count: 2, propertyIds: ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"] },
  props: [] as unknown[],
  saved: [] as unknown[],
}));

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@/lib/property-credentials.functions", () => ({
  listPropertiesMissingCredentials: vi.fn(async () => h.missing),
  getQuickCredentialsData: vi.fn(async () => h.props),
  savePropertyAccess: vi.fn(async ({ data }: { data: unknown }) => {
    h.saved.push(data);
    return { ok: true, saved: ["lock_code"] };
  }),
}));
vi.mock("@/hooks/useImpersonation", () => ({ useImpersonation: () => ({ impersonation: null }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() } }));

import { CredentialsMissingBanner } from "@/components/dashboard/CredentialsMissingBanner";
import { QuickCredentialsDialog } from "@/components/dashboard/QuickCredentialsDialog";
import { PublicAmenitiesBlock } from "@/components/playbook/PublicAmenitiesBlock";
import {
  accessModeForMethod,
  lacksArrivalCredentials,
  methodFromLockLabel,
  missingCredentialsMessage,
  shouldWriteLockLabel,
} from "@/lib/property-credentials";
import { publicAmenityCategories } from "@/lib/playbook.functions";

const wrap = (ui: React.ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>,
  );
const src = (p: string) => readFileSync(resolve(process.cwd(), p), "utf-8");

const PROP = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Studio Vista Mar",
  city: "Florianópolis",
  coverUrl: null,
  owner: { name: "Maria Souza", phone: null, country: null },
  method: null,
  lockInstructions: "",
  wifiSsid: "",
  hasLockCode: false,
  hasWifiPassword: false,
  wifiSuggestion: { ssid: "VistaMar_5G", password: "praia2024" },
};

beforeEach(() => {
  h.props = [PROP];
  h.saved = [];
  sessionStorage.clear();
});

describe("Fase 45 — aviso de credenciais faltando", () => {
  it("mostra a contagem e o texto simples, com o botão que abre a janela em lote", async () => {
    wrap(<CredentialsMissingBanner />);
    const status = await screen.findByRole("status");
    expect(status.textContent).toContain(
      "2 imóveis conectados ainda não possuem código de acesso ou Wi-Fi cadastrados. O Guia Digital e a IA não poderão orientar o hóspede sem essas informações.",
    );
    expect(status.className).toContain("bg-warning/10");
    expect(status.className).toContain("border-warning/30");
    // Anti-corte em 360–390 px: quebra de linha e textos com min-w-0.
    expect(status.className).toContain("flex-wrap");
    expect(status.className).toContain("min-w-0");
    const btn = within(status).getByRole("button", { name: "Configurar Códigos de Acesso" });
    expect(btn.getAttribute("type")).toBe("button");
    fireEvent.click(btn);
    expect(await screen.findByRole("dialog", { name: "Códigos de acesso e Wi-Fi" })).toBeTruthy();
  });

  it("singular para um imóvel e nada quando não falta nada", () => {
    expect(missingCredentialsMessage(1)).toMatch(/^1 imóvel conectado ainda não possui/);
    expect(lacksArrivalCredentials({ lock_code: "", gate_code: null, wifi_password: "  " })).toBe(true);
    expect(lacksArrivalCredentials({ lock_code: null, gate_code: "12", wifi_password: null })).toBe(false);
  });
});

describe("Fase 45 — janela Credenciais rápidas", () => {
  it("abre com capa/nome/cidade/proprietário, código mascarado e revelável, nota D9 e Wi-Fi sugerido", async () => {
    wrap(<QuickCredentialsDialog open onOpenChange={() => {}} propertyId={PROP.id} />);
    const dialog = await screen.findByRole("dialog", { name: "Códigos de acesso e Wi-Fi" });
    expect(dialog.className).toContain("sg-tela-cheia");
    expect(await within(dialog).findByText("Studio Vista Mar")).toBeTruthy();
    expect(within(dialog).getByText("Florianópolis")).toBeTruthy();
    expect(within(dialog).getByText("Maria Souza")).toBeTruthy();

    const code = within(dialog).getByLabelText("Código da porta") as HTMLInputElement;
    expect(code.type).toBe("password");
    expect(code.placeholder).toBe("Ex: 4821 ou 1234#");
    fireEvent.click(within(dialog).getByRole("button", { name: "Mostrar código da porta" }));
    expect(code.type).toBe("text");
    fireEvent.click(within(dialog).getByRole("button", { name: "Ocultar código da porta" }));
    expect(code.type).toBe("password");

    expect(within(dialog).getByText(/Protegido pela política D9 — liberado apenas na janela autorizada de check-in/)).toBeTruthy();
    expect((within(dialog).getByLabelText(/Instruções da porta/) as HTMLTextAreaElement).placeholder).toBe(
      "Ex: Digite a senha e pressione a tecla trancar",
    );
    expect((within(dialog).getByLabelText(/Nome da rede Wi-Fi/) as HTMLInputElement).value).toBe("VistaMar_5G");
    expect((within(dialog).getByLabelText("Senha do Wi-Fi") as HTMLInputElement).value).toBe("praia2024");
    expect(within(dialog).getByRole("combobox", { name: /Método de entrada/ })).toBeTruthy();

    // Todos os botões da janela declaram type="button".
    for (const b of within(dialog).getAllByRole("button")) expect(b.getAttribute("type")).toBe("button");
    expect(within(dialog).getByRole("button", { name: "Pular / Configurar depois no Dossiê" })).toBeTruthy();
  });

  it("Salvar Credenciais envia o código digitado e o Wi-Fi sugerido", async () => {
    const onOpenChange = vi.fn();
    wrap(<QuickCredentialsDialog open onOpenChange={onOpenChange} propertyIds={[PROP.id]} />);
    const dialog = await screen.findByRole("dialog");
    await within(dialog).findByText("Studio Vista Mar");
    fireEvent.change(within(dialog).getByLabelText("Código da porta"), { target: { value: "4821" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar Credenciais" }));
    await vi.waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(h.saved).toEqual([
      expect.objectContaining({ propertyId: PROP.id, lockCode: "4821", wifiSsid: "VistaMar_5G", wifiPassword: "praia2024" }),
    ]);
  });

  it("proteção de layout: textos longos quebram e nada força largura fixa no celular", () => {
    const dlg = src("src/components/dashboard/QuickCredentialsDialog.tsx");
    expect(dlg).toContain("TELA_CHEIA_CLASS");
    expect(dlg).toContain("min-w-0");
    expect(dlg).toContain("flex-wrap");
    expect(dlg).toMatch(/whitespace-normal/);
    // O rascunho com senhas nunca vai para o sessionStorage.
    expect(dlg).not.toMatch(/useRestorableState\([^)]*(lock|wifi|draft)/i);
  });
});

describe("Fase 45 — regras do método de entrada", () => {
  it("nome do método vai para o ponto da porta só se vazio ou já for um método; modo nunca é rebaixado", () => {
    expect(shouldWriteLockLabel(null)).toBe(true);
    expect(shouldWriteLockLabel("Portaria 24 Horas")).toBe(true);
    expect(shouldWriteLockLabel("Porta azul do fundo")).toBe(false);
    expect(methodFromLockLabel("cofre de chaves (lockbox)")).toBe("lockbox");
    expect(accessModeForMethod("fechadura_digital", "public")).toBe("pin");
    expect(accessModeForMethod("portaria", "pin")).toBe("pin");
    expect(accessModeForMethod("presencial", "public")).toBe("public");
  });

  it("servidor: confere acesso ao imóvel, nunca devolve códigos e audita só nomes de campos", () => {
    const fn = src("src/lib/property-credentials.functions.ts");
    expect(fn).toContain("user_can_access_property");
    expect(fn).toContain("writeAuditLog(");
    expect(fn).toMatch(/metadata: \{ fields, method/);
    expect(fn).toContain("hasLockCode: !blank(p.lock_code)");
    expect(fn).not.toMatch(/lockCode: (p|String\(p)\.lock_code/);
  });
});

describe("Fase 45 — comodidades públicas na seção 3 do Dossiê", () => {
  const cats = [
    { category: "Banheiro", items: [{ name: "Secador de cabelo", available: true }, { name: "Banheira", available: false }] },
    { category: "Cozinha e sala de jantar", items: [{ name: "Cafeteira", available: true }] },
    { category: "Vazia", items: [] },
  ];

  it("agrupa por categoria oficial, com selo Público · Airbnb e sem editar/excluir", () => {
    render(<PublicAmenitiesBlock categories={publicAmenityCategories(cats)} />);
    const block = screen.getByRole("group", { name: "Comodidades do anúncio no Airbnb" });
    expect(within(block).getByRole("heading", { name: "Banheiro" })).toBeTruthy();
    expect(within(block).getByRole("heading", { name: "Cozinha e sala de jantar" })).toBeTruthy();
    expect(within(block).queryByText("Banheira")).toBeNull();
    expect(within(block).queryByText("Vazia")).toBeNull();
    const selos = within(block).getAllByText("Público · Airbnb");
    expect(selos).toHaveLength(2);
    expect(selos[0].className).toContain("bg-success/10");
    expect(selos[0].className).toContain("text-success");
    expect(within(block).queryAllByRole("button")).toHaveLength(0);
  });

  it("busca filtra itens e o Dossiê só monta o bloco na seção 3, fora do buildPlaybook", () => {
    render(<PublicAmenitiesBlock categories={publicAmenityCategories(cats)} query="cafe" />);
    expect(screen.getByText("Cafeteira")).toBeTruthy();
    expect(screen.queryByText("Secador de cabelo")).toBeNull();
    const page = src("src/components/playbook/PlaybookPage.tsx");
    expect(page.match(/meta\.id === PUBLIC_AMENITIES_SECTION_ID/g)).toHaveLength(2);
    expect(src("src/lib/playbook-build.ts")).not.toContain("amenityCategories");
  });

  it("nada de src/lib/guest-ai/ é importado pelos arquivos da fase", () => {
    for (const f of [
      "src/lib/property-credentials.ts",
      "src/lib/property-credentials.functions.ts",
      "src/components/dashboard/QuickCredentialsDialog.tsx",
      "src/components/dashboard/CredentialsMissingBanner.tsx",
      "src/components/playbook/PublicAmenitiesBlock.tsx",
    ]) {
      expect(src(f)).not.toMatch(/guest-ai/);
    }
  });
});
