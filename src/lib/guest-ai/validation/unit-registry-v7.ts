/**
 * Etapa 2.1B · Fase 2 — REGISTRO DE UNIDADES v7 (07/12/2026). Só com a chave `GUEST_AI_UNIT_REFS_V7` ligada: com ela
 * desligada a cadeia usa o registro da Fase 1 (`unit-registry.ts`), que NÃO muda.
 *
 * Diferenças em relação à Fase 1 (contrato congelado no adendo A1–A6):
 *  - IDENTIDADE CANÔNICA: `(tenantId, properties.id)`, chave `prop:<id>`. Fusão só por chave canônica igual; nunca por
 *    nome, endereço ou URL. Anúncios gêmeos já chegam dobrados no mesmo `properties.id` pelas fontes.
 *  - PROVENIÊNCIA DO LINK: cada período é o par indivisível `UnitPeriodV7 {checkin, checkout, exact, source, url}`. A
 *    oferta renderiza só a URL do par que comprova o período (regra A1: o primeiro par, na ordem fixa de construção,
 *    cujo período contém o declarado). Período e URL de pares diferentes nunca se misturam.
 *  - `rooms:<id>` (item com link e sem `propertyId`): guardado como evidência ISOLADA, sem handle e sem papel. Seus
 *    nomes só servem à barreira B2 (nome fora de marcador).
 *  - HOMÔNIMAS: unidades de chaves diferentes com o mesmo nome normalizado ficam `ambiguousName` (o A2 fixa o que cada
 *    papel pode fazer com elas).
 *  - CONFLITO DE URL: o mesmo `/rooms/<id>` reivindicado por chaves diferentes ⇒ nenhum par fica com essa URL
 *    (fail-closed), como a Fase 1 faz com o link.
 *  - HANDLES: opacos (`uN`), por tentativa e por conta (`UnitHandleTable`); só chaves `prop:` recebem handle.
 *
 * Puro e em memória. Nenhuma consulta nova ao banco: tudo vem do que o turno já carregou.
 */
import type { UnitHandleTableLike } from "@/lib/guest-ai/orchestrator/contracts";
import { publicPropertyTitle } from "@/lib/guest-ai/data/public-title";
import {
  buildTurnUnitRegistry,
  type BuildUnitRegistryInput,
  type TurnUnitRegistry,
  type UnitPeriod,
  type UnitRegistryEntry,
  type UnitSource,
  type UnitSourceKind,
} from "./unit-registry";
import { airbnbRoomsId, normalizeUnitName } from "./unit-mentions";

export const UNIT_REGISTRY_V7_VERSION = "unit-registry-v7.2026-12-07.1";

/** Tabela de handles da tentativa. Chave de outra conta, ou que não seja `prop:<id>`, nunca recebe handle. */
export class UnitHandleTable implements UnitHandleTableLike {
  private readonly byKey = new Map<string, string>();
  private readonly byHandle = new Map<string, string>();
  constructor(readonly tenantId: string) {}
  handleFor(tenantId: string, key: string): string | null {
    if (!this.tenantId || tenantId !== this.tenantId || !/^prop:.+/.test(key)) return null;
    let h = this.byKey.get(key);
    if (!h) {
      if (this.byKey.size >= 999) return null;
      h = `u${this.byKey.size + 1}`;
      this.byKey.set(key, h);
      this.byHandle.set(h, key);
    }
    return h;
  }
  keyOf(handle: string): string | null {
    return this.byHandle.get(handle) ?? null;
  }
  get size(): number {
    return this.byKey.size;
  }
}

/** Par indivisível período + URL + fonte. `url = null` ⇒ o período não sustenta link. */
export interface UnitPeriodV7 extends UnitPeriod {
  url: string | null;
}

export interface UnitEntryV7 {
  /** `prop:<properties.id>` (canônica), `rooms:<id>` (isolada) ou `complex:<n>` (isolada, contexto antigo sem id). */
  key: string;
  tenantId: string;
  propertyId: string | null;
  primary: boolean;
  /** Handle opaco da tentativa; `null` para entradas isoladas. */
  handle: string | null;
  isolated: boolean;
  ambiguousName: boolean;
  /** Nome a renderizar (público). */
  displayName: string | null;
  names: string[];
  /** N2. */
  periods: UnitPeriodV7[];
  /** N3, na ordem fixa de construção (primário, alternativas do calendário, dossiês, complexo, ferramenta). */
  offerPeriods: UnitPeriodV7[];
  sources: UnitSource[];
}

