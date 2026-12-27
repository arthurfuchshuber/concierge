/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from "vitest";

/** MENSAGEM REPETIDA (M3.39, A9): na dúvida, a conversa é conferida; nada sai por um segundo caminho. */
const h = vi.hoisted(() => ({
  rows: [] as any[],
  webhooks: [] as any[],
  checkError: null as any,
  sent: [] as string[],
  answers: [] as Array<() => Promise<Response>>,
  reports: [] as any[],
  convUpdates: [] as any[],
  pref: "CONTA" as string | null,
}));

const admin = vi.hoisted(() => ({
  from: (table: string) => {
    let op = "select";
    let patch: any;
    const eqs: Array<[string, any]> = [];
    const hit = () => h.rows.filter((r) => eqs.every(([k, v]) => r[k] === v));
    const b: any = {
      select: () => b,
      insert: (p: any) => ((op = "insert"), (patch = p), b),
      update: (p: any) => ((op = "update"), (patch = p), b),
      eq: (k: string, v: any) => (eqs.push([k, v]), b),
      is: (k: string, v: any) => (eqs.push([k, v]), b),
      in: () => b,
      gte: () => b,
      order: () => b,
      limit: () => b,
      single: () => b,
      maybeSingle: () => b,
      then: (ok: any, no: any) =>
        Promise.resolve()
          .then(() => {
            if (table === "channex_raw_records") {
              const pref = eqs.some(([k, v]) => k === "entity_type" && v === "airbnb_sender_pref");
              if (pref || !eqs.some(([, v]) => v === "webhook:message"))
                return {
                  data: h.pref ? [{ channex_id: "L", payload: { channel_id: h.pref } }] : [],
                  error: null,
                };
              const thread = eqs.find(([k]) => k.includes("message_thread_id"))![1];
              return {
                data: h.webhooks
                  .filter((w) => w.payload.message_thread_id === thread)
                  .map((payload) => ({ payload })),
                error: h.checkError,
              };
            }
            if (table === "property_chat_conversations") {
              if (op === "update") h.convUpdates.push(patch);
              return { data: [{ id: "V" }], error: null };
            }
            if (table !== "property_chat_messages") return { data: null, error: null };
            if (op === "insert") {
              const row = { id: `m${h.rows.length + 1}`, ...patch };
              h.rows.push(row);
              return { data: { id: row.id }, error: null };
            }
            const found = hit();
            if (op === "update") found.forEach((r) => Object.assign(r, patch));
            if (op === "select") return { data: found, error: null };
            return { data: found[0] ? { id: found[0].id } : null, error: null };
          })
          .then(ok, no),
    };
    return b;
  },
}));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: admin }));
vi.mock("@/lib/delivery-failure.server", () => ({
  reportDeliveryFailure: async (_a: any, r: any) => void h.reports.push(r),
}));

import { deliverToAirbnbThread, pauseOnHostMessage } from "@/lib/channex-messages.server";
import { outboxResultFor } from "@/lib/adaptive-lot.server";

type Resend = NonNullable<Parameters<typeof deliverToAirbnbThread>[1]["resend"]>;
const deliver = (over: { senderType?: "ai" | "human"; resend?: Resend } = {}) =>
  deliverToAirbnbThread(admin, {
    conversationId: "V",
    threadId: "T",
    propertyId: "P",
    text: "A senha é 1234",
    senderType: "human",
    ...over,
  });
/** O turno da IA: tem tempo de sobra e a conversa não mudou, salvo o que o teste disser. */
const aiTurn = (over: Partial<Resend> = {}) =>
  deliver({
    senderType: "ai",
    resend: { until: Date.now() + 100_000, allowed: async () => true, ...over },
  });
const arrived = (over: any = {}) => ({
  payload: {
    id: "eco",
    message: "A senha  é 1234 ",
    message_thread_id: "T",
    sender: "property",
    ...over,
  },
});
const answer =
  (status: number, body: any = {}) =>
  async () =>
    new Response(JSON.stringify(body), { status });

