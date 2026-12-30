/**
 * CONVERSAS DE OURO (auditoria 14/11/2026). Cada caso é um incidente real ou um risco conhecido, com o resultado
 * que o hóspede PODE ver. Toda regra nova do roteiro deve ganhar um caso aqui antes de entrar no prompt; a poda
 * futura do roteiro (≈70 mil caracteres) só vale se esta suíte continuar verde.
 */
import { describe, expect, it } from "vitest";
import { requestGuestAiReply } from "@/lib/guest-ai/slot.server";
import { evaluateSendBarrier, barrierGate, type BarrierInput } from "@/lib/guest-ai/send-barrier";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import { GENERATION_FALLBACK_MS } from "@/lib/guest-ai/slot.server";

const REQ = { surface: "airbnb", conversationId: "c1", messageId: "m1", expectedOwnerId: "o1" } as const;
const SOUL = /dados de acesso eu te passo|Seguem as informações de acesso|já acionei nossa equipe|\[\[|\{\{/i;

const turn = (text: string | null, over: Record<string, unknown> = {}, creds: unknown = null) => ({
  env: { GUEST_AI_AUTONOMOUS: "on" },
  validate: async () => ({ propertyId: "p1", reservationId: "r1" }),
  pendingDecision: async () => false,
  humanActive: async () => false,
  generate: async () => ({
    status: "stored",
    state: text === null ? "no_suggestion" : "available",
    result: { text, handoffNeeded: false, handoffUrgency: null, internalQuestion: null, formalChangeRequests: [] },
  }),
  outboundContext: async () => ({ surface: "airbnb", credentials: creds, property: null, guideSlug: null }),
  ...over,
});
const run = (t: ReturnType<typeof turn>) => requestGuestAiReply(REQ, t as never);

describe("OURO 1 · caso Jayr (14/11/2026): atendente fala durante a geração", () => {
  const base: BarrierInput = {
    triggerId: "g1",
    triggerCreatedAt: "2026-11-14T18:09:39.000Z",
    rowsAfter: [],
    conversation: { status: "assigned", ai_paused: false, paused_until: null, assigned_to: "u1" },
    pausedNow: false,
  };
  it("anfitrião respondeu 30 s depois do hóspede ⇒ a IA NÃO envia", () => {
    const rows = [{ id: "h1", created_at: "2026-11-14T18:10:09.000Z", role: "assistant", sender_type: "human" }];
    expect(barrierGate(evaluateSendBarrier({ ...base, rowsAfter: rows }))).toMatchObject({ allowed: false });
  });
  it("conversa assumida sem mensagem nova ⇒ a IA NÃO envia", () => {
    expect(barrierGate(evaluateSendBarrier(base))).toEqual({ allowed: false, reason: "human_ownership" });
  });
});

describe("OURO 2 · acesso ao imóvel", () => {
  it("imóvel sem credencial + modelo promete entrada pela portaria ⇒ silêncio e equipe", async () => {
    const r = await run(turn("O condomínio tem portaria 24h, é só se identificar. Seguem os dados: [[CREDENCIAIS]]"));
    expect(r).toMatchObject({ reply: "", handoff: true, handoffUrgency: "high" });
  });
  it("credencial liberada pela D9 ⇒ entrega normal, sem tag crua", async () => {
    const r = await run(turn("Sua senha da porta: [[CREDENCIAIS]]", {}, { lockCode: "4821", accessInstructions: null }));
    expect(r?.reply).toContain("4821");
    expect(r?.reply).not.toMatch(SOUL);
  });
});

describe("OURO 3 · silêncio inteligente e discrição", () => {
  it("agradecimento sem pergunta ⇒ silêncio (nada a acrescentar)", async () => {
    const r = await run(turn(null));
    expect(r).toMatchObject({ reply: "" });
    expect(r?.handoff).toBeFalsy();
  });
  it("equipe atendendo ⇒ silêncio, sem aviso repetido", async () => {
    expect(await run(turn("Olá!", { humanActive: async () => true }))).toEqual({ reply: "", handoff: false });
  });
  it("posse incerta ⇒ não arrisca", async () => {
    expect(await run(turn("Olá!", { humanActive: async () => null }))).toMatchObject({ reply: "", handoff: true });
  });
});

describe("OURO 4 · falha técnica nunca vira SAC para o hóspede", () => {
  it("geração lançou erro ⇒ texto vazio + equipe, sem frase pronta", async () => {
    const r = await run(turn("x", { generate: async () => { throw new Error("gateway"); } }));
    expect(r).toMatchObject({ reply: "", handoff: true });
    expect(JSON.stringify(r)).not.toMatch(SOUL);
  });
  it("escopo recusado ⇒ texto vazio + equipe", async () => {
    const r = await run(turn("x", { validate: async () => { throw new Error("scope"); } }));
    expect(r).toMatchObject({ reply: "", handoff: true });
  });
});

describe("OURO 5 · nenhuma tag crua chega ao hóspede", () => {
  it("tags desconhecidas e residuais são removidas", async () => {
    const r = await run(turn("O check-in é às 15h. {{handoff}} [[algo:x]]"));
    expect(r?.reply ?? "").not.toMatch(/\{\{|\[\[/);
  });
});

describe("OURO 6 · invariantes do roteiro (todas as superfícies)", () => {
  for (const surface of ["airbnb", "whatsapp", "guide_chat"] as const) {
    it(`${surface}: humano prevalece, portaria não é método, sem SAC, sem credencial no texto`, () => {
      const p = buildSystemPrompt(surface);
      expect(p).toMatch(/Fala humana recente prevalece: o que a equipe combinou é a verdade da conversa/);
      expect(p).toMatch(/Portaria, recepção ou câmeras do anúncio descrevem o prédio, nunca o método de entrada/);
      expect(p).toContain("ctx:metodo_de_acesso");
      expect(p).not.toMatch(/se houver portaria presencial.{0,40}cite a portaria/i);
      expect(p).not.toMatch(/já acionei nossa equipe/i);
    });
  }
});

describe("OURO 7 · emergência de pessoas (números oficiais, gov.br/Anatel)", () => {
  for (const surface of ["airbnb", "whatsapp", "guide_chat"] as const) {
    it(`${surface}: protocolo presente com os números oficiais e handoff alto`, () => {
      const p = buildSystemPrompt(surface);
      for (const n of ["SAMU 192", "Bombeiros 193", "Polícia Militar 190", "Defesa Civil 199", "180", "188"]) expect(p).toContain(n);
      expect(p).toMatch(/EMERGÊNCIA DE PESSOAS vem antes de qualquer outra regra/);
      expect(p).toMatch(/marque handoff com urgência alta/);
      expect(p).toMatch(/nunca fique em silêncio/);
      expect(p).not.toMatch(/diga (em primeira pessoa )?que (está|vai) avisando? a equipe/);
    });
  }
});

describe("OURO 8 · prazo de geração", () => {
  it("o slot espera até 30 s (decisão do titular), igual ao corte do gateway", () => {
    expect(GENERATION_FALLBACK_MS).toBe(30_000);
  });
});

describe("OURO 9 · decisões do titular de 01/12/2026 (GOVERNANCE.md, Pilares 2.4, 3.3, 3.5, 4.1, 4.2)", () => {
  const p = buildSystemPrompt("airbnb");
  it("4.1: entrada antecipada vai à equipe; saída tardia é recusada, salvo problema na estadia sem hóspede entrando (titular, 26/12/2026)", () => {
    expect(p).toMatch(/abrir exceção a eles é decisão da equipe, em qualquer situação do imóvel/);
    expect(p).toMatch(/Saída tardia: a resposta é não, nem com cobrança/);
    expect(p).toMatch(/duas coisas juntas: a pessoa passou por um problema de verdade nesta estadia.*nenhum hóspede entra no dia da saída/);
  });
  it("4.2: madrugada antes do check-in pede diária de véspera, checada no calendário, sem ETA e perguntando na dúvida", () => {
    expect(p).toMatch(/exige reservar também a diária de véspera/);
    expect(p).toContain("antecipar_ou_prorrogar.noite_antes_da_entrada.livre_neste_imovel");
    expect(p).toMatch(/sem handoff e sem guestEtas/);
    expect(p).toMatch(/pergunte qual antes de orientar/);
  });
  it("3.3: extensão consultiva só com sinal do hóspede, noite livre, uma vez e nunca depois da despedida", () => {
    expect(p).toMatch(/Extensão consultiva, sem insistência/);
    expect(p).toMatch(/uma única vez na conversa/);
    expect(p).toMatch(/nunca depois de despedida ou de saída concluída/);
    // o roteiro só cita campos que o fato do calendário realmente traz
    expect(p).not.toContain("noite_seguinte_a_saida_livre");
    expect(p).toContain("estadia.prorrogacao_livre");
  });
  it("3.3: a frase de extensão orientada pelo roteiro não cai na trava de convite a reservar", async () => {
    const { invitesToBook } = await import("@/lib/guest-ai/validation/commitment-text");
    for (const s of [
      "Que bom que está gostando! A noite seguinte está livre: se quiser ficar mais, dá para incluir essa diária na sua reserva pela plataforma.",
      "Se quiser aproveitar mais um dia, é só incluir a diária de sábado na sua reserva pelo aplicativo.",
      "Para chegar às 2h, seria preciso incluir a diária de véspera na sua reserva pela plataforma.",
    ])
      expect(invitesToBook(s), s).toBe(false);
  });
  it("3.5: valor total = simulação de datas no anúncio; nunca total calculado nem repasse", () => {
    expect(p).toMatch(/total consolidado, já com as taxas de serviço da plataforma, aparece na simulação de datas direto no anúncio/);
    expect(p).toMatch(/nunca calcule nem estime total, nunca some taxas e nunca cite repasse/);
  });
  it("2.4: foto na saída = despedida curta, sem marco sem trecho literal, sem repetir código", () => {
    expect(p).toMatch(/Foto das chaves, do cofre ou do imóvel no dia da saída é confirmação de check-out/);
    expect(p).toMatch(/não declare hospitalityMilestone/);
  });
});

describe("OURO 10 · PROMPT 2 (reestruturação cognitiva, 01/12/2026)", () => {
  const p = buildSystemPrompt("airbnb");
  it("manutenção com tato: detalhe menor pergunta se incomoda e oferece deixar para depois do checkout", () => {
    expect(p).toMatch(/pese a gravidade e a privacidade do hóspede/);
    expect(p).toMatch(/manter a privacidade e deixar para depois do checkout/);
    expect(p).toMatch(/nesse primeiro momento, sem handoff, e declare deferredMaintenance/);
  });
  it("incidente grave continua com contenção e equipe acionada já", () => {
    // 25/12 (regra do titular): a primeira queixa de acesso se conduz; `fechadura travada` saiu da lista de equipe já
    expect(p).toMatch(/exposto a risco, como não conseguir sair, acione a equipe na hora/);
    expect(p).toContain("(a) Diante de perigo imediato claramente comunicado, priorize a proteção das pessoas e a contenção do dano pelo meio mais seguro, sem expor o hóspede a riscos ou atribuir a ele tarefas técnicas. Acione a equipe imediatamente, com urgência alta (answer_and_handoff, urgência high).");
  });
  it("desculpas só com critério (persona)", () => {
    expect(p).toMatch(/item que funciona normalmente não pedem desculpa/);
    expect(p).toMatch(/barulho de vizinho de madrugada, falta de água ou de luz, falha de limpeza na entrada/);
  });
  it("conduz sozinha: complexidade ou insistência não é motivo para chamar a equipe", () => {
    expect(p).toMatch(/complexidade, insistência ou pedido para falar com alguém não são motivo para chamar a equipe/);
  });
});
