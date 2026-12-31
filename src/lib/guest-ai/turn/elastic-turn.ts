/**
 * Passagem entre os dois modelos na IA do hóspede (base elástica, 26/12/2026). As regras são as do núcleo
 * (`ai-core/elasticity.ts`), as mesmas do Painel; aqui fica só o que é deste canal: uma ida e uma volta por TURNO
 * (somando as novas tentativas) e a reserva de custo no banco antes de o caso ir ao GPT.
 */
import { catalogSpec, MODEL_TITULAR, type ModelSpec } from "@/lib/ai-core/catalog";
import { HANDOFF_MIN_MS, HandoffLedger, type HandoffRefusal } from "@/lib/ai-core/elasticity";

/**
 * Teto do turno depois de uma passagem autorizada e teto da conversa por dia (US$). Valem só com `GUEST_AI_ELASTIC`
 * ligada e só no turno em que o banco autorizou a passagem; nos demais, o teto continua `TURN_MAX_COST_USD`.
 */
export const HANDOFF_TURN_CEILING_USD = 2;
export const HANDOFF_CONVERSATION_DAILY_USD = 4;

/** Tempo guardado para quem passou o caso concluir, se quem recebeu falhar. */
export const HANDOFF_RETURN_RESERVE_MS = 12_000;

export interface ElasticTurnDeps {
  /** Principal do turno (Gemini). */
  primary: ModelSpec;
  canUse: (target: ModelSpec) => boolean;
  /**
   * A equipe assumiu a conversa enquanto a IA pensava? Relido antes de gastar com o outro modelo. Leitura que falha ou
   * vem indisponível conta como "sim": a passagem é recusada e a IA conclui no modelo em que está.
   */
  teamTookOver: () => Promise<boolean>;
  /** Reserva atômica no banco. Devolve o teto autorizado, ou `null` (recusada, ausente ou com erro). */
  reserve: () => Promise<number | null>;
}

export class ElasticTurn {
  readonly ledger = new HandoffLedger();
  /** Teto do turno em vigor depois da autorização; `null` = o de sempre. */
  ceilingUsd: number | null = null;
  /** Modelo em que o caso está depois de uma passagem; `null` = nunca passou. */
  active: string | null = null;
  /** Rastro: só códigos fechados. */
  readonly notes: string[] = [];
  /** Só medição (C.4): a ferramenta de passagem foi declarada ao modelo neste turno. Não decide nada. */
  offered = false;
  private gemini: ModelSpec;

  constructor(private readonly deps: ElasticTurnDeps) {
    this.gemini = deps.primary;
  }

  /** O outro modelo do par, a partir de quem de fato respondeu (que pode ser o irmão 3.8 no lugar do Helium). */
  other(responder: ModelSpec): ModelSpec {
    if (responder.vendor !== "google") return this.gemini;
    this.gemini = responder;
    return catalogSpec(MODEL_TITULAR)!;
  }

  /** Vale oferecer a ferramenta agora? A resposta definitiva vem no pedido (`refusal` e reserva). */
  offer(from: ModelSpec, remainingMs: number): boolean {
    const to = from.vendor === "google" ? catalogSpec(MODEL_TITULAR)! : this.gemini;
    return this.ledger.open() && this.deps.canUse(to) && remainingMs >= HANDOFF_MIN_MS[to.vendor];
  }

  /** Confere tudo o que não depende do custo da chamada; `null` = pode. */
  refusal(to: ModelSpec, remainingMs: number): HandoffRefusal | null {
    return this.ledger.refusal({ target: to, budgetMs: remainingMs, stepsLeft: 1, canUse: this.deps.canUse });
  }

  /** Autoriza o teto maior, no banco, uma vez por turno. `null` = autorizado. */
  async authorize(): Promise<HandoffRefusal | null> {
    if (await this.deps.teamTookOver().catch(() => true)) return "situacao_mudou";
    this.ceilingUsd ??= await this.deps.reserve().catch(() => null);
    return this.ceilingUsd === null ? "sem_orcamento" : null;
  }

  /** `failure`: não foi o modelo que pediu; o outro estava fora do ar ou não respondeu. Gasta a mesma ida. */
  moved(from: ModelSpec, to: ModelSpec, failure?: string): void {
    this.notes.push(`passagem:${from.vendor}>${to.vendor}${failure ? `:${failure}` : ""}`);
    this.ledger.moved();
    this.active = to.id;
  }

  refused(from: ModelSpec, reason: HandoffRefusal): void {
    this.notes.push(`passagem_recusada:${from.vendor}:${reason}`);
    this.ledger.close();
  }

  /** Quem recebeu não respondeu: o caso volta a quem passou, sem nova passagem neste turno. */
  returned(giver: ModelSpec, reason: HandoffRefusal): void {
    this.notes.push(`passagem_devolvida:${reason}`);
    this.ledger.close();
    this.active = giver.id;
  }
}
