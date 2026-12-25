/**
 * Entrada ainda sem registro como fato do turno (M7.5.25). Sem os detectores de palavras, só a IA declara a entrada:
 * ela precisa saber que o registro segue em aberto. É contexto, nunca trava nem ordem.
 */
import { describe, expect, it } from "vitest";
import { composeTurnPrompt } from "@/lib/guest-ai/composer";
import { normalizeHistory } from "@/lib/guest-ai/history";
import { arrivalStepsFrom, buildOpsExtractorInput, OPS_EXTRACTOR_MAX_INPUT_TOKENS, OPS_EXTRACTOR_STEPS_NOTE, OPS_EXTRACTOR_SYSTEM } from "@/lib/guest-ai/turn/ops-extractor.server";
import type { HistoryResult } from "@/lib/guest-ai/history";
import { TEST_COST } from "@/lib/ai-cost/__tests__/test-cost";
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

/** Etapa de acesso dita cedo: a decisão sobre "Já peguei a chave" depende dela (portaria não é a última etapa). */
const STEP = "A chave fica na portaria. Depois siga até a garagem 12, bloco 25, segundo andar, apartamento 22.";
type Line = [speaker: "guest" | "team", text: string];
const read = (lines: Line[], arrivalSteps?: string | null) => {
  const history = {
    status: "available",
    entries: lines.map(([speaker, text], i) => ({
      ref: `hist:${speaker}:h${i + 1}`,
      messageId: `m${i + 1}`,
      speaker,
      channel: "airbnb",
      at: new Date(Date.parse("2026-12-24T18:00:00Z") + i * 60_000).toISOString(),
      text,
      media: null,
      delivery: "delivered",
      current: i === lines.length - 1,
    })),
  } as unknown as HistoryResult;
  const built = buildOpsExtractorInput({
    history,
    phase: "in_stay",
    timezone: "America/Sao_Paulo",
    checkInAt: "2026-12-24T18:00:00Z",
    checkOutAt: "2026-12-27T14:00:00Z",
    now: new Date("2026-12-24T21:00:00Z"),
    ...(arrivalSteps === undefined ? {} : { arrivalSteps }),
    traceId: "t",
    cost: TEST_COST,
    remainingMs: () => 20_000,
    signal: new AbortController().signal,
  })!;
  const payload = JSON.parse(built.user.slice(built.user.indexOf("\n") + 1)) as {
    etapas_de_chegada?: string;
    mensagens_anteriores_omitidas: number;
    mensagens: Array<{ id: string; texto: string; atual: boolean }>;
  };
  return { ...payload, system: built.system, keys: Object.keys(payload), size: new TextEncoder().encode(built.system + built.user).length + 200 };
};
const chat = (n: number, guestText: string): Line[] =>
  Array.from({ length: n }, (_, i): Line => (i % 2 === 0 ? ["guest", guestText] : ["team", "Certo, obrigado por avisar."]));

describe("leitor reserva: as etapas de acesso anteriores não se perdem", () => {
  it("etapa fora das últimas 14 mensagens ⇒ chega ao leitor, em ordem, e nada fica de fora", () => {
    const r = read([["team", STEP], ...chat(20, "Estamos na estrada ainda."), ["guest", "Já peguei a chave"]]);
    expect(r.mensagens).toHaveLength(22);
    expect(r.mensagens[0]!.texto).toContain("bloco 25");
    expect(r.mensagens.at(-1)).toMatchObject({ texto: "Já peguei a chave", atual: true });
    expect(r.mensagens_anteriores_omitidas).toBe(0);
  });
  it("conversa maior que o teto ⇒ fica o que a equipe orientou, sai fala antiga do hóspede, e o leitor é avisado", () => {
    const r = read([["team", STEP], ...chat(60, "Conversa longa sobre o passeio de hoje. ".repeat(6)), ["guest", "Já peguei a chave"]]);
    expect(r.mensagens[0]!.texto).toContain("bloco 25");
    expect(r.mensagens_anteriores_omitidas).toBe(62 - r.mensagens.length);
    expect(r.mensagens_anteriores_omitidas).toBeGreaterThan(0);
    expect(r.size).toBeLessThanOrEqual(OPS_EXTRACTOR_MAX_INPUT_TOKENS);
    const order = r.mensagens.map((m) => Number(m.id.split(":h")[1]));
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });
  it("código em mensagem antiga continua oculto", () => {
    const r = read([["team", "A senha da porta é 483920."], ...chat(20, "Obrigada!"), ["guest", "Entramos"]]);
    expect(JSON.stringify(r.mensagens)).not.toContain("483920");
  });
});

