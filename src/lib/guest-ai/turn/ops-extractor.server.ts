/**
 * BASTIDORES · extrator dos sinais operacionais (08/11/2026).
 *
 * Por que existe: até aqui os sinais das ações nos cards (marco de entrada/saída e previsão de horário) só
 * nasciam da MESMA chamada que escreve a resposta ao hóspede. Quando essa chamada estourava o prazo (Titular
 * lento com o contexto inteiro da estadia), a leitura de "vamos sair por volta das 9:00" se perdia junto e nada
 * acontecia no card. Em produção: zero ações desde a criação da tabela de auditoria.
 *
 * Desde 11/11/2026 ("uma cabeça só") a fonte é a decisão validada da resposta; este leitor é a RESERVA, chamada quando
 * a resposta não produziu decisão. É um trabalho PRÓPRIO, ligado à mesma geração mas independente dela:
 *  - modelo Reserva (`google/gemini-3.8-flash`), rápido e barato, com raciocínio `low`;
 *  - contexto mínimo: só as últimas mensagens da conversa (texto varrido pelo `SECRET_SCRUBBER`), datas da
 *    reserva, fase, "agora" no fuso do imóvel e, do dossiê, SÓ o procedimento de chegada cadastrado pela equipe
 *    (sem senha nem código, M7.5.25) — nada de anúncio, reviews ou credenciais;
 *  - roda depois da resposta falhar, com prazo e cancelamento próprios (M7.1-OPS-01, 2a): o tempo que a geração gastou
 *    não é descontado dele, só o que resta da requisição;
 *  - devolve só o formato que a política determinística já conhece (`hospitalityMilestone`, `milestoneQuote`,
 *    `guestEtas`). Quem decide se algo acontece continua sendo `ops/policy.ts` (evidência do hóspede no turno
 *    corrente, trecho literal, datas e limites oficiais) — na dúvida, recusa. Se houve ENTRADA, quem julga é a IA.
 *
 * Nunca lança: qualquer falha (prazo, rede, JSON inválido, orçamento) vira `null` (sem sinal).
 */
import { ARRIVAL_PROCEDURE_ROW, arrivalProcedurePairProblem } from "@/lib/arrival-procedure";
import type { HistoryResult } from "@/lib/guest-ai/history";
import type { GuestEta, HospitalityMilestoneKind, ModelDecision } from "@/lib/guest-ai/orchestrator/contracts";
import {
  OPS_READER_ABSTAIN_CODES,
  type OpsReaderAbstain,
  type OpsRefusalCode,
} from "@/lib/guest-ai/ops/contracts";
import { currentGuestBatch } from "@/lib/guest-ai/ops/policy";
import { GUEST_AI_RESERVE_MODEL } from "@/lib/guest-ai/orchestrator/contracts";
import { generateGuestLlm } from "@/lib/guest-ai/llm/gateway.server";
import { LIMITS } from "@/lib/guest-ai/llm/contracts";
import { estimateCostUsd, modelSpec } from "@/lib/guest-ai/llm/models";
import type { AiCostContext } from "@/lib/ai-cost/ledger";
import type { LlmProvider } from "@/lib/guest-ai/llm/providers/types";
import type { LlmLogger } from "@/lib/guest-ai/llm/telemetry";
import { SECRET_SCRUBBER } from "@/lib/guest-ai/secret-scrub";
import type { StayPhase } from "@/lib/guest-ai/types";

/**
 * Mensagens recentes que SEMPRE vão ao extrator. As anteriores entram também, enquanto couberem no teto de tamanho
 * (M7.5.25): quem julga a entrada precisa das etapas de acesso ditas antes, que podem estar fora das últimas 14.
 */
