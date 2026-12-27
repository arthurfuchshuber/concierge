/**
 * M7.5.51 (26/12/2026, titular): unidades do mesmo endereço formam um só ambiente. As frases abaixo têm a forma das de
 * produção (Studios 101 a 105 e o endereço da pousada), sem dado de hóspede.
 */
import { describe, expect, it } from "vitest";
import { buildGuestContext } from "@/lib/guest-ai/context/builder.server";
import { composeTurnPrompt } from "@/lib/guest-ai/composer";
import { loadSamePlace, SAME_PLACE_LIMITS } from "@/lib/guest-ai/data/same-place.server";
import { normalizeHistory } from "@/lib/guest-ai/history";
import { buildPropertyComplex } from "@/lib/guest-ai/property-complex";
import { buildSamePlace, samePlaceFactValue, SAME_PLACE_MAX_CHARS, SAME_PLACE_READING, type SamePlaceUnit } from "@/lib/guest-ai/same-place";
import { SECRET_SCRUBBER } from "@/lib/guest-ai/secret-scrub";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import { buildReadOnlyAssistantTools } from "@/lib/assistant/tools-readonly.server";
import { complexKey } from "@/lib/assistant/portfolio-360";
import { CONV, MSG, conversationContext, row } from "./helpers/b21-fixtures";
import { IDS, makeDb } from "./helpers/fixtures";

const UPSTAIRS = "Localizado no piso térreo, enquanto o andar superior conta com unidades residenciais independentes.";
const DOGS = "Há moradores no piso superior que possuem cachorros de estimação.";
const fact = (key: string, content: string) => ({ key, content });
const unit = (id: string, facts: SamePlaceUnit["facts"], over: Partial<SamePlaceUnit> = {}): SamePlaceUnit => ({ id, name: `Studio ${id}`, facts, learnings: [], ...over });
const s105 = unit("105", [fact("comodidade_estacionamento_e_instalacoes", "• Casa de um piso\n• Estacionamento gratuito no local")]);
const build = (self: SamePlaceUnit, others: SamePlaceUnit[], reserved = true) => buildSamePlace(self, others, { reserved });
const texts = (self: SamePlaceUnit, others: SamePlaceUnit[], reserved = true) => (build(self, others, reserved)?.lines ?? []).map((l) => l.text);

