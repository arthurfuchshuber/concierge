import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * 14/12/2026 — minimizar o app ou fechar a aba não pode matar o turno do Assistente. A rota SSE é só ouvinte:
 * o turno não recebe o sinal da conexão, só um prazo de segurança longo, e fica sob o `waitUntil` do Worker.
 */
const src = readFileSync("src/routes/api/assistant-stream.ts", "utf8");

describe("Assistente: turno desacoplado da conexão", () => {
  it("o turno nunca recebe o sinal da requisição", () => {
    expect(src).not.toMatch(/signal:\s*request\.signal/);
    expect(src).toMatch(/signal:\s*AbortSignal\.timeout\(TURN_SAFETY_TIMEOUT_MS\)/);
  });

  it("o prazo de segurança fica acima do turno mais longo (≥ 3 min)", () => {
    const ms = Number(/TURN_SAFETY_TIMEOUT_MS = ([\d_]+)/.exec(src)?.[1]?.replace(/_/g, ""));
    expect(ms).toBeGreaterThanOrEqual(180_000);
  });

  it("com o Worker, o turno fica sob o ciclo de vida da requisição", () => {
    expect(src).toMatch(/if \(backgroundAvailable\(\)\) await runInBackground\(\(\) => turn\)/);
  });

  it("fechar a conexão só para de escrever, não cancela o turno", () => {
    expect(src).toMatch(/cancel\(\)\s*\{[^}]*closed = true;[^}]*\}/);
  });
});
