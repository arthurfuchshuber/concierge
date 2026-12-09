// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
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
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { DocPreviewDialog } from "@/components/stakeholders/DocPreviewDialog";
import { CleaningPriceDialog } from "@/components/dashboard/CleaningPriceDialog";
import { ResponsiveDialog, ResponsiveDialogContent, ResponsiveDialogTitle } from "@/components/ResponsiveDialog";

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
