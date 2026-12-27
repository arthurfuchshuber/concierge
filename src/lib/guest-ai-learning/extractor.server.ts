/**
 * APRENDIZADO CONTÍNUO · execução do EXTRATOR (Etapa 3 da tranche final, 10/11/2026).
 *
 * UMA chamada ao Gemini Flash por situação encerrada → validação (`parseLearningOutput`) → cada candidato
 * passa por `proposeLearningCandidate` (travas puras + RPC `guest_ai_learning_propose`) e, desde 10/11/2026,
 * é APROVADO na hora em nome do dono do imóvel (governança por exceção: quem discorda clica em Desfazer).
 *
 * - FAIL-CLOSED: só roda com `GUEST_AI_LEARNING_EXTRACTOR=on` (exatamente). Desligado = nada é lido nem chamado.
 * - ISOLAMENTO: o imóvel vem de quem chama (derivado do banco); o modelo nunca escolhe imóvel.
 * - CUSTO: pior caso conferido ANTES da rede (≤ US$ 0,01 por tentativa; o Gateway faz no máximo 2).
 * - NUNCA LANÇA e nunca afeta quem chamou (memória do hóspede, encerramento da conversa).
 * - Logs só com códigos e contagens: nunca o texto da conversa nem do fato.
 */
import { generateGuestLlm } from "@/lib/guest-ai/llm/gateway.server";
import type { LlmProvider } from "@/lib/guest-ai/llm/providers/types";
import { estimateCostUsd, modelSpec } from "@/lib/guest-ai/llm/models";
import { GUEST_AI_RESERVE_MODEL } from "@/lib/guest-ai/orchestrator/contracts";
import { proposeLearningCandidate, type ProposeResult } from "@/lib/guest-ai-learning.server";
import { fetchStoredTextGuard, type StoredTextGuard } from "@/lib/guest-ai/data/credentials.server";
import type { LearningCandidateInput } from "@/lib/guest-ai/learning/learning";
import {
  buildLearningPrompt,
  parseLearningOutput,
  LEARNING_EXTRACT_MAX_MESSAGES,
  LEARNING_EXTRACT_MAX_OUTPUT_TOKENS,
  type LearningTrigger,
  type TranscriptMessage,
  type TranscriptSpeaker,
} from "./extractor";

/**
 * Teto POR TENTATIVA em tamanho (tokens de entrada estimados como bytes UTF-8 do prompt + 16), não em dólar.
 * M4.P4 (17/12/2026): o teto era US$ 0,01 fixo; com o Flash a preço dobrado (01/01/2027) a janela cairia de 8.213 para
 * 1.546, abaixo do menor prompt possível (1.580), e o aprendizado pararia. Diretriz do titular (17/12): mudança de
 * fornecedor tem de ser absorvida sozinha pelo código. O custo acompanha o catálogo e o gasto em dólar fica com o
 * orçamento diário do anúncio. 8.213 = a janela de hoje (US$ 0,01 ao preço de dezembro/2026). Modelo sem preço no
 * catálogo continua recusado antes da rede.
 */
export const LEARNING_EXTRACT_MAX_INPUT_TOKENS = 8_213;

export function learningExtractorEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env["GUEST_AI_LEARNING_EXTRACTOR"] === "on";
}

export interface ExtractInput {
  trigger: LearningTrigger;
  /** Imóvel da situação encerrada, lido do banco (nunca do modelo). */
  propertyId: string;
  messages: readonly TranscriptMessage[];
  /** Correlação opaca para logs (sem dado pessoal). */
  traceId: string;
  /** Conversa ou reserva que encerrou (origem do custo); o imóvel é sempre `propertyId`. */
  conversationId?: string | null;
  reservationId?: string | null;
  /** Nome do hóspede, lido do banco: não pode aparecer no aprendizado. Nunca vai ao modelo por aqui nem ao log. */
  guestNames?: readonly string[];
}

