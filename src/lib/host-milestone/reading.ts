/**
 * Leitura da fala da equipe (M7.5.58, 26/12/2026, titular: nada decide por palavra). Quem entende se o hóspede já entrou
 * ou já saiu é sempre a IA, com a conversa, a data e a hora na mão; nenhuma redação dá baixa nem impede baixa sozinha.
 * `decide.ts` confere os fatos (reserva, dia, card pendente). Puro: a chamada ao modelo é injetada.
 */
import { parseAgreements, type AgreementReading, type AgreementSubject } from "@/lib/staff-agreement";
import { parseHostReading, type HostReading } from "./decide";

export interface HostReadingInput {
  transcript: string;
  hostText: string;
  /** Mensagem programada: sai sozinha, sem ninguém ter visto o que aconteceu. */
  automated: boolean;
  /** Releitura: a conversa pode ter seguido depois desta fala. */
  reread?: boolean;
  allowed: ReadonlyArray<"checkin_done" | "checkout_done">;
  today: string;
  nowHm: string;
  checkinDate: string | null;
  checkoutDate: string | null;
  /** M7.5.67: ler também o horário combinado. Ausente ⇒ só o marco, como sempre. */
  agreement?: { officialCheckin: string | null; officialCheckout: string | null };
}

export type ReadingMessage = { role: "system" | "user"; content: string };

/** Só o que a fala da equipe faz com o horário da entrada e da saída; o código confere o horário, o dia e a reserva. */
const AGREEMENT_INSTRUCTION =
  "\nDiga também, em 'agreements', o que essa mesma mensagem faz com o HORÁRIO da entrada ('entry') ou da saída ('exit') desta estadia, um item por assunto; lista vazia se ela não decide nenhum dos dois. " +
  "'granted' = a equipe liberou ou aceitou o horário, em qualquer redação, mesmo com gentileza ou pergunta de cortesia junto; 'refused' = negou ou voltou atrás; 'conditional' = depende de algo que ainda vai acontecer ou ser verificado; 'with_charge' = há cobrança envolvida; 'doubt' = trata do horário, mas não dá para saber qual destes. " +
  "Informar o horário oficial, perguntar, prever ou avisar que está quase pronto não é liberar. Quando a mensagem responde a um pedido do hóspede, use a conversa para entender qual é o pedido. " +
  "'time' = o horário que ESTA mensagem escreve (HH:MM, 24 h), ou null; 'now' = true só quando a entrada fica liberada a partir de agora, sem horário escrito. 'quote' = o trecho exato da mensagem que decide isso. " +
  "Só vale para o dia da entrada e o da saída informados: se a mensagem fala de outro dia, é 'doubt'. A mensagem pode ser um texto programado, enviado igual a todos: isso, por si, não combina nada com este hóspede.";

export function hostReadingMessages(i: HostReadingInput): ReadingMessage[] {
  return [
    {
      role: "system",
      content:
        "Você lê uma conversa de hospedagem e diz o que a ÚLTIMA mensagem da equipe atesta sobre a estadia: " +
        "'checkin_done' = o hóspede já entrou no imóvel; 'checkout_done' = o hóspede já saiu; 'none' = nenhum dos dois.\n" +
        "Entenda a situação pela conversa inteira, pela data e pela hora de agora. O que vale é o sentido: a equipe está dando o fato como acontecido, em qualquer redação, mesmo que antes houvesse um problema? " +
        "Uma confirmação da equipe sobre a entrada ou a saída desta estadia é um fato, a menos que a conversa mostre que ela fala de algo que ainda vai acontecer. " +
        "Autorizar, combinar, orientar, lembrar, prever ou perguntar não é atestar. Mensagem programada sai sem ninguém ter visto o que aconteceu: por si não atesta, só quando a conversa mostra o fato. " +
        "Em dúvida real, 'none': a baixa errada muda a operação do imóvel.\n" +
        `Marcos possíveis agora: ${i.allowed.join(", ") || "nenhum"}. ` +
        (i.agreement
          ? `${AGREEMENT_INSTRUCTION}\nResponda só JSON: {"milestone":"checkin_done|checkout_done|none","confidence":0..1,"agreements":[{"about":"entry|exit","verdict":"granted|refused|conditional|with_charge|doubt","time":"HH:MM|null","now":true|false,"quote":"..."}]}.`
          : `Responda só JSON: {"milestone":"checkin_done|checkout_done|none","confidence":0..1}.`),
    },
    {
      role: "user",
      content:
        `Agora: ${i.today} ${i.nowHm} (horário do imóvel). Estadia: entrada ${i.checkinDate ?? "?"}, saída ${i.checkoutDate ?? "?"}.\n` +
        (i.agreement ? `Horários oficiais: entrada a partir de ${i.agreement.officialCheckin ?? "?"}, saída até ${i.agreement.officialCheckout ?? "?"}.\n` : "") +
        `Conversa (mais antiga para mais recente):\n${i.transcript}\n\n` +
        `${i.reread ? "Mensagem da equipe a ler (a conversa pode ter seguido depois dela; se algo a corrigiu, vale a correção)" : "Última mensagem da equipe"}${i.automated ? " (programada)" : ""}:\n${i.hostText}\n\nResponda em JSON.`,
    },
  ];
}

