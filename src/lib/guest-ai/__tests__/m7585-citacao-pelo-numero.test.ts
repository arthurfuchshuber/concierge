/**
 * M7.5.85: citar uma unidade, sem oferecer, é conferido pelo NÚMERO. Como chamá-la (studio, apartamento, "a 102") é da
 * IA; o fato é o número existir na conversa, no Dossiê do imóvel ou no cadastro da conta. Oferta, valor, disponibilidade
 * e acesso seguem com a prova de sempre. Valores sintéticos; só o modelo é falso.
 */
import { describe, expect, it } from "vitest";
import type { HistoryRow } from "@/lib/guest-ai/history";
import type { ConversationContext } from "@/lib/guest-ai/orchestrator/contracts";
import { runTurnChain, saidInConversation } from "@/lib/guest-ai/turn-chain";
import {
  buildTurnUnitRegistry,
  type UnitRegistryDossier,
} from "@/lib/guest-ai/validation/unit-registry";
import { checkUnitMentions } from "@/lib/guest-ai/validation/unit-mentions";
import { conversationContext } from "./helpers/b21-fixtures";
import { harness, history, turn, v6 } from "./helpers/b23-chain";

const reg = (o: { said?: string[]; source?: string[]; near?: string; name?: string; tenant?: string }) => {
  const base = conversationContext({ phase: "pre_stay", stay: null });
  const context = {
    ...base,
    guest: {
      ...base.guest,
      property: {
        ...base.guest.property,
        tenantId: o.tenant ?? "t1",
        name: o.name ?? "Apê Exemplo",
        listingFacts: null,
      },
      calendar: null,
    },
  } as unknown as ConversationContext;
  const near: UnitRegistryDossier[] = o.near
    ? [
        {
          ref: "n1",
          role: "candidate",
          propertyId: "n1",
          tenantId: "t1",
          publicName: o.near,
          availability: { status: "not_consulted" },
        },
      ]
    : [];
  return buildTurnUnitRegistry({
    tenantId: "t1",
    propertyId: "p1",
    context,
    calendarInPrompt: false,
    complexInPrompt: false,
    dossiers: near,
    portfolioEvidence: [],
    historyTexts: o.said ?? [],
    primaryApartmentNumber: null,
    sourceTexts: o.source ?? [],
  });
};
const CITE = "Sobre a chave do apartamento 102, a equipe confere.";
const check = (o: Parameters<typeof reg>[0], reply = CITE) =>
  checkUnitMentions(reply, reg(o), { numberProves: true });

describe("o número existe em alguma fonte: citar passa, com qualquer nome", () => {
  it.each([
    ["só o número, na conversa", { said: ["a chave do 102 está com vocês?"] }],
    ["número no fim da frase", { said: ["Estou no 102."] }],
    ["outro tipo, na conversa", { said: ["vi o studio 102 no prédio"] }],
    ["outro tipo, no Dossiê", { source: ["A chave reserva fica no studio 102."] }],
    ["outro tipo, no cadastro", { near: "Studio 102" }],
  ])("%s", (_n, o) => {
    const r = check(o);
    expect(r.blocks).toEqual([]);
    expect(r.summary.citedByNumber).toBe(1);
    // sem a permissão de quem lê a resposta inteira, vale a regra de antes
    expect(checkUnitMentions(CITE, reg(o)).blocks).toEqual(["text_unit_unverified"]);
  });
  it("o próprio imóvel, chamado de apartamento", () => {
    expect(check({ name: "Studio 101" }, "Seu apartamento 101 fica no térreo.").blocks).toEqual([]);
  });
  it("o resumo leva só a contagem, sem número nem texto", () => {
    expect(JSON.stringify(check({ said: ["a chave do 102"] }).summary)).not.toContain("102");
  });
});

