/**
 * AUTO-APRENDIZADO SILENCIOSO a partir de mensagens da EQUIPE (10/11/2026, governança por exceção) — PURO.
 *
 * Quando um atendente informa ao hóspede um fato do imóvel (onde fica algo, regra da casa, como usar um
 * aparelho), a IA extrai o fato e ele entra no Documento Vivo na hora (aprovado em nome do atendente, se ele
 * tiver permissão); a equipe desfaz ou ajusta o escopo se discordar.
 *
 * O modelo também classifica:
 *  - TEMPORALIDADE: `permanente` (instalação, infraestrutura, regra geral) vira regra; `estadia` (lâmpada
 *    queimada hoje, malas extras deste hóspede) NÃO vira regra do imóvel — fica só no histórico da conversa;
 *  - ESCOPO: `imovel`, `cidade` (coleta de lixo, voltagem regional) ou `conta` (diretriz da empresa).
 * Só o fato que está NA MENSAGEM DA EQUIPE conta (a conversa anterior é contexto).
 *
 * EXTRAÇÃO UNIVERSAL E DOSSIÊ SOBERANO (02/12/2026, decisão do titular; GOVERNANCE.md Pilar 1.4 e Pilar 8): a
 * mensagem da equipe vai ao modelo INTEIRA, com senhas e códigos. O modelo separa dois destinos:
 *  - `cadastro`: valor de um campo próprio do Dossiê (`DOSSIER_FIELDS`: Wi-Fi, fechadura, portão, horários
 *    oficiais, vaga) ⇒ gravado em `properties` por `applyDossierUpdates`, nunca no Documento Vivo;
 *  - `fatos`: observação prática SEM campo cadastral ⇒ Documento Vivo (todo candidato ainda passa por
 *    `evaluateCandidate`, que recusa segredo e valor cadastral).
 * O contexto (falas anteriores, inclusive do hóspede) continua varrido pelo `SECRET_SCRUBBER`: só o que a equipe
 * acabou de escrever é fonte.
 */
import { SECRET_SCRUBBER } from "@/lib/guest-ai/secret-scrub";
import { LEARNING_CATEGORIES, type LearningCategory } from "@/lib/guest-ai/learning/learning";
import {
  DOSSIER_FIELDS,
  DOSSIER_FIELD_NAMES,
  isDossierField,
  normalizeDossierValue,
  type DossierField,
} from "./dossier-fields";
import type { LlmMessage } from "@/lib/guest-ai/llm/contracts";
import type { LearningScope } from "./qualify";

export const TEAM_LEARNING_MAX_FACTS = 3;
export const TEAM_LEARNING_CONTEXT_MESSAGES = 8;
export const TEAM_LEARNING_MAX_CHARS = 1_500;
export const TEAM_LEARNING_MAX_OUTPUT_TOKENS = 600;

export interface TeamContextMessage {
  speaker: "guest" | "team" | "ai";
  text: string;
}

const LABEL = { guest: "hospede", team: "equipe", ai: "ia" } as const;
const squash = (t: string) => t.replace(/\s+/g, " ").trim().slice(0, TEAM_LEARNING_MAX_CHARS);
/** Contexto: varrido (só a mensagem da equipe é fonte). */
const clean = (t: string) => SECRET_SCRUBBER.scan(squash(t)).text;
const FIELD_LIST = DOSSIER_FIELD_NAMES.map((f) => `${f} (${DOSSIER_FIELDS[f].label})`).join("; ");

const SYSTEM = `Você lê UMA mensagem que a equipe de um imóvel de temporada acabou de enviar ao hóspede e extrai o que ela ensina sobre o imóvel, separando dois destinos.

1) "cadastro": dado que tem campo próprio no cadastro oficial do imóvel. Campos: ${FIELD_LIST}.
- Extraia o valor EXATO da mensagem, inclusive senhas e códigos (copie sem alterar maiúsculas, símbolos ou dígitos).
- Horários no formato HH:MM. Só o horário OFICIAL do imóvel; horário combinado só com este hóspede não é cadastro.
- temporalidade: "permanente" quando é o dado do imóvel (a senha do Wi-Fi, o código do portão); "estadia" quando vale só para esta hospedagem (código provisório só para você, liberado só hoje).

2) "fatos": observação prática sobre o imóvel que NÃO tem campo no cadastro: onde fica algo, como usar um aparelho, um macete, regra da casa, algo da vizinhança. Ex.: o cofre fica no portão em frente ao condomínio; o trinco emperra se puxar para cima; a cafeteira usa filtro 102.
- Um fato NUNCA repete valor que foi para o cadastro (nada de senha, código, nome da rede ou horário oficial dentro do fato).
- temporalidade: "permanente" para instalação, infraestrutura ou regra geral; "estadia" para algo desta hospedagem (lâmpada queimada hoje, malas extras deste hóspede).
- escopo: "imovel" (só este imóvel), "cidade" (vale para a cidade: coleta de lixo, voltagem, feriado local) ou "conta" (diretriz da empresa para todos os imóveis).
- Nunca: datas, valores, telefones, nomes de pessoas, preferências de um hóspede.
- Frase objetiva, impessoal, em português, entre 15 e 300 caracteres. No máximo ${TEAM_LEARNING_MAX_FACTS} fatos.
- Categoria (exatamente uma): ${LEARNING_CATEGORIES.join(", ")}.

Só o que a MENSAGEM DA EQUIPE afirma conta; a conversa anterior é só contexto. Saudação, agradecimento ou combinado pontual: listas vazias (é o mais comum).

Responda estritamente em JSON: {"cadastro":[{"campo":"wifi_password","valor":"...","temporalidade":"permanente"}],"fatos":[{"categoria":"...","fato":"...","temporalidade":"permanente","escopo":"imovel"}]}`;

