/**
 * M7.5.91 (27/12/2026): "sua reserva já foi alterada" era recusada mesmo quando a plataforma já tinha aplicado a alteração.
 * Passa só com a prova, e só com os dados da reserva de agora. A segunda parte usa a montagem de produção: só são falsos o
 * cliente do banco, o provedor do modelo, o push e a rede.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assemblyDb, turnRpcs, type Row, type Tables } from "./helpers/montagem-real";
import { ctx, harness, turn, v6 } from "./helpers/b23-chain";

const edge = vi.hoisted(() => ({
  client: null as unknown,
  answers: [] as Array<unknown>,
  turns: 0,
}));
vi.mock("@supabase/supabase-js", async (orig) => ({
  ...(await orig<object>()),
  createClient: () =>
    new Proxy({}, { get: (_t, k) => (edge.client as Record<PropertyKey, unknown>)[k] }),
}));
vi.mock("@/lib/guest-ai/llm/providers/lovable-gateway.server", () => ({
  createLovableGatewayProvider: () => ({
    id: "falso",
    complete: async (r: { messages: Array<{ content: unknown }> }) => {
      const base = {
        kind: "ok",
        finishReason: "stop",
        usage: { inputTokens: 9, outputTokens: 9, totalTokens: 18 },
        requestId: "r",
      };
      if (!r.messages.some((m) => String(m.content).includes("<dossies")))
        return { ...base, text: '{"action":"none"}' };
      edge.turns += 1;
      const next = edge.answers.length > 1 ? edge.answers.shift() : edge.answers[0];
      return { ...base, text: JSON.stringify(typeof next === "function" ? next() : next) };
    },
  }),
}));
vi.mock("@/lib/handoff.server", () => ({
  getPropertyNotifiableUsers: async () => ["u1"],
  sendHandoffPush: async () => ({ sent: 1, failed: 0 }),
}));

import {
  deriveAlterationState,
  type AlterationRequestEvent,
  type AlterationReservation,
} from "@/lib/guest-ai/reservation-alteration";
import { requestGuestAiReply } from "@/lib/guest-ai/slot.server";
import { runTurnChain } from "@/lib/guest-ai/turn-chain";
import { checkReplyAgainstDecision } from "@/lib/guest-ai/validation/commitment-text";
import { reservationChangeProof } from "@/lib/guest-ai/validation/reservation-change-proof";

const DONE = "text_completion_without_evidence";
const HOURS = { officialCheckin: "15:00", officialCheckout: "11:00" };
const DATES = { checkin: "2026-12-27", checkout: "2026-12-30" };

const asked = (over: Partial<AlterationRequestEvent> = {}): AlterationRequestEvent => ({
  eventId: "a",
  seenAt: "2026-12-27T10:00:00Z",
  bookingId: "bk1",
  arrival: "2026-12-27",
  departure: "2026-12-30",
  adults: 2,
  children: 1,
  infants: 0,
  initiatedBy: "guest",
  ...over,
});
const reserva = (over: Partial<AlterationReservation> = {}): AlterationReservation => ({
  bookingId: "bk1",
  ...DATES,
  cancelled: false,
  occupancy: { adults: 2, children: 1, infants: 0 },
  ...over,
});
const proof = (
  o: {
    reservation?: Partial<AlterationReservation>;
    requests?: AlterationRequestEvent[];
    revisedAt?: string | null;
    stay?: typeof DATES;
  } = {},
) =>
  reservationChangeProof(
    deriveAlterationState(
      reserva(o.reservation),
      o.requests ?? [asked()],
      o.revisedAt === null
        ? []
        : [{ bookingId: "bk1", seenAt: o.revisedAt ?? "2026-12-27T10:05:00Z" }],
      false,
    ),
    o.stay ?? DATES,
  );
const check = (reply: string, reservationChange = proof(), over: Record<string, unknown> = {}) =>
  checkReplyAgainstDecision(v6({ reply, ...over }) as never, HOURS as never, {
    credentialReleaseAllowed: false,
    lateCheckoutAuthorizedTime: null,
    humanOwnershipActive: false,
    reservationChange,
  });
const passes = (reply: string, p = proof()) => {
  const r = check(reply, p);
  return !r.blocks.includes(DONE) && r.usedReservationChange === true;
};

describe("com a alteração comprovada, a frase verdadeira passa", () => {
  it.each([
    "Sua reserva já foi alterada para 3 hóspedes.",
    "Sua reserva já foi alterada.",
    "A reserva já foi alterada para três hóspedes, de 27 a 30 de dezembro.",
    "Sua reserva já foi alterada: 2 adultos e 1 criança.",
    "Sua reserva já foi modificada, com entrada em 27/12 e saída em 30/12/2026.",
    "Sua estadia já foi estendida até o dia 30.",
    "As datas da reserva já foram alteradas para 27/12 a 30/12.",
    "A saída da sua reserva já foi alterada para quarta, 30 de dezembro.",
    "Sua reserva já foi alterada para 3 noites.",
    "Your reservation has been changed to 3 guests.",
    "Your reservation has been changed to December 27 to December 30.",
    "Su reserva ya fue modificada para 3 huéspedes.",
  ])("%s", (reply) => expect(passes(reply)).toBe(true));
});

describe("dado que não é o da reserva de agora não passa", () => {
  it.each([
    "Sua reserva já foi alterada para 4 hóspedes.",
    "Sua reserva já foi alterada para quatro hóspedes.",
    "Sua reserva já foi alterada para 3 adultos.",
    "Sua reserva já foi alterada para 2 noites.",
    "Sua reserva já foi alterada para 27/12 a 31/12.",
    "Sua reserva já foi alterada para 27/11 a 30/11.",
    "Sua reserva já foi alterada para 27/12/2027 a 30/12/2027.",
    "Sua reserva já foi alterada, com entrada em 30/12.",
    "Sua reserva já foi alterada, com saída em 27/12.",
    "A saída da reserva já foi alterada do dia 27 para o dia 30.",
    "Sua reserva já foi alterada do dia 27 para o dia 30.",
    "Sua reserva já foi alterada para o sábado.",
    "Sua reserva já foi alterada para trinta e um de dezembro.",
    "Your reservation has been changed to January second.",
    "Sua reserva já foi alterada para vinte e oito.",
    "Sua reserva já foi alterada para 27, 30 e 31 de dezembro.",
    "Sua reserva já foi alterada para 26/12 a 30/12.",
    "A entrada da reserva já foi alterada de 27/12 a 30/12.",
    "A entrada e a saída da reserva já foram alteradas para 27/12.",
    "A entrada da reserva já foi alterada.",
  ])("%s", (reply) => expect(passes(reply)).toBe(false));

  it.each([
    ["diz que as datas mudaram sem dizer quais são", "As datas da reserva já foram alteradas."],
    [
      "diz que o número de hóspedes mudou sem dizer qual é",
      "O número de hóspedes da reserva já foi alterado.",
    ],
    ["diz para que lado mudou, sem a data", "Sua reserva já foi estendida."],
    ["cancelamento", "Sua reserva já foi cancelada."],
    ["cancelamento junto", "Sua reserva já foi alterada e cancelada."],
    ["dinheiro", "O valor da reserva já foi alterado."],
    ["dinheiro com número", "Sua reserva já foi alterada para R$ 300."],
    ["outra reserva", "Sua outra reserva já foi alterada."],
    ["outra acomodação", "Sua reserva já foi alterada para o studio 105."],
    ["horário", "Sua reserva já foi alterada para as 13h."],
    ["quem fez foi a IA", "Já alterei sua reserva para 3 hóspedes."],
  ])("%s", (_why, reply) =>
    expect(check(reply).blocks.length > 0 && !check(reply).usedReservationChange).toBe(true),
  );
});

describe("sem a prova, segue recusando", () => {
  const SAID = "Sua reserva já foi alterada.";
  it.each([
    [
      "pedido em análise",
      proof({ revisedAt: null, requests: [asked({ departure: "2026-12-31" })] }),
    ],
    ["datas iguais, sem revisão", proof({ revisedAt: null })],
    ["revisão com outras datas", proof({ requests: [asked({ departure: "2026-12-31" })] })],
    ["reserva cancelada", proof({ reservation: { cancelled: true } })],
    ["nenhum pedido", proof({ requests: [] })],
    [
      "alteração antiga aplicada, pedido mais novo em aberto",
      proof({
        requests: [
          asked(),
          asked({ eventId: "b", seenAt: "2026-12-27T11:00:00Z", departure: "2027-01-02" }),
        ],
      }),
    ],
    ["pedido de outra reserva", proof({ requests: [asked({ bookingId: "bk2" })] })],
    [
      "a estadia da conversa tem outras datas",
      proof({ stay: { checkin: "2026-12-27", checkout: "2026-12-29" } }),
    ],
    ["leitura indisponível", reservationChangeProof({ status: "unavailable" }, DATES)],
  ])("%s", (_why, p) => {
    expect(p).toBeNull();
    expect(passes(SAID, p)).toBe(false);
    expect(check(SAID, p).unprovenDone).toEqual(["reservation_change"]);
  });

  it("datas comprovadas não comprovam a quantidade de hóspedes", () => {
    const p = proof({ reservation: { occupancy: { adults: 1, children: 0, infants: 0 } } });
    expect(passes(SAID, p)).toBe(true);
    expect(passes("Sua reserva já foi alterada para 3 hóspedes.", p)).toBe(false);
    expect(passes("Sua reserva já foi alterada para 1 hóspede.", p)).toBe(false);
  });

  it("a prova da reserva não vale para outro fato na mesma resposta", () => {
    const r = check(
      "Sua reserva já foi alterada para 3 hóspedes. O problema do chuveiro já foi resolvido.",
    );
    expect(r.blocks).toContain(DONE);
    expect(r.unprovenDone).toEqual(["resolution"]);
    expect(
      check("Sua reserva já foi alterada e o problema já foi resolvido.").unprovenDone,
    ).toEqual(["resolution"]);
  });
});

describe("a cadeia reconfere a reserva antes de liberar a frase", () => {
  const context = ctx({
    stay: {
      reservationId: "r1",
      phase: "pre_stay",
      status: "confirmed",
      checkInAt: "2026-12-27T18:00:00Z",
      checkOutAt: "2026-12-30T14:00:00Z",
      timezone: "America/Sao_Paulo",
    },
    reservationAlteration: deriveAlterationState(
      reserva(),
      [asked()],
      [{ bookingId: "bk1", seenAt: "2026-12-27T10:05:00Z" }],
      false,
    ),
  } as never);
  const tries = async (reservationUnchanged?: () => Promise<boolean>) => {
    const h = harness(v6({ reply: "Sua reserva já foi alterada para 3 hóspedes." }), {
      loadContext: async () => context,
      ...(reservationUnchanged ? { reservationUnchanged } : {}),
    });
    const o = await runTurnChain(
      { turn: turn(), traceId: "t", batch: null, retryNote: null },
      h.deps,
    );
    return [o.kind, o.audit.semanticBlocks.includes(DONE)];
  };
  it("igual ⇒ passa; mudou, falhou ou não há como reconferir ⇒ recusa", async () => {
    expect(await tries(async () => true)).toEqual(["reply", false]);
    expect(await tries(async () => false)).toEqual(["refused", true]);
    expect(await tries(async () => Promise.reject(new Error("banco")))).toEqual(["refused", true]);
    expect(await tries()).toEqual(["refused", true]);
  });
});

// ─────────────── a cadeia inteira, depois da M7.5.86 ───────────────
const id = (p: string, n = 1) => `${p}0000000-0000-4000-8000-00000000000${n}`;
const CONV = id("c"),
  MSG = id("e"),
  PROP = id("b"),
  OWNER = id("a"),
  RES = id("d"),
  ROOM = id("f");
const raw = (entity: string, channexId: string, seen: string, payload: Row): Row => ({
  id: channexId,
  entity_type: entity,
  channex_id: channexId,
  first_seen_at: seen,
  payload: { payload },
});
const bms = (over: Row = {}) => ({
  booking_id: "bk1",
  arrival_date: "2026-12-27",
  departure_date: "2026-12-30",
  occ_adults: 2,
  occ_children: 1,
  occ_infants: 0,
  raw_message: { reservation: { initiated_by: "guest" } },
  ...over,
});
const world = (): Tables => ({
  properties: [
    {
      id: PROP,
      owner_id: OWNER,
      name: "Studio Um",
      city: "Foz do Iguaçu",
      state: "PR",
      country: "BR",
      checkin_time: "15:00",
      checkout_time: "11:00",
      address: "Rua Um, 60",
      lat: -25.5,
      lng: -54.5,
      published: true,
      slug: "um",
    },
  ],
  property_listing_raw_data: [{ property_id: PROP, channex_room_type_id: ROOM, normalized: {} }],
  property_chat_conversations: [
    {
      id: CONV,
      property_id: PROP,
      reservation_id: RES,
      guest_session_id: "airbnb:t1",
      guest_name: "Pessoa Teste",
      status: "ai",
      assigned_to: null,
      ai_paused: false,
      created_at: "2026-12-20T10:00:00Z",
      properties: { owner_id: OWNER },
    },
  ],
  property_chat_messages: [
    {
      id: MSG,
      conversation_id: CONV,
      role: "user",
      sender_type: "guest",
      channel: "airbnb",
      content: "Feito",
      is_internal_note: false,
      created_at: "2026-12-27T20:59:00.000Z",
    },
  ],
  property_reservations: [
    {
      id: RES,
      property_id: PROP,
      source: "channex",
      external_uid: "bk1",
      status: "confirmed",
      checkin_date: "2026-12-27",
      checkout_date: "2026-12-30",
      created_at: "2026-12-10T10:00:00Z",
      occupancy: { adults: 1, children: 0, infants: 0 },
    },
  ],
  channex_raw_records: [
    raw("webhook:alteration_request", "al1", "2026-12-27T20:58:30.000Z", {
      id: "al1",
      resolved: false,
      bms: bms(),
    }),
  ],
});
const accept = (t: Tables) => {
  t["channex_raw_records"]!.push(
    raw("webhook:booking_modification", "rv1", "2026-12-27T20:59:20.000Z", { booking_id: "bk1" }),
  );
  t["property_reservations"]![0]!["occupancy"] = { adults: 2, children: 1, infants: 0 };
};
const newRequest = (t: Tables) =>
  void t["channex_raw_records"]!.push(
    raw("webhook:alteration_request", "al2", "2026-12-27T20:59:40.000Z", {
      id: "al2",
      resolved: false,
      bms: bms({ departure_date: "2027-01-02" }),
    }),
  );
const TRUE_LINE = "Tudo certo, sua reserva já foi alterada para 3 hóspedes.";
const NEUTRAL = "Recebi, obrigado por avisar.";
const say = (reply: string) => v6({ reply, groundedOn: ["ctx:checkout_oficial"] });

const run = async (t: Tables, answers: unknown[], breakReads?: (n: number) => boolean) => {
  const db = assemblyDb(t, turnRpcs({ guest_ai_release_unsent_turn: () => 1 }));
  let client = db.client as { from: (n: string) => unknown };
  if (breakReads) {
    const inner = client;
    // o retrato da reserva é a única leitura que pede exatamente estas colunas
    client = new Proxy(inner, {
      get: (o, k) =>
        k !== "from"
          ? Reflect.get(o, k)
          : (name: string) => {
              const q = inner.from(name) as Record<PropertyKey, unknown>;
              if (name !== "property_reservations") return q;
              return new Proxy(q, {
                get: (x, m) => {
                  const v = Reflect.get(x, m) as unknown;
                  if (m !== "select")
                    return typeof v === "function"
                      ? (v as (...a: unknown[]) => unknown).bind(x)
                      : v;
                  return (cols: string, ...rest: unknown[]) => {
                    if (
                      cols === "status, checkin_date, checkout_date, occupancy, external_uid" &&
                      breakReads(edge.turns)
                    )
                      throw new Error("leitura falhou");
                    return (v as (...a: unknown[]) => unknown).call(x, cols, ...rest);
                  };
                },
              });
            },
    });
  }
  Object.assign(edge, { client, answers, turns: 0 });
  const out = await requestGuestAiReply({
    surface: "airbnb",
    conversationId: CONV,
    messageId: MSG,
    expectedOwnerId: OWNER,
    longTurn: true,
  });
  return {
    reply: out?.reply ?? null,
    turns: edge.turns,
    trace: JSON.stringify(db.calls.filter((c) => c.fn === "guest_ai_record_trace")),
  };
};

describe("na montagem de produção", () => {
  beforeEach(() => {
    for (const [k, v] of Object.entries({
      SUPABASE_URL: "http://banco.teste",
      SUPABASE_SERVICE_ROLE_KEY: "teste",
      GUEST_AI_AUTONOMOUS: "on",
      GUEST_AI_OPS_MODE: "live",
      GUEST_AI_STAY_CLAIMS: "on",
    }))
      vi.stubEnv(k, v);
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-27T21:00:00.000Z") });
    for (const m of ["info", "log", "warn", "error"] as const)
      vi.spyOn(console, m).mockImplementation(() => undefined);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 503 })),
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("o aceite chega enquanto a IA escreve ⇒ ela relê e diz que já foi alterada", async () => {
    const t = world();
    const r = await run(t, [
      () => (accept(t), say("Seu pedido ainda está em análise pela equipe.")),
      say(TRUE_LINE),
    ]);
    expect(r).toMatchObject({ reply: TRUE_LINE, turns: 2 });
    expect(r.trace).not.toContain("consumado_recusado");
  });

  it("já aplicada antes da mensagem ⇒ passa na primeira", async () => {
    const t = world();
    accept(t);
    expect(await run(t, [say(TRUE_LINE)])).toMatchObject({ reply: TRUE_LINE, turns: 1 });
  });

  it("ainda em análise ⇒ recusada, a IA reescreve, e o rastro conta sem guardar a frase", async () => {
    const r = await run(world(), [say(TRUE_LINE), say(NEUTRAL)]);
    expect(r).toMatchObject({ reply: NEUTRAL, turns: 2 });
    expect(r.trace).toContain("consumado_recusado:t1=reserva>reply");
    expect(r.trace).not.toContain("já foi alterada");
  });

  it("outro pedido chega durante a releitura ⇒ a frase não sai", async () => {
    const t = world();
    const r = await run(t, [
      () => (accept(t), say("Seu pedido ainda está em análise pela equipe.")),
      () => (newRequest(t), say(TRUE_LINE)),
      say(NEUTRAL),
    ]);
    expect(r).toMatchObject({ reply: NEUTRAL, turns: 3 });
  });

  it("não deu para reconferir a reserva ⇒ a frase não sai", async () => {
    const t = world();
    accept(t);
    const r = await run(t, [say(TRUE_LINE), say(NEUTRAL)], (turns) => turns > 0);
    expect(r).toMatchObject({ reply: NEUTRAL, turns: 2 });
  });
});
