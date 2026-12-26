/**
 * DECISÃO HUMANA COM 1 CLIQUE (10/11/2026, mockup e SQL aprovados pelo titular) — parte PURA, compartilhada
 * entre servidor e tela. Nada aqui lê banco ou chama modelo.
 *
 * Fluxo: o hóspede pede uma exceção (late check-out, entrada antecipada, concessão operacional) → a IA NÃO
 * responde (sem frase de espera) → abre UMA decisão pendente (`guest_ai_human_decisions`) com pergunta curta e
 * 2–4 botões → a equipe clica → a ação oficial roda e a IA manda UMA resposta ao hóspede (salvo "Eu assumo").
 * Desde 15/11/2026 a decisão pendente cala a IA só naquele assunto: ela entra no contexto como chamado aberto e a
 * IA segue com o resto da conversa.
 */

export const DECISION_KINDS = [
  "late_checkout",
  "early_checkin",
  "operational_concession",
  "general_decision",
  // EXCEÇÃO REAL (02/12/2026, decisão do titular): só o que depende de julgamento do anfitrião e não tem resposta pela
  // regra (Pilares 3.7, 4.1 e 4.5 continuam autônomos)
  "guest_substitution",
  "cancellation_exception",
  "commercial_exception",
  // CONFIRMAÇÃO DE FATO (03/12/2026): dúvida física do imóvel que a IA não resolve sozinha; as respostas possíveis
  // viram os botões e a resposta escolhida volta ao hóspede e vira aprendizado do imóvel
  "fact_confirmation",
] as const;
export type DecisionKind = (typeof DECISION_KINDS)[number];

export type DecisionVariant = "primary" | "secondary" | "neutral" | "assume";
export type DecisionIntent = "approve" | "charge" | "decline" | "assume";

export interface DecisionOption {
  id: string;
  label: string;
  variant: DecisionVariant;
  ai_intent: DecisionIntent;
  /** Horário concedido (HH:MM), só na aprovação de late check-out / entrada antecipada com horário pedido. */
  time?: string;
  /** M7.5.54: o que o toque decide, os minutos contados do toque e o registro do servidor (`team-decision.ts`). */
  effect?: import("@/lib/team-decision").TeamEffect;
  inMinutes?: number;
  meta?: import("@/lib/team-decision").DecisionMeta;
}

export type DecisionStatus = "pending" | "decided" | "expired";
export type DecisionReplyStatus = "pending" | "sent" | "silent" | "error";

/** Linha como a tela a lê (projeção explícita). */
export interface HumanDecisionRow {
  id: string;
  property_id: string;
  conversation_id: string;
  trigger_message_id: string;
  kind: DecisionKind;
  question_text: string;
  options: DecisionOption[];
  status: DecisionStatus;
  decided_option_id: string | null;
  decided_by: string | null;
  decided_at: string | null;
  ai_reply_status: DecisionReplyStatus;
  ai_reply_message_id: string | null;
  created_at: string;
}

export const DECISION_COLUMNS =
  "id, property_id, conversation_id, trigger_message_id, kind, question_text, options, status, decided_option_id, decided_by, decided_at, ai_reply_status, ai_reply_message_id, created_at";

/** Nome curto do tipo, no cabeçalho do cartão. */
export const DECISION_KIND_LABEL: Record<DecisionKind, string> = {
  late_checkout: "Late check-out",
  early_checkin: "Entrada antecipada",
  operational_concession: "Concessão",
  general_decision: "Decisão",
  guest_substitution: "Troca de hóspede",
  cancellation_exception: "Exceção de cancelamento",
  commercial_exception: "Exceção comercial",
  fact_confirmation: "Confirmar detalhe",
};