export function buildTeamLearningPrompt(teamMessage: string, context: readonly TeamContextMessage[]): LlmMessage[] | null {
  const msg = squash(teamMessage ?? "");
  if (msg.length < 15) return null;
  const ctx = context
    .slice(-TEAM_LEARNING_CONTEXT_MESSAGES)
    .filter((m) => m.text?.trim())
    .map((m) => `(${LABEL[m.speaker]}): ${clean(m.text)}`);
  const user = `${ctx.length ? `<contexto>\n${ctx.join("\n")}\n</contexto>\n\n` : ""}<mensagem_da_equipe>\n${msg}\n</mensagem_da_equipe>\n\nResponda estritamente em formato JSON.`;
  return [
    { role: "system", content: SYSTEM },
    { role: "user", content: user },
  ];
}

export interface TeamFact {
  category: LearningCategory;
  statement: string;
  scope: LearningScope;
}

export interface DossierUpdate {
  field: DossierField;
  value: string;
}

const SCOPE: Record<string, LearningScope> = { imovel: "property", cidade: "city", conta: "account" };

export interface TeamLearningParse {
  facts: TeamFact[];
  dossier: DossierUpdate[];
  ephemeral: number;
  dropped: number;
}

/**
 * Cadastro: só campo conhecido, valor válido e permanente (o último valor de cada campo vale). Fatos: só
 * permanentes, categoria válida, escopo desconhecido ⇒ só o imóvel; fato que repete um valor do cadastro é
 * descartado (o Documento Vivo nunca duplica o Dossiê).
 */
export function parseTeamLearningOutput(json: unknown): TeamLearningParse {
  const obj = json && typeof json === "object" ? (json as Record<string, unknown>) : null;
  const list = obj ? obj["fatos"] : null;
  const cad = obj ? obj["cadastro"] : null;
  if (!Array.isArray(list) && !Array.isArray(cad)) return { facts: [], dossier: [], ephemeral: 0, dropped: json == null ? 0 : 1 };
  let ephemeral = 0;
  let dropped = 0;
  const byField = new Map<DossierField, string>();
  for (const raw of Array.isArray(cad) ? cad.slice(0, DOSSIER_FIELD_NAMES.length * 2) : []) {
    const r = (raw ?? {}) as Record<string, unknown>;
    const field = r["campo"];
    const value = isDossierField(field) ? normalizeDossierValue(field, r["valor"]) : null;
    if (!isDossierField(field) || value == null) {
      dropped += 1;
      continue;
    }
    if (r["temporalidade"] !== "permanente") {
      ephemeral += 1; // código provisório ou combinado desta estadia: não muda o cadastro
      continue;
    }
    byField.set(field, value);
  }
  const dossier = [...byField].map(([field, value]) => ({ field, value }));
  const facts: TeamFact[] = [];
  for (const raw of Array.isArray(list) ? list.slice(0, TEAM_LEARNING_MAX_FACTS) : []) {
    const r = (raw ?? {}) as Record<string, unknown>;
    if (typeof r["fato"] !== "string" || !(LEARNING_CATEGORIES as readonly unknown[]).includes(r["categoria"])) {
      dropped += 1;
      continue;
    }
    if (r["temporalidade"] !== "permanente") {
      ephemeral += 1; // memória da estadia: não vira regra do imóvel
      continue;
    }
    const statement = r["fato"];
    if (dossier.some((d) => statement.toLowerCase().includes(d.value.toLowerCase()))) {
      dropped += 1; // barramento: o valor já foi para o Dossiê
      continue;
    }
    facts.push({ category: r["categoria"] as LearningCategory, statement, scope: SCOPE[String(r["escopo"])] ?? "property" });
  }
  return { facts, dossier, ephemeral, dropped };
}
