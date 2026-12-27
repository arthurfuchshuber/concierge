/** M7.5.17 · etapa B — na dúvida a IA propõe e uma pessoa confirma; mutantes em tools/m7517b-mutantes.mjs. */
import { describe, expect, it } from "vitest";
import { concludeCase, listOpenCases } from "../closure.server";
import { CLOSURE_PROPOSALS_ON, declineProposal } from "../closure-proposal.server";
import { runIncidentDetector } from "../detector.server";
import { memoryDb, type Fail, type Row, type Tables } from "./helpers/memory-db";

const EVENTS = "ai_system_events";
const MSGS = "property_chat_messages";
const CONVS = "property_chat_conversations";
const msg = (id: string, hhmm: string, over: Row = {}): Row => ({
  id,
  conversation_id: "c1",
  role: "user",
  sender_type: "guest",
  channel: "airbnb",
  is_internal_note: false,
  content: `texto de ${id}`,
  created_at: `2026-12-24T${hhmm}:00Z`,
  ...over,
});
const conv = (id: string, status = "ai"): Row => ({
  id,
  property_id: "p1",
  reservation_id: "r1",
  status,
  resolved_at: null,
  properties: { owner_id: "t1" },
});
const base = (incident: Row = {}, over: Tables = {}): Tables => ({
  [CONVS]: [conv("c1"), conv("c2")],
  [MSGS]: [msg("m1", "20:00")],
  guest_ai_incidents: [
    {
      id: "i1",
      conversation_id: "c1",
      reservation_id: "r1",
      property_id: "p1",
      status: "open",
      severity: "normal",
      summary: "Ar-condicionado não gela",
      opened_at: "2026-12-24T18:00:00Z",
      ...incident,
    },
  ],
  guest_ai_human_decisions: [],
  guest_arrival_status: [],
  [EVENTS]: [],
  ...over,
});
/** Roda o leitor com o modelo respondendo `action`; devolve o desfecho e o que o modelo recebeu. */
const read = async (
  t: Tables,
  action: string,
  o: { on?: boolean; trigger?: "guest" | "team"; fail?: Fail; evidence?: Row } = {},
) => {
  let prompt = "";
  const outcome = await runIncidentDetector(
    { conversationId: "c1", trigger: o.trigger ?? "guest" },
    {
      db: memoryDb(t, o.fail),
      enabled: true,
      ...(o.on === undefined ? { proposals: true } : { proposals: o.on }),
      now: () => Date.parse("2026-12-24T20:01:00Z"),
      llm: async (m) => {
        prompt = m.map((x) => String(x.content)).join("\n");
        return {
          ok: true,
          finishReason: "stop",
          text: JSON.stringify({
            action,
            incidentId: "i1",
            reason: "x",
            ...(o.evidence ?? { proof: "m1", teamAction: "done", safetyRisk: false }),
          }),
        } as never;
      },
    },
  );
  return { outcome, prompt };
};
const status = (t: Tables) => t["guest_ai_incidents"]![0]!["status"];
const proposal = async (t: Tables, fail: Fail = {}) =>
  (await listOpenCases(memoryDb(t, fail), "c1", false, true))?.[0]?.proposal;
const decline = (t: Tables, proposalId: string, fail: Fail = {}) =>
  declineProposal(
    { conversationId: "c2", incidentId: "i1", proposalId, userId: "u1" },
    { db: memoryDb(t, fail) },
  );