/** Prefixo da pergunta da confirmação de fato (a tela mostra em negrito; a resposta ao hóspede usa só a pergunta). */
export const FACT_QUESTION_PREFIX = "**Confirmar detalhe**: ";
/** Pergunta crua de uma confirmação de fato (sem o prefixo nem negrito). */
export function factQuestionOf(questionText: string): string {
  return questionText.startsWith(FACT_QUESTION_PREFIX) ? questionText.slice(FACT_QUESTION_PREFIX.length).trim() : questionText.replace(/\*\*/g, "").trim();
}
/** Pedido de exceção declarado pelo modelo (`formalChangeRequests`) ⇒ tipo de decisão próprio. */
export const EXCEPTION_DECISION_KINDS = ["guest_substitution", "cancellation_exception", "commercial_exception"] as const;
export type ExceptionDecisionKind = (typeof EXCEPTION_DECISION_KINDS)[number];

/** Prefixo do motivo do chamado (a bolha mostra "Decisão pendente" em vez de "Precisa de atendimento"). */
export const DECISION_HANDOFF_PREFIX = "Decisão pendente";
export const isDecisionHandoffReason = (reason: string | null | undefined): boolean =>
  (reason ?? "").startsWith(DECISION_HANDOFF_PREFIX);

/**
 * Pedido formal declarado pelo modelo ⇒ tipo de decisão. Só exceções que a EQUIPE concede no dia a dia; datas,
 * hóspedes, preço e cancelamento dependem da plataforma e seguem o encaminhamento normal.
 */
export function decisionKindFromRequests(requests: readonly string[] | null | undefined): DecisionKind | null {
  const r = new Set(requests ?? []);
  if (r.has("late_checkout")) return "late_checkout";
  if (r.has("early_checkin")) return "early_checkin";
  for (const k of EXCEPTION_DECISION_KINDS) if (r.has(k)) return k;
  if (r.has("other_conditions")) return "operational_concession";
  return null;
}

/** A IA declarou saída tardia e entrada antecipada juntas ⇒ um cartão só, com os dois pedidos. */
export function declaresBothStayRequests(requests: readonly string[] | null | undefined): boolean {
  const r = new Set(requests ?? []);
  return r.has("late_checkout") && r.has("early_checkin");
}

/** "13:00" ⇒ "13h00"; "9:30" ⇒ "9h30" (texto da faixa de decisão e linha de registro). */
export function formatHourFull(hhmm: string | null | undefined): string {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm ?? "");
  if (!m) return hhmm ?? "";
  return `${Number(m[1])}h${m[2]}`;
}

/** "13:00" ⇒ "13h"; "13:30" ⇒ "13h30". */
export function formatHour(hhmm: string | null | undefined): string {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm ?? "");
  if (!m) return hhmm ?? "";
  return m[2] === "00" ? `${Number(m[1])}h` : `${Number(m[1])}h${m[2]}`;
}

/**
 * Botões da faixa de decisão (25/11/2026, mockup ATD-D09/M10): rótulos com iniciais maiúsculas, sem horário no
 * botão (o horário está no texto da faixa) e SEM "Eu Assumo a Conversa" visível — responder no campo já assume.
 * A opção `assume` continua nos dados porque é o registro interno de "a equipe respondeu por conta própria"
 * (`resolvePendingDecisionsOnHumanMessage`); a tela nunca a mostra.
 * O botão em DESTAQUE (`primary`) é sempre a opção que mais beneficia o anfitrião: com outro hóspede entrando
 * (saída tardia) ou saindo (entrada antecipada) no mesmo dia ⇒ "Recusar com Gentileza"; sem conflito ou sem
 * saber ⇒ "Cobrar Meia Diária". O destaque vem primeiro; os demais seguem na ordem Cobrar · Aprovar · Recusar.
 */
