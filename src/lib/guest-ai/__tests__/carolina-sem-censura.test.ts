/**
 * DIRETIVA CRÍTICA DO TITULAR (02/12/2026) — caso Carolina Exemplo (Studio 105, pré-estadia): "É 110w ou 220?" veio
 * logo depois de uma mensagem que terminava em "Código da Reserva:". O guard leu a pergunta como PIN dividido, o
 * turno foi recusado (`guard_ambiguous`), a contingência de tempo jogou a conversa para a equipe e o push saiu
 * duplicado. Esta bateria prova:
 *  1. diálogo do hóspede com números, perguntas, medidas, horários, distâncias e códigos de reserva passa livre ao
 *     modelo (a composição nunca é recusada por texto);
 *  2. dúvida de informação nunca vira encaminhamento (o handoff marcado pelo modelo é descartado);
 *  3. a proteção D9 continua: o valor secreto de verdade nunca chega ao modelo.
 */
import { describe, expect, it } from "vitest";
import { composeTurnPrompt } from "@/lib/guest-ai/composer";
import { normalizeHistory } from "@/lib/guest-ai/history";
import { SECRET_SCRUBBER } from "@/lib/guest-ai/secret-scrub";
import { isInformationOnlyHandoff } from "@/lib/guest-ai/orchestrator/handoff-scope";
import type { ModelDecision } from "@/lib/guest-ai/orchestrator/contracts";
import { CONV, MSG, conversationContext, row } from "./helpers/b21-fixtures";

const PREVIOUS = [
  "Olá, Carolina! Seja bem-vinda. Código da Reserva:",
  "Confirmação da reserva:",
  "Seu código de confirmação é",
  "A senha do Wi-Fi é",
  "O código do cofre:",
  "Chegando no portão, digite o PIN",
];

const GUEST_MESSAGES = [
  "É 110w ou 220?",
  "110 ou 220?",
  "220v?",
  "Tem tomada 20A?",
  "O secador é 1900w",
  "Chego 22h30",
  "Fica a 5km?",
  "15 min de Uber?",
  "Somos 4",
  "HMABC12345",
  "HMTESTE010 ok?",
  "Quarto 3?",
];

function compose(previous: string, current: string) {
  const h = normalizeHistory(
    [
      row({
        created_at: "2026-12-02T23:00:00Z",
        role: "assistant",
        sender_type: "human",
        content: previous,
      }),
      row({ id: MSG, created_at: "2026-12-02T23:01:00Z", content: current }),
    ],
    { conversationId: CONV, currentMessageId: MSG },
  );
  return composeTurnPrompt(
    { context: conversationContext(), history: h },
    { guard: SECRET_SCRUBBER },
  );
}

