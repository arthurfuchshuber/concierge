/**
 * M7.5.54 (26/12/2026, titular) · a IA enxerga a situação do imóvel e parte dela, em vez de recitar o horário.
 * Sem modelo e sem custo: prova a leitura (o que é "pronto" e o que nunca é), o fato entregue às duas IAs, o roteiro por
 * princípio e as negativas (falha de leitura, outro imóvel, dado de terceiro).
 */
import { describe, expect, it, vi } from "vitest";
import { buildAssistantTools } from "@/lib/assistant/tools.server";
import { composeTurnPrompt } from "@/lib/guest-ai/composer";
import { buildGuestContext } from "@/lib/guest-ai/context/builder.server";
import { normalizeHistory } from "@/lib/guest-ai/history";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import { liveStateApplies, situationFacts, withoutPreparation, type PropertyLiveState } from "@/lib/property-live-state";
import { loadPropertyLiveStates } from "@/lib/property-live-state.server";
import { IDS, makeDb } from "./helpers/fixtures";
import { CONV, MSG, TEST_GUARD, conversationContext, row } from "./helpers/b21-fixtures";

type Row = Record<string, unknown>;
/** Banco falso: aplica os filtros de verdade e conta as consultas. */
class FakeDb {
  reads: string[] = [];
  fail = new Set<string>();
  constructor(private tables: Record<string, Row[]>) {}
  from(table: string) {
    const f: Array<(r: Row) => boolean> = [];
    let columns = "";
    let lim = Infinity;
    const s = (v: unknown) => String(v);
    const q: Record<string, unknown> = {
      select: (c: string) => ((columns = c), q),
      eq: (k: string, v: unknown) => (f.push((r) => r[k] === v), q),
      in: (k: string, v: unknown[]) => (f.push((r) => v.includes(r[k])), q),
      is: (k: string, v: unknown) => (f.push((r) => (r[k] ?? null) === v), q),
      gte: (k: string, v: unknown) => (f.push((r) => r[k] != null && s(r[k]) >= s(v)), q),
      lt: (k: string, v: unknown) => (f.push((r) => r[k] != null && s(r[k]) < s(v)), q),
      not: (k: string, _op: string, v: unknown) => (f.push((r) => (r[k] ?? null) !== v), q),
      order: () => q,
      limit: (n: number) => ((lim = n), q),
      then: (ok: (v: unknown) => unknown, no?: (e: unknown) => unknown) => {
        this.reads.push(table);
        if (this.fail.has(table)) return Promise.resolve({ data: null, error: { message: "x" } }).then(ok, no);
        const wanted = columns.split(",").map((c) => c.trim());
        const data = (this.tables[table] ?? []).filter((r) => f.every((g) => g(r))).slice(0, lim).map((r) => Object.fromEntries(wanted.map((c) => [c, r[c] ?? null])));
        return Promise.resolve({ data, error: null }).then(ok, no);
      },
    };
    return q;
  }
}

const TZ = "America/Sao_Paulo";
const P = "imovel-1";
const ME = "minha-reserva";
const NOON = "2026-12-26T16:10:00Z"; // 13h10 em Brasília, dia da entrada
const EVE = "2026-12-25T16:10:00Z";
const stay = (id: string, checkin: string, checkout: string, over: Row = {}): Row => ({ id, property_id: P, status: "confirmed", checkin_date: checkin, checkout_date: checkout, ...over });
const card = (reservation_id: string, over: Row = {}): Row => ({ reservation_id, property_id: P, kind: "checkout", manual: false, status: "done", concluded_at: "2026-12-23T16:04:00Z", cleaning_type: "normal", ...over });
const manual = (manual_date: string | null, over: Row = {}): Row => ({ property_id: P, kind: "checkout", manual: true, manual_date, concluded_at: null, ...over });
const task = (over: Row = {}): Row => ({ property_id: P, category: "maintenance", status: "pending", title: "Trocar resistência do chuveiro", created_at: "2026-12-24T12:00:00Z", due_date: null, ...over });
const mine = stay(ME, "2026-12-26", "2026-12-29");
const before = stay("anterior", "2026-12-20", "2026-12-23");

async function read(t: { stays?: Row[]; cards?: Row[]; tasks?: Row[] }, o: { now?: string; fail?: string; tz?: string | null } = {}) {
  const db = new FakeDb({ property_reservations: [mine, ...(t.stays ?? [])], guest_arrival_status: t.cards ?? [], tasks: t.tasks ?? [] });
  if (o.fail) db.fail.add(o.fail);
  const m = await loadPropertyLiveStates(db, [{ reservationId: ME, propertyId: P, entryDay: "2026-12-26", timezone: o.tz === undefined ? TZ : o.tz }], o.now ?? NOON);
  return m.get(ME)!;
}