export function buildDecisionOptions(
  kind: DecisionKind,
  time: string | null,
  opts: { conflict?: boolean | null } = {},
): DecisionOption[] {
  const assume: DecisionOption = { id: "assume", label: "Eu Assumo a Conversa", variant: "assume", ai_intent: "assume" };
  if (kind === "late_checkout" || kind === "early_checkin") {
    const conflict = opts.conflict === true;
    const charge: DecisionOption = { id: "charge", label: "Cobrar Meia Diária", variant: conflict ? "secondary" : "primary", ai_intent: "charge" };
    const approve: DecisionOption = time
      ? { id: "approve", label: "Aprovar como Cortesia", variant: "secondary", ai_intent: "approve", time }
      : { id: "approve", label: "Aprovar como Cortesia", variant: "secondary", ai_intent: "approve" };
    const decline: DecisionOption = { id: "decline", label: "Recusar com Gentileza", variant: conflict ? "primary" : "secondary", ai_intent: "decline" };
    return conflict ? [decline, charge, approve, assume] : [charge, approve, decline, assume];
  }
  // "Orientar no app": a IA mostra ao hóspede o caminho oficial na plataforma, sem conceder nem recusar
  // (ai_intent "decline" para o banco; o id `guide` decide o texto da resposta)
  const guide: DecisionOption = { id: "guide", label: "Orientar no App da Plataforma", variant: "secondary", ai_intent: "decline" };
  const decline: DecisionOption = { id: "decline", label: "Recusar com Gentileza", variant: "secondary", ai_intent: "decline" };
  if (kind === "guest_substitution")
    return [{ id: "approve", label: "Aceitar Troca de Hóspede", variant: "primary", ai_intent: "approve" }, guide, decline, assume];
  // o destaque é o que mais protege o anfitrião: manter a regra
  if (kind === "cancellation_exception")
    return [{ id: "decline", label: "Manter a Regra da Plataforma", variant: "primary", ai_intent: "decline" }, { id: "approve", label: "Autorizar a Exceção", variant: "secondary", ai_intent: "approve" }, guide, assume];
  if (kind === "commercial_exception")
    return [{ id: "decline", label: "Manter as Condições do Anúncio", variant: "primary", ai_intent: "decline" }, { id: "approve", label: "Conceder a Exceção", variant: "secondary", ai_intent: "approve" }, assume];
  return [
    { id: "approve", label: "Aprovar", variant: "primary", ai_intent: "approve" },
    decline,
    assume,
  ];
}

/** Opções visíveis na faixa (sem a interna "assume"), com o destaque primeiro. */
export function visibleDecisionOptions(options: readonly DecisionOption[]): DecisionOption[] {
  const shown = options.filter((o) => o.ai_intent !== "assume");
  return [...shown.filter((o) => o.variant === "primary"), ...shown.filter((o) => o.variant !== "primary")];
}

/** Gerúndio do botão enquanto a IA leva a resposta ("Cobrando Meia Diária…"). */
export function decisionBusyLabel(o: Pick<DecisionOption, "ai_intent" | "label">): string {
  // (rótulos dos tipos de exceção, 02/12/2026: "Manter a Regra…", "Conceder…", "Aceitar…" seguem o próprio rótulo)
  if (o.ai_intent === "approve" && o.label !== "Aprovar" && o.label !== "Aprovar como Cortesia") return `${o.label}…`;
  if (o.ai_intent === "charge") return "Cobrando Meia Diária…";
  if (o.label === "Orientar no App da Plataforma") return "Orientando no App…";
  if (o.ai_intent === "decline") return o.label === "Recusar com Gentileza" ? "Recusando com Gentileza…" : `${o.label}…`;
  if (o.ai_intent === "approve") return o.label === "Aprovar" ? "Aprovando…" : "Aprovando como Cortesia…";
  return `${o.label}…`;
}

const words = (s: string) => s.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
/** Corta em N palavras (com reticências quando cortou). */
export function clipWords(s: string, n: number): string {
  const w = words(s);
  return w.length <= n ? w.join(" ") : `${w.slice(0, n).join(" ")}…`;
}

export interface QuestionInput {
  kind: DecisionKind;
  guestName: string | null;
  time: string | null;
  officialCheckout: string | null;
  officialCheckin: string | null;
  /** `true`/`false` quando se sabe se há entrada no mesmo dia da saída; `null` = desconhecido, e o cartão diz isso. */
  sameDayArrival: boolean | null;
  /** `true`/`false` quando se sabe se outro hóspede sai no dia da entrada; `null`/ausente = desconhecido, e o cartão diz isso. */
  sameDayDeparture?: boolean | null;
  /** Pergunta interna do modelo (quando houver) e a mensagem do hóspede, só para concessões. */
  internalQuestion: string | null;
  guestMessage: string | null;
  /** A IA declarou os dois pedidos de estadia (saída tardia e entrada antecipada). */
  both?: boolean;
  /** Chegada depois do limite de check-in (recepção tardia); `time` só quando há UM horário escrito. */
  lateArrival?: boolean;
  officialCheckinMax?: string | null;
}

