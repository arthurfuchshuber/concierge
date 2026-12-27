/**
 * A MENSAGEM CHEGOU? (27/12/2026). Envio sem resposta confiável (rede, 5xx, resposta sem o id) pode ter chegado ao
 * hóspede. Antes de repetir, procura o aviso que a plataforma manda de toda mensagem da conversa, já guardado por nós
 * (`webhook:message`), sem nenhuma chamada nova. Medido em 69 respostas da IA (3 dias): metade dos avisos chega em até
 * 2 s e 95% em até 16 s, por isso as três consultas somam 16 s.
 */

const CHECK_WAITS_MS = process.env["VITEST"] ? [0, 0, 0] : [3_000, 5_000, 8_000];
/** Folga entre o relógio do envio e o do registro do aviso. */
const CLOCK_SLACK_MS = 5_000;

/** Pode ter chegado e não conseguimos confirmar: quem chama nunca repete nem manda por outro caminho. */
export class DeliveryUnconfirmedError extends Error {
  constructor() {
    super("sem confirmação do Airbnb; confira a conversa antes de enviar de novo");
    this.name = "DeliveryUnconfirmedError";
  }
}

export type DeliveryCheck = { found: string } | "absent" | "unreadable";

const norm = (x: unknown) =>
  String(x ?? "")
    .replace(/\s+/g, " ")
    .trim();

export async function findDeliveredMessage(
  threadId: string,
  text: string,
  sentAtMs: number,
): Promise<DeliveryCheck> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  for (const wait of CHECK_WAITS_MS) {
    await new Promise((r) => setTimeout(r, wait));
    const { data, error } = await supabaseAdmin
      .from("channex_raw_records")
      .select("payload")
      .eq("entity_type", "webhook:message")
      .gte("first_seen_at", new Date(sentAtMs - CLOCK_SLACK_MS).toISOString())
      .eq("payload->payload->>message_thread_id", threadId)
      .limit(50);
    if (error) return "unreadable";
    for (const r of data ?? []) {
      const m = (r.payload as { payload?: Record<string, unknown> } | null)?.payload;
      if (!m || String(m["sender"] ?? "") === "guest" || norm(m["message"]) !== norm(text))
        continue;
      const id = m["id"] ?? m["ota_message_id"];
      if (id != null) return { found: String(id) };
    }
  }
  return "absent";
}