export const OPS_EXTRACTOR_MAX_MESSAGES = 14;
/** Teto de caracteres por mensagem no extrator (mensagens operacionais são curtas). */
export const OPS_EXTRACTOR_MAX_CHARS = 700;
export const OPS_EXTRACTOR_MAX_OUTPUT_TOKENS = 700;
/** Prazo próprio do extrator (quem chama só o reduz pelo que resta da requisição, nunca pelo da geração). */
export const OPS_EXTRACTOR_TIMEOUT_MS = 8_000;
/** Piso: com menos que isto a leitura nem começa (`reader_deadline`). */
export const OPS_EXTRACTOR_MIN_MS = 1_500;
/**
 * Teto POR LEITURA em tamanho (tokens de entrada estimados como bytes UTF-8 do prompt + 200), não em dólar.
 * M4.P4 (17/12/2026): o teto era US$ 0,01 fixo; quando o Flash dobrou de preço no catálogo (01/01/2027) a janela
 * cairia de 9.833 para 3.166 (só o prompt fixo ocupa 2.907) e o leitor pararia. Diretriz do titular (17/12): mudança
 * de fornecedor (preço, modelo) tem de ser absorvida sozinha pelo código, sem pessoa da equipe ajustando constante.
 * Por isso o limite é de TAMANHO: o custo acompanha o catálogo automaticamente e o gasto em dólar fica com o
 * orçamento diário do anúncio. 9.833 = a janela que valia com US$ 0,01 ao preço de dezembro/2026 (comportamento de
 * hoje preservado). Modelo sem preço no catálogo continua recusado antes da rede (`reader_budget`).
 */
export const OPS_EXTRACTOR_MAX_INPUT_TOKENS = 9_833;

export type OpsSignals = Pick<ModelDecision, "hospitalityMilestone" | "milestoneQuote" | "guestEtas"> & {
  /** Motivo fechado dado pelo próprio leitor quando não declarou marco (só auditoria). */
  milestoneAbstain?: OpsReaderAbstain | null;
};

/** Por que o leitor não entregou sinal (ou entregou vazio): vira o código da linha de auditoria. */
export type OpsReaderReason = Extract<OpsRefusalCode, `reader_${string}`>;
export interface OpsReading {
  signals: OpsSignals | null;
  /** Preenchido sempre que NÃO há sinal utilizável (falha, orçamento, prazo ou leitura sem marco). */
  reason: OpsReaderReason | null;
}

export interface OpsExtractorInput {
  history: HistoryResult | null;
  /** Releitura do conjunto: o turno corrente vai desta mensagem até o fim do histórico. */
  sinceMessageId?: string | null;
  phase: StayPhase;
  timezone: string | null;
  checkInAt: string | null;
  checkOutAt: string | null;
  now: Date;
  /** Etapas de chegada cadastradas pela equipe no imóvel da reserva (`arrivalStepsFrom`); `null` = não se sabe. */
  arrivalSteps?: string | null;
  traceId: string;
  /** Origem do custo da leitura (o turno em curso; sem turno reivindicado, a conversa e a mensagem). */
  cost: AiCostContext;
  remainingMs: () => number;
  signal: AbortSignal;
}

export interface OpsExtractorDeps {
  provider?: LlmProvider;
  log?: LlmLogger;
  modelId?: string;
}

