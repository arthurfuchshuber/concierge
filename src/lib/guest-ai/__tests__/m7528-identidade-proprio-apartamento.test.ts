/**
 * M7.5.28 (GUEST-OWN-UNIT-IDENTITY): o número do cadastro do PRÓPRIO imóvel é identidade no registro de unidades.
 * Regressão de 06/12 (Etapa 2.1B): a IA citava "apartamento NNN" (o próprio) e o validador barrava a orientação de acesso.
 * Valores sintéticos; sem dado de hóspede.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { ConversationContext } from "@/lib/guest-ai/orchestrator/contracts";
import { apartmentFromDossierRow, buildTurnUnitRegistry, ownApartmentToken } from "@/lib/guest-ai/validation/unit-registry";
import { checkUnitMentions } from "@/lib/guest-ai/validation/unit-mentions";
import { conversationContext } from "./helpers/b21-fixtures";

const T1 = "t1";
const ctxOf = (name = "Studio Exemplo", tenant = T1): ConversationContext => {
  const base = conversationContext({ phase: "pre_stay", stay: null });
  return {
    ...base,
    guest: { ...base.guest, property: { ...base.guest.property, tenantId: tenant, name, listingFacts: null }, calendar: null },
  } as unknown as ConversationContext;
};
const reg = (apt: string | null | undefined, o: { name?: string; tenant?: string; propertyId?: string } = {}) =>
  buildTurnUnitRegistry({
    tenantId: T1,
    propertyId: o.propertyId ?? "p1",
    context: ctxOf(o.name, o.tenant),
    calendarInPrompt: false,
    complexInPrompt: false,
    dossiers: [],
    portfolioEvidence: [],
    historyTexts: [],
    primaryApartmentNumber: apt,
  });
const blocks = (text: string, r: ReturnType<typeof reg>) => checkUnitMentions(text, r).blocks;

describe("M7.5.28 · número do próprio apartamento", () => {
  it("sem o número do cadastro o nome do próprio apartamento não é reconhecido (a regressão)", () => {
    expect(blocks("Seu apartamento 202 fica no segundo andar.", reg(null)).length).toBeGreaterThan(0);
  });

  it("com o número do cadastro, 'apartamento', 'apto' e 'unidade' com o número próprio passam", () => {
    const r = reg("202");
    for (const t of ["Seu apartamento 202 fica no segundo andar.", "O apto 202 é o da esquerda.", "A unidade 202 tem entrada pelo bloco B."]) {
      expect(blocks(t, r), t).toEqual([]);
    }
  });

  it("número de OUTRO imóvel continua barrado", () => {
    expect(blocks("O apartamento 305 é o da direita.", reg("202")).length).toBeGreaterThan(0);
    expect(blocks("O apto 305 é o da direita.", reg("202")).length).toBeGreaterThan(0);
    expect(blocks("A unidade 305 é a da direita.", reg("202")).length).toBeGreaterThan(0);
  });

  it("só identidade: o número não cria período, disponibilidade nem oferta", () => {
    const p = reg("202").entries.find((e) => e.primary)!;
    expect(p.periods).toEqual([]);
    expect(p.offerPeriods).toEqual([]);
    expect(blocks("Posso reservar o apartamento 202 para você de 10 a 12 de janeiro.", reg("202")).length).toBeGreaterThan(0);
  });

  it("valor inválido não vira identidade (vazio, sem dígito, longo, com símbolos ou texto livre)", () => {
    for (const bad of [null, undefined, "", "  ", "bloco", "1234567", "20 2", "202; DROP", "Apto 202 · vaga 3", "12_3", "12/3", "12.3", "12#3", "-", "A-B"]) {
      expect(ownApartmentToken(bad as string | null), String(bad)).toBeNull();
      expect(reg(bad as string | null).entries.find((e) => e.primary)!.names, String(bad)).not.toContain("Apartamento 202");
    }
    expect(ownApartmentToken(" 202 ")).toBe("202");
    expect(ownApartmentToken("12B")).toBe("12B");
  });

  it("contexto de outra conta ou de outro imóvel não recebe identidade (fail-closed)", () => {
    expect(reg("202", { tenant: "t2" }).entries.some((e) => e.names.some((n) => /202/.test(n)))).toBe(false);
    expect(reg("202", { propertyId: "p9" }).entries.some((e) => e.names.some((n) => /202/.test(n)))).toBe(false);
  });

  it("bloco, andar e garagem não viram identidade", () => {
    const r = reg("202");
    for (const t of ["Seu apartamento fica no bloco 25.", "É no segundo andar, vaga 14."]) {
      expect(blocks(t, r), t).toEqual([]);
    }
  });

  it("hífen é permitido no padrão cadastral (101-A, 12-3); outros símbolos não", () => {
    expect(ownApartmentToken("101-A")).toBe("101-A");
    expect(ownApartmentToken("12-3")).toBe("12-3");
    expect(ownApartmentToken("12_3")).toBeNull();
    expect(ownApartmentToken("12/3")).toBeNull();
  });

  it("a linha do Dossiê dá só a parte do apartamento (sem vaga, andar ou texto solto)", () => {
    expect(apartmentFromDossierRow("Apto 202 · Vaga 14")).toBe("202");
    expect(apartmentFromDossierRow("Apto 12B")).toBe("12B");
    expect(apartmentFromDossierRow("Vaga 14")).toBeNull();
    expect(apartmentFromDossierRow("Garagem coberta, Apto 202")).toBeNull();
    expect(apartmentFromDossierRow("Apto sem número")).toBeNull();
    expect(apartmentFromDossierRow("")).toBeNull();
    expect(apartmentFromDossierRow(null)).toBeNull();
  });

  it("duas unidades reais com o mesmo número: citar pode (M7.5.60), oferecer segue barrado", () => {
    const r = buildTurnUnitRegistry({
      tenantId: T1,
      propertyId: "p1",
      context: ctxOf(),
      calendarInPrompt: false,
      complexInPrompt: false,
      dossiers: [{ ref: "alt", role: "candidate", propertyId: "p2", tenantId: T1, publicName: "Apartamento 202", availability: { status: "confirmed_available" } }],
      portfolioEvidence: [],
      historyTexts: [],
      primaryApartmentNumber: "202",
    });
    expect(checkUnitMentions("Seu apartamento 202 fica no segundo andar.", r).blocks).toEqual([]);
    expect(checkUnitMentions("Tenho o apartamento 202 livre para você.", r).blocks.length).toBeGreaterThan(0);
  });

  it("a cadeia só lê o número do Dossiê principal do MESMO imóvel e da MESMA conta do turno", () => {
    const src = readFileSync("src/lib/guest-ai/turn-chain.ts", "utf8");
    const i = src.indexOf("let primaryApartmentNumber");
    expect(i).toBeGreaterThan(0);
    const block = src.slice(i, i + 500);
    expect(block).toMatch(/pDos\.propertyId === turn\.propertyId && pDos\.tenantId === turn\.tenantId/);
    expect(block).toMatch(/PRIMARY_APARTMENT_ENTRY/);
  });
});
