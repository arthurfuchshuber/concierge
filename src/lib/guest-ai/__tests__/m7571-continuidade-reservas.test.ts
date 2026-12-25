/**
 * M7.5.7 · subtema 1 (MULTI-RESERVATION-CONTINUITY, 17/12/2026) — oráculo do contrato aprovado pelo GPT.
 *
 * Diagnóstico: hóspedes com reservas consecutivas tinham conversas separadas e a IA via só a da reserva atual (histórico
 * partido; 4 pares consecutivos em produção, nenhum na mesma conversa). Contrato: identidade por conta + origem + id no
 * canal (nunca nome/telefone/e-mail), só confirmadas, janela -30/+180, só a anterior imediata, a próxima e as
 * sobreposições (anomalias), relação calculada contra a reserva da conversa, histórico extra só da consecutiva ANTERIOR
 * no MESMO imóvel em bloco separado pelo mesmo guard, falha/teto = indisponível, autoridade e D9 inalteradas.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildReservationLinks,
  linkedStayReservationId,
  relateReservation,
  reservationLinksFactValue,
  type StayDates,
} from "@/lib/guest-ai/reservation-relation";
import { fetchGuestReservationLinks, GUEST_RESERVATION_READ_LIMITS } from "@/lib/guest-ai/data/guest-reservations.server";
import { fetchLinkedStayHistory, LINKED_STAY_MAX_CONVERSATIONS } from "@/lib/guest-ai/data/history.server";
import { normalizeHistory, normalizeLinkedStayHistory, LINKED_STAY_MAX_MESSAGES } from "@/lib/guest-ai/history";
import { composeTurnPrompt } from "@/lib/guest-ai/composer";
import { withoutLinkedStay } from "@/lib/guest-ai/context-fit";
import { LINKED_STAY_TAG } from "@/lib/guest-ai/system-prompt";
import { issue } from "@/lib/guest-ai/trust";
import type { ValidatedTurn } from "@/lib/guest-ai/types";
import { CONV, MSG, OTHER_CONV, TEST_GUARD, conversationContext, row } from "./helpers/b21-fixtures";

const P = "prop-a";
const Q = "prop-b";
const W = { start: "2026-11-01", end: "2027-06-30" };
const names = new Map<string, string | null>([[P, "Studio A"], [Q, "Casa B"]]);
const cur: StayDates = { id: "cur", propertyId: P, checkin: "2026-12-10", checkout: "2026-12-15" };
const s = (id: string, checkin: string, checkout: string, propertyId = P): StayDates => ({ id, propertyId, checkin, checkout });

describe("relação pura (5 estados, contra a reserva da conversa)", () => {
  it("classifica anterior, consecutiva antes/depois, futura e sobreposta", () => {
    expect(relateReservation(cur, s("a", "2026-12-01", "2026-12-05"))).toBe("anterior");
    expect(relateReservation(cur, s("b", "2026-12-07", "2026-12-10"))).toBe("consecutiva_antes");
    expect(relateReservation(cur, s("c", "2026-12-15", "2026-12-18"))).toBe("consecutiva_depois");
    expect(relateReservation(cur, s("d", "2026-12-20", "2026-12-22"))).toBe("futura");
    expect(relateReservation(cur, s("e", "2026-12-14", "2026-12-16"))).toBe("sobreposta");
    expect(relateReservation(cur, s("cur", "2026-12-10", "2026-12-15"))).toBeNull();
  });

  it("2+ anteriores: só a imediata", () => {
    const l = buildReservationLinks(cur, [s("a1", "2026-11-10", "2026-11-12"), s("a2", "2026-12-01", "2026-12-04"), s("a3", "2026-11-20", "2026-11-22")], names, W);
    if (l.status !== "available") throw new Error("indisponível");
    expect(l.previous?.reservationId).toBe("a2");
    expect(l.next).toBeNull();
  });

  it("2+ futuras: só a próxima", () => {
    const l = buildReservationLinks(cur, [s("f2", "2027-02-01", "2027-02-03"), s("f1", "2026-12-20", "2026-12-21"), s("f3", "2027-01-05", "2027-01-08")], names, W);
    if (l.status !== "available") throw new Error("indisponível");
    expect(l.next?.reservationId).toBe("f1");
    expect(l.next?.relation).toBe("futura");
  });

  it("3 consecutivas: cada uma só enxerga as vizinhas da reserva da conversa", () => {
    const A = s("A", "2026-12-05", "2026-12-10");
    const B = s("B", "2026-12-10", "2026-12-15");
    const C = s("C", "2026-12-15", "2026-12-20");
    const fromB = buildReservationLinks(B, [A, C], names, W);
    if (fromB.status !== "available") throw new Error("x");
    expect([fromB.previous?.reservationId, fromB.previous?.relation]).toEqual(["A", "consecutiva_antes"]);
    expect([fromB.next?.reservationId, fromB.next?.relation]).toEqual(["C", "consecutiva_depois"]);
    const fromC = buildReservationLinks(C, [A, B], names, W);
    if (fromC.status !== "available") throw new Error("x");
    expect(fromC.previous?.reservationId).toBe("B");
    expect(fromC.next).toBeNull();
    // A nunca aparece a partir de C (a cadeia inteira não é carregada)
    expect(JSON.stringify(fromC)).not.toContain('"A"');
  });

  it("sobreposição é anomalia, nunca anterior/próxima nem continuidade", () => {
    const l = buildReservationLinks(cur, [s("o", "2026-12-12", "2026-12-16")], names, W);
    if (l.status !== "available") throw new Error("x");
    expect(l.previous).toBeNull();
    expect(l.next).toBeNull();
    expect(l.overlaps.map((o) => o.relation)).toEqual(["sobreposta"]);
    expect(linkedStayReservationId(l)).toBeNull();
  });

  it("linha com data inválida ⇒ indisponível (nunca 'não há outra reserva')", () => {
    expect(buildReservationLinks(cur, [s("x", "2026-12-xx", "2026-12-20")], names, W)).toEqual({ status: "unavailable" });
    expect(buildReservationLinks(cur, [s("y", "2026-12-20", "2026-12-19")], names, W)).toEqual({ status: "unavailable" });
  });

  it("conversa emendada só da consecutiva ANTERIOR no MESMO imóvel", () => {
    const same = buildReservationLinks(cur, [s("b", "2026-12-07", "2026-12-10", P)], names, W);
    expect(linkedStayReservationId(same)).toBe("b");
    const other = buildReservationLinks(cur, [s("b", "2026-12-07", "2026-12-10", Q)], names, W);
    expect(linkedStayReservationId(other)).toBeNull();
    const notConsecutive = buildReservationLinks(cur, [s("a", "2026-12-01", "2026-12-05", P)], names, W);
    expect(linkedStayReservationId(notConsecutive)).toBeNull();
    const after = buildReservationLinks(cur, [s("c", "2026-12-15", "2026-12-18", P)], names, W);
    expect(linkedStayReservationId(after)).toBeNull();
    expect(linkedStayReservationId({ status: "unavailable" })).toBeNull();
    expect(linkedStayReservationId(null)).toBeNull();
  });

  it("fato: sem ids; imóvel diferente só com o nome público (pelo guard); indisponível manda não afirmar ausência", () => {
    const l = buildReservationLinks(cur, [s("b", "2026-12-07", "2026-12-10", Q), s("f", "2026-12-20", "2026-12-22", P)], names, W);
    const v = reservationLinksFactValue(l, (n) => `[g]${n}`);
    const txt = JSON.stringify(v);
    expect(txt).not.toMatch(/"b"|"f"|reservationId|prop-/);
    expect(v["anterior"]).toMatchObject({ relacao: "consecutiva_antes", mesmo_imovel: false, imovel: "[g]Casa B" });
    expect(v["proxima"]).toMatchObject({ relacao: "futura", mesmo_imovel: true });
    expect((v["proxima"] as Record<string, unknown>)["imovel"]).toBeUndefined();
    expect(v["autoridade"]).toBe("so_a_reserva_desta_conversa");
    expect(reservationLinksFactValue({ status: "unavailable" }, (n) => n)).toEqual({
      status: "indisponivel",
      observacao: "nao_afirme_que_o_hospede_nao_tem_outras_reservas",
    });
  });
});

// ─────────────────────────────── leitura (banco simulado) ───────────────────────────────

type Row = Record<string, unknown>;
function fakeDb(tables: Record<string, Row[]>, fail: Record<string, boolean> = {}) {
  const log: Array<{ table: string; filters: Array<[string, string, unknown]> }> = [];
  return {
    log,
    db: {
      from(table: string) {
        const filters: Array<[string, string, unknown]> = [];
        log.push({ table, filters });
        const val = (r: Row, k: string) => (k === "guest_contacts->>ota_guest_id" ? r["ota_guest_id"] : r[k]);
        const match = () =>
          (tables[table] ?? []).filter((r) =>
            filters.every(([op, k, v]) =>
              op === "eq" ? val(r, k) === v : op === "is" ? (val(r, k) ?? null) === v : op === "in" ? (v as unknown[]).includes(val(r, k)) : op === "gte" ? String(val(r, k)) >= String(v) : op === "lte" ? String(val(r, k)) <= String(v) : true,
            ),
          );
        const done = (rows: () => unknown) => Promise.resolve(fail[table] ? { data: null, error: { message: "x" } } : { data: rows(), error: null });
        let lim = Infinity;
        const q: Record<string, unknown> = {
          select: () => q,
          eq: (k: string, v: unknown) => (filters.push(["eq", k, v]), q),
          in: (k: string, v: unknown) => (filters.push(["in", k, v]), q),
          gte: (k: string, v: unknown) => (filters.push(["gte", k, v]), q),
          lte: (k: string, v: unknown) => (filters.push(["lte", k, v]), q),
          is: (k: string, v: unknown) => (filters.push(["is", k, v]), q),
          order: () => q,
          limit: (n: number) => ((lim = n), done(() => match().slice(0, lim))),
          maybeSingle: () => done(() => match()[0] ?? null),
        };
        return q;
      },
    } as never,
  };
}

const turn = (reservationId: string | null = "cur", conversationId = CONV): ValidatedTurn =>
  issue("turn", {
    surface: "airbnb",
    conversationId,
    messageId: MSG,
    propertyId: P,
    tenantId: "t1",
    guestSessionId: "airbnb:x",
    conversationStatus: "ai",
    reservationId,
    guestName: null,
    messageCreatedAt: "2026-12-11T12:00:00Z",
  }) as ValidatedTurn;

const res = (id: string, property_id: string, checkin: string, checkout: string, over: Row = {}): Row => ({
  id, property_id, status: "confirmed", source: "channex", checkin_date: checkin, checkout_date: checkout, ota_guest_id: "G1", ...over,
});
const props: Row[] = [
  { id: P, owner_id: "t1", name: "AP01 - Studio A" },
  { id: Q, owner_id: "t1", name: "Casa B" },
  { id: "prop-z", owner_id: "t2", name: "Outro dono" },
];

describe("leitura das outras reservas (identidade, filtros, falhas)", () => {
  const base = () => ({
    properties: props,
    property_reservations: [
      res("cur", P, "2026-12-10", "2026-12-15"),
      res("prev", P, "2026-12-07", "2026-12-10"),
      res("cancel", P, "2026-12-15", "2026-12-18", { status: "cancelled" }),
      res("othersrc", P, "2026-12-20", "2026-12-21", { source: "booking" }),
      res("otherguest", P, "2026-12-22", "2026-12-23", { ota_guest_id: "G2" }),
      res("othertenant", "prop-z", "2026-12-24", "2026-12-25"),
      res("fut", Q, "2027-01-10", "2027-01-12"),
      res("tooFar", Q, "2027-08-01", "2027-08-02"),
    ],
  });

  it("mesma conta + origem + id no canal; canceladas, outra origem, outro hóspede, outra conta e fora da janela ficam fora", async () => {
    const { db } = fakeDb(base());
    const l = await fetchGuestReservationLinks(turn(), { db });
    if (!l || l.status !== "available") throw new Error("x");
    expect(l.previous).toMatchObject({ reservationId: "prev", relation: "consecutiva_antes", sameProperty: true });
    expect(l.next).toMatchObject({ reservationId: "fut", relation: "futura", sameProperty: false, propertyName: "Casa B" });
    expect(l.overlaps).toEqual([]);
    expect(l.window).toEqual({ start: "2026-11-10", end: "2027-06-13" });
  });

  it("origem ou id do canal ausentes nunca vinculam (sem fato); sem reserva, idem", async () => {
    for (const over of [{ source: null }, { ota_guest_id: "" }, { ota_guest_id: null }, { status: "cancelled" }]) {
      const t = base();
      t.property_reservations[0] = res("cur", P, "2026-12-10", "2026-12-15", over);
      expect(await fetchGuestReservationLinks(turn(), { db: fakeDb(t).db })).toBeNull();
    }
    expect(await fetchGuestReservationLinks(turn(null), { db: fakeDb(base()).db })).toBeNull();
  });

  it("nunca busca por nome, telefone ou e-mail", async () => {
    const { db, log } = fakeDb(base());
    await fetchGuestReservationLinks(turn(), { db });
    const keys = log.flatMap((q) => q.filters.map((f) => f[1]));
    expect(keys.some((k) => /name|phone|email|guest_name/.test(k))).toBe(false);
    expect(keys).toContain("guest_contacts->>ota_guest_id");
  });

  it("reserva elegível com data nula ⇒ indisponível (nunca some nos filtros de janela)", async () => {
    for (const over of [{ checkin_date: null }, { checkout_date: null }, { checkin_date: null, checkout_date: null }]) {
      const t = base();
      t.property_reservations.push(res("nula", Q, "2027-01-01", "2027-01-02", over));
      expect(await fetchGuestReservationLinks(turn(), { db: fakeDb(t).db })).toEqual({ status: "unavailable" });
    }
    // data nula de OUTRO hóspede não interfere
    const t = base();
    t.property_reservations.push(res("nula-alheia", Q, "2027-01-01", "2027-01-02", { checkin_date: null, ota_guest_id: "G9" }));
    expect((await fetchGuestReservationLinks(turn(), { db: fakeDb(t).db }))?.status).toBe("available");
  });

  it("falha de leitura ⇒ indisponível", async () => {
    expect(await fetchGuestReservationLinks(turn(), { db: fakeDb(base(), { properties: true }).db })).toEqual({ status: "unavailable" });
  });

  it("leitura que chega ao teto ⇒ indisponível (não prova o fim do conjunto)", async () => {
    const t = base();
    for (let i = 0; i < GUEST_RESERVATION_READ_LIMITS.reservations; i += 1) {
      const d = 1 + (i % 27);
      t.property_reservations.push(res(`m${i}`, Q, `2027-02-${String(d).padStart(2, "0")}`, `2027-02-${String(d + 1).padStart(2, "0")}`));
    }
    expect(await fetchGuestReservationLinks(turn(), { db: fakeDb(t).db })).toEqual({ status: "unavailable" });
  });
});

describe("conversa da reserva emendada (bloco separado)", () => {
  it("normalização: refs próprias, ordem cronológica, sem nota interna, recorte explícito", () => {
    const rows = [
      row({ conversation_id: OTHER_CONV, created_at: "2026-12-09T10:00:03.000000+00:00", content: "c" }),
      row({ conversation_id: OTHER_CONV, created_at: "2026-12-09T10:00:01.000000+00:00", content: "a" }),
      row({ conversation_id: OTHER_CONV, created_at: "2026-12-09T10:00:02.000000+00:00", content: "nota", is_internal_note: true }),
      row({ conversation_id: OTHER_CONV, created_at: "2026-12-09T10:00:02.500000+00:00", content: "b", role: "assistant", sender_type: "human" }),
    ];
    const l = normalizeLinkedStayHistory(rows, [OTHER_CONV]);
    expect(l?.entries.map((e) => e.text)).toEqual(["a", "b", "c"]);
    expect(l?.entries.map((e) => e.ref)).toEqual(["emendada:guest:e1", "emendada:team:e2", "emendada:guest:e3"]);
    expect(l?.entries.every((e) => e.current === false)).toBe(true);
    expect(l?.clipped).toBe(false);
    const many = Array.from({ length: LINKED_STAY_MAX_MESSAGES + 1 }, (_, i) =>
      row({ conversation_id: OTHER_CONV, created_at: `2026-12-09T10:${String(i).padStart(2, "0")}:00.000000+00:00`, content: `m${i}` }),
    );
    const c = normalizeLinkedStayHistory(many, [OTHER_CONV]);
    expect(c?.clipped).toBe(true);
    expect(c?.entries).toHaveLength(LINKED_STAY_MAX_MESSAGES);
    expect(c?.entries.at(-1)?.text).toBe(`m${LINKED_STAY_MAX_MESSAGES}`);
  });

  it("linha de conversa fora do conjunto ⇒ nada (nunca mistura conversa alheia)", () => {
    expect(normalizeLinkedStayHistory([row({ conversation_id: "intrusa" })], [OTHER_CONV])).toBeNull();
  });

  it("leitura: só conversas da reserva emendada no imóvel do turno, nunca a do turno; falha ⇒ null", async () => {
    const tables = {
      property_chat_conversations: [
        { id: OTHER_CONV, reservation_id: "prev", property_id: P },
        { id: CONV, reservation_id: "prev", property_id: P },
        { id: "outro-imovel", reservation_id: "prev", property_id: Q },
      ],
      property_chat_messages: [row({ conversation_id: OTHER_CONV, content: "da estadia anterior" }), row({ conversation_id: "outro-imovel", content: "não" })] as unknown as Row[],
    };
    const { db, log } = fakeDb(tables);
    const l = await fetchLinkedStayHistory(turn(), "prev", { db });
    expect(l?.entries.map((e) => e.text)).toEqual(["da estadia anterior"]);
    const msgQuery = log.find((q) => q.table === "property_chat_messages")!;
    expect(msgQuery.filters.find((f) => f[0] === "in")?.[2]).toEqual([OTHER_CONV]);
    expect(await fetchLinkedStayHistory(turn(), "prev", { db: fakeDb(tables, { property_chat_messages: true }).db })).toBeNull();
    expect(await fetchLinkedStayHistory(turn(), "cur", { db })).toBeNull();
  });

  it("teto de conversas atingido ⇒ bloco não entra (sem memória parcial); o histórico do turno não depende dele", async () => {
    const convs = Array.from({ length: LINKED_STAY_MAX_CONVERSATIONS }, (_, i) => ({ id: `c${String(i).padStart(2, "0")}`, reservation_id: "prev", property_id: P }));
    const tables = { property_chat_conversations: convs, property_chat_messages: [row({ conversation_id: "c00", content: "x" })] as unknown as Row[] };
    expect(await fetchLinkedStayHistory(turn(), "prev", { db: fakeDb(tables).db })).toBeNull();
    const fewer = { ...tables, property_chat_conversations: convs.slice(1) };
    expect(await fetchLinkedStayHistory(turn(), "prev", { db: fakeDb(fewer).db })).toBeNull(); // c00 fora ⇒ mensagem dela não lida
    const ok = { ...tables, property_chat_conversations: convs.slice(0, LINKED_STAY_MAX_CONVERSATIONS - 1) };
    expect((await fetchLinkedStayHistory(turn(), "prev", { db: fakeDb(ok).db }))?.entries.map((e) => e.text)).toEqual(["x"]);
  });
});

describe("composição: fato e bloco separados, mesmo guard, autoridade inalterada", () => {
  const history = () => {
    const h = normalizeHistory([row({ id: MSG, content: "Oi, voltei" })], { conversationId: CONV, currentMessageId: MSG });
    if (h.status !== "available") throw new Error("x");
    const linked = normalizeLinkedStayHistory(
      [
        row({ conversation_id: OTHER_CONV, content: "o código é SEGREDO-4471", role: "assistant", sender_type: "human", created_at: "2026-12-08T10:00:00.000000+00:00" }),
        row({ conversation_id: OTHER_CONV, content: "obrigado", created_at: "2026-12-08T10:01:00.000000+00:00" }),
      ],
      [OTHER_CONV],
    )!;
    return { ...h, linkedStay: linked };
  };
  const links = buildReservationLinks(
    { id: "r1", propertyId: "p1", checkin: "2026-12-10", checkout: "2026-12-15" },
    [{ id: "prev-secret-id", propertyId: "p1", checkin: "2026-12-07", checkout: "2026-12-10" }],
    new Map([["p1", "Flat"]]),
    W,
  );

  it("bloco rotulado fora do histórico do turno, texto pelo guard, refs citáveis, sem id de reserva", () => {
    const r = composeTurnPrompt({ context: conversationContext({ otherReservations: links }), history: history() }, { guard: TEST_GUARD });
    if (r.kind !== "prompt") throw new Error(r.kind);
    const user = r.prompt.messages[0]!.content as string;
    const block = user.slice(user.indexOf(`<${LINKED_STAY_TAG}`), user.indexOf(`</${LINKED_STAY_TAG}>`));
    expect(block).toContain('relacao="consecutiva_antes"');
    expect(block).toContain("emendada:team:e1");
    expect(block).not.toContain("SEGREDO-4471");
    expect(block).toContain("[removido]");
    expect(block).not.toContain('"atual"');
    const hist = user.slice(user.indexOf("<historico"));
    expect(hist).not.toContain("emendada:");
    expect(user.indexOf(`<${LINKED_STAY_TAG}`)).toBeLessThan(user.indexOf("<historico"));
    expect(r.prompt.sourceIds?.has("emendada:guest:e2")).toBe(true);
    expect(user).toContain("ctx:outras_reservas_do_hospede");
    expect(user).not.toContain("prev-secret-id");
    expect(r.manifest.historyEntries).toBe(1);
  });

  it("indisponível vira fato que proíbe afirmar ausência; sem vínculo, nenhum fato", () => {
    const u = composeTurnPrompt({ context: conversationContext({ otherReservations: { status: "unavailable" } }), history: history() }, { guard: TEST_GUARD });
    if (u.kind !== "prompt") throw new Error(u.kind);
    expect(u.prompt.messages[0]!.content).toContain("nao_afirme_que_o_hospede_nao_tem_outras_reservas");
    const n = composeTurnPrompt({ context: conversationContext({}), history: normalizeHistory([row({ id: MSG })], { conversationId: CONV, currentMessageId: MSG }) }, { guard: TEST_GUARD });
    if (n.kind !== "prompt") throw new Error(n.kind);
    expect(n.prompt.messages[0]!.content).not.toContain("ctx:outras_reservas_do_hospede");
    expect(n.prompt.messages[0]!.content).not.toContain(`<${LINKED_STAY_TAG}`);
  });

  it("credencial continua recusada na composição mesmo com outra reserva (autoridade da conversa)", () => {
    const r = composeTurnPrompt(
      { context: conversationContext({ otherReservations: links, credentials: { lockCode: "1" } as never }), history: history() },
      { guard: TEST_GUARD },
    );
    expect(r.kind).toBe("unavailable");
  });

  it("orçamento estourado: a conversa emendada sai antes das mensagens do turno", () => {
    const trimmed = withoutLinkedStay(history());
    expect("linkedStay" in trimmed).toBe(false);
    expect(trimmed.status === "available" && trimmed.entries).toHaveLength(1);
  });

  it("D9 não lê as outras reservas (builder decide só pela reserva da conversa)", () => {
    const src = readFileSync(path.join(__dirname, "../context/builder.server.ts"), "utf8");
    for (const m of src.matchAll(/canReleaseCredentials\(([^;]*)\)/g)) expect(m[1]).not.toMatch(/otherReservations/);
    expect(src.indexOf("fetchGuestReservationLinks)(turn")).toBeGreaterThan(src.indexOf("canReleaseCredentials(policyInput(state"));
  });
});