describe("o que atravessa", () => {
  it("caso de origem: a unidade recebe o aviso do andar de cima, uma vez, com todas as origens", () => {
    const p = build(s105, [unit("103", [fact("aviso_2", UPSTAIRS)]), unit("101", [fact("seguranca_publica", `Barulho em potencial\n${UPSTAIRS}`), fact("aviso_0", UPSTAIRS), fact("aviso_1", DOGS)])]);
    expect(p?.lines).toEqual([
      { text: UPSTAIRS, field: "aviso", from: ["Studio 101", "Studio 103"] },
      { text: DOGS, field: "aviso", from: ["Studio 101"] },
      { text: "Barulho em potencial", field: "seguranca", from: ["Studio 101"] },
    ]);
  });
  it("o que esta unidade também diz vai na lista das iguais, mesmo com outro marcador, emoji ou campo", () => {
    const self = unit("3", [fact("descricao_0", "🏊 Piscina compartilhada;")]);
    expect(build(self, [unit("4", [fact("comodidade_ar_livre", "• PISCINA COMPARTILHADA")])])?.lines).toEqual([{ text: "PISCINA COMPARTILHADA", field: "comodidade", from: ["Studio 4"], shared: true }]);
    expect(build(unit("3", [], { learnings: [{ category: "vizinhanca", statement: "Rua tranquila à noite." }] }), [unit("4", [fact("aviso_0", "Rua tranquila à noite.")])])?.lines).toMatchObject([{ shared: true }]);
  });
  it("M7.5.81: pergunta sobre a vizinha que diz o mesmo tem resposta, no campo e na primeira frase do anúncio", () => {
    const studio = (n: string, extra: SamePlaceUnit["facts"] = []) =>
      unit(n, [fact("estrutura_imovel", "Área: 35 m²\nAndar do imóvel: térreo"), fact("descricao_0", `Studio n° ${n} térreo, completo e a poucos minutos do Paraguai:\n🤲 𝗩𝗢𝗖𝗘̂ 𝗥𝗘𝗖𝗘𝗕𝗘𝗥𝗔́:\n1 edredom por cama`), ...extra]);
    const v = samePlaceFactValue(build(studio("104"), [studio("105"), studio("101", [fact("aviso_0", UPSTAIRS)])])!) as Record<string, Array<{ texto: string; dito_por: string[] }>>;
    expect(v["iguais_a_esta"]!.map((l) => [l.texto, l.dito_por])).toEqual([["Andar do imóvel: térreo", ["Studio 101", "Studio 105"]], ["1 edredom por cama", ["Studio 101", "Studio 105"]]]);
    expect(v["frases"]!.map((l) => l.texto)).toEqual([UPSTAIRS, "Studio n° 101 térreo, completo e a poucos minutos do Paraguai:", "Studio n° 105 térreo, completo e a poucos minutos do Paraguai:"]);
    expect(SAME_PLACE_READING).toContain("sem perguntar à equipe o que já está ali");
  });
  it("M7.5.81: o que nunca atravessa segue fora também quando as duas dizem igual", () => {
    const both = [fact("regras_publicas", "Proibido fumar"), fact("aviso_0", "Proibido fumar\nA senha do portão é 482915.\nA lavanderia custa R$ 20.")];
    expect(build(unit("3", both), [unit("4", both)])).toBeNull();
  });
  it("contradição chega inteira, com quem diz cada lado", () => {
    const p = build(unit("9", []), [unit("101", [fact("estrutura_imovel", "Pavimentos do edifício/casa: 2")]), unit("103", [fact("estrutura_imovel", "Pavimentos do edifício/casa: 1")])]);
    expect(p?.lines.map((l) => [l.text, l.from])).toEqual([["Pavimentos do edifício/casa: 2", ["Studio 101"]], ["Pavimentos do edifício/casa: 1", ["Studio 103"]]]);
  });
  it("ensino aprovado da equipe entra com origem; o de equipamento e manutenção, só com reserva ativa", () => {
    const other = unit("4", [], { learnings: [{ category: "duvidas_frequentes", statement: "A propriedade possui 4 studios no mesmo espaço." }, { category: "equipamentos", statement: "O disjuntor geral fica no corredor." }, { category: "manutencao", statement: "A bomba da piscina liga sozinha." }] });
    expect(texts(s105, [other])).toHaveLength(3);
    expect(texts(s105, [other], false)).toEqual(["A propriedade possui 4 studios no mesmo espaço."]);
    expect(build(s105, [other])?.lines[0]).toMatchObject({ field: "equipe", from: ["Studio 4"] });
  });
  it("cadastro público (pergunta frequente, campo próprio) entra; o que esta já tem, marcado", () => {
    const p = build({ ...s105, notes: ["Tem mercado perto?: Sim, na esquina."] }, [unit("4", [], { notes: ["Tem mercado perto?: Sim, na esquina.", "Salão de festas: fica\nno térreo do prédio."] })]);
    expect(p?.lines).toEqual([{ text: "Salão de festas: fica no térreo do prédio.", field: "cadastro", from: ["Studio 4"] }, { text: "Tem mercado perto?: Sim, na esquina.", field: "cadastro", from: ["Studio 4"], shared: true }]);
  });
  it("da descrição, vale o que situa o local, inclusive depois de uma seção reservada", () => {
    const d = "𝗦𝗘𝗚𝗨𝗥𝗔𝗡𝗖̧𝗔:\nCerca elétrica e câmeras externas.\n🕰️ 𝗖𝗛𝗘𝗖𝗞-𝗜𝗡 & 𝗖𝗛𝗘𝗖𝗞𝗢𝗨𝗧:\nOs horários não são flexíveis.\n🚘 𝗚𝗔𝗥𝗔𝗚𝗘𝗠:\nPortão eletrônico, sem cobertura.";
    expect(texts(s105, [unit("101", [fact("descricao_1", d)])])).toEqual(["Cerca elétrica e câmeras externas.", "Portão eletrônico, sem cobertura."]);
  });
});