export interface ExtractDeps {
  env?: Record<string, string | undefined>;
  provider?: LlmProvider;
  propose?: (c: LearningCandidateInput) => Promise<ProposeResult>;
  /** Aprovação automática (governança por exceção). Padrão: em nome do dono do imóvel. */
  approve?: (entryId: string, propertyId: string) => Promise<boolean>;
  log?: (e: Record<string, unknown>) => void;
  /** Conferência com o cadastro do imóvel (M7.5.61). */
  storedText?: (propertyId: string) => Promise<StoredTextGuard | null>;
  /** Nome do hóspede da reserva (fim da estadia). Padrão: lido do banco. */
  reservationGuest?: (reservationId: string) => Promise<string[]>;
}

/** Só para conferir que o nome não entrou no aprendizado. Falha de leitura lança: sem o nome não há conferência. */
async function reservationGuest(reservationId: string): Promise<string[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.from("property_chat_conversations").select("guest_name").eq("reservation_id", reservationId).limit(10);
  if (error) throw new Error("guest_name_read_failed");
  return [...new Set((data ?? []).flatMap((c) => (c.guest_name ? [c.guest_name] : [])))];
}

export interface ExtractResult {
  status: "off" | "skipped" | "failed" | "done";
  reason: string | null;
  proposed: number;
  /** quantas das propostas já entraram aprovadas */
  approved: number;
  duplicates: number;
  refused: Record<string, number>;
  costUsd: number;
}

const bound = (msgs: readonly { content: unknown }[]) =>
  msgs.reduce((n, m) => n + new TextEncoder().encode(typeof m.content === "string" ? m.content : "").length, 0) + 16;

export async function extractAndProposeLearnings(input: ExtractInput, deps: ExtractDeps = {}): Promise<ExtractResult> {
  const res: ExtractResult = { status: "done", reason: null, proposed: 0, approved: 0, duplicates: 0, refused: {}, costUsd: 0 };
  const log = deps.log ?? ((e) => console.info("[guest-ai-learning]", JSON.stringify(e)));
  const end = (status: ExtractResult["status"], reason: string | null) => {
    res.status = status;
    res.reason = reason;
    log({ trace: input.traceId, trigger: input.trigger, status, reason, proposed: res.proposed, duplicates: res.duplicates, refused: res.refused, costUsd: res.costUsd });
    return res;
  };
  try {
    if (!learningExtractorEnabled(deps.env ?? process.env)) return { ...res, status: "off" };
    if (!input.propertyId) return end("skipped", "no_property");
    if (!buildLearningPrompt(input.trigger, input.messages)) return end("skipped", "no_conversation");
    // antes da chamada paga: sem a conferência nada poderia ser gravado
    const guard = await (deps.storedText ?? ((id: string) => fetchStoredTextGuard(id)))(input.propertyId);
    if (!guard) return end("failed", "secret_check_unavailable");
    const clean = guard.clean(input.messages);
    const prompt = buildLearningPrompt(input.trigger, input.messages.map((m, i) => ({ ...m, text: clean[i]! })));
    if (!prompt) return end("skipped", "no_conversation");

    const spec = modelSpec(GUEST_AI_RESERVE_MODEL);
    if (!spec) return end("failed", "model_missing");
    const inputBound = bound(prompt.messages);
    if (inputBound > LEARNING_EXTRACT_MAX_INPUT_TOKENS) return end("skipped", "budget_call_exceeded");
    if (!Number.isFinite(estimateCostUsd(spec, inputBound, LEARNING_EXTRACT_MAX_OUTPUT_TOKENS))) return end("skipped", "budget_call_exceeded");

    // Lido antes da chamada paga. Falhou duas vezes ⇒ nada é proposto (e fica no log do extrator).
    let guestNames = input.guestNames ?? [];
    if (!input.guestNames && input.reservationId) {
      const read = deps.reservationGuest ?? reservationGuest;
      const id = input.reservationId;
      const names = await read(id).catch(() => read(id)).catch(() => null);
      if (names === null) return end("failed", "guest_name_unavailable");
      guestNames = names;
    }

    const llm = await generateGuestLlm(
      {
        purpose: "evaluation",
        model: GUEST_AI_RESERVE_MODEL,
        messages: prompt.messages,
        maxOutputTokens: LEARNING_EXTRACT_MAX_OUTPUT_TOKENS,
        reasoningEffort: "low",
        responseFormat: "json",
        traceId: `gl-${input.traceId}`.slice(0, 80),
        cost: {
          origin: "learning.resolved_conversation",
          propertyId: input.propertyId,
          ...(input.conversationId ? { conversationId: input.conversationId } : {}),
          ...(input.reservationId && !input.conversationId ? { reservationId: input.reservationId } : {}),
        },
      },
      { provider: deps.provider },
    );
    res.costUsd = llm.telemetry.costUsd;
    if (!llm.ok) return end("failed", `llm_${llm.error.code}`);

    const { candidates, dropped } = parseLearningOutput(llm.json, prompt, input.trigger);
    for (const d of dropped) res.refused[d] = (res.refused[d] ?? 0) + 1;
    const propose = deps.propose ?? ((c: LearningCandidateInput) => proposeLearningCandidate(c, { guard }));
    for (const c of candidates) {
      const r = await propose({
        propertyId: input.propertyId,
        category: c.category,
        statement: c.statement,
        evidence: { source: c.source, propertyId: input.propertyId, refs: c.refs, closed: true, ...(guestNames.length ? { guestNames } : {}) },
      });
      if (r.ok) {
        if (r.duplicate || !r.id) res.duplicates += 1;
        else {
          res.proposed += 1;
          // 100% automático (10/11/2026): entra aprovado; quem discorda clica em Desfazer
          const approve =
            deps.approve ??
            (async (id: string, pid: string) => (await import("./silent.server")).autoApproveForOwner(id, pid));
          if (await approve(r.id, input.propertyId)) res.approved += 1;
        }
      } else res.refused[r.code] = (res.refused[r.code] ?? 0) + 1;
    }
    return end("done", null);
  } catch {
    return end("failed", "internal_error");
  }
}

