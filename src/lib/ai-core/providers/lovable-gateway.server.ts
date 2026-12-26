/**
 * F2-A — Transporte do Lovable AI Gateway (`https://ai.gateway.lovable.dev/v1`, `LOVABLE_API_KEY`).
 *
 * Dois formatos de fio, escolhidos pelo registro de modelos:
 *  - `chat`      → POST /chat/completions (não streaming)
 *  - `responses` → POST /responses com `stream: true` (os modelos OpenAI do gateway são servidos
 *                  assim); o resultado vem do evento terminal `response.completed`.
 *
 * Segurança:
 *  - a chave só vai no cabeçalho; nunca em log, erro ou resultado;
 *  - o corpo de respostas de ERRO nunca é lido (pode ecoar o prompt); só o status HTTP;
 *  - tamanho máximo de resposta lida (`MAX_BODY_BYTES`) para não segurar memória por um provedor
 *    defeituoso.
 */
import { classifyHttpStatus, failure } from "../errors";
import {
  LIMITS,
  llmMessageText,
  type LlmFinishReason,
  type LlmMessage,
  type LlmMessageContent,
  type LlmToolCall,
} from "../contracts";
import type { AgentLlmProvider, AgentProviderRequest, FetchLike, LlmProvider, ProviderOutcome, ProviderRequest, RawUsage } from "./types";

export const LOVABLE_GATEWAY_BASE_URL = "https://ai.gateway.lovable.dev/v1";
export const MAX_BODY_BYTES = 2_000_000;

export interface LovableGatewayOptions {
  /** Lê a chave a cada chamada (rotação sem reinício). `null`/vazio ⇒ `config_missing`. */
  getApiKey: () => string | null | undefined;
  fetch?: FetchLike;
  baseUrl?: string;
}

type Json = Record<string, unknown>;

const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined);
const obj = (v: unknown): Json | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : null);

function requestIdOf(res: Response): string | null {
  const id = res.headers.get("x-request-id") ?? res.headers.get("x-lovable-request-id");
  return id && /^[\w.:-]{1,128}$/.test(id) ? id : null;
}

/** Lê o corpo com teto de bytes. Lança `body_too_large` se passar do teto. `onLine` recebe cada linha completa. */
async function readCapped(res: Response, onLine?: (line: string) => void): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let out = "";
  let pending = "";
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    total += chunk.value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel().catch(() => undefined);
      throw new Error("body_too_large");
    }
    const piece = decoder.decode(chunk.value, { stream: true });
    out += piece;
    if (onLine) {
      pending += piece;
      const lines = pending.split("\n");
      pending = lines.pop() ?? "";
      for (const line of lines) onLine(line);
    }
  }
  return out + decoder.decode();
}

/** Linha SSE → pedaço de texto da resposta (`response.output_text.delta`), ou nada. Nunca lança. */
export function textDeltaOf(line: string): string | null {
  if (!line.startsWith("data:")) return null;
  const data = line.slice(5).trim();
  if (!data || data === "[DONE]") return null;
  try {
    const evt = obj(JSON.parse(data));
    return evt?.["type"] === "response.output_text.delta" && typeof evt["delta"] === "string" ? (evt["delta"] as string) : null;
  } catch {
    return null;
  }
}

// ───────────────────────── chat/completions ─────────────────────────

/** Conteúdo no formato de `/chat/completions`: texto puro ou partes `text` / `image_url`. */
function chatContent(content: LlmMessageContent): string | Json[] {
  if (typeof content === "string") return content;
  return content.map((p) =>
    p.type === "text" ? { type: "text", text: p.text } : { type: "image_url", image_url: { url: p.image_url.url } },
  );
}

/** Mensagem no formato de `/chat/completions`, incluindo chamadas e resultados de ferramenta. */
function chatMessage(m: LlmMessage, model: string): Json {
  if (m.role === "tool") return { role: "tool", tool_call_id: m.toolCallId, content: llmMessageText(m.content) };
  if (m.role === "assistant" && m.toolCalls && m.toolCalls.length > 0) {
    const text = llmMessageText(m.content);
    return {
      role: "assistant",
      content: text ? text : null,
      tool_calls: m.toolCalls.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: c.arguments },
        ...(c.extra?.model === model ? { extra_content: c.extra.content } : {}),
      })),
    };
  }
  return { role: m.role, content: chatContent(m.content) };
}

