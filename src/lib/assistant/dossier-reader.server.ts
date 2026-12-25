// DOSSIÊ COMPLETO PARA O ASSISTENTE DO PAINEL (M1.11 e M7.6.1, 25/12/2026).
// Os fatos são montados pelo MESMO núcleo da IA de hóspedes (`normalizePropertyDossier` + contratos do anúncio); o que
// muda é a autoridade: aqui a leitura é com o cliente DA PESSOA (RLS), imóvel já provado no alcance dela, e a equipe
// também vê as linhas internas (audiência I). Nenhuma coluna de senha é selecionada; credencial cadastrada só aparece
// como existente. (Comentários de linha de propósito: bloco longo em `src/lib/` entra na base do Assistente.)
import { ARRIVAL_PROCEDURE_ROW, arrivalProcedurePairProblem } from "@/lib/arrival-procedure";
import { SECRET_SCRUBBER } from "@/lib/guest-ai/secret-scrub";
import { plainGuideTags } from "@/lib/guide-tags";
import { buildPlaybook } from "@/lib/playbook-build";
import type { BuildPlaybookFn, DossierRowLike } from "@/lib/guest-ai/data/dossier-projection";
import {
  CHECKOUT_ITEM_COLUMNS,
  CREDENTIAL_ENTRY_PREFIX,
  CREDENTIAL_ROW_KEYS,
  EMERGENCY_COLUMNS,
  ENTRY_COLUMNS,
  FAQ_COLUMNS,
  LISTING_COLUMNS,
  MANUAL_DOSSIER_COLUMNS,
  PROPERTY_DOSSIER_COLUMNS,
} from "@/lib/guest-ai/data/projections";
import type { DossierEntry, Known, PropertyDossier } from "@/lib/guest-ai/dossier/contracts";
import { normalizePropertyDossier, type DossierSources } from "@/lib/guest-ai/dossier/normalize";
import { listingBookingRules, type ListingBookingRules } from "@/lib/property-facts/booking-rules";
import type { ContractFact, FactState, ListingReading } from "@/lib/property-facts/contract";
import { LISTING_CONTRACT_COLUMNS, listingReadingFromRow } from "@/lib/property-facts/listing-row";
import { listingPricing, type ListingPricing } from "@/lib/property-facts/pricing";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyClient = { from: (t: string) => any };
type Row = Record<string, unknown>;

export const DOSSIER_SECTIONS = [
  "campos_do_dossie",
  "anuncio",
  "avaliacoes",
  "perguntas_frequentes",
  "manuais",
  "regras_de_reserva",
  "precos_do_anuncio",
] as const;
export type DossierSection = (typeof DOSSIER_SECTIONS)[number];

/**
 * - `lido`: há conteúdo;
 * - `vazio`: a pessoa enxerga a fonte e não há nada cadastrado;
 * - `nao_visivel`: a fonte só é legível pelo titular da conta e voltou vazia para esta pessoa;
 * - `nao_lido`: a leitura falhou.
 */
type SourceState = "lido" | "vazio" | "nao_visivel" | "nao_lido";

type Restricted = "faqs" | "checkout" | "emergency" | "manuals";
export type AssistantDossier = {
  dossier: PropertyDossier;
  /** Linhas internas (audiência I), que a IA de hóspedes nunca recebe. */
  internal: DossierRowLike[];
  sources: Record<Restricted | "entries" | "listing", SourceState>;
  bookingRules: ListingBookingRules;
  pricing: ListingPricing;
};

export type DossierRead =
  | { ok: true; cadastro: Row; data: AssistantDossier }
  | { ok: false; reason: "falha" | "nao_encontrado" };

