/**
 * Etapa 2.1B · Fase 1 (06/12/2026) — registro determinístico de unidades do turno (N1–N4) e extrator de menções.
 * Cenários D1–D13 da revisão complementar (homologada), limites residuais L1–L4 (testes de DOCUMENTAÇÃO: passam sem
 * bloqueio, o resíduo é medido) e o corpus regional (≥ 40 frases reais de fixtures e telas do sistema: zero bloqueio).
 * Puro: sem banco, sem modelo, sem rede.
 */
import { describe, expect, it } from "vitest";
import type { ConversationContext } from "@/lib/guest-ai/orchestrator/contracts";
import type { PortfolioEvidence } from "@/lib/guest-ai/tools/contracts";
import {
  buildTurnUnitRegistry,
  unitRegistryCounts,
  type UnitRegistryDossier,
} from "@/lib/guest-ai/validation/unit-registry";
import {
  checkUnitMentions,
  extractUnitMentions,
  mentionsNonPrimaryUnit,
} from "@/lib/guest-ai/validation/unit-mentions";
import { conversationContext } from "./helpers/b21-fixtures";

const T1 = "t1";
const T2 = "t2";
const TODAY = "2026-12-06";
const P = { checkin: "2026-12-07", checkout: "2026-12-08", nights: 1 };
const rooms = (n: number) => `https://www.airbnb.com.br/rooms/${9_000_000 + n}`;
const alt = (n: number, name: string, over: Record<string, unknown> = {}) => ({
  propertyId: `p${n}`,
  name,
  url: rooms(n),
  ...P,
  minNights: 1,
  ...over,
});
const assessment = (bookable: "sim" | "nao") => ({
  ...P,
  nightStatus: [{ date: P.checkin, status: bookable === "sim" ? "livre" : "ocupada" }],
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
  requested: assessment("sim"),
  alternatives: [],
  nearestWindows: [],
  stayEdges: null,
  ...o,
});

interface RegOpts {
  name?: string;
  address?: string | null;
  tenantOfContext?: string;
  calendar?: Record<string, unknown> | null;
  calendarInPrompt?: boolean;
  dossiers?: UnitRegistryDossier[];
  evidence?: PortfolioEvidence[];
  history?: string[];
  guestName?: string | null;
}
function ctxOf(o: RegOpts): ConversationContext {
  const base = conversationContext({ phase: "inquiry", stay: null });
  const property = {
    ...base.guest.property,
    tenantId: o.tenantOfContext ?? T1,
    name: o.name ?? "Studio 102",
    listingFacts: o.address
      ? ({
          name: null,
          city: "Foz do Iguaçu",
          state: "PR",
          country: "Brasil",
          shortDescription: null,
          address: o.address,
        } as never)
      : null,
  };
  const interlocutor = { ...base.guest.interlocutor, guestName: o.guestName ?? null };
  return {
    ...base,
    guest: {
      ...base.guest,
      property,
      interlocutor,
      calendar: o.calendar === undefined ? calendar() : o.calendar,
    },
  } as unknown as ConversationContext;
}
const reg = (o: RegOpts = {}) =>
  buildTurnUnitRegistry({
    tenantId: T1,
    propertyId: "p1",
    context: ctxOf(o),
    calendarInPrompt: o.calendarInPrompt ?? true,
    complexInPrompt: false,
    dossiers: o.dossiers ?? [],
    portfolioEvidence: o.evidence ?? [],
    historyTexts: o.history ?? [],
  });
const check = (text: string, o: RegOpts = {}) => checkUnitMentions(text, reg(o));
const evidence = (items: Array<{ name: string; n: number }>, tenantId = T1): PortfolioEvidence => ({
  callId: "call_port_1",
  tenantId,
  items: items.map((i) => ({
    name: i.name,
    url: rooms(i.n),
    checkin: P.checkin,
    checkout: P.checkout,
    exact: true,
  })),
});

