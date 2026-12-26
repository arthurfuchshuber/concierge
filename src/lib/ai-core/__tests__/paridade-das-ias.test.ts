/**
 * Paridade das duas IAs (decisão do titular, 26/12/2026): o que se faz em uma se faz na outra. O que ainda difere fica
 * em `EXCECOES`, com motivo. Diferença não declarada falha; exceção que deixou de existir também falha.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { catalogSpec } from "../catalog";
import { ELASTIC_EFFORT, HANDOFF_TOOL_NAME, SHORT_TIME_EFFORT } from "../elasticity";
import { buildChatBody, buildResponsesBody } from "../providers/lovable-gateway.server";
import { ROUTER_ESCALATION_MODEL, ROUTER_PRIMARY_MODEL } from "../router/policy";
import { ELASTIC_STEP_POLICY } from "@/lib/assistant/orchestration";
import { TURN_REASONING_EFFORT, turnModelId } from "@/lib/guest-ai/turn/contracts";

const read = (f: string) => readFileSync(f, "utf8");
function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? e.name === "__tests__"
        ? []
        : sources(join(dir, e.name))
      : /\.ts$/.test(e.name)
        ? [join(dir, e.name)]
        : [],
  );
}

/** O que difere hoje, com motivo. Ao igualar as duas, apague a linha. */
const EXCECOES: Record<string, string> = {
  passagem:
    "A IA do hóspede ainda não recebe a passagem: falta o teto de custo por resposta, que é decisão do titular.",
};

const painel = {
  principal: ROUTER_PRIMARY_MODEL,
  esforco: ELASTIC_STEP_POLICY.effortFor(),
  curto: ELASTIC_STEP_POLICY.retryEffort(),
  passagem: /modelDecides: true/.test(read("src/lib/assistant-run.server.ts")),
};
const guestSources = sources("src/lib/guest-ai").map(read).join("\n");
const hospede = {
  principal: turnModelId({}),
  esforco: TURN_REASONING_EFFORT,
  curto: /makeGenerator\("(\w+)"\)/.exec(read("src/lib/guest-ai/turn/generate.server.ts"))?.[1],
  passagem: /HANDOFF_TOOL|passar_ao_outro_modelo/.test(guestSources),
};

describe("paridade entre a IA do Painel e a IA do hóspede", () => {
  it("diferença só existe se estiver declarada, e exceção sem uso falha", () => {
    const diferentes = (Object.keys(painel) as Array<keyof typeof painel>).filter(
      (k) => painel[k] !== hospede[k],
    );
    expect(diferentes.sort()).toEqual(Object.keys(EXCECOES).sort());
  });

  it("nas duas, nos dois modelos, o esforço não vai no pedido", () => {
    for (const effort of [painel.esforco, hospede.esforco]) {
      expect(effort).toBe(ELASTIC_EFFORT);
      const req = (id: string) => ({
        spec: catalogSpec(id)!,
        messages: [{ role: "user" as const, content: "x" }],
        maxOutputTokens: 512,
        reasoningEffort: effort,
        responseFormat: "text" as const,
        temperature: null,
      });
      expect(buildChatBody(req(ROUTER_PRIMARY_MODEL))).not.toHaveProperty("reasoning_effort");
      expect(buildResponsesBody(req(ROUTER_ESCALATION_MODEL))).not.toHaveProperty("reasoning");
    }
    expect(painel.curto).toBe(SHORT_TIME_EFFORT);
  });

  it("nenhum modelo de texto escrito à mão fora do catálogo (o de imagem não é texto)", () => {
    const soltos = [
      ...sources("src/lib/guest-ai"),
      ...sources("src/lib/assistant"),
      ...sources("src/lib/ai-core"),
      "src/lib/assistant-run.server.ts",
    ]
      .filter((f) => !f.endsWith("ai-core/catalog.ts"))
      .filter((f) =>
        /["'`](openai\/gpt|google\/gemini-\d)(?![\w.-]*image)/.test(
          read(f).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ""),
        ),
      );
    expect(soltos).toEqual([]);
  });

  it("a ferramenta de passagem é definida uma vez só, no núcleo", () => {
    const donos = sources("src/lib").filter((f) => read(f).includes(`"${HANDOFF_TOOL_NAME}"`));
    expect(donos).toEqual(["src/lib/ai-core/elasticity.ts"]);
  });
});