/** `cadastroColumns` = os campos que `consultar_dossie` já devolvia, mantidos como estavam. */
export async function readAssistantDossier(args: {
  db: AnyClient;
  userId: string;
  propertyId: string;
  cadastroColumns: readonly string[];
  now: Date;
}): Promise<DossierRead> {
  const { db, propertyId: id, now } = args;
  const columns = [
    ...new Set<string>(["owner_id", ...args.cadastroColumns, ...PROPERTY_DOSSIER_COLUMNS]),
  ];
  const list = (table: string, cols: readonly string[]) =>
    db.from(table).select(cols.join(", ")).eq("property_id", id);
  const [prop, faqs, checkout, emergency, manuals, entries, listing] = await Promise.all([
    db.from("properties").select(columns.join(", ")).eq("id", id).maybeSingle(),
    list("property_faqs", FAQ_COLUMNS).order("position", { ascending: true }),
    list("property_checkout_items", CHECKOUT_ITEM_COLUMNS).order("position", { ascending: true }),
    list("property_emergency_contacts", EMERGENCY_COLUMNS).order("position", { ascending: true }),
    list("property_manual_items", MANUAL_DOSSIER_COLUMNS).order("position", { ascending: true }),
    list("property_playbook_entries", ENTRY_COLUMNS),
    list("property_listing_raw_data", [
      ...new Set<string>([...LISTING_COLUMNS, ...LISTING_CONTRACT_COLUMNS]),
    ])
      .order("synced_at", { ascending: false })
      .limit(5),
  ]);
  if (prop.error) return { ok: false, reason: "falha" };
  const property = prop.data as Row | null;
  if (!property || property["id"] !== id) return { ok: false, reason: "nao_encontrado" };

  const isOwner = property["owner_id"] === args.userId;
  type Result = { data?: unknown; error?: unknown };
  const rowsOf = (r: Result): Row[] => (!r.error && Array.isArray(r.data) ? (r.data as Row[]) : []);
  const state = (r: Result, ownerOnly: boolean): SourceState => {
    if (r.error || !Array.isArray(r.data)) return "nao_lido";
    if (r.data.length) return "lido";
    return ownerOnly && !isOwner ? "nao_visivel" : "vazio";
  };

  const listingRows = rowsOf(listing).filter((r) => r["property_id"] === id);
  const internal: DossierRowLike[] = [];
  // O mesmo construtor da tela; de passagem, guarda as linhas internas, que o núcleo compartilhado retém.
  const build: BuildPlaybookFn = (src) => {
    const sections = (buildPlaybook as unknown as BuildPlaybookFn)(src);
    for (const r of sections.flatMap((s) => s.rows)) {
      const credential =
        r.secret ||
        r.id.startsWith(CREDENTIAL_ENTRY_PREFIX) ||
        (r.id.startsWith("f:") && CREDENTIAL_ROW_KEYS.has(r.id.slice(2)));
      if (r.au === "I" && !r.empty && !credential) internal.push(r);
    }
    return sections;
  };
  const dossier = normalizePropertyDossier({
    target: {
      propertyId: id,
      tenantId: String(property["owner_id"] ?? ""),
      role: "primary",
      audiences: ["P", "G"],
    },
    sources: {
      property,
      faqs: rowsOf(faqs) as DossierSources["faqs"],
      checkout: rowsOf(checkout) as DossierSources["checkout"],
      emergency: rowsOf(emergency) as DossierSources["emergency"],
      manuals: rowsOf(manuals) as DossierSources["manuals"],
      entries: rowsOf(entries),
      listingNormalized: listingRows[0]?.["normalized"] ?? null,
      listingSyncedAt: (listingRows[0]?.["synced_at"] as string | null | undefined) ?? null,
      recommendations: [],
    },
    retrievedAt: now.toISOString(),
    buildPlaybook: build,
  });

  // Mais de um anúncio para o imóvel: não se sabe de qual é a regra ou a taxa.
  const reading: ListingReading =
    listingRows.length === 1
      ? listingReadingFromRow(listingRows[0]!, now)
      : {
          rawSettings: null,
          syncedAt: null,
          now,
          readFailed: Boolean(listing.error) || listingRows.length > 1,
        };
  return {
    ok: true,
    cadastro: Object.fromEntries(args.cadastroColumns.map((c) => [c, property[c] ?? null])),
    data: {
      dossier,
      internal,
      sources: {
        faqs: state(faqs, true),
        checkout: state(checkout, true),
        emergency: state(emergency, true),
        manuals: state(manuals, true),
        entries: state(entries, false),
        listing: state(listing, false),
      },
      bookingRules: listingBookingRules(reading),
      pricing: listingPricing(reading),
    },
  };
}

