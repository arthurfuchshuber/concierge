import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// Fase 35: rótulos de formulário (WCAG 4.1.2) e catches canônicos.
// As janelas de perfil e de cartão são renderizadas de verdade (o nome acessível vem do <label> que envolve o
// campo); o resto é conferido no código-fonte, como nas fases anteriores.

const profile = vi.hoisted(() => ({
  profile: { full_name: "", birth_date: null, cpf: "", phone: "" },
  isAccountOwner: true,
}));

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@/lib/profile.functions", () => ({
  getMyProfile: vi.fn(async () => profile),
  updateMyProfile: vi.fn(),
  setMissingCpf: vi.fn(),
  setMyPhone: vi.fn(),
}));
vi.mock("@/hooks/useHasSession", () => ({ useHasSession: () => true }));
vi.mock("@/components/admin-pages/CompanySection", () => ({ CompanySection: () => null }));
vi.mock("@/lib/billing/billing.functions", () => ({
  // Nunca resolve: a janela fica no estado "carregando", com o campo de nome já na tela.
  createCardSetupIntent: vi.fn(() => new Promise(() => {})),
  finishCardSetup: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() } }));

import { CompleteProfileDialog } from "@/components/admin/CompleteProfileDialog";
import { CardSetupDialog } from "@/components/billing/CardSetupDialog";

const wrap = (ui: React.ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      {ui}
    </QueryClientProvider>,
  );

const src = (p: string) => readFileSync(resolve(process.cwd(), p), "utf-8");

describe("Fase 35 — campos nomeados pelo <label> que os envolve", () => {
  it("CompleteProfileDialog: nome, CPF e telefone recebem o texto do rótulo", async () => {
    wrap(<CompleteProfileDialog />);
    const nome = await screen.findByRole("textbox", { name: /Nome completo/ });
    expect(nome.closest("label")).not.toBeNull();
    expect(screen.getByRole("textbox", { name: /CPF/ }).closest("label")).not.toBeNull();
    expect(screen.getByRole("textbox", { name: /Telefone \(WhatsApp\)/ }).closest("label")).not.toBeNull();
    // Sem <label> aninhado (HTML inválido) dentro do rótulo do campo.
    expect(nome.closest("label")!.querySelector("label")).toBeNull();
  });

  it("CardSetupDialog: o input do nome no cartão é nomeado por 'Nome no cartão'", async () => {
    wrap(<CardSetupDialog open onOpenChange={() => {}} hasCard={false} />);
    const input = await screen.findByRole("textbox", { name: "Nome no cartão" });
    expect(input.closest("label")).not.toBeNull();
  });
});

describe("Fase 35 — aria-label nos campos sem rótulo associado", () => {
  const cases: Array<[string, string[]]> = [
    ["src/components/admin-pages/EquipePage.tsx", ['aria-label="E-mail do novo membro"']],
    ["src/components/admin/TagPicker.tsx", ['aria-label="Nomes das tags"', '<SelectTrigger aria-label="Categoria da tag">']],
    ["src/components/dashboard/OperationWorkspace.tsx", ['aria-label="Nota interna"']],
    [
      "src/components/playbook/PlaybookPage.tsx",
      ['aria-label="Texto da instrução"', 'aria-label={ariaLabel || placeholder || "Valor da instrução"}'],
    ],
    ["src/routes/_authenticated/admin.properties.$id.tsx", ['aria-label="Nome da categoria"']],
  ];
  it.each(cases)("%s", (file, needles) => {
    const s = src(file);
    for (const n of needles) expect(s).toContain(n);
  });

  it("PlaybookPage: as duas caixas de nota do anfitrião têm nome", () => {
    expect(src("src/components/playbook/PlaybookPage.tsx").match(/aria-label="Nota do anfitrião"/g)?.length).toBe(2);
  });

  it("textareas com aria-label: o atributo fica na própria <textarea>", () => {
    const pairs: Array<[string, string]> = [
      ["src/components/admin/TagPicker.tsx", "Nomes das tags"],
      ["src/components/dashboard/OperationWorkspace.tsx", "Nota interna"],
      ["src/components/playbook/PlaybookPage.tsx", "Texto da instrução"],
    ];
    for (const [f, label] of pairs) expect(src(f)).toMatch(new RegExp(`<textarea\\s+aria-label="${label}"`));
  });
});

