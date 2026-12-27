/**
 * CHAMADO DE OCORRÊNCIA — contratos puros (15/11/2026). Sem banco, rede ou relógio.
 *
 * Uma ocorrência é uma situação NEGATIVA apontada pelo hóspede que pede acompanhamento humano. Ela não silencia a
 * conversa: a IA segue atendendo os demais assuntos e só não promete nem resolve o assunto do chamado. Quem decide
 * abrir, reabrir ou fechar é o modelo, lendo a conversa central (WhatsApp + plataforma + guia); o código só valida a
 * forma da decisão e aplica as travas (grave só fecha por palavra da equipe, limite de chamados, sem duplicar).
 */
import type { LlmMessage } from "@/lib/guest-ai/llm/contracts";

export const INCIDENT_SEVERITIES = ["normal", "grave"] as const;
export type IncidentSeverity = (typeof INCIDENT_SEVERITIES)[number];
export const INCIDENT_MAX_OPEN_PER_CONVERSATION = 5;
export const INCIDENT_RECENT_RESOLVED_HOURS = 24;

export interface IncidentView {
  id: string;
  summary: string;
  severity: IncidentSeverity;
  category: string | null;
  status: "open" | "resolved";
  openedAt?: string;
  /** Mensagem do hóspede que originou o chamado. */
  openedMessageId?: string;
  /** Conversa em que o chamado nasceu (a reserva pode ter outros canais). */
  conversationId?: string;
}

/** Motivo gravado na conversa quando a ocorrência avisa a equipe; é por ele que se sabe de QUAL ocorrência é o atendimento. */
export const incidentHandoffReason = (summary: string): string => `Ocorrência: ${summary}`.slice(0, 300);

/** Só o anfitrião aceita ou recusa na plataforma: este motivo nunca sai da fila pela IA. */
export const PLATFORM_CHANGE_REASON = "Pedido de alteração da reserva no Airbnb";

export interface CentralMessage {
  id?: string;
  /** `system` = mensagem automática (link do guia, aviso da plataforma): só contexto, nunca "quem acabou de falar". */
  speaker: "guest" | "team" | "ai" | "system";
  channel: string;
  at: string;
  text: string;
}

export type DetectorTrigger = "guest" | "team";

/**
 * Entrada no imóvel segundo o card de check-in (M7.5.26). É CONTEXTO, nunca trava, porque o card pode estar errado ou
 * atrasado: `confirmed` = card concluído; `not_confirmed` = sem confirmação registrada (não prova que o hóspede está
 * fora); `unknown` = falha de leitura, ausência ou inconsistência.
 */
export type EntryState = "confirmed" | "not_confirmed" | "unknown";

export function entryStateFromCard(card: { status: unknown; doneAt: unknown } | null): EntryState {
  if (!card) return "unknown";
  const done = card.status === "done";
  const hasInstant = typeof card.doneAt === "string" && card.doneAt.trim() !== "";
  if (done && hasInstant) return "confirmed";
  if (card.status === "pending" && !hasInstant) return "not_confirmed";
  return "unknown";
}

const ENTRY_TEXT: Record<EntryState, string> = {
  confirmed: "sim, segundo o registro de check-in (o registro pode estar errado)",
  not_confirmed: "ainda sem confirmação no registro de check-in (não prova que o hóspede está fora)",
  unknown: "desconhecida",
};

/**
 * M7.5.50 (26/12/2026, titular): o problema é da IA até ficar constatado que a conversa não resolve.
 * `risk` = risco a alguém; `proven` = a conversa mostra que falta uma pessoa; `not_yet` = ainda cabe orientação, nada abre.
 * Ausente ou inválido (`undefined`) = abre, com a urgência da gravidade: defeito técnico não esconde problema.
 */
export const NEEDS_PERSON = ["risk", "proven", "not_yet"] as const;
export type NeedsPerson = (typeof NEEDS_PERSON)[number];

/**
 * M7.5.50 (baixa, 26/12/2026, titular): a IA encerra o que se resolveu sem gasto nem ida ao local. O modelo declara, o
 * código confere. Todo campo ausente ou inválido vale pelo lado seguro.
 */
