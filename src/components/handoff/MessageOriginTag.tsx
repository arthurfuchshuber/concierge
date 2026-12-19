import { StickyNote } from "lucide-react";
import { ChannelLogo, channelOf, type ChatChannel } from "./ChannelLogo";

/**
 * ETIQUETA DE ORIGEM DA MENSAGEM (Fase 58, 19/12/2026, diretriz do titular): em cada balão do Atendimento, junto do
 * horário, o canal por onde a mensagem passou (Airbnb, Guia, WhatsApp) ou "Nota Interna". Vale para hóspede, IA e
 * equipe. Mensagem sem `channel` gravado herda o canal da SESSÃO da própria conversa (no histórico unificado cada
 * mensagem pode vir de uma conversa diferente).
 */
export type MessageOrigin = ChatChannel | "note";

export function messageOriginOf(
  m: { is_internal_note?: boolean | null; channel?: string | null },
  session: string | null | undefined,
): MessageOrigin {
  if (m.is_internal_note) return "note";
  return channelOf(m.channel ?? null, session ?? null);
}

const TEXT: Record<MessageOrigin, string> = {
  airbnb: "Airbnb",
  guide: "Guia",
  whatsapp: "WhatsApp",
  note: "Nota Interna",
};

const TONE: Record<MessageOrigin, string> = {
  airbnb: "text-[#FF385C]",
  guide: "text-muted-foreground",
  whatsapp: "text-[#25D366]",
  note: "text-warning",
};

export function MessageOriginTag({ origin, className = "" }: { origin: MessageOrigin; className?: string }) {
  return (
    <span
      data-origin={origin}
      className={`inline-flex shrink-0 items-center gap-[3px] text-[10px] font-semibold leading-none ${TONE[origin]} ${className}`}
    >
      {origin === "note" ? (
        <StickyNote className="size-[11px]" aria-hidden="true" />
      ) : (
        <span aria-hidden="true" className="inline-flex">
          <ChannelLogo channel={origin} size={11} />
        </span>
      )}
      <span data-origin-text>{TEXT[origin]}</span>
    </span>
  );
}
