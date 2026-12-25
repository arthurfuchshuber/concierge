// VALIDADE DO QUE FOI LEMBRADO (F6, 25/12/2026). Puro, sem rede. A lembrança não vence pelo tempo: o que ela perde é o
// valor de prova. Aqui se decide, para cada resposta antiga, se o conteúdo ainda pode voltar (os imóveis consultados
// continuam no alcance da pessoa) e de que consultas ela saiu, para a IA saber o que precisa conferir de novo.
// Lê só o rastro que o próprio turno gravou (`meta.turn.tools`); o que falta no rastro é dito, nunca presumido.
import { ACTION_RESULTS } from "./action-result";

type Meta = Record<string, unknown> | null;
type Outcome = "certo" | "parcial" | "falhou";
export interface Provenance {
  consultas: Array<{ ferramenta: string; resultado: Outcome }>;
  // `incompleto`: alguma consulta não registrou os imóveis; `ausente`: resposta anterior a este registro.
  registro: "completo" | "incompleto" | "ausente";
  // Imóveis que se sabe que a resposta usou.
  propertyIds: string[];
}

// Não consultam dado de imóvel: a falta de alcance no rastro delas não é registro faltando.
const NO_DATA = /^(preparar_|exportar_|definir_|gerar_imagem$|data_de_hoje$)/;
const record = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

export function provenanceOf(meta: Meta): Provenance {
  const tools = record(meta?.["turn"])["tools"];
  if (!Array.isArray(tools)) return { consultas: [], registro: "ausente", propertyIds: [] };
  const ids = new Set<string>();
  const consultas: Provenance["consultas"] = [];
  let complete = true;
  for (const raw of tools) {
    const t = record(raw);
    const name = typeof t["name"] === "string" ? t["name"] : "";
    if (!name || NO_DATA.test(name)) continue;
    const failed = t["timedOut"] === true || typeof t["codigo"] === "string";
    const scope = t["scope"] ? record(t["scope"]) : null;
    const listed = Array.isArray(scope?.["propertyIds"]) ? scope["propertyIds"].map(String) : [];
    for (const id of listed) ids.add(id);
    // a contagem pode ser maior que a amostra de ids; `null` = a consulta não disse de quais imóveis tratou
    if (
      !failed &&
      !(typeof scope?.["properties"] === "number" && scope["properties"] <= listed.length)
    )
      complete = false;
    consultas.push({
      ferramenta: name,
      resultado: failed ? "falhou" : scope?.["partial"] === true ? "parcial" : "certo",
    });
  }
  return { consultas, registro: complete ? "completo" : "incompleto", propertyIds: [...ids] };
}

/** `false` = a resposta usou imóvel que a pessoa não enxerga mais: o conteúdo não volta, só a pergunta. */
export function answerWithinReach(
  role: string,
  meta: Meta,
  propertyIds: readonly string[],
): boolean {
  if (role !== "assistant") return true;
  const reach = new Set(propertyIds);
  return provenanceOf(meta).propertyIds.every((id) => reach.has(id));
}

export const OUT_OF_REACH =
  "[Resposta não disponível: ela tratava de imóvel fora do acesso atual desta pessoa. A pergunta precisa ser refeita com o que ela pode ver hoje.]";

const RESULT_PT: Record<(typeof ACTION_RESULTS)[number], string> = {
  done: "ação feita, informada pela tela",
  already_done: "ação que já tinha sido concluída antes por outra pessoa",
  partial: "ação feita só em parte",
};

/** O que a mensagem prova sobre uma ação. `null` = não trata de ação. */
export function actionStanding(meta: Meta): string | null {
  if (meta?.["failed"] === true) return "resposta que falhou";
  if (meta?.["executedAction"]) {
    const result = ACTION_RESULTS.find((r) => r === meta["actionResult"]);
    return result ? RESULT_PT[result] : "registro de ação feita pela pessoa";
  }
  return meta?.["pendingAction"] ? "ação só preparada; não prova que foi feita" : null;
}
