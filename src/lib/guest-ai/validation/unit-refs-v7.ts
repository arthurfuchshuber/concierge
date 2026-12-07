/**
 * Etapa 2.1B · Fase 2 — VALIDAÇÃO E RENDERIZAÇÃO DO CONTRATO v7 (07/12/2026). Só com a chave `GUEST_AI_UNIT_REFS_V7`
 * ligada; com ela desligada nada aqui roda e a Fase 1 segue exatamente como homologada.
 *
 * O modelo escreve `[[unidade:rN]]` e `[[link:rN]]` e declara cada referência em `unitRefs`. O SISTEMA confere tudo
 * contra o registro v7 da tentativa e só então escreve o nome oficial e a URL do par que comprova o período. Ordem:
 *  1. estrutura (marcador ↔ referência, handle conhecido, `answers` do prompt);
 *  2. matriz de papéis (A2/A6) e eco;
 *  3. coerência do texto ao redor do marcador (oração neutra sem oferta nem data; `clarify` numa pergunta só);
 *  4. barreiras no texto FORA dos marcadores: B1 link de anúncio, B2 nome de unidade do registro, B3 o extrator aberto
 *     da Fase 1 sobre o texto mascarado;
 *  5. renderização total (falha ⇒ `unit_render_failed`, técnico) e conferência final: nenhum marcador residual, toda
 *     URL de anúncio do texto final pertence ao conjunto renderizado, `share` passa na exceção do link próprio.
 * Códigos com referência saem como `codigo:rN` (a nota corretiva nunca leva nome nem URL). Puro.
 */
import { extractMentionedDates } from "@/lib/guest-ai/calendar-occupancy";
import type { ModelDecision, UnitRef } from "@/lib/guest-ai/orchestrator/contracts";
import { CREDENTIAL_MARKER } from "@/lib/guest-ai/orchestrator/contracts";
import {
  URL_IN_TEXT,
  checkUnitMentions,
  clauseBounds,
  clauseOffers,
  foldText,
  isListingLink,
  normalizeUnitName,
  primaryLinkShareOnly,
  splitSentences,
} from "./unit-mentions";
import {
  offerableIn,
  pairForOffer,
  type TurnUnitRegistryV7,
  type UnitEntryV7,
} from "./unit-registry-v7";

export const UNIT_REFS_V7_VERSION = "unit-refs-v7.2026-12-07.1";

export const UNIT_V7_CODES = [
  "text_unit_unmarked",
  "text_unit_ref_unknown",
  "text_unit_ref_unused",
  "text_unit_role_mismatch",
  "unit_answers_unknown",
  "unit_render_failed",
] as const;
export type UnitV7Code = (typeof UNIT_V7_CODES)[number];
/** Códigos que podem sair da v7 (os da Fase 1 vêm das barreiras B1/B3). */
export const UNIT_V7_BLOCK_CODES: readonly string[] = [
  ...UNIT_V7_CODES,
  "text_unit_unverified",
  "text_unit_not_offerable",
  "text_unit_link_mismatch",
];

export interface UnitRefsHistoryEntry {
  ref: string;
  text: string;
}

export interface UnitRefsV7Input {
  decision: ModelDecision;
  registry: TurnUnitRegistryV7;
  /** Histórico do prompt FINAL (ids `hist:<falante>:hN` e texto). */
  history: readonly UnitRefsHistoryEntry[];
  sourceIds: ReadonlySet<string>;
}

export interface UnitRefsV7Telemetry {
  refs: number;
  markers: number;
  rendered: number;
  linksRendered: number;
  /** URL que não é de anúncio fora de marcador (etapa 2 do B1: só telemetria). */
  urlUnsourced: number;
}

export type UnitRefsV7Result =
  | { ok: true; reply: string; telemetry: UnitRefsV7Telemetry }
  | { ok: false; codes: string[]; technical: boolean; telemetry: UnitRefsV7Telemetry };

