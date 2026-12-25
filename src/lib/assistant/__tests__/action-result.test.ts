import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ACTION_RESULTS } from "@/lib/assistant/action-result";

const fns = readFileSync("src/lib/assistant.functions.ts", "utf8");
const run = readFileSync("src/lib/assistant-run.server.ts", "utf8");

describe("M5.5 · ação preparada e executada ligadas na trilha", () => {
  it("o servidor dá o identificador e grava o mesmo na preparação e na execução", () => {
    expect(run).toContain("actionId: crypto.randomUUID()");
    expect(run).toContain("action_id: pendingAction.actionId");
    expect(fns).toContain("action_id: data.outcome.actionId");
  });

  it("o resultado é opcional: a tela de hoje continua registrando só o rótulo", () => {
    expect(fns).toMatch(/outcome: z\s*\.object\(\{[\s\S]*?\}\)\s*\.optional\(\)/);
    expect(fns).toContain("...(data.outcome");
    expect(readFileSync("src/components/assistant/AssistantPanel.tsx", "utf8")).toContain("recordActionFn({");
  });

  it("o registro aceita só resultados conhecidos e diz quem os informou", () => {
    expect(ACTION_RESULTS).toEqual(["done", "already_done", "partial"]);
    expect(fns).toContain("result: z.enum(ACTION_RESULTS)");
    expect(fns).toContain('declared_by: "screen"');
  });
});
