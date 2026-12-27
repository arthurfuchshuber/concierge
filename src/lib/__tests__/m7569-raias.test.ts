/** M7.5.69: por qual função do banco o turno sai. Disparos reais dos dois canais; só o banco é falso. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { dispatchAirbnbAiTurn } from "../channex-messages.server";
import { dispatchGuideResume } from "../guide-turn.server";
import { turnLanesEnabled } from "../turn-dispatch.server";

type Answer = { data: unknown; error: { message: string } | null } | "throws";
const ID = "a0000000-0000-4000-8000-0000000000d1";
const NEW = "enqueue_guest_ai_turn";
const OLD = "dispatch_guest_ai_turn";
const ok: Answer = { data: "lane", error: null };
const refused: Answer = { data: null, error: { message: "x" } };
let calls: Array<{ fn: string; turn: Record<string, unknown> }>;
const db = (answers: Record<string, Answer[]>) => ({
  rpc: async (fn: string, a: { p_turn: Record<string, unknown> }) => {
    calls.push({ fn, turn: a.p_turn });
    const r = answers[fn]?.shift() ?? refused;
    if (r === "throws") throw new Error("rede");
    return r;
  },
});
const send = {
  airbnb: (d: unknown, env: Record<string, string>) =>
    dispatchAirbnbAiTurn(
      d,
      {
        convId: ID,
        threadId: "t",
        guestName: null,
        guestContent: "oi",
        propertyId: ID,
        ownerId: ID,
        propertyName: "Casa",
        guestMessageId: ID,
        guestCreatedAt: null,
      },
      env,
    ).then((r) => r === "dispatched"),
  // na fila da equipe: sem disparo não há aviso novo, então `false` é só `false`
  guide_chat: (d: unknown, env: Record<string, string>) =>
    dispatchGuideResume(
      d,
      {
        conversationId: ID,
        messageId: ID,
        prop: { id: ID, name: "Casa", owner_id: ID },
        guestName: null,
        guestMessage: "oi",
        awaitingTeam: true,
      },
      env,
    ),
};
const on = { GUEST_AI_TURN_LANES: "on" };
const fns = () => calls.map((c) => c.fn);

beforeEach(() => {
  calls = [];
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe.each(["airbnb", "guide_chat"] as const)("disparo do turno · %s", (surface) => {
  it.each([{}, { GUEST_AI_TURN_LANES: "off" }, { GUEST_AI_TURN_LANES: "true" }])(
    "chave %o: só o disparo de sempre",
    async (env) => {
      expect(
        await send[surface](
          db({ [OLD]: [{ data: 7, error: null }], [NEW]: [ok] }),
          env as Record<string, string>,
        ),
      ).toBe(true);
      expect(fns()).toEqual([OLD]);
    },
  );

  it("chave ligada: vai para a fila das raias, com o mesmo corpo", async () => {
    await send[surface](db({ [OLD]: [{ data: 7, error: null }] }), {});
    expect(await send[surface](db({ [NEW]: [ok] }), on)).toBe(true);
    expect(fns()).toEqual([OLD, NEW]);
    const [before, after] = calls.map(
      ({ turn: { dispatchedAt, ...t } }) => (expect(dispatchedAt).toBeTruthy(), t),
    );
    expect(after).toEqual(before);
  });

  it.each([
    ["erro", refused],
    ["exceção", "throws"],
    ["resposta vazia", { data: null, error: null }],
  ] as Array<[string, Answer]>)(
    "%s: repete o MESMO pedido uma vez e só então usa o disparo de sempre",
    async (_, bad) => {
      expect(await send[surface](db({ [NEW]: [bad, ok] }), on)).toBe(true);
      expect(fns()).toEqual([NEW, NEW]);
      expect(calls[1]!.turn).toEqual(calls[0]!.turn);
      calls = [];
      expect(
        await send[surface](db({ [NEW]: [bad, bad], [OLD]: [{ data: 7, error: null }] }), on),
      ).toBe(true);
      expect(fns()).toEqual([NEW, NEW, OLD]);
    },
  );
});

it("nenhum caminho aceitou: o guia devolve falso", async () => {
  expect(await send.guide_chat(db({}), on)).toBe(false);
  expect(fns()).toEqual([NEW, NEW, OLD]);
});

it("GUEST_AI_TURN_DISPATCH=off continua desligando tudo", async () => {
  expect(await send.guide_chat(db({ [NEW]: [ok] }), { ...on, GUEST_AI_TURN_DISPATCH: "off" })).toBe(
    false,
  );
  expect(fns()).toEqual([]);
});

it("a chave aceita só o valor exato", () => {
  expect(
    [" ON ", "on", "1", "sim", ""].map((v) => turnLanesEnabled({ GUEST_AI_TURN_LANES: v })),
  ).toEqual([true, true, false, false, false]);
});
