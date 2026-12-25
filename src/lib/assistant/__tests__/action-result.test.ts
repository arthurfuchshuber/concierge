import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { PendingAction } from "@/lib/assistant-types";
import { batchOutcome, outcomeOf, outcomeRecord, outcomeText } from "@/lib/assistant/action-result";

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const pending = (kind: string, payload: Record<string, unknown>) =>
  ({ action: { kind, payload }, confirmLabel: "Concluir", preview: [{ label: "Texto", value: "conteudo-ficticio" }], actionId: id(9) }) as unknown as PendingAction;

describe("resultado real da ação do Assistente", () => {
  it("etapa já concluída por outra pessoa não vira 'feito' (H6 F3-03)", () => {
    const o = outcomeOf({ ok: true, alreadyDone: true });
    expect(o.result).toBe("already_done");
    expect(outcomeText("Concluir check-in", o)).toBe("Concluir check-in: já estava concluído.");
  });

  it("ação normal segue dizendo feito e guarda o id criado", () => {
    const o = outcomeOf({ id: id(1) });
    expect(o).toEqual({ result: "done", recordIds: [id(1)] });
    expect(outcomeText("Criar pendência", o)).toBe("Criar pendência — feito.");
    for (const r of [null, undefined, { ok: true }, { id: "texto solto" }]) expect(outcomeOf(r)).toEqual({ result: "done", recordIds: [] });
  });

  it("lote: tudo, parte e nada", () => {
    expect(batchOutcome([id(1), id(2)], 2, [])?.result).toBe("done");
    const part = batchOutcome([id(1)], 2, ["Casa B"])!;
    expect(part).toMatchObject({ result: "partial", done: 1, total: 2, recordIds: [id(1)] });
    expect(outcomeText("Criar", part)).toBe("Criei em 1 de 2. Não consegui em: Casa B.");
    expect(batchOutcome([], 2, ["Casa A", "Casa B"])).toBeNull();
  });

  it("o registro leva tipo, resultado e ids, nunca nome nem conteúdo", () => {
    const part = batchOutcome([id(1)], 2, ["Casa B"])!;
    const rec = outcomeRecord(pending("create_task_bulk", { base: { title: "conteudo-ficticio" } }), part);
    expect(rec).toEqual({ actionId: id(9), kind: "create_task_bulk", result: "partial", recordIds: [id(1)], done: 1, total: 2 });
    expect(outcomeRecord(pending("complete_task", { taskId: id(3), resolutionNote: "conteudo-ficticio" }), outcomeOf(null)).recordIds).toEqual([id(3)]);
  });

  it("o servidor dá o identificador e grava o mesmo na preparação e na execução", () => {
    const run = readFileSync("src/lib/assistant-run.server.ts", "utf8");
    expect(run).toContain("actionId: crypto.randomUUID()");
    expect(run).toContain("action_id: pendingAction.actionId");
    expect(readFileSync("src/lib/assistant.functions.ts", "utf8")).toContain("action_id: data.outcome.actionId");
  });
});
