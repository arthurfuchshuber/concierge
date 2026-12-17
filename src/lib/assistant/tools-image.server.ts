// GERAÇÃO DE IMAGEM DO COPILOTO (03/12/2026): `gerar_imagem` chama o gateway de IA pelo caminho medido (`meteredFetch`,
// origem `panel.assistant`, orçamento do Assistente), guarda a imagem na pasta da própria pessoa no bucket privado
// `assistant-exports` e devolve um link de 7 dias para o chat desenhar com visualizador e download.
// Modelo padrão: `openai/gpt-image-2.5-sunburst`, com preço no catálogo (tabela "Image tokens" da OpenAI); troca por
// `ASSISTANT_IMAGE_MODEL` (modelo fora do catálogo é registrado como "sem preço", nunca com valor presumido).
// Rota: `/images/generations` (formato OpenAI, resposta em base64); se o gateway disser que a rota não existe
// (404/405/501), tenta o chat com `modalities`. Uso limitado por contagem diária por pessoa.
// (Comentários de linha de propósito: bloco longo em `src/lib` entra na base do Assistente do Painel.)
import type { AgentTool } from "@/lib/llm/gateway.server";
import type { AssistantToolContext } from "./tools.server";

export const DEFAULT_IMAGE_MODEL = "openai/gpt-image-2.5-sunburst";
export const IMAGE_DAILY_LIMIT = 20;
export const IMAGE_AUDIT_ACTION = "assistant_image_generated";

// LIMITE DIÁRIO DE IMAGENS (M7.5.10, 17/12/2026): a contagem lê `audit_logs` pelo gravador central
// (`countOwnGeneratedImagesLast24h`, service role, identidade do contexto do servidor). Com a sessão da pessoa a contagem era sempre 0 (a
// política de leitura é só de admin) e a gravação era recusada (sem INSERT para a sessão): o limite nunca disparava.
// Contagem indisponível ⇒ a ferramenta recusa (fail-closed): o limite protege custo.
// LIMITAÇÃO CONHECIDA (documentada a pedido do revisor): a contagem e a gravação não são atômicas. Pedidos
// SIMULTÂNEOS da mesma pessoa, todos lidos antes de qualquer imagem terminar, podem passar juntos do limite (no máximo
// pelo número de pedidos em paralelo). Limite estrito sob concorrência exige reserva atômica no banco (função com trava
// por pessoa), que pede migration e fica para etapa própria. A gravação de `assistant_image_generated` só acontece
// depois que a imagem foi gerada e guardada.
// CONSUMO DA COTA DE IMAGENS (M7.5.10, parecer do revisor): o uso é registrado LOGO DEPOIS da geração, antes de
// guardar a imagem e criar o link, porque o custo já ocorreu e o contador do limite é a própria trilha. Se o registro
// falhar, a imagem não é entregue como se nada tivesse acontecido: volta um erro explícito (o gravador central já deixa
// o sinal técnico no log). Falha ao guardar ou ao criar o link não apaga o consumo já registrado.
type ImageStorage = {
  upload: (path: string, body: Uint8Array, opts: { contentType: string; upsert: boolean }) => PromiseLike<{ error: unknown }>;
  createSignedUrl: (path: string, expiresIn: number) => PromiseLike<{ data: { signedUrl?: string } | null }>;
};
/** Linha de uso de imagem SEM identidade: quem grava (`writeAssistantAudit`) tira o usuário do contexto do servidor. */
export type ImageUseRow = { action: typeof IMAGE_AUDIT_ACTION; table_name: string; record_id: string; metadata: Record<string, unknown> };
export const IMAGE_USE_NOT_RECORDED =
  "A imagem foi gerada, mas não consegui registrar o uso no limite diário, então ela não foi entregue. Tente de novo em instantes.";
export async function deliverGeneratedImage(
  input: { userId: string; image: Img; model: string; prompt: string; nowMs?: number },
  deps: { storage: ImageStorage; recordUse: (row: ImageUseRow) => Promise<boolean> },
): Promise<{ erro: string } | { link: string; validoPor: string; modelo: string }> {
  const now = input.nowMs ?? Date.now();
  const data = input.image;
  const ext = data.mime === "image/jpeg" ? "jpg" : data.mime === "image/webp" ? "webp" : "png";
  const path = `${input.userId}/imagens/${new Date(now).toISOString().slice(0, 10)}-${now.toString(36)}.${ext}`;
  const recorded = await deps
    .recordUse({
      action: IMAGE_AUDIT_ACTION,
      table_name: "assistant_image",
      record_id: path,
      metadata: { model: input.model, prompt: input.prompt.slice(0, 200) },
    })
    .catch(() => false);
  if (!recorded) return { erro: IMAGE_USE_NOT_RECORDED };
  const up = await deps.storage.upload(path, b64ToBytes(data.base64), { contentType: data.mime, upsert: false });
  if (up.error) return { erro: "A imagem foi gerada, mas não consegui guardá-la. Tente de novo." };
  const { data: signed } = await deps.storage.createSignedUrl(path, 7 * 24 * 3600);
  if (!signed?.signedUrl) return { erro: "A imagem foi gerada, mas não consegui criar o link." };
  return { link: signed.signedUrl, validoPor: "7 dias", modelo: input.model };
}

