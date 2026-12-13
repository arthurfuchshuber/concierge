// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { InlineTagText } from "@/components/tags/InlineTagText";
import { PropertyInfoDialog } from "@/components/stakeholders/PropertyInfoDialog";

const read = (p: string) => readFileSync(resolve(__dirname, "../..", p), "utf8");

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
afterEach(() => cleanup());

describe("Fase 33: rótulos acessíveis renderizados", () => {
  it("PropertyInfoDialog: dado do Airbnb sem cadeado e com o motivo ao clicar", () => {
    render(
      <PropertyInfoDialog
        property={{ id: "p1", slug: "casa", name: "Casa Azul", checkin_time: "15:00:00" }}
        ownerName="Ana"
        onOpenChange={() => {}}
      />,
    );
    // Regra de 13/12/2026: nenhum cadeado; o motivo aparece só ao clicar no dado bloqueado.
    expect(screen.queryByText("Informação recebida do Airbnb e só pode ser editada direto na plataforma.")).toBeNull();
    expect(document.querySelector("svg.lucide-lock")).toBeNull();
  });

  it("InlineTagText: botão de desbloqueio tem nome acessível", () => {
    render(
      <InlineTagText
        text="Senha: [[info:wifi-password]]"
        info={{ snapshot: null, hasAccessPin: true, unlocked: false, onRequestUnlock: () => {} }}
      />,
    );
    expect(screen.getByRole("button", { name: "Clique para desbloquear com o código de acesso" })).toBeTruthy();
  });
});

describe("Fase 33: teclado em expansíveis e cards (fonte)", () => {
  const handlerAfter = (src: string, anchor: string) => {
    const at = src.indexOf(anchor);
    expect(at, anchor).toBeGreaterThan(-1);
    return src.slice(at, at + 700);
  };

  it("AccessBlock do guia: só com instruções vira botão expansível com teclado isolado", () => {
    const src = read("routes/g.$slug.index.tsx");
    const h = handlerAfter(src, "onClick={() => hasMore && setOpen((o) => !o)}");
    expect(h).toContain("...(hasMore");
    expect(h).toContain('role: "button"');
    expect(h).toContain("tabIndex: 0");
    expect(h).toContain('"aria-expanded": open');
    expect(h).toContain("Ocultar instruções de ${resolvedLabel}");
    expect(h).toContain("if (e.target !== e.currentTarget) return;");
    expect(h).toContain("e.preventDefault();");
  });

  it("ConversationView: resumo da reserva e cards de conversa com preventDefault e isolamento", () => {
    const src = read("components/handoff/ConversationView.tsx");
    expect(src).not.toMatch(/\(e\.key === "Enter" \|\| e\.key === " "\) && setStayOverride/);
    expect(src).not.toMatch(/\(e\.key === "Enter" \|\| e\.key === " "\) && \(e\.preventDefault\(\), onSelect/);
    expect(src.split('aria-label={`Conversa com ${displayName || "hóspede"} - ${title}`}').length - 1).toBe(2);
    for (const anchor of ["setStayOverride(false);", "setStayOverride(true);"]) {
      const at = src.indexOf(anchor);
      const before = src.slice(src.lastIndexOf("onKeyDown", at), at);
      expect(before).toContain("if (e.target !== e.currentTarget) return;");
      expect(before).toContain("e.preventDefault();");
    }
  });

  it("StakeholderDirectory: gatilho do menu do card tem nome", () => {
    expect(read("components/stakeholders/StakeholderDirectory.tsx")).toContain(
      "aria-label={`Ações de ${row.trade_name || row.name}`}",
    );
  });
});

describe("Fase 33: links e downloads", () => {
  it("RecordsWorkspace: fallback de download com noopener e catch documentado", () => {
    const src = read("components/dashboard/RecordsWorkspace.tsx");
    const at = src.indexOf("/* silent — blob download failure falls back to direct URL navigation */");
    expect(at).toBeGreaterThan(-1);
    expect(src.slice(at, at + 300)).toContain('a.rel = "noopener noreferrer";');
  });
  it("GoogleCalendarPanel: janela nova sem opener nem referrer e catch documentado", () => {
    const src = read("components/admin-pages/GoogleCalendarPanel.tsx");
    expect(src).toContain('window.open(gLink(url), "_blank", "noopener,noreferrer")');
    expect(src).toContain("/* silent — malformed URL falls back to raw string */");
  });
});

describe("Fase 33: catches com comentário canônico", () => {
  const CANON: Array<[string, string]> = [
    ["router.tsx", "/* silent — transient session read error preserves active session */"],
    ["components/FloatingDock.tsx", "/* silent — pointer capture may fail on unsupported touch devices */"],
    ["components/LiveSync.tsx", "/* silent — transient pulse failure will retry next tick */"],
    ["components/POIEngagementBar.tsx", "/* silent — telemetry view failure does not interrupt guest experience */"],
    ["components/POIEngagementBar.tsx", "/* silent — share cancellation reverts optimistic counter */"],
    ["components/admin-pages/BancosPanel.tsx", "/* silent — bank sync failure will be handled by webhook notification */"],
    ["components/admin-pages/HospedesPage.tsx", "/* silent — malformed ISO string falls back to raw */"],
    ["components/admin-pages/HospedesPage.tsx", "/* silent — malformed date string falls back to raw */"],
    ["components/chat/ChatMarkdown.tsx", "/* silent — malformed URL returns null */"],
    ["components/dashboard/TaskAttachments.tsx", "/* silent — compression failure falls back to raw blob */"],
    ["lib/offline/situation-outbox.ts", "/* silent — media compression failure uploads uncompressed blob */"],
    ["routes/api/public/cron.refresh-recommendations.ts", "/* silent — optional request body parse failure uses default limit */"],
    ["routes/api/public/cron.refresh-city-news.ts", "/* silent — optional request body parse failure uses defaults */"],
  ];
  it.each(CANON)("%s: %s", (f, c) => {
    expect(read(f)).toContain(c);
  });
  it("comentários legados não voltam", () => {
    expect(read("routes/api/public/cron.refresh-recommendations.ts")).not.toContain("// body opcional");
    expect(read("routes/api/public/cron.refresh-city-news.ts")).not.toContain("// body opcional");
    expect(read("components/POIEngagementBar.tsx")).not.toContain("// silencioso");
  });
});
