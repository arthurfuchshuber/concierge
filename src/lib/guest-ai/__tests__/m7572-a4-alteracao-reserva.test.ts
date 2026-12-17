/**
 * Oráculo M7.5.7.2 · A4 (17/12/2026) — estado do pedido de alteração feito na plataforma.
 * 14 cenários do parecer do GPT + coerência dos estados (nenhuma ausência de evidência vira confirmação ou recusa).
 */
import { describe, expect, it } from "vitest";
import {
  ALTERATION_STATES,
  deriveAlterationState,
  validDate,
  reservationAlterationFactValue,
  type AlterationRequestEvent,
  type BookingRevisionStamp,
} from "@/lib/guest-ai/reservation-alteration";

const BID = "bk-1";
const res = (o: Partial<{ checkin: string; checkout: string; cancelled: boolean; bookingId: string }> = {}) => ({
  bookingId: BID,
  checkin: "2026-12-20",
  checkout: "2026-12-23",
  cancelled: false,
  ...o,
});
const req = (o: Partial<AlterationRequestEvent> = {}): AlterationRequestEvent => ({
  eventId: "ev-1",
  seenAt: "2026-12-10T12:00:00Z",
  bookingId: BID,
  arrival: "2026-12-21",
  departure: "2026-12-24",
  adults: 2,
  children: 0,
  infants: 0,
  initiatedBy: "guest",
  ...o,
});
const rev = (seenAt: string, bookingId: string | null = BID): BookingRevisionStamp => ({ bookingId, seenAt });

