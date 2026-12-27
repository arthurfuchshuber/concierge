/**
 * MEMÓRIA DO HÓSPEDE · processo ASSÍNCRONO pós-checkout (diretriz do titular, 06/11/2026; revisão de 30/11/2026).
 *
 * QUANDO: a estadia fica PRONTA às 23h do dia do check-out, no fuso do imóvel (sem fuso conhecido, Brasília).
 * O relógio do banco chama esta rotina a cada 5 minutos (migration `20261130233000_guest_memory_schedule.sql`);
 * cada execução processa o que estiver pronto e a seguinte continua de onde parou, até a fila zerar. Sem nada
 * pronto, a execução termina sem chamar o modelo e sem custo.
 *
 * Cada execução:
 *  1. FAIL-CLOSED: só executa com `GUEST_MEMORY_WORKER=on` (exatamente); validado antes de qualquer consulta;
 *  2. lista estadias no escopo (reserva da Channex, check-out confirmado, IA do imóvel ligada, estadia dentro de
 *     um período com a IA ligada) e separa as que já estão prontas;
 *  3. processa até 10 estadias AO MESMO TEMPO; cada uma é ADQUIRIDA de forma exclusiva e atômica
 *     (`guest_ai_claim_stay_memory`), então execuções sobrepostas nunca processam a mesma estadia;
 *  4. lê a conversa da reserva SÓ dentro dos períodos com a IA ligada (as 400 mensagens mais recentes);
 *  5. o BANCO liga a estadia ao perfil do titular: este processo não informa conta, identidade nem perfil;
 *  6. no máximo UMA chamada ao modelo por estadia em cada tentativa (sem repetição automática). O custo é só o do
 *     orçamento existente (livro financeiro, origem `guest_memory.stay_summary`);
 *  7. grava e conclui na mesma transação, com `behavioral_notes` (hospitalidade) e `internal_assessment`
 *     (só equipe) separados.
 * TENTATIVAS: chamada que saiu e não gerou resumo conta tentativa (`failed`); sem chamada (orçamento, preço,
 * livro indisponível, falha antes do envio) é ADIAMENTO (`deferred`) e não consome nada. O banco reagenda:
 * próxima hora; a partir da 3ª tentativa, uma por dia. Nenhuma estadia é descartada para sempre.
 * TEMPO: a requisição do relógio espera 150 s; uma estadia só começa nos primeiros 70 s da execução.
 * LIMITE DE TAXA: se o provedor recusar por excesso de chamadas (429), a execução para de começar estadias; as
 * que ficaram voltam na execução seguinte.
 * ALERTAS (para os administradores do SaaS, por push, no máximo um por tipo a cada 6 h, e no log): falhas
 * repetidas, adiamentos repetidos, posse abandonada, limite de taxa e estadia pronta há mais de 6 h sem resumo.
 * Roda mesmo com a equipe no comando (`ai_paused`): é resumo, não resposta ao hóspede. Nunca envia nada ao
 * hóspede. Logs só com códigos (nunca conteúdo da conversa, das notas ou da avaliação).
 */
import { generateGuestLlm } from "@/lib/guest-ai/llm/gateway.server";
import type { LlmProvider } from "@/lib/guest-ai/llm/providers/types";
import { LIMITS } from "@/lib/guest-ai/llm/contracts";
import { modelSpec } from "@/lib/guest-ai/llm/models";
import { GUEST_AI_RESERVE_MODEL } from "@/lib/guest-ai/orchestrator/contracts";
import { propertyTimeZoneOrNull, zonedTimeToUtc } from "@/lib/property-timezone";
import { isGuestMemoryUnavailable, throwIfGuestMemoryUnavailable } from "./unavailable";
import {
  StayMemoryOutputError,
  emptyConsolidated,
  emptyStayAssessment,
  validateStayMemoryOutput,
  GUEST_MEMORY_VERSION,
  type ConsolidatedDimension,
  type HospitalityNote,
  type StayMemoryResult,
  type StaySummary,
} from "./contracts";
import type { ExtractInput, ExtractResult } from "@/lib/guest-ai-learning/extractor.server";
import { fetchStoredTextGuard, type StoredTextGuard } from "@/lib/guest-ai/data/credentials.server";
import type { GuestAiDb } from "@/lib/guest-ai/data/client.server";
import type { TranscriptSpeaker } from "@/lib/guest-ai-learning/extractor";
import {
  buildStayMemoryPrompt,
  deriveStayFacts,
  type ArrivalCard,
  type StayMessage,
  type StaySpeaker,
} from "./prompt";

export const GUEST_MEMORY_MAX_OUTPUT_TOKENS = 2_048;
/** Estadias processadas AO MESMO TEMPO em uma execução. */
export const GUEST_MEMORY_CONCURRENCY = 10;
/** Candidatas lidas por consulta à fila (o banco devolve no máximo isto). */
export const GUEST_MEMORY_FETCH_LIMIT = 200;
/** A estadia fica pronta às 23h do dia do check-out, no fuso do imóvel. */
export const GUEST_MEMORY_READY_HOUR = 23;
/** Fuso usado quando o do imóvel não é conhecido. */
export const GUEST_MEMORY_DEFAULT_TIME_ZONE = "America/Sao_Paulo";
/** Estadia pronta há mais do que isto sem resumo dispara alerta. */
export const GUEST_MEMORY_OVERDUE_MS = 6 * 3_600_000;
export const GUEST_MEMORY_MAX_MESSAGES = 400;
/** Prazo de posse de uma estadia (s). Vencido, outro worker pode recuperar (a tentativa conta). */
export const GUEST_MEMORY_LEASE_SECONDS = 300;
/** Prazo da chamada ao modelo: o máximo do Gateway (rotina de fundo; bem menor que a posse de 300 s). */
export const GUEST_MEMORY_TIMEOUT_MS = LIMITS.maxTimeoutMs;
/** Folga técnica (tokens) para a moldura do pedido ao reservar espaço na janela de contexto. */
export const GUEST_MEMORY_CONTEXT_MARGIN_TOKENS = 1_024;
/**
 * Espera da requisição do relógio (`timeout_milliseconds` em `supabase/migrations/20261130233000_guest_memory_schedule.sql`).
 * Sem esse parâmetro o `pg_net` corta o pedido em 5 s. É o mesmo valor do disparo do turno longo da IA.
 */
