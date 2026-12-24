/**
 * Mensagem escrita no ato da reserva (casos Simone e Felipe, 17/11/2026).
 *
 * No Airbnb, quem reserva costuma deixar uma nota ao anfitrião (motivo da viagem, quem vem, que vai cumprir as
 * regras, um boa-noite). A confirmação da plataforma e as mensagens programadas da conta já fazem a recepção; a
 * nota sem pergunta nem pedido não pede resposta. O roteiro já manda silenciar; esta trava, em código, garante:
 * dentro da janela da reserva recém-feita (`stay.bookedMinutesAgo`, só preenchido nas primeiras 3 h), uma resposta
 * cuja própria decisão diz que o hóspede não perguntou, não pediu e não alterou nada vira silêncio.
 *
 * Nunca silencia: pergunta (qualquer `?` na mensagem atual, inclusive "tudo bem?", ou palavra de pergunta sem `?`), mídia,
 * marcador léxico (`BOOKING_NOTE_BLOCKERS`), pedido, problema, emergência, alteração formal
 * (inclui anunciar algo que muda as condições, como pet ou mais pessoas), encaminhamento, compromisso,
 * credencial ou marco de hospitalidade. Função pura.
 */
import { decisionSignals, type ModelDecision } from "@/lib/guest-ai/orchestrator/contracts";
import type { HistoryResult } from "@/lib/guest-ai/history";
import { normalizeText } from "@/lib/guest-ai/ops/lexical";

/**
 * M7.5.1 (GUEST-BOOKING-CONFIRMATION-SILENCE-01, parecer do GPT de 16/12): o silêncio não depende mais do RÓTULO do
 * modelo. Antes, a nota só silenciava se o modelo dissesse `acknowledgment`/`other`; a sonda mostrou que "Boa noite!
 * Chegamos na sexta, eu e minha esposa. Obrigado" rotulada `informational_query`, ou sem intenção, era respondida.
 * Agora: o modelo pode IMPEDIR o silêncio (pedido, problema, emergência, alteração, encaminhamento, compromisso,
 * credencial, marco), mas não é a única autoridade para concedê-lo; quem concede é o texto do turno, sem `?`, sem
 * mídia e sem nenhum marcador léxico de pedido, alteração, problema, emergência, credencial ou pergunta sem ponto
 * (lista conservadora abaixo; na dúvida, responde).
 */
/** Janela da reserva recém-feita (as 3 primeiras horas). */
export const BOOKING_NOTE_WINDOW_MINUTES = 180;

const MODEL_BLOCKING_INTENTS = new Set(["operational_request", "problem_report", "emergency", "formal_change_request"]);

const W = (words: string[]) => new RegExp(`(?:^|[^a-z0-9'])(?:${words.join("|")})(?=$|[^a-z0-9'])`);

/** Pedido, pergunta sem `?`, alteração, problema, emergência ou credencial: nunca é só nota. */
export const BOOKING_NOTE_BLOCKERS = W([
  // pedido
  "precis[a-z]*",
  "necessit[a-z]*",
  "gostari[a-z]*",
  "queria(?:mos)?",
  "quero",
  "queremos",
  "poderi[a-z]*",
  "podem",
  "pode (?:me|nos|mandar|enviar|passar|deixar|liberar|confirmar|verificar|ver|avisar|informar|reservar|separar|providenciar|colocar)",
  "tem como",
  "teria como",
  "seria possivel",
  "e possivel",
  "da (?:pra|para)",
  "favor",
  "por gentileza",
  "solicit[a-z]*",
  "ped(?:ir|imos|ido|indo)",
  "aguard[a-z]*",
  "(?:me|nos) (?:manda|mande|envia|envie|passa|passe|informa|informe|diga|diz|fala|fale|avisa|avise|explica|explique|ajuda|ajude)",
  "extras?",
  "adiciona(?:l|is)",
  "providenci[a-z]*",
  // pergunta sem ponto de interrogação
  "duvidas?",
  "saber",
  "qual",
  "quais",
  "quando",
  "onde",
  "como",
  "que horas",
  "quant[oa]s?",
  "sera que",
  "quem",
  "de quem",
  "aonde",
  "por que",
  "pra que",
  "o que",
  "cade",
  "qual(?:is)?",
  // alteração / o que muda as condições
  "alter[a-z]*",
  "mud[a-z]*",
  "troc[a-z]*",
  "cancel[a-z]*",
  "antecip[a-z]*",
  "adi(?:ar|amos|ou)",
  "estend[a-z]*",
  "prorrog[a-z]*",
  "levar",
  "levaremos",
  "levamos",
  "levando",
  "pets?",
  "cachorr[a-z]*",
  "cao",
  "caes",
  "gat[oa]s?",
  "animal",
  "animais",
  "visita[a-z]*",
  "festa",
  "evento",
  "mais (?:um|uma|dois|duas|tres|\\d+) (?:pessoas?|hospedes?|adultos?|criancas?|noites?|diarias?)",
  "late check[- ]?out",
  "early check[- ]?in",
  "check[- ]?in antecipado",
  "check[- ]?out tardio",
  "(?:chegar|entrar) (?:mais )?cedo",
  "sair (?:mais )?tarde",
  // problema / emergência
  "problemas?",
  "nao (?:consig[a-z]*|consegu[a-z]*|funcion[a-z]*|abr[a-z]*|entr[a-z]*|recebi|recebemos|achei|encontr[a-z]*)",
  "quebr[a-z]*",
  "urgen[a-z]*",
  "emergenc[a-z]*",
  "socorro",
  "ajuda[a-z]*",
  "acidente",
  "hospital",
  "policia",
  "medic[oa]",
  "vazament[a-z]*",
  "reclam[a-z]*",
  "reembols[a-z]*",
  "estorn[a-z]*",
  "cobran[a-z]*",
  "cobrad[oa]",
  // credencial / acesso
  "senhas?",
  "codigos?",
  "chaves?",
  "acesso",
  "cofre",
  "fechadura",
  "wi-?fi",
  "endereco",
  "localizacao",
  "instruc[a-z]*",
]);