export interface ClosureEvidence {
  /** Código (`m3`) da fala que prova. */
  proof: string | null;
  /** `none` = só orientação; `done` = a equipe já fez; `pending` (padrão) = ainda falta gasto, reparo, cobrança ou visita. */
  teamAction: "none" | "done" | "pending";
  /** O chamado é de risco à segurança ou à saúde de alguém (padrão: sim). */
  safetyRisk: boolean;
  /** Tudo o que está no motivo da fila também acabou (padrão: não). */
  queueReasonSettled: boolean;
}

/**
 * M7.5.74 (26/12/2026, titular): a IA tenta resolver antes de registrar. `conducting` = ela segue no assunto (ou uma pessoa
 * já atende, ou outra mensagem responde): nada é registrado. `transferred` = ela passou o problema à equipe. `failed` = não
 * houve resposta.
 */
export type ReplyVerdict = { kind: "conducting" } | { kind: "failed" } | { kind: "transferred"; urgent: boolean };

export type DetectorAction =
  | { action: "none" }
  | { action: "open"; summary: string; severity: IncidentSeverity; category: string | null; needsPerson?: NeedsPerson }
  | { action: "resolve"; incidentId: string; reason: string; evidence?: ClosureEvidence }
  | { action: "reopen"; incidentId: string; reason: string }
  /** M7.5.17 (etapa B): parece resolvido, mas não está claro ⇒ uma pessoa confirma. */
  | { action: "propose"; incidentId: string };

const clip = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** Lê a saída do modelo com forma fechada; qualquer desvio ⇒ `none` (nunca abre nem fecha por engano). */
export function parseDetectorOutput(
  text: string,
  known: { open: readonly string[]; resolved: readonly string[]; proposals?: boolean },
): DetectorAction {
  const NONE: DetectorAction = { action: "none" };
  let o: unknown;
  try {
    const raw = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
    o = JSON.parse(raw);
  } catch {
    return NONE;
  }
  if (!o || typeof o !== "object" || Array.isArray(o)) return NONE;
  const r = o as Record<string, unknown>;
  switch (r["action"]) {
    case "open": {
      const summary = clip(r["summary"], 300);
      if (!summary) return NONE;
      const needsPerson = NEEDS_PERSON.find((x) => x === r["needsPerson"]);
      // risco a alguém é sempre grave (urgência alta), diga o que disser a gravidade
      const severity = needsPerson === "risk" ? "grave" : (INCIDENT_SEVERITIES.find((x) => x === r["severity"]) ?? "normal");
      const category = clip(r["category"], 40).toLowerCase() || null;
      return { action: "open", summary, severity, category, ...(needsPerson ? { needsPerson } : {}) };
    }
    case "resolve": {
      const incidentId = clip(r["incidentId"], 80);
      if (!known.open.includes(incidentId)) return NONE;
      const evidence: ClosureEvidence = {
        proof: /^m[1-9]\d{0,2}$/.test(String(r["proof"])) ? String(r["proof"]) : null,
        teamAction: r["teamAction"] === "none" || r["teamAction"] === "done" ? r["teamAction"] : "pending",
        safetyRisk: r["safetyRisk"] !== false,
        queueReasonSettled: r["queueReasonSettled"] === true,
      };
      return { action: "resolve", incidentId, reason: clip(r["reason"], 300), evidence };
    }
    case "propose": {
      const incidentId = clip(r["incidentId"], 80);
      return known.proposals && known.open.includes(incidentId) ? { action: "propose", incidentId } : NONE;
    }
    case "reopen": {
      const incidentId = clip(r["incidentId"], 80);
      return known.resolved.includes(incidentId) ? { action: "reopen", incidentId, reason: clip(r["reason"], 300) } : NONE;
    }
    default:
      return NONE;
  }
}

