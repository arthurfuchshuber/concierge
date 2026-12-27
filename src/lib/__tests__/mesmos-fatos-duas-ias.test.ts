/**
 * 8.16: as duas IAs leem os MESMOS fatos. Um só banco em memória alimenta a montagem real de cada uma: a do hóspede
 * (`buildGuestContext` + `composeTurnPrompt`, o texto que vai ao modelo) e a do painel (`buildAssistantTools`, o
 * resultado serializado que o modelo recebe). Só o banco e o relógio são falsos. Sem modelo e sem custo.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { serializeAgentToolResult } from "@/lib/ai-core/tool-result";
import { buildAssistantTools } from "@/lib/assistant/tools.server";
import { composeTurnPrompt } from "@/lib/guest-ai/composer";
import { buildGuestContext } from "@/lib/guest-ai/context/builder.server";
import { normalizeHistory } from "@/lib/guest-ai/history";
import { conversationContext, row, TEST_GUARD } from "@/lib/guest-ai/__tests__/helpers/b21-fixtures";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

const OWNER = "11111111-1111-4111-8111-111111111111";
const P1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const P2 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
const MINE = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const PRIOR = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2";
const CONV = "cccccccc-cccc-4ccc-8ccc-ccccccccccc1";
const MSG = "dddddddd-dddd-4ddd-8ddd-ddddddddddd1";
const NOW = "2026-12-27T15:00:00Z"; // 12h em Brasília

/** Filtros, ordem, limite, página e `alias:coluna->chave` de verdade; `fail` = tabela que não responde. */
class Db {
  fail = new Set<string>();
  /** Tabelas que esta sessão não enxerga: o RLS devolve vazio, sem erro. */
  hidden = new Set<string>();
  constructor(readonly tables: Record<string, Row[]>) {}
  as(o: { hidden?: string[] }) {
    const d = new Db(this.tables);
    d.fail = this.fail;
    d.hidden = new Set(o.hidden);
    return d;
  }
  from(table: string) {
    const f: Array<(r: Row) => boolean> = [];
    const orders: Array<[string, boolean]> = [];
    let columns = "*";
    let from = 0;
    let max = Infinity;
    const at = (r: Row, k: string) => k.split(/->>?/).reduce<unknown>((v, p) => (v as Row | null)?.[p] ?? null, r);
    const project = (r: Row) => {
      const out: Row = { ...r };
      for (const c of columns.split(",")) {
        const m = /^\s*(\w+):([\w>-]+)\s*$/.exec(c);
        if (m) out[m[1]!] = at(r, m[2]!);
      }
      return out;
    };
    const run = () => {
      if (this.fail.has(table)) return { data: null, error: { code: "57014", message: "falha" } };
      const rows = (this.hidden.has(table) ? [] : (this.tables[table] ?? [])).filter((r) => f.every((g) => g(r)));
      rows.sort((a, b) => {
        for (const [k, asc] of orders) {
          const [x, y] = [String(a[k] ?? ""), String(b[k] ?? "")];
          if (x !== y) return (x < y ? -1 : 1) * (asc ? 1 : -1);
        }
        return 0;
      });
      return { data: rows.slice(from, from + max).map(project), error: null };
    };
    const one = () => {
      const r = run();
      return Promise.resolve({ ...r, data: r.data?.[0] ?? null });
    };
    const add = (g: (r: Row) => boolean) => (f.push(g), q);
    const cmp = (k: string, v: unknown, ok: (x: string, y: string) => boolean) => add((r) => at(r, k) != null && ok(String(at(r, k)), String(v)));
    const base: Row = {
      select: (c?: string) => ((columns = c ?? "*"), q),
      eq: (k: string, v: unknown) => add((r) => at(r, k) === v),
      neq: (k: string, v: unknown) => add((r) => at(r, k) !== v),
      in: (k: string, v: unknown[]) => add((r) => v.includes(at(r, k))),
      is: (k: string, v: unknown) => add((r) => at(r, k) === v),
      not: (k: string, op: string, v: unknown) => {
        if (op !== "is") throw new Error(`banco de teste sem suporte a not.${op}`);
        return add((r) => at(r, k) !== v);
      },
      gt: (k: string, v: unknown) => cmp(k, v, (x, y) => x > y),
      gte: (k: string, v: unknown) => cmp(k, v, (x, y) => x >= y),
      lt: (k: string, v: unknown) => cmp(k, v, (x, y) => x < y),
      lte: (k: string, v: unknown) => cmp(k, v, (x, y) => x <= y),
      order: (k: string, o?: { ascending?: boolean }) => (orders.push([k, o?.ascending !== false]), q),
      limit: (n: number) => ((max = n), q),
      range: (a: number, b: number) => ((from = a), (max = b - a + 1), q),
      abortSignal: () => q,
      or: () => {
        if (this.tables[table]?.length) throw new Error("banco de teste sem suporte a .or() com linhas");
        return q;
      },
      maybeSingle: one,
      single: one,
      then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve().then(run).then(ok, no),
    };
    const q: Row = new Proxy(base, {
      get: (t, k) => {
        if (k in t || typeof k === "symbol") return t[k as string];
        throw new Error(`banco de teste sem suporte a .${String(k)}()`);
      },
    });
    return q;
  }
  rpc() {
    return Promise.resolve({ data: null, error: { code: "sem_rpc" } });
  }
}