// ─────────────────────────────── apresentação ao modelo ───────────────────────────────

const STATE_PT: Record<FactState, string> = {
  confirmed: "confirmado",
  absent: "nao_existe_no_anuncio",
  unknown: "desconhecido",
  conflict: "fontes_se_contradizem",
  stale: "desatualizado",
  not_visible: "nao_visivel",
};
const fact = (f: ContractFact<unknown>) => ({
  estado: STATE_PT[f.state],
  ...(f.state === "confirmed" ? { valor: f.value } : {}),
  ...(f.state !== "confirmed" && f.proven !== undefined ? { parte_comprovada: f.proven } : {}),
});
const known = (k: Known<number>) =>
  k.status === "confirmed"
    ? k.value
    : k.status === "conflict"
      ? { fontes_se_contradizem: k.values.map((v) => ({ valor: v.value, fonte: v.source })) }
      : "desconhecido";

type Item = { id: string; rotulo: string; valor: string | null } & Row;
const AUDIENCE_PT = { P: "publico", G: "hospede_com_reserva", I: "interno" } as const;

/**
 * Texto livre pode ter senha digitada fora do campo próprio: passa pelo mesmo detector que protege o prompt da IA de
 * hóspedes, com o rótulo como contexto ("Senha do Wi-Fi?" → "Praia2024"). Sai mascarado e sinalizado, nunca em silêncio.
 */
function guard(item: Item, note: string | null): Item {
  if (ARRIVAL_PROCEDURE_ROW.test(item.id) && arrivalProcedurePairProblem(item.valor, note) !== null)
    return { ...item, valor: null, retido_por_seguranca: true };
  const label = SECRET_SCRUBBER.scan(item.rotulo);
  const value = item.valor ? SECRET_SCRUBBER.scan(item.valor, { previous: item.rotulo }) : null;
  const extra = note ? SECRET_SCRUBBER.scan(note, { previous: item.valor ?? item.rotulo }) : null;
  const masked = [label, value, extra].some((x) => x && x.status !== "safe");
  return {
    ...item,
    rotulo: label.text,
    valor: value ? value.text : null,
    ...(extra ? { nota: extra.text } : {}),
    ...(masked ? { trecho_protegido: true } : {}),
  };
}
const entryItem = (e: DossierEntry): Item =>
  guard(
    {
      id: e.id,
      rotulo: e.label,
      valor: e.id.startsWith(CREDENTIAL_ENTRY_PREFIX)
        ? "Credencial cadastrada (o valor só sai por `consultar_credenciais_imovel`)."
        : e.value,
      publico: AUDIENCE_PT[e.audience],
      fonte: e.source,
      ...(e.observedAt ? { data: e.observedAt } : {}),
    },
    e.note,
  );
const internalItem = (r: DossierRowLike): Item =>
  guard(
    {
      id: r.id,
      rotulo: r.label,
      valor: plainGuideTags(r.raw),
      publico: AUDIENCE_PT.I,
      fonte: "playbook",
    },
    r.note.trim() || null,
  );

/** Texto máximo de uma seção numa resposta. Itens sempre inteiros; o que não couber sai no índice, para pedir por id. */
export const SECTION_MAX_CHARS = 12_000;

function fit(items: Item[], wanted: ReadonlySet<string> | null) {
  const chosen = wanted ? items.filter((i) => wanted.has(i.id)) : items;
  const out: Item[] = [];
  let size = 0;
  for (const it of chosen) {
    const n = JSON.stringify(it).length;
    // o primeiro item entra sempre, mesmo que sozinho passe do teto
    if (out.length && size + n > SECTION_MAX_CHARS) continue;
    out.push(it);
    size += n;
  }
  const shown = new Set(out.map((i) => i.id));
  const left = items.filter((i) => !shown.has(i.id));
  return {
    itens: out,
    ...(left.length
      ? {
          secao_incompleta: true,
          itens_nao_mostrados: left.map((i) => ({ id: i.id, rotulo: i.rotulo })),
        }
      : {}),
  };
}

