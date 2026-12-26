import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assemblyDb, turnRpcs, type Row, type Tables } from "./helpers/montagem-real";
import { v6 } from "./helpers/b23-chain";

const edge = vi.hoisted(() => ({ client: null as unknown, answers: [] as unknown[], requests: [] as unknown[] }));
vi.mock("@/integrations/supabase/client.server", () => ({
  get supabaseAdmin() {
    return edge.client;
  },
}));
vi.mock("@/lib/guest-ai/llm/providers/lovable-gateway.server", () => ({
  createLovableGatewayProvider: () => ({
    id: "falso",
    complete: async (r: unknown) => {
      edge.requests.push(r);
      if (JSON.stringify(r).includes("acompanha a conversa central")) return { kind: "ok", text: "{\"action\":\"none\"}", finishReason: "stop", usage: null, requestId: "r" };
      const next = edge.answers.length > 1 ? edge.answers.shift() : edge.answers[0];
      return { kind: "ok", text: JSON.stringify(next), finishReason: "stop", usage: { inputTokens: 9, outputTokens: 9, totalTokens: 18 }, requestId: "r" };
    },
  }),
}));
import { requestGuestAiReply } from "@/lib/guest-ai/slot.server";

const id = (p: string, n = 1) => `${p}0000000-0000-4000-8000-00000000000${n}`;
const CONV = id("c"), MSG = id("e"), PROP = id("b"), OWNER = id("a"), RES = id("d");
const NOW = "2026-12-27T21:00:00.000Z";
const guestMsg = (over: Row = {}): Row => ({ id: MSG, conversation_id: CONV, role: "user", sender_type: "guest", channel: "airbnb", content: "Que horas é o check-out?", is_internal_note: false, created_at: "2026-12-27T20:59:00.000Z", ...over });
const tables = (over: Tables = {}): Tables => ({
  properties: [{ id: PROP, owner_id: OWNER, name: "Studio Um", city: "Foz do Iguaçu", state: "PR", country: "BR", checkin_time: "15:00", checkout_time: "11:00", address: "Rua Um, 60", lat: -25.5, lng: -54.5, published: true, slug: "um" }],
  property_chat_conversations: [{ id: CONV, property_id: PROP, reservation_id: RES, guest_session_id: "airbnb:t1", guest_name: "Pessoa Teste", status: "ai", ai_paused: false, created_at: "2026-12-20T10:00:00Z", properties: { owner_id: OWNER } }],
  property_chat_messages: [guestMsg()],
  property_reservations: [{ id: RES, property_id: PROP, source: "airbnb", status: "confirmed", checkin_date: "2026-12-27", checkout_date: "2026-12-30", created_at: "2026-12-10T10:00:00Z", occupancy: { adults: 2 } }],
  ...over,
});
const PROP2 = id("b", 2), RES2 = id("d", 2);
async function run(t: Tables, answer: unknown, env: Record<string, string> = {}) {
  vi.stubEnv("GUEST_AI_AUTONOMOUS", "on");
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  const db = assemblyDb(t, turnRpcs());
  edge.client = db.client; edge.answers = [answer].flat(); edge.requests = [];
  const r = await requestGuestAiReply({ surface: "airbnb", conversationId: CONV, messageId: MSG, expectedOwnerId: OWNER, longTurn: true });
  await new Promise((ok) => setTimeout(ok, 60));
  const prompt = ((edge.requests.find((q) => JSON.stringify(q).includes("<dossies")) as { messages?: Array<{ content: unknown }> })?.messages ?? []).map((m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content)));
  const events = db.writes.filter((w) => w.table === "ai_system_events").map((w) => w.row);
  return { r, ...db, data: prompt[1] ?? "", events };
}
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"], now: new Date(NOW) }); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });
const reply = (over: Row = {}) => v6({ reply: "O check-out é até as 11h.", groundedOn: ["ctx:checkout_oficial"], ...over });
const show = (a: Awaited<ReturnType<typeof run>>) => {
  console.log("R", JSON.stringify(a.r)); console.log("GAPS", [...a.gaps].join(" ")); console.log("RPC", a.calls.filter((c) => !c.fn.startsWith("ai_cost")).map((c) => c.fn + " " + JSON.stringify(c.args).slice(0, 900)).join("\n"));
  console.log("EV", a.events.map((e) => e.event_type + " " + JSON.stringify(e.metadata).slice(0, 300)).join("\n")); console.log("W", JSON.stringify(a.writes.filter((w) => w.table !== "ai_system_events")).slice(0, 2500)); console.log("N", edge.requests.length);
};
describe("dump", () => {
  it("contexto", async () => {
    const base = tables();
    base.properties![0]!.address = "Rua Um, 60 - Centro, Foz do Iguaçu - PR";
    base.properties!.push({ ...base.properties![0]!, id: PROP2, name: "Studio Dois" });
    const a = await run({ ...base,
      property_reservations: [...base.property_reservations!, { id: RES2, property_id: PROP, source: "airbnb", status: "confirmed", checkin_date: "2026-12-24", checkout_date: "2026-12-27" }],
      guest_arrival_status: [{ id: "k1", property_id: PROP, reservation_id: RES2, kind: "checkout", status: "done", cleaning_type: "completa", concluded_at: "2026-12-27T16:00:00Z" }],
      tasks: [{ id: "t1", property_id: PROP, category: "maintenance", status: "pending", title: "Trocar torneira do banheiro", created_at: "2026-12-26T10:00:00Z", due_date: "2026-12-28" }],
      guest_ai_incidents: [{ id: "i1", property_id: PROP, conversation_id: CONV, reservation_id: RES, status: "open", kind: "maintenance", severity: "normal", summary: "Chuveiro frio", opened_at: "2026-12-27T19:00:00Z" }],
      guest_ai_regional_situations: [{ id: "s1", owner_id: OWNER, status: "active", city: "Foz do Iguaçu", kind: "water", neighborhoods: "Centro", ai_text: "Falta de água no Centro", starts_at: "2026-12-27T10:00:00Z", expires_at: null }],
      guest_ai_learning_entries: [{ id: "l1", property_id: PROP2, status: "approved", category: "acesso", statement: "O prédio tem um lance de escadas", source: "team", decided_at: "2026-12-20T10:00:00Z" }, { id: "l2", property_id: PROP, status: "approved", category: "acesso", statement: "A garagem cabe um carro", source: "team", decided_at: "2026-12-20T10:00:00Z" }],
      city_daily_news: [{ city_key: "foz do iguacu", date: "2026-12-27", items: [{ title: "Feira na praça", date: "2026-12-28" }] }],
    }, reply({ groundedOn: ["ctx:checkout_oficial", "vivo:1"] }), { GUEST_AI_OPS_MODE: "live" });
    show(a); console.log(a.data);
  });
  it("chegada e senha", async () => {
    const base = tables({ property_chat_messages: [guestMsg({ content: "Cheguei no prédio, como entro?" })] });
    Object.assign(base.properties![0]!, { lock_code: "7391", lock_label: "porta", wifi_password: "SenhaWifi1", access_mode: "pin", lock_instructions: "Digite 7391 no teclado", gate_instructions: "O portão fica à esquerda." });
    const a = await run(base, reply({ reply: "Que bom que chegou! [[CREDENCIAIS]]", credentialIntent: "would_deliver", groundedOn: ["ctx:liberacao_credenciais"] }), { GUEST_AI_OPS_MODE: "live" });
    show(a); console.log(a.data.match(/.{0,300}instru[cç].{0,400}/)?.[0]);
  });
  it("pedido", async () => {
    const base = tables({ property_chat_messages: [guestMsg({ content: "Posso sair às 14h na quarta?" })] });
    const a = await run(base, reply({ reply: "Vou confirmar com a equipe e já te digo.", formalChangeRequests: ["late_checkout"], intents: ["exception_request"], handoff: { needed: true, question: "Hóspede pede sair às 14h", urgency: "normal" } }), { GUEST_AI_OPS_MODE: "live" });
    show(a);
  });
});
