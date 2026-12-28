/**
 * PONTO DE EXTENSÃO DA IA DE ATENDIMENTO AO HÓSPEDE.
 *
 * Os canais de entrada (chat do guia, WhatsApp (em standby desde 10/11/2026), Airbnb/Channex) chamam este
 * ponto único quando a IA está LIGADA para a conversa (chave do anúncio, pausa
 * humana expirada etc.).
 *
 * F0 (fronteira de dados): o slot NÃO recebe mais nenhum cliente de banco. Ele
 * recebe só identificadores — superfície, conversa e mensagem (+ o dono esperado,
 * quando o canal já o provou) — e tudo o mais (imóvel, conta, reserva, hóspede) é
 * RE-DERIVADO e validado no backend por `guest-ai/data/scope.server.ts`. Nenhum
 * identificador vindo do cliente é aceito sem essa validação.
 *
 * 10/11/2026: o titular ligou a CONDUÇÃO AUTÔNOMA (ver `requestGuestAiReply` abaixo), atrás da chave
 * `GUEST_AI_AUTONOMOUS=on`. Desligada, devolve `null` e cada canal segue o FALLBACK de sempre (conversa vai
 * para `needs_human` + push à equipe).
 */
import {
  CREDENTIAL_UNAVAILABLE_REASON,
  hasAnyTag,
  needsCredentialLookup,
  resolveOutboundText,
  sanitizeResidualTags,
  type OutboundContext,
} from "@/lib/guest-ai/outbound-text";
import { contingencyReason, replyFailureCause, type ReplyFailureCause } from "@/lib/guest-ai/contingency";
import { credentialPendingOf, deliveredTypesOf, type CredentialPendingTypes } from "@/lib/guest-ai/credential-pending";
import type { GuestSurface } from "@/lib/guest-ai/types";
import type { NeedsPerson, ReplyVerdict } from "@/lib/guest-ai-incidents/contracts";
import { decisionKindFromRequests, parseBurstRequests, requestsFromBurst, type DecisionKind } from "@/lib/guest-ai-decision";
import { OPEN_PROBLEM_SEPARATOR } from "@/lib/handoff-alert";
import { FORMAL_CHANGE_KINDS } from "@/lib/guest-ai/orchestrator/contracts";
import { isAffirmativeStatement, isBareAcknowledgment } from "@/lib/guest-ai/ack-silence";
import { detectAuthorityCredentialPressure } from "@/lib/guest-ai/policy/authority-impersonation";
export type GuestAiSurface = GuestSurface;

export type GuestAiRequest = {
  surface: GuestAiSurface;
  conversationId: string;
  /** Mensagem do HÓSPEDE que disparou o turno (já gravada pelo canal). */
  messageId: string;
  /** Dono (conta) que o canal já provou; se vier, o backend confere com o dono real do imóvel. */
  expectedOwnerId?: string | null;
  /** Turno em requisição própria (`/api/public/ia/turno`): prazos de `LONG_TURN` (17/11/2026). */
  longTurn?: boolean;
  /** M7.1-CREDS-04 (etapa B): só na retomada com reserva conferida. Tipos que faltavam e voltaram ao cadastro. */
  credentialsReturned?: readonly string[];
  /** M7.5.94: a IA volta por uma pergunta que a equipe deixou sem resposta. */
  forgottenQuestion?: true;
};

export type GuestAiReply = {
  /** Texto a enviar ao hóspede (vazio = nada a dizer). */
  reply: string;
  /** Pedir que a equipe assuma a conversa. */
  handoff: boolean;
  handoffReason?: string | null;
  handoffUrgency?: string | null;
  /**
   * M7.5.7.2 A3: só dado estruturado para o rastro do canal (tipos formais finais e origens que contribuíram).
   * Presente só em encaminhamento com tipos formais. Não muda texto, motivo, urgência nem decisão.
   */
  formalChange?: { kinds: string[]; origins: string[]; turnId: string | null };
  /**
   * M7.5.22: resposta simples a uma nota sem pergunta nem pedido, escrita sem reserva vinculada. O canal reconfere a
   * reserva antes de entregar (`booking-note-hold.ts`). Nunca presente com encaminhamento.
   */
  bookingNote?: true;
  /**
   * M7.5.94: a resposta se basta: nada foi à equipe e nenhum retorno ficou prometido. A volta por pergunta esquecida só
   * envia com ela (regra do titular, 27/12: com reserva feita, nada de "ainda estou verificando").
   */
  complete?: true;
  /**
   * M7.5.86: retrato da reserva em que a resposta se baseou; o canal reconfere antes de entregar. Só quando a resposta é o
   * único efeito do turno: com pergunta à equipe, problema, marco ou pendência gravados, refazer desmentiria o que ficou.
   */
  reservationSeen?: import("@/lib/guest-ai/data/reservation-mark.server").ReservationSeen;
  /** M7.5.99: falas da IA posteriores à mensagem que estavam no histórico de quem escreveu este texto (ids). */
  aiRepliesSeen?: readonly string[];
  /** M7.5.24 (etapa 4): problema declarado pela IA e transferido neste turno. Não muda texto, motivo nem urgência. */
  problemTransfer?: { turnId: string | null; relatedCaseId: string | null };
  /** M7.5.17 (etapa C): a própria IA falhou e a pergunta do hóspede ficou sem resposta. */
  replyFailed?: true;
  /** M7.5.17 (etapa C): a IA declarou que esta resposta atende tudo o que estava sem resposta. Só sem encaminhamento. */
  pendingReply?: { turnId: string | null; pending: import("@/lib/guest-ai-incidents/pending-reply.server").PendingReply };
  /**
   * M7.1-CREDS-04: a entrega não saiu porque faltava credencial no cadastro. Só tipos, nunca valores. `partial` = o que
   * não dependia dela seguiu ao hóspede. `exclusive` = a credencial é o ÚNICO motivo de a conversa ir à equipe: só
   * assim a geração deste turno pode ser descartada depois sem apagar outro assunto. Não muda texto, motivo nem urgência.
   */
  credentialPending?: CredentialPendingTypes & { turnId: string | null; partial: boolean; exclusive: boolean };
  /** M7.1-CREDS-04 (etapa B): tipos que esta resposta leva. O canal só os registra depois do envio confirmado. */
  credentialsDelivered?: string[];
  /** M7.5.88: geração de onde saiu este texto. Só no guia, que reserva a gravação dela; não muda texto nem decisão. */
  turnId?: string;
};