describe("o que nunca atravessa", () => {
  const bait = "ISCA que nao pode passar";
  it.each([
    "regras", "regras_publicas", "regras_anfitriao", "horarios", "horario_silencio", "precos", "cancelamento", "estadia", "boas_vindas", "como_chegar", "instrucoes_checkin",
    "tarefas_checkout", "manual_casa_anuncio", "acesso_hospede", "interacao_hospede", "identificacao", "capacidade_publica", "onde_dormir", "selos_anuncio", "tipo_imovel", "fotos_legendas",
    "comodidade_climatizacao", "comodidade_cozinha_e_sala_de_jantar", "comodidade_banheiro", "comodidade_servicos", "comodidades_ausentes", "comodidades_ausentes_api",
    "extra_descriptions_space", "extra_pricing_settings_weekend_price", "campo_novo", "constructor",
  ])("campo %s", (key) => expect(build(s105, [unit("101", [fact(key, bait)])])).toBeNull());
  it.each([
    ["preço", "A lavanderia do prédio custa R$ 20."],
    ["preço por extenso", "A lavanderia do prédio custa 20 reais."],
    ["telefone", "O zelador atende no (45) 90000-0000."],
    ["e-mail", "Fale com a portaria em portaria@exemplo.com."],
    ["nome de pessoa", "A Dona Marta cuida do jardim."],
    ["credencial", "A senha do portão é 482915."],
  ])("%s, no anúncio ou no ensino da equipe", (_n, text) => {
    expect(build(s105, [unit("101", [fact("aviso_0", text)], { notes: [text], learnings: [{ category: "vizinhanca", statement: text }] })])).toBeNull();
  });
  it("acesso e regra ensinados para outra unidade ficam nela", () => {
    expect(build(s105, [unit("101", [], { learnings: [{ category: "acesso_e_chegada", statement: "A chave fica no cofre de número 01." }, { category: "regras_da_casa", statement: "Não há guarda-volumes." }] })])).toBeNull();
  });
  it("regra repetida em outro campo, área e método de entrada da outra unidade", () => {
    expect(texts(s105, [unit("101", [fact("regras_publicas", "Proibido fumar"), fact("aviso_0", "Proibido fumar"), fact("estrutura_imovel", "Área: 35 m²\nAndar do imóvel: 2º andar\nMétodo de check-in: cofre")])])).toEqual(["Andar do imóvel: 2º andar"]);
  });
});

