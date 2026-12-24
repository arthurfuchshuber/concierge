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
const cases = (rows: Row[], conv: Row = { id: "c1", resolved_at: null }, ids = ["c1"]) =>
  loadDecisionCases(
    db({ guest_ai_human_decisions: rows, property_chat_conversations: [conv] }),
    ids,
  );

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
  it("horário e confirmação de detalhe assumidos não ficam presos à equipe; pendentes, sim", async () => {
    for (const kind of ["late_checkout", "early_checkin", "fact_confirmation"]) {
      expect(await cases([dec({ kind })])).toEqual([]);
      expect(await cases([dec({ kind, status: "pending", decided_option_id: null })])).toHaveLength(
        1,
      );
    }
  });
  it("resolvida pelo botão, expirada ou de outra conversa ⇒ nenhum caso; erro de leitura ⇒ vazio", async () => {
    expect(
      await cases([
        dec({ decided_option_id: "approve" }),
        dec({ id: "d4", status: "expired" }),
        dec({ id: "d5", conversation_id: "cX" }),
      ]),
    ).toEqual([]);
    expect(await loadDecisionCases(db({}, ["guest_ai_human_decisions"]), ["c1"])).toEqual([]);
  });
  it("o mesmo atendimento em outro canal conta", async () => {
    expect(await cases([dec({ conversation_id: "c2" })], undefined, ["c1", "c2"])).toHaveLength(1);
  });
});

describe("há uma pessoa no assunto?", () => {
  const inc = {
    id: "i1",
    summary: "ar",
    severity: "normal" as const,
    category: null,
    status: "open" as const,
    openedAt: at(20),
  };
  const msg = (over: Row = {}): Row => ({
    conversation_id: "c1",
    role: "assistant",
    sender_type: "human",
    is_internal_note: false,
    created_at: at(20, 30),
    ...over,
  });
  const tn = (over: Row = {}): Row => ({
    conversation_id: "c1",
    handoff_needed: true,
    intents: ["problem_report"],
    outcome_code: null,
    created_at: at(19, 59),
    ...over,
  });
  const presence = (messages: Row[], turns: Row[]) =>
    loadTeamPresence(
      db({ property_chat_messages: messages, guest_ai_turns: turns }),
      ["c1"],
      [inc],
    );

  it("ocorrência só do detector não prova nada", async () => {
    expect([...(await presence([], [])).ownedIncidentIds]).toEqual([]);
  });
  it("fala da equipe depois da abertura prova; antes, nota interna ou fala da IA, não", async () => {
    expect([...(await presence([msg()], [])).ownedIncidentIds]).toEqual(["i1"]);
    for (const m of [
      msg({ created_at: at(19) }),
      msg({ is_internal_note: true }),
      msg({ sender_type: "ai" }),
    ])
      expect([...(await presence([m], [])).ownedIncidentIds]).toEqual([]);
  });
  it("transferência do problema pela IA prova, inclusive no turno que abriu o chamado; transferência de outra coisa ou antiga, não", async () => {
    expect([...(await presence([], [tn()])).ownedIncidentIds]).toEqual(["i1"]);
    for (const t of [
      tn({ intents: ["informational_query"] }),
      tn({ created_at: at(19) }),
      tn({ handoff_needed: false }),
    ])
      expect([...(await presence([], [t])).ownedIncidentIds]).toEqual([]);
  });
  it("a frase curta vale uma vez e volta a valer depois de nova fala da equipe", async () => {
    const used = tn({ outcome_code: "team_topic_ack", created_at: at(20, 40) });
    expect((await presence([msg()], [used])).ackUsed).toBe(true);
    expect((await presence([msg({ created_at: at(20, 50) })], [used])).ackUsed).toBe(false);
    expect((await presence([], [])).ackUsed).toBe(false);
  });
  it("o instante da abertura vem da leitura das ocorrências", async () => {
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
            property_id: "p1",
            conversation_id: "c1",
          },
        ],
      }),
      { id: "c1", propertyId: "p1", reservationId: null, guestName: null },
    );
    expect(r[0]).toMatchObject({ id: "i1", openedAt: at(20) });
  });
});
