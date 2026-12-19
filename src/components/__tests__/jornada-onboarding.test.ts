import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Jornada do novo assinante (13/12/2026, board 1.1 até 9.2): passo a passo único de 6 etapas no lugar do checkout
 * antigo, cadastro do cartão sem cobrança e cobrança só a partir da ativação do imóvel.
 */
const root = resolve(__dirname, "../../..");
const read = (p: string) => readFileSync(resolve(root, p), "utf8");

describe("Jornada do novo assinante — estrutura", () => {
  it("o painel sem anúncio ativo abre o passo a passo (sem menu) e o checkout antigo não existe mais", () => {
    const admin = read("src/routes/_authenticated/admin.tsx");
    expect(admin).toContain("<OnboardingJourney");
    expect(admin).not.toMatch(/OnboardingCheckout|CheckoutConfirming|checkoutWait/);
    for (const gone of [
      "src/components/OnboardingCheckout.tsx",
      "src/components/billing/CheckoutConfirming.tsx",
      "src/routes/_authenticated/admin.jornada-onboarding.tsx",
      "src/components/stakeholders/AirbnbOnboarding.tsx",
      "src/components/stakeholders/AirbnbOnboardingSteps.tsx",
      "src/lib/tax-id.functions.ts",
    ]) expect(existsSync(resolve(root, gone))).toBe(false);
    expect(read("src/routeTree.gen.ts")).not.toContain("jornada-onboarding");
  });

  it("6 etapas na ordem do board e etapas ligadas ao estado do servidor", () => {
    const ui = read("src/components/onboarding/ui.tsx");
    const order = ["Seus dados", "Pagamento", "Conectar o Airbnb", "Importar anúncios", "Configurar o imóvel", "Ativar o imóvel"];
    let at = -1;
    for (const label of order) {
      const i = ui.indexOf(label);
      expect(i, label).toBeGreaterThan(at);
      at = i;
    }
    const j = read("src/components/onboarding/OnboardingJourney.tsx");
    for (const s of ["StepSeusDados", "StepPagamento", "CartaoOk", "StepAirbnb", "StepImportar", "StepConfigurar"]) expect(j).toContain(`<${s}`);
    // Volta da autorização do Airbnb: avisa a aba do passo a passo e limpa o endereço.
    expect(j).toContain('searchParams.get("airbnb")');
    expect(j).toContain("airbnb-oauth-return");
  });
});

describe("Jornada do novo assinante — cobrança", () => {
  it("cadastrar o cartão não cobra: SetupIntent, sem Checkout da Stripe", () => {
    const pg = read("src/components/onboarding/StepPagamento.tsx");
    expect(pg).toContain("createCardSetupIntent");
    expect(pg).toContain("confirmCardSetup");
    expect(pg).not.toMatch(/createCheckoutSession|redirectToCheckout/);
    expect(pg).toContain("A cobrança em seu cartão de crédito iniciará apenas quando o primeiro anúncio for ativado.");
  });

  it("só imóvel ativado conta como unidade; a ativação revalida e reverte se a Stripe recusar", () => {
    const cl = read("src/lib/billing/connected-listings.server.ts");
    expect(cl).toContain("hasActivation && !p.activated_at");
    const bf = read("src/lib/billing/billing.functions.ts");
    expect(bf).toContain("export const activateProperties");
    expect(bf).toMatch(/update\(\{ activated_at: null \}/);
    const acc = read("src/lib/airbnb-account.functions.ts");
    expect(acc).toContain("await markActivatedIfSubscribed(admin, propertyId)");
  });

  it("a migration da coluna de ativação existe e preenche quem já paga", () => {
    const sql = read("supabase/migrations/20261213210000_properties_activated_at.sql");
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS activated_at timestamptz/);
    expect(sql).toMatch(/'active', 'past_due', 'trialing', 'unpaid'/);
  });
});

