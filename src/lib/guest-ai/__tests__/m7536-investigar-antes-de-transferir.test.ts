/**
 * M7.5.36 (25/12/2026, parecer do GPT) · investigar antes de transferir, para QUALQUER tema.
 * Sem modelo e sem custo: prova roteiro (princípio geral, sem lista de temas), os dois fatos internos do imóvel
 * (última limpeza e "houve outra estadia depois") e a negativa (sem leitura, não há fato; nada vaza).
 */
import { describe, expect, it } from "vitest";
import { composeTurnPrompt } from "@/lib/guest-ai/composer";
import { normalizeHistory } from "@/lib/guest-ai/history";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import { fetchPropertyCareFacts } from "@/lib/guest-ai/data/property-care-facts.server";
import { buildGuestContext } from "@/lib/guest-ai/context/builder.server";
import { searchWeb } from "@/lib/guest-ai/tools/web-search";
import { issue } from "@/lib/guest-ai/trust";
import type { ValidatedTurn } from "@/lib/guest-ai/types";
import { FakeDb } from "./helpers/fake-db";
import { IDS, makeDb } from "./helpers/fixtures";
import { CONV, MSG, TEST_GUARD, conversationContext, row } from "./helpers/b21-fixtures";

const TZ = "America/Sao_Paulo";
const NOW = "2026-12-25T21:49:00Z"; // 18:49 em Brasília
const PROP = "prop-care";
const CUR = "res-current";
const turn = (reservationId: string | null = CUR): ValidatedTurn =>
  issue("turn", { surface: "airbnb", conversationId: "conv-care", messageId: "msg-care", tenantId: "ten-care", propertyId: PROP, reservationId, guestName: null } as never) as ValidatedTurn;

const checkout = (done_at: string | null, over: Record<string, unknown> = {}) => ({ property_id: PROP, kind: "checkout", status: "done", done_at, ...over });
const stay = (id: string, checkin_date: string, over: Record<string, unknown> = {}) => ({ id, property_id: PROP, status: "confirmed", checkin_date, checkout_date: "2026-12-30", ...over });
const run = (tables: Record<string, Record<string, unknown>[]>, over: { tz?: string | null; res?: string | null; fail?: string } = {}) => {
  const db = new FakeDb({ guest_arrival_status: [], property_reservations: [], ...tables });
  if (over.fail) db.failTables.add(over.fail);
  return { db, p: fetchPropertyCareFacts(turn(over.res === undefined ? CUR : over.res), { db: db as never, nowIso: NOW, timezone: over.tz === undefined ? TZ : over.tz }) };
};

