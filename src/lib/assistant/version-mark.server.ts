/**
 * M8 (27/12/2026): VERSÃO da IA do painel em cada resposta, com a mesma lógica da IA do hóspede
 * (`guest-ai/turn/version-mark.ts`). Vai dentro do rastro que a resposta já guarda (`meta.turn.version`), com o que o
 * código significa. Entram o texto fixo do roteiro, as ferramentas, o modelo principal e as chaves em vigor. O que
 * depende da pessoa ou da pergunta não entra: a versão é a mesma para todos.
 */
import { shortHash, appBuild } from "@/lib/ai-core/version";
import { ELASTIC_POLICY_VERSION } from "@/lib/ai-core/elasticity";
import { ROUTER_POLICY_VERSION } from "@/lib/ai-core/router/policy";
import { primaryModelId } from "@/lib/ai-core/router/primary";
import { modelFor } from "@/lib/llm/models";
import {
  assistantAgentEngine,
  assistantElasticEnabled,
  assistantRouterEnabled,
} from "./ai-core-flag";
import { buildMemoryTool } from "./conversation-memory";
import { PARTIAL_INSTRUCTIONS, SYNTHESIS_INSTRUCTIONS } from "./orchestration";
import { PERSONA } from "./persona";
import { PRINCIPLES } from "./principles";
import { assistantPrinciplesEnabled, COMPACT_PRINCIPLES, TOOL_MANUAL } from "./principles-compact";
import { webPricesEnabled } from "./web-prices";

type Env = Record<string, string | undefined>;

export interface AssistantVersion {
  code: string;
  build: string;
  prompt: string;
  tools: string;
  /** Modelo principal em vigor; o que respondeu de fato já está no rastro. */
  primaryModel: string;
  /** Quem escolhe esforço e modelo: a escada fixa (`null`) ou a política com a versão dela. */
  policy: string | null;
  /** Estado em vigor de cada chave, nunca o valor escrito nela. */
  keys: { core: boolean; router: boolean; elastic: boolean; webPrices: boolean; principles: boolean };
}

/** Só nome, descrição e parâmetros: as ferramentas são montadas sem pessoa nem imóvel e nunca rodam aqui. */
async function toolsHash(): Promise<string> {
  const { buildAssistantTools } = await import("./tools.server");
  const nobody = {
    supabase: {},
    userId: "",
    propertyIds: [],
    prepared: { current: null },
    attachment: null,
  };
  const memory = {
    db: {},
    userId: "",
    account: Promise.resolve(null),
    propertyIds: [],
    visibleIds: [],
  };
  const specs = [...buildAssistantTools(nobody as never), buildMemoryTool(memory as never)];
  return shortHash(JSON.stringify(specs.map((t) => [t.name, t.description, t.parameters])));
}

// fixos dentro de uma geração do sistema: calculados uma vez por processo
let fixed: { prompt: string; tools: string } | null = null;

export async function assistantVersion(env: Env = process.env): Promise<AssistantVersion> {
  fixed ??= {
    prompt: await shortHash(
      [PERSONA, PRINCIPLES, SYNTHESIS_INSTRUCTIONS, PARTIAL_INSTRUCTIONS, COMPACT_PRINCIPLES, JSON.stringify(TOOL_MANUAL)].join("\n---\n"),
    ),
    tools: await toolsHash(),
  };
  const keys = {
    core: assistantAgentEngine(env) === "ai-core",
    router: assistantRouterEnabled(env),
    elastic: assistantElasticEnabled(env),
    webPrices: webPricesEnabled(env),
    principles: assistantPrinciplesEnabled(env),
  };
  const primaryModel = keys.router ? primaryModelId("assistant", env) : modelFor("internal");
  const policy = keys.elastic ? ELASTIC_POLICY_VERSION : keys.router ? ROUTER_POLICY_VERSION : null;
  const code = await shortHash(
    JSON.stringify([fixed.prompt, fixed.tools, primaryModel, policy, keys]),
  );
  return { code, build: appBuild(), ...fixed, primaryModel, policy, keys };
}
