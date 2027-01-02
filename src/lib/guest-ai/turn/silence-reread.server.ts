/**
 * M7.5.29 · GUEST-SILENCE-JUDGMENT: o silêncio volta ao julgamento da IA.
 *
 * Limite documentado: a lista de frases (ack-silence.ts) ainda é a porta de ENTRADA da releitura (só dá o sinal); quem decide é a IA.
 * Antes, `shouldSilenceBareAck` (ack-silence.ts) lia listas de frases e DESCARTAVA a resposta que a IA já tinha escrito
 * (11 respostas descartadas contra 98 silêncios escolhidos pela própria IA em 14 dias). Agora a lista é só um SINAL
 * ("esta mensagem pode não pedir resposta"). Com o sinal e uma resposta pronta, a IA relê UMA vez a conversa e a
 * resposta que escreveu e decide enviar ou calar. Sem ciclos: erro, prazo, saída inválida ou orçamento ⇒ vale a
 * primeira resposta (sem tréplica indevida só quando a releitura realmente calou).
 *
 * Contexto da releitura: fatos (fase, reserva ou consulta, quem falou por último do nosso lado e há quanto tempo) e as
 * mensagens recentes, com o texto varrido pelo `SECRET_SCRUBBER`. Nenhum rótulo por palavra, nenhuma frase pronta.
 * Nunca lança.
 */
import type { HistoryEntry } from "@/lib/guest-ai/history";
import { GUEST_AI_RESERVE_MODEL } from "@/lib/guest-ai/orchestrator/contracts";
import { generateGuestLlm } from "@/lib/guest-ai/llm/gateway.server";
import { LIMITS } from "@/lib/guest-ai/llm/contracts";
import { estimateCostUsd, modelSpec } from "@/lib/guest-ai/llm/models";
import type { AiCostContext } from "@/lib/ai-cost/ledger";
import type { LlmProvider } from "@/lib/guest-ai/llm/providers/types";
import type { LlmLogger } from "@/lib/guest-ai/llm/telemetry";
import { SECRET_SCRUBBER } from "@/lib/guest-ai/secret-scrub";
import type { StayPhase } from "@/lib/guest-ai/types";
import type { BookingMoment } from "@/lib/guest-ai/validation/booking-note";

export const SILENCE_REREAD_MAX_MESSAGES = 10;
export const SILENCE_REREAD_MAX_CHARS = 500;
/** O raciocínio do modelo sai deste teto: com 200, duas de oito releituras vieram cortadas antes da decisão (28/12). */
export const SILENCE_REREAD_MAX_OUTPUT_TOKENS = 800;
export const SILENCE_REREAD_TIMEOUT_MS = 6_000;
/** Segunda e última tentativa, só no momento da reserva (M7.5.52): curta, para não atrasar a resposta. */
export const SILENCE_REREAD_RETRY_TIMEOUT_MS = 3_000;
/** Abaixo disto não há tempo para uma releitura segura: vale a primeira resposta. */
export const SILENCE_REREAD_MIN_MS = 2_000;
/** Tempo que a releitura NUNCA pode tomar: o turno ainda precisa gravar e enviar a primeira resposta. */
export const SILENCE_REREAD_RESERVE_MS = 8_000;
/** Contado em BYTES (limite folgado): cabem o roteiro e as 10 mensagens de até 500 caracteres. */
export const SILENCE_REREAD_MAX_INPUT_TOKENS = 18_000;

/** Resultado da releitura (vira telemetria: manteve, calou ou falhou). */
export type SilenceRereadVerdict = "keep" | "silence" | "failed";
export type SilenceRereadReason =
  | "reread_keep"
  | "reread_silence"
  | "reread_no_history"
  | "reread_budget"
  | "reread_deadline"
  | "reread_timeout"
  | "reread_invalid_output"
  | "reread_model_failed";
export interface SilenceRereading {
  verdict: SilenceRereadVerdict;
  reason: SilenceRereadReason;
  /** Motivo da primeira falha, quando houve segunda tentativa. */
  firstFailure?: SilenceRereadReason;
}

