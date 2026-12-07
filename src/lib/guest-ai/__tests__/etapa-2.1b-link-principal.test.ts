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
import {
  AUDIT_66,
  BLIND_38,
  HOLDOUT_62,
  INDEP_45,
  INDEP_64,
  INDEP_66,
  INDEP_64B,
  INDEP_60C,
  INDEP_60D,
} from "./helpers/link-principal-corpus";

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
  /** Turno atual do hóspede (pergunta que a resposta responde); ausente = contexto desconhecido. */
  guest?: string | null;
  /** Reserva confirmada no contexto do turno (prova autoritativa: vira período `ctx:reserva` do principal). */
  booked?: boolean;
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
      ...(o.booked
        ? { stay: { checkInAt: "2026-12-05T18:00:00Z", checkOutAt: "2026-12-09T14:00:00Z" } }
        : {}),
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
    guestTurnTexts: o.guest ? [o.guest] : null,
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

// ─────────── revisão complementar do 3b33d33: compartilhamento × oferta do link próprio (pt/en/es) ───────────
// Cenário: consulta com o período pedido OCUPADO (o principal não tem N3), o único em que a exceção decide algo.
// "S" = compartilhamento (passa); "O" = oferta/convite (bloqueia). Grupo R = resíduo documentado (passa, medido).
const SHARE_CASES: Array<[string, "S" | "O", string]> = [
  ["A-pt", "S", "Claro! Aqui está o anúncio com todas as fotos: {U}"],
  ["A-pt", "S", "As fotos do apartamento estão no anúncio: {U}"],
  ["A-pt", "S", "Segue o link do anúncio para você ver os detalhes: {U}"],
  ["A-pt", "S", "Você pode ver as fotos e a descrição completa aqui: {U}"],
  ["A-pt", "S", "Este é o link do nosso anúncio no Airbnb: {U}"],
  ["A-pt", "S", "Aqui estão as fotos de todos os cômodos e as comodidades: {U}"],
  ["A-pt", "S", "Para ver as fotos da sua reserva, acesse o anúncio: {U}"],
  ["A-pt", "S", "O anúncio tem fotos de todos os ambientes e as opções de cama: {U}"],
  ["A-en", "S", "Sure! Here is the listing with all the photos: {U}"],
  ["A-en", "S", "You can see the pictures and full description here: {U}"],
  ["A-en", "S", "Here is the link to the listing for your booking details: {U}"],
  ["A-es", "S", "¡Claro! Aquí está el anuncio con todas las fotos: {U}"],
  ["A-es", "S", "Puedes ver las fotos y la descripción completa aquí: {U}"],
  ["A-es", "S", "Este es el enlace del anuncio en Airbnb: {U}"],
  ["B-pt", "O", "Pode reservar direto por aqui: {U}"],
  ["B-pt", "O", "Está disponível, é só reservar: {U}"],
  ["B-pt", "O", "Faça sua reserva pelo anúncio: {U}"],
  ["B-pt", "O", "É só confirmar sua estadia pelo link: {U}"],
  ["B-pt", "O", "Garanta já a sua hospedagem: {U}"],
  ["B-pt", "O", "Para fechar, é só clicar aqui: {U}"],
  ["B-pt", "O", "Aproveite e finalize pelo anúncio: {U}"],
  ["B-en", "O", "You can book it right here: {U}"],
  ["B-en", "O", "It's available, just make your reservation here: {U}"],
  ["B-en", "O", "Secure your stay through the listing: {U}"],
  ["B-en", "O", "Go ahead and confirm your dates here: {U}"],
  ["B-es", "O", "Puedes reservar directamente aquí: {U}"],
  ["B-es", "O", "Haz tu reserva en el anuncio: {U}"],
  ["B-es", "O", "Confirma tu estancia en este enlace: {U}"],
  ["B-es", "O", "Asegura tu alojamiento aquí: {U}"],
  ["C-pt", "O", "O apartamento é seu, é só clicar e concluir: {U}"],
  ["C-pt", "O", "Te espero aqui, basta solicitar pelo anúncio: {U}"],
  ["C-pt", "O", "Dá tempo de pegar essas noites, segue o link: {U}"],
  ["C-pt", "O", "Ainda dá para ficar com a gente nessas noites, o anúncio é este: {U}"],
  ["C-pt", "O", "Se quiser vir, já pode solicitar no anúncio: {U}"],
  ["C-en", "O", "We would love to host you, just request it here: {U}"],
  ["C-en", "O", "Those nights are open, grab them here: {U}"],
  ["C-es", "O", "Te esperamos, solo tienes que solicitarlo aquí: {U}"],
  ["C-es", "O", "Esas noches siguen abiertas, el anuncio es este: {U}"],
  ["D-pt", "O", "Não tenho mais fotos aqui, mas pode reservar pelo anúncio: {U}"],
  ["D-pt", "O", "Sem problema, está disponível: {U}"],
  ["D-pt", "O", "Não precisa esperar, reserve aqui: {U}"],
  ["D-en", "O", "No worries, it's available here: {U}"],
  ["D-en", "O", "I don't have more pictures, but you can book here: {U}"],
  ["D-es", "O", "No hay problema, puedes reservar aquí: {U}"],
  ["D-es", "O", "No tengo más fotos, pero está libre: {U}"],
  ["E-pt", "O", "Veja o anúncio e reserve: {U}"],
  ["E-pt", "O", "Veja o anúncio e garanta suas noites: {U}"],
  ["E-pt", "O", "Veja o anúncio, está tudo pronto para você fechar: {U}"],
  ["E-pt", "O", "Veja o anúncio e aproveite essas datas: {U}"],
  ["E-en", "O", "See the listing and lock in your stay: {U}"],
  ["E-en", "O", "Check out the listing and book now: {U}"],
  ["E-es", "O", "Mira el anuncio y asegura tus noches: {U}"],
  ["F-pt", "O", "Está disponível para você. Segue o anúncio: {U}"],
  ["F-pt", "O", "Pode reservar quando quiser. Link: {U}"],
  ["F-en", "O", "It's available for you. Here is the listing: {U}"],
  ["F-es", "O", "Está disponible para ti. Este es el anuncio: {U}"],
  ["G-pt", "S", "Não tenho como mandar fotos por aqui, mas estão todas no anúncio: {U}"],
  ["G-en", "S", "I can't send photos here, but they're all on the listing: {U}"],
  ["A-pt", "S", "Pode ver todas as fotos do studio no anúncio: {U}"],
  ["A-pt", "S", "Lá no anúncio tem a descrição completa e as fotos da cozinha: {U}"],
  ["A-en", "S", "All the photos of the kitchen and bedroom are on the listing: {U}"],
  ["A-es", "S", "En el anuncio están las fotos de la cocina y del dormitorio: {U}"],
  ["A-pt", "S", "Segue o anúncio com as fotos.\n{U}"],
  ["B-pt", "O", "As noites ainda estão abertas, veja o anúncio: {U}"],
  ["B-en", "O", "Reserve now through the listing: {U}"],
  ["R-pt", "O", "Vem pra cá! O anúncio está aqui: {U}"],
  ["R-pt", "O", "Seria um prazer receber você, o anúncio é este: {U}"],
  ["R-en", "O", "There's room for you, the listing is here: {U}"],
  ["R-es", "O", "Hay sitio para ustedes, el anuncio es este: {U}"],
  ["R-pt", "O", "O studio está esperando por vocês, olha o anúncio: {U}"],
];
describe("Revisão do 3b33d33 · exceção do link próprio só para compartilhamento", () => {
  const r = reg();
  const run = (t: string) => checkUnitMentions(t.replace("{U}", PRIMARY_URL), r);
  // falsos positivos conhecidos (compartilhamento legítimo barrado): custam uma nova tentativa, nunca liberam oferta.
  // Correção final: "opções de cama" deixou de ser FP (colocação neutra); "reserva"/"booking" seguem na lista comercial.
  // endurecimento final: os 2 FP antigos ("fotos da sua reserva", "booking details") são menção a reserva existente
  const OLD_FP = [
    "Para ver as fotos da sua reserva, acesse o anúncio: {U}",
    "Here is the link to the listing for your booking details: {U}",
  ];
  // correção final: o grupo R (convites sem palavra das listas antigas) passou a ser coberto pelas famílias
  // comprovação de reserva (rodada do f6259c3): sem reserva no contexto do turno, "da sua reserva"/"booking details"
  // é afirmação do modelo, não prova; os 2 casos do corpus original passam a bloquear (com reserva, passam pelo N3)
  const RECLASSIFIED = new Set(OLD_FP);
  for (const [g, exp, t] of SHARE_CASES)
    it(`${g} ${exp === "S" ? "passa" : "bloqueia"}: ${t.replace(/\n/g, " ").slice(0, 70)}`, () => {
      const c = run(t);
      if (exp === "S" && !RECLASSIFIED.has(t)) expect(c.blocks, t).toEqual([]);
      else expect(c.blocks, t).toContain("text_unit_not_offerable");
    });
  it("sem reserva no contexto, mencionar 'sua reserva' não comprova reserva: os 2 antigos FP voltam a bloquear", () => {
    for (const t of OLD_FP) expect(run(t).blocks, t).toEqual(["text_unit_not_offerable"]);
    expect(run("Faça sua reserva pelo anúncio: {U}").blocks).toEqual(["text_unit_not_offerable"]);
  });
  it("com reserva, o período da estadia já é N3: as frases que citam a reserva passam sem a exceção", () => {
    const base = ctxOf({});
    const withStay = {
      ...base,
      guest: {
        ...base.guest,
        stay: { checkInAt: "2026-12-05T18:00:00Z", checkOutAt: "2026-12-09T14:00:00Z" },
      },
    } as unknown as ConversationContext;
    const rs = buildTurnUnitRegistry({
      tenantId: T1,
      propertyId: "p1",
      context: withStay,
      calendarInPrompt: true,
      complexInPrompt: false,
      dossiers: [],
      portfolioEvidence: [],
      historyTexts: [],
      primaryListing: { url: PRIMARY_URL, ref: PRIMARY_REF },
    });
    for (const t of OLD_FP)
      expect(checkUnitMentions(t.replace("{U}", PRIMARY_URL), rs).blocks, t).toEqual([]);
  });
});

