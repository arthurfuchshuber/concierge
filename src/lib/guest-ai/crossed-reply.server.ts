/**
 * RESPOSTAS CRUZADAS (M7.5.99). Só servidor, só leitura.
 *
 * O hóspede escreve no instante em que a resposta à mensagem ANTERIOR está saindo. A fala entra na conversa depois da
 * mensagem nova e a barreira a tomava por resposta dela: a pergunta ficava sem resposta.
 * Princípio: uma fala só responde às mensagens que existiam quando ela foi escrita. Ela deixa de barrar com duas provas:
 *  1. VISTA: estava no histórico de quem escreveu o texto que vai sair (ele não a repete às cegas);
 *  2. ORIGEM ANTERIOR: é o texto de outro turno da conversa, cujo texto já estava pronto antes de a mensagem existir (o
 *     início não basta: uma nova tentativa pode ter lido a mensagem).
 * Falta uma, a origem é ambígua ou a leitura falha ⇒ a fala barra, como sempre barrou.
 */
import { evaluateSendBarrier, type BarrierInput, type BarrierVerdict } from "@/lib/guest-ai/send-barrier";

/** O envio troca formatação e espaços; só letras e números provam que é o mesmo texto. */
const bare = (s: unknown) => (typeof s === "string" ? s.replace(/[^\p{L}\p{N}]+/gu, "") : "");

/** Todas as gerações da conversa (elas expiram em 14 dias). Leitura cheia não prova que são todas. */
const MAX_TURNS = 1_000;

type Origin = { trigger_message_id: string; suggested_text: string | null; generation_finished_at: string | null };

async function repliesToEarlierMessages(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  conversationId: string,
  trigger: { id: string; createdAt: string },
  ids: string[],
): Promise<ReadonlySet<string>> {
  const none = new Set<string>();
  try {
    const [said, turns] = await Promise.all([
      admin.from("property_chat_messages").select("id, content").eq("conversation_id", conversationId).in("id", ids),
      admin
        .from("guest_ai_turns")
        .select("trigger_message_id, suggested_text, generation_finished_at")
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: false })
        .limit(MAX_TURNS),
    ]);
    if (said?.error || turns?.error || !Array.isArray(said?.data) || !Array.isArray(turns?.data)) return none;
    if (turns.data.length >= MAX_TURNS) return none; // pode haver outra origem fora da leitura
    const asked = Date.parse(trigger.createdAt);
    const proven = (said.data as Array<{ id: string; content: string | null }>).filter((m) => {
      const text = bare(m.content);
      const origins = (turns.data as Origin[]).filter((t) => text !== "" && bare(t.suggested_text) === text);
      return origins.length > 0 && origins.every((t) => t.trigger_message_id !== trigger.id && Date.parse(t.generation_finished_at ?? "") < asked);
    });
    return new Set(proven.map((m) => m.id));
  } catch {
    /* silent — sem a prova, a fala barra como sempre */
    return none;
  }
}

/** A barreira dos dois canais. Só consulta a origem quando a fala da IA é o único impedimento e toda ela já foi vista. */
export async function sendVerdict(admin: unknown, conversationId: string, input: BarrierInput, seen: readonly string[] = []): Promise<BarrierVerdict> {
  const verdict = evaluateSendBarrier(input);
  if (!verdict.abort || verdict.reason !== "newer_ai_message" || !input.triggerCreatedAt) return verdict;
  if (evaluateSendBarrier({ ...input, crossedReplyIds: new Set(seen) }).abort) return verdict;
  const ids = (input.rowsAfter ?? []).map((r) => r.id).filter((id) => seen.includes(id));
  const crossed = await repliesToEarlierMessages(admin, conversationId, { id: input.triggerId, createdAt: input.triggerCreatedAt }, ids);
  const final = evaluateSendBarrier({ ...input, crossedReplyIds: crossed });
  if (!final.abort) console.log("[barreira] a fala da IA respondia à mensagem anterior: a resposta segue", conversationId, crossed.size);
  return final;
}
