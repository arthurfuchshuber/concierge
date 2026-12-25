// M5.3 (25/12/2026): o que a trilha de ações guarda de uma falha. A frase escrita no código continua legível, porque é
// com ela que a equipe entende o que houve. O que veio de fora (banco, fornecedor, validação da entrada) pode citar o
// valor recusado: fica só o tipo, o código e o nome do campo. A separação é pela FORMA do texto, não por palavras.
type ErrorLike = { name?: unknown; message?: unknown; code?: unknown; issues?: unknown };

const MAX = 200;
const CODE = /^[A-Za-z0-9_.-]{1,40}$/;

function issuesOf(e: ErrorLike, message: string): Array<Record<string, unknown>> | null {
  if (Array.isArray(e.issues)) return e.issues as Array<Record<string, unknown>>;
  if (!/^\s*\[\s*\{/.test(message)) return null;
  try {
    const parsed: unknown = JSON.parse(message);
    return Array.isArray(parsed) ? (parsed as Array<Record<string, unknown>>) : null;
  } catch {
    return [];
  }
}

// Campo e regra que recusaram a entrada; nunca o valor nem o padrão. Posição de lista vira `[]`.
function describeIssues(issues: Array<Record<string, unknown>>): string {
  const parts = issues.slice(0, 5).map((i) => {
    const raw = Array.isArray(i["path"]) ? i["path"] : [];
    const path = raw.map((p) => (typeof p === "number" ? "[]" : CODE.test(String(p)) ? String(p) : "?")).join(".");
    const code = typeof i["code"] === "string" && CODE.test(i["code"]) ? i["code"] : "invalido";
    return `${path || "entrada"} (${code})`;
  });
  return `Entrada recusada${parts.length ? `: ${parts.join(", ")}` : ""}`;
}

/** Texto da falha para a trilha, sem valor vindo de fora. */
export function safeErrorText(error: unknown): string | null {
  if (!error) return null;
  // Texto solto lançado como erro: a origem não é conhecida, fica só o aviso fixo.
  if (typeof error !== "object") return "erro sem descrição";
  const e = error as ErrorLike;
  const message = typeof e.message === "string" ? e.message.trim() : "";
  const issues = issuesOf(e, message);
  if (issues) return describeIssues(issues).slice(0, MAX);

  const code = typeof e.code === "string" && CODE.test(e.code) ? ` [${e.code}]` : "";
  const name = typeof e.name === "string" && CODE.test(e.name) ? e.name : "erro";
  // Aviso fixo da biblioteca de sessão: o complemento diz se faltou ou venceu o acesso.
  if (/^Unauthorized: [A-Za-z ]{1,60}$/.test(message)) return message;
  // Página de erro de um serviço no caminho: basta o status.
  if (message.startsWith("<")) {
    const status = /<title>\s*(\d{3})\b/i.exec(message)?.[1];
    return `Resposta em página${status ? ` ${status}` : ""}${code}`;
  }

  const text = message
    .split(/:\s|[\r\n{<]/)[0]! // o que vem depois dos dois-pontos é detalhe de quem recusou, ou nome de cadastro
    .replace(/"[^"]*"|“[^”]*”|«[^»]*»|'[^']*'|`[^`]*`/g, "…")
    .replace(/\S+@\S+|https?:\S+/gi, "…")
    .replace(/\d{4,}/g, "…")
    .trim();
  return `${text || name}${code}`.slice(0, MAX);
}
