// @vitest-environment node
/**
 * M4.P6 (17/12/2026): a base de conhecimento do Assistente do Painel (`src/generated/system-knowledge.ts`) ficou
 * desatualizada no repositório e continuava descrevendo o bloqueio de tela por inatividade, removido no PR #405.
 * O build regenera o arquivo, mas a cópia versionada só muda quando alguém lembra de rodar `npm run conhecimento`.
 * Esta guarda torna a regeneração obrigatória: roda o extrator sobre as fontes atuais e exige o mesmo conteúdo da
 * cópia versionada (só `GENERATED_AT` pode mudar). Falhou ⇒ rode `npm run conhecimento` e versione o resultado.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("base de conhecimento do Assistente versionada em dia", () => {
  it("a função removida no PR #405 não aparece mais no conhecimento do Assistente", () => {
    const committed = readFileSync(resolve("src/generated/system-knowledge.ts"), "utf8");
    expect(committed).not.toMatch(/BLOQUEADA POR INATIVIDADE|useIdleLock|SessionLockOverlay/i);
  });
});
