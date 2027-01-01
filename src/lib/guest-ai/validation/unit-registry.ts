/**
 * Etapa 2.1B · Fase 1 (06/12/2026) — REGISTRO DE EVIDÊNCIAS DE UNIDADES DO TURNO (`TurnUnitRegistry`).
 *
 * Que unidades (imóveis) a IA pode citar NESTA tentativa, e com que força. Quatro níveis independentes:
 *  - N1 identidade comprovada: a unidade existe e é da conta do turno (leitura já filtrada por
 *    `owner_id = turn.tenantId`). Permite descrição neutra. Não prova disponibilidade nem autoriza oferta;
 *  - N2 disponibilidade comprovada: N1 + período livre lido NESTE turno, para um período determinado;
 *  - N3 elegível para oferta: N2 + regras do portfólio já aplicadas na leitura (mesma conta e cidade, anúncio ativo,
 *    link oficial, mínimo de noites, capacidade, gêmeos como uma opção) + evidência efetivamente apresentada ao
 *    modelo nesta tentativa. Oferta, disponibilidade afirmada e link comercial exigem N3 com período compatível;
 *  - N4 menção histórica ou comparativa: o nome aparece no histórico da conversa. Não prova identidade na conta,
 *    disponibilidade nem elegibilidade, e nunca serve para apresentar unidade como opção.
 *
 * Fontes (e SÓ elas): o imóvel do turno (contexto), o fato `ctx:calendario_ocupacao` quando foi ao prompt final,
 * os dossiês da composição FINAL, as unidades da conta no mesmo endereço (`ctx:complexo`) e a evidência mínima do
 * `query_portfolio` cujos resultados foram ENTREGUES ao modelo nesta tentativa. Nada vem de texto do modelo; texto do
 * hóspede ou da equipe só alimenta N4. Item com conta ou imóvel divergente do turno é descartado (contado).
 *
 * Puro e em memória: um registro por tentativa, nunca gravado nem compartilhado entre conversas, contas ou tentativas.
 * Na auditoria só vão contagens (`unitRegistryCounts`), nunca nomes.
 */
import type { ConversationContext } from "@/lib/guest-ai/orchestrator/contracts";
import type { PortfolioEvidence } from "@/lib/guest-ai/tools/contracts";
import { publicPropertyTitle } from "@/lib/guest-ai/data/public-title";
import { airbnbRoomsId, foldText, normalizeUnitName } from "./unit-mentions";

export type UnitSourceKind =
  "primary" | "calendar_alternative" | "candidate_dossier" | "portfolio_tool" | "complex_sibling";

/** Proveniência de um item: tipo da fonte e a referência citável (fato, dossiê ou chamada de ferramenta). */
export interface UnitSource {
  kind: UnitSourceKind;
  /** Ex.: `ctx:imovel_nome`, `ctx:calendario_ocupacao#alternativas[0]`, `dos:alt1`, `tool:<callId>#0`, `ctx:complexo#1`. */
  ref: string;
}

/** Período comprovado (N2). Datas YYYY-MM-DD: entrada inclusiva, saída exclusiva (como o calendário). */
export interface UnitPeriod {
  checkin: string;
  checkout: string;
  exact: boolean;
  source: string;
}

export interface UnitRegistryEntry {
  /** `prop:<id>` (imóvel conhecido), `rooms:<id>` (anúncio do portfólio) ou `complex:<n>` (unidade do endereço). */
  key: string;
  tenantId: string;
  primary: boolean;
  /** Id do anúncio no Airbnb (`/rooms/<id>`), quando comprovado por link oficial. */
  roomsId: string | null;
  /** Nomes e apelidos (texto de cadastro; NUNCA vai à auditoria). */
  names: string[];
  /** N2: períodos livres comprovados neste turno. */
  periods: UnitPeriod[];
  /** N3: períodos em que a unidade pode ser OFERECIDA (subconjunto de `periods`, ou a estadia da própria reserva). */
  offerPeriods: UnitPeriod[];
  sources: UnitSource[];
}

