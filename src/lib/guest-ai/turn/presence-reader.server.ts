/**
 * M7.5.13 · leitor de EVIDÊNCIA DE PRESENÇA (bastidores, modo sombra). Trabalho PRÓPRIO, separado do extrator dos
 * marcos literais (`ops-extractor.server.ts`, que NÃO muda) e da resposta ao hóspede (prompt do sistema NÃO muda).
 *
 * Quem interpreta se o hóspede já está dentro do imóvel é o modelo, lendo texto, foto (só o fato de existir uma foto
 * enviada pelo hóspede; o conteúdo da imagem não é lido aqui) e contexto. O código só valida o contrato
 * (`ops/presence-evidence.ts`). Contexto mínimo e varrido pelo `SECRET_SCRUBBER`; nunca lança: falha ⇒ `null`.
 */
import type { HistoryResult } from "@/lib/guest-ai/history";
import { GUEST_AI_RESERVE_MODEL } from "@/lib/guest-ai/orchestrator/contracts";
import { generateGuestLlm } from "@/lib/guest-ai/llm/gateway.server";
import { LIMITS } from "@/lib/guest-ai/llm/contracts";
import { estimateCostUsd, modelSpec } from "@/lib/guest-ai/llm/models";
import type { AiCostContext } from "@/lib/ai-cost/ledger";
import type { LlmProvider } from "@/lib/guest-ai/llm/providers/types";
import type { LlmLogger } from "@/lib/guest-ai/llm/telemetry";
import { SECRET_SCRUBBER } from "@/lib/guest-ai/secret-scrub";
import type { StayPhase } from "@/lib/guest-ai/types";
import { parsePresenceReading, type PresenceReading } from "@/lib/guest-ai/ops/presence-evidence";

export const PRESENCE_READER_MAX_MESSAGES = 14;
export const PRESENCE_READER_MAX_CHARS = 700;
export const PRESENCE_READER_MAX_OUTPUT_TOKENS = 600;
export const PRESENCE_READER_TIMEOUT_MS = 8_000;
/** Teto de TAMANHO (não de dólar), como o extrator: o custo acompanha o catálogo sozinho. */
export const PRESENCE_READER_MAX_INPUT_TOKENS = 9_833;

/** FNV-1a de 48 bits (duas passagens de 32 bits) em hexadecimal de 12 dígitos: identifica o texto, não protege nada. */
function shortHash(text: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ (c + i), 0x85ebca6b) >>> 0;
  }
  return (a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0")).slice(0, 12);
}

export const PRESENCE_READER_SYSTEM = [
  "Você lê a conversa entre o hóspede e a equipe de uma hospedagem e decide se o hóspede JÁ ESTÁ DENTRO do imóvel, a partir do que ele mesmo disse ou enviou. Não escreva resposta ao hóspede.",
  "Devolva estritamente um objeto JSON com as chaves presenceEvidence (lista) e contradiction (verdadeiro ou falso).",
  "Cada item de presenceEvidence: {\"kind\": \"use_report\"|\"interior_photo\"|\"in_property_problem\", \"messageIds\": [ids das mensagens do HÓSPEDE que sustentam o item], \"temporal\": \"past_or_present_fact\"|\"future_or_plan\"|\"question\"|\"hypothetical\", \"confidence\": \"high\"|\"medium\"|\"low\", \"provenance\": \"first_person_experience\"|\"direct_observation\"|\"reported_by_other\"|\"general_reference\"}.",
  "use_report: o hóspede relata que usou algo que só existe dentro do imóvel. interior_photo: o hóspede enviou uma foto (mensagem com mídia de imagem) que, pelo contexto da conversa, é de dentro do imóvel. in_property_problem: o hóspede relata um problema com algo que só se vê estando lá dentro.",
  "temporal: diga se o que o hóspede conta é um fato já ocorrido ou em curso (past_or_present_fact), um plano (future_or_plan), uma pergunta (question) ou uma hipótese (hypothetical). provenance: first_person_experience (o hóspede viveu), direct_observation (ele observou diretamente, como numa foto sua), reported_by_other (ele repete o que outra pessoa disse) ou general_reference (referência genérica a algo do imóvel, sem vivência).",
  "confidence: seu grau de certeza de que o item prova que o hóspede está dentro AGORA. Na dúvida, use low ou deixe o item de fora. Nunca invente ids; use somente ids de mensagens do hóspede que aparecem abaixo.",
  "contradiction: verdadeiro se, na conversa recente, o hóspede disse depois que NÃO está no imóvel, que falava de outro lugar, de uma hipótese ou de outra pessoa.",
  "Se nada indica que o hóspede está dentro do imóvel, devolva presenceEvidence vazia e contradiction false.",
].join("\n");