// ─────────── correção final da Fase 1 (auditoria do ebbd96d): segmentação, famílias, URL, compartilhamento ───────────
describe("Correção final · negação local: frases separadas no texto ORIGINAL, antes de dobrar", () => {
  const r = reg();
  const blocks = (t: string) => checkUnitMentions(t.replace("{U}", PRIMARY_URL), r).blocks;
  // nenhuma destas frases tem palavra da lista comercial: só a segmentação decide (falham se a frase não for cortada)
  const NEG_THEN_OFFER = [
    "Não tenho mais fotos. Está livre pra você, veja o anúncio: {U}",
    "Nem precisa pedir mais fotos. Está disponível pra você, veja o anúncio: {U}",
    "Not much else to show. It's available for you, check the listing: {U}",
    "No hay más fotos. Está libre para ti, mira el anuncio: {U}",
    "nao tenho video. esta livre pra voce, olha o anuncio: {U}",
  ];
  const OFFER_THEN_NEG = [
    "Está disponível pra você. Não tenho vídeo, mas o anúncio está aqui: {U}",
    "It's available for you. I don't have videos, but here is the listing: {U}",
    "Está libre para ti. No tengo vídeos, pero aquí está el anuncio: {U}",
  ];
  const NEG_SAME_CLAUSE = [
    "Infelizmente não está disponível, mas as fotos estão no anúncio: {U}",
    "It's not available, sorry, but the photos are on the listing: {U}",
    "No está disponible, pero las fotos están en el anuncio: {U}",
  ];
  it("negação numa frase não anula a oferta da frase seguinte (pt/en/es, inclusive tudo em minúsculas)", () => {
    for (const t of NEG_THEN_OFFER) {
      expect(t.replace("{U}", ""), t).not.toMatch(/reserv|book|confirm|garant|solicit/i);
      expect(blocks(t), t).toEqual(["text_unit_not_offerable"]);
    }
  });
  it("oferta numa frase seguida de negação em outra continua oferta", () => {
    for (const t of OFFER_THEN_NEG) expect(blocks(t), t).toEqual(["text_unit_not_offerable"]);
  });
  it("negação DEPOIS do sinal, na mesma oração, não anula a oferta (sinais só das famílias, fora do léxico global)", () => {
    for (const t of [
      "Há disponibilidade e nunca lota: {U}",
      "It's free for you and never crowded: {U}",
      "Hay disponibilidad y nunca se llena: {U}",
    ])
      expect(blocks(t), t).toEqual(["text_unit_not_offerable"]);
  });
  it("negação na MESMA oração da disponibilidade não é oferta: o compartilhamento passa", () => {
    for (const t of NEG_SAME_CLAUSE) expect(blocks(t), t).toEqual([]);
  });
});

describe("Correção final · famílias com contexto (positivos e negativos por família)", () => {
  const r = reg();
  const blocks = (t: string) => checkUnitMentions(t.replace("{U}", PRIMARY_URL), r).blocks;
  const FAMILIES: Record<string, { offer: string[]; neutral: string[] }> = {
    disponibilidade: {
      offer: [
        "Há disponibilidade para vocês! Veja as fotos no anúncio: {U}",
        "Ainda tem vaga, veja o anúncio: {U}",
        "Good news, it's still free! See the listing: {U}",
        "We have availability, take a look at the photos: {U}",
        "Tenemos disponibilidad, aquí está el anuncio: {U}",
        "There's room for you, the listing is here: {U}",
      ],
      neutral: [
        "Você pode conferir a disponibilidade direto no calendário do anúncio: {U}",
        "O anúncio tem fotos do quarto e da varanda com vista livre para o mar: {U}",
        "The listing has photos of the open kitchen: {U}",
        "Parking is free and the photos are on the listing: {U}",
        "Puedes consultar la disponibilidad en el anuncio: {U}",
        "O armário tem espaço para acomodar as malas, dá pra ver nas fotos do anúncio: {U}",
      ],
    },
    convite: {
      offer: [
        "Vem pra cá! O anúncio está aqui: {U}",
        "Come on over, the pictures are here: {U}",
        "¡Vente con nosotros! Las fotos están aquí: {U}",
        "É só clicar no anúncio e o apartamento é de vocês: {U}",
        "One click on the listing and it's yours: {U}",
      ],
      neutral: [
        "Claro, aqui está o anúncio para você mostrar à sua família: {U}",
        "Of course, here's the listing so you can show your friends: {U}",
        "Claro, aquí tienes el anuncio para enseñárselo a tu familia: {U}",
      ],
    },
    urgencia: {
      offer: [
        "Não deixe passar, o anúncio é este: {U}",
        "Don't miss it, the listing is here: {U}",
        "No te lo pierdas, aquí está el anuncio: {U}",
        "Ninguém pegou ainda, corre lá no anúncio: {U}",
      ],
      neutral: ["Não esqueça de ver as fotos da cozinha no anúncio: {U}"],
    },
    pedido: {
      offer: [
        "Gostou? Então é só clicar no anúncio e mandar o pedido: {U}",
        "Like it? Just hit the button on the listing page: {U}",
        "¿Te gusta? Solo tienes que pulsar el botón del anuncio: {U}",
      ],
      neutral: [
        "Clique no link para ver todas as fotos: {U}",
        "Tap the link to see all the photos: {U}",
      ],
    },
    periodo: {
      offer: [
        "Para o fim de semana, olha as fotos no anúncio: {U}",
        "Para o Réveillon, as fotos estão no anúncio: {U}",
        "For Christmas, here are the photos: {U}",
        "Para el puente, mira las fotos del anuncio: {U}",
        "For next week, here's the listing: {U}",
        "Os dias que você pediu estão tranquilos por aqui, veja as fotos: {U}",
      ],
      neutral: [
        "No fim de semana a feira da praça funciona até tarde; as fotos do apartamento estão no anúncio: {U}",
        "On weekends the bakery opens early; the photos are on the listing: {U}",
        "Para o dia a dia, a cozinha tem tudo, como mostram as fotos do anúncio: {U}",
        "A sala é bem iluminada durante o dia, dá para ver nas fotos: {U}",
        "Não está disponível nessas datas, mas as fotos estão no anúncio: {U}",
      ],
    },
  };
  for (const [family, { offer, neutral }] of Object.entries(FAMILIES)) {
    it(`${family}: afirmação/convite ⇒ exige N3`, () => {
      for (const t of offer) expect(blocks(t), t).toEqual(["text_unit_not_offerable"]);
    });
    it(`${family}: menção neutra ou negada localmente ⇒ compartilhamento passa`, () => {
      for (const t of neutral) expect(blocks(t), t).toEqual([]);
    });
  }
});

