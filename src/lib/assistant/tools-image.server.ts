// GERAÇÃO DE IMAGEM DO COPILOTO (02/12/2026): `gerar_imagem` chama o gateway de IA pelo caminho medido (`meteredFetch`,
// origem `panel.assistant`, orçamento do Assistente), guarda o PNG na pasta da própria pessoa no bucket privado
// `assistant-exports` e devolve um link de 7 dias para o chat desenhar com visualizador e download.
// O modelo de imagem ainda não tem preço no catálogo: a chamada é registrada como "sem preço" (nunca presumido) e o
// uso é limitado por contagem diária por pessoa. Troca de modelo: variável `ASSISTANT_IMAGE_MODEL`.
// (Comentários de linha de propósito: bloco longo em `src/lib` entra na base do Assistente do Painel.)
import type { AgentTool } from "@/lib/llm/gateway.server";
import type { AssistantToolContext } from "./tools.server";

export const DEFAULT_IMAGE_MODEL = "google/gemini-3.1-flash-image";
export const IMAGE_DAILY_LIMIT = 20;

const b64ToBytes = (b64: string): Uint8Array => {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

// Extrai a imagem (data URL base64) da resposta do gateway, nos formatos que ele devolve.
export function extractImageDataUrl(body: unknown): { mime: string; base64: string } | null {
  const msg = (body as { choices?: Array<{ message?: Record<string, unknown> }> } | null)
    ?.choices?.[0]?.message;
  if (!msg) return null;
  const candidates: unknown[] = [];
  if (Array.isArray(msg.images)) candidates.push(...msg.images);
  if (Array.isArray(msg.content)) candidates.push(...msg.content);
  for (const c of candidates) {
    const url = (c as { image_url?: { url?: unknown } } | null)?.image_url?.url;
    if (typeof url !== "string") continue;
    const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(url);
    if (m) return { mime: m[1]!, base64: m[2]! };
  }
  return null;
}

export function buildImageAssistantTools(ctx: AssistantToolContext): AgentTool[] {
  return [
    {
      name: "gerar_imagem",
      description:
        "Gera UMA imagem a partir de uma descrição (ilustração, arte para divulgação, mockup visual simples, capa). Devolve `link`: mostre no chat com Markdown de imagem `![descrição curta](link)` — o chat abre preview e oferece download. NUNCA gere pessoas reais identificáveis, personagens ou marcas registradas, logotipos de terceiros, nem conteúdo sexual, violento ou enganoso (documento falso, comprovante, avaliação). Limite diário por pessoa; se o limite acabar, diga isso. Descreva a cena em detalhes (estilo, cores, enquadramento) no `prompt`.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          prompt: {
            type: "string",
            description: "Descrição detalhada da imagem (até 1500 caracteres).",
          },
          proporcao: {
            type: "string",
            enum: ["quadrada", "paisagem", "retrato"],
            description: "Enquadramento (padrão: quadrada).",
          },
        },
        required: ["prompt"],
      },
      execute: async (args) => {
        const prompt = String(args.prompt ?? "")
          .trim()
          .slice(0, 1500);
        if (prompt.length < 5) return { erro: "Descreva a imagem com um pouco mais de detalhe." };
        const apiKey = process.env.LOVABLE_API_KEY;
        if (!apiKey) return { erro: "A geração de imagem não está disponível agora." };
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const sb = ctx.supabase as any;

        // limite diário por pessoa (a trilha de auditoria é a contagem)
        const since = new Date(Date.now() - 24 * 3600_000).toISOString();
        const { count } = await sb
          .from("audit_logs")
          .select("id", { count: "exact", head: true })
          .eq("user_id", ctx.userId)
          .eq("action", "assistant_image_generated")
          .gte("created_at", since);
        if ((count ?? 0) >= IMAGE_DAILY_LIMIT)
          return {
            erro: `Limite de ${IMAGE_DAILY_LIMIT} imagens por dia atingido para este acesso. Tente de novo amanhã.`,
          };

        const model = process.env.ASSISTANT_IMAGE_MODEL?.trim() || DEFAULT_IMAGE_MODEL;
        const shape =
          args.proporcao === "paisagem"
            ? "Formato paisagem (16:9)."
            : args.proporcao === "retrato"
              ? "Formato retrato (9:16)."
              : "Formato quadrado (1:1).";
        let data: { mime: string; base64: string } | null = null;
        try {
          const { userCostContext } = await import("@/lib/ai-cost/tenant.server");
          const { AI_GATEWAY_BASE_URL, AiCostLedgerError, meteredFetch } =
            await import("@/lib/ai-cost/metered-fetch.server");
          const cost = await userCostContext("panel.assistant", ctx.userId);
          try {
            const { res } = await meteredFetch(
              `${AI_GATEWAY_BASE_URL}/chat/completions`,
              {
                method: "POST",
                headers: { "Content-Type": "application/json", "Lovable-API-Key": apiKey },
                body: JSON.stringify({
                  model,
                  modalities: ["image", "text"],
                  messages: [{ role: "user", content: `${prompt}\n${shape}` }],
                }),
              },
              { cost, model, wire: "chat" },
            );
            if (res.status === 429)
              return { erro: "Muitas gerações em pouco tempo. Tente de novo em instantes." };
            if (res.status === 402) return { erro: "Créditos de IA esgotados." };
            if (!res.ok)
              return { erro: "O gerador de imagens não respondeu. Tente de novo em instantes." };
            data = extractImageDataUrl(await res.json());
          } catch (e) {
            if (e instanceof AiCostLedgerError)
              return {
                erro:
                  e.code === "budget_daily_exceeded"
                    ? "O teto diário de IA do Assistente foi atingido."
                    : "Não consegui registrar o custo desta imagem; nada foi gerado.",
              };
            throw e;
          }
        } catch {
          return { erro: "Não consegui gerar a imagem agora." };
        }
        if (!data)
          return {
            erro: "O gerador não devolveu uma imagem para esse pedido (pode ter sido recusado). Reescreva a descrição.",
          };

        const ext =
          data.mime === "image/jpeg" ? "jpg" : data.mime === "image/webp" ? "webp" : "png";
        const path = `${ctx.userId}/imagens/${new Date().toISOString().slice(0, 10)}-${Date.now().toString(36)}.${ext}`;
        const st = sb.storage.from("assistant-exports");
        const up = await st.upload(path, b64ToBytes(data.base64), {
          contentType: data.mime,
          upsert: false,
        });
        if (up.error)
          return { erro: "A imagem foi gerada, mas não consegui guardá-la. Tente de novo." };
        const { data: signed } = await st.createSignedUrl(path, 7 * 24 * 3600);
        if (!signed?.signedUrl)
          return { erro: "A imagem foi gerada, mas não consegui criar o link." };
        try {
          await sb.from("audit_logs").insert({
            user_id: ctx.userId,
            action: "assistant_image_generated",
            entity_type: "assistant_image",
            entity_id: path,
            metadata: { model, prompt: prompt.slice(0, 200) },
          });
        } catch {
          /* auditoria nunca derruba a entrega */
        }
        return { link: signed.signedUrl, validoPor: "7 dias", modelo: model };
      },
    },
  ];
}