/** Lê as chamadas de ferramenta do modelo (descarta itens malformados; nunca lança). */
function readToolCalls(
  list: unknown,
  pick: (it: Json) => { id: unknown; name: unknown; args: unknown; extra?: unknown },
  max: number = LIMITS.maxToolCalls,
  extraFor: string | null = null,
): LlmToolCall[] {
  if (!Array.isArray(list)) return [];
  const out: LlmToolCall[] = [];
  for (const raw of list) {
    const it = obj(raw);
    if (!it) continue;
    const { id, name, args, extra } = pick(it);
    if (typeof id !== "string" || !id || typeof name !== "string" || !name) continue;
    const a = typeof args === "string" ? args : args && typeof args === "object" ? JSON.stringify(args) : "{}";
    const content = extraFor ? obj(extra) : null;
    out.push({
      id: id.slice(0, 128),
      name: name.slice(0, 64),
      arguments: a,
      ...(extraFor && content ? { extra: { model: extraFor, content } } : {}),
    });
    if (out.length >= max) break;
  }
  return out;
}

/** Instrução anexada quando nenhuma mensagem de entrada cita "json" (contrato da OpenAI para json_object). */
export const JSON_WORD_GUARD = "\n\nResponda estritamente em formato JSON válido.";

/**
 * Blindagem do formato JSON (incidente de 08/11/2026, erro 400 da OpenAI: "Response input messages must contain
 * the word 'json' in some form to use 'text.format' of type json_object"). Com `responseFormat: "json"`, se
 * nenhuma mensagem de ENTRADA (fora do system/instructions) contiver "json" (sem diferenciar maiúsculas), a
 * instrução `JSON_WORD_GUARD` é anexada à última mensagem do usuário. Não altera nada quando a palavra já está lá.
 */
export function ensureJsonWord(messages: readonly LlmMessage[], format: string): readonly LlmMessage[] {
  if (format !== "json") return messages;
  if (messages.some((m) => m.role !== "system" && /json/i.test(llmMessageText(m.content)))) return messages;
  let idx = -1;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i]!.role === "user") {
      idx = i;
      break;
    }
  }
  if (idx < 0) return [...messages, { role: "user", content: JSON_WORD_GUARD.trim() }];
  return messages.map((m, i) => {
    if (i !== idx) return m;
    if (typeof m.content === "string") return { ...m, content: `${m.content}${JSON_WORD_GUARD}` };
    return { ...m, content: [...m.content, { type: "text" as const, text: JSON_WORD_GUARD.trim() }] };
  });
}

export function buildChatBody(req: ProviderRequest | AgentProviderRequest): Json {
  const body: Json = {
    model: req.spec.id,
    messages: ensureJsonWord(req.messages, req.responseFormat).map((m) => chatMessage(m, req.spec.id)),
    stream: false,
  };
  if (req.maxOutputTokens !== null) body["max_tokens"] = req.maxOutputTokens;
  // `none` não envia o parâmetro. Em `auto` o modelo decide quanto raciocinar: também não envia, salvo no modelo que
  // tem um patamar próprio no catálogo (`autoEffort`), dentro do qual ele continua dosando.
  const effort = req.reasoningEffort === "auto" ? (req.spec.autoEffort ?? "none") : req.reasoningEffort;
  if (effort !== "none") body["reasoning_effort"] = effort;
  if (req.temperature !== null && req.spec.supportsTemperature) body["temperature"] = req.temperature;
  if (req.responseFormat === "json") body["response_format"] = { type: "json_object" };
  if (req.tools && req.tools.length > 0) {
    body["tools"] = req.tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.parameters } }));
    body["tool_choice"] = req.toolChoice ?? "auto";
  }
  return body;
}

function chatFinish(v: unknown): LlmFinishReason {
  if (v === "stop" || v === "end_turn") return "stop";
  if (v === "tool_calls" || v === "function_call") return "tool_calls";
  if (v === "length" || v === "max_tokens") return "length";
  if (v === "content_filter" || v === "safety") return "content_filter";
  return "other";
}

function chatText(content: unknown): string | null {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    const parts = content.map((p) => obj(p)).filter((p): p is Json => !!p && typeof p["text"] === "string");
    return parts.map((p) => p["text"] as string).join("");
  }
  return content == null ? "" : null;
}