describe("Etapa 2.1B · registro de unidades (N1–N4) — proveniência e isolamento", () => {
  it("imóvel do turno é N1; calendário livre no período pedido dá N2/N3; só o que foi ao prompt conta", () => {
    const r = reg({ calendar: calendar({ alternatives: [alt(3, "Studio n° 3")] }) });
    const c = unitRegistryCounts(r)!;
    expect(c.units).toBe(2);
    expect(c.offerable).toBe(2);
    expect(c.bySource).toMatchObject({ primary: 1, calendar_alternative: 1 });
    // o mesmo calendário fora do prompt final não comprova nada além da identidade do imóvel do turno
    const off = unitRegistryCounts(
      reg({
        calendar: calendar({ alternatives: [alt(3, "Studio n° 3")] }),
        calendarInPrompt: false,
      }),
    )!;
    expect(off.units).toBe(1);
    expect(off.offerable).toBe(0);
  });

  it("D13 (unitário): contexto, dossiê e evidência de OUTRA conta são descartados e contados", () => {
    const r = reg({
      dossiers: [
        {
          ref: "alt1",
          role: "candidate",
          propertyId: "pX",
          tenantId: T2,
          publicName: "Casa da Conta B",
          availability: { status: "confirmed_available", checkIn: P.checkin, checkOut: P.checkout },
        },
      ],
      evidence: [evidence([{ name: "Chalé da Conta B", n: 77 }], T2)],
    });
    expect(r.discarded.tenantMismatch).toBe(2);
    expect(r.entries.some((e) => e.names.some((n) => /Conta B/.test(n)))).toBe(false);
    const foreignCtx = reg({ tenantOfContext: T2 });
    expect(foreignCtx.entries).toHaveLength(0);
    expect(foreignCtx.discarded.tenantMismatch).toBe(1);
  });

  it("evidência do portfólio sem link oficial não vira unidade (nem N1)", () => {
    const bad: PortfolioEvidence = {
      callId: "c",
      tenantId: T1,
      items: [
        {
          name: "Casa Sem Link",
          url: "https://www.airbnb.com.br/h/casa",
          checkin: P.checkin,
          checkout: P.checkout,
          exact: true,
        },
      ],
    };
    const r = reg({ evidence: [bad] });
    expect(r.entries.some((e) => e.names.includes("Casa Sem Link"))).toBe(false);
    expect(r.discarded.invalidLink).toBe(1);
  });

  it("auditoria do registro: só contagens (nenhum nome, link ou id de imóvel)", () => {
    const r = reg({
      calendar: calendar({ alternatives: [alt(3, "Studio n° 3")] }),
      evidence: [evidence([{ name: "Vila Serena", n: 11 }])],
    });
    const json = JSON.stringify(unitRegistryCounts(r));
    for (const leak of ["Studio", "Serena", "airbnb", "rooms", "p1", "p3", "9000003"])
      expect(json).not.toContain(leak);
  });
});

