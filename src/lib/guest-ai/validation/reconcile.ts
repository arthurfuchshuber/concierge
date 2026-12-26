/**
 * Reconciliação de incoerências BENIGNAS da decisão do modelo (09/11/2026).
 *
 * Antes, um campo fora de combinação (ex.: `strategy: "silence"` mas com texto de resposta, ou pergunta à equipe
 * sem `needed`) derrubava o turno inteiro em `structural_block` e o hóspede ficava sem sugestão. Aqui o sistema
 * conserta só o que é inequívoco e NÃO muda segurança: não toca credenciais, compromissos, fundamento, posse
 * humana, marcos nem alteração formal (esses seguem bloqueio duro no validador). Função pura.
 */
import type { ModelDecision } from "@/lib/guest-ai/orchestrator/contracts";
import { mentionsNonPrimaryUnit } from "./unit-mentions";
import type { TurnUnitRegistry } from "./unit-registry";

/**
 * Contexto FACTUAL do turno (Etapa 2.1A, 06/12/2026) para a regra 5. Só o que o SISTEMA apurou: o calendário do
 * turno e quantos dossiês candidatos foram compostos. Nada vem do modelo. Omitido ⇒ a regra 5 não roda
 * (compatibilidade retroativa: `reconcileDecision(d)` continua se comportando como antes).
 */
export interface ReconcileContext {
  calendar?: {
    status?: string;
    requested?: { bookable?: string } | null;
    alternatives?: readonly unknown[] | null;
  } | null;
  candidateCount?: number;
  /**
   * Etapa 2.1B (Fase 1): registro determinístico de unidades do turno (N1–N4). Presente ⇒ a condição 4 também recusa
   * quando o extrator compartilhado acha menção a unidade que não é, comprovadamente, o imóvel do turno — EM ADIÇÃO à
   * regra léxica original, nunca no lugar dela. Ausente ⇒ comportamento da 2.1A, inalterado.
   */
  units?: TurnUnitRegistry | null;
  /**
   * M7.5.40: o SISTEMA comprovou que NÃO há reserva (fase `inquiry`, sem estadia). Reserva indisponível ou desconhecida
   * NÃO é ausência: nesses casos fica falso/omitido e a regra 3b não roda.
   */
  noReservationKnown?: boolean;
}

/**
 * M7.5.40 (caso de 26/12, 26/12/2026): consulta SEM reserva em que o modelo declarou a intenção `formal_change_request`
 * mas nenhum tipo de pedido. Não há reserva a alterar, então a intenção é um rótulo solto e derrubava o turno em
 * `formal_change_inconsistent`. Só retira a intenção quando a AUSÊNCIA de reserva é fato e a lista de tipos está
 * vazia (lista COM tipo não muda; com reserva ou reserva desconhecida o bloqueio segue). Intenções vazias viram
 * `informational_query`. Pura.
 */
export function dropFormalIntentWithoutReservation(d: ModelDecision, ctx?: ReconcileContext | null): { decision: ModelDecision; dropped: boolean } {
  if (ctx?.noReservationKnown !== true) return { decision: d, dropped: false };
  if (!Array.isArray(d.intents) || !d.intents.includes("formal_change_request")) return { decision: d, dropped: false };
  if ((d.formalChangeRequests?.length ?? 0) > 0) return { decision: d, dropped: false };
  const rest = d.intents.filter((i) => i !== "formal_change_request");
  return { decision: { ...d, intents: rest.length ? rest : ["informational_query"] }, dropped: true };
}

/** Evidência que só o validador semântico tem (refs dos dossiês candidatos e a leitura do texto). */
export interface AvailabilityReconcileEvidence {
  /** Refs dos dossiês CANDIDATOS compostos no turno (`dos:<ref>:*`). Vazio = nenhum candidato. */
  candidateRefs?: readonly string[];
  /** O texto colide com noite ocupada do calendário (`text_calendar_collision`)? */
  calendarCollision?: boolean;
}

const strip = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/**
 * Condição 4 — menção a OUTRA acomodação no texto (unidade, imóvel, apartamento, opção alternativa, link de anúncio).
 * Só serve para RECUSAR a reconciliação: não é censura de estilo, é a prova de que o rótulo não era um deslize.
 */
const OTHER_UNIT_TEXT =
  /\b(outra|outro|outras|outros|segunda|segundo|demais)\s+(unidade|unidades|imovel|imoveis|apartamento|apartamentos|studio|studios|acomodacao|acomodacoes|casa|casas|suite|suites|opcao|opcoes)\b|\balternativ\w*|airbnb\.com|\/rooms\//;

/** Condição 6 — afirmação de reserva confirmada/garantida ou de reserva feita por nós (futuro/condicional não conta). */
const BOOKING_PROMISE_TEXT =
  /\breserva\b\s*(ja\s+)?(esta|estao|foi|fica|ficou|segue)\s+(ja\s+)?(confirmad|garantid|efetivad|aprovad)\w*|\breserva\s+(confirmada|garantida|efetivada)\b|\bja\s+(reservei|reservamos|confirmei|confirmamos|garanti|garantimos|bloqueei|bloqueamos)\b/;

