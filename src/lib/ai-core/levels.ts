/**
 * Nível de inteligência ABSTRATO das duas IAs (M7.2 · 7.2.10-A1, parecer do GPT de 16/12/2026).
 *
 * A aplicação pede uma CAPACIDADE (L0..L4); cada fornecedor traduz para o esforço que ele aceita. A tabela é
 * uma proposta inicial de adaptador, não uma equivalência de capacidade entre modelos. Três conceitos separados:
 *  - `intelligenceLevel`: capacidade desejada (decisão da aplicação);
 *  - `providerEffort`: o que de fato vai no pedido (decisão do adaptador, registrada);
 *  - roteamento: qual modelo atende (7.2.10-B; fora daqui).
 * `auto` não é L0: é deixar o próprio modelo dosar o raciocínio (o parâmetro não é enviado).
 */
import type { ModelSpec, NativeEffort } from "./catalog";

export type IntelligenceLevel = "L0" | "L1" | "L2" | "L3" | "L4";
export type LevelRequest = IntelligenceLevel | "auto";

/** Intenção de cada nível (contrato semântico). */
export const LEVEL_INTENT: Readonly<Record<IntelligenceLevel, string>> = Object.freeze({
  L0: "execução mínima, simples e econômica",
  L1: "baixa complexidade",
  L2: "complexidade intermediária",
  L3: "alta complexidade",
  L4: "capacidade máxima disponível no modelo escolhido",
});

const TABLE: Readonly<Record<ModelSpec["vendor"], Readonly<Record<IntelligenceLevel, NativeEffort>>>> = Object.freeze({
  google: Object.freeze({ L0: "low", L1: "low", L2: "medium", L3: "high", L4: "high" }),
  openai: Object.freeze({ L0: "low", L1: "medium", L2: "medium", L3: "high", L4: "max" }),
});

/** Esforço que vai no pedido para o nível pedido; `auto` = nenhum (o modelo dosa). */
export function providerEffort(vendor: ModelSpec["vendor"], level: LevelRequest): NativeEffort | "auto" {
  return level === "auto" ? "auto" : TABLE[vendor][level];
}

/** Registro do que foi pedido e do que foi enviado (as diferenças entre adaptadores ficam observáveis). */
export interface LevelTrace {
  requested: LevelRequest;
  sent: NativeEffort | "auto";
  vendor: ModelSpec["vendor"];
}

export function traceLevel(vendor: ModelSpec["vendor"], level: LevelRequest): LevelTrace {
  return { requested: level, sent: providerEffort(vendor, level), vendor };
}

/**
 * Leitura do esforço legado do Assistente (`reasoning.ts`: low..max) como nível abstrato. Só para registro e
 * para a migração da A2; não muda o que o Assistente envia hoje.
 */
export function levelFromLegacyEffort(effort: NativeEffort): IntelligenceLevel {
  return effort === "low" ? "L0" : effort === "medium" ? "L2" : effort === "high" ? "L3" : "L4";
}
