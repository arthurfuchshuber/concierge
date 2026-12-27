/**
 * REGISTRO DE TODA GRAVAÇÃO NA PLATAFORMA (27/12/2026, A10). `channexRequest` já registrava calendário e regras; vínculo,
 * publicação, conta, chaves e mensagens saíam por clientes próprios, sem rastro. Mesma tabela (`channex_api_logs`), uma
 * linha por gravação; leituras ficam fora. O texto ao hóspede, arquivos e as configurações da conta (que trazem acessos)
 * nunca são guardados. Da recusa, o que fica depende da OPERAÇÃO, não da forma do erro: envio ao hóspede guarda só código
 * e status (a plataforma pode repetir a mensagem no erro); anúncio, calendário, taxas e vínculo guardam o texto do erro,
 * curto e sem acessos. Falha do registro nunca atrapalha a gravação.
 */
type Write = {
  method: string;
  /** Caminho a partir da versão da API, ex.: `/channels/<id>/mappings`. */
  path: string;
  body?: unknown;
  status: number | null;
  /** Corpo devolvido na recusa. */
  failure?: string | null;
  error?: string | null;
};

const HIDDEN = new Set(["file", "settings", "tokens", "token", "key", "password"]);

function redact(v: unknown, name = ""): unknown {
  if (HIDDEN.has(name)) return "[não guardado]";
  if (name === "message" && typeof v === "string") return `[texto de ${v.length} caracteres]`;
  if (Array.isArray(v)) return v.map((x) => redact(x));
  if (v && typeof v === "object")
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, redact(x, k)]));
  return v;
}

const parsed = (text: unknown): unknown => {
  if (typeof text !== "string" || !text) return text ?? null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

/** Texto, arquivo ou mensagem pela conta escolhida: tudo o que chega ao hóspede. */
const isGuestMessage = (path: string) =>
  /^\/(message_threads|bookings)\/[^/]+\/messages|^\/attachments|\/action\/api_proxy/.test(path);

const MAX_ERROR_TEXT = 500;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Erro em texto: sem acessos (nomeados, ou qualquer sequência longa que não seja um id) e sem página de erro inteira. */
function errorText(text: string): string {
  return text
    .replace(/<[^>]*>/g, " ")
    .replace(
      /\b(bearer\s+|[\w-]*(?:key|token|secret|password|authorization)["']?\s*[:=]\s*["']?(?:bearer\s+)?)[^\s"',;&}]+/gi,
      "$1[oculto]",
    )
    .replace(/[A-Za-z0-9_\-.+/=]{24,}/g, (w) => (UUID.test(w) ? w : "[oculto]"))
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_ERROR_TEXT);
}

function errorDetail(v: unknown, name = "", depth = 0): unknown {
  if (/^(file|settings)$|token|secret|password|authorization|(^|_)key$/i.test(name))
    return "[oculto]";
  if (typeof v === "string") return errorText(v);
  if (!v || typeof v !== "object") return v;
  if (depth > 5) return "[cortado]";
  if (Array.isArray(v)) return v.slice(0, 20).map((x) => errorDetail(x, name, depth + 1));
  return Object.fromEntries(
    Object.entries(v)
      .slice(0, 30)
      .map(([k, x]) => [errorText(k), errorDetail(x, k, depth + 1)]),
  );
}

/** O que a recusa deixa no registro. */
function refusalOf(path: string, failure: unknown): unknown {
  const body = parsed(failure) as
    { errors?: { code?: unknown }; error?: { code?: unknown }; code?: unknown } | string | null;
  if (!body) return null;
  if (!isGuestMessage(path)) return errorDetail(body);
  const code =
    typeof body === "string" ? null : (body.errors?.code ?? body.error?.code ?? body.code);
  return typeof code === "string" && /^[a-z0-9_.-]{1,60}$/i.test(code) ? { code } : null;
}

export async function recordChannexWrite(w: Write): Promise<void> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("channex_api_logs").insert({
      operation: `${w.method} ${w.path.split("?")[0]!.replace(/\/[^/]*\d[^/]*/g, "/:id")}`,
      method: w.method,
      endpoint: w.path,
      is_ari: false,
      attempt: 1,
      http_status: w.status,
      request: redact(parsed(w.body)) as never,
      response: refusalOf(w.path, w.failure) as never,
      error:
        w.error == null
          ? null
          : isGuestMessage(w.path)
            ? w.status
              ? `HTTP ${w.status}`
              : "sem resposta"
            : errorText(w.error),
    });
    if (error) console.error("[channex] registro da gravação falhou", error.message);
  } catch (e) {
    console.error("[channex] registro da gravação falhou", e instanceof Error ? e.message : e);
  }
}

/** `fetch` dos clientes da Channex: igual ao original, e registra quando não é leitura. */
export async function channexFetch(
  url: string,
  init: RequestInit = {},
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  const method = (init.method ?? "GET").toUpperCase();
  if (method === "GET") return fetchImpl(url, init);
  const write = { method, path: url.replace(/^.*?\/api\/v\d+/, ""), body: init.body };
  try {
    const res = await fetchImpl(url, init);
    const failure = res.ok
      ? null
      : await res
          .clone()
          .text()
          .catch(() => null);
    await recordChannexWrite({
      ...write,
      status: res.status,
      failure,
      error: res.ok ? null : `HTTP ${res.status}`,
    });
    return res;
  } catch (e) {
    await recordChannexWrite({
      ...write,
      status: null,
      error: e instanceof Error ? e.message : String(e),
    });
    throw e;
  }
}
