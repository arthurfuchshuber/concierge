/**
 * M7.5.60: citar acomodação é conferido por fato (cadastro, Dossiê, unidades da conta), não pela leitura do nome. Nome
 * próprio que a leitura acha que é acomodação volta para a IA uma vez, e vale o que ela entendeu. Oferta de hospedagem
 * sem prova, número inventado e link trocado seguem recusando. Valores sintéticos; só o modelo é falso.
 */
import { describe, expect, it } from "vitest";
import type { ConversationContext } from "@/lib/guest-ai/orchestrator/contracts";
import { declaredOther } from "@/lib/guest-ai/validation/name-claims";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import { runTurnChain, type ChainDossiers, type ChainOutcome } from "@/lib/guest-ai/turn-chain";
import type { Suspicion } from "@/lib/guest-ai/validation/commitment-text";
import {
  apartmentFromDossierRow,
  buildTurnUnitRegistry,
  type UnitRegistryDossier,
} from "@/lib/guest-ai/validation/unit-registry";
import { checkUnitMentions } from "@/lib/guest-ai/validation/unit-mentions";
import { conversationContext } from "./helpers/b21-fixtures";
import { ctx, harness, turn, TURN_FIELDS, v6 } from "./helpers/b23-chain";
import { P1, portfolioDb, portfolioTables, T1 } from "./helpers/b22-portfolio";
import { buildPlaybook } from "@/lib/playbook-build";
import { fetchPropertyDossier } from "@/lib/guest-ai/data/property-dossier.server";
import { primaryDossierTarget } from "@/lib/guest-ai/data/property-access.server";
import { issue } from "@/lib/guest-ai/trust";
import type { ValidatedTurn } from "@/lib/guest-ai/types";

const context = (tenantId = "t1") => {
  const base = conversationContext({ phase: "pre_stay", stay: null });
  return {
    ...base,
    guest: {
      ...base.guest,
      property: { ...base.guest.property, tenantId, name: "Apê Exemplo", listingFacts: null },
      calendar: null,
    },
  } as unknown as ConversationContext;
};
const reg = (
  o: {
    apt?: string | null;
    source?: string[];
    dossiers?: UnitRegistryDossier[];
    tenant?: string;
  } = {},
) =>
  buildTurnUnitRegistry({
    tenantId: "t1",
    propertyId: "p1",
    context: context(o.tenant),
    calendarInPrompt: false,
    complexInPrompt: false,
    dossiers: o.dossiers ?? [],
    portfolioEvidence: [],
    historyTexts: [],
    primaryApartmentNumber: o.apt ?? null,
    sourceTexts: o.source ?? [],
  });
const alt = (publicName: string, id: string): UnitRegistryDossier => ({
  ref: id,
  role: "candidate",
  propertyId: id,
  tenantId: "t1",
  publicName,
  availability: { status: "not_consulted" },
});

describe("o que o cadastro e o Dossiê dizem é fato", () => {
  it("número do próprio apartamento com bloco no cadastro (o caso barrado em produção)", () => {
    for (const row of ["Apto 202, Bloco 1 · Vaga 14", "Apto 202 (Torre B)", "Apto 202; Bloco 1"])
      expect(apartmentFromDossierRow(row), row).toBe("202");
    expect(apartmentFromDossierRow("Apto Bloco 1, 202")).toBeNull();
    const apt = apartmentFromDossierRow("Apto 202, Bloco 1");
    expect(checkUnitMentions("Seu apartamento 202 fica no Bloco 1.", reg({ apt })).blocks).toEqual(
      [],
    );
  });
  it("unidade escrita no Dossiê do imóvel pode ser citada, nunca oferecida", () => {
    const r = reg({ source: ["Retire a chave no Apto 305, com a vizinha."] });
    expect(checkUnitMentions("A chave fica no apartamento 305.", r).blocks).toEqual([]);
    expect(checkUnitMentions("A chave fica no apartamento 306.", r).blocks).toEqual([
      "text_unit_unverified",
    ]);
    expect(checkUnitMentions("Posso reservar o apartamento 305 para você.", r).blocks).toEqual([
      "text_unit_unverified",
    ]);
  });
  it("Dossiê de outra conta não prova nada", () => {
    const r = reg({ tenant: "t2", source: ["Retire a chave no Apto 305."] });
    expect(checkUnitMentions("A chave fica no apartamento 305.", r).blocks).toEqual([
      "text_unit_unverified",
    ]);
  });
  it("duas unidades reais com o mesmo número: citar pode, oferecer não", () => {
    const r = reg({ apt: "202", dossiers: [alt("Apartamento 202", "alt1")] });
    expect(checkUnitMentions("Seu apartamento 202 fica no segundo andar.", r).blocks).toEqual([]);
    expect(checkUnitMentions("Tenho o apartamento 202 livre para você.", r).blocks).toEqual([
      "text_unit_unverified",
    ]);
  });
});

