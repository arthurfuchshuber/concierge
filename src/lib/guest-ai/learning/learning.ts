/**
 * APRENDIZADO CONTÍNUO da IA Guest (Etapa 4, 08/11/2026) — núcleo PURO, sem banco nem rede.
 *
 * Regra do titular: a IA pode SUGERIR o que aprender, mas só autorização humana explícita torna um
 * aprendizado permanente. Fluxo: CANDIDATO → REVISÃO HUMANA → DOCUMENTO VIVO (transparente e auditável).
 *
 * Este módulo define o contrato e as travas. Persistência (aplicada pelo titular em 08/11/2026):
 * `guest_ai_learning_entries`/`_events` + RPCs `guest_ai_learning_propose` (só service_role) e
 * `guest_ai_learning_review` (dono, admin ou `ai_train`). A IA lê SÓ as entradas aprovadas do imóvel
 * do turno (`data/living-document.server.ts`) e as leva ao prompt no bloco `<documento_vivo>`; propor e
 * revisar ficam FORA deste módulo (somente leitura): `src/lib/guest-ai-learning.{server,functions}.ts`.
 *
 * Travas de candidatura (`evaluateCandidate`):
 *  - ORIGEM: só fato ENCERRADO — checkout feito, incidente resolvido ou confirmação expressa do hóspede de
 *    que algo funcionou. Conversa em aberto, previsão, pedido ou suposição nunca viram candidato;
 *  - ISOLAMENTO: um imóvel por candidato; a evidência precisa ser do mesmo imóvel (nunca de outro);
 *  - DURADOURO, NUNCA PONTUAL: quem julga é a IA que leu a conversa (`temporalidade`), ou a pessoa que escreveu a
 *    regra. Nenhuma palavra decide isso (M7.5.59, 26/12/2026): "piscina das 8h às 22h" é do imóvel;
 *  - DADO PROTEGIDO, por formato ou por fato: telefone, código de reserva, valor em dinheiro e o nome do hóspede da
 *    própria conversa nunca entram;
 *  - SEM SEGREDO: qualquer senha/código detectado pelo varredor de segredos ⇒ recusa (D9 nunca aprende);
 *  - tamanho limitado e categoria fechada.
 * Revisão (`reviewCandidate`): só pessoa com permissão `ai_train` aprova; recusa e revogação ficam no
 * histórico. O Documento Vivo (`renderLivingDocument`) só mostra entradas APROVADAS e ativas, com autor,
 * data e evidência de origem.
 */
import { SECRET_SCRUBBER } from "@/lib/guest-ai/secret-scrub";

export const LEARNING_SOURCES = ["checkout_done", "incident_resolved", "guest_confirmation", "team_instruction"] as const;
export type LearningSource = (typeof LEARNING_SOURCES)[number];

export const LEARNING_CATEGORIES = [
  "acesso_e_chegada",
  "equipamentos",
  "manutencao",
  "regras_da_casa",
  "vizinhanca",
  "duvidas_frequentes",
] as const;
export type LearningCategory = (typeof LEARNING_CATEGORIES)[number];

/**
 * QUEM VÊ cada aprendizado (público do Dossiê, 01/11/2026): acesso, equipamentos e manutenção só chegam à IA com
 * reserva ativa (G, "Reserva Ativa"); regras da casa, vizinhança e dúvidas frequentes valem para qualquer
 * pessoa (P, "Público"). A tela de Aprendizados mostra o mesmo rótulo que a IA aplica.
 */
export const LEARNING_AUDIENCE: Record<LearningCategory, "P" | "G"> = {
  acesso_e_chegada: "G",
  equipamentos: "G",
  manutencao: "G",
  regras_da_casa: "P",
  vizinhanca: "P",
  duvidas_frequentes: "P",
};

export const LEARNING_STATEMENT_MAX = 400;
export const LEARNING_STATEMENT_MIN = 15;