export interface TurnUnitRegistry {
  tenantId: string;
  entries: readonly UnitRegistryEntry[];
  /** Hoje no fuso do imóvel (para ler datas citadas no texto); `null` = desconhecido. */
  today: string | null;
  /** N4: textos do histórico (dobrados), só para reconhecer menção histórica. Nunca vai à auditoria. */
  historyTexts: readonly string[];
  /**
   * M7.5.60: textos do Dossiê do PRÓPRIO imóvel que foram ao prompt desta tentativa (dobrados). Citação neutra que está
   * escrita aqui é fato lido, não invenção ("a chave fica no apartamento 305"). Nunca prova disponibilidade nem oferta;
   * nunca vai à auditoria.
   */
  sourceTexts?: readonly string[];
  /** Localidades do imóvel (cidade, estado, país), dobradas: nunca são unidades. */
  localities: readonly string[];
  /** Nomes de pessoas conhecidas no turno (interlocutor), dobrados: nunca são unidades. */
  personNames: readonly string[];
  /**
   * Link oficial do PRÓPRIO anúncio exatamente como veio do Dossiê (`link_do_anuncio`), só se ficou registrado no
   * principal (formato oficial, sem conflito). A exceção de compartilhamento exige o link escrito idêntico a ele.
   * Nunca vai à auditoria.
   */
  primaryListingUrl?: string | null;
  /**
   * Turno atual do hóspede, dobrado (`null` = desconhecido). Só para ler a PERGUNTA que a resposta responde na exceção
   * do link próprio ("Está sim" depois de "está disponível?"). Nunca vai à auditoria nem ao prompt; nunca prova nada.
   */
  guestTurn?: string | null;
  /** Itens recusados na montagem, por motivo (só contagens). `linkConflict`: um mesmo `/rooms/<id>` reivindicado por
   * imóveis diferentes (nenhum dos dois fica com o link: fail-closed, nunca sobrescrita silenciosa). */
  discarded: {
    tenantMismatch: number;
    propertyMismatch: number;
    invalidLink: number;
    linkConflict: number;
  };
}

/** Dossiê como o registro o enxerga (só o que foi à composição FINAL). */
export interface UnitRegistryDossier {
  ref: string;
  role: "primary" | "candidate";
  propertyId: string;
  tenantId: string;
  publicName: string | null;
  availability: { status: string; checkIn?: string | null; checkOut?: string | null };
}

