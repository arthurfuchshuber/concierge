/**
 * Leitura da fala da equipe (M7.5.58, 26/12/2026, titular: nada decide por palavra). Quem entende se o hóspede já entrou
 * ou já saiu é sempre a IA, com a conversa, a data e a hora na mão; nenhuma redação dá baixa nem impede baixa sozinha.
 * `decide.ts` confere os fatos (reserva, dia, card pendente). Puro: a chamada ao modelo é injetada.
 */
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
}

export type ReadingMessage = { role: "system" | "user"; content: string };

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
        `Marcos possíveis agora: ${i.allowed.join(", ")}. Responda só JSON: {"milestone":"checkin_done|checkout_done|none","confidence":0..1}.`,
    },
    {
      role: "user",
      content:
        `Agora: ${i.today} ${i.nowHm} (horário do imóvel). Estadia: entrada ${i.checkinDate ?? "?"}, saída ${i.checkoutDate ?? "?"}.\n` +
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
