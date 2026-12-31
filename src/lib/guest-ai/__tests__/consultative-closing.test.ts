/**
 * CONDUÇÃO CONSULTIVA AO FECHAMENTO (commit ff7c28ed) — cenários automatizados do que o SISTEMA garante.
 *
 * Sem chamada a modelo (nenhuma rede): cada cenário compõe o prompt real do turno e prova que o modelo recebe
 * os sinais e as regras para decidir — fase calculada pelo servidor, histórico completo (para ver se a
 * condução já foi feita ou se o hóspede pediu tempo) e as regras de uma única vez, sem insistência e sem
 * urgência. O comportamento do modelo em si só se comprova com avaliação de saídas reais (não executada:
 * exigiria chamadas ao Gateway).
 */
import { describe, expect, it } from "vitest";
import { composeTurnPrompt } from "@/lib/guest-ai/composer";
import { normalizeHistory, type HistoryRow } from "@/lib/guest-ai/history";
import { conversationContext, CONV, MSG, row, TEST_GUARD } from "./helpers/b21-fixtures";

const inquiry = () => conversationContext({ phase: "inquiry", stay: null, audiences: ["P"] });
const preStay = () => conversationContext();
const hist = (rows: Array<Partial<HistoryRow>>, current: string) =>
  normalizeHistory(
    [
      ...rows.map((r, i) =>
        row({
          created_at: `2026-11-03T09:${String(10 + i).padStart(2, "0")}:00.000000+00:00`,
          ...r,
        }),
      ),
      row({ id: MSG, created_at: "2026-11-03T10:00:00.000000+00:00", content: current }),
    ],
    { conversationId: CONV, currentMessageId: MSG },
  );
const compose = (
  context: ReturnType<typeof conversationContext>,
  history: ReturnType<typeof hist>,
) => {
  const r = composeTurnPrompt({ context, history }, { guard: TEST_GUARD });
  if (r.kind !== "prompt") throw new Error(r.kind);
  return { system: r.prompt.system, user: r.prompt.messages[0]!.content };
};
const guest = (content: string): Partial<HistoryRow> => ({
  role: "user",
  sender_type: "guest",
  content,
});

describe("Condução consultiva · cenários (o que o modelo recebe para decidir)", () => {

  it("fora da consulta (pre_stay): a fase enviada não é inquiry e a regra de condução ao fechamento nem entra no prompt (16/11/2026)", () => {
    const p = compose(preStay(), hist([], "Que horas posso chegar?"));
    expect(p.user).toContain('"id":"ctx:fase","valor":"pre_stay"');
    expect(p.user).not.toContain('"valor":"inquiry"');
    expect(p.system).not.toMatch(/Esclarecidas as dúvidas, conduza com naturalidade a reservar/);
  });
});
