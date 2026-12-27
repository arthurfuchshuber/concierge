/**
 * M7.5.18 PR 2 — INTEGRAÇÃO DA ESPERA ADAPTATIVA (Airbnb). Atrás da chave `GUEST_AI_ADAPTIVE_WAIT=on` (só o titular
 * cria; ausente = comportamento anterior, 4 s de respiro no webhook). Usa os objetos de banco do PR 600 (lotes,
 * tentativas com `claim_epoch`, outbox). Nada aqui lê o texto do hóspede: o código decide QUANDO gerar; o modelo
 * decide O QUE dizer.
 *
 * Contrato (desenho REV 7):
 *  - o webhook só REGISTRA a mensagem no lote (`guest_ai_lot_upsert`) e despacha o turno; a espera acontece no turno
 *    despachado (limite longo), nunca no webhook (a plataforma o encerra em ~30 s);
 *  - cada mensagem despacha o seu turno; só o turno da mensagem MAIS NOVA do lote segue (os outros saem);
 *  - base 12 s, teto 20 s a partir da 1ª mensagem do lote, uma extensão por sinal estrutural (S1/S2);
 *  - qualquer falha do registro (chave ausente, migration não aplicada, erro de RPC) devolve `null` e o fluxo
 *    anterior roda sem mudança.
 */
import { LOT_BASE_MS, arrivedInLastThird, decideWait, type WaitReason } from "./guest-ai/adaptive-wait";

export const ADAPTIVE_WAIT_KEY = "GUEST_AI_ADAPTIVE_WAIT";

/** Só o valor exato "on" liga; qualquer outra coisa (inclusive ausente) mantém o fluxo anterior. */
export function adaptiveWaitEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return (env[ADAPTIVE_WAIT_KEY] ?? "").trim().toLowerCase() === "on";
}

export interface LotRegistration {
  lotId: string;
  version: number;
  isNew: boolean;
  deferred: boolean;
}

/** Registra a mensagem no lote. `null` = não foi possível (o chamador segue pelo fluxo anterior). */
export async function registerLotMessage(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  p: { conversationId: string; propertyId: string; messageId: string; receivedAtIso: string; lateWebhook?: boolean },
): Promise<LotRegistration | null> {
  try {
    // tentativas com lease vencido voltam a `waiting` antes de registrar (a mensagem nova assume o lote)
    await admin.rpc("guest_ai_lot_sweep_expired");
    const { data, error } = await admin.rpc("guest_ai_lot_upsert", {
      p_conversation_id: p.conversationId,
      p_property_id: p.propertyId,
      p_message_id: p.messageId,
      p_received_at: p.receivedAtIso,
      p_late_webhook: p.lateWebhook === true,
    });
    if (error) {
      console.error("[adaptive-wait] registro no lote falhou; fluxo anterior", error.message ?? "erro");
      return null;
    }
    const row = Array.isArray(data) ? data[0] : data;
    if (!row || typeof row.lot_id !== "string") return null;
    return { lotId: row.lot_id, version: Number(row.content_version), isNew: row.is_new === true, deferred: row.deferred === true };
  } catch (e) {
    console.error("[adaptive-wait] registro no lote lançou; fluxo anterior", e instanceof Error ? e.message : "erro");
    return null;
  }
}

export interface LotSnapshot {
  lotState: "waiting" | "in_progress" | "closed";
  version: number;
  firstLotMs: number;
  newestMessageId: string;
  arrivalsMs: number[];
}

/** Acesso ao lote (injetável nos testes). */
export interface LotStore {
  read(lotId: string): Promise<LotSnapshot | null>;
  claim(lotId: string, messageId: string, version: number, owner: string): Promise<{ attemptId: string; epoch: number } | null>;
}

export type LotWaitResult =
  | { kind: "claimed"; attemptId: string; epoch: number; version: number; waitedMs: number; reason: WaitReason }
  | { kind: "exit"; reason: "closed" | "newer_message_owns_lot" | "already_claimed" | "lot_unreadable" };

/**
 * Espera o fim da janela do lote e reivindica a tentativa. Cada volta relê o lote: mensagem nova muda a versão e a
 * mensagem mais nova; este turno só segue se a SUA mensagem ainda for a mais nova.
 */