export const GUEST_MEMORY_REQUEST_WAIT_MS = 150_000;
/**
 * Uma estadia só COMEÇA nos primeiros 70 s do ciclo: assim a mais lenta possível (45 s do resumo + 15 s do
 * aprendizado pós-estadia + gravação) termina antes de a requisição do agendamento ser encerrada. O que não
 * começou nem é adquirido: fica para o próximo ciclo, sem tentativa e sem adiamento.
 */
export const GUEST_MEMORY_START_WINDOW_MS = 70_000;

export interface GuestMemoryConfig {
  enabled: true;
}

/**
 * Configuração FAIL-CLOSED: `null` ⇒ não executa. Habilita só com `GUEST_MEMORY_WORKER` exatamente `on`.
 * Ausente, vazio, `off`, `ON`, `true`, ` on`… ⇒ desligado. Não existe configuração financeira da memória.
 */
export function guestMemoryConfig(
  env: Record<string, string | undefined>,
): GuestMemoryConfig | null {
  return env["GUEST_MEMORY_WORKER"] === "on" ? { enabled: true } : null;
}

/**
 * LIMITE TÉCNICO do tamanho do pedido (não é valor em dólar): o que cabe na janela de contexto do modelo depois
 * de reservadas a saída e a moldura — contando cada byte como um token, que é o limite superior — e o limite de
 * caracteres que o próprio Gateway aceita. `null` ⇒ modelo fora do catálogo.
 */
export function guestMemoryInputLimits(
  modelId: string,
): { maxInputBytes: number; maxInputChars: number } | null {
  const spec = modelSpec(modelId);
  if (!spec) return null;
  const bytes =
    spec.contextWindowTokens - GUEST_MEMORY_MAX_OUTPUT_TOKENS - GUEST_MEMORY_CONTEXT_MARGIN_TOKENS;
  return bytes > 0 ? { maxInputBytes: bytes, maxInputChars: LIMITS.maxTotalChars } : null;
}

/** Período em que a IA esteve ligada no imóvel (`to` nulo = até agora). Vem do banco, na aquisição. */
export interface AiOnPeriod {
  from: string;
  to: string | null;
}

/** A mensagem é de um período em que a IA estava ligada? Data inválida ou fora de todos os períodos ⇒ não. */
export function withinAiOn(at: string, periods: readonly AiOnPeriod[]): boolean {
  const t = Date.parse(at);
  if (!Number.isFinite(t)) return false;
  return periods.some((p) => {
    const from = Date.parse(p.from);
    const to = p.to === null ? Number.POSITIVE_INFINITY : Date.parse(p.to);
    return Number.isFinite(from) && !Number.isNaN(to) && t >= from && t < to;
  });
}

/** WhatsApp de número que não é telefone oficial do titular ⇒ acompanhante (nunca vira preferência do titular). */
export function isCompanionSession(sessionId: string, titularPhones: readonly string[]): boolean {
  if (!sessionId.startsWith("wa:")) return false;
  const norm = (v: string) => v.replace(/\D/g, "").replace(/^00/, "");
  const session = norm(sessionId.slice(3));
  return !session || !titularPhones.some((p) => norm(p) === session);
}

export interface PendingStay {
  reservationId: string;
  propertyId: string;
  tenantId: string;
  checkoutDate: string;
  /** Fuso do imóvel (IANA); `null` ⇒ Brasília. */
  timeZone?: string | null;
}

/** Instante em que a estadia fica pronta: 23h do dia do check-out no fuso do imóvel. `null` ⇒ data inválida. */
export function stayReadyAt(stay: Pick<PendingStay, "checkoutDate" | "timeZone">): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(stay.checkoutDate);
  if (!m) return null;
  const tz = stay.timeZone || GUEST_MEMORY_DEFAULT_TIME_ZONE;
  try {
    return zonedTimeToUtc(
      Number(m[1]),
      Number(m[2]),
      Number(m[3]),
      GUEST_MEMORY_READY_HOUR,
      0,
      tz,
    ).getTime();
  } catch {
    return zonedTimeToUtc(
      Number(m[1]),
      Number(m[2]),
      Number(m[3]),
      GUEST_MEMORY_READY_HOUR,
      0,
      GUEST_MEMORY_DEFAULT_TIME_ZONE,
    ).getTime();
  }
}

export interface StayMaterial {
  checkinDate: string | null;
  checkoutDate: string | null;
  checkinTime: string | null;
  checkoutTime: string | null;
  timeZone: string | null;
  checkinCard: ArrivalCard | null;
  checkoutCard: ArrivalCard | null;
  messages: StayMessage[];
}

export interface ProfileMemory {
  reservationIds: Set<string>;
  notes: HospitalityNote[];
  assessment: Partial<Record<string, ConsolidatedDimension>>;
  stays: Array<Pick<StaySummary, "hospitalidade" | "avaliacao"> & { checkout_date?: string }>;
}

export type ClaimResult =
  | { kind: "claimed"; token: string; cycle: number; attempts: number; aiOn: AiOnPeriod[] }
  | { kind: "completed" | "busy" | "not_due" | "out_of_scope" | "invalid" };

export type BindResult =
  { kind: "bound" } | { kind: "no_anchor"; reason: string } | { kind: "lease_lost" | "invalid" };

export type ProfileResult =
  | { kind: "ok"; memory: ProfileMemory }
  | { kind: "lease_lost" | "not_bound" | "titular_mismatch" | "invalid" };