/**
 * Texto da faixa de decisão (~35 palavras, nunca mais de 45). Mockup de 25/11/2026: só o fato, sem pergunta no
 * fim ("os botões já dizem o que fazer"), horários no formato "13h00" e o que importa em **negrito** (a tela
 * transforma `**…**` em negrito; o texto nunca vai ao hóspede).
 * Ex.: "Clarisse pede saída às **13h00**, sendo o oficial às **11h00**. **Não há entrada no mesmo dia.**"
 */
export function buildDecisionQuestion(q: QuestionInput): string {
  const who = (q.guestName ?? "").trim().split(/\s+/)[0] || "O hóspede";
  const b = (t: string) => `**${t}**`;
  const at = (hhmm: string | null | undefined) => (hhmm ? `às ${b(formatHourFull(hhmm))}` : "");
  // sem UM horário comprovado, o cartão mostra a fala do hóspede e não afirma horário (M7.5.30)
  // (dois pedidos: fala mais curta, para os avisos de outro hóspede no dia caberem no limite do cartão)
  const said = q.guestMessage?.trim() ? `: "${clipWords(q.guestMessage, q.both ? 10 : 20)}"` : "";
  let s: string;
  if (q.both) {
    const official = [
      q.officialCheckin ? `entrada ${b(formatHourFull(q.officialCheckin))}` : "",
      q.officialCheckout ? `saída ${b(formatHourFull(q.officialCheckout))}` : "",
    ].filter(Boolean).join(" e ");
    const notes = [
      q.sameDayDeparture === true ? b("Há saída de outro hóspede no dia da entrada.") : q.sameDayDeparture == null ? b("Não confirmado se há saída no dia da entrada.") : "",
      q.sameDayArrival === true ? b("Há entrada de outro hóspede no dia da saída.") : q.sameDayArrival == null ? b("Não confirmado se há entrada no dia da saída.") : "",
    ].filter(Boolean).join(" ");
    s = `${who} pede para entrar mais cedo e sair mais tarde${official ? ` (oficial: ${official})` : ""}${said}.${notes ? ` ${notes}` : ""}`;
  } else if (q.kind === "operational_concession" && q.lateArrival) {
    const when = q.time ? `por volta das ${b(formatHourFull(q.time))}` : "depois do horário";
    const limit = q.officialCheckinMax ? `, sendo o limite de check-in às ${b(formatHourFull(q.officialCheckinMax))}` : "";
    s = `${who} avisa que vai chegar ${when}${limit}.`;
  } else if (q.kind === "late_checkout") {
    const official = q.officialCheckout ? `oficial às ${b(formatHourFull(q.officialCheckout))}` : "";
    const turnover =
      q.sameDayArrival === false ? ` ${b("Não há entrada no mesmo dia.")}` : q.sameDayArrival === true ? ` ${b("Há entrada no mesmo dia.")}` : ` ${b("Não foi possível confirmar se há entrada no mesmo dia.")}`;
    s = q.time
      ? `${who} pede saída ${at(q.time)}${official ? `, sendo o ${official}` : ""}.${turnover}`
      : `${who} pede para sair mais tarde${official ? ` (${official})` : ""}${said}.${turnover}`;
  } else if (q.kind === "early_checkin") {
    const official = q.officialCheckin ? `oficial às ${b(formatHourFull(q.officialCheckin))}` : "";
    const turnover =
      q.sameDayDeparture === true
        ? ` ${b("Há saída de outro hóspede no mesmo dia.")}`
        : q.sameDayDeparture === false
          ? ` ${b("Não há saída no mesmo dia.")}`
          : ` ${b("Não foi possível confirmar se há saída no mesmo dia.")}`;
    s = q.time
      ? `${who} pede entrada ${at(q.time)}${official ? `, sendo o ${official}` : ""}.${turnover}`
      : `${who} pede para entrar mais cedo${official ? ` (${official})` : ""}${said}.${turnover}`;
  } else if ((EXCEPTION_DECISION_KINDS as readonly string[]).includes(q.kind)) {
    // exceção real: o resumo da IA (pergunta interna) ou o trecho do hóspede, com o assunto em negrito
    const subject = b(DECISION_KIND_LABEL[q.kind].toLowerCase());
    const base = (q.internalQuestion ?? "").replace(/\?+\s*$/, ".").trim();
    s = base ? `${b(DECISION_KIND_LABEL[q.kind])}: ${base}` : `${who} pede ${subject}: "${clipWords(q.guestMessage ?? "", 20)}".`;
  } else {
    const base = (q.internalQuestion ?? "").trim();
    s = base ? base : `${who} pede uma exceção: "${clipWords(q.guestMessage ?? "", 22)}".`;
  }
  return clipWords(s, 45);
}