describe("Jornada do novo assinante — textos e regras globais", () => {
  it("nenhuma tela da jornada cita o provedor de integração fora das instruções do Full", () => {
    for (const f of ["StepSeusDados", "StepPagamento", "StepAirbnb", "StepConfigurar", "OnboardingShell", "OnboardingJourney"]) {
      expect(read(`src/components/onboarding/${f}.tsx`), f).not.toMatch(/Channex/);
    }
  });

  it("links legais abrem em nova aba com rel seguro", () => {
    for (const f of ["StepSeusDados", "StepPagamento"]) {
      const s = read(`src/components/onboarding/${f}.tsx`);
      for (const m of s.matchAll(/target="_blank"[^>]*>/g)) expect(m[0], f).toContain('rel="noopener noreferrer"');
    }
  });

  it("botões da jornada declaram type", () => {
    for (const f of ["StepSeusDados", "StepPagamento", "StepAirbnb", "StepImportar", "StepConfigurar", "OnboardingShell", "ui", "fields"]) {
      const s = read(`src/components/onboarding/${f}.tsx`);
      for (const m of s.matchAll(/<button\b[^>]*>/g)) expect(m[0], f).toMatch(/type=/);
    }
  });
});

describe("8.7 — consulta das tarifas", () => {
  const src = readFileSync(resolve(__dirname, "../onboarding/StepImportar.tsx"), "utf8");
  it("não consulta de novo o anúncio que já sincronizou", () => {
    expect(src).toMatch(/if \(synced\.current\.has\(it\.propertyId\)\) continue;/);
  });
});

describe("cobrança acompanha a ativação", () => {
  const link = readFileSync(resolve(__dirname, "../../lib/airbnb-account.functions.ts"), "utf8");
  it("ativação automática (conta já assinante) recalcula a assinatura", () => {
    const fn = link.slice(link.indexOf("async function markActivatedIfSubscribed"), link.indexOf("async function finishLinked"));
    expect(fn).toContain('.eq("environment", stripeEnv())');
    expect(fn).toContain("enqueueBillingSync(prop.owner_id)");
  });
  it("gatilho do banco também reage à ativação", () => {
    const sql = readFileSync(resolve(__dirname, "../../../supabase/migrations/20261213233000_billing_sync_on_activation.sql"), "utf8");
    expect(sql).toMatch(/old\.activated_at is distinct from new\.activated_at/);
  });
});

describe("9.2 — só o item do checklist (Horários de entrada e saída)", () => {
  const cfg = readFileSync(resolve(__dirname, "../onboarding/StepConfigurar.tsx"), "utf8");
  const info = cfg.slice(cfg.indexOf("function InfoImovel"), cfg.indexOf("function fmtPhone"));
  it("mostra só Check-In e Checkout, com Voltar ao checklist e Abrir no Airbnb", () => {
    expect(info).toContain('label: "Check-In"');
    expect(info).toContain('label: "Checkout"');
    expect(info).toContain("Voltar ao checklist");
    expect(info).toContain("Abrir no Airbnb");
    for (const fora of ["Código do Portão", "Código da Porta", "Wi-Fi", "Endereço", "Capacidade"]) expect(info).not.toContain(fora);
  });
  it("9.0 sem etiqueta de seção nos códigos", () => {
    expect(cfg).not.toContain('title="Códigos de acesso"');
    expect(cfg).toContain('label="Código do Portão (opcional)"');
    expect(cfg).toContain('label="Código da Porta (opcional)"');
  });
});