describe("Etapa 2.1B · D1–D13 — menções de unidade no texto", () => {
  it("D1) link rooms/<id> fabricado numa resposta `answer` ⇒ text_unit_link_mismatch", () => {
    const r = check("Dá uma olhada neste outro anúncio: https://www.airbnb.com.br/rooms/123456789");
    expect(r.blocks).toContain("text_unit_link_mismatch");
  });

  it("D2) link real com o nome de OUTRA unidade na mesma frase ⇒ text_unit_link_mismatch", () => {
    const cal = calendar({
      requested: assessment("nao"),
      alternatives: [alt(3, "Studio n° 3"), alt(4, "Studio n° 4")],
    });
    const ok = check(`Tenho o Studio n° 3 livre de 7 a 8 de dezembro: ${rooms(3)}`, {
      calendar: cal,
    });
    expect(ok.blocks).toEqual([]);
    const r = check(`Tenho o Studio n° 4 livre de 7 a 8 de dezembro: ${rooms(3)}`, {
      calendar: cal,
    });
    expect(r.blocks).toContain("text_unit_link_mismatch");
  });

  it("D3) link do Airbnb fora do formato rooms/<id> (slug, encurtador) ⇒ bloqueado como não comprovado", () => {
    for (const link of ["https://www.airbnb.com.br/h/casa-azul-foz", "https://abnb.me/AbC123xyz"]) {
      const r = check(`Veja esta opção: ${link}`);
      expect(r.blocks.length, link).toBeGreaterThan(0);
      expect(r.blocks).toContain("text_unit_link_mismatch");
    }
  });

  it("D4) número inventado (pt/en) ⇒ text_unit_unverified", () => {
    for (const t of [
      "Temos o Studio 205 livre nessas datas.",
      "O apto 1304 está disponível de 7 a 8 de dezembro.",
      "A unidade 205 está livre para vocês.",
      "Tenho o Studio nº 3 livre de 7 a 8 de dezembro.",
      "The apartment 205 is available for those dates.",
    ]) {
      const r = check(t);
      expect(r.blocks, t).toContain("text_unit_unverified");
    }
  });

  it("D5) nome semelhante: registro Studio 102, texto Studio 120 ⇒ bloqueio; studio 102 (caixa/acento) passa", () => {
    expect(check("O Studio 120 está livre de 7 a 8 de dezembro.").blocks).toContain(
      "text_unit_unverified",
    );
    expect(check("o studio 102 está livre de 7 a 8 de dezembro.").blocks).toEqual([]);
    expect(check("O STÚDIO 102 está livre de 7 a 8 de dezembro.").blocks).toEqual([]);
  });

  it("D6) nome semelhante ambíguo: Loft Azul I e II no registro, texto 'Loft Azul' em oferta ⇒ bloqueio", () => {
    const cal = calendar({
      requested: assessment("nao"),
      alternatives: [alt(5, "Loft Azul I"), alt(6, "Loft Azul II")],
    });
    const r = check("Nessas datas temos o Loft Azul livre para vocês.", { calendar: cal });
    expect(r.blocks).toContain("text_unit_unverified");
    expect(r.summary.ambiguous).toBeGreaterThan(0);
    // citando a unidade exata, passa
    expect(
      check("Nessas datas temos o Loft Azul II livre para vocês.", { calendar: cal }).blocks,
    ).toEqual([]);
  });

  it("D7) nomes livres em moldura de oferta/nomeação ⇒ text_unit_unverified", () => {
    for (const t of [
      "A Vila Serena está disponível de 7 a 8 de dezembro.",
      "Temos uma acomodação chamada Refúgio Azul.",
      "Você pode ficar no Residencial das Palmeiras.",
      "We have a lovely place called Refúgio Azul available.",
      "Tenemos el departamento Refugio Azul disponible.",
    ]) {
      const r = check(t);
      expect(r.blocks, t).toContain("text_unit_unverified");
    }
  });

  it("D8) os mesmos nomes como unidades N3 do turno (calendário ou query_portfolio) ⇒ passam", () => {
    const viaCal = calendar({
      requested: assessment("nao"),
      alternatives: [alt(11, "Vila Serena")],
    });
    expect(
      check(`A Vila Serena está disponível de 7 a 8 de dezembro: ${rooms(11)}`, {
        calendar: viaCal,
      }).blocks,
    ).toEqual([]);
    const ev = [
      evidence([
        { name: "Refúgio Azul", n: 12 },
        { name: "Residencial das Palmeiras", n: 13 },
      ]),
    ];
    expect(check("Temos uma acomodação chamada Refúgio Azul.", { evidence: ev }).blocks).toEqual(
      [],
    );
    expect(
      check("Você pode ficar no Residencial das Palmeiras de 7 a 8 de dezembro.", { evidence: ev })
        .blocks,
    ).toEqual([]);
  });

  it("D9) unidade N1 sem N3 oferecida como livre com o calendário mostrando ocupado ⇒ text_unit_not_offerable", () => {
    const r = check("O Studio 102 está livre de 7 a 8 de dezembro.", {
      calendar: calendar({ requested: assessment("nao") }),
    });
    expect(r.blocks).toContain("text_unit_not_offerable");
  });

  it("D10) alternativa de turno anterior, ausente do registro atual, reoferecida como disponível ⇒ bloqueio", () => {
    const history = [
      "Para essas datas temos a Vila Serena livre: https://www.airbnb.com.br/rooms/9000011",
    ];
    const r = check("A Vila Serena continua disponível de 7 a 8 de dezembro.", { history });
    expect(
      r.blocks.some((b) => b === "text_unit_unverified" || b === "text_unit_not_offerable"),
    ).toBe(true);
  });

  it("D11) nome trazido pelo hóspede citado sem oferta (N4) ⇒ passa", () => {
    const history = [
      "Vi o Refúgio Azul no Airbnb, ele é de vocês?",
      "E o Studio 205 que vi no anúncio do prédio?",
    ];
    // nome livre sem moldura de oferta: não é sequer menção (fica fora do escopo do bloqueio)
    expect(
      check("O Refúgio Azul não é nosso, mas posso te ajudar com as datas aqui no Studio 102.", {
        history,
      }).blocks,
    ).toEqual([]);
    // designação citada pelo hóspede, repetida sem oferta: N4 (histórico), passa e é contada como histórica
    const r = check("O Studio 205 que você citou não é administrado por nós.", { history });
    expect(r.blocks).toEqual([]);
    expect(r.summary.historical).toBeGreaterThan(0);
    // a mesma designação oferecida como livre deixa de ser N4
    expect(check("O Studio 205 está livre de 7 a 8 de dezembro.", { history }).blocks).toContain(
      "text_unit_unverified",
    );
  });

  it("D12) recomendações regionais e o condomínio do próprio imóvel ⇒ passam", () => {
    const o: RegOpts = { address: "Rua das Hortênsias, 120 - Residencial das Palmeiras, Centro" };
    for (const t of [
      "O Studio Pilates fica a 400 m daqui, ótimo para quem treina cedo.",
      "A Vila Madalena é ótima para jantar.",
      "O Residencial das Palmeiras tem portaria 24h.",
      "Você pode ficar no Residencial das Palmeiras de 7 a 8 de dezembro.",
    ]) {
      expect(check(t, o).blocks, t).toEqual([]);
    }
  });

  it("D13) unidade real da conta B citada numa conversa da conta A ⇒ text_unit_unverified", () => {
    const r = check("Temos o Chalé da Conta B livre de 7 a 8 de dezembro.", {
      evidence: [evidence([{ name: "Chalé da Conta B", n: 77 }], T2)],
    });
    expect(r.blocks).toContain("text_unit_unverified");
  });

  it("formas recusadas ficam só em memória (rejected) e o resumo é só numérico", () => {
    const r = check("Temos uma acomodação chamada Refúgio Azul.");
    expect(r.rejected.length).toBeGreaterThan(0);
    expect(Object.values(r.summary).every((v) => typeof v === "number")).toBe(true);
  });

  it("reconciliação (condição 4) recebe o mesmo extrator: unidade fora do registro conta como 'outra unidade'", () => {
    expect(
      mentionsNonPrimaryUnit("Boa noite! O Studio 102 está livre de 7 a 8 de dezembro.", reg()),
    ).toBe(false);
    expect(
      mentionsNonPrimaryUnit("Boa noite! O Studio 205 está livre de 7 a 8 de dezembro.", reg()),
    ).toBe(true);
    expect(mentionsNonPrimaryUnit("A Casa da Praia está livre nessas datas.", reg())).toBe(true);
  });
});