/** Partes do texto da faixa: `**negrito**` vira trecho com `bold`. */
export function decisionTextParts(text: string): Array<{ text: string; bold: boolean }> {
  const out: Array<{ text: string; bold: boolean }> = [];
  const re = /\*\*([^*]+)\*\*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push({ text: text.slice(last, m.index), bold: false });
    out.push({ text: m[1], bold: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), bold: false });
  return out;
}

/** Resumo do motivo do chamado (bolha e lista). */
export function decisionHandoffReason(kind: DecisionKind, time: string | null): string {
  const t = time ? ` às ${formatHour(time)}` : "";
  const what =
    kind === "late_checkout"
      ? `late check-out${t}`
      : kind === "early_checkin"
        ? `entrada antecipada${t}`
        : (EXCEPTION_DECISION_KINDS as readonly string[]).includes(kind) || kind === "fact_confirmation"
          ? DECISION_KIND_LABEL[kind].toLowerCase()
          : "pedido de exceção";
  return `${DECISION_HANDOFF_PREFIX} · ${what}`;
}

/**
 * LINHA DE REGISTRO (25/11/2026, mockup ATD-D17/M18): depois da decisão a faixa sai e fica, no MESMO ponto da
 * conversa, uma linha discreta com o que foi decidido (o "quem · quando" a tela acrescenta). `**…**` = negrito.
 */
export function decisionRecordText(row: Pick<HumanDecisionRow, "kind" | "options" | "decided_option_id" | "status">): string {
  if (row.status === "expired") return "Decisão encerrada sem clique";
  const opt = row.options.find((o) => o.id === row.decided_option_id);
  if (!opt) return "Decisão registrada";
  if (opt.ai_intent === "assume") return "Respondido direto pela equipe";
  const time = row.options.find((o) => o.time)?.time ?? null;
  const exit = row.kind === "late_checkout";
  const entry = row.kind === "early_checkin";
  const what = exit ? "saída" : entry ? "entrada" : null;
  const at = time ? ` às **${formatHourFull(time)}**` : exit ? " tardia" : entry ? " antecipada" : "";
  if (what) {
    if (opt.ai_intent === "charge") return `Meia diária cobrada: ${what}${at}`;
    if (opt.ai_intent === "approve") return `Cortesia aprovada: ${what}${at}`;
    return `Recusado com gentileza: ${what} no horário oficial`;
  }
  if (row.kind === "fact_confirmation") return `Detalhe confirmado: **${opt.label}**`;
  if (opt.id === "guide") return "Hóspede orientado no app da plataforma";
  if (opt.ai_intent === "approve") return opt.label === "Aprovar" ? "Pedido aprovado" : `${opt.label}`;
  if (opt.ai_intent === "charge") return "Pedido aprovado com cobrança";
  if (opt.label !== "Recusar com Gentileza") return opt.label;
  return "Pedido recusado com gentileza";
}

