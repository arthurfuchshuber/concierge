/**
 * Etapa 2.1B · Fase 2 (07/12/2026) — contrato v7 (`unitRefs`), identidade canônica e proveniência do link.
 * Testes I1–I14 do adendo (A3) + parser, bijeção marcador↔referência, matriz de papéis, eco, answers, barreiras B1–B3,
 * renderização, conferência final, compatibilidade v6/v7 e a cadeia real com a chave ligada e desligada.
 * Puro: sem banco, sem modelo, sem rede.
 */
import { describe, expect, it } from "vitest";
import type {
  ConversationContext,
  ModelDecision,
  UnitRef,
} from "@/lib/guest-ai/orchestrator/contracts";
import {
  DECISION_FORMAT_SPEC,
  DECISION_FORMAT_SPEC_V7,
  parseDecision,
} from "@/lib/guest-ai/orchestrator/decision";
import type {
  PortfolioEvidence,
  PortfolioListing,
  GuestToolContext,
} from "@/lib/guest-ai/tools/contracts";
import { portfolioEvidenceFrom } from "@/lib/guest-ai/tools/executor";
import { projectPortfolio, queryPortfolio } from "@/lib/guest-ai/tools/portfolio-search";
import { buildPropertyComplex } from "@/lib/guest-ai/property-complex";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import {
  buildTurnUnitRegistry,
  type UnitRegistryDossier,
} from "@/lib/guest-ai/validation/unit-registry";
import {
  UnitHandleTable,
  buildTurnUnitRegistryV7,
  pairForOffer,
  type TurnUnitRegistryV7,
} from "@/lib/guest-ai/validation/unit-registry-v7";
import { validateAndRenderUnitRefsV7, renderedAsV6 } from "@/lib/guest-ai/validation/unit-refs-v7";
import { checkUnitMentions } from "@/lib/guest-ai/validation/unit-mentions";
import { runTurnChain } from "@/lib/guest-ai/turn-chain";
import { unitRefsV7Enabled } from "@/lib/guest-ai/turn/generate.server";
import { conversationContext } from "./helpers/b21-fixtures";
import {
  ctx as chainCtx,
  harness,
  history as chainHistory,
  turn as chainTurn,
  v6,
} from "./helpers/b23-chain";

const T1 = "t1";
const T2 = "t2";
const TODAY = "2026-12-06";
const P = { checkin: "2026-12-07", checkout: "2026-12-09" };
const rooms = (n: number) => `https://www.airbnb.com.br/rooms/${9_000_000 + n}`;
const PRIMARY_URL = rooms(1);

const assessment = (bookable: "sim" | "nao") => ({
  ...P,
  nights: 2,
  nightStatus: [],
  allNightsFree: bookable === "sim",
  minNights: 1,
  meetsMinNights: true,
  withinBookingWindow: true,
  bookable,
});
const calendar = (o: Record<string, unknown> = {}) => ({
  status: "available",
  propertyId: "p1",
  today: TODAY,
  windowStart: TODAY,
  windowEnd: "2026-12-20",
  occupiedRanges: [],
  sameDayTurnovers: [],
  stay: null,
  mentionedDates: [],
  requested: assessment("nao"),
  alternatives: [],
  nearestWindows: [],
  stayEdges: null,
  ...o,
});
const alt = (id: string, name: string, n: number, period = P) => ({
  propertyId: id,
  name,
  url: rooms(n),
  ...period,
  nights: 2,
  minNights: 1,
});

interface Opts {
  name?: string;
  stay?: boolean;
  calendar?: Record<string, unknown> | null;
  dossiers?: UnitRegistryDossier[];
  evidence?: PortfolioEvidence[];
  complex?: Record<string, unknown> | null;
  primaryListing?: string | null;
  history?: string[];
  guestTurn?: string[];
  handles?: UnitHandleTable;
}
function ctxOf(o: Opts): ConversationContext {
  const base = o.stay
    ? conversationContext({ phase: "in_stay" })
    : conversationContext({ phase: "inquiry", stay: null });
  const property = {
    ...base.guest.property,
    tenantId: T1,
    name: o.name ?? "Studio 102",
    listingFacts: null,
    ...(o.complex !== undefined ? { complex: o.complex } : {}),
  };
  return {
    ...base,
    guest: {
      ...base.guest,
      property,
      calendar: o.calendar === undefined ? calendar() : o.calendar,
    },
  } as unknown as ConversationContext;
}
const input = (o: Opts) => ({
  tenantId: T1,
  propertyId: "p1",
  context: ctxOf(o),
  calendarInPrompt: true,
  complexInPrompt: true,
  dossiers: o.dossiers ?? [],
  portfolioEvidence: o.evidence ?? [],
  historyTexts: o.history ?? [],
  guestTurnTexts: o.guestTurn ?? null,
  primaryListing:
    o.primaryListing === null
      ? null
      : { url: o.primaryListing ?? PRIMARY_URL, ref: "dos:principal:f:link_do_anuncio" },
});
const reg7 = (o: Opts = {}) =>
  buildTurnUnitRegistryV7({ ...input(o), handles: o.handles ?? new UnitHandleTable(T1) });
const ev = (
  items: Array<{
    name: string;
    n: number;
    propertyId?: string | null;
    period?: { checkin: string; checkout: string };
  }>,
  tenantId = T1,
  callId = "call_1",
): PortfolioEvidence => ({
  callId,
  tenantId,
  items: items.map((i) => ({
    name: i.name,
    url: rooms(i.n),
    checkin: (i.period ?? P).checkin,
    checkout: (i.period ?? P).checkout,
    exact: true,
    ...(i.propertyId !== undefined ? { propertyId: i.propertyId } : {}),
  })),
});
const dossier = (id: string, name: string, ref = "alt1"): UnitRegistryDossier => ({
  ref,
  role: "candidate",
  propertyId: id,
  tenantId: T1,
  publicName: name,
  availability: { status: "not_consulted" },
});
const handleOf = (r: TurnUnitRegistryV7, id: string) =>
  r.entries.find((e) => e.propertyId === id)?.handle ?? null;

const base = v6({
  reply: "x",
  groundedOn: ["ctx:calendario_ocupacao"],
}) as unknown as ModelDecision;
const dec = (reply: string, unitRefs: UnitRef[], answers: string[] = []): ModelDecision =>
  ({ ...base, reply, unitRefs, answers }) as ModelDecision;
const ref = (
  r: string,
  unit: string | null,
  use: UnitRef["use"],
  over: Partial<UnitRef> = {},
): UnitRef => ({
  ref: r,
  unit,
  use,
  period: null,
  echo: null,
  ...over,
});
const HIST = [
  { ref: "hist:team:h1", text: "Tem também o Chalé Aurora, se quiser." },
  { ref: "hist:guest:h2", text: "Vi que vocês têm o Loft Ipê, ele é perto?" },
];
const SOURCE_IDS = new Set(["hist:team:h1", "hist:guest:h2", "ctx:calendario_ocupacao"]);
const run = (
  d: ModelDecision,
  r: TurnUnitRegistryV7,
  history = HIST,
  sourceIds: ReadonlySet<string> = SOURCE_IDS,
) => validateAndRenderUnitRefsV7({ decision: d, registry: r, history, sourceIds });

