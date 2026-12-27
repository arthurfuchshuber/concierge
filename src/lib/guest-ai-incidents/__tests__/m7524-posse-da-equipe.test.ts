/** M7.5.24 · etapa 1 — quando um assunto está com a equipe, e quando deixa de estar (leitura do banco, falso em memória). */
import { describe, expect, it } from "vitest";
import {
  loadDecisionCases,
  loadOpenIncidents,
  loadTeamPresence,
} from "@/lib/guest-ai-incidents/store.server";

type Row = Record<string, unknown>;
/** Banco mínimo: aplica os filtros de verdade, para o teste não passar com a consulta errada. */
function db(tables: Record<string, Row[]>, fail: string[] = []) {
  return {
    from(t: string) {
      let rows = [...(tables[t] ?? [])];
      const q = {
        select: () => q,
        eq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] === v)), q),
        gte: (c: string, v: string) => ((rows = rows.filter((r) => String(r[c]) >= v)), q),
        in: (c: string, v: unknown[]) => ((rows = rows.filter((r) => v.includes(r[c]))), q),
        or: () => q,
        order: (c: string, o: { ascending: boolean }) => (
          rows.sort((a, b) => String(a[c]).localeCompare(String(b[c])) * (o.ascending ? 1 : -1)),
          q
        ),
        limit: (n: number) => ((rows = rows.slice(0, n)), q),
        then: (ok: (v: unknown) => unknown) =>
          Promise.resolve(
            fail.includes(t)
              ? { data: null, error: { message: "x" } }
              : { data: rows, error: null },
          ).then(ok),
      };
      return q;
    },
  } as never;
}
const at = (h: number, m = 0) =>
  `2026-12-24T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00Z`;
const dec = (over: Row = {}): Row => ({
  id: "d1",
  conversation_id: "c1",
  kind: "cancellation_exception",
  status: "decided",
  decided_option_id: "assume",
  decided_at: at(20),
  created_at: at(19),
  ...over,
});
const cases = async (rows: Row[], conv: Row = { id: "c1", resolved_at: null }, ids = ["c1"]) =>
  (
    await loadDecisionCases(
      db({ guest_ai_human_decisions: rows, property_chat_conversations: [conv] }),
      ids,
    )
  ).cases;

describe("decisões com a equipe", () => {
  it("assumida por uma pessoa continua com ela (o caso real: fechou sozinha quando a equipe falou)", async () => {
    expect(await cases([dec()])).toEqual([
      {
        id: "d1",
        kind: "cancellation_exception",
        status: "assumed",
        topic: expect.stringContaining("cancelamento"),
      },
    ]);
  });
  it("H6: termina com o encerramento da conversa depois dela; encerramento anterior não conta", async () => {
    expect(await cases([dec()], { id: "c1", resolved_at: at(21) })).toEqual([]);
    expect(await cases([dec()], { id: "c1", resolved_at: at(18) })).toHaveLength(1);
  });
  it("termina com decisão posterior do mesmo tipo; de outro tipo ou anterior, não", async () => {
    expect(
      await cases([dec(), dec({ id: "d2", decided_option_id: "approve", decided_at: at(21) })]),
    ).toEqual([]);
    expect(
      await cases([dec(), dec({ id: "d2", decided_option_id: "approve", decided_at: at(18) })]),
    ).toHaveLength(1);
    expect(
      await cases([
        dec(),
        dec({
          id: "d2",
          kind: "commercial_exception",
          decided_option_id: "approve",
          decided_at: at(21),
        }),
      ]),
    ).toHaveLength(1);
  });
  it("duas do mesmo tipo são um caso só; a pendente prevalece", async () => {
    expect(await cases([dec(), dec({ id: "d2", decided_at: at(21) })])).toHaveLength(1);
    expect(
      await cases([
        dec(),
        dec({ id: "d3", status: "pending", decided_option_id: null, decided_at: null }),
      ]),
    ).toMatchObject([{ id: "d3", status: "pending" }]);
  });
  it("pedido de horário e confirmação de detalhe assumidos também ficam com a pessoa até terminar", async () => {
    for (const kind of ["late_checkout", "early_checkin", "fact_confirmation"]) {
      expect(await cases([dec({ kind })])).toMatchObject([{ kind, status: "assumed" }]);
      expect(await cases([dec({ kind, status: "pending", decided_option_id: null })])).toHaveLength(
        1,
      );
    }
  });
  it("resolvida pelo botão, expirada ou de outra conversa ⇒ nenhum caso; erro de leitura ≠ ausência", async () => {
    expect(
      await cases([
        dec({ decided_option_id: "approve" }),
        dec({ id: "d4", status: "expired" }),
        dec({ id: "d5", conversation_id: "cX" }),
      ]),
    ).toEqual([]);
    expect(await loadDecisionCases(db({}, ["guest_ai_human_decisions"]), ["c1"])).toEqual({
      cases: [],
      available: false,
    });
    expect(await loadDecisionCases(db({}), ["c1"])).toEqual({ cases: [], available: true });
  });
  it("o caso traz as mensagens que o abriram, também quando reúne decisões do mesmo tipo (etapa 2)", async () => {
    const a = dec({ trigger_message_id: "m1" });
    const b = dec({ id: "d2", decided_at: at(21), created_at: at(20), trigger_message_id: "m2" });
    expect((await cases([a, b]))[0]!.originMessageIds?.sort()).toEqual(["m1", "m2"]);
    const pending = dec({
      id: "d3",
      status: "pending",
      decided_option_id: null,
      decided_at: null,
      trigger_message_id: "m3",
    });
    expect((await cases([a, pending]))[0]).toMatchObject({
      id: "d3",
      originMessageIds: ["m3", "m1"],
    });
  });
  it("o mesmo atendimento em outro canal conta", async () => {
    expect(await cases([dec({ conversation_id: "c2" })], undefined, ["c1", "c2"])).toHaveLength(1);
  });
});

