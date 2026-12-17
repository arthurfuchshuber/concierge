import { describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

let journey: Record<string, unknown> = {};
vi.mock("@tanstack/react-start", () => ({
  createServerOnlyFn: <T,>(fn: T) => fn, useServerFn: () => async () => journey, createServerFn: () => ({}) }));
vi.mock("@/lib/reservation-journey.functions", () => ({ getReservationJourney: () => journey }));
const coverIdsAsked: string[][] = [];
let coverSets = new Map<string, Array<{ url: string }>>();
vi.mock("@/hooks/usePropertyCovers", () => ({
  usePropertyCoverSets: (ids: string[]) => {
    coverIdsAsked.push([...ids]);
    return coverSets;
  },
}));

import { ReservationJourneyDialog } from "@/components/dashboard/ReservationJourneyDialog";

const base = {
  guestName: "Fernanda Clara Oliveira Da Silva",
  propertyName: "Casa Charmosa Próx. a Avenida das Cataratas",
  ownerName: "Arthur T. Fuchshuber",
  reservationCode: null,
  checkinDate: "2026-10-29",
  checkoutDate: "2026-11-04",
  tasks: [],
  activity: [],
  propertyId: "p1",
  ownerPhone: null,
  ownerPhoneCountry: null,
  recordsCount: 0,
  payoutAmount: 2253.31,
  payoutCurrency: "BRL",
  payoutCommission: 501.79,
};
const step = (key: string, label: string, state: string, at: string | null = null, detail: string | null = null) => ({
  key,
  label,
  state,
  at,
  detail,
  actor: null,
});

function show(data: Record<string, unknown>) {
  journey = data;
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <ReservationJourneyDialog open onOpenChange={() => {}} logId="l1" reservationId="r1" />
    </QueryClientProvider>,
  );
}