describe("leitor reserva: etapas de chegada cadastradas pela equipe", () => {
  const entry = (value: string, note: string | null = null, id = "f:procedimento_de_chegada") => ({ id, value, note });
  const other = entry("Piscina até as 22h.", null, "f:piscina");

  it("só o procedimento de chegada sai do dossiê, com a nota da equipe", () => {
    expect(arrivalStepsFrom([other, entry(STEP, "O elevador do bloco 25 fica à esquerda.")])).toBe(
      `${STEP}\nO elevador do bloco 25 fica à esquerda.`,
    );
    expect(arrivalStepsFrom([other])).toBeNull();
    expect(arrivalStepsFrom([entry("  ")])).toBeNull();
  });
  it("texto com senha ou código, inclusive dividido entre valor e nota ⇒ nada dele chega ao leitor", () => {
    expect(arrivalStepsFrom([entry("Pegue a chave na portaria. Senha: 4821")])).toBeNull();
    expect(arrivalStepsFrom([entry("Senha", "1234")])).toBeNull();
  });
  it("conversa curta sem as etapas ⇒ o leitor recebe o caminho do imóvel", () => {
    const r = read([["guest", "Já peguei a chave"]], STEP);
    expect(r.etapas_de_chegada).toBe(STEP);
    expect(r.system).toBe(`${OPS_EXTRACTOR_SYSTEM}\n${OPS_EXTRACTOR_STEPS_NOTE}`);
    expect(OPS_EXTRACTOR_STEPS_NOTE).toContain("não prova entrada");
    expect(r.mensagens).toHaveLength(1);
  });
  it("não cadastrado ⇒ pedido idêntico ao de antes do campo: mesma instrução, mesmas chaves, mesmas mensagens", () => {
    const lines: Line[] = [...chat(60, "Conversa longa sobre o passeio de hoje. ".repeat(6)), ["guest", "Já peguei a chave"]];
    const r = read(lines, null);
    expect(r).toEqual(read(lines));
    expect(r.system).toBe(OPS_EXTRACTOR_SYSTEM);
    expect(OPS_EXTRACTOR_SYSTEM).not.toContain("etapas_de_chegada");
    expect(r.keys).toEqual([
      "fuso_do_imovel", "agora_no_imovel", "fase_da_estadia", "data_de_entrada", "data_de_saida", "mensagens_anteriores_omitidas", "mensagens",
    ]);
  });
  it("conversa longa ⇒ o caminho entra inteiro antes das mensagens antigas e o teto é respeitado", () => {
    const lines: Line[] = [...chat(60, "Conversa longa sobre o passeio de hoje. ".repeat(6)), ["guest", "Já peguei a chave"]];
    const without = read(lines);
    const r = read(lines, STEP.repeat(8));
    expect(r.etapas_de_chegada).toBe(STEP.repeat(8));
    expect(r.mensagens.length).toBeLessThan(without.mensagens.length);
    expect(r.mensagens_anteriores_omitidas).toBe(61 - r.mensagens.length);
    expect(r.size).toBeLessThanOrEqual(OPS_EXTRACTOR_MAX_INPUT_TOKENS);
  });
  it("caminho que não cabe ⇒ fica fora inteiro, sem corte, e a leitura não se perde", () => {
    const r = read([["guest", "Já peguei a chave"]], STEP.repeat(200));
    expect(r.etapas_de_chegada).toBeUndefined();
    expect(r.system).toBe(OPS_EXTRACTOR_SYSTEM);
    expect(r.mensagens).toHaveLength(1);
    expect(r.size).toBeLessThanOrEqual(OPS_EXTRACTOR_MAX_INPUT_TOKENS);
  });
});