export const OPS_EXTRACTOR_SYSTEM = [
  "Você lê a conversa entre o hóspede e a equipe de uma hospedagem e extrai SOMENTE fatos operacionais ditos pelo HÓSPEDE nas mensagens marcadas como atuais (atual=true).",
  "Não escreva resposta ao hóspede. Devolva estritamente um objeto JSON com as chaves hospitalityMilestone, milestoneQuote, milestoneAbstain e guestEtas.",
  "Trechos '[segredo removido]' são códigos ocultados por segurança: leia o diálogo normalmente (quem digitou, quem explicou, se funcionou).",
  "ENTRADA é o hóspede já estar dentro da acomodação. Julgue pela conversa inteira, em qualquer idioma, e pelo caminho daquele imóvel que as mensagens mostram, que pode ter várias etapas até a acomodação. Nenhuma frase vale sozinha: a mesma fala confirma a entrada quando era a última etapa ou quando mostra o hóspede já usando a acomodação, e não confirma quando ele está a caminho, chegou ao local ou ainda tem etapa pela frente. Uma pergunta ou reclamação de quem já está dentro também mostra a entrada.",
  "hospitalityMilestone: checkin_confirmed quando você concluir que ele ENTROU; checkout_confirmed quando ele disser, como fato já consumado, que SAIU de vez, o que você julga pela conversa inteira como na entrada: sair por um tempo e voltar não é saída, e uma palavra solta não confirma nem nega. Pergunta, plano, previsão ou intenção de entrar ou sair NÃO é marco. Formato: {\"kind\": \"checkin_confirmed\"|\"checkout_confirmed\", \"evidence\": [ids das mensagens atuais do hóspede]} ou null.",
  "milestoneQuote: com marco, copie o trecho LITERAL (exatamente como escrito) da mensagem atual do hóspede em que você se apoiou; sem marco, null.",
  "guestEtas: previsões de horário que o próprio hóspede informou nas mensagens atuais — chegada ao imóvel (card checkin) ou saída do imóvel (card checkout), no máximo uma por card. Cada item: {\"card\": \"checkin\"|\"checkout\", \"date\": \"AAAA-MM-DD\" (data no fuso do imóvel a que o horário se refere; normalmente a data de entrada ou de saída da reserva), \"time\": \"HH:MM\" (24 h), \"evidence\": [ids], \"quote\": \"trecho literal com o horário\"}.",
  "Use o horário de chegada/saída do imóvel, nunca o do voo. Horário aproximado deve ser interpretado como o horário citado, sem inventar precisão adicional. Chegada entre 00:00 e 04:59 pertence à noite da data de entrada. Tempo contado a partir de agora também é previsão: some à hora em que a mensagem foi enviada (campo quando). Sem horário nem duração definidos, só um período ou uma ideia vaga de quando, não declare previsão.",
  "milestoneAbstain: quando hospitalityMilestone for null, diga por quê com UM código: 'not_entry' (o hóspede falou de outra coisa que não entrada/saída), 'question_or_plan' (pergunta, plano ou intenção), 'access_unresolved' (acesso com problema ou com etapa pela frente), 'context_unclear' (não dá para ter certeza do que a frase significa) ou 'no_fact' (nada operacional). Com marco, null.",
  "mensagens_anteriores_omitidas maior que zero: a conversa começou antes do que você vê. Se a conclusão depender do que falta, use 'context_unclear'.",
  "Na dúvida, não declare nada: hospitalityMilestone null, milestoneQuote null, guestEtas [] e milestoneAbstain com o motivo. Nunca invente ids, datas ou trechos.",
].join("\n");

/** Só acompanha a leitura que TEM o caminho cadastrado: sem ele, o pedido ao modelo é idêntico ao de antes do campo. */
export const OPS_EXTRACTOR_STEPS_NOTE =
  "etapas_de_chegada: o caminho até a porta que a equipe cadastrou para aquele imóvel. Serve para você entender em que etapa o hóspede está e o que ainda falta; não prova entrada, e o que a conversa mostrar de diferente vale mais.";
const systemFor = (steps: string | null): string => (steps === null ? OPS_EXTRACTOR_SYSTEM : `${OPS_EXTRACTOR_SYSTEM}\n${OPS_EXTRACTOR_STEPS_NOTE}`);

const utf8Length = (s: string): number => new TextEncoder().encode(s).length;
/** Tamanho da leitura na mesma conta do teto: bytes UTF-8 do prompt + 200. */
const opsExtractorInputSize = (system: string, user: string): number => utf8Length(system) + utf8Length(user) + 200;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function localParts(at: Date, timeZone: string): { date: string; time: string } | null {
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
    return { date: `${g("year")}-${g("month")}-${g("day")}`, time: `${g("hour")}:${g("minute")}` };
  } catch {
    return null;
  }
}

function localDateOf(iso: string | null, timeZone: string | null): string | null {
  if (!iso || !timeZone) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return localParts(d, timeZone)?.date ?? null;
}