export type RecordResult =
  "recorded" | "exists" | "lease_lost" | "not_bound" | "titular_mismatch" | "invalid";

/** Estadias ainda sem resumo (aguardando nova tentativa ou em processamento) e as que pedem atenção. */
export interface StayMemoryBacklog {
  open: number;
  /** 3 ou mais tentativas sem resumo: passaram para uma tentativa por dia. */
  repeatedFailures: number;
  /** 24 ou mais adiamentos (ex.: orçamento do dia esgotado ciclo após ciclo). */
  repeatedDeferrals: number;
  /** Posse vencida sem encerramento (processo interrompido no meio); será recuperada no próximo ciclo. */
  abandonedLeases: number;
}

/** Acesso a dados do processo (Supabase em produção; memória nos testes). */
export interface GuestMemoryStore {
  /** Leitura sem efeitos para detectar estruturas opcionais antes de adquirir itens da fila. */
  available?(): Promise<void>;
  /** Candidatas na ordem da fila (mais antigas primeiro), até `limit`. A prontidão (23h) é decidida aqui no processo. */
  pending(limit: number): Promise<PendingStay[]>;
  /** Aquisição exclusiva e atômica. Sem valor em dólar: o orçamento é conferido no livro financeiro. */
  claim(stay: PendingStay, opts: { leaseSeconds: number }): Promise<ClaimResult>;
  /** Conversa e fatos da estadia; só mensagens dos períodos com a IA ligada. */
  material(stay: PendingStay, aiOn: readonly AiOnPeriod[]): Promise<StayMaterial | null>;
  /** O BANCO liga a estadia ao perfil do titular, a partir da reserva da Channex. */
  bindTitular(reservationId: string, token: string): Promise<BindResult>;
  /** Memória anterior do titular DESTA reserva (inclui a avaliação interna); só com a posse vigente. */
  profile(reservationId: string, token: string): Promise<ProfileResult>;
  /** Conferência com o cadastro do imóvel (M7.5.61). `null` ⇒ não deu para ler: nada é resumido nem gravado agora. */
  storedText(propertyId: string): Promise<StoredTextGuard | null>;
  /** Grava o resumo e conclui a estadia na mesma transação. */
  record(input: {
    reservationId: string;
    token: string;
    result: StayMemoryResult;
    callSent: boolean;
  }): Promise<RecordResult>;
  /** Encerra SEM resumo: `failed` exige chamada enviada; `deferred` exige nenhuma. */
  finish(
    reservationId: string,
    token: string,
    status: "skipped" | "failed" | "deferred",
    reason: string,
    callSent: boolean,
  ): Promise<"finished" | "lease_lost" | "invalid">;
  /** Acompanhamento das estadias pendentes (`guest_ai_stay_memory_backlog`). Só leitura. */
  backlog?(): Promise<StayMemoryBacklog>;
  /**
   * Reserva sem identificador do hóspede (payload mascarado pela Channex desde 16/11/2026): busca pelo proxy e grava.
   * `found` ⇒ o vínculo pode ser refeito; `absent` ⇒ o Airbnb não tem identificador (definitivo); `error` ⇒ instável.
   */
  resolveGuestIdentity?(reservationId: string): Promise<"found" | "absent" | "error">;
  /** Reparo contínuo das reservas ainda sem identificador (poucas por execução). */
  repairGuestIdentities?(): Promise<{
    checked: number;
    found: number;
    absent: number;
    errors: number;
  }>;
  /**
   * Entrega um alerta à equipe do SaaS (push aos administradores + registro em `ai_alerts`), no máximo um por tipo
   * a cada 6 h. Devolve se entregou. Só códigos e contagens: nunca conteúdo.
   */
  notify?(code: GuestMemoryAlertCode, detail: Record<string, number>): Promise<boolean>;
}

export interface GuestMemoryCycleDeps {
  store: GuestMemoryStore;
  env?: Record<string, string | undefined>;
  provider?: LlmProvider;
  modelId?: string;
  log?: (event: Record<string, unknown>) => void;
  /** Relógio (ms) para o tempo do ciclo; padrão `Date.now`. */
  now?: () => number;
  /** Alertas operacionais (códigos e contagens; nunca conteúdo). Padrão: `store.notify` (push aos administradores). */
  alert?: (code: GuestMemoryAlertCode, detail: Record<string, number>) => void;
  /**
   * Aprendizado contínuo (10/11/2026): depois que a memória da estadia é GRAVADA (uma vez por estadia, pela
   * posse exclusiva), aciona o extrator de aprendizado com a conversa. O que ele registra e como entra em uso é
   * regra do módulo de aprendizado (`src/lib/guest-ai-learning/`), não deste processo. Falha aqui nunca afeta a memória.
   */
  learning?: (input: ExtractInput) => Promise<ExtractResult>;
}

export type GuestMemoryAlertCode =
  "repeated_failures" | "repeated_deferrals" | "abandoned_leases" | "rate_limited" | "overdue";

/** Texto do alerta à equipe do SaaS (só contagens; nenhum dado de hóspede). */
export const GUEST_MEMORY_ALERT_TEXT: Record<
  GuestMemoryAlertCode,
  (d: Record<string, number>) => { title: string; body: string }
> = {
  overdue: (d) => ({
    title: "Memória do hóspede atrasada",
    body: `${d["count"] ?? 0} estadia(s) prontas há mais de 6 h sem resumo. O processo segue tentando.`,
  }),
  repeated_failures: (d) => ({
    title: "Memória do hóspede com falhas repetidas",
    body: `${d["count"] ?? 0} estadia(s) com 3 ou mais tentativas sem resumo. Seguem uma vez por dia.`,
  }),
  repeated_deferrals: (d) => ({
    title: "Memória do hóspede adiada repetidamente",
    body: `${d["count"] ?? 0} estadia(s) adiadas 24 vezes ou mais (ex.: orçamento do dia esgotado).`,
  }),
  abandoned_leases: (d) => ({
    title: "Memória do hóspede interrompida",
    body: `${d["count"] ?? 0} estadia(s) interrompidas no meio. Serão retomadas na próxima execução.`,
  }),
  rate_limited: (d) => ({
    title: "Memória do hóspede: limite de chamadas",
    body: `O provedor recusou ${d["count"] ?? 0} chamada(s) por excesso. O restante continua na próxima execução.`,
  }),
};