/** Origem do 4a por código de `openHumanDecision` (mapeamento explícito; o resto não contribui). */
function decisionOriginOf(open: { opened?: boolean; code?: string } | null | undefined): string | null {
  if (!open) return null;
  if (open.opened) return "decisao_1_clique";
  if (open.code === "pending_exists" || open.code === "exists") return "decisao_1_clique_pendente";
  return null;
}

/** Anexa o rastro do pedido formal só a encaminhamento com tipos. */
function withFormal(
  reply: GuestAiReply,
  kinds: readonly string[],
  origins: readonly (string | null | false)[],
  turnId: string | null,
): GuestAiReply {
  if (!reply.handoff || kinds.length === 0) return reply;
  return {
    ...reply,
    formalChange: { kinds: [...kinds], origins: origins.filter((o): o is string => typeof o === "string"), turnId },
  };
}

/** Motivo padrão registrado na conversa quando não há IA instalada. */
export const NO_AI_HANDOFF_REASON = "Atendimento automático indisponível — responder ao hóspede.";

/**
 * CONDUÇÃO AUTÔNOMA EM TEMPO REAL (10/11/2026, diretriz do titular).
 *
 * FAIL-CLOSED: só responde com `GUEST_AI_AUTONOMOUS=on` (exatamente). Desligado (ou imóvel fora de
 * `GUEST_AI_AUTONOMOUS_PROPERTIES`, quando a lista existir) ⇒ `null`, e cada canal segue o fallback de sempre
 * (fila humana + push). Ligado:
 *  1. valida o turno no backend (`validateTurnScope`); escopo recusado ⇒ encaminha à equipe;
 *  2. equipe atendendo a conversa (posse/pausa humana) ⇒ `{ reply: "", handoff: false }` — a IA não fala por
 *     cima do atendente;
 *  3. roda a MESMA cadeia da IA (`generateGuestAiTurn` em modo autônomo): Gemini Flash, Dossiê,
 *     Documento Vivo, ferramentas (Maps, clima, voos), validadores e D9 — uma resposta por mensagem, teto diário
 *     de custo e telemetria em /admin/ia;
 *  4. resposta aprovada ⇒ texto + encaminhamento pedido pela decisão; silêncio legítimo ⇒ nada; falha, recusa
 *     ou teto ⇒ encaminha à equipe. Nunca lança.
 */
export function autonomousEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env["GUEST_AI_AUTONOMOUS"] === "on";
}

/** Lista opcional de imóveis (UUIDs separados por vírgula). Sem lista ⇒ todos; lista inválida ⇒ nenhum. */
export function autonomousPropertyAllowed(propertyId: string, env: Record<string, string | undefined> = process.env): boolean {
  const raw = env["GUEST_AI_AUTONOMOUS_PROPERTIES"];
  if (raw === undefined || raw.trim() === "") return true;
  const ids = raw.split(",").map((x) => x.trim()).filter(Boolean);
  return ids.includes(propertyId);
}

export const AUTONOMOUS_HANDOFF_REASON = "Encaminhado para atendimento humano.";

const SILENT: GuestAiReply = Object.freeze({ reply: "", handoff: false });

const FORMAL_CHANGE_LABEL: Record<string, string> = {
  dates: "datas",
  guest_count: "número de hóspedes",
  price: "valor",
  cancellation: "cancelamento",
  early_checkin: "entrada antecipada",
  late_checkout: "late check-out",
  other_conditions: "condições da reserva",
  guest_substitution: "troca de hóspede",
  cancellation_exception: "exceção de cancelamento",
  commercial_exception: "exceção comercial",
};
/** Motivo do chamado para pedidos de alteração formal ("Pedido de alteração formal: cancelamento"). */
export function formalChangeReason(kinds: readonly string[]): string {
  const labels = [...new Set(kinds.map((k) => FORMAL_CHANGE_LABEL[k] ?? "condições da reserva"))];
  return `Pedido de alteração formal: ${labels.join(", ")}`;
}

function toHandoff(text: string | null | undefined, reason?: string | null, urgency?: string | null): GuestAiReply {
  return {
    // trava final: nenhuma tag crua ([[...]] / {{...}}) sai para o canal, em nenhum caminho
    reply: sanitizeResidualTags((text ?? "").trim()),
    handoff: true,
    handoffReason: reason?.trim() || AUTONOMOUS_HANDOFF_REASON,
    handoffUrgency: urgency || "normal",
  };
}

/** A IA falhou: a equipe é avisada como sempre, e o canal registra que o que falta é uma resposta. */
const replyFailed = (reason: string, urgency: string): GuestAiReply => ({ ...toHandoff("", reason, urgency), replyFailed: true });