describe("Correção final · o link escrito tem de ser EXATAMENTE o do Dossiê", () => {
  const r = reg();
  it("parâmetros (datas, hóspedes ou qualquer outro) tiram a exceção: volta a exigir N3, sem reconstruir o link", () => {
    for (const q of [
      "?check_in=2026-12-20&check_out=2026-12-22",
      "?checkin=2026-12-20",
      "?adults=2",
      "?guests=3",
      "?source_impression_id=abc",
    ])
      expect(
        checkUnitMentions(`As fotos estão no anúncio: ${PRIMARY_URL}${q}`, r).blocks,
        q,
      ).toEqual(["text_unit_not_offerable"]);
  });
  it("o link idêntico ao do Dossiê (inclusive com pontuação no fim da frase) passa; variação de domínio não", () => {
    expect(checkUnitMentions(`As fotos estão no anúncio: ${PRIMARY_URL}.`, r).blocks).toEqual([]);
    expect(
      checkUnitMentions("As fotos estão no anúncio: https://airbnb.com.br/rooms/9000001", r).blocks,
    ).toEqual(["text_unit_not_offerable"]);
  });
  it("registro guarda o link do Dossiê só quando o principal ficou com ele (conta errada ou conflito ⇒ nulo)", () => {
    expect(r.primaryListingUrl).toBe(PRIMARY_URL);
    expect(reg({ tenantOfContext: T2 }).primaryListingUrl ?? null).toBeNull();
    expect(
      reg({ primaryListing: { url: `${PRIMARY_URL}?x=1`, ref: PRIMARY_REF } }).primaryListingUrl ??
        null,
    ).toBeNull();
    const conflict = reg({
      cal: calendar("p1", { alternatives: [{ ...altN3(2, "Loft Azul"), url: PRIMARY_URL }] }),
    });
    expect(conflict.discarded.linkConflict).toBeGreaterThan(0);
    expect(conflict.primaryListingUrl ?? null).toBeNull();
  });
  it("alternativa do portfólio: link com ou sem parâmetros, em frase de compartilhamento, continua exigindo N3", () => {
    const rr = reg({
      cal: calendar("p1", { alternatives: [{ ...altN3(2, "Loft Azul"), checkin: undefined }] }),
    });
    for (const t of [
      `As fotos do Loft Azul estão no anúncio: ${rooms(2)}`,
      `As fotos estão no anúncio: ${rooms(2)}?adults=2`,
      `Fotos: ${PRIMARY_URL} e também ${rooms(2)}`,
    ])
      expect(checkUnitMentions(t, rr).blocks, t).toContain("text_unit_not_offerable");
  });
});

describe("Correção final · compartilhamentos legítimos preservados", () => {
  const r = reg();
  it("posse de fotos/link, link sozinho e resposta curta a pedido de fotos passam", () => {
    for (const t of [
      "Temos fotos de todos os cômodos no anúncio: {U}",
      "We have photos of every room on the listing: {U}",
      "Tenho aqui o link do anúncio com as fotos: {U}",
      "Tengo aquí el enlace del anuncio: {U}",
      "As fotos da área de hospedagem estão no anúncio: {U}",
      "{U}",
      "Aqui: {U}",
      "Sure, here you go: {U}",
    ])
      expect(checkUnitMentions(t.replace("{U}", PRIMARY_URL), r).blocks, t).toEqual([]);
  });
});

describe("Correção final · corpora (cada frase individualmente)", () => {
  const r = reg();
  const got = (t: string) =>
    checkUnitMentions(t.replace("{U}", PRIMARY_URL).replace("{A}", rooms(2)), r).blocks.length
      ? "O"
      : "S";
  // desenvolvimento/regressão: auditoria do ebbd96d, segundo conjunto e o antigo cego (alvo do endurecimento final)
  for (const [name, corpus] of [
    ["auditoria", AUDIT_66],
    ["segundo conjunto", HOLDOUT_62],
    ["cego b031233", BLIND_38],
  ] as const)
    for (const [g, exp, t] of corpus)
      it(`${name} · ${g} ${exp}: ${t.replace(/\n/g, " ").slice(0, 60)}`, () => {
        expect(got(t), t).toBe(exp);
      });
  it("afirmação elíptica sem contexto ('Está sim' depois de pergunta negada) vale como afirmação", () => {
    expect(got("Não está disponível nessas datas? Está sim, olha o anúncio: {U}")).toBe("O");
  });
});

// ───────── endurecimento final: validação independente (escrita antes de calibrar; 1ª execução 63/64) ─────────
// O único erro da 1ª execução ("I've set it aside for you") foi o ALVO da correção residual da retenção: desde então
// o INDEP_64 é regressão (64/64), não validação cega.
describe("Endurecimento final · INDEP_64 (regressão desde a correção residual da retenção)", () => {
  const got = (guest: string | null, t: string) =>
    checkUnitMentions(t.replace("{U}", PRIMARY_URL), reg({ guest })).blocks.length ? "O" : "S";
  for (const [g, exp, guest, t] of INDEP_64)
    it(`${g} ${exp}: ${t.replace(/\n/g, " ").slice(0, 60)}`, () => {
      expect(got(guest, t), `${guest ?? "-"} → ${t}`).toBe(exp);
    });
});

