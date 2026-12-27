// DOSSIÊ COMPLETO PARA O ASSISTENTE DO PAINEL (M1.11 e M7.6.1, 25/12/2026).
// Os fatos são montados pelo MESMO núcleo da IA de hóspedes (`normalizePropertyDossier` + contratos do anúncio); o que
// muda é a autoridade: aqui a leitura é com o cliente DA PESSOA (RLS), imóvel já provado no alcance dela, e a equipe
// também vê as linhas internas (audiência I). Nenhuma coluna de senha é selecionada; credencial cadastrada só aparece
// como existente. (Comentários de linha de propósito: bloco longo em `src/lib/` entra na base do Assistente.)
import { ARRIVAL_PROCEDURE_ROW, arrivalProcedurePairProblem } from "@/lib/arrival-procedure";
import { SECRET_SCRUBBER } from "@/lib/guest-ai/secret-scrub";
import type { TextCleaner } from "@/lib/guest-ai/data/credentials.server";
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
  "divergencias",
  "cadastro",
] as const;
export type DossierSection = (typeof DOSSIER_SECTIONS)[number];

/**
 * - `lido`: há conteúdo;
 * - `vazio`: a pessoa enxerga a fonte e não há nada cadastrado;
 * - `nao_visivel`: a fonte só é legível pelo titular da conta e voltou vazia para esta pessoa;
 * - `nao_lido`: a leitura falhou;
 * - `ambiguo`: há mais de um anúncio ligado ao imóvel, e não se sabe de qual é o dado.
 */
type SourceState = "lido" | "vazio" | "nao_visivel" | "nao_lido" | "ambiguo";
/** `lido_em_parte`: há conteúdo, mas uma das fontes da seção não pôde ser comprovada. */
type SectionState = SourceState | "lido_em_parte";

type Restricted = "faqs" | "checkout" | "emergency" | "manuals";
export type AssistantDossier = {
  cadastro: Row;
  dossier: PropertyDossier;
  /** Linhas internas (audiência I), que a IA de hóspedes nunca recebe. */
  internal: DossierRowLike[];
  sources: Record<Restricted | "entries" | "listing", SourceState>;
  bookingRules: ListingBookingRules;
  pricing: ListingPricing;
};