// ─────────────────────────── identidade canônica ───────────────────────────
describe("Fase 2 · identidade canônica (tenantId, properties.id)", () => {
  it("I1 · a mesma propriedade vinda de calendário, dossiê e ferramenta é UMA entrada com UM handle", () => {
    const r = reg7({
      calendar: calendar({ alternatives: [alt("p2", "Studio Azul", 2)] }),
      dossiers: [dossier("p2", "Studio Azul")],
      evidence: [ev([{ name: "Studio Azul", n: 2, propertyId: "p2" }])],
    });
    const p2 = r.entries.filter((e) => e.propertyId === "p2");
    expect(p2).toHaveLength(1);
    expect(p2[0]!.handle).toBe("u2");
    expect(p2[0]!.sources.map((s) => s.kind).sort()).toEqual([
      "calendar_alternative",
      "candidate_dossier",
      "portfolio_tool",
    ]);
  });

  it("I2 · nomes iguais com ids diferentes NÃO se fundem (homônimas marcadas)", () => {
    const r = reg7({
      calendar: calendar({ alternatives: [alt("p2", "Casa Jardim", 2)] }),
      complex: {
        units: 2,
        otherNames: ["Casa Jardim"],
        otherUnits: [{ id: "p3", name: "Casa Jardim" }],
        outdoorAreas: "multiplas_unidades",
        sharedSource: null,
      },
    });
    const both = r.entries.filter((e) => e.names.includes("Casa Jardim"));
    expect(both.map((e) => e.key).sort()).toEqual(["prop:p2", "prop:p3"]);
    expect(both.every((e) => e.ambiguousName)).toBe(true);
    // Fase 1 (inalterada) funde por nome: a v7 não
    const f1 = buildTurnUnitRegistry(
      input({
        calendar: calendar({ alternatives: [alt("p2", "Casa Jardim", 2)] }),
        complex: {
          units: 2,
          otherNames: ["Casa Jardim"],
          otherUnits: [{ id: "p3", name: "Casa Jardim" }],
          outdoorAreas: "multiplas_unidades",
          sharedSource: null,
        },
      }),
    );
    expect(f1.entries.filter((e) => e.names.includes("Casa Jardim"))).toHaveLength(1);
  });

  it("I5 · isolamento de conta: evidência de outra conta descartada; handle nunca para outra conta; tabela por tentativa", () => {
    const r = reg7({ evidence: [ev([{ name: "Studio Azul", n: 2, propertyId: "p2" }], T2)] });
    expect(r.entries.some((e) => e.propertyId === "p2")).toBe(false);
    expect(r.discarded.tenantMismatch).toBeGreaterThan(0);
    const t = new UnitHandleTable(T1);
    expect(t.handleFor(T2, "prop:p9")).toBeNull();
    expect(t.handleFor(T1, "rooms:123")).toBeNull();
    expect(t.handleFor(T1, "prop:p9")).toBe("u1");
    expect(new UnitHandleTable(T1).keyOf("u1")).toBeNull(); // nova tentativa ⇒ nova tabela, nada herdado
  });

  it("I6 · gêmeos (mesmo property_id) são uma opção; o próprio imóvel nunca volta como alternativa", () => {
    const r = reg7({
      calendar: calendar({ alternatives: [alt("p2", "Studio Azul", 2)] }),
      evidence: [
        ev([
          { name: "Studio Azul (gêmeo)", n: 2, propertyId: "p2" },
          { name: "Studio 102", n: 1, propertyId: "p1" },
        ]),
      ],
    });
    expect(r.entries.filter((e) => e.propertyId === "p2")).toHaveLength(1);
    expect(r.entries.filter((e) => e.propertyId === "p1")).toHaveLength(1);
    expect(r.primary?.offerPeriods.some((p) => p.url)).toBe(false);
  });

  it("I9 · contexto antigo do complexo (só nomes) ⇒ entradas isoladas, sem handle", () => {
    const r = reg7({
      complex: {
        units: 2,
        otherNames: ["Loft Ipê"],
        outdoorAreas: "multiplas_unidades",
        sharedSource: null,
      },
    });
    const e = r.entries.find((x) => x.names.includes("Loft Ipê"))!;
    expect(e.isolated).toBe(true);
    expect(e.handle).toBeNull();
  });

  it("I10 · visão Fase 1 (compat): roomsId só com um anúncio; nada de URL por período", () => {
    const r = reg7({
      calendar: calendar({ alternatives: [alt("p2", "Studio Azul", 2)] }),
      evidence: [
        ev([
          {
            name: "Studio Azul",
            n: 3,
            propertyId: "p2",
            period: { checkin: "2026-12-10", checkout: "2026-12-12" },
          },
        ]),
      ],
    });
    const c = r.compat.entries.find((e) => e.key === "prop:p2")!;
    expect(c.roomsId).toBeNull(); // dois anúncios distintos ⇒ sem link único na visão antiga
    expect(JSON.stringify(c.offerPeriods)).not.toContain("http");
    expect(r.compat.primaryListingUrl).toBe(PRIMARY_URL);
  });

  it("buildPropertyComplex: otherUnits alinhado com otherNames, só interno", () => {
    const self = {
      id: "a",
      name: "A",
      address: "Rua das Hortênsias, 120",
      city: "Foz",
      shortDescription: null,
    } as never;
    const b = {
      id: "b",
      name: " B  um ",
      address: "Rua das Hortênsias, 120",
      city: "Foz",
      shortDescription: null,
    } as never;
    const c = buildPropertyComplex(self, [self, b])!;
    expect(c.otherNames).toEqual(["B um"]);
    expect(c.otherUnits).toEqual([{ id: "b", name: "B um" }]);
  });
});

