/**
 * M7.5.82 (27/12/2026, titular): antes de perguntar à equipe, a IA lê o anúncio da opção que ela mesma ofereceu. Frases com a
 * forma das de produção, sem dado de hóspede.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchOfferedListing } from "@/lib/guest-ai/data/offered-listing.server";
import { buildOfferedListingFacts } from "@/lib/guest-ai/offered-listing";
import type { GuestAiDb } from "@/lib/guest-ai/data/client.server";
import type { GuestToolContext, OfferedListingFacts, PortfolioListing } from "@/lib/guest-ai/tools/contracts";
import { executeToolCalls } from "@/lib/guest-ai/tools/executor";
import { LISTING_READ_MAX_CHARS, listingReadResult, readListing } from "@/lib/guest-ai/tools/listing-read";
import { toolSpecsFor } from "@/lib/guest-ai/tools/registry";
import { turn } from "./helpers/b23-chain";
import { assemblyDb, type Row, type Tables } from "./helpers/montagem-real";

const T = turn();
const LINK = "https://www.airbnb.com.br/rooms/1234567890";
const ID = "1234567890";
const fact = (key: string, content: string) => ({ key, content });
const FACTS = [
  fact("estrutura_imovel", "Andar do imóvel: 2º andar\nAno de construção: 2026\nMétodo de check-in: cofre de chaves"),
  fact("descricao_0", "Casa ampla, a poucos minutos do centro:\nTem banheira.\n📙 INSTRUÇÕES:\nISCA de instrução.\n🚘 GARAGEM:\nVaga coberta."),
  fact("comodidade_banheiro", "• Banheira"),
  fact("regras_publicas", "Proibido fumar"),
  fact("instrucoes_checkin", "ISCA de entrada."),
  fact("como_chegar", "ISCA de trajeto."),
  fact("precos", "ISCA de preço."),
  fact("extra_campo_novo", "ISCA técnica."),
  fact("acesso_hospede", "ISCA de acesso."),
];
const prop = (id: string, over: Row = {}): Row => ({ id, owner_id: T.tenantId, name: "Casa Dois", address: "Rua das Acácias, 312 - Centro", city: "Foz do Iguaçu", archived_at: null, lock_code: "7391", ...over });
const listing = (over: Row = {}): Row => ({ property_id: "p2", airbnb_listing_id: ID, synced_at: "2026-12-27", sync_paused_at: null, not_found_at: null, normalized: { facts: FACTS }, ...over });
const message = (over: Row = {}): Row => ({ id: "m1", conversation_id: T.conversationId, sender_type: "ai", is_internal_note: false, delivery_status: "sent", created_at: "2026-12-26", content: `Veja a Casa Dois: ${LINK}`, ...over });
const scene = (over: Tables = {}): Tables => ({ properties: [prop(T.propertyId, { name: "Studio Um", address: "Rua Um, 60" }), prop("p2")], property_listing_raw_data: [listing()], property_chat_messages: [message()], property_faqs: [], property_playbook_entries: [], ...over });
const read = async (over: Tables = {}, offeredNow = false, id = ID) => {
  const db = assemblyDb(scene(over));
  const r = await fetchOfferedListing(T, id, { offeredNow }, { db: db.client as unknown as GuestAiDb });
  expect([...db.gaps]).toEqual([]);
  return r;
};
const all = (r: OfferedListingFacts | null) => (r?.blocks ?? []).flatMap((b) => b.lines);
beforeEach(() => void vi.spyOn(console, "warn").mockImplementation(() => undefined));

describe("quem pode ser lido", () => {
  it("opção que a IA enviou nesta conversa: lê o anúncio, sem nada de acesso, preço ou técnico", async () => {
    const r = await read();
    expect(r).toMatchObject({ name: "Casa Dois", url: LINK, partial: false });
    expect(all(r)).toEqual(expect.arrayContaining(["Andar do imóvel: 2º andar", "Ano de construção: 2026", "Banheira", "Proibido fumar", "Casa ampla, a poucos minutos do centro:", "Tem banheira.", "Vaga coberta."]));
    expect(JSON.stringify(r)).not.toMatch(/ISCA|cofre|7391|Acácias/);
  });
  it("opção que a busca deste turno trouxe: lê sem mensagem anterior", async () => expect(await read({ property_chat_messages: [] }, true)).not.toBeNull());
  it("linha do anúncio sem imóvel não derruba a leitura nem vira filtro vazio", async () => {
    const db = assemblyDb(scene({ property_listing_raw_data: [listing({ property_id: null, synced_at: "2026-12-28" }), listing()] }));
    const asked: unknown[] = [];
    const client = new Proxy(db.client as object, {
      get: (t, k) => {
        const v = (t as Record<PropertyKey, unknown>)[k];
        if (k !== "from") return v;
        return (table: string) => spy((v as (n: string) => object).call(t, table), table);
      },
    });
    const spy = (q: object, table: string): object =>
      new Proxy(q, {
        get: (t, k) => {
          const v = (t as Record<PropertyKey, unknown>)[k];
          if (typeof v !== "function") return v;
          return (...a: unknown[]) => {
            if (k === "in" && table === "properties") asked.push(a[1]);
            const r = (v as (...x: unknown[]) => unknown).apply(t, a);
            return k !== "then" && r && typeof r === "object" ? spy(r, table) : r;
          };
        },
      });
    expect(await fetchOfferedListing(T, ID, { offeredNow: true }, { db: client as unknown as GuestAiDb })).toMatchObject({ name: "Casa Dois" });
    expect(asked[0]).toEqual([T.propertyId, "p2"]);
  });
  it.each<[string, Tables]>([
    ["link escrito só pela pessoa", { property_chat_messages: [message({ sender_type: "guest" })] }],
    ["link enviado pela equipe", { property_chat_messages: [message({ sender_type: "host" })] }],
    ["enviado em outra conversa", { property_chat_messages: [message({ conversation_id: "outra" })] }],
    ["mensagem que falhou", { property_chat_messages: [message({ delivery_status: "failed" })] }],
    ["mensagem ainda na fila", { property_chat_messages: [message({ delivery_status: "queued" })] }],
    ["nota interna", { property_chat_messages: [message({ is_internal_note: true })] }],
    ["outro anúncio de número parecido", { property_chat_messages: [message({ content: `${LINK}99` })] }],
  ])("não ofertado: %s", async (_n, over) => expect(await read(over)).toBeNull());
  it.each<[string, Tables]>([
    ["de outra conta", { properties: [prop(T.propertyId), prop("p2", { owner_id: "outra" })] }],
    ["arquivado", { properties: [prop(T.propertyId), prop("p2", { archived_at: "2026-01-01" })] }],
    ["de outra cidade", { properties: [prop(T.propertyId), prop("p2", { city: "Curitiba" })] }],
    ["sem cidade conhecida", { properties: [prop(T.propertyId, { city: null }), prop("p2", { city: null })] }],
    ["anúncio pausado", { property_listing_raw_data: [listing({ sync_paused_at: "2026-12-01" })] }],
    ["anúncio que saiu do ar", { property_listing_raw_data: [listing({ not_found_at: "2026-12-01" })] }],
    ["o próprio imóvel", { property_listing_raw_data: [listing({ property_id: T.propertyId })] }],
    ["inexistente", { property_listing_raw_data: [] }],
  ])("mesmo ofertado, não lê o imóvel %s", async (_n, over) => expect(await read(over, true)).toBeNull());
  it("falha de qualquer leitura não vira negativa nem texto parcial", async () => {
    for (const table of ["property_chat_messages", "property_listing_raw_data", "properties", "property_faqs", "property_playbook_entries"]) {
      const db = assemblyDb(scene()).client as unknown as { from: (t: string) => unknown };
      const broken = { from: (t: string) => { if (t === table) throw new Error("x"); return db.from(t); } } as unknown as GuestAiDb;
      expect(await fetchOfferedListing(T, ID, { offeredNow: false }, { db: broken }), table).toBeNull();
    }
  });
});

describe("o que nunca sai", () => {
  const build = (content: string, clean = (t: string) => t, key = "descricao_0") => all(buildOfferedListingFacts({ name: "Casa", url: LINK, address: "Rua das Acácias, 312", facts: [fact(key, content)], notes: [], clean }));
  it.each(["A limpeza custa R$ 90.", "Fale no (45) 90000-0000.", "casa@exemplo.com", "A senha do portão é 482915.", "A senha do Wi-Fi é azulclaro9.", "Aperte 4821 e gire.", "Ficamos na Rua das Acácias, 312.", "Esquina com a rua das acacias"])("%s", (text) => {
    expect(build(text)).toEqual([]);
    expect(build(text, undefined, "aviso_0")).toEqual([]);
  });
  it("valor cadastrado da unidade, mesmo sem palavra que o denuncie", async () => {
    expect(build("Use azul9 na porta.", (t) => t.replace("azul9", "[x]"))).toEqual([]);
    const r = await read({ property_listing_raw_data: [listing({ normalized: { facts: [fact("aviso_0", "Rede casaverde77 liberada\nRua tranquila")] } })], properties: [prop(T.propertyId), prop("p2", { wifi_password: "casaverde77" })] });
    expect(all(r)).toEqual(["Rua tranquila"]);
  });
  it("pergunta frequente e campo marcados como públicos entram; os internos, não", async () => {
    const r = await read({
      property_faqs: [{ id: "f1", property_id: "p2", question: "Tem elevador?", answer: "Não tem." }, { id: "f2", property_id: "p2", question: "Onde fica a chave?", answer: "ISCA." }, { id: "f3", property_id: "p9", question: "Tem jardim?", answer: "ISCA de outra." }],
      property_playbook_entries: [{ property_id: "p2", field_key: "custom:a", custom_label: "Berço", custom_audience: "P", value: "Sob pedido." }, { property_id: "p2", field_key: "custom:b", custom_label: "Interno", custom_audience: "I", value: "ISCA." }],
    });
    expect(all(r)).toEqual(expect.arrayContaining(["Tem elevador?: Não tem.", "Berço: Sob pedido."]));
    expect(JSON.stringify(r)).not.toContain("ISCA");
  });
});

describe("a ferramenta", () => {
  const option = { name: "Casa Dois", url: LINK, checkin: "2026-12-30", checkout: "2027-01-02", nights: 3, exactPeriod: true, minNights: 1, maxGuests: 4, bedrooms: 2, bathrooms: 1, amenities: [], sameOwner: true, avgNightly: null } as PortfolioListing;
  const facts: OfferedListingFacts = { name: "Casa Dois", url: LINK, blocks: [{ field: "avisos", lines: ["Escada"] }], partial: false };
  const ctx = (over: Partial<GuestToolContext> = {}): GuestToolContext => ({ origin: null, city: "Foz do Iguaçu", region: null, country: "BR", surface: "airbnb", today: "2026-12-27", portfolio: async () => [option], evidenceScope: { tenantId: "t" }, offeredNow: new Set(), offeredListing: async () => facts, ...over });
  const run = (c: GuestToolContext, name: string, args: unknown) =>
    executeToolCalls([{ id: "c1", name, arguments: JSON.stringify(args) }], c, { http: async () => ({ ok: false, status: 503, json: async () => ({}) }), signal: new AbortController().signal, remainingMs: () => 30_000 }).then((r) => r[0]!);
  it("só é oferecida com o portfólio e a porta", () => {
    const names = (c: GuestToolContext) => toolSpecsFor(c).map((s) => s.name);
    expect(names(ctx())).toContain("read_listing");
    expect(names(ctx({ offeredListing: null }))).not.toContain("read_listing");
    expect(names(ctx({ portfolio: null }))).not.toContain("read_listing");
  });
  it("aceita só o link oficial", () => {
    expect(readListing.parse({ link: LINK })).toEqual({ listingId: ID });
    for (const link of ["", ID, "https://exemplo.com/rooms/1234567890", `${LINK}?x=1`, null, `${LINK} e outro`]) expect(readListing.parse({ link })).toBeNull();
  });
  it("a busca entregue autoriza a leitura; o anúncio lido prova identidade, nunca disponibilidade", async () => {
    const c = ctx();
    await run(c, "query_portfolio", { checkin: "2026-12-30", checkout: "2027-01-02" });
    expect([...c.offeredNow!]).toEqual([ID]);
    const other = ctx();
    const r = await run(other, "read_listing", { link: LINK });
    expect(r.unitEvidence?.items).toEqual([{ name: "Casa Dois", url: LINK, checkin: "", checkout: "", exact: false }]);
    expect([...other.offeredNow!]).toEqual([]);
  });
  it("toda recusa é igual", async () => expect((await run(ctx({ offeredListing: async () => null }), "read_listing", { link: LINK })).content).toBe('{"ok":false,"erro":"indisponivel"}'));
  it("no teto, corta do fim, declara e continua dentro do limite do executor", async () => {
    const big: OfferedListingFacts = { ...facts, blocks: [{ field: "avisos", lines: ["Escada"] }, { field: "descricao", lines: Array.from({ length: 90 }, (_, i) => `Frase ${i} ${"x".repeat(100)}`) }] };
    const r = await run(ctx({ offeredListing: async () => big }), "read_listing", { link: LINK });
    expect(r.ok).toBe(true);
    expect(r.content.length).toBeLessThanOrEqual(LISTING_READ_MAX_CHARS);
    expect(r.content.length).toBeGreaterThan(5_000);
    expect(r.content).toContain("Escada");
    expect(r.content).toContain("leitura_incompleta");
    expect(listingReadResult(facts)).not.toHaveProperty("leitura_incompleta");
    expect(listingReadResult({ ...facts, partial: true })).toHaveProperty("leitura_incompleta");
  });
});