describe("quando a IA propõe em vez de fechar", () => {
  it("dúvida ⇒ proposta; a ocorrência segue aberta e o evento só tem ids", async () => {
    const t = base();
    expect((await read(t, "propose")).outcome).toEqual({
      status: "applied",
      action: "propose",
      incidentId: "i1",
    });
    expect(status(t)).toBe("open");
    expect(await proposal(t)).toMatchObject({ basisMessageId: "m1" });
    expect(t[EVENTS]![0]).toMatchObject({
      event_type: "guest_ai.closure_proposed",
      event_category: "CONVERSATION",
      entity_type: "guest_ai_incident",
      entity_id: "i1",
      actor_type: "AI_AGENT",
      metadata: { basis_message_id: "m1", basis_at: "2026-12-24T20:00:00Z", contract_version: 1 },
    });
    expect(JSON.stringify(t[EVENTS])).not.toMatch(/texto de|Ar-condicionado/);
  });
  it("grave que o hóspede diz resolvida, e conversa assumida em qualquer canal da reserva ⇒ proposta", async () => {
    const grave = base({ severity: "grave" });
    expect((await read(grave, "resolve")).outcome).toMatchObject({ action: "propose" });
    const assumed = base({}, { [CONVS]: [conv("c1"), conv("c2", "assigned")] });
    expect((await read(assumed, "resolve")).outcome).toMatchObject({ action: "propose" });
    expect([status(grave), status(assumed)]).toEqual(["open", "open"]);
  });
  it("sem a prova que a baixa exige, vira proposta (M7.5.50)", async () => {
    const t = base();
    expect((await read(t, "resolve", { evidence: {} })).outcome).toMatchObject({ action: "propose" });
    expect(status(t)).toBe("open");
  });
  it("normal e claro em conversa da IA segue fechando sozinho; a fala da equipe fecha como antes", async () => {
    const t = base();
    expect((await read(t, "resolve")).outcome).toMatchObject({ action: "resolve" });
    expect(status(t)).toBe("resolved");
    const team = base(
      { severity: "grave" },
      {
        [CONVS]: [conv("c1", "assigned")],
        [MSGS]: [msg("h1", "20:00", { role: "assistant", sender_type: "human" })],
      },
    );
    expect((await read(team, "resolve", { trigger: "team" })).outcome).toMatchObject({
      action: "resolve",
    });
  });
  it("status ou recusas ilegíveis ⇒ a fala do hóspede não propõe nem fecha; a palavra da equipe fecha como antes", async () => {
    /** só a leitura do status falha (a do escopo e a dos canais funcionam) */
    const statusUnread = (t: Tables) => {
      const db = memoryDb(t) as unknown as { from: (t: string) => Record<string, unknown> };
      const failing = memoryDb(t, { read: [CONVS] }) as unknown as typeof db;
      return {
        from: (name: string) => {
          const q = db.from(name);
          const select = q["select"] as (c: string) => unknown;
          q["select"] = (c: string) =>
            name === CONVS && c === "id, status"
              ? (failing.from(name)["select"] as (c: string) => unknown)(c)
              : select(c);
          return q;
        },
      };
    };
    const blocked = { status: "blocked", reason: "context_unread" };
    for (const severity of ["normal", "grave"])
      for (const action of ["resolve", "propose"]) {
        const t = base({ severity });
        const r = await runIncidentDetector({ conversationId: "c1", trigger: "guest" }, {
          db: statusUnread(t),
          enabled: true,
          proposals: true,
          llm: async () => ({
            ok: true,
            finishReason: "stop",
            text: JSON.stringify({ action, incidentId: "i1" }),
          }),
        } as never);
        expect(r).toEqual(blocked);
        const noEvents = base({ severity });
        expect((await read(noEvents, action, { fail: { read: [EVENTS] } })).outcome).toEqual(
          blocked,
        );
        expect([status(t), status(noEvents)]).toEqual(["open", "open"]);
        expect([t[EVENTS], noEvents[EVENTS]]).toEqual([[], []]);
      }
    const team = base(
      { severity: "grave" },
      { [MSGS]: [msg("h1", "20:00", { role: "assistant", sender_type: "human" })] },
    );
    expect(
      (await read(team, "resolve", { trigger: "team", fail: { read: [EVENTS] } })).outcome,
    ).toMatchObject({ action: "resolve" });
  });
  it("sem gravar ou com fala nova durante a leitura, não diz que propôs", async () => {
    const unsaved = base();
    expect((await read(unsaved, "propose", { fail: { insert: [EVENTS] } })).outcome).toEqual({
      status: "blocked",
      reason: "proposal_not_recorded",
    });
    const late = base();
    const out = await runIncidentDetector({ conversationId: "c1", trigger: "guest" }, {
      db: memoryDb(late),
      enabled: true,
      proposals: true,
      llm: async () => {
        late[MSGS]!.push(msg("m2", "20:01"));
        return { ok: true, finishReason: "stop", text: '{"action":"propose","incidentId":"i1"}' };
      },
    } as never);
    expect(out).toMatchObject({ status: "blocked" });
    expect(late[EVENTS]).toEqual([]);
  });
});