export interface SilenceRereadInput {
  entries: readonly HistoryEntry[];
  /** A resposta que a IA já escreveu para o turno atual. */
  draft: string;
  phase: StayPhase;
  /** Há reserva vinculada (hóspede) ou é uma consulta sem reserva? */
  reservationLinked: boolean;
  /** M7.5.52: mensagem escrita no ato da reserva; ausente = conversa comum. */
  bookingMoment?: BookingMoment | null;
  now: Date;
  traceId: string;
  cost: AiCostContext;
  remainingMs: () => number;
  signal: AbortSignal;
  /** Teto menor que o padrão (segunda tentativa). */
  maxTimeoutMs?: number;
}

export interface SilenceRereadDeps {
  provider?: LlmProvider;
  log?: LlmLogger;
  modelId?: string;
}

export const SILENCE_REREAD_SYSTEM = [
  "Você revisa UMA decisão de uma hospedagem: a IA de atendimento já escreveu uma resposta à última mensagem do hóspede. Diga se a resposta deve ser ENVIADA ou se é melhor CALAR.",
  "Leia a conversa inteira como uma pessoa atenta leria: quem falou por último do nosso lado (ia, equipe ou automatica), há quanto tempo, em que fase está a estadia e se é um hóspede com reserva ou alguém que ainda consulta. Nenhuma palavra decide sozinha: a mesma fala pode pedir resposta num momento e encerrar o assunto em outro.",
  "ENVIAR quando houver pergunta (inclusive uma que só cumprimenta mas espera retorno), pedido, problema, dúvida, ou algo útil e novo que a resposta acrescenta. Para quem ainda NÃO reservou (consulta), o silêncio pode custar uma reserva: se a pessoa disse que vai avaliar, decidir ou confirmar, uma resposta curta que mantém a porta aberta ajuda, a não ser que não haja nada a acrescentar.",
  "CALAR quando a resposta só alongaria uma despedida, um agradecimento, uma confirmação ou uma satisfação, ou quando a pessoa apenas informou algo que já respondemos ou pedimos, sem nada novo que peça retorno. Não é preciso responder para ser educado a cada mensagem.",
  "Mensagem que, lida no contexto inteiro, não pede nada, não revela necessidade e traz o que já está atendido não tem o que receber de volta: CALAR, ainda que venha com cumprimento. Aviso ou relato que esconde uma necessidade continua pedindo resposta.",
  "Regra do titular, sem exceção: nas situações em que ele definiu que não há tréplica (saída concluída, horário de saída informado dentro do limite, agradecimento ou confirmação depois de uma orientação já entregue), a consequência é CALAR. Se você reconhecer uma dessas situações, calar não é opcional.",
  "Elogio à estadia ainda sem resposta, quando a resposta agradece e convida a avaliar, é para ENVIAR.",
  "Na dúvida real, ENVIAR. Nunca invente fatos e não reescreva a resposta: você só escolhe entre enviar e calar.",
  "Devolva estritamente um objeto JSON: {\"decisao\": \"enviar\" | \"calar\", \"motivo\": \"uma frase curta\"}.",
].join("\n");

/** Só entra quando os fatos dizem que a mensagem foi escrita no ato da reserva (M7.5.52). */
export const BOOKING_MOMENT_RULE = [
  "MOMENTO DA RESERVA: esta mensagem foi escrita junto do pedido ou logo depois da reserva. A plataforma confirma a reserva e a conta recepciona o hóspede com mensagens automáticas próprias, que podem ainda não aparecer na conversa. Aqui a regra abaixo vale acima das anteriores.",
  "CALAR quando a pessoa só se apresenta, agradece, afirma, concorda, elogia ou conta da viagem (motivo, quem vem, quando chega). Dizer que procura ou precisa da hospedagem que acabou de pedir é contexto, não pedido. Repetir confirmação, datas ou boas-vindas, ou prometer instruções futuras, não acrescenta nada.",
  "ENVIAR quando a pessoa espera algo de nós: pergunta, com ou sem ponto de interrogação, pedido, dificuldade, dúvida, resposta a uma pergunta nossa que ainda depende de retorno, ou informação que muda as condições da reserva ou esbarra numa regra (mais gente do que o reservado, animal, evento, chegada fora do horário permitido).",
  "Quem só cumprimenta faz um chamado: ENVIAR a acolhida simpática; se já falamos com ela há pouco e o cumprimento só responde ao nosso, CALAR. Cumprimento que acompanha aceite, agradecimento ou relato sem pedido nem necessidade é cortesia, não chamado: a recepção automática já a recebe, CALAR.",
  "Contar quando vai chegar é contexto. Já estar no local, ou estar chegando agora para entrar, é diferente: essa pessoa espera acesso, orientação ou ajuda, mesmo sem perguntar. ENVIAR.",
  "Com situacao pedido_de_reserva, a pessoa já pediu a reserva e só falta o aceite: não é uma consulta e o silêncio não custa a reserva. Decida como se ela já estivesse aceita.",
].join("\n");