export function parseChatPayload(
  payload: unknown,
  maxToolCalls: number = LIMITS.maxToolCalls,
  /** Modelo cujo metadado de ferramenta deve voltar nas próximas chamadas (`keepsToolMetadata`). */
  extraFor: string | null = null,
): Omit<Extract<ProviderOutcome, { kind: "ok" }>, "requestId"> | null {
  const root = obj(payload);
  const choice = obj(Array.isArray(root?.["choices"]) ? (root!["choices"] as unknown[])[0] : null);
  const message = obj(choice?.["message"]);
  if (!root || !choice || !message) return null;
  const text = chatText(message["content"]);
  if (text === null) return null;
  const toolCalls = readToolCalls(message["tool_calls"], (it) => {
    const fn = obj(it["function"]);
    return { id: it["id"], name: fn?.["name"], args: fn?.["arguments"], extra: it["extra_content"] };
  }, maxToolCalls, extraFor);
  const u = obj(root["usage"]);
  const details = obj(u?.["completion_tokens_details"]);
  const usage: RawUsage | null = u
    ? {
        inputTokens: num(u["prompt_tokens"]),
        outputTokens: num(u["completion_tokens"]),
        reasoningTokens: num(details?.["reasoning_tokens"]) ?? num(u["reasoning_tokens"]),
        totalTokens: num(u["total_tokens"]),
        cachedInputTokens: num(obj(u["prompt_tokens_details"])?.["cached_tokens"]),
        providerCostUsd: num(u["cost"]),
      }
    : null;
  if (toolCalls.length > 0) return { kind: "ok", text, finishReason: "tool_calls", toolCalls, usage };
  return { kind: "ok", text, finishReason: chatFinish(choice["finish_reason"]), usage };
}

// ───────────────────────── responses (streaming) ─────────────────────────

/** Partes no formato de `/responses`: `input_text`/`output_text` e `input_image` (Data URL). */
function responsesContent(m: LlmMessage): Json[] {
  const textType = m.role === "assistant" ? "output_text" : "input_text";
  if (typeof m.content === "string") return [{ type: textType, text: m.content }];
  return m.content.map((p) =>
    p.type === "text" ? { type: textType, text: p.text } : { type: "input_image", image_url: p.image_url.url },
  );
}

/** Itens de entrada de `/responses`: mensagens, chamadas de função e seus resultados. */
function responsesItems(m: LlmMessage): Json[] {
  if (m.role === "tool") return [{ type: "function_call_output", call_id: m.toolCallId, output: llmMessageText(m.content) }];
  if (m.role === "assistant" && m.toolCalls && m.toolCalls.length > 0) {
    const text = llmMessageText(m.content);
    return [
      ...(text ? [{ type: "message", role: "assistant", content: responsesContent(m) }] : []),
      ...m.toolCalls.map((c) => ({ type: "function_call", call_id: c.id, name: c.name, arguments: c.arguments })),
    ];
  }
  return [{ type: "message", role: m.role, content: responsesContent(m) }];
}

export function buildResponsesBody(req: ProviderRequest | AgentProviderRequest): Json {
  const system = req.messages.filter((m) => m.role === "system").map((m) => llmMessageText(m.content)).join("\n\n");
  const rest: LlmMessage[] = ensureJsonWord(req.messages, req.responseFormat).filter((m) => m.role !== "system");
  const body: Json = {
    model: req.spec.id,
    input: rest.flatMap(responsesItems),
    stream: true,
    store: false,
  };
  if (req.maxOutputTokens !== null) body["max_output_tokens"] = req.maxOutputTokens;
  if (system) body["instructions"] = system;
  if (req.reasoningEffort !== "none" && req.reasoningEffort !== "auto") body["reasoning"] = { effort: req.reasoningEffort };
  if (req.temperature !== null && req.spec.supportsTemperature) body["temperature"] = req.temperature;
  if (req.responseFormat === "json") body["text"] = { format: { type: "json_object" } };
  if (req.tools && req.tools.length > 0) {
    body["tools"] = req.tools.map((t) => ({
      type: "function",
      name: t.name,
      description: t.description,
      parameters: t.parameters,
      ...(t.strict ? { strict: true } : {}),
    }));
    body["tool_choice"] = req.toolChoice ?? "auto";
  }
  return body;
}

