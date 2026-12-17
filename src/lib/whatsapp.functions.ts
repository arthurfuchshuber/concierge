import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import type { ScreenContext } from "@/lib/screen-routine";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { SITE_ORIGIN } from "@/lib/site-url";
import { WHATSAPP_STANDBY_MESSAGE, WHATSAPP_STANDBY_RESULT, type WhatsappStandbyResult } from "@/lib/whatsapp-standby";

/**
 * WhatsApp — EM STANDBY desde 10/11/2026 (decisão do titular). A integração Sinch (credenciais, webhook, envio)
 * foi removida; o canal volta só pela Cloud API oficial da Meta, em etapa futura. As telas leem o estado aqui.
 */
export type WhatsappConfigPublic = {
  provider: "meta_cloud";
  status: "standby";
  message: string;
  /** Rota neutra já reservada para os eventos da Meta (hoje só responde que o canal está em standby). */
  webhookUrl: string;
};

export const getMyWhatsappConfig = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw) => z.object({ ownerId: z.string().uuid().nullish() }).parse(raw ?? {}))
  .handler(async (): Promise<WhatsappConfigPublic> => ({
    provider: "meta_cloud",
    status: "standby",
    message: WHATSAPP_STANDBY_MESSAGE,
    webhookUrl: `${SITE_ORIGIN}/api/public/whatsapp/webhook`,
  }));

const SEND_INPUT = z.object({
  conversationId: z.string().uuid(),
  text: z.string().trim().min(1).max(4000),
});

/** Envio pelo WhatsApp: resultado controlado de standby (nunca lança). */
export const parseSendWhatsappFromConversation = (raw: unknown) => SEND_INPUT.parse(raw);
export const sendWhatsappFromConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseSendWhatsappFromConversation)
  .handler(async ({ data, context }) => runSendWhatsappFromConversation(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runSendWhatsappFromConversation = createServerOnlyFn(async (_data: ReturnType<typeof parseSendWhatsappFromConversation>, _context: ScreenContext): Promise<WhatsappStandbyResult> => {
  return WHATSAPP_STANDBY_RESULT;
});