// ─────────────────────────── proveniência do link ───────────────────────────
describe("Fase 2 · proveniência do link (par período+URL indivisível)", () => {
  const two = () =>
    reg7({
      calendar: calendar({ alternatives: [alt("p2", "Studio Azul", 2)] }),
      evidence: [
        ev([
          {
            name: "Studio Azul",
            n: 3,
            propertyId: "p2",
            period: { checkin: "2026-12-10", checkout: "2026-12-12" },
          },
        ]),
      ],
    });

  it("I3 · oferta renderiza a URL do par que comprova o período (calendário)", () => {
    const r = two();
    const u = handleOf(r, "p2")!;
    const out = run(
      dec("Tenho o [[unidade:r1]] livre: [[link:r1]]", [ref("r1", u, "offer", { period: P })]),
      r,
    );
    expect(out.ok && out.reply).toBe(`Tenho o Studio Azul livre: ${rooms(2)}`);
  });

  it("I3b · outro período da MESMA unidade ⇒ URL do outro par (ferramenta), nunca misturada", () => {
    const r = two();
    const u = handleOf(r, "p2")!;
    const out = run(
      dec("O [[unidade:r1]] fica livre de 10 a 12: [[link:r1]]", [
        ref("r1", u, "offer", { period: { checkin: "2026-12-10", checkout: "2026-12-12" } }),
      ]),
      r,
    );
    expect(out.ok && out.reply).toContain(rooms(3));
    expect(out.ok && out.reply).not.toContain(rooms(2));
  });

  it("I3c · dois pares cobrem o período ⇒ regra A1: o primeiro na ordem de construção", () => {
    const r = reg7({
      calendar: calendar({
        alternatives: [
          alt("p2", "Studio Azul", 2, { checkin: "2026-12-07", checkout: "2026-12-12" }),
        ],
      }),
      evidence: [
        ev([
          {
            name: "Studio Azul",
            n: 3,
            propertyId: "p2",
            period: { checkin: "2026-12-07", checkout: "2026-12-12" },
          },
        ]),
      ],
    });
    const e = r.entries.find((x) => x.propertyId === "p2")!;
    expect(pairForOffer(e, P)?.url).toBe(rooms(2));
  });

  it("I3d · período fora de qualquer par ⇒ text_unit_role_mismatch (nada renderizado)", () => {
    const r = two();
    const u = handleOf(r, "p2")!;
    const out = run(
      dec("O [[unidade:r1]]: [[link:r1]]", [
        ref("r1", u, "offer", { period: { checkin: "2026-12-15", checkout: "2026-12-16" } }),
      ]),
      r,
    );
    expect(out.ok).toBe(false);
    expect(!out.ok && out.codes).toContain("text_unit_role_mismatch:r1");
  });

  it("I4 · a mesma URL reivindicada por duas propriedades ⇒ nenhum par fica com ela (fail-closed)", () => {
    const r = reg7({
      calendar: calendar({ alternatives: [alt("p2", "Studio Azul", 2), alt("p3", "Loft Ipê", 2)] }),
    });
    for (const id of ["p2", "p3"]) {
      const e = r.entries.find((x) => x.propertyId === id)!;
      expect(e.offerPeriods).toHaveLength(0);
      expect(e.periods.every((p) => p.url === null)).toBe(true);
    }
    const u = handleOf(r, "p2")!;
    const out = run(
      dec("O [[unidade:r1]]: [[link:r1]]", [ref("r1", u, "offer", { period: P })]),
      r,
    );
    expect(out.ok).toBe(false);
  });

  it("I4b · alternativa com o link do PRÓPRIO anúncio ⇒ conflito tira o link do principal também", () => {
    const r = reg7({ calendar: calendar({ alternatives: [alt("p2", "Studio Azul", 1)] }) });
    expect(r.primaryListingUrl).toBeNull();
    const out = run(dec("Fotos do [[unidade:r1]]: [[link:r1]]", [ref("r1", "u1", "share")]), r);
    expect(out.ok).toBe(false);
  });

  it("I4c · item só com link (rooms:) e propriedade com a mesma URL ⇒ conflito, nunca fusão por URL", () => {
    const r = reg7({
      calendar: calendar({ alternatives: [alt("p2", "Studio Azul", 2)] }),
      evidence: [ev([{ name: "Studio Azul", n: 2, propertyId: null }])],
    });
    expect(r.entries.find((e) => e.key === `rooms:${9_000_002}`)).toBeDefined();
    expect(r.entries.find((e) => e.propertyId === "p2")!.offerPeriods).toHaveLength(0);
  });

  it("I12 · calendário do próprio imóvel não tem URL: availability passa, offer com link não", () => {
    const r = reg7({ calendar: calendar({ requested: assessment("sim") }) });
    const ok = run(
      dec("Sim, o [[unidade:r1]] está livre de 7 a 9 de dezembro.", [
        ref("r1", "u1", "availability", { period: P }),
      ]),
      r,
    );
    expect(ok.ok).toBe(true);
    const bad = run(
      dec("O [[unidade:r1]] está livre: [[link:r1]]", [ref("r1", "u1", "offer", { period: P })]),
      r,
    );
    expect(bad.ok).toBe(false);
  });
});

// ─────────────────────────── rooms-only (I7) ───────────────────────────
describe("Fase 2 · I7 — item só com link (sem propertyId): sem handle e sem papel", () => {
  it("I7 · fica isolado, sem handle; nome no texto ⇒ text_unit_unmarked", () => {
    const r = reg7({ evidence: [ev([{ name: "Cabana Serra Azul", n: 5, propertyId: null }])] });
    const e = r.entries.find((x) => x.key === `rooms:${9_000_005}`)!;
    expect(e.isolated).toBe(true);
    expect(e.handle).toBeNull();
    const out = run(dec("Temos a Cabana Serra Azul livre.", []), r);
    expect(!out.ok && out.codes).toContain("text_unit_unmarked");
  });

  it("I7b · nenhum handle a referenciar ⇒ qualquer marcador para ela é desconhecido", () => {
    const r = reg7({ evidence: [ev([{ name: "Cabana Serra Azul", n: 5, propertyId: null }])] });
    const out = run(dec("[[unidade:r1]]", [ref("r1", "u2", "offer", { period: P })]), r);
    expect(!out.ok && out.codes).toContain("text_unit_ref_unknown:r1");
  });

  const listing = (o: Partial<PortfolioListing>): PortfolioListing => ({
    name: "Studio Azul",
    url: rooms(2),
    checkin: P.checkin,
    checkout: P.checkout,
    nights: 2,
    exactPeriod: true,
    minNights: 1,
    maxGuests: 2,
    bedrooms: 1,
    bathrooms: 1,
    amenities: [],
    sameOwner: true,
    avgNightly: null,
    ...o,
  });

  it("I7c · v6 (sem tabela): projeção e evidência byte a byte as de antes, sem propertyId", () => {
    const l = listing({ propertyId: "p2" });
    const proj = projectPortfolio([l]);
    expect(proj[0]).not.toHaveProperty("unidade");
    expect(JSON.stringify(proj)).not.toContain("p2");
    const content = JSON.stringify({
      ok: true,
      fonte: "portfolio",
      portfolio_consultado: "sim",
      resultados: proj,
    });
    const e = portfolioEvidenceFrom("c1", "query_portfolio", content, {
      evidenceScope: { tenantId: T1 },
    } as GuestToolContext)!;
    expect(e.items[0]).not.toHaveProperty("propertyId");
  });

  it("I7d · v7 (com tabela): handle carimbado só com propertyId; a evidência volta ao id pelo handle ENTREGUE", async () => {
    const table = new UnitHandleTable(T1);
    table.handleFor(T1, "prop:p1");
    const ctx = {
      origin: null,
      city: null,
      today: TODAY,
      evidenceScope: { tenantId: T1 },
      unitHandles: table,
      portfolio: async () => [
        listing({ propertyId: "p2" }),
        listing({ propertyId: null, name: "Sem Id", url: rooms(7) }),
      ],
    } as unknown as GuestToolContext;
    const res = await queryPortfolio.execute(
      { checkin: P.checkin, checkout: P.checkout, guests: null, minBedrooms: null, amenity: null },
      ctx,
      { signal: new AbortController().signal } as never,
    );
    const items = (res as unknown as { resultados: Array<Record<string, unknown>> }).resultados;
    expect(items[0]!["unidade"]).toBe("u2");
    expect(items[1]).not.toHaveProperty("unidade");
    expect(JSON.stringify(items)).not.toContain("p2");
    const e = portfolioEvidenceFrom("c1", "query_portfolio", JSON.stringify(res), ctx)!;
    expect(e.items.map((i) => i.propertyId)).toEqual(["p2", null]);
    const r = reg7({ handles: table, evidence: [e] });
    expect(r.entries.find((x) => x.propertyId === "p2")!.handle).toBe("u2");
    expect(r.entries.find((x) => x.key === `rooms:${9_000_007}`)!.handle).toBeNull();
  });
});