/** Chamadas de função do resultado final (`output[]` com `type: "function_call"`). */
function responsesToolCalls(response: Json, max: number = LIMITS.maxToolCalls): LlmToolCall[] {
  const output = Array.isArray(response["output"]) ? (response["output"] as unknown[]) : [];
  return readToolCalls(
    output.filter((x) => obj(x)?.["type"] === "function_call"),
    (it) => ({ id: it["call_id"], name: it["name"], args: it["arguments"] }),
    max,
  );
}

function responsesUsage(response: Json | null): RawUsage | null {
  const u = obj(response?.["usage"]);
  if (!u) return null;
  const details = obj(u["output_tokens_details"]);
  return {
    inputTokens: num(u["input_tokens"]),
    outputTokens: num(u["output_tokens"]),
    reasoningTokens: num(details?.["reasoning_tokens"]),
    totalTokens: num(u["total_tokens"]),
    cachedInputTokens: num(obj(u["input_tokens_details"])?.["cached_tokens"]),
    providerCostUsd: num(u["cost"]),
  };
}

function responsesText(response: Json, deltas: string): string {
  if (typeof response["output_text"] === "string") return response["output_text"];
  const output = Array.isArray(response["output"]) ? (response["output"] as unknown[]) : [];
  const texts: string[] = [];
  for (const item of output) {
    const it = obj(item);
    if (it?.["type"] !== "message" || !Array.isArray(it["content"])) continue;
    for (const c of it["content"] as unknown[]) {
      const part = obj(c);
      if (part?.["type"] === "output_text" && typeof part["text"] === "string") texts.push(part["text"]);
    }
  }
  return texts.length > 0 ? texts.join("") : deltas;
}

/**
 * Interpreta o fluxo SSE inteiro (já lido). Terminal esperado: `response.completed`,
 * `response.incomplete` ou `response.failed`. Sem terminal ⇒ fluxo interrompido ⇒ truncado.
 */
export function parseResponsesStream(raw: string, maxToolCalls: number = LIMITS.maxToolCalls): ProviderOutcome {
  let deltas = "";
  let terminal: { type: string; response: Json | null } | null = null;
  for (const line of raw.split("\n")) {
    if (!line.startsWith("data:")) continue;
    const data = line.slice(5).trim();
    if (!data || data === "[DONE]") continue;
    let evt: Json | null = null;
    try {
      evt = obj(JSON.parse(data));
    } catch {
      continue; // linha parcial/corrompida: ignorada; a ausência de terminal decide
    }
    const type = typeof evt?.["type"] === "string" ? (evt!["type"] as string) : "";
    if (type === "response.output_text.delta" && typeof evt!["delta"] === "string") deltas += evt!["delta"];
    if (type === "response.completed" || type === "response.incomplete" || type === "response.failed" || type === "error") {
      terminal = { type, response: obj(evt!["response"]) };
    }
  }
  if (!terminal) return { kind: "error", error: failure("truncated_response"), usage: null, requestId: null };
  const usage = responsesUsage(terminal.response);
  if (terminal.type === "response.failed" || terminal.type === "error" || !terminal.response) {
    return { kind: "error", error: failure("provider_unavailable"), usage, requestId: null };
  }
  const resp = terminal.response;
  if (terminal.type === "response.incomplete" || resp["status"] === "incomplete") {
    const reason = obj(resp["incomplete_details"])?.["reason"];
    const finishReason: LlmFinishReason = reason === "content_filter" ? "content_filter" : reason === "max_output_tokens" ? "length" : "other";
    return { kind: "ok", text: responsesText(resp, deltas), finishReason, usage, requestId: null };
  }
  const toolCalls = responsesToolCalls(resp, maxToolCalls);
  if (toolCalls.length > 0) return { kind: "ok", text: responsesText(resp, deltas), finishReason: "tool_calls", toolCalls, usage, requestId: null };
  return { kind: "ok", text: responsesText(resp, deltas), finishReason: "stop", usage, requestId: null };
}

// ───────────────────────── provedor ─────────────────────────

/** Lê no máximo `max` bytes do corpo de erro e cancela o resto; qualquer falha devolve "". */
export async function readErrorSnippet(res: Response, max = 4096): Promise<string> {
  try {
    const reader = res.body?.getReader();
    if (!reader) return "";
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (total < max) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      total += value.byteLength;
    }
    await reader.cancel().catch(() => undefined);
    const buf = new Uint8Array(Math.min(total, max));
    let off = 0;
    for (const c of chunks) {
      const take = Math.min(c.byteLength, buf.byteLength - off);
      if (take <= 0) break;
      buf.set(c.subarray(0, take), off);
      off += take;
    }
    return new TextDecoder().decode(buf);
  } catch {
    return "";
  }
}