/**
 * Pergunta à IA. Resposta fora do formato ganha UMA nova chamada; sem leitura nas duas, `null`: nada é baixado e o card
 * segue pendente no painel. Falha do provedor já tem repetição e modelo reserva no gateway, e sobe como erro.
 */
export async function readHostMilestone(
  i: HostReadingInput,
  ask: (m: ReadingMessage[]) => Promise<unknown>,
): Promise<HostReading | null> {
  const messages = hostReadingMessages(i);
  return parseHostReading(await ask(messages)) ?? parseHostReading(await ask(messages));
}

/**
 * M7.5.67: segunda leitura, independente, de um horário escrito por extenso. Não mostra o que a primeira entendeu nem os
 * horários oficiais. `null` = nenhum horário, ou fora do formato.
 */
export async function readWordedTime(i: { hostText: string; subject: AgreementSubject }, ask: (m: ReadingMessage[]) => Promise<unknown>): Promise<string | null> {
  const raw = await ask([
    {
      role: "system",
      content:
        `A equipe de uma hospedagem escreveu a mensagem abaixo ao hóspede. Que horário ela libera para a ${i.subject === "entry_time" ? "entrada" : "saída"}? ` +
        'Converta o que está por extenso para HH:MM, em 24 h. Se ela não diz um horário único e claro, null. Responda só JSON: {"time":"HH:MM|null"}.',
    },
    { role: "user", content: i.hostText },
  ]);
  const time = raw && typeof raw === "object" ? (raw as Record<string, unknown>)["time"] : null;
  return typeof time === "string" && /^\d{2}:\d{2}$/.test(time) ? time : null;
}

/** As duas leituras de uma chamada só. `null` = aquela parte ficou sem leitura; uma não derruba a outra. */
export interface HostSpeech {
  milestone: HostReading | null;
  agreements: AgreementReading[] | null;
}

/**
 * M7.5.67: o marco e o horário combinado na mesma chamada. Uma nova chamada só se algo veio fora do formato, ou se a IA
 * declarou dúvida sobre o horário; ela resolve a dúvida, e nunca muda um veredito já dado.
 */
export async function readHostSpeech(i: HostReadingInput, ask: (m: ReadingMessage[]) => Promise<unknown>): Promise<HostSpeech> {
  const messages = hostReadingMessages(i);
  const read = async (): Promise<HostSpeech> => {
    const raw = await ask(messages);
    return { milestone: parseHostReading(raw), agreements: parseAgreements(raw) };
  };
  const first = await read();
  const doubt = first.agreements?.some((a) => a.verdict === "doubt") ?? false;
  if (first.milestone && first.agreements && !doubt) return first;
  const second = await read().catch((e: unknown) => {
    if (!first.milestone && !first.agreements) throw e;
    return null;
  });
  return {
    milestone: first.milestone ?? second?.milestone ?? null,
    agreements: first.agreements?.map((a) => (a.verdict === "doubt" ? (second?.agreements?.find((b) => b.subject === a.subject) ?? a) : a)) ?? second?.agreements ?? null,
  };
}