export interface BuildUnitRegistryInput {
  /** Do turno VALIDADO (nunca do modelo). */
  tenantId: string;
  propertyId: string;
  context: ConversationContext;
  /** O fato `ctx:calendario_ocupacao` estava no prompt FINAL (`prompt.sourceIds`)? */
  calendarInPrompt: boolean;
  /** O fato `ctx:complexo` estava no prompt FINAL? */
  complexInPrompt: boolean;
  /** Dossiês da composição FINAL (`composed.dossierRefs` cruzados com os carregados). */
  dossiers: readonly UnitRegistryDossier[];
  /** Evidência do `query_portfolio` entregue ao modelo NESTA tentativa. */
  portfolioEvidence: readonly PortfolioEvidence[];
  /**
   * Correção do item 1 (06/12/2026) — link oficial do PRÓPRIO anúncio: o valor da linha `link_do_anuncio` do Dossiê do
   * imóvel principal (coluna `properties.airbnb_listing_url`, público "P"), e só quando essa linha foi ao prompt FINAL.
   * Só IDENTIDADE (N1): nunca cria período, disponibilidade nem oferta. Ausente/`null` ⇒ o principal fica sem link.
   */
  primaryListing?: { url: string; ref: string } | null;
  /**
   * M7.5.28 (GUEST-OWN-UNIT-IDENTITY): número do cadastro (`apartment_number`) do PRÓPRIO imóvel do turno (mesmo imóvel e
   * mesma conta; o chamador lê da entrada primária do Dossiê). Só IDENTIDADE: nunca cria período, disponibilidade nem
   * oferta; o endereço não é fonte. Ausente/`null`/inválido ⇒ nada é somado.
   */
  primaryApartmentNumber?: string | null;
  /** Textos do Dossiê principal que foram ao prompt final (ver `TurnUnitRegistry.sourceTexts`). */
  sourceTexts?: readonly string[];
  /** Textos do histórico do turno (todos os falantes), só para N4. */
  historyTexts: readonly string[];
  /**
   * Endurecimento da exceção do link próprio (06/12/2026): texto do turno ATUAL do hóspede (as mensagens dele no fim
   * do histórico já carregado, inclusive transcrição de mídia). Ausente/`null`/vazio = contexto desconhecido. Só
   * RESTRINGE: nunca prova identidade, disponibilidade nem elegibilidade; só lê a pergunta que a resposta responde.
   */
  guestTurnTexts?: readonly string[] | null;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Turno do hóspede dobrado; sem texto algum ⇒ `null` (desconhecido, nunca "sem pergunta"). */
function guestTurnOf(texts: readonly string[] | null | undefined): string | null {
  const t = (texts ?? []).filter((x) => typeof x === "string" && x.trim()).join("\n");
  return t.trim() ? foldText(t) : null;
}
const isoDate = (s: unknown): string | null => {
  if (typeof s !== "string") return null;
  const d = s.slice(0, 10);
  return ISO.test(d) ? d : null;
};

/** Apelidos de prédio/condomínio citados no cadastro do imóvel (ex.: "Residencial das Palmeiras"). */
const BUILDING_ALIAS =
  /\b(Residencial|Condom[ií]nio|Edif[ií]cio|Ed\.|Pr[eé]dio|Conjunto|Torre|Vila|Village|Resort)\s+((?:(?:d[aeo]s?|e)\s+)?[\p{Lu}][\p{L}\p{N}'’-]*(?:\s+(?:(?:d[aeo]s?|e)\s+)?[\p{Lu}][\p{L}\p{N}'’-]*){0,4})/gu;

export function buildingAliases(texts: readonly (string | null | undefined)[]): string[] {
  const out: string[] = [];
  for (const t of texts) {
    if (!t) continue;
    for (const m of t.matchAll(BUILDING_ALIAS)) {
      const alias = `${m[1]} ${m[2]}`.replace(/\s+/g, " ").trim();
      if (!out.includes(alias)) out.push(alias);
    }
  }
  return out;
}

type CalAlt = {
  propertyId?: string;
  name?: string;
  url?: string;
  checkin?: string;
  checkout?: string;
  exact?: boolean;
};
type CalLike = {
  status?: string;
  propertyId?: string;
  today?: string;
  requested?: { checkin?: string; checkout?: string; bookable?: string } | null;
  alternatives?: readonly CalAlt[] | null;
  nearestWindows?: ReadonlyArray<{ checkin?: string; checkout?: string }> | null;
  approximateHere?: { checkin?: string; checkout?: string } | null;
  stayEdges?: {
    before?: {
      checkin?: string;
      checkout?: string;
      freeHere?: boolean;
      alternatives?: readonly CalAlt[] | null;
    } | null;
    after?: {
      checkin?: string;
      checkout?: string;
      freeHere?: boolean;
      alternatives?: readonly CalAlt[] | null;
    } | null;
  } | null;
};

function period(
  checkin: unknown,
  checkout: unknown,
  exact: boolean,
  source: string,
): UnitPeriod | null {
  const a = isoDate(checkin);
  const b = isoDate(checkout);
  return a && b && a < b ? { checkin: a, checkout: b, exact, source } : null;
}

/**
 * Monta o registro do turno/tentativa. Pura. Itens de outra conta ou de outro imóvel são descartados e contados
 * (defesa em profundidade: as fontes já vêm filtradas por conta).
 */