describe("preparo do imóvel: só o que o registro sustenta", () => {
  it("caso real: limpo e vago há três dias ⇒ pronto desde então, na véspera e no dia", async () => {
    for (const now of [EVE, NOON]) expect(await read({ stays: [before], cards: [card("anterior")] }, { now })).toMatchObject({ preparation: "pronto", readySince: "2026-12-23" });
  });
  it("o dia de 'pronto' é o do fuso do imóvel (madrugada em UTC ainda é a véspera em Brasília)", async () => {
    expect((await read({ stays: [before], cards: [card("anterior", { concluded_at: "2026-12-24T01:30:00Z" })] })).readySince).toBe("2026-12-23");
  });
  it("na véspera, com outra saída antes da entrada, a limpeza antiga não vale: preparo previsto", async () => {
    const giro = stay("giro", "2026-12-24", "2026-12-26");
    expect(await read({ stays: [before, giro], cards: [card("anterior")] }, { now: EVE })).toMatchObject({ preparation: "preparo_previsto", readySince: null });
  });
  it("giro no dia: sem baixa da saída ⇒ não liberado; com baixa e sem limpeza ⇒ em preparo; com limpeza ⇒ pronto", async () => {
    const giro = stay("giro", "2026-12-24", "2026-12-26");
    const at = (c: Row[]) => read({ stays: [before, giro], cards: [card("anterior"), ...c] });
    expect((await at([])).preparation).toBe("aguardando_liberacao");
    expect((await at([card("giro", { status: "pending", concluded_at: null, cleaning_type: null })])).preparation).toBe("aguardando_liberacao");
    expect((await at([card("giro", { concluded_at: null, cleaning_type: null })])).preparation).toBe("em_preparo");
    expect(await at([card("giro", { concluded_at: "2026-12-26T15:00:00Z" })])).toMatchObject({ preparation: "pronto", readySince: "2026-12-26" });
  });
  it("nunca vira pronto: limpeza dispensada, saída antiga sem baixa, sem cartão, conclusão no futuro, cartão em dobro", async () => {
    for (const cards of [
      [card("anterior", { cleaning_type: null })],
      [card("anterior", { status: "pending", concluded_at: null, cleaning_type: null })],
      [],
      [card("anterior", { concluded_at: "2026-12-27T10:00:00Z" })],
      [card("anterior"), card("anterior", { concluded_at: null })],
    ])
      expect((await read({ stays: [before], cards })).preparation).toBe("sem_registro");
  });
  it("sem ocupação anterior, bloqueio por último, ocupação que atravessa a entrada ou duas no mesmo dia ⇒ sem registro", async () => {
    const cards = [card("anterior")];
    for (const stays of [
      [],
      [before, stay("bloqueio", "2026-12-23", "2026-12-25", { status: "blocked" })],
      [before, stay("bloqueio-ate-hoje", "2026-12-23", "2026-12-26", { status: "blocked" })],
      [before, stay("cruza", "2026-12-24", "2026-12-28")],
      [before, stay("mesmo-dia", "2026-12-21", "2026-12-23")],
    ])
      expect((await read({ stays, cards })).preparation).toBe("sem_registro");
  });
  it("reserva cancelada e outro imóvel não contam", async () => {
    const stays = [before, stay("cancelada", "2026-12-24", "2026-12-26", { status: "cancelled" }), stay("vizinho", "2026-12-24", "2026-12-26", { property_id: "outro" })];
    expect((await read({ stays, cards: [card("anterior"), manual("2026-12-25", { property_id: "outro" })] })).preparation).toBe("pronto");
  });
  it("limpeza avulsa em aberto até a entrada desfaz o pronto; a antiga, esquecida, e a futura, não", async () => {
    const at = async (m: Row) => (await read({ stays: [before], cards: [card("anterior"), m] })).preparation;
    expect(await at(manual("2026-12-26"))).toBe("em_preparo");
    expect(await at(manual(null))).toBe("em_preparo");
    expect(await at(manual("2026-10-02"))).toBe("pronto");
    expect(await at(manual("2026-12-30"))).toBe("pronto");
    expect(await at(manual("2026-12-26", { concluded_at: "2026-12-26T12:00:00Z" }))).toBe("pronto");
  });
  it("qualquer leitura que falha, fuso desconhecido ou lista cortada ⇒ sem registro", async () => {
    const t = { stays: [before], cards: [card("anterior")] };
    for (const fail of ["property_reservations", "guest_arrival_status", "tasks"]) expect((await read(t, { fail })).preparation).toBe("sem_registro");
    expect((await read(t, { tz: null })).preparation).toBe("sem_registro");
    expect((await read({ ...t, tasks: Array.from({ length: 1000 }, () => task()) })).preparation).toBe("sem_registro");
  });
});

