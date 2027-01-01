/**
 * Executor seguro das chamadas de ferramenta pedidas pelo modelo.
 *
 * - Cada chamada roda com prazo próprio de no máximo `TOOL_TIMEOUT_MS` (4 s), limitado ao que resta do
 *   prazo do turno; chamadas independentes correm em paralelo.
 * - NUNCA lança: ferramenta desconhecida, argumento inválido, falha de rede, chave ausente ou prazo
 *   estourado viram `{ ok: false, erro }` com código fixo — o modelo então responde com o conhecimento
 *   de base, sem metros inventados (regra do System Prompt). Cancelamento do turno também vira
 *   `tempo_esgotado` (o gerador decide parar).
 * - Resultado serializado e limitado a `TOOL_RESULT_MAX_CHARS` (listas são encurtadas, nunca cortadas
 *   no meio de um JSON).
 * - Nenhum detalhe técnico (mensagem de erro, status HTTP, chave) chega ao modelo ou ao log.
 */
import type { AiCostContext } from "@/lib/ai-cost/ledger";
import type { LlmToolCall } from "@/lib/guest-ai/llm/contracts";
import {
  TOOL_MAX_CALLS_PER_TURN,
  TOOL_RESULT_MAX_CHARS,
  TOOL_TIMEOUT_MS,
  webSearchFitsTime,
  type ExternalHttp,
  type GuestToolContext,
  type MapsHttp,
  type PortfolioEvidence,
  type ToolRecordExtras,
  type ToolErrorCode,
  type ToolResult,
} from "./contracts";
import { getGuestTool } from "./registry";
import { airbnbRoomsId } from "@/lib/guest-ai/validation/unit-mentions";

/** Teto dos argumentos guardados no registro da consulta. */
export const TOOL_ARGS_RECORD_CHARS = 400;

export interface ToolCallOutcome {
  callId: string;
  name: string;
  ok: boolean;
  error: ToolErrorCode | null;
  /** JSON do resultado devolvido ao modelo (mensagem `tool`). */
  content: string;
  /** Argumentos pedidos pelo modelo (texto cortado), para o registro da consulta. */
  args: string;
  /** Endereços das fontes (sem consulta nem fragmento), só para o registro: nunca vão ao modelo. */
  sources?: string[];
  latencyMs: number;
  /**
   * Etapa 2.1B: evidência de unidades extraída do PRÓPRIO `content` (o que o modelo recebe), só para
   * `query_portfolio` com `ok:true` e escopo de conta presente. O gerador só a recolhe se o resultado for de
   * fato entregue ao modelo.
   */
  unitEvidence?: PortfolioEvidence;
}

export interface ExecuteDeps {
  http: MapsHttp;
  /** Clima e voos (Etapa 3). Ausente ⇒ essas ferramentas respondem `indisponivel`. */
  external?: ExternalHttp;
  /** Origem do custo do turno (busca que chama um modelo). */
  cost?: AiCostContext;
  /** Sinal do turno (cancelamento externo). */
  signal: AbortSignal;
  /** Prazo que resta do turno (ms). Cada ferramenta usa min(6 s, restante). */
  remainingMs: () => number;
  now?: () => number;
  schedule?: (fn: () => void, ms: number) => () => void;
  /**
   * Contagem de chamadas por ferramenta no TURNO (multi-hop, 02/12/2026): o gerador passa o mesmo mapa em todas as
   * rodadas, para o teto de `TOOL_MAX_CALLS_PER_TURN` valer no turno inteiro. Ausente ⇒ conta só esta rodada.
   */
  callCounts?: Map<string, number>;
}

const defaultSchedule = (fn: () => void, ms: number) => {
  const t = setTimeout(fn, ms);
  return () => clearTimeout(t);
};

/** Serializa dentro do teto: encurta `resultados` até caber; se nem assim, `indisponivel`. */
export function serializeToolResult(result: ToolResult, max = TOOL_RESULT_MAX_CHARS): string {
  let r: ToolResult = result;
  for (;;) {
    const text = JSON.stringify(r);
    if (text.length <= max) return text;
    const list = r.ok ? (r as Record<string, unknown>)["resultados"] : undefined;
    if (!Array.isArray(list) || list.length <= 1) break;
    r = {
      ...(r as Record<string, unknown>),
      ok: true,
      resultados: list.slice(0, list.length - 1),
    } as ToolResult;
  }
  return JSON.stringify({ ok: false, erro: "indisponivel" } satisfies ToolResult);
}