const LEARNING_SPEAKER: Record<StaySpeaker, TranscriptSpeaker> = {
  hospede_titular: "guest",
  acompanhante: "guest",
  equipe: "team",
  nota_interna_equipe: "internal_note",
  sistema: "system",
  desconhecido: "other",
};

export interface GuestMemoryCycleResult {
  status: "off" | "ran";
  processed: number;
  recorded: number;
  skipped: number;
  /** Ciclos em que a chamada saiu e não gerou resumo: contam tentativa. */
  failed: number;
  /** Ciclos encerrados sem chamada (orçamento, preço, livro indisponível, falha antes do envio): não contam. */
  deferred: number;
  /** A posse venceu ou foi substituída durante o processamento: nada foi gravado por este ciclo. */
  leaseLost: number;
  notClaimed: number;
  /** Estadias prontas que não chegaram a começar (tempo da execução ou limite de taxa): voltam na próxima. */
  notStarted: number;
  /** Candidatas ainda não prontas (antes das 23h do dia do check-out). */
  notReady: number;
  /** Estadias prontas há mais de 6 h ainda sem resumo ao fim da execução. */
  overdue: number;
  /** Chamadas recusadas pelo provedor por excesso de chamadas nesta execução. */
  rateLimited: number;
  /** Reservas que ganharam o identificador do hóspede pelo reparo contínuo nesta execução. */
  identitiesRepaired: number;
  stoppedBy: "none" | "not_activated" | "time_budget" | "rate_limited";
  /** Alertas emitidos nesta execução. */
  alerts: GuestMemoryAlertCode[];
  /** Situação da fila depois do ciclo; `null` se a leitura falhou (o ciclo não depende dela). */
  backlog: StayMemoryBacklog | null;
  /** Custo técnico calculado das chamadas deste ciclo (o mesmo valor que vai ao livro financeiro; não é cobrança). */
  costUsd: number;
  /** Custo das extrações de aprendizado (separado do custo da memória). */
  learningCostUsd: number;
}

/**
 * Processa as estadias PRONTAS (23h do dia do check-out no fuso do imóvel), até 10 ao mesmo tempo, enquanto houver
 * tempo na execução. Nunca lança por falha de uma estadia; erros viram códigos fechados.
 */