export const IMAGE_QUOTA_UNAVAILABLE = "Não consegui consultar o limite diário de imagens agora. Tente de novo em instantes.";
export function imageQuotaRefusal(used: number | null): string | null {
  if (used === null || !Number.isFinite(used)) return IMAGE_QUOTA_UNAVAILABLE;
  if (used >= IMAGE_DAILY_LIMIT)
    return `Limite de ${IMAGE_DAILY_LIMIT} imagens por dia atingido para este acesso. Tente de novo amanhã.`;
  return null;
}

const SIZES = { quadrada: "1024x1024", paisagem: "1536x1024", retrato: "1024x1536" } as const;

const b64ToBytes = (b64: string): Uint8Array => {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

type Img = { mime: string; base64: string };

// O tipo real vem dos primeiros caracteres do base64 (a resposta de imagens não informa o formato).
function sniffMime(b64: string): string {
  if (b64.startsWith("/9j/")) return "image/jpeg";
  if (b64.startsWith("UklGR")) return "image/webp";
  return "image/png";
}

// Resposta de `/images/generations`: `data[0].b64_json`.
export function extractGeneratedImage(body: unknown): Img | null {
  const first = (body as { data?: Array<{ b64_json?: unknown }> } | null)?.data?.[0]?.b64_json;
  if (typeof first !== "string" || first.length < 16 || !/^[A-Za-z0-9+/=]+$/.test(first))
    return null;
  return { mime: sniffMime(first), base64: first };
}

// Resposta do chat com imagem (plano B): data URL base64 em `images` ou nas partes do conteúdo.
export function extractImageDataUrl(body: unknown): Img | null {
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
            type: ["string", "null"],
            enum: ["quadrada", "paisagem", "retrato", null],
            description: "Enquadramento (null = quadrada).",
          },
        },
        required: ["prompt", "proporcao"],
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

        // limite diário por pessoa (a trilha de auditoria é a contagem, lida pelo service role)
        const { countOwnGeneratedImagesLast24h } = await import("@/lib/audit-log.server");
        const used = await countOwnGeneratedImagesLast24h(ctx);
        const refusal = imageQuotaRefusal(used);
        if (refusal) return { erro: refusal };

        const model = process.env.ASSISTANT_IMAGE_MODEL?.trim() || DEFAULT_IMAGE_MODEL;
        const shape =
          args.proporcao === "paisagem"
            ? "Formato paisagem (16:9)."
            : args.proporcao === "retrato"
              ? "Formato retrato (9:16)."
              : "Formato quadrado (1:1).";
        let data: Img | null = null;
        let failure: string | null = null;
        try {
          const { userCostContext } = await import("@/lib/ai-cost/tenant.server");
          const { AI_GATEWAY_BASE_URL, AiCostLedgerError, meteredFetch } =
            await import("@/lib/ai-cost/metered-fetch.server");
          const cost = await userCostContext("panel.assistant", ctx.userId);
          const call = async (route: string, body: unknown) =>
            (
              await meteredFetch(
                `${AI_GATEWAY_BASE_URL}${route}`,
                {
                  method: "POST",
                  headers: { "Content-Type": "application/json", "Lovable-API-Key": apiKey },
                  body: JSON.stringify(body),
                },
                { cost, model, wire: "chat" },
              )
            ).res;
          try {
            let res = await call("/images/generations", {
              model,
              prompt,
              n: 1,
              size: SIZES[(args.proporcao as keyof typeof SIZES) ?? "quadrada"] ?? SIZES.quadrada,
              quality: process.env.ASSISTANT_IMAGE_QUALITY?.trim() || "medium",
            });
            let viaChat = false;
            if ([404, 405, 501].includes(res.status)) {
              viaChat = true;
              res = await call("/chat/completions", {
                model,
                modalities: ["image", "text"],
                messages: [{ role: "user", content: `${prompt}\n${shape}` }],
              });
            }
            if (res.status === 429)
              failure = "Muitas gerações em pouco tempo. Tente de novo em instantes.";
            else if (res.status === 402) failure = "Créditos de IA esgotados.";
            else if (!res.ok) {
              const detail = (await res.text().catch(() => "")).slice(0, 300);
              console.warn("[gerar_imagem] gateway recusou", res.status, model, detail);
              failure = `O gerador de imagens recusou o pedido (HTTP ${res.status}).`;
            } else {
              const body = await res.json();
              data = viaChat ? extractImageDataUrl(body) : extractGeneratedImage(body);
            }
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
        if (failure) return { erro: failure };
        if (!data)
          return {
            erro: "O gerador não devolveu uma imagem para esse pedido (pode ter sido recusado). Reescreva a descrição.",
          };

        const { writeAssistantAudit } = await import("@/lib/audit-log.server");
        return deliverGeneratedImage(
          { userId: ctx.userId, image: data, model, prompt },
          {
            storage: sb.storage.from("assistant-exports"),
            // gravador central (service role): a sessão da pessoa não tem INSERT em `audit_logs` (M7.5.10)
            recordUse: (row) => writeAssistantAudit(ctx, "assistente-imagem", row),
          },
        );
      },
    },
  ];
}