const SPEAKER_LABEL: Record<string, string> = { guest: "hospede", team: "equipe", legacy_ai: "ia", system: "automatica" };

const utf8Length = (s: string): number => new TextEncoder().encode(s).length;

/** Monta a entrada da releitura; `null` sem turno do hóspede para reler. Texto varrido pelo `SECRET_SCRUBBER`. */
export function buildSilenceRereadInput(input: SilenceRereadInput): string | null {
  const e = input.entries;
  if (e.length === 0 || e[e.length - 1]!.speaker !== "guest") return null;
  const scrub = (text: string, previous?: string): string => {
    const scan = SECRET_SCRUBBER.scan(text ?? "", previous === undefined ? {} : { previous });
    return scan.status === "blocked" ? "[mensagem omitida]" : scan.text.slice(0, SILENCE_REREAD_MAX_CHARS);
  };
  const start = Math.max(0, e.length - SILENCE_REREAD_MAX_MESSAGES);
  let currentFrom = e.length - 1;
  while (currentFrom > 0 && e[currentFrom - 1]!.speaker === "guest") currentFrom -= 1;
  const messages = e.slice(start).map((m, k) => {
    const idx = start + k;
    return {
      falante: SPEAKER_LABEL[m.speaker] ?? "desconhecido",
      quando: m.at,
      atual: idx >= currentFrom,
      midia: m.media != null,
      texto: scrub(m.text ?? "", idx > 0 ? (e[idx - 1]!.text ?? "") : undefined),
    };
  });
  // última mensagem NOSSA antes do turno atual do hóspede
  let ours: HistoryEntry | null = null;
  for (let i = currentFrom - 1; i >= 0; i -= 1) {
    if (e[i]!.speaker !== "guest") {
      ours = e[i]!;
      break;
    }
  }
  const oursAt = ours ? Date.parse(ours.at ?? "") : NaN;
  const firstCurrentAt = Date.parse(e[currentFrom]!.at ?? "");
  const minutes = Number.isFinite(oursAt) && Number.isFinite(firstCurrentAt) && firstCurrentAt >= oursAt ? Math.round((firstCurrentAt - oursAt) / 60_000) : null;
  const payload = {
    agora: input.now.toISOString(),
    fase_da_estadia: input.phase,
    situacao: input.reservationLinked ? "hospede_com_reserva" : input.bookingMoment === "pedido" ? "pedido_de_reserva" : "consulta_sem_reserva",
    ...(input.bookingMoment ? { momento_da_reserva: true } : {}),
    ultima_mensagem_nossa: ours ? { quem: SPEAKER_LABEL[ours.speaker] ?? "desconhecido", minutos_antes_da_mensagem_atual: minutes } : null,
    mensagens: messages,
    resposta_ja_escrita: scrub(input.draft),
  };
  return `Decida enviar ou calar. Responda em JSON.\n${JSON.stringify(payload)}`;
}

/** Lê a decisão do modelo; qualquer coisa fora do formato fechado é inválida (nunca presume). */
export function parseSilenceVerdict(json: unknown): "keep" | "silence" | null {
  if (!json || typeof json !== "object" || Array.isArray(json)) return null;
  const d = (json as Record<string, unknown>)["decisao"];
  if (d === "enviar") return "keep";
  if (d === "calar") return "silence";
  return null;
}

/**
 * Prazo da releitura: nunca acima do próprio teto nem do teto do Gateway, e sempre deixando a reserva para o
 * turno concluir (gravar e enviar a primeira resposta). Sem folga, não relê (o chamador usa o mínimo).
 */
