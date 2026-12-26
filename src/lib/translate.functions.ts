import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { AI_MODELS } from "@/lib/llm/models";

// Idiomas suportados pela UI. Restringir o alvo evita que o endpoint seja
// usado como proxy genérico de LLM com instruções arbitrárias.
const SUPPORTED_LANGS = [
  "pt", "en", "es", "fr", "it", "de", "ru", "ar", "ja", "ko", "zh", "nl", "pl", "tr", "he", "hi",
] as const;

const InputSchema = z.object({
  text: z.string().trim().min(1).max(2000),
  targetLang: z
    .string()
    .min(2)
    .max(10)
    .transform((v) => v.toLowerCase().split(/[-_]/)[0])
    .refine((v): v is (typeof SUPPORTED_LANGS)[number] => (SUPPORTED_LANGS as readonly string[]).includes(v), {
      message: "Idioma não suportado.",
    }),
  /**
   * Contexto do hóspede (sem login): o par slug + sessionId de uma conversa
   * REAL do guia. Sem ele — e sem sessão de usuário — a tradução não roda.
   */
  guest: z
    .object({
      slug: z.string().regex(/^[a-z0-9-]{1,64}$/),
      sessionId: z.string().min(8).max(120),
      /** Passe assinado emitido quando o hóspede se identificou no guia. */
      pass: z.string().max(1000).optional().nullable(),
    })
    .nullable()
    .optional(),
});

/** Usuário da sessão autenticada do painel (quem atende), quando houver. */
async function staffSessionUserId(): Promise<string | null> {
  try {
    const { getRequest } = await import("@tanstack/react-start/server");
    const header = getRequest()?.headers.get("authorization") ?? "";
    if (!header.startsWith("Bearer ")) return null;
    const token = header.slice(7);
    if (!token) return null;
    const { createClient } = await import("@supabase/supabase-js");
    const url = process.env["SUPABASE_URL"];
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
    if (!url || !key) return null;
    const sb = createClient(url, key, {
      auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await sb.auth.getClaims(token);
    const sub = !error ? data?.claims?.sub : null;
    return typeof sub === "string" && sub ? sub : null;
  } catch {
    /* silent — claims retrieval failure returns null */
    return null;
  }
}

/** O hóspede precisa ter uma conversa de verdade naquele guia publicado. Devolve o imóvel do guia, ou `null`. */
async function isKnownGuest(guest: {
  slug: string;
  sessionId: string;
  pass?: string | null;
}): Promise<string | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: prop } = await supabaseAdmin
    .from("properties")
    .select("id")
    .eq("slug", guest.slug)
    .eq("published", true)
    .maybeSingle();
  if (!prop) return null;
  // Só hóspede identificado no guia (passe assinado pelo servidor) usa a IA paga.
  const { verifyGuestPassInfo } = await import("@/lib/guest-pass.server");
  const info = verifyGuestPassInfo(guest.pass, `guide:${(prop as { id: string }).id}`);
  if (!info || !info.verified) return null;
  const { canUseGuide } = await import("@/lib/guide-identification.server");
  if (!(await canUseGuide(supabaseAdmin, (prop as { id: string }).id, guest.slug))) return null;
  const { data: conv } = await supabaseAdmin
    .from("property_chat_conversations")
    .select("id")
    .eq("property_id", (prop as { id: string }).id)
    .eq("guest_session_id", guest.sessionId)
    .limit(1)
    .maybeSingle();
  return conv ? (prop as { id: string }).id : null;
}

/**
 * Tradução de mensagens do chat. Continua acessível ao hóspede anônimo, mas
 * só dentro de uma conversa existente do guia dele — antes qualquer pessoa na
 * internet usava a rota como tradutor de IA de graça (22/09/2026).
 */