export async function awaitLotClaim(
  store: LotStore,
  p: { lotId: string; messageId: string; lateWebhook: boolean; owner: string; now?: () => number; sleep?: (ms: number) => Promise<void>; maxLoops?: number },
): Promise<LotWaitResult> {
  const now = p.now ?? Date.now;
  const sleep = p.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const startedMs = now();
  let lastReason: WaitReason = "base";
  for (let i = 0; i < (p.maxLoops ?? 200); i++) {
    const lot = await store.read(p.lotId);
    if (!lot) return { kind: "exit", reason: "lot_unreadable" };
    if (lot.lotState === "closed") return { kind: "exit", reason: "closed" };
    if (lot.newestMessageId !== p.messageId) return { kind: "exit", reason: "newer_message_owns_lot" };
    if (lot.lotState === "in_progress") return { kind: "exit", reason: "already_claimed" };
    const nowMs = now();
    const d = decideWait({
      nowMs,
      firstLotMs: lot.firstLotMs,
      s1: arrivedInLastThird(lot.firstLotMs, lot.arrivalsMs),
      s2: p.lateWebhook,
      extended: false, // a única extensão é o trecho base→teto; o teto absoluto impede uma segunda
    });
    lastReason = d.reason;
    if (d.action === "wait") {
      await sleep(Math.max(50, Math.min(d.untilMs - nowMs, 1_000)));
      continue;
    }
    const claimed = await store.claim(p.lotId, p.messageId, lot.version, p.owner);
    if (claimed) return { kind: "claimed", ...claimed, version: lot.version, waitedMs: Math.max(0, now() - startedMs), reason: lastReason };
    // perdeu a corrida (mensagem nova entre a leitura e a reivindicação): relê
  }
  return { kind: "exit", reason: "lot_unreadable" };
}

/** `LotStore` real, sobre o cliente de servidor. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function supabaseLotStore(admin: any): LotStore {
  return {
    async read(lotId) {
      const { data: lot } = await admin
        .from("guest_ai_lots")
        .select("lot_state, content_version, first_lot_at, newest_message_id")
        .eq("id", lotId)
        .maybeSingle();
      if (!lot) return null;
      const { data: msgs } = await admin.from("guest_ai_lot_messages").select("received_at").eq("lot_id", lotId);
      const arrivalsMs = ((msgs ?? []) as Array<{ received_at: string }>).map((m) => Date.parse(m.received_at)).filter((n) => Number.isFinite(n));
      return {
        lotState: lot.lot_state,
        version: Number(lot.content_version),
        firstLotMs: Date.parse(lot.first_lot_at),
        newestMessageId: lot.newest_message_id,
        arrivalsMs,
      };
    },
    async claim(lotId, messageId, version, owner) {
      const { data, error } = await admin.rpc("guest_ai_attempt_claim", {
        p_lot_id: lotId,
        p_message_id: messageId,
        p_version: version,
        p_owner: owner,
        p_lease_seconds: 150,
      });
      if (error) return null;
      const row = Array.isArray(data) ? data[0] : data;
      if (!row || typeof row.attempt_id !== "string") return null;
      return { attemptId: row.attempt_id, epoch: Number(row.claim_epoch) };
    },
  };
}

/** Chamadas de banco da tentativa (todas devolvem valor seguro em erro: nunca lançam). */
export const lotCalls = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async generating(admin: any, attemptId: string, epoch: number): Promise<boolean> {
    const { data, error } = await admin.rpc("guest_ai_attempt_generating", { p_attempt_id: attemptId, p_epoch: epoch });
    return !error && data === true;
  },
  /** Ponto sem retorno: devolve o id da outbox ou `null` (não pode enviar). */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async toSending(admin: any, attemptId: string, epoch: number, text: string): Promise<string | null> {
    const { data, error } = await admin.rpc("guest_ai_attempt_to_sending", { p_attempt_id: attemptId, p_epoch: epoch, p_reply_text: text });
    return !error && typeof data === "string" ? data : null;
  },
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async resolve(admin: any, outboxId: string, result: "sent" | "failed" | "ambiguous", externalId: string | null): Promise<boolean> {
    const { data, error } = await admin.rpc("guest_ai_outbox_resolve", { p_outbox_id: outboxId, p_result: result, p_external_id: externalId });
    return !error && data === true;
  },
  /**
   * Resolução com CONFIRMAÇÃO (GOV-1 do GPT): a falha do RPC não pode deixar o lote preso sem que se saiba. Repete (seguro:
   * a função é monotônica) e, a cada falha, LÊ o estado da outbox para separar "não aplicada" de "aplicada cuja resposta
   * se perdeu". Nunca reenvia ao Airbnb e nunca aceita resolução terminal conflitante.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async resolveConfirmed(admin: any, outboxId: string, result: "sent" | "failed" | "ambiguous", externalId: string | null, sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms))): Promise<"resolved" | "already" | "conflict" | "unconfirmed"> {
    for (let i = 0; i < 3; i++) {
      if (i > 0) await sleep(i * 300);
      const { data, error } = await admin.rpc("guest_ai_outbox_resolve", { p_outbox_id: outboxId, p_result: result, p_external_id: externalId });
      if (!error && data === true) return "resolved";
      try {
        const { data: row } = await admin.from("guest_ai_outbox").select("outbox_state").eq("id", outboxId).maybeSingle();
        const st = (row as { outbox_state?: string } | null)?.outbox_state;
        if (st === result) return "already"; // aplicada; só a resposta se perdeu (ou outro worker resolveu igual)
        if (st === "sent" || st === "failed") return "conflict"; // desfecho terminal diferente: não muda
      } catch {
        /* silent — leitura de conferência falhou; tenta de novo e, esgotadas as tentativas, devolve unconfirmed */
      }
    }
    return "unconfirmed";
  },
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async abort(admin: any, attemptId: string, epoch: number, closeLot: boolean): Promise<boolean> {
    const { data, error } = await admin.rpc("guest_ai_attempt_abort", { p_attempt_id: attemptId, p_epoch: epoch, p_close_lot: closeLot });
    return !error && data === true;
  },
};