describe("M7.5.7.2 A4 · oráculo dos 14 cenários", () => {
  it("1. revisão posterior + datas atuais iguais às pedidas ⇒ alteracao_aplicada", () => {
    const r = deriveAlterationState(res({ checkin: "2026-12-21", checkout: "2026-12-24" }), [req()], [rev("2026-12-10T12:05:00Z")], false);
    expect(r).toMatchObject({ status: "available", state: "alteracao_aplicada" });
  });

  it("2. revisão posterior + datas diferentes ⇒ indeterminado (nunca aplicada nem recusada)", () => {
    const r = deriveAlterationState(res(), [req()], [rev("2026-12-10T12:05:00Z")], false);
    expect(r).toMatchObject({ state: "estado_indeterminado", reason: "revisao_com_datas_diferentes" });
  });

  it("3. sem revisão posterior + datas iguais ⇒ indeterminado", () => {
    const r = deriveAlterationState(res({ checkin: "2026-12-21", checkout: "2026-12-24" }), [req()], [rev("2026-12-09T00:00:00Z")], false);
    expect(r).toMatchObject({ state: "estado_indeterminado", reason: "datas_iguais_sem_revisao" });
  });

  it("4. sem revisão + datas diferentes + estadia não encerrada ⇒ pedido_na_plataforma", () => {
    const r = deriveAlterationState(res(), [req()], [], false);
    expect(r).toMatchObject({ state: "pedido_na_plataforma" });
  });

  it("5. sem revisão + datas diferentes + estadia encerrada ⇒ indeterminado; término não comprovado também", () => {
    expect(deriveAlterationState(res(), [req()], [], true)).toMatchObject({ state: "estado_indeterminado", reason: "estadia_encerrada_sem_desfecho" });
    expect(deriveAlterationState(res(), [req()], [], null)).toMatchObject({ state: "estado_indeterminado", reason: "termino_nao_comprovado" });
  });

  it("6. reserva cancelada ⇒ indeterminado reserva_cancelada, prevalece sobre tudo", () => {
    const applied = deriveAlterationState(
      res({ checkin: "2026-12-21", checkout: "2026-12-24", cancelled: true }),
      [req()],
      [rev("2026-12-10T12:05:00Z")],
      false,
    );
    expect(applied).toMatchObject({ state: "estado_indeterminado", reason: "reserva_cancelada" });
    expect(deriveAlterationState(res({ cancelled: true }), [], [], false)).toMatchObject({ state: "estado_indeterminado", reason: "reserva_cancelada" });
  });

  it("7. nenhum pedido ⇒ nenhum_pedido", () => {
    const r = deriveAlterationState(res(), [], [rev("2026-12-10T12:05:00Z")], false);
    expect(r).toEqual({ status: "available", state: "nenhum_pedido" });
  });

  it("8. falha de leitura ⇒ indisponível, e o fato nunca diz que não há pedido", () => {
    const f = reservationAlterationFactValue({ status: "unavailable" });
    expect(f.status).toBe("indisponivel");
    expect(String(f.observacao)).toMatch(/nao afirme que nao ha pedido/);
    // reserva sem id da plataforma também não vira "nenhum_pedido"
    expect(deriveAlterationState(res({ bookingId: "" }), [], [], false)).toEqual({ status: "unavailable" });
  });

  it("9. vários pedidos ⇒ só o mais recente vale (sem misturar)", () => {
    const old = req({ eventId: "ev-a", seenAt: "2026-12-01T00:00:00Z", arrival: "2026-12-25", departure: "2026-12-28", adults: 4 });
    const recent = req({ eventId: "ev-b", seenAt: "2026-12-10T12:00:00Z" });
    // revisão entre os dois: prova a aplicação do ANTIGO, não do recente
    const r = deriveAlterationState(res({ checkin: "2026-12-25", checkout: "2026-12-28" }), [recent, old], [rev("2026-12-05T00:00:00Z")], false);
    expect(r).toMatchObject({ state: "pedido_na_plataforma" });
    if (r.status === "available") {
      expect(r.request?.proposedCheckin).toBe("2026-12-21");
      expect(r.request?.proposedOccupancy.adults).toBe(2);
    }
  });

  it("10. empate no instante ⇒ desempate determinístico pelo id, independente da ordem de entrada", () => {
    const a = req({ eventId: "ev-a", arrival: "2026-12-21", departure: "2026-12-24" });
    const b = req({ eventId: "ev-b", arrival: "2026-12-22", departure: "2026-12-25" });
    const x = deriveAlterationState(res(), [a, b], [], false);
    const y = deriveAlterationState(res(), [b, a], [], false);
    expect(x).toEqual(y);
    if (x.status === "available") expect(x.request?.proposedCheckin).toBe("2026-12-22");
  });

  it("11. revisão de OUTRA reserva (mesmo hóspede) não prova aplicação", () => {
    const r = deriveAlterationState(res({ checkin: "2026-12-21", checkout: "2026-12-24" }), [req()], [rev("2026-12-10T12:05:00Z", "bk-outra")], false);
    expect(r).toMatchObject({ state: "estado_indeterminado", reason: "datas_iguais_sem_revisao" });
  });

  it("12. ocupação pedida nunca é apresentada como atual", () => {
    for (const r of [
      deriveAlterationState(res(), [req({ adults: 5 })], [], false),
      deriveAlterationState(res({ checkin: "2026-12-21", checkout: "2026-12-24" }), [req({ adults: 5 })], [rev("2026-12-10T12:05:00Z")], false),
    ]) {
      const f = reservationAlterationFactValue(r) as Record<string, any>;
      expect(f.ocupacao_pedida.adultos).toBe(5);
      expect(f.ocupacao_pedida.aplicacao).toMatch(/^nao_comprovada/);
      expect(f.ocupacao_pedida.observacao).toMatch(/PEDIDA, nao a atual/);
      expect(f).not.toHaveProperty("hospedes");
      expect(f).not.toHaveProperty("ocupacao_atual");
    }
  });

  it("13. mesmo evento reprocessado ⇒ conta uma vez (resultado idêntico)", () => {
    const once = deriveAlterationState(res(), [req()], [], false);
    const dup = deriveAlterationState(res(), [req(), req(), { ...req() }], [], false);
    expect(dup).toEqual(once);
  });

  it("14. evento sem booking_id ou de outra reserva não é associado", () => {
    expect(deriveAlterationState(res(), [req({ bookingId: null })], [], false)).toEqual({ status: "available", state: "nenhum_pedido" });
    expect(deriveAlterationState(res(), [req({ bookingId: "bk-outra" })], [], false)).toEqual({ status: "available", state: "nenhum_pedido" });
  });
});