/** Carimbo do estado decidido ("Late check-out aprovado · 13h", "Arthur assumiu a conversa"…). */
export function decidedHeadline(row: Pick<HumanDecisionRow, "kind" | "options" | "decided_option_id">, who: string): string {
  const opt = row.options.find((o) => o.id === row.decided_option_id);
  if (!opt) return "Decisão registrada";
  const subject = DECISION_KIND_LABEL[row.kind];
  if (opt.ai_intent === "assume") return `${who} assumiu a conversa`;
  if ((EXCEPTION_DECISION_KINDS as readonly string[]).includes(row.kind) || row.kind === "fact_confirmation") return `${subject} · ${opt.label}`;
  if (opt.ai_intent === "approve") return `${subject} aprovado${opt.time ? ` · ${formatHour(opt.time)}` : ""}`;
  if (opt.ai_intent === "charge") return `${subject} com cobrança de meia diária`;
  return `${subject} recusado com gentileza`;
}


// ─────────────────────── Horário escrito pelo hóspede (fato, sem interpretação) ───────────────────────

/** Horários oficiais do imóvel (todos opcionais, "HH:MM"). */
export interface OfficialTimes {
  officialCheckin?: string | null;
  officialCheckinMax?: string | null;
  officialCheckout?: string | null;
}

const fold = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const LATE_CUE = /\b(sair|saida|saio|saindo|sairmos|saimos|deixar o|check[\s-]?out|late check|ficar ate|ficar mais)/;
const EARLY_CUE = /\b(entrar|entrada|entro|entrando|entramos|chegar|chego|chegando|chegamos|check[\s-]?in|early check)/;
/** Pedido explícito de flexibilidade, mesmo sem horário. */
const FLEX_CUE = /(mais cedo|mais tarde|antecipad|adiantar|estender|prorrog|late check|early check|\b(as|a partir das|ate as|por volta das)\s+\d)/;

function clauses(text: string): string[] {
  return fold(text)
    .split(/[.;!?\n]+|\s+(?:e tambem|e|mas|alem disso)\s+(?=(?:para\s+|poder\s+|se\s+)?(?:entrar|sair|chegar|saida|entrada|check))/)
    .map((c) => c.trim())
    .filter(Boolean);
}

const CLOCK = new RegExp(
  [
    String.raw`\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(am|pm)\b`, // 1pm, 1:30 pm
    String.raw`\b([01]?\d|2[0-3])\s*h(?:rs?|s|oras?)?(?![a-z])(?:\s*([0-5]\d)(?![\d/]))?`, // 13h, 13h30, 13 horas
    String.raw`\b([01]?\d|2[0-3]):([0-5]\d)\b`, // 13:00
    String.raw`\b(meia[\s-]?noite|meio[\s-]?dia)\b`,
    String.raw`\b(?:as|das|depois das|apos(?: as)?|por volta das|ate as|umas|at|around|until)\s+([01]?\d|2[0-3])\b(?!\s*(?:dias?|noites?|pessoas?|hospedes?|[/:,.]\d))`, // às 16
  ].join("|"),
  "g",
);
/** Número solto ligado ao horário seguinte ("15-16h", "entre 15 e 16h"): há mais de um valor. */
const RANGE_BEFORE = /(?<![\d/:])(?<!\bdias? )\b(?:[01]?\d|2[0-3])\s*(?:-|–|a|as|e|ou|ate|to|or|and)\s*(?:as\s+)?$/;
/** Duração, não relógio ("em 2h", "mais 3 horas"). */
const DURATION_BEFORE = /\b(?:em|daqui|daqui a|por|durante|ha|faz|faltam|mais|in|for)\s*$/;
/** O que vem depois muda o valor lido ("2h da tarde", "13h e meia"). */
const CHANGES_AFTER = /^\s*(?:e\s+(?:meia|\d)|(?:da|de la)\s+(?:tarde|noite|noche))/;

/**
 * Horários distintos ESCRITOS na rajada, sem dizer o que significam (isso é da IA). `doubt` = o texto traz faixa,
 * duração ou complemento que muda o valor: nenhum horário pode ser afirmado.
 */