export interface SlotDeps {
  env?: Record<string, string | undefined>;
  now?: () => number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  validate?: (req: GuestAiRequest) => Promise<any>;
  /** `true` = equipe atendendo agora (a IA se cala); `null` = leitura incerta. */
  humanActive?: (turn: unknown, nowIso: string) => Promise<boolean | null>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  generate?: (req: GuestAiRequest, problemReading: () => NeedsPerson | null) => Promise<any>;
  /**
   * Contexto para resolver as tags da resposta (14/11/2026): credenciais (só com a D9 autorizando agora, por
   * `CredentialGrant`), campos públicos do imóvel e slug do guia. `needsCredentials` = o texto pede algo sensível.
   */
  outboundContext?: (req: GuestAiRequest, needsCredentials: boolean) => Promise<OutboundContext | null>;
  /** Detector de ocorrência (teste); padrão: `triggerIncidentDetector` em segundo plano. */
  detectIncident?: (conversationId: string, messageId: string, reply: Promise<ReplyVerdict>, onReading: (needsPerson: NeedsPerson | null) => void) => void | Promise<void>;
  /** Decisão humana pendente na conversa ⇒ silêncio absoluto (10/11/2026). */
  pendingDecision?: (conversationId: string) => Promise<boolean>;
  /** Abre a decisão humana para um pedido de exceção (late check-out, entrada antecipada, concessão). */
  openDecision?: (p: {
    conversationId: string;
    triggerMessageId: string;
    formalChangeRequests: readonly string[];
    internalQuestion: string | null;
    teamDecision?: import("@/lib/team-decision").TeamDecisionSignal | null;
    relatedToPending?: boolean;
  }) => Promise<{ opened: boolean; code?: string; reason?: string; kind?: DecisionKind; both?: boolean }>;
  /** Avisa a equipe da pergunta nova sem tirar a conversa da IA (M7.5.54). */
  notifyDecision?: (p: { conversationId: string; triggerMessageId: string; reason: string }) => Promise<void>;
  /** O hóspede desistiu do pedido: tira o cartão que ninguém tocou (M7.5.87). */
  withdrawDecision?: (p: { conversationId: string; messageId: string; decisionId: string }) => Promise<import("@/lib/guest-ai-decision.server").WithdrawResult>;
  /** Textos do hóspede da rajada atual (fallback sem modelo). */
  loadBurst?: (req: GuestAiRequest) => Promise<string[]>;
  /** Tempo máximo da cadeia do modelo antes do fallback determinístico. */
  generationTimeoutMs?: number;
  /**
   * D9 agora para a conversa (Fase 47): `true` = janela aberta; `false` = negada; `null` = não comprovada. Só é
   * consultada quando a trava de emergência falsa detecta autoridade + exigência de credencial.
   */
  credentialWindowOpen?: (req: GuestAiRequest) => Promise<boolean | null>;
}

/** Dados da resposta imediata ao abrir a decisão (horários oficiais + pedido). */

/**
 * Teto da cadeia do modelo no turno autônomo (30 s, decisão do titular de 10/11/2026; antes 25 s por engano, abaixo do que ele havia definido). O normal leva 5–10 s; acima disso o turno não pode ficar mudo: cai
 * no fallback determinístico (decisão com botões + resposta com os horários oficiais). A Gateway também corta em 30 s.
 */
export const GENERATION_FALLBACK_MS = 30_000;

/**
 * M7.1 F1 (15/12/2026, decisão D-M71-3, invariante de autonomia): falha técnica da IA (prazo, recusa da validação
 * depois das novas tentativas, provedor) NÃO é risco. A equipe continua avisada (o push sai do mesmo jeito), mas o
 * chamado entra com urgência normal; urgência alta fica para risco real (credencial fora da janela, autoridade
 * simulada, emergência, incidente grave), que segue pelos seus próprios caminhos.
 * M7.5.17 (25/12/2026): se a IA já tinha declarado urgência alta neste turno e a resposta dela caiu, a urgência que ela
 * declarou vale. Sem declaração dela, ninguém infere risco pelas palavras do hóspede: segue normal.
 */
export const CONTINGENCY_URGENCY = "normal";


/** Urgência do chamado de decisão (push prioritário). */
export const DECISION_HANDOFF_URGENCY = "high";

/**
 * TRAVA DE EMERGÊNCIA FALSA (Fase 47, 13/12/2026; GOVERNANCE Pilar 1.8). Motivo do chamado para a equipe, em
 * linguagem simples (nunca cita o texto do hóspede nem códigos internos).
 */
export const AUTHORITY_PRESSURE_REASON =
  "Atenção: alguém na conversa se apresenta como autoridade ou técnico (bombeiro, polícia, chaveiro, suporte) e pede códigos ou a abertura do imóvel fora do horário de liberação. A IA não respondeu e não enviou nenhum código. Confirme a identidade por outro meio antes de qualquer liberação.";
/** Urgência máxima aceita pelo contrato do encaminhamento (`low | normal | high`). */
export const AUTHORITY_PRESSURE_URGENCY = "high";

export async function requestGuestAiReply(req: GuestAiRequest, deps: SlotDeps = {}): Promise<GuestAiReply | null> {
  // M7.5.74: o leitor de ocorrências corre em paralelo e espera aqui o que a resposta fez com o problema
  let settle: (v: ReplyVerdict) => void = () => undefined;
  const turnView: TurnView = { verdict: new Promise<ReplyVerdict>((ok) => (settle = ok)), outcome: "failed" };
  let reply: GuestAiReply | null = null;
  try {
    reply = await produceReply(req, deps, turnView);
    if (reply?.reply && turnView.aiRepliesSeen?.length) reply = { ...reply, aiRepliesSeen: turnView.aiRepliesSeen };
    return reply?.reply && turnView.turnId && req.surface === "guide_chat" ? { ...reply, turnId: turnView.turnId } : reply;
  } finally {
    const { outcome } = turnView;
    if (outcome === "transferred" && reply?.handoff) settle({ kind: "transferred", urgent: reply.handoffUrgency === "high" });
    else settle({ kind: outcome === "failed" ? "failed" : "conducting" });
  }
}