describe("M7.5.7.2 A4 · coerência", () => {
  it("pedido VINCULADO com dado inválido ⇒ indeterminado pedido_com_dados_invalidos, nunca nenhum_pedido (rodada 2)", () => {
    const bad: Array<Partial<AlterationRequestEvent>> = [
      { arrival: null },
      { departure: null },
      { arrival: "2026-02-31" },
      { departure: "2026-13-01" },
      { arrival: "2026-12-24", departure: "2026-12-21" },
      { arrival: "2026-12-21", departure: "2026-12-21" },
      { seenAt: "ontem" },
      { eventId: "" },
    ];
    for (const b of bad) {
      const r = deriveAlterationState(res(), [req(b)], [rev("2026-12-11T00:00:00Z")], false);
      expect(r, JSON.stringify(b)).toEqual({ status: "available", state: "estado_indeterminado", reason: "pedido_com_dados_invalidos" });
    }
    // o mais recente inválido não é trocado por um antigo válido (nunca misturar pedidos)
    const oldValid = req({ eventId: "ev-a", seenAt: "2026-12-01T00:00:00Z" });
    const newBad = req({ eventId: "ev-b", seenAt: "2026-12-10T12:00:00Z", arrival: "2026-02-30" });
    expect(deriveAlterationState(res({ checkin: "2026-12-21", checkout: "2026-12-24" }), [oldValid, newBad], [rev("2026-12-05T00:00:00Z")], false)).toMatchObject({
      state: "estado_indeterminado",
      reason: "pedido_com_dados_invalidos",
    });
    // antigo inválido + mais recente válido ⇒ vale o mais recente
    const oldBad = req({ eventId: "ev-a", seenAt: "2026-12-01T00:00:00Z", arrival: null });
    expect(deriveAlterationState(res(), [oldBad, req({ eventId: "ev-b" })], [], false)).toMatchObject({ state: "pedido_na_plataforma" });
  });

  it("reserva cancelada prevalece sobre datas inválidas ou ausentes da própria reserva (rodada 2)", () => {
    for (const r of [
      res({ cancelled: true, checkin: "2026-02-30", checkout: "2026-03-02" }),
      res({ cancelled: true, checkin: "", checkout: "" }),
      res({ cancelled: true, checkin: "2026-12-23", checkout: "2026-12-20" }),
    ]) {
      expect(deriveAlterationState(r, [], [], false)).toMatchObject({ state: "estado_indeterminado", reason: "reserva_cancelada" });
      expect(deriveAlterationState(r, [req()], [rev("2026-12-11T00:00:00Z")], false)).toMatchObject({ state: "estado_indeterminado", reason: "reserva_cancelada" });
    }
  });

  it("validação gregoriana estrita e intervalo da reserva (parecer do GPT, rodada 1)", () => {
    for (const bad of ["2026-02-31", "2026-04-31", "2026-13-01", "2026-00-10", "2026-12-00", "2027-02-29", "2026-2-01"]) {
      expect(validDate(bad), bad).toBe(false);
      // pedido vinculado com data impossível nunca vira nenhum_pedido
      expect(deriveAlterationState(res(), [req({ arrival: bad })], [], false), bad).toMatchObject({ state: "estado_indeterminado", reason: "pedido_com_dados_invalidos" });
    }
    for (const ok of ["2028-02-29", "2026-12-31", "2026-01-01"]) expect(validDate(ok), ok).toBe(true);
    // reserva com data impossível, saída igual ou anterior à entrada ⇒ indisponível, nunca nenhum_pedido nem aplicada
    for (const r of [
      res({ checkin: "2026-02-30", checkout: "2026-03-02" }),
      res({ checkin: "2026-12-20", checkout: "2026-12-20" }),
      res({ checkin: "2026-12-23", checkout: "2026-12-20" }),
    ]) {
      expect(deriveAlterationState(r, [], [], false)).toEqual({ status: "unavailable" });
      expect(deriveAlterationState(r, [req({ arrival: r.checkin, departure: r.checkout })], [rev("2026-12-11T00:00:00Z")], false)).toEqual({ status: "unavailable" });
    }
  });

  it("revisão no MESMO instante do pedido não conta como posterior", () => {
    const r = deriveAlterationState(res({ checkin: "2026-12-21", checkout: "2026-12-24" }), [req()], [rev("2026-12-10T12:00:00Z")], false);
    expect(r).toMatchObject({ state: "estado_indeterminado" });
  });

  it("varredura: todo estado é do conjunto fechado, nunca 'recusada', e o fato nunca diz que alterar é possível", () => {
    const combos: Array<[boolean, boolean, boolean | null, boolean]> = [];
    for (const revAfter of [true, false]) for (const eq of [true, false]) for (const ended of [true, false, null]) for (const canc of [true, false]) combos.push([revAfter, eq, ended, canc]);
    for (const [revAfter, eq, ended, canc] of combos) {
      const r = deriveAlterationState(
        res({ cancelled: canc, ...(eq ? { checkin: "2026-12-21", checkout: "2026-12-24" } : {}) }),
        [req()],
        revAfter ? [rev("2026-12-11T00:00:00Z")] : [],
        ended,
      );
      expect(r.status).toBe("available");
      if (r.status !== "available") continue;
      expect(ALTERATION_STATES).toContain(r.state);
      // aplicada exige as duas provas e reserva não cancelada
      expect(r.state === "alteracao_aplicada").toBe(revAfter && eq && !canc);
      // pedido em aberto só sem revisão, datas diferentes, estadia não encerrada comprovada
      expect(r.state === "pedido_na_plataforma").toBe(!revAfter && !eq && ended === false && !canc);
      const fv = reservationAlterationFactValue(r);
      expect(String(fv.status)).not.toMatch(/recusad/);
      expect(String(fv.motivo ?? "")).not.toMatch(/recusad/);
      const f = JSON.stringify(fv);
      expect(f).not.toMatch(/bk-1|ev-1/);
      expect(f).toMatch(/regra da casa/);
    }
  });
});

