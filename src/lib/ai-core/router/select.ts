/**
 * C.2 · B3 — seleção de nível e esforço. O router devolve `{ model, level }`, nunca o esforço nativo: o adaptador
 * traduz pela tabela de `levels.ts` (AJ-07). `max` nunca chega ao Gemini. `auto` (Guest) não envia esforço a nenhum
 * modelo. O mesmo nível NÃO tem a mesma semântica entre fornecedores: é capacidade desejada (a C.3 mede).
 */
import type { ModelSpec, NativeEffort } from "../catalog";
import { levelFromLegacyEffort, providerEffort, traceLevel, type IntelligenceLevel, type LevelRequest, type LevelTrace } from "../levels";

/** Esforço legado da Operational (`reasoning.ts`) lido como nível: a mesma escada de hoje. */
export function levelForEffort(effort: NativeEffort | "auto"): LevelRequest {
  if (effort === "auto") return "auto";
  return levelFromLegacyEffort(effort === "xhigh" ? "max" : effort);
}

/** Esforço que vai no pedido para este modelo e nível (`auto` = nenhum). */
export function effortForModel(spec: ModelSpec, level: LevelRequest): NativeEffort | "auto" {
  return providerEffort(spec.vendor, level);
}

/** Registro pedido × enviado de uma chamada. */
export function levelTraceFor(spec: ModelSpec, level: LevelRequest): LevelTrace {
  return traceLevel(spec.vendor, level);
}

export type { IntelligenceLevel, LevelRequest, LevelTrace };
