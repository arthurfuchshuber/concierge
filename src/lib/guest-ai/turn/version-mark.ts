/**
 * M8 (26/12/2026): VERSÃO da IA em cada turno. A régua de homologação conta casos por versão, e o turno não guardava
 * qual roteiro, contrato, modelo e chaves o produziram (`SYSTEM_PROMPT_VERSION` não acompanha toda mudança do texto).
 * Cada turno leva um código curto no rastro da geração; o que o código significa fica UMA vez em `ai_system_events`
 * (`guest-ai-version.server.ts`). Aqui só há leitura de constantes e de chaves: nenhum dado de conversa, nenhum segredo.
 */
import { officialPageEnabled } from "@/lib/guest-ai/tools/web-search";
import { buildingFactsEnabled } from "@/lib/guest-ai/building-facts";
import { PROMPT_VERSION, PROMPT_VERSION_V7 } from "@/lib/guest-ai/composer";
import { GUEST_AI_FALLBACK_MODELS } from "@/lib/ai-core/catalog";
import { appBuild, shortHash } from "@/lib/ai-core/version";
import { buildSystemPrompt, principlesPromptEnabled, retryAtEndEnabled } from "@/lib/guest-ai/system-prompt";
import { SYSTEM_PROMPT_PRINCIPLES_VERSION } from "@/lib/guest-ai/system-prompt-principles";
import { groupedSheetEnabled } from "@/lib/guest-ai/grouped-sheet";
import { compactSheetEnabled } from "@/lib/guest-ai/compact-sheet";
import { GUEST_TOOLS } from "@/lib/guest-ai/tools/registry";
import { GUEST_SURFACES, type StayPhase } from "@/lib/guest-ai/types";
import { stayClaimsEnabled } from "@/lib/guest-ai/validation/stay-claims";
import { turnModelId } from "./contracts";

/** Chaves que mudam O QUE a IA responde ou faz: mudou uma delas, a versão é outra. */
export const BEHAVIOR_KEYS = [
  "GUEST_AI_MODEL",
  "GUEST_AI_MODEL_TIERING",
  "GUEST_AI_PRIMARY_MODEL",
  "GUEST_AI_ROUTER",
  "GUEST_AI_ELASTIC",
  "GUEST_AI_UNIT_REFS_V7",
  "GUEST_AI_STAY_CLAIMS",
  "GUEST_AI_RETRY_AT_END",
  "GUEST_AI_GROUPED_SHEET",
  "GUEST_AI_PRINCIPLES_PROMPT",
  "GUEST_AI_COMPACT_SHEET",
  "GUEST_AI_OFFICIAL_PAGE",
  "GUEST_AI_BUILDING_FACTS",
  "GUEST_AI_CREDENTIAL_DECISION",
  "GUEST_AI_INTERPRETATION",
  "GUEST_AI_CREDENTIAL_RESUME",
  "GUEST_AI_ARRIVAL_INSTRUCTIONS",
  "GUEST_AI_GUIDE_SECTIONS",
  "GUEST_AI_MONETARY",
  "GUEST_AI_PORTFOLIO_DOSSIERS",
  "GUEST_AI_OPS_MODE",
  "GUEST_AI_PRESENCE_MODE",
  "GUEST_AI_ADAPTIVE_WAIT",
  "GUEST_AI_LEARNING_EXTRACTOR",
  "GUEST_AI_POST_PAUSE_SWEEP",
  "GUEST_AI_FORGOTTEN_CHECK",
  "GUEST_AI_INQUIRY_FOLLOWUP",
  "GUEST_AI_INCIDENTS",
  "GUEST_AI_STAFF_AGREEMENT",
] as const;

/** Chaves que só dizem onde ou quando a IA atua (imóveis, tetos, prazos de rotina): não mudam a versão. */
export const SCOPE_KEYS = [
  "GUEST_AI_AUTONOMOUS",
  "GUEST_AI_AUTONOMOUS_PROPERTIES",
  "GUEST_AI_OPS_PROPERTY_IDS",
  "GUEST_AI_TURN_DISPATCH",
  "GUEST_AI_TURN_LANES",
  "GUEST_AI_LISTING_DAILY_COST_USD",
  "GUEST_AI_WATCHDOG",
  "GUEST_AI_WATCHDOG_REMIND_MIN",
  "GUEST_AI_WATCHDOG_ESCALATE_MIN",
  "GUEST_AI_POST_PAUSE_GRACE_SEC",
  "GUEST_AI_POST_PAUSE_MAX_AGE_MIN",
  "GUEST_AI_POST_PAUSE_PER_RUN",
] as const;