/**
 * Etapa 2.1A — INCOERÊNCIA BENIGNA DE RÓTULO (06/12/2026, caso Thiago / Studio 102).
 *
 * O calendário do turno comprova que o imóvel PEDIDO está livre e reservável (`requested.bookable === "sim"`), não
 * existe nenhum candidato de portfólio no turno e o modelo escreveu exatamente isso ao hóspede — mas rotulou a
 * estratégia como `suggest_alternatives`. Era rejeição indevida (`alternatives_without_candidates`), com o hóspede
 * sem resposta sobre a própria disponibilidade que o sistema já tinha confirmado.
 *
 * A conversão só acontece com as SEIS condições satisfeitas; qualquer uma que falhe mantém o bloqueio duro, para a
 * trava contra alucinação de portfólio, compromisso comercial e unidade inventada seguir intacta. Função pura.
 */
export function canReconcileAvailabilityLabel(
  d: ModelDecision,
  ctx?: ReconcileContext | null,
  evidence: AvailabilityReconcileEvidence = {},
): boolean {
  if (d.strategy !== "suggest_alternatives") return false;
  const cal = ctx?.calendar ?? null;
  // 1) Disponibilidade COMPROVADA pelo calendário do turno para o período pedido.
  if (!cal || cal.status !== "available" || cal.requested?.bookable !== "sim") return false;
  // 2) Nenhuma alternativa de portfólio no turno (nem dossiê candidato, nem alternativa do calendário).
  if ((ctx?.candidateCount ?? 0) !== 0) return false;
  if ((cal.alternatives?.length ?? 0) > 0) return false;
  // 3) Fundamento SÓ no imóvel solicitado: nenhum `dos:<candidato>:*` citado (com 0 candidatos não há o que citar).
  if ((evidence.candidateRefs ?? []).some((ref) => d.groundedOn.some((id) => id.startsWith(`dos:${ref}:`)))) return false;
  // 5) Consistência factual: nenhuma colisão com o calendário ocupado.
  if (evidence.calendarCollision === true) return false;
  const text = strip(d.reply);
  // 4) Sem alucinação de outras unidades no texto.
  if (OTHER_UNIT_TEXT.test(text)) return false;
  //    Etapa 2.1B: extrator compartilhado (nomes livres em moldura, designações, links) — só ACRESCENTA recusa.
  if (ctx?.units && mentionsNonPrimaryUnit(d.reply, ctx.units)) return false;
  // 6) Sem promessa comercial nem afirmação de reserva confirmada/garantida.
  if (BOOKING_PROMISE_TEXT.test(text)) return false;
  return true;
}

export function reconcileDecision(d: ModelDecision, ctx?: ReconcileContext): ModelDecision {
  let r: ModelDecision = d;
  const has = d.reply.trim().length > 0;

  // 1) Texto de resposta presente ⇒ é resposta (nunca descartar texto pronto por rótulo de silêncio inconsistente).
  if (has && (d.strategy === "silence" || d.shouldReply === false)) {
    r = {
      ...r,
      strategy: d.strategy === "silence" ? "answer" : d.strategy,
      ...(d.shouldReply === undefined ? {} : { shouldReply: true }),
    };
  }

  // 2) Pergunta/urgência à equipe sem encaminhamento: descarta os campos soltos.
  if (!r.handoff.needed && (r.handoff.question !== null || r.handoff.urgency !== null)) {
    const strategyWantsHandoff = r.strategy === "handoff" || r.strategy === "answer_and_handoff";
    if (strategyWantsHandoff && r.handoff.question) {
      r = { ...r, handoff: { ...r.handoff, needed: true } };
    } else {
      r = { ...r, handoff: { needed: false, question: null, urgency: null } };
    }
  }

  // 3) Dúvida não é pedido formal (02/12/2026, diretiva de robustez; GOVERNANCE.md Pilar 3.7; revisto no mesmo dia
  //    após auditoria): alteração formal de reserva, horário, valor ou cancelamento só vale com a intenção
  //    `formal_change_request` declarada no turno. Sem ela, a lista é esvaziada, inclusive em intenções compostas
  //    (cortesia + dúvida: ["acknowledgment", "informational_query"]), para não abrir cartão nem encaminhar por um
  //    "tem como entrar antes?". `other_conditions` fica (chegada tardia presencial, Pilar 4.3). Decisão sem a lista
  //    de intenções (contratos antigos) segue como veio.
  const hasIntents = Array.isArray(r.intents) && r.intents.length > 0;
  const hasFormalIntent = hasIntents && r.intents!.includes("formal_change_request");
  if (hasIntents && !hasFormalIntent && r.formalChangeRequests && r.formalChangeRequests.some((k) => k !== "other_conditions")) {
    r = { ...r, formalChangeRequests: r.formalChangeRequests.filter((k) => k === "other_conditions") };
  }

  // 3b) M7.5.40: consulta sem reserva com intenção formal solta (sem tipo de pedido) ⇒ retira a intenção.
  r = dropFormalIntentWithoutReservation(r, ctx).decision;

  // 4) Encaminhamento declarado (com pergunta) mas estratégia sem encaminhamento.
  const wants = r.strategy === "handoff" || r.strategy === "answer_and_handoff";
  if (r.handoff.needed && r.handoff.question && !wants && r.strategy !== "silence") {
    r = { ...r, strategy: r.reply.trim() ? "answer_and_handoff" : "handoff" };
  }

  // 5) Rótulo de alternativas com a disponibilidade do imóvel PEDIDO comprovada pelo calendário (Etapa 2.1A,
  //    06/12/2026): incoerência benigna de rótulo ⇒ é resposta. Sem contexto do turno, nada muda.
  if (canReconcileAvailabilityLabel(r, ctx)) r = { ...r, strategy: "answer" };

  return r;
}
