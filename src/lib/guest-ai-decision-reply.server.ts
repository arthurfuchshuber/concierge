/**
 * DECISÃO HUMANA COM 1 CLIQUE — a resposta ÚNICA da IA ao hóspede depois do clique da equipe (10/11/2026).
 *
 * O texto parte SÓ do que a equipe decidiu (fato fechado, montado pelo sistema) + a mensagem do hóspede (para o
 * tom). Modelo de baixo custo (Gemini Flash), saída curta, sem ferramentas. Proteções da D9: as
 * credenciais do imóvel vão como `forbiddenValues` (se aparecerem, o Gateway recusa antes da rede) e a saída é
 * conferida de novo; qualquer falha ⇒ texto padrão do sistema, que também não contém dado de acesso. Nunca lança.
 */
import { generateGuestLlm } from "@/lib/guest-ai/llm/gateway.server";
import type { LlmMessage, LlmResult } from "@/lib/guest-ai/llm/contracts";
import { GUEST_AI_RESERVE_MODEL } from "@/lib/guest-ai/orchestrator/contracts";
import type { TeamEffect } from "@/lib/team-decision";
import { languageLine, shapeForVoice, type ChannelVoice } from "@/lib/guest-ai/turn/channel-voice";
import { formatHour, type DecisionIntent, type DecisionKind } from "@/lib/guest-ai-decision";

export const DECISION_REPLY_MAX_OUTPUT_TOKENS = 220;
export const DECISION_REPLY_TIMEOUT_MS = 8_000;

export interface DecisionReplyInput {
  /** Conversa da decisão e a mensagem do hóspede que a originou (origem do custo). */
  conversationId: string;
  triggerMessageId: string | null;
  kind: DecisionKind;
  intent: Exclude<DecisionIntent, "assume">;
  /** Botão clicado (`guide` = orientar no app da plataforma, sem conceder nem recusar). */
  optionId?: string | null;
  /** Horário concedido (HH:MM), quando houver. */
  time: string | null;
  officialCheckout: string | null;
  officialCheckin: string | null;
  guestName: string | null;
  guestMessage: string;
  propertyName: string;
  /** Canal da conversa e país do imóvel: decidem o idioma e a forma (UX-4). */
  voice: ChannelVoice;
  /** Valores que JAMAIS podem sair (senhas/códigos do imóvel). */
  forbiddenValues: readonly string[];
  /** Confirmação de fato (03/12/2026): a pergunta e a resposta que a equipe tocou. */
  factQuestion?: string | null;
  factAnswer?: string | null;
  /** M7.5.54: o que o toque decide. `own` = opção escrita pela IA para o caso; `ask` = a pergunta dela à equipe. */
  decided?: { effect: TeamEffect; label: string; ask: string | null; own: boolean };
}

export interface DecisionReplyDeps {
  llm?: (messages: LlmMessage[], forbidden: readonly string[]) => Promise<LlmResult>;
}

/** Opção escrita pela IA e tocada pela equipe: vale o texto dela. Concessão de horário usa as frases de horário. */
const ownAnswer = (i: DecisionReplyInput): boolean => i.decided?.own === true && !i.time && !((i.kind === "early_checkin" || i.kind === "late_checkout") && i.decided.effect === "deny");

/** Recusa fora dos pedidos de horário (M7.5.15). "Orientar no app" não recusa, e a confirmação de fato só informa. */
const refuses = (i: DecisionReplyInput): boolean => {
  if (i.kind === "late_checkout" || i.kind === "early_checkin" || i.kind === "fact_confirmation" || i.optionId === "guide") return false;
  return ownAnswer(i) ? i.decided!.effect === "deny" : i.intent === "decline";
};