describe("o que não é número de unidade não prova", () => {
  it.each([
    ["em lugar nenhum", { said: ["Oi, tudo bem?"] }],
    ["outro número", { said: ["a chave do 103"] }],
    ["valor", { said: ["paguei R$ 102 de taxa"] }],
    ["valor com centavos", { said: ["deu 102,50 no total"] }],
    ["valor com a moeda depois", { said: ["foram 102 reais"] }],
    ["data", { said: ["chego em 10/2, ou 10-2"] }],
    ["hora", { said: ["chego 10:2"] }],
    ["telefone", { said: ["me ligue: +55 45 99102-1020 ou 45 3102 0102"] }],
    ["número maior", { said: ["protocolo 51020 e código 1.102"] }],
    ["quantidade", { said: ["somos 102 pessoas"] }],
    ["pedaço de palavra", { said: ["reserva HM102X"] }],
    ["número solto no Dossiê", { source: ["São 102 degraus até a portaria."] }],
    ["Dossiê de outra conta", { source: ["A chave fica no studio 102."], tenant: "t2" }],
  ])("%s", (_n, o) => {
    expect(check(o).blocks).toEqual(["text_unit_unverified"]);
  });
  it("um ou dois algarismos sozinhos não se distinguem de hora, dia ou contagem", () => {
    const reply = "Sobre o apartamento 12, a equipe confere.";
    expect(check({ said: ["chego dia 12"] }, reply).blocks).toEqual(["text_unit_unverified"]);
    expect(check({ said: ["é o studio 12"] }, reply).blocks).toEqual([]);
  });
  it("oferta continua exigindo o mesmo tipo", () => {
    for (const reply of [
      "Posso reservar o apartamento 102 para você.",
      "O apartamento 102 está livre nessas datas.",
    ])
      expect(check({ said: ["a chave do 102", "studio 102"] }, reply).blocks, reply).toContain(
        "text_unit_unverified",
      );
  });
});

describe("fonte é só o que foi dito de fato", () => {
  it.each([
    ["guest", "recorded", "airbnb", true],
    ["team", "recorded", "airbnb", true],
    ["team", "failed", "airbnb", false],
    ["legacy_ai", "delivered", "airbnb", true],
    ["legacy_ai", "sent", "whatsapp", true],
    ["legacy_ai", "failed", "airbnb", false],
    ["legacy_ai", "recorded", "airbnb", false],
    ["legacy_ai", "recorded", "guide_chat", true],
    ["system", "recorded", "airbnb", false],
    ["unknown", "delivered", "airbnb", false],
  ] as const)("%s, %s, %s: %s", (speaker, delivery, channel, ok) => {
    expect(saidInConversation({ speaker, delivery, channel })).toBe(ok);
  });
});

describe("cadeia inteira", () => {
  const run = async (said: Partial<HistoryRow>, reply = CITE, over: Record<string, unknown> = {}) => {
    const h = harness(v6({ reply, ...over }), {
      loadHistory: async () => history("A equipe já viu isso?", [said]),
    });
    return { o: await runTurnChain({ turn: turn(), traceId: "t", batch: null }, h.deps), h };
  };
  const GUEST = { role: "user", sender_type: "guest", content: "e a chave do 102?" };
  it("o hóspede falou do 102: a resposta sai de primeira, com uma chamada ao modelo", async () => {
    const { o, h } = await run(GUEST);
    expect(o).toMatchObject({ kind: "reply", decision: { reply: CITE } });
    expect(h.calls.generate).toBe(1);
  });
  it("mensagem da IA que falhou, ou que não consta como enviada, não prova", async () => {
    const ai = { sender_type: "ai", channel: "airbnb", content: "a chave do studio 102" };
    for (const delivery_status of ["failed", null])
      expect((await run({ ...ai, delivery_status })).o).toMatchObject({
        kind: "refused",
        audit: { semanticBlocks: ["text_unit_unverified"] },
      });
    expect((await run({ ...ai, delivery_status: "sent" })).o.kind).toBe("reply");
  });
  it("o rascunho recusado da própria IA não vira prova na tentativa seguinte", async () => {
    const h = harness(v6({ reply: CITE }));
    for (const retryNote of [null, "semantic_block"])
      expect(
        (await runTurnChain({ turn: turn(), traceId: "t", batch: null, retryNote }, h.deps)).kind,
      ).toBe("refused");
  });
  it.each([
    ["valor", `${CITE} A taxa é R$ 80,00.`, {}],
    ["disponibilidade", `${CITE} O studio está disponível nessas datas.`, {}],
    ["acesso", `${CITE} Vou te enviar a senha da porta agora.`, {}],
    ["alternativa declarada", CITE, { strategy: "suggest_alternatives" }],
  ])("com %s na mesma resposta, vale a prova inteira", async (_n, reply, over) => {
    const { o } = await run(GUEST, reply, over);
    expect(o.kind).toBe("refused");
    expect(o.audit.semanticBlocks).toContain("text_unit_unverified");
  });
  it("entrega de senha declarada pela IA também pede a prova inteira", async () => {
    const h = harness(v6({ reply: CITE, credentialIntent: "would_deliver" }), {
      loadHistory: async () => history("A equipe já viu isso?", [GUEST]),
      // só a conferência de fatos interessa aqui: a de forma recusaria antes, por não haver o espaço da senha
      validators: { structural: () => ({ verdict: "pass" as const, blocks: [] }) },
    });
    const o = await runTurnChain({ turn: turn(), traceId: "t", batch: null }, h.deps);
    expect(o.audit.semanticBlocks).toContain("text_unit_unverified");
  });
});