/** Hash curto do prompt (auditoria: qual texto produziu a decisão). */
export const PRESENCE_PROMPT_HASH = shortHash(PRESENCE_READER_SYSTEM);

const SPEAKER_LABEL: Record<string, string> = { guest: "hospede", team: "equipe", legacy_ai: "equipe", system: "sistema" };

function stamp(at: Date, timeZone: string): string | null {
  try {
    const f = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(at);
    const g = (t: string) => f.find((p) => p.type === t)?.value ?? "";
    return `${g("year")}-${g("month")}-${g("day")} ${g("hour")}:${g("minute")}`;
  } catch {
    return null;
  }
}

export interface PresenceReaderInput {
  history: HistoryResult | null;
  phase: StayPhase;
  timezone: string | null;
  checkInAt: string | null;
  now: Date;
  traceId: string;
  cost: AiCostContext;
  remainingMs: () => number;
  signal: AbortSignal;
}
export interface PresenceReaderDeps {
  provider?: LlmProvider;
  log?: LlmLogger;
  modelId?: string;
}

export function buildPresenceReaderInput(input: PresenceReaderInput): string | null {
  const h = input.history;
  if (!h || h.status !== "available" || h.entries.length === 0 || !input.timezone) return null;
  const tz = input.timezone;
  const recent = h.entries.slice(-PRESENCE_READER_MAX_MESSAGES);
  const messages = recent.map((e, i) => {
    const previous = i > 0 ? (recent[i - 1]!.text ?? "") : undefined;
    const scan = SECRET_SCRUBBER.scan(e.text ?? "", previous === undefined ? {} : { previous });
    const text = scan.status === "blocked" ? "[mensagem omitida]" : scan.text.slice(0, PRESENCE_READER_MAX_CHARS);
    const at = new Date(e.at);
    return {
      id: e.ref,
      falante: SPEAKER_LABEL[e.speaker] ?? "desconhecido",
      quando: Number.isNaN(at.getTime()) ? null : stamp(at, tz),
      midia: e.media?.kind ?? null,
      texto: text,
    };
  });
  const now = stamp(input.now, tz);
  return `Leia a conversa e devolva o JSON.\n${JSON.stringify({
    fuso_do_imovel: tz,
    agora_no_imovel: now,
    fase_da_estadia: input.phase,
    entrada_oficial: input.checkInAt ? stamp(new Date(input.checkInAt), tz) : null,
    mensagens: messages,
  })}`;
}

/** Lê a evidência de presença. Nunca lança; qualquer falha ou contrato inválido ⇒ `null`. */
export async function readPresenceEvidence(
  input: PresenceReaderInput,
  deps: PresenceReaderDeps = {},
): Promise<PresenceReading | null> {
  try {
    const user = buildPresenceReaderInput(input);
    if (!user) return null;
    const modelId = deps.modelId ?? GUEST_AI_RESERVE_MODEL;
    const spec = modelSpec(modelId);
    if (!spec) return null;
    const inputTokens = new TextEncoder().encode(PRESENCE_READER_SYSTEM + user).length + 200;
    if (inputTokens > PRESENCE_READER_MAX_INPUT_TOKENS) return null;
    if (!Number.isFinite(estimateCostUsd(spec, inputTokens, PRESENCE_READER_MAX_OUTPUT_TOKENS))) return null;
    const timeoutMs = Math.min(PRESENCE_READER_TIMEOUT_MS, Math.floor(input.remainingMs()), LIMITS.maxTimeoutMs);
    if (timeoutMs < 1_500 || input.signal.aborted) return null;
    const r = await generateGuestLlm(
      {
        purpose: "guest_classification",
        model: modelId,
        messages: [
          { role: "system", content: PRESENCE_READER_SYSTEM },
          { role: "user", content: user },
        ],
        maxOutputTokens: PRESENCE_READER_MAX_OUTPUT_TOKENS,
        reasoningEffort: "low",
        responseFormat: "json",
        timeoutMs,
        signal: input.signal,
        traceId: input.traceId,
        cost: input.cost,
      },
      { provider: deps.provider, log: deps.log },
    );
    if (!r.ok || r.finishReason !== "stop") return null;
    return parsePresenceReading(r.json);
  } catch {
    return null;
  }
}