/** O fato decidido, em frase fechada (é a ÚNICA fonte do conteúdo da resposta). */
export function decidedFact(i: DecisionReplyInput): string {
  const h = i.time ? formatHour(i.time) : null;
  if (ownAnswer(i)) {
    const d = i.decided!;
    const means: Record<TeamEffect, string> = {
      grant: "É uma concessão: confirme o que foi concedido, só isso.",
      grant_with_charge: "É possível mediante cobrança; pergunte se o hóspede deseja seguir (sem informar valor).",
      deny: "É uma recusa.",
      inform: "É uma informação ou orientação: não concede nem promete nada além dela.",
    };
    return `Resposta da equipe${d.ask ? ` à pergunta "${d.ask}"` : ""}: "${d.label}". ${means[d.effect]}`;
  }
  if (i.kind === "late_checkout") {
    const off = i.officialCheckout ? formatHour(i.officialCheckout) : "o horário oficial";
    if (i.intent === "approve")
      return h
        ? `Saída tardia APROVADA como cortesia: o hóspede pode sair até as ${h} (horário oficial ${off}).`
        : `Saída tardia APROVADA como cortesia; peça ao hóspede que confirme o horário em que pretende sair.`;
    if (i.intent === "charge")
      return `Saída tardia ${h ? `até as ${h} ` : ""}é POSSÍVEL mediante taxa de meia diária; pergunte se o hóspede deseja seguir (sem informar valor).`;
    return `Saída tardia NÃO é possível desta vez; a saída segue às ${off}.`;
  }
  if (i.kind === "early_checkin") {
    const off = i.officialCheckin ? formatHour(i.officialCheckin) : "o horário oficial";
    if (i.intent === "approve")
      return h
        ? `Entrada antecipada APROVADA como cortesia: o hóspede pode chegar a partir das ${h} (horário oficial ${off}).`
        : `Entrada antecipada APROVADA como cortesia; peça ao hóspede que confirme o horário de chegada.`;
    if (i.intent === "charge")
      return `Entrada antecipada ${h ? `a partir das ${h} ` : ""}é POSSÍVEL mediante taxa de meia diária; pergunte se o hóspede deseja seguir (sem informar valor).`;
    return `Entrada antecipada NÃO é possível desta vez; a entrada segue a partir das ${off}.`;
  }
  if (i.kind === "fact_confirmation" && i.factAnswer)
    return `Detalhe do imóvel confirmado. Pergunta: "${(i.factQuestion ?? "").slice(0, 200)}". Resposta: ${i.factAnswer}. Responda ao hóspede com esse fato, com segurança e naturalidade, como quem conhece a casa, sem dizer que alguém confirmou nem que houve consulta.`;
  // EXCEÇÕES REAIS (02/12/2026): troca de hóspede, cancelamento fora da regra, exceção comercial
  if (i.optionId === "guide") {
    if (i.kind === "guest_substitution")
      return "A troca de hóspede é feita pelo próprio titular no aplicativo da plataforma (alteração da reserva / convidados); oriente com calma o caminho, sem conceder nem recusar nada além disso.";
    if (i.kind === "cancellation_exception")
      return "O pedido de cancelamento segue pelo aplicativo da plataforma (Viagens > a reserva > Alterar ou cancelar), conforme a política da reserva; oriente o caminho, sem prometer reembolso nem exceção.";
    return "O pedido segue pelo aplicativo da plataforma; oriente o caminho oficial, sem prometer nada além disso.";
  }
  if (i.kind === "guest_substitution")
    return i.intent === "approve"
      ? "A troca de hóspede foi ACEITA pela equipe; peça que o titular atualize o nome do hóspede na reserva pelo aplicativo da plataforma."
      : "Pedido: troca de hóspede. Decisão da equipe: não. O que vale: a reserva continua com o titular original.";
  if (i.kind === "cancellation_exception")
    return i.intent === "approve"
      ? "A equipe AUTORIZOU uma exceção ao cancelamento; diga que vamos tratar o pedido pela plataforma, sem citar valor nem prazo."
      : "Pedido: exceção no cancelamento. Decisão da equipe: não. O que vale: a política da reserva na plataforma.";
  if (i.kind === "commercial_exception")
    return i.intent === "approve"
      ? "A equipe CONCEDEU a exceção comercial pedida; confirme com cordialidade, sem citar valor que não esteja no pedido."
      : "Pedido: condição diferente da do anúncio. Decisão da equipe: não. O que vale: as condições do anúncio.";
  if (i.intent === "approve") return `O pedido do hóspede foi APROVADO.`;
  if (i.intent === "charge") return `O pedido é possível mediante cobrança; pergunte se o hóspede deseja seguir (sem informar valor).`;
  return "Pedido: o que está na mensagem do hóspede. Decisão da equipe: não.";
}

