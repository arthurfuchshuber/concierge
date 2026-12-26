/**
 * C.2 · B5 — circuito por fornecedor, EM MEMÓRIA do Worker (decisão (d) do GPT; sem migration, sem banco).
 *
 * AJ-05 (parecer do GPT, 16/12/2026):
 *  - 1 evento por chamada ao provedor, nunca por turno.
 *  - Falha elegível: rede, 429, 5xx (os códigos da reserva da A3) e o prazo da chamada estourado. Não contam:
 *    cancelamento de quem chamou, pedido inválido (400/422), autenticação, crédito, 404, resposta inválida/truncada.
 *  - Janela móvel de 60 s; taxa avaliada só com 6+ eventos. Abre com 3 falhas seguidas ou taxa ≥ 50%.
 *  - Aberto 30 s, depois meio-aberto: UMA chamada de prova por vez. A vaga é tomada de forma síncrona em `acquire`
 *    (o Worker é de uma thread só), vale 20 s e é liberada ao liquidar a permissão (no `finally` de quem chama);
 *    cancelamento libera sem contar. Sucesso fecha; falha reabre.
 *  - 10 min sem eventos: volta a fechado, limpo.
 *  - Não é global, não é autorização, não é por conta: é por FORNECEDOR, nesta instância do Worker. Exceção de
 *    26/12/2026: modelo com irmão na família tem circuito próprio (`breakerKey` no catálogo).
 */
import type { LlmErrorCode } from "../contracts";

export const BREAKER_WINDOW_MS = 60_000;
export const BREAKER_MIN_EVENTS = 6;
export const BREAKER_FAIL_RATE = 0.5;
export const BREAKER_CONSECUTIVE = 3;
export const BREAKER_OPEN_MS = 30_000;
export const BREAKER_PROBE_TTL_MS = 20_000;
export const BREAKER_IDLE_RESET_MS = 10 * 60_000;

export type BreakerState = "closed" | "open" | "half_open";
export type CallVerdict = "ok" | "fail" | "ignore";

/** Falhas que contam para o circuito (AJ-05). */
export const BREAKER_FAIL_CODES: ReadonlySet<LlmErrorCode> = new Set<LlmErrorCode>(["network", "rate_limited", "provider_unavailable", "timeout"]);

/** Veredito de uma chamada para o circuito. `timedOut` = o prazo DA CHAMADA estourou (não o cancelamento de quem chamou). */
export function verdictFor(outcome: "ok" | LlmErrorCode, timedOut = false): CallVerdict {
  if (outcome === "ok") return "ok";
  if (timedOut) return "fail";
  return BREAKER_FAIL_CODES.has(outcome) ? "fail" : "ignore";
}

export interface BreakerPermit {
  vendor: string;
  probe: boolean;
  /** Liquida a chamada (idempotente: só a 1ª vale). */
  settle(verdict: CallVerdict): void;
}

interface VendorState {
  state: "closed" | "open";
  openedAt: number;
  events: { t: number; fail: boolean }[];
  consecutive: number;
  probeUntil: number | null;
  lastAt: number;
}

export type BreakerEvent = "abriu" | "meio_aberto" | "prova" | "fechou" | "reabriu" | "bloqueou";

export interface CircuitBreakerOptions {
  now?: () => number;
  onEvent?: (vendor: string, event: BreakerEvent) => void;
}

export class CircuitBreaker {
  private readonly vendors = new Map<string, VendorState>();
  private readonly now: () => number;
  private readonly onEvent: (vendor: string, event: BreakerEvent) => void;

  constructor(opts: CircuitBreakerOptions = {}) {
    this.now = opts.now ?? (() => Date.now());
    this.onEvent =
      opts.onEvent ??
      ((vendor, event) => {
        console.info("[ai-router]", JSON.stringify({ vendor, event }));
      });
  }

  private emit(vendor: string, event: BreakerEvent) {
    try {
      this.onEvent(vendor, event);
    } catch {
      /* registro nunca derruba a chamada */
    }
  }

  private get(vendor: string): VendorState {
    const t = this.now();
    let s = this.vendors.get(vendor);
    if (!s || t - s.lastAt >= BREAKER_IDLE_RESET_MS) {
      s = { state: "closed", openedAt: 0, events: [], consecutive: 0, probeUntil: null, lastAt: t };
      this.vendors.set(vendor, s);
    }
    return s;
  }

  /** Estado observável agora (aberto há 30 s ou mais = meio-aberto). */
  state(vendor: string): BreakerState {
    const s = this.get(vendor);
    if (s.state === "closed") return "closed";
    return this.now() - s.openedAt >= BREAKER_OPEN_MS ? "half_open" : "open";
  }

  private probeFree(s: VendorState): boolean {
    return s.probeUntil === null || this.now() >= s.probeUntil;
  }

  /** Pode chamar este fornecedor agora? NÃO reserva a vaga de prova (para a escolha da rota). */
  canUse(vendor: string): boolean {
    const st = this.state(vendor);
    if (st === "closed") return true;
    if (st === "open") return false;
    return this.probeFree(this.get(vendor));
  }

  /** Reserva a chamada (síncrono). `null` = fornecedor indisponível agora; a vaga de prova nunca é contornada. */
  acquire(vendor: string): BreakerPermit | null {
    const st = this.state(vendor);
    const s = this.get(vendor);
    if (st === "open") {
      this.emit(vendor, "bloqueou");
      return null;
    }
    let probe = false;
    if (st === "half_open") {
      if (!this.probeFree(s)) {
        this.emit(vendor, "bloqueou");
        return null;
      }
      s.probeUntil = this.now() + BREAKER_PROBE_TTL_MS;
      probe = true;
      this.emit(vendor, "prova");
    }
    let done = false;
    return {
      vendor,
      probe,
      settle: (verdict: CallVerdict) => {
        if (done) return;
        done = true;
        this.record(vendor, verdict, probe);
      },
    };
  }

  private record(vendor: string, verdict: CallVerdict, probe: boolean) {
    const s = this.get(vendor);
    const t = this.now();
    s.lastAt = t;
    if (probe) s.probeUntil = null;
    if (verdict === "ignore") return;
    const fail = verdict === "fail";
    if (probe) {
      if (fail) {
        s.state = "open";
        s.openedAt = t;
        s.events = [];
        s.consecutive = 0;
        this.emit(vendor, "reabriu");
      } else {
        s.state = "closed";
        s.events = [];
        s.consecutive = 0;
        this.emit(vendor, "fechou");
      }
      return;
    }
    if (s.state === "open") return; // chamada que começou antes de abrir: já não muda nada
    s.events = s.events.filter((e) => t - e.t < BREAKER_WINDOW_MS);
    s.events.push({ t, fail });
    s.consecutive = fail ? s.consecutive + 1 : 0;
    const fails = s.events.filter((e) => e.fail).length;
    const rateTrips = s.events.length >= BREAKER_MIN_EVENTS && fails / s.events.length >= BREAKER_FAIL_RATE;
    if (fail && (s.consecutive >= BREAKER_CONSECUTIVE || rateTrips)) {
      s.state = "open";
      s.openedAt = t;
      s.events = [];
      s.consecutive = 0;
      this.emit(vendor, "abriu");
    }
  }
}

/** Circuito compartilhado desta instância do Worker (por fornecedor; nunca por conta). */
export const sharedBreaker = new CircuitBreaker();