const SPEAKER_LABEL: Record<string, string> = { guest: "hospede", team: "equipe", legacy_ai: "equipe", system: "sistema" };

/**
 * Procedimento de chegada do imóvel da reserva, para o leitor. Mesma retenção do composer: se o par valor + nota parece
 * conter senha ou código, nada dele sai daqui.
 */
export function arrivalStepsFrom(entries: readonly { id: string; value: string | null; note: string | null }[]): string | null {
  const e = entries.find((x) => ARRIVAL_PROCEDURE_ROW.test(x.id));
  if (!e || arrivalProcedurePairProblem(e.value, e.note) !== null) return null;
  return [e.value, e.note].map((t) => (t ?? "").trim()).filter(Boolean).join("\n") || null;
}

/** Monta a entrada mínima do extrator; `null` quando não há turno do hóspede para ler. */
export function buildOpsExtractorInput(input: OpsExtractorInput): { system: string; user: string; currentRefs: string[] } | null {
  const h = input.history;
  if (!h || h.status !== "available" || h.entries.length === 0) return null;
  const tz = input.timezone;
  if (!tz) return null;
  // turno corrente do hóspede = mensagens do hóspede no fim do histórico (mesma regra de `ops/policy.ts`)
  const currentRefs = currentGuestBatch(h.entries, input.sinceMessageId).map((e) => e.ref);
  if (currentRefs.length === 0) return null;
  const current = new Set(currentRefs);
  const currentSpan = h.entries.length - h.entries.findIndex((e) => current.has(e.ref));
  const render = (i: number) => {
    const e = h.entries[i]!;
    // O leitor NUNCA perde uma mensagem inteira por causa de um número ou código: o varredor já devolve o texto
    // com só o segredo trocado por "[segredo removido]" (também no `ambiguous`, removido por precaução), e o
    // diálogo ao redor ("digitei … no cadeado", "agora consegui") fica intacto. Só `blocked` (chave privada ou
    // excesso de segredos) retém a mensagem inteira. A mensagem anterior entra como dica para o valor dividido.
    const previous = i > 0 ? (h.entries[i - 1]!.text ?? "") : undefined;
    const scan = SECRET_SCRUBBER.scan(e.text ?? "", previous === undefined ? {} : { previous });
    const text =
      scan.status === "blocked" ? "[mensagem omitida]" : scan.text.slice(0, OPS_EXTRACTOR_MAX_CHARS);
    const at = new Date(e.at);
    return {
      id: e.ref,
      falante: SPEAKER_LABEL[e.speaker] ?? "desconhecido",
      quando: Number.isNaN(at.getTime()) ? null : (() => {
        const p = localParts(at, tz);
        return p ? `${p.date} ${p.time}` : null;
      })(),
      atual: current.has(e.ref),
      texto: text,
    };
  };
  const now = localParts(input.now, tz);
  const build = (messages: ReturnType<typeof render>[], omitted: number, steps: string | null) => {
    const payload = {
      fuso_do_imovel: tz,
      agora_no_imovel: now ? `${now.date} ${now.time}` : null,
      fase_da_estadia: input.phase,
      data_de_entrada: localDateOf(input.checkInAt, tz),
      data_de_saida: localDateOf(input.checkOutAt, tz),
      ...(steps === null ? {} : { etapas_de_chegada: steps }),
      mensagens_anteriores_omitidas: omitted,
      mensagens: messages,
    };
    return `Extraia os fatos operacionais em JSON.\n${JSON.stringify(payload)}`;
  };
  // As recentes entram sempre. Das anteriores, primeiro as da equipe (é nelas que estão as etapas de acesso) e depois
  // as do hóspede, da mais nova para a mais antiga, enquanto couberem no teto. O que ficar de fora é DITO ao leitor.
  const firstRecent = Math.max(0, h.entries.length - Math.max(OPS_EXTRACTOR_MAX_MESSAGES, currentSpan));
  const picked = new Map<number, ReturnType<typeof render>>();
  for (let i = firstRecent; i < h.entries.length; i += 1) picked.set(i, render(i));
  const roomWith = (s: string | null) =>
    OPS_EXTRACTOR_MAX_INPUT_TOKENS - opsExtractorInputSize(systemFor(s), build([...picked.values()], h.entries.length, s));
  // O caminho cadastrado entra INTEIRO, antes das mensagens antigas, ou não entra: pela metade, esconderia uma etapa.
  let steps = input.arrivalSteps ?? null;
  if (steps !== null && roomWith(steps) < 0) steps = null;
  let room = roomWith(steps);
  const older = Array.from({ length: firstRecent }, (_, i) => firstRecent - 1 - i);
  const isGuest = (i: number) => h.entries[i]!.speaker === "guest";
  for (const i of [...older.filter((i) => !isGuest(i)), ...older.filter(isGuest)]) {
    if (room < 130) break; // nem uma mensagem de uma palavra cabe mais
    const m = render(i);
    const size = utf8Length(JSON.stringify(m)) + 1;
    if (size > room) continue;
    room -= size;
    picked.set(i, m);
  }
  const messages = [...picked.entries()].sort(([a], [b]) => a - b).map(([, m]) => m);
  return { system: systemFor(steps), user: build(messages, h.entries.length - messages.length, steps), currentRefs };
}

