import { describe, expect, it, vi } from "vitest";
import { DEFAULT_TOOL_TIMEOUT_MS, runToolWithTimeout, toolTimeoutMs } from "../tool-timeout";

describe("prazo por ferramenta do Assistente (14/12/2026)", () => {
  it("15 s por padrão; imagem e exportação têm prazo próprio para não perder a capacidade", () => {
    expect(DEFAULT_TOOL_TIMEOUT_MS).toBe(15_000);
    expect(toolTimeoutMs("listar_pendencias")).toBe(15_000);
    expect(toolTimeoutMs("gerar_imagem")).toBeGreaterThan(15_000);
    expect(toolTimeoutMs("exportar_relatorio_pdf")).toBeGreaterThan(15_000);
  });

  it("dentro do prazo devolve o resultado da ferramenta", async () => {
    const out = await runToolWithTimeout("x", async () => ({ ok: 1 }));
    expect(out).toEqual({ timedOut: false, value: { ok: 1 } });
  });

  it("vencido o prazo, devolve tempo_esgotado em vez de travar", async () => {
    vi.useFakeTimers();
    try {
      const p = runToolWithTimeout("listar_pendencias", () => new Promise(() => {}));
      await vi.advanceTimersByTimeAsync(15_000);
      await expect(p).resolves.toMatchObject({
        timedOut: true,
        value: { erro: "tempo_esgotado", ferramenta: "listar_pendencias" },
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("erro da própria ferramenta continua saindo como erro", async () => {
    await expect(
      runToolWithTimeout("x", async () => {
        throw new Error("falhou");
      }),
    ).rejects.toThrow("falhou");
  });
});
