/**
 * Oráculo M7.5.7.2 · A4-R1 (17/12/2026) — autoria do pedido de alteração na plataforma (`initiated_by`).
 * Decisão do titular: a proposta formal iniciada pelo anfitrião (host + pedido_na_plataforma) é autorização prévia e
 * específica da casa SÓ para as datas propostas; não autoriza outras alterações nem prova que a reserva mudou.
 * A4R1-01..16.
 */
import { describe, expect, it } from "vitest";
import {
  deriveAlterationState,
  reservationAlterationFactValue,
  type AlterationInitiator,
  type AlterationRequestEvent,
  type BookingRevisionStamp,
} from "@/lib/guest-ai/reservation-alteration";
import {
  fetchReservationAlteration,
  normalizeInitiatedBy,
} from "@/lib/guest-ai/data/reservation-alteration.server";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import { issue } from "@/lib/guest-ai/trust";
import type { ValidatedTurn } from "@/lib/guest-ai/types";

const BID = "bk-1";
const P = "prop-1";
const res = (o: Partial<{ checkin: string; checkout: string; cancelled: boolean }> = {}) => ({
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
const rev = (seenAt: string): BookingRevisionStamp => ({ bookingId: BID, seenAt });
const fact = (initiatedBy: AlterationInitiator) => {
  const a = deriveAlterationState(res(), [req({ initiatedBy })], [], false);
  return reservationAlterationFactValue(a);
};

const vturn = () =>
  issue("turn", {
    surface: "airbnb",
    conversationId: "conv",
    messageId: "m",
    propertyId: P,
    tenantId: "conta",
    guestSessionId: "airbnb:1",
    conversationStatus: "ai",
    reservationId: "r-own",
    guestName: null,
    messageCreatedAt: null,
  }) as ValidatedTurn;
const RES = {
  id: "r-own",
  property_id: P,
  status: "confirmed",
  external_uid: BID,
  checkin_date: "2026-12-20",
  checkout_date: "2026-12-23",
};
function aDb(opts: {
  requests?: Array<Record<string, unknown>>;
  revisions?: Array<Record<string, unknown>>;
  failRequests?: boolean;
}) {
  const selects: string[] = [];
  const db = {
    from() {
      const eqs: Record<string, unknown> = {};
      const q: Record<string, unknown> = {
        select: (s: string) => (selects.push(s), q),
        eq: (k: string, v: unknown) => ((eqs[k] = v), q),
        in: () => q,
        order: () => q,
        limit: (n: number) => {
          if (eqs.entity_type === "webhook:alteration_request") {
            if (opts.failRequests) return Promise.resolve({ data: null, error: { message: "x" } });
            return Promise.resolve({ data: (opts.requests ?? []).slice(0, n), error: null });
          }
          return Promise.resolve({ data: (opts.revisions ?? []).slice(0, n), error: null });
        },
        maybeSingle: () => Promise.resolve({ data: RES, error: null }),
      };
      return q;
    },
  } as never;
  return { db, selects };
}
const RAW = (o: Record<string, unknown>) => ({
  channex_id: "ev-1",
  first_seen_at: "2026-12-10T12:00:00Z",
  booking_id: BID,
  arrival: "2026-12-21",
  departure: "2026-12-24",
  adults: "2",
  children: "0",
  infants: null,
  ...o,
});

describe("A4-R1 · normalização do iniciador", () => {
  it("A4R1-01 host ⇒ host", () => expect(normalizeInitiatedBy("host")).toBe("host"));
  it("A4R1-02 guest ⇒ guest", () => expect(normalizeInitiatedBy("guest")).toBe("guest"));
  it("A4R1-03 ausente ⇒ unknown", () => expect(normalizeInitiatedBy(undefined)).toBe("unknown"));
  it("A4R1-04 nulo ⇒ unknown", () => expect(normalizeInitiatedBy(null)).toBe("unknown"));
  it("A4R1-05 valor estranho (ou vazio, número, objeto) ⇒ unknown", () => {
    for (const v of ["admin", "", "  ", "hostess", 1, {}, ["host"]])
      expect(normalizeInitiatedBy(v)).toBe("unknown");
  });
  it("A4R1-06 maiúsculas e espaços ⇒ host", () => {
    expect(normalizeInitiatedBy("  Host  ")).toBe("host");
    expect(normalizeInitiatedBy("GUEST\n")).toBe("guest");
  });
});

describe("A4-R1 · carregador (caminho do registro, pedido mais recente)", () => {
  it("lê só o caminho bms.raw_message.reservation.initiated_by (sem bms inteiro) e mapeia", async () => {
    const { db, selects } = aDb({ requests: [RAW({ initiated_by: "host" })] });
    const r = await fetchReservationAlteration(vturn(), { stayEnded: false }, { db });
    expect(r).toMatchObject({ state: "pedido_na_plataforma", request: { initiatedBy: "host" } });
    expect(selects.join(" ")).toContain(
      "initiated_by:payload->payload->bms->raw_message->reservation->>initiated_by",
    );
    expect(selects.join(" ")).not.toMatch(/sender|message_text|body/i);
  });
  it("campo ausente no registro ⇒ unknown, e o pedido continua existindo", async () => {
    const { db } = aDb({ requests: [RAW({})] });
    expect(await fetchReservationAlteration(vturn(), { stayEnded: false }, { db })).toMatchObject({
      state: "pedido_na_plataforma",
      request: { initiatedBy: "unknown" },
    });
  });
  it("A4R1-07 mais recente host, anterior guest ⇒ host", () => {
    const r = deriveAlterationState(
      res(),
      [
        req({ eventId: "a", seenAt: "2026-12-09T00:00:00Z", initiatedBy: "guest" }),
        req({ eventId: "b", seenAt: "2026-12-10T00:00:00Z", initiatedBy: "host" }),
      ],
      [],
      false,
    );
    expect(r).toMatchObject({ request: { initiatedBy: "host" } });
  });
  it("A4R1-08 mais recente guest, anterior host ⇒ guest", () => {
    const r = deriveAlterationState(
      res(),
      [
        req({ eventId: "a", seenAt: "2026-12-09T00:00:00Z", initiatedBy: "host" }),
        req({ eventId: "b", seenAt: "2026-12-10T00:00:00Z", initiatedBy: "guest" }),
      ],
      [],
      false,
    );
    expect(r).toMatchObject({ request: { initiatedBy: "guest" } });
  });
});

describe("A4-R1 · fato ctx:alteracao_reserva", () => {
  it("A4R1-09 host ⇒ iniciativa anfitriao, quem decide é o hóspede no app, autorização só para as datas propostas", () => {
    const f = fact("host");
    expect(f).toMatchObject({
      status: "pedido_na_plataforma",
      iniciativa: "anfitriao",
      quem_decide: "o hospede, no aplicativo da plataforma",
    });
    expect(String(f.orientacao)).toMatch(/aceite do hospede no aplicativo do Airbnb/);
    expect(String(f.limite)).toMatch(/SO para as datas propostas/);
    expect(String(f.limite)).toMatch(/comprova que a reserva ja foi modificada/);
    expect(f.datas_pedidas).toEqual({ entrada: "2026-12-21", saida: "2026-12-24" });
  });
  it("A4R1-10 guest ⇒ iniciativa hospede, o anfitrião decide, texto anterior preservado", () => {
    const f = fact("guest");
    expect(f).toMatchObject({ iniciativa: "hospede", quem_decide: "o anfitriao, na plataforma" });
    expect(f.orientacao).toBe(
      "o hospede enviou um pedido de alteracao pela plataforma; ainda nao ha evidencia de que foi aplicado: nao diga que foi aceito, recusado ou que as datas mudaram",
    );
    expect(String(f.limite)).toMatch(/nao diz que alterar e possivel nem permitido/);
  });
  it("A4R1-11 unknown ⇒ fato neutro, sem atribuir autoria nem autorização", () => {
    const f = fact("unknown");
    expect(f).toMatchObject({
      iniciativa: "desconhecida",
      quem_decide: "nao identificado nos dados da plataforma",
    });
    expect(String(f.orientacao)).toMatch(/nao atribua a iniciativa ao hospede ou ao anfitriao/);
    expect(String(f.limite)).toMatch(/nao diz que alterar e possivel nem permitido/);
  });
  it("só pedido_na_plataforma bifurca: os demais estados não trazem iniciativa e ficam como antes", () => {
    const aplicada = reservationAlterationFactValue(
      deriveAlterationState(
        res({ checkin: "2026-12-21", checkout: "2026-12-24" }),
        [req({ initiatedBy: "host" })],
        [rev("2026-12-10T12:05:00Z")],
        false,
      ),
    );
    expect(aplicada.iniciativa).toBeUndefined();
    expect(aplicada.quem_decide).toBe("o anfitriao, na plataforma");
    expect(aplicada.limite).toMatch(/nao diz que alterar e possivel nem permitido/);
  });
  it("A4R1-12 alteracao_aplicada exige as duas provas, qualquer que seja o iniciador", () => {
    for (const who of ["host", "guest", "unknown"] as const) {
      const ok = deriveAlterationState(
        res({ checkin: "2026-12-21", checkout: "2026-12-24" }),
        [req({ initiatedBy: who })],
        [rev("2026-12-10T12:05:00Z")],
        false,
      );
      expect(ok).toMatchObject({ state: "alteracao_aplicada" });
      const soDatas = deriveAlterationState(
        res({ checkin: "2026-12-21", checkout: "2026-12-24" }),
        [req({ initiatedBy: who })],
        [],
        false,
      );
      expect(soDatas).toMatchObject({
        state: "estado_indeterminado",
        reason: "datas_iguais_sem_revisao",
      });
      const soRevisao = deriveAlterationState(
        res(),
        [req({ initiatedBy: who })],
        [rev("2026-12-10T12:05:00Z")],
        false,
      );
      expect(soRevisao).toMatchObject({
        state: "estado_indeterminado",
        reason: "revisao_com_datas_diferentes",
      });
    }
  });
  it("A4R1-13 estado_indeterminado não afirma aceitação nem recusa (host também)", () => {
    const f = reservationAlterationFactValue(
      deriveAlterationState(res(), [req({ initiatedBy: "host" })], [], true),
    );
    expect(f.status).toBe("estado_indeterminado");
    expect(f.iniciativa).toBeUndefined();
    expect(String(f.orientacao)).toMatch(/nao diga que foi aceito, recusado nem aplicado/);
  });
  it("A4R1-14 falha de leitura continua indisponível", async () => {
    const { db } = aDb({ failRequests: true });
    const r = await fetchReservationAlteration(vturn(), { stayEnded: false }, { db });
    expect(r).toEqual({ status: "unavailable" });
    expect(reservationAlterationFactValue(r!)).toMatchObject({ status: "indisponivel" });
  });
  it("A4R1-15 reserva cancelada prevalece sobre pedido de alteração do anfitrião", () => {
    const a = deriveAlterationState(
      res({ cancelled: true }),
      [req({ initiatedBy: "host" })],
      [],
      false,
    );
    expect(a).toMatchObject({ state: "estado_indeterminado", reason: "reserva_cancelada" });
    expect(reservationAlterationFactValue(a).iniciativa).toBeUndefined();
  });
});

describe("A4-R1 · compatibilidade com o Pilar 4.5 (prompt e fato)", () => {
  const surfaces = ["airbnb", "whatsapp", "guide_chat"] as const;
  it("A4R1-16 prompt: host afasta a negativa SÓ para a proposta; hospede e desconhecida mantêm a trava; três superfícies", () => {
    for (const s of surfaces) {
      const t = buildSystemPrompt(s);
      expect(t).toMatch(/Autoria do pedido de alteração/);
      expect(t).toMatch(/autorização prévia e específica da casa para as datas propostas/);
      expect(t).toMatch(
        /afasta a negativa padrão de alterar só para essa proposta \(não vale para outras alterações\)/,
      );
      expect(t).toMatch(/Nunca diga que a solicitação está em análise pela equipe interna/);
      expect(t).toMatch(
        /nunca encaminhe para validação interna uma proposta já emitida pelo anfitrião/,
      );
      expect(t).toMatch(
        /antes de o fato trazer alteracao_aplicada: proposta não é reserva modificada/,
      );
      expect(t).toMatch(/Com iniciativa hospede: siga o comportamento normal/);
      expect(t).toMatch(
        /Com iniciativa desconhecida: conduta neutra, sem atribuir a autoria a ninguém nem presumir autorização/,
      );
      // a regra geral de prazo encerrado (Pilar 4.5) continua escrita, inalterada
      expect(t).toMatch(
        /encerrado, também no Não reembolsável: nem cancelar sem custo nem alterar/,
      );
    }
  });
  it("só o iniciador host carrega a autorização; guest, unknown e ausência de pedido não", () => {
    expect(String(fact("host").limite)).toMatch(/autorizacao previa e especifica/);
    for (const w of ["guest", "unknown"] as const)
      expect(String(fact(w).limite)).not.toMatch(/autorizacao/);
    const nenhum = reservationAlterationFactValue(deriveAlterationState(res(), [], [], false));
    expect(String(nenhum.limite)).not.toMatch(/autorizacao/);
    expect(JSON.stringify(fact("host"))).not.toMatch(/bk-1|ev-1/);
  });
});

describe("A4-R1 · ajustes do parecer do GPT (precedência e fluxo de encaminhamento)", () => {
  const surfaces = ["airbnb", "whatsapp", "guide_chat"] as const;
  it("A4R1-17 host + pedido_na_plataforma vale para as datas propostas mesmo com o prazo do Pilar 4.5 encerrado (precedência escrita antes da regra geral)", () => {
    // o fato não depende do prazo de cancelamento: a autorização vem só da autoria e do estado
    const f = fact("host");
    expect(String(f.limite)).toMatch(
      /autorizacao previa e especifica da casa SO para as datas propostas/,
    );
    for (const s of surfaces) {
      const t = buildSystemPrompt(s);
      const excecao = t.indexOf(
        "PREVALECE sobre a negativa genérica de prazo encerrado (Pilar 4.5) logo abaixo, exclusivamente para as datas propostas",
      );
      const geral = t.indexOf(
        "encerrado, também no Não reembolsável: nem cancelar sem custo nem alterar",
      );
      expect(excecao).toBeGreaterThan(-1);
      expect(geral).toBeGreaterThan(excecao);
      expect(t).toMatch(
        /mesmo com o prazo de cancelamento sem custo encerrado; para qualquer outra alteração a regra geral segue valendo/,
      );
    }
  });
  it("A4R1-18 host + pedido_na_plataforma está fora do fluxo genérico de encaminhamento e de formalChangeRequests", () => {
    for (const s of surfaces) {
      const t = buildSystemPrompt(s);
      const ex = t.indexOf(
        "Exceção ao que segue: com ctx:alteracao_reserva em pedido_na_plataforma e iniciativa anfitriao",
      );
      const gen = t.indexOf(
        "Fora essa exceção: pedido real de alterar a reserva ou cancelar: registre em formalChangeRequests",
      );
      expect(ex).toBeGreaterThan(-1);
      expect(gen).toBeGreaterThan(ex);
      expect(t).toMatch(
        /não registre formalChangeRequests, não encaminhe nem abra nova solicitação interna para ela e não aplique a negativa de prazo encerrado às datas propostas/,
      );
      // a regra geral de registrar pedidos reais continua escrita para todos os outros casos
      expect(t).toMatch(
        /registre em formalChangeRequests \(a equipe é avisada em paralelo\) e nunca diga que foi ou será aprovado/,
      );
    }
  });
});