export interface TurnUnitRegistryV7 {
  version: typeof UNIT_REGISTRY_V7_VERSION;
  tenantId: string;
  propertyId: string;
  entries: readonly UnitEntryV7[];
  primary: UnitEntryV7 | null;
  primaryListingUrl: string | null;
  byHandle(handle: string): UnitEntryV7 | null;
  /** Visão no formato da Fase 1 (para a barreira B3 e a reconciliação). Nunca autoriza nada sozinha. */
  compat: TurnUnitRegistry;
  discarded: TurnUnitRegistry["discarded"] & {
    isolated: number;
    ambiguous: number;
    urlConflict: number;
  };
}

export interface BuildUnitRegistryV7Input extends BuildUnitRegistryInput {
  handles: UnitHandleTable;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const isoDate = (s: unknown): string | null => {
  if (typeof s !== "string") return null;
  const d = s.slice(0, 10);
  return ISO.test(d) ? d : null;
};
function pair(
  checkin: unknown,
  checkout: unknown,
  exact: boolean,
  source: string,
  url: string | null,
): UnitPeriodV7 | null {
  const a = isoDate(checkin);
  const b = isoDate(checkout);
  return a && b && a < b ? { checkin: a, checkout: b, exact, source, url } : null;
}
const officialUrl = (u: unknown): string | null =>
  typeof u === "string" && airbnbRoomsId(u.trim(), { officialOnly: true }) ? u.trim() : null;

type CalAlt = {
  propertyId?: string;
  name?: string;
  url?: string;
  checkin?: string;
  checkout?: string;
  exact?: boolean;
};

/**
 * Monta o registro v7 da tentativa. Os campos de contexto (hoje, localidades, pessoas, turno do hóspede, histórico) e
 * o link do próprio anúncio vêm da MESMA montagem da Fase 1 (`compat`), para não divergirem.
 */
export function buildTurnUnitRegistryV7(input: BuildUnitRegistryV7Input): TurnUnitRegistryV7 {
  const { tenantId, propertyId, context, handles } = input;
  const base = buildTurnUnitRegistry(input);
  const discarded = {
    tenantMismatch: 0,
    propertyMismatch: 0,
    invalidLink: 0,
    linkConflict: 0,
    isolated: 0,
    ambiguous: 0,
    urlConflict: 0,
  };
  const entries: UnitEntryV7[] = [];
  const byKey = new Map<string, UnitEntryV7>();
  const g = context.guest;
  const upsert = (key: string, pid: string | null, primary = false): UnitEntryV7 => {
    let e = byKey.get(key);
    if (!e) {
      e = {
        key,
        tenantId,
        propertyId: pid,
        primary,
        handle: null,
        isolated: !key.startsWith("prop:"),
        ambiguousName: false,
        displayName: null,
        names: [],
        periods: [],
        offerPeriods: [],
        sources: [],
      };
      byKey.set(key, e);
      entries.push(e);
    }
    return e;
  };
  const addName = (e: UnitEntryV7, n: string | null | undefined) => {
    const t = (n ?? "").replace(/\s+/g, " ").trim();
    if (!t) return;
    const pub = publicPropertyTitle(t) ?? t;
    if (!e.displayName) e.displayName = pub;
    for (const v of [t, pub]) {
      const s = v.trim();
      if (
        s &&
        normalizeUnitName(s) &&
        !e.names.some((x) => normalizeUnitName(x) === normalizeUnitName(s))
      )
        e.names.push(s);
    }
  };
  const addSource = (e: UnitEntryV7, kind: UnitSourceKind, ref: string) => {
    if (!e.sources.some((x) => x.kind === kind && x.ref === ref)) e.sources.push({ kind, ref });
  };
  const addPair = (e: UnitEntryV7, p: UnitPeriodV7 | null, offer: boolean) => {
    if (!p) return;
    e.periods.push(p);
    if (offer) e.offerPeriods.push(p);
  };

  // 1) Imóvel do turno (o mesmo critério da Fase 1: `compat` já recusou contexto de outra conta/imóvel)
  const prop = g?.property;
  const primaryOk = !!prop && prop.tenantId === tenantId && prop.id === propertyId;
  let primary: UnitEntryV7 | null = null;
  if (primaryOk) {
    primary = upsert(`prop:${propertyId}`, propertyId, true);
    addName(primary, prop.listingFacts?.name ?? null);
    addName(primary, prop.name);
    for (const n of base.entries.find((x) => x.primary)?.names ?? []) addName(primary, n);
    addSource(primary, "primary", "ctx:imovel_nome");
    const st = g.stay;
    if (st) addPair(primary, pair(st.checkInAt, st.checkOutAt, true, "ctx:reserva", null), true);
  }
  // link do próprio anúncio: o mesmo valor aceito pela Fase 1 (só identidade; nunca vira par de período)
  let primaryListingUrl = base.primaryListingUrl ?? null;
  const primaryRooms = primaryListingUrl
    ? airbnbRoomsId(primaryListingUrl, { officialOnly: true })
    : null;

  // 2) Calendário do turno
  const cal = (g?.calendar ?? null) as {
    status?: string;
    propertyId?: string;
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
  } | null;
  if (input.calendarInPrompt && cal && cal.status === "available") {
    if (cal.propertyId !== undefined && cal.propertyId !== propertyId)
      discarded.propertyMismatch += 1;
    else {
      if (primary) {
        // o calendário do próprio imóvel não traz URL: estes pares nunca sustentam link
        if (cal.requested?.bookable === "sim")
          addPair(
            primary,
            pair(
              cal.requested.checkin,
              cal.requested.checkout,
              true,
              "ctx:calendario_ocupacao#periodo_consultado",
              null,
            ),
            true,
          );
        for (const [i, w] of (cal.nearestWindows ?? []).entries())
          addPair(
            primary,
            pair(w.checkin, w.checkout, true, `ctx:calendario_ocupacao#datas_livres[${i}]`, null),
            true,
          );
        if (cal.approximateHere)
          addPair(
            primary,
            pair(
              cal.approximateHere.checkin,
              cal.approximateHere.checkout,
              false,
              "ctx:calendario_ocupacao#aproximado",
              null,
            ),
            true,
          );
        for (const [k, e] of [
          ["antes", cal.stayEdges?.before],
          ["depois", cal.stayEdges?.after],
        ] as const)
          if (e?.freeHere === true)
            addPair(
              primary,
              pair(e.checkin, e.checkout, true, `ctx:calendario_ocupacao#noite_${k}`, null),
              true,
            );
        addSource(primary, "primary", "ctx:calendario_ocupacao");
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
        const url = officialUrl(a.url);
        const rooms = url ? airbnbRoomsId(url, { officialOnly: true }) : null;
        const key = a.propertyId ? `prop:${a.propertyId}` : rooms ? `rooms:${rooms}` : null;
        if (!key) {
          discarded.invalidLink += 1;
          continue;
        }
        const e = upsert(key, a.propertyId ?? null);
        addName(e, a.name);
        addSource(e, "calendar_alternative", ref);
        if (!url) discarded.invalidLink += 1;
        // N3 exige link oficial no PAR (as regras do portfólio já foram aplicadas na leitura do calendário)
        addPair(e, pair(a.checkin, a.checkout, a.exact !== false, ref, url), !!url);
      }
    }
  }

  // 3) Dossiês da composição FINAL (N1; N2 sem URL: nunca N3 sozinho)
  for (const d of input.dossiers) {
    if (d.tenantId !== tenantId) {
      discarded.tenantMismatch += 1;
      continue;
    }
    if (d.role === "primary") {
      if (d.propertyId !== propertyId) discarded.propertyMismatch += 1;
      else if (primary) {
        addName(primary, d.publicName);
        addSource(primary, "primary", `dos:${d.ref}`);
      }
      continue;
    }
    if (d.propertyId === propertyId) continue;
    const e = upsert(`prop:${d.propertyId}`, d.propertyId);
    addName(e, d.publicName);
    addSource(e, "candidate_dossier", `dos:${d.ref}`);
    if (d.availability.status === "confirmed_available")
      addPair(
        e,
        pair(
          d.availability.checkIn,
          d.availability.checkOut,
          true,
          `dos:${d.ref}:disponibilidade`,
          null,
        ),
        false,
      );
  }

  // 4) Unidades do mesmo endereço (N1). Com `otherUnits` (id canônico) ⇒ `prop:<id>`; contexto antigo só com nomes ⇒
  // entrada isolada (sem handle), nunca fusão por nome
  const complex = prop && primaryOk ? (prop.complex ?? null) : null;
  if (input.complexInPrompt && complex) {
    const units = (complex as { otherUnits?: Array<{ id: string; name: string }> }).otherUnits;
    if (Array.isArray(units)) {
      for (const [i, u] of units.entries()) {
        if (!u || typeof u.id !== "string" || !u.id || u.id === propertyId || !u.name?.trim())
          continue;
        const e = upsert(`prop:${u.id}`, u.id);
        addName(e, u.name);
        addSource(e, "complex_sibling", `ctx:complexo#${i}`);
      }
    } else {
      for (const [i, n] of (complex.otherNames ?? []).entries()) {
        if (!n || !n.trim()) continue;
        const e = upsert(`complex:${i}`, null);
        addName(e, n);
        addSource(e, "complex_sibling", `ctx:complexo#${i}`);
      }
    }
  }

  // 5) `query_portfolio` ENTREGUE nesta tentativa, na ordem das chamadas
  for (const ev of input.portfolioEvidence) {
    if (ev.tenantId !== tenantId) {
      discarded.tenantMismatch += 1;
      continue;
    }
    for (const [i, it] of ev.items.entries()) {
      if (it.identityOnly && it.name?.trim()) {
        const id = typeof it.propertyId === "string" && it.propertyId ? it.propertyId : null;
        if (id === propertyId) continue;
        const known = upsert(id ? `prop:${id}` : `consulta:${normalizeUnitName(it.name)}`, id);
        addName(known, it.name);
        addSource(known, "portfolio_tool", `tool:${ev.callId}#${i}`);
        continue;
      }
      const url = officialUrl(it.url);
      const rooms = url ? airbnbRoomsId(url, { officialOnly: true }) : null;
      if (!url || !rooms || !it.name?.trim()) {
        discarded.invalidLink += 1;
        continue;
      }
      const pid = typeof it.propertyId === "string" && it.propertyId ? it.propertyId : null;
      if (pid === propertyId) continue; // o próprio anúncio nunca volta como alternativa
      const ref = `tool:${ev.callId}#${i}`;
      const e = upsert(pid ? `prop:${pid}` : `rooms:${rooms}`, pid);
      addName(e, it.name);
      addSource(e, "portfolio_tool", ref);
      addPair(e, pair(it.checkin, it.checkout, it.exact, ref, url), true);
    }
  }

  // Conflito de URL: um `/rooms/<id>` reivindicado por chaves diferentes (inclusive o link do próprio anúncio) ⇒
  // nenhum par fica com a URL, e o par sem URL deixa de ser N3 (nunca sobrescrita silenciosa)
  const claims = new Map<string, Set<string>>();
  if (primary && primaryRooms) claims.set(primaryRooms, new Set([primary.key]));
  for (const e of entries)
    for (const p of e.periods) {
      const r = p.url ? airbnbRoomsId(p.url, { officialOnly: true }) : null;
      if (!r) continue;
      const s = claims.get(r) ?? new Set<string>();
      s.add(e.key);
      claims.set(r, s);
    }
  const conflicted = new Set([...claims].filter(([, ks]) => ks.size > 1).map(([r]) => r));
  if (conflicted.size) {
    for (const e of entries) {
      const strip = (p: UnitPeriodV7) =>
        !!p.url && conflicted.has(airbnbRoomsId(p.url, { officialOnly: true }) ?? "");
      for (const p of e.periods)
        if (strip(p)) {
          discarded.urlConflict += 1;
          // o mesmo objeto está em `periods` e `offerPeriods`: sai de N3 e perde a URL
          e.offerPeriods = e.offerPeriods.filter((x) => x !== p);
          p.url = null;
        }
    }
    if (primaryRooms && conflicted.has(primaryRooms)) primaryListingUrl = null;
  }

  // Homônimas: chaves diferentes com o mesmo nome normalizado (o principal nunca é marcado; quem o imita é)
  const byName = new Map<string, Set<UnitEntryV7>>();
  for (const e of entries)
    for (const n of e.names) {
      const k = normalizeUnitName(n);
      if (!k) continue;
      const s = byName.get(k) ?? new Set<UnitEntryV7>();
      s.add(e);
      byName.set(k, s);
    }
  for (const s of byName.values())
    if (s.size > 1)
      for (const e of s)
        if (!e.primary && !e.ambiguousName) {
          e.ambiguousName = true;
          discarded.ambiguous += 1;
        }

  // Handles: só chaves canônicas, na ordem de construção
  for (const e of entries) {
    if (e.isolated) {
      discarded.isolated += 1;
      continue;
    }
    e.handle = handles.handleFor(tenantId, e.key);
  }
  const finalEntries = entries.filter((e) => e.names.length > 0 || e.primary);
  const handleIndex = new Map(finalEntries.filter((e) => e.handle).map((e) => [e.handle!, e]));

  // Visão Fase 1 (B3 e reconciliação): sem URL por par; `roomsId` só quando a entrada tem exatamente um anúncio
  const compatEntries: UnitRegistryEntry[] = finalEntries.map((e) => {
    const rooms = new Set<string>();
    for (const p of e.periods) {
      const r = p.url ? airbnbRoomsId(p.url, { officialOnly: true }) : null;
      if (r) rooms.add(r);
    }
    if (e.primary && primaryListingUrl && primaryRooms) rooms.add(primaryRooms);
    const strip = (p: UnitPeriodV7): UnitPeriod => ({
      checkin: p.checkin,
      checkout: p.checkout,
      exact: p.exact,
      source: p.source,
    });
    return {
      key: e.key,
      tenantId,
      primary: e.primary,
      roomsId: rooms.size === 1 ? [...rooms][0]! : null,
      names: [...e.names],
      periods: e.periods.map(strip),
      offerPeriods: e.offerPeriods.map(strip),
      sources: [...e.sources],
    };
  });
  const compat: TurnUnitRegistry = Object.freeze({
    ...base,
    entries: Object.freeze(compatEntries),
    primaryListingUrl,
  });

  return Object.freeze({
    version: UNIT_REGISTRY_V7_VERSION,
    tenantId,
    propertyId,
    entries: Object.freeze(finalEntries),
    primary: primary && finalEntries.includes(primary) ? primary : null,
    primaryListingUrl,
    byHandle: (h: string) => handleIndex.get(h) ?? null,
    compat,
    discarded: {
      ...base.discarded,
      ...{
        isolated: discarded.isolated,
        ambiguous: discarded.ambiguous,
        urlConflict: discarded.urlConflict,
      },
      tenantMismatch: base.discarded.tenantMismatch + discarded.tenantMismatch,
    },
  });
}

/** Regra A1: o primeiro par COM URL, na ordem fixa de construção, cujo período contém o declarado. */
export function pairForOffer(
  e: UnitEntryV7,
  period: { checkin: string; checkout: string },
): UnitPeriodV7 | null {
  return (
    e.offerPeriods.find(
      (p) => p.url && p.checkin <= period.checkin && period.checkout <= p.checkout,
    ) ?? null
  );
}

/** N3: algum par ofertável (com ou sem URL) contém o período declarado. */
export function offerableIn(
  e: UnitEntryV7,
  period: { checkin: string; checkout: string },
): boolean {
  return e.offerPeriods.some((p) => p.checkin <= period.checkin && period.checkout <= p.checkout);
}

/** Contagens para a auditoria (sem nomes, sem ids, sem URLs). */
export function unitRegistryV7Counts(r: TurnUnitRegistryV7 | null) {
  if (!r) return null;
  return {
    version: r.version,
    units: r.entries.length,
    handles: r.entries.filter((e) => e.handle).length,
    isolated: r.entries.filter((e) => e.isolated).length,
    ambiguous: r.entries.filter((e) => e.ambiguousName).length,
    available: r.entries.filter((e) => e.periods.length > 0).length,
    offerable: r.entries.filter((e) => e.offerPeriods.length > 0).length,
    linkedPairs: r.entries.reduce((n, e) => n + e.offerPeriods.filter((p) => p.url).length, 0),
    discarded: { ...r.discarded },
  };
}