/** Dossiê emitido pelo carregador real, com o número do cadastro no formato visto em produção. */
const loadDossiers = async (): Promise<ChainDossiers> => {
  const tables = portfolioTables();
  Object.assign(
    tables["properties"]!.find((p) => p["id"] === P1)!,
    {
      in_condominium: true,
      apartment_number: "202, Bloco 1",
    },
  );
  tables["property_faqs"]!.push({
    id: "faq-k",
    property_id: P1,
    question: "Onde pego a chave?",
    answer: "Com a vizinha, no apartamento 305.",
    position: 2,
  });
  const { db } = portfolioDb(tables);
  const primary = await fetchPropertyDossier(primaryDossierTarget(ownTurn(), ["P", "G"]), {
    db,
    now: () => new Date("2026-11-03T12:00:00Z"),
    buildPlaybook: buildPlaybook as never,
  });
  return { primary, candidates: [] };
};
const ownTurn = () =>
  issue("turn", { ...TURN_FIELDS, propertyId: P1, tenantId: T1 }) as ValidatedTurn;
const says = (...names: Array<[string, "lodging" | "other"]>) => ({
  nameClaims: names.map(([name, is]) => ({ name, is })),
});
/** Uma tentativa; `after` é a anterior, cujas suspeitas voltaram para a IA, como o turno faz. */
const chain = (
  reply: string,
  after: ChainOutcome | null = null,
  over: Record<string, unknown> = {},
) => {
  const h = harness(v6({ reply, ...over }), { loadContext: async () => ctx() });
  return runTurnChain(
    {
      turn: turn(),
      traceId: "t",
      batch: null,
      retryNote: after ? "semantic_block" : null,
      conductAsWarning: after !== null,
      reviewedSuspicions: (after as { suspicions?: Suspicion[] } | null)?.suspicions ?? [],
    },
    h.deps,
  );
};

describe("nome próprio lido como acomodação: quem sabe é a IA", () => {
  it.each([
    ["passeio", "Macuco Safari", "Vale a pena reservar o Macuco Safari com antecedência."],
    ["restaurante", "Cobertura Skye", "Para jantar, a Cobertura Skye tem vista para o rio."],
    ["prédio", "Loft Business", "A entrada é pela Rua das Flores, ao lado do Loft Business."],
  ])("%s: a 1ª vez pede releitura; declarado como outra coisa, a resposta sai", async (_n, name, reply) => {
    const first = await chain(reply);
    expect(first.kind).toBe("refused");
    expect(first.audit.semanticBlocks).toEqual(["text_unit_unverified"]);
    const second = await chain(reply, first, says([name, "other"]));
    expect(second).toMatchObject({ kind: "reply", decision: { reply } });
    expect(second.audit.checks.wordWarnings).toEqual(["text_unit_unverified"]);
  });
  it("acomodação inventada, sugerida sem falar em disponível: sem declaração que a libere, segue recusada", async () => {
    const reply = "Vale a pena conhecer o Refúgio do Lago, o Loft Aurora é ótimo para casal.";
    const first = await chain(reply);
    expect((first as { suspicions?: Suspicion[] }).suspicions?.map((x) => x.object)).toContain("acomodacao");
    for (const over of [
      {},
      { nameClaims: "outra coisa" },
      { nameClaims: [] },
      says(["Loft Aurora", "lodging"]),
      says(["Loft Aurora", "lodging"], ["Aurora", "other"]),
      says(["Macuco Safari", "other"]),
    ]) {
      const o = await chain(reply, first, over);
      expect(o, JSON.stringify(over)).toMatchObject({ kind: "refused", audit: { semanticBlocks: ["text_unit_unverified"] } });
    }
  });
  it("a declaração não vale para número, oferta nem disponibilidade sem prova", async () => {
    for (const [reply, name] of [
      ["A chave fica no apartamento 305.", "apartamento 305"],
      ["Nessas datas o Refúgio do Lago está disponível.", "Refúgio do Lago"],
      ["Posso reservar o Loft Refúgio para vocês.", "Loft Refúgio"],
      ["O apartamento está disponível nessas datas. Pode reservar o Refúgio Azul.", "Refúgio Azul"],
    ] as const) {
      const first = await chain("Vale a pena reservar o Macuco Safari com antecedência.");
      expect((await chain(reply, first, says([name, "other"]))).kind, reply).toBe("refused");
    }
  });
  it("sem nome acusado, a declaração não existe no contrato nem no roteiro", async () => {
    expect((await chain("Oi, tudo bem?", null, says(["Macuco Safari", "other"]))).kind).not.toBe("reply");
    expect(buildSystemPrompt("airbnb")).not.toContain("nameClaims");
    expect(buildSystemPrompt("airbnb", undefined, { nameClaims: true })).toContain('"nameClaims"');
  });
  it("nome que a IA não releu é suspeita nova", async () => {
    const first = await chain("Vale a pena reservar o Macuco Safari com antecedência.");
    expect(
      (
        await chain(
          "Vale a pena reservar o Kattamaram Jantar com antecedência.",
          first,
          says(["Kattamaram Jantar", "other"]),
        )
      ).kind,
    ).toBe("refused");
  });
  it.each([
    ["hospedagem disponível", "Nessas datas o Refúgio do Lago está disponível.", {}],
    ["hospedagem oferecida", "Vocês podem ficar no Refúgio do Lago.", {}],
    ["unidade com núcleo", "Posso reservar o Loft Refúgio para vocês.", {}],
    ["número que nenhuma fonte traz", "A chave fica no apartamento 305.", {}],
    [
      "alternativa declarada",
      "Vale a pena reservar o Refúgio Azul com antecedência.",
      { strategy: "suggest_alternatives" },
    ],
    [
      "disponibilidade na mesma resposta",
      "O apartamento está disponível nessas datas. Pode reservar o Refúgio Azul.",
      {},
    ],
    [
      "nome de passeio junto de número inventado",
      "Reserve o Macuco Safari. A chave fica no apartamento 305.",
      {},
    ],
    [
      "link de outro anúncio",
      "Pode reservar o Macuco Safari: https://www.airbnb.com.br/rooms/9000009",
      {},
    ],
  ])("%s: recusa também depois da releitura", async (_n, reply, over) => {
    const first = await chain(reply, null, over);
    expect(first.kind).toBe("refused");
    const o = await chain(reply, first, over);
    expect(o.kind).toBe("refused");
    expect(o.audit.checks.wordWarnings).toBeUndefined();
  });
  it("a nota diz que a leitura pode ter se enganado e manda conferir número", () => {
    const p = buildSystemPrompt("airbnb", undefined, {
      retryNote: "semantic_block text_unit_unverified",
    });
    expect(p).toMatch(/leitura automática se enganou: mantenha-o/);
    expect(p).toMatch(/Número de unidade: confira no contexto/);
  });
});