/** O leitor roda em paralelo à resposta (M7.5.8). */
const BEFORE_REPLY =
  "Você lê a última fala do hóspede antes de ela ser respondida: a resposta do atendimento sai em paralelo e ainda não aparece na conversa. O atendimento conhece o imóvel e conduz o hóspede até o problema acabar, seja qual for o problema. Por isso, contar que algo não deu certo ainda não prova que a conversa não resolve: pode ser um passo que faltou, um uso diferente ou uma informação que o atendimento tem, e ele orienta a tentativa. Do mesmo modo, pedir uma informação de acesso, ou contar que a senha, a chave ou o caminho não deu certo, ainda não é não conseguir entrar, mesmo já na porta. A conversa não resolve quando ela mesma deixa isso claro: ele fez o que foi orientado e continua igual, a mesma orientação já se repetiu sem efeito, pediu e continua sem a informação, ou o próprio relato mostra que falta a ação de uma pessoa, como algo quebrado, sujo ou que não está onde deveria, uma cobrança ou a conduta de alguém. Risco à segurança ou à saúde de alguém não espera nada disso: é grave na hora.";
/** Releitura: a IA falhou e ninguém respondeu àquela fala. Entra no lugar da linha acima. */
const REPLY_FAILED =
  "Esta é uma releitura: o atendimento automático falhou, a última fala do hóspede ficou sem resposta e nenhuma vai sair agora. Se a conversa mostra que ele já está no local e depende dessa resposta para entrar, ele não está conseguindo entrar. Como nenhuma orientação vai sair, needsPerson nunca é not_yet. Quem pergunta antes de chegar, ou sobre outro assunto, não está nessa situação.";

const SYSTEM = [
  "Você acompanha a conversa central de um hóspede com a equipe de uma hospedagem (WhatsApp, plataforma e guia digital juntos, em ordem cronológica) e decide, com bom senso, se há um chamado de ocorrência a abrir, reabrir ou fechar.",
  "",
  "Ocorrência é uma situação NEGATIVA apontada pelo hóspede que exige acompanhamento de uma pessoa: defeito ou falta de algo, sujeira, barulho, problema de acesso, cobrança, atendimento ruim, insatisfação com a estadia. Não são ocorrência: dúvida, pedido de informação, elogio, agradecimento, conversa social, e pedido de exceção como saída tardia ou entrada antecipada (esses têm fluxo próprio).",
  "Antes de abrir, entenda pela conversa inteira de quem é o problema. (1) Do imóvel, da operação ou do atendimento: é ocorrência. (2) Do nosso serviço digital, quando o próprio guia ou site mostra erro, como dizer que a reserva não existe: é ocorrência de categoria guia. (3) Só do lado do hóspede, com o próprio aparelho, a própria internet ou o uso do guia ou do aplicativo: não é ocorrência, a IA orienta na conversa. A mesma palavra (internet, acesso, aplicativo) pode ser de qualquer um dos três: considere do que ele está falando, onde ele está e o que ele está tentando fazer.",
  "Constatado que o hóspede não consegue entrar, a ocorrência é grave, venha de onde vier a causa e diga o que disser o registro de entrada.",
  BEFORE_REPLY,
  "Mensagens marcadas SISTEMA são automáticas: servem para entender do que o hóspede está falando, nunca são fala dele nem prova de que algo foi resolvido.",
  "Gravidade grave: risco à segurança ou à saúde (vazamento, gás, choque, incêndio, fumaça), hóspede sem conseguir entrar na chegada, cobrança indevida, discriminação, ameaça de avaliação negativa, de cancelamento ou de acionar a plataforma. As demais são normal.",
  "",
  "Ações possíveis, UMA por vez:",
  "open: o hóspede apontou, agora ou antes nesta conversa, uma ocorrência que continua sem solução e sem chamado aberto sobre o mesmo assunto. Se já existe chamado aberto sobre o mesmo assunto, responda none. Assunto de chamado resolvido recentemente só volta por reopen, e só se ele voltou a reclamar: uma fala neutra não reabre nem abre de novo. Diga em needsPerson o que a conversa inteira mostra: risk, há risco à segurança ou à saúde de alguém; proven, está constatado que a conversa não resolve e falta uma pessoa; not_yet, ainda cabe orientação do atendimento, então nada é aberto agora e a próxima fala será lida de novo. Julgue pela conversa, não pelo tipo de problema: o mesmo relato pode ser um ou outro.",
  "resolve: a conversa mostra que o assunto de um chamado aberto acabou: a equipe disse que resolveu ou consertou, o hóspede confirmou que está resolvido ou ok, ou a continuação da conversa prova que a situação passou (quem não conseguia entrar está hospedado). Agradecimento sozinho, promessa de providência futura, silêncio ou mudança de assunto NÃO resolvem. Diga em proof o código (m1, m2...) da fala que prova; em teamAction, none se acabou só com orientação na conversa, done se a equipe já consertou, comprou, cobrou ou foi ao local, pending se ainda falta algo assim; em safetyRisk, true se o chamado é de risco à segurança ou à saúde de alguém; em queueReasonSettled, true só se tudo o que está no motivo da fila também acabou: problema resolvido não cancela o pedido do hóspede de falar com uma pessoa. Na dúvida: pending, true e false.",
  "reopen: o hóspede voltou a reclamar do mesmo assunto de um chamado resolvido recentemente.",
  "none: em qualquer outro caso (é o caso mais comum).",
  "",
  'Responda SOMENTE com JSON: {"action":"none|open|resolve|reopen","incidentId":"id do chamado (resolve e reopen)","summary":"o assunto em uma frase objetiva e sem dados pessoais (open)","severity":"normal|grave (open)","needsPerson":"risk|proven|not_yet (open)","category":"uma ou duas palavras, ex.: limpeza, ar-condicionado, acesso (open)","reason":"a fala da conversa que justifica (resolve e reopen)","proof":"m1 (resolve)","teamAction":"none|done|pending (resolve)","safetyRisk":true|false (resolve),"queueReasonSettled":true|false (resolve)}',
].join("\n");