const CATCHES: Array<[string, string, number?]> = [
  ["src/components/dashboard/OperationWorkspace.tsx", "preserve original block state if split recreation fails"],
  // 3 da Fase 35 (dentro dos .finally) + 2 da Fase 38 (caminhos de erro).
  ["src/components/dashboard/OperationWorkspace.tsx", "occupancy cache invalidation is best effort", 5],
  ["src/components/dashboard/ManualCleaningButton.tsx", "query invalidation failure is non-blocking"],
  ["src/components/stakeholders/AirbnbAccountFlow.tsx", "status check retried on next poll cycle"],
  ["src/components/ui/error-boundary.tsx", "telemetry reporting failure must not break error boundary fallback"],
  ["src/lib/offline/cache-age.ts", "restricted or corrupt browser storage falls back to unknown age"],
  ["src/lib/offline/situation-outbox.ts", "outbox listener error does not interrupt sync queue"],
  ["src/lib/offline/stage-outbox.ts", "IndexedDB deletion failure ignored"],
  ["src/lib/offline/sw-register.ts", "offline or unready service worker retries on next event"],
  ["src/lib/offline/sw-register.ts", "browser without service worker lifecycle events falls back to app version check"],
  ["src/lib/offline/sw-register.ts", "service worker update check is best effort"],
  ["src/lib/offline/sw-register.ts", "private mode or unsupported service worker proceeds without caching"],
  ["src/router.tsx", "sign-out cleanup is best effort on session reset"],
  ["src/routes/_authenticated/route.tsx", "restricted browser storage proceeds to redirect"],
  ["src/routes/_authenticated/route.tsx", "storage cleanup failure does not prevent unauthenticated redirect"],
  ["src/routes/g.$slug.explorar.tsx", "exploration search failure falls back to default list"],
  ["src/routes/g.$slug.index.tsx", "restricted history API still allows section change"],
  ["src/routes/g.$slug.index.tsx", "network glitch keeps current access and retries next cycle"],
  ["src/routes/g.$slug.index.tsx", "offline mode preserves last known state"],
  ["src/routes/g.$slug.index.tsx", "restricted browser storage relies on server-side state"],
  ["src/routes/g.$slug.index.tsx", "private mode theme change is session-only"],
  ["src/routes/g.$slug.index.tsx", "denied clipboard access leaves text visible for manual copy"],
  ["src/server.ts", "immutable headers cloned and applied"],
  ["src/start.ts", "preformed response bypasses error middleware"],
  ["src/routes/api/public/webhook-channex-reservas.ts", "queue ingestion failure returns 200 to avoid delivery storms"],
  ["src/routes/api/public/cron.refresh-airbnb-listings.ts", "schema registry seed from history is best effort"],
];

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

describe("Fase 35 — catches canônicos", () => {
  it.each(CATCHES)("%s: /* silent — %s */ logo na abertura do catch", (file, reason, count = 1) => {
    const re = new RegExp(`catch(?:\\s*\\(\\(?[^)]*\\)\\)?)?\\s*(?:=>\\s*)?\\{\\s*/\\* silent — ${esc(reason)} \\*/`, "g");
    expect(src(file).match(re)?.length ?? 0).toBe(count);
  });

  it("os comentários legados substituídos não voltaram", () => {
    const legacy: Array<[string, string]> = [
      ["src/components/dashboard/OperationWorkspace.tsx", 'Não deixa o bloqueio original "sumir"'],
      ["src/components/stakeholders/AirbnbAccountFlow.tsx", "tenta de novo no próximo ciclo"],
      ["src/components/ui/error-boundary.tsx", "telemetria nunca derruba o fallback"],
      ["src/lib/offline/cache-age.ts", "localStorage bloqueado ou conteúdo corrompido"],
      ["src/lib/offline/situation-outbox.ts", "ouvinte não derruba a fila"],
      ["src/lib/offline/sw-register.ts", "sem rede ou sem registro"],
      ["src/lib/offline/sw-register.ts", "navegador sem suporte aos eventos"],
      ["src/lib/offline/sw-register.ts", "navegador sem suporte, modo anônimo"],
      ["src/routes/_authenticated/route.tsx", "armazenamento do navegador em estado ruim"],
      ["src/routes/_authenticated/route.tsx", "Mesmo sem conseguir limpar"],
      ["src/routes/g.$slug.explorar.tsx", "fall through to fallback"],
      ["src/routes/g.$slug.index.tsx", "Navegador sem acesso ao histórico"],
      ["src/routes/g.$slug.index.tsx", "rede instável: mantém o acesso"],
      ["src/routes/g.$slug.index.tsx", "offline: mantém o último estado"],
      ["src/routes/g.$slug.index.tsx", "navegador sem armazenamento: o estado do servidor"],
      ["src/routes/g.$slug.index.tsx", "Armazenamento bloqueado (navegação privada, cota)"],
      ["src/routes/g.$slug.index.tsx", "Área de transferência negada pelo navegador"],
      ["src/server.ts", "Headers imutáveis"],
      ["src/start.ts", "Respostas já formadas"],
      ["src/routes/api/public/webhook-channex-reservas.ts", "Mesmo se a fila falhar"],
    ];
    for (const [f, text] of legacy) expect(src(f), `${f}: ${text}`).not.toContain(text);
  });

  it("os .catch(() => {}) vazios citados não voltaram", () => {
    expect(src("src/router.tsx")).not.toContain("signOut().catch(() => {})");
    expect(src("src/lib/offline/sw-register.ts")).not.toContain("update().catch(() => {})");
    expect(src("src/lib/offline/stage-outbox.ts")).not.toContain("idbApagar(k).catch(() => undefined)");
    expect(src("src/routes/api/public/cron.refresh-airbnb-listings.ts")).not.toContain(
      "seedSchemaRegistryFromHistory(supabaseAdmin).catch(() => null)",
    );
  });
});
