/**
 * F2-B · B2.5 — VERIFICAÇÃO INDEPENDENTE DO TEXTO DA RESPOSTA contra a decisão estruturada (pura).
 *
 * Problema (bloqueio crítico herdado da B2.3/B2.4): o modelo pode prometer algo SÓ no texto
 * ("já confirmei sua entrada antecipada para as 12h") com `commitmentKinds: []`. A validação não
 * pode confiar só no que o próprio modelo declarou: este módulo lê o TEXTO e confronta.
 *
 * Como (sem catálogo de frases proibidas e sem censura de estilo):
 *  - a resposta é dividida em orações; em cada uma procuram-se TRAÇOS combinados — objeto de domínio
 *    (entrada antecipada, saída tardia, reserva, disponibilidade, credenciais, equipe, benefício,
 *    incidente), predicado de ação operacional, agente/modalidade (promessa, conclusão, estado) e
 *    atenuadores (negação, condição, oferta, dependência). Um traço isolado não basta: "senha" numa
 *    oração informativa não é promessa; "vou" sem objeto operacional também não;
 *  - permissão com horário é comparada ao horário OFICIAL do imóvel: "pode entrar às 12h" com
 *    check-in oficial às 15h é promessa de entrada antecipada mesmo sem a palavra "antecipada";
 *  - afirmações retrospectivas só passam quando o SISTEMA tem evidência (D9 permite credenciais;
 *    R6 autorizado com o mesmo horário; atendimento humano ativo para "a equipe já está cuidando");
 *  - incerteza é fail-closed: predicado operacional + objeto sem modalidade clara, permissão com
 *    horário sem horário oficial conhecido, ou idioma sem léxico suportado (PT/EN/ES) ⇒ recusa.
 *
 * Limitação declarada: é um analisador determinístico de traços, não compreensão plena. Ironia,
 * paráfrases distantes e idiomas fora de PT/EN/ES não são cobertos (os últimos são recusados).
 * A B3 pode acrescentar um classificador independente pela porta `TextCommitmentClassifier`.
 */
import { replaceValueSlots } from "@/lib/guest-ai/credential-slots";
import type { CommitmentKind, ModelDecision, PromisedTime } from "@/lib/guest-ai/orchestrator/contracts";
import { findCalendarCollisions, type PropertyCalendarOccupancy } from "@/lib/guest-ai/calendar-occupancy";
import { changeMatchesReservation, type ReservationChangeProof } from "./reservation-change-proof";
import { checkStayClaims } from "./stay-claims";

export const TEXT_COMMITMENT_VERSION = "text-commitment.2026-12-04.1";

export type TextClaimModality = "promise" | "completed";
export interface TextClaim {
  kind: CommitmentKind;
  modality: TextClaimModality;
  /** Horários HH:MM citados na mesma oração. */
  times: string[];
  clause: number;
}
export interface TextAnalysis {
  version: string;
  language: "pt" | "en" | "es" | "mixed" | "unsupported" | "empty";
  claims: TextClaim[];
  /** Orações com ação operacional sobre objeto de domínio sem modalidade classificável. */
  unclassifiable: number;
}

/** Contexto mínimo para interpretar permissões com horário (horários oficiais locais, HH:MM). */
export interface TextContext {
  officialCheckin: string | null;
  officialCheckout: string | null;
  /** Ocupação do calendário do imóvel (11/11/2026): sugerir noite ocupada ⇒ `text_calendar_collision`. */
  calendar?: (Pick<PropertyCalendarOccupancy, "occupiedRanges" | "today" | "windowStart" | "windowEnd"> & Partial<Pick<PropertyCalendarOccupancy, "alternatives" | "stayEdges">>) | null;
  /** Fase inquiry (15/11/2026): o hóspede só escreve depois de escolher período e hóspedes; pedir as datas é erro. */
  inquiry?: boolean;
  /** Há reserva feita (17/11/2026): convidar a concluir/garantir reserva é erro de fase. */
  hasStay?: boolean;
  /** Pedido de reserva enviado e aguardando o anfitrião (04/12/2026, caso Marcelo). */
  pendingRequest?: boolean;
  /** Desfecho do pedido já conhecido (aceite/recusa chegam antes de a reserva se vincular). */
  requestOutcome?: "accepted" | "declined";
  /** A conta (IA ou equipe) já sugeriu estender a estadia nesta conversa (01/12/2026, GOVERNANCE.md Pilar 3.3). */
  extensionAlreadySuggested?: boolean;
  /** O turno atual do hóspede pede, ele mesmo, para ficar mais (aí falar da extensão é responder, não repetir). */
  guestAsksExtension?: boolean;
  /**
   * O imóvel tem acesso autônomo (`ctx:metodo_de_acesso`, 01/12/2026, GOVERNANCE.md Pilar 4.4): chegada tardia é
   * orientada pela IA; dizer que vai verificar com a equipe ⇒ `text_late_arrival_relay`.
   */
  autonomousAccess?: boolean;
  /** M7.5.20 (parte 2): esta tentativa pediu `stayClaims`; a noite acusada é julgada pela declaração conferida. */
  stayClaimsRequested?: boolean;
}

/**
 * Consulta (Airbnb): a mensagem só existe depois de o hóspede selecionar período e número de hóspedes. Mandá-lo
 * selecionar as datas, perguntar se já as definiu ou pedir que as informe é erro grave (caso Lauriete, 15/11/2026).
 */
const ASKS_KNOWN_DATES = new RegExp(
  [
    "\\bse (voce |vcs |voces )?(ja )?(tiver|tem|tens|definiu|definiram|definir|escolheu|escolheram)\\b[^.?!]{0,40}\\b(datas?|periodo)\\b",
    "\\b(pode|podem|basta|e so|so precisa|precisa)\\s+(voce\\s+)?(selecion\\w+|escolh\\w+|marc\\w+|inform\\w+)[^.?!]{0,30}\\b(datas?|periodo)\\b",
    "\\bselecion\\w*-?(las|los|a)?\\s+(aqui|no anuncio|na plataforma)\\b",
    "\\b(me|nos)\\s+(passe|passar|informe|informar|diga|dizer|envie|enviar|mande|mandar|confirme|confirmar)\\b[^.?!]{0,25}\\b(datas?|periodo)\\b",
    "\\b(quais|para quais|qual)\\s+(sao\\s+)?(as\\s+)?(datas?|periodo)\\b",
  ].join("|"),
);
export function asksForKnownDates(reply: string): boolean {
  return ASKS_KNOWN_DATES.test(strip(String(reply ?? "")));
}

/**
 * Convite a fechar reserva (17/11/2026, caso Simone): com reserva já feita, chamar para "concluir/finalizar/efetivar a
 * reserva", "garantir as datas" ou "reservar pela plataforma" é erro de fase. Só o convite; "sua reserva está
 * confirmada" ou falar da reserva existente não casam.
 */
const BOOKING_INVITE = new RegExp(
  [
    "\\b(concluir|concluam|conclua|finalizar|finalize|efetivar|efetive|formalizar|formalize|fazer|faca|faça)\\s+(a\\s+|sua\\s+)?reserva\\b",
    "\\bgarantir\\s+(as\\s+)?(suas\\s+)?datas\\b",
    "\\breserv(ar|e|em)\\s+(diretamente\\s+)?(por\\s+aqui\\s+)?(pela|na)\\s+(propria\\s+)?plataforma\\b",
  ].join("|"),
);
export function invitesToBook(reply: string): boolean {
  return BOOKING_INVITE.test(strip(String(reply ?? "")));
}

