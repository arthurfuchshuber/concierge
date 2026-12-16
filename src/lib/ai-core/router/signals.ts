/**
 * C.2 · B2 — detecção ESTRUTURAL de complexidade (desenho revisão 3; AJ-02).
 *
 * Só números e categorias fechadas. O texto da conversa nunca vai ao rastro, e o modelo nunca pede o próprio
 * escalonamento (texto de baixa confiança não é sinal).
 *
 * Entrada (B2.1): a categoria vem do classificador de ORIGEM de cada IA (`categoryOf` em `assistant/reasoning.ts`;
 * `criticalKindOf` em `guest-ai/turn/contracts.ts`): o router não reimplementa regra.
 *
 * Execução (B2.2, só Operational, avaliados na fronteira segura depois de uma rodada de ferramentas):
 *  - resposta vazia com ferramentas já usadas (+3); passos ≥ metade de `maxSteps` sem resposta (+2);
 *  - `repeticao_efetiva` (+2): a MESMA chamada (nome + argumentos) pedida em 3 rodadas diferentes do turno (cada vez
 *    depois de a anterior ter sido respondida); pedir de novo uma vez (acerto do cache) vale 0, e chamadas idênticas
 *    na MESMA rodada contam uma vez só;
 *  - dependência COMPROVADA (+2): um argumento de rodada posterior traz um valor que veio no RESULTADO de rodada
 *    anterior e não estava na mensagem do usuário nem no contexto inicial; sem prova = `sequencia`, 0 ponto;
 *  - peso das ferramentas (0–2 cada, soma com teto 4); ambiguidade (+1); contexto > 60k tokens (+2);
 *    falhas recuperáveis do provedor já vistas (+1 cada, teto 2).
 *  - Resultado com código que nunca escala (`sem_permissao`, `fora_do_alcance`, `dados_invalidos`,
 *    `regra_de_negocio`, `estado_atual_impede`) ZERA o peso e a ambiguidade daquela chamada.
 */
import { ESTIMATED_TOKENS_PER_IMAGE } from "../contracts";
import { CONTEXT_TOKENS_HIGH, ESCALATE_SCORE, ROUTER_WEIGHTS } from "./policy";

/** Categorias de entrada da Operational AI (derivadas de `reasoning.ts`). */
export type OperationalCategory = "trivial" | "lookup" | "informativa" | "analitica" | "acao";
/** Categorias de entrada da Guest AI (derivadas de `criticalKindOf`). */
export type GuestCategory = "rotina" | "incidente" | "conflito";

/** Estimativa de tokens do contexto: caracteres/3,6 mais 1.290 por imagem (mesma regra do gateway). */
export function estimateContextTokens(chars: number, images = 0): number {
  return Math.ceil(Math.max(0, chars) / 3.6) + Math.max(0, images) * ESTIMATED_TOKENS_PER_IMAGE;
}

/** Sinal FORTE de entrada da Operational: análise com contexto grande. Pedido de ação NÃO é forte sozinho. */
export function operationalStrong(category: OperationalCategory, contextTokens: number): boolean {
  return category === "analitica" && contextTokens > CONTEXT_TOKENS_HIGH;
}

/** Sinal FORTE de entrada da Guest: incidente ou conflito (comportamento atual do `selectTurnModel`). */
export function guestStrong(category: GuestCategory): boolean {
  return category !== "rotina";
}

/** Peso de cada ferramenta: agregadas/analíticas 2, preparação de ação 1, leitura simples 0. */
const HEAVY_TOOLS = new Set([
  "consultar_danos_portfolio",
  "consultar_portfolico_comparativo",
  "panorama_geral_operacao",
  "conciliar_financeiro_consolidado",
  "compilar_dossie_disputa",
]);
export function toolWeight(name: string): 0 | 1 | 2 {
  if (HEAVY_TOOLS.has(name) || name.startsWith("exportar_")) return 2;
  if (name.startsWith("preparar_")) return 1;
  return 0;
}

/** Códigos de resultado que nunca escalam (zeram a contribuição da chamada). */
export const NEVER_ESCALATE_CODES: ReadonlySet<string> = new Set([
  "sem_permissao",
  "fora_do_alcance",
  "dados_invalidos",
  "regra_de_negocio",
  "estado_atual_impede",
]);

export interface RoundCall {
  name: string;
  args: Record<string, unknown>;
  result: unknown;
}

export interface ExecutionScore {
  score: number;
  reasonCodes: string[];
  /** Houve rodadas seguidas sem dependência comprovada (registrado, 0 ponto). */
  sequencia: boolean;
}

const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const CODE = /\b[A-Z][A-Z0-9]{5,13}\b/g;
const LONG_NUMBER = /\b\d{4,}\b/g;
const norm = (v: string) => v.trim().toLowerCase();