export function silenceRereadTimeoutMs(remainingMs: number): number {
  return Math.min(SILENCE_REREAD_TIMEOUT_MS, Math.floor(remainingMs) - SILENCE_REREAD_RESERVE_MS, LIMITS.maxTimeoutMs);
}

const failed = (reason: SilenceRereadReason): SilenceRereading => ({ verdict: "failed", reason });

/** UMA releitura. Nunca lança; qualquer falha ⇒ `failed` (vale a primeira resposta). */
export async function rereadSilence(input: SilenceRereadInput, deps: SilenceRereadDeps = {}): Promise<SilenceRereading> {
  try {
    const user = buildSilenceRereadInput(input);
    if (!user || !input.draft.trim()) return failed("reread_no_history");
    const modelId = deps.modelId ?? GUEST_AI_RESERVE_MODEL;
    const spec = modelSpec(modelId);
    if (!spec) return failed("reread_budget");
    const system = input.bookingMoment ? `${SILENCE_REREAD_SYSTEM}\n${BOOKING_MOMENT_RULE}` : SILENCE_REREAD_SYSTEM;
    const inputTokens = utf8Length(system) + utf8Length(user) + 200;
    if (inputTokens > SILENCE_REREAD_MAX_INPUT_TOKENS) return failed("reread_budget");
    if (!Number.isFinite(estimateCostUsd(spec, inputTokens, SILENCE_REREAD_MAX_OUTPUT_TOKENS))) return failed("reread_budget");
    const timeoutMs = Math.min(silenceRereadTimeoutMs(input.remainingMs()), input.maxTimeoutMs ?? SILENCE_REREAD_TIMEOUT_MS);
    if (timeoutMs < SILENCE_REREAD_MIN_MS || input.signal.aborted) return failed("reread_deadline");
    const r = await generateGuestLlm(
      {
        purpose: "guest_classification",
        model: modelId,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        maxOutputTokens: SILENCE_REREAD_MAX_OUTPUT_TOKENS,
        reasoningEffort: "low",
        responseFormat: "json",
        timeoutMs,
        signal: input.signal,
        traceId: input.traceId,
        cost: input.cost,
      },
      { provider: deps.provider, log: deps.log },
    );
    if (!r.ok) return failed(r.error.code === "timeout" ? "reread_timeout" : r.error.code === "aborted" ? "reread_deadline" : r.error.code === "invalid_response" || r.error.code === "empty_response" || r.error.code === "truncated_response" ? "reread_invalid_output" : "reread_model_failed");
    if (r.finishReason !== "stop") return failed("reread_invalid_output");
    const v = parseSilenceVerdict(r.json);
    if (v === null) return failed("reread_invalid_output");
    return v === "silence" ? { verdict: "silence", reason: "reread_silence" } : { verdict: "keep", reason: "reread_keep" };
  } catch {
    return failed("reread_model_failed");
  }
}

/** Falhas passageiras: uma nova tentativa pode dar certo. Prazo, orçamento e falta de histórico não mudam. */
const RETRYABLE: ReadonlySet<SilenceRereadReason> = new Set(["reread_timeout", "reread_invalid_output", "reread_model_failed"]);

/**
 * Decisão final do silêncio do turno. Só há releitura com SINAL (a lista antiga) e resposta pronta que não leva
 * encaminhamento à equipe (encaminhamento nunca passa pela releitura e nunca é calado). Retorna se a resposta deve
 * ser calada e o que registrar na telemetria. Com `retry` (momento da reserva), uma falha passageira dá direito a uma
 * única segunda tentativa; falhou de novo, a resposta sai.
 */
export async function decideSilence(
  args: {
    signal: boolean;
    hasReply: boolean;
    handoffOrDecision: boolean;
    reread: () => Promise<SilenceRereading>;
    retry?: () => Promise<SilenceRereading>;
  },
): Promise<{ silence: boolean; telemetry: SilenceRereading | null }> {
  if (!args.signal || !args.hasReply || args.handoffOrDecision) return { silence: false, telemetry: null };
  let r = await args.reread().catch(() => failed("reread_model_failed"));
  if (args.retry && r.verdict === "failed" && RETRYABLE.has(r.reason)) {
    const firstFailure = r.reason;
    r = { ...(await args.retry().catch(() => failed("reread_model_failed"))), firstFailure };
  }
  return { silence: r.verdict === "silence", telemetry: r };
}