describe("até quando a proposta vale", () => {
  it("fala nova do hóspede invalida, em qualquer canal e também no mesmo instante; fala da equipe não", async () => {
    for (const m of [msg("m2", "20:05", { conversation_id: "c2" }), msg("m2", "20:00")]) {
      const t = base();
      await read(t, "propose");
      t[MSGS]!.unshift(msg("h1", "20:03", { role: "assistant", sender_type: "human" }));
      expect(await proposal(t)).toBeDefined();
      t[MSGS]!.unshift(m);
      expect(await proposal(t)).toBeUndefined();
    }
  });
  it("Ainda não: some, não reaparece com a mesma leitura e a IA fica sabendo; com fala nova pode propor de novo", async () => {
    const t = base();
    await read(t, "propose");
    const p = (await proposal(t))!;
    expect(await decline(t, p.id)).toBe("declined");
    expect(await proposal(t)).toBeUndefined();
    const again = await read(t, "propose");
    expect(again.prompt).toContain("a equipe respondeu que ainda não está resolvido");
    expect([await proposal(t), t[EVENTS]!.length]).toEqual([undefined, 2]);
    expect(await decline(t, p.id)).toBe("stale");
    t[MSGS]!.push(msg("m2", "20:10"));
    await read(t, "propose");
    expect((await proposal(t))?.basisMessageId).toBe("m2");
    expect(status(t)).toBe("open");
  });
  it("a última proposta decide: recusada, a anterior não volta a aparecer", async () => {
    const t = base();
    await read(t, "propose");
    t[MSGS]!.push(msg("m2", "20:03"));
    await read(t, "propose");
    const p = (await proposal(t))!;
    expect(p.basisMessageId).toBe("m2");
    expect(await decline(t, p.id)).toBe("declined");
    expect(await proposal(t)).toBeUndefined();
  });
  it("a palavra da equipe nunca vira proposta: ela fecha ou não fecha (M7.5.80)", async () => {
    const t = base();
    t[MSGS]!.push(msg("h1", "20:03", { role: "assistant", sender_type: "human" }));
    expect((await read(t, "propose", { trigger: "team" })).outcome).toEqual({ status: "blocked", reason: "propose_needs_guest" });
    expect(await proposal(t)).toBeUndefined();
    expect(status(t)).toBe("open");
  });
  it("recusar proposta que já não vale: fala nova, chamado concluído ou id de outra ⇒ nada é gravado", async () => {
    const t = base();
    await read(t, "propose");
    const p = (await proposal(t))!;
    expect(await decline(t, "outra")).toBe("stale");
    t[MSGS]!.push(msg("m2", "20:10"));
    expect(await decline(t, p.id)).toBe("stale");
    t[MSGS]!.pop();
    const done = await concludeCase(
      { conversationId: "c1", kind: "incident", id: "i1", userId: "u1" },
      { db: memoryDb(t) },
    );
    expect(done).toBe("concluded");
    expect(await decline(t, p.id)).toBe("stale");
    expect(t[EVENTS]!.filter((e) => e["event_type"] === "guest_ai.closure_declined")).toEqual([]);
  });
  it("falha de leitura ou gravação: a recusa falha, e o chamado aparece sem proposta e continua podendo ser concluído", async () => {
    const t = base();
    await read(t, "propose");
    const p = (await proposal(t))!;
    for (const fail of [
      { read: [EVENTS] },
      { read: [MSGS] },
      { read: ["guest_ai_incidents"] },
      { insert: [EVENTS] },
    ])
      expect(await decline(t, p.id, fail), JSON.stringify(fail)).toBe("failed");
    const items = await listOpenCases(memoryDb(t, { read: [MSGS] }), "c1", false, true);
    expect(items).toMatchObject([{ id: "i1" }]);
    expect(items![0]!.proposal).toBeUndefined();
  });
});

describe("desligado até existir a tela", () => {
  it("o leitor age e é instruído como antes, e nenhuma proposta é lida nem gravada", async () => {
    expect(CLOSURE_PROPOSALS_ON).toBe(false);
    const t = base({ severity: "grave" });
    const off = await read(t, "propose", { on: false });
    expect(off.outcome).toEqual({ status: "none" });
    expect(off.prompt).not.toContain("propose");
    expect((await read(t, "resolve", { on: false })).outcome).toEqual({
      status: "blocked",
      reason: "grave_needs_human",
    });
    const assumed = base({}, { [CONVS]: [conv("c1", "assigned")] });
    expect((await read(assumed, "resolve", { on: false })).outcome).toMatchObject({
      action: "resolve",
    });
    // só a baixa feita pela IA deixa registro (M7.5.50); proposta nenhuma
    expect([...t[EVENTS]!, ...assumed[EVENTS]!].map((e) => e["event_type"])).toEqual([
      "guest_ai.incident_closed_by_ai",
    ]);
    expect(await listOpenCases(memoryDb(t, { read: [MSGS] }), "c1")).toHaveLength(1);
  });
  it("ligado, a instrução ganha a ação de propor e o formato da resposta", async () => {
    const { prompt } = await read(base(), "none");
    expect(prompt).toContain("\npropose: a conversa indica");
    expect(prompt).toContain('"action":"none|open|resolve|propose|reopen"');
    expect(prompt).toContain("(resolve, propose e reopen)");
  });
});
