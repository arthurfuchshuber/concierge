/**
 * AUTO-APRENDIZADO SILENCIOSO a partir de mensagens da EQUIPE (10/11/2026, governança por exceção) — PURO.
 *
 * Quando a equipe informa ao hóspede algo do imóvel, a IA extrai e grava na hora; a equipe desfaz ou ajusta se
 * discordar. Só o que está NA MENSAGEM DA EQUIPE conta (a conversa anterior é contexto).
 *
 * DOSSIÊ DINÂMICO (02/12/2026, decisão do titular; GOVERNANCE.md Pilares 1.4 e 8): a mensagem da equipe vai ao
 * modelo INTEIRA, com senhas e códigos, junto com o CATÁLOGO do Dossiê do imóvel (`dossier-catalog.ts`, derivado do
 * Playbook e das linhas personalizadas; nenhum campo fixo no código) e as entradas atuais do Documento Vivo. O
 * modelo correlaciona semanticamente e devolve quatro destinos:
 *  - `cadastro`: valor de um campo do catálogo (substituir ou, em texto longo, acrescentar);
 *  - `novos_campos`: dado cadastral legítimo sem campo no catálogo ⇒ linha estruturada nova no Dossiê;
 *  - `vivo_duplicado`: entrada do Documento Vivo que só repete um dado cadastral ⇒ sai (reparo retroativo);
 *  - `fatos`: observação prática sem campo cadastral ⇒ Documento Vivo (todo candidato passa por
 *    `evaluateCandidate`).
 * Temporalidade em tudo: `estadia` (vale só para esta hospedagem) nunca muda o cadastro nem vira regra. O
 * contexto anterior (falas do hóspede, da IA e da equipe) continua varrido pelo `SECRET_SCRUBBER`.
 */
import { SECRET_SCRUBBER } from "@/lib/guest-ai/secret-scrub";
import { LEARNING_CATEGORIES, type LearningCategory } from "@/lib/guest-ai/learning/learning";
import type { LlmMessage } from "@/lib/guest-ai/llm/contracts";
import type { Audience } from "@/lib/playbook-catalog";
import { coerceSlotValue, renderCatalogForPrompt, type DossierSlot } from "./dossier-catalog";
import type { LearningScope } from "./qualify";

export const TEAM_LEARNING_MAX_FACTS = 3;
export const TEAM_LEARNING_MAX_NEW_FIELDS = 5;
export const TEAM_LEARNING_CONTEXT_MESSAGES = 8;
export const TEAM_LEARNING_MAX_CHARS = 1_500;
/** Entradas do Documento Vivo levadas ao modelo para o reparo semântico (as mais recentes). */
export const TEAM_LEARNING_MAX_LIVING = 40;
/** Limite técnico de saída: cabe cadastro + campos novos + duplicatas + fatos. Custo só no orçamento diário. */
export const TEAM_LEARNING_MAX_OUTPUT_TOKENS = 1_200;

export interface TeamContextMessage {
  speaker: "guest" | "team" | "ai";
  text: string;
}

export interface LivingEntryRef {
  id: string;
  statement: string;
}

const LABEL = { guest: "hospede", team: "equipe", ai: "ia" } as const;
const squash = (t: string) => t.replace(/\s+/g, " ").trim().slice(0, TEAM_LEARNING_MAX_CHARS);
/** Contexto: varrido (só a mensagem da equipe é fonte). */
const clean = (t: string) => SECRET_SCRUBBER.scan(squash(t)).text;

