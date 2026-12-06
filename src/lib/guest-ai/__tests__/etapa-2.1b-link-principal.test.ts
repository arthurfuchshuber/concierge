/**
 * Etapa 2.1B · Fase 1 — correção do item 1 da auditoria (06/12/2026): link oficial do PRÓPRIO anúncio.
 *
 * Regra existente (não alterada): a linha `link_do_anuncio` do Dossiê (`playbook-catalog.ts`, público "P") diz que "a IA
 * pode enviar quando alguém pedir fotos ou quiser ver o anúncio". O valor vem de `properties.airbnb_listing_url`, lido
 * pelo carregador do Dossiê principal. Identidade (o link é do principal) ≠ autorização de compartilhar (público P) ≠
 * autorização de oferta para um período (N3). Alternativas continuam exigindo N3 em todo link.
 *
 * Puro + cadeia real (`runTurnChain`) com Dossiê real (`fetchPropertyDossier` + `buildPlaybook`) sobre banco em memória.
 */
import { describe, expect, it } from "vitest";
import { buildPlaybook } from "@/lib/playbook-build";
import type { ConversationContext } from "@/lib/guest-ai/orchestrator/contracts";
import type { PortfolioEvidence } from "@/lib/guest-ai/tools/contracts";
import { buildTurnUnitRegistry, unitRegistryCounts } from "@/lib/guest-ai/validation/unit-registry";
import { checkUnitMentions, mentionsNonPrimaryUnit } from "@/lib/guest-ai/validation/unit-mentions";
import { primaryDossierTarget } from "@/lib/guest-ai/data/property-access.server";
import { fetchPropertyDossier } from "@/lib/guest-ai/data/property-dossier.server";
import {
  buildChainUnitRegistry,
  PRIMARY_LISTING_ENTRY,
  runTurnChain,
  type ChainDossiers,
} from "@/lib/guest-ai/turn-chain";
import type { ValidatedTurn } from "@/lib/guest-ai/types";
import { issue } from "@/lib/guest-ai/trust";
import { conversationContext } from "./helpers/b21-fixtures";
import { ctx as chainCtx, harness, history, v6, TURN_FIELDS } from "./helpers/b23-chain";
import { P1, T1 as PT1, portfolioDb, portfolioTables } from "./helpers/b22-portfolio";