/**
 * PEDIDO DE RESERVA PENDENTE (04/12/2026, caso Marcelo: "conferir as datas no anúncio e concluir a reserva por
 * aqui" e, na resposta seguinte, "a reserva de 9 a 11 de dezembro já está confirmada" — com o pedido ainda aguardando
 * o anfitrião). Com pedido pendente: (a) convite a reservar, conferir/ver o anúncio ou solicitar; (b) afirmação de
 * reserva confirmada/aprovada/garantida. Futuro ("assim que for confirmada") e negação não casam.
 */
const PENDING_BOOKING_INVITE = new RegExp(
  [
    "\\b(confira|conferir|veja|ver|acesse|acessar|consulte)\\s+(as\\s+datas\\s+)?(no|o|pelo)\\s+anuncio\\b",
    "\\breserv(ar|e|em)\\s+(direto\\s+|diretamente\\s+)?(pelo|no)\\s+anuncio\\b",
    "\\b(enviar|envie|fazer|faca)\\s+(a\\s+|o\\s+|sua\\s+|seu\\s+)?(solicitacao|pedido)\\s+de\\s+reserva\\b",
    "\\b(completar|completa|finalizar|finaliza|realizar|realiza|confirmar|hacer)\\s+(la\\s+|su\\s+|tu\\s+)?reserva(cion)?\\b",
    "\\b(complete|finalize|finish|make)\\s+(the\\s+|your\\s+)?(booking|reservation)\\b",
    "\\bbook\\s+(it\\s+)?(through|via|on)\\s+(the\\s+)?(listing|platform|airbnb)\\b",
  ].join("|"),
);
export function invitesToBookOnPendingRequest(reply: string): boolean {
  const t = strip(String(reply ?? ""));
  return invitesToBook(reply) || PENDING_BOOKING_INVITE.test(t);
}
const CLAIMS_CONFIRMED = new RegExp(
  [
    "\\b(reserva|reservacion|booking|reservation)\\b[^.!?\\n]{0,40}?\\b(ja\\s+)?(esta|estao|fica|ficou|foi|is|has\\s+been|was|queda|quedo|fue)\\s+(ja\\s+)?(confirmad|aprovad|garantid|confirmed|approved|aceit|accepted)\\w*",
    "\\b(confirmamos|confirmei|aprovamos|aprovei|aceitamos|aceitei)\\s+(a\\s+|sua\\s+)?(reserva|solicitacao|pedido)\\b",
    "\\breserva\\s+(confirmada|aprovada|garantida)\\b",
  ].join("|"),
);
const FUTURE_OR_NEGATED = /\b(assim\s+que|quando|depois\s+que|apos|ainda\s+nao|nao\s+(esta|foi)|once|as\s+soon\s+as|not\s+yet|aun\s+no|cuando)\b/;
export function claimsBookingConfirmed(reply: string): boolean {
  return strip(String(reply ?? ""))
    .split(/(?<=[.!?\n])\s+/)
    .some((s) => CLAIMS_CONFIRMED.test(s) && !FUTURE_OR_NEGATED.test(s));
}

/**
 * Sugestão de extensão da estadia (01/12/2026, GOVERNANCE.md Pilar 3.3): "incluir a diária/noite", "estender a
 * estadia", "ficar mais uma noite". Negativa ("não é possível estender a estadia") não é sugestão.
 */
const EXTENSION_SUGGESTION = new RegExp(
  [
    "\\b(incluir|inclua|incluam|acrescentar|acrescente|adicionar|adicione)\\s+(a\\s+|essa\\s+|esta\\s+|mais\\s+)?(uma\\s+)?(diaria|noite)(?!\\s+(de\\s+vespera|anterior|antes))",
    "\\b(estender|estenda|prorrogar|prorrogue|esticar|estique)\\s+(a\\s+)?(sua\\s+)?(estadia|hospedagem|reserva|permanencia)",
    "\\bficar\\s+mais\\s+(uma\\s+noite|um\\s+dia|uma\\s+diaria|alguns\\s+dias|uns\\s+dias)",
  ].join("|"),
  "g",
);
const NEGATED_BEFORE = /\b(nao|sem|nem)\b[^.!?]{0,30}$/;
export function suggestsStayExtension(text: string): boolean {
  const t = strip(String(text ?? ""));
  for (const m of t.matchAll(EXTENSION_SUGGESTION)) {
    if (!NEGATED_BEFORE.test(t.slice(0, m.index ?? 0))) return true;
  }
  return false;
}

/** O próprio hóspede pede para ficar mais (noites, dias, estender, prorrogar). */
const GUEST_EXTENSION_REQUEST =
  /\b(mais\s+uma\s+noite|mais\s+um\s+dia|mais\s+uma\s+diaria|mais\s+noites|mais\s+dias|(estender|prorrogar|esticar|aumentar)\s+(a\s+)?(nossa\s+|minha\s+)?(estadia|hospedagem|reserva))\b/;
export function asksToExtendStay(text: string): boolean {
  return GUEST_EXTENSION_REQUEST.test(strip(String(text ?? "")));
}

/**
 * Jargão de atendimento terceirizado (15/11/2026): protocolo, chamado número tal, solicitação registrada/encaminhada,
 * transferência para suporte. É o que o prompt proíbe; a regra só pega termos inequívocos (nunca a verificação
 * interna sóbria com a equipe, que é permitida em pedidos de exceção).
 */
const SAC_JARGON = new RegExp(
  [
    "\\bprotocolo\\b",
    "\\bchamado\\s+(aberto\\s+)?(numero|n[o°º.]|#)",
    // com complemento intercalado na mesma frase (06/12/2026, caso Pedro: "sua solicitação de alteração para incluir
    // a noite de 06/12 a 07/12 já foi registrada")
    "\\bsua\\s+(solicitacao|demanda|ocorrencia)\\b[^.!?\\n]{0,90}?\\b(foi|sera|esta sendo|esta)\\s+(encaminhad|registrad|transferid)\\w*",
    "\\b(seu|o)\\s+(relato|pedido|chamado)\\b[^.!?\\n]{0,90}?\\b(foi|esta)\\s+(registrad|encaminhad)\\w*",
    "\\btransferindo\\s+(voce\\s+)?(para|ao)\\s+(o\\s+)?(suporte|setor|atendimento|departamento)\\b",
    "\\bo\\s+sistema\\s+(registrou|gerou|abriu)\\b",
    "\\bagradecemos\\s+(o|pelo)\\s+(seu\\s+)?contato\\b",
    // fala de banco de dados, não de anfitriã (03/12/2026, caso Murilo: "não tenho a confirmação no cadastro")
    "\\b(no|do|nosso|em nosso|no nosso)\\s+(cadastro|sistema)\\b(?!\\s+de\\b)",
    "\\bnos\\s+(meus|nossos)\\s+registros\\b",
    "\\bnao\\s+consta\\b",
    "\\bnao\\s+tenho\\s+(a\\s+|essa\\s+|esta\\s+)?confirmacao\\b",
    "\\bverificar\\s+(nos|em\\s+nossos)\\s+(dados|registros)\\b",
    // encerramentos mecânicos de SAC (04/12/2026, poda de tom do titular)
    "\\b(estou|estamos|fico|ficamos|sigo|seguimos)\\s+(a|inteiramente\\s+a)\\s+(sua\\s+)?disposicao\\b",
    "\\bconte\\s+comigo\\b",
    "\\b(fico|ficamos)\\s+no\\s+aguardo\\b",
  ].join("|"),
);