beforeEach(() => {
  Object.assign(h, {
    rows: [],
    webhooks: [],
    checkError: null,
    sent: [],
    answers: [],
    reports: [],
    convUpdates: [],
    pref: "CONTA",
  });
  vi.stubEnv("CHANNEX_API_KEY", "teste");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", async (url: string, init?: any) => {
    if (init?.method !== "POST")
      return new Response(
        JSON.stringify({
          data: {
            attributes: { ota_message_thread_id: "9", meta: { listing_id: "L" } },
            relationships: { channel: { data: { id: "ANUNCIO" } } },
          },
        }),
      );
    h.sent.push(url.includes("api_proxy") ? "conta escolhida" : "conta do anúncio");
    return h.answers.shift()!();
  });
});

describe("envio sem resposta confiável", () => {
  it("chegou ao hóspede: fica enviada uma vez só, com o id do aviso", async () => {
    h.answers = [answer(502)];
    h.webhooks = [arrived()];
    expect(await deliver()).toMatchObject({ ok: true, externalId: "eco" });
    expect(h.sent).toEqual(["conta escolhida"]);
    expect(h.rows).toEqual([
      expect.objectContaining({ external_id: "eco", delivery_status: "sent" }),
    ]);
    expect(h.reports).toEqual([]);
  });
  it("resposta da IA que não chegou, conferida duas vezes: sai pela conta do anúncio, o hóspede não fica sem resposta", async () => {
    h.answers = [answer(502), answer(502), answer(200, { data: { id: "ok" } })];
    expect(await aiTurn()).toMatchObject({ ok: true, externalId: "ok" });
    expect(h.sent).toEqual(["conta escolhida", "conta escolhida", "conta do anúncio"]);
    expect(h.rows).toEqual([
      expect.objectContaining({ external_id: "ok", delivery_status: "sent" }),
    ]);
  });
  it("mensagem escrita por pessoa: em dúvida, nunca repete sozinha", async () => {
    h.answers = [answer(502)];
    expect(await deliver()).toMatchObject({ ok: false, failure: "unconfirmed" });
    expect(h.sent).toEqual(["conta escolhida"]);
    expect(h.reports[0]).toMatchObject({ uncertain: true });
  });
  it("sem tempo para outra tentativa dentro do turno: para em dúvida", async () => {
    h.answers = [answer(502)];
    expect(await aiTurn({ until: Date.now() + 10_000 })).toMatchObject({
      ok: false,
      failure: "unconfirmed",
    });
    expect(h.sent).toHaveLength(1);
  });
  it("hóspede escreveu de novo ou há pessoa na conversa: encerra sem repetir, sem alerta de falha, e o lote seguinte abre", async () => {
    h.answers = [answer(502)];
    const seen: unknown[] = [];
    const r = await aiTurn({ allowed: async (own) => (seen.push(own), false) });
    expect(r).toMatchObject({ ok: false, failure: "superseded" });
    expect(outboxResultFor(r)).toBe("failed");
    expect(h.sent).toHaveLength(1);
    expect(seen).toEqual([h.rows[0].id]); // a própria linha não conta como outra resposta
    expect(h.rows[0].delivery_status).toBe("failed");
    expect(h.reports).toEqual([]);
  });
  it("a conversa muda entre a segunda tentativa e a conta do anúncio: a outra conta não envia", async () => {
    h.answers = [answer(502), answer(502)];
    let n = 0;
    expect(await aiTurn({ allowed: async () => ++n < 2 })).toMatchObject({ failure: "superseded" });
    expect(h.sent).toEqual(["conta escolhida", "conta escolhida"]);
  });
  it("conferência fora do ar: não repete nem usa a outra conta, avisa para conferir e o lote segue em dúvida", async () => {
    h.answers = [answer(502)];
    h.checkError = { message: "banco fora" };
    const r = await deliver();
    expect(r).toMatchObject({ ok: false, failure: "unconfirmed" });
    expect(outboxResultFor(r)).toBe("ambiguous");
    expect(h.sent).toHaveLength(1);
    // Nem "enviada" nem "não entregue": o aviso atrasado ainda pode confirmar.
    expect(h.rows).toEqual([expect.objectContaining({ delivery_status: "queued" })]);
    expect(h.reports[0]).toMatchObject({ uncertain: true });
  });
  describe.each([
    ["sem o id", answer(200, { data: {} })],
    ["vazia", async () => new Response("", { status: 200 })],
    ["com null", answer(200, null)],
  ])("conta do anúncio aceita com resposta %s", (_n, accepted) => {
    beforeEach(() => {
      h.pref = null;
      h.answers = [accepted];
    });
    it("a conversa confirma: enviada, com o id do aviso e a linha gravada antes da conferência", async () => {
      let during = 0;
      const w = arrived();
      Object.defineProperty(w.payload, "id", {
        get: () => ((during = h.rows.length), "eco"),
      });
      h.webhooks = [w];
      expect(await deliver()).toMatchObject({ ok: true, externalId: "eco" });
      expect(during).toBe(1);
      expect(h.sent).toEqual(["conta do anúncio"]);
      expect(h.rows).toEqual([
        expect.objectContaining({ external_id: "eco", delivery_status: "sent" }),
      ]);
    });
    it("a conversa não confirma: fica sem confirmação e não repete", async () => {
      const r = await aiTurn();
      expect(r).toMatchObject({ ok: false, failure: "unconfirmed" });
      expect(outboxResultFor(r)).toBe("ambiguous");
      expect(h.sent).toEqual(["conta do anúncio"]);
      expect(h.rows).toEqual([expect.objectContaining({ delivery_status: "queued" })]);
      expect(h.reports[0]).toMatchObject({ uncertain: true });
    });
  });
  it.each([
    ["de outra conversa", { message_thread_id: "OUTRA" }],
    ["do hóspede", { sender: "guest" }],
    ["com outro texto", { message: "Bom dia" }],
  ])("aviso %s não confirma", async (_n, over) => {
    h.pref = null;
    h.answers = [answer(502)];
    h.webhooks = [arrived(over)];
    expect(await deliver()).toMatchObject({ ok: false, failure: "unconfirmed" });
  });
  it("a linha existe antes da conferência, para o aviso não ser lido como anfitrião falando no Airbnb", async () => {
    h.answers = [answer(502)];
    let during = 0;
    const w = arrived();
    Object.defineProperty(w.payload, "id", { get: () => ((during = h.rows.length), "eco") });
    h.webhooks = [w];
    await deliver();
    expect(during).toBe(1);
  });
});