describe("há uma pessoa NESTE assunto?", () => {
  const inc = (over: Row = {}) => ({
    id: "i1",
    summary: "ar sem gelar",
    severity: "normal" as const,
    category: null,
    status: "open" as const,
    openedAt: at(20),
    openedMessageId: "m1",
    conversationId: "c1",
    ...over,
  });
  const guest = (id: string, created_at: string): Row => ({
    id,
    conversation_id: "c1",
    role: "user",
    sender_type: "guest",
    is_internal_note: false,
    created_at,
  });
  const msg = (over: Row = {}): Row => ({
    id: "h1",
    conversation_id: "c1",
    role: "assistant",
    sender_type: "human",
    is_internal_note: false,
    created_at: at(20, 30),
    ...over,
  });
  const ai = (created_at: string): Row => msg({ id: "a1", sender_type: "ai", created_at });
  const turnOf = (over: Row = {}): Row => ({
    conversation_id: "c1",
    trigger_message_id: "m1",
    handoff_needed: true,
    intents: ["problem_report"],
    outcome_code: null,
    created_at: at(19, 59),
    ...over,
  });
  const presence = (
    messages: Row[],
    turns: Row[],
    o: { incidents?: ReturnType<typeof inc>[]; conv?: Row; fail?: string[] } = {},
  ) =>
    loadTeamPresence(
      db(
        {
          property_chat_messages: [guest("m1", at(19, 58)), ...messages],
          guest_ai_turns: turns,
          property_chat_conversations: [
            { id: "c1", status: "ai", handoff_reason: null, ...o.conv },
          ],
        },
        o.fail,
      ),
      ["c1"],
      o.incidents ?? [inc()],
    );
  const owned = async (...a: Parameters<typeof presence>) => [
    ...(await presence(...a)).ownedIncidentIds,
  ];

  it("ocorrência só do detector não prova nada", async () => {
    expect(await owned([], [])).toEqual([]);
    expect(
      await owned([], [], {
        conv: { status: "needs_human", handoff_reason: "Ocorrência: ar sem gelar" },
      }),
    ).toEqual([]);
  });
  it("a equipe responde à mensagem que originou o chamado ⇒ é dela; nota interna ou resposta da IA antes, não", async () => {
    expect(await owned([msg()], [])).toEqual(["i1"]);
    expect(await owned([msg({ is_internal_note: true })], [])).toEqual([]);
    expect(await owned([ai(at(20, 1)), msg()], [])).toEqual([]);
  });
  it("duas ocorrências e a equipe fala só de uma ⇒ a outra continua com a IA", async () => {
    const two = [
      inc(),
      inc({ id: "i2", summary: "chuveiro frio", openedAt: at(21), openedMessageId: "m2" }),
    ];
    const talk = [ai(at(20, 1)), guest("m2", at(20, 59)), msg({ created_at: at(21, 5) })];
    expect(await owned(talk, [], { incidents: two })).toEqual(["i2"]);
  });
  it("atendimento em curso com o motivo da ocorrência e fala da equipe ⇒ é dela; com outro motivo ou já devolvido, não", async () => {
    const talk = [ai(at(20, 1)), msg()];
    const conv = {
      status: "assigned",
      handoff_reason: "Decisão pendente | Ocorrência: ar sem gelar",
    };
    expect(await owned(talk, [], { conv })).toEqual(["i1"]);
    expect(
      await owned(talk, [], { conv: { ...conv, handoff_reason: "Ocorrência: chuveiro frio" } }),
    ).toEqual([]);
    expect(await owned(talk, [], { conv: { ...conv, status: "ai" } })).toEqual([]);
    expect(await owned([ai(at(19, 59)), msg({ created_at: at(19, 59) })], [], { conv })).toEqual(
      [],
    );
  });
  it("dois canais da mesma reserva: fala da equipe no outro canal não prova posse desta ocorrência", async () => {
    const inTwo = async (speechIn: string, otherReason: string | null = null) => [
      ...(
        await loadTeamPresence(
          db({
            property_chat_messages: [
              guest("m1", at(19, 58)),
              ai(at(20, 1)),
              msg({ conversation_id: speechIn }),
            ],
            guest_ai_turns: [],
            property_chat_conversations: [
              { id: "c1", status: "needs_human", handoff_reason: "Ocorrência: ar sem gelar" },
              { id: "c2", status: "needs_human", handoff_reason: otherReason },
            ],
          }),
          ["c1", "c2"],
          [inc()],
        )
      ).ownedIncidentIds,
    ];
    expect(await inTwo("c2")).toEqual([]);
    expect(await inTwo("c2", "Ocorrência: ar sem gelar")).toEqual([]); // mesmo motivo nos dois canais
    expect(await inTwo("c1")).toEqual(["i1"]);
  });
  it("a IA transferiu o problema no turno da mensagem de origem ⇒ é da equipe; em outra mensagem ou por outra coisa, não", async () => {
    expect(await owned([ai(at(20, 1))], [turnOf()])).toEqual(["i1"]);
    for (const t of [
      turnOf({ intents: ["informational_query"] }),
      turnOf({ trigger_message_id: "m9" }),
      turnOf({ handoff_needed: false }),
    ])
      expect(await owned([ai(at(20, 1))], [t])).toEqual([]);
  });
  it("a frase curta vale uma vez POR CASO e volta a valer depois de nova fala da equipe", async () => {
    const used = turnOf({ outcome_code: "team_topic_ack_i1", created_at: at(20, 40) });
    // a frase saiu de fato: fala da IA depois da mensagem que abriu o turno
    const sent = [ai(at(20, 41))];
    const p = await presence([...sent, msg()], [used]);
    expect([p.ackUsed("i1"), p.ackUsed("i2")]).toEqual([true, false]);
    expect((await presence([...sent, msg({ created_at: at(20, 50) })], [used])).ackUsed("i1")).toBe(false);
    const shared = await presence(sent, [turnOf({ outcome_code: "team_topic_ack" })]);
    expect([shared.ackUsed("i1"), shared.ackUsed("i2")]).toEqual([true, true]);
  });
  describe("fala da equipe conta por conversa", () => {
    const told = async (team: Row[], turn: Row = {}) => {
      const p = await loadTeamPresence(
        db({
          property_chat_messages: [guest("m1", at(19, 58)), ai(at(20, 1)), guest("m2", at(20, 2)), ...team],
          guest_ai_turns: [turnOf({ outcome_code: "team_relay_said", ...turn })],
          property_chat_conversations: ["c1", "c2"].map((id) => ({ id, status: "ai", handoff_reason: null })),
        }),
        ["c1", "c2"],
        [inc({ openedAt: at(20, 5), openedMessageId: "m2" })],
      );
      return [[...p.relayedBeforeIds], p.ackUsed("i9", ["m1"])];
    };
    it("no outro canal da reserva não apaga o aviso já entregue neste", async () => {
      expect(await told([msg({ conversation_id: "c2" })])).toEqual([["i1"], true]);
    });
    it("nesta conversa apaga, mesmo com fala mais nova no outro canal", async () => {
      expect(await told([msg(), msg({ id: "h2", conversation_id: "c2", created_at: at(20, 40) })])).toEqual([[], false]);
    });
    it("leitura cheia sem fala desta conversa: na dúvida, o aviso não conta", async () => {
      const many = Array.from({ length: 200 }, (_, i) => msg({ id: `h${i}`, conversation_id: "c2", created_at: at(21, i % 60) }));
      expect(await told(many)).toEqual([[], false]);
    });
  });
  describe("aviso entregue logo antes da mensagem que abriu a ocorrência (M7.5.70)", () => {
    const said = (over: Row = {}) => turnOf({ trigger_message_id: "m1", outcome_code: "team_relay_said", ...over });
    const next = inc({ openedAt: at(20, 5), openedMessageId: "m2" });
    const told = async (messages: Row[], turns: Row[] = [said()], incidents = [next]) => [
      ...(await presence(messages, turns, { incidents })).relayedBeforeIds,
    ];
    it("caso real: aviso, e em seguida a rajada em que o detector abriu a ocorrência", async () => {
      expect(await told([ai(at(20, 1)), guest("m2", at(20, 2)), guest("m3", at(20, 3))])).toEqual(["i1"]);
      expect(await told([ai(at(20, 1)), guest("m0", at(20, 2)), guest("m2", at(20, 3))])).toEqual(["i1"]);
    });
    it("a posse continua sem prova: a IA segue conduzindo", async () => {
      expect((await presence([ai(at(20, 1)), guest("m2", at(20, 2))], [said()], { incidents: [next] })).ownedIncidentIds.size).toBe(0);
    });
    it("aviso gerado e não entregue, ou que saiu depois da mensagem, não conta", async () => {
      expect(await told([guest("m2", at(20, 2))])).toEqual([]);
      expect(await told([guest("m2", at(20, 2)), ai(at(20, 3))])).toEqual([]);
    });
    it("a equipe ou a IA falou no meio, ou a equipe falou depois do aviso: não conta", async () => {
      expect(await told([ai(at(20, 1)), msg({ created_at: at(20, 2) }), guest("m2", at(20, 3))])).toEqual([]);
      expect(await told([ai(at(20, 1)), guest("m2", at(20, 3)), msg({ created_at: at(20, 4) })])).toEqual([]);
      expect(await told([ai(at(20, 1)), guest("m0", at(20, 2)), ai(at(20, 3)), guest("m2", at(20, 4))])).toEqual([]);
    });
    it("aviso de outra coisa que não problema, ou turno que só encaminhou, não conta", async () => {
      const talk = [ai(at(20, 1)), guest("m2", at(20, 2))];
      expect(await told(talk, [said({ intents: ["informational_query"] })])).toEqual([]);
      expect(await told(talk, [said({ outcome_code: "human_action" })])).toEqual([]);
      expect(await told(talk, [said({ outcome_code: "team_topic_ack_i9" })])).toEqual([]);
    });
    it("ocorrência que já existia antes do aviso, ou de outra conversa, não entra", async () => {
      expect(await told([ai(at(20, 1)), guest("m2", at(20, 2))], [said()], [inc()])).toEqual([]);
      expect(await told([ai(at(20, 1)), { ...guest("m2", at(20, 2)), conversation_id: "c9" }])).toEqual([]);
      const both = await loadTeamPresence(
        db({
          property_chat_messages: [guest("m1", at(19, 58)), ai(at(20, 1)), { ...guest("m2", at(20, 2)), conversation_id: "c9" }],
          guest_ai_turns: [said()],
          property_chat_conversations: ["c1", "c9"].map((id) => ({ id, status: "ai", handoff_reason: null })),
        }),
        ["c1", "c9"],
        [next],
      );
      expect([...both.relayedBeforeIds]).toEqual([]);
    });
  });
  it("falha de leitura fica distinguível de ausência", async () => {
    expect((await presence([], [])).available).toBe(true);
    for (const t of ["property_chat_messages", "guest_ai_turns", "property_chat_conversations"])
      expect((await presence([], [], { fail: [t] })).available).toBe(false);
  });
  it("abertura e mensagem de origem vêm da leitura das ocorrências", async () => {
    const r = await loadOpenIncidents(
      db({
        guest_ai_incidents: [
          {
            id: "i1",
            summary: "ar",
            severity: "normal",
            category: null,
            status: "open",
            opened_at: at(20),
            opened_message_id: "m1",
            property_id: "p1",
            conversation_id: "c1",
          },
        ],
      }),
      { id: "c1", propertyId: "p1", reservationId: null, guestName: null },
    );
    expect(r[0]).toMatchObject({
      id: "i1",
      openedAt: at(20),
      openedMessageId: "m1",
      conversationId: "c1",
    });
  });
});