describe("tamanho e ordem", () => {
  it("passando do teto, sai primeiro a descrição, e o fato diz quantas saíram", () => {
    const long = Array.from({ length: 80 }, (_, i) => `Frase ${i} ${"x".repeat(100)}`).join("\n");
    const p = build(s105, [unit("101", [fact("descricao_0", long), fact("aviso_0", UPSTAIRS)])])!;
    expect(p.lines[0]!.text).toBe(UPSTAIRS);
    expect(p.lines.reduce((n, l) => n + l.text.length, 0)).toBeLessThanOrEqual(SAME_PLACE_MAX_CHARS);
    expect(p.omitted).toBe(81 - p.lines.length);
    expect(samePlaceFactValue(p)).toMatchObject({ frases_que_nao_couberam: p.omitted });
  });
  it("no teto, a frase igual à desta unidade sai antes da descrição diferente", () => {
    const many = (tag: string) => Array.from({ length: 40 }, (_, i) => `${tag} ${i} ${"x".repeat(100)}`).join("\n");
    const p = build(unit("3", [fact("aviso_0", many("Igual"))]), [unit("4", [fact("aviso_0", many("Igual")), fact("descricao_0", many("Outra"))])])!;
    expect(p.lines.filter((l) => !l.shared)).toHaveLength(40);
    expect(p.omitted).toBe(80 - p.lines.length);
    expect(p.omitted).toBeGreaterThan(0);
  });
  it("a ordem de leitura do banco não muda o texto (cache do prompt), e id não vai ao modelo", () => {
    const [a, b] = [unit("id-a", [fact("aviso_0", UPSTAIRS)], { name: "A", block: "B" }), unit("id-b", [fact("aviso_0", DOGS)], { name: "B" })];
    const one = JSON.stringify(samePlaceFactValue(build(s105, [a, b])!));
    expect(JSON.stringify(samePlaceFactValue(build(s105, [b, a])!))).toBe(one);
    expect(one).not.toContain("id-a");
    expect(one).toContain('"bloco":"B"');
  });
});

type Row = Record<string, unknown>;
const OWNER = "t1";
const PROPS: Row[] = [
  { id: "p105", owner_id: OWNER, name: "Studio 105", short_description: null, address: "Rua Bento Gonçalves, 60, CEP 85868-070", city: "Foz do Iguaçu", archived_at: null },
  { id: "p101", owner_id: OWNER, name: "Studio 101", short_description: null, address: "Rua Bento Gonçalves, 60, Bloco B, Apto 101, CEP 85868-070", city: "Foz do Iguaçu", archived_at: null },
  { id: "p62", owner_id: OWNER, name: "Casa 62", short_description: null, address: "Rua Bento Gonçalves, 62", city: "Foz do Iguaçu", archived_at: null },
  { id: "alheio", owner_id: "t2", name: "Alheio", short_description: null, address: "Rua Bento Gonçalves, 60", city: "Foz do Iguaçu", archived_at: null },
  { id: "arquivado", owner_id: OWNER, name: "Antigo", short_description: null, address: "Rua Bento Gonçalves, 60", city: "Foz do Iguaçu", archived_at: "2026-01-01" },
];
const listing = (id: string, text: string, at = "2026-12-26"): Row => ({ property_id: id, synced_at: at, facts: [{ key: "aviso_0", content: text }], normalized: {} });
const LISTINGS: Row[] = [listing("p101", UPSTAIRS), listing("p101", "Texto antigo do anúncio.", "2026-01-01"), listing("p62", "Do vizinho 62."), listing("alheio", "De outra conta."), listing("arquivado", "De imóvel arquivado.")];
const LEARN: Row[] = [
  { id: "l1", property_id: "p101", category: "vizinhanca", statement: "Há um mercado na esquina do prédio.", source: "team_instruction", status: "approved", decided_at: "2026-12-01" },
  { id: "l2", property_id: "p101", category: "vizinhanca", statement: "Sugestão que ninguém aprovou ainda.", source: "team_instruction", status: "pending", decided_at: null },
];
const FAQS: Row[] = [
  { id: "f1", property_id: "p101", question: "O prédio tem elevador?", answer: "Não tem." },
  { id: "f2", property_id: "p101", question: "Onde fica a chave?", answer: "ISCA de acesso." },
  { id: "f3", property_id: "p101", question: "O zelador mora no prédio?", answer: "ISCA interna." },
  { id: "f4", property_id: "p62", question: "Tem jardim?", answer: "Do vizinho 62." },
];
const FIELDS: Row[] = [
  { property_id: "p101", field_key: "faq:f3", custom_label: null, custom_audience: "I", value: null },
  { property_id: "p101", field_key: "custom:lixo", custom_label: "Coleta de lixo", custom_audience: "P", value: "Caminhão passa às terças." },
  { property_id: "p101", field_key: "custom:interno", custom_label: "Interno", custom_audience: null, value: "ISCA sem marca." },
  { property_id: "p101", field_key: "custom:reserva", custom_label: "Reserva", custom_audience: "G", value: "ISCA só com reserva." },
  { property_id: "p101", field_key: "custom:cred:x", custom_label: "Cofre", custom_audience: "P", value: "ISCA credencial." },
  { property_id: "p101", field_key: "f:bairro", custom_label: null, custom_audience: "P", value: "ISCA campo do sistema." },
];
const TABLES = { properties: PROPS, property_listing_raw_data: LISTINGS, guest_ai_learning_entries: LEARN, property_faqs: FAQS, property_playbook_entries: FIELDS };
/** Aplica os filtros de verdade; `fail` = tabelas ilegíveis. */
function fakeDb(fail: string[] = [], tables: Record<string, Row[]> = TABLES) {
  const calls: string[] = [];
  const from = (t: string) => {
    calls.push(t);
    let rows = [...(tables[t] ?? [])];
    const res = () => (fail.includes(t) ? { data: null, error: { message: "x" } } : { data: rows, error: null });
    const q: Record<string, unknown> = {
      select: () => q, limit: () => q,
      order: (c: string, o?: { ascending?: boolean }) => (rows.sort((a, b) => (o?.ascending === false ? -1 : 1) * String(a[c]).localeCompare(String(b[c]))), q),
      eq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] === v)), q),
      is: (c: string, v: unknown) => ((rows = rows.filter((r) => (r[c] ?? null) === v)), q),
      in: (c: string, v: unknown[]) => ((rows = rows.filter((r) => v.includes(r[c]))), q),
      like: (c: string, v: string) => ((rows = rows.filter((r) => String(r[c]).startsWith(v.replace("%", "")))), q),
      maybeSingle: async () => ({ ...res(), data: res().data?.[0] ?? null }),
      then: (ok: (v: unknown) => unknown) => Promise.resolve(res()).then(ok),
    };
    return q;
  };
  return { from, calls };
}
const asUnit = (r: Row) => ({ id: String(r["id"]), name: String(r["name"]), address: String(r["address"]), city: String(r["city"]) });
const complex = buildPropertyComplex(asUnit(PROPS[0]!), [PROPS[0]!, PROPS[1]!, PROPS[2]!].map(asUnit));

