import { execFileSync } from "node:child_process";
import { describe, expect, it, vi } from "vitest";
import { modelFor } from "@/lib/llm/models";
import { TurnTrace } from "@/lib/assistant/turn-trace";
import { assistantVersion } from "@/lib/assistant/version-mark.server";

const base = await assistantVersion({});

describe("M8 · versão da IA do painel", () => {
  it("mesma configuração, mesmo código curto, com o que ele significa", async () => {
    expect(await assistantVersion({})).toEqual(base);
    for (const v of [base.code, base.prompt, base.tools]) expect(v).toMatch(/^[0-9a-f]{12}$/);
    expect(base).toMatchObject({
      build: "dev",
      primaryModel: modelFor("internal"),
      policy: null,
      keys: { core: false, router: false, elastic: false, webPrices: true },
    });
  });

  // cada chave ASSISTANT_* que muda a resposta, com um valor diferente do que vale com CORE e ROUTER ligados
  const ON = { ASSISTANT_AI_CORE: "on", ASSISTANT_AI_ROUTER: "on" };
  const KEYS: Record<string, string> = {
    ASSISTANT_AI_CORE: "off",
    ASSISTANT_AI_ROUTER: "off",
    ASSISTANT_AI_ELASTIC: "on",
    ASSISTANT_AI_PRIMARY_MODEL: "google/gemini-helium",
    ASSISTANT_WEB_PRICES: "off",
    ASSISTANT_AI_PRINCIPLES_PROMPT: "on",
  };
  /** Só escolhem o motor que desenha a imagem pedida; não mudam a resposta. */
  const OUT = ["ASSISTANT_IMAGE_MODEL", "ASSISTANT_IMAGE_QUALITY"];
  it.each(Object.entries(KEYS))("mudar %s muda o código", async (key, value) => {
    expect((await assistantVersion({ ...ON, [key]: value })).code).not.toBe(
      (await assistantVersion(ON)).code,
    );
  });

  it("toda chave ASSISTANT_* lida no código está classificada", () => {
    const out = execFileSync(
      "grep",
      [
        "-rhoE",
        "--include=*.ts",
        "--exclude-dir=__tests__",
        String.raw`((\[|\(|: |_ENV = |_KEY = )"|env\.)ASSISTANT_[A-Z0-9_]+`,
        "src/lib",
        "src/routes",
      ],
      { encoding: "utf8" },
    );
    const used = new Set(out.match(/ASSISTANT_[A-Z0-9_]+/g));
    expect([...used].filter((k) => !(k in KEYS) && !OUT.includes(k))).toEqual([]);
    expect(used.size).toBeGreaterThan(5);
  });

  it("nunca copia o valor de uma chave", async () => {
    expect(
      JSON.stringify(await assistantVersion({ ASSISTANT_WEB_PRICES: "segredo-colado" })),
    ).not.toContain("segredo");
  });

  it("mudar o roteiro ou uma ferramenta muda o código", async () => {
    const load = async () => (
      vi.resetModules(),
      (await import("@/lib/assistant/version-mark.server")).assistantVersion({})
    );
    vi.doMock("@/lib/assistant/persona", () => ({ PERSONA: "outra" }));
    const persona = await load();
    vi.doUnmock("@/lib/assistant/persona");
    expect(persona.code).not.toBe(base.code);
    expect(persona.tools).toBe(base.tools);
    vi.doMock("@/lib/assistant/tools.server", () => ({
      buildAssistantTools: () => [{ name: "x", description: "y", parameters: {} }],
    }));
    const tools = await load();
    vi.doUnmock("@/lib/assistant/tools.server");
    expect(tools.code).not.toBe(base.code);
    expect(tools.prompt).toBe(base.prompt);
  });

  it("vai no rastro da resposta; sem versão, o rastro sai como antes", () => {
    const trace = new TurnTrace();
    const meta = () => JSON.parse(JSON.stringify(trace.toMeta("completed")));
    expect(meta()).not.toHaveProperty("version");
    trace.version = base;
    expect(meta().version).toEqual(base);
  });
});