/** Resultado da entrega no Airbnb → resultado da outbox. `unconfirmed` (pode ter chegado) e `delivery_failed` são ambíguos. */
export function outboxResultFor(r: { ok: boolean; failure?: string }): "sent" | "failed" | "ambiguous" {
  if (r.ok) return "sent";
  if (r.failure === "delivery_failed" || r.failure === "unconfirmed") return "ambiguous";
  return "failed"; // duplicata suprimida, remetente estrito recusado, texto vazio: nada foi enviado
}

/** Um envio ambíguo sem desfecho há mais que isto vira `failed` (a equipe já foi avisada pela falha de entrega). */
export const AMBIGUOUS_MAX_AGE_MS = 600_000;
/** Outbox `pending` (intenção gravada, sem desfecho) há mais que o lease (150 s) com folga: recuperável sem reenviar. */
export const PENDING_MAX_AGE_MS = 300_000;

/** Fecha envios ambíguos antigos da conversa para não segurar mensagens do hóspede para sempre. Nunca lança. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function resolveStaleAmbiguous(admin: any, conversationId: string, nowMs: number = Date.now()): Promise<number> {
  try {
    const { data } = await admin
      .from("guest_ai_outbox")
      .select("id, updated_at, outbox_state")
      .eq("conversation_id", conversationId)
      .in("outbox_state", ["ambiguous", "pending"]);
    let n = 0;
    for (const o of (data ?? []) as Array<{ id: string; updated_at: string; outbox_state?: string }>) {
      // `pending` esquecida (entrega feita e resolução perdida, ou worker morto) só é recuperada passado o lease com folga;
      // recuperar nunca reenvia: a outbox só muda de estado, e o lote seguinte abre com as mensagens adiadas.
      const maxAge = o.outbox_state === "pending" ? PENDING_MAX_AGE_MS : AMBIGUOUS_MAX_AGE_MS;
      if (nowMs - Date.parse(o.updated_at) >= maxAge && (await lotCalls.resolve(admin, o.id, "failed", null))) n++;
    }
    return n;
  } catch (e) {
    console.error("[adaptive-wait] envios ambíguos não conferidos", e instanceof Error ? e.message : "erro");
    return 0;
  }
}

/** Contingência do despacho: sem o turno longo não há extensão; só o respiro curto de antes. */
export const DISPATCH_FALLBACK_REASON = "dispatch_fallback_no_extension";
export const DISPATCH_FALLBACK_QUIET_MS = Math.min(4_000, LOT_BASE_MS);