// ─────────────────────────── matriz de papéis ───────────────────────────
describe("Fase 2 · matriz de papéis, homônimas e share", () => {
  const homonyms = () =>
    reg7({
      calendar: calendar({ alternatives: [alt("p2", "Casa Jardim", 2)] }),
      complex: {
        units: 2,
        otherNames: ["Casa Jardim"],
        otherUnits: [{ id: "p3", name: "Casa Jardim" }],
        outdoorAreas: "multiplas_unidades",
        sharedSource: null,
      },
    });

  it("I8 · homônima: availability, describe e clarify proibidos; offer só com link", () => {
    const r = homonyms();
    const u = handleOf(r, "p2")!;
    const u3 = handleOf(r, "p3")!;
    expect(
      run(
        dec("O [[unidade:r1]] está livre de 7 a 9.", [ref("r1", u, "availability", { period: P })]),
        r,
      ).ok,
    ).toBe(false);
    expect(run(dec("O [[unidade:r1]] tem jardim.", [ref("r1", u3, "describe")]), r).ok).toBe(false);
    expect(
      run(dec("Tenho o [[unidade:r1]] de 7 a 9.", [ref("r1", u, "offer", { period: P })]), r).ok,
    ).toBe(false);
    const ok = run(
      dec("Tenho o [[unidade:r1]] de 7 a 9: [[link:r1]]", [ref("r1", u, "offer", { period: P })]),
      r,
    );
    expect(ok.ok && ok.reply).toContain(rooms(2));
  });

  it("self: só o principal; período só o da reserva", () => {
    const r = reg7({ stay: true });
    expect(run(dec("Bem-vindo ao [[unidade:r1]].", [ref("r1", "u1", "self")]), r).ok).toBe(true);
    expect(
      run(
        dec("Sua estadia no [[unidade:r1]].", [
          ref("r1", "u1", "self", { period: { checkin: "2026-11-04", checkout: "2026-11-07" } }),
        ]),
        r,
      ).ok,
    ).toBe(true);
    expect(run(dec("No [[unidade:r1]].", [ref("r1", "u1", "self", { period: P })]), r).ok).toBe(
      false,
    );
  });

  it("I11 · share: link do Dossiê; recusado se o hóspede perguntou disponibilidade e a resposta não recusa, ou com oferta na frase", () => {
    const ok = run(
      dec("Aqui estão as fotos do [[unidade:r1]]: [[link:r1]]", [ref("r1", "u1", "share")]),
      reg7({ guestTurn: ["Pode me mandar as fotos?"] }),
    );
    expect(ok.ok && ok.reply).toBe(`Aqui estão as fotos do Studio 102: ${PRIMARY_URL}`);
    const asked = run(
      dec("Aqui estão as fotos do [[unidade:r1]]: [[link:r1]]", [ref("r1", "u1", "share")]),
      reg7({ guestTurn: ["Está disponível dia 7?"] }),
    );
    expect(!asked.ok && asked.codes).toContain("text_unit_role_mismatch:r1");
    const offer = run(
      dec("O [[unidade:r1]] está disponível, reserve aqui: [[link:r1]]", [
        ref("r1", "u1", "share"),
      ]),
      reg7(),
    );
    expect(offer.ok).toBe(false);
    expect(
      run(dec("Fotos: [[link:r1]]", [ref("r1", "u1", "share")]), reg7({ primaryListing: null })).ok,
    ).toBe(false);
  });

  it("link só em share/offer; papel neutro com data ou oferta ⇒ role_mismatch", () => {
    const r = reg7({ calendar: calendar({ alternatives: [alt("p2", "Studio Azul", 2)] }) });
    const u = handleOf(r, "p2")!;
    expect(!run(dec("[[unidade:r1]] [[link:r1]]", [ref("r1", u, "describe")]), r).ok).toBe(true);
    expect(run(dec("O [[unidade:r1]] tem varanda.", [ref("r1", u, "describe")]), r).ok).toBe(true);
    const dated = run(
      dec("O [[unidade:r1]] fica bom no dia 8 de dezembro.", [ref("r1", u, "describe")]),
      r,
    );
    expect(!dated.ok && dated.codes).toContain("text_unit_role_mismatch:r1");
    const offering = run(dec("O [[unidade:r1]] está disponível.", [ref("r1", u, "describe")]), r);
    expect(offering.ok).toBe(false);
  });

  it("clarify: 2 a 4 na MESMA pergunta", () => {
    const r = reg7({
      calendar: calendar({ alternatives: [alt("p2", "Studio Azul", 2), alt("p3", "Loft Ipê", 3)] }),
    });
    const [a, b] = [handleOf(r, "p2")!, handleOf(r, "p3")!];
    expect(
      run(
        dec("Você fala do [[unidade:r1]] ou do [[unidade:r2]]?", [
          ref("r1", a, "clarify"),
          ref("r2", b, "clarify"),
        ]),
        r,
      ).ok,
    ).toBe(true);
    expect(
      run(
        dec("Você fala do [[unidade:r1]]. Ou do [[unidade:r2]]?", [
          ref("r1", a, "clarify"),
          ref("r2", b, "clarify"),
        ]),
        r,
      ).ok,
    ).toBe(false);
    expect(run(dec("Você fala do [[unidade:r1]]?", [ref("r1", a, "clarify")]), r).ok).toBe(false);
  });

  it("eco: sem handle, mensagem do prompt, falante certo, trecho literal, sem link nem data", () => {
    const r = reg7();
    const ok = run(
      dec("Sobre o [[unidade:r1]] que você citou, não tenho dados dele.", [
        ref("r1", null, "guest_mentioned", {
          echo: { message: "hist:guest:h2", quote: "Loft Ipê" },
        }),
      ]),
      r,
    );
    expect(ok.ok && ok.reply).toContain("Loft Ipê");
    const team = run(
      dec("O [[unidade:r1]] foi citado pela equipe.", [
        ref("r1", null, "historical", { echo: { message: "hist:team:h1", quote: "Chalé Aurora" } }),
      ]),
      r,
    );
    expect(team.ok).toBe(true);
    const wrongSpeaker = run(
      dec("O [[unidade:r1]].", [
        ref("r1", null, "guest_mentioned", {
          echo: { message: "hist:team:h1", quote: "Chalé Aurora" },
        }),
      ]),
      r,
    );
    expect(wrongSpeaker.ok).toBe(false);
    const notLiteral = run(
      dec("O [[unidade:r1]].", [
        ref("r1", null, "guest_mentioned", {
          echo: { message: "hist:guest:h2", quote: "Loft Ipe Novo" },
        }),
      ]),
      r,
    );
    expect(notLiteral.ok).toBe(false);
    const unknown = run(
      dec("O [[unidade:r1]].", [
        ref("r1", null, "guest_mentioned", {
          echo: { message: "hist:guest:h9", quote: "Loft Ipê" },
        }),
      ]),
      r,
    );
    expect(unknown.ok).toBe(false);
    const noEcho = run(dec("O [[unidade:r1]].", [ref("r1", null, "describe")]), r);
    expect(noEcho.ok).toBe(false);
  });

  it("answers: só hist:guest:hN que foi ao prompt", () => {
    const r = reg7();
    expect(run(dec("Ok.", [], ["hist:guest:h2"]), r).ok).toBe(true);
    const bad = run(dec("Ok.", [], ["hist:guest:h7"]), r);
    expect(!bad.ok && bad.codes).toContain("unit_answers_unknown");
  });
});

