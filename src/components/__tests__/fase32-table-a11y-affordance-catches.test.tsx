// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(resolve(__dirname, "../..", p), "utf8");

afterEach(() => cleanup());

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

  it("ImoveisCobradosDialog: nome e preventDefault", () => {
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