const SOURCE_NOTE: Partial<Record<SourceState, string>> = {
  nao_visivel: "Não visível para esta pessoa. Diga isso; não diga que não existe.",
  nao_lido: "Não consegui ler agora. Não diga que não existe.",
};
const withState = (s: SourceState, body: Row) => ({
  estado: s,
  ...(SOURCE_NOTE[s] ? { aviso: SOURCE_NOTE[s] } : {}),
  ...(s === "lido" ? body : {}),
});

export function renderAssistantDossier(
  a: AssistantDossier,
  sections: readonly DossierSection[],
  itemIds: readonly string[] | null,
): Row {
  const { dossier: d, sources } = a;
  const wanted = itemIds?.length ? new Set(itemIds) : null;
  const of = (f: (e: DossierEntry) => boolean) => d.entries.filter(f).map(entryItem);
  const isListing = (e: DossierEntry) =>
    e.source === "listing_channex" || e.source === "listing_public_page";
  const isReview = (e: DossierEntry) => e.kind === "guest_review" || e.kind === "host_reply";
  const items: Partial<Record<DossierSection, Item[]>> = {
    campos_do_dossie: [...of((e) => e.source === "playbook"), ...a.internal.map(internalItem)],
    anuncio: of((e) => isListing(e) && !isReview(e)),
    avaliacoes: of(isReview),
    perguntas_frequentes: of((e) => e.source === "property_faqs"),
    manuais: d.manuals.map((m) =>
      guard(
        {
          id: m.id,
          rotulo: m.title,
          valor: [m.description, m.body].filter(Boolean).join("\n") || null,
          imagens: m.imageRefs.length,
        },
        null,
      ),
    ),
  };
  const listOf = (s: DossierSection) => items[s] ?? [];
  const stateOf: Record<DossierSection, SourceState> = {
    campos_do_dossie: listOf("campos_do_dossie").length ? "lido" : "vazio",
    anuncio: sources.listing,
    avaliacoes:
      sources.listing === "lido" && !listOf("avaliacoes").length ? "vazio" : sources.listing,
    perguntas_frequentes: sources.faqs,
    manuais: sources.manuals,
    regras_de_reserva: sources.listing,
    precos_do_anuncio: sources.listing,
  };
  /** Fontes que alimentam os campos do Dossiê e não puderam ser provadas nesta leitura. */
  const gaps = (
    [
      ["checklist de saída", sources.checkout],
      ["contatos de emergência", sources.emergency],
      ["campos preenchidos no Dossiê", sources.entries],
    ] as const
  ).flatMap(([campo, s]) => (SOURCE_NOTE[s] ? [{ campo, estado: s, aviso: SOURCE_NOTE[s] }] : []));

  const body = (s: DossierSection): Row => {
    if (s === "regras_de_reserva") {
      const { contract: _c, ...rules } = a.bookingRules;
      return Object.fromEntries(Object.entries(rules).map(([k, f]) => [k, fact(f)]));
    }
    if (s === "precos_do_anuncio") {
      const p = a.pricing;
      return {
        moeda: fact(p.currency),
        leitura_das_taxas: STATE_PT[p.feesReading.state],
        taxas: p.fees.map((f) => ({ modalidade: f.feeType, ...fact(f.fact) })),
        hospedes_incluidos: fact(p.guestsIncluded),
        hospede_extra_por_noite: fact(p.extraGuestPerNight),
        diaria_base_so_referencia: fact(p.baseNightlyReference),
      };
    }
    return fit(listOf(s), wanted);
  };

  return {
    secoes_disponiveis: DOSSIER_SECTIONS.map((s) => ({
      secao: s,
      estado: stateOf[s],
      ...(items[s] && stateOf[s] === "lido" ? { itens: listOf(s).length } : {}),
    })),
    capacidade: {
      hospedes: known(d.capacity.guests),
      quartos: known(d.capacity.bedrooms),
      camas: known(d.capacity.beds),
      banheiros: known(d.capacity.bathrooms),
    },
    divergencias_entre_fontes: d.conflicts,
    anuncio_sincronizado_em: d.listingSyncedAt,
    ...(gaps.length ? { campos_nao_comprovados: gaps } : {}),
    ...(sections.length
      ? { secoes: Object.fromEntries(sections.map((s) => [s, withState(stateOf[s], body(s))])) }
      : {}),
  };
}
