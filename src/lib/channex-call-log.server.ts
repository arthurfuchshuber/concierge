/**
 * REGISTRO DE TODA GRAVAÇÃO NA PLATAFORMA (27/12/2026, A10). `channexRequest` já registrava calendário e regras; vínculo,
 * publicação, conta, chaves e mensagens saíam por clientes próprios, sem rastro. Mesma tabela (`channex_api_logs`), uma
 * linha por gravação; leituras ficam fora. O texto ao hóspede, arquivos e as configurações da conta (que trazem acessos)
 * nunca são guardados, e da resposta só fica o erro. Falha do registro nunca atrapalha a gravação.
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
    return null; // página de erro, sem nada útil
  }
};

export async function recordChannexWrite(w: Write): Promise<void> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const failure = parsed(w.failure) as { errors?: unknown; error?: unknown } | null;
    const { error } = await supabaseAdmin.from("channex_api_logs").insert({
      operation: `${w.method} ${w.path.split("?")[0]!.replace(/\/[^/]*\d[^/]*/g, "/:id")}`,
      method: w.method,
      endpoint: w.path,
      is_ari: false,
      attempt: 1,
      http_status: w.status,
      request: redact(parsed(w.body)) as never,
      response: redact(failure?.errors ?? failure?.error ?? null) as never,
      error: w.error ?? null,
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