export function writtenTimes(messages: ReadonlyArray<string | null | undefined>): { times: string[]; doubt: boolean } {
  const times = new Set<string>();
  let doubt = false;
  for (const m of messages) {
    const t = fold(m ?? "");
    for (const x of t.matchAll(CLOCK)) {
      const before = t.slice(0, x.index);
      const after = t.slice(x.index + x[0].length);
      let h: number;
      let min = "00";
      if (x[1]) {
        h = (Number(x[1]) % 12) + (x[3] === "pm" ? 12 : 0);
        min = x[2] ?? "00";
      } else if (x[4]) {
        h = Number(x[4]);
        min = x[5] ?? "00";
      } else if (x[6]) {
        h = Number(x[6]);
        min = x[7]!;
      } else if (x[8]) h = x[8].startsWith("meia") ? 0 : 12;
      else h = Number(x[9]);
      if (RANGE_BEFORE.test(before) || DURATION_BEFORE.test(before) || (CHANGES_AFTER.test(after) && (h <= 12 || /^\s*e\s/.test(after)))) doubt = true;
      times.add(`${String(h).padStart(2, "0")}:${min}`);
    }
  }
  return { times: [...times], doubt };
}

/** Antes das 7h o número é ambíguo ("às 2" pode ser 14h; de madrugada é outra regra): não se afirma. */
const EARLIEST_CLEAR_MINUTES = 7 * 60;

/**
 * M7.5.30: o que o código pode afirmar sobre o horário de um pedido de estadia. Só com UM valor distinto escrito na
 * rajada. `withinOfficial` = o único horário escrito contradiz a exceção (saída até o oficial, entrada a partir
 * dele). Quem pede flexibilidade na mesma oração, ou só cita o horário oficial ao pedir ("o check-in é às 15h, posso
 * entrar mais cedo?"), deixa dúvida: o código não veta o que a IA concluiu nem afirma horário.
 */
export function stayTimeFact(
  kind: "late_checkout" | "early_checkin",
  messages: ReadonlyArray<string | null | undefined>,
  official: OfficialTimes,
  /** A IA entendeu a exceção e montou a pergunta: citar o próprio horário oficial ("antes das 15h?") não a contradiz. */
  asked = false,
): { time: string | null; withinOfficial: boolean } {
  const none = { time: null, withinOfficial: false };
  const w = writtenTimes(messages);
  if (w.doubt || w.times.length !== 1) return none;
  const time = w.times[0]!;
  const t = minutes(time)!;
  if (t < EARLIEST_CLEAR_MINUTES) return none;
  const off = minutes(kind === "late_checkout" ? official.officialCheckout : official.officialCheckin);
  if (off === null || (kind === "late_checkout" ? t > off : t < off)) return { time, withinOfficial: false };
  if (asked && t === off) return none;
  const flexible = (c: string) => FLEX_CUE.test(c.replace(/\d/g, ""));
  const all = messages.flatMap((m) => clauses(m ?? ""));
  const doubt = t === off ? all.some(flexible) : all.some((c) => writtenTimes([c]).times.length > 0 && flexible(c));
  return doubt ? none : { time: null, withinOfficial: true };
}

// ─────────────────────── Leitura por palavras: chegada tardia (Pilar 4.4) e plano B ───────────────────────

/**
 * Com a IA respondendo, esta leitura não troca nem veta o tipo que ela declarou: serve só para a chegada
 * depois do limite: nenhum cartão com acesso autônomo, o cartão de recepção tardia nos demais, até a IA declarar a chegada tardia no próprio contrato. Sem a
 * IA (plano B), ela ainda reconhece o pedido para a equipe receber os botões.
 */
export interface BurstRequests {
  /** Há pedido de saída tardia / entrada antecipada na leitura? Então não é "só chegada tardia". */
  late: boolean;
  early: boolean;
  /** Chegada DEPOIS do limite de check-in do imóvel (caso Ary, 11/11/2026: "iremos chegar após as 23"). */
  lateArrival: boolean;
}

/** Hora citada numa oração de chegada/saída ("após as 23", "por volta da meia-noite"). */
const clauseTime = (c: string): string | null => writtenTimes([c]).times[0] ?? null;
const minutes = (hhmm: string | null | undefined): number | null => {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm ?? "");
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
/** Madrugada (00:00–04:59) é a noite da chegada: depois de qualquer limite noturno. */
const nightMinutes = (hhmm: string | null | undefined): number | null => {
  const v = minutes(hhmm);
  return v === null ? null : v < 5 * 60 ? v + 24 * 60 : v;
};
/** Sinais de chegada DEPOIS (atraso, madrugada, "após as 23"): nunca é entrada antecipada. */
const LATE_ARRIVAL_CUE = /\b(apos|depois d[ae]s?|mais tarde|atras\w*|madrugada|meia[\s-]?noite|tarde da noite)\b/;
/** Pedido explícito de chegar ANTES. */
const EARLY_WORDS = /(mais cedo|antecipad|adiantar|antes d[ao]s?|early check)/;