export interface LearningEvidence {
  source: LearningSource;
  /** Imóvel do fato encerrado (derivado do turno validado, nunca do modelo). */
  propertyId: string;
  /** Mensagens/ações que comprovam o encerramento (ids opacos). */
  refs: readonly string[];
  /** O fato está encerrado? (checkout com done, incidente marcado resolvido, confirmação do hóspede). */
  closed: boolean;
  /** Nome do hóspede da conversa de origem, lido do banco: não pode aparecer no aprendizado. */
  guestNames?: readonly string[];
}

export interface LearningCandidateInput {
  propertyId: string;
  category: string;
  /** Frase do aprendizado, como entraria no Documento Vivo. */
  statement: string;
  evidence: LearningEvidence;
}

export type CandidateRefusal =
  | "source_not_allowed"
  | "fact_not_closed"
  | "no_evidence"
  | "cross_property"
  | "category_invalid"
  | "statement_length"
  | "protected_data"
  | "contains_secret"
  /** não deu para conferir os valores cadastrados: nada é gravado (M7.5.61) */
  | "secret_check_unavailable";

export type CandidateEvaluation =
  | { ok: true; candidate: Readonly<LearningCandidateInput & { category: LearningCategory; statement: string }> }
  | { ok: false; code: CandidateRefusal };

/** Formatos que nunca entram: dinheiro, telefone e código de reserva. Não julgam o que a frase quer dizer. */
const PROTECTED: readonly RegExp[] = [
  /(?<![\p{L}\d])(?:r\$|us\$|\$|€|£|brl|usd|eur|gbp|ars)\s*\d/iu,
  /\d(?:\s*(?:mil|k))?\s*(?:de\s+)?(?:r\$|us\$|\$|€|£|brl|usd|eur|gbp|ars|reais|real|d[oó]lar(?:es)?|dollars?|euros?|libras?|pesos?|centavos?)(?![\p{L}\d])/iu,
  /\+?\d[\d\s().-]{7,}\d/,
  /\b(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{8,12}\b/,
  /\bHM[A-Z0-9]{8}\b/,
];

const plain = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9]+/g, " ")
    .trim();

/**
 * Telefone, código de reserva, valor em dinheiro ou o nome do hóspede da conversa. Nome completo em qualquer caixa;
 * primeiro nome ou sobrenome sozinho só com inicial maiúscula, como nome próprio: "Rosa" é a hóspede, "rosa" é a cor.
 */
export function hasProtectedData(statement: string, guestNames: readonly string[] = []): boolean {
  if (PROTECTED.some((r) => r.test(statement))) return true;
  const words = ` ${plain(statement)} `;
  const lower = words.toLowerCase();
  return guestNames.some((name) => {
    const parts = plain(name).toLowerCase().split(" ").filter(Boolean);
    if (parts.length > 1 && lower.includes(` ${parts.join(" ")} `)) return true;
    // partícula ("dos", "da") não identifica ninguém: sobrenome conta a partir de 4 letras
    return parts.some((part, i) => {
      if (part.length < (i === 0 ? 3 : 4)) return false;
      const proper = part[0]!.toUpperCase() + part.slice(1);
      return words.includes(` ${proper} `) || (i > 0 && words.includes(` ${part.toUpperCase()} `));
    });
  });
}

const norm = (s: string) => s.replace(/\s+/g, " ").trim();

export function evaluateCandidate(input: LearningCandidateInput): CandidateEvaluation {
  const ev = input.evidence;
  if (!(LEARNING_SOURCES as readonly string[]).includes(ev.source)) return { ok: false, code: "source_not_allowed" };
  if (!ev.closed) return { ok: false, code: "fact_not_closed" };
  if (ev.refs.length === 0) return { ok: false, code: "no_evidence" };
  if (!input.propertyId || ev.propertyId !== input.propertyId) return { ok: false, code: "cross_property" };
  if (!(LEARNING_CATEGORIES as readonly string[]).includes(input.category)) return { ok: false, code: "category_invalid" };
  const statement = norm(input.statement);
  if (statement.length < LEARNING_STATEMENT_MIN || statement.length > LEARNING_STATEMENT_MAX)
    return { ok: false, code: "statement_length" };
  if (SECRET_SCRUBBER.scan(statement).status !== "safe") return { ok: false, code: "contains_secret" };
  if (hasProtectedData(statement, ev.guestNames)) return { ok: false, code: "protected_data" };
  return {
    ok: true,
    candidate: Object.freeze({ ...input, category: input.category as LearningCategory, statement }),
  };
}