export type DossierRead =
  { ok: true; data: AssistantDossier } | { ok: false; reason: "falha" | "nao_encontrado" };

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
  // Mais de um anúncio para o imóvel: não se sabe de qual é o texto, a regra, a taxa ou a capacidade. Nenhum é escolhido.
  const ambiguous = listingRows.length > 1;
  const onlyListing = ambiguous ? undefined : listingRows[0];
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
      listingNormalized: onlyListing?.["normalized"] ?? null,
      listingSyncedAt: (onlyListing?.["synced_at"] as string | null | undefined) ?? null,
      recommendations: [],
    },
    retrievedAt: now.toISOString(),
    buildPlaybook: build,
  });

  const reading: ListingReading = onlyListing
    ? listingReadingFromRow(onlyListing, now)
    : {
        rawSettings: null,
        syncedAt: null,
        now,
        readFailed: Boolean(listing.error) || ambiguous,
      };
  return {
    ok: true,
    data: {
      cadastro: Object.fromEntries(args.cadastroColumns.map((c) => [c, property[c] ?? null])),
      dossier,
      internal,
      sources: {
        faqs: state(faqs, true),
        checkout: state(checkout, true),
        emergency: state(emergency, true),
        manuals: state(manuals, true),
        entries: state(entries, false),
        listing: ambiguous ? "ambiguo" : state(listing, false),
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
function guard(raw: Item, rawNote: string | null, clean: TextCleaner | null): Item {
  const c = (t: string) => (clean ? clean(t) : t);
  const item = { ...raw, rotulo: c(raw.rotulo), valor: raw.valor && c(raw.valor) };
  const note = rawNote && c(rawNote);
  if (ARRIVAL_PROCEDURE_ROW.test(item.id) && arrivalProcedurePairProblem(item.valor, note) !== null)
    return { ...item, valor: null, retido_por_seguranca: true };
  const label = SECRET_SCRUBBER.scan(item.rotulo);
  const value = item.valor ? SECRET_SCRUBBER.scan(item.valor, { previous: item.rotulo }) : null;
  const extra = note ? SECRET_SCRUBBER.scan(note, { previous: item.valor ?? item.rotulo }) : null;
  const masked =
    [label, value, extra].some((x) => x && x.status !== "safe") ||
    item.rotulo !== raw.rotulo ||
    item.valor !== raw.valor ||
    note !== rawNote;
  return {
    ...item,
    rotulo: label.text,
    valor: value ? value.text : null,
    ...(extra ? { nota: extra.text } : {}),
    ...(masked ? { trecho_protegido: true } : {}),
  };
}
const entryItem = (e: DossierEntry, clean: TextCleaner | null): Item =>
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
    clean,
  );
const internalItem = (r: DossierRowLike, clean: TextCleaner | null): Item =>
  guard(
    {
      id: r.id,
      rotulo: r.label,
      valor: plainGuideTags(r.raw),
      publico: AUDIENCE_PT.I,
      fonte: "playbook",
    },
    r.note.trim() || null,
    clean,
  );

/**
 * Tamanho da resposta. Nada é cortado em silêncio: item grande sai em partes numeradas, o que não coube é dito, e
 * `continuar_em` leva a TUDO o que falta. O índice de ids é só um atalho para pular direto a um item.
 */
export const TOTAL_MAX_CHARS = 40_000;
export const SECTION_MAX_CHARS = 12_000;
const PART_MAX_CHARS = 5_000;
const INDEX_MAX_CHARS = 1_500;
const CADASTRO_MAX_CHARS = 10_000;
const CONFLICTS_MAX_CHARS = 2_000;
/** Folga para os nomes de campo e avisos em volta dos itens de uma seção. */
const SECTION_OVERHEAD = 500;

const sizeOf = (v: unknown) => JSON.stringify(v)?.length ?? 0;

/** Pedaços cujo tamanho JÁ escapado (quebra de linha, aspas) cabe no limite. */
function pieces(text: string, max: number): string[] {
  const out: string[] = [];
  let piece = "";
  let size = 0;
  for (const ch of text) {
    const n = JSON.stringify(ch).length - 2;
    if (piece && size + n > max) {
      out.push(piece);
      piece = "";
      size = 0;
    }
    piece += ch;
    size += n;
  }
  if (piece) out.push(piece);
  return out;
}

function inParts(item: Item): Item[] {
  if (sizeOf(item) <= PART_MAX_CHARS) return [item];
  const { nota, valor, rotulo, ...rest } = item;
  const title = pieces(rotulo, 200)[0] ?? "";
  const whole = [title === rotulo ? "" : rotulo, valor ?? "", nota ? `Nota: ${String(nota)}` : ""];
  const parts = pieces(whole.filter(Boolean).join("\n"), PART_MAX_CHARS - 1_000);
  return parts.map((valorParte, i) => ({
    ...rest,
    rotulo: title,
    parte: `${i + 1} de ${parts.length}`,
    valor: valorParte,
  })) as Item[];
}

/** Itens a partir de `start`, sem pular nenhum, até o teto; o resto continua em `continuar_em`. */
function fit(
  section: DossierSection,
  items: Item[],
  wanted: ReadonlySet<string> | null,
  start: number,
  room: number,
) {
  const parts = (wanted ? items.filter((i) => wanted.has(i.id)) : items).flatMap(inParts);
  const itens: Item[] = [];
  let size = 0;
  let next = Math.min(start, parts.length);
  // o índice só ocupa lugar quando a seção não cabe inteira
  const whole = parts.slice(next).reduce((n, i) => n + sizeOf(i) + 1, 0) + SECTION_OVERHEAD;
  const limit = whole <= room ? room - SECTION_OVERHEAD : room - INDEX_MAX_CHARS - SECTION_OVERHEAD;
  for (; next < parts.length; next += 1) {
    const n = sizeOf(parts[next]) + 1;
    if (size + n > limit) break;
    itens.push(parts[next]!);
    size += n;
  }
  if (next >= parts.length) return { itens };
  const left = [...new Map(parts.slice(next).map((i) => [i.id, i.rotulo]))];
  const index: Array<{ id: string; rotulo: string }> = [];
  for (const [id, rotulo] of left) {
    const line = { id, rotulo: pieces(rotulo, 80)[0] ?? "" };
    if (sizeOf(index) + sizeOf(line) + 1 > INDEX_MAX_CHARS) break;
    index.push(line);
  }
  return {
    itens,
    secao_incompleta: true,
    continuar_em: `${section}#${next}`,
    itens_nao_mostrados: index,
    ...(index.length < left.length
      ? { outros_itens_nao_mostrados: left.length - index.length }
      : {}),
  };
}

/** Os 27 campos de sempre; só um texto longo demais sai daqui, com o caminho para lê-lo inteiro. */
function cadastroWithin(cadastro: Row): Row {
  const out = { ...cadastro };
  const longest = Object.entries(cadastro).sort((a, b) => sizeOf(b[1]) - sizeOf(a[1]));
  for (const [k] of longest) {
    if (sizeOf(out) <= CADASTRO_MAX_CHARS) break;
    out[k] = `[texto longo: leia em secoes=["cadastro"], itens=["${k}"]]`;
  }
  return out;
}

export function parseContinuation(v: string): { section: DossierSection; start: number } | null {
  const m = /^([a-z_]+)#(\d{1,6})$/.exec(v);
  const section = DOSSIER_SECTIONS.find((s) => s === m?.[1]);
  return m && section ? { section, start: Number(m[2]) } : null;
}

const SOURCE_NOTE: Partial<Record<SectionState, string>> = {
  nao_visivel: "Não visível para esta pessoa. Diga isso; não diga que não existe.",
  nao_lido: "Não consegui ler agora. Não diga que não existe.",
  ambiguo:
    "Há mais de um anúncio ligado a este imóvel e não dá para saber de qual é o dado. Diga isso; não escolha um.",
};

export function renderAssistantDossier(
  a: AssistantDossier,
  asked: readonly DossierSection[],
  itemIds: readonly string[] | null,
  from: { section: DossierSection; start: number } | null = null,
  /** Conferência com o cadastro do imóvel (M7.5.61). */
  clean: TextCleaner | null = null,
): Row {
  const sections = from ? [from.section] : asked;
  const { dossier: d, sources } = a;
  const wanted = itemIds?.length ? new Set(itemIds) : null;
  const of = (f: (e: DossierEntry) => boolean) =>
    d.entries.filter(f).map((e) => entryItem(e, clean));
  const isListing = (e: DossierEntry) =>
    e.source === "listing_channex" || e.source === "listing_public_page";
  const isReview = (e: DossierEntry) => e.kind === "guest_review" || e.kind === "host_reply";
  const items: Partial<Record<DossierSection, Item[]>> = {
    campos_do_dossie: [
      ...of((e) => e.source === "playbook"),
      ...a.internal.map((r) => internalItem(r, clean)),
    ],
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
        clean,
      ),
    ),
    divergencias: d.conflicts.map((c, i) => ({
      id: `divergencia:${i + 1}`,
      rotulo: `Divergência ${i + 1}`,
      valor: clean ? clean(c) : c,
    })),
    cadastro: Object.entries(a.cadastro)
      .filter(([, v]) => v !== null)
      .map(([k, v]) => {
        const valor = typeof v === "string" ? v : JSON.stringify(v);
        // campo próprio só com número (apartamento, vagas) já diz o que o número é
        return guard({ id: k, rotulo: k, valor }, null, /\p{L}/u.test(valor) ? clean : null);
      }),
  };
  const listOf = (s: DossierSection) => items[s] ?? [];
  /** Fontes que alimentam os campos do Dossiê e não puderam ser comprovadas nesta leitura. */
  const gaps = (
    [
      ["checklist de saída", sources.checkout],
      ["contatos de emergência", sources.emergency],
      ["campos preenchidos no Dossiê", sources.entries],
    ] as const
  ).flatMap(([campo, s]) => (SOURCE_NOTE[s] ? [{ campo, estado: s, aviso: SOURCE_NOTE[s] }] : []));
  const fieldsState = (): SectionState => {
    if (listOf("campos_do_dossie").length) return gaps.length ? "lido_em_parte" : "lido";
    if (!gaps.length) return "vazio";
    return gaps.some((g) => g.estado === "nao_lido") ? "nao_lido" : "nao_visivel";
  };
  const stateOf: Record<DossierSection, SectionState> = {
    campos_do_dossie: fieldsState(),
    anuncio: sources.listing,
    avaliacoes:
      sources.listing === "lido" && !listOf("avaliacoes").length ? "vazio" : sources.listing,
    perguntas_frequentes: sources.faqs,
    manuais: sources.manuals,
    regras_de_reserva: sources.listing,
    precos_do_anuncio: sources.listing,
    divergencias: listOf("divergencias").length ? "lido" : "vazio",
    cadastro: "lido",
  };
  const hasContent = (s: DossierSection) => stateOf[s] === "lido" || stateOf[s] === "lido_em_parte";

  const contractBody = (s: DossierSection): Row | null => {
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
    return null;
  };
  const body = (s: DossierSection, room: number): Row => {
    const start = from?.start ?? 0;
    const contract = contractBody(s);
    if (!contract) return fit(s, listOf(s), wanted, start, room);
    if (!from && sizeOf(contract) + SECTION_OVERHEAD <= room) return contract;
    const lines = Object.entries(contract).map(([k, v]) => ({
      id: k,
      rotulo: k,
      valor: JSON.stringify(v),
    }));
    return fit(s, lines, wanted, start, room);
  };

  const conflicts: string[] = [];
  for (const c of d.conflicts) {
    if (sizeOf(conflicts) + sizeOf(c) + 1 > CONFLICTS_MAX_CHARS) break;
    conflicts.push(c);
  }
  const base: Row = {
    dossie: cadastroWithin(a.cadastro),
    secoes_disponiveis: DOSSIER_SECTIONS.map((s) => ({
      secao: s,
      estado: stateOf[s],
      ...(items[s] && hasContent(s) ? { itens: listOf(s).length } : {}),
    })),
    capacidade: {
      hospedes: known(d.capacity.guests),
      quartos: known(d.capacity.bedrooms),
      camas: known(d.capacity.beds),
      banheiros: known(d.capacity.bathrooms),
    },
    divergencias_entre_fontes: conflicts,
    ...(conflicts.length < d.conflicts.length
      ? {
          outras_divergencias: `Mais ${d.conflicts.length - conflicts.length}: leia a seção \`divergencias\`.`,
        }
      : {}),
    anuncio_sincronizado_em: d.listingSyncedAt,
    ...(sources.listing === "ambiguo" ? { anuncio_ambiguo: SOURCE_NOTE.ambiguo } : {}),
    ...(gaps.length ? { campos_nao_comprovados: gaps } : {}),
  };
  if (!sections.length) return base;

  let left = TOTAL_MAX_CHARS - sizeOf(base) - SECTION_OVERHEAD;
  const secoes: Row = {};
  // As seções que cabem inteiras vão primeiro; o que elas não usam fica para as maiores.
  const need = (s: DossierSection) => (hasContent(s) ? sizeOf(contractBody(s) ?? listOf(s)) : 0);
  const order = [...sections].sort((x, y) => need(x) - need(y));
  order.forEach((s, i) => {
    const room = Math.min(SECTION_MAX_CHARS, Math.floor(left / (order.length - i)));
    const missing = gaps.map((g) => g.campo).join(", ");
    const note =
      stateOf[s] === "lido_em_parte"
        ? `Leitura parcial: não foi possível comprovar ${missing}. Não diga que não existe.`
        : SOURCE_NOTE[stateOf[s]];
    secoes[s] = {
      estado: stateOf[s],
      ...(note ? { aviso: note } : {}),
      ...(hasContent(s) ? body(s, room) : {}),
    };
    left -= sizeOf(secoes[s]) + s.length + 4;
  });
  return { ...base, secoes };
}