/** Valores "identificadores" de um resultado: uuids, códigos de reserva, números com 4+ dígitos e campos `*id`. */
export function identifierValues(value: unknown, out = new Set<string>(), key = "", depth = 0): Set<string> {
  if (depth > 8 || out.size > 2000) return out;
  if (typeof value === "string") {
    const s = value.trim();
    if (/id$/i.test(key) && s.length >= 4 && s.length <= 64) out.add(norm(s));
    for (const re of [UUID, CODE, LONG_NUMBER]) for (const m of s.match(re) ?? []) out.add(norm(m));
  } else if (typeof value === "number" && Number.isFinite(value)) {
    const s = String(value);
    if ((/id$/i.test(key) && s.length >= 1) || /^\d{4,}$/.test(s)) out.add(s);
  } else if (Array.isArray(value)) {
    for (const v of value) identifierValues(v, out, key, depth + 1);
  } else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) identifierValues(v, out, k, depth + 1);
  }
  return out;
}

/** Todos os valores (folhas) dos argumentos, normalizados. */
function argLeaves(value: unknown, out: string[] = [], depth = 0): string[] {
  if (depth > 8 || out.length > 500) return out;
  if (typeof value === "string") out.push(norm(value));
  else if (typeof value === "number" && Number.isFinite(value)) out.push(String(value));
  else if (Array.isArray(value)) for (const v of value) argLeaves(v, out, depth + 1);
  else if (value && typeof value === "object") for (const v of Object.values(value as Record<string, unknown>)) argLeaves(v, out, depth + 1);
  return out;
}

function codeOf(result: unknown): string | null {
  return result && typeof result === "object" && typeof (result as { codigo?: unknown }).codigo === "string"
    ? (result as { codigo: string }).codigo
    : null;
}

function isAmbiguous(result: unknown): boolean {
  if (!result || typeof result !== "object") return false;
  if (codeOf(result) === "indeterminado") return true;
  const c = (result as { candidatos?: unknown }).candidatos;
  return Array.isArray(c) && c.length > 1;
}

/**
 * Acumula as rodadas de ferramentas do turno e pontua os sinais de execução. Determinístico; não guarda texto.
 * `initialContext` = mensagem do usuário + contexto inicial (o que já era conhecido antes de qualquer ferramenta).
 */
export class ExecutionTracker {
  private readonly initial: string;
  private readonly callCounts = new Map<string, number>();
  private readonly priorValues = new Set<string>();
  private readonly weighed = new Set<string>();
  private weight = 0;
  private ambiguous = false;
  private dependency = false;
  private sequenceRounds = 0;
  private rounds = 0;
  private failures = 0;

  constructor(initialContext: string) {
    this.initial = norm(initialContext);
  }

  /** Registra uma rodada de ferramentas (todas as chamadas da rodada, com o resultado). */
  recordRound(calls: readonly RoundCall[]): void {
    this.rounds += 1;
    let provedHere = false;
    // repetição conta ENTRE rodadas (pedida de novo depois de respondida): chamadas idênticas na mesma rodada são uma só
    const keysHere = new Set(calls.map((c) => `${c.name}:${JSON.stringify(c.args)}`));
    for (const key of keysHere) this.callCounts.set(key, (this.callCounts.get(key) ?? 0) + 1);
    for (const c of calls) {
      if (this.rounds > 1 && !provedHere) {
        provedHere = argLeaves(c.args).some((v) => v.length > 0 && this.priorValues.has(v) && !this.initial.includes(v));
      }
    }
    if (provedHere) this.dependency = true;
    else if (this.rounds > 1) this.sequenceRounds += 1;
    for (const c of calls) {
      const code = codeOf(c.result);
      const blocked = code !== null && NEVER_ESCALATE_CODES.has(code);
      if (!blocked) {
        if (!this.weighed.has(c.name)) {
          this.weighed.add(c.name);
          this.weight += toolWeight(c.name);
        }
        if (isAmbiguous(c.result)) this.ambiguous = true;
      }
      identifierValues(c.result, this.priorValues);
    }
  }

  /** Falha recuperável do provedor vista no turno (rede, 429, 5xx, prazo). */
  recordRecoverableFailure(): void {
    this.failures += 1;
  }

  evaluate(input: { emptyAnswer: boolean; steps: number; maxSteps: number; contextTokens: number }): ExecutionScore {
    const W = ROUTER_WEIGHTS;
    let score = 0;
    const codes: string[] = [];
    const add = (code: string, pts: number) => {
      if (pts <= 0) return;
      score += pts;
      codes.push(code);
    };
    if (input.emptyAnswer && this.rounds > 0) add("resposta_vazia", W.resposta_vazia);
    if (input.maxSteps > 0 && input.steps >= input.maxSteps / 2) add("passos_metade", W.passos_metade);
    if ([...this.callCounts.values()].some((n) => n >= 3)) add("repeticao_efetiva", W.repeticao_efetiva);
    if (this.dependency) add("dependencia", W.dependencia);
    add("peso_ferramentas", Math.min(this.weight, W.peso_ferramentas_teto));
    if (this.ambiguous) add("ambiguidade", W.ambiguidade);
    if (input.contextTokens > CONTEXT_TOKENS_HIGH) add("contexto", W.contexto);
    add("falha_recuperavel", Math.min(this.failures * W.falha_recuperavel, W.falha_recuperavel_teto));
    return { score, reasonCodes: codes, sequencia: this.sequenceRounds > 0 && !this.dependency };
  }
}

/** A pontuação autoriza escalar? (o orçamento e o circuito são conferidos por quem chama) */
export function scoreEscalates(s: ExecutionScore): boolean {
  return s.score >= ESCALATE_SCORE;
}
