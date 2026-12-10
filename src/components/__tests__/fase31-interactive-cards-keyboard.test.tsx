// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (f: unknown) => f,
}));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  Link: ({ children }: { children?: ReactNode }) => <a href="#">{children}</a>,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/channex-full-connect.functions", () => ({ getPendingFullConnections: vi.fn(async () => []) }));

import { GuideCard } from "@/components/guias/GuideCard";
import { PropertiesDotPlot } from "@/components/engagement/PropertiesDotPlot";
import { OwnerPropertiesList } from "@/components/stakeholders/OwnerPropertiesList";
import { OwnerPropertiesPanel } from "@/components/stakeholders/OwnerPropertiesPanel";

function wrap(ui: ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

beforeEach(() => {
  window.matchMedia = ((q: string) => ({
    matches: false,
    media: q,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});

afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

const guide = { id: "g1", name: "Casa Azul", city: "Foz", published: true };

function guideCard(extra: Partial<Parameters<typeof GuideCard>[0]> = {}) {
  return (
    <GuideCard
      p={guide}
      variant="grid"
      score={80}
      barClass="bg-success"
      onTogglePublished={() => {}}
      actions={null}
      {...extra}
    />
  );
}

describe("Fase 31: GuideCard", () => {
  it("card interativo é botão focável e abre o menu com Enter e Espaço", () => {
    const onOpenMenu = vi.fn();
    wrap(guideCard({ onOpenMenu }));
    const card = screen.getByRole("button", { name: "Ações do guia Casa Azul" });
    expect(card.getAttribute("tabindex")).toBe("0");
    fireEvent.keyDown(card, { key: "Enter" });
    fireEvent.keyDown(card, { key: " " });
    expect(onOpenMenu).toHaveBeenCalledTimes(2);
  });

  it("no modo de seleção o teclado alterna a seleção", () => {
    const onOpenMenu = vi.fn();
    const onToggleSelect = vi.fn();
    wrap(guideCard({ onOpenMenu, onToggleSelect, selectionMode: true }));
    fireEvent.keyDown(screen.getByRole("button", { name: "Selecionar guia Casa Azul" }), { key: "Enter" });
    expect(onToggleSelect).toHaveBeenCalledTimes(1);
    expect(onOpenMenu).not.toHaveBeenCalled();
  });

  it("tecla no interruptor interno não abre o menu; card sem ação não vira botão", () => {
    const onOpenMenu = vi.fn();
    wrap(guideCard({ onOpenMenu }));
    fireEvent.keyDown(screen.getByRole("switch", { name: "Alternar publicação" }), { key: "Enter" });
    expect(onOpenMenu).not.toHaveBeenCalled();
    cleanup();
    wrap(guideCard());
    expect(screen.queryByRole("button", { name: /guia Casa Azul/ })).toBeNull();
  });
});

describe("Fase 31: PropertiesDotPlot", () => {
  const rows = [
    {
      id: "p1",
      name: "Casa Azul",
      accesses: 10,
      chats: 2,
      chatRate: 20,
      completeness: 80,
      sectionsPerSession: 3,
      avgSessionSeconds: 90,
      sessions: 5,
    },
  ];

  it("com onSelect: item é botão e responde a Enter/Espaço", () => {
    const onSelect = vi.fn();
    wrap(<PropertiesDotPlot rows={rows} onSelect={onSelect} />);
    const item = screen.getByRole("button", { name: "Ver detalhes de engajamento de Casa Azul" });
    expect(item.getAttribute("tabindex")).toBe("0");
    fireEvent.keyDown(item, { key: "Enter" });
    fireEvent.keyDown(item, { key: " " });
    expect(onSelect).toHaveBeenCalledTimes(2);
  });

  it("sem onSelect: item não vira botão nem recebe foco", () => {
    const { container } = wrap(<PropertiesDotPlot rows={rows} />);
    const li = container.querySelector("li")!;
    expect(li.getAttribute("role")).toBeNull();
    expect(li.hasAttribute("tabindex")).toBe(false);
  });
});

const prop = { id: "p1", slug: "casa-azul", name: "Casa Azul", city: "Foz", state: "PR", active: true };

describe("Fase 31: cards de imóvel (Imóveis e Ficha do Proprietário)", () => {
  it("OwnerPropertiesList: card é botão e Enter abre o menu de ações", () => {
    wrap(<OwnerPropertiesList properties={[prop]} owners={[]} connections={[]} />);
    const card = screen.getByRole("button", { name: "Ações do imóvel Casa Azul" });
    expect(card.getAttribute("tabindex")).toBe("0");
    fireEvent.keyDown(card, { key: "Enter" });
    expect(document.querySelectorAll("[role='dialog']").length).toBeGreaterThan(0);
  });

  it("OwnerPropertiesPanel: card é botão; tecla em controle interno não abre o menu", () => {
    wrap(
      <OwnerPropertiesPanel
        properties={[prop]}
        accountProperties={[prop]}
        connections={[]}
        ownersById={{}}
        ownerId="o1"
        owner={{ name: "Ana", phone: null, phone_country: null }}
        busy={false}
        otherOwners={[]}
        onOpen={() => {}}
        onTransfer={() => {}}
        onChanged={() => {}}
      />,
    );
    const card = screen.getByRole("button", { name: "Ações do imóvel Casa Azul" });
    expect(card.getAttribute("tabindex")).toBe("0");
    const inner = card.querySelector("button, a, [role='switch']");
    expect(inner).not.toBeNull();
    fireEvent.keyDown(inner!, { key: "Enter" });
    expect(document.querySelectorAll("[role='dialog']")).toHaveLength(0);
    fireEvent.keyDown(card, { key: " " });
    expect(document.querySelectorAll("[role='dialog']").length).toBeGreaterThan(0);
  });
});

describe("Fase 31: texto editável do Playbook", () => {
  it("span editável é botão focável que entra em edição com Enter/Espaço", () => {
    const src = readFileSync(resolve(__dirname, "../playbook/PlaybookPage.tsx"), "utf8");
    const at = src.indexOf('className="ds-editable cursor-pointer"');
    expect(at).toBeGreaterThan(-1);
    const tag = src.slice(at, src.indexOf("{line}", at));
    expect(tag).toContain('role="button"');
    expect(tag).toContain("tabIndex={0}");
    expect(tag).toContain("aria-label={`Editar ${viewRow.label}`}");
    expect(tag).toMatch(/onKeyDown=\{\(e\) => \{\s*if \(e\.key === "Enter" \|\| e\.key === " "\)/);
    expect(tag.match(/startEdit\(r\)/g)).toHaveLength(2);
  });
});