export const translateMessage = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => InputSchema.parse(input))
  .handler(async ({ data }) => {
    // Endpoint público: sem freio por IP viraria proxy gratuito de LLM.
    const { getRequestIP } = await import("@tanstack/react-start/server");
    const { allowPublicRate, allowPaidGuestUse } = await import("@/lib/public-rate-limit.server");
    let ip = "anon";
    try {
      ip = getRequestIP({ xForwardedFor: true }) ?? "anon";
    } catch {
      ip = "anon";
    }
    if (!allowPublicRate(`translate:${ip}`, 40, 60_000)) {
      throw new Error("Muitas traduções em pouco tempo. Tente novamente em instantes.");
    }

    const staff = await staffSessionUserId();
    let guestPropertyId: string | null = null;
    if (!staff) {
      const guest = data.guest ?? null;
      guestPropertyId = guest ? await isKnownGuest(guest) : null;
      if (!guest || !guestPropertyId) {
        throw new Error("Tradução indisponível para esta sessão.");
      }
      // Teto do dia também por origem da chamada: sem isto, alguém que copie
      // uma sessão válida do guia usaria a tradução paga o dia inteiro.
      const { allowDailyBudget } = await import("@/lib/public-rate-limit.server");
      if (!allowDailyBudget(`translate:day:${ip}`, 150)) {
        throw new Error("Limite de traduções do dia atingido.");
      }
      if (!allowPublicRate(`translate:session:${guest.sessionId}`, 15, 60_000)) {
        throw new Error("Muitas traduções em pouco tempo. Tente novamente em instantes.");
      }
      // Fase 49 (lov_finding_47e5effa952fcd4e_38b700d6, pedido do titular): também no máximo 15 traduções por hora
      // por sessão do hóspede. A equipe logada não entra neste teto. O chat do guia guarda o que falhou e tenta de
      // novo sozinho mais tarde. Login NÃO é exigido do hóspede: o passe assinado do guia continua sendo a chave.
      if (!allowPublicRate(`translate:session:h:${guest.sessionId}`, 15, 60 * 60_000)) {
        throw new Error("Muitas traduções em pouco tempo. Tente novamente em instantes.");
      }
      if (
        !allowPaidGuestUse({
          scope: "translate",
          propertyId: guest.slug,
          sessionId: guest.sessionId,
          perSession: 60,
          perProperty: 600,
          global: 4000,
        })
      ) {
        throw new Error("Limite de traduções do dia atingido.");
      }
    }


    const apiKey = process.env.LOVABLE_API_KEY;
    if (!apiKey) throw new Error("Tradução indisponível no momento.");


    const target = data.targetLang;

    const { userCostContext } = await import("@/lib/ai-cost/tenant.server");
    const { AI_GATEWAY_BASE_URL, meteredFetch } = await import("@/lib/ai-cost/metered-fetch.server");
    const cost = staff
      ? await userCostContext("translation.message", staff)
      : ({ origin: "translation.message", propertyId: guestPropertyId } as const);
    const { res } = await meteredFetch(`${AI_GATEWAY_BASE_URL}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Lovable-API-Key": apiKey },
      body: JSON.stringify({
        model: AI_MODELS.translate,
        messages: [
          {
            role: "system",
            content:
              `Você é um tradutor. Traduza a mensagem do usuário para o idioma de código "${target}". ` +
              `Responda APENAS com a tradução, sem aspas, sem explicações, sem comentários. ` +
              `Preserve emojis, links, quebras de linha e formatação markdown. ` +
              `Se o texto já estiver nesse idioma, devolva-o inalterado.`,
          },
          { role: "user", content: data.text },
        ],
      }),
    }, { cost, model: AI_MODELS.translate, wire: "chat" });

    if (res.status === 429) throw new Error("Muitas traduções em pouco tempo. Tente novamente em instantes.");
    if (res.status === 402) throw new Error("Créditos de IA esgotados.");
    if (!res.ok) {
      console.error("translateMessage gateway error", res.status);
      throw new Error("Não consegui traduzir agora.");
    }

    const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const translated = json.choices?.[0]?.message?.content?.trim() ?? "";
    return { translated: translated || data.text, targetLang: target };
  });