describe("cadeia, com o Dossiê real", () => {
  const run = async (reply: string) => {
    const base = ctx();
    const own = {
      ...base,
      guest: { ...base.guest, property: { ...base.guest.property, id: P1, tenantId: T1 } },
    } as unknown as ConversationContext;
    const loaded = await loadDossiers();
    const h = harness(v6({ reply }), {
      loadContext: async () => own,
      loadDossiers: async () => loaded,
    });
    return runTurnChain({ turn: ownTurn(), traceId: "t", batch: null }, h.deps);
  };
  it("o apartamento do hóspede e o que o Dossiê cita saem de primeira; número inventado não", async () => {
    expect((await run("Seu apartamento 202 fica no Bloco 1.")).kind).toBe("reply");
    expect((await run("A chave está com a vizinha, no apartamento 305.")).kind).toBe("reply");
    const o = await run("A chave está com a vizinha, no apartamento 306.");
    expect(o).toMatchObject({
      kind: "refused",
      audit: { semanticBlocks: ["text_unit_unverified"] },
    });
  });
});

describe("nomes parecidos e nome contido em outro", () => {
  const reply = "O Studio Mar Azul fica perto do restaurante Mar Azul.";
  const as = (...c: Array<[string, "lodging" | "other"]>) => c.map(([name, is]) => ({ name, is }));
  it("a declaração do restaurante não libera a acomodação de mesmo nome", () => {
    expect(declaredOther("studio mar azul", reply, as(["Studio Mar Azul", "lodging"], ["Mar Azul", "other"]))).toBe(false);
  });
  it("nome só parecido, ou que é pedaço de palavra, não conta como o mesmo", () => {
    expect(declaredOther("studio mar azul", reply, as(["Studio Mar Azuis", "other"]))).toBe(false);
    expect(declaredOther("studio mar azul", reply, as(["Azu", "other"]))).toBe(false);
    expect(declaredOther("loft marina", "O Loft Marina e o Loft Mariana", as(["Loft Mariana", "other"]))).toBe(false);
  });
  it("recorte maior ou menor do mesmo nome conta", () => {
    const t = "Visite a Cobertura Skye Rooftop hoje.";
    expect(declaredOther("cobertura skye", t, as(["Cobertura Skye Rooftop", "other"]))).toBe(true);
    expect(declaredOther("cobertura skye rooftop hoje", t, as(["Cobertura Skye Rooftop", "other"]))).toBe(true);
  });
});
