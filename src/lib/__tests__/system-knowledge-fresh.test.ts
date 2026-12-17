// @vitest-environment node
/**
 * M4.P6 (17/12/2026): a base de conhecimento do Assistente do Painel (`src/generated/system-knowledge.ts`) ficou
 * desatualizada no repositório e continuava descrevendo o bloqueio de tela por inatividade, removido no PR #405.
 * O build regenera o arquivo, mas a cópia versionada só muda quando alguém lembra de rodar `npm run conhecimento`.
 * Esta guarda torna a regeneração obrigatória: roda o extrator sobre as fontes atuais e exige o mesmo conteúdo da
 * cópia versionada (só `GENERATED_AT` pode mudar). Falhou ⇒ rode `npm run conhecimento` e versione o resultado.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

const strip = (s: string) => s.replace(/^export const GENERATED_AT = .*$/m, "");

describe("base de conhecimento do Assistente versionada em dia", () => {
  it("regenerar a partir das fontes atuais dá o mesmo conteúdo da cópia versionada", () => {
    const repo = resolve(".");
    const root = mkdtempSync(join(tmpdir(), "knowledge-fresh-"));
    try {
      mkdirSync(join(root, "src"), { recursive: true });
      for (const d of ["lib", "components", "routes"]) symlinkSync(join(repo, "src", d), join(root, "src", d));
      symlinkSync(join(repo, "docs"), join(root, "docs"));
      const run = spawnSync(process.execPath, [join(repo, "scripts/extract-system-knowledge.mjs")], { cwd: root, encoding: "utf8" });
      expect(run.status, run.stderr).toBe(0);
      const fresh = readFileSync(join(root, "src/generated/system-knowledge.ts"), "utf8");
      const committed = readFileSync(join(repo, "src/generated/system-knowledge.ts"), "utf8");
      expect(strip(committed) === strip(fresh), "rode `npm run conhecimento` e versione src/generated/system-knowledge.ts").toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 60_000);
  it("a função removida no PR #405 não aparece mais no conhecimento do Assistente", () => {
    const committed = readFileSync(resolve("src/generated/system-knowledge.ts"), "utf8");
    expect(committed).not.toMatch(/BLOQUEADA POR INATIVIDADE|useIdleLock|SessionLockOverlay/i);
  });
});
