/**
 * Entrada ainda sem registro como fato do turno (M7.5.25). Sem os detectores de palavras, só a IA declara a entrada:
 * ela precisa saber que o registro segue em aberto. É contexto, nunca trava nem ordem.
 */
import { describe, expect, it } from "vitest";
import { composeTurnPrompt } from "@/lib/guest-ai/composer";
import { normalizeHistory } from "@/lib/guest-ai/history";
import { conversationContext, CONV, MSG, row, TEST_GUARD } from "./helpers/b21-fixtures";

const compose = (entryRecorded: boolean | null | undefined) => {
  const base = conversationContext({ phase: "in_stay" });
  const stay = { ...(base.guest.stay as object), entryRecorded };
  const context = { ...base, guest: { ...base.guest, stay } } as never;
  const history = normalizeHistory(
    [row({ id: MSG, created_at: "2026-12-24T20:30:00Z", content: "저희는 입실하였습니다 그런데 거실에는 에어컨이 없나요?" })],
    { conversationId: CONV, currentMessageId: MSG },
  );
  const r = composeTurnPrompt({ context, history }, { guard: TEST_GUARD });
  if (r.kind !== "prompt") throw new Error(r.kind);
  return r.prompt.messages[0]!.content as string;
};

describe("ctx:registro_de_entrada", () => {
  it("sem registro ⇒ a IA recebe o fato, sem concluir que o hóspede está fora", () => {
    const p = compose(false);
    expect(p).toContain('"id":"ctx:registro_de_entrada","valor":{"entrada_registrada":false');
    expect(p).toContain("isso_nao_prova_que_ele_esta_fora");
  });
  it("com registro ⇒ só o fato", () => {
    expect(compose(true)).toContain('"id":"ctx:registro_de_entrada","valor":{"entrada_registrada":true}');
  });
  it("fora da fase de estadia ou desconhecido ⇒ nada é dito", () => {
    expect(compose(null)).not.toContain("ctx:registro_de_entrada");
    expect(compose(undefined)).not.toContain("ctx:registro_de_entrada");
  });
});