describe("leitura", () => {
  it("lê só as unidades do mesmo endereço, o anúncio mais recente e o ensino aprovado, com o bloco", async () => {
    const r = await loadSamePlace(fakeDb(), "p105", complex, { reserved: false });
    expect(r).toMatchObject({ status: "available", place: { units: [{ id: "p101", block: "B" }], lines: [{ text: UPSTAIRS }, { text: "Há um mercado na esquina do prédio.", field: "equipe" }, { text: "O prédio tem elevador?: Não tem.", field: "cadastro" }, { text: "Coleta de lixo: Caminhão passa às terças." }] } });
    expect(JSON.stringify(r)).not.toMatch(/62\.|outra conta|antigo|ninguém aprovou|ISCA|jardim/);
  });
  it("informação nova do condomínio, ensinada em qualquer unidade, já vale na próxima leitura das outras", async () => {
    const learned = { id: "l3", property_id: "p101", category: "vizinhanca", statement: "O condomínio tem horta comunitária.", source: "team_instruction", status: "approved", decided_at: "2026-12-26" };
    const r = await loadSamePlace(fakeDb([], { ...TABLES, guest_ai_learning_entries: [...LEARN, learned] }), "p105", complex, { reserved: false });
    expect(JSON.stringify(r)).toContain("horta comunitária");
  });
  it("a marca de público não basta: resposta ou campo que fala de acesso, regra, horário ou cobrança da unidade não atravessa", async () => {
    const field = (key: string, label: string, value: string): Row => ({ property_id: "p101", field_key: `custom:${key}`, custom_label: label, custom_audience: "P", value });
    const r = await loadSamePlace(fakeDb([], {
      ...TABLES,
      property_faqs: [
        { id: "a1", property_id: "p101", question: "Como funciona a chegada tarde?", answer: "ISCA: a chave fica no cofre ao lado da porta." },
        { id: "a2", property_id: "p101", question: "Tem alguém no local?", answer: "ISCA marcada: a entrada é pela lateral." },
        { id: "a3", property_id: "p101", question: "Tem jardim no prédio?", answer: "Sim, nos fundos." },
      ],
      property_playbook_entries: [
        { property_id: "p101", field_key: "faq:a2", custom_label: null, custom_audience: "P", value: null },
        field("e", "Recepção", "ISCA: entrada pela porta azul."),
        field("r", "Regras do studio", "ISCA: sem visitas."),
        field("h", "Horário de check-out", "ISCA: até as 11h."),
        field("t", "Taxas", "ISCA: por pessoa extra."),
        field("p", "Lavanderia", "ISCA: custa R$ 20."),
      ],
    }), "p105", complex, { reserved: true });
    expect(JSON.stringify(r)).toContain("Sim, nos fundos.");
    expect(JSON.stringify(r)).not.toContain("ISCA");
  });
  const answered = async (answers: string[]) => {
    const property_faqs = answers.map((answer, i) => ({ id: `s${i}`, property_id: "p101", question: `Como é o prédio ${i}?`, answer }));
    const r = await loadSamePlace(fakeDb([], { properties: PROPS, property_faqs }), "p105", complex, { reserved: true });
    return r.status === "available" ? r.place : null;
  };
  it("a classificação é reforço: acesso dito de outro jeito chega com a origem e a orientação de leitura, e a IA julga", async () => {
    const place = (await answered(["O acesso é pelo interfone."]))!;
    expect(samePlaceFactValue(place)).toMatchObject({ frases: [{ texto: "Como é o prédio 0?: O acesso é pelo interfone.", dito_por: ["Studio 101"] }] });
    expect(SAME_PLACE_READING).toMatch(/o que descreve a outra unidade \([^)]*acesso[^)]*\) não/);
  });
  it.each([
    "A senha é 4821.", "Digite 4821# no teclado.", "Use o código 4821 para abrir.", "O PIN do cofre: 4821", "Wi-Fi: rede Casa, senha casa2026",
    "O cofre abre com 4821.", "Aperte 4821 e gire a maçaneta.", "A combinação do cadeado é 4-8-2-1.",
  ])("segredo não atravessa, em nenhuma redação nem fonte: %s", async (secret) => {
    expect(await answered([secret])).toBeNull();
    expect(texts(s105, [unit("101", [fact("aviso_0", secret)], { notes: [secret], learnings: [{ category: "duvidas_frequentes", statement: secret }] })])).toEqual([]);
  });
  it("número solto fica; ano de construção, distância com decimal e medida pequena passam", () => {
    const ok = ["Ano de construção: 2026", "Mercado a 1,5 km.", "Portão de 2,80 m de largura.", "Cataratas a 15 km."];
    expect(texts(s105, [unit("101", [fact("estrutura_imovel", ok[0]!), fact("aviso_0", ok.slice(1).join("\n") + "\nAperte 48213 na entrada.")])])).toEqual([...ok.slice(1), ok[0]]);
  });
  const filler: Record<string, [number, (i: number) => Row]> = {
    property_listing_raw_data: [SAME_PLACE_LIMITS.listings, () => listing("p101", UPSTAIRS)],
    guest_ai_learning_entries: [SAME_PLACE_LIMITS.learnings, (i) => ({ ...LEARN[0]!, id: `x${i}` })],
    property_faqs: [SAME_PLACE_LIMITS.faqs, (i) => ({ ...FAQS[0]!, id: `x${i}` })],
    property_playbook_entries: [SAME_PLACE_LIMITS.fields, (i) => ({ ...FIELDS[1]!, field_key: `custom:x${i}` })],
  };
  it.each(Object.keys(filler))("%s no teto de leitura ⇒ incompleto declarado; um a menos, completo", async (t) => {
    const [max, make] = filler[t]!;
    const value = async (n: number) => {
      const r = await loadSamePlace(fakeDb([], { ...TABLES, [t]: Array.from({ length: n }, (_, i) => make(i)) }), "p105", complex, { reserved: true });
      return r.status === "available" ? samePlaceFactValue(r.place) : r;
    };
    expect(await value(max)).toHaveProperty("leitura_incompleta");
    expect(await value(max - 1)).not.toHaveProperty("leitura_incompleta");
  });
  it("teto atingido sem nenhuma frase aproveitável é indisponível, não \"não há\"", async () => {
    const empty = Array.from({ length: SAME_PLACE_LIMITS.fields }, (_, i) => ({ property_id: "p101", field_key: `f:${i}`, custom_label: null, custom_audience: null, value: "x" }));
    const only = { properties: PROPS, property_playbook_entries: empty };
    expect(await loadSamePlace(fakeDb([], only), "p105", complex, { reserved: true })).toEqual({ status: "unavailable" });
    expect(await loadSamePlace(fakeDb([], { properties: PROPS }), "p105", complex, { reserved: true })).toEqual({ status: "none" });
  });
  it("blocos distintos: a frase chega com o bloco de cada unidade, e quem julga é a IA", async () => {
    const r = await loadSamePlace(fakeDb(), "p105", { ...complex!, selfBlock: "A" }, { reserved: true });
    expect(r.status === "available" && samePlaceFactValue(r.place)).toMatchObject({ bloco_desta_unidade: "A", bloco_das_outras: [{ unidade: "Studio 101", bloco: "B" }] });
  });
  it("imóvel sozinho no endereço não lê nada", async () => {
    const db = fakeDb();
    expect(await loadSamePlace(db, "p62", null, { reserved: true })).toEqual({ status: "none" });
    expect(db.calls).toEqual([]);
  });
  it.each(["property_listing_raw_data", "guest_ai_learning_entries", "property_faqs", "property_playbook_entries"])("%s ilegível ⇒ indisponível, nunca \"não há\"", async (t) => {
    expect(await loadSamePlace(fakeDb([t]), "p105", complex, { reserved: true })).toEqual({ status: "unavailable" });
  });
  it("cliente que quebra não derruba o turno", async () => {
    expect(await loadSamePlace({ from: () => { throw new Error("x"); } }, "p105", complex, { reserved: true })).toEqual({ status: "unavailable" });
  });
});