// ── carregador, builder e composição ─────────────────────────────────────────────────────────────────────────
import { fetchReservationAlteration, ALTERATION_READ_LIMIT } from "@/lib/guest-ai/data/reservation-alteration.server";
import { composeTurnPrompt } from "@/lib/guest-ai/composer";
import { normalizeHistory } from "@/lib/guest-ai/history";
import { buildGuestContext } from "@/lib/guest-ai/context/builder.server";
import { fetchDossierKnowledge } from "@/lib/guest-ai/data/dossier.server";
import { issue } from "@/lib/guest-ai/trust";
import type { ValidatedTurn } from "@/lib/guest-ai/types";
import { CONV, MSG, TEST_GUARD, conversationContext, row } from "./helpers/b21-fixtures";
import { IDS, makeDb } from "./helpers/fixtures";

const P = "prop-1";
const vturn = (reservationId: string | null = "r-own") =>
  issue("turn", {
    surface: "airbnb",
    conversationId: "conv",
    messageId: "m",
    propertyId: P,
    tenantId: "conta",
    guestSessionId: "airbnb:1",
    conversationStatus: "ai",
    reservationId,
    guestName: null,
    messageCreatedAt: null,
  }) as ValidatedTurn;

type Q = { table: string; eqs: Record<string, unknown>; ins: Record<string, unknown[]>; select: string };
function aDb(opts: { reservation?: Record<string, unknown> | null; requests?: Array<Record<string, unknown>>; revisions?: Array<Record<string, unknown>>; failRequests?: boolean; failReservation?: boolean }) {
  const calls: Q[] = [];
  const db = {
    from(table: string) {
      const c: Q = { table, eqs: {}, ins: {}, select: "" };
      calls.push(c);
      const q: Record<string, unknown> = {
        select: (s: string) => ((c.select = s), q),
        eq: (k: string, v: unknown) => ((c.eqs[k] = v), q),
        in: (k: string, v: unknown[]) => ((c.ins[k] = v), q),
        order: () => q,
        limit: (n: number) => {
          if (c.eqs.entity_type === "webhook:alteration_request") {
            if (opts.failRequests) return Promise.resolve({ data: null, error: { message: "x" } });
            const bid = c.eqs["payload->payload->bms->>booking_id"];
            return Promise.resolve({ data: (opts.requests ?? []).filter((r) => r.booking_id === bid).slice(0, n), error: null });
          }
          const bid = c.eqs["payload->payload->>booking_id"];
          return Promise.resolve({ data: (opts.revisions ?? []).filter((r) => r.booking_id === bid).slice(0, n), error: null });
        },
        maybeSingle: () =>
          opts.failReservation ? Promise.resolve({ data: null, error: { message: "x" } }) : Promise.resolve({ data: opts.reservation ?? null, error: null }),
      };
      return q;
    },
  } as never;
  return { db, calls };
}
const RES = { id: "r-own", property_id: P, status: "confirmed", external_uid: BID, checkin_date: "2026-12-20", checkout_date: "2026-12-23" };
const RAW_REQ = { channex_id: "ev-1", first_seen_at: "2026-12-10T12:00:00Z", booking_id: BID, arrival: "2026-12-21", departure: "2026-12-24", adults: "2", children: "0", infants: null };