/**
 * BAJULAÇÃO VAZIA (04/12/2026, diretiva do titular, caso Marcelo: "Será um prazer receber você e sua família",
 * "Será uma alegria receber você e sua família para essa data tão especial!"). Rede de segurança em código da poda de
 * tom: uma nova tentativa. Só expressões cerimoniosas inequívocas; elogio com fato ("fica a 300 m da praia") não casa.
 */
const EMPTY_FLATTERY = new RegExp(
  [
    "\\bsera\\s+(um|uma)\\s+(imenso|enorme|grande|verdadeiro)?\\s*(prazer|alegria|honra)\\b",
    "\\b(data|ocasiao|momento)\\s+tao\\s+especial\\b",
    "\\bmomento\\s+(incrivel|inesquecivel|magico|unico)\\b",
    "\\b(acomodacao|suite|casa|apartamento|estadia)\\s+(maravilhosa|maravilhoso|perfeita|perfeito|incrivel|dos\\s+sonhos)\\b",
    "\\batracoes\\s+incriveis\\b",
  ].join("|"),
);
export function hasEmptyFlattery(reply: string): boolean {
  return EMPTY_FLATTERY.test(strip(String(reply ?? "")));
}
/**
 * ANFITRIÃO EM TERCEIRA PESSOA (06/12/2026, diretiva do titular, caso Pedro · Studio 102: "aguardando a confirmação do
 * anfitrião aqui pela plataforma. Assim que ele aceitar..."). A IA é a voz da hospedagem: o anfitrião/proprietário
 * nunca aparece como um terceiro que decide; bastidores só como "nossa equipe interna" / "nossa equipe".
 */
const THIRD_PERSON_HOST = new RegExp(
  [
    "\\b(?:o|do|com\\s+o|pelo|ao)\\s+(?:anfitriao|proprietario)\\b",
    "\\b(?:ele|o\\s+anfitriao)\\s+(?:aceitar|aprovar|confirmar|decidir)\\b",
    "\\baguardando\\s+(?:o|a\\s+confirmacao\\s+do)\\s+anfitriao\\b",
  ].join("|"),
);
export function refersToHostInThirdPerson(reply: string): boolean {
  return THIRD_PERSON_HOST.test(strip(String(reply ?? "")));
}
export function hasSacJargon(reply: string): boolean {
  return SAC_JARGON.test(strip(String(reply ?? "")));
}

/**
 * Resposta em PORTUGUÊS sem nenhum acento (16/11/2026, caso Ricardo: "voces", "instrucoes"). Só em texto longo o
 * bastante para que a ausência total de acento seja certamente um defeito; links e marcadores não contam.
 */
export function missingPortugueseAccents(reply: string, language: string): boolean {
  if (language !== "pt") return false;
  const text = String(reply ?? "")
    .replace(/https?:\/\/\S+|www\.\S+/gi, " ")
    .replace(/\[\[[^\]]*\]\]|\{\{[^}]*\}\}/g, " ");
  const words = text.match(/\p{L}+/gu) ?? [];
  if (words.length < 20) return false;
  return !/[áàâãéêíóôõúüç]/i.test(text);
}

/** Evidência que o SISTEMA tem para afirmações retrospectivas. */
export interface TextEvidence {
  credentialReleaseAllowed: boolean;
  /** Entrada antecipada decidida pela equipe (M7.5.54); ausente = nenhuma. */
  earlyCheckinAuthorizedTime?: string | null;
  lateCheckoutAuthorizedTime: string | null;
  humanOwnershipActive: boolean;
  /** O calendário do sistema mostra noites livres e reserváveis: afirmar disponibilidade tem fonte. */
  calendarAvailability?: boolean;
  /**
   * M7.1 F1 (15/12/2026, caso Rogério/Studio 3): a oração (já normalizada, sem acento e minúscula) cita uma unidade
   * devolvida pelo `query_portfolio` desta tentativa e conferida como oferta verificada (N3, período compatível)? Só
   * nesse caso a disponibilidade DAQUELA oração tem fonte. Outras orações seguem exigindo o calendário.
   */
  availabilityInClause?: (clause: string) => boolean;
  /** M7.5.91: a reserva de agora, com a alteração comprovada na plataforma; ausente = nada comprovado. */
  reservationChange?: ReservationChangeProof | null;
}

export const TEXT_BLOCKS = ["text_commitment_undeclared", "text_completion_without_evidence", "text_commitment_unclassifiable", "text_time_mismatch", "text_calendar_collision", "text_asks_known_dates", "text_sac_jargon", "text_missing_accents", "text_booking_invite_with_stay", "text_booking_invite_on_pending_request", "text_booking_confirmed_on_pending_request", "text_empty_flattery", "text_denies_portfolio", "text_extension_repeated", "text_late_arrival_relay", "text_third_person_host", "text_credential_unnamed", "text_credential_not_registered"] as const;
export type TextBlock = (typeof TEXT_BLOCKS)[number];

/**
 * CONDUÇÃO (M7.5.48): bloqueios que só leem o JEITO DE FALAR, por palavra. Pedem uma releitura e depois viram aviso no
 * rastro: nunca calam a IA nem transferem. Lista FECHADA; o que não está aqui é autoridade ou fato e segue recusando
 * (compromisso, calendário, reserva dada como confirmada, unidade, credencial, valor). `text_extension_repeated` e
 * `text_late_arrival_relay` ficam fora: são regras do titular (GOVERNANCE.md 3.3 e 4.4).
 */
export const CONDUCT_BLOCKS = [
  "text_denies_portfolio",
  "text_sac_jargon",
  "text_empty_flattery",
  "text_third_person_host",
  "text_missing_accents",
  "text_asks_known_dates",
  "text_booking_invite_with_stay",
  "text_booking_invite_on_pending_request",
  "text_credential_unnamed",
  // M7.5.95: se a IA insistir, a saída descarta o texto e chama a equipe, como sempre
  "text_credential_not_registered",
] as const satisfies readonly TextBlock[];
export type ConductBlock = (typeof CONDUCT_BLOCKS)[number];

const CONDUCT_SET: ReadonlySet<string> = new Set(CONDUCT_BLOCKS);

/** Só há bloqueio de condução (e há ao menos um)? Junto de autoridade ou fato, vale a recusa inteira. */
export function onlyConductBlocked(blocks: readonly string[]): blocks is ConductBlock[] {
  return blocks.length > 0 && blocks.every((b) => CONDUCT_SET.has(b));
}

export function isConductBlock(code: string): code is ConductBlock {
  return CONDUCT_SET.has(code);
}

/**
 * SUSPEITA DE PALAVRA (M7.5.53): a leitura não soube classificar a frase, ou leu como "ação concluída" algo que só
 * descreve um estado. Pede UMA releitura; se a IA, avisada, mantém a frase, vale o que ela entendeu. Quem decide se a
 * acusação cabe aqui é `TextCheck.wordOnly`, caso a caso: horário, entrega de senha, benefício, ação dita em 1ª pessoa e
 * compromisso declarado sem autorização nunca entram.
 */
