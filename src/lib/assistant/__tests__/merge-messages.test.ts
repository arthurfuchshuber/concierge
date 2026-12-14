import { describe, expect, it } from "vitest";
import type { AssistantMessage } from "@/lib/assistant-types";
import { mergeAssistantMessages } from "../merge-messages";

const msg = (
  id: string,
  role: "user" | "assistant",
  content: string,
  createdAt: string,
): AssistantMessage => ({
  id,
  role,
  content,
  createdAt,
  sources: [],
  pendingAction: null,
});

describe("Assistente: histórico sem duplicidade (14/12/2026)", () => {
  it("resposta e pergunta já relidas do banco não aparecem de novo", () => {
    const q = msg("db-q", "user", "Qual o endereço do 105?", "2026-12-14T10:00:01Z");
    const a = msg("db-a", "assistant", "Rua X, 10.", "2026-12-14T10:00:05Z");
    // Depois do onSuccess, a bolha provisória já tem o id gravado e a resposta também.
    const out = mergeAssistantMessages([], [q, a], [q, a], new Map());
    expect(out.map((m) => m.id)).toEqual(["db-q", "db-a"]);
  });

  it("bolha provisória é absorvida pela pergunta gravada (resposta terminada em segundo plano)", () => {
    const local = msg("local-1", "user", "Qual o endereço do 105?", "2026-12-14T10:00:00Z");
    const q = msg("db-q", "user", "Qual o endereço do 105?", "2026-12-14T10:00:01Z");
    const a = msg("db-a", "assistant", "Rua X, 10.", "2026-12-14T10:00:30Z");
    const out = mergeAssistantMessages(
      [],
      [q, a],
      [local],
      new Map([["local-1", "Qual o endereço do 105?"]]),
    );
    expect(out.map((m) => m.id)).toEqual(["db-q", "db-a"]);
  });

  it("a mesma pergunta feita duas vezes continua aparecendo duas vezes", () => {
    const q1 = msg("db-1", "user", "ok", "2026-12-14T10:00:00Z");
    const a1 = msg("db-a1", "assistant", "Certo.", "2026-12-14T10:00:02Z");
    const local = msg("local-2", "user", "ok", "2026-12-14T10:05:00Z");
    // A pergunta antiga (antes da janela) não absorve a nova, que ainda não foi gravada.
    const out = mergeAssistantMessages([], [q1, a1], [local], new Map([["local-2", "ok"]]));
    expect(out.map((m) => m.id)).toEqual(["db-1", "db-a1", "local-2"]);
  });

  it("página antiga e página atual sobrepostas não repetem mensagem", () => {
    const m1 = msg("1", "user", "a", "2026-12-14T09:00:00Z");
    const m2 = msg("2", "assistant", "b", "2026-12-14T09:00:01Z");
    const out = mergeAssistantMessages([m1, m2], [m2], [], new Map());
    expect(out.map((m) => m.id)).toEqual(["1", "2"]);
  });

  it("mensagem só desta sessão (ainda não gravada) continua na tela", () => {
    const local = msg("local-3", "user", "nova", "2026-12-14T11:00:00Z");
    const out = mergeAssistantMessages([], [], [local], new Map([["local-3", "nova"]]));
    expect(out.map((m) => m.id)).toEqual(["local-3"]);
  });
});
