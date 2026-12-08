import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

/** Fase 2 de resiliência (08/12/2026): nada de falha engolida em silêncio; limites de erro no painel e no guia. */
const SRC = path.resolve(__dirname, "..", "..");
const ler = (f: string) => readFileSync(path.join(SRC, f), "utf8");

describe("catches de negócio registram a falha", () => {
  it("auditoria da transferência de proprietário", () => {
    expect(ler("lib/properties.functions.ts")).toContain(
      'console.warn("[properties] Falha ao registrar auditoria de transferência de proprietário:", e)',
    );
  });
  it("auditoria de permissão", () => {
    expect(ler("lib/member-permissions.functions.ts")).toContain(
      'console.warn("[permissions] Falha ao gravar auditoria de alteração de permissão:", e)',
    );
  });
  it("desinscrição de push (navegador e servidor)", () => {
    const s = ler("lib/push-client.ts");
    const corpo = s.slice(s.indexOf("export async function disablePush"), s.indexOf("export function listenToPushMessages"));
    expect(corpo).not.toMatch(/catch\s*\{\s*\}/);
    expect(corpo).toContain('console.warn("[push] Falha ao desinscrever no navegador:", e)');
    expect(corpo).toContain('console.warn("[push] Falha ao desinscrever no servidor:", e)');
  });
  it("fiscal: nenhum catch só com comentário nos caminhos de arquivos e eventos", () => {
    const s = ler("lib/fiscal/service.server.ts");
    expect(s).not.toMatch(/catch\s*\{\s*\/\*[^*]*\*\/\s*\}/);
    expect((s.match(/warnFiscal\("/g) ?? []).length).toBeGreaterThanOrEqual(4);
  });
});

describe("warnFiscal", () => {
  it("leva os ids e mascara CPF/CNPJ na mensagem", async () => {
    vi.doMock("@/lib/connection-key-crypto.server", () => ({ decryptConnectionKey: vi.fn(), encryptConnectionKey: vi.fn() }));
    const { warnFiscal } = await import("@/lib/fiscal/service.server");
    const w = vi.spyOn(console, "warn").mockImplementation(() => {});
    warnFiscal("reparo: falha ao guardar XML/PDF", { documentId: "d1" }, new Error("tomador 12345678901 recusado"));
    const [titulo, dados] = w.mock.calls[0]!;
    expect(titulo).toBe("[fiscal] reparo: falha ao guardar XML/PDF");
    expect(dados).toMatchObject({ documentId: "d1", erro: { nome: "Error" } });
    expect(JSON.stringify(dados)).not.toContain("12345678901");
    expect(JSON.stringify(dados)).toContain("123***01");
    w.mockRestore();
  });
});

describe("limites de erro nas rotas", () => {
  it("painel: o limite envolve só o Outlet; filas e tempo real ficam fora (sobrevivem à falha)", () => {
    const s = ler("routes/_authenticated/admin.tsx");
    const bloco = s.slice(s.indexOf("<LiveSync />"), s.indexOf("</ErrorBoundary>"));
    const limite = bloco.indexOf("<ErrorBoundary");
    expect(limite).toBeGreaterThan(0);
    for (const fora of ["<LiveSync />", "<SituationOutboxRunner />", "<StageOutboxRunner />"])
      expect(bloco.indexOf(fora), fora).toBeLessThan(limite);
    expect(bloco.indexOf("<Outlet />")).toBeGreaterThan(limite);
    expect(bloco).toContain("resetKeys={[pathname]}");
    expect(s).toMatch(/errorComponent: \(\{ error, reset \}\) => <AdminAreaError/);
  });
  it("guia público tem tela de erro própria para o hóspede", () => {
    const s = ler("routes/g.$slug.index.tsx");
    expect(s).toContain("errorComponent: GuideLoadError");
    expect(s).toContain("Não foi possível carregar as informações do guia no momento.");
    expect(s).toContain("window.location.reload()");
  });
});