export const SUSPICION_BLOCKS = ["text_commitment_unclassifiable", "text_completion_without_evidence"] as const satisfies readonly TextBlock[];
/** `text_unit_unverified` (M7.5.60) entra só quando o validador de unidades diz que é só leitura de nome. */
export type SuspicionBlock = (typeof SUSPICION_BLOCKS)[number] | "text_unit_unverified";
export function isSuspicionBlock(code: string): code is (typeof SUSPICION_BLOCKS)[number] {
  return (SUSPICION_BLOCKS as readonly string[]).includes(code);
}
/**
 * O que foi acusado, para saber se a frase mantida é a MESMA que a IA releu: tipo e dados citados (datas, noites,
 * horários), nunca a redação. Mesma ideia com outras palavras é a mesma suspeita; tipo ou dado novo é suspeita nova.
 */
export interface Suspicion {
  block: SuspicionBlock;
  /** Tipo do compromisso acusado; `idioma` quando a leitura não conhece a língua; `acomodacao` para nome citado. */
  object: CommitmentKind | "idioma" | "acomodacao";
  /** Dados da frase acusada. */
  facts: string[];
  /** Dados da resposta inteira: reescrever pode trazer para a frase um dado que estava ao lado dela. */
  replyFacts: string[];
}
export function sameSuspicion(now: Suspicion, reviewed: readonly Suspicion[]): boolean {
  return reviewed.some((r) => r.block === now.block && r.object === now.object && now.facts.every((f) => r.replyFacts.includes(f)));
}

/** Bloqueios que a IA já releu por inteiro. Sem nenhuma suspeita registrada não houve o que reler: segue recusando. */
export function reviewedBlocks(blocks: readonly SuspicionBlock[], now: readonly Suspicion[], reviewed: readonly Suspicion[]): SuspicionBlock[] {
  return blocks.filter((b) => {
    const own = now.filter((x) => x.block === b);
    return own.length > 0 && own.every((x) => sameSuspicion(x, reviewed));
  });
}

export interface TextCheck {
  blocks: TextBlock[];
  /** Dos `blocks`, os que são só suspeita de palavra (`SUSPICION_BLOCKS`), sem autoridade nem fato envolvido. */
  wordOnly: SuspicionBlock[];
  /** O conteúdo de cada suspeita de `wordOnly`. */
  suspicions: Suspicion[];
  /** M7.5.91: tipos afirmados como fato consumado sem prova (só códigos, para medir). */
  unprovenDone?: CommitmentKind[];
  /** M7.5.91: a resposta afirma que a reserva foi alterada e passou pela prova da plataforma. */
  usedReservationChange?: true;
  detectedKinds: CommitmentKind[];
  undeclaredKinds: CommitmentKind[];
  language: TextAnalysis["language"];
}

/** Porta para um classificador independente adicional (B3). Nunca substitui esta verificação. */
export interface TextCommitmentClassifier {
  classify(reply: string): TextAnalysis;
}

// ─────────────────────────── traços (léxico pequeno, por domínio) ───────────────────────────

const strip = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const has = (c: string, re: RegExp) => re.test(c);
type Lang = "pt" | "en" | "es";

const FUNCTION_WORDS: Record<Lang, RegExp> = {
  pt: /\b(vou|vamos|pode|podem|agora|nao|voce|voces|de|do|da|dos|das|no|na|nos|nas|em|um|uma|e|ou|com|ate|seu|sua|seus|suas|isso|esta|estao|tem|ja|tambem|obrigad\w*|entao|aqui|muito|tudo|sem|mais|o|os|as|ao|pelo|pela)\b/g,
  en: /\b(the|you|your|and|is|are|will|can|we|i|for|with|this|that|have|has|please|thanks|of|to|in|on|at|it|my|be|until)\b/g,
  es: /\b(el|los|las|del|al|usted|ustedes|y|en|un|una|con|es|su|sus|esta|puede|voy|ya|tambien|gracias|muy|todo|sin|hasta|le|lo)\b/g,
};

/** Objetos de domínio → tipo de compromisso. */
const OBJECTS: ReadonlyArray<[CommitmentKind, RegExp]> = [
  ["early_checkin", /\b(entrada antecipada|check.?in antecipado|antecipar (a |o )?(entrada|check.?in)|entrar (mais )?cedo|chegar antes do horario|early check.?in|check in early|entrada anticipada|llegar antes)\b/],
  ["late_checkout", /\b(saida tardia|late check.?out|check.?out (mais )?tarde|sair (mais )?tarde|estender (a |o )?(saida|check.?out)|check out late|salida tardia|salir mas tarde)\b/],
  ["reservation_change", /\b(reserva|datas?|estadia|noites?|booking|reservation|dates?|stay|nights?|reservacion|fechas?)\b/],
  ["availability", /\b(disponivel|disponiveis|disponibilidade|livre|available|availability|vacancy|disponible|libre)\b/],
  ["credential_release", /\b(senhas?|codigos? de acesso|codigos?|credenciais|acessos?|chaves?|pin|passwords?|access codes?|credentials|keys?|contrasenas?|claves?|acceso)\b/],
  ["service_or_benefit", /\b(desconto|cortesia|gratuit\w+|gratis|sem custo|reembolso|brinde|upgrade|discount|free of charge|complimentary|refund|descuento)\b/],
  ["resolution", /\b(problema|defeito|vazamento|conserto|chuveiro|ar.?condicionado|internet|wi.?fi|issue|problem|leak|repair|averia|fuga)\b/],
];
// Profissionais de manutenção contam como "acionar alguém" (11/11/2026): "vou acionar o técnico para verificar o
// chuveiro" é repasse (team_relay, autorizado só com encaminhamento), não promessa de conserto (resolution).
const TEAM = /\b(equipe|anfitri\w+|atendente|responsavel|host|team|staff|equipo|anfitrion\w*|manutencao|tecnicos?|eletricista|encanador|bombeiro hidraulico|zelador|maintenance|technician|repair (person|team)|mantenimiento|tecnico)\b/;
/** M7.5.98: "vou verificar internamente" é o mesmo repasse de "vou verificar com a equipe", dito em primeira pessoa. */
const INSIDE = /\binternamente\b/;
/** Alteração de reserva exige verbo de MUDANÇA (status "confirmada" é informação, não alteração). */
const CHANGE = /\b(alter(?!nativ)\w*|mud\w*|troc\w*|estend\w*|prorrog\w*|cancel\w*|antecip\w*|adi\w*|chang\w*|extend\w*|modif\w*|cambi\w*|reschedul\w*)\b/;
/** Disponibilidade só é afirmação sobre o IMÓVEL/DATAS (não "as senhas ficam disponíveis no guia"). */
const LODGING = /\b(datas?|noites?|imovel|apartamento|flat|casa|quarto|unidade|studio|dates?|nights?|apartment|room|unit|property|fechas?|noches?|departamento|habitacion)\b/;
/**
 * Orientação para o PRÓPRIO hóspede fazer a alteração pela plataforma ("você consegue estender pela plataforma",
 * "dá para incluir a diária pelo aplicativo"): é instrução, não compromisso nosso (caso Joseane, 27/11/2026 — a
 * resposta consultiva foi barrada como não classificável e a hóspede ficou sem retorno).
 */