describe("M7.5.36 · fatos internos do imóvel (última limpeza e outra estadia depois)", () => {
  it("limpeza em 22/12 e nenhuma outra estadia desde então ⇒ dia da limpeza e 'não houve'", async () => {
    const { p } = run({ guest_arrival_status: [checkout("2026-12-22T17:31:00Z")], property_reservations: [stay(CUR, "2026-12-25")] });
    expect(await p).toEqual({ status: "ok", lastCleaningDay: "2026-12-22", otherStayAfterCleaning: false });
  });
  it("usa a limpeza MAIS RECENTE e o dia no fuso do imóvel (madrugada em UTC ainda é o dia anterior em Brasília)", async () => {
    const { p } = run({ guest_arrival_status: [checkout("2026-12-20T18:21:00Z"), checkout("2026-12-23T01:30:00Z")] });
    expect(await p).toMatchObject({ lastCleaningDay: "2026-12-22" });
  });
  it("outra estadia confirmada depois da limpeza (e até hoje) ⇒ 'houve'", async () => {
    const { p } = run({ guest_arrival_status: [checkout("2026-12-22T17:31:00Z")], property_reservations: [stay("outra", "2026-12-23"), stay(CUR, "2026-12-25")] });
    expect(await p).toMatchObject({ otherStayAfterCleaning: true });
  });
  it("não contam: a própria reserva, cancelada/bloqueio, entrada antes da limpeza ou ainda no futuro", async () => {
    const { p } = run({
      guest_arrival_status: [checkout("2026-12-22T17:31:00Z")],
      property_reservations: [
        stay(CUR, "2026-12-25"),
        stay("c", "2026-12-23", { status: "cancelled" }),
        stay("b", "2026-12-24", { status: "blocked" }),
        stay("antes", "2026-12-21"),
        stay("futura", "2026-12-26"),
      ],
    });
    expect(await p).toMatchObject({ otherStayAfterCleaning: false });
  });
  it("limpeza no futuro, sem baixa ou de outro imóvel não conta; sem limpeza registrada ⇒ sem dia e sem 'não houve'", async () => {
    const { p } = run({ guest_arrival_status: [checkout("2026-12-26T10:00:00Z"), checkout(null), checkout("2026-12-22T17:31:00Z", { status: "pending" }), checkout("2026-12-22T17:31:00Z", { property_id: "outro" })] });
    expect(await p).toEqual({ status: "ok", lastCleaningDay: null, otherStayAfterCleaning: null });
  });
  it("só existe limpeza com baixa no futuro (relógio adiantado ou dado errado) ⇒ nunca vira a última limpeza", async () => {
    const { p } = run({ guest_arrival_status: [checkout("2026-12-26T10:00:00Z")] });
    expect(await p).toEqual({ status: "ok", lastCleaningDay: null, otherStayAfterCleaning: null });
  });
  it("falha em qualquer leitura ⇒ indisponível (nunca 'não houve')", async () => {
    expect(await run({ guest_arrival_status: [checkout("2026-12-22T17:31:00Z")] }, { fail: "guest_arrival_status" }).p).toEqual({ status: "unavailable" });
    expect(await run({ guest_arrival_status: [checkout("2026-12-22T17:31:00Z")] }, { fail: "property_reservations" }).p).toEqual({ status: "unavailable" });
  });
  it("sem reserva da estadia ou sem fuso provado ⇒ sem fato (nem toca o banco)", async () => {
    const a = run({}, { res: null });
    expect(await a.p).toBeNull();
    const b = run({}, { tz: null });
    expect(await b.p).toBeNull();
    expect(a.db.calls).toHaveLength(0);
    expect(b.db.calls).toHaveLength(0);
  });
  it("projeção fechada: só done_at e id; nada de hóspede, nome ou telefone", async () => {
    const { db, p } = run({ guest_arrival_status: [checkout("2026-12-22T17:31:00Z")], property_reservations: [stay("outra", "2026-12-23", { guest_name: "Fulana", phone: "5545999990000" })] });
    await p;
    expect(db.calls.map((c) => `${c.table}:${c.columns}`)).toEqual(["guest_arrival_status:done_at", "property_reservations:id"]);
  });
});

describe("M7.5.36 · o fato no contexto do modelo", () => {
  const compose = (careFacts: unknown) => {
    const context = conversationContext({ phase: "in_stay" as never });
    context.guest = { ...context.guest, ...(careFacts === undefined ? {} : { careFacts }) } as never;
    const history = normalizeHistory([row({ id: MSG, created_at: "2026-11-03T10:00:00.000000+00:00", content: "Acabou a água aqui" })], { conversationId: CONV, currentMessageId: MSG });
    const out = composeTurnPrompt({ context, history }, { guard: TEST_GUARD });
    if (out.kind !== "prompt") throw new Error(out.kind);
    return out.prompt.messages[0]!.content as string;
  };
  it("com leitura: entra só o dia e o sim/não, origem backend", () => {
    const c = compose({ lastCleaningDay: "2026-12-22", otherStayAfterCleaning: false });
    expect(c).toContain('"id":"ctx:cuidado_da_casa"');
    expect(c).toContain('"ultima_limpeza_dia":"2026-12-22"');
    expect(c).toContain('"houve_outra_estadia_depois":false');
  });
  it("sem leitura (ou sem limpeza): o fato não existe", () => {
    expect(compose(null)).not.toContain("ctx:cuidado_da_casa");
    expect(compose(undefined)).not.toContain("ctx:cuidado_da_casa");
  });
});

