// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { GuestsTable } from "@/components/engagement/GuestsTable";
import type { GuestListItem } from "@/lib/engagement-guests.functions";

const read = (p: string) => readFileSync(resolve(__dirname, "../..", p), "utf8");

afterEach(() => cleanup());

const guest = {
  key: "k1",
  guestName: "Ana",
  phone: "11999998888",
  phoneCountry: "BR",
  accountName: "Conta",
  propertyName: "Casa Azul",
  propertyCity: "Foz",
  checkinDate: "2026-12-01",
  reservationCode: null,
  lastActivity: "2026-12-02T10:00:00Z",
  accessesCount: 3,
  sessionsCount: 2,
  messagesCount: 1,
  totalSeconds: 120,
  avgSessionSeconds: 60,
  maxSessionSeconds: 90,
  topSection: null,
  topSectionSeconds: 0,
} as unknown as GuestListItem;

describe("Fase 32: GuestsTable por teclado", () => {
  it("cabeçalhos seguem como columnheader e ordenam por um botão de verdade", () => {
    render(<GuestsTable guests={[guest]} onSelect={() => {}} />);
    const byGuest = screen.getByRole("button", { name: "Ordenar por hóspede" });
    expect(byGuest.tagName).toBe("BUTTON");
    expect(byGuest.closest("th")).not.toBeNull();
    const byAccount = screen.getByRole("button", { name: "Ordenar por Conta" });
    const th = byAccount.closest("th")!;
    expect(th.getAttribute("aria-sort")).toBeNull();
    fireEvent.click(byAccount);
    expect(th.getAttribute("aria-sort")).toBe("ascending");
    expect(screen.getAllByRole("columnheader").length).toBeGreaterThan(5);
  });

  it("linha é focável, tem nome e abre o hóspede com Enter/Espaço", () => {
    const onSelect = vi.fn();
    render(<GuestsTable guests={[guest]} onSelect={onSelect} />);
    const row = screen.getByRole("row", { name: "Ver detalhes do hóspede Ana" });
    expect(row.getAttribute("tabindex")).toBe("0");
    fireEvent.keyDown(row, { key: "Enter" });
    fireEvent.keyDown(row, { key: " " });
    expect(onSelect).toHaveBeenCalledTimes(2);
    const inner = row.querySelector("button, a");
    expect(inner).not.toBeNull();
    fireEvent.keyDown(inner!, { key: "Enter" });
    expect(onSelect).toHaveBeenCalledTimes(2);
  });
});

describe("Fase 32: itens expansíveis e listas", () => {
  const keyHandler = (src: string, anchor: string) => {
    const at = src.indexOf(anchor);
    expect(at, anchor).toBeGreaterThan(-1);
    return src.slice(at, src.indexOf("className=", at));
  };

  it("StakeholderDirectory: nome, Enter/Espaço com preventDefault e controles internos isolados", () => {
    const h = keyHandler(read("components/stakeholders/StakeholderDirectory.tsx"), "aria-label={`Detalhes de ${r.trade_name || r.name}`}");
    expect(h).toContain("if (e.target !== e.currentTarget) return;");
    expect(h).toMatch(/e\.key === "Enter" \|\| e\.key === " "/);
    expect(h).toContain("e.preventDefault();");
  });

  it("HospedesPage: idem no card expansível", () => {
    const h = keyHandler(read("components/admin-pages/HospedesPage.tsx"), "aria-label={`Ações do hóspede ${r.guest_name}`}");
    expect(h).toContain("if (e.target !== e.currentTarget) return;");
    expect(h).toContain("e.preventDefault();");
  });

  it("TelemetryFeed e ImoveisCobradosDialog: nomes e preventDefault", () => {
    const tele = read("components/admin/ia/TelemetryFeed.tsx");
    expect(tele.split("aria-label={`Ver detalhes do turno de ${r.propertyName}`}").length - 1).toBe(2);
    expect(tele).not.toContain('(e.key === "Enter" || e.key === " ") && onOpen');
    const cob = keyHandler(read("components/admin-pages/ImoveisCobradosDialog.tsx"), "aria-label={`Imóveis de ${g.owner}`}");
    expect(cob).toContain("e.preventDefault();");
  });
});

describe("Fase 32: affordance e backdrop", () => {
  it("foto do Explorar só aponta clique quando há link", () => {
    expect(read("routes/g.$slug.explorar.tsx")).toContain('${href ? "cursor-pointer hover:scale-[1.03]" : "cursor-default"}');
  });
  it("backdrop do menu mobile do painel é aria-hidden", () => {
    expect(read("routes/_authenticated/admin.tsx")).toContain(
      '<div aria-hidden="true" className="md:hidden fixed inset-0 z-30 bg-black/40" onClick={() => setOpen(false)} />',
    );
  });
});

describe("Fase 32: catches com comentário canônico", () => {
  const CANON: Array<[string, string, number]> = [
    ["hooks/useLongPress.ts", "/* silent — vibration API may be restricted or unsupported */", 1],
    ["components/dashboard/TrailParts.tsx", "/* silent — vibration API may be restricted or unsupported */", 1],
    ["routes/auth.tsx", "/* silent — invalid redirect URL falls back to default */", 1],
    ["routes/auth.tsx", "/* silent — audit log failure must never block login */", 1],
    ["routes/_authenticated/admin.tsx", "/* silent — audit log failure must never block logout */", 1],
    ["components/stakeholders/StakeholderFormDialog.tsx", "/* silent — CEP lookup failure allows manual input */", 1],
    ["components/dashboard/VideoFrame.tsx", "/* silent — browser storage may be restricted or quota exceeded */", 1],
    ["components/billing/CardSetupDialog.tsx", "/* silent — Stripe element already destroyed or unmounted */", 2],
    ["components/PushNotificationBanner.tsx", "/* silent — permission query unsupported on some browsers */", 1],
    ["lib/stable-media-url.ts", "/* silent — invalid or unreadable token */", 1],
    ["hooks/usePushWindow.ts", "/* silent — invalid URL input */", 1],
  ];
  it.each(CANON)("%s: %s", (f, c, n) => {
    expect(read(f).split(c).length - 1).toBe(n);
  });
});
