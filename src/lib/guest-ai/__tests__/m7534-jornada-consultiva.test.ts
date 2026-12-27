/**
 * M7.5.34 · jornada consultiva e despedida natural (parecer do GPT de 25/12/2026). Só roteiro e um fato registrado:
 * `ctx:ocorrencias_da_estadia`. Sem modelo, sem custo; prova contrato e contexto, não naturalidade.
 */
import { describe, expect, it } from "vitest";
import { composeTurnPrompt } from "@/lib/guest-ai/composer";
import { normalizeHistory } from "@/lib/guest-ai/history";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import { CONV, MSG, TEST_GUARD, conversationContext, row } from "./helpers/b21-fixtures";

function compose(stayIncidents: { registered: number } | null | undefined, phase: "pre_stay" | "in_stay" | "post_checkout" = "in_stay"): string {
  const context = conversationContext({ phase: phase as never });
  context.guest = { ...context.guest, ...(stayIncidents === undefined ? {} : { stayIncidents }) } as never;
  const history = normalizeHistory(
    [row({ id: MSG, created_at: "2026-11-03T10:00:00.000000+00:00", content: "Está tudo ótimo por aqui" })],
    { conversationId: CONV, currentMessageId: MSG },
  );
  const out = composeTurnPrompt({ context, history }, { guard: TEST_GUARD });
  if (out.kind !== "prompt") throw new Error(out.kind);
  return out.prompt.messages[0]!.content as string;
}

describe("fato ctx:ocorrencias_da_estadia (só o registrado)", () => {
  it("com leitura: entra o número de ocorrências já registradas, mesmo resolvidas", () => {
    expect(compose({ registered: 0 })).toContain('"id":"ctx:ocorrencias_da_estadia"');
    expect(compose({ registered: 0 })).toContain('"registradas":0');
    expect(compose({ registered: 2 }, "post_checkout")).toContain('"registradas":2');
  });
  it("sem leitura (falha ou sem reserva): o fato não existe, e a dúvida vira 'não pede avaliação'", () => {
    expect(compose(null)).not.toContain("ctx:ocorrencias_da_estadia");
    expect(compose(undefined)).not.toContain("ctx:ocorrencias_da_estadia");
  });
});

describe("roteiro: consultiva com critério, despedida com leveza", () => {
  for (const phase of ["inquiry", "pre_stay", "in_stay", "post_checkout"] as const) {
    it(`fase ${phase}`, () => {
      const p = buildSystemPrompt("airbnb", undefined, { phase });
      expect(p).toContain("Com o check-in já concluído, você também pode ser consultiva");
      expect(p).toContain("uma por vez; se ele não demonstrar interesse, não insista nem retome");
      expect(p).toContain("cabe uma única sugestão breve");
      expect(p).not.toContain("vale mais que o silêncio");
      expect(p).toContain("Com problema em aberto ou a pessoa incomodada, cuide disso e do que ela perguntar; sugestão ou assunto nosso fica para outra hora");
    });
  }
  it("a avaliação some com problema, queixa ou dúvida; o convite para voltar não depende disso", () => {
    const p = buildSystemPrompt("airbnb", undefined, { phase: "in_stay" });
    expect(p).toContain("Só peça avaliação se ctx:ocorrencias_da_estadia trouxer zero e o histórico não tiver queixa; sem esse fato, não peça.");
    expect(p).toContain("sem oferecer condição especial");
    expect(p).not.toMatch(/não (faça|dê) (o )?convite/i);
    expect(p).not.toMatch(/desconto[^.]*voltar|voltar[^.]*desconto/i);
  });
  it("sem frase pronta de avaliação ou de convite", () => {
    const p = buildSystemPrompt("airbnb", undefined, { phase: "in_stay" });
    expect(p).not.toMatch(/deixe (uma|sua) avalia/i);
    expect(p).not.toMatch(/esperamos (você|vocês) (de volta|novamente)/i);
  });
});

import { countStayIncidents } from "@/lib/guest-ai-incidents/store.server";

describe("leitura do fato (qualquer estado, no escopo da conversa ou reserva)", () => {
  const scope = { id: "c1", propertyId: "p1", reservationId: "r1", guestName: null } as never;
  const fake = (res: { data: unknown; error: unknown }) => {
    const calls: string[] = [];
    const chain: Record<string, unknown> = {};
    chain["select"] = (c: string) => (calls.push(`select:${c}`), chain);
    chain["eq"] = (k: string, v: string) => (calls.push(`eq:${k}=${v}`), chain);
    chain["or"] = (f: string) => (calls.push(`or:${f}`), chain);
    chain["limit"] = async () => res;
    return { db: { from: () => chain } as never, calls };
  };
  it("conta registros de qualquer estado e não filtra por status", async () => {
    const { db, calls } = fake({ data: [{ id: "a" }, { id: "b" }], error: null });
    expect(await countStayIncidents(db, scope)).toBe(2);
    expect(calls.some((c) => c.startsWith("eq:status"))).toBe(false);
    expect(calls).toContain("or:conversation_id.eq.c1,reservation_id.eq.r1");
  });
  it("falha de leitura ⇒ null (dúvida = não pede avaliação), nunca zero", async () => {
    expect(await countStayIncidents(fake({ data: null, error: { message: "x" } }).db, scope)).toBeNull();
    expect(await countStayIncidents({ from: () => { throw new Error("x"); } } as never, scope)).toBeNull();
  });
});