/** A recusa de 400 é a da exigência de "json" no formato estruturado (OpenAI `json_object`)? */
export function isJsonFormatRejection(snippet: string): boolean {
  if (!/json/i.test(snippet)) return false;
  return /must contain the word|text\.format|response_format|json_object/i.test(snippet);
}

function makeProvider(opts: LovableGatewayOptions): LlmProvider & AgentLlmProvider {
  const doFetch: FetchLike = opts.fetch ?? ((input, init) => fetch(input, init));
  const base = opts.baseUrl ?? LOVABLE_GATEWAY_BASE_URL;
  return {
    id: "lovable-gateway",
    async complete(req: ProviderRequest | AgentProviderRequest, signal: AbortSignal): Promise<ProviderOutcome> {
      const key = opts.getApiKey();
      if (!key) return { kind: "error", error: failure("config_missing"), usage: null, requestId: null };
      const isChat = req.spec.wire === "chat";
      let res: Response;
      try {
        res = await doFetch(`${base}/${isChat ? "chat/completions" : "responses"}`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "Lovable-API-Key": key },
          body: JSON.stringify(isChat ? buildChatBody(req) : buildResponsesBody(req)),
          signal,
        });
      } catch (err) {
        if (signal.aborted) throw err;
        return { kind: "error", error: failure("network"), usage: null, requestId: null };
      }
      const requestId = requestIdOf(res);
      if (!res.ok) {
        // Corpo de erro: só no 400 de um pedido JSON é lido — no máximo 4 KB, em memória, só para reconhecer a
        // recusa específica de formato ("must contain the word 'json'…", Etapa 0 de 08/11/2026) — e descartado
        // em seguida. Nunca vai para log, telemetria nem resposta (pode conter eco do prompt). Demais status:
        // descartado sem leitura.
        if (res.status === 400 && req.responseFormat === "json") {
          const snippet = await readErrorSnippet(res);
          if (isJsonFormatRejection(snippet)) {
            return { kind: "error", error: failure("json_format_rejected", 400), usage: null, requestId };
          }
          return { kind: "error", error: classifyHttpStatus(res.status), usage: null, requestId };
        }
        await res.body?.cancel().catch(() => undefined);
        return { kind: "error", error: classifyHttpStatus(res.status), usage: null, requestId };
      }
      let raw: string;
      try {
        const onDelta = !isChat ? req.onTextDelta : undefined;
        raw = await readCapped(
          res,
          onDelta
            ? (line) => {
                const d = textDeltaOf(line);
                if (d === null) return;
                try {
                  onDelta(d);
                } catch {
                  /* quem escuta pode ter ido embora — nunca derruba a geração */
                }
              }
            : undefined,
        );
      } catch (err) {
        if (signal.aborted) throw err;
        const code = err instanceof Error && err.message === "body_too_large" ? "invalid_response" : "truncated_response";
        return { kind: "error", error: failure(code), usage: null, requestId };
      }
      if (!isChat) return { ...parseResponsesStream(raw, req.maxToolCalls), requestId };
      let payload: unknown;
      try {
        payload = JSON.parse(raw);
      } catch {
        // JSON cortado no meio = resposta truncada; corpo que nem começa como JSON = inválido.
        const code = raw.trim().startsWith("{") ? "truncated_response" : "invalid_response";
        return { kind: "error", error: failure(code), usage: null, requestId };
      }
      const parsed = parseChatPayload(payload, req.maxToolCalls, req.spec.keepsToolMetadata ? req.spec.id : null);
      if (!parsed) return { kind: "error", error: failure("invalid_response"), usage: null, requestId };
      return { ...parsed, requestId };
    },
  };
}

export function createLovableGatewayProvider(opts: LovableGatewayOptions): LlmProvider {
  return makeProvider(opts);
}

/** O mesmo transporte, para o agente de ferramentas da Operational AI (aceita `xhigh`/`max` e teto ausente). */
export function createLovableGatewayAgentProvider(opts: LovableGatewayOptions): AgentLlmProvider {
  return makeProvider(opts);
}
