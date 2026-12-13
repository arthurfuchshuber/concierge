import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(resolve(__dirname, "../..", p), "utf8");

const FILES = [
  "lib/app-version.ts",
  "lib/friendly-error.ts",
  "lib/media-upload.ts",
  "lib/offline/service-draft.ts",
  "lib/offline/stage-outbox.ts",
  "lib/offline/sw-register.ts",
  "lib/window-restore.ts",
  "routes/__root.tsx",
  "routes/_authenticated/admin.dashboard.tsx",
  "routes/g.$slug.explorar.tsx",
];

const LEGACY = [
  "/* segue */",
  "/* idem */",
  "/* nada a fazer */",
  "/* silencioso */",
  "/* sem armazenamento */",
  "/* já estava morto */",
  "/* segue para a recarga */",
];

describe("Fase 30: catches com comentário canônico", () => {
  it.each(FILES)("%s sem comentários legados", (f) => {
    const src = read(f);
    for (const legacy of LEGACY) expect(src).not.toContain(legacy);
  });

  it("comentários canônicos nos pontos citados", () => {
    const has = (f: string, c: string, n = 1) =>
      expect(read(f).split(c).length - 1).toBeGreaterThanOrEqual(n);
    has("lib/app-version.ts", "/* silent — service worker messaging may fail */");
    has("lib/app-version.ts", "/* silent — cache storage API may fail or be restricted */");
    has("lib/app-version.ts", "/* silent — service worker update may fail or be offline */");
    has("lib/friendly-error.ts", "/* silent — message is not a valid JSON string */");
    has("lib/media-upload.ts", "/* silent — XHR request already aborted or terminated */", 2);
    has("lib/offline/service-draft.ts", "/* silent — IndexedDB may be restricted in private browsing */", 2);
    has("lib/offline/stage-outbox.ts", "/* silent — IndexedDB may be restricted in private browsing */");
    has("lib/offline/sw-register.ts", "/* silent — service worker controller may not be active */");
    has("lib/offline/sw-register.ts", "/* silent — service worker registrations may fail */");
    has("lib/offline/sw-register.ts", "/* silent — browser storage may be restricted */", 3);
    has("lib/window-restore.ts", "/* silent — browser storage may be restricted */");
    has("routes/_authenticated/admin.dashboard.tsx", "/* silent — browser storage may be restricted */");
    has("routes/g.$slug.explorar.tsx", "/* silent — POI engagement fetch is non-blocking */", 2);
  });
});

describe("Fase 30: acessibilidade de diálogos e controles", () => {
  it("LinkGuidesDialog descreve a janela com ResponsiveDialogDescription", () => {
    const src = read("components/admin/LinkGuidesDialog.tsx");
    expect(src).toMatch(/import \{[^}]*ResponsiveDialogDescription[^}]*\} from "@\/components\/ResponsiveDialog"/);
    expect(src).toContain('<ResponsiveDialogDescription className="text-xs text-muted-foreground">');
  });

  it("MeuPerfilPage: CPF bloqueado não finge ser botão", () => {
    // 13/12/2026 (PR #371): campo bloqueado sem cadeado; o motivo aparece ao clicar (LockedHint).
    const src = read("components/admin-pages/MeuPerfilPage.tsx");
    const at = src.indexOf('<LockedHint message="Alteração apenas via suporte.">');
    expect(at).toBeGreaterThan(-1);
    const field = src.slice(at, src.indexOf("</LockedHint>", at));
    expect(field).not.toContain('role="button"');
    expect(field).toContain('aria-disabled="true"');
  });

  it("ClientSwitcher: sair da visualização responde a Enter/Espaço", () => {
    const src = read("components/admin/ClientSwitcher.tsx");
    const at = src.indexOf('aria-label="Sair da visualização"');
    const tag = src.slice(src.lastIndexOf("<span", at), at);
    expect(tag).toContain('role="button"');
    expect(tag).toContain("onKeyDown=");
    expect(tag).toMatch(/e\.key === "Enter" \|\| e\.key === " "/);
  });

  it("página de erro: botão com type=button", () => {
    expect(read("lib/error-page.ts")).toContain('<button type="button" class="primary"');
  });
});
