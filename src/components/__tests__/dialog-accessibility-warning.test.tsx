// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (f: unknown) => f,
}));
vi.mock("pdfjs-dist/build/pdf.worker.min.mjs?url", () => ({ default: "" }));
vi.mock("@/lib/clicksign.functions", () => ({ getClicksignDocumentFile: vi.fn(async () => null) }));
vi.mock("@/lib/owner-finance.functions", () => ({ getOwnerLooseDocFile: vi.fn(async () => null) }));
vi.mock("@/lib/cleaning-price.functions", () => ({
  getCleaningPriceInfo: vi.fn(() => new Promise(() => {})),
  setCleaningPriceOverride: vi.fn(),
}));
vi.mock("@/lib/engagement-guests.functions", () => ({ getGuestDetail: vi.fn(() => new Promise(() => {})) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/reservation-journey.functions", () => ({ getReservationJourney: vi.fn(() => new Promise(() => {})) }));

import { DocPreviewDialog } from "@/components/stakeholders/DocPreviewDialog";
import { CleaningPriceDialog } from "@/components/dashboard/CleaningPriceDialog";
import { ResponsiveDialog, ResponsiveDialogContent, ResponsiveDialogTitle } from "@/components/ResponsiveDialog";
import { FilterSheetButton } from "@/components/guide/FilterSheet";
import { CommandDialog, CommandInput, CommandList } from "@/components/ui/command";
import { DetailSheet } from "@/components/engagement/DetailSheet";
import type { EngagementAnalytics } from "@/lib/engagement-analytics.functions";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { PropertyInfoDialog } from "@/components/stakeholders/PropertyInfoDialog";
import { PropertyInstructionsDialog } from "@/components/stakeholders/PropertyInstructionsDialog";
import { ReservationJourneyDialog } from "@/components/dashboard/ReservationJourneyDialog";
import { IntegrationShell } from "@/components/admin-pages/integration-window";

function wrap(ui: ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

/** A janela tem nome e descrição ligados por aria-labelledby / aria-describedby. */
function expectNamedAndDescribed(description: string | RegExp) {
  const dialog = screen.getByRole("dialog");
  const titleId = dialog.getAttribute("aria-labelledby");
  const descId = dialog.getAttribute("aria-describedby");
  expect(titleId && document.getElementById(titleId)?.textContent).toBeTruthy();
  expect(descId).toBeTruthy();
  expect(document.getElementById(descId!)?.textContent ?? "").toMatch(description);
}

let warn: ReturnType<typeof vi.spyOn>;
let error: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  window.matchMedia = ((q: string) => ({
    matches: true,
    media: q,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  error = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  // O Radix avisa no console quando falta título ou descrição; nenhuma janela pode disparar isso.
  const radix = [...warn.mock.calls, ...error.mock.calls]
    .map((c) => String(c[0]))
    .filter((m) => /DialogContent|DialogTitle|Description/.test(m));
  expect(radix).toEqual([]);
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("fase 14: janelas com título e descrição acessíveis", () => {
  it("DocPreviewDialog com linha de apoio usa a própria linha como descrição", () => {
    wrap(<DocPreviewDialog doc={{ name: "Contrato.pdf", url: "https://x/c.pdf", subtitle: "Assinado · 2 de 2" }} onClose={() => {}} />);
    expectNamedAndDescribed("Assinado · 2 de 2");
  });

  it("DocPreviewDialog sem linha de apoio tem descrição só para leitor de tela", () => {
    wrap(<DocPreviewDialog doc={{ name: "Contrato.pdf", url: "https://x/c.pdf" }} onClose={() => {}} />);
    expectNamedAndDescribed("Visualizador de documento");
  });

  it("CleaningPriceDialog descreve a janela com o título da limpeza", () => {
    wrap(
      <CleaningPriceDialog
        open
        onOpenChange={() => {}}
        logId="l1"
        reservationId={null}
        title="Casa Charmosa · 09/12"
        normalCents={10000}
        fullCents={15000}
      />,
    );
    expectNamedAndDescribed("Casa Charmosa · 09/12");
  });

  it("ResponsiveDialogContent repassa props ao DialogContent", () => {
    wrap(
      <ResponsiveDialog open onOpenChange={() => {}}>
        <ResponsiveDialogContent aria-describedby={undefined} data-testid="rdc">
          <ResponsiveDialogTitle>Janela</ResponsiveDialogTitle>
        </ResponsiveDialogContent>
      </ResponsiveDialog>,
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("data-testid")).toBe("rdc");
    expect(dialog.hasAttribute("aria-describedby")).toBe(false);
  });
});

describe("fase 20: sheets e CommandDialog com título e descrição acessíveis", () => {
  it("FilterSheet aberto tem título e descrição", () => {
    wrap(
      <FilterSheetButton
        sortBy="distance"
        setSortBy={() => {}}
        minReviews={0}
        setMinReviews={() => {}}
        showNear
        setShowNear={() => {}}
        showRefs
        setShowRefs={() => {}}
        reviewOptions={[{ value: 0, label: "Todas" }]}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Filtros/ }));
    expectNamedAndDescribed("Opções de ordenação e filtros do guia");
  });

  it("CommandDialog tem título só para leitor de tela e nenhuma descrição pendurada", () => {
    // cmdk mede a lista com ResizeObserver, que o jsdom não tem.
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    wrap(
      <CommandDialog open onOpenChange={() => {}}>
        <CommandInput placeholder="Buscar" />
        <CommandList />
      </CommandDialog>,
    );
    const dialog = screen.getByRole("dialog");
    const titleId = dialog.getAttribute("aria-labelledby");
    expect(titleId && document.getElementById(titleId)?.textContent).toBe("Busca rápida");
    expect(dialog.hasAttribute("aria-describedby")).toBe(false);
  });

  it("DetailSheet carregando o hóspede tem título e descrição de reserva, sem duplicar", () => {
    wrap(
      <DetailSheet
        target={{ kind: "guest", guestKey: "g1" }}
        onClose={() => {}}
        data={{} as EngagementAnalytics}
      />,
    );
    expectNamedAndDescribed("Visualização analítica de detalhe");
    expect(screen.getAllByText("Detalhes do engajamento")).toHaveLength(1);
  });
});

/** A janela tem UM título (sem duplicar id) e ele é o nome acessível dela. */
function expectSingleTitle(name: string | RegExp) {
  const dialog = screen.getByRole("dialog");
  const titleId = dialog.getAttribute("aria-labelledby");
  expect(titleId).toBeTruthy();
  expect(document.querySelectorAll(`[id="${titleId}"]`)).toHaveLength(1);
  expect(document.getElementById(titleId!)?.textContent ?? "").toMatch(name);
}

describe("fase 26: diálogos da capa do imóvel e das integrações já nomeados (sem título duplicado)", () => {
  const property = { id: "p1", slug: "casa-azul", name: "Casa Azul", checkin_time: "15:00:00", checkin_instructions: "Pegue a chave" };

  it("Informações do imóvel: título vem da capa (PropertyCover)", () => {
    wrap(<PropertyInfoDialog property={property} ownerName="Ana" onOpenChange={() => {}} />);
    expectSingleTitle("Casa Azul");
  });

  it("Instruções do imóvel: título vem da capa (PropertyCover)", () => {
    wrap(<PropertyInstructionsDialog property={property} kind="checkin" onOpenChange={() => {}} />);
    expectSingleTitle("Casa Azul");
  });

  it("Jornada da reserva carregando já tem título", () => {
    wrap(<ReservationJourneyDialog open onOpenChange={() => {}} logId="l1" reservationId={null} />);
    expectSingleTitle(/.+/);
  });

  it("Janela de integração (Integrações, Novos Cadastros Clicksign): título vem do IntegrationShell", () => {
    wrap(
      <Dialog open onOpenChange={() => {}}>
        <DialogContent aria-describedby={undefined}>
          <IntegrationShell inWindow title="Novos Cadastros" subtitle="Clicksign" bodyDeps={[]}>
            <p>lista</p>
          </IntegrationShell>
        </DialogContent>
      </Dialog>,
    );
    expectSingleTitle("Novos Cadastros");
  });
});
