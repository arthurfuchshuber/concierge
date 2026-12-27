/**
 * A MENSAGEM CHEGOU? (27/12/2026). Envio sem resposta confiável (rede, 5xx, resposta sem o id) pode ter chegado ao
 * hóspede. Antes de repetir, procura o aviso que a plataforma manda de toda mensagem da conversa, já guardado por nós
 * (`webhook:message`), sem nenhuma chamada nova. Medido em 69 respostas da IA (3 dias): metade dos avisos chega em até
 * 2 s, 95% em até 16 s e o mais lento levou 72 s.
 *
 * Só o turno da IA repete (`Resend`), depois de 45 s sem achar a mensagem. RISCO QUE SOBRA: mensagem entregue cujo aviso
 * demore mais que isso ainda pode sair de novo. Quem escreve é uma pessoa: nunca repete sozinha.
 */

/** Uma consulta depois de cada espera: 16 s para quem não repete, 45 s antes de uma repetição. */
const SHORT_WAITS_MS = [3_000, 5_000, 8_000];
const RESEND_WAITS_MS = [...SHORT_WAITS_MS, 9_000, 10_000, 10_000];
const pause = (ms: number) => new Promise((r) => setTimeout(r, process.env["VITEST"] ? 0 : ms));

/** Prazo de cada chamada de envio à plataforma. */
export const SEND_TIMEOUT_MS = 15_000;

/** Licença para tentar de novo. Sem ela, em dúvida o envio para. */
export type Resend = {
  /** Fim do tempo da requisição que envia: nenhuma tentativa começa sem caber antes disto. */
  until: number;
  /** A barreira do turno, relida agora: `false` = hóspede escreveu de novo ou há uma pessoa na conversa. */
  allowed: () => Promise<boolean>;
};

/** Folga entre o relógio do envio e o do registro do aviso. */
const CLOCK_SLACK_MS = 5_000;

/** Pode ter chegado e não conseguimos confirmar: quem chama nunca repete nem manda por outro caminho. */
export class DeliveryUnconfirmedError extends Error {
  constructor() {
    super("sem confirmação do Airbnb; confira a conversa antes de enviar de novo");
    this.name = "DeliveryUnconfirmedError";
  }
}

/** A conversa mudou durante o envio: a resposta não sai mais, e quem chama segue o fluxo de turno descartado. */
export class SendSupersededError extends Error {
  constructor() {
    super("a conversa mudou durante o envio");
    this.name = "SendSupersededError";
  }
}

export type DeliveryCheck = { found: string } | "absent" | "unreadable";

const norm = (x: unknown) =>
  String(x ?? "")
    .replace(/\s+/g, " ")
    .trim();

async function lookUp(threadId: string, text: string, sentAtMs: number): Promise<DeliveryCheck> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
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
    if (!m || String(m["sender"] ?? "") === "guest" || norm(m["message"]) !== norm(text)) continue;
    const id = m["id"] ?? m["ota_message_id"];
    if (id != null) return { found: String(id) };
  }
  return "absent";
}

/** O rastro de UM envio em dúvida, da primeira tentativa em diante. Nunca lança. */
export function deliveryTrace(
  threadId: string,
  text: string,
  resend?: Resend,
  onDoubt?: () => Promise<void>,
) {
  const sentAt = Date.now();
  let doubted = false;
  const look = () =>
    lookUp(threadId, text, sentAt).catch((e): DeliveryCheck => {
      console.error(
        "[airbnb-delivery] conferência indisponível",
        e instanceof Error ? e.message : e,
      );
      return "unreadable";
    });
  return {
    /** Depois de uma tentativa sem resposta confiável: espera o aviso, sem passar do prazo do turno. */
    async check(): Promise<DeliveryCheck> {
      if (!doubted) await onDoubt?.();
      doubted = true;
      for (const wait of resend ? RESEND_WAITS_MS : SHORT_WAITS_MS) {
        if (resend && Date.now() + wait > resend.until) break;
        await pause(wait);
        const seen = await look();
        if (seen !== "absent") return seen;
      }
      return "absent";
    },
    /** Colado em cada nova tentativa, pela mesma conta ou por outra: ainda pode sair? */
    async mayRetry(): Promise<"go" | "superseded" | "unconfirmed" | { found: string }> {
      if (doubted && !resend) return "unconfirmed";
      if (resend && !(await resend.allowed())) return "superseded";
      if (!doubted) return "go";
      if (Date.now() + SEND_TIMEOUT_MS > resend!.until) return "unconfirmed";
      const seen = await look();
      return seen === "absent" ? "go" : seen === "unreadable" ? "unconfirmed" : seen;
    },
  };
}
export type DeliveryTrace = ReturnType<typeof deliveryTrace>;
