/**
 * A PAUSA DA IA — uma regra só, um lugar só (11/09/2026).
 *
 * Antes disto, "pausar" era escrever `ai_paused: true` em seis lugares
 * diferentes (assumir, transferir, reabrir, mandar mensagem, anexar arquivo,
 * enviar WhatsApp) e "despausar" era outra pessoa lembrar de clicar. Nenhum
 * deles tinha prazo. O resultado está no banco: conversa pausada desde 10/09
 * porque alguém clicou em "Assumir" e a vida seguiu. E como conversa pausada
 * nunca volta para a IA — nem quando o hóspede escreve de novo — o hóspede
 * seguinte fala com o silêncio.
 *
 * A regra, decidida com o produto:
 *
 *  · falar DIRETO com o hóspede pausa a IA por 10 minutos (decisão do titular, 15/11/2026; foram 60 entre 11 e
 *    15/11). Passados os 10 minutos a IA volta, mas um chamado de ocorrência aberto ou uma decisão pendente continuam
 *    valendo: o chamado protege só o assunto dele (a IA conversa sobre o resto) e a decisão pendente a mantém calada;
 *  · cada nova mensagem do atendente renova os 10 minutos, então uma conversa
 *    longa nunca é interrompida no meio;
 *  · passou o prazo, a IA volta sozinha — sem cron, sem ninguém clicar;
 *  · "Devolver agora" continua valendo a qualquer momento;
 *  · ASSUMIR a conversa não pausa nada. Assumir é dizer "esse caso é meu";
 *    silenciar a IA é outra decisão, e só acontece quando você de fato fala.
 *
 * A expiração é PREGUIÇOSA: lida no momento em que a conversa é usada. Não há
 * janela em que o banco diga "pausada" e o código pense o contrário, e não há
 * um relógio novo para alguém esquecer de agendar — erro que este projeto já
 * cometeu três vezes.
 */

/** Quanto tempo a IA fica em silêncio depois de uma fala direta do atendente. */
export const PAUSE_MINUTES = 10;

/** O carimbo de validade da pausa, a partir de agora. */
export function pausedUntilFromNow(minutes = PAUSE_MINUTES): string {
  return new Date(Date.now() + minutes * 60_000).toISOString();
}

/** O patch que pausa (ou renova a pausa) — use sempre este, nunca `ai_paused` solto. */
export function pausePatch(minutes = PAUSE_MINUTES): {
  ai_paused: true;
  paused_until: string;
} {
  return { ai_paused: true, paused_until: pausedUntilFromNow(minutes) };
}

/** O patch que devolve a conversa à IA. */
export function resumePatch(): { ai_paused: false; paused_until: null } {
  return { ai_paused: false, paused_until: null };
}

type ConvPause = { ai_paused?: boolean | null; paused_until?: string | null };

/**
 * A IA está calada AGORA?
 *
 * Não existe pausa sem prazo (regra do produto, 15/10/2026): toda pausa dura o
 * prazo de `PAUSE_MINUTES`. `paused_until` nulo ou inválido conta como pausa
 * já vencida — a IA volta a atender.
 */
export function isPausedNow(conv: ConvPause | null | undefined, now = Date.now()): boolean {
  if (!conv?.ai_paused) return false;
  const ate = conv.paused_until ? new Date(conv.paused_until).getTime() : NaN;
  if (Number.isNaN(ate)) return false;
  return ate > now;
}

/** Minutos que faltam para a IA voltar. `null` quando não há prazo. */
export function minutesLeft(conv: ConvPause | null | undefined, now = Date.now()): number | null {
  if (!conv?.ai_paused || !conv.paused_until) return null;
  const ate = new Date(conv.paused_until).getTime();
  if (Number.isNaN(ate)) return null;
  return Math.max(0, Math.ceil((ate - now) / 60_000));
}

/**
 * Lê o estado de pausa e, se tiver expirado, LIMPA no banco antes de seguir.
 *
 * É o único ponto que os caminhos de mensagem precisam chamar. Devolve `true`
 * quando a IA deve continuar calada.
 */
export async function resolvePause(
  // `unknown` de propósito: este helper é chamado com o client de serviço e
  // com o client do usuário, cujos tipos gerados são grandes o bastante para
  // estourar a inferência do TypeScript quando descritos estruturalmente.
  supabase: unknown,
  conversationId: string,
  conv: ConvPause | null | undefined,
): Promise<boolean> {
  if (!conv?.ai_paused) return false;
  if (isPausedNow(conv)) return true;

  // Expirou: devolve a conversa à IA agora, para que o próximo leitor — inclusive a voz ativa — já a veja livre.
  // Só a pausa LIDA é limpa (M7.5.68): se a equipe a renovou depois da leitura, nenhuma linha casa e a nova vale.
  // `paused_until` vai como o banco o devolveu, sem passar por `Date`, que perderia os microssegundos.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const table = () => (supabase as { from: (t: string) => any }).from("property_chat_conversations");
  let nothingCleared = false;
  try {
    const q = table().update(resumePatch()).eq("id", conversationId).eq("ai_paused", true);
    const { data, error } = await (conv.paused_until ? q.eq("paused_until", conv.paused_until) : q.is("paused_until", null)).select("id");
    if (!error && Array.isArray(data)) {
      if (data.length > 0) return false;
      nothingCleared = true;
    }
  } catch {
    /* silent — pause expiration failure ignored */
  }
  try {
    const { data, error } = await table().select("ai_paused, paused_until").eq("id", conversationId).maybeSingle();
    if (!error && data) return isPausedNow(data as ConvPause);
  } catch {
    /* silent — sem releitura, vale o que já se sabe */
  }
  // A pausa mudou e não deu para ler a nova ⇒ calada. Se nem a limpeza respondeu, vale a leitura: pausa vencida.
  return nothingCleared;
}

/**
 * Resíduo da fala do anfitrião no Airbnb (16/11/2026, titular: passada a pausa a IA retoma o controle).
 * `hostTakeoverPatch` grava `status = assigned` sem responsável; vencida a pausa, esse status não é posse de ninguém e
 * deixava a conversa na aba "Humano" para sempre. Devolve `true` quando a conversa deve voltar a `ai`: pausa vencida,
 * status `assigned` e NENHUM responsável atribuído (quem clicou em "Assumir" continua com a conversa). Puro.
 */
export function shouldReleaseHostTakeover(
  conv: { status?: string | null; assigned_to?: string | null } | null | undefined,
  pausedNow: boolean,
): boolean {
  if (!conv || pausedNow) return false;
  return (conv.status ?? "").toLowerCase() === "assigned" && !conv.assigned_to;
}
