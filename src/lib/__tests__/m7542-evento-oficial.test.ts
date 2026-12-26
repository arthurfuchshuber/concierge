import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ calls: 0, reply: {} as Record<string, unknown>, replyFor: null as null | ((title: string) => Record<string, unknown>), page: "" }));

vi.mock("@/lib/ai-cost/metered-fetch.server", () => ({
  AI_GATEWAY_BASE_URL: "https://gw.test",
  meteredFetch: vi.fn(async (_u: string, init: { body: string }) => {
    mocks.calls++;
    const title = /Evento: ([^\n]*)/.exec(JSON.parse(init.body).messages[1].content)?.[1] ?? "";
    const obj = mocks.replyFor ? mocks.replyFor(title) : mocks.reply;
    return { res: { ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(obj) } }] }) } };
  }),
}));

import { ISO_DATE } from "@/lib/city-news-window";
import { OFFICIAL_SOURCE_KINDS, evaluateEventEvidence, needsEventVerification, normalizeText } from "@/lib/city-news-official";
import { verifyEventDates, type NewsItem } from "@/lib/city-news.functions";

const PAGE = "Show da Banda Exemplo no Teatro Central. Sábado, 02/01/2027, às 20h. Ingressos na bilheteria.";
const SNIP = "Show da Banda Exemplo no Teatro Central. Sábado, 02/01/2027";
const good = { startDate: "2027-01-02", endDate: null, venue: "Teatro Central", city: "Foz do Iguaçu", sourceKind: "organizador", snippet: SNIP };
const CITY = "Foz do Iguaçu";
const ev = (x: Record<string, unknown>, page = PAGE, city = CITY) => evaluateEventEvidence(x, page, city, ISO_DATE);

describe("M7.5.42: critérios da evidência de evento", () => {
  it("aceita com todos os critérios", () => {
    expect(ev(good)).toEqual({ ok: true, startDate: "2027-01-02", endDate: null, venue: "Teatro Central" });
  });
  it("sem data explícita cai", () => {
    expect(ev({ ...good, startDate: null })).toMatchObject({ ok: false, reason: "sem_data" });
    expect(ev({ ...good, startDate: "em breve" })).toMatchObject({ ok: false, reason: "sem_data" });
  });
  it("sem local cai", () => {
    expect(ev({ ...good, venue: "  " })).toMatchObject({ ok: false, reason: "sem_local" });
    expect(ev({ ...good, venue: null })).toMatchObject({ ok: false, reason: "sem_local" });
  });
  it("cidade ausente ou diferente cai; caixa e acento são normalizados", () => {
    expect(ev({ ...good, city: null })).toMatchObject({ ok: false, reason: "cidade_ausente" });
    expect(ev({ ...good, city: "Curitiba" })).toMatchObject({ ok: false, reason: "cidade_diferente" });
    expect(ev({ ...good, city: "FOZ DO IGUACU" }).ok).toBe(true);
  });
  it("só organizador, local, bilheteria e prefeitura entram", () => {
    for (const k of OFFICIAL_SOURCE_KINDS) expect(ev({ ...good, sourceKind: k }).ok).toBe(true);
    for (const k of ["imprensa", "rede_social", "agregador", "outro", "", null, undefined, "Oficial"]) {
      expect(ev({ ...good, sourceKind: k })).toMatchObject({ ok: false, reason: "fonte_nao_oficial" });
    }
  });
  it("trecho ausente, curto ou que não existe na página cai", () => {
    expect(ev({ ...good, snippet: null })).toMatchObject({ ok: false, reason: "sem_trecho" });
    expect(ev({ ...good, snippet: "Show" })).toMatchObject({ ok: false, reason: "sem_trecho" });
    expect(ev({ ...good, snippet: "Festival inventado no Parque Imaginário dia 05/01/2027" })).toMatchObject({ ok: false, reason: "trecho_inexistente" });
  });
  it("data inventada com trecho real cai: o dia precisa estar no trecho", () => {
    expect(ev({ ...good, startDate: "2027-01-05" })).toMatchObject({ ok: false, reason: "dia_fora_do_trecho" });
    expect(ev({ ...good, startDate: "2027-01-27" })).toMatchObject({ ok: false, reason: "dia_fora_do_trecho" });
    expect(ev({ ...good, startDate: null, endDate: "2027-01-02" }).ok).toBe(true);
    const so = "Show da Banda Exemplo no Teatro Central neste sábado à noite";
    expect(ev({ ...good, snippet: so }, so)).toMatchObject({ ok: false, reason: "dia_fora_do_trecho" });
  });
  it("local fora da página cai", () => {
    expect(ev({ ...good, venue: "Estádio Distante" })).toMatchObject({ ok: false, reason: "local_fora_da_pagina" });
  });
  it("trecho com negrito, título e link passa", () => {
    const md = "## **Show da Banda Exemplo** no [Teatro Central](https://x.test/t). Sábado, **02/01/2027**, às 20h.";
    expect(ev({ ...good, snippet: "Show da Banda Exemplo no Teatro Central. Sábado, 02/01/2027" }, md).ok).toBe(true);
    expect(ev({ ...good, snippet: "**Show da Banda Exemplo** no [Teatro Central](u). Sábado, 02/01/2027" }, PAGE).ok).toBe(true);
  });
  it("cidade com estado ou país passa por igualdade; outra cidade cai; 'contém' não vale", () => {
    for (const c of ["Foz do Iguaçu - PR", "Foz do Iguaçu, PR", "Foz do Iguaçu/PR", "foz do iguacu, Paraná, Brasil"]) expect(ev({ ...good, city: c }).ok).toBe(true);
    expect(ev({ ...good, city: "Curitiba - PR" })).toMatchObject({ ok: false, reason: "cidade_diferente" });
    expect(ev({ ...good, city: "Nova Foz do Iguaçu" })).toMatchObject({ ok: false, reason: "cidade_diferente" });
  });
  it("o trecho é comparado sem diferença de espaços, caixa e acento", () => {
    expect(ev({ ...good, snippet: "SHOW DA BANDA   exemplo no teatro central.  Sabado, 02/01/2027" }).ok).toBe(true);
    expect(normalizeText("  Foz  do IGUAÇU ")).toBe("foz do iguacu");
  });
  it("item com data ou programação passa pela verificação em qualquer categoria; passeio permanente não", () => {
    expect(needsEventVerification({ category: "evento" })).toBe(true);
    expect(needsEventVerification({ category: "gastronomia", hasSchedule: true })).toBe(true);
    expect(needsEventVerification({ category: "passeio", startDate: "2027-01-02" })).toBe(true);
    expect(needsEventVerification({ category: "passeio", hasSchedule: false })).toBe(false);
  });
});