describe("reparo pendente: registro, não execução", () => {
  const base = { stays: [before], cards: [card("anterior")] };
  it("recente ou com prazo até a entrada entra; antigo, vencido há tempos, resolvido e de outra categoria não", async () => {
    const titles = async (tasks: Row[]) => (await read({ ...base, tasks })).pendingMaintenance.map((m) => m.title);
    expect(await titles([task()])).toEqual(["Trocar resistência do chuveiro"]);
    expect(await titles([task({ created_at: "2026-08-01T12:00:00Z", due_date: "2026-12-26" })])).toHaveLength(1);
    expect(await titles([
      task({ created_at: "2026-08-01T12:00:00Z" }),
      task({ created_at: "2026-08-01T12:00:00Z", due_date: "2026-09-01" }),
      task({ status: "done" }),
      task({ category: "cleaning" }),
      task({ property_id: "outro" }),
    ])).toEqual([]);
  });
  it("não muda o preparo", async () => expect((await read({ ...base, tasks: [task()] })).preparation).toBe("pronto"));
});

describe("lote do painel: mesma regra, sem uma consulta por imóvel", () => {
  it("dois imóveis em quatro leituras, cada um com o seu estado", async () => {
    const db = new FakeDb({
      property_reservations: [mine, before, stay("b", "2026-12-26", "2026-12-28", { property_id: "p2" }), stay("b0", "2026-12-22", "2026-12-26", { property_id: "p2" })],
      guest_arrival_status: [card("anterior"), card("b0", { property_id: "p2", concluded_at: null, cleaning_type: null }), manual("2026-12-25", { property_id: "p2" })],
      tasks: [],
    });
    const m = await loadPropertyLiveStates(db, [
      { reservationId: ME, propertyId: P, entryDay: "2026-12-26", timezone: TZ },
      { reservationId: "b", propertyId: "p2", entryDay: "2026-12-26", timezone: TZ },
    ], NOON);
    expect([m.get(ME)!.preparation, m.get("b")!.preparation]).toEqual(["pronto", "em_preparo"]);
    expect(db.reads).toHaveLength(4);
  });
});

const READY: PropertyLiveState = { preparation: "pronto", readySince: "2026-12-23", pendingMaintenance: [{ title: "Trocar resistência do chuveiro", since: "2026-12-24" }] };

describe("a janela e quem já está na casa", () => {
  it("da véspera à saída; antes e depois, nada", () => {
    const at = (today: string | null) => liveStateApplies({ today, entryDay: "2026-12-26", exitDay: "2026-12-29" });
    expect([at("2026-12-24"), at("2026-12-25"), at("2026-12-26"), at("2026-12-29"), at("2026-12-30"), at(null)]).toEqual([false, true, true, true, false, false]);
  });
  it("com a entrada registrada, o preparo sai e o reparo pendente fica", () => {
    expect(situationFacts(withoutPreparation(READY)).map((f) => f.about)).toEqual(["reparo_pendente"]);
  });

  // reserva r1 das fixtures: entrada em 10/11/2026 às 15h de Brasília
  const guide = { surface: "guide_chat", conversationId: IDS.conv1, messageId: IDS.msg1 } as const;
  const build = async (now: string, fetch: (...a: never[]) => Promise<unknown>) =>
    buildGuestContext(guide, { db: makeDb() as never, now: () => new Date(now), fetchPropertyLiveState: fetch as never });
  it("o construtor lê na véspera e no dia, nunca dias antes; falha vira 'sem registro'", async () => {
    const entry = (await build("2026-11-05T12:00:00Z", async () => READY)).stay!.checkInAt!.slice(0, 10);
    const eve = new Date(Date.parse(`${entry}T12:00:00Z`) - 86_400_000).toISOString();
    const early = vi.fn(async () => READY);
    expect((await build(new Date(Date.parse(eve) - 2 * 86_400_000).toISOString(), early)).propertyLiveState).toBeUndefined();
    expect(early).not.toHaveBeenCalled();
    expect((await build(eve, async () => READY)).propertyLiveState?.preparation).toBe("pronto");
    expect((await build(eve, async () => { throw new Error("x"); })).propertyLiveState?.preparation).toBe("sem_registro");
  });
});