/** M7.5.17 (etapa B): o mesmo texto, com a ação de propor. Usado só com as propostas ligadas. */
const SYSTEM_WITH_PROPOSALS = SYSTEM.replace(
  "\nreopen: o hóspede",
  "\npropose: a conversa indica que o assunto de um chamado aberto pode estar resolvido, mas não deixa isso claro. Uma pessoa da equipe confirma. Se a equipe já respondeu que ainda não está resolvido, só proponha de novo se surgiu um fato novo sobre o próprio assunto.\nreopen: o hóspede",
)
  .replace("none|open|resolve|reopen", "none|open|resolve|propose|reopen")
  .replace("id do chamado (resolve e reopen)", "id do chamado (resolve, propose e reopen)");

const fmt = (m: CentralMessage, n: number) =>
  `[m${n + 1} · ${m.at.slice(0, 16).replace("T", " ")} · ${m.channel} · ${m.speaker === "guest" ? "HÓSPEDE" : m.speaker === "team" ? "EQUIPE" : m.speaker === "system" ? "SISTEMA" : "IA"}] ${m.text.replace(/\s+/g, " ").slice(0, 600)}`;

export function buildDetectorMessages(i: {
  trigger: DetectorTrigger;
  messages: readonly CentralMessage[];
  open: readonly IncidentView[];
  recentlyResolved: readonly IncidentView[];
  entry: EntryState;
  /** Presente = propostas ligadas; traz os chamados que a equipe disse que ainda não estão resolvidos. */
  proposals?: { declined: ReadonlySet<string> };
  /** A IA falhou e ninguém respondeu à última fala (M7.5.8). */
  replyFailed?: boolean;
  /** Motivo pelo qual a conversa está na fila da equipe agora; ausente = não está, ou não deu para ler. */
  queueReason?: string | null;
}): LlmMessage[] {
  const list = (xs: readonly IncidentView[]) =>
    xs.length ? xs.map((x) => `- id ${x.id} · ${x.severity} · ${x.summary}${i.proposals?.declined.has(x.id) ? " · a equipe respondeu que ainda não está resolvido" : ""}`).join("\n") : "(nenhum)";
  const user = [
    `Quem acabou de falar: ${i.trigger === "guest" ? "o HÓSPEDE" : "a EQUIPE"}.`,
    `Entrada do hóspede no imóvel confirmada: ${ENTRY_TEXT[i.entry]}.`,
    "",
    "Chamados abertos:",
    list(i.open),
    "",
    "Chamados resolvidos nas últimas 24 h:",
    list(i.recentlyResolved),
    "",
    `Motivo da conversa na fila da equipe: ${i.queueReason || "(não está na fila)"}`,
    "",
    "Conversa (mais antiga primeiro):",
    ...i.messages.map(fmt),
  ].join("\n");
  const system = i.proposals ? SYSTEM_WITH_PROPOSALS : SYSTEM;
  return [
    { role: "system", content: i.replyFailed ? system.replace(BEFORE_REPLY, REPLY_FAILED) : system },
    { role: "user", content: user },
  ];
}