// ─────────────── revisão humana ───────────────

export type LearningStatus = "pending" | "approved" | "rejected" | "revoked";

export interface LearningEntry {
  id: string;
  propertyId: string;
  category: LearningCategory;
  statement: string;
  source: LearningSource;
  evidenceRefs: readonly string[];
  status: LearningStatus;
  createdAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  /** Histórico auditável: cada decisão com autor e instante. */
  history: ReadonlyArray<{ status: LearningStatus; by: string | null; at: string; note: string | null }>;
}

export type ReviewAction = "approve" | "reject" | "revoke";
export type ReviewRefusal = "not_authorized" | "invalid_transition" | "no_reviewer";

/** pending → approved|rejected; approved → revoked. Nada volta a pending; revogado nunca reaparece sozinho. */
const NEXT: Record<LearningStatus, Partial<Record<ReviewAction, LearningStatus>>> = {
  pending: { approve: "approved", reject: "rejected" },
  approved: { revoke: "revoked" },
  rejected: {},
  revoked: {},
};

export function reviewCandidate(
  entry: LearningEntry,
  action: ReviewAction,
  reviewer: { userId: string | null; canTrain: boolean },
  at: string,
  note: string | null = null,
): { ok: true; entry: LearningEntry } | { ok: false; code: ReviewRefusal } {
  if (!reviewer.userId) return { ok: false, code: "no_reviewer" };
  if (!reviewer.canTrain) return { ok: false, code: "not_authorized" };
  const next = NEXT[entry.status][action];
  if (!next) return { ok: false, code: "invalid_transition" };
  return {
    ok: true,
    entry: {
      ...entry,
      status: next,
      decidedBy: reviewer.userId,
      decidedAt: at,
      history: [...entry.history, { status: next, by: reviewer.userId, at, note: note ? norm(note).slice(0, 300) : null }],
    },
  };
}

// ─────────────── Documento Vivo ───────────────

const CATEGORY_TITLE: Record<LearningCategory, string> = {
  acesso_e_chegada: "Acesso e chegada",
  equipamentos: "Equipamentos",
  manutencao: "Manutenção",
  regras_da_casa: "Regras da casa",
  vizinhanca: "Vizinhança",
  duvidas_frequentes: "Dúvidas frequentes",
};
const SOURCE_LABEL: Record<LearningSource, string> = {
  checkout_done: "estadia concluída",
  incident_resolved: "incidente resolvido",
  guest_confirmation: "confirmação do hóspede",
  team_instruction: "instrução da equipe",
};

// ─────────────── a mais recente prevalece (10/11/2026) ───────────────

/**
 * A mais recente aprovada vem primeiro. Duas entradas que se contradizem chegam as duas, com a data, e quem lê segue a
 * mais nova (`LIVING_CONFLICT_RULE`). Antes o código agrupava pelas duas primeiras palavras da frase e escondia
 * aprendizado válido: "O ar-condicionado da sala liga pelo controle preto" sumia por causa de outro fato do mesmo
 * aparelho (M7.5.59, 26/12/2026). Sem data de decisão = mais antiga.
 */
export function newestFirst<T extends { decidedAt: string | null }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => (b.decidedAt ?? "").localeCompare(a.decidedAt ?? ""));
}

/** Vai no próprio bloco `<documento_vivo>`, junto do dado. */
export const LIVING_CONFLICT_RULE = "entradas da mais recente para a mais antiga; se duas se contradizem, vale a mais recente";