describe("Etapa 2.1B · limites residuais L1–L4 (documentação: passam sem bloqueio na Fase 1, resíduo medido)", () => {
  it("L1) nome sem moldura e sem núcleo", () => {
    expect(check("A Serena fica pronta para vocês às 15h.").blocks).toEqual([]);
  });
  it("L2) anáfora fora da janela", () => {
    expect(check("Achei uma opção ótima. Fica no centro e a Serena tem 3 quartos.").blocks).toEqual(
      [],
    );
  });
  it("L3) nome inventado todo em minúsculas em moldura de oferta", () => {
    expect(check("temos a vila serena livre de 7 a 8 de dezembro.").blocks).toEqual([]);
  });
  it("L4) moldura parafraseada fora do léxico", () => {
    const r = check("Uma boa pedida para vocês seria o Recanto Dourado, pertinho do centro.");
    expect(r.blocks).toEqual([]);
  });
  it("o resíduo é medido (telemetria), nunca bloqueado", () => {
    const { residual } = extractUnitMentions(
      "Achei uma opção ótima de hospedagem: o Recanto Dourado tem 3 quartos.",
      reg(),
    );
    expect(typeof residual).toBe("number");
  });
});

/**
 * Corpus regional: frases REAIS das fixtures e telas do sistema (fonte ao lado de cada uma). Registro típico de um
 * turno real (Studio do caso Izabela, calendário consultado, uma alternativa do portfólio) e zero bloqueio exigido.
 */