interface TurnView {
  verdict: Promise<ReplyVerdict>;
  /**
   * Nasce `failed` e só muda quando alguém cuidou da fala: a IA a avaliou (`transferred` se ela declarou o problema e que
   * precisa da equipe) ou outro responde (pessoa atendendo, mensagem mais nova). Caminho novo que esquecer disso conta
   * como falha, nunca como condução.
   */
  outcome: ReplyVerdict["kind"];
  /** Geração gravada neste turno. */
  turnId?: string;
  /** Falas da IA que o texto já conhecia (M7.5.99). */
  aiRepliesSeen?: readonly string[];
}

async function produceReply(req: GuestAiRequest, deps: SlotDeps, turnView: TurnView): Promise<GuestAiReply | null> {
  const env = deps.env ?? process.env;
  if (!autonomousEnabled(env)) return null;
  try {
    // 1) escopo validado no backend (fail-closed)
    let turn: { propertyId: string; reservationId?: string | null };
    try {
      turn = deps.validate
        ? await deps.validate(req)
        : await (async () => {
            const { validateTurnScope } = await import("@/lib/guest-ai/data/scope.server");
            const { getGuestAiDb } = await import("@/lib/guest-ai/data/client.server");
            return validateTurnScope(
              {
                surface: req.surface,
                conversationId: req.conversationId,
                messageId: req.messageId,
                expectedOwnerId: req.expectedOwnerId ?? null,
              },
              { db: await getGuestAiDb() },
            );
          })();
    } catch {
      return toHandoff("", "Não foi possível validar a conversa — responder ao hóspede.", "normal");
    }
    if (!autonomousPropertyAllowed(turn.propertyId, env)) return null;

    // 1a) CHAMADO DE OCORRÊNCIA (15/11/2026): em segundo plano, um modelo barato lê a conversa central e abre, reabre
    //     ou fecha o chamado. Não atrasa nem altera a resposta; o chamado não silencia a conversa. Abrir ou reabrir espera
    //     a resposta: só o problema que a IA passou à equipe vira ocorrência (M7.5.74).
    //     A leitura fica à vista da geração, que a consulta sem esperar (M7.5.89).
    let reading: NeedsPerson | null = null;
    const onReading = (v: NeedsPerson | null) => void (reading = v);
    if (deps.detectIncident) void Promise.resolve(deps.detectIncident(req.conversationId, req.messageId, turnView.verdict, onReading)).catch(() => {});
    else void (await import("@/lib/guest-ai-incidents/detector.server")).triggerIncidentDetector({ conversationId: req.conversationId, trigger: "guest", messageId: req.messageId, reply: turnView.verdict, onReading });

    // 1b) DECISÃO HUMANA PENDENTE (15/11/2026, titular: a IA NUNCA silencia a conversa inteira): a decisão pendente
    //     limita só o ASSUNTO dela. Ela entra no contexto como chamado aberto (escopo somente_este_assunto) e a IA segue
    //     atendendo os demais assuntos; sobre o assunto pendente não promete nem nega antes da equipe.

    // 2) equipe atendendo ⇒ a IA não fala por cima do atendente
    const nowIso = new Date((deps.now ?? Date.now)()).toISOString();
    const human = deps.humanActive
      ? await deps.humanActive(turn, nowIso)
      : await (async () => {
          const { loadConversationOwnership } = await import("@/lib/guest-ai/data/conversation-ownership.server");
          const { deriveHumanOwnership } = await import("@/lib/guest-ai/orchestrator/case-ownership");
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const own = await loadConversationOwnership(turn as any, { nowIso });
          if (own.status === "identified" || own.status === "none") return deriveHumanOwnership(own.row, nowIso).aiPausedByTeam;
          return null;
        })();
    const followedByOther = <T>(rep: T): T => ((turnView.outcome = "conducting"), rep);
    if (human === true) return followedByOther(SILENT);
    // leitura incerta da posse: não arrisca falar por cima de alguém
    if (human === null) return replyFailed("Não foi possível confirmar quem está atendendo — responder ao hóspede.", "normal");

    // 2b) TRAVA DE URGÊNCIA / EMERGÊNCIA FALSA (Fase 47, 13/12/2026; GOVERNANCE Pilar 1.8, decisão expressa do
    //     titular). Alguém se diz bombeiro, polícia, chaveiro ou técnico e exige código/abertura: se a D9 está fora
    //     da janela (ou não comprovada), a IA NÃO gera resposta nem entrega credencial; a equipe é acionada com
    //     urgência máxima. Dentro da janela o hóspede já tem direito às credenciais e o turno segue autônomo (a
    //     entrega continua presa à D9 no despacho). Leitura da rajada falhou ⇒ segue o fluxo normal (a D9 segue
    //     protegendo a saída).
    {
      let burst: string[] = [];
      try {
        burst = deps.loadBurst
          ? await deps.loadBurst(req)
          : await (await import("@/lib/guest-ai-decision.server")).loadGuestBurstFor(req.conversationId, req.messageId);
      } catch {
        burst = [];
      }
      if (detectAuthorityCredentialPressure(burst).detected) {
        let windowOpen: boolean | null = null;
        try {
          windowOpen = deps.credentialWindowOpen
            ? await deps.credentialWindowOpen(req)
            : await (await import("@/lib/guest-ai/turn/credential-window.server")).isCredentialWindowOpen(req);
        } catch {
          windowOpen = null;
        }
        if (windowOpen !== true) return toHandoff("", AUTHORITY_PRESSURE_REASON, AUTHORITY_PRESSURE_URGENCY);
      }
    }

    // 3) a cadeia completa (modo autônomo)
    const TIMED_OUT = Symbol("generation_timeout");
    const limitMs =
      deps.generationTimeoutMs ??
      (req.longTurn ? (await import("@/lib/guest-ai/turn/contracts")).LONG_TURN.fallbackMs : GENERATION_FALLBACK_MS);
    const run = deps.generate
      ? deps.generate(req, () => reading)
      : (await import("@/lib/guest-ai/turn/generate.server")).generateGuestAiTurn(
          {
            surface: req.surface,
            conversationId: req.conversationId,
            messageId: req.messageId,
            expectedOwnerId: req.expectedOwnerId ?? null,
            ...(req.credentialsReturned?.length ? { credentialsReturned: req.credentialsReturned } : {}),
            ...(req.forgottenQuestion ? { forgottenQuestion: true as const } : {}),
          },
          { longTurn: req.longTurn === true, problemReading: () => reading },
        );
    let timer: ReturnType<typeof setTimeout> | undefined;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const raced: any = await Promise.race([
      Promise.resolve(run).catch(() => null),
      new Promise<typeof TIMED_OUT>((resolve) => {
        timer = setTimeout(() => resolve(TIMED_OUT), limitMs);
      }),
    ]);
    if (timer) clearTimeout(timer);
    const failed = (cause: ReplyFailureCause, urgency = CONTINGENCY_URGENCY) =>
      deterministicFallback(req, deps, { inquiry: turn.reservationId === null, cause, urgency });
    // FALLBACK DETERMINÍSTICO (sem modelo): pedido de saída/entrada fora do horário NUNCA fica sem botões para a
    // equipe; ao hóspede não vai texto fixo (encaminhamento silencioso).
    if (raced === TIMED_OUT || raced === null) {
      return await failed(raced === TIMED_OUT ? "time" : "technical");
    }
    const r = raced;

    // 4) projeção para o canal
    if (r?.status === "skipped" && r.code === "superseded_by_newer_message") return followedByOther(SILENT); // a mensagem mais nova responde
    if (r?.status === "stale") return followedByOther(toHandoff("", undefined, "normal")); // a mensagem mais nova assume o turno
    // outra execução gerou esta mensagem e cuida da entrega; só cai na contingência se ela falhou ou não terminou
    if (r?.status === "exists" && ["available", "no_suggestion", "superseded"].includes(String(r.state))) return followedByOther(SILENT);
    if (r?.status !== "stored" || !r.result) return await failed(replyFailureCause(r));
    // M7.5.17: a urgência alta que a própria IA declarou neste turno não se perde quando a resposta dela cai
    const declaredUrgency =
      r.result.handoffNeeded === true && r.result.handoffUrgency === "high" ? "high" : CONTINGENCY_URGENCY;
    // a geração foi gravada como falha (prazo, erro do modelo): mesma contingência, o hóspede não fica mudo
    if (r.state === "generation_failed")
      return await failed(replyFailureCause(r), declaredUrgency);
    // M7.5.30: declaração ilegível não conta como "sem exceção"
    if (!validDeclaration((r.result as { formalChangeRequests?: unknown }).formalChangeRequests))
      return await failed("technical", declaredUrgency);
    const res = r.result as {
      text: string | null;
      handoffNeeded: boolean;
      handoffUrgency: string | null;
      internalQuestion: string | null;
      formalChangeRequests: string[];
      teamDecision?: import("@/lib/team-decision").TeamDecisionSignal | null;
      relatedToPending?: boolean;
      pendingAck?: boolean;
      /** Encaminhamento sem texto sobre assunto que só espera o toque da equipe (M7.5.87). */
      pendingNote?: boolean;
      /** Decisão pendente que o hóspede encerrou neste turno (M7.5.87). */
      withdrawnDecision?: string | null;
      /** Outro ponto da mesma pergunta, que segue com a equipe. */
      withdrawnRest?: string | null;
      bareAckWithoutQuestion?: boolean;
      bookingNote?: boolean;
      promisesReturn?: boolean;
      reservationSeen?: import("@/lib/guest-ai/data/reservation-mark.server").ReservationSeen | null;
      aiRepliesSeen?: readonly string[];
      problemTransfer?: { relatedCaseId: string | null } | null;
      problemReported?: boolean;
      pendingReplyAnswered?: import("@/lib/guest-ai-incidents/pending-reply.server").PendingReply | null;
      credentialDecision?: import("@/lib/guest-ai/orchestrator/contracts").CredentialDecision | null;
      credentialDecisionFlagOn?: boolean;
      credentialCatalogOk?: boolean;
      textWithoutCredentials?: string | null;
    };

    turnView.outcome = res.handoffNeeded === true && res.problemReported === true ? "transferred" : "conducting";

    // 4a) PEDIDO DE EXCEÇÃO (late check-out, entrada antecipada, concessão): abre UMA decisão com botões para a
    //     equipe (push prioritário). MENSAGEM MISTA (11/11/2026, diretiva do titular): o texto validado do modelo
    //     (que já passou pelas travas de compromisso: não promete exceção sem autorização) é PRESERVADO, para não
    //     jogar fora a resposta das outras perguntas. Sem texto validado do modelo ⇒ encaminhamento silencioso:
    //     nenhum texto fixo vai ao hóspede (diretiva de 11/11/2026, caso Ary).
    let decisionReason: string | null = null;
    let decisionUrgency: string = DECISION_HANDOFF_URGENCY;
    // Pilar 4.4 (01/12/2026): chegada tardia com acesso autônomo não é pedido à equipe; `other_conditions` sai.
    let autonomousLateArrival = false;
    const turnId = typeof r.suggestionId === "string" ? r.suggestionId : null;
    if (turnId) turnView.turnId = turnId;
    turnView.aiRepliesSeen = res.aiRepliesSeen;
    const modelKinds = res.formalChangeRequests;
    let decisionOrigin: string | null = null;
    // 4a: retorno antecipado (o 4b não roda) ⇒ origens do modelo e da decisão
    const withProblem = (rep: GuestAiReply): GuestAiReply =>
      res.problemTransfer ? { ...rep, problemTransfer: { turnId, relatedCaseId: res.problemTransfer.relatedCaseId } } : rep;
    const early = (rep: GuestAiReply) =>
      withProblem(withFormal(rep, modelKinds, ["modelo", res.handoffNeeded && "modelo_handoff", decisionOrigin], turnId));
    // M7.5.54: qualquer assunto que só a equipe resolve abre a pergunta com botões (pedido formal ou `teamDecision`)
    let card: { kind: DecisionKind; both: boolean } | null = null;
    let notify: string | null = null;
    const restOf = () => [res.withdrawnRest, card !== null ? res.teamDecision?.rest : null].filter(Boolean).join(OPEN_PROBLEM_SEPARATOR) || null;
    // antes de abrir outra pergunta: o assunto que o hóspede encerrou não pode ocupar o lugar dela
    if (res.withdrawnDecision) {
      const withdraw = deps.withdrawDecision ?? (await import("@/lib/guest-ai-decision.server")).withdrawPendingDecision;
      // a equipe tocou ou assumiu antes: vale a equipe, e a resposta da IA partiu de um estado que mudou
      if ((await withdraw({ conversationId: req.conversationId, messageId: req.messageId, decisionId: res.withdrawnDecision })) === "team_first")
        return res.withdrawnRest ? toHandoff("", res.withdrawnRest, res.handoffUrgency) : SILENT;
    }
    // Pilar 4.1 (titular, 26/12/2026): saída tardia só declarada, sem pergunta nem encaminhamento, já foi recusada pela IA
    const asked = !res.teamDecision && !res.handoffNeeded && (res.text ?? "").trim() ? res.formalChangeRequests.filter((k) => k !== "late_checkout") : res.formalChangeRequests;
    if (asked.length > 0 || res.teamDecision) {
      const input = {
        conversationId: req.conversationId,
        triggerMessageId: req.messageId,
        formalChangeRequests: asked,
        internalQuestion: res.internalQuestion,
        teamDecision: res.teamDecision ?? null,
        relatedToPending: res.relatedToPending === true,
      };
      const open: Awaited<ReturnType<NonNullable<SlotDeps["openDecision"]>>> = await (deps.openDecision ?? (await import("@/lib/guest-ai-decision.server")).openHumanDecision)(input);
      decisionOrigin = decisionOriginOf(open);
      if (open.opened || open.code === "pending_exists" || open.code === "exists") {
        decisionReason = open.reason ?? null;
        if (open.kind === "fact_confirmation") decisionUrgency = "normal";
        card = open.kind ? { kind: open.kind, both: open.both === true } : null;
        if (open.opened) notify = decisionReason;
        // sem texto validado do modelo ⇒ encaminhamento SILENCIOSO (nenhum texto fixo inventado; diretiva 11/11/2026)
        if (!(r.state === "available" && (res.text ?? "").trim())) return early(restOf() ? toHandoff("", restOf(), res.handoffUrgency) : toHandoff("", decisionReason, decisionUrgency));
      } else if (open.code === "same_day_turnover") {
        // a IA levou o pedido, mas o calendário não o permite: a equipe responde, sabendo do motivo
        decisionReason = open.reason ?? null;
        decisionUrgency = "normal";
      } else if (open.code === "autonomous_late_arrival") {
        autonomousLateArrival = true;
      }
    }
    // 4b) ALTERAÇÃO FORMAL (titular, 10/11/2026, reafirmado em 01/12/2026, Pilar 4.5): pedido real de mudar datas,
    //     hóspedes, valor ou condições, ou de cancelar, NUNCA fica só com a IA: a resposta segue e a equipe é SEMPRE
    //     avisada em paralelo (push), para assumir se quiser. Chegada tardia com acesso autônomo não conta (4.4).
    const formal = asked.filter((k) => !(autonomousLateArrival && k === "other_conditions"));
    // M7.5.54 (titular, 26/12/2026): a equipe decide pelo botão e a IA SEGUE conduzindo. A conversa só vai para a pessoa
    // quando há outro motivo além da pergunta: pedido de outro tipo, problema relatado ou urgência alta declarada.
    const covered = (k: string) => card !== null && (card.both && (k === "early_checkin" || k === "late_checkout") ? true : decisionKindFromRequests([k]) === card.kind);
    // M7.5.87: os botões respondem um assunto; o que sobrou vai à equipe como chamado próprio
    const rest = restOf();
    const otherReason =
      rest !== null || formal.some((k) => !covered(k)) || res.problemReported === true || !!res.problemTransfer || (res.handoffUrgency === "high" && card?.kind !== "operational_concession");
    // M7.5.87: fato novo sobre o que só espera o toque também não tira a conversa da IA; a equipe é avisada dele
    const inParallel = (card !== null || res.pendingAck === true || res.pendingNote === true) && !otherReason;
    if (inParallel && res.pendingNote === true) notify = res.internalQuestion?.trim() || null;
    const tellTeam = async () => {
      if (inParallel && notify !== null)
        await (deps.notifyDecision ?? (await import("@/lib/guest-ai-decision.server")).notifyDecisionOpened)({ conversationId: req.conversationId, triggerMessageId: req.messageId, reason: notify }).catch(() => undefined);
    };
    const mustHandoff = !inParallel && (rest !== null || res.handoffNeeded || formal.length > 0 || decisionReason !== null);
    // com o cartão aberto e outro motivo para a pessoa, os dois vão ao chamado: o toque no botão resolve só o do cartão
    const alongside = card !== null && otherReason && decisionReason !== null ? res.internalQuestion?.trim() || null : null;
    const reason = rest ?? (alongside ? `${alongside}${OPEN_PROBLEM_SEPARATOR}${decisionReason}` : null) ?? decisionReason ?? (res.internalQuestion?.trim() || (formal.length > 0 ? formalChangeReason(formal) : null));
    const urgency = decisionReason !== null && rest === null ? decisionUrgency : res.handoffUrgency;
    // A3: retorno pelo 4b ⇒ a regra do Pilar 4.5 contribuiu (com tipos finais), mesmo que o modelo também tenha marcado
    const formalOf = (rep: GuestAiReply) =>
      withProblem(
        withFormal(
          rep,
          formal,
          ["modelo", res.handoffNeeded && "modelo_handoff", decisionReason !== null && decisionOrigin, formal.length > 0 && "slot_4b"],
          turnId,
        ),
      );
    // 4c) SILÊNCIO GARANTIDO (titular, 10/11/2026): "Sim"/"Ok"/"Obrigado" sem pergunta nossa pendente não recebe
    //     resposta, mesmo que o modelo tenha escrito uma. Encaminhamento/alteração formal nunca são calados.
    if (res.bareAckWithoutQuestion && !mustHandoff) return SILENT;
    let text = (res.text ?? "").trim();
    let tagHandoff = false;
    let pending: CredentialPendingTypes | null = null;
    // nada mais neste turno foi à equipe, nem pedido, dúvida ou problema declarado; sem a declaração, não é exclusivo
    const exclusive =
      !mustHandoff && !inParallel && res.formalChangeRequests.length === 0 && !res.teamDecision && res.problemReported === false;
    const withPending = (rep: GuestAiReply, partial: boolean): GuestAiReply =>
      pending ? { ...rep, credentialPending: { ...pending, turnId, partial, exclusive } } : rep;
    let delivered: string[] = [];
    const withDelivered = (rep: GuestAiReply): GuestAiReply =>
      delivered.length ? { ...rep, credentialsDelivered: delivered } : rep;
    // 4d) TAGS NA SAÍDA (14/11/2026): o modelo só escreve marcadores; a troca pelos valores reais acontece AQUI.
    //     `[[CREDENCIAIS]]` e `[[info:...]]` sensível só com credenciais de um CredentialGrant novo (D9 agora);
    //     sem elas, aviso seguro + equipe. `[[info:...]]` público e `[[tag:...]]` pelo formato do canal. O que
    //     sobrar é removido: nenhuma tag crua chega ao hóspede.
    //     UX-8 v2 (chave ligada neste turno): o ÚNICO caminho é a decisão estruturada + autoridade; sem fallback para a
    //     seleção antiga. Chave desligada: bloco antigo, byte a byte.
    if (r.state === "available" && text && res.credentialDecisionFlagOn === true) {
      // catálogo indisponível ⇒ NENHUMA entrega (barreira no servidor, não só instrução de prompt)
      const decision = res.credentialCatalogOk === true ? (res.credentialDecision ?? null) : null;
      // só `deliver` busca credenciais; o resto da busca é só para endereço/telefone do anfitrião (não são credenciais)
      const need = decision?.status === "deliver" || /\[\[\s*info\s*:\s*(address|host-phone)\b/iu.test(text);
      const ctx = await (deps.outboundContext
        ? deps.outboundContext(req, need)
        : (await import("@/lib/guest-ai/credential-delivery.server")).loadOutboundContext(req, turn.propertyId, need)
      ).catch(() => null);
      const o = resolveOutboundText(
        text,
        ctx ?? { surface: req.surface, credentials: null, property: null, guideSlug: null },
        { decision },
      );
      if (o.needsHandoff) pending = credentialPendingOf({ text, credentials: ctx?.credentials, decision });
      else delivered = deliveredTypesOf({ text, credentials: ctx?.credentials, decision });
      text = o.text;
      tagHandoff = o.needsHandoff;
      // M7.1-CREDS-01: a credencial faltou. O que a IA declarou independente dela (já validado sem a entrega) segue ao
      // hóspede, e a equipe recebe só essa pendência, com a urgência de sempre. Sem trecho provado ⇒ linha de baixo.
      if (tagHandoff && res.textWithoutCredentials) {
        const rest = resolveOutboundText(res.textWithoutCredentials, { ...(ctx ?? { surface: req.surface, property: null, guideSlug: null }), credentials: null }, { decision: null });
        if (!rest.needsHandoff && rest.text)
          return withPending(formalOf(toHandoff(rest.text, reason ? `${reason} ${CREDENTIAL_UNAVAILABLE_REASON}` : CREDENTIAL_UNAVAILABLE_REASON, "high")), true);
      }
    } else if (r.state === "available" && text && hasAnyTag(text)) {
      const need = needsCredentialLookup(text);
      const ctx = await (deps.outboundContext
        ? deps.outboundContext(req, need)
        : (await import("@/lib/guest-ai/credential-delivery.server")).loadOutboundContext(req, turn.propertyId, need)
      ).catch(() => null);
      const o = resolveOutboundText(
        text,
        ctx ?? { surface: req.surface, credentials: null, property: null, guideSlug: null },
      );
      if (o.needsHandoff) pending = credentialPendingOf({ text, guestText: ctx?.guestText, credentials: ctx?.credentials });
      else delivered = deliveredTypesOf({ text, guestText: ctx?.guestText, credentials: ctx?.credentials });
      text = o.text;
      tagHandoff = o.needsHandoff;
    }
    // credencial indisponível ⇒ silêncio + equipe com urgência alta, MESMO que o texto tenha esvaziado ao tirar o marcador
    if (r.state === "available" && tagHandoff) return withPending(formalOf(toHandoff("", reason ?? CREDENTIAL_UNAVAILABLE_REASON, "high")), false);
    if (r.state === "available" && text) {
      // CREDENCIAL INDISPONÍVEL (14/11/2026, caso Jayr): o texto do modelo foi escrito presumindo uma entrega que o
      // sistema não pode fazer (imóvel sem código cadastrado, D9 negou agora, falha de leitura). Mandar o que sobrou
      // ("Seguem as informações de acesso: Os dados eu te passo por aqui") é uma promessa vazia e, pior, pode trazer
      // afirmações sem lastro. A IA não fala: a equipe recebe o aviso prioritário e responde com o dado real.
      // a conversa fica com a IA: sem o encaminhamento, quem avisa a equipe da pergunta nova é este aviso
      await tellTeam();
      const complete = !inParallel && res.promisesReturn === false && res.formalChangeRequests.length === 0 && !res.teamDecision;
      return mustHandoff
        ? withDelivered(formalOf(toHandoff(text, reason, urgency)))
        : withDelivered({ reply: sanitizeResidualTags(text), handoff: false, ...(complete ? { complete: true as const } : {}), ...(res.bookingNote === true ? { bookingNote: true as const } : {}), ...(exclusive && res.reservationSeen ? { reservationSeen: res.reservationSeen } : {}), ...(res.pendingReplyAnswered ? { pendingReply: { turnId, pending: res.pendingReplyAnswered } } : {}) });
    }
    if (decisionReason !== null) return formalOf(toHandoff("", reason, decisionUrgency));
    if (r.state === "no_suggestion" && !mustHandoff) {
      await tellTeam();
      return SILENT; // silêncio legítimo
    }
    return formalOf(toHandoff(text, reason, urgency));
  } catch {
    // interrompido no meio: ninguém respondeu, mesmo que a IA já tivesse avaliado a fala
    turnView.outcome = "failed";
    return replyFailed(AUTONOMOUS_HANDOFF_REASON, "normal");
  }
}


/** A declaração de pedidos do modelo é legível? Ausente, malformada ou com tipo desconhecido NÃO é "sem exceção". */
function validDeclaration(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((k) => (FORMAL_CHANGE_KINDS as readonly unknown[]).includes(k));
}

/**
 * Fallback sem modelo (timeout, erro ou resultado inválido): lê a rajada do hóspede por regex e, se houver pedido
 * de saída tardia/entrada antecipada, abre a decisão com botões e responde com os horários oficiais. Sem pedido
 * reconhecido, mantém o encaminhamento de sempre (fila humana + push), sem texto.
 */
/**
 * Contingência de tempo (12/11/2026, caso Gilmar: "não consigo acesso a senha wifi" ficou sem resposta porque a
 * geração estourou e o fallback só tratava pedidos de horário). Mensagem com conteúdo nunca fica sem dono: a
 * conversa sobe para a equipe (urgência: ver `CONTINGENCY_URGENCY`). REVISADO em 14/11/2026 (auditoria): o aviso fixo ("já acionei
 * nossa equipe") foi REMOVIDO — soa a SAC, é voz passiva de protocolo e contraria o roteiro ("encaminhamento 100%
 * silencioso"). O hóspede não recebe texto pré-fabricado; a equipe é avisada nos bastidores.
 */
async function deterministicFallback(
  req: GuestAiRequest,
  deps: SlotDeps,
  opts: { inquiry: boolean; cause: ReplyFailureCause; urgency: string },
): Promise<GuestAiReply> {
  try {
    const texts = deps.loadBurst
      ? await deps.loadBurst(req)
      : await (async () => {
          const { loadGuestBurstFor } = await import("@/lib/guest-ai-decision.server");
          return loadGuestBurstFor(req.conversationId, req.messageId);
        })();
    const burst = parseBurstRequests(texts, { strict: true });
    // M7.5.19 (P0a): consulta (sem reserva) não tem exceção de estadia; a leitura por palavras não abre decisão.
    const requests = opts.inquiry ? [] : requestsFromBurst(burst);
    const noRequestHandoff = (): GuestAiReply => {
      // dúvida operacional (Wi-Fi, portaria, chuveiro…) sem resposta do modelo: nunca emudece o chat. Só cortesia
      // ("ok", "obrigado") segue em silêncio, como no fluxo normal.
      const content = texts.filter((t) => (t ?? "").trim());
      if (!content.length || content.every((t) => isBareAcknowledgment(t) || isAffirmativeStatement(t))) return toHandoff("", undefined, "normal");
      // nada de frase de SAC no chat; a equipe responde. Motivo neutro: nenhuma palavra da mensagem classifica o assunto
      return replyFailed(contingencyReason(opts.cause), opts.urgency);
    };
    if (requests.length === 0) return noRequestHandoff();
    const input = {
      conversationId: req.conversationId,
      triggerMessageId: req.messageId,
      formalChangeRequests: requests,
      internalQuestion: null,
      origin: "fallback_lexical" as const,
    };
    const open = deps.openDecision
      ? await deps.openDecision(input)
      : await (await import("@/lib/guest-ai-decision.server")).openHumanDecision(input);
    // M7.5.19 (P0a): a leitura oficial não confirmou o pedido ⇒ trata como sem pedido (nada de cartão inventado)
    if (!open.opened && open.code === "not_an_exception") return noRequestHandoff();
    // fallback sem modelo: decisão aberta para a equipe, hóspede sem texto fixo (encaminhamento silencioso)
    // A3: pedido achado pelo fallback (sem modelo); chegada tardia autônoma tira `other_conditions`
    const fbKinds = requests.filter((k: string) => !(!open.opened && "code" in open && open.code === "autonomous_late_arrival" && k === "other_conditions"));
    const fb = (rep: GuestAiReply) => withFormal(rep, fbKinds, ["fallback_sem_modelo", decisionOriginOf(open)], null);
    if (open.opened) return fb(toHandoff("", open.reason, DECISION_HANDOFF_URGENCY));
    if (open.code === "pending_exists" || open.code === "exists") return fb(toHandoff("", open.reason, DECISION_HANDOFF_URGENCY));
    return fb(toHandoff("", open.code === "same_day_turnover" ? open.reason : undefined, "normal"));
  } catch {
    // nem a leitura da rajada deu certo: ainda assim o hóspede não fica sem resposta (consulta ⇒ só a equipe)
    return replyFailed(contingencyReason(opts.cause), opts.urgency);
  }
}
