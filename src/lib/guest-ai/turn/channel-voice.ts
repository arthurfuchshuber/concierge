/**
 * IDIOMA E FORMA DO CANAL para as falas curtas fora do roteiro (UX-4 e DM-03, 27/12/2026): a resposta depois do toque
 * da equipe, o retorno quando ela demora e a instrução escrita pela equipe. O hóspede conversa com uma pessoa só, então
 * valem as mesmas regras do roteiro (`CHANNEL_RULES`): no Airbnb e no guia, o idioma do país do imóvel, porque os dois
 * traduzem para o hóspede; no WhatsApp, o idioma dele. A forma final sai do mesmo `formatForChannel`. Puro.
 */
import { messageDestination } from "@/lib/chat/message-actions";
import { formatForChannel } from "@/lib/guest-ai/turn/channel-format";
import type { GuestSurface } from "@/lib/guest-ai/types";

export interface ChannelVoice {
  surface: GuestSurface;
  /** País do cadastro do imóvel; sem ele vale o português do Brasil, como no roteiro. */
  country: string | null;
}

export function channelVoiceOf(sessionId: string | null | undefined, country: string | null | undefined): ChannelVoice {
  const to = messageDestination(null, sessionId);
  return { surface: to === "guide" ? "guide_chat" : to, country: country?.trim() || null };
}

export const OFFICIAL_LANGUAGE_RULE =
  "Escreva sempre no idioma oficial do país do imóvel (português do Brasil, salvo indicação do contexto), mesmo que o hóspede escreva em outra língua";

/** Linha de idioma para o prompt da fala curta. */
export function languageLine(v: ChannelVoice): string {
  if (v.surface === "whatsapp") return "Responda no idioma em que o hóspede escreveu.";
  return `${OFFICIAL_LANGUAGE_RULE}: o canal traduz para ele.${v.country ? ` País do imóvel: ${v.country.replace(/\s+/g, " ").slice(0, 60)}.` : ""}`;
}

/** Só a forma muda: nenhuma palavra é acrescentada nem trocada. */
export const shapeForVoice = (text: string, v: ChannelVoice): string => formatForChannel(text, v.surface);