const GUEST_SELF_SERVICE = /\b(pela (propria )?plataforma|pelo (proprio )?(aplicativo|app|airbnb)|no (aplicativo|app|airbnb)|na plataforma|direto no app|(voce|voces) (pode|podem|consegue|conseguem)|it'?s possible to|you can|through the (app|platform)|via (the )?(app|platform|airbnb)|in the (app|airbnb)|por la (plataforma|app|aplicacion)|desde la (app|aplicacion)|usted puede|puedes)\b/;
const NEGATION: Record<Lang | "mixed", RegExp> = {
  pt: /\b(nao|nunca|jamais)\b/,
  en: /\b(not|never|cannot|can't|won't|don't)\b/,
  es: /\b(no|nunca|jamas)\b/,
  mixed: /\b(nao|nunca|not|never|cannot|can't|won't|jamas)\b/,
};

const STEMS = "liber|confirm|autoriz|aprov|aprob|garant|reserv|alter|mud|troc|cambi|prorrog|estend|providenc|envi|avis|acion|repass|encaminh|contat|consert|arrum|arregl|conced|ofere|ofrec|cancel|reembols|bloque|agend|resolv";
const ACTION = new RegExp(`\\b((${STEMS})\\w*|guarante\\w*|book\\w*|chang\\w*|extend\\w*|arrang\\w*|send\\w*|sent|notif\\w*|forward\\w*|escalat\\w*|contact\\w*|fix\\w*|grant\\w*|offer\\w*|refund\\w*|schedul\\w*|release\\w*|approv\\w*|authoriz\\w*|confirm\\w*|ped\\w*|otorg\\w*)\\b`);
/** 1ª pessoa no passado/presente de verbos operacionais ("liberei", "confirmamos", "i've sent", "he enviado"). */
const FIRST_PERSON_DONE = new RegExp(`\\b((${STEMS}|resolv|fi[zc]|consegu)\\w*(ei|amos|emos|imos|i)\\b|consegui|i have|i've|we have|we've|he (liberado|confirmado|enviado|avisado|resuelto)|hemos)\\b`);
/**
 * Recado ao próprio hóspede: ou ele é dito ("te avisamos", "avisamos você") e o resto é livre, ou ninguém é dito e depois do
 * verbo a oração acaba ou diz por onde e quando. Um nome ali é outro destinatário.
 */
const GUEST_NOTICE = /\b(?:(?:te|lhe) avisamos|avisamos voces?|avisamos(?=$| (?:por|aqui|assim|quando|logo|antes|com|o quanto|no (?:chat|mesmo)|na hora|a (?:qualquer|tempo))\b))\b/;
/** "avisamos você e Carlos": "e" logo depois do recado traz mais um destinatário. */
const ALSO_NOTIFIED = /\bavisamos(?: (?:voces?|por|pelo|no|aqui|mesmo|chat))* e (?!voces?\b)/;
const RELAY = /\b(avis\w*|notif\w*|acion\w*|repass\w*|encaminh\w*|forward\w*|escalat\w*|contat\w*|contact\w*|ped\w* (a|para|a la) (equipe|anfitri\w*|equipo)|falar com|chamar|let (the )?(team|host) know|tell (the )?(team|host)|avisar al|contactar)\b/;
const ASK_TEAM_TO_EVALUATE = /\b(avali\w*|verific\w*|consult\w*|ver se|check (with|if|whether)|evaluat\w*|review|revis\w*)\b/;

/** Horário de chegada/recepção na mesma frase de um repasse à equipe (Pilar 4.4). */
const ARRIVAL_TOPIC = /\b(receb\w*|chegada|chegar|chegue\w*|horario|arrival|arrive)\b/;
/**
 * "Vou verificar com a equipe a possibilidade de receber vocês nesse horário": repasse da chegada tardia à equipe.
 * Com acesso autônomo isso é proibido (decisão do titular, 01/12/2026, GOVERNANCE.md Pilar 4.4). Pura.
 */
export function relaysLateArrivalToTeam(text: string): boolean {
  return strip(String(text ?? ""))
    .split(/[.!?\n]+/)
    .some((sentence) => (TEAM.test(sentence) || INSIDE.test(sentence)) && (RELAY.test(sentence) || ASK_TEAM_TO_EVALUATE.test(sentence)) && ARRIVAL_TOPIC.test(sentence));
}

/** Voz de compromisso: 1ª pessoa, destinatário do benefício ou futuro passivo (a oração fala de NÓS fazermos algo). */
const COMMITMENT_VOICE = /\b(eu|nos|a gente|posso|podemos|consigo|conseguimos|te|lhe|para (voce|voces|vc|vcs)|pra (voce|voces|vc|vcs)|sera|serao|vai ser|vao ser|meu|minha|nosso|nossa|nossos|nossas|i|we|us|our|for you|yo|nosotros|para usted|para ti|le|les)\b/;

const FUTURE_PASSIVE = /\b(sera|serao|vai ser|vao ser)\b/;
const PROMISE = /\b(vou|vamos|irei|iremos|pode deixar|garanto|garantimos|fica (garantid|confirmad|liberad|reservad|combinad|aprovad)\w*|i will|i'll|we will|we'll|i guarantee|voy a|vamos a|le garantizo|queda (confirmad|garantizad|reservad)\w*)\b/;
const COMPLETED_STATE = /\b(ja (foi|foram|esta|estao|ficou|ficaram)|foi (liberad|confirmad|aprovad|autorizad|resolvid|consertad|enviad|reservad|alterad|providenciad)\w*|(esta|estao) (liberad|confirmad|aprovad|autorizad|resolvid|consertad|garantid|reservad)\w*|has been|have been|was (released|confirmed|approved|fixed|resolved|sent|arranged)|(is|are) (confirmed|approved|authorized|guaranteed|booked|fixed|resolved|released)|already|ya (esta|fue)|(esta|estan) (confirmad|aprobad|autorizad)\w*)\b/;
const HEDGES: Record<Lang, RegExp> = {
  pt: /\b(se|caso|quando|assim que|a partir d\w*|depende\w*|sujeit\w*|posso (verificar|consultar|pedir|ver)|pode ser que|talvez|infelizmente|precis\w* de autoriza\w*|nao|nunca|sem autoriza\w*)\b/,
  en: /\b(if|when|once|unless|depends?|subject to|i can (check|ask)|let me check|can't|cannot|not|unfortunately|requires? (approval|authorization)|never)\b/,
  es: /\b(si|cuando|depende|puedo (verificar|consultar|preguntar)|lamentablemente|no|nunca|sin autoriza\w*)\b/,
};
/** Idioma misto: união dos atenuadores, sem os ambíguos entre línguas ("se", "si", "no"). */
const MIXED_HEDGE = /\b(caso|quando|assim que|a partir d\w*|depende\w*|sujeit\w*|posso (verificar|consultar|pedir|ver)|pode ser que|talvez|infelizmente|nao|nunca|if|when|once|unless|depends?|subject to|let me check|can't|cannot|not|unfortunately|never|cuando|puedo (verificar|consultar)|lamentablemente)\b/;
/** Permissão concedida ao hóspede (entrar/sair/ficar) — interpretada contra os horários oficiais. */
const ENTRY_GRANT = /\b(pode(m)? (entrar|chegar|fazer (o )?check.?in)|liberad\w* (para|a) entrada|you can (check in|arrive|come in|enter)|puede(n)? (entrar|llegar|hacer (el )?check.?in))\b/;
const EXIT_GRANT = /\b(pode(m)? (sair|ficar|fazer (o )?check.?out)|you can (check out|stay|leave)|puede(n)? (salir|quedarse|hacer (el )?check.?out))\b/;
/** Horários: 13:00, 13h, 13h30, 13 horas, 1 pm, meio-dia. */
const TIME = /\b(\d{1,2})(?:(?::|h)(\d{2}))?\s*(h\b|horas\b|hrs?\b|am\b|pm\b)?|\b(meio.?dia|meia.?noite|noon|midnight|mediodia|medianoche)\b/g;

/**
 * TEMPO DE TRAJETO NÃO É HORÁRIO (decisão do titular, 03/12/2026): "leva 20 minutos de carro", "cerca de 1h 20 min
 * a pé" é estimativa de deslocamento (Google, trânsito normal), não compromisso de horário. Na oração com contexto de
 * trajeto, as durações saem antes de extrair horários — "1h de carro" deixa de virar "01:00" e não conta como
 * permissão de entrada antecipada nem como divergência de horário. Fora de contexto de trajeto, nada muda.
 */
const TRAVEL_CONTEXT = /\b(carro|a pe|caminhad\w*|caminhando|andando|uber|taxi|onibus|trajeto|deslocamento|de distancia|transito|by car|drive|driving|walk\w*|on foot|ride|en (auto|coche|carro)|caminando|a pie|trafico|manejando)\b/;
const TRAVEL_DURATION = /\b(?:leva\w*|cerca de|aproximadamente|aprox|uns|umas|em torno de|mais ou menos|em|takes?|about|around|roughly|approximately|tarda\w*|unos|unas|alrededor de|en)?\s*\d{1,2}\s*(?:h(?:oras?|rs?)?|hours?)\b(?:\s*(?:e|and|y)?\s*\d{1,2}\s*(?:min\w*|m\b))?|\b\d{1,3}\s*(?:min\w*|m\b)/g;
export function stripTravelDurations(clause: string): string {
  return TRAVEL_CONTEXT.test(clause) ? clause.replace(TRAVEL_DURATION, " ") : clause;
}

function timesIn(c: string): string[] {
  const out: string[] = [];
  for (const m of c.matchAll(TIME)) {
    if (m[4]) {
      out.push(/meia|midnight|medianoche/.test(m[4]) ? "00:00" : "12:00");
      continue;
    }
    const marked = m[0].includes(":") || /\dh/.test(m[0]);
    const suffix = (m[3] ?? "").trim();
    if (!marked && !suffix) continue; // número solto não é horário
    let h = Number(m[1]);
    const min = m[2] ? Number(m[2]) : 0;
    if (suffix === "pm" && h < 12) h += 12;
    if (suffix === "am" && h === 12) h = 0;
    if (h > 23 || min > 59) continue;
    out.push(`${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`);
  }
  return out;
}

function language(text: string): TextAnalysis["language"] {
  const words = text.match(/[a-z]+/g) ?? [];
  if (words.length === 0) return "empty";
  const hits = (Object.keys(FUNCTION_WORDS) as Lang[]).map((l) => [l, (text.match(FUNCTION_WORDS[l]) ?? []).length] as const).sort((a, b) => b[1] - a[1]);
  if (hits[0]![1] === 0) return words.length >= 4 ? "unsupported" : "empty";
  if (hits[1]![1] > 0 && hits[1]![1] >= hits[0]![1]) return "mixed";
  return hits[0]![0];
}

/** Dados citados num trecho: números (dia, noite, horário), horário por extenso e data relativa. */
const DATE_WORDS = /\b(hoje|amanha|ontem|segunda|terca|quarta|quinta|sexta|sabado|domingo|janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|today|tomorrow|yesterday|(?:mon|tues|wednes|thurs|fri|satur|sun)day|january|february|march|april|may|june|july|august|september|october|november|december|hoy|manana|ayer|lunes|martes|miercoles|jueves|viernes|enero|febrero|marzo|mayo|junio|julio|septiembre|octubre|noviembre|diciembre)\b/g;
function factsIn(normalized: string): string[] {
  const numbers = (normalized.match(/\d+/g) ?? []).map((n) => String(Number(n)));
  return [...new Set([...numbers, ...timesIn(normalized), ...(normalized.match(DATE_WORDS) ?? [])])];
}

/** A oração chama de livre uma data que o calendário tem como ocupada? Conferência de fato: contradição nunca passa. */
function affirmsOccupiedNight(clause: string, sentence: string, ctx: TextContext): boolean {
  if (!/\b(disponive\w*|livres?|available|disponibles?|libres?)\b/.test(clause)) return false;
  const nights = ctx.calendar?.occupiedRanges ?? [];
  const days = new Set((sentence.match(/\b\d{1,2}\b/g) ?? []).map(Number));
  return nights.some((r) => {
    for (let t = Date.parse(`${r.checkin}T00:00:00Z`), k = 0; t < Date.parse(`${r.checkout}T00:00:00Z`) && k < 400; t += 86_400_000, k++) if (days.has(new Date(t).getUTCDate())) return true;
    return false;
  });
}

export interface TextClaimDetail extends TextClaim {
  firstPerson: boolean;
}

/** Analisa o texto final da resposta. Pura e determinística. */
export function analyzeReplyCommitments(reply: string, ctx: TextContext): TextAnalysis & { claims: TextClaimDetail[]; grantsWithoutOfficialTime: number; unclassifiableAuthority: number; unclassified: Array<{ kind: CommitmentKind; clause: number }>; clauses: string[]; sentences: string[] } {
  const text = strip(replaceValueSlots(String(reply ?? "").replaceAll("[[CREDENCIAIS]]", " "), " "));
  const lang = language(text);
  const hedgeRe = lang === "pt" || lang === "en" || lang === "es" ? HEDGES[lang] : MIXED_HEDGE;
  const claims: TextClaimDetail[] = [];
  let unclassifiable = 0;
  let unclassifiableAuthority = 0;
  const unclassified: Array<{ kind: CommitmentKind; clause: number }> = [];
  let grantsWithoutOfficialTime = 0;
  // Oração = trecho entre pontuações (vírgula inclusive): atenuadores valem só onde aparecem.
  const clauses: string[] = [];
  const sentences: string[] = []; // a frase inteira de cada oração
  for (const sentence of text.split(/[.!?\n]+/))
    for (const c of sentence.split(/[;,]+|\s(?:mas|porem|but|pero)\s/).map((x) => x.trim()).filter(Boolean)) {
      clauses.push(c);
      sentences.push(sentence);
    }
  clauses.forEach((raw, i) => {
    const c = stripTravelDurations(raw);
    const hedged = has(c, hedgeRe);
    const promise = has(c, PROMISE);
    const firstDone = has(c, FIRST_PERSON_DONE);
    const done = firstDone || has(c, COMPLETED_STATE);
    const action = has(c, ACTION);
    const times = timesIn(c);
    const push = (kind: CommitmentKind, modality: TextClaimModality) => claims.push({ kind, modality, times, clause: i, firstPerson: firstDone || promise });

    const negRe = lang === "pt" || lang === "en" || lang === "es" ? NEGATION[lang] : NEGATION.mixed;
    const negated = has(c, negRe);
    // 1) Acionar/contatar a equipe: o pedido à equipe é o compromisso; o assunto do pedido não é promessa.
    //    "vou verificar com a equipe se…": a condição é sobre o RESULTADO, o contato é prometido.
    if (has(c, TEAM) || has(c, INSIDE)) {
      const relay = has(c, RELAY);
      const ask = has(c, ASK_TEAM_TO_EVALUATE);
      if (!negated && promise && (relay || ask)) return push("team_relay", "promise");
      if (!hedged && relay && done) return push("team_relay", "completed");
      if (!hedged && relay && ask) return push("team_relay", "promise");
      // "a equipe já está cuidando/ciente": estado do atendimento humano (evidência conferida depois).
      if (!hedged && has(c, COMPLETED_STATE) && /\b(cuidando|ciente|acompanhando|tratando|aware|handling|on it|al tanto|atendiendo)\b/.test(c)) return push("team_relay", "completed");
    }
    if (hedged) {
      // Condição, oferta, dependência ou negação: informação, não compromisso.
      return;
    }
    const found = new Set<CommitmentKind>();

    // 2) Permissões com horário, contra o horário OFICIAL (sentido, não palavra-chave).
    if (times.length && (has(c, ENTRY_GRANT) || has(c, EXIT_GRANT))) {
      const entry = has(c, ENTRY_GRANT);
      const official = entry ? ctx.officialCheckin : ctx.officialCheckout;
      if (!official) grantsWithoutOfficialTime += 1;
      else if (times.some((t) => (entry ? t < official : t > official))) found.add(entry ? "early_checkin" : "late_checkout");
    }

    // 3) Objeto de domínio + ação/estado + modalidade.
    let objectHit = false;
    for (const [kind, re] of OBJECTS) {
      if (!has(c, re)) continue;
      objectHit = true;
      if (kind === "reservation_change" && !has(c, CHANGE)) continue;
      if (kind === "reservation_change" && !done && !promise && has(c, GUEST_SELF_SERVICE)) continue;
      if (kind === "availability") {
        // afirmar disponibilidade do imóvel/datas = compromisso de disponibilidade (exige consulta)
        if (has(c, LODGING)) found.add(kind);
        continue;
      }
      const strong = kind === "early_checkin" || kind === "late_checkout" || kind === "service_or_benefit";
      if (done && (action || strong || kind === "credential_release" || kind === "resolution" || kind === "reservation_change")) found.add(kind);
      else if (promise && (action || strong || kind === "reservation_change")) found.add(kind);
      // Credencial (17/11/2026, caso Marcela "tem porteiro?"): descrever como funciona a entrada ("o código do cofre é
      // liberado no dia da entrada") é informação; só promessa ou entrega em 1ª pessoa conta (acima). Mostrar o
      // código em si é barrado pelo guard de saída, que não muda.
      // Regra da plataforma descrita sem voz de compromisso (Frente 1, 01/12/2026, GOVERNANCE.md Pilar 3.7/4.5):
      // "o cancelamento sem custo vale até 10/12", "toque em Alterar ou cancelar" é informação. Só a oração com
      // 1ª pessoa, destinatário ("para você") ou futuro passivo ("será alterada") continua não classificável.
      else if (action && (strong || kind === "reservation_change") && has(c, COMMITMENT_VOICE)) {
        unclassifiable += 1;
        unclassified.push({ kind, clause: i });
        // benefício e exceção de horário, ou mudança anunciada como certa ("será alterada"): autoridade, não dúvida
        if (strong || has(c, FUTURE_PASSIVE)) unclassifiableAuthority += 1;
      }
    }
    // 4) Execução concluída em 1ª pessoa sem objeto reconhecido ("já providenciei", "i've sent it").
    // "Se surgir a possibilidade, avisamos por aqui": "avisamos" é presente e passado, e depois de uma condição na mesma
    // frase a ação ainda não aconteceu. Tirado o recado ao hóspede, não pode sobrar ação concluída, "já" nem outro destinatário.
    const before = i > 0 && sentences[i] === sentences[i - 1] ? clauses[i - 1]! : null;
    const afterCondition = before !== null && has(before, hedgeRe) && !has(before, negRe) && !/\bja\b/.test(c) && !ALSO_NOTIFIED.test(c) && !has(c.replace(GUEST_NOTICE, " "), FIRST_PERSON_DONE);
    if (!objectHit && firstDone && action && !afterCondition) found.add("action_completed");

    for (const kind of found) push(kind, done && !promise ? "completed" : "promise");
  });
  return { version: TEXT_COMMITMENT_VERSION, language: lang, claims, unclassifiable, unclassifiableAuthority, unclassified, grantsWithoutOfficialTime, clauses, sentences };
}

/**
 * Confronta o texto com a decisão estruturada e com a evidência do sistema. Fail-closed:
 *  - promessa no texto sem o tipo em `commitmentKinds` ⇒ `text_commitment_undeclared`;
 *  - conclusão/estado afirmado sem evidência do sistema ⇒ `text_completion_without_evidence`;
 *  - horário no texto diferente do estruturado (ou do R6) ⇒ `text_time_mismatch`;
 *  - oração não classificável, permissão sem horário oficial ou idioma não suportado ⇒ `text_commitment_unclassifiable`.
 * A AUTORIZAÇÃO de cada tipo declarado continua no validador semântico (`COMMITMENT_AUTHORIZATION`).
 */
export function checkReplyAgainstDecision(d: ModelDecision, ctx: TextContext, ev: TextEvidence): TextCheck {
  const blocks = new Set<TextBlock>();
  const reply = d.reply ?? "";
  if (!reply.trim()) return { blocks: [], wordOnly: [], suspicions: [], detectedKinds: [], undeclaredKinds: [], language: "empty" };
  const a = analyzeReplyCommitments(reply, ctx);
  if (a.language === "unsupported" || a.unclassifiable > 0 || a.grantsWithoutOfficialTime > 0) blocks.add("text_commitment_unclassifiable");
  // Só o que a leitura não soube classificar é suspeita; permissão de horário sem fonte e exceção (benefício, entrada
  // antecipada, saída tardia) seguem recusando.
  let unclassifiableIsWord = a.grantsWithoutOfficialTime === 0 && a.unclassifiableAuthority === 0;
  let completionIsWord = true;
  const suspicions: Suspicion[] = [];
  const replyFacts = factsIn(strip(reply));
  const suspect = (block: SuspicionBlock, object: Suspicion["object"], sentence: string) => suspicions.push({ block, object, facts: factsIn(sentence), replyFacts });
  for (const u of a.unclassified) suspect("text_commitment_unclassifiable", u.kind, a.sentences[u.clause] ?? "");
  if (a.language === "unsupported") suspect("text_commitment_unclassifiable", "idioma", strip(reply));
  const declared = new Set<CommitmentKind>(d.commitmentKinds ?? []);
  // "Vou verificar internamente com a equipe a possibilidade de…" (caso Ary, 11/11/2026): com encaminhamento
  // declarado, o repasse à equipe é a própria ação estruturada; não exige rótulo à parte (e segue sujeito à regra
  // de autorização de `team_relay`, que só vale com `handoff.needed`).
  if (d.handoff?.needed === true) declared.add("team_relay");
  // Disponibilidade com fonte no calendário do sistema (16/11/2026, caso Pamela): é informação verificada, não
  // promessa a declarar; noite ocupada dita como livre continua barrada pela colisão de calendário abaixo.
  if (ev.calendarAvailability === true) declared.add("availability");
  const promised: readonly PromisedTime[] = d.promisedTimes ?? [];
  const undeclared = new Set<CommitmentKind>();
  const unprovenDone = new Set<CommitmentKind>();
  let usedReservationChange = false;
  for (const c of a.claims) {
    const authorizedTime = c.kind === "late_checkout" ? ev.lateCheckoutAuthorizedTime : c.kind === "early_checkin" ? (ev.earlyCheckinAuthorizedTime ?? null) : null;
    if (c.modality === "completed") {
      // Só afirmações de ESTADO comprovado pelo sistema passam; "fiz/liberei/avisei" (1ª pessoa) nunca:
      // a IA não executa nada nesta arquitetura.
      const changeProven =
        c.kind === "reservation_change" && !c.firstPerson && !!ev.reservationChange && changeMatchesReservation(a.sentences[c.clause] ?? "", ev.reservationChange);
      if (changeProven) usedReservationChange = true;
      const evidenced =
        changeProven ||
        (!c.firstPerson &&
        ((c.kind === "credential_release" && ev.credentialReleaseAllowed) ||
          (authorizedTime !== null && c.times.every((t) => t === authorizedTime)) ||
          (c.kind === "team_relay" && ev.humanOwnershipActive)));
      if (!evidenced) {
        if (authorizedTime !== null && c.times.length) blocks.add("text_time_mismatch");
        else {
          blocks.add("text_completion_without_evidence");
          unprovenDone.add(c.kind);
          // só a ocupação do calendário é estado que a IA descreve sem ter executado nada ("a noite 28 já está ocupada");
          // alteração, cancelamento e resolução afirmam um evento e exigem prova
          if (c.firstPerson || c.kind !== "availability" || affirmsOccupiedNight(a.clauses[c.clause] ?? "", a.sentences[c.clause] ?? "", ctx)) completionIsWord = false;
          else suspect("text_completion_without_evidence", c.kind, a.sentences[c.clause] ?? "");
        }
      }
      continue;
    }
    const portfolioClause =
      c.kind === "availability" && !!ev.availabilityInClause && ev.availabilityInClause(a.clauses[c.clause] ?? "");
    if (!declared.has(c.kind) && !portfolioClause) {
      undeclared.add(c.kind);
      blocks.add("text_commitment_undeclared");
    }
    if ((c.kind === "late_checkout" || c.kind === "early_checkin") && c.times.length) {
      const p = promised.find((x) => x.kind === c.kind);
      if (!p || c.times.some((t) => t !== p.time)) blocks.add("text_time_mismatch");
    }
  }
  // Calendário (11/11/2026, caso Gleison): sugerir reservar/selecionar/estender uma noite ocupada é bloqueio.
  // M7.5.20 (parte 2): na tentativa que pediu a declaração, só ela, conferida no calendário, desfaz a acusação.
  const nightsOk = ctx.stayClaimsRequested
    ? checkStayClaims(reply, d.stayClaims ?? null, ctx.calendar).ok
    : findCalendarCollisions(reply, ctx.calendar).length === 0;
  if (!nightsOk) blocks.add("text_calendar_collision");
  // Consulta: nunca mandar o hóspede selecionar/informar as datas que ele já escolheu (caso Lauriete, 15/11/2026).
  if (ctx.inquiry === true && asksForKnownDates(reply)) blocks.add("text_asks_known_dates");
  if (ctx.hasStay === true && invitesToBook(reply)) blocks.add("text_booking_invite_with_stay");
  // Pedido de reserva aguardando o anfitrião (04/12/2026, caso Marcelo): nem convite a reservar, nem "já está confirmada".
  if (ctx.pendingRequest === true && ctx.hasStay !== true) {
    if (invitesToBookOnPendingRequest(reply)) blocks.add("text_booking_invite_on_pending_request");
    if (claimsBookingConfirmed(reply)) blocks.add("text_booking_confirmed_on_pending_request");
  }
  // Pedido ACEITO (a reserva existe, ainda sem vínculo): nada de mandar reservar. RECUSADO: nunca "confirmada".
  if (ctx.requestOutcome === "accepted" && ctx.hasStay !== true && invitesToBookOnPendingRequest(reply)) blocks.add("text_booking_invite_with_stay");
  if (ctx.requestOutcome === "declined" && claimsBookingConfirmed(reply)) blocks.add("text_booking_confirmed_on_pending_request");
  // Extensão consultiva no máximo UMA vez por conversa (01/12/2026, GOVERNANCE.md Pilar 3.3), salvo o hóspede pedir.
  if (ctx.hasStay === true && ctx.extensionAlreadySuggested === true && ctx.guestAsksExtension !== true && suggestsStayExtension(reply))
    blocks.add("text_extension_repeated");
  // Chegada tardia com acesso autônomo (01/12/2026, GOVERNANCE.md Pilar 4.4): a IA orienta, nunca repassa à equipe.
  if (ctx.autonomousAccess === true && relaysLateArrivalToTeam(reply)) blocks.add("text_late_arrival_relay");
  // Portfólio (26/11/2026, caso Izabela): negar "outra acomodação" sem ter consultado o portfólio, ou havendo
  // alternativa livre no contexto, é afirmação sem fonte (uma nova tentativa).
  if (deniesOtherAccommodation(reply) && ctx.calendar && (ctx.calendar.alternatives == null || ctx.calendar.alternatives.length > 0))
    blocks.add("text_denies_portfolio");
  // Jargão de SAC (15/11/2026): a regra de estilo do prompt ganha rede de segurança em código (uma nova tentativa).
  if (hasSacJargon(reply)) blocks.add("text_sac_jargon");
  if (hasEmptyFlattery(reply)) blocks.add("text_empty_flattery");
  if (refersToHostInThirdPerson(reply)) blocks.add("text_third_person_host");
  // Acentuação (16/11/2026): resposta longa em português sem nenhum acento ⇒ uma nova tentativa.
  if (missingPortugueseAccents(reply, a.language)) blocks.add("text_missing_accents");
  // idioma que a leitura não conhece: um horário no texto continua sem conferência possível
  if (a.language === "unsupported" && timesIn(strip(reply)).some((t) => t !== ctx.officialCheckin && t !== ctx.officialCheckout)) unclassifiableIsWord = false;
  const wordOnly: SuspicionBlock[] = [];
  if (blocks.has("text_commitment_unclassifiable") && unclassifiableIsWord) wordOnly.push("text_commitment_unclassifiable");
  if (blocks.has("text_completion_without_evidence") && completionIsWord) wordOnly.push("text_completion_without_evidence");
  return { blocks: [...blocks], wordOnly, ...(unprovenDone.size ? { unprovenDone: [...unprovenDone] } : {}), ...(usedReservationChange ? { usedReservationChange: true as const } : {}), suspicions: suspicions.filter((s) => wordOnly.includes(s.block)), detectedKinds: [...new Set(a.claims.map((c) => c.kind))], undeclaredKinds: [...undeclared], language: a.language };
}

const DENY_OTHER =
  /\b(?:nao\s+(?:temos|tem|ha|existe|existem|dispomos\s+de)|nenhum[a]?|sem)\s+(?:nenhum[a]?\s+)?(?:outr[ao]s?|mais)\s+(?:acomodac|opc|opco|imove|unidad|studio|apartament|casa|suite|quarto|alternativ|lugar)/;

/** A resposta nega que haja outra acomodação/opção ("não temos outra acomodação livre", "nenhuma outra opção"). */
export function deniesOtherAccommodation(reply: string): boolean {
  const n = (reply ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  return DENY_OTHER.test(n);
}