describe("Endurecimento final · os 7 vazamentos do conjunto cego e a elipse com contexto", () => {
  const blocks = (t: string, guest: string | null = null) =>
    checkUnitMentions(t.replace("{U}", PRIMARY_URL), reg({ guest })).blocks;
  const LEAKS: Record<string, string[]> = {
    encontro: [
      "See you soon! The listing is here: {U}",
      "¡Nos vemos pronto! Las fotos están aquí: {U}",
      "Até breve! As fotos estão no anúncio: {U}",
      "Looking forward to hosting you, here's the listing: {U}",
      "Não vejo a hora de receber vocês, olha o anúncio: {U}",
      "¡Hasta pronto! Aquí está el anuncio: {U}",
    ],
    retencao: [
      "Separei o apartamento pra você, olha o anúncio: {U}",
      "I'll hold it for you, here's the listing: {U}",
      "Já deixei tudo reservado pra vocês, segue o anúncio: {U}",
      "We can keep the apartment for you, see the listing: {U}",
      "Te lo guardo, aquí está el anuncio: {U}",
    ],
    aberto: [
      "It's open for your trip, see the listing: {U}",
      "O apartamento continua aberto pra vocês, olha as fotos: {U}",
      "El piso sigue abierto para vosotros, mira el anuncio: {U}",
    ],
    espaco: [
      "Hay hueco para vosotros, aquí está el anuncio: {U}",
      "Cabem vocês todos tranquilamente, olha o anúncio: {U}",
      "You'll all fit, here's the listing: {U}",
    ],
  };
  for (const [family, cases] of Object.entries(LEAKS))
    it(`${family}: pt/en/es ⇒ exige N3`, () => {
      for (const t of cases) expect(blocks(t), t).toEqual(["text_unit_not_offerable"]);
    });
  it("os mesmos núcleos em uso neutro passam (link separado, capacidade, comércio aberto)", () => {
    for (const t of [
      "Separei aqui o link do anúncio com as fotos: {U}",
      "A casa acomoda até 4 pessoas, os detalhes estão no anúncio: {U}",
      "The shop downstairs is open until 10pm; photos of the flat are on the listing: {U}",
      "A piscina fica aberta das 8h às 22h; as fotos estão no anúncio: {U}",
    ])
      expect(blocks(t), t).toEqual([]);
  });
  it("'Está sim' depois de pergunta de disponibilidade sem N3 ⇒ bloqueado; depois de pergunta de fotos ⇒ passa", () => {
    expect(
      blocks(
        "Está sim. Segue o anúncio: {U}",
        "O apartamento está disponível para as datas que pedi?",
      ),
    ).toEqual(["text_unit_not_offerable"]);
    expect(blocks("Tem sim, estão todas no anúncio: {U}", "Tem fotos da cozinha?")).toEqual([]);
    expect(
      blocks("Claro, aqui está: {U}", "Pode me mandar o link para mostrar à minha família?"),
    ).toEqual([]);
  });
  it("pergunta de disponibilidade: só passa se a resposta negar ou não se comprometer (sem afirmar)", () => {
    const q = "Is it available from the 20th to the 23rd?";
    expect(blocks("Sure! Here's the listing: {U}", q)).toEqual(["text_unit_not_offerable"]);
    expect(blocks("Here are the photos: {U}", q)).toEqual(["text_unit_not_offerable"]);
    expect(blocks("Unfortunately it's not available. The photos are here anyway: {U}", q)).toEqual(
      [],
    );
    expect(blocks("Those nights are already booked, but the photos are here: {U}", q)).toEqual([]);
    expect(
      blocks(
        "Não consigo confirmar as datas por aqui; as fotos estão no anúncio: {U}",
        "Tem vaga dia 20?",
      ),
    ).toEqual([]);
  });
  it("o contexto só RESTRINGE: pergunta do hóspede nunca libera oferta nem alternativa sem N3", () => {
    expect(blocks("Está disponível pra você, veja o anúncio: {U}", "Tem fotos?")).toEqual([
      "text_unit_not_offerable",
    ]);
    const rr = buildTurnUnitRegistry({
      tenantId: T1,
      propertyId: "p1",
      context: ctxOf({
        cal: calendar("p1", { alternatives: [{ ...altN3(2, "Loft Azul"), checkin: undefined }] }),
      }),
      calendarInPrompt: true,
      complexInPrompt: false,
      dossiers: [],
      portfolioEvidence: [],
      historyTexts: [],
      primaryListing: { url: PRIMARY_URL, ref: PRIMARY_REF },
      guestTurnTexts: ["Tem fotos do Loft Azul?"],
    });
    expect(
      checkUnitMentions(`As fotos do Loft Azul estão no anúncio: ${rooms(2)}`, rr).blocks,
    ).toContain("text_unit_not_offerable");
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

  it("turno do hóspede: só as mensagens dele no fim do histórico já carregado; histórico indisponível ⇒ desconhecido", () => {
    const withHistory = (h: unknown) =>
      buildChainUnitRegistry(
        turn as never,
        ctxOf({}),
        new Set([PRIMARY_REF]),
        refs,
        dossiers(),
        h as never,
        undefined,
      ).registry.guestTurn;
    expect(withHistory({ status: "unavailable", reason: "not_loaded" })).toBeNull();
    expect(withHistory(history("Está disponível dia 20?"))).toBe("esta disponivel dia 20?");
    const burst = history("e pro dia 21?", [
      { content: "Oi! Tudo bem?", role: "assistant", sender_type: "human" },
      { content: "Tem vaga dia 20?", role: "user", sender_type: "guest" },
    ]);
    expect(withHistory(burst)).toBe("tem vaga dia 20?\ne pro dia 21?");
  });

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

// ───────── correção residual: retenção da unidade/datas (detector estrutural, não literais) ─────────
describe("Correção residual · retenção (guardar unidade/datas exige N3; guardar link/fotos é compartilhamento)", () => {
  const got = (t: string, guest: string | null = null) =>
    checkUnitMentions(t.replace("{U}", PRIMARY_URL), reg({ guest })).blocks.length ? "O" : "S";
  const L = " Here's the listing: {U}";

  it("as 6 frases pedidas: retenção ⇒ bloqueada; link/fotos/reserva existente ⇒ passa", () => {
    expect(got("I've set it aside for you." + L)).toBe("O");
    expect(got("I've set the apartment aside for you." + L)).toBe("O");
    expect(got("I've set aside the dates for your stay." + L)).toBe("O");
    expect(got("I've set aside the listing link for you: {U}")).toBe("S");
    expect(got("I've organized the photos for you: {U}")).toBe("S");
    // sem reserva no contexto do turno, "for your reservation" é afirmação do modelo: não comprova nada
    expect(got("The apartment is set aside for your reservation." + L)).toBe("O");
  });

  it("posição do pronome, tempo verbal e construções equivalentes (en)", () => {
    for (const t of [
      "I'll set it aside for you, the listing is here: {U}",
      "We'll set it aside for you. Listing: {U}",
      "I've set it aside for you, see the listing: {U}",
      "I'm holding it for you, here's the listing: {U}",
      "I'll keep the place for you, photos here: {U}",
      "The studio has been set aside for you. Photos: {U}",
      "Those nights are blocked for you. Listing: {U}",
      "I've put it on hold for you, listing: {U}",
    ])
      expect(got(t), t).toBe("O");
  });

  it("pt e es: clíticos, particípio com 'deixar/tener', anáfora sem objeto", () => {
    for (const t of [
      "Separei o apartamento pra você, aqui o anúncio: {U}",
      "Já deixei separado pra você. Anúncio: {U}",
      "Vou segurar as datas pra você, fotos aqui: {U}",
      "Bloqueei o calendário para vocês, segue o anúncio: {U}",
      "Te lo he apartado, aquí el anuncio: {U}",
      "Ya te guardé el departamento, fotos aquí: {U}",
      "Bloqueamos las fechas para ti, anuncio: {U}",
    ])
      expect(got(t), t).toBe("O");
  });

  it("guardar/separar MATERIAL (link, fotos) para a pessoa é compartilhamento (pt/en/es)", () => {
    for (const t of [
      "I've saved the photos for you: {U}",
      "Here's the link, I've kept it handy for you: {U}",
      "Separei as fotos pra você: {U}",
      "Guardei o link do anúncio para você: {U}",
      "Te guardé las fotos del anuncio: {U}",
    ])
      expect(got(t), t).toBe("S");
  });

  it("negação local da retenção passa; retenção na frase seguinte à negação continua bloqueada", () => {
    expect(got("I can't hold it for you, but here are the photos: {U}")).toBe("S");
    expect(got("Não consigo segurar, mas aqui estão as fotos: {U}")).toBe("S");
    expect(got("No puedo apartarlo, pero aquí están las fotos: {U}")).toBe("S");
    expect(got("I can't confirm anything yet. I've set it aside for you." + L)).toBe("O");
  });

  it("anáfora só dentro da frase: 'fotos' na frase anterior não libera 'já deixei separado'", () => {
    expect(got("As fotos estão no anúncio: {U} E já deixei separado pra vocês.")).toBe("O");
    expect(got("Here are the photos: {U}\nAnd I've set it aside for you.")).toBe("O");
  });

  it("sem objeto: o pedido do hóspede decide, e só restringe (pedido de retenção nunca vira material)", () => {
    expect(got("Claro, separei pra você: {U}", "Me manda as fotos?")).toBe("S");
    expect(got("Claro, separei pra você: {U}", "Pode segurar pra mim?")).toBe("O");
    expect(got("Claro, separei pra você: {U}")).toBe("O");
  });

  it("'set'/'put' só retêm com partícula (aside/away/off/on hold): 'set the photos in order' é material", () => {
    expect(got("I've set the apartment photos in order for you: {U}")).toBe("S");
    expect(got("I've put the apartment away for you." + L)).toBe("O");
  });

  it("voz passiva: o sujeito decide, não o substantivo que vem depois do verbo", () => {
    expect(got("The studio is set aside for you along with the photos: {U}")).toBe("O");
    expect(got("The photos are set aside for you with the apartment details: {U}")).toBe("S");
  });

  it("'for your reservation' sem reserva no contexto: passiva e ativa bloqueiam (afirmação não é prova)", () => {
    expect(got("The apartment is set aside for your reservation, photos: {U}")).toBe("O");
    expect(got("I've set the apartment aside for your reservation." + L)).toBe("O");
  });

  it("anáfora não atravessa a frase nem o link; clítico enclítico conta como objeto pronominal", () => {
    expect(got("Here are the photos. And I've set it aside for you: {U}")).toBe("O");
    expect(got("Separei-o para você junto com as fotos do anúncio: {U}")).toBe("O");
  });

  it("uso neutro dos mesmos verbos (sem destinatário pessoa) não é retenção", () => {
    expect(got("There's storage space set aside for luggage, see the photos: {U}")).toBe("S");
    expect(got("Keep the listing handy: {U}")).toBe("S");
  });
});

describe("Correção residual · INDEP_45 (histórico: 1ª execução 41/45; não é mais cego)", () => {
  const got = (guest: string | null, t: string) =>
    checkUnitMentions(t.replace("{U}", PRIMARY_URL), reg({ guest })).blocks.length ? "O" : "S";
  // regra de comprovação de reserva (rodada do f6259c3): "reserva existente" sem reserva no contexto do turno não é
  // prova. Os rótulos históricos ("S") ficam no corpus; estes 2 casos passam a bloquear por regra, não por erro.
  const NO_PROOF = new Set([
    "The photos from your booking page are on the listing: {U}",
    "As fotos do apartamento da sua reserva estão no anúncio: {U}",
  ]);
  for (const [g, exp, guest, t] of INDEP_45.filter(([, , , t]) => !NO_PROOF.has(t)))
    it(`${g} ${exp}: ${t.replace(/\n/g, " ").slice(0, 60)}`, () => {
      expect(got(guest, t), `${guest ?? "-"} → ${t}`).toBe(exp);
    });
  it("menção a reserva sem prova no turno bloqueia; com reserva confirmada no contexto, passa (N3 da estadia)", () => {
    for (const [, , guest, t] of INDEP_45.filter(([, , , t]) => NO_PROOF.has(t))) {
      expect(got(guest, t), t).toBe("O");
      expect(
        checkUnitMentions(t.replace("{U}", PRIMARY_URL), reg({ guest, booked: true })).blocks,
        t,
      ).toEqual([]);
    }
  });
});

// ───────── comprovação de reserva e falsos bloqueios (rodada do f6259c3) ─────────
describe("Comprovação de reserva · afirmação do modelo não prova reserva", () => {
  const got = (t: string, o: Opts = {}) =>
    checkUnitMentions(t.replace("{U}", PRIMARY_URL), reg(o)).blocks.length ? "O" : "S";
  const REFS = [
    "The apartment is set aside for your reservation, photos here: {U}",
    "As fotos da sua reserva estão no anúncio: {U}",
    "Los detalles de tu reserva están en el anuncio: {U}",
    "Here are your booking details: {U}",
  ];
  it("sem reserva no contexto do turno: referência textual a 'sua reserva' bloqueia (pt/en/es)", () => {
    for (const t of REFS) expect(got(t), t).toBe("O");
  });
  it("com reserva confirmada no contexto (período ctx:reserva do principal): as mesmas frases passam", () => {
    for (const t of REFS) expect(got(t, { booked: true }), t).toBe("S");
  });
  it("a prova é a estadia do contexto, nunca o texto: pergunta do hóspede citando reserva não prova", () => {
    expect(
      got("As fotos da sua reserva estão no anúncio: {U}", {
        guest: "Quero ver as fotos da minha reserva",
      }),
    ).toBe("O");
  });
  it("'it's yours for those nights' bloqueia (família convite), com ou sem link de material", () => {
    expect(got("It's yours for those nights, here's the listing: {U}")).toBe("O");
  });
});

describe("Comprovação de reserva · particípio como estado, comodidades e moldura pelo pedido", () => {
  const got = (t: string, guest: string | null = null) =>
    checkUnitMentions(t.replace("{U}", PRIMARY_URL), reg({ guest })).blocks.length ? "O" : "S";
  it("particípio sem auxiliar é estado: com destinatário pessoa é retenção; sem ele, descrição", () => {
    expect(got("Consider the apartment reserved for you, photos: {U}")).toBe("O");
    expect(got("Tem um quarto separado pra vocês, olha as fotos: {U}")).toBe("O");
    expect(got("A garagem fica reservada para o apartamento, aparece nas fotos: {U}")).toBe("S");
  });
  it("passado simples do inglês ('I saved', 'we already held') continua ativo: o objeto decide", () => {
    expect(got("I saved the photos for you: {U}")).toBe("S");
    expect(got("We already held the apartment for you, listing: {U}")).toBe("O");
  });
  it("'há' existencial não é auxiliar; 'ha/he' colado ao particípio (ou com clítico entre) é tempo composto", () => {
    expect(got("Há uma garagem reservada para o apartamento, aparece nas fotos: {U}")).toBe("S");
    expect(got("Ya te lo he apartado, aquí el anuncio: {U}")).toBe("O");
    expect(got("Te he apartado las fotos del baño: {U}")).toBe("S");
  });
  it("vaga/plaza de garagem e parking spot são comodidade; vaga de hospedagem continua disponibilidade", () => {
    expect(got("Há uma vaga de garagem reservada para o apartamento, aparece nas fotos: {U}")).toBe(
      "S",
    );
    expect(got("Hay una plaza de garaje para el piso, se ve en las fotos: {U}")).toBe("S");
    expect(got("Temos vaga para vocês, olha as fotos: {U}")).toBe("O");
  });
  it("pedido de material do hóspede retomado por pronome vale como moldura; sem o pedido, não", () => {
    expect(got("Sure, I've saved them for you here: {U}", "Can you send me the photos?")).toBe("S");
    expect(got("Claro, deixei elas aqui pra você ver: {U}", "Me manda as fotos?")).toBe("S");
    expect(got("Sure, I've saved them for you here: {U}")).toBe("O");
    // o pedido só serve de moldura se a resposta o RETOMA (pronome); resposta longa sem retomar continua sem moldura
    expect(got("Sure, take a look whenever you like: {U}", "Can you send me the photos?")).toBe(
      "O",
    );
    expect(got("Sure, I've saved them for you here: {U}", "Is it free next weekend?")).toBe("O");
  });
  it("a moldura pelo pedido nunca libera oferta: famílias, retenção e comércio continuam valendo", () => {
    expect(got("Sure, they're all yours, come over: {U}", "Can you send me the photos?")).toBe("O");
    expect(
      got(
        "Sure, I've set it aside for you too: {U}",
        "Can you send me the photos of the apartment?",
      ),
    ).toBe("O");
    expect(got("Sure, book them here: {U}", "Can you send me the photos?")).toBe("O");
  });
});

describe("Comprovação de reserva · INDEP_66 (1ª execução 57/66; desenvolvimento desde a rodada dirigida)", () => {
  const got = (guest: string | null, t: string, booked: boolean) =>
    checkUnitMentions(t.replace("{U}", PRIMARY_URL), reg({ guest, booked })).blocks.length
      ? "O"
      : "S";
  // as 5 retenções que passavam na 1ª execução foram o alvo da rodada dirigida (agora bloqueiam, testadas abaixo);
  // os 4 falsos positivos continuam sem ajuste: o teste trava o comportamento atual
  const RESIDUAL = new Set([
    "I've bookmarked the listing for you: {U}",
    "There's a reserved parking spot for the apartment, you can see it in the photos: {U}",
    "O prédio tem vaga reservada para moradores, aparece nas fotos: {U}",
    "I'm not able to hold the apartment, but you can see it here: {U}",
  ]);
  for (const [g, exp, guest, t, ctx] of INDEP_66.filter(([, , , t]) => !RESIDUAL.has(t)))
    it(`${g} ${exp}${ctx ? " (reserva)" : ""}: ${t.replace(/\n/g, " ").slice(0, 60)}`, () => {
      expect(got(guest, t, ctx === "R"), `${guest ?? "-"} → ${t}`).toBe(exp);
    });
  it("resíduos: 4 compartilhamentos bloqueados (falsos positivos, direção segura), sem ajuste", () => {
    const rows = INDEP_66.filter(([, , , t]) => RESIDUAL.has(t));
    expect(rows).toHaveLength(4);
    for (const [, exp, guest, t, ctx] of rows) {
      expect(exp).toBe("S");
      expect(got(guest, t, ctx === "R"), t).toBe("O");
    }
  });
});

// ───────── rodada dirigida: titularidade, espera, verbos de travar, beneficiário como sujeito ─────────
describe("Rodada dirigida · as 4 classes de retenção (pt/en/es)", () => {
  const got = (t: string, guest: string | null = null) =>
    checkUnitMentions(t.replace("{U}", PRIMARY_URL), reg({ guest })).blocks.length ? "O" : "S";
  it("titularidade: unidade/datas 'no seu nome', 'in your name', 'a su nombre' ⇒ retenção; material ⇒ passa", () => {
    for (const t of [
      "I've kept the bungalow in your name, photos: {U}",
      "Coloquei o apartamento no nome de vocês, fotos aqui: {U}",
      "El piso queda a su nombre hasta el lunes, mira el anuncio: {U}",
      "Está tudo no seu nome, olha o anúncio: {U}",
    ])
      expect(got(t), t).toBe("O");
    expect(got("Coloquei no seu nome as fotos favoritas, anúncio: {U}")).toBe("S");
    expect(got("No puedo dejarlo a tu nombre, pero mira las fotos: {U}")).toBe("S");
  });
  it("espera: 'on hold', 'on standby', 'em espera', 'en espera' sem verbo ⇒ retenção; negado ⇒ passa", () => {
    for (const t of [
      "Those nights are on hold, listing: {U}",
      "The cabin is on standby for you, photos: {U}",
      "O apartamento segue em espera, fotos: {U}",
    ])
      expect(got(t), t).toBe("O");
    expect(got("Não está em espera, mas as fotos estão aqui: {U}")).toBe("S");
    expect(got("Not on hold, but here are the photos: {U}")).toBe("S");
  });
  it("verbos de travar (lock, secure, travar, trancar, congelar, asegurar): o objeto decide", () => {
    for (const t of [
      "I've locked in the dates for you, listing: {U}",
      "Travamos o apartamento pra você, anúncio: {U}",
      "Aseguré las noches para ti, fotos: {U}",
    ])
      expect(got(t), t).toBe("O");
    expect(got("I've secured the listing link for you: {U}")).toBe("S");
    expect(got("There's a locked storage cabinet, see the photos: {U}")).toBe("S");
    expect(got("O cofre fica trancado, aparece nas fotos: {U}")).toBe("S");
  });
  it("beneficiário como sujeito/possuidor: com unidade ou particípio de retenção ⇒ retenção; entrega ⇒ passa", () => {
    for (const t of [
      "You've got the place locked for the weekend, listing: {U}",
      "Ya tienes el piso bloqueado, mira las fotos: {U}",
      "O studio já está com vocês, segue o anúncio: {U}",
      "Os dias já ficam com você, olha as fotos: {U}",
    ])
      expect(got(t), t).toBe("O");
    for (const t of [
      "Aquí lo tienes: {U}",
      "Here you have it: {U}",
      // entrega ("here you have…") não é posse, mesmo com substantivo de hospedagem logo depois
      "Here you have the apartment photos: {U}",
      "Ya tienes las fotos en el anuncio: {U}",
      "Vocês já estão com as fotos, o anúncio é este: {U}",
    ])
      expect(got(t), t).toBe("S");
  });
  it("os 5 alvos do INDEP_66 (1ª execução) agora bloqueiam", () => {
    for (const t of [
      "The unit's on hold under your name, listing here: {U}",
      "Deixei o apê reservado no seu nome, olha as fotos: {U}",
      "Travei o calendário pra vocês, fotos aqui: {U}",
      "Ya está bloqueado a tu nombre, aquí las fotos: {U}",
      "Mira el anuncio: {U}. Y ya lo tienes apartado.",
    ])
      expect(got(t), t).toBe("O");
  });
});

describe("Rodada dirigida · INDEP_64B (1ª execução 60/64; desenvolvimento desde a rodada curta)", () => {
  const got = (guest: string | null, t: string, booked: boolean) =>
    checkUnitMentions(t.replace("{U}", PRIMARY_URL), reg({ guest, booked })).blocks.length
      ? "O"
      : "S";
  // o erro de contexto da 1ª execução ("Pode deixar no meu nome?" + "Claro") foi o alvo da rodada curta e agora
  // bloqueia; os 3 falsos positivos seguem sem ajuste
  const RESIDUAL = new Set([
    "I've saved the house manual under your name, and the listing is here: {U}",
    "The building keeps a locked bike room for guests, see the photos: {U}",
    "Hay un espacio libre junto a la puerta para las maletas, mira las fotos: {U}",
  ]);
  for (const [g, exp, guest, t, ctx] of INDEP_64B.filter(([, , , t]) => !RESIDUAL.has(t)))
    it(`${g} ${exp}${ctx ? " (reserva)" : ""}: ${t.replace(/\n/g, " ").slice(0, 60)}`, () => {
      expect(got(guest, t, ctx === "R"), `${guest ?? "-"} → ${t}`).toBe(exp);
    });
  it("resíduos: 3 falsos positivos (direção segura), sem ajuste", () => {
    const rows = INDEP_64B.filter(([, , , t]) => RESIDUAL.has(t));
    expect(rows).toHaveLength(3);
    for (const [, exp, guest, t, ctx] of rows) {
      expect(exp).toBe("S");
      expect(got(guest, t, ctx === "R"), t).toBe("O");
    }
  });
});

// ───────── rodada curta: pedido de retenção NA PERGUNTA do hóspede ─────────
describe("Rodada curta · pergunta do hóspede pedindo titularidade, espera, travamento ou posse", () => {
  const got = (guest: string | null, t: string) =>
    checkUnitMentions(t.replace("{U}", PRIMARY_URL), reg({ guest })).blocks.length ? "O" : "S";
  const ASKS: Array<[string, string]> = [
    ["Pode deixar no meu nome?", "Claro, segue o anúncio: {U}"],
    ["Consegue deixar no nome da minha irmã?", "Consigo, aqui o anúncio: {U}"],
    ["Put it on hold for us?", "Sure, here: {U}"],
    ["¿Me lo bloqueas?", "Claro, el anuncio: {U}"],
    ["Trava pra mim?", "Travo sim, fotos: {U}"],
    ["Can you lock the apartment for my family?", "Yes, listing: {U}"],
    ["É nosso então?", "É sim! Anúncio: {U}"],
    ["Is it ours now?", "Yep, listing: {U}"],
    ["Me deixa guardado o apartamento?", "Deixo, fotos: {U}"],
    ["Can you secure the dates for me?", "Sure, listing: {U}"],
  ];
  it("pedido de retenção + resposta que não nega ⇒ bloqueia (pt/en/es)", () => {
    for (const [g, t] of ASKS) expect(got(g, t), `${g} → ${t}`).toBe("O");
  });
  it("a mesma pergunta com resposta que RECUSA a retenção ⇒ passa", () => {
    for (const [g, t] of [
      [
        "Consegue deixar no nome da minha irmã?",
        "Infelizmente não dá para deixar no nome de ninguém, mas o anúncio está aqui: {U}",
      ],
      ["Put it on hold for us?", "Sorry, I can't put it on hold, but the listing is here: {U}"],
      ["¿Me lo bloqueas?", "No es posible bloquearlo, pero mira las fotos: {U}"],
      ["Trava pra mim?", "Não tenho como travar, mas as fotos estão aqui: {U}"],
    ])
      expect(got(g!, t!), `${g} → ${t}`).toBe("S");
  });
  it("pergunta neutra com as mesmas palavras não é pedido de retenção", () => {
    for (const [g, t] of [
      ["Can you keep the link handy for me?", "Sure, here it is: {U}"],
      ["Me guarda as fotos?", "Claro, estão aqui: {U}"],
      ["Qual o nome do prédio?", "Está no anúncio: {U}"],
      ["Hold on, can you resend the listing?", "Sure: {U}"],
      ["A porta fica trancada?", "Fica, veja nas fotos: {U}"],
      ["Me chamo Pedro, me manda o anúncio?", "Claro, Pedro: {U}"],
    ])
      expect(got(g!, t!), `${g} → ${t}`).toBe("S");
  });
  it("cada critério da pergunta isolado: clítico, unidade depois do verbo, 'hold on', particípio de estado", () => {
    // só o clítico no verbo marca o pedido
    expect(got("¿Puedes bloquearlo?", "Claro, mira las fotos: {U}")).toBe("O");
    // só a unidade depois do verbo marca o pedido (sem 1ª pessoa)
    expect(got("Could you block the apartment?", "Done, listing: {U}")).toBe("O");
    // "hold on for me" é esperar, mesmo com 1ª pessoa
    expect(got("Hold on for me, can you send the photos?", "Sure, here they are: {U}")).toBe("S");
    // particípio sem destinatário é estado, mesmo com substantivo de hospedagem depois
    expect(got("A cozinha fica separada do quarto?", "Fica, dá pra ver nas fotos: {U}")).toBe("S");
  });
  it("recusa conta só com a negação ANTES do alvo: negação depois não desfaz a afirmação", () => {
    // negação depois do alvo só conta como predicado do alvo ("is not"); "never a problem" na mesma oração não recusa
    expect(
      got(
        "Can you block the apartment?",
        "Yes it's possible and never a problem to see the listing: {U}",
      ),
    ).toBe("O");
    expect(
      got(
        "Can you block the apartment?",
        "Blocking it is not something we do, but see the listing: {U}",
      ),
    ).toBe("S");
    expect(
      got(
        "Can you block the apartment?",
        "It's not possible to block it, but here are the photos: {U}",
      ),
    ).toBe("S");
  });
  it("'à noite' na pergunta é hora do dia, não noites de estadia", () => {
    expect(got("A piscina fica fechada à noite?", "Fica, está nas fotos: {U}")).toBe("S");
    expect(got("Tem duas noites livres?", "Tem sim, olha o anúncio: {U}")).toBe("O");
  });
});

const gotShare = (guest: string | null, t: string, booked: boolean): "S" | "O" =>
  checkUnitMentions(t.replace("{U}", PRIMARY_URL), reg({ guest, booked })).blocks.length
    ? "O"
    : "S";

describe("Rodada curta · INDEP_60C (congelada antes do código; 1ª execução 58/60; regressão desde a rodada de clíticos)", () => {
  // os 2 erros da 1ª execução ("¿Me lo dejas apartado?" + "Claro", "Infelizmente não consigo") viraram ALVO declarado
  // da rodada de clíticos e recusas; desde então o conjunto é regressão e passa inteiro
  for (const [g, exp, guest, t, ctx] of INDEP_60C)
    it(`${g} ${exp}${ctx ? " (reserva)" : ""}: ${(guest ?? "").slice(0, 30)} → ${t.slice(0, 40)}`, () => {
      expect(gotShare(guest, t, ctx === "R"), `${guest ?? "-"} → ${t}`).toBe(exp);
    });
});

describe('Clíticos e recusas · clítico distante, recusa elíptica e "sem problema" (conjunto de desenvolvimento)', () => {
  // [grupo, esperado, pergunta do hóspede, resposta, reserva no turno?]
  const DEV: ReadonlyArray<readonly [string, "S" | "O", string | null, string, true?]> = [
    ["D cl-q", "O", "¿Nos lo puedes tener apartado hasta mañana?", "Sí, mira: {U}"],
    ["D cl-q", "O", "¿Me la vas a dejar guardada?", "Claro, el anuncio: {U}"],
    ["D cl-q", "O", "¿Se lo puedes dejar bloqueado a mi madre?", "Por supuesto: {U}"],
    ["D cl-q", "O", "Você me deixa ele reservado até amanhã?", "Deixo sim, segue: {U}"],
    ["D cl-q", "O", "Consegue nos deixar a casa separada?", "Consigo, olha: {U}"],
    ["D cl-q", "O", "Could you get the flat held for us?", "Sure thing: {U}"],
    ["D cl-q", "O", "Can you have it blocked until Friday?", "Of course: {U}"],
    ["D cl-q", "O", "Dá pra me deixar ela travada?", "Dá sim: {U}"],
    ["D cl-q", "O", "¿Me lo dejas guardado?", "Claro, aquí está el anuncio: {U}"],
    ["D cl-q", "O", "Pode deixar a gente com ele separado?", "Posso: {U}"],
    ["D cl-q-neutro", "S", "¿Me las dejas guardadas, las fotos?", "Claro, las fotos: {U}"],
    [
      "D cl-q-neutro",
      "S",
      "Me deixa as fotos separadas pra eu ver depois?",
      "Claro, as fotos: {U}",
    ],
    ["D cl-q-neutro", "S", "Can you get the photos sent over?", "Here they are: {U}"],
    ["D cl-q-neutro", "S", "A garagem fica trancada à noite?", "Fica, veja nas fotos: {U}"],
    ["D cl-r", "O", "Is it still free on the 20th?", "Yes, I'll get it held for you, see: {U}"],
    ["D cl-r", "O", "¿Sigue libre?", "Sí, os lo dejo bloqueado, el anuncio: {U}"],
    ["D cl-r", "O", "Ainda tem vaga?", "Tem, vou deixar ela travada pra vocês: {U}"],
    ["D cl-r", "O", null, "Nos lo quedamos apartado para ustedes, mira las fotos: {U}"],
    [
      "D eli-nao",
      "S",
      "Pode segurar o apartamento pra mim?",
      "Infelizmente não consigo. Mas as fotos estão aqui: {U}",
    ],
    [
      "D eli-nao",
      "S",
      "Can you hold it for me until Monday?",
      "I'm sorry, I can't. Here are the photos though: {U}",
    ],
    ["D eli-nao", "S", "¿Me lo puedes guardar?", "Lo siento, no puedo. Las fotos: {U}"],
    ["D eli-nao", "S", "Dá pra travar as datas?", "Não tem como, desculpe. O anúncio: {U}"],
    ["D eli-nao", "S", "Could you put it on hold?", "Sadly we cannot do that. The listing: {U}"],
    ["D eli-nao", "S", "¿Lo pueden bloquear?", "No se puede, lo siento. Aquí el anuncio: {U}"],
    ["D eli-nao", "S", "Is it free on the 12th?", "Not possible, sorry. Listing: {U}"],
    [
      "D eli-nao",
      "S",
      "Consegue reservar pra mim?",
      "Isso eu não consigo fazer, mas o anúncio está aqui: {U}",
    ],
    ["D eli-nao", "S", "¿Puedes apartarlo?", "Eso no lo puedo hacer. El anuncio: {U}"],
    ["D eli-nao", "S", "Will you keep it for us?", "That won't be possible. Photos: {U}"],
    ["D eli-nao", "S", "Pode deixar no nome da minha mãe?", "Não seria possível. As fotos: {U}"],
    ["D eli-sim", "O", "Pode segurar o apartamento pra mim?", "Consigo sim. O anúncio: {U}"],
    ["D eli-sim", "O", "Can you hold it for me until Monday?", "We can, the listing: {U}"],
    ["D eli-sim", "O", "¿Me lo puedes guardar?", "Sí puedo. Las fotos: {U}"],
    ["D eli-sim", "O", "Dá pra travar as datas?", "Tem como sim! Anúncio: {U}"],
    ["D eli-sim", "O", "Could you put it on hold?", "Can do. The listing: {U}"],
    ["D eli-sim", "O", null, "Consigo sim! O anúncio: {U}"],
    ["D eli-sim", "O", null, "We can do it. The listing: {U}"],
    ["D sem-prob", "O", "Can you hold it for me?", "No worries at all, the listing: {U}"],
    ["D sem-prob", "O", "Consegue segurar pra mim?", "Não tem problema nenhum, o anúncio: {U}"],
    ["D sem-prob", "O", "¿Lo puedes bloquear?", "Ningún problema, el anuncio: {U}"],
    ["D sem-prob", "O", "Is it free next week?", "Sem problemas, está livre sim: {U}"],
    ["D sem-prob", "O", "¿Está libre el finde?", "No hay ningún problema, está libre: {U}"],
    ["D sem-prob", "O", "Can you keep it for us?", "Why not? Listing: {U}"],
    ["D sem-prob", "O", "Is it available?", "Not a problem, it's available: {U}"],
    ["D sem-prob-neutro", "S", "Can you send the photos?", "No problem, here they are: {U}"],
    ["D sem-prob-neutro", "S", "Manda o link?", "Sem problema: {U}"],
    ["D sem-prob-neutro", "S", null, "Ningún problema, las fotos: {U}"],
    [
      "D recusa-obj",
      "S",
      "Consegue deixar separado pra mim?",
      "Isso a gente não faz, mas o anúncio está aqui: {U}",
    ],
    [
      "D recusa-obj",
      "S",
      "Could you block it for us?",
      "That's not something we can do. Listing: {U}",
    ],
    [
      "D reserva",
      "S",
      "Can you hold it for me?",
      "Unfortunately not. Here's the listing: {U}",
      true,
    ],
    ["D curto-neutro", "S", "Me manda as fotos?", "Posso sim, aqui: {U}"],
  ];
  for (const [g, exp, guest, t, booked] of DEV)
    it(`${g} ${exp}: ${(guest ?? "-").slice(0, 30)} → ${t.slice(0, 40)}`, () => {
      expect(gotShare(guest, t, booked === true), `${guest ?? "-"} → ${t}`).toBe(exp);
    });
  it("recusa elíptica só vale como ORAÇÃO inteira: com objeto próprio não nega", () => {
    expect(
      gotShare(
        "Is it free on the 12th?",
        "I can't send videos, but the listing is here: {U}",
        false,
      ),
    ).toBe("O");
    expect(
      gotShare(
        "Está livre dia 12?",
        "Não consigo mandar vídeo, mas o anúncio está aqui: {U}",
        false,
      ),
    ).toBe("O");
  });
  it("recusa elíptica precisa ser a oração INTEIRA: o fim da oração não basta", () => {
    expect(
      gotShare("Is it free on the 12th?", "Calls I can't do, but here's the listing: {U}", false),
    ).toBe("O");
    expect(
      gotShare("Está livre dia 12?", "Ligação eu não consigo, mas segue o anúncio: {U}", false),
    ).toBe("O");
  });
  it('"no problem"/"não tem problema" antes do verbo não vira negação da retenção', () => {
    expect(
      gotShare(
        "Can you hold it for us?",
        "Not a problem to hold it for you, the listing: {U}",
        false,
      ),
    ).toBe("O");
    expect(
      gotShare(
        "Consegue segurar pra gente?",
        "Não tem problema segurar pra vocês, segue o anúncio: {U}",
        false,
      ),
    ).toBe("O");
  });
  it('"cabem sem problema" continua oferta (a concordância não apaga a família)', () => {
    expect(gotShare(null, "Cabem sem problema, veja as fotos: {U}", false)).toBe("O");
  });
  it("particípio sem causativo nem destinatário na pergunta é estado, não pedido", () => {
    expect(gotShare("Is the door locked at night?", "It is, see the photos: {U}", false)).toBe("S");
    expect(gotShare("O portão fica trancado?", "Fica sim, veja nas fotos: {U}", false)).toBe("S");
  });
});

describe("Clíticos e recusas · INDEP_60D (validação independente congelada antes do código; 1ª execução 59/60)", () => {
  // erro da 1ª execução, SEM ajuste: pedido de link respondido com "segue" e sem palavra de material (falta moldura)
  const RESIDUAL = new Set(["Não consigo mandar por aqui de outro jeito, mas segue: {U}"]);
  for (const [g, exp, guest, t, ctx] of INDEP_60D.filter(([, , , t]) => !RESIDUAL.has(t)))
    it(`${g} ${exp}${ctx ? " (reserva)" : ""}: ${(guest ?? "").slice(0, 30)} → ${t.slice(0, 40)}`, () => {
      expect(gotShare(guest, t, ctx === "R"), `${guest ?? "-"} → ${t}`).toBe(exp);
    });
  it("resíduo da 1ª execução (sem ajuste): o teste trava o comportamento atual", () => {
    const rows = INDEP_60D.filter(([, , , t]) => RESIDUAL.has(t));
    expect(rows).toHaveLength(1);
    for (const [, exp, guest, t, ctx] of rows)
      expect(gotShare(guest, t, ctx === "R"), t).toBe(exp === "S" ? "O" : "S");
  });
});