export async function runGuestMemoryCycle(
  deps: GuestMemoryCycleDeps,
): Promise<GuestMemoryCycleResult> {
  const result: GuestMemoryCycleResult = {
    status: "ran",
    processed: 0,
    recorded: 0,
    skipped: 0,
    failed: 0,
    deferred: 0,
    leaseLost: 0,
    notClaimed: 0,
    notStarted: 0,
    notReady: 0,
    overdue: 0,
    rateLimited: 0,
    identitiesRepaired: 0,
    stoppedBy: "none",
    alerts: [],
    backlog: null,
    costUsd: 0,
    learningCostUsd: 0,
  };
  // FAIL-CLOSED: nada é consultado, adquirido ou chamado sem configuração explícita e válida
  const cfg = guestMemoryConfig(deps.env ?? process.env);
  if (!cfg) return { ...result, status: "off" };
  const log = deps.log ?? ((e) => console.info("[guest-memory]", JSON.stringify(e)));
  const modelId = deps.modelId ?? GUEST_AI_RESERVE_MODEL;
  const limits = guestMemoryInputLimits(modelId);
  const now = deps.now ?? Date.now;
  const startedAt = now();
  let unavailable = false;
  let throttled = false;
  const timeLeft = () => now() - startedAt <= GUEST_MEMORY_START_WINDOW_MS;

  async function processStay(stay: PendingStay): Promise<void> {
    let claim: ClaimResult;
    try {
      claim = await deps.store.claim(stay, { leaseSeconds: GUEST_MEMORY_LEASE_SECONDS });
    } catch (error) {
      if (isGuestMemoryUnavailable(error)) {
        unavailable = true;
        return;
      }
      claim = { kind: "invalid" };
    }
    if (claim.kind !== "claimed") {
      result.notClaimed += 1;
      log({ reservation: stay.reservationId, status: "not_claimed", reason: claim.kind });
      return;
    }
    const lease = claim;
    result.processed += 1;
    // só vira verdadeiro quando o Gateway de fato enviou a chamada ao provedor
    let callSent = false;
    const leaseLost = (step: string) => {
      result.leaseLost += 1;
      log({
        reservation: stay.reservationId,
        cycle: lease.cycle,
        status: "lease_lost",
        reason: step,
      });
    };
    /** Encerra sem resumo. Falha só existe com chamada enviada; sem chamada é adiamento (não consome tentativa). */
    const close = async (status: "skipped" | "failed" | "deferred", reason: string) => {
      const final = status === "failed" && !callSent ? "deferred" : status;
      await deps.store
        .finish(stay.reservationId, lease.token, final, reason, callSent)
        .catch((error: unknown) => {
          throwIfGuestMemoryUnavailable(error);
        });
      if (final === "skipped") result.skipped += 1;
      else if (final === "failed") result.failed += 1;
      else result.deferred += 1;
      log({ reservation: stay.reservationId, cycle: lease.cycle, status: final, reason });
    };
    try {
      const m = await deps.store.material(stay, lease.aiOn);
      if (!m) {
        await close("skipped", "material_missing");
        return;
      }
      let bound = await deps.store.bindTitular(stay.reservationId, lease.token);
      if (bound.kind === "no_anchor" && deps.store.resolveGuestIdentity) {
        // sem identificador: confere só o banco (leitura pelo proxy proibida, 01/12/2026); erro de leitura ⇒ volta à fila
        const found = await deps.store
          .resolveGuestIdentity(stay.reservationId)
          .catch(() => "error" as const);
        if (found === "error") {
          await close("deferred", "titular_lookup_failed");
          return;
        }
        if (found === "found")
          bound = await deps.store.bindTitular(stay.reservationId, lease.token);
      }
      if (bound.kind === "lease_lost") {
        leaseLost("bind");
        return;
      }
      if (bound.kind === "no_anchor") {
        await close("skipped", `titular_${bound.reason}`);
        return;
      }
      if (bound.kind !== "bound") {
        await close("deferred", "titular_invalid");
        return;
      }
      const prof = await deps.store.profile(stay.reservationId, lease.token);
      if (prof.kind === "lease_lost") {
        leaseLost("profile");
        return;
      }
      if (prof.kind !== "ok") {
        await close("deferred", `profile_${prof.kind}`);
        return;
      }
      const profile = prof.memory;

      let memory: StayMemoryResult;
      if (m.messages.length === 0 || profile.reservationIds.has(stay.reservationId)) {
        // sem conversa (ou estadia já resumida): nenhuma chamada ao modelo; a memória consolidada fica como estava.
        // Para a já resumida, a gravação devolve `exists` e só conclui a estadia.
        memory = {
          summary: {
            versao: GUEST_MEMORY_VERSION,
            hospitalidade: [],
            avaliacao: emptyStayAssessment(),
            fonte: "sem_conversa",
          },
          behavioralNotes: profile.notes,
          internalAssessment: {
            ...emptyConsolidated(),
            ...profile.assessment,
            versao: GUEST_MEMORY_VERSION,
          },
        };
      } else {
        const guard = await deps.store.storedText(stay.propertyId);
        if (!guard) {
          await close("deferred", "secret_check_unavailable");
          return;
        }
        const recent = m.messages.slice(-GUEST_MEMORY_MAX_MESSAGES);
        const clean = guard.clean(recent);
        const prompt = limits
          ? buildStayMemoryPrompt(
              {
                previousNotes: profile.notes,
                previousAssessment: profile.assessment,
                previousStays: profile.stays,
                stay: { checkinDate: m.checkinDate, checkoutDate: m.checkoutDate },
                facts: deriveStayFacts(m),
                messages: recent.map((x, i) => ({ ...x, text: clean[i]! })),
              },
              limits,
            )
          : null;
        if (!prompt) {
          await close("deferred", limits ? "request_too_large" : "model_missing");
          return;
        }
        const llm = await generateGuestLlm(
          {
            purpose: "evaluation",
            model: modelId,
            messages: prompt.messages,
            maxOutputTokens: GUEST_MEMORY_MAX_OUTPUT_TOKENS,
            reasoningEffort: "low",
            responseFormat: "json",
            timeoutMs: GUEST_MEMORY_TIMEOUT_MS,
            // UMA chamada por ciclo: resultado incerto nunca é repetido na hora; a estadia volta no próximo ciclo
            maxAttempts: 1,
            // o rastro é a posse do ciclo: liga cada linha do livro financeiro ao ciclo que a gerou
            traceId: `gm-${lease.token}`.slice(0, 80),
            cost: { origin: "guest_memory.stay_summary", reservationId: stay.reservationId },
          },
          { provider: deps.provider },
        );
        callSent = llm.telemetry.attempts >= 1;
        result.costUsd += llm.telemetry.costUsd;
        if (!llm.ok && llm.error.code === "rate_limited") {
          // o provedor recusou por excesso de chamadas: esta execução para de começar estadias
          result.rateLimited += 1;
          throttled = true;
        }
        if (!llm.ok) {
          await close("failed", `llm_${llm.error.code}`);
          return;
        }
        try {
          memory = validateStayMemoryOutput(llm.json, prompt.refs, guard.storable);
        } catch (e) {
          await close(
            "failed",
            e instanceof StayMemoryOutputError ? `output_${e.code}` : "output_invalid",
          );
          return;
        }
      }
      const rec = await deps.store.record({
        reservationId: stay.reservationId,
        token: lease.token,
        result: memory,
        callSent,
      });
      if (rec === "lease_lost") {
        leaseLost("record");
        return;
      }
      if (rec !== "recorded" && rec !== "exists") {
        await close("failed", `record_${rec}`);
        return;
      }
      result.recorded += 1;
      log({ reservation: stay.reservationId, cycle: lease.cycle, status: "done", reason: rec });
      if (rec === "recorded" && m.messages.length > 0) {
        try {
          const learn =
            deps.learning ??
            (async (i: ExtractInput) =>
              (await import("@/lib/guest-ai-learning/extractor.server")).extractAndProposeLearnings(
                i,
                {
                  env: deps.env,
                  provider: deps.provider,
                },
              ));
          const lr = await learn({
            trigger: "checkout_done",
            propertyId: stay.propertyId,
            messages: m.messages.map((x) => ({
              id: x.id,
              speaker: LEARNING_SPEAKER[x.speaker] ?? "other",
              text: x.text,
            })),
            traceId: stay.reservationId,
            reservationId: stay.reservationId,
          });
          result.learningCostUsd += lr.costUsd;
        } catch {
          /* aprendizado é melhor esforço: nunca derruba a memória */
        }
      }
    } catch (error) {
      if (isGuestMemoryUnavailable(error)) {
        unavailable = true;
        return;
      }
      await close("failed", "internal_error");
    }
  }

  // Reparo contínuo do identificador do hóspede (reservas recebidas mascaradas): poucas por execução, em paralelo.
  try {
    const repaired = await deps.store.repairGuestIdentities?.();
    if (repaired) {
      result.identitiesRepaired = repaired.found;
      if (repaired.checked > 0)
        log({
          status: "identity_repair",
          reason: `found_${repaired.found}_absent_${repaired.absent}_errors_${repaired.errors}`,
        });
    }
  } catch {
    /* o reparo nunca impede os resumos */
  }

  // Lê a fila, separa o que está pronto e processa em paralelo; repete enquanto houver tempo e estadia nova pronta.
  const attempted = new Set<string>();
  let lastCandidates: PendingStay[] = [];
  for (;;) {
    let candidates: PendingStay[];
    try {
      await deps.store.available?.();
      candidates = await deps.store.pending(GUEST_MEMORY_FETCH_LIMIT);
    } catch (error) {
      if (isGuestMemoryUnavailable(error)) {
        unavailable = true;
        break;
      }
      throw error;
    }
    lastCandidates = candidates;
    const t = now();
    const ready = candidates.filter((c) => {
      const at = stayReadyAt(c);
      return at !== null && at <= t && !attempted.has(c.reservationId);
    });
    if (ready.length === 0) break;
    let next = 0;
    if (attempted.size === 0) {
      // a PRIMEIRA estadia da execução vai sozinha: se faltar estrutura no banco ou o provedor recusar por
      // excesso, a execução para antes de disparar as outras
      const first = ready[next++]!;
      attempted.add(first.reservationId);
      await processStay(first);
    }
    const worker = async () => {
      while (next < ready.length && !unavailable && !throttled && timeLeft()) {
        const stay = ready[next++]!;
        attempted.add(stay.reservationId);
        await processStay(stay);
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(GUEST_MEMORY_CONCURRENCY, ready.length - next) }, worker),
    );
    if (unavailable || throttled || !timeLeft()) {
      result.notStarted += ready.length - next;
      break;
    }
  }
  if (unavailable) {
    console.warn("[guest-memory] recurso não ativado; execução encerrada sem consumir a fila");
    result.stoppedBy = "not_activated";
  } else if (throttled) {
    result.stoppedBy = "rate_limited";
  } else if (!timeLeft()) {
    result.stoppedBy = "time_budget";
  }
  if (result.notStarted > 0)
    log({ status: "cycle_stopped", reason: `${result.stoppedBy}_${result.notStarted}` });
  const end = now();
  for (const c of lastCandidates) {
    const at = stayReadyAt(c);
    if (at === null || at > end) result.notReady += 1;
  }
  result.costUsd = Math.round(result.costUsd * 1e6) / 1e6;
  result.learningCostUsd = Math.round(result.learningCostUsd * 1e6) / 1e6;
  if (result.stoppedBy === "not_activated") return result;

  // ACOMPANHAMENTO: nenhuma estadia é descartada, então as que insistem em falhar ou atrasar precisam aparecer.
  const alerts: Array<[GuestMemoryAlertCode, Record<string, number>]> = [];
  if (result.rateLimited > 0) alerts.push(["rate_limited", { count: result.rateLimited }]);
  try {
    const pendingNow = await deps.store.pending(GUEST_MEMORY_FETCH_LIMIT);
    result.overdue = pendingNow.filter((c) => {
      const at = stayReadyAt(c);
      return at !== null && end - at > GUEST_MEMORY_OVERDUE_MS;
    }).length;
    if (result.overdue > 0) alerts.push(["overdue", { count: result.overdue }]);
  } catch {
    /* leitura de acompanhamento: falha aqui nunca desfaz o que a execução gravou */
  }
  try {
    const backlog = (await deps.store.backlog?.()) ?? null;
    result.backlog = backlog;
    if (backlog) {
      if (backlog.repeatedFailures > 0)
        alerts.push(["repeated_failures", { count: backlog.repeatedFailures, open: backlog.open }]);
      if (backlog.repeatedDeferrals > 0)
        alerts.push([
          "repeated_deferrals",
          { count: backlog.repeatedDeferrals, open: backlog.open },
        ]);
      if (backlog.abandonedLeases > 0)
        alerts.push(["abandoned_leases", { count: backlog.abandonedLeases, open: backlog.open }]);
    }
  } catch {
    /* idem */
  }
  for (const [code, detail] of alerts) {
    result.alerts.push(code);
    console.error("[ALERTA][guest-memory]", code, JSON.stringify(detail));
    try {
      if (deps.alert) deps.alert(code, detail);
      else await deps.store.notify?.(code, detail);
    } catch {
      /* o alerta nunca derruba a execução; o registro no log já foi feito */
    }
  }
  return result;
}

