import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

import {
  checkCnpjWithAuthorities,
  CNPJ_OFFLINE_WARNING,
  CNPJ_PRIMARY_TIMEOUT_MS,
  CNPJ_SECONDARY_TIMEOUT_MS,
} from "../tax-id.functions";

// CNPJ com dígitos verificadores válidos (Banco do Brasil, sede).
const VALID = "00000000000191";
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("Fase 42 — CNPJ resiliente (BrasilAPI → ReceitaWS → dígitos)", () => {
  it("CNPJ com dígitos inválidos é recusado antes de qualquer chamada HTTP", async () => {
    const fetchImpl = vi.fn();
    const r = await checkCnpjWithAuthorities("12345678000100", fetchImpl);
    expect(r.ok).toBe(false);
    expect(r.error).toBe("CNPJ inválido.");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("BrasilAPI ATIVA → sucesso com nome e situação, sem consultar a ReceitaWS; usa timeout de 5 s", async () => {
    const fetchImpl = vi.fn(async () => json(200, { razao_social: "BANCO DO BRASIL SA", descricao_situacao_cadastral: "ATIVA" }));
    const r = await checkCnpjWithAuthorities(VALID, fetchImpl);
    expect(r).toMatchObject({ ok: true, kind: "cnpj", name: "BANCO DO BRASIL SA", status: "ATIVA" });
    expect(r.warning).toBeUndefined();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("brasilapi.com.br");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(CNPJ_PRIMARY_TIMEOUT_MS).toBe(5000);
    expect(CNPJ_SECONDARY_TIMEOUT_MS).toBe(4000);
  });

  it("BrasilAPI 404 → não encontrado (não cai no fallback)", async () => {
    const fetchImpl = vi.fn(async () => json(404, {}));
    const r = await checkCnpjWithAuthorities(VALID, fetchImpl);
    expect(r).toMatchObject({ ok: false, error: "CNPJ não encontrado na Receita Federal." });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("situação diferente de ATIVA é recusada (BrasilAPI)", async () => {
    const fetchImpl = vi.fn(async () => json(200, { razao_social: "X LTDA", descricao_situacao_cadastral: "BAIXADA" }));
    const r = await checkCnpjWithAuthorities(VALID, fetchImpl);
    expect(r.ok).toBe(false);
    expect(r.status).toBe("BAIXADA");
    expect(r.error).toMatch(/BAIXADA/);
  });

  it("BrasilAPI com timeout → ReceitaWS ATIVA valida (timeout de 4 s)", async () => {
    const fetchImpl = vi.fn(async (url: string) => {
      if (url.includes("brasilapi")) throw new DOMException("The operation timed out.", "TimeoutError");
      return json(200, { status: "OK", nome: "EMPRESA RWS LTDA", situacao: "ATIVA" });
    });
    const r = await checkCnpjWithAuthorities(VALID, fetchImpl);
    expect(r).toMatchObject({ ok: true, name: "EMPRESA RWS LTDA", status: "ATIVA" });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    const [url2, init2] = fetchImpl.mock.calls[1] as unknown as [string, RequestInit];
    expect(url2).toBe(`https://receitaws.com.br/v1/cnpj/${VALID}`);
    expect(init2.signal).toBeInstanceOf(AbortSignal);
  });

  it("BrasilAPI 5xx → ReceitaWS com situação INAPTA é recusada", async () => {
    const fetchImpl = vi.fn(async (url: string) =>
      url.includes("brasilapi") ? json(503, {}) : json(200, { status: "OK", nome: "Y", situacao: "INAPTA" }),
    );
    const r = await checkCnpjWithAuthorities(VALID, fetchImpl);
    expect(r.ok).toBe(false);
    expect(r.status).toBe("INAPTA");
  });

  it("ReceitaWS status ERROR → não encontrado", async () => {
    const fetchImpl = vi.fn(async (url: string) =>
      url.includes("brasilapi") ? json(500, {}) : json(200, { status: "ERROR", message: "CNPJ inválido" }),
    );
    const r = await checkCnpjWithAuthorities(VALID, fetchImpl);
    expect(r).toMatchObject({ ok: false, error: "CNPJ não encontrado na Receita Federal." });
  });

  it("as duas APIs fora do ar → aceita pelos dígitos com aviso, sem lançar", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    const r = await checkCnpjWithAuthorities(VALID, fetchImpl);
    expect(r).toEqual({
      ok: true,
      kind: "cnpj",
      digits: VALID,
      formatted: "00.000.000/0001-91",
      name: null,
      status: "ATIVA",
      warning: CNPJ_OFFLINE_WARNING,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("catches da consulta externa levam o comentário canônico silent", () => {
    const src = readFileSync(resolve(__dirname, "../tax-id.functions.ts"), "utf8");
    expect(src).toContain("/* silent — secondary tax authority api timeout or failure falls back to check digits */");
    expect(src).toContain("/* silent — primary tax authority api timeout or failure falls back to ReceitaWS */");
  });
});

describe("Fase 42 — consentimento (LGPD/Stripe) e confirmação de e-mail", () => {
  const root = resolve(__dirname, "../../..");
  const read = (p: string) => readFileSync(resolve(root, p), "utf8");
  const legalLinks = (src: string) =>
    [...src.matchAll(/<a\s[^>]*href="\/(termos|privacidade)"[^>]*>/g)].map((m) => ({ which: m[1], tag: m[0] }));

  for (const [file, expected] of [
    ["src/routes/auth.tsx", 2],
    ["src/components/OnboardingCheckout.tsx", 4],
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

  it("checkout: consentimento no passo 1 e autorização de cobrança recorrente no passo 2", () => {
    const src = read("src/components/OnboardingCheckout.tsx");
    expect(src).toContain("Ao prosseguir, você concorda com nossos");
    expect(src).toContain("autoriza a cobrança recorrente conforme a");
    expect(src.indexOf("<>Continuar</>")).toBeLessThan(src.indexOf("Ao prosseguir, você concorda"));
    expect(src.indexOf("página segura de pagamento")).toBeLessThan(src.indexOf("Ao assinar, você concorda"));
  });

  it("/auth: cadastro sem sessão mostra 'Confirme seu e-mail' com reenvio limitado a 30 s", () => {
    const src = read("src/routes/auth.tsx");
    expect(src).toMatch(/const \{ data, error \} = await supabase\.auth\.signUp/);
    expect(src).toContain("if (data?.session)");
    expect(src).toContain("setPendingConfirmEmail(");
    expect(src).toContain("Confirme seu e-mail");
    expect(src).toMatch(/supabase\.auth\.resend\(\{\s*type: "signup",\s*email: pendingConfirmEmail/);
    expect(src).toContain("setResendCooldown(30)");
    expect(src).toContain("Usar outro e-mail / Voltar");
    expect(src).toContain("Ao continuar, você concorda com nossos");
    expect(src).not.toContain("Conta criada! Verifique seu email para confirmar.");
  });
});