describe("aviso que chega depois", () => {
  const late = (text: string) =>
    pauseOnHostMessage({ threadId: "T", text, messageId: "eco" } as never);
  it("confirma a mensagem em dúvida, sem repetir a fala nem pausar a IA", async () => {
    h.answers = [answer(502)];
    h.checkError = { message: "banco fora" };
    await deliver();
    h.convUpdates = [];
    await late("A senha é 1234");
    expect(h.rows).toEqual([
      expect.objectContaining({ external_id: "eco", delivery_status: "delivered" }),
    ]);
    expect(h.convUpdates).toEqual([]);
  });
  it("fala nova do anfitrião no Airbnb continua pausando a IA", async () => {
    await late("Oi, sou eu");
    expect(h.convUpdates[0]).toMatchObject({ status: "assigned" });
  });
});

describe("caminhos de sempre", () => {
  it("recusa certa da conta escolhida: sai pela conta do anúncio", async () => {
    h.answers = [answer(422), answer(422), answer(422), answer(200, { data: { id: "ok" } })];
    expect(await deliver()).toMatchObject({ ok: true, externalId: "ok" });
    expect(h.sent.at(-1)).toBe("conta do anúncio");
  });
  it("conta do anúncio: queda confere a conversa e nunca repete; recusa certa não fica em dúvida", async () => {
    h.pref = null;
    h.answers = [answer(503)];
    expect(await deliver()).toMatchObject({ ok: false, failure: "unconfirmed" });
    h.answers = [answer(422, { errors: { code: "message_has_prohibited_content" } })];
    expect(await deliver()).toMatchObject({ ok: false, failure: "delivery_failed" });
    expect(h.sent).toEqual(["conta do anúncio", "conta do anúncio"]);
    expect(h.reports.map((r) => [r.uncertain, r.detail.includes("proibido")])).toEqual([
      [true, false],
      [false, true],
    ]);
  });
});