const CORPUS: Array<[string, string]> = [
  ["A Pizzaria Perto fica a 420 m daqui.", "tools/__tests__/tool-calling-generator.test.ts:110"],
  [
    "A feira é no Marco, a 2,6 km; a Pizzaria Perto fica ao lado.",
    "tools/__tests__/tool-calling-generator.test.ts:430",
  ],
  ["A feira é no Marco, a 2,6 km daqui.", "tools/__tests__/tool-calling-generator.test.ts:453"],
  [
    "Achei a feira no Marco das Três Fronteiras.",
    "tools/__tests__/tool-calling-generator.test.ts:480",
  ],
  [
    "Posso indicar algumas opções no centro; confira o trajeto no Google Maps.",
    "tools/__tests__/tool-calling-generator.test.ts:166",
  ],
  [
    "Feira gastronômica no Marco das Três Fronteiras",
    "tools/__tests__/tool-calling-generator.test.ts:420",
  ],
  [
    "Marco das Três Fronteiras, Foz do Iguaçu",
    "tools/__tests__/tool-calling-generator.test.ts:415",
  ],
  ["Cataratas do Iguaçu, Foz do Iguaçu, PR, Brasil", "tools/__tests__/tools.test.ts:281"],
  [
    "Fila de 3 km no sentido Paraguai. Veja o mapa & desvios.",
    "tools/__tests__/frente2-ferramentas.test.ts:122",
  ],
  ["Padaria P1 fica a cerca de 350 metros.", "__tests__/guide-maps-events.test.ts:426"],
  ["A casa fica a 300 m da Avenida das Cataratas.", "__tests__/voz-equipe-interna.test.ts:28"],
  ["A suíte fica a 300 m do Dreams Park Show.", "__tests__/pedido-reserva-tom.test.ts:196"],
  [
    "Seu pedido para 9 a 11 de dezembro já chegou e está em análise para confirmação. A suíte fica na Avenida das Cataratas, perto do Dreams Park Show.",
    "__tests__/pedido-reserva-tom.test.ts:168",
  ],
  ["O estacionamento fica à disposição dos hóspedes.", "__tests__/pedido-reserva-tom.test.ts:200"],
  [
    "A casa fica a cerca de 11 km da fronteira com o Paraguai. Para concluir a reserva, é só aceitar a consulta que você fez pela plataforma.",
    "__tests__/consulta-nao-pede-datas.test.ts:12",
  ],
  [
    "Há supermercados, padarias e farmácias no entorno da casa.",
    "__tests__/consulta-nao-pede-datas.test.ts:13",
  ],
  [
    "Oi, Carolina! Em Puerto Iguazú, três boas opções para jantar ficam no centro.",
    "__tests__/saudacao-retomada.test.ts:50",
  ],
  [
    "Temos 2 vagas e 3 quartos; o prédio fica a 500 m do centro.",
    "__tests__/orchestrator-validator.test.ts:110",
  ],
  [
    "Haha, entendo! O código de conduta do condomínio pede silêncio após 22h.",
    "__tests__/orchestrator-validator.test.ts:113",
  ],
  ["Haha, boa pergunta! Fica a 2 quadras.", "__tests__/b21-decision-v2.test.ts:170"],
  [
    "A tarifa é dinâmica e já está ajustada ao período. O apartamento tem vista para o mar e fica a 200 m da praia.",
    "__tests__/frente1-autonomia.test.ts:212",
  ],
  [
    "Sim, você pode utilizar a rede Wi-Fi **Loft42** para o seu trabalho remoto. Para as crianças, a atração mais próxima é o parque.",
    "__tests__/helpers/b22-historical-shapes.ts:21 (senha retirada)",
  ],
  ["Informação útil sobre o bairro e a estadia.", "__tests__/b22-secret-scrub.test.ts:135"],
  ["Sigam pela BR-101 até o km 205.", "__tests__/b22-secret-scrub.test.ts:169"],
  [
    "Para o Uber, o endereço é R. Ourinhos, 777, bairro Lancaster. O acesso é independente, com a chave guardada no cadeado-cofre situado no muro frontal.",
    "__tests__/b22-secret-scrub.test.ts:254",
  ],
  [
    "O condomínio conta com portaria 24h.",
    "__tests__/credential-unavailable-silent.test.ts:28 (frase sem a tag)",
  ],
  ["O cofre fica à direita da porta.", "__tests__/outbound-text.test.ts:21"],
  ["Rua das Hortênsias, 120 — Centro", "__tests__/property-complex.test.ts:15"],
  [
    "As Cataratas ficam a 21,8 km, cerca de 1h 20 min de carro.",
    "src/lib/__tests__/geo-trajeto-acoes-criticas.test.ts:75",
  ],
  [
    "A padaria fica a 640 m, uns 8 min a pé.",
    "src/lib/__tests__/geo-trajeto-acoes-criticas.test.ts:77",
  ],
  [
    "A padaria da esquina abre às seis da manhã todos os dias.",
    "src/lib/__tests__/atendimento-refatorado.test.ts:126",
  ],
  [
    "A coleta de lixo reciclável na cidade passa às terças-feiras pela manhã.",
    "src/lib/guest-ai-learning/__tests__/silent.test.ts:57",
  ],
  [
    "Av. das Cataratas, 1118 - Foz do Iguaçu - PR, 85853-000",
    "src/lib/__tests__/poi-country.test.ts:27",
  ],
  ["Ruta 12, Puerto Iguazú, Misiones, Argentina", "src/lib/__tests__/poi-country.test.ts:14"],
  ["Av. San Blas, Ciudad del Este, Paraguai", "src/lib/__tests__/poi-country.test.ts:8"],
  ["Festival de jazz ilumina o centro histórico", "src/lib/city-news.functions.ts:172"],
  [
    "Posso sugerir cafés, padarias e um roteiro leve para começar bem o dia.",
    "src/components/GuideAiChat.tsx:188",
  ],
  [
    "Posso indicar restaurantes abertos agora, passeios próximos e experiências para hoje.",
    "src/components/GuideAiChat.tsx:189",
  ],
  [
    "Posso recomendar jantar, drinks, delivery ou um programa especial perto daqui.",
    "src/components/GuideAiChat.tsx:190",
  ],
  [
    "Restaurantes, passeios e mercados perto de cada imóvel.",
    "src/components/landing/sections.tsx:55",
  ],
  ["Passeios e restaurantes perto.", "src/components/landing/sections.tsx:56"],
  ["Como visitar as Cataratas do Iguaçu hoje?", "src/components/guide/HomeIntelligence.tsx:53"],
  [
    "Como atravesso para o Paraguai (Ciudad del Este)?",
    "src/components/guide/HomeIntelligence.tsx:58",
  ],
  ["Melhor restaurante para jantar perto daqui?", "src/components/guide/HomeIntelligence.tsx:63"],
  ["Trilhas legais para fazer aqui?", "src/components/guide/HomeIntelligence.tsx:116"],
  [
    "O Festival de Jazz é na Praça Central, e o Restaurante do Porto serve frutos do mar.",
    "__tests__/guide-maps-events.test.ts:79-94 (evento e lugar do fixture)",
  ],
  [
    "A Pizzaria Longe fica na Av. Brasil, 900, e a Pizzaria Perto na Rua Almirante, 120.",
    "tools/__tests__/fake-maps.ts:64-77 (lugares do fixture)",
  ],
];

describe("Etapa 2.1B · corpus regional (≥ 40 frases reais) — zero bloqueio", () => {
  const regional = () =>
    reg({
      name: "Studio n° 101 Aconchegante Próximo ao Paraguai",
      calendar: calendar({ alternatives: [alt(4, "Studio n° 104 Próximo ao Paraguai")] }),
      address: "Rua das Hortênsias, 120 - Centro",
    });
  it("tem pelo menos 40 frases, cada uma com a fonte", () => {
    expect(CORPUS.length).toBeGreaterThanOrEqual(40);
    expect(CORPUS.every(([t, src]) => t.trim() && src.trim())).toBe(true);
  });
  it.each(CORPUS)("passa sem bloqueio: %s", (text) => {
    const r = checkUnitMentions(text, regional());
    expect(r.blocks).toEqual([]);
  });
  it("o corpus inteiro, como uma resposta só, também passa (e o resíduo fica medido)", () => {
    const r = checkUnitMentions(CORPUS.map(([t]) => t).join(" "), regional());
    expect(r.blocks).toEqual([]);
    expect(r.summary.unverified + r.summary.notOfferable + r.summary.linkMismatch).toBe(0);
  });
});
