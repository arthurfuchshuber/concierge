// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BANK_RETURN_CHANNEL,
  announceBankReturn,
  bankReturnOrigin,
  bankReturnUrl,
  integrationsReturnHref,
  listenBankReturn,
  parseBankReturn,
  parseIntegrationsReturn,
} from "../bank-return";

// Volta do banco (29/12/2026): a autorização do Open Finance tem de terminar sozinha e devolver a pessoa ao
// ConciergeIA, sem a página parada do Malvo nem a janela presa em "Continuar para a instituição".

describe("endereço de retorno registrado no Malvo", () => {
  it("só um endereço HTTPS do próprio app é registrado", () => {
    expect(bankReturnOrigin(["https://conciergeia.app"])).toBe("https://conciergeia.app");
    expect(bankReturnOrigin([null, "https://www.conciergeia.app/admin/integracoes"])).toBe("https://www.conciergeia.app");
    expect(bankReturnOrigin(["https://id-preview--c6a061b9-4ae8-4241-9a99-3375bda32242.lovable.app"])).toBe("https://id-preview--c6a061b9-4ae8-4241-9a99-3375bda32242.lovable.app");
  });
  it("endereço de fora, sem HTTPS, local ou ilegível nunca é registrado", () => {
    expect(bankReturnOrigin(["https://evil.example", "http://conciergeia.app", "http://localhost:8080", "nada", "", undefined])).toBeNull();
    expect(bankReturnOrigin(["https://conciergeia.app.evil.example", "https://x--outro-projeto.lovable.app"])).toBeNull();
  });
  it("o endereço leva só o alcance, nunca os nomes reservados do Malvo", () => {
    const url = new URL(bankReturnUrl("https://conciergeia.app", "pf"));
    expect(url.pathname).toBe("/banco/retorno");
    expect([...url.searchParams.keys()]).toEqual(["alcance"]);
  });
});

describe("leitura do retorno", () => {
  it("lê o que o Malvo acrescenta e ignora valores estranhos", () => {
    expect(parseBankReturn("?alcance=pf&malvoFlowId=x&itemId=959fe61e-aaaa&status=SUCCESS", 5)).toEqual({ scope: "pf", status: "SUCCESS", itemId: "959fe61e-aaaa", at: 5 });
    expect(parseBankReturn("?alcance=pj&status=ERROR&message=oi", 5)).toEqual({ scope: "pj", status: "ERROR", itemId: null, at: 5 });
    expect(parseBankReturn("?alcance=pf&status=QUALQUER&itemId=<script>", 5)).toEqual({ scope: "pf", status: "CLOSED", itemId: null, at: 5 });
    expect(parseBankReturn("?status=SUCCESS&itemId=a", 5)).toBeNull();
  });
  it("quando a página não se fecha, o resultado segue para Integrações e é lido lá", () => {
    const href = integrationsReturnHref({ scope: "pf", status: "SUCCESS", itemId: "abc-1" });
    expect(href.startsWith("/admin/integracoes?")).toBe(true);
    expect(parseIntegrationsReturn(href.slice(href.indexOf("?")), 9)).toEqual({ scope: "pf", status: "SUCCESS", itemId: "abc-1", at: 9 });
    expect(parseIntegrationsReturn("?btg=connected", 9)).toBeNull();
  });
});

describe("aviso entre as abas", () => {
  afterEach(() => window.localStorage.clear());

  it("a tela que abriu a janela recebe o retorno do seu alcance, uma vez só, mesmo se dormia", () => {
    const got = vi.fn();
    const stop = listenBankReturn("pf", 100, got);
    announceBankReturn({ scope: "pj", status: "SUCCESS", itemId: "outro", at: 200 });
    window.dispatchEvent(new Event("focus"));
    expect(got).not.toHaveBeenCalled();
    announceBankReturn({ scope: "pf", status: "SUCCESS", itemId: "meu", at: 300 });
    window.dispatchEvent(new Event("focus"));
    window.dispatchEvent(new StorageEvent("storage", { key: BANK_RETURN_CHANNEL, newValue: window.localStorage.getItem(BANK_RETURN_CHANNEL) }));
    expect(got).toHaveBeenCalledTimes(1);
    expect(got).toHaveBeenCalledWith({ scope: "pf", status: "SUCCESS", itemId: "meu", at: 300 });
    stop();
    announceBankReturn({ scope: "pf", status: "SUCCESS", itemId: "depois", at: 400 });
    window.dispatchEvent(new Event("focus"));
    expect(got).toHaveBeenCalledTimes(1);
  });
  it("retorno antigo, de uma conexão anterior, não conclui a conexão de agora", () => {
    const got = vi.fn();
    announceBankReturn({ scope: "pf", status: "SUCCESS", itemId: "velho", at: 50 });
    const stop = listenBankReturn("pf", 100, got);
    window.dispatchEvent(new Event("focus"));
    expect(got).not.toHaveBeenCalled();
    stop();
  });
});

describe("ligação das peças", () => {
  const read = (p: string) => readFileSync(p, "utf8");
  it("a página de retorno avisa, tenta se fechar e, se não fecha, vira Integrações", () => {
    const src = read("src/routes/banco.retorno.tsx");
    expect(src).toContain("announceBankReturn(r)");
    expect(src).toContain("window.close()");
    expect(src).toContain("integrationsReturnHref(r)");
  });
  it("a janela de bancos escuta a volta do banco e o token nasce com o endereço de retorno", () => {
    expect(read("src/components/admin-pages/BancosPanel.tsx")).toContain("listenBankReturn(scope, started");
    expect(read("src/lib/malvo.functions.ts")).toContain("bankReturnOrigin(");
    expect(read("src/lib/malvo.server.ts")).toContain('options["oauthRedirectUri"] = bankReturnUrl(returnOrigin, scope)');
  });
});