describe("Histórico da Reserva — opção C", () => {
  it("em estadia: etapas, cartão do momento (desde…), linhas e histórico", async () => {
    show({
      ...base,
      statusLabel: "Em estadia",
      steps: [
        step("reserva", "Reserva registrada", "done", "2026-10-07T06:07:00Z", "29/10/2026 → 04/11/2026"),
        step("checkin", "Check-in", "done", "2026-10-30T05:47:00Z", "Presença confirmada na entrada"),
        step("estadia", "Em estadia", "done", "2026-10-30T05:47:00Z", "Hóspede no imóvel"),
        step("checkout", "Checkout", "pending", null, "Aguardando confirmação"),
      ],
    });
    expect((await screen.findAllByText("Em estadia")).length).toBeGreaterThan(1);
    expect(screen.getByText(/^desde /)).toBeTruthy();
    expect(screen.getByText("Hóspede")).toBeTruthy();
    expect(screen.getByText("Comissão")).toBeTruthy();
    expect(screen.getByText("Histórico")).toBeTruthy();
    expect(screen.getByLabelText("Etapas da reserva")).toBeTruthy();
  });

  it("cancelada: etapa 'Cancelada' e valores riscados", async () => {
    show({
      ...base,
      statusLabel: "Cancelada",
      canceled: true,
      steps: [
        step("reserva", "Reserva registrada", "done", "2026-10-10T14:00:00Z"),
        step("cancelada", "Reserva cancelada", "done", "2026-10-21T17:20:00Z", "Cancelada na plataforma"),
      ],
    });
    expect((await screen.findAllByText("Cancelada")).length).toBeGreaterThan(0);
    const val = screen.getByText("R$ 2.253,31");
    expect(val.className).toContain("line-through");
  });

  it("cartão do momento em fluxo de bloco: linhas com altura livre e Histórico separado (bug 02/11/2026)", async () => {
    show({
      ...base,
      statusLabel: "Em estadia",
      steps: [step("reserva", "Reserva registrada", "done", "2026-10-07T06:07:00Z")],
    });
    const hospede = await screen.findByText("Hóspede");
    const row = hospede.parentElement!;
    expect(row.className).toContain("min-h-[21px]");
    expect(row.className).not.toMatch(/(^|\s)h-\[21px\]/);
    const card = row.parentElement!.closest("[data-clip-row]") as HTMLElement;
    // A área que rola NÃO pode ser grid: numa grid com altura limitada o cartão (overflow-hidden) encolhia.
    const scroller = card.parentElement!;
    expect(scroller.className).toContain("overflow-y-auto");
    expect(scroller.className.split(/\s+/)).not.toContain("grid");
    expect(screen.getByText("Histórico").className).toContain("mt-6");
  });

  it("autor da equipe aparece pelo nome ou como 'Equipe' — nunca 'Autor não registrado'", async () => {
    show({
      ...base,
      statusLabel: "Em limpeza",
      steps: [
        step("reserva", "Reserva registrada", "done", "2026-10-07T06:07:00Z"),
        { ...step("previsao", "Previsão informada", "done", "2026-10-08T10:00:00Z"), actor: { name: "Equipe", role: "Equipe" } },
        { ...step("checkout", "Checkout", "done", "2026-11-04T14:00:00Z"), actor: { name: "Clayton", role: "Equipe" } },
      ],
    });
    expect(await screen.findByText("Feito por Clayton (EQUIPE)")).toBeTruthy();
    expect(screen.getByText("Feito por Equipe")).toBeTruthy();
    expect(screen.queryByText(/Autor não registrado/)).toBeNull();
  });

  it("confirmação antiga sem origem: texto sozinho, sem 'Feito por'", async () => {
    show({
      ...base,
      statusLabel: "Em estadia",
      steps: [
        step("reserva", "Reserva registrada", "done", "2026-09-07T06:07:00Z"),
        { ...step("checkin", "Check-in", "done", "2026-09-10T15:00:00Z"), actor: { name: "Registro anterior a 14/10", role: null } },
      ],
    });
    expect(await screen.findByText("Registro anterior a 14/10")).toBeTruthy();
    expect(screen.queryByText(/Feito por Registro/)).toBeNull();
  });

  it("O-UI-1/2/3 (L9) as fotos vêm da consulta própria: ids só do imóvel da reserva, principal quebrada tenta a próxima, falha das capas não altera a jornada", async () => {
    coverIdsAsked.length = 0;
    coverSets = new Map([
      ["p1", [{ url: "https://exemplo.test/quebrada.jpg" }, { url: "https://exemplo.test/boa.jpg" }]],
    ]);
    show({
      ...base,
      statusLabel: "Em estadia",
      steps: [step("reserva", "Reserva registrada", "done", "2026-10-07T06:07:00Z")],
    });
    expect(await screen.findByText("Histórico")).toBeTruthy();
    const cover = document.querySelector("[data-property-cover] img") as HTMLImageElement;
    expect(cover.src).toContain("quebrada.jpg");
    cover.dispatchEvent(new Event("error")); // principal quebrada → CoverImage segue a cadeia
    const next = await vi.waitFor(() => {
      const el = document.querySelector("[data-property-cover] img") as HTMLImageElement | null;
      expect(el?.src ?? "").toContain("boa.jpg");
      return el;
    });
    expect(next).toBeTruthy();
    expect(coverIdsAsked.some((ids) => ids.length === 1 && ids[0] === "p1")).toBe(true);
    expect(coverIdsAsked.every((ids) => ids.length <= 1)).toBe(true);
    // Sem nenhuma capa (carregando, falha global): a jornada inteira aparece igual, só sem foto.
    coverSets = new Map();
    cleanup();
    show({
      ...base,
      statusLabel: "Em estadia",
      steps: [step("reserva", "Reserva registrada", "done", "2026-10-07T06:07:00Z")],
    });
    expect(await screen.findByText("Histórico")).toBeTruthy();
    expect(screen.getByText("Comissão")).toBeTruthy();
    expect(document.querySelector("[data-property-cover] img")).toBeNull();
  });
});
