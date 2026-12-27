/**
 * Leitura do MESMO LOCAL (M7.5.51): anúncio, cadastro público e aprendizados APROVADOS das unidades que `buildPropertyComplex` já agrupou
 * (mesma conta, mesmo endereço). Quem chama decide o alcance: a IA do hóspede passa a conta do turno; a do painel, só os
 * imóveis que a pessoa enxerga, com o cliente dela. Falha de leitura ⇒ `unavailable`, nunca "não há".
 */
import { normalizeLivingRows } from "@/lib/guest-ai/learning/learning";
import type { PropertyComplex } from "@/lib/guest-ai/property-complex";
import { buildSamePlace, isReservedHeading, type SamePlaceLoad, type SamePlaceUnit } from "@/lib/guest-ai/same-place";
import { plainGuideTags } from "@/lib/guide-tags";
import { faqAudience } from "@/lib/playbook-build";
import { CREDENTIAL_ENTRY_PREFIX, LIVING_DOCUMENT_COLUMNS, cols } from "./projections";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ReadClient = { from: (t: string) => any };
type Row = Record<string, unknown>;

/** Só os fatos do anúncio: o bruto do canal (dezenas de KB por unidade) não é lido. */
const FACTS_SELECT = "property_id, synced_at, facts:normalized->facts";

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
/** Tetos de leitura: batendo em um deles, o conjunto é declarado incompleto, nunca tratado como completo. */
export const SAME_PLACE_LIMITS = { listings: 60, learnings: 400, faqs: 400, fields: 1000 } as const;

/**
 * Só o que o Dossiê marca como público: campo próprio sem marca é interno, e credencial nunca é público. A marca olha a
 * pergunta; aqui a RESPOSTA passa pela mesma classificação, porque pode dizer onde fica a chave ou como entrar, que é da
 * unidade. Isto é REFORÇO, não garantia: frase de acesso escrita de outro jeito passa, e não se resolve com mais palavras
 * aqui. O que o código garante é que segredo não atravessa (`SECRET_SCRUBBER`, em `buildSamePlace`); quem julga o alcance
 * da frase é a IA, com a unidade de origem e `SAME_PLACE_READING`. Título de regra, horário ou cobrança segue o recorte da descrição.
 */
export function publicNotes(id: string, faqs: readonly Row[], fields: readonly Row[]): string[] {
  const mine = fields.filter((e) => e["property_id"] === id);
  const audience = new Map(mine.map((e) => [text(e["field_key"]), e["custom_audience"]]));
  const line = (label: string, value: string) => (value && !isReservedHeading(label) && faqAudience(`${label}\n${value}`) === "P" ? [label ? `${label}: ${value}` : value] : []);
  return [
    ...faqs.filter((f) => f["property_id"] === id && (audience.get(`faq:${text(f["id"])}`) ?? faqAudience(text(f["question"]))) === "P").flatMap((f) => line(text(f["question"]), text(f["answer"]))),
    ...mine
      .filter((e) => e["custom_audience"] === "P" && text(e["field_key"]).startsWith("custom:") && !text(e["field_key"]).startsWith(CREDENTIAL_ENTRY_PREFIX))
      .flatMap((e) => line(text(e["custom_label"]), text(e["value"]))),
  ];
}

export async function loadSamePlace(
  db: ReadClient,
  selfId: string,
  complex: PropertyComplex | null,
  o: { reserved: boolean },
): Promise<SamePlaceLoad> {
  const others = complex?.otherUnits ?? [];
  if (!others.length) return { status: "none" };
  try {
    const ids = [selfId, ...others.map((u) => u.id)];
    const [listings, learnings, faqs, fields] = await Promise.all([
      db.from("property_listing_raw_data").select(FACTS_SELECT).in("property_id", ids).order("synced_at", { ascending: false }).limit(SAME_PLACE_LIMITS.listings),
      db.from("guest_ai_learning_entries").select(cols(LIVING_DOCUMENT_COLUMNS)).in("property_id", ids).eq("status", "approved").order("decided_at", { ascending: false }).limit(SAME_PLACE_LIMITS.learnings),
      db.from("property_faqs").select("id, property_id, question, answer").in("property_id", ids).order("id", { ascending: true }).limit(SAME_PLACE_LIMITS.faqs),
      db.from("property_playbook_entries").select("property_id, field_key, custom_label, custom_audience, value").in("property_id", ids).order("field_key", { ascending: true }).limit(SAME_PLACE_LIMITS.fields),
    ]);
    if ([listings, learnings, faqs, fields].some((r) => r.error || !Array.isArray(r.data))) return { status: "unavailable" };
    const partial = (Object.entries({ listings, learnings, faqs, fields }) as Array<[keyof typeof SAME_PLACE_LIMITS, { data: unknown[] }]>).some(([k, r]) => r.data.length >= SAME_PLACE_LIMITS[k]);
    const unit = (id: string, name: string, block: string | null | undefined): SamePlaceUnit => {
      const row = (listings.data as Row[]).find((r) => r["property_id"] === id);
      const facts = Array.isArray(row?.["facts"]) ? (row["facts"] as Row[]) : [];
      return {
        id,
        name,
        block: block ?? null,
        facts: facts.filter((f) => typeof f?.["key"] === "string" && typeof f["content"] === "string").map((f) => ({ key: String(f["key"]), content: plainGuideTags(String(f["content"])) })),
        notes: publicNotes(id, faqs.data as Row[], fields.data as Row[]),
        learnings: normalizeLivingRows(id, learnings.data as unknown[]),
      };
    };
    const place = buildSamePlace(unit(selfId, "", complex?.selfBlock), others.map((u) => unit(u.id, u.name, u.block)), { ...o, partial });
    if (place) return { status: "available", place };
    return { status: partial ? "unavailable" : "none" };
  } catch {
    return { status: "unavailable" };
  }
}