describe("M7.5.7.2 A4 · carregador", () => {
  it("pedido vinculado pelo id da plataforma ⇒ pedido_na_plataforma; projeção mínima, sem bms inteiro", async () => {
    const { db, calls } = aDb({ reservation: RES, requests: [RAW_REQ] });
    const r = await fetchReservationAlteration(vturn(), { stayEnded: false }, { db });
    expect(r).toMatchObject({ status: "available", state: "pedido_na_plataforma", request: { proposedOccupancy: { adults: 2, children: 0, infants: null } } });
    const reqCall = calls.find((c) => c.eqs.entity_type === "webhook:alteration_request")!;
    expect(reqCall.select).not.toMatch(/(^|[ ,])payload(,|$)|bms(,|$)|guest|name|phone|amount|price/i);
    expect(calls.find((c) => c.ins.entity_type)?.ins.entity_type).toEqual(["webhook:booking", "webhook:booking_modification"]);
  });

  it("revisão posterior da mesma reserva + datas iguais ⇒ aplicada", async () => {
    const { db } = aDb({ reservation: { ...RES, checkin_date: "2026-12-21", checkout_date: "2026-12-24" }, requests: [RAW_REQ], revisions: [{ booking_id: BID, first_seen_at: "2026-12-10T12:01:00Z" }] });
    expect(await fetchReservationAlteration(vturn(), { stayEnded: false }, { db })).toMatchObject({ state: "alteracao_aplicada" });
  });

  it("falha de leitura ou teto ⇒ indisponível (nunca nenhum_pedido)", async () => {
    expect(await fetchReservationAlteration(vturn(), { stayEnded: false }, { db: aDb({ reservation: RES, failRequests: true }).db })).toEqual({ status: "unavailable" });
    expect(await fetchReservationAlteration(vturn(), { stayEnded: false }, { db: aDb({ failReservation: true }).db })).toEqual({ status: "unavailable" });
    const many = Array.from({ length: ALTERATION_READ_LIMIT }, (_, i) => ({ ...RAW_REQ, channex_id: `e${i}` }));
    expect(await fetchReservationAlteration(vturn(), { stayEnded: false }, { db: aDb({ reservation: RES, requests: many }).db })).toEqual({ status: "unavailable" });
  });

  it("não se aplica: sem reserva, reserva de outro imóvel, sem id da plataforma, estado inválido", async () => {
    expect(await fetchReservationAlteration(vturn(null), { stayEnded: false }, { db: aDb({ reservation: RES }).db })).toBeNull();
    expect(await fetchReservationAlteration(vturn(), { stayEnded: false }, { db: aDb({ reservation: { ...RES, property_id: "outro" } }).db })).toBeNull();
    expect(await fetchReservationAlteration(vturn(), { stayEnded: false }, { db: aDb({ reservation: { ...RES, external_uid: null } }).db })).toBeNull();
    expect(await fetchReservationAlteration(vturn(), { stayEnded: false }, { db: aDb({ reservation: { ...RES, status: "blocked" } }).db })).toBeNull();
  });

  it("reserva cancelada ⇒ indeterminado reserva_cancelada", async () => {
    const { db } = aDb({ reservation: { ...RES, status: "cancelled" }, requests: [RAW_REQ] });
    expect(await fetchReservationAlteration(vturn(), { stayEnded: false }, { db })).toMatchObject({ state: "estado_indeterminado", reason: "reserva_cancelada" });
  });

  it("turno não emitido é recusado", async () => {
    await expect(fetchReservationAlteration({ ...vturn() } as ValidatedTurn, { stayEnded: false }, { db: aDb({ reservation: RES }).db })).rejects.toThrow();
  });
});

