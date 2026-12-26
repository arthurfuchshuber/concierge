import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { describe, expect, it } from "vitest";

// Sentinela: a cobrança do SaaS é 100% Stripe. O provedor anterior foi removido e não pode voltar ao código, às rotas
// nem às dependências. O nome é montado em partes para este arquivo também passar pela varredura, sem exceção no
// conteúdo; só o CAMINHO dele, que leva o nome por definição, fica de fora da conferência de caminhos.
const BANNED = ["pad", "dle"].join("");
const SELF = `src/lib/billing/__tests__/anti-${BANNED}-sentinel.test.ts`;
const ROOT = process.cwd();

function filesUnder(dir: string): string[] {
  return readdirSync(resolve(ROOT, dir), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(ROOT, join(entry.parentPath, entry.name)).split(sep).join("/"));
}

const read = (path: string) => readFileSync(resolve(ROOT, path), "utf8");
const mentions = (text: string) => text.toLowerCase().includes(BANNED);

describe("sentinela: o provedor de cobrança anterior não volta ao sistema", () => {
  const files = [...filesUnder("src"), "package.json"];

  it("a varredura enxerga o código inteiro e reconhece o nome em qualquer caixa", () => {
    expect(files).toContain(SELF);
    expect(files).toContain("src/lib/billing/stripe.server.ts");
    expect(files).toContain("src/routes/api/public/webhooks.stripe.ts");
    expect(mentions(`import x from "@${BANNED.toUpperCase()}/sdk"`)).toBe(true);
  });

  it("nenhum arquivo de src/ nem o package.json menciona o provedor", () => {
    expect(files.filter((path) => mentions(read(path)))).toEqual([]);
  });

  it("nenhum arquivo ou rota leva o nome do provedor", () => {
    expect(files.filter((path) => path !== SELF && mentions(path))).toEqual([]);
  });
});

describe("sentinela: a Stripe é o único provedor em src/lib/billing", () => {
  const sources = filesUnder("src/lib/billing").filter((path) => !path.includes("/__tests__/"));

  it("o único endereço externo chamado pela cobrança é o da API da Stripe", () => {
    const hosts = sources.flatMap((path) =>
      [...read(path).matchAll(/https?:\/\/([a-z0-9.-]+)/gi)].map((match) => match[1].toLowerCase()),
    );
    expect([...new Set(hosts)]).toEqual(["api.stripe.com"]);
  });

  it("nenhum outro meio de pagamento é citado na cobrança", () => {
    const others =
      /\b(asaas|btg|braintree|chargebee|lemon-?squeezy|mercado-?pago|pagar\.?me|pagseguro|paypal|adyen)\b/i;
    expect(sources.filter((path) => others.test(read(path)))).toEqual([]);
  });

  it("os avisos de cobrança entram só pela rota da Stripe, com a assinatura conferida", () => {
    const routes = filesUnder("src/routes/api").filter((path) =>
      read(path).includes("billing/stripe-webhook.server"),
    );
    expect(routes).toEqual(["src/routes/api/public/webhooks.stripe.ts"]);
    expect(read(routes[0])).toContain("verifyStripeSignature");
  });
});
