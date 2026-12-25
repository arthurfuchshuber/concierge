// POSSE DO TURNO (M7.2 · 7.2.3, 25/12/2026): uma execução por vez e uma resposta por pergunta.
//
// Retomar uma pergunta enquanto o turno original ainda rodava dava duas execuções (e dois custos). Agora quem roda grava
// na própria pergunta (`meta.turn`) um `runId` e um sinal de vida renovado a cada 15 s. Quem quer retomar só assume com
// o sinal vencido, por uma atualização condicionada ao `runId` que leu: o banco deixa passar uma só.
//
// Posse é COORDENAÇÃO, nunca autoridade: a pessoa pode gravar o próprio `meta`, então ele não decide acesso, orçamento,
// dono da conversa nem confirmação de ação. A garantia de resposta única não depende da posse: vem do id derivado da
// pergunta (`derivedMessageId`), que a chave primária não aceita duas vezes.
//
// Premissa registrada: a diferença de relógio entre servidores fica abaixo de 30 s (vencimento de 45 s, sinal de 15 s).
// (Comentários de linha de propósito: bloco longo em `src/lib/` entra na base do Assistente do Painel.)
import { turnMetaOf, turnSignal, type StoredTurn } from "./turn-trace";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyClient = { from: (t: string) => any };

export const TURN_BEAT_MS = 15_000;
/** Nenhum turno passa disso (prazo de segurança da rota): depois, um processo preso para de dizer que está vivo. */
const MAX_BEATING_MS = 300_000;

/** `unknown` = o banco não respondeu: não prova posse nem perda. */
export type Ownership = "mine" | "lost" | "unknown";

export class TurnLease {
  private timer: ReturnType<typeof setInterval> | null = null;
  private queue: Promise<Ownership> = Promise.resolve("mine");
  private lost = false;

  private constructor(
    private readonly db: AnyClient,
    private readonly q: { id: string; userId: string; meta: Record<string, unknown> },
    private turn: StoredTurn & { runId: string },
  ) {}

  /** Marca que vai junto com a pergunta nova, no mesmo INSERT: a posse nasce com ela. */
  static newTurn(startedAtMs: number): StoredTurn & { runId: string } {
    const at = new Date(startedAtMs).toISOString();
    return {
      v: 1,
      state: "running",
      startedAt: at,
      runId: crypto.randomUUID(),
      beatAt: at,
    };
  }

  static held(
    db: AnyClient,
    q: { id: string; userId: string; meta: Record<string, unknown> },
    turn: StoredTurn & { runId: string },
  ): TurnLease {
    const lease = new TurnLease(db, q, turn);
    lease.start();
    return lease;
  }

  /**
   * Assume uma pergunta parada. `alive` = outro turno ainda dá sinal (ou ganhou a disputa); `unknown` = o banco não
   * confirmou a troca, e sem posse confirmada ninguém retoma.
   */
  static async take(
    db: AnyClient,
    q: { id: string; userId: string; meta: Record<string, unknown> },
    nowMs = Date.now(),
  ): Promise<TurnLease | "alive" | "unknown"> {
    if (turnSignal(q.meta, nowMs) === "alive") return "alive";
    const lease = new TurnLease(db, q, TurnLease.newTurn(nowMs));
    const got = await lease.write(turnMetaOf(q.meta)?.runId ?? null);
    if (got === "lost") return "alive";
    if (got === "unknown") return "unknown";
    lease.start();
    return lease;
  }

  private start(): void {
    const since = Date.now();
    this.timer = setInterval(() => {
      if (this.lost || Date.now() - since > MAX_BEATING_MS) return this.stop();
      void this.renew();
    }, TURN_BEAT_MS);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Renova o sinal e diz se a pergunta ainda é deste turno. As gravações vão em fila: a mais nova nunca é desfeita. */
  renew(): Promise<Ownership> {
    this.queue = this.queue.then(async () => {
      if (this.lost) return "lost";
      this.turn = { ...this.turn, beatAt: new Date().toISOString() };
      const got = await this.write(this.turn.runId);
      if (got === "lost") {
        this.lost = true;
        this.stop();
      }
      return got;
    });
    return this.queue;
  }

  private async write(expectedRunId: string | null): Promise<Ownership> {
    try {
      const base = this.db
        .from("assistant_messages")
        .update({ meta: { ...this.q.meta, turn: this.turn } })
        .eq("id", this.q.id)
        .eq("user_id", this.q.userId);
      const { data, error } = await (
        expectedRunId === null
          ? base.is("meta->turn->>runId", null)
          : base.eq("meta->turn->>runId", expectedRunId)
      ).select("id");
      if (error || !Array.isArray(data)) return "unknown";
      return data.length ? "mine" : "lost";
    } catch {
      return "unknown";
    }
  }
}

/**
 * Id da resposta (ou do registro de falha) de uma pergunta: sempre o mesmo para a mesma pergunta, então a chave primária
 * recusa a segunda gravação mesmo no mesmo instante. Falha usa outro id e nunca ocupa o lugar da resposta.
 */
export async function derivedMessageId(
  questionId: string,
  kind: "resposta" | "falha",
): Promise<string> {
  const bytes = new TextEncoder().encode(`assistant-turn:${kind}:${questionId}`);
  const b = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)).slice(0, 16);
  b[6] = (b[6]! & 0x0f) | 0x80; // UUID v8 (conteúdo definido pela aplicação, RFC 9562)
  b[8] = (b[8]! & 0x3f) | 0x80;
  const hex = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-");
}
