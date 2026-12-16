import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const script: Array<"tool" | "text" | "fail"> = [];

vi.mock("@/lib/ai-cost/metered-fetch.server", async (orig) => ({
  ...(await orig<object>()),
  meteredFetch: async () => {
    const kind = script.shift();
    if (kind === "fail")
      return { res: new Response("erro", { status: 400 }), settle: async () => undefined };
    const output =
      kind === "tool"
        ? [{ type: "function_call", name: "ler", call_id: "c1", arguments: "{}" }]
        : [{ type: "message", content: [{ type: "output_text", text: "pronto" }] }];
    const payload = { output, usage: { input_tokens: 10, output_tokens: 2 } };
    const body = `data: ${JSON.stringify({ type: "response.completed", response: payload })}\n\n`;
    return { res: new Response(body, { status: 200 }), settle: async () => undefined };
  },
}));

beforeEach(() => {
  vi.stubEnv("LOVABLE_API_KEY", "teste");
  script.length = 0;
});
afterEach(() => vi.unstubAllEnvs());

/** 7.2.10-A2: o mesmo roteiro roda no laço antigo e no laço da fundação comum (ai-core). */
let engine: "legacy" | "ai-core" = "legacy";
const COST = { origin: "panel.assistant", tenantId: "t" } as never;
const tool = {
  name: "ler",
  description: "",
  parameters: { type: "object", properties: {} },
  execute: async () => ({ ok: 1 }),
};

describe.each(["legacy", "ai-core"] as const)("motor %s", (eng) => {
  beforeEach(() => {
    engine = eng;
  });

  describe("M7.2 7.2.1-B: cada chamada ao modelo é medida", () => {
    it("dois passos (ferramenta e texto) ⇒ duas medições com tokens", async () => {
      script.push("tool", "text");
      const { runAgent } = await import("@/lib/llm/gateway.server");
      const calls: Array<Record<string, unknown>> = [];
      const run = await runAgent({
        task: "internal",
      engine,
        cost: COST,
        instructions: "",
        input: [{ type: "message", role: "user", content: "oi" }],
        tools: [tool as never],
        maxSteps: 3,
        onModelCall: (c) => calls.push(c as never),
      });
      expect(run.text).toBe("pronto");
      expect(calls).toHaveLength(2);
      expect(calls.map((c) => [c["step"], c["ok"], c["final"], c["inputTokens"]])).toEqual([
        [1, true, false, 10],
        [2, true, false, 10],
      ]);
      expect(calls.every((c) => typeof c["ms"] === "number")).toBe(true);
    });

    it("chamada que falha é medida como ok=false e o erro segue", async () => {
      script.push("fail");
      const { runAgent } = await import("@/lib/llm/gateway.server");
      const calls: Array<Record<string, unknown>> = [];
      await expect(
        runAgent({
          task: "internal",
      engine,
          cost: COST,
          instructions: "",
          input: [{ type: "message", role: "user", content: "oi" }],
          tools: [],
          maxSteps: 1,
          onModelCall: (c) => calls.push(c as never),
        }),
      ).rejects.toThrow();
      expect(calls[0]).toMatchObject({ step: 1, ok: false, inputTokens: null });
    });

    it("erro dentro da medição nunca derruba o turno", async () => {
      script.push("text");
      const { runAgent } = await import("@/lib/llm/gateway.server");
      const run = await runAgent({
        task: "internal",
      engine,
        cost: COST,
        instructions: "",
        input: [{ type: "message", role: "user", content: "oi" }],
        tools: [],
        maxSteps: 1,
        onModelCall: () => {
          throw new Error("medição quebrada");
        },
      });
      expect(run.text).toBe("pronto");
    });
  });
});
