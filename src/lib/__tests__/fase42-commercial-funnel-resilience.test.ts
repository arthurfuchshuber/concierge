import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Fase 42 (consentimento e confirmação de e-mail). A validação de CNPJ do antigo checkout
 * saiu com a jornada do novo assinante (13/12/2026): a empresa é validada na tela Seus Dados pelo validador da
 * Receita (`company-profile`), e o cartão é cadastrado sem cobrança no passo a passo.
 */
describe("Fase 42 — consentimento (LGPD/Stripe) e confirmação de e-mail", () => {
  const root = resolve(__dirname, "../../..");
  const read = (p: string) => readFileSync(resolve(root, p), "utf8");
  const legalLinks = (src: string) =>
    [...src.matchAll(/<a\s[^>]*href="\/(termos|privacidade)"[^>]*>/g)].map((m) => ({ which: m[1], tag: m[0] }));

  for (const [file, expected] of [
    ["src/routes/auth.tsx", 2],
    ["src/components/onboarding/StepSeusDados.tsx", 2],
  ] as const) {
    it(`${file}: links de Termos e Privacidade abrem em nova aba com rel seguro`, () => {
      const links = legalLinks(read(file));
      expect(links.length).toBe(expected);
      expect(links.filter((l) => l.which === "termos").length).toBe(expected / 2);
      for (const l of links) {
        expect(l.tag).toContain('target="_blank"');
        expect(l.tag).toContain('rel="noopener noreferrer"');
      }
    });
  }

  it("cartão do passo a passo: consentimento e autorização de cobrança recorrente a partir da 1ª ativação", () => {
    const src = read("src/components/onboarding/StepPagamento.tsx");
    expect(src).toContain("Ao cadastrar o cartão, você concorda com os");
    expect(src).toContain("autoriza a cobrança recorrente, a partir da 1ª ativação, conforme a");
    expect(src).toMatch(/to="\/termos" target="_blank" rel="noopener noreferrer"/);
    expect(src).toMatch(/to="\/privacidade" target="_blank" rel="noopener noreferrer"/);
  });

  it("/auth: cadastro sem sessão mostra 'Confirme seu e-mail' com reenvio a partir de 60 s", () => {
    const src = read("src/routes/auth.tsx");
    expect(src).toMatch(/const \{ data, error \} = await supabase\.auth\.signUp/);
    expect(src).toContain("if (data?.session)");
    expect(src).toContain("setPendingConfirmEmail(");
    expect(src).toContain("Confirme seu e-mail");
    expect(src).toMatch(/supabase\.auth\.resend\(\{\s*type: "signup",\s*email: pendingConfirmEmail/);
    expect(src).toContain("setResendCooldown(60)");
    expect(src).toContain("Usar outro e-mail / Voltar");
    expect(src).toContain("Ao continuar, você concorda com nossos");
    expect(src).not.toContain("Conta criada! Verifique seu email para confirmar.");
  });
});