const MARKER = /\[\[(unidade|link):(r[1-8])\]\]/g;
const MARKER_PREFIX = /\[\[\s*(?:unidade|link)\b/i;
const ANY_TAG = /\[\[[^\]]*\]\]/g;
const DATE_SHAPE = /\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/;
const ANY_URL = /https?:\/\/\S+/gi;
const DATE_ANCHOR = "2000-01-01";

type Marker = { kind: "unidade" | "link"; ref: string; at: number; end: number; idx: number };

const hasDate = (text: string, today: string | null) =>
  DATE_SHAPE.test(text) || extractMentionedDates(text, today ?? DATE_ANCHOR).length > 0;

const urlRegex = () => new RegExp(URL_IN_TEXT.source, "gi");

function markersOf(text: string): Marker[] {
  const out: Marker[] = [];
  let i = 0;
  for (const m of text.matchAll(MARKER)) {
    const at = m.index ?? 0;
    out.push({ kind: m[1] as Marker["kind"], ref: m[2]!, at, end: at + m[0].length, idx: i++ });
  }
  return out;
}

/** Troca cada marcador por um marcador neutro sem pontuação (`⟦k⟧`), para cortar frases e orações sem o `:`. */
function probeText(text: string, markers: readonly Marker[]): string {
  let out = "";
  let last = 0;
  for (const m of markers) {
    out += text.slice(last, m.at) + `⟦${m.idx}⟧`;
    last = m.end;
  }
  return out + text.slice(last);
}

/** Para cada marcador: índice da frase, texto da frase e da oração (sem marcadores). */
function locate(
  probe: string,
): Map<number, { sentence: number; sentenceText: string; clause: string }> {
  const out = new Map<number, { sentence: number; sentenceText: string; clause: string }>();
  splitSentences(probe).forEach((s, si) => {
    const clauses = clauseBounds(s.text);
    for (const m of s.text.matchAll(/⟦(\d+)⟧/g)) {
      const pos = m.index ?? 0;
      const c = clauses.find(([a, b]) => pos >= a && pos <= b) ?? [0, s.text.length];
      const strip = (t: string) => t.replace(/⟦\d+⟧/g, " ");
      out.set(Number(m[1]), {
        sentence: si,
        sentenceText: strip(s.text),
        clause: strip(s.text.slice(c[0], c[1])),
      });
    }
  });
  return out;
}

const NEUTRAL_USES = new Set(["describe", "historical", "guest_mentioned", "clarify", "share"]);

/**
 * Valida e renderiza a decisão v7. `ok:false` com `technical:true` = falha do sistema na renderização (sem nova
 * tentativa do modelo); demais recusas entram no laço corretivo existente.
 */
export function validateAndRenderUnitRefsV7(input: UnitRefsV7Input): UnitRefsV7Result {
  const { decision, registry: reg } = input;
  const reply = decision.reply ?? "";
  const refs: UnitRef[] = decision.unitRefs ?? [];
  const today = reg.compat.today ?? null;
  const telemetry: UnitRefsV7Telemetry = {
    refs: refs.length,
    markers: 0,
    rendered: 0,
    linksRendered: 0,
    urlUnsourced: 0,
  };
  const codes: string[] = [];
  const add = (code: string, ref?: string) => {
    const c = ref ? `${code}:${ref}` : code;
    if (!codes.includes(c)) codes.push(c);
  };
  const fail = (technical = false): UnitRefsV7Result => ({
    ok: false,
    codes,
    technical,
    telemetry,
  });

  // 1) answers: só mensagens do hóspede que foram ao prompt FINAL
  for (const a of decision.answers ?? [])
    if (!a.startsWith("hist:guest:") || !input.sourceIds.has(a)) add("unit_answers_unknown");

  // 1b) marcadores ↔ referências
  const markers = markersOf(reply);
  telemetry.markers = markers.length;
  const byRef = new Map(refs.map((r) => [r.ref, r]));
  const withoutMarkers = reply.replace(MARKER, " ");
  if (MARKER_PREFIX.test(withoutMarkers)) add("text_unit_ref_unknown"); // marcador malformado
  for (const m of markers) if (!byRef.has(m.ref)) add("text_unit_ref_unknown", m.ref);
  const entryOf = new Map<string, UnitEntryV7>();
  for (const r of refs) {
    if (!markers.some((m) => m.ref === r.ref)) add("text_unit_ref_unused", r.ref);
    if (r.unit !== null) {
      const e = reg.byHandle(r.unit);
      if (!e) add("text_unit_ref_unknown", r.ref);
      else entryOf.set(r.ref, e);
    }
  }

  // 2) matriz de papéis
  const history = new Map(input.history.map((h) => [h.ref, h.text]));
  const stay = reg.primary?.offerPeriods.find((p) => p.source === "ctx:reserva") ?? null;
  for (const r of refs) {
    const e = entryOf.get(r.ref) ?? null;
    const linked = markers.some((m) => m.ref === r.ref && m.kind === "link");
    const mismatch = () => add("text_unit_role_mismatch", r.ref);
    if (r.unit !== null && !e) continue; // já recusado como desconhecido
    if (linked && r.use !== "share" && r.use !== "offer") mismatch();
    if (r.echo && (r.unit !== null || (r.use !== "historical" && r.use !== "guest_mentioned")))
      mismatch();
    if (r.unit === null && r.use !== "historical" && r.use !== "guest_mentioned") {
      mismatch();
      continue;
    }
    switch (r.use) {
      case "self":
        if (!e?.primary) mismatch();
        if (
          r.period &&
          !(stay && stay.checkin === r.period.checkin && stay.checkout === r.period.checkout)
        )
          mismatch();
        break;
      case "share":
        // Contexto do hóspede (disponibilidade, datas, retenção) NÃO bloqueia aqui: a regra homologada da Fase 1
        // (`primaryLinkShareOnly`, conferência final sobre o texto renderizado) exige a recusa nesse contexto.
        if (!e?.primary || !reg.primaryListingUrl || r.period) mismatch();
        break;
      case "describe":
        if (!e || e.ambiguousName || r.period) mismatch();
        break;
      case "availability":
        if (!e || e.ambiguousName || !r.period || !offerableIn(e, r.period)) mismatch();
        break;
      case "offer":
        if (!e || !r.period || !offerableIn(e, r.period)) mismatch();
        else if (linked && !pairForOffer(e, r.period)) mismatch();
        else if (e.ambiguousName && !linked) mismatch(); // homônima só se desambígua pelo link do par
        break;
      case "clarify":
        if (!e || e.ambiguousName || r.period) mismatch();
        break;
      case "historical":
      case "guest_mentioned": {
        if (r.period) mismatch();
        if (e) {
          if (e.ambiguousName) mismatch();
          break;
        }
        const ec = r.echo;
        const want = r.use === "guest_mentioned" ? ["hist:guest:"] : ["hist:team:", "hist:system:"];
        const text = ec ? history.get(ec.message) : undefined;
        if (
          !ec ||
          !input.sourceIds.has(ec.message) ||
          !want.some((w) => ec.message.startsWith(w)) ||
          text === undefined ||
          !text.replace(/\s+/g, " ").includes(ec.quote) ||
          urlRegex().test(ec.quote) ||
          /https?:\/\//i.test(ec.quote) ||
          hasDate(ec.quote, today)
        )
          mismatch();
        break;
      }
    }
  }

  // 3) coerência do texto ao redor dos marcadores
  const probe = probeText(reply, markers);
  const where = locate(probe);
  for (const m of markers) {
    const r = byRef.get(m.ref);
    const loc = where.get(m.idx);
    if (!r || !loc || m.kind !== "unidade") continue;
    const clause = foldText(loc.clause);
    if (NEUTRAL_USES.has(r.use) && (clauseOffers(clause) || hasDate(loc.clause, today)))
      add("text_unit_role_mismatch", r.ref);
    if (
      r.use === "self" &&
      !r.period &&
      (hasDate(loc.clause, today) || (!stay && clauseOffers(clause)))
    )
      add("text_unit_role_mismatch", r.ref);
  }
  const clarify = refs.filter((r) => r.use === "clarify");
  if (clarify.length) {
    const sentences = new Set<number>();
    let interrogative = true;
    for (const m of markers) {
      if (!clarify.some((r) => r.ref === m.ref)) continue;
      const loc = where.get(m.idx);
      if (!loc) continue;
      sentences.add(loc.sentence);
      if (!loc.sentenceText.trim().endsWith("?")) interrogative = false;
    }
    if (clarify.length < 2 || clarify.length > 4 || sentences.size !== 1 || !interrogative)
      for (const r of clarify) add("text_unit_role_mismatch", r.ref);
    const keys = clarify.map((r) => entryOf.get(r.ref)?.key).filter(Boolean);
    if (new Set(keys).size !== keys.length)
      for (const r of clarify) add("text_unit_role_mismatch", r.ref);
  }

  // 4) barreiras no texto fora dos marcadores
  const masked = withoutMarkers;
  for (const u of masked.matchAll(urlRegex())) {
    const raw = u[0].replace(/[.,;:!?…]+$/, "");
    if (isListingLink(raw)) add("text_unit_link_mismatch"); // B1
  }
  for (const u of masked.matchAll(ANY_URL)) {
    if (!urlRegex().test(u[0])) telemetry.urlUnsourced += 1;
  }
  const primaryNames = new Set((reg.primary?.names ?? []).map(normalizeUnitName));
  const normText = ` ${normalizeUnitName(masked)} `;
  outer: for (const e of reg.entries) {
    if (e.primary) continue;
    for (const n of e.names) {
      const k = normalizeUnitName(n);
      if (!k || primaryNames.has(k)) continue;
      if (!(k.includes(" ") || /\d/.test(k) || k.length >= 6)) continue; // nome genérico curto: fica com o B3
      if (normText.includes(` ${k} `)) {
        add("text_unit_unmarked"); // B2
        continue outer;
      }
    }
  }
  const b3 = checkUnitMentions(masked, reg.compat); // B3
  for (const b of b3.blocks) add(b);
  if (codes.length) return fail();

  // 5) renderização total
  let technical = false;
  const urls = new Set<string>();
  const rendered = reply.replace(MARKER, (_all, kind: string, ref: string) => {
    const r = byRef.get(ref);
    const e = entryOf.get(ref) ?? null;
    if (!r) {
      technical = true;
      return "";
    }
    if (kind === "unidade") {
      const name = e ? e.displayName : (r.echo?.quote ?? null);
      if (!name) technical = true;
      telemetry.rendered += 1;
      return name ?? "";
    }
    const url =
      r.use === "share"
        ? reg.primaryListingUrl
        : e && r.period
          ? (pairForOffer(e, r.period)?.url ?? null)
          : null;
    if (!url) {
      technical = true;
      return "";
    }
    urls.add(url);
    telemetry.linksRendered += 1;
    return url;
  });
  if (technical) {
    add("unit_render_failed");
    return fail(true);
  }
  // marcador residual (inclusive malformado) ⇒ falha técnica fechada; o marcador de credenciais segue para o slot
  const residual = (rendered.match(ANY_TAG) ?? []).filter((t) => t !== CREDENTIAL_MARKER);
  if (residual.length || MARKER_PREFIX.test(rendered)) {
    add("unit_render_failed");
    return fail(true);
  }
  // conferência cruzada: URL de anúncio no texto final só se for uma das renderizadas
  for (const u of rendered.matchAll(urlRegex())) {
    const raw = u[0].replace(/[.,;:!?…]+$/, "");
    if (isListingLink(raw) && !urls.has(raw)) add("text_unit_link_mismatch");
  }
  // `share`: a mesma exceção homologada da Fase 1, agora sobre o texto final
  const official = reg.primaryListingUrl?.trim().toLowerCase() ?? "";
  for (const r of refs)
    if (r.use === "share" && !primaryLinkShareOnly(official, rendered, reg.compat))
      add("text_unit_role_mismatch", r.ref);
  if (codes.length) return fail();
  return { ok: true, reply: rendered, telemetry };
}

/** Decisão no formato v6 com o texto RENDERIZADO (para os validadores existentes); a v7 sai inteira. */
export function renderedAsV6(decision: ModelDecision, reply: string): ModelDecision {
  const { unitRefs: _u, answers: _a, ...rest } = decision;
  return { ...rest, reply };
}