/** O texto, sozinho, é só nota (sem `?`, sem marcador)? */
export function bookingNoteOnlyText(text: string): boolean {
  if (text.includes("?")) return false;
  const t = normalizeText(text);
  if (t.trim().length === 0) return false;
  return !BOOKING_NOTE_BLOCKERS.test(t);
}


/** Mensagens do hóspede que formam o turno atual (as últimas, depois da última fala de outra pessoa). */
function currentGuestEntries(history: HistoryResult) {
  if (!history || history.status !== "available") return [];
  const out = [];
  for (let i = history.entries.length - 1; i >= 0; i--) {
    const e = history.entries[i]!;
    if (e.speaker !== "guest") break;
    out.push(e);
  }
  return out;
}

/**
 * O turno é só nota? O texto concede (sem `?`, mídia nem marcador) e o modelo só pode impedir. Não olha fase nem
 * janela: quem chama decide se a nota pode ser silenciada (`bookingNoteSilence` aqui; `booking-note-hold.ts` no canal).
 */
export function isBookingNoteTurn(d: ModelDecision, history: HistoryResult): boolean {
  // contrato sem `shouldReply` (v1) não admite silêncio
  if (d.shouldReply === undefined || d.strategy === "silence" || d.reply.trim().length === 0) return false;
  const sig = decisionSignals(d);
  // o modelo pode impedir o silêncio; o rótulo de nota não é mais exigido (M7.5.1)
  if (sig.intents.some((i) => MODEL_BLOCKING_INTENTS.has(i))) return false;
  if (d.handoff.needed || d.commitments.length > 0 || d.credentialIntent !== "none") return false;
  if (sig.formalChangeRequests.length > 0 || sig.hospitalityMilestone !== null) return false;
  const current = currentGuestEntries(history);
  if (current.length === 0) return false;
  return !current.some((e) => e.media !== null || !bookingNoteOnlyText(e.text));
}

export function bookingNoteSilence(
  d: ModelDecision,
  p: { bookedMinutesAgo: number | null | undefined; history: HistoryResult; phase: string | null | undefined },
): ModelDecision {
  // a janela já vem recortada do construtor do contexto (builder.server.ts: 0..180 min) e só em pre_stay
  // (turn-chain.ts); a trava repete o limite aqui para não depender só do chamador (parecer do GPT, M7.5.1)
  if (p.phase !== "pre_stay") return d; // fail-closed: fase ausente não concede silêncio
  const m = p.bookedMinutesAgo;
  if (typeof m !== "number" || !Number.isFinite(m) || m < 0 || m > BOOKING_NOTE_WINDOW_MINUTES) return d;
  if (!isBookingNoteTurn(d, p.history)) return d;
  return {
    ...d,
    strategy: "silence",
    reply: "",
    shouldReply: false,
    ...(d.commitmentKinds ? { commitmentKinds: [] } : {}),
  };
}