describe("M7.5.36 · o construtor lê os fatos só na estadia e nunca deixa a falha virar 'não houve'", () => {
  const guide = { surface: "guide_chat", conversationId: IDS.conv1, messageId: IDS.msg1 } as const;
  const inStay = "2026-11-11T12:00:00Z";
  const build = (now: string, fetch: (...a: never[]) => Promise<unknown>) =>
    buildGuestContext(guide, { db: makeDb() as never, now: () => new Date(now), fetchPropertyCareFacts: fetch as never });
  it("na estadia: usa o fato lido", async () => {
    const ctx = await build(inStay, async () => ({ status: "ok", lastCleaningDay: "2026-11-09", otherStayAfterCleaning: false }));
    expect(ctx.careFacts).toEqual({ lastCleaningDay: "2026-11-09", otherStayAfterCleaning: false });
  });
  it("falha, indisponível ou sem limpeza ⇒ sem fato", async () => {
    expect((await build(inStay, async () => { throw new Error("x"); })).careFacts).toBeNull();
    expect((await build(inStay, async () => ({ status: "unavailable" }))).careFacts).toBeNull();
    expect((await build(inStay, async () => ({ status: "ok", lastCleaningDay: null, otherStayAfterCleaning: null }))).careFacts).toBeNull();
  });
  it("fora da estadia (antes do check-in) a leitura nem acontece", async () => {
    let calls = 0;
    const ctx = await build("2026-11-05T12:00:00Z", async () => (calls += 1, { status: "ok", lastCleaningDay: "2026-11-01", otherStayAfterCleaning: false }));
    expect(ctx.careFacts).toBeNull();
    expect(calls).toBe(0);
  });
});

/** Corpus do oráculo (parecer): temas sem relação entre si. Fica SÓ aqui, nunca no roteiro. */
const THEMES = ["água", "voo atrasado", "estrada interditada", "aparelho do imóvel", "regra local", "evento cancelado", "objeto esquecido", "documento exigido", "entrega", "horário de serviço", "acesso a um local"];

describe("M7.5.36 · roteiro: princípio geral, sem lista de assuntos", () => {
  const surfaces = ["airbnb", "whatsapp", "guide_chat"] as const;
  const phases = ["inquiry", "pre_stay", "in_stay", "post_checkout"] as const;
  const general = (p: string) => p.slice(p.indexOf("Diante de qualquer situação"), p.indexOf("Diante de qualquer situação") + 900);
  const web = (p: string) => p.slice(p.indexOf("Busca na web (search_web)"), p.indexOf("Busca na web (search_web)") + 900);
  for (const surface of surfaces)
    for (const phase of phases)
      it(`${surface}/${phase}: princípio geral e busca por decisão própria, com limites`, () => {
        const p = buildSystemPrompt(surface, undefined, { phase });
        expect(p).toContain("Diante de qualquer situação, compreenda o contexto, os fatos disponíveis, o conhecimento pertinente e as ferramentas que possam ajudar");
        expect(p).toContain("Não prolongue uma investigação que deixou de agregar valor");
        expect(p).toContain("respeitando as autoridades e os limites já estabelecidos");
        expect(p).toContain("Em risco físico ou à saúde, priorize a contenção e a intervenção humana imediata");
        expect(p).toContain("Fatos internos do imóvel (ctx:cuidado_da_casa) orientam seu raciocínio: não os conte ao hóspede nem os trate como prova da causa");
        expect(p).toContain("Busca na web (search_web): pesquise por decisão própria");
        expect(p).toContain("diferencie evidência, indício e confirmação");
        expect(p).toContain("Não use a internet para substituir fontes internas de autoridade sobre imóvel e reserva, nem para ultrapassar permissões ou decisões reservadas a pessoas");
        expect(p).toContain("sem afirmar que pesquisou");
        expect(p).not.toContain("Tempo real (search_web)");
      });
  it("nenhum tema do corpus (nem trânsito, maré, praia, trilha) aparece nos trechos de investigação e de busca", () => {
    const p = buildSystemPrompt("airbnb", undefined, { phase: "in_stay" });
    for (const trecho of [general(p), web(p), searchWeb.spec.description]) {
      for (const theme of [...THEMES, "trânsito", "maré", "praia", "trilha", "energia"]) expect(trecho.toLowerCase()).not.toContain(theme);
    }
  });
  it("o item (a) de problemas fica no risco físico ou à saúde; falta de serviço sem perigo segue o princípio", () => {
    const p = buildSystemPrompt("airbnb", undefined, { phase: "in_stay" });
    expect(p).toContain("(a) Risco físico ou à saúde (vazamento forte, cheiro de queimado, faísca, gás): contenção de segurança primeiro");
    expect(p).toContain("falta de um serviço sem sinal de perigo segue o princípio de investigar antes de transferir");
    expect(p).not.toContain("falta de água ou energia): contenção");
  });
  it("a autoridade não cresce: senha, dinheiro e regional seguem nas regras que já existiam", () => {
    const p = buildSystemPrompt("airbnb", undefined, { phase: "in_stay" });
    expect(p).toContain("Você nunca recebe senhas");
    expect(p).toMatch(/Nunca diga que fez, registrou, liberou ou confirmou algo/);
  });
});