/** Regras do código sobre a decisão do modelo (o modelo não as pode contornar). */
export function incidentGate(
  a: DetectorAction,
  ctx: {
    trigger: DetectorTrigger;
    open: readonly IncidentView[];
    /** Propostas ligadas: o que a IA não pode fechar sozinha vira proposta. `assumed` = uma pessoa
     * assumiu a conversa; `null` = não deu para ler isso ou as recusas da equipe. */
    proposals?: { assumed: boolean | null };
    /** Fala apontada como prova, já achada na conversa lida. */
    proof?: CentralMessage | null;
    /** Uma pessoa assumiu a conversa da estadia? `null`/ausente = não se sabe, e a grave não fecha. */
    assumed?: boolean | null;
  },
): { allowed: boolean; propose?: true; resolvedBy?: "ai" | "human"; reason?: string } {
  if (a.action === "none") return { allowed: false, reason: "none" };
  if (a.action === "open") {
    if (ctx.trigger !== "guest") return { allowed: false, reason: "open_needs_guest" };
    if (ctx.open.length >= INCIDENT_MAX_OPEN_PER_CONVERSATION) return { allowed: false, reason: "limit" };
    return { allowed: true };
  }
  if (a.action === "reopen") return ctx.trigger === "guest" ? { allowed: true } : { allowed: false, reason: "reopen_needs_guest" };
  const inc = ctx.open.find((x) => x.id === a.incidentId);
  if (!inc) return { allowed: false, reason: "unknown_incident" };
  // sem saber quem conduz ou o que a equipe já recusou, a IA não propõe nem fecha; a palavra da equipe segue valendo
  if (ctx.proposals?.assumed === null && (a.action === "propose" || ctx.trigger === "guest")) return { allowed: false, reason: "context_unread" };
  // a palavra da equipe fecha ou não fecha; nunca vira pedido de confirmação à própria equipe
  if (a.action === "propose" && ctx.trigger !== "guest") return { allowed: false, reason: "propose_needs_guest" };
  if (a.action === "propose") return ctx.proposals ? { allowed: true, propose: true } : { allowed: false, reason: "proposals_off" };
  if (ctx.trigger === "team") return { allowed: true, resolvedBy: "human" };
  // pela fala do hóspede, a IA só encerra com a prova conferida aqui; propostas ligadas ⇒ o que faltar vira proposta
  const missing = closureGap(inc, a.evidence, ctx);
  if (!missing && !ctx.proposals?.assumed) return { allowed: true, resolvedBy: "ai" };
  return ctx.proposals ? { allowed: true, propose: true } : { allowed: false, reason: missing ?? "assumed" };
}

/** O que falta para a IA encerrar pela fala do hóspede (`null` = nada). */
function closureGap(inc: IncidentView, e: ClosureEvidence | undefined, ctx: { proof?: CentralMessage | null; assumed?: boolean | null }): string | null {
  const proofAt = ctx.proof?.speaker === "guest" ? Date.parse(ctx.proof.at) : NaN;
  if (!e || !(proofAt > Date.parse(inc.openedAt ?? ""))) return "unproven";
  if (e.safetyRisk) return "safety_risk";
  if (e.teamAction === "pending") return "team_action_pending";
  // grave: só o que se resolveu na conversa, sem gasto nem visita, e sem ninguém no comando
  if (inc.severity === "grave" && e.teamAction !== "none") return "grave_needs_human";
  if (inc.severity === "grave" && ctx.assumed !== false) return "assumed";
  return null;
}