/** Valida a saída do modelo e devolve só sinais bem formados que citam mensagens atuais do hóspede. */
export function parseOpsSignals(value: unknown, currentRefs: readonly string[]): OpsSignals {
  const empty: OpsSignals = { hospitalityMilestone: null, milestoneQuote: null, guestEtas: [], milestoneAbstain: null };
  if (!value || typeof value !== "object" || Array.isArray(value)) return empty;
  const v = value as Record<string, unknown>;
  const cur = new Set(currentRefs);
  const refs = (x: unknown): string[] | null => {
    if (!Array.isArray(x) || x.length === 0) return null;
    const out = x.filter((r): r is string => typeof r === "string" && cur.has(r));
    return out.length === x.length ? [...new Set(out)] : null;
  };
  let hospitalityMilestone: OpsSignals["hospitalityMilestone"] = null;
  let milestoneQuote: string | null = null;
  const m = v.hospitalityMilestone as Record<string, unknown> | null | undefined;
  const q = typeof v.milestoneQuote === "string" ? v.milestoneQuote.trim() : "";
  if (m && typeof m === "object" && (m.kind === "checkin_confirmed" || m.kind === "checkout_confirmed")) {
    const ev = refs(m.evidence);
    if (ev && q) {
      hospitalityMilestone = { kind: m.kind as HospitalityMilestoneKind, evidence: ev };
      milestoneQuote = q.slice(0, 300);
    }
  }
  const etas: GuestEta[] = [];
  const seen = new Set<string>();
  if (Array.isArray(v.guestEtas)) {
    for (const raw of v.guestEtas) {
      if (!raw || typeof raw !== "object") continue;
      const e = raw as Record<string, unknown>;
      const card = e.card === "checkin" || e.card === "checkout" ? e.card : null;
      const ev = refs(e.evidence);
      const quote = typeof e.quote === "string" ? e.quote.trim() : "";
      if (!card || seen.has(card) || !ev || !quote) continue;
      if (typeof e.date !== "string" || !DATE.test(e.date)) continue;
      if (typeof e.time !== "string" || !TIME.test(e.time)) continue;
      seen.add(card);
      etas.push({ card, date: e.date, time: e.time, evidence: ev, quote: quote.slice(0, 300) });
    }
  }
  const ab = (OPS_READER_ABSTAIN_CODES as readonly unknown[]).includes(v.milestoneAbstain)
    ? (v.milestoneAbstain as OpsReaderAbstain)
    : null;
  return { hospitalityMilestone, milestoneQuote, guestEtas: etas, milestoneAbstain: hospitalityMilestone ? null : ab };
}

