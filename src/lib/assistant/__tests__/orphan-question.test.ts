import { describe, expect, it } from "vitest";
import type { AssistantMessage } from "@/lib/assistant-types";
import { INTERRUPTED_AFTER_MS, orphanState } from "../orphan-question";

const at = "2026-12-14T10:00:00Z";
const t0 = Date.parse(at);
const msg = (role: "user" | "assistant"): AssistantMessage => ({
  id: "m1",
  role,
  content: "Compile as avarias do mês",
  createdAt: at,
  sources: [],
  pendingAction: null,
});

describe("Assistente: pergunta interrompida (14/12/2026)", () => {
  it("a espera é de 45 segundos", () => {
    expect(INTERRUPTED_AFTER_MS).toBe(45_000);
  });

  it("até 45 s depois do envio, espera a resposta em segundo plano", () => {
    expect(orphanState(msg("user"), t0 + 10_000, false)).toEqual({
      kind: "waiting",
      msLeft: 35_000,
    });
  });

  it("passados 45 s sem resposta, a pergunta é tratada como interrompida", () => {
    const s = orphanState(msg("user"), t0 + 45_000, false);
    expect(s.kind).toBe("interrupted");
  });

  it("com resposta, com envio em andamento ou sem mensagens, não há nada a retomar", () => {
    expect(orphanState(msg("assistant"), t0 + 60_000, false)).toEqual({ kind: "none" });
    expect(orphanState(msg("user"), t0 + 60_000, true)).toEqual({ kind: "none" });
    expect(orphanState(undefined, t0, false)).toEqual({ kind: "none" });
  });
});