const item = (over: Partial<NewsItem> = {}): NewsItem => ({ title: "Show A", category: "evento", sourceUrl: "https://x.test/a", ...over });

describe("M7.5.42: verifyEventDates (mesma chamada, sem rodada extra)", () => {
  beforeEach(() => {
    mocks.calls = 0;
    mocks.replyFor = null;
    mocks.reply = good;
    mocks.page = PAGE;
    process.env.LOVABLE_API_KEY = "k";
    process.env.FIRECRAWL_API_KEY = "f";
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ data: { markdown: mocks.page } }) })));
  });

  it("mantém o evento com evidência completa e grava data e local da página", async () => {
    const out = await verifyEventDates([item()], "2026-12-30", CITY);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ startDate: "2027-01-02", venue: "Teatro Central" });
    expect("hasSchedule" in out[0]).toBe(false);
  });
  it("a marca de curadoria não segue para o cartão, nem no item permanente nem no verificado", async () => {
    const out = await verifyEventDates([item({ hasSchedule: true }), item({ title: "Parque", category: "natureza", hasSchedule: false })], "2026-12-30", CITY);
    expect(out).toHaveLength(2);
    for (const o of out) expect("hasSchedule" in o).toBe(false);
    expect((await verifyEventDates([item({ title: "Parque", category: "natureza", hasSchedule: false })], "2026-12-30", CITY))[0]).not.toHaveProperty("hasSchedule");
  });
  it("show rotulado como gastronomia, com programação, passa pela verificação e cai sem fonte oficial", async () => {
    mocks.reply = { ...good, sourceKind: "imprensa" };
    expect(await verifyEventDates([item({ category: "gastronomia", hasSchedule: true })], "2026-12-30", CITY)).toHaveLength(0);
    mocks.reply = good;
    expect(await verifyEventDates([item({ category: "gastronomia", hasSchedule: true })], "2026-12-30", CITY)).toHaveLength(1);
  });
  it("rede social, imprensa, cidade divergente e trecho inexistente derrubam", async () => {
    for (const bad of [{ sourceKind: "rede_social" }, { sourceKind: "imprensa" }, { city: "Curitiba" }, { snippet: "texto que a página não tem de jeito nenhum" }]) {
      mocks.reply = { ...good, ...bad };
      expect(await verifyEventDates([item()], "2026-12-30", CITY)).toHaveLength(0);
    }
  });
  it("sem evento aprovado, os demais itens seguem sem completar com evento fraco", async () => {
    mocks.reply = { ...good, sourceKind: "imprensa" };
    const out = await verifyEventDates([item(), item({ title: "Parque X", category: "natureza", hasSchedule: false })], "2026-12-30", CITY);
    expect(out.map((o) => o.title)).toEqual(["Parque X"]);
  });
  it("uma chamada de IA por item verificado, nenhuma para passeio permanente", async () => {
    await verifyEventDates([item(), item({ title: "Show B", category: "noite", hasSchedule: true }), item({ title: "Parque", category: "natureza" })], "2026-12-30", CITY);
    expect(mocks.calls).toBe(2);
  });
  it("sem a chave da IA, itens com data não aparecem", async () => {
    delete process.env.LOVABLE_API_KEY;
    const out = await verifyEventDates([item(), item({ title: "Parque", category: "natureza" })], "2026-12-30", CITY);
    expect(out.map((o) => o.title)).toEqual(["Parque"]);
  });
});

describe("M7.5.42: registro por motivo", () => {
  it("conta as quedas por motivo, sem título nem URL", async () => {
    process.env.LOVABLE_API_KEY = "k";
    mocks.page = PAGE;
    mocks.reply = { ...good, sourceKind: "imprensa" };
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ data: { markdown: PAGE } }) })));
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    await verifyEventDates([item({ title: "Titulo Secreto", sourceUrl: "https://segredo.test/x" }), item({ sourceUrl: null })], "2026-12-30", CITY);
    const line = info.mock.calls.map((c) => c.join(" ")).join("\n");
    expect(line).toContain('"fonte_nao_oficial":1');
    expect(line).toContain('"pagina":1');
    expect(line).not.toContain("Titulo Secreto");
    expect(line).not.toContain("segredo.test");
    info.mockRestore();
  });
});

describe("M7.5.42: rótulos em código, sem lista de domínios", () => {
  it("o módulo não cita domínios", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/lib/city-news-official.ts", "utf8");
    expect(src).not.toMatch(/\.(com|gov|org)\b/);
  });
});