/** Número do cadastro como identidade: 1 a 6 caracteres, letras, dígitos e hífen (ex.: "202", "12B", "101-A"), com ao menos um dígito; qualquer outro símbolo ⇒ `null`. */
export function ownApartmentToken(raw: string | null | undefined): string | null {
  const t = (raw ?? "").trim();
  return /^(?=.*\d)[0-9A-Za-z-]{1,6}$/.test(t) ? t : null;
}

/** Parte do apartamento da linha `apartamento_e_vaga` do Dossiê ("Apto 202 · vaga 3" e "Apto 202, Bloco 1" ⇒ "202"); sem "Apto N" ⇒ `null`. */
export function apartmentFromDossierRow(value: string | null | undefined): string | null {
  const m = /^\s*Apto\s+([0-9A-Za-z-]{1,6})(?:[\s,;(·]|$)/.exec(value ?? "");
  return m ? ownApartmentToken(m[1]) : null;
}

export function buildTurnUnitRegistry(input: BuildUnitRegistryInput): TurnUnitRegistry {
  const { tenantId, propertyId, context } = input;
  const discarded = { tenantMismatch: 0, propertyMismatch: 0, invalidLink: 0, linkConflict: 0 };
  const entries: UnitRegistryEntry[] = [];
  const g = context.guest;

  const byKey = new Map<string, UnitRegistryEntry>();
  const byRooms = new Map<string, UnitRegistryEntry>();
  const upsert = (key: string, init: () => UnitRegistryEntry): UnitRegistryEntry => {
    let e = byKey.get(key);
    if (!e) {
      e = init();
      byKey.set(key, e);
      entries.push(e);
    }
    return e;
  };
  const addName = (e: UnitRegistryEntry, n: string | null | undefined) => {
    const t = (n ?? "").trim();
    if (!t) return;
    for (const v of [t, publicPropertyTitle(t) ?? ""]) {
      const s = v.trim();
      if (
        s &&
        normalizeUnitName(s) &&
        !e.names.some((x) => normalizeUnitName(x) === normalizeUnitName(s))
      )
        e.names.push(s);
    }
  };
  const addSource = (e: UnitRegistryEntry, s: UnitSource) => {
    if (!e.sources.some((x) => x.kind === s.kind && x.ref === s.ref)) e.sources.push(s);
  };
  // `/rooms/<id>` reivindicado por dois imóveis diferentes: nenhum dos dois fica com ele (o link não comprova nada);
  // toda leitura de `byRooms` confere `conflictRooms` antes
  const conflictRooms = new Set<string>();
  const markConflict = (id: string) => {
    discarded.linkConflict += 1;
    conflictRooms.add(id);
    const holder = byRooms.get(id);
    if (holder && holder.roomsId === id) holder.roomsId = null;
  };
  const addRooms = (e: UnitRegistryEntry, url: string | null | undefined): boolean => {
    const id = airbnbRoomsId(url ?? "", { officialOnly: true });
    if (!id || conflictRooms.has(id)) return false;
    if (e.roomsId && e.roomsId !== id) return false;
    const holder = byRooms.get(id);
    if (holder && holder !== e) {
      markConflict(id);
      return false;
    }
    e.roomsId = id;
    byRooms.set(id, e);
    return true;
  };
  const fresh = (key: string, primary: boolean): UnitRegistryEntry => ({
    key,
    tenantId,
    primary,
    roomsId: null,
    names: [],
    periods: [],
    offerPeriods: [],
    sources: [],
  });

  // 1) Imóvel do turno (N1). Contexto de outra conta ou de outro imóvel ⇒ nenhuma identidade (fail-closed).
  const prop = g?.property;
  const primaryOk = !!prop && prop.tenantId === tenantId && prop.id === propertyId;
  if (prop && prop.tenantId !== tenantId) discarded.tenantMismatch += 1;
  else if (prop && prop.id !== propertyId) discarded.propertyMismatch += 1;
  let primary: UnitRegistryEntry | null = null;
  let primaryListingUrl: string | null = null;
  if (primaryOk) {
    primary = upsert(`prop:${propertyId}`, () => fresh(`prop:${propertyId}`, true));
    addName(primary, prop.name);
    addName(primary, prop.listingFacts?.name ?? null);
    addSource(primary, { kind: "primary", ref: "ctx:imovel_nome" });
    const aliasTexts: string[] = [
      prop.name ?? "",
      prop.listingFacts?.name ?? "",
      prop.listingFacts?.shortDescription ?? "",
      prop.listingFacts?.address ?? "",
    ];
    for (const a of buildingAliases(aliasTexts)) addName(primary, a);
    // M7.5.28: o número do cadastro é identidade do PRÓPRIO imóvel ("apartamento 202"; "apto" e "unidade" caem na mesma forma).
    // Bloco, andar e garagem não entram; só um token curto com dígito. Nunca período nem oferta.
    const apt = ownApartmentToken(input.primaryApartmentNumber);
    // (a normalização de nomes já trata "apto" e "unidade" como "apartamento")
    if (apt) addName(primary, `Apartamento ${apt}`);
    // Link oficial do próprio anúncio (só identidade): nunca montado a partir de id, nome ou outro dado.
    const pl = input.primaryListing;
    if (pl && airbnbRoomsId(pl.url, { officialOnly: true })) {
      if (addRooms(primary, pl.url)) {
        addSource(primary, { kind: "primary", ref: pl.ref });
        primaryListingUrl = pl.url.trim();
      }
    } else if (pl) discarded.invalidLink += 1;
    // Estadia da própria reserva: a unidade é a da reserva no período dela (não é oferta nova).
    const st = g.stay;
    if (st) {
      const p = period(st.checkInAt, st.checkOutAt, true, "ctx:reserva");
      if (p) {
        primary.periods.push(p);
        primary.offerPeriods.push(p);
      }
    }
  }

  // 2) Calendário do turno (só se o fato foi ao prompt FINAL e é deste imóvel).
  const cal = (g?.calendar ?? null) as CalLike | null;
  if (input.calendarInPrompt && cal && cal.status === "available") {
    if (cal.propertyId !== undefined && cal.propertyId !== propertyId) {
      discarded.propertyMismatch += 1;
    } else {
      if (primary) {
        const own: Array<UnitPeriod | null> = [];
        if (cal.requested?.bookable === "sim")
          own.push(
            period(
              cal.requested.checkin,
              cal.requested.checkout,
              true,
              "ctx:calendario_ocupacao#periodo_consultado",
            ),
          );
        for (const [i, w] of (cal.nearestWindows ?? []).entries())
          own.push(
            period(w.checkin, w.checkout, true, `ctx:calendario_ocupacao#datas_livres[${i}]`),
          );
        if (cal.approximateHere)
          own.push(
            period(
              cal.approximateHere.checkin,
              cal.approximateHere.checkout,
              false,
              "ctx:calendario_ocupacao#aproximado",
            ),
          );
        for (const [k, e] of [
          ["antes", cal.stayEdges?.before],
          ["depois", cal.stayEdges?.after],
        ] as const)
          if (e?.freeHere === true)
            own.push(period(e.checkin, e.checkout, true, `ctx:calendario_ocupacao#noite_${k}`));
        for (const p of own) {
          if (!p) continue;
          primary.periods.push(p);
          primary.offerPeriods.push(p);
        }
        addSource(primary, { kind: "primary", ref: "ctx:calendario_ocupacao" });
      }
      const alts: Array<[CalAlt, string]> = [
        ...(cal.alternatives ?? []).map((a, i): [CalAlt, string] => [
          a,
          `ctx:calendario_ocupacao#alternativas[${i}]`,
        ]),
        ...(cal.stayEdges?.before?.alternatives ?? []).map((a, i): [CalAlt, string] => [
          a,
          `ctx:calendario_ocupacao#noite_antes.alternativas[${i}]`,
        ]),
        ...(cal.stayEdges?.after?.alternatives ?? []).map((a, i): [CalAlt, string] => [
          a,
          `ctx:calendario_ocupacao#noite_depois.alternativas[${i}]`,
        ]),
      ];
      for (const [a, ref] of alts) {
        if (!a || typeof a.name !== "string" || !a.name.trim()) continue;
        if (a.propertyId && a.propertyId === propertyId) continue; // o próprio imóvel não é alternativa
        const rooms = airbnbRoomsId(a.url ?? "", { officialOnly: true });
        const key = a.propertyId ? `prop:${a.propertyId}` : rooms ? `rooms:${rooms}` : null;
        if (!key) {
          discarded.invalidLink += 1;
          continue;
        }
        if (rooms && conflictRooms.has(rooms)) {
          discarded.linkConflict += 1;
          continue;
        }
        const held = rooms ? byRooms.get(rooms) : undefined;
        // o mesmo `/rooms/<id>` já é de OUTRO imóvel (ex.: o principal) ⇒ conflito, nunca fusão silenciosa
        if (rooms && held && a.propertyId && held.key !== key) {
          markConflict(rooms);
          continue;
        }
        if (held?.primary) continue; // o próprio anúncio nunca volta como alternativa (nem soma nomes ao principal)
        const e = held || upsert(key, () => fresh(key, false));
        addName(e, a.name);
        addSource(e, { kind: "calendar_alternative", ref });
        const linked = addRooms(e, a.url);
        const p = period(a.checkin, a.checkout, a.exact !== false, ref);
        if (p) {
          e.periods.push(p);
          // N3 exige link oficial: as regras do portfólio (conta, cidade, ativo, mínimo, capacidade, gêmeos) já
          // foram aplicadas na leitura do calendário
          if (linked) e.offerPeriods.push(p);
          else discarded.invalidLink += 1;
        }
      }
    }
  }

  // 3) Dossiês da composição FINAL (N1; N2 só com disponibilidade confirmada no próprio dossiê, nunca N3 sozinho).
  for (const d of input.dossiers) {
    if (d.tenantId !== tenantId) {
      discarded.tenantMismatch += 1;
      continue;
    }
    if (d.role === "primary") {
      if (d.propertyId !== propertyId) {
        discarded.propertyMismatch += 1;
        continue;
      }
      if (primary) {
        addName(primary, d.publicName);
        addSource(primary, { kind: "primary", ref: `dos:${d.ref}` });
      }
      continue;
    }
    if (d.propertyId === propertyId) continue;
    const key = `prop:${d.propertyId}`;
    const e = upsert(key, () => fresh(key, false));
    addName(e, d.publicName);
    addSource(e, { kind: "candidate_dossier", ref: `dos:${d.ref}` });
    if (d.availability.status === "confirmed_available") {
      const p = period(
        d.availability.checkIn,
        d.availability.checkOut,
        true,
        `dos:${d.ref}:disponibilidade`,
      );
      if (p) e.periods.push(p);
    }
  }

  // 4) Unidades da conta no mesmo endereço (N1, sem disponibilidade), quando o fato foi ao prompt.
  const complex = prop && primaryOk ? (prop.complex ?? null) : null;
  if (input.complexInPrompt && complex) {
    for (const [i, n] of (complex.otherNames ?? []).entries()) {
      if (!n || !n.trim()) continue;
      const norm = normalizeUnitName(n);
      const existing = entries.find((x) => x.names.some((y) => normalizeUnitName(y) === norm));
      const e = existing ?? upsert(`complex:${i}`, () => fresh(`complex:${i}`, false));
      addName(e, n);
      addSource(e, { kind: "complex_sibling", ref: `ctx:complexo#${i}` });
    }
  }

  // 5) `query_portfolio` ENTREGUE ao modelo nesta tentativa (N1 + N2 + N3: a porta aplica as regras do portfólio).
  for (const ev of input.portfolioEvidence) {
    if (ev.tenantId !== tenantId) {
      discarded.tenantMismatch += 1;
      continue;
    }
    for (const [i, it] of ev.items.entries()) {
      if (it.identityOnly && it.name.trim()) {
        const norm = normalizeUnitName(it.name);
        const known = entries.find((x) => x.names.some((y) => normalizeUnitName(y) === norm)) ?? upsert(`consulta:${norm}`, () => fresh(`consulta:${norm}`, false));
        if (known.primary) continue;
        addName(known, it.name);
        addSource(known, { kind: "portfolio_tool", ref: `tool:${ev.callId}#${i}` });
        continue;
      }
      const rooms = airbnbRoomsId(it.url, { officialOnly: true });
      if (!rooms || !it.name.trim()) {
        discarded.invalidLink += 1;
        continue;
      }
      if (conflictRooms.has(rooms)) {
        discarded.linkConflict += 1;
        continue;
      }
      const ref = `tool:${ev.callId}#${i}`;
      const e =
        byRooms.get(rooms) ?? upsert(`rooms:${rooms}`, () => fresh(`rooms:${rooms}`, false));
      if (e.primary) continue; // o próprio anúncio nunca volta como alternativa
      addName(e, it.name);
      addRooms(e, it.url);
      addSource(e, { kind: "portfolio_tool", ref });
      const p = period(it.checkin, it.checkout, it.exact, ref);
      if (p) {
        e.periods.push(p);
        e.offerPeriods.push(p);
      }
    }
  }

  const today = isoDate(cal?.today) ?? isoDate(g?.now?.localDate) ?? null;
  const localities = [
    prop?.listingFacts?.city,
    prop?.listingFacts?.state,
    prop?.listingFacts?.country,
  ]
    .map((x) => foldText(x ?? "").trim())
    .filter((x) => x.length > 1);
  const personNames = (g?.interlocutor?.guestName ?? "")
    .split(/\s+/)
    .map((x) => foldText(x).replace(/[^a-z0-9]/g, ""))
    .filter((x) => x.length > 2);

  return Object.freeze({
    tenantId,
    entries: Object.freeze(entries.filter((e) => e.names.length > 0 || e.roomsId !== null)),
    today,
    historyTexts: Object.freeze(input.historyTexts.map((t) => foldText(t))),
    sourceTexts: Object.freeze(primaryOk ? (input.sourceTexts ?? []).map((t) => foldText(t)) : []),
    localities: Object.freeze(localities),
    personNames: Object.freeze(personNames),
    guestTurn: guestTurnOf(input.guestTurnTexts),
    // conflito posterior (o mesmo `/rooms/<id>` reivindicado por outro imóvel) tira o link do principal: some aqui também
    primaryListingUrl:
      primaryListingUrl &&
      primary?.roomsId === airbnbRoomsId(primaryListingUrl, { officialOnly: true })
        ? primaryListingUrl
        : null,
    discarded,
  });
}

/** Contagens do registro para a auditoria (sem nomes, sem ids). */
export function unitRegistryCounts(r: TurnUnitRegistry | null): {
  units: number;
  identity: number;
  available: number;
  offerable: number;
  bySource: Record<UnitSourceKind, number>;
  discarded: TurnUnitRegistry["discarded"];
} | null {
  if (!r) return null;
  const bySource: Record<UnitSourceKind, number> = {
    primary: 0,
    calendar_alternative: 0,
    candidate_dossier: 0,
    portfolio_tool: 0,
    complex_sibling: 0,
  };
  for (const e of r.entries)
    for (const k of new Set(e.sources.map((s) => s.kind))) bySource[k] += 1;
  return {
    units: r.entries.length,
    identity: r.entries.length,
    available: r.entries.filter((e) => e.periods.length > 0).length,
    offerable: r.entries.filter((e) => e.offerPeriods.length > 0).length,
    bySource,
    discarded: { ...r.discarded },
  };
}