/**
 * Documento Vivo de UM imóvel: só entradas aprovadas e não revogadas daquele imóvel, por categoria, cada
 * uma com origem, quem aprovou e quando (transparência). Entradas de outro imóvel são ignoradas.
 */
export function renderLivingDocument(propertyId: string, entries: readonly LearningEntry[]): string {
  const mine = newestFirst(entries.filter((e) => e.propertyId === propertyId && e.status === "approved"));
  if (mine.length === 0) return "";
  const out: string[] = [];
  for (const cat of LEARNING_CATEGORIES) {
    const list = mine.filter((e) => e.category === cat);
    if (list.length === 0) continue;
    out.push(`## ${CATEGORY_TITLE[cat]}`);
    for (const e of list)
      out.push(`- ${e.statement} (origem: ${SOURCE_LABEL[e.source]}; aprovado em ${(e.decidedAt ?? "").slice(0, 10)})`);
  }
  return out.join("\n");
}

// ─────────────── Documento Vivo no prompt ───────────────

/** Teto de entradas levadas ao modelo por turno (as mais recentes aprovadas). */
export const LIVING_DOCUMENT_MAX = 40;

export interface LivingDocumentItem {
  id: string;
  category: LearningCategory;
  statement: string;
  /** `fonte_externa`: situação da região apurada fora, nunca ensino nem decisão da equipe. */
  source: LearningSource | "fonte_externa";
  approvedAt: string | null;
}

export type LivingDocumentLoad =
  | { status: "available"; propertyId: string; items: LivingDocumentItem[] }
  | { status: "unavailable"; reason: "lookup_failed" };

/**
 * Normaliza as linhas lidas do banco (pura). Descarta o que não for do imóvel pedido, categoria/origem
 * fora da lista fechada, frase vazia ou com segredo (defesa em
 * profundidade: uma frase aprovada nunca leva segredo ao modelo).
 */
/** M7.5.125: marca, na própria evidência, de que a resposta de botão é dado duradouro do imóvel. */
export const LASTING_REF = "lasting";
/** Resposta de botão sem essa marca valia só para aquele momento (ex.: "ainda sem energia"): não é mais usada. */
export function fromMomentAnswer(refs: unknown): boolean {
  return Array.isArray(refs) && !refs.includes(LASTING_REF) && refs.some((r) => typeof r === "string" && r.startsWith("decision:"));
}

export function normalizeLivingRows(propertyId: string, rows: readonly unknown[]): LivingDocumentItem[] {
  const valid: Array<LivingDocumentItem & { decidedAt: string | null }> = [];
  for (const raw of rows) {
    const r = (raw ?? {}) as Record<string, unknown>;
    if (r["property_id"] !== propertyId || typeof r["id"] !== "string") continue;
    if (fromMomentAnswer(r["evidence_refs"])) continue;
    const category = r["category"];
    const source = r["source"];
    if (!(LEARNING_CATEGORIES as readonly unknown[]).includes(category)) continue;
    if (!(LEARNING_SOURCES as readonly unknown[]).includes(source)) continue;
    const statement = typeof r["statement"] === "string" ? norm(r["statement"]) : "";
    if (statement.length < LEARNING_STATEMENT_MIN || statement.length > LEARNING_STATEMENT_MAX) continue;
    if (SECRET_SCRUBBER.scan(statement).status !== "safe") continue;
    valid.push({
      id: r["id"],
      category: category as LearningCategory,
      statement,
      source: source as LearningSource,
      approvedAt: typeof r["decided_at"] === "string" ? r["decided_at"].slice(0, 10) : null,
      decidedAt: typeof r["decided_at"] === "string" ? r["decided_at"] : null,
    });
  }
  return newestFirst(valid)
    .slice(0, LIVING_DOCUMENT_MAX)
    .map(({ decidedAt: _d, ...item }) => item);
}