// ─────────────── gatilho: atendimento encerrado pela equipe ───────────────

/** Mapeia a linha de `property_chat_messages` para o falante do transcrito. */
export function speakerFromRow(row: { role?: unknown; sender_type?: unknown; is_internal_note?: unknown }): TranscriptSpeaker {
  if (row.is_internal_note === true) return "internal_note";
  if (row.role === "user" && row.sender_type === "guest") return "guest";
  if (row.role === "assistant" && row.sender_type === "human") return "team";
  if (row.role === "assistant") return "ai";
  if (row.sender_type === "system") return "system";
  return "other";
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = { from(table: string): any };

/**
 * Chamado DEPOIS que a equipe marca a conversa como resolvida. Só considera "incidente resolvido pela
 * equipe" quando a equipe de fato atuou (houve encaminhamento ou alguém assumiu). Imóvel lido da própria
 * conversa no banco. Nunca lança.
 */
export async function learnFromResolvedConversation(
  conversationId: string,
  deps: ExtractDeps & { admin?: Admin } = {},
): Promise<ExtractResult | null> {
  try {
    if (!learningExtractorEnabled(deps.env ?? process.env)) return null;
    const admin: Admin =
      deps.admin ?? ((await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as Admin);
    const { data: conv } = await admin
      .from("property_chat_conversations")
      .select("id, property_id, status, handoff_at, assigned_to, guest_name")
      .eq("id", conversationId)
      .maybeSingle();
    if (!conv || conv.status !== "resolved" || !conv.property_id) return null;
    if (!conv.handoff_at && !conv.assigned_to) return null; // sem atuação da equipe não é incidente resolvido
    const { data: rows } = await admin
      .from("property_chat_messages")
      .select("id, role, sender_type, content, is_internal_note, created_at")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: false })
      .limit(LEARNING_EXTRACT_MAX_MESSAGES);
    const messages: TranscriptMessage[] = ((rows ?? []) as Array<Record<string, unknown>>)
      .reverse()
      .filter((r) => typeof r["content"] === "string")
      .map((r) => ({ id: String(r["id"]), speaker: speakerFromRow(r), text: String(r["content"]) }));
    return await extractAndProposeLearnings(
      { trigger: "incident_resolved", propertyId: String(conv.property_id), messages, traceId: conversationId, conversationId, guestNames: conv.guest_name ? [String(conv.guest_name)] : [] },
      deps,
    );
  } catch {
    return null;
  }
}
