/**
 * M7.5.106, etapa 2 (titular, 28/12/2026): a IA registra o que entendeu ANTES de escolher o caminho e responder. Cada pedido da
 * mensagem com o que já sabe e o que falta; o que a pessoa só contou fica à parte. É raciocínio e medição: sai da
 * decisão antes do parser, então nada adiante pode decidir por ela. Ausente ou malformada NÃO segura a resposta.
 * Aqui nunca se guarda texto: só contagens e códigos fechados vão ao rastro.
 */
export const INTERPRETATION_LIMITS = {
  maxItems: 6,
  excerptMaxChars: 160,
  noteMaxChars: 160,
} as const;

/** Por que a equipe precisa entrar. Só mede; não autoriza, não nega e não muda o caminho. */
export const TEAM_WHYS = [
  "physical_action",
  "safety",
  "money",
  "reservation",
  "access_authorization",
  "house_rule_exception",
  "insufficient_context",
] as const;

/** Só o valor exato `on` liga. Criar o segredo é decisão do titular (custo). Desligada = contrato anterior inteiro. */
export function interpretationEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env["GUEST_AI_INTERPRETATION"] === "on";
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const has = (o: Obj, k: string) => Object.prototype.hasOwnProperty.call(o, k);
const text = (v: unknown, max: number) =>
  typeof v === "string" && v.trim().length > 0 && v.length <= max;
const note = (v: unknown) => v === null || text(v, INTERPRETATION_LIMITS.noteMaxChars);

function readingCode(raw: Obj): string {
  if (!has(raw, "interpretation")) return "leitura:ausente";
  const v = raw["interpretation"];
  const requests = isObj(v) ? v["requests"] : null;
  const context = isObj(v) ? v["context_only"] : null;
  const { maxItems, excerptMaxChars } = INTERPRETATION_LIMITS;
  if (
    !Array.isArray(requests) ||
    !Array.isArray(context) ||
    requests.length > maxItems ||
    context.length > maxItems
  )
    return "leitura:invalida";
  if (!context.every((c) => text(c, excerptMaxChars))) return "leitura:invalida";
  if (
    !requests.every(
      (r) =>
        isObj(r) &&
        text(r["excerpt"], excerptMaxChars) &&
        has(r, "known") &&
        note(r["known"]) &&
        has(r, "unknown") &&
        note(r["unknown"]),
    )
  )
    return "leitura:invalida";
  const keys = Object.keys(raw);
  // depois do caminho (`strategy`) ou da resposta, a leitura já não ajudou a decidir
  const at = keys.indexOf("interpretation");
  const late = ["strategy", "reply"].some((k) => has(raw, k) && keys.indexOf(k) < at);
  return `leitura:p${requests.length}f${requests.filter((r) => (r as Obj)["unknown"] !== null).length}c${context.length}${late ? "|depois" : ""}`;
}

/** Separa a leitura do resto: `rest` é a decisão exatamente como o contrato anterior a conhece. */
export function takeInterpretation(raw: Obj): { rest: Obj; code: string } {
  const rest = Object.fromEntries(Object.entries(raw).filter(([k]) => k !== "interpretation"));
  let code = readingCode(raw);
  const team = rest["teamDecision"];
  if (isObj(team)) {
    const why = TEAM_WHYS.find((w) => w === team["why"]);
    code += `, motivo_equipe:${why ?? (has(team, "why") ? "invalido" : "ausente")}`;
    rest["teamDecision"] = Object.fromEntries(Object.entries(team).filter(([k]) => k !== "why"));
  }
  return { rest, code };
}

const FIRST_KEY_AT = '{"strategy": ';
const QUESTION_AT = ', "question": pergunta objetiva para a equipe';

/** Troca literal que nunca falha calada: o lugar tem de existir uma única vez. */
function insertAt(spec: string, place: string, replacement: string): string {
  const parts = spec.split(place);
  if (parts.length !== 2) throw new Error("interpretation_place_not_found");
  return parts.join(replacement);
}

/** Acrescenta a leitura (1ª chave) e o motivo à descrição de QUALQUER versão do formato (v6, v7 ou v8). */
export function withInterpretation(spec: string): string {
  const { maxItems, excerptMaxChars, noteMaxChars } = INTERPRETATION_LIMITS;
  const optional = `string até ${noteMaxChars} caracteres|null`;
  const reading = `{"interpretation": {"requests": [{"excerpt": trecho literal, das mensagens deste turno, com o que espera resposta ou ação: pergunta, pedido, problema ou risco, dito ou implícito, até ${excerptMaxChars} caracteres, "known": ${optional} (o que já permite responder: fonte, conversa ou conclusão segura), "unknown": ${optional} (só o que falta e muda a resposta; null se nada falta)}], "context_only": [trechos literais do que só situa a conversa, até ${excerptMaxChars} caracteres cada]} (primeira chave do JSON: escreva antes de decidir e de responder; um item por assunto, até ${maxItems} em cada lista, vazias quando não houver; reply atende aos requests, e context_only ajuda a entender, não vira assunto; sem requests, valem as regras do roteiro para saudação, aviso e silêncio),`;
  const why = `, "why": ${TEAM_WHYS.map((w) => `"${w}"`).join("|")} (por que só a equipe resolve)`;
  return insertAt(
    insertAt(spec, FIRST_KEY_AT, `${reading}\n "strategy": `),
    QUESTION_AT,
    why + QUESTION_AT,
  );
}