export function buildDecisionReplyPrompt(i: DecisionReplyInput): LlmMessage[] {
  const system = [
    `Você é o concierge do imóvel "${i.propertyName}" e vai responder UMA mensagem ao hóspede.`,
    "Use APENAS o fato decidido abaixo. Não invente horários, valores, alternativas nem promessas.",
    languageLine(i.voice),
    "Escreva em tom gentil, acolhedor e consultivo, com no máximo 60 palavras. Conte a decisão em palavras de conversa, sem tom de ordem nem de regulamento, e sem deixar dúvida sobre o que ficou decidido.",
    "Não diga que consultou a equipe, não use frase de espera, não use Markdown nem links.",
    ...(refuses(i)
      ? [
          "Numa recusa, reconheça o que a pessoa queria e diga o que vale para ela. Você não recebeu o motivo: não invente um e não deixe em aberto o que já foi decidido.",
          ...(i.kind === "cancellation_exception" ? ["Não estimule o cancelamento."] : i.kind === "commercial_exception" ? ["Não argumente preço."] : []),
        ]
      : []),
    "Nunca inclua senhas, códigos de acesso, Wi-Fi ou instruções de entrada.",
    "Responda só com o texto da mensagem.",
  ].join("\n");
  const user = [
    `Nome do hóspede: ${(i.guestName ?? "").trim() || "(não informado)"}`,
    `Mensagem do hóspede: """${i.guestMessage.slice(0, 600)}"""`,
    `Fato decidido: ${decidedFact(i)}`,
  ].join("\n");
  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

/** Texto padrão do sistema (sem modelo), em português. */
export function fallbackDecisionReply(i: DecisionReplyInput): string {
  const first = (i.guestName ?? "").trim().split(/\s+/)[0];
  const hi = first ? `Oi, ${first}! ` : "Oi! ";
  const h = i.time ? formatHour(i.time) : null;
  if (ownAnswer(i) && i.decided!.effect === "inform") return `${hi}Sobre o que você pediu: ${i.decided!.label.replace(/[.]+$/, "")}.`;
  if (i.kind === "late_checkout") {
    const off = i.officialCheckout ? formatHour(i.officialCheckout) : "o horário combinado";
    if (i.intent === "approve")
      return h
        ? `${hi}Tudo certo: você pode fazer o check-out até as ${h}, como cortesia. Aproveite a manhã com calma!`
        : `${hi}Conseguimos estender seu check-out como cortesia. Me conta a que horas você pretende sair?`;
    if (i.intent === "charge")
      return `${hi}Conseguimos estender seu check-out mediante a taxa de meia diária. Quer seguir com essa opção?`;
    return `${hi}Infelizmente não conseguimos estender o check-out desta vez; a saída segue às ${off}. Qualquer coisa, estou por aqui!`;
  }
  if (i.kind === "early_checkin") {
    const off = i.officialCheckin ? formatHour(i.officialCheckin) : "o horário combinado";
    if (i.intent === "approve")
      return h
        ? `${hi}Tudo certo: você pode chegar a partir das ${h}, como cortesia. Te esperamos!`
        : `${hi}Conseguimos antecipar sua entrada como cortesia. Me conta a que horas você pretende chegar?`;
    if (i.intent === "charge")
      return `${hi}Conseguimos antecipar sua entrada mediante a taxa de meia diária. Quer seguir com essa opção?`;
    return `${hi}Infelizmente não conseguimos antecipar a entrada desta vez; ela segue a partir das ${off}. Qualquer coisa, estou por aqui!`;
  }
  if (i.kind === "fact_confirmation" && i.factAnswer) return `${hi}Sobre o que você perguntou: ${i.factAnswer}.`;
  if (i.optionId === "guide") return `${hi}Esse pedido é feito pelo aplicativo da plataforma, direto na sua reserva. Se precisar, te ajudo com o caminho por aqui.`;
  if (i.kind === "guest_substitution")
    return i.intent === "approve"
      ? `${hi}Tudo certo com a troca! Peço só que atualize o nome do hóspede na reserva pelo aplicativo da plataforma.`
      : `${hi}Sobre a troca de hóspede: não vamos conseguir fazer essa mudança, e a reserva continua com o titular original.`;
  if (i.kind === "cancellation_exception" && i.intent !== "approve")
    return `${hi}Entendo o seu pedido. Neste caso, o cancelamento segue a política da sua reserva na plataforma.`;
  if (i.kind === "commercial_exception" && i.intent !== "approve")
    return `${hi}Obrigado por perguntar. Para essa estadia, valem as condições que estão no anúncio.`;
  if (i.intent === "approve") return `${hi}Tudo certo, conseguimos atender o seu pedido!`;
  if (i.intent === "charge") return `${hi}Conseguimos atender o seu pedido mediante uma taxa. Quer seguir com essa opção?`;
  return `${hi}Sobre o seu pedido: não vamos conseguir atender.`;
}

const leaks = (text: string, forbidden: readonly string[]) =>
  forbidden.some((v) => v.trim().length >= 3 && text.includes(v.trim()));

/** Por que saiu o texto padrão, só para o registro interno (M7.5.15). */
export type DecisionReplyFallbackCause = "model_failed" | "cut" | "empty" | "too_long" | "protected_data" | "link";

export interface DecisionReply {
  text: string;
  source: "model" | "fallback";
  cause?: DecisionReplyFallbackCause;
}

/** Gera a resposta única (modelo; senão o texto padrão). Nunca lança e nunca devolve vazio. */
export async function generateDecisionReply(
  i: DecisionReplyInput,
  deps: DecisionReplyDeps = {},
): Promise<DecisionReply> {
  const fallback = (cause: DecisionReplyFallbackCause): DecisionReply => ({ text: fallbackDecisionReply(i), source: "fallback", cause });
  const forbidden = i.forbiddenValues.filter((v) => typeof v === "string" && v.trim().length >= 3);
  try {
    const messages = buildDecisionReplyPrompt(i);
    const r = deps.llm
      ? await deps.llm(messages, forbidden)
      : await generateGuestLlm({
          purpose: "guest_reply",
          model: GUEST_AI_RESERVE_MODEL,
          messages,
          maxOutputTokens: DECISION_REPLY_MAX_OUTPUT_TOKENS,
          reasoningEffort: "low",
          responseFormat: "text",
          timeoutMs: DECISION_REPLY_TIMEOUT_MS,
          forbiddenValues: forbidden,
          traceId: "guest-decision-reply",
          cost: { origin: "guest_reply.decision_reply", conversationId: i.conversationId, ...(i.triggerMessageId ? { messageId: i.triggerMessageId } : {}) },
        });
    if (!r.ok) return fallback("model_failed");
    if (r.finishReason !== "stop") return fallback("cut");
    const text = shapeForVoice(r.text, i.voice);
    if (!text) return fallback("empty");
    if (leaks(text, forbidden) || leaks(r.text, forbidden)) return fallback("protected_data");
    if (/https?:\/\//i.test(r.text)) return fallback("link");
    if (text.length > 700) return fallback("too_long");
    return { text, source: "model" };
  } catch {
    return fallback("model_failed");
  }
}

// ─────────────────────── Retorno quando a equipe demora (M7.5.54) ───────────────────────

export interface WaitingReplyInput extends Pick<DecisionReplyInput, "conversationId" | "triggerMessageId" | "guestName" | "guestMessage" | "propertyName" | "voice" | "forbiddenValues"> {
  ask: string | null;
  subject: "entry_time" | "exit_time" | null;
  officialTime: string | null;
}

export function buildWaitingReplyPrompt(i: WaitingReplyInput): LlmMessage[] {
  const official = i.subject && i.officialTime ? `Enquanto não há resposta, ${i.subject === "entry_time" ? "a entrada" : "a saída"} segue combinada para as ${formatHour(i.officialTime)}.` : null;
  return [
    {
      role: "system",
      content: [
        `Você é o concierge do imóvel "${i.propertyName}". O hóspede fez um pedido, a verificação interna ainda não terminou, e você volta a ele por iniciativa própria, em UMA mensagem.`,
        "Objetivo: ele saber que não foi esquecido, que ainda não há confirmação e com o que pode contar até lá.",
        "Use só os fatos abaixo: nada de prazo, valor, alternativa ou promessa de que o pedido será aceito.",
        "Fale em primeira pessoa, como quem cuida do assunto: no máximo, que ainda está verificando internamente e retorna quando possível, sem citar a equipe.",
        languageLine(i.voice),
        "Escreva com naturalidade e gentileza, em até 45 palavras, sem Markdown nem links.",
        "Nunca inclua senhas, códigos de acesso, Wi-Fi ou instruções de entrada. Responda só com o texto da mensagem.",
      ].join("\n"),
    },
    {
      role: "user",
      content: [
        `Nome do hóspede: ${(i.guestName ?? "").trim() || "(não informado)"}`,
        `Mensagem do hóspede: """${i.guestMessage.slice(0, 600)}"""`,
        ...(i.ask ? [`O que está sendo verificado: "${i.ask}"`] : []),
        `Fato: ainda não há confirmação; você retorna quando possível.${official ? ` ${official}` : ""}`,
      ].join("\n"),
    },
  ];
}

/** Horários escritos no texto ("13h", "13h30", "13:30"), em HH:MM. */
const timesIn = (t: string): string[] => [...t.matchAll(/\b(\d{1,2})(?:\s?h\s?(\d{2})?|:(\d{2}))(?!\d)/gi)].map((m) => `${m[1]!.padStart(2, "0")}:${m[2] ?? m[3] ?? "00"}`);

/** Nunca lança nem devolve vazio. Horário que não seja o oficial derruba o texto do modelo. */
export async function generateWaitingReply(i: WaitingReplyInput, deps: DecisionReplyDeps = {}): Promise<{ text: string; source: "model" | "fallback" }> {
  const first = (i.guestName ?? "").trim().split(/\s+/)[0];
  const until = i.subject && i.officialTime ? ` Até lá, ${i.subject === "entry_time" ? "a entrada" : "a saída"} segue combinada para as ${formatHour(i.officialTime)}.` : "";
  const fallback = { text: `${first ? `Oi, ${first}!` : "Oi!"} Sobre o seu pedido, ainda estou verificando internamente e retorno quando possível.${until}`, source: "fallback" as const };
  const forbidden = i.forbiddenValues.filter((v) => v.trim().length >= 3);
  try {
    const messages = buildWaitingReplyPrompt(i);
    const r = deps.llm
      ? await deps.llm(messages, forbidden)
      : await generateGuestLlm({
          purpose: "guest_reply",
          model: GUEST_AI_RESERVE_MODEL,
          messages,
          maxOutputTokens: DECISION_REPLY_MAX_OUTPUT_TOKENS,
          reasoningEffort: "low",
          responseFormat: "text",
          timeoutMs: DECISION_REPLY_TIMEOUT_MS,
          forbiddenValues: forbidden,
          traceId: "guest-decision-waiting",
          cost: { origin: "guest_reply.decision_reply", conversationId: i.conversationId, ...(i.triggerMessageId ? { messageId: i.triggerMessageId } : {}) },
        });
    if (!r.ok || r.finishReason !== "stop") return fallback;
    const text = shapeForVoice(r.text, i.voice);
    if (!text || text.length > 500 || leaks(text, forbidden) || leaks(r.text, forbidden) || /https?:\/\//i.test(r.text)) return fallback;
    if (timesIn(text).some((t) => t !== i.officialTime?.slice(0, 5))) return fallback;
    return { text, source: "model" };
  } catch {
    return fallback;
  }
}
