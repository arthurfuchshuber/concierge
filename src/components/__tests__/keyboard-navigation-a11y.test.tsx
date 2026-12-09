// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (f: unknown) => f,
}));
vi.mock("@/lib/cleaning-approval.functions", () => ({
  listCleaningApprovals: vi.fn(async () => ({
    canApprove: true,
    items: [
      {
        id: "c1",
        propertyId: "p1",
        propertyName: "Casa Charmosa",
        ownerName: null,
        ownerPhone: null,
        ownerPhoneCountry: null,
        concludedAt: null,
        doneByName: null,
        priceCents: 15000,
        normalPriceCents: 10000,
        logId: null,
        reservationId: null,
      },
    ],
  })),
  decideCleaningApproval: vi.fn(() => new Promise(() => {})),
  undoCleaningDecision: vi.fn(),
}));
// O detalhe real traz o título da janela; o dublê também traz, para o Radix não avisar no stderr.
vi.mock("@/components/dashboard/FinanceEntryDetail", async () => {
  const { DialogTitle } = await import("@/components/ui/dialog");
  return {
    FinanceEntryDetail: () => (
      <div data-testid="finance-detail">
        <DialogTitle className="sr-only">Detalhe da limpeza</DialogTitle>
      </div>
    ),
  };
});
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { CleaningApprovalPanel } from "@/components/dashboard/CleaningApprovalPanel";
import { AttachmentPicker } from "@/components/dashboard/TaskAttachments";

function wrap(ui: ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

describe("fase 22: navegação por teclado e nomes de campos", () => {
  it("cartão de aprovação de limpeza é um botão focável que abre com Enter", async () => {
    wrap(<CleaningApprovalPanel ownerId={null} enabled />);
    const card = await screen.findByRole("button", { name: "Detalhes da limpeza de Casa Charmosa" });
    expect(card.getAttribute("tabindex")).toBe("0");
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.keyDown(card, { key: "Enter" });
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });

  it("clique no próprio cartão (agora role=button) ainda abre o detalhe", async () => {
    wrap(<CleaningApprovalPanel ownerId={null} enabled />);
    const card = await screen.findByRole("button", { name: "Detalhes da limpeza de Casa Charmosa" });
    fireEvent.click(within(card).getByText("Casa Charmosa"));
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });

  it("Enter num controle dentro do cartão não abre o detalhe", async () => {
    wrap(<CleaningApprovalPanel ownerId={null} enabled />);
    const card = await screen.findByRole("button", { name: "Detalhes da limpeza de Casa Charmosa" });
    const inner = document.createElement("button");
    card.appendChild(inner);
    fireEvent.keyDown(inner, { key: "Enter" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("inputs de arquivo da pendência têm nome acessível", () => {
    const { container } = wrap(<AttachmentPicker files={[]} onChange={() => {}} showAudio={false} />);
    const labels = [...container.querySelectorAll('input[type="file"]')].map((i) => i.getAttribute("aria-label"));
    expect(labels).toEqual(["Tirar foto da pendência", "Gravar vídeo da pendência", "Anexar arquivo da pendência"]);
  });
});