describe("contexto do turno do hóspede", () => {
  const address = "Rua das Flores, 100 - Centro, Foz do Iguaçu - PR, 85851-000";
  const run = (fail: string[] = []) => {
    const db = makeDb({ property_listing_raw_data: [listing("p2", UPSTAIRS)], guest_ai_learning_entries: [] });
    db.tables["properties"]!.push({ ...db.tables["properties"]![0]!, id: "p2", name: "Casa dos Fundos", address });
    for (const t of fail) db.failTables.add(t);
    // o banco de teste não lê caminho JSON: devolve o fato já extraído
    const from = db.from.bind(db);
    db.from = ((t: string) => {
      const q = from(t);
      const select = q.select;
      q.select = (c: string) => select(c.replace("facts:normalized->facts", "facts"));
      q.is = (_c: string, _v: null) => q; // nenhuma linha destas está arquivada
      return q;
    }) as never;
    return buildGuestContext({ surface: "guide_chat", conversationId: IDS.conv1, messageId: IDS.msg1 }, { db: db as never, now: () => new Date("2026-11-11T12:00:00Z"), credentials: "skip" });
  };
  it("recebe as frases da outra unidade do endereço", async () => {
    expect((await run()).property.samePlace?.lines).toEqual([{ text: UPSTAIRS, field: "aviso", from: ["Casa dos Fundos"] }]);
  });
  it("leitura com falha vira incerteza declarada, e o turno segue", async () => {
    const ctx = await run(["guest_ai_learning_entries"]);
    expect(ctx.property.samePlace).toBeNull();
    expect(ctx.uncertainties).toContain("same_place_unavailable");
  });
});

