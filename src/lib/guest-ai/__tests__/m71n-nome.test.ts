import { describe, expect, it } from "vitest";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import { execSync } from "node:child_process";

// M7.1-N · oráculo de TEXTO do prompt (sem custo de IA). N01–N20 e regressão N35–N42 do parecer do GPT.
const prompt = buildSystemPrompt("airbnb", {});

describe("M7.1-N · regra do primeiro nome no prompt", () => {
  it("N37 a regra não vive no código da Operational AI", () => {
    for (const f of ["src/lib/assistant", "src/lib/ai-core"]) {
      const out = execSync(`grep -rl "Uso do primeiro nome (M7.1-N)" ${f} || true`, { encoding: "utf8" });
      expect(out.trim()).toBe("");
    }
  });
});