describe("o fato que chega à IA do hóspede", () => {
  const compose = (propertyLiveState: PropertyLiveState | null) => {
    const history = normalizeHistory([row({ id: MSG, created_at: "2026-11-03T10:00:00.000000+00:00", content: "Consigo entrar mais cedo?" })], { conversationId: CONV, currentMessageId: MSG });
    const out = composeTurnPrompt({ context: conversationContext({ propertyLiveState }), history }, { guard: TEST_GUARD });
    if (out.kind !== "prompt") throw new Error(out.kind);
    return out.prompt.messages.map((m) => m.content as string).join("\n");
  };
  it("traz o registro, desde quando e o limite do que ele prova", () => {
    const p = compose(READY);
    for (const t of ["ctx:situacao_agora", "preparo_do_imovel", "2026-12-23", "nao_e_autorizacao_para_entrar_antes", "ha_reparo_pendente", "2026-12-24", "nao_prova_que_o_reparo_esteja_sendo_feito_agora"]) expect(p).toContain(t);
  });
  it("o título do reparo é texto da equipe: fica no painel, nunca na conversa do hóspede", () => {
    expect(compose(READY)).not.toContain("resistência");
    expect(situationFacts(READY).map((f) => f.known)).toContain("Trocar resistência do chuveiro");
  });
  it("sem leitura aplicável, o fato não existe", () => expect(compose(null)).not.toMatch(/limite_do_registro/));
});

describe("roteiro: princípio, sem lista de situações nem frase pronta", () => {
  const p = buildSystemPrompt("airbnb");
  it("a equipe decide a exceção de horário e o pedido chega a ela, sem promessa", () => {
    expect(p).toMatch(/abrir exceção a eles é decisão da equipe, em qualquer situação do imóvel/);
    expect(p).toMatch(/mesmo que só pergunte se daria, tem o pedido levado à equipe: teamDecision .* early_checkin em formalChangeRequests/);
    expect(p).toMatch(/sem prometer, negar, dar prazo nem garantir aviso/);
    expect(p).toMatch(/Imóvel pronto não é entrada liberada/);
    expect(p).not.toMatch(/você trata sozinha os pedidos de horário/);
  });
  it("quem só pergunta o horário recebe o horário", () => expect(p).toMatch(/Quem só pergunta o horário recebe o horário/));
  it("parte da situação real, sem ir além do registro e sem expor terceiros", () => {
    expect(p).toMatch(/parta da situação real, em vez de recitar uma regra que ela já conhece/);
    expect(p).toMatch(/não chame de em andamento o que já está pronto/);
    expect(p).toMatch(/nada de danos, custos, nomes da equipe ou de quem se hospedou antes/);
  });
});

describe("a IA do painel recebe a mesma situação na agenda", () => {
  it("chegada próxima traz os fatos; a já registrada e as saídas, não", async () => {
    vi.useFakeTimers({ now: new Date(NOON) });
    const line = (reservationId: string, status: string) => ({ logId: `l-${reservationId}`, reservationId, propertyId: P, propertyName: "Studio", guestName: "H", date: "2026-12-26", guestCheckout: "2026-12-29", status, arrivalTimeOverride: null, guestArrivalTime: null, standardTime: "15:00" });
    vi.doMock("@/lib/arrival-board.server", () => ({ buildArrivalRows: async () => ({ rows: [line(ME, "pending"), line("ja-entrou", "done")] }) }));
    try {
      const db = new FakeDb({ property_reservations: [mine, before], guest_arrival_status: [card("anterior")], tasks: [] });
      const agenda = buildAssistantTools({ supabase: db, userId: "u", propertyIds: [P], prepared: { current: null } } as never).find((t) => t.name === "agenda")!;
      const r = (await agenda.execute({ tipo: "chegadas", periodo: "today" })) as { itens: Array<{ situacao?: Array<{ registro: string }> }> };
      expect(r.itens[0]!.situacao?.[0]).toMatchObject({ sobre: "preparo_do_imovel", registro: "pronto", desde: "2026-12-23" });
      expect(r.itens[1]!.situacao).toBeUndefined();
      const out = (await agenda.execute({ tipo: "saidas", periodo: "today" })) as { itens: Array<{ situacao?: unknown }> };
      expect(out.itens[0]!.situacao).toBeUndefined();
    } finally {
      vi.doUnmock("@/lib/arrival-board.server");
      vi.useRealTimers();
    }
  });
});