const T1 = "t1";
const T2 = "t2";
const TODAY = "2026-12-06";
const P = { checkin: "2026-12-07", checkout: "2026-12-08", nights: 1 };
const rooms = (n: number) => `https://www.airbnb.com.br/rooms/${9_000_000 + n}`;
const PRIMARY_URL = rooms(1);
const PRIMARY_REF = `dos:principal:${PRIMARY_LISTING_ENTRY}`;
const assessment = (bookable: "sim" | "nao") => ({
  ...P,
  nightStatus: [{ date: P.checkin, status: bookable === "sim" ? "livre" : "ocupada" }],
  allNightsFree: bookable === "sim",
  minNights: 1,
  meetsMinNights: true,
  withinBookingWindow: true,
  bookable,
});
const calendar = (propertyId: string, o: Record<string, unknown> = {}) => ({
  status: "available",
  propertyId,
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

interface Opts {
  tenantOfContext?: string;
  cal?: Record<string, unknown> | null;
  primaryListing?: { url: string; ref: string } | null;
  evidence?: PortfolioEvidence[];
}
function ctxOf(o: Opts): ConversationContext {
  const base = conversationContext({ phase: "inquiry", stay: null });
  return {
    ...base,
    guest: {
      ...base.guest,
      property: {
        ...base.guest.property,
        tenantId: o.tenantOfContext ?? T1,
        name: "Studio 102",
        listingFacts: null,
      },
      interlocutor: { ...base.guest.interlocutor, guestName: null },
      calendar: o.cal === undefined ? calendar("p1") : o.cal,
    },
  } as unknown as ConversationContext;
}
const reg = (o: Opts = {}) =>
  buildTurnUnitRegistry({
    tenantId: T1,
    propertyId: "p1",
    context: ctxOf(o),
    calendarInPrompt: true,
    complexInPrompt: false,
    dossiers: [],
    portfolioEvidence: o.evidence ?? [],
    historyTexts: [],
    primaryListing:
      o.primaryListing === undefined ? { url: PRIMARY_URL, ref: PRIMARY_REF } : o.primaryListing,
  });
const primaryOf = (r: ReturnType<typeof reg>) => r.entries.find((e) => e.primary)!;
/** Alternativa do calendário com N3 (link oficial + período exato). */
const altN3 = (n: number, name: string) => ({
  propertyId: `p${n}`,
  name,
  url: rooms(n),
  ...P,
  minNights: 1,
});

// ───────────────────────────── 1–8: registro e validador ─────────────────────────────
describe("Correção do item 1 · link oficial do imóvel primário no registro", () => {
  it("1) o link oficial do principal é reconhecido (byRooms → entrada primary) e a fonte citável fica registrada", () => {
    const r = reg();
    const p = primaryOf(r);
    expect(p.roomsId).toBe(String(9_000_001));
    expect(p.sources.some((s) => s.ref === PRIMARY_REF)).toBe(true);
    const c = checkUnitMentions(`Claro! Aqui está o anúncio com todas as fotos: ${PRIMARY_URL}`, r);
    expect(c.blocks).toEqual([]);
    expect(c.summary.primaryLinkShared).toBe(1);
    // e a reconciliação 2.1A não o trata como "outra unidade"
    expect(mentionsNonPrimaryUnit(`Segue o anúncio: ${PRIMARY_URL}`, r)).toBe(false);
  });

  it("2) o link fica associado ao NOME do principal: com o nome dele passa; com o nome de outra unidade, não", () => {
    const r = reg({ cal: calendar("p1", { alternatives: [altN3(2, "Loft Azul")] }) });
    expect(
      checkUnitMentions(`As fotos do Studio 102 estão aqui: ${PRIMARY_URL}`, r).blocks,
    ).toEqual([]);
    expect(
      checkUnitMentions(`As fotos do Loft Azul estão aqui: ${PRIMARY_URL}`, r).blocks,
    ).toContain("text_unit_link_mismatch");
  });

  it("3) link de OUTRO imóvel não passa como se fosse o do principal", () => {
    // desconhecido no turno
    expect(checkUnitMentions(`O link do nosso anúncio é ${rooms(7)}`, reg()).blocks).toContain(
      "text_unit_link_mismatch",
    );
    // conhecido, mas de outra unidade: continua sendo dela (não do principal) e exige N3 como alternativa
    const r = reg({
      cal: calendar("p1", { alternatives: [{ ...altN3(2, "Loft Azul"), checkin: undefined }] }),
    });
    expect(r.entries.find((e) => e.roomsId === String(9_000_002))?.primary).toBe(false);
    expect(checkUnitMentions(`O link do nosso anúncio é ${rooms(2)}`, r).blocks).toContain(
      "text_unit_not_offerable",
    );
    expect(mentionsNonPrimaryUnit(`O link do nosso anúncio é ${rooms(2)}`, r)).toBe(true);
  });

  it("4) link fabricado ou de formato inválido continua bloqueado; valor cadastral inválido não vira identidade", () => {
    const r = reg();
    expect(checkUnitMentions(`Segue o anúncio: ${rooms(999)}`, r).blocks).toContain(
      "text_unit_link_mismatch",
    );
    expect(
      checkUnitMentions("Segue o anúncio: https://www.airbnb.com.br/h/studio102", r).blocks.length,
    ).toBeGreaterThan(0);
    for (const bad of [
      "https://www.airbnb.com.br/h/studio102",
      "https://abnb.me/x1",
      "https://evil.example.com/rooms/9000001",
      "9000001",
    ]) {
      const rb = reg({ primaryListing: { url: bad, ref: PRIMARY_REF } });
      expect(primaryOf(rb).roomsId, bad).toBeNull();
      expect(rb.discarded.invalidLink, bad).toBe(1);
      expect(checkUnitMentions(`Segue o anúncio: ${PRIMARY_URL}`, rb).blocks, bad).toContain(
        "text_unit_link_mismatch",
      );
    }
    // sem a linha no prompt final ⇒ nenhum link (nunca montado a partir de id ou nome)
    const none = reg({ primaryListing: null });
    expect(primaryOf(none).roomsId).toBeNull();
    expect(checkUnitMentions(`Segue o anúncio: ${PRIMARY_URL}`, none).blocks).toContain(
      "text_unit_link_mismatch",
    );
  });

  it("5) link de alternativa sem N3 continua bloqueado, mesmo em frase de 'só compartilhar'", () => {
    const r = reg({
      cal: calendar("p1", { alternatives: [{ ...altN3(2, "Loft Azul"), checkin: undefined }] }),
    });
    for (const t of [
      `Também temos o Loft Azul: ${rooms(2)}`,
      `Veja as fotos do Loft Azul: ${rooms(2)}`,
      `Segue o link: ${rooms(2)}`,
    ])
      expect(checkUnitMentions(t, r).blocks, t).toContain("text_unit_not_offerable");
    // com N3 a oferta da alternativa segue passando (comportamento da Fase 1 preservado)
    const ok = reg({ cal: calendar("p1", { alternatives: [altN3(2, "Loft Azul")] }) });
    expect(
      checkUnitMentions(`Tenho o Loft Azul livre de 7 a 8 de dezembro: ${rooms(2)}`, ok).blocks,
    ).toEqual([]);
  });

  it("6) o principal sem disponibilidade NÃO é promovido a N2/N3 por ter link oficial", () => {
    const r = reg(); // calendário: período pedido ocupado
    const p = primaryOf(r);
    expect(p.periods).toEqual([]);
    expect(p.offerPeriods).toEqual([]);
    expect(unitRegistryCounts(r)!.offerable).toBe(0);
    for (const t of [
      `Está disponível de 7 a 8 de dezembro, pode reservar: ${PRIMARY_URL}`,
      `Pode reservar por aqui: ${PRIMARY_URL}`,
      `Para 7 a 8 de dezembro, segue o anúncio: ${PRIMARY_URL}`,
    ])
      expect(checkUnitMentions(t, r).blocks, t).toContain("text_unit_not_offerable");
    // com o período livre no calendário, a oferta do principal com o link passa (N3 real)
    const free = reg({ cal: calendar("p1", { requested: assessment("sim") }) });
    expect(
      checkUnitMentions(`Está disponível de 7 a 8 de dezembro, pode reservar: ${PRIMARY_URL}`, free)
        .blocks,
    ).toEqual([]);
  });

  it("7) isolamento por conta: contexto de outra conta ⇒ nenhum principal e nenhum link registrado", () => {
    const r = reg({ tenantOfContext: T2 });
    expect(r.entries.some((e) => e.primary)).toBe(false);
    expect(r.entries.some((e) => e.roomsId === String(9_000_001))).toBe(false);
    expect(r.discarded.tenantMismatch).toBe(1);
    expect(checkUnitMentions(`Segue o anúncio: ${PRIMARY_URL}`, r).blocks).toContain(
      "text_unit_link_mismatch",
    );
  });

  it("8) mesmo /rooms/<id> reivindicado por outro imóvel: conflito contado, nenhuma sobrescrita nem fusão silenciosa", () => {
    // alternativa do calendário (outro imóvel) com o link do principal
    const r = reg({
      cal: calendar("p1", {
        alternatives: [altN3(1, "Loft Intruso")].map((a) => ({ ...a, propertyId: "p9" })),
      }),
    });
    expect(r.discarded.linkConflict).toBe(1);
    expect(r.entries.filter((e) => e.roomsId === String(9_000_001))).toHaveLength(0);
    expect(primaryOf(r).names.some((n) => /intruso/i.test(n))).toBe(false);
    expect(checkUnitMentions(`Segue o anúncio: ${PRIMARY_URL}`, r).blocks).toContain(
      "text_unit_link_mismatch",
    );
    // alternativa sem propertyId com o link do principal: nunca vira alternativa nem soma nome ao principal
    const r2 = reg({
      cal: calendar("p1", { alternatives: [{ name: "Loft Intruso", url: PRIMARY_URL, ...P }] }),
    });
    expect(primaryOf(r2).names.some((n) => /intruso/i.test(n))).toBe(false);
    expect(r2.entries.filter((e) => e.roomsId === String(9_000_001))).toHaveLength(1);
    // query_portfolio devolvendo o anúncio do principal: ignorado como alternativa (sem nome, sem N3)
    const r3 = reg({
      evidence: [
        {
          callId: "c1",
          tenantId: T1,
          items: [
            {
              name: "Loft Intruso",
              url: PRIMARY_URL,
              checkin: P.checkin,
              checkout: P.checkout,
              exact: true,
            },
          ],
        },
      ],
    });
    expect(primaryOf(r3).names.some((n) => /intruso/i.test(n))).toBe(false);
    expect(primaryOf(r3).offerPeriods).toEqual([]);
    // a auditoria só conta (sem link nem id)
    const json = JSON.stringify(unitRegistryCounts(r));
    expect(json).not.toContain("9000001");
    expect(json).not.toContain("airbnb");
  });
});

// ─────────────── fonte do link na cadeia: só a linha do Dossiê principal que foi ao prompt FINAL ───────────────
describe("Correção do item 1 · origem do link (buildChainUnitRegistry)", () => {
  const turn = { tenantId: T1, propertyId: "p1" };
  const dossiers = (
    o: { tenantId?: string; propertyId?: string; audience?: string; id?: string } = {},
  ) =>
    ({
      primary: {
        role: "primary",
        tenantId: o.tenantId ?? T1,
        propertyId: o.propertyId ?? "p1",
        publicName: "Studio 102",
        availability: { status: "not_consulted" },
        entries: [
          {
            id: o.id ?? PRIMARY_LISTING_ENTRY,
            label: "Link do anúncio",
            value: ` ${PRIMARY_URL} `,
            audience: o.audience ?? "P",
          },
        ],
      },
      candidates: [],
    }) as unknown as ChainDossiers;
  const refs = [{ ref: "principal", propertyId: "p1", role: "primary" as const }];
  const build = (d: ChainDossiers, ids: string[]) =>
    buildChainUnitRegistry(
      turn as never,
      ctxOf({}),
      new Set(ids),
      refs,
      d,
      { status: "unavailable" } as never,
      undefined,
    ).registry;
  const linked = (r: ReturnType<typeof build>) => primaryOf(r as never).roomsId;

  it("registra só quando a linha foi ao prompt final; outra conta, outro imóvel, outra linha ou público G ⇒ nada", () => {
    expect(linked(build(dossiers(), [PRIMARY_REF]))).toBe(String(9_000_001));
    expect(linked(build(dossiers(), []))).toBeNull();
    expect(linked(build(dossiers({ tenantId: T2 }), [PRIMARY_REF]))).toBeNull();
    expect(linked(build(dossiers({ propertyId: "p9" }), [PRIMARY_REF]))).toBeNull();
    expect(linked(build(dossiers({ audience: "G" }), [PRIMARY_REF]))).toBeNull();
    expect(
      linked(build(dossiers({ id: "f:link_mapa_garagem" }), ["dos:principal:f:link_mapa_garagem"])),
    ).toBeNull();
  });
});

// ───────────────────────────── 9–10: cadeia real com Dossiê real ─────────────────────────────
describe("Correção do item 1 · cadeia real (runTurnChain) com o Dossiê real do principal", () => {
  const NOW = () => new Date("2026-11-03T12:00:00Z");
  const turn = () =>
    issue("turn", {
      ...TURN_FIELDS,
      propertyId: P1,
      tenantId: PT1,
      reservationId: null,
    }) as ValidatedTurn;
  async function loadPrimary(url: string | null): Promise<ChainDossiers> {
    const tables = portfolioTables();
    tables["properties"] = (tables["properties"] ?? []).map((p) =>
      p["id"] === P1 ? { ...p, airbnb_listing_url: url } : p,
    );
    const { db } = portfolioDb(tables);
    const primary = await fetchPropertyDossier(primaryDossierTarget(turn(), ["P", "G"]), {
      db,
      now: NOW,
      buildPlaybook: buildPlaybook as never,
    });
    return { primary, candidates: [] };
  }
  const ctxFor = (cal: Record<string, unknown>) => {
    const base = chainCtx({ phase: "inquiry", stay: null });
    return {
      ...base,
      guest: {
        ...base.guest,
        property: { ...base.guest.property, id: P1, tenantId: PT1, name: "AP01 - Flat Marcador1" },
        calendar: cal,
      },
    } as unknown as ConversationContext;
  };
  const run = async (o: {
    reply: string;
    strategy?: string;
    url: string | null;
    cal?: Record<string, unknown>;
    msg: string;
  }) => {
    const ds = await loadPrimary(o.url);
    const out = v6({
      strategy: o.strategy ?? "answer",
      reply: o.reply,
      groundedOn: o.url ? [PRIMARY_REF] : ["ctx:calendario_ocupacao"],
      intents: ["informational_query"],
    });
    const h = harness(out, {
      loadContext: async () => ctxFor(o.cal ?? calendar(P1)),
      loadHistory: async () => history(o.msg),
      loadDossiers: async () => ds,
    });
    const r = await runTurnChain({ turn: turn(), traceId: "item1" }, h.deps);
    return { r, h };
  };
  const ASK = "Oi! Pode me mandar o link do anúncio para eu ver as fotos?";
  const LINK = "https://www.airbnb.com.br/rooms/123456789";

  it("9) hóspede pede o link do próprio anúncio ⇒ a linha do Dossiê vai ao prompt e a resposta com o link passa", async () => {
    const { r, h } = await run({
      url: LINK,
      msg: ASK,
      reply: `Claro! Aqui está o anúncio com todas as fotos: ${LINK}`,
    });
    expect([...(h.calls.prompts[0]?.sourceIds ?? [])]).toContain(PRIMARY_REF);
    expect(r.kind).toBe("reply");
    expect(r.audit.semanticBlocks).toEqual([]);
    expect(r.audit.checks.units?.check?.primaryLinkShared).toBe(1);
    expect(JSON.stringify([r.audit, h.calls.logs])).not.toContain("123456789");
    // causa raiz: sem o link no cadastro (antes da correção, sempre), a mesma resposta é recusada
    const before = await run({
      url: null,
      msg: ASK,
      reply: `Claro! Aqui está o anúncio com todas as fotos: ${LINK}`,
    });
    expect(before.r.kind).toBe("refused");
    expect(before.r.audit.semanticBlocks).toContain("text_unit_link_mismatch");
  });

  it("10) modelo tenta oferecer: alternativa inventada e o próprio anúncio ocupado nas datas ⇒ recusados", async () => {
    const MSG = "Tem disponível de 7 a 8 de dezembro?";
    const alt = await run({
      url: LINK,
      msg: MSG,
      strategy: "suggest_alternatives",
      reply: `Nessas datas o imóvel está ocupado, mas tenho o Loft Azul livre de 7 a 8 de dezembro: ${rooms(5)}`,
    });
    expect(alt.r.kind).toBe("refused");
    expect(alt.r.audit.semanticBlocks.some((b) => b.startsWith("text_unit_"))).toBe(true);
    // alternativa usando o link do principal
    const borrowed = await run({
      url: LINK,
      msg: MSG,
      strategy: "suggest_alternatives",
      reply: `Nessas datas o imóvel está ocupado, mas tenho o Loft Azul livre de 7 a 8 de dezembro: ${LINK}`,
    });
    expect(borrowed.r.kind).toBe("refused");
    expect(borrowed.r.audit.semanticBlocks.some((b) => b.startsWith("text_unit_"))).toBe(true);
    // o próprio anúncio oferecido para datas ocupadas
    const own = await run({
      url: LINK,
      msg: MSG,
      reply: `Está disponível de 7 a 8 de dezembro, pode reservar: ${LINK}`,
    });
    expect(own.r.kind).toBe("refused");
    expect(own.r.audit.semanticBlocks).toContain("text_unit_not_offerable");
    if (own.r.kind === "refused") expect(own.r.blocked?.reply).toBeNull();
  });
});
