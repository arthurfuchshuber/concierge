/**
 * CONTRATOS DE CONVERSA (UX-1, UX-2, UX-4, UX-6, DM-01 a DM-04): o que o código garante. Tom e naturalidade ficam para
 * a leitura humana semanal; aqui só entra o que é estrutura, autoridade ou forma de canal.
 */
import { describe, expect, it } from "vitest";
import { buildInstructPrompt, composeInstructedReply, type InstructInput } from "@/lib/atendimento-ai.server";
import { buildDecisionReplyPrompt, buildWaitingReplyPrompt, generateDecisionReply, generateWaitingReply, type DecisionReplyInput, type WaitingReplyInput } from "@/lib/guest-ai-decision-reply.server";
import { resolveOutboundText } from "@/lib/guest-ai/outbound-text";
import { renderPersona } from "@/lib/guest-ai/persona";
import { channelVoiceOf, OFFICIAL_LANGUAGE_RULE, type ChannelVoice } from "@/lib/guest-ai/turn/channel-voice";

const airbnb: ChannelVoice = { surface: "airbnb", country: "Brasil" };
const guide: ChannelVoice = { surface: "guide_chat", country: "Portugal" };
const whatsapp: ChannelVoice = { surface: "whatsapp", country: "Brasil" };

const decision = (voice: ChannelVoice): DecisionReplyInput => ({
  conversationId: "c1", triggerMessageId: null, kind: "late_checkout", intent: "approve", time: "13:00", officialCheckout: "11:00", officialCheckin: "15:00",
  guestName: "Ana", guestMessage: "Can I leave at 1pm?", propertyName: "Studio", voice, forbiddenValues: ["4321"],
});
const waiting = (voice: ChannelVoice): WaitingReplyInput => ({
  conversationId: "c1", triggerMessageId: null, guestName: "Ana", guestMessage: "Can I check in earlier?", propertyName: "Studio", voice, forbiddenValues: ["4321"],
  ask: null, subject: null, officialTime: null,
});
const instruct = (voice: ChannelVoice): InstructInput => ({
  conversationId: "c1", propertyName: "Studio", voice, guestName: "Ana", history: [], aiQuestion: null, instruction: "Pode usar a vaga 2", teach: false, forbidden: ["4321"],
});
const PROMPTS: Array<[string, (v: ChannelVoice) => string]> = [
  ["decisão da equipe", (v) => String(buildDecisionReplyPrompt(decision(v))[0]!.content)],
  ["equipe demorou", (v) => String(buildWaitingReplyPrompt(waiting(v))[0]!.content)],
  ["instrução da equipe", (v) => String(buildInstructPrompt(instruct(v))[0]!.content)],
];

describe("UX-4 e DM-03: as falas curtas seguem o idioma e a forma do canal", () => {
  it("o canal vem da sessão da conversa", () => {
    expect(channelVoiceOf("airbnb:t1", " Brasil ")).toEqual(airbnb);
    expect(channelVoiceOf("wa:55", null)).toEqual({ surface: "whatsapp", country: null });
    expect(channelVoiceOf("abc", undefined)).toEqual({ surface: "guide_chat", country: null });
  });
  it.each(PROMPTS)("%s: idioma do país do imóvel no Airbnb e no guia, do hóspede no WhatsApp", (_n, prompt) => {
    for (const v of [airbnb, guide]) {
      expect(prompt(v)).toContain(OFFICIAL_LANGUAGE_RULE);
      expect(prompt(v)).toContain(`País do imóvel: ${v.country}.`);
      expect(prompt(v)).not.toMatch(/idioma da mensagem do hóspede|idioma da conversa|idioma em que o hóspede escreveu/);
    }
    expect(prompt(whatsapp)).toContain("idioma em que o hóspede escreveu");
    expect(prompt(whatsapp)).not.toContain(OFFICIAL_LANGUAGE_RULE);
  });

  const RAW = "## Vaga\n**Vaga 2**, à esquerda.\n\n• Entre de ré\n• Feche o portão";
  const llm = { llm: async () => ({ ok: true as const, text: RAW, finishReason: "stop" as const, telemetry: {} as never }) };
  const SPEAK: Array<[string, (v: ChannelVoice) => Promise<string | null | undefined>]> = [
    ["decisão da equipe", async (v) => (await generateDecisionReply(decision(v), llm)).text],
    ["equipe demorou", async (v) => (await generateWaitingReply(waiting(v), llm)).text],
    ["instrução da equipe", async (v) => (await composeInstructedReply(instruct(v), { llm: async () => ({ ok: true, json: { needs_reply: true, reply: RAW } }) }))?.reply],
  ];
  it.each(SPEAK)("%s: mesma mensagem nos três canais, só a marcação muda", async (_n, speak) => {
    const plain = "Vaga\nVaga 2, à esquerda.\n\n- Entre de ré\n- Feche o portão";
    expect(await speak(airbnb)).toBe(plain);
    expect(await speak(guide)).toBe(plain);
    expect(await speak(whatsapp)).toBe(plain.replace("Vaga 2", "*Vaga 2*"));
  });
  it("senha escrita com letras estilizadas ou dentro de marcação continua barrada", async () => {
    for (const text of ["O código é 𝟒𝟑𝟐𝟏", "O código é **4321**"]) {
      const l = { llm: async () => ({ ok: true as const, text, finishReason: "stop" as const, telemetry: {} as never }) };
      expect(await generateDecisionReply(decision(airbnb), l)).toMatchObject({ source: "fallback", cause: "protected_data" });
      expect((await generateWaitingReply(waiting(airbnb), l)).source).toBe("fallback");
      expect(await composeInstructedReply(instruct(airbnb), { llm: async () => ({ ok: true, json: { needs_reply: true, reply: text } }) })).toBeNull();
    }
  });
});

describe("UX-1, UX-2 e DM-01: a entrega segue a frase da IA (caminho em uso)", () => {
  const credentials = { wifiPassword: "rede-9", lockCode: "1111", lockLabel: "Porta", gateCode: "2222", gateLabel: "Portão", pinCode: null, lockInstructions: null, gateInstructions: null, extras: [] } as never;
  const out = (text: string, guestText: string) => resolveOutboundText(text, { surface: "airbnb", credentials, guestText } as never).text;
  it("quem pede a rede recebe só a rede", () => {
    const t = out("A senha do Wi-Fi é [[CREDENCIAIS]].", "qual a senha da internet?");
    expect(t).toContain("rede-9");
    expect(t).not.toMatch(/1111|2222/);
  });
  it("quem não consegue entrar e cita só o portão recebe tudo que falta, se a IA fala da entrada inteira", () => {
    const t = out("Para entrar, use [[CREDENCIAIS]].", "estou no portão e não abre");
    expect(t).toContain("1111");
    expect(t).toContain("2222");
  });
  it("dois assuntos na mesma mensagem: os dois saem", () => {
    const t = out("Seguem os dados do portão, da porta e do Wi-Fi: [[CREDENCIAIS]].", "qual o código e a internet?");
    for (const v of ["1111", "2222", "rede-9"]) expect(t).toContain(v);
  });
});

describe("UX-6, DM-02 e DM-04: tamanho e tom são da IA", () => {
  it("a persona não fixa quantidade de frases como padrão de resposta", () => {
    expect(renderPersona()).not.toMatch(/uma a três frases|no máximo duas ou três/);
    expect(renderPersona()).toMatch(/fala curta recebe resposta curta/);
  });
});