/**
 * Leitura de UMA mensagem. Com os horários oficiais (diretiva de 11/11/2026, caso Ary): chegada no horário de check-in
 * ou depois dele NUNCA é entrada antecipada; depois do limite (`officialCheckinMax`) ou na madrugada é chegada tardia;
 * saída até o horário oficial de check-out não é saída tardia. `strict` (plano B, sem modelo) só aceita oração com
 * horário ou pedido explícito de flexibilidade.
 */
export function parseExceptionRequests(text: string | null | undefined, opts: { strict?: boolean } & OfficialTimes = {}): BurstRequests {
  const out: BurstRequests = { late: false, early: false, lateArrival: false };
  const cin = minutes(opts.officialCheckin);
  const cinMax = nightMinutes(opts.officialCheckinMax);
  const cout = minutes(opts.officialCheckout);
  for (const c of clauses(text ?? "")) {
    const isLate = LATE_CUE.test(c);
    const isEarly = EARLY_CUE.test(c);
    if (!isLate && !isEarly) continue;
    const time = clauseTime(c);
    const lateArrivalCue = LATE_ARRIVAL_CUE.test(c);
    if (opts.strict && !time && !FLEX_CUE.test(c) && !lateArrivalCue) continue;
    // oração com os dois sinais: o verbo mais próximo do início manda (ex.: "para sair às 16h" ⇒ saída)
    const lateAt = isLate ? c.search(LATE_CUE) : Infinity;
    const earlyAt = isEarly ? c.search(EARLY_CUE) : Infinity;
    if (lateAt <= earlyAt) {
      const t = minutes(time);
      if (t !== null && cout !== null && t <= cout && !FLEX_CUE.test(c.replace(/\d/g, ""))) continue; // dentro do horário
      out.late = true;
      continue;
    }
    // CHEGADA: antes do check-in = antecipada; depois do limite (ou madrugada/atraso) = chegada tardia
    const t = nightMinutes(time);
    const explicitEarly = EARLY_WORDS.test(c) && !lateArrivalCue;
    const afterWord = /\b(apos|depois d[ae]s?)\b/.test(c); // "após as 23" = depois das 23
    const afterLimit = t !== null && cinMax !== null && (t > cinMax || (afterWord && t >= cinMax));
    if (afterLimit) {
      out.lateArrival = true;
      continue;
    }
    if (lateArrivalCue && !explicitEarly) {
      // sem o limite do imóvel, o sinal de atraso basta; com ele, sem hora só a madrugada passa do limite
      if (cinMax === null || (t === null && /\b(madrugada|meia[\s-]?noite)\b/.test(c))) out.lateArrival = true;
      continue;
    }
    if (explicitEarly || (t !== null && t >= 5 * 60 && (cin === null || t < cin))) out.early = true;
  }
  return out;
}

/** Junta a leitura das mensagens da rajada. */
export function parseBurstRequests(messages: ReadonlyArray<string | null | undefined>, opts: { strict?: boolean } & OfficialTimes = {}): BurstRequests {
  const all = messages.map((m) => parseExceptionRequests(m, opts));
  return { late: all.some((r) => r.late), early: all.some((r) => r.early), lateArrival: all.some((r) => r.lateArrival) };
}

/** Pedidos achados por palavras, nos códigos de `formalChangeRequests`. SÓ para o plano B (sem modelo). */
export function requestsFromBurst(b: BurstRequests): string[] {
  const r: string[] = [];
  if (b.late) r.push("late_checkout");
  if (b.early) r.push("early_checkin");
  if (b.lateArrival && !b.early) r.push("other_conditions"); // recepção tardia = concessão operacional
  return r;
}