function errorResult(code: ToolErrorCode): ToolResult {
  return { ok: false, erro: code };
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Etapa 2.1B — evidência de unidades a partir do JSON ENTREGUE ao modelo (nunca do resultado bruto: o que foi
 * cortado pelo teto de caracteres não é evidência). Só `query_portfolio`, só `ok:true`, só com escopo de conta.
 * Item sem nome, sem link ou sem datas válidas é ignorado (nunca vira prova).
 */
export function portfolioEvidenceFrom(
  callId: string,
  name: string,
  content: string,
  ctx: GuestToolContext,
): PortfolioEvidence | null {
  const tenantId = ctx.evidenceScope?.tenantId;
  if ((name !== "query_portfolio" && name !== "read_listing" && name !== "consultar_imovel_portfolio" && name !== "consultar_conversas_do_hospede") || !tenantId) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    return null;
  }
  const r = parsed as { ok?: unknown; resultados?: unknown; nome?: unknown; link_airbnb?: unknown; unidade?: unknown } | null;
  // as acomodações das conversas anteriores podem ser citadas pelo nome (identidade, nunca oferta)
  if (name === "consultar_conversas_do_hospede") {
    const list = (parsed as { mensagens?: unknown } | null)?.mensagens;
    const seen = [...new Set((Array.isArray(list) ? list : []).map((m) => (m as Record<string, unknown>)?.["acomodacao"]).filter((n): n is string => typeof n === "string" && !!n.trim()))];
    return seen.length ? { callId, tenantId, items: seen.map((n) => ({ name: n, url: "", checkin: "", checkout: "", exact: false, identityOnly: true })) } : null;
  }
  // M7.5.126: consultar prova só a IDENTIDADE (pode ser citada e descrita); sem link e sem datas, nunca vira oferta
  if (name === "consultar_imovel_portfolio") {
    if (r?.ok !== true || typeof r.nome !== "string") return null;
    const key = typeof r.unidade === "string" && ctx.unitHandles ? ctx.unitHandles.keyOf(r.unidade) : null;
    return { callId, tenantId, items: [{ name: r.nome, url: "", checkin: "", checkout: "", exact: false, identityOnly: true, ...(key?.startsWith("prop:") ? { propertyId: key.slice(5) } : {}) }] };
  }
  // M7.5.82: anúncio lido prova só a IDENTIDADE da unidade (sem datas ⇒ nunca disponibilidade nem oferta)
  if (name === "read_listing")
    return r?.ok === true && typeof r.nome === "string" && typeof r.link_airbnb === "string"
      ? { callId, tenantId, items: [{ name: r.nome, url: r.link_airbnb, checkin: "", checkout: "", exact: false }] }
      : null;
  if (!r || r.ok !== true || !Array.isArray(r.resultados)) return null;
  const items: PortfolioEvidence["items"][number][] = [];
  for (const it of r.resultados as unknown[]) {
    const o = it as Record<string, unknown> | null;
    if (!o || typeof o !== "object") continue;
    const nome = typeof o["nome"] === "string" ? o["nome"].trim() : "";
    const url = typeof o["link_airbnb"] === "string" ? o["link_airbnb"].trim() : "";
    const per = o["periodo"] as Record<string, unknown> | null | undefined;
    const ci = per && typeof per["entrada"] === "string" ? per["entrada"] : "";
    const co = per && typeof per["saida"] === "string" ? per["saida"] : "";
    if (!nome || !url || !ISO_DAY.test(ci) || !ISO_DAY.test(co)) continue;
    // v7: o handle ENTREGUE (carimbado pelo sistema) leva de volta ao `properties.id` pela tabela da tentativa
    const handle = typeof o["unidade"] === "string" ? o["unidade"] : null;
    const key = handle && ctx.unitHandles ? ctx.unitHandles.keyOf(handle) : null;
    const propertyId = key && key.startsWith("prop:") ? key.slice(5) : null;
    items.push({
      name: nome,
      url,
      checkin: ci,
      checkout: co,
      exact: per?.["exato"] === true,
      ...(ctx.unitHandles ? { propertyId } : {}),
    });
  }
  return { callId, tenantId, items };
}