describe("M7.5.7.2 A4 · builder e composição", () => {
  // reserva das fixtures: checkout 12/11 (Foz); turno em 05/11 (estadia não encerrada) e em 20/11 (encerrada)
  const guide = { surface: "guide_chat", conversationId: IDS.conv1, messageId: IDS.msg1 } as const;
  const run = async (now: string, impl: (t: ValidatedTurn, o: { stayEnded: boolean | null }) => Promise<unknown>) =>
    buildGuestContext(guide, {
      db: makeDb(),
      now: () => new Date(now),
      fetchDossierKnowledge: (turn, aud, d) => fetchDossierKnowledge(turn, aud, { ...d, buildPlaybook: () => [] }),
      fetchReservationAlteration: impl as never,
    });

  it("passa o término comprovado pela saída oficial e põe o estado no contexto; falha ⇒ indisponível", async () => {
    const seen: Array<boolean | null> = [];
    const spy = async (_t: ValidatedTurn, o: { stayEnded: boolean | null }) => (seen.push(o.stayEnded), { status: "available", state: "nenhum_pedido" });
    const a = await run("2026-11-05T12:00:00Z", spy);
    const b = await run("2026-11-20T12:00:00Z", spy);
    expect(seen).toEqual([false, true]);
    expect((a as any).reservationAlteration).toEqual({ status: "available", state: "nenhum_pedido" });
    expect((b as any).reservationAlteration).toBeDefined();
    const c = await run("2026-11-05T12:00:00Z", async () => {
      throw new Error("x");
    });
    expect((c as any).reservationAlteration).toEqual({ status: "unavailable" });
  });

  it("composição: fato ctx:alteracao_reserva sem ids; ausente ⇒ sem fato", () => {
    const history = normalizeHistory([row({ id: MSG })], { conversationId: CONV, currentMessageId: MSG });
    const alt = deriveAlterationState(res(), [req()], [], false);
    const r = composeTurnPrompt({ context: conversationContext({ reservationAlteration: alt } as never), history }, { guard: TEST_GUARD });
    if (r.kind !== "prompt") throw new Error(r.kind);
    const user = r.prompt.messages[0]!.content as string;
    expect(user).toContain("ctx:alteracao_reserva");
    expect(user).toContain("pedido_na_plataforma");
    expect(user).not.toContain(BID);
    expect(user).not.toContain("ev-1");
    const n = composeTurnPrompt({ context: conversationContext({}), history }, { guard: TEST_GUARD });
    if (n.kind !== "prompt") throw new Error(n.kind);
    expect(n.prompt.messages[0]!.content).not.toContain("ctx:alteracao_reserva");
  });
});
