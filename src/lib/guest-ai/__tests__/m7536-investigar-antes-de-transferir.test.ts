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
import { IDS, makeDb } from "./helpers/fixtures";
import { CONV, MSG, TEST_GUARD, conversationContext, row } from "./helpers/b21-fixtures";


/** Banco falso local (eq, neq, gt, gte, lte, not-is-null, order, limit) que registra cada consulta e só devolve as colunas pedidas. */
type DbRow = Record<string, unknown>;
class FakeDb {
  calls: Array<{ table: string; columns: string }> = [];
  failTables = new Set<string>();
  constructor(private tables: Record<string, DbRow[]>) {}
  from(table: string) {
    const call = { table, columns: "" };
    const filters: Array<(r: DbRow) => boolean> = [];
    let lim = Infinity;
    let order: { col: string; asc: boolean } | null = null;
    const str = (v: unknown) => String(v);
    const run = () => {
      this.calls.push(call);
      if (this.failTables.has(table)) return { data: null, error: { message: "x" } };
      let rows = (this.tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
      if (order) rows = [...rows].sort((a, b) => (str(a[order!.col]) < str(b[order!.col]) ? -1 : 1) * (order!.asc ? 1 : -1));
      const wanted = call.columns.split(",").map((c) => c.trim()).filter(Boolean);
      return { data: rows.slice(0, lim).map((r) => Object.fromEntries(wanted.map((c) => [c, r[c] ?? null]))), error: null };
    };
    const q: Record<string, unknown> = {
      select: (c: string) => ((call.columns = c), q),
      eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), q),
      neq: (k: string, v: unknown) => (filters.push((r) => r[k] !== v), q),
      gt: (k: string, v: unknown) => (filters.push((r) => r[k] != null && str(r[k]) > str(v)), q),
      gte: (k: string, v: unknown) => (filters.push((r) => r[k] != null && str(r[k]) >= str(v)), q),
      lte: (k: string, v: unknown) => (filters.push((r) => r[k] != null && str(r[k]) <= str(v)), q),
      not: (k: string, op: string, v: unknown) => (filters.push((r) => (op === "is" && v === null ? r[k] != null : false)), q),
      order: (k: string, o?: { ascending?: boolean }) => ((order = { col: k, asc: o?.ascending !== false }), q),
      limit: (n: number) => ((lim = n), q),
      then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(run()).then(res, rej),
    };
    return q;
  }
}

const TZ = "America/Sao_Paulo";
const NOW = "2026-12-25T21:49:00Z"; // 18:49 em Brasília
const PROP = "prop-care";
const CUR = "res-current";
const turn = (reservationId: string | null = CUR): ValidatedTurn =>
  issue("turn", { surface: "airbnb", conversationId: "conv-care", messageId: "msg-care", tenantId: "ten-care", propertyId: PROP, reservationId, guestName: null } as never) as ValidatedTurn;

const checkout = (concluded_at: string | null, over: Record<string, unknown> = {}) => ({ property_id: PROP, kind: "checkout", status: "done", done_at: concluded_at, concluded_at, cleaning_type: "completa", reservation_id: "res-anterior", ...over });
const stay = (id: string, checkin_date: string, checkout_date = "2026-12-30", over: Record<string, unknown> = {}) => ({ id, property_id: PROP, status: "confirmed", checkin_date, checkout_date, ...over });
const run = (tables: Record<string, Record<string, unknown>[]>, over: { tz?: string | null; res?: string | null; fail?: string } = {}) => {
  const db = new FakeDb({ guest_arrival_status: [], property_reservations: [], ...tables });
  if (over.fail) db.failTables.add(over.fail);
  return { db, p: fetchPropertyCareFacts(turn(over.res === undefined ? CUR : over.res), { db: db as never, nowIso: NOW, timezone: over.tz === undefined ? TZ : over.tz }) };
};
const ok = (day: string | null, other: boolean | null) => ({ status: "ok", lastCleaningDay: day, otherConfirmedReservationAfter: other });