/** Código de auditoria da leitura sem sinal: o motivo do próprio leitor, ou o genérico. */
export function readerReasonFor(s: OpsSignals): OpsReaderReason {
  return s.milestoneAbstain ? (`reader_abstain_${s.milestoneAbstain}` as OpsReaderReason) : "reader_no_signal";
}

export const hasOpsSignal = (s: OpsSignals | null): boolean =>
  !!s && (!!s.hospitalityMilestone || (s.guestEtas ?? []).length > 0);

/**
 * Extrai os sinais operacionais do turno corrente e diz POR QUE não houve sinal (auditoria). Nunca lança.
 * O prazo da chamada é o menor entre o do extrator (8 s), o que resta do prazo do leitor e o teto do Gateway.
 */
export async function readOpsSignals(
  input: OpsExtractorInput,
  deps: OpsExtractorDeps = {},
): Promise<OpsReading> {
  const none = (reason: OpsReaderReason): OpsReading => ({ signals: null, reason });
  try {
    if (!input.history || input.history.status !== "available" || input.history.entries.length === 0)
      return none("reader_no_history");
    if (!input.timezone) return none("reader_no_timezone");
    const built = buildOpsExtractorInput(input);
    if (!built) return none("reader_no_history");
    const modelId = deps.modelId ?? GUEST_AI_RESERVE_MODEL;
    const spec = modelSpec(modelId);
    if (!spec) return none("reader_budget");
    const inputTokens = opsExtractorInputSize(built.system, built.user);
    if (inputTokens > OPS_EXTRACTOR_MAX_INPUT_TOKENS) return none("reader_budget");
    if (!Number.isFinite(estimateCostUsd(spec, inputTokens, OPS_EXTRACTOR_MAX_OUTPUT_TOKENS))) return none("reader_budget");
    const timeoutMs = opsExtractorTimeoutMs(input.remainingMs());
    if (timeoutMs < OPS_EXTRACTOR_MIN_MS || input.signal.aborted) return none("reader_deadline");
    const r = await generateGuestLlm(
      {
        purpose: "guest_classification",
        model: modelId,
        messages: [
          { role: "system", content: built.system },
          { role: "user", content: built.user },
        ],
        maxOutputTokens: OPS_EXTRACTOR_MAX_OUTPUT_TOKENS,
        reasoningEffort: "low",
        responseFormat: "json",
        timeoutMs,
        signal: input.signal,
        traceId: input.traceId,
        cost: input.cost,
      },
      { provider: deps.provider, log: deps.log },
    );
    if (!r.ok) {
      const code = r.error.code;
      return none(
        code === "timeout"
          ? "reader_timeout"
          : code === "aborted"
            ? "reader_deadline"
            : code === "truncated_response"
              ? "reader_truncated"
              : code === "invalid_response" || code === "empty_response"
                ? "reader_invalid_output"
                : "reader_model_failed",
      );
    }
    if (r.finishReason !== "stop") return none("reader_truncated");
    if (!r.json || typeof r.json !== "object" || Array.isArray(r.json)) return none("reader_invalid_output");
    const signals = parseOpsSignals(r.json, built.currentRefs);
    return { signals, reason: hasOpsSignal(signals) ? null : readerReasonFor(signals) };
  } catch {
    return none("reader_model_failed");
  }
}

/** Compatível com o contrato antigo: só os sinais; falha ⇒ `null`. */
export async function extractOpsSignals(
  input: OpsExtractorInput,
  deps: OpsExtractorDeps = {},
): Promise<OpsSignals | null> {
  return (await readOpsSignals(input, deps)).signals;
}

/** Prazo da leitura: nunca acima do próprio teto do extrator, do que resta do prazo do leitor nem do teto do Gateway. */
export function opsExtractorTimeoutMs(remainingMs: number): number {
  return Math.min(OPS_EXTRACTOR_TIMEOUT_MS, Math.floor(remainingMs), LIMITS.maxTimeoutMs);
}