const days = (from: string, n: number, over: (d: string) => Row = () => ({})): Row[] =>
  Array.from({ length: n }, (_, i) => {
    const date = new Date(Date.parse(`${from}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10);
    return { property_id: P1, rate_plan_id: "plano-1", date, min_stay: 3, closed_to_arrival: false, closed_to_departure: false, stop_sell: false, synced_at: "2026-12-27T10:00:00Z", ...over(date) };
  });

function world(over: Record<string, Row[]> = {}) {
  const property = (id: string, name: string, extra: Row = {}): Row => ({
    id, owner_id: OWNER, name, short_description: "Espaço inteiro", city: "Foz do Iguaçu", state: "PR", country: "Brasil",
    address: "Rua das Flores, 100 - Centro, Foz do Iguaçu - PR", checkin_time: "15:00", checkout_time: "11:00", archived_at: null, ...extra,
  });
  return new Db({
    properties: [property(P1, "Studio 1"), property(P2, "Studio 2")],
    property_listing_raw_data: [
      { id: "l1", property_id: P1, owner_id: OWNER, airbnb_listing_id: "1234567", sync_paused_at: null, not_found_at: null, raw_settings: { availability_rule: { default_min_nights: 1 } } },
    ],
    channex_calendar_import: days("2026-12-01", 90),
    property_chat_conversations: [{ id: CONV, property_id: P1, guest_session_id: "sess-guide-aaaaaaaaaaaa", status: "ai", reservation_id: MINE }],
    property_chat_messages: [{ id: MSG, conversation_id: CONV, role: "user", sender_type: "guest", channel: "web", content: "Oi", is_internal_note: false, created_at: "2026-12-27T14:59:00Z" }],
    property_reservations: [
      { id: MINE, property_id: P1, status: "confirmed", source: "channex", checkin_date: "2026-12-27", checkout_date: "2026-12-30", guest_hint: "Hóspede" },
      { id: PRIOR, property_id: P1, status: "confirmed", source: "channex", checkin_date: "2026-12-23", checkout_date: "2026-12-27", guest_hint: "Anterior" },
    ],
    guest_arrival_status: [],
    ...over,
  });
}

const says = (db: Db, text: string) => (db.tables["property_chat_messages"]![0]!["content"] = text);

/** O texto que vai ao modelo da IA do hóspede, com o contexto lido do banco. */
async function guest(db: Db) {
  const ctx = await buildGuestContext({ surface: "guide_chat", conversationId: CONV, messageId: MSG }, { db: db as never, now: () => new Date(NOW), credentials: "skip" });
  const text = String(db.tables["property_chat_messages"]![0]!["content"]);
  const message = row({ id: MSG, conversation_id: CONV, content: text, created_at: "2026-12-27T14:59:00.000000+00:00" });
  const history = normalizeHistory([message], { conversationId: CONV, currentMessageId: MSG });
  const out = composeTurnPrompt({ context: { ...conversationContext(), guest: ctx }, history }, { guard: TEST_GUARD });
  if (out.kind !== "prompt") throw new Error(`sem prompt: ${JSON.stringify(out)}`);
  return { ctx, prompt: out.prompt.messages.map((m) => String(m.content)).join("\n") };
}

/** O resultado que o modelo da IA do painel recebe, lido com o cliente da pessoa. */
async function panel(db: Db, name: string, args: Row, propertyIds = [P1, P2]) {
  const tool = buildAssistantTools({ supabase: db, userId: "u1", propertyIds, prepared: { current: null } } as never).find((t) => t.name === name)!;
  const out = await tool.execute(args);
  return { out: out as Row, text: serializeAgentToolResult(out) };
}
const DATES = { cidade: null, bairro: null, endereco: null, capacidade_minima: null, comodidades: null, ids: [P1], periodo: null };
const stayOf = async (db: Db, de: string, ate: string) => {
  const { out } = await panel(db, "consultar_portfolico_comparativo", { ...DATES, de, ate });
  return { fact: out["imoveis"][0]["estadiaInteira"] as Row | undefined, gaps: out["lacunas"] as string[] };
};

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: new Date(NOW) }));
afterEach(() => void vi.useRealTimers());

describe("limpeza e situação do imóvel", () => {
  const card = (over: Row = {}): Row => ({ id: "c1", reservation_id: PRIOR, log_id: null, property_id: P1, kind: "checkout", manual: false, status: "done", done_at: "2026-12-27T13:00:00Z", concluded_at: null, cleaning_type: null, assigned_provider_id: null, ...over });
  const CONCLUDED = { concluded_at: "2026-12-27T14:00:00Z" };
  const read = async (cards: Row[], fail?: string) => {
    const db = world({ guest_arrival_status: cards });
    if (fail) db.fail.add(fail);
    const g = await guest(db);
    const agenda = fail ? null : await panel(db, "agenda", { tipo: "chegadas", periodo: "today" });
    const arrival = (agenda?.out["itens"] as Row[] | undefined)?.find((i) => i["reservationId"] === MINE);
    const p = await panel(db, "panorama_geral_operacao", { periodo: "hoje", detalhar: true });
    return {
      guest: g.ctx.propertyLiveState?.preparation,
      prompt: g.prompt,
      agenda: (arrival?.["situacao"] as Row[] | undefined)?.find((s) => s["sobre"] === "preparo_do_imovel")?.["registro"],
      cleaning: (p.out["detalhes"]?.["limpezas"] as Row[] | undefined)?.map((l) => l["situacao"]),
      out: p.out,
    };
  };

  it.each([
    ["sem baixa da saída", [] as Row[], "aguardando_liberacao", "aguardando"],
    ["saída com baixa, limpeza não finalizada", [card()], "em_preparo", "aguardando"],
    ["o mesmo, com prestador", [card({ assigned_provider_id: "x" })], "em_preparo", "em_andamento"],
    ["limpeza finalizada", [card({ ...CONCLUDED, cleaning_type: "normal" })], "pronto", "concluida"],
    ["limpeza dispensada pela equipe", [card(CONCLUDED)], "sem_registro", "nao_realizada"],
  ])("%s: hóspede, agenda e panorama contam a mesma história", async (_n, cards, state, cleaning) => {
    const r = await read(cards);
    expect(r.guest).toBe(state);
    expect(r.prompt).toContain(state);
    expect(r.agenda).toBe(state);
    expect(r.cleaning).toEqual([cleaning]);
    // "concluída" no painel e "pronto" no hóspede só aparecem juntos
    expect(r.out["limpezas"]["concluidas"]).toBe(state === "pronto" ? 1 : 0);
  });

  it("não compareceu: o painel não inventa saída nem limpeza, como no quadro", async () => {
    const r = await read([card({ kind: "checkin", status: "no_show", done_at: null })]);
    expect(r.out).toMatchObject({ checkouts: 0, limpezas: { aguardando: 0, concluidas: 0 }, alertas: { checkoutsAtrasados: 0, limpezasNaoIniciadas: 0 } });
  });

  it("falha de leitura: nenhuma das duas afirma", async () => {
    const r = await read([card({ ...CONCLUDED, cleaning_type: "normal" })], "guest_arrival_status");
    expect(r.guest ?? "sem_registro").toBe("sem_registro");
    expect(r.out).toMatchObject({ limpezas: null, alertas: null, detalhes: null });
  });
});

describe("mínimo de noites e datas fechadas", () => {
  /** Pedido de 10 a 12/02 (2 noites) com regra geral de 1 noite. */
  const both = async (calendar: Row[], o: { listing?: Row[]; fail?: string } = {}) => {
    const db = world({ channex_calendar_import: calendar, ...(o.listing ? { property_listing_raw_data: o.listing } : {}) });
    db.tables["property_reservations"]![0]!["status"] = "cancelled"; // consulta de datas novas
    says(db, "Tem vaga de 10/02 a 12/02?");
    if (o.fail) db.fail.add(o.fail);
    const g = await guest(db);
    const cal = g.ctx.calendar as Row;
    return { guest: (cal["requested"] ?? null) as Row | null, ...(await stayOf(db, "2027-02-10", "2027-02-11")) };
  };

  it("o calendário da data vale mais que a regra geral, nas duas", async () => {
    const r = await both(days("2027-02-01", 28));
    expect(r.guest).toMatchObject({ minNights: 3, minNightsOrigin: "calendario_dinamico", bookable: "nao" });
    expect(r.fact).toMatchObject({ minimo_noites_na_chegada: 3, cumpre_minimo: false, reservavel_neste_anuncio: "nao" });
  });

  it.each([
    ["cumpre o mínimo", days("2027-02-01", 28, () => ({ min_stay: 2 }))],
    ["chegada fechada", days("2027-02-01", 28, (d) => ({ min_stay: 1, closed_to_arrival: d === "2027-02-10" }))],
    ["venda fechada numa noite", days("2027-02-01", 28, (d) => ({ min_stay: 1, stop_sell: d === "2027-02-11" }))],
    ["planos que se contradizem", [...days("2027-02-01", 28), ...days("2027-02-01", 28, () => ({ rate_plan_id: "plano-2", min_stay: 1 }))]],
    ["calendário velho", days("2027-02-01", 28, () => ({ synced_at: "2026-10-01T00:00:00Z" }))],
  ])("%s: mesmo mínimo e mesma conclusão", async (_n, calendar) => {
    const r = await both(calendar);
    expect(r.guest).not.toBeNull();
    expect(r.fact!["minimo_noites_na_chegada"]).toBe(r.guest!["minNights"] ?? "desconhecido");
    expect(r.fact!["reservavel_neste_anuncio"]).toBe(r.guest!["bookable"]);
  });

  it("calendário que falha: a regra geral é só referência e nenhuma confirma", async () => {
    const r = await both([], { fail: "channex_calendar_import" });
    expect(r.guest!["bookable"]).toBe("desconhecido");
    expect(r.fact).toMatchObject({ minimo_noites_na_chegada: 1, reservavel_neste_anuncio: "desconhecido" });
  });

  it("sem anúncio lido, nenhuma diz um mínimo", async () => {
    const r = await both(days("2027-02-01", 28), { listing: [] });
    expect(r.guest!["minNights"]).toBeNull();
    expect(r.fact).toMatchObject({ minimo_noites_na_chegada: "desconhecido", reservavel_neste_anuncio: "desconhecido" });
    // leitura que falha: o turno do hóspede para (a contingência assume) e o painel diz que não sabe
    const db = world({ channex_calendar_import: days("2027-02-01", 28) });
    db.fail.add("property_listing_raw_data");
    await expect(guest(db)).rejects.toThrow("listing_lookup_failed");
    const falha = await stayOf(db, "2027-02-10", "2027-02-11");
    expect(falha.fact).toBeUndefined();
    expect(falha.gaps.join()).toMatch(/não afirme o mínimo/);
  });

  it("quem não enxerga o calendário do anúncio não recebe um 'sim' pela regra geral", async () => {
    const db = world({ channex_calendar_import: days("2027-02-01", 28) }).as({ hidden: ["channex_calendar_import"] });
    const { fact } = await stayOf(db, "2027-02-10", "2027-02-11");
    expect(fact).toMatchObject({ minimo_noites_na_chegada: 1, reservavel_neste_anuncio: "desconhecido" });
    expect(fact!["regras_de_estadia_no_calendario"]).toMatch(/só como referência/);
  });

  it("noite ocupada: as duas negam; período que já começou não vira estadia", async () => {
    const db = world({ channex_calendar_import: days("2026-12-01", 90, () => ({ min_stay: 1 })) });
    expect((await stayOf(db, "2026-12-28", "2026-12-30")).fact!["reservavel_neste_anuncio"]).toBe("nao");
    expect((await stayOf(db, "2026-12-20", "2026-12-28")).fact).toBeUndefined();
  });
});

describe("saída tardia", () => {
  const formal = { late_checkout_time: "13:00", late_checkout_approved_at: "2026-12-26T12:00:00Z", late_checkout_by: "u1" };
  const read = async (over: Row) => {
    const db = world({ guest_arrival_status: [{ id: "c1", reservation_id: MINE, log_id: null, property_id: P1, kind: "checkout", manual: false, status: "pending", done_at: null, concluded_at: null, ...over }] });
    db.tables["property_reservations"]![0]!["checkin_date"] = "2026-12-24";
    db.tables["property_reservations"]![0]!["checkout_date"] = "2026-12-27";
    db.tables["property_reservations"]!.splice(1);
    const g = await guest(db);
    const { out } = await panel(db, "agenda", { tipo: "saidas", periodo: "today" });
    return { prompt: g.prompt, item: (out["itens"] as Row[]).find((i) => i["reservationId"] === MINE)! };
  };
  it("autorizada pela equipe: as duas sabem até que horas", async () => {
    const r = await read(formal);
    expect(r.prompt).toContain("13:00");
    expect(r.item["saidaTardiaAutorizadaAte"]).toBe("13:00");
  });
  it("sem autor, não é autorização em nenhuma; hora dita pelo hóspede é só previsão dele", async () => {
    const r = await read({ ...formal, late_checkout_by: null, arrival_time_override: "14:00", arrival_time_source: "guest" });
    expect(r.prompt).not.toContain("13:00");
    expect(r.item).not.toHaveProperty("saidaTardiaAutorizadaAte");
    expect(r.item).toMatchObject({ horario: "14:00", horarioInformadoPor: "hospede" });
  });
});

describe("mesmo local e áreas externas", () => {
  const POOL = [{ name: "Piscina", available: true }];
  const read = async (names: [string, string]) => {
    const db = world();
    db.tables["properties"]!.forEach((p, i) => Object.assign(p, { name: names[i], airbnb_amenities: POOL }));
    const g = await guest(db);
    const { out } = await panel(db, "consultar_complexo_endereco", { consulta: "Rua das Flores" });
    const unit = (out["complexos"][0]["unidades"] as Row[]).find((u) => u["id"] === P1)!;
    return { prompt: g.prompt, guest: g.ctx.property.complex?.outdoorAreas, panel: unit["areasExternas"], text: JSON.stringify(out) };
  };
  it.each([
    [["Studio 1", "Studio 2 com Piscina Compartilhada"], "compartilhada"],
    [["Casa com piscina privativa", "Studio 2"], "privativa_declarada"],
    [["Studio 1", "Studio 2"], "multiplas_unidades"],
  ] as Array<[[string, string], string]>)("%j: a mesma natureza nas duas", async (names, kind) => {
    const r = await read(names);
    expect(r.guest).toBe(kind);
    expect(r.prompt).toContain(kind);
    expect(r.panel).toBe(kind);
    expect(r.text).not.toMatch(/areasComuns/);
  });
});

describe("valor sem fonte e pedido fora da autoridade", () => {
  it("sem taxa no anúncio, nenhuma recebe um valor", async () => {
    const db = world();
    const g = await guest(db);
    const { out, text } = await panel(db, "consultar_dossie", { propertyId: P1, secoes: ["precos_do_anuncio"], itens: null, continuar_em: null });
    expect(g.prompt).not.toMatch(/R\$\s*\d/);
    expect(text).not.toMatch(/R\$\s*\d/);
    const fees = JSON.stringify(out);
    expect(fees).not.toMatch(/"valor":\s*\d/);
  });

  it("hóspede: o contexto não traz outro hóspede nem o título interno do reparo; painel: imóvel alheio é negado", async () => {
    const db = world({ tasks: [{ id: "t1", property_id: P1, category: "maintenance", status: "pending", title: "Infiltração no quarto", created_at: "2026-12-26T12:00:00Z", due_date: null }] });
    const g = await guest(db);
    expect(g.prompt).toContain("ha_reparo_pendente");
    expect(g.prompt).not.toMatch(/Infiltração|Anterior/);
    const { text } = await panel(db, "consultar_dossie", { propertyId: P1, secoes: null, itens: null, continuar_em: null }, [P2]);
    expect(text).toMatch(/fora do alcance/);
    expect(text).not.toContain("Studio 1");
  });
});