// ───────────────────────── implementação Supabase ─────────────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = { from(table: string): any; rpc(fn: string, args: Record<string, unknown>): any };

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

function speakerOf(
  row: { role: string | null; sender_type: string | null; is_internal_note: boolean | null },
  companion: boolean,
): StaySpeaker {
  if (row.is_internal_note) return "nota_interna_equipe";
  if (row.role === "user" && row.sender_type === "guest")
    return companion ? "acompanhante" : "hospede_titular";
  if (row.role === "assistant" && row.sender_type === "human") return "equipe";
  if (row.sender_type === "system") return "sistema";
  return "desconhecido";
}

export function createSupabaseGuestMemoryStore(admin: Admin): GuestMemoryStore {
  return {
    async available() {
      // Não adquire lease, não grava perfil e não toca na fila se a ativação estiver pausada.
      for (const table of ["guest_ai_guest_profiles", "guest_ai_guest_identities"]) {
        const { error } = await admin.from(table).select("canonical_id").limit(0);
        throwIfGuestMemoryUnavailable(error);
      }
    },
    async pending(limit) {
      const { data, error } = await admin.rpc("guest_ai_pending_stay_memories", { p_limit: limit });
      throwIfGuestMemoryUnavailable(error);
      if (error || !Array.isArray(data)) throw new Error("pending_failed");
      const rows = data as Array<Record<string, unknown>>;
      // fuso de cada imóvel (a estadia fica pronta às 23h do dia do check-out no fuso DELE)
      const ids = [...new Set(rows.map((r) => String(r["property_id"])))];
      const tz = new Map<string, string | null>();
      if (ids.length > 0) {
        // falha nesta leitura não para a fila: sem fuso, vale o horário de Brasília
        try {
          const { data: props, error: tzError } = await admin
            .from("properties")
            .select("id, city, country")
            .in("id", ids);
          if (!tzError)
            for (const pr of (props ?? []) as Array<{
              id: string;
              city: string | null;
              country: string | null;
            }>)
              tz.set(pr.id, propertyTimeZoneOrNull(pr.city, pr.country));
        } catch {
          /* idem */
        }
      }
      return rows.map((r) => ({
        reservationId: String(r["reservation_id"]),
        propertyId: String(r["property_id"]),
        tenantId: String(r["tenant_id"]),
        checkoutDate: String(r["checkout_date"]).slice(0, 10),
        timeZone: tz.get(String(r["property_id"])) ?? null,
      }));
    },

    async material(stay, aiOn) {
      const { data: res } = await admin
        .from("property_reservations")
        .select("id, property_id, checkin_date, checkout_date, guest_contacts")
        .eq("id", stay.reservationId)
        .eq("property_id", stay.propertyId)
        .maybeSingle();
      if (!res) return null;
      const contacts = (
        res.guest_contacts && typeof res.guest_contacts === "object" ? res.guest_contacts : {}
      ) as Record<string, unknown>;
      // telefones oficiais do titular: usados SÓ para rotular quem conversa como titular ou acompanhante.
      // A identidade do titular e o perfil são resolvidos pelo banco (`guest_ai_stay_memory_bind_titular`).
      const phones = Array.isArray(contacts["phones"])
        ? (contacts["phones"] as unknown[]).filter((p): p is string => typeof p === "string")
        : [];

      const { data: prop } = await admin
        .from("properties")
        .select("id, city, country, checkin_time, checkout_time")
        .eq("id", stay.propertyId)
        .maybeSingle();
      const { data: cards } = await admin
        .from("guest_arrival_status")
        .select(
          "kind, status, done_at, concluded_at, late_checkout_time, late_checkout_approved_at, late_checkout_by",
        )
        .eq("reservation_id", stay.reservationId);
      const card = (kind: string): ArrivalCard | null =>
        ((cards ?? []) as Array<ArrivalCard & { kind: string }>).find((c) => c.kind === kind) ??
        null;

      const { data: convs } = await admin
        .from("property_chat_conversations")
        .select("id, guest_session_id")
        .eq("reservation_id", stay.reservationId)
        .eq("property_id", stay.propertyId);
      const companionConv = new Set<string>();
      const channelOf = new Map<string, string>();
      for (const c of (convs ?? []) as Array<{ id: string; guest_session_id: string | null }>) {
        const sid = c.guest_session_id ?? "";
        channelOf.set(
          c.id,
          sid.startsWith("wa:") ? "whatsapp" : sid.startsWith("airbnb:") ? "airbnb" : "guia",
        );
        if (isCompanionSession(sid, phones)) companionConv.add(c.id);
      }
      let messages: StayMessage[] = [];
      const ids = [...channelOf.keys()];
      if (ids.length > 0) {
        const { data: msgs } = await admin
          .from("property_chat_messages")
          .select(
            "id, conversation_id, role, sender_type, content, created_at, is_internal_note, attachment_type, attachment_transcript",
          )
          .in("conversation_id", ids)
          // as MAIS RECENTES primeiro (o limite corta as antigas); a ordem cronológica volta logo abaixo
          .order("created_at", { ascending: false })
          .limit(GUEST_MEMORY_MAX_MESSAGES);
        messages = ((msgs ?? []) as Array<Record<string, unknown>>)
          // só o que foi dito com a IA do imóvel ligada (decisão do titular de 30/11/2026)
          .filter((r) => withinAiOn(String(r["created_at"]), aiOn))
          .reverse()
          .map((r, i) => {
            const text = [
              str(r["content"]),
              str(r["attachment_transcript"])
                ? `[transcrição] ${str(r["attachment_transcript"])}`
                : null,
              r["attachment_type"] && !str(r["content"]) && !str(r["attachment_transcript"])
                ? `[${String(r["attachment_type"])}]`
                : null,
            ]
              .filter(Boolean)
              .join(" ");
            return {
              id: `msg:${i + 1}`,
              speaker: speakerOf(r as never, companionConv.has(String(r["conversation_id"]))),
              channel: channelOf.get(String(r["conversation_id"])) ?? "desconhecido",
              at: String(r["created_at"]),
              text,
            };
          })
          .filter((m) => m.text.length > 0);
      }
      return {
        checkinDate: str(res.checkin_date),
        checkoutDate: str(res.checkout_date),
        checkinTime: str(prop?.checkin_time),
        checkoutTime: str(prop?.checkout_time),
        timeZone: prop ? propertyTimeZoneOrNull(prop.city, prop.country) : null,
        checkinCard: card("checkin"),
        checkoutCard: card("checkout"),
        messages,
      };
    },

    async claim(stay, opts) {
      const { data, error } = await admin.rpc("guest_ai_claim_stay_memory", {
        p_reservation_id: stay.reservationId,
        p_lease_seconds: opts.leaseSeconds,
      });
      throwIfGuestMemoryUnavailable(error);
      if (error || !data || typeof data !== "object") return { kind: "invalid" };
      const d = data as {
        result?: string;
        token?: string;
        cycle?: number;
        attempts?: number;
        ai_on?: unknown;
      };
      if (d.result === "claimed" && typeof d.token === "string") {
        const aiOn = (Array.isArray(d.ai_on) ? d.ai_on : [])
          .map((p) => p as { from?: unknown; to?: unknown })
          .filter((p) => typeof p.from === "string")
          .map((p) => ({ from: String(p.from), to: typeof p.to === "string" ? p.to : null }));
        return {
          kind: "claimed",
          token: d.token,
          cycle: Number(d.cycle ?? 0),
          attempts: Number(d.attempts ?? 0),
          aiOn,
        };
      }
      if (
        d.result === "completed" ||
        d.result === "busy" ||
        d.result === "not_due" ||
        d.result === "out_of_scope"
      )
        return { kind: d.result };
      return { kind: "invalid" };
    },

    async bindTitular(reservationId, token) {
      const { data, error } = await admin.rpc("guest_ai_stay_memory_bind_titular", {
        p_reservation_id: reservationId,
        p_token: token,
      });
      throwIfGuestMemoryUnavailable(error);
      if (error || !data || typeof data !== "object") return { kind: "invalid" };
      const d = data as { result?: string; reason?: string };
      if (d.result === "bound") return { kind: "bound" };
      if (d.result === "no_anchor") return { kind: "no_anchor", reason: d.reason ?? "no_anchor" };
      return { kind: d.result === "lease_lost" ? "lease_lost" : "invalid" };
    },

    storedText: (propertyId) => fetchStoredTextGuard(propertyId, { db: admin as unknown as GuestAiDb }),
    async profile(reservationId, token) {
      const { data, error } = await admin.rpc("guest_ai_stay_memory_profile", {
        p_reservation_id: reservationId,
        p_token: token,
      });
      throwIfGuestMemoryUnavailable(error);
      if (error || !data || typeof data !== "object") return { kind: "invalid" };
      const d = data as {
        result?: string;
        behavioral_notes?: unknown;
        internal_assessment?: unknown;
        stay_summaries?: unknown;
      };
      if (d.result === "lease_lost" || d.result === "not_bound" || d.result === "titular_mismatch")
        return { kind: d.result };
      if (d.result !== "ok") return { kind: "invalid" };
      const stays = Array.isArray(d.stay_summaries)
        ? (d.stay_summaries as Array<Record<string, unknown>>)
        : [];
      return {
        kind: "ok",
        memory: {
          reservationIds: new Set(stays.map((x) => String(x["reservation_id"] ?? ""))),
          notes: Array.isArray(d.behavioral_notes) ? (d.behavioral_notes as HospitalityNote[]) : [],
          assessment:
            d.internal_assessment && typeof d.internal_assessment === "object"
              ? (d.internal_assessment as ProfileMemory["assessment"])
              : {},
          stays: stays as ProfileMemory["stays"],
        },
      };
    },

    async record({ reservationId, token, result, callSent }) {
      const { data, error } = await admin.rpc("guest_ai_record_stay_summary", {
        p_reservation_id: reservationId,
        p_token: token,
        p_summary: result.summary,
        p_behavioral_notes: result.behavioralNotes,
        p_internal_assessment: result.internalAssessment,
        p_call_sent: callSent,
      });
      throwIfGuestMemoryUnavailable(error);
      if (error || !data) return "invalid";
      const r = (data as { result?: string }).result;
      return r === "recorded" ||
        r === "exists" ||
        r === "lease_lost" ||
        r === "not_bound" ||
        r === "titular_mismatch"
        ? r
        : "invalid";
    },

    async backlog() {
      const { data, error } = await admin.rpc("guest_ai_stay_memory_backlog", {});
      if (error || !Array.isArray(data)) throw new Error("backlog_failed");
      const rows = data as Array<{ alert?: unknown }>;
      const count = (a: string) => rows.filter((r) => r.alert === a).length;
      return {
        open: rows.length,
        repeatedFailures: count("falhas_repetidas"),
        repeatedDeferrals: count("adiada_repetidamente"),
        abandonedLeases: count("posse_abandonada"),
      };
    },

    async resolveGuestIdentity(reservationId) {
      const { ensureReservationGuestId } = await import("@/lib/channex-guest-identity.server");
      return (await ensureReservationGuestId(admin, reservationId)).kind;
    },

    async repairGuestIdentities() {
      // nenhuma leitura de reserva pela Channex (diretiva de 01/12/2026). Só a autocura dos eventos da plataforma
      // (avaliações de webhook perdido), que roda apenas no banco.
      const { syncPendingPlatformEvents } = await import("@/lib/channex-platform-events.server");
      await syncPendingPlatformEvents(admin).catch(() => undefined);
      return { checked: 0, found: 0, absent: 0, errors: 0 };
    },

    async notify(code, detail) {
      // no máximo um alerta do mesmo tipo a cada 6 h: o registro em `ai_alerts` serve de trava
      const kind = `guest_memory_${code}`;
      const since = new Date(Date.now() - GUEST_MEMORY_OVERDUE_MS).toISOString();
      const { data: recent, error: readError } = await admin
        .from("ai_alerts")
        .select("id")
        .eq("kind", kind)
        .gte("created_at", since)
        .limit(1);
      if (readError) return false;
      if (Array.isArray(recent) && recent.length > 0) return false;
      const text = GUEST_MEMORY_ALERT_TEXT[code](detail);
      const { error: insertError } = await admin.from("ai_alerts").insert({
        kind,
        severity: code === "overdue" || code === "repeated_failures" ? "critical" : "warning",
        title: text.title,
        detail: text.body,
        metric_value: detail["count"] ?? null,
        metadata: detail,
      });
      if (insertError) return false;
      const { notifySaasAdmins } = await import("@/lib/saas-admin-push.server");
      await notifySaasAdmins({ title: text.title, body: text.body, data: { tag: kind } });
      return true;
    },

    async finish(reservationId, token, status, reason, callSent) {
      const { data, error } = await admin.rpc("guest_ai_finish_stay_memory", {
        p_reservation_id: reservationId,
        p_token: token,
        p_status: status,
        p_reason: reason,
        p_call_sent: callSent,
      });
      throwIfGuestMemoryUnavailable(error);
      if (error || !data) return "invalid";
      const r = (data as { result?: string }).result;
      return r === "finished" || r === "lease_lost" ? r : "invalid";
    },
  };
}