const SYSTEM = `Você lê UMA mensagem que a equipe de um imóvel de temporada acabou de enviar ao hóspede e decide o que ela ensina sobre o imóvel. Você recebe o catálogo do cadastro oficial (Dossiê) do imóvel e as entradas atuais do Documento Vivo (diário de dicas práticas).

Destinos:
1) "cadastro": a mensagem informa o valor de um campo que existe no <catalogo>. Use o id exato do campo. Copie o valor exatamente como a equipe escreveu (senhas e códigos com espaços, símbolos, maiúsculas e dígitos preservados), convertido só ao tipo pedido no catálogo. "operacao": "substituir" (o valor novo toma o lugar do antigo) ou, em texto longo, "acrescentar" quando a mensagem só complementa o campo.
2) "novos_campos": dado cadastral legítimo do imóvel que NÃO tem campo no catálogo. Dê um rótulo curto e claro, "segredo": true para senha, código, PIN ou qualquer credencial, "audiencia": "G" (hóspede com reserva ativa; obrigatória para segredo), "P" (qualquer interessado) ou "I" (só a equipe), e "secao" de 1 a 6 conforme o catálogo.
3) "vivo_duplicado": entrada do <documento_vivo> que só repete um dado cadastral: devolva o id dela e, se o valor estiver na frase, o campo do catálogo e o valor. Dica prática que só CITA algo do cadastro para explicar onde fica, como funciona ou o que fazer não é duplicata.
4) "fatos": observação prática sem campo no cadastro: onde fica algo, como usar um aparelho, um macete, regra da casa, algo da vizinhança. Um fato nunca repete valor que foi para o cadastro. "escopo": "imovel", "cidade" (vale para a cidade) ou "conta" (diretriz da empresa). Nunca identifique pessoas nem escreva telefone, código de reserva ou valor em dinheiro. Frase objetiva, impessoal, em português, de 15 a 300 caracteres. Categoria (exatamente uma): ${LEARNING_CATEGORIES.join(", ")}.
5) "vivo_superado": id de entrada do <documento_vivo> que esta mensagem mostra que DEIXOU de ser verdade, porque a situação mudou de fato ou a condição descrita terminou. Exige que a mensagem afirme isso; exceção de um dia, caso de um só hóspede ou assunto parecido não bastam. Na dúvida, não inclua.

"temporalidade" em cadastro, novos_campos e fatos: "permanente" quando é o dado do imóvel; "estadia" quando vale só para esta hospedagem ou para este hóspede (o que é provisório, o que foi combinado só com ele, uma preferência dele ou uma condição do momento). Julgue pelo sentido, não pelas palavras.

Só o que a MENSAGEM DA EQUIPE afirma conta; a conversa anterior é só contexto. Saudação, agradecimento ou combinado pontual: listas vazias (é o mais comum).

Responda estritamente em JSON: {"cadastro":[{"campo":"...","valor":"...","operacao":"substituir","temporalidade":"permanente"}],"novos_campos":[{"rotulo":"...","valor":"...","segredo":true,"audiencia":"G","secao":2,"temporalidade":"permanente"}],"vivo_duplicado":[{"entrada":"v1","campo":"...","valor":"..."}],"vivo_superado":["v2"],"fatos":[{"categoria":"...","fato":"...","temporalidade":"permanente","escopo":"imovel"}]}`;

export interface TeamPromptExtras {
  catalog: readonly DossierSlot[];
  living?: readonly LivingEntryRef[];
}

/** Monta o pedido. As entradas do Documento Vivo recebem apelidos `v1…` (o modelo nunca vê ids reais). */
export function buildTeamLearningPrompt(
  teamMessage: string,
  context: readonly TeamContextMessage[],
  extras: TeamPromptExtras = { catalog: [] },
): { messages: LlmMessage[]; livingAliases: Map<string, string> } | null {
  const msg = squash(teamMessage ?? "");
  if (msg.length < 15) return null;
  const ctx = context
    .slice(-TEAM_LEARNING_CONTEXT_MESSAGES)
    .filter((m) => m.text?.trim())
    .map((m) => `(${LABEL[m.speaker]}): ${clean(m.text)}`);
  const livingAliases = new Map<string, string>();
  const living = (extras.living ?? []).slice(0, TEAM_LEARNING_MAX_LIVING).map((e, i) => {
    livingAliases.set(`v${i + 1}`, e.id);
    return `v${i + 1}: ${clean(e.statement).slice(0, 300)}`;
  });
  const user = [
    `<catalogo>\n${renderCatalogForPrompt(extras.catalog) || "(vazio)"}\n</catalogo>`,
    `<documento_vivo>\n${living.join("\n") || "(vazio)"}\n</documento_vivo>`,
    ctx.length ? `<contexto>\n${ctx.join("\n")}\n</contexto>` : "",
    `<mensagem_da_equipe>\n${msg}\n</mensagem_da_equipe>`,
    "Responda estritamente em formato JSON.",
  ]
    .filter(Boolean)
    .join("\n\n");
  return {
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: user },
    ],
    livingAliases,
  };
}

export interface TeamFact {
  category: LearningCategory;
  statement: string;
  scope: LearningScope;
}

export interface SlotUpdate {
  slot: DossierSlot;
  value: string | number | boolean;
  op: "replace" | "append";
}

export interface NewDossierField {
  label: string;
  value: string;
  secret: boolean;
  audience: Audience;
  section: number;
}

export interface LivingDuplicate {
  entryId: string;
  /** Valor cadastral afirmado pela entrada (promovido só se o campo estiver vazio). */
  update: SlotUpdate | null;
}

export interface TeamLearningParse {
  facts: TeamFact[];
  dossier: SlotUpdate[];
  newFields: NewDossierField[];
  livingDuplicates: LivingDuplicate[];
  /** M7.5.125: entradas que a mensagem da equipe mostra que deixaram de valer. */
  superseded: string[];
  ephemeral: number;
  dropped: number;
}

const SCOPE: Record<string, LearningScope> = { imovel: "property", cidade: "city", conta: "account" };
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/**
 * Validação de integridade, nunca de formato: campo precisa existir no catálogo, valor não vazio e convertível ao
 * tipo do campo; o último valor de cada campo vale. Linha nova: rótulo e valor não vazios; segredo é sempre G.
 * Fato que repete um valor que foi ao cadastro é descartado (o Documento Vivo nunca duplica o Dossiê).
 */