describe("Board 14/12 — Voltar, aviso do Airbnb e formulários sem título", () => {
  const src = (f: string) => readFileSync(resolve(__dirname, `../onboarding/${f}`), "utf8");
  const ui = src("ui.tsx");
  it("Voltar no padrão dos botões: 50 px, curva 12, sem cor; 170 px à esquerda no computador e embaixo no celular", () => {
    const back = ui.slice(ui.indexOf("export function BackButton"), ui.indexOf("export function AirbnbLockNote"));
    expect(back).toContain("h-[50px]");
    expect(back).toContain("rounded-[12px]");
    expect(back).not.toMatch(/linear-gradient/);
    expect(back).toContain("md:order-1 md:w-[170px]");
    expect(back).toContain("md:order-2 md:flex-1");
  });
  it("Voltar só nas telas permitidas (4.1, 4.2, 7.1, 7.4b, 7.5, 8.1, 8.2, 8.6a, 8.6b, 9.0, 9.0b, 9.1, 9.1a)", () => {
    const n = (f: string) => (src(f).match(/<WithBack\b/g) ?? []).length;
    expect(n("StepPagamento.tsx")).toBe(2);
    expect(n("StepAirbnb.tsx")).toBe(3);
    expect(n("StepImportar.tsx")).toBe(4);
    expect(n("StepConfigurar.tsx")).toBe(3);
    expect(n("StepSeusDados.tsx")).toBe(0);
    expect(src("StepImportar.tsx")).not.toContain("Voltar à etapa anterior");
  });
  it("sem botão Alterar no Airbnb; aviso laranja (claro) / amarelo (escuro) acima dos botões", () => {
    const cfg = src("StepConfigurar.tsx");
    expect(cfg).not.toContain("Alterar no Airbnb");
    const acesso = cfg.slice(cfg.indexOf("function Acesso"), cfg.indexOf("function Checklist"));
    expect(acesso.indexOf("<AirbnbLockNote />")).toBeLessThan(acesso.indexOf("{salvarBtn}"));
    expect(ui).toContain("Caso queira alterar alguma informação que esteja bloqueada, faça direto no anúncio do Airbnb.");
    expect(ui).toContain("text-[#e0620d] dark:text-[#facc15]");
  });
  it("formulários com campos claros sem título (Seus Dados, Cartão, Acesso)", () => {
    expect(src("StepSeusDados.tsx")).not.toContain('title="Seus Dados"');
    expect(src("StepPagamento.tsx")).not.toContain('title="Cartão de Crédito"');
    expect(src("StepConfigurar.tsx")).not.toContain("Acesso do Hóspede ao Imóvel");
    expect(src("StepConfigurar.tsx")).not.toContain('title="Acesso ao Imóvel"');
  });
});

describe("Voltar nunca perde o que foi feito (titular, 16/12) — 8.1 → 7.5", () => {
  const src = readFileSync(resolve(__dirname, "../onboarding/StepImportar.tsx"), "utf8");
  const mig = readFileSync(
    resolve(__dirname, "../../../supabase/migrations/20261218210000_versiona_guarda_ativacao_cobranca.sql"),
    "utf8",
  );
  it("anúncios marcados, proprietário e gêmeos começam do rascunho guardado e são salvos a cada mudança", () => {
    expect(src).toContain("React.useState<string[]>(draft.picked)");
    expect(src).toContain("React.useState(draft.general)");
    expect(src).toContain("React.useState<Record<string, string>>(draft.exceptions)");
    expect(src).toContain("React.useState<Record<string, string>>(draft.twinOf)");
    expect(src).toContain("saveImportDraft({ picked, general, exceptions, twinOf })");
  });
  it("o rascunho só some depois da importação concluída e só guarda anúncios ainda disponíveis", () => {
    expect(src.indexOf("clearImportDraft();")).toBeGreaterThan(src.indexOf("const r = await importFn("));
    expect(src).toContain("c.filter((id) => ok.has(id))");
  });
  it("guarda da ativação de cobrança versionado sem recriar o que já existe em produção", () => {
    expect(mig).toContain("4a47dfcd44414f31b67feb01f727b3b2");
    expect(mig).toContain("IF NOT EXISTS");
    expect(mig).toContain("BEFORE UPDATE OF activated_at ON public.properties");
  });
});