type Env = Record<string, string | undefined>;
const STATES = ["on", "off", "shadow", "live"];

/** Só o estado, em código fechado. Valor fora da lista nunca é copiado: pode ter sido colado por engano. */
function keyState(raw: string | undefined): string {
  const v = (raw ?? "").trim().toLowerCase();
  return !v ? "ausente" : STATES.includes(v) ? v : "definida";
}

const PHASES: readonly StayPhase[] = ["inquiry", "pre_stay", "in_stay", "post_checkout", "cancelled", "no_show", "unknown"];

/** Texto real do roteiro em todos os canais e fases, sem e com as seções que dependem de chave. */
function promptHash(): Promise<string> {
  const all = { unitRefsV7: true, monetaryAuthorized: true, credentialDecision: true, guideSections: true, stayClaims: true, nameClaims: true, interpretation: true };
  return shortHash(SYSTEM_PROMPT_PRINCIPLES_VERSION + GUEST_SURFACES.flatMap((s) => PHASES.flatMap((phase) => [{}, { unitRefsV7: true }, all, { ...all, principles: true }].map((o) => buildSystemPrompt(s, undefined, { ...o, phase })))).join("\n---\n"));
}

function contractHash(): Promise<string> {
  return shortHash(JSON.stringify([PROMPT_VERSION, PROMPT_VERSION_V7, [...GUEST_TOOLS.values()].map((t) => t.spec)]));
}

// O roteiro e o contrato são fixos dentro de uma geração do sistema: calculados uma vez por processo.
let fixed: { prompt: string; contract: string } | null = null;

export interface GuestAiVersion {
  code: string;
  build: string;
  prompt: string;
  contract: string;
  model: string;
  fallbackModel: string | null;
  keys: Record<string, string>;
}

/** Versão em vigor. O código NÃO inclui a geração do sistema (`build`): publicação sem mudança na IA mantém o código. */
export async function guestAiVersion(env: Env = process.env): Promise<GuestAiVersion> {
  fixed ??= { prompt: await promptHash(), contract: await contractHash() };
  const model = turnModelId(env);
  const fallbackModel = GUEST_AI_FALLBACK_MODELS[model] ?? null;
  const keys: Record<string, string> = Object.fromEntries(BEHAVIOR_KEYS.map((k) => [k, keyState(env[k])]));
  // ligadas por padrão: vale o estado em vigor, senão a troca do padrão não mudaria a versão
  keys["GUEST_AI_STAY_CLAIMS"] = stayClaimsEnabled(env) ? "on" : "off";
  keys["GUEST_AI_RETRY_AT_END"] = retryAtEndEnabled(env) ? "on" : "off";
  keys["GUEST_AI_GROUPED_SHEET"] = groupedSheetEnabled(env) ? "on" : "off";
  keys["GUEST_AI_PRINCIPLES_PROMPT"] = principlesPromptEnabled(env) ? "on" : "off";
  keys["GUEST_AI_COMPACT_SHEET"] = compactSheetEnabled(env) ? "on" : "off";
  keys["GUEST_AI_OFFICIAL_PAGE"] = officialPageEnabled(env) ? "on" : "off";
  keys["GUEST_AI_BUILDING_FACTS"] = buildingFactsEnabled(env) ? "on" : "off";
  const code = await shortHash(JSON.stringify([fixed.prompt, fixed.contract, model, fallbackModel, keys]));
  return { code, build: appBuild(), ...fixed, model, fallbackModel, keys };
}

/** Acrescenta a versão ao rastro. Vem primeiro: o banco corta o campo em 500 caracteres. */
export function withVersionMark<T extends { blocked_detail?: string | null }>(row: T, v: Pick<GuestAiVersion, "code" | "build">): T {
  return { ...row, blocked_detail: [`versao:${v.code}`, `geracao:${v.build}`, row.blocked_detail].filter(Boolean).join(", ") };
}