export function parseTeamLearningOutput(
  json: unknown,
  catalog: readonly DossierSlot[] = [],
  livingAliases: ReadonlyMap<string, string> = new Map(),
): TeamLearningParse {
  const obj = json && typeof json === "object" ? (json as Record<string, unknown>) : null;
  const empty: TeamLearningParse = { facts: [], dossier: [], newFields: [], livingDuplicates: [], superseded: [], ephemeral: 0, dropped: 0 };
  if (!obj || !["fatos", "cadastro", "novos_campos", "vivo_duplicado", "vivo_superado"].some((k) => Array.isArray(obj[k]))) return { ...empty, dropped: json == null ? 0 : 1 };
  const out = empty;
  const slots = new Map(catalog.map((s) => [s.id, s]));
  const toUpdate = (campo: unknown, valor: unknown, operacao: unknown): SlotUpdate | null => {
    const slot = typeof campo === "string" ? slots.get(campo) : undefined;
    const value = slot ? coerceSlotValue(slot, valor) : null;
    if (!slot || value == null) return null;
    return { slot, value, op: operacao === "acrescentar" && slot.kind === "textarea" ? "append" : "replace" };
  };

  const byField = new Map<string, SlotUpdate>();
  for (const raw of arr(obj["cadastro"]).slice(0, catalog.length + 5)) {
    const r = (raw ?? {}) as Record<string, unknown>;
    const u = toUpdate(r["campo"], r["valor"], r["operacao"]);
    if (!u) {
      out.dropped += 1;
      continue;
    }
    if (r["temporalidade"] !== "permanente") {
      out.ephemeral += 1; // código provisório ou combinado desta estadia: não muda o cadastro
      continue;
    }
    byField.set(u.slot.id, u);
  }
  out.dossier = [...byField.values()];

  for (const raw of arr(obj["novos_campos"]).slice(0, TEAM_LEARNING_MAX_NEW_FIELDS)) {
    const r = (raw ?? {}) as Record<string, unknown>;
    const label = typeof r["rotulo"] === "string" ? r["rotulo"].replace(/\s+/g, " ").trim().slice(0, 120) : "";
    const value = coerceSlotValue({ kind: "textarea" }, r["valor"]);
    if (!label || typeof value !== "string") {
      out.dropped += 1;
      continue;
    }
    if (r["temporalidade"] !== "permanente") {
      out.ephemeral += 1;
      continue;
    }
    const secret = r["segredo"] === true;
    const au = r["audiencia"];
    const audience: Audience = secret ? "G" : au === "P" || au === "G" || au === "I" ? au : "I";
    const sec = Number(r["secao"]);
    out.newFields.push({ label, value, secret, audience, section: Number.isInteger(sec) && sec >= 1 && sec <= 6 ? sec : 5 });
  }

  const seenEntries = new Set<string>();
  for (const raw of arr(obj["vivo_duplicado"]).slice(0, TEAM_LEARNING_MAX_LIVING)) {
    const r = (raw ?? {}) as Record<string, unknown>;
    const entryId = typeof r["entrada"] === "string" ? livingAliases.get(r["entrada"]) : undefined;
    if (!entryId || seenEntries.has(entryId)) {
      out.dropped += 1;
      continue;
    }
    seenEntries.add(entryId);
    out.livingDuplicates.push({ entryId, update: r["campo"] ? toUpdate(r["campo"], r["valor"], "substituir") : null });
  }

  for (const raw of arr(obj["vivo_superado"]).slice(0, TEAM_LEARNING_MAX_LIVING)) {
    const entryId = typeof raw === "string" ? livingAliases.get(raw) : undefined;
    if (!entryId) out.dropped += 1;
    else if (!seenEntries.has(entryId)) {
      seenEntries.add(entryId);
      out.superseded.push(entryId);
    }
  }

  const written = [...out.dossier.map((d) => String(d.value)), ...out.newFields.map((n) => n.value)].filter((v) => v.length >= 2).map((v) => v.toLowerCase());
  for (const raw of arr(obj["fatos"]).slice(0, TEAM_LEARNING_MAX_FACTS)) {
    const r = (raw ?? {}) as Record<string, unknown>;
    if (typeof r["fato"] !== "string" || !(LEARNING_CATEGORIES as readonly unknown[]).includes(r["categoria"])) {
      out.dropped += 1;
      continue;
    }
    if (r["temporalidade"] !== "permanente") {
      out.ephemeral += 1; // memória da estadia: não vira regra do imóvel
      continue;
    }
    const statement = r["fato"];
    if (written.some((v) => statement.toLowerCase().includes(v))) {
      out.dropped += 1; // barramento: o valor já foi para o Dossiê
      continue;
    }
    out.facts.push({ category: r["categoria"] as LearningCategory, statement, scope: SCOPE[String(r["escopo"])] ?? "property" });
  }
  return out;
}