describe("as duas IAs", () => {
  it("hóspede: o fato entra no contexto com id próprio, e a instrução diz como ler", () => {
    const samePlace = build(s105, [unit("101", [fact("aviso_0", UPSTAIRS)])]);
    const context = conversationContext({ phase: "inquiry", stay: null, property: { id: "p105", tenantId: OWNER, name: "Studio 105", timezone: "America/Sao_Paulo", listingFacts: null, samePlace } } as never);
    const history = normalizeHistory([row({ id: MSG, content: "Tem alguém no andar de cima?" })], { conversationId: CONV, currentMessageId: MSG });
    const r = composeTurnPrompt({ context, history }, { guard: SECRET_SCRUBBER });
    const said = JSON.stringify(r);
    expect(r.kind).toBe("prompt");
    expect(said).toContain("ctx:mesmo_local");
    expect(said).toContain(UPSTAIRS);
    expect(buildSystemPrompt("airbnb")).toContain(SAME_PLACE_READING);
  });
  const dossie = async (propertyIds: string[], fail: string[] = [], continuar: string | null = null, tables = TABLES) => {
    const tool = buildReadOnlyAssistantTools({ supabase: fakeDb(fail, tables), userId: OWNER, propertyIds } as never).find((t) => t.name === "consultar_dossie")!;
    return (await tool.execute({ propertyId: "p105", secoes: null, itens: null, continuar_em: continuar } as never)) as Record<string, any>;
  };
  it("painel: o Dossiê da unidade traz as mesmas frases e a mesma instrução; outra conta e arquivado ficam fora", async () => {
    const r = (await dossie(PROPS.map((p) => String(p["id"]))))["mesmo_local"];
    expect(r.como_ler).toContain(SAME_PLACE_READING);
    expect(r.frases.map((f: Row) => f["texto"])).toEqual([UPSTAIRS, "Há um mercado na esquina do prédio.", "O prédio tem elevador?: Não tem.", "Coleta de lixo: Caminhão passa às terças."]);
  });
  it("painel: valor cadastrado na outra unidade não vem dentro da frase dela (M7.5.61)", async () => {
    const properties = PROPS.map((p) => (p["id"] === "p101" ? { ...p, gate_code: "Girassol" } : p));
    const property_faqs = [{ id: "s0", property_id: "p101", question: "Como é o jardim?", answer: "O muro tem girassol e samambaia nos fundos." }];
    const r = (await dossie(PROPS.map((p) => String(p["id"])), [], null, { ...TABLES, properties, property_faqs }))["mesmo_local"];
    expect(JSON.stringify(r)).toContain("e samambaia nos fundos.");
    expect(JSON.stringify(r)).not.toMatch(/girassol/i);
  });
  it("painel: só imóveis que a pessoa enxerga", async () => {
    expect(await dossie(["p105"])).not.toHaveProperty("mesmo_local");
  });
  it("painel: leitura com falha é dita", async () => {
    expect((await dossie(["p105", "p101"], ["guest_ai_learning_entries"]))["mesmo_local"]).toEqual({ estado: "nao_lido" });
  });
  it("painel: apto e CEP no endereço não separam o mesmo prédio; número diferente separa", () => {
    const [a, b, c] = PROPS.map((p) => complexKey(p as never));
    expect(a).toBe(b);
    expect(c).not.toBe(a);
  });
});