describe("caso Carolina · a entrada nunca é censurada", () => {
  it("o scrub da pergunta real volta safe, sem trecho removido", () => {
    const r = SECRET_SCRUBBER.scan("É 110w ou 220?", {
      previous: "Olá, Carolina! Seja bem-vinda. Código da Reserva:",
    });
    expect(r.status).toBe("safe");
    expect(r.text).toBe("É 110w ou 220?");
  });

  it.each(PREVIOUS.flatMap((p) => GUEST_MESSAGES.map((m) => [p, m] as const)))(
    "anterior %j + hóspede %j ⇒ composição segue até o modelo",
    (previous, current) => {
      const r = compose(previous, current);
      expect(r.kind).toBe("prompt");
    },
  );

  it("perguntas e medidas chegam intactas ao modelo, mesmo depois de rótulo de senha", () => {
    for (const p of PREVIOUS) {
      for (const m of ["É 110w ou 220?", "220v?", "O secador é 1900w", "Fica a 5km?"]) {
        const r = compose(p, m);
        if (r.kind !== "prompt") throw new Error("composição recusada");
        expect(r.prompt.messages[0]!.content).toContain(JSON.stringify(m).slice(1, -1));
      }
    }
  });

  it("D9 preservada: código de verdade enviado em mensagens separadas pela equipe não chega ao modelo", () => {
    const r = compose("A senha do cofre é", "4471");
    // a mensagem atual é do hóspede aqui; a proteção que importa é a da equipe dividindo o valor
    const h = normalizeHistory(
      [
        row({
          created_at: "2026-12-02T23:00:00Z",
          role: "assistant",
          sender_type: "human",
          content: "A senha do cofre é",
        }),
        row({
          created_at: "2026-12-02T23:00:20Z",
          role: "assistant",
          sender_type: "human",
          content: "4471",
        }),
        row({ id: MSG, created_at: "2026-12-02T23:01:00Z", content: "obrigada!" }),
      ],
      { conversationId: CONV, currentMessageId: MSG },
    );
    const t = composeTurnPrompt(
      { context: conversationContext(), history: h },
      { guard: SECRET_SCRUBBER },
    );
    expect(r.kind).toBe("prompt");
    if (t.kind !== "prompt") throw new Error("composição recusada");
    // só o que vai ao modelo: a medição do tamanho (ex.: 64471 caracteres) também tem algarismos
    expect(JSON.stringify([t.prompt.system, t.prompt.messages])).not.toContain("4471");
    expect(JSON.stringify(t.prompt.messages)).toContain("obrigada!");
  });

  it("a composição nunca devolve guard_ambiguous nem guard_blocked (contingência só por falha do provedor)", () => {
    const key =
      "-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEAsynthetic\n-----END RSA PRIVATE KEY-----";
    for (const [p, m] of [
      ["Código da Reserva:", "É 110w ou 220?"],
      ["segue a chave", key],
      ["A senha é", "8812"],
    ] as const) {
      const r = compose(p, m);
      expect(r).not.toEqual(expect.objectContaining({ reason: "guard_ambiguous" }));
      expect(r).not.toEqual(expect.objectContaining({ reason: "guard_blocked" }));
      expect(r.kind).toBe("prompt");
    }
  });
});

function decision(over: Partial<ModelDecision>): ModelDecision {
  return {
    strategy: "answer_and_handoff",
    reply: "Aqui em Floripa a tomada é 220 V; o secador de 110 V precisa de transformador.",
    handoff: { needed: true, question: "Confirmar voltagem das tomadas", urgency: "normal" },
    caseRelation: "no_open_case",
    groundedOn: [],
    missingInformation: [],
    capabilityNeeds: [],
    credentialIntent: "none",
    commitments: [],
    shouldReply: true,
    intents: ["informational_query"],
    formalChangeRequests: [],
    hospitalityMilestone: null,
    speakerName: null,
    ...over,
  } as ModelDecision;
}

describe("caso Carolina · dúvida de comodidade nunca vai à equipe", () => {
  it("handoff marcado para dúvida de informação é descartado", () => {
    expect(isInformationOnlyHandoff(decision({}))).toBe(true);
    expect(
      isInformationOnlyHandoff(decision({ intents: ["acknowledgment", "informational_query"] })),
    ).toBe(true);
  });
  it.each<[string, Partial<ModelDecision>]>([
    ["defeito (problem_report)", { intents: ["problem_report"] }],
    ["pedido operacional (conferir algo no local)", { intents: ["operational_request"] }],
    ["emergência", { intents: ["emergency"] }],
    ["risco (urgência alta)", { handoff: { needed: true, question: "x", urgency: "high" } }],
    [
      "exceção comercial (1 toque)",
      { intents: ["formal_change_request"], formalChangeRequests: ["commercial_exception"] },
    ],
    ["compromisso assumido no texto", { commitments: ["vou acionar a manutenção"] }],
    ["sem resposta ao hóspede", { reply: "", strategy: "handoff" }],
  ])("%s ⇒ o encaminhamento continua", (_n, over) => {
    expect(isInformationOnlyHandoff(decision(over))).toBe(false);
  });
});