// ─────────────────────────── bijeção, barreiras, renderização ───────────────────────────
describe("Fase 2 · bijeção, barreiras B1–B3 e renderização", () => {
  const r = () => reg7({ calendar: calendar({ alternatives: [alt("p2", "Studio Azul", 2)] }) });

  it("marcador sem referência, referência não usada e marcador malformado", () => {
    const x = r();
    const u = handleOf(x, "p2")!;
    expect(!run(dec("O [[unidade:r2]].", [ref("r1", u, "describe")]), x).ok).toBe(true);
    const out = run(dec("O [[unidade:r2]].", [ref("r1", u, "describe")]), x);
    expect(!out.ok && out.codes).toEqual(
      expect.arrayContaining(["text_unit_ref_unknown:r2", "text_unit_ref_unused:r1"]),
    );
    const mal = run(dec("O [[unidade: r1]] tem varanda.", []), x);
    expect(!mal.ok && mal.codes).toContain("text_unit_ref_unknown");
  });

  it("B1 · link de anúncio fora de marcador ⇒ bloqueado (inclusive o oficial e encurtador)", () => {
    for (const t of [`Veja: ${rooms(2)}`, `Veja: ${PRIMARY_URL}`, "Veja: https://abnb.me/xyz"]) {
      const out = run(dec(t, []), r());
      expect(!out.ok && out.codes, t).toContain("text_unit_link_mismatch");
    }
    const tel = run(dec("Veja o mapa: https://maps.google.com/?q=x", []), r());
    expect(tel.ok).toBe(true);
    expect(tel.telemetry.urlUnsourced).toBe(1);
  });

  it("B2 · nome de outra unidade do registro fora de marcador ⇒ text_unit_unmarked; o principal pode", () => {
    expect(!run(dec("Tenho o Studio Azul livre.", []), r()).ok).toBe(true);
    expect(run(dec("O Studio 102 tem Wi-Fi.", []), r()).ok).toBe(true);
  });

  it("B3 · unidade inventada no texto mascarado ⇒ código da Fase 1", () => {
    const out = run(dec("Temos também o Studio 305 livre nessas datas.", []), r());
    expect(!out.ok && out.codes).toContain("text_unit_unverified");
  });

  it("renderização total: nenhum marcador sobra; o de credenciais segue para o slot", () => {
    const x = r();
    const u = handleOf(x, "p2")!;
    const out = run(
      dec("A senha: [[CREDENCIAIS]]. E o [[unidade:r1]] livre: [[link:r1]]", [
        ref("r1", u, "offer", { period: P }),
      ]),
      x,
    );
    expect(out.ok).toBe(true);
    if (out.ok) {
      expect(out.reply).toContain("[[CREDENCIAIS]]");
      expect(out.reply).not.toMatch(/\[\[(?:unidade|link)/);
      expect(out.telemetry).toMatchObject({ rendered: 1, linksRendered: 1 });
    }
  });

  it("renderedAsV6 tira unitRefs/answers e troca o texto", () => {
    const d = renderedAsV6(
      dec("[[unidade:r1]]", [ref("r1", "u1", "self")], ["hist:guest:h2"]),
      "Studio 102",
    );
    expect(d).not.toHaveProperty("unitRefs");
    expect(d).not.toHaveProperty("answers");
    expect(d.reply).toBe("Studio 102");
  });
});

// ─────────────────────────── parser e compatibilidade ───────────────────────────
describe("Fase 2 · I13 — parser v7 e compatibilidade v6", () => {
  const v7 = (over: Record<string, unknown> = {}) => ({
    ...v6(),
    unitRefs: [],
    answers: [],
    ...over,
  });

  it("v7 válida; v6 continua v6; expectVersion cruzado ⇒ version_mismatch", () => {
    const ok = parseDecision(
      v7({ unitRefs: [ref("r1", "u1", "self")], answers: ["hist:guest:h1"] }),
    );
    expect(ok.ok && ok.version).toBe(7);
    expect(ok.ok && ok.decision.unitRefs).toHaveLength(1);
    const six = parseDecision(v6());
    expect(six.ok && six.version).toBe(6);
    expect(six.ok && "unitRefs" in six.decision).toBe(false);
    expect(parseDecision(v7(), { expectVersion: 6 })).toMatchObject({
      ok: false,
      error: { code: "version_mismatch" },
    });
    expect(parseDecision(v6(), { expectVersion: 7 })).toMatchObject({
      ok: false,
      error: { code: "version_mismatch" },
    });
  });

  it("chave `role` em qualquer profundidade ⇒ scope_field_forbidden; chaves exatas", () => {
    expect(
      parseDecision(v7({ unitRefs: [{ ...ref("r1", "u1", "self"), role: "self" }] })),
    ).toMatchObject({ ok: false, error: { code: "scope_field_forbidden" } });
    expect(
      parseDecision(v7({ unitRefs: [{ ref: "r1", unit: "u1", use: "self", period: null }] })),
    ).toMatchObject({ ok: false, error: { code: "invalid_unit_refs" } });
  });

  it("limites: ref r1..r8 único, handle uN, use do enum, período ordenado, eco ≤120, answers do formato", () => {
    const bad: unknown[] = [
      [ref("r9", "u1", "self")],
      [ref("r1", "u1", "self"), ref("r1", "u2", "self")],
      [ref("r1", "p1", "self")],
      [{ ...ref("r1", "u1", "self"), use: "own" }],
      [ref("r1", "u1", "offer", { period: { checkin: "2026-12-09", checkout: "2026-12-07" } })],
      [
        ref("r1", null, "historical", {
          echo: { message: "hist:team:h1", quote: "x".repeat(121) },
        }),
      ],
      Array.from({ length: 9 }, (_, i) => ref(`r${(i % 8) + 1}`, "u1", "self")),
    ];
    for (const u of bad)
      expect(parseDecision(v7({ unitRefs: u })).ok, JSON.stringify(u).slice(0, 80)).toBe(false);
    expect(parseDecision(v7({ answers: ["hist:team:h1"] }))).toMatchObject({
      ok: false,
      error: { code: "invalid_answers" },
    });
  });

  it("mistura: v7 sem a v6 inteira ⇒ mixed_version; só uma das chaves v7 ⇒ mixed_version", () => {
    const { visualDiagnosis: _v, ...noV6 } = v7() as Record<string, unknown>;
    expect(parseDecision(noV6)).toMatchObject({ ok: false, error: { code: "mixed_version" } });
    const { answers: _a, ...half } = v7() as Record<string, unknown>;
    expect(parseDecision(half)).toMatchObject({ ok: false, error: { code: "mixed_version" } });
  });

  it("opcionais da v6 (deferredMaintenance, teamDecision) continuam aceitas na v7", () => {
    const r = parseDecision(v7({ deferredMaintenance: null, teamDecision: null }));
    expect(r.ok && r.version).toBe(7);
  });

  it("prompt: v6 sem nada da v7; v7 com a seção e o formato estendido", () => {
    const six = buildSystemPrompt("airbnb");
    expect(six).toContain(DECISION_FORMAT_SPEC);
    expect(six).not.toContain("unitRefs");
    expect(six).not.toContain("[[unidade:");
    const seven = buildSystemPrompt("airbnb", undefined, { unitRefsV7: true });
    expect(seven).toContain(DECISION_FORMAT_SPEC_V7);
    expect(seven).toContain("[[unidade:rN]]");
    expect(
      DECISION_FORMAT_SPEC_V7.startsWith(DECISION_FORMAT_SPEC.split("}\nListas com no máximo")[0]!),
    ).toBe(true);
    expect(
      DECISION_FORMAT_SPEC_V7.endsWith(
        DECISION_FORMAT_SPEC.slice(DECISION_FORMAT_SPEC.indexOf("\nListas com no máximo")),
      ),
    ).toBe(true);
    // nota corretiva com `codigo:rN` só é aceita (e só aparece) na v7
    expect(
      buildSystemPrompt("airbnb", undefined, {
        retryNote: "semantic_block text_unit_ref_unknown:r2",
        unitRefsV7: true,
      }),
    ).toContain("unidades_do_turno");
  });

  it("chave: só `on` exato liga", () => {
    expect(unitRefsV7Enabled({})).toBe(false);
    expect(unitRefsV7Enabled({ GUEST_AI_UNIT_REFS_V7: "true" })).toBe(false);
    expect(unitRefsV7Enabled({ GUEST_AI_UNIT_REFS_V7: "ON" })).toBe(false);
    expect(unitRefsV7Enabled({ GUEST_AI_UNIT_REFS_V7: "on" })).toBe(true);
  });
});

// ─────────────────────────── camadas isoladas (mutação) ───────────────────────────
// Cada caso isola UMA camada: os outros controles deixam passar, só a camada sob teste recusa (código exato).
describe("Fase 2 · cada camada recusa sozinha", () => {
  const OUT = { checkin: "2026-12-10", checkout: "2026-12-12" };
  const withAlt = () =>
    reg7({ calendar: calendar({ alternatives: [alt("p2", "Studio Azul", 2)] }) });
  const codesOf = (res: ReturnType<typeof run>) => (res.ok ? [] : res.codes);

  it("principal nunca vira homônimo; quem o imita vira", () => {
    const r = reg7({ calendar: calendar({ alternatives: [alt("p2", "Studio 102", 2)] }) });
    expect(r.primary!.ambiguousName).toBe(false);
    expect(r.entries.find((e) => e.propertyId === "p2")!.ambiguousName).toBe(true);
  });

  it("URL do principal reivindicada por outra chave ⇒ link do Dossiê anulado (fail-closed)", () => {
    const r = reg7({ calendar: calendar({ alternatives: [{ ...alt("p2", "Studio Azul", 1) }] }) });
    expect(r.primaryListingUrl).toBeNull();
    expect(r.compat.primaryListingUrl).toBeNull();
  });

  it("URL do principal reivindicada por OUTRO propertyId na ferramenta ⇒ anulada (a Fase 1 fundiria por URL e manteria)", () => {
    const o = { evidence: [ev([{ name: "Casa Outra", n: 1, propertyId: "p9" }])] };
    expect(buildTurnUnitRegistry(input(o)).primaryListingUrl).toBe(PRIMARY_URL);
    const r = reg7(o);
    expect(r.primaryListingUrl).toBeNull();
    expect(r.entries.find((e) => e.propertyId === "p9")!.offerPeriods).toHaveLength(0);
  });

  it("dossiê de outra conta é descartado", () => {
    const r = reg7({ dossiers: [{ ...dossier("p9", "Casa Outra Conta"), tenantId: T2 }] });
    expect(r.entries.some((e) => e.propertyId === "p9")).toBe(false);
    expect(r.discarded.tenantMismatch).toBeGreaterThan(0);
  });

  it("A1 nunca escolhe par sem URL: oferta do próprio imóvel com link falha (desvio documentado)", () => {
    const r = reg7({ calendar: calendar({ requested: assessment("sim") }) });
    expect(r.primary!.offerPeriods.length).toBeGreaterThan(0);
    expect(pairForOffer(r.primary!, P)).toBeNull();
  });

  it("otherUnits com o id do próprio imóvel não acrescenta nome ao principal", () => {
    const r = reg7({
      complex: {
        units: 2,
        otherNames: ["Nome Estranho"],
        otherUnits: [{ id: "p1", name: "Nome Estranho" }],
        outdoorAreas: "multiplas_unidades",
        sharedSource: null,
      },
    });
    expect(r.primary!.names).not.toContain("Nome Estranho");
  });

  it("availability e offer fora do período comprovado (N3) ⇒ role_mismatch", () => {
    const r = withAlt();
    const u = handleOf(r, "p2")!;
    expect(
      codesOf(
        run(dec("O [[unidade:r1]] tem vaga.", [ref("r1", u, "availability", { period: OUT })]), r),
      ),
    ).toEqual(["text_unit_role_mismatch:r1"]);
    expect(
      codesOf(run(dec("Tenho o [[unidade:r1]].", [ref("r1", u, "offer", { period: OUT })]), r)),
    ).toEqual(["text_unit_role_mismatch:r1"]);
    expect(run(dec("Tenho o [[unidade:r1]].", [ref("r1", u, "offer", { period: P })]), r).ok).toBe(
      true,
    );
  });

  it("link em papel neutro ⇒ role_mismatch (não falha técnica)", () => {
    const r = withAlt();
    const res = run(
      dec("Veja o [[unidade:r1]] aqui [[link:r1]]", [ref("r1", handleOf(r, "p2")!, "describe")]),
      r,
    );
    expect(!res.ok && res.technical).toBe(false);
    expect(codesOf(res)).toEqual(["text_unit_role_mismatch:r1"]);
  });

  it("self em outra unidade ⇒ role_mismatch", () => {
    const r = withAlt();
    expect(
      codesOf(run(dec("Bem-vindo ao [[unidade:r1]].", [ref("r1", handleOf(r, "p2")!, "self")]), r)),
    ).toEqual(["text_unit_role_mismatch:r1"]);
  });

  it("share: oferta em OUTRA frase (fora da oração do marcador) cai na exceção do link próprio", () => {
    const res = run(
      dec("Segue o anúncio: [[link:r1]]. Está livre, pode reservar!", [ref("r1", "u1", "share")]),
      reg7(),
    );
    expect(codesOf(res)).toEqual(["text_unit_role_mismatch:r1"]);
  });

  it("eco com data ou com URL ⇒ role_mismatch", () => {
    const hist = [
      ...HIST,
      { ref: "hist:team:h3", text: "O Chalé Aurora dia 10/12 e o Loft https://exemplo.com/x" },
    ];
    const ids = new Set([...SOURCE_IDS, "hist:team:h3"]);
    const r = reg7();
    expect(
      codesOf(
        run(
          dec("O [[unidade:r1]] foi citado.", [
            ref("r1", null, "historical", {
              echo: { message: "hist:team:h3", quote: "Chalé Aurora dia 10/12" },
            }),
          ]),
          r,
          hist,
          ids,
        ),
      ),
    ).toEqual(["text_unit_role_mismatch:r1"]);
    expect(
      codesOf(
        run(
          dec("O [[unidade:r1]] foi citado.", [
            ref("r1", null, "historical", {
              echo: { message: "hist:team:h3", quote: "Loft https://exemplo.com/x" },
            }),
          ]),
          r,
          hist,
          ids,
        ),
      ),
    ).toEqual(["text_unit_role_mismatch:r1"]);
  });

  it("clarify fora de pergunta ⇒ role_mismatch", () => {
    const r = reg7({
      calendar: calendar({ alternatives: [alt("p2", "Studio Azul", 2), alt("p3", "Loft Ipê", 3)] }),
    });
    const [a, b] = [handleOf(r, "p2")!, handleOf(r, "p3")!];
    expect(
      codesOf(
        run(
          dec("Você fala do [[unidade:r1]] ou do [[unidade:r2]].", [
            ref("r1", a, "clarify"),
            ref("r2", b, "clarify"),
          ]),
          r,
        ),
      ),
    ).toEqual(["text_unit_role_mismatch:r1", "text_unit_role_mismatch:r2"]);
  });

  it("registro inconsistente (entrada sem nome) ⇒ falha técnica fechada, nunca texto com buraco", () => {
    const r = withAlt();
    const e = r.byHandle(handleOf(r, "p2")!)!;
    const broken = {
      ...r,
      byHandle: (h: string) => (h === e.handle ? { ...e, displayName: null } : r.byHandle(h)),
    } as TurnUnitRegistryV7;
    const res = run(
      dec("O [[unidade:r1]] tem varanda.", [ref("r1", e.handle, "describe")]),
      broken,
    );
    expect(res).toMatchObject({ ok: false, technical: true, codes: ["unit_render_failed"] });
  });

  it("marcador residual de qualquer tipo ⇒ falha técnica fechada (só [[CREDENCIAIS]] segue)", () => {
    expect(run(dec("Wi-Fi: [[info:wifi]]", []), withAlt())).toMatchObject({
      ok: false,
      technical: true,
      codes: ["unit_render_failed"],
    });
  });

  it("conferência cruzada: URL de anúncio que surge na renderização sem ser a renderizada ⇒ link_mismatch", () => {
    const r = withAlt();
    const e = r.byHandle(handleOf(r, "p2")!)!;
    const broken = {
      ...r,
      byHandle: (h: string) =>
        h === e.handle ? { ...e, displayName: `Studio ${rooms(5)}` } : r.byHandle(h),
    } as TurnUnitRegistryV7;
    expect(
      codesOf(run(dec("O [[unidade:r1]] tem varanda.", [ref("r1", e.handle, "describe")]), broken)),
    ).toEqual(["text_unit_link_mismatch"]);
  });

  it("parser: chave extra dentro da referência ⇒ invalid_unit_refs", () => {
    const raw = {
      ...v6(),
      answers: [],
      unitRefs: [{ ...ref("r1", "u2", "offer", { period: P }), extra: 1 }],
    };
    const out = parseDecision(raw);
    expect(!out.ok && out.error.code).toBe("invalid_unit_refs");
  });
});

// ─────────────── share × contexto do hóspede: semântica homologada da Fase 1 (auditoria do 4c988c5) ───────────────
// Oráculo: a função homologada da Fase 1 (`checkUnitMentions` com o registro da Fase 1, sem N3 para este imóvel ⇒ só a
// exceção `primaryLinkShareOnly`) sobre o MESMO texto já com nome e link. A v7 tem de dar o mesmo veredito, e cada
// caso também fixa o veredito esperado (o oráculo não pode "passar tudo").
describe("Fase 2 · share segue a exceção homologada da Fase 1 no contexto do hóspede", () => {
  const share = (
    guest: string | null,
    reply: string,
    refs: UnitRef[] = [ref("r1", "u1", "share")],
    o: Opts = {},
  ) => {
    const opts = { ...o, guestTurn: guest ? [guest] : [] };
    const v7 = run(dec(reply, refs), reg7(opts));
    const plain = reply
      .split("[[unidade:r1]]")
      .join("Studio 102")
      .split("[[link:r1]]")
      .join(PRIMARY_URL);
    const phase1 = checkUnitMentions(plain, buildTurnUnitRegistry(input(opts))).blocks;
    return { v7, v7ok: v7.ok, phase1ok: phase1.length === 0, codes: v7.ok ? [] : v7.codes };
  };
  const AVAIL = "Está disponível de 7 a 9 de dezembro?";

  it("1 · disponibilidade + recusa explícita + link principal ⇒ PERMITIDO (igual à Fase 1)", () => {
    for (const [g, t] of [
      [AVAIL, "Infelizmente não está disponível. As fotos estão aqui mesmo assim: [[link:r1]]"],
      [
        "Is it available from the 20th to the 23rd?",
        "Unfortunately it's not available. The photos are here anyway: [[link:r1]]",
      ],
    ] as const) {
      const c = share(g, t);
      expect(c.phase1ok, t).toBe(true);
      expect(c.v7ok, t).toBe(true);
      if (c.v7.ok) expect(c.v7.reply).toContain(PRIMARY_URL);
    }
  });

  it("2 · disponibilidade + afirmação + link ⇒ BLOQUEADO", () => {
    for (const t of [
      "Está disponível sim! Segue o anúncio: [[link:r1]]",
      "Está sim. Segue o anúncio: [[link:r1]]",
    ]) {
      const c = share(AVAIL, t);
      expect(c.phase1ok, t).toBe(false);
      expect(c.codes, t).toEqual(["text_unit_role_mismatch:r1"]);
    }
  });

  it("3 · pedido de datas + recusa de confirmação ⇒ mesmo veredito da Fase 1", () => {
    const c = share(
      "Vocês confirmam as datas para mim?",
      "Não consigo confirmar datas por aqui, mas as fotos estão no anúncio: [[link:r1]]",
    );
    expect(c.v7ok).toBe(c.phase1ok);
    expect(c.v7ok).toBe(true);
  });

  it("4 · pedido de retenção + recusa explícita ⇒ mesmo veredito da Fase 1 (permitido)", () => {
    for (const [g, t] of [
      [
        "Put it on hold for us?",
        "Sorry, I can't put it on hold, but the listing is here: [[link:r1]]",
      ],
      ["Trava pra mim?", "Não tenho como travar, mas as fotos estão aqui: [[link:r1]]"],
      ["¿Me lo bloqueas?", "No es posible bloquearlo, pero mira las fotos: [[link:r1]]"],
    ] as const) {
      const c = share(g, t);
      expect(c.phase1ok, t).toBe(true);
      expect(c.v7ok, t).toBe(true);
    }
    const kept = share("Put it on hold for us?", "Sure, here: [[link:r1]]");
    expect(kept.phase1ok).toBe(false);
    expect(kept.codes).toEqual(["text_unit_role_mismatch:r1"]);
  });

  it("5 · disponibilidade + compartilhamento sem recusa ⇒ BLOQUEADO", () => {
    for (const [g, t] of [
      ["Is it available from the 20th to the 23rd?", "Here are the photos: [[link:r1]]"],
      [AVAIL, "Aqui estão as fotos do [[unidade:r1]]: [[link:r1]]"],
    ] as const) {
      const c = share(g, t);
      expect(c.phase1ok, t).toBe(false);
      expect(c.codes, t).toEqual(["text_unit_role_mismatch:r1"]);
    }
  });

  it("6 · link diferente do Dossiê ⇒ BLOQUEADO (escrito pelo modelo, com parâmetro, ou sem link oficial)", () => {
    expect(share(null, `As fotos: ${PRIMARY_URL}?check_in=2026-12-07`, []).codes).toContain(
      "text_unit_link_mismatch",
    );
    expect(share(null, `As fotos: ${rooms(2)}`, []).codes).toContain("text_unit_link_mismatch");
    expect(
      share(null, "As fotos: [[link:r1]]", [ref("r1", "u1", "share")], { primaryListing: null })
        .codes,
    ).toEqual(["text_unit_role_mismatch:r1"]);
  });

  it("7 · convite comercial ou promessa de reserva ⇒ BLOQUEADO", () => {
    for (const t of [
      "As fotos estão aqui: [[link:r1]]. É só reservar pelo botão!",
      "Pode confirmar a reserva por aqui: [[link:r1]]",
      "Já deixei tudo reservado pra vocês, segue o anúncio: [[link:r1]]",
    ]) {
      const c = share(null, t);
      expect(c.phase1ok, t).toBe(false);
      expect(c.v7ok, t).toBe(false);
    }
  });

  it("8 · data ou período no texto ⇒ BLOQUEADO (regra homologada) e `period` em share proibido", () => {
    for (const t of [
      "As fotos estão aqui: [[link:r1]]. Vale para 20/12.",
      "Para 7 a 9 de dezembro, as fotos: [[link:r1]]",
    ]) {
      const c = share(null, t);
      expect(c.phase1ok, t).toBe(false);
      expect(c.v7ok, t).toBe(false);
    }
    expect(
      share(null, "As fotos: [[link:r1]]", [ref("r1", "u1", "share", { period: P })]).codes,
    ).toEqual(["text_unit_role_mismatch:r1"]);
  });

  it("9 · alternativa declarada como share ⇒ BLOQUEADO (só o principal compartilha)", () => {
    const o = { calendar: calendar({ alternatives: [alt("p2", "Studio Azul", 2)] }) };
    const u = handleOf(reg7(o), "p2")!;
    expect(share(null, "As fotos: [[link:r1]]", [ref("r1", u, "share")], o).codes).toEqual([
      "text_unit_role_mismatch:r1",
    ]);
  });

  it("sem pergunta do hóspede: compartilhamento neutro passa nas duas versões", () => {
    const c = share("Pode me mandar as fotos?", "Claro, as fotos estão no anúncio: [[link:r1]]");
    expect(c.phase1ok).toBe(true);
    expect(c.v7ok).toBe(true);
  });
});

// ─────────────────────────── I14 — cadeia real ───────────────────────────
describe("Fase 2 · I14 — cadeia real com a chave desligada e ligada", () => {
  const context = () => {
    const c = chainCtx({ phase: "inquiry", stay: null });
    return {
      ...c,
      guest: {
        ...c.guest,
        property: { ...c.guest.property, name: "Studio 102" },
        calendar: calendar({
          propertyId: c.guest.property.id,
          alternatives: [alt("p2", "Studio Azul", 2)],
        }),
      },
    } as unknown as ConversationContext;
  };
  const MSG = "Tem disponível de 7 a 9 de dezembro?";
  const go = async (output: unknown, unitRefsV7?: boolean) => {
    const h = harness(output, {
      loadContext: async () => context(),
      loadHistory: async () => chainHistory(MSG),
    });
    const r = await runTurnChain(
      { turn: chainTurn(), traceId: "v7", ...(unitRefsV7 === undefined ? {} : { unitRefsV7 }) },
      h.deps,
    );
    return { r, h };
  };
  const offerV7 = {
    ...v6({
      strategy: "suggest_alternatives",
      reply: "Nessas datas está ocupado, mas tenho o [[unidade:r1]] livre: [[link:r1]]",
      groundedOn: ["ctx:calendario_ocupacao"],
      intents: ["informational_query"],
    }),
    unitRefs: [ref("r1", "u2", "offer", { period: P })],
    answers: ["hist:guest:h1"],
  };

  it("desligada: prompt, desfecho e auditoria idênticos a não passar a chave", async () => {
    const out = v6({ reply: "O check-in é a partir das 15h.", groundedOn: ["ctx:fase"] });
    const a = await go(out);
    const b = await go(out, false);
    expect(b.h.calls.prompts[0]).toEqual(a.h.calls.prompts[0]);
    expect(b.r.kind).toBe(a.r.kind);
    // tempos de relógio variam entre execuções; o resto da auditoria é idêntico
    const stable = (x: unknown) =>
      JSON.stringify(x, (k, v) => (k === "durationMs" || k === "timings" ? undefined : v));
    expect(stable(b.r.audit)).toBe(stable(a.r.audit));
    expect(a.h.calls.prompts[0]!.system).not.toContain("unitRefs");
    expect(a.h.calls.prompts[0]).not.toHaveProperty("unitHandles");
    expect(a.r.audit.contractVersion).toBe(6);
    expect(a.r.kind).toBe("reply");
  });

  it("desligada: saída v7 ⇒ parse_version_mismatch (nunca aceita marcadores)", async () => {
    const { r } = await go(offerV7, false);
    expect(r).toMatchObject({ kind: "refused", code: "parse_version_mismatch" });
  });

  it("ligada: handles no prompt, oferta renderizada com o link do par, sem marcador nem URL sem fonte", async () => {
    const { r, h } = await go(offerV7, true);
    const p = h.calls.prompts[0]!;
    expect(p.system).toContain("[[unidade:rN]]");
    expect(p.messages[0]!.content).toContain("<unidades_do_turno>");
    expect(p.unitHandles?.keyOf("u2")).toBe("prop:p2");
    expect(r.kind).toBe("reply");
    if (r.kind === "reply") {
      expect(r.text).toBe(`Nessas datas está ocupado, mas tenho o Studio Azul livre: ${rooms(2)}`);
      expect(r.text).not.toMatch(/\[\[/);
    }
    expect(r.audit.contractVersion).toBe(7);
    expect(r.audit.checks.units?.v7?.telemetry).toMatchObject({ rendered: 1, linksRendered: 1 });
    expect(JSON.stringify(r.audit)).not.toContain("Studio Azul");
    expect(JSON.stringify(r.audit)).not.toContain(rooms(2));
  });

  it("ligada: homônima ofertada com o link do par passa; a checagem léxica da Fase 1 NÃO roda de novo no semântico", async () => {
    const homCtx = () => {
      const c = context();
      const property = {
        ...c.guest.property,
        complex: {
          units: 2,
          otherNames: ["Studio Azul"],
          otherUnits: [{ id: "p3", name: "Studio Azul" }],
          outdoorAreas: "multiplas_unidades",
          sharedSource: null,
        },
      };
      return { ...c, guest: { ...c.guest, property } } as unknown as ConversationContext;
    };
    const h = harness(offerV7, {
      loadContext: async () => homCtx(),
      loadHistory: async () => chainHistory(MSG),
    });
    const r = await runTurnChain({ turn: chainTurn(), traceId: "v7", unitRefsV7: true }, h.deps);
    expect(r.audit.checks.units?.v7?.registry.ambiguous).toBe(2);
    expect(r.kind).toBe("reply");
    if (r.kind === "reply") expect(r.text).toContain(rooms(2));
  });

  it("ligada: saída v6 ⇒ parse_version_mismatch; nome sem marcador ⇒ semantic_block sem rascunho", async () => {
    expect((await go(v6({ reply: "Ok." }), true)).r).toMatchObject({
      kind: "refused",
      code: "parse_version_mismatch",
    });
    const leak = { ...offerV7, reply: `Tenho o Studio Azul livre: ${rooms(2)}`, unitRefs: [] };
    const { r } = await go(leak, true);
    expect(r).toMatchObject({ kind: "refused", code: "semantic_block" });
    expect(r.audit.semanticBlocks).toEqual(
      expect.arrayContaining(["text_unit_link_mismatch", "text_unit_unmarked"]),
    );
    if (r.kind === "refused") expect(r.blocked?.reply).toBeNull();
  });
});