describe("M7.5.36 · fatos internos do imóvel (última limpeza e outra reserva confirmada depois)", () => {
  it("limpeza concluída em 22/12 e nenhuma outra reserva desde então ⇒ dia da limpeza e 'não'", async () => {
    const { p } = run({ guest_arrival_status: [checkout("2026-12-22T17:31:00Z")], property_reservations: [stay(CUR, "2026-12-25"), stay("res-anterior", "2026-12-18", "2026-12-22")] });
    expect(await p).toEqual(ok("2026-12-22", false));
  });
  it("usa a limpeza MAIS RECENTE e o dia no fuso do imóvel (madrugada em UTC ainda é o dia anterior em Brasília)", async () => {
    const { p } = run({ guest_arrival_status: [checkout("2026-12-20T18:21:00Z"), checkout("2026-12-23T01:30:00Z")] });
    expect(await p).toMatchObject({ lastCleaningDay: "2026-12-22" });
  });
  it("outra reserva confirmada que termina depois da limpeza e já começou ⇒ 'sim'", async () => {
    const { p } = run({ guest_arrival_status: [checkout("2026-12-22T17:31:00Z")], property_reservations: [stay("outra", "2026-12-23", "2026-12-24"), stay(CUR, "2026-12-25")] });
    expect(await p).toMatchObject({ otherConfirmedReservationAfter: true });
  });
  it("estadia que começou ANTES da limpeza e ainda está em curso conta como outra reserva depois", async () => {
    const { p } = run({ guest_arrival_status: [checkout("2026-12-22T17:31:00Z")], property_reservations: [stay("em-curso", "2026-12-20", "2026-12-27")] });
    expect(await p).toMatchObject({ otherConfirmedReservationAfter: true });
  });
  it("não contam: a atual, a que gerou a limpeza (mesmo com saída antecipada), cancelada/bloqueio, terminou antes, ainda no futuro", async () => {
    const { p } = run({
      guest_arrival_status: [checkout("2026-12-22T17:31:00Z")],
      property_reservations: [
        stay(CUR, "2026-12-25"),
        stay("res-anterior", "2026-12-18", "2026-12-24"), // saiu antes do previsto: a limpeza é dela
        stay("c", "2026-12-23", "2026-12-24", { status: "cancelled" }),
        stay("b", "2026-12-24", "2026-12-26", { status: "blocked" }),
        stay("antes", "2026-12-15", "2026-12-21"),
        stay("futura", "2026-12-26", "2026-12-28"),
      ],
    });
    expect(await p).toEqual(ok("2026-12-22", false));
  });
  it("limpeza avulsa, sem reserva de origem, segue valendo", async () => {
    const { p } = run({ guest_arrival_status: [checkout("2026-12-22T17:31:00Z", { reservation_id: null })], property_reservations: [stay("outra", "2026-12-23", "2026-12-24")] });
    expect(await p).toEqual(ok("2026-12-22", true));
  });
  it("saída baixada sem limpeza (sem tipo) e 'limpeza não será realizada' não são limpeza ⇒ sem fato", async () => {
    const baixaSemLimpeza = { property_id: PROP, kind: "checkout", status: "done", done_at: "2026-12-22T15:00:00Z", concluded_at: null, cleaning_type: null, reservation_id: "res-anterior" };
    const dispensada = checkout("2026-12-22T17:31:00Z", { cleaning_type: null });
    expect(await run({ guest_arrival_status: [baixaSemLimpeza] }).p).toEqual(ok(null, null));
    expect(await run({ guest_arrival_status: [dispensada] }).p).toEqual(ok(null, null));
  });
  it("limpeza de outro imóvel não conta; limpeza no futuro (relógio adiantado ou dado errado) nunca vira a última", async () => {
    expect(await run({ guest_arrival_status: [checkout("2026-12-22T17:31:00Z", { property_id: "outro" })] }).p).toEqual(ok(null, null));
    expect(await run({ guest_arrival_status: [checkout("2026-12-26T10:00:00Z")] }).p).toEqual(ok(null, null));
  });
  it("falha em qualquer leitura ⇒ indisponível (nunca 'não')", async () => {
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
  it("projeção fechada: só concluded_at, reservation_id e id; nada de hóspede, nome ou telefone", async () => {
    const { db, p } = run({ guest_arrival_status: [checkout("2026-12-22T17:31:00Z")], property_reservations: [stay("outra", "2026-12-23", "2026-12-24", { guest_name: "Fulana", phone: "5545999990000" })] });
    await p;
    expect(db.calls.map((c) => `${c.table}:${c.columns}`)).toEqual(["guest_arrival_status:concluded_at, reservation_id", "property_reservations:id"]);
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
    const c = compose({ lastCleaningDay: "2026-12-22", otherConfirmedReservationAfter: false });
    expect(c).toContain('"id":"ctx:cuidado_da_casa"');
    expect(c).toContain('"ultima_limpeza_dia":"2026-12-22"');
    expect(c).toContain('"outra_reserva_confirmada_depois":false');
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
    const ctx = await build(inStay, async () => ({ status: "ok", lastCleaningDay: "2026-11-09", otherConfirmedReservationAfter: false }));
    expect(ctx.careFacts).toEqual({ lastCleaningDay: "2026-11-09", otherConfirmedReservationAfter: false });
  });
  it("falha, indisponível ou sem limpeza ⇒ sem fato", async () => {
    expect((await build(inStay, async () => { throw new Error("x"); })).careFacts).toBeNull();
    expect((await build(inStay, async () => ({ status: "unavailable" }))).careFacts).toBeNull();
    expect((await build(inStay, async () => ({ status: "ok", lastCleaningDay: null, otherConfirmedReservationAfter: null }))).careFacts).toBeNull();
  });
  it("fora da estadia (antes do check-in) a leitura nem acontece", async () => {
    let calls = 0;
    const ctx = await build("2026-11-05T12:00:00Z", async () => (calls += 1, { status: "ok", lastCleaningDay: "2026-11-01", otherConfirmedReservationAfter: false }));
    expect(ctx.careFacts).toBeNull();
    expect(calls).toBe(0);
  });
});

/** Corpus do oráculo (parecer): temas sem relação entre si. Fica SÓ aqui, nunca no roteiro. */
const THEMES = ["água", "voo atrasado", "estrada interditada", "aparelho do imóvel", "regra local", "evento cancelado", "objeto esquecido", "documento exigido", "entrega", "horário de serviço", "acesso a um local"];

describe("M7.5.36 · roteiro: princípio geral, sem lista de assuntos", () => {
  const surfaces = ["airbnb", "whatsapp", "guide_chat"] as const;
  const phases = ["inquiry", "pre_stay", "in_stay", "post_checkout"] as const;
  const general = (p: string) => p.slice(p.indexOf("Investigar antes de transferir:"), p.indexOf("Investigar antes de transferir:") + 900);
  const web = (p: string) => p.slice(p.indexOf("Busca na web (search_web)"), p.indexOf("Busca na web (search_web)") + 900);
  for (const surface of surfaces)
    for (const phase of phases)
      it(`${surface}/${phase}: princípio geral e busca por decisão própria, com limites`, () => {
        const p = buildSystemPrompt(surface, undefined, { phase });
        expect(p).toContain("Investigar antes de transferir: use as fontes e as ferramentas antes de envolver uma pessoa");
        expect(p).toContain("pare quando a investigação deixar de agregar valor");
        expect(p).toContain("Conduza até onde sua autoridade permite");
        expect(p).toContain("Em risco físico ou à saúde, priorize a contenção e a intervenção humana imediata");
        expect(p).toContain("Fatos internos do imóvel (ctx:cuidado_da_casa) orientam seu raciocínio: não os conte ao hóspede nem os trate como prova da causa");
        expect(p).toContain("Busca na web (search_web): pesquise por decisão própria");
        expect(p).toContain("diferencie evidência, indício e confirmação");
        expect(p).toContain("Não use a internet para substituir fontes internas de autoridade sobre imóvel e reserva, nem para ultrapassar permissões ou decisões reservadas a pessoas");
        // M7.5.36 2A: a frase que mandava seguir "sem afirmar que pesquisou" saiu; o limite da confirmação é dito com naturalidade
        expect(p).not.toContain("sem afirmar que pesquisou");
        expect(p).toContain("Busca sem resultados, que falhou ou foi recusada não prova nada, nem que o fato não existe nem que nada mudou");
        expect(p).toContain("busque de novo (atualizar): a fala anterior é histórico, não evidência");
        expect(p).not.toContain("Tempo real (search_web)");
      });
  it("nenhum tema do corpus (nem trânsito, maré, praia, trilha) aparece nos trechos de investigação e de busca", () => {
    const p = buildSystemPrompt("airbnb", undefined, { phase: "in_stay" });
    for (const trecho of [general(p), web(p), searchWeb.spec.description]) {
      for (const theme of [...THEMES, "trânsito", "maré", "praia", "trilha", "energia"]) expect(trecho.toLowerCase()).not.toContain(theme);
    }
  });
  it("o item (a) de problemas só trata como urgente o perigo claramente comunicado; o resto segue o princípio", () => {
    const p = buildSystemPrompt("airbnb", undefined, { phase: "in_stay" });
    expect(p).toContain("(a) Diante de perigo imediato claramente comunicado, priorize a proteção das pessoas e a contenção do dano pelo meio mais seguro, sem expor o hóspede a riscos ou atribuir a ele tarefas técnicas. Acione a equipe imediatamente, com urgência alta (answer_and_handoff, urgência high).");
    expect(p).toContain("Quando não houver perigo claramente identificado, investigue antes de transferir.");
    expect(p).not.toContain("falta de água ou energia): contenção");
  });
  it("a autoridade não cresce: senha, dinheiro e regional seguem nas regras que já existiam", () => {
    const p = buildSystemPrompt("airbnb", undefined, { phase: "in_stay" });
    expect(p).toContain("Você nunca recebe senhas");
    expect(p).toMatch(/Nunca diga que fez, registrou, liberou ou confirmou algo/);
  });
});