async function runOne(
  call: LlmToolCall,
  ctx: GuestToolContext,
  deps: ExecuteDeps,
): Promise<ToolCallOutcome> {
  const now = deps.now ?? (() => performance.now());
  const schedule = deps.schedule ?? defaultSchedule;
  const started = now();
  const tool = getGuestTool(call.name);
  const done = (rawResult: ToolResult): ToolCallOutcome => {
    // M7.5.36 2A: o que é só do registro sai do retorno antes de serializar para o modelo
    let inResult: ToolResult = rawResult;
    let sources: string[] | undefined;
    if (rawResult.ok && "registro" in rawResult) {
      const { registro, ...rest } = rawResult as { registro?: ToolRecordExtras } & { ok: true; [k: string]: unknown };
      sources = registro?.enderecos ? [...registro.enderecos] : undefined;
      inResult = rest as ToolResult;
    }
    // M7.5.36 2A: a busca que não rodou diz o próprio estado (recusada ou falhou); nunca vale como "nada encontrado"
    const result: ToolResult =
      !inResult.ok && (call.name === "search_web" || call.name === "read_search_page") && !inResult.estado
        ? { ...inResult, estado: inResult.erro === "argumentos_invalidos" ? "recusada" : "falhou" }
        : inResult;
    const content = serializeToolResult(result, tool?.resultMaxChars);
    const out: ToolCallOutcome = {
      callId: call.id,
      name: call.name,
      ok: result.ok,
      error: result.ok ? null : (result as { erro: ToolErrorCode }).erro,
      content,
      args: (call.arguments ?? "").slice(0, TOOL_ARGS_RECORD_CHARS),
      ...(sources && sources.length ? { sources } : {}),
      latencyMs: Math.max(0, Math.round(now() - started)),
    };
    const evidence = portfolioEvidenceFrom(call.id, call.name, content, ctx);
    if (evidence) {
      out.unitEvidence = evidence;
      if (call.name === "query_portfolio") for (const i of evidence.items) ctx.offeredNow?.add(airbnbRoomsId(i.url, { officialOnly: true }) ?? "");
    }
    return out;
  };

  if (!tool) return done(errorResult("ferramenta_desconhecida"));
  let raw: unknown;
  try {
    raw = JSON.parse(call.arguments || "{}");
  } catch {
    return done(errorResult("argumentos_invalidos"));
  }
  const args = tool.parse(raw);
  if (args === null) return done(errorResult("argumentos_invalidos"));

  // M7.5.36: a busca web guarda tempo para uma geração completa; sem tempo, volta como indisponível (nada sai à rede).
  if ((call.name === "search_web" || call.name === "read_search_page") && !webSearchFitsTime(deps.remainingMs())) return done(errorResult("tempo_esgotado"));
  const budget = Math.min(tool.timeoutMs ?? TOOL_TIMEOUT_MS, Math.floor(deps.remainingMs()));
  if (budget <= 0 || deps.signal.aborted) return done(errorResult("tempo_esgotado"));

  const controller = new AbortController();
  const onAbort = () => controller.abort();
  deps.signal.addEventListener("abort", onAbort, { once: true });
  let timedOut = false;
  const cancel = schedule(() => {
    timedOut = true;
    controller.abort();
  }, budget);
  try {
    const result = await Promise.race([
      tool.execute(args, ctx, { http: deps.http, external: deps.external, cost: deps.cost, signal: controller.signal }),
      new Promise<never>((_, reject) =>
        controller.signal.addEventListener("abort", () => reject(new Error("aborted")), {
          once: true,
        }),
      ),
    ]);
    return done(result);
  } catch {
    return done(
      errorResult(timedOut || controller.signal.aborted ? "tempo_esgotado" : "indisponivel"),
    );
  } finally {
    cancel();
    deps.signal.removeEventListener("abort", onAbort);
  }
}

/**
 * Executa todas as chamadas (em paralelo). Nunca lança; a ordem do resultado é a das chamadas. Teto de
 * custo do turno: no máximo `TOOL_MAX_CALLS_PER_TURN` chamadas da mesma ferramenta; o excedente nem sai
 * para a rede e volta como `limite_atingido`.
 */
export async function executeToolCalls(
  calls: readonly LlmToolCall[],
  ctx: GuestToolContext,
  deps: ExecuteDeps,
): Promise<ToolCallOutcome[]> {
  const seen = deps.callCounts ?? new Map<string, number>();
  return Promise.all(
    calls.map((c) => {
      const n = (seen.get(c.name) ?? 0) + 1;
      seen.set(c.name, n);
      // página aberta custa mais: uma por turno
      if (n > (c.name === "read_search_page" ? 1 : TOOL_MAX_CALLS_PER_TURN))
        return Promise.resolve<ToolCallOutcome>({
          callId: c.id,
          name: c.name,
          ok: false,
          error: "limite_atingido",
          content: JSON.stringify(errorResult("limite_atingido")),
          args: (c.arguments ?? "").slice(0, TOOL_ARGS_RECORD_CHARS),
          latencyMs: 0,
        });
      return runOne(c, ctx, deps).catch((): ToolCallOutcome => ({
        callId: c.id,
        name: c.name,
        ok: false,
        error: "indisponivel",
        content: JSON.stringify(errorResult("indisponivel")),
        args: (c.arguments ?? "").slice(0, TOOL_ARGS_RECORD_CHARS),
        latencyMs: 0,
      }));
    }),
  );
}
