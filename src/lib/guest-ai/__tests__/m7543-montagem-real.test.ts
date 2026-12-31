/**
 * M7.5.43: o que muda o atendimento quando NADA é injetado. Os testes de cada recurso passam a dependência na mão; aqui
 * o turno inteiro roda com a montagem de produção, e um fio solto entre o recurso e o turno aparece. Só são falsos o
 * cliente do banco, o provedor do modelo, o push e a rede. Nenhum caso avalia a qualidade da resposta.
 */
import { decidedNotToWrite } from "@/lib/post-pause-sweep.server";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assemblyDb, turnRpcs, type Row, type Tables } from "./helpers/montagem-real";
import { v6 } from "./helpers/b23-chain";

type Request = { messages: Array<{ role: string; content: unknown }> };
const edge = vi.hoisted(() => ({ client: null as unknown, answers: [] as unknown[], requests: [] as unknown[], push: [] as unknown[], reader: '{"action":"none"}', writing: null as null | (() => void) }));
// a fábrica do cliente, e não o módulo do projeto: importado em paralelo, o módulo trocado às vezes volta como o real
vi.mock("@supabase/supabase-js", async (orig) => ({
  ...(await orig<object>()),
  createClient: () => new Proxy({}, { get: (_t, k) => (edge.client as Record<PropertyKey, unknown>)[k] }),
}));
const isTurn = (r: unknown) => (r as Request).messages.some((m) => String(m.content).includes("<dossies"));
vi.mock("@/lib/guest-ai/llm/providers/lovable-gateway.server", () => ({
  createLovableGatewayProvider: () => ({
    id: "falso",
    complete: async (r: unknown) => {
      edge.requests.push(r);
      const base = { kind: "ok", finishReason: "stop", usage: { inputTokens: 9, outputTokens: 9, totalTokens: 18 }, requestId: "r" };
      // leitores à parte (ocorrência, marcos, presença) não acham nada: aqui só interessa o turno
      if (!isTurn(r)) return { ...base, text: edge.reader };
      edge.writing?.(); // o que acontece no banco enquanto a IA escreve
      const next = edge.answers.length > 1 ? edge.answers.shift() : edge.answers[0];
      const tool = (next as { tool?: string }).tool;
      if (tool) return { ...base, text: "", finishReason: "tool_calls", toolCalls: [{ id: "t1", name: tool, arguments: JSON.stringify((next as { args: unknown }).args) }] };
      return { ...base, text: JSON.stringify(next) };
    },
  }),
}));
vi.mock("@/lib/handoff.server", () => ({
  getPropertyNotifiableUsers: async () => ["u1"],
  sendHandoffPush: async (_db: unknown, o: unknown) => (edge.push.push(o), { sent: 1, failed: 0 }),
}));
import { requestGuestAiReply } from "@/lib/guest-ai/slot.server";
import { generateGuestAiTurn } from "@/lib/guest-ai/turn/generate.server";

const id = (p: string, n = 1) => `${p}0000000-0000-4000-8000-00000000000${n}`;
const CONV = id("c"), MSG = id("e"), PROP = id("b"), OWNER = id("a"), RES = id("d");
const PROP2 = id("b", 2), RES2 = id("d", 2);
const NOW = "2026-12-27T21:00:00.000Z";
const REF = "hist:guest:h1";

const guest = (content: string): Row => ({
  id: MSG, conversation_id: CONV, role: "user", sender_type: "guest", channel: "airbnb", content, is_internal_note: false, created_at: "2026-12-27T20:59:00.000Z",
});
const property = (over: Row = {}): Row => ({
  id: PROP, owner_id: OWNER, name: "Studio Um", city: "Foz do Iguaçu", state: "PR", country: "BR", checkin_time: "15:00", checkout_time: "11:00",
  address: "Rua Um, 60 - Centro, Foz do Iguaçu - PR", lat: -25.5, lng: -54.5, published: true, slug: "um", ...over,
});
const stay = (over: Row = {}): Row => ({
  id: RES, property_id: PROP, source: "airbnb", status: "confirmed", checkin_date: "2026-12-27", checkout_date: "2026-12-30", created_at: "2026-12-10T10:00:00Z", occupancy: { adults: 2 }, ...over,
});
const scene = (content: string, over: Tables = {}): Tables => ({
  properties: [property()],
  property_chat_conversations: [{ id: CONV, property_id: PROP, reservation_id: RES, guest_session_id: "airbnb:t1", guest_name: "Pessoa Teste", status: "ai", ai_paused: false, created_at: "2026-12-20T10:00:00Z", properties: { owner_id: OWNER } }],
  property_chat_messages: [guest(content)],
  property_reservations: [stay()],
  ...over,
});

/** As chaves como estão em produção (evento `guest_ai.version` de 26/12) e a do combinado da equipe, já autorizada. */
const LIVE_KEYS = { GUEST_AI_AUTONOMOUS: "on", GUEST_AI_OPS_MODE: "live", GUEST_AI_LEARNING_EXTRACTOR: "on", GUEST_AI_PRESENCE_MODE: "shadow", GUEST_AI_STAY_CLAIMS: "on", GUEST_AI_STAFF_AGREEMENT: "on" };
async function attend(t: Tables, answers: unknown, o: { env?: Record<string, string>; rpcs?: Parameters<typeof turnRpcs>[0]; forgotten?: true } = {}) {
  for (const [k, v] of Object.entries(LIVE_KEYS)) vi.stubEnv(k, v);
  for (const [k, v] of Object.entries(o.env ?? {})) vi.stubEnv(k, v);
  const db = assemblyDb(t, turnRpcs(o.rpcs));
  Object.assign(edge, { client: db.client, answers: [answers].flat(), requests: [], push: [] });
  const r = await requestGuestAiReply({ surface: "airbnb", conversationId: CONV, messageId: MSG, expectedOwnerId: OWNER, longTurn: true, ...(o.forgotten ? { forgottenQuestion: true as const } : {}) });
  await new Promise((ok) => setTimeout(ok, 60)); // o que corre em segundo plano termina depois da resposta
  const turn = (edge.requests as Request[]).filter(isTurn);
  return {
    r,
    turn,
    data: String(turn[0]?.messages[1]?.content ?? ""),
    gaps: [...db.gaps],
    push: [...edge.push],
    rpc: (fn: string) => db.calls.filter((c) => c.fn === fn).map((c) => c.args),
    events: (type: string) => db.writes.filter((w) => w.table === "ai_system_events" && w.row["event_type"] === type).map((w) => w.row),
    wrote: (table: string) => db.writes.filter((w) => w.table === table).map((w) => w.row),
  };
}
const says = (over: Row = {}) => v6({ reply: "O check-out é até as 11h.", groundedOn: ["ctx:checkout_oficial"], ...over });

beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "http://banco.teste");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "teste");
  edge.reader = '{"action":"none"}';
  edge.writing = null;
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(NOW) });
  for (const m of ["info", "log", "warn"] as const) vi.spyOn(console, m).mockImplementation(() => undefined);
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 503 })));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("o que a IA lê", () => {
  it("o que o sistema sabe do imóvel, do prédio, da casa e da cidade chega ao modelo", async () => {
    const a = await attend(
      scene("Que horas é o check-out?", {
        properties: [property(), property({ id: PROP2, name: "Studio Dois" })],
        property_reservations: [stay(), stay({ id: RES2, checkin_date: "2026-12-24", checkout_date: "2026-12-27" })],
        guest_arrival_status: [{ id: "k1", property_id: PROP, reservation_id: RES2, kind: "checkout", status: "done", cleaning_type: "completa", concluded_at: "2026-12-27T16:00:00Z" }],
        tasks: [{ id: "t1", property_id: PROP, category: "maintenance", status: "pending", title: "Trocar torneira do banheiro", created_at: "2026-12-26T10:00:00Z", due_date: "2026-12-28" }],
        guest_ai_incidents: [{ id: "i1", property_id: PROP, conversation_id: CONV, reservation_id: RES, status: "open", severity: "normal", summary: "Chuveiro frio", opened_at: "2026-12-27T19:00:00Z" }],
        guest_ai_regional_situations: [{ id: "s1", owner_id: OWNER, status: "active", city: "Foz do Iguaçu", kind: "water", neighborhoods: "Centro", ai_text: "Falta de água no Centro", starts_at: "2026-12-27T10:00:00Z", expires_at: null }],
        guest_ai_learning_entries: [
          { id: "l1", property_id: PROP, status: "approved", category: "vizinhanca", statement: "A garagem cabe um carro", source: "team_instruction", decided_at: "2026-12-20T10:00:00Z" },
          { id: "l2", property_id: PROP2, status: "approved", category: "vizinhanca", statement: "O prédio tem um lance de escadas", source: "team_instruction", decided_at: "2026-12-20T10:00:00Z" },
        ],
        city_daily_news: [{ city_key: "foz-do-iguacu", date: "2026-12-27", items: [{ title: "Feira na praça", startDate: "2026-12-28" }] }],
      }),
      says(),
    );
    const fact = (name: string) => a.data.slice(a.data.indexOf(`"id":"${name}"`)).slice(0, 900);
    for (const [name, text] of [
      ["ctx:cuidado_da_casa", '"ultima_limpeza_dia":"2026-12-27"'],
      ["ctx:situacao_agora", "ha_reparo_pendente"],
      ["ctx:ocorrencias_da_estadia", '"registradas":1'],
      ["ctx:complexo", "Studio Dois"],
      ["ctx:mesmo_local", "lance de escadas"],
    ] as const) {
      expect(a.data, name).toContain(`"id":"${name}"`);
      expect(fact(name), name).toContain(text);
    }
    for (const text of ["Chuveiro frio", "Falta de água no Centro", "A garagem cabe um carro", "Feira na praça", '"id":"case:c1"']) expect(a.data).toContain(text);
    expect(a.gaps).toEqual([]);
  });

  it.each([["on", "agrupada", '\nficha {"ref":"principal"'], ["off", "itens", '\n[{"ref":"principal"']])("ficha do imóvel com a chave %s: um formato só no turno inteiro, dito no rastro", async (key, format, mark) => {
    const refused = v6({ reply: "Dá sim, o check-in é a partir das 15h.", intents: ["formal_change_request"], formalChangeRequests: [], groundedOn: [] });
    const a = await attend(scene("Que horas é o check-out?"), [refused, says()], { env: { GUEST_AI_GROUPED_SHEET: key } });
    expect(a.turn).toHaveLength(2);
    for (const r of a.turn) expect(String(r.messages[1]!.content)).toContain(mark);
    expect(a.rpc("guest_ai_record_trace")).toMatchObject([{ p_trace: { blocked_detail: expect.stringContaining(`ficha:${format}, `) } }]);
  });

  it("M7.5.81: o que a vizinha do mesmo endereço diz igual a esta chega ao modelo", async () => {
    const listing = (id: string, n: string) => ({ property_id: id, synced_at: "2026-12-27T03:00:00Z", normalized: { facts: [{ key: "estrutura_imovel", content: "Andar do imóvel: térreo" }, { key: "descricao_0", content: `${n} térreo, completo e a poucos minutos do Paraguai:` }] } });
    const a = await attend(scene("Acima vocês não têm nenhum disponível?", { properties: [property({}), property({ id: PROP2, name: "Studio Dois" })], property_listing_raw_data: [listing(PROP, "Studio Um"), listing(PROP2, "Studio Dois")] }), says());
    const fact = a.data.slice(a.data.indexOf('"id":"ctx:mesmo_local"')).slice(0, 900);
    expect(fact).toContain("Studio Dois térreo, completo");
    expect(fact).toMatch(/iguais_a_esta.*Andar do imóvel: térreo.*Studio Dois/);
  });

  it("M7.5.82: pergunta sobre a opção já enviada é respondida pelo anúncio dela, sem chamar a equipe", async () => {
    const link = "https://www.airbnb.com.br/rooms/1234567890";
    const t = scene("E essa casa que você mandou, tem escada?", {
      properties: [property(), property({ id: PROP2, name: "Casa Dois", address: "Rua Dois, 90", lock_code: "7391" })],
      property_listing_raw_data: [{ property_id: PROP2, airbnb_listing_id: "1234567890", synced_at: "2026-12-27T03:00:00Z", sync_paused_at: null, not_found_at: null, normalized: { facts: [{ key: "aviso_0", content: "É preciso subir uma escada." }, { key: "instrucoes_checkin", content: "ISCA" }] } }],
    });
    t["property_chat_messages"]!.push({ ...guest(`Veja a Casa Dois: ${link}`), id: id("e", 2), role: "assistant", sender_type: "ai", delivery_status: "sent", created_at: "2026-12-27T20:50:00.000Z" });
    const a = await attend(t, [{ tool: "read_listing", args: { link } }, says({ reply: "Sim, é preciso subir uma escada para chegar." })]);
    const result = (a.turn[1]?.messages ?? []).filter((m) => m.role === "tool").map((m) => String(m.content)).join();
    expect(result).toContain("É preciso subir uma escada.");
    expect(result).not.toContain("ISCA");
    expect(a.push).toEqual([]);
    expect(a.gaps).toEqual([]);
  });

  it.each([
    ["a opção que só o calendário trouxe é lida, sem busca nem envio anterior", "1234567890", true],
    ["link que não foi oferecido continua recusado", "9876543210", false],
  ])("M7.5.82: %s", async (_n, room, reads) => {
    const url = (n: string) => `https://www.airbnb.com.br/rooms/${n}`;
    const PROP3 = id("b", 3);
    const listing = (p: string, n: string) => ({ property_id: p, airbnb_listing_id: n, synced_at: "2026-12-27T03:00:00Z", sync_paused_at: null, not_found_at: null, raw_settings: { availability_rule: { default_min_nights: 1 } }, normalized: { facts: [{ key: "aviso_0", content: "É preciso subir uma escada." }] } });
    const t = scene("Dá para ficar mais uma noite?", {
      // a terceira está ocupada na noite pedida: existe na conta, mas o calendário não a oferece
      properties: [property(), property({ id: PROP2, name: "Casa Dois", address: "Rua Dois, 90", airbnb_guest_count: 4, airbnb_listing_url: url("1234567890") }), property({ id: PROP3, name: "Casa Três", address: "Rua Três, 9", airbnb_guest_count: 4, airbnb_listing_url: url("9876543210") })],
      property_reservations: [stay(), ...[PROP, PROP3].map((p, i) => stay({ id: id("d", i + 2), property_id: p, checkin_date: "2026-12-30", checkout_date: "2027-01-02" }))],
      property_listing_raw_data: [listing(PROP2, "1234567890"), listing(PROP3, "9876543210")],
    });
    const a = await attend(t, [{ tool: "read_listing", args: { link: url(room) } }, says()]);
    expect(a.data).toContain("rooms/1234567890");
    expect(a.data).not.toContain("rooms/9876543210");
    const result = (a.turn[1]?.messages ?? []).filter((m) => m.role === "tool").map((m) => String(m.content)).join();
    expect(result.includes("É preciso subir uma escada.")).toBe(reads);
    if (!reads) expect(result).toContain("indisponivel");
  });

  it("na janela, a instrução de entrada chega sem a senha; fora dela, nem a instrução", async () => {
    const t = (checkin: string) =>
      scene("Como faço para entrar?", {
        properties: [property({ lock_code: "7391", lock_label: "porta", gate_instructions: "O portão fica à esquerda da padaria.", access_mode: "code" })],
        property_reservations: [stay({ checkin_date: checkin, checkout_date: "2027-01-05" })],
      });
    const inside = await attend(t("2026-12-27"), says());
    expect(inside.data).toContain("ctx:instrucao_de_entrada");
    expect(inside.data).toContain("à esquerda da padaria");
    expect(JSON.stringify(edge.requests)).not.toContain("7391");
    const before = await attend(t("2026-12-31"), says());
    expect(before.data).not.toContain("à esquerda da padaria");
    expect(JSON.stringify(edge.requests)).not.toContain("7391");
  });
});

describe("o que o turno registra e aciona", () => {
  it("a senha sai pelo marcador, só na entrega", async () => {
    const a = await attend(
      scene("Cheguei no prédio, como entro?", { properties: [property({ lock_code: "7391", lock_label: "porta", access_mode: "code" })] }),
      says({ reply: "Que bom que chegou! [[CREDENCIAIS]]", credentialIntent: "would_deliver", groundedOn: ["ctx:liberacao_credenciais"] }),
    );
    expect(a.r).toMatchObject({ reply: expect.stringContaining("7391"), handoff: false, credentialsDelivered: ["access"] });
    expect(a.rpc("guest_ai_store_turn")[0]).toMatchObject({ p_text: expect.not.stringContaining("7391") });
    // a resposta não registrou a entrada no dia dela: a segunda leitura roda sozinha
    expect(a.events("guest_ai.silent_read_result")).toMatchObject([{ metadata: { mode: "after_reply", outcome: "no_milestone" } }]);
  });

  it("marcas do turno: versão, etapa, rastro e o motivo de nenhum card ter avançado", async () => {
    const a = await attend(scene("Que horas é o check-out?", { property_reservations: [stay({ checkin_date: "2026-12-26" })] }), says());
    expect(a.events("guest_ai.turn_stage")).toHaveLength(1);
    expect(a.rpc("guest_ai_record_trace")).toMatchObject([{ p_trace: { final_kind: "reply", blocked_detail: expect.stringContaining("versao:") } }]);
    expect(a.rpc("guest_ai_ops_record")).toMatchObject([{ p_action: "checkin_done", p_outcome: "refused", p_code: "response_no_signal" }]);
  });

  it("o hóspede confirma que entrou ⇒ a baixa é reservada, gravada no card e concluída", async () => {
    const t = scene("Já entramos no apartamento, tudo certo");
    const a = await attend(t, says({ reply: "Que bom, aproveitem!", groundedOn: [], intents: ["arrival_confirmation"], hospitalityMilestone: { kind: "checkin_confirmed", evidence: [REF] }, milestoneQuote: "Já entramos no apartamento" }));
    expect(a.rpc("guest_ai_ops_claim")).toMatchObject([{ p_action: "checkin_done", p_evidence_message_id: MSG }]);
    expect(t["guest_arrival_status"]).toMatchObject([{ reservation_id: RES, kind: "checkin", status: "done" }]);
    expect(a.rpc("guest_ai_ops_finish")).toMatchObject([{ p_id: "acao-1", p_outcome: "applied" }]);
  });

  it("detalhe menor relatado ⇒ pendência baixa no próximo checkout, sem chamar a equipe", async () => {
    const a = await attend(
      scene("A lâmpada do corredor queimou, mas sem problema"),
      says({ reply: "Obrigado por avisar, vamos trocar.", groundedOn: [], intents: ["problem_report"], deferredMaintenance: { item: "lâmpada do corredor queimada", evidence: [REF], quote: "A lâmpada do corredor queimou" } }),
    );
    expect(a.wrote("tasks")).toMatchObject([{ title: "Verificar no próximo checkout: Lâmpada do corredor queimada", due_date: "2026-12-30", created_by: null }]);
    expect(a.r).toMatchObject({ handoff: false });
    expect(a.events("guest_ai.deferred_maintenance")).toMatchObject([{ metadata: { outcome: "created", stay_phase: "in_stay" } }]);
  });

  it.each([
    ["aberta", null, "Verificar no próximo checkout: Pilhas do controle fracas", true],
    ["concluída", "2026-12-27T18:00:00Z", "Verificar no imóvel: Pilhas do controle fracas", false],
  ])("quem já saiu conta um defeito menor, limpeza %s ⇒ a pendência fica à vista (M7.5.107)", async (_, concluded_at, title, show_in_cleaning) => {
    const a = await attend(
      scene("Já saímos. As pilhas do controle estão fracas", {
        property_reservations: [stay({ checkin_date: "2026-12-24", checkout_date: "2026-12-27" })],
        guest_arrival_status: [{ reservation_id: RES, property_id: PROP, kind: "checkout", status: "done", done_at: "2026-12-27T14:00:00Z", concluded_at }],
      }),
      says({ reply: "Obrigado por avisar. Boa viagem!", groundedOn: [], intents: ["problem_report"], deferredMaintenance: { item: "pilhas do controle fracas", evidence: [REF], quote: "As pilhas do controle estão fracas" } }),
    );
    expect(a.wrote("tasks")).toMatchObject([{ title, show_in_cleaning, due_date: "2026-12-27", priority: "low" }]);
    expect(a.r).toMatchObject({ handoff: false });
    expect(a.events("guest_ai.deferred_maintenance")).toMatchObject([{ metadata: { outcome: "created", stay_phase: "post_checkout" } }]);
  });

  it("pendência declarada fora do formato deixa rastro e a resposta segue (M7.5.107)", async () => {
    const a = await attend(scene("A lâmpada do corredor queimou"), says({ reply: "Obrigado por avisar.", groundedOn: [], intents: ["problem_report"], deferredMaintenance: { item: "lâmpada" } }));
    expect(a.wrote("tasks")).toEqual([]);
    expect(a.r).toMatchObject({ reply: expect.stringContaining("Obrigado") });
    expect(a.events("guest_ai.deferred_maintenance")).toMatchObject([{ metadata: { outcome: "rejected:invalid_signal" } }]);
  });

  it("entrada autônoma sem código, na véspera ⇒ pendência de cadastro à equipe", async () => {
    const a = await attend(
      scene("Que horas é o check-out?", {
        property_reservations: [stay({ checkin_date: "2026-12-28", checkout_date: "2026-12-31" })],
        property_listing_raw_data: [{ property_id: PROP, synced_at: NOW, airbnb_ai_enabled: true, normalized: { host_listing: { raw: { listing: { check_in_option: { category: "keypad" } } } } } }],
      }),
      says(),
    );
    expect(a.wrote("tasks")).toMatchObject([{ title: "Cadastrar o código de acesso antes da chegada", reservation_id: RES }]);
  });

  it("instrução com senha que não está no cadastro é retida, e a equipe é avisada para corrigir", async () => {
    const a = await attend(
      scene("Como faço para entrar?", { properties: [property({ lock_code: "7391", lock_label: "porta", access_mode: "code", lock_instructions: "A senha da porta é 5512." })] }),
      says(),
    );
    expect(a.events("guest_ai.instruction_withheld")).toHaveLength(1);
    expect(a.data).toContain('"id":"ctx:instrucao_de_entrada","valor":{"indisponivel":true}');
    expect(JSON.stringify([edge.requests, a.events("guest_ai.instruction_withheld")])).not.toContain("5512");
  });

  it("consulta externa: a IA chama, o retorno volta ao modelo e o uso fica registrado", async () => {
    const a = await attend(scene("Vai chover amanhã?"), [{ tool: "get_weather_forecast", args: { days: 2 } }, says({ reply: "Não consegui confirmar a previsão agora.", groundedOn: [] })]);
    expect(a.turn.length).toBeGreaterThan(1);
    expect(a.turn[1]!.messages.some((m) => m.role === "tool")).toBe(true);
    expect(a.events("guest_ai.tool_use")).toHaveLength(1);
  });

  it("situação regional citada na resposta conta uma conversa", async () => {
    const a = await attend(
      scene("Estou sem água, sabe de algo?", {
        guest_ai_regional_situations: [{ id: "s1", owner_id: OWNER, status: "active", city: "Foz do Iguaçu", kind: "water", neighborhoods: "Centro", ai_text: "Falta de água no Centro", starts_at: "2026-12-27T10:00:00Z", expires_at: null }],
      }),
      says({ reply: "Há falta de água no Centro.", groundedOn: ["vivo:1"] }),
    );
    expect(a.rpc("guest_ai_regional_record_use")).toEqual([{ p_ids: ["s1"], p_conversation_id: CONV }]);
  });

  it("M7.5.114: a busca confirma o relato ⇒ a situação da região é marcada sozinha", async () => {
    vi.stubEnv("LOVABLE_API_KEY", "teste");
    vi.stubEnv("FIRECRAWL_API_KEY", "teste");
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: { news: [{ title: "Sem energia na cidade", snippet: "Desligamento agora", url: "https://exemplo.org/a", date: "1 hour ago" }] } })));
    edge.reader = '{"estado":"ativa","marcada":null,"kind":"falta de energia","ai_text":"Há um desligamento na região."}';
    const t = scene("Acabou a luz aqui, sabe o que houve?");
    // o falso não faz a junção do banco: a cidade vai na própria linha da conversa
    Object.assign(t["property_chat_conversations"]![0]!, { properties: { owner_id: OWNER, city: "Foz do Iguaçu", address: "Rua Um, 60" } });
    const a = await attend(t, [{ tool: "search_web", args: { query: "falta de energia Foz do Iguacu agora", recency: "dia" } }, says({ reply: "Há um desligamento na região.", groundedOn: [] })]);
    expect(a.wrote("guest_ai_regional_situations")).toEqual([expect.objectContaining({ status: "active", kind: "Falta de energia", city: "Foz do Iguaçu", ai_text: "Fonte externa: Há um desligamento na região." })]);
    expect(a.events("guest_ai.regional_marked")).toHaveLength(1);
  });

  it("pedido de horário ⇒ pergunta com botões e aviso à equipe; a conversa segue com a IA", async () => {
    const a = await attend(
      scene("Posso sair às 14h na quarta?"),
      says({ reply: "Vou confirmar com a equipe e já te digo.", groundedOn: [], formalChangeRequests: ["late_checkout"], intents: ["formal_change_request"], handoff: { needed: true, question: "Hóspede pede sair às 14h", urgency: "normal" } }),
      { rpcs: { guest_ai_decision_open: () => ({ result: "opened", id: "q1" }) } },
    );
    expect(a.rpc("guest_ai_decision_open")).toMatchObject([{ p_kind: "late_checkout" }]);
    expect(a.r).toMatchObject({ handoff: false, reply: expect.stringContaining("equipe") });
    expect(edge.push).toHaveLength(1);
  });

  it("presença em observação: lê e registra, sem mexer no card", async () => {
    const t = scene("O chuveiro daqui é elétrico?");
    const a = await attend(t, says({ groundedOn: [], reply: "Vou te explicar." }), { env: { GUEST_AI_PRESENCE_MODE: "shadow" } });
    expect(a.rpc("guest_ai_presence_record").length).toBeGreaterThan(0);
    expect(t["guest_arrival_status"] ?? []).toEqual([]);
  });
});

describe("o que a equipe escreve", () => {
  const STAFF = id("e", 2);
  const staff = (content: string): Row => ({ id: STAFF, conversation_id: CONV, role: "assistant", sender_type: "human", sender_user_id: OWNER, channel: "airbnb", content, is_internal_note: false, created_at: "2026-12-27T20:30:00.000Z" });
  /** Tudo o que corre fora do turno usa o mesmo banco que o turno vai ler. */
  const world = (t: Tables, rpcs: Parameters<typeof turnRpcs>[0] = {}) => {
    const db = assemblyDb(t, turnRpcs(rpcs));
    edge.client = db.client;
    return db;
  };

  it("horário combinado pela equipe ⇒ lido, guardado e no contexto do próximo turno", async () => {
    vi.stubEnv("GUEST_AI_STAFF_AGREEMENT", "on");
    vi.stubEnv("GUEST_AI_OPS_MODE", "live");
    vi.stubEnv("LOVABLE_API_KEY", "teste");
    const text = "Pode sair até 13h, sem problema";
    const t = scene("Então a saída é que horas mesmo?");
    t["property_chat_messages"]!.unshift(staff(text));
    const reading = { milestone: "none", confidence: 0.9, agreements: [{ about: "exit", verdict: "granted", time: "13:00", now: false, quote: "sair até 13h" }] };
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ choices: [{ message: { content: JSON.stringify(reading) }, finish_reason: "stop" }], usage: { prompt_tokens: 5, completion_tokens: 5 } })));
    world(t);
    const { processHostMilestone } = await import("@/lib/host-milestone/host-milestone.server");
    await processHostMilestone({ conversationId: CONV, hostText: text, automated: false });
    const a = await attend(t, says());
    expect(a.data).toContain('"status":"autorizada_formalmente","data":"2026-12-30","horario":"13:00"');
  });

  it("com uma pessoa atendendo, a IA não escreve, mas lê a entrada e dá a baixa", async () => {
    vi.stubEnv("GUEST_AI_AUTONOMOUS", "on");
    vi.stubEnv("GUEST_AI_OPS_MODE", "live");
    const t = scene("Já entramos no apartamento, tudo certo");
    Object.assign(t["property_chat_conversations"]![0]!, { status: "assigned", ai_paused: true, paused_until: "2026-12-27T21:20:00.000Z" });
    const db = world(t);
    edge.reader = JSON.stringify({ hospitalityMilestone: { kind: "checkin_confirmed", evidence: [REF] }, milestoneQuote: "Já entramos no apartamento" });
    const { readGuestFactsInSilence } = await import("@/lib/guest-silent-facts.server");
    await readGuestFactsInSilence(db.client as never, { surface: "airbnb", conversationId: CONV, messageId: MSG, expectedOwnerId: OWNER });
    // corre em segundo plano, depois do respiro da rajada
    await vi.waitFor(() => expect(db.writes.some((w) => w.row["event_type"] === "guest_ai.silent_read_result")).toBe(true), { timeout: 15_000, interval: 100 });
    expect(t["guest_arrival_status"]).toMatchObject([{ reservation_id: RES, kind: "checkin", status: "done" }]);
    expect(db.calls.some((c) => c.fn === "guest_ai_store_turn")).toBe(false);
  }, 20_000);

  it("o que a equipe ensina no chat ⇒ aprovado e no contexto do próximo turno", async () => {
    vi.stubEnv("GUEST_AI_LEARNING_EXTRACTOR", "on");
    const text = "O ferro de passar fica na prateleira de cima do armário do corredor.";
    const t = scene("Onde fica o ferro?");
    t["property_chat_messages"]!.unshift(staff(text));
    world(t, {
      guest_ai_learning_propose: (p) => {
        t["guest_ai_learning_entries"] = [{ id: "l9", property_id: p["p_property_id"], category: p["p_category"], statement: p["p_statement"], source: p["p_source"], evidence_refs: p["p_evidence_refs"], status: "pending", decided_at: null }];
        return "l9";
      },
    });
    edge.reader = JSON.stringify({ fatos: [{ categoria: "equipamentos", fato: text, temporalidade: "permanente", escopo: "imovel" }] });
    const { learnFromTeamMessage } = await import("@/lib/guest-ai-learning/silent.server");
    await learnFromTeamMessage({ conversationId: CONV, userId: OWNER, content: text });
    const a = await attend(t, says());
    expect(t["guest_ai_learning_entries"]).toMatchObject([{ status: "approved", decided_by: OWNER }]);
    // a frase também está no histórico da conversa: o que prova a ligação é o documento vivo
    expect(a.data.slice(a.data.indexOf("documento_vivo"))).toContain("prateleira de cima");
  });
});

describe("o que entrou em 27/12", () => {
  const turnover = (): Tables => ({
    property_reservations: [stay(), stay({ id: RES2, checkin_date: "2026-12-24", checkout_date: "2026-12-27" })],
    guest_arrival_status: [{ id: "k1", property_id: PROP, reservation_id: RES2, kind: "checkout", status: "pending", done_at: null, concluded_at: null }],
  });
  const card = (t: Tables) => t["guest_arrival_status"]!.find((r) => r["reservation_id"] === RES)!;

  it("entrada reconhecida com a limpeza anterior aberta ⇒ fica em espera, e não se perde", async () => {
    const t = scene("Já entramos no apartamento, tudo certo", turnover());
    const a = await attend(t, says({ reply: "Que bom, aproveitem!", groundedOn: [], intents: ["arrival_confirmation"], hospitalityMilestone: { kind: "checkin_confirmed", evidence: [REF] }, milestoneQuote: "Já entramos no apartamento" }));
    expect(card(t)).toMatchObject({ kind: "checkin", status: "pending", note: expect.stringContaining("Entrada reconhecida pela IA às 18:00 de 27/12/2026") });
    expect(a.rpc("guest_ai_ops_finish")).toMatchObject([{ p_code: "entry_waiting_previous_stay" }]);
  });

  it("resposta falhou e o leitor diz que o acesso não se resolveu ⇒ a espera da IA se desfaz", async () => {
    const t = scene("A porta não abre", turnover());
    t["guest_arrival_status"]!.push({ id: "k2", property_id: PROP, reservation_id: RES, kind: "checkin", status: "pending", done_at: null, note: "Entrada reconhecida pela IA às 17:30 de 27/12/2026 — aguardando a limpeza do imóvel" });
    edge.reader = JSON.stringify({ hospitalityMilestone: null, milestoneAbstain: "access_unresolved" });
    await attend(t, { invalida: true });
    expect(card(t)).toMatchObject({ status: "pending", note: null });
  });

  it("senha cadastrada em palavras, escrita pelo hóspede, não chega ao modelo", async () => {
    const a = await attend(scene("Tentei girassolazul no wifi e nada", { properties: [property({ wifi_ssid: "Casa", wifi_password: "girassolazul" })] }), says());
    expect(JSON.stringify(a.turn)).toContain("no wifi e nada");
    expect(JSON.stringify(a.turn)).not.toContain("girassolazul");
  });

  it("assunto retomado: `atualizar` busca de novo, em vez do resultado guardado", async () => {
    vi.stubEnv("LOVABLE_API_KEY", "teste");
    vi.stubEnv("FIRECRAWL_API_KEY", "teste");
    const web = vi.fn(async (_url: unknown) => Response.json({ data: { web: [{ title: "Obra na avenida", description: "Trânsito lento", url: "https://exemplo.org/a" }] } }));
    vi.stubGlobal("fetch", web);
    const search = (atualizar: boolean) =>
      attend(scene("E o trânsito agora?"), [{ tool: "search_web", args: { query: "transito avenida Foz do Iguacu", recency: "dia", ...(atualizar ? { atualizar } : {}) } }, says({ reply: "Não consegui confirmar.", groundedOn: [] })]);
    const calls = () => web.mock.calls.filter(([u]) => String(u).includes("/v2/search")).length;
    await search(false);
    await search(false);
    expect(calls()).toBe(1);
    const a = await search(true);
    expect(calls()).toBe(2);
    expect(JSON.stringify(a.turn[1]!.messages)).toContain("idade_da_consulta_min");
  });

  it("M7.5.87: a pessoa aceitou o horário ⇒ a IA responde, o cartão sai e só a chave segue com a equipe", async () => {
    const key = "Como a hóspede retira a chave?";
    const card = "Decisão pendente: entrada antecipada";
    for (const [reason, status] of [[card, "ai"], [`${key} • Também em aberto: ${card}`, "needs_human"]] as const) {
      const t = scene("Tranquilo, chegamos às 15h então, obrigada", {
        guest_ai_human_decisions: [{ id: "q1", tenant_id: OWNER, property_id: PROP, conversation_id: CONV, trigger_message_id: "m0", kind: "early_checkin", question_text: "Entrar antes das 15h?", options: [], status: "pending", created_at: "2026-12-27T20:00:00Z" }],
      });
      Object.assign(t["property_chat_conversations"]![0]!, { status: "needs_human", handoff_reason: reason, handoff_urgency: "high", handoff_at: "2026-12-27T20:30:00Z" });
      const reply = "Combinado! Até mais tarde.";
      const a = await attend(
        t,
        [says({ reply, groundedOn: [], intents: ["acknowledgment"], caseRelation: "related" }), says({ reply, groundedOn: [], intents: ["acknowledgment"], caseRelation: "related", requestWithdrawn: { quote: "chegamos às 15h então", rest: null } })],
        { rpcs: { guest_ai_decision_expire: () => ({ result: "expired" }) } },
      );
      expect(a.r, status).toMatchObject({ reply, handoff: false });
      expect(a.rpc("guest_ai_decision_expire")).toEqual([{ p_decision_id: "q1" }]);
      expect(t["property_chat_conversations"]![0], status).toMatchObject({ status, handoff_reason: status === "ai" ? null : key });
      expect(a.events("guest_ai.decision_withdrawn")).toHaveLength(1);
      expect(edge.push).toHaveLength(1);
    }
  });

  it("M7.5.94: a pessoa cobra um problema que a equipe já respondeu ⇒ a IA conta o que a equipe disse", async () => {
    const reply = "A equipe já respondeu aqui em cima: é o disjuntor atrás da porta. Conseguiu ver?";
    const said = "Olá! É só ligar o disjuntor atrás da porta";
    for (const backed of [true, false]) {
      const incident: Row = { id: "i1", tenant_id: OWNER, property_id: PROP, conversation_id: CONV, reservation_id: RES, summary: "Chuveiro sem água quente", severity: "normal", category: null, status: "open", opened_at: "2026-12-27T19:00:05Z", opened_message_id: "m0", resolved_at: null, resolved_by: null };
      const t = scene("E o chuveiro, alguém viu?", {
        property_chat_messages: [
          { ...guest("O chuveiro está sem água quente"), id: "m0", created_at: "2026-12-27T19:00:00.000Z" },
          { ...guest(said), id: "m1", role: "assistant", sender_type: "human", created_at: "2026-12-27T19:10:00.000Z" },
          guest("E o chuveiro, alguém viu?"),
        ],
        guest_ai_incidents: [incident],
      });
      edge.writing = null;
      const a = await attend(t, says({ reply, groundedOn: [], intents: ["informational_query"], caseRelation: "related", teamStatus: { quote: backed ? said : "O técnico já foi", laterIsOther: false, answers: true } }));
      if (backed) {
        expect(a.r).toMatchObject({ reply, handoff: false });
        expect(a.turn).toHaveLength(1);
        expect(incident["status"]).toBe("open");
        expect(a.push).toEqual([]);
      } else expect(a.r?.["reply"]).not.toBe(reply);
      expect(a.gaps).toEqual([]);
    }
  });

  it("M7.5.101: na volta da pausa, cobrança de ocorrência ⇒ silêncio e equipe avisada, sem nova vez; a pergunta que veio junto é respondida", async () => {
    const said = "Vamos verificar e já te falamos.";
    const play = async (output: unknown) => {
      const t = scene("E o chuveiro, alguém viu? E que horas é a saída?", {
        property_chat_messages: [
          { ...guest("O chuveiro está sem água quente"), id: "m0", created_at: "2026-12-27T19:00:00.000Z" },
          { ...guest(said), id: "m1", role: "assistant", sender_type: "human", created_at: "2026-12-27T19:10:00.000Z" },
          guest("E o chuveiro, alguém viu? E que horas é a saída?"),
        ],
        guest_ai_incidents: [{ id: "i1", tenant_id: OWNER, property_id: PROP, conversation_id: CONV, reservation_id: RES, summary: "Chuveiro sem água quente", severity: "normal", category: null, status: "open", opened_at: "2026-12-27T19:00:05Z", opened_message_id: "m0", resolved_at: null, resolved_by: null }],
      });
      edge.writing = null;
      return attend(t, output);
    };
    const progress = await play(says({ reply: "A equipe ficou de verificar o chuveiro.", groundedOn: [], caseRelation: "related", teamStatus: { quote: said, laterIsOther: false, answers: false } }));
    expect(progress.r).toMatchObject({ reply: "", handoff: true });
    const charge = await play(says({ reply: "", strategy: "handoff", groundedOn: [], intents: ["problem_report"], caseRelation: "related", handoff: { needed: true, urgency: "high", question: "A hóspede está cobrando o chuveiro." } }));
    expect(charge.r).toMatchObject({ reply: "", handoff: true });
    expect(charge.turn).toHaveLength(1);
    expect(decidedNotToWrite({ created_at: null, state: "no_suggestion", context_human_in_command: false })).toBe(true);
    const other = await play(says({ reply: "A saída é até as 11h.", caseRelation: "independent" }));
    expect(other.r).toMatchObject({ reply: "A saída é até as 11h.", handoff: false });
  });

  it("M7.5.94: a equipe respondeu uma parte e a IA volta pela pergunta que ficou ⇒ ela lê a fala da equipe e responde o resto", async () => {
    const t = scene("Tem roupa de cama? E que horas é a saída?");
    t["property_chat_messages"]!.push({ ...guest("A saída é até as 11h."), id: id("e", 2), role: "assistant", sender_type: "human", created_at: "2026-12-27T20:59:30.000Z" });
    vi.setSystemTime(new Date("2026-12-27T21:10:00.000Z"));
    const a = await attend(t, says({ reply: "O check-out é até as 11h, e pode sair quando quiser antes disso." }), { forgotten: true });
    expect(a.data).toContain("ctx:pergunta_que_ficou_sem_resposta");
    expect(a.r).toMatchObject({ handoff: false, complete: true });
    expect(a.data).toContain("<ja_enviadas_apos_a_atual");
    expect(a.data).toContain("A saída é até as 11h.");
    expect(a.turn.length).toBeGreaterThan(0);
    expect(a.gaps).toEqual([]);
  });

  describe("M7.5.97: retomada de consulta parada, com a montagem de produção", () => {
    const stopped = () => {
      const t = scene("Tem garagem?");
      Object.assign(t["property_chat_conversations"]![0]!, { reservation_id: null });
      t["property_reservations"] = [];
      t["property_chat_messages"]!.push({ ...guest("Tem sim, uma vaga coberta."), id: id("e", 2), role: "assistant", sender_type: "ai", created_at: "2026-12-27T20:59:30.000Z" });
      return t;
    };
    const again = async (answer: unknown) => {
      for (const [k, v] of Object.entries(LIVE_KEYS)) vi.stubEnv(k, v);
      const db = assemblyDb(stopped(), turnRpcs());
      Object.assign(edge, { client: db.client, answers: [answer], requests: [], push: [] });
      const r = await generateGuestAiTurn(
        { surface: "airbnb", conversationId: CONV, messageId: MSG, expectedOwnerId: OWNER, inquiryFollowUp: { hoursSince: 3 } },
        { longTurn: true, maxTurnCostUsd: 0.3, ops: async () => undefined },
      );
      const turn = (edge.requests as Request[]).filter(isTurn);
      return { r: r as { state?: string; result?: { text: string | null; internalQuestion?: string | null } }, turn, data: String(turn[0]?.messages[1]?.content ?? ""), others: edge.requests.length - turn.length, gaps: [...db.gaps], calls: db.calls.map((c) => c.fn), saved: db.calls.filter((c) => c.fn === "guest_ai_store_turn").map((c) => c.args) };
    };
    it("a IA vê por que voltou e o que ela mesma já respondeu", async () => {
      const a = await again(says({ reply: "Se ajudar a decidir, estou por aqui para o que faltar.", groundedOn: ["ctx:consulta_parada"] }));
      expect(a.data).toContain("ctx:consulta_parada");
      expect(a.data).toContain("<ja_enviadas_apos_a_atual");
      expect(a.data).toContain("Tem sim, uma vaga coberta.");
      expect(a.gaps).toEqual([]);
      expect(a.r).toMatchObject({ status: "stored", state: "available" });
      expect(a.calls.filter((f) => f.startsWith("guest_ai_ops") || f.startsWith("guest_ai_presence"))).toEqual([]);
    });
    it("pergunta à equipe fica só no resultado, nunca na linha que a janela da equipe lê", async () => {
      const reply = "Vou verificar esse ponto e te conto por aqui.";
      const a = await again(
        says({
          reply,
          groundedOn: [],
          intents: ["informational_query"],
          strategy: "answer_and_handoff",
          handoff: { needed: true, question: "Tem berço?", urgency: "normal" },
          commitments: [reply],
          commitmentKinds: ["team_relay"],
        }),
      );
      expect(a.r.result?.internalQuestion).toBe("Tem berço?");
      expect(a.saved).toHaveLength(1);
      expect(a.saved[0]).toMatchObject({ p_internal_question: null });
    });
    it("pode calar mesmo com a pergunta antiga, já respondida, e numa chamada só", async () => {
      const a = await again(v6({ reply: "", strategy: "silence", shouldReply: false, intents: ["informational_query"], groundedOn: [] }));
      expect(a.r).toMatchObject({ status: "stored", state: "no_suggestion" });
      expect(a.turn).toHaveLength(1);
      expect(a.others).toBe(0);
    });
  });

  it("M7.5.94: resposta que só promete retorno não se dá por completa; a consulta à equipe segue", async () => {
    const reply = "Vou verificar esse ponto com a equipe e te conto por aqui.";
    const a = await attend(
      scene("Tem berço para o bebê?"),
      says({
        reply,
        groundedOn: [],
        intents: ["informational_query"],
        strategy: "answer_and_handoff",
        handoff: { needed: true, question: "Tem berço?", urgency: "normal" },
        commitments: [reply],
        commitmentKinds: ["team_relay"],
      }),
      { forgotten: true },
    );
    expect(a.r).not.toHaveProperty("complete");
    expect(a.turn.length).toBeGreaterThan(0);
  });

  it("M7.5.92: o problema que estava com a equipe é encerrado enquanto a IA escreve ⇒ a resposta sai e ninguém é chamado", async () => {
    const reply = "De nada! Qualquer coisa, é só chamar por aqui.";
    for (const closes of [true, false]) {
      const incident: Row = { id: "i1", tenant_id: OWNER, property_id: PROP, conversation_id: CONV, reservation_id: RES, summary: "Chuveiro sem água quente", severity: "normal", category: null, status: "open", opened_at: "2026-12-27T19:00:05Z", opened_message_id: "m0", resolved_at: null, resolved_by: null };
      const t = scene("Voltou a funcionar, obrigado", {
        property_chat_messages: [
          { ...guest("O chuveiro está sem água quente"), id: "m0", created_at: "2026-12-27T19:00:00.000Z" },
          { ...guest("Estamos indo verificar"), id: "m1", role: "assistant", sender_type: "human", created_at: "2026-12-27T19:10:00.000Z" },
          guest("Voltou a funcionar, obrigado"),
        ],
        guest_ai_incidents: [incident],
      });
      if (closes) edge.writing = () => Object.assign(incident, { status: "resolved", resolved_by: "ai", resolved_at: "2026-12-27T20:59:30Z" });
      else edge.writing = null;
      const a = await attend(t, says({ reply, groundedOn: [], intents: ["acknowledgment"], caseRelation: "related" }));
      if (closes) {
        expect(a.r).toMatchObject({ reply, handoff: false });
        expect(a.turn).toHaveLength(1);
        expect(t["property_chat_conversations"]![0]).toMatchObject({ status: "ai" });
        expect(a.push).toEqual([]);
      } else expect(a.r).toMatchObject({ handoff: true });
      expect(a.gaps).toEqual([]);
    }
  });

  describe("M7.5.95: o hóspede pede uma credencial que não está no cadastro", () => {
    const M = "[[CREDENCIAIS]]";
    const PORTA = { lock_code: "7391", lock_label: "porta", access_mode: "code" };
    const ask = (over: Row = {}, checkin = "2026-12-26") =>
      scene("Que horas é o check-out? E qual a senha do Wi-Fi?", { properties: [property(over)], property_reservations: [stay({ checkin_date: checkin, checkout_date: "2027-01-05" })] });
    const delivers = says({ reply: `O check-out é até as 11h. A senha do nosso Wi-Fi é ${M}.`, credentialIntent: "would_deliver", groundedOn: ["ctx:liberacao_credenciais", "ctx:checkout_oficial"] });
    const conducts = says({
      reply: "O check-out é até as 11h. A senha do Wi-Fi eu te passo por aqui assim que tiver.",
      handoff: { needed: true, question: "Qual é a senha do Wi-Fi? O hóspede pediu e ela não está no cadastro.", urgency: "normal" },
    });
    const release = (data: string) => data.slice(data.indexOf('"id":"ctx:liberacao_credenciais"')).split("},{")[0]!;

    for (const [name, over, list] of [
      ["nada cadastrado", {}, "[]"],
      ["só a porta cadastrada", PORTA, '["porta"]'],
    ] as const)
      it(`${name} ⇒ a IA sabe disso, relê uma vez, responde e a equipe recebe o pedido`, async () => {
        const a = await attend(ask(over), [delivers, conducts]);
        expect(release(a.data)).toContain(`"credenciais_liberadas":${list},"lista_completa":true`);
        expect(a.turn).toHaveLength(2);
        expect(JSON.stringify(a.turn[1]!.messages)).toContain("não está cadastrada neste imóvel");
        expect(a.r).toMatchObject({ reply: expect.stringMatching(/11h.*passo por aqui/), handoff: true, handoffReason: expect.stringContaining("senha do Wi-Fi") });
        expect(JSON.stringify(edge.requests)).not.toContain("7391");
      });

    it("a IA já acerta de primeira ⇒ uma geração, resposta ao hóspede e pedido à equipe", async () => {
      const declared = { ...(conducts as Row), commitments: ["passar a senha do Wi-Fi"], commitmentKinds: ["information_followup"] };
      const a = await attend(ask(PORTA), declared);
      expect(a.turn).toHaveLength(1);
      expect(a.r).toMatchObject({ reply: expect.stringContaining("passo por aqui"), handoff: true, handoffReason: expect.stringContaining("senha do Wi-Fi") });
    });

    it("acerta de primeira sem declarar o retorno ⇒ o pedido chega à equipe do mesmo jeito", async () => {
      const a = await attend(ask(PORTA), { ...(conducts as Row), groundedOn: ["ctx:liberacao_credenciais", "ctx:checkout_oficial"] });
      expect(a.turn).toHaveLength(1);
      expect(a.r).toMatchObject({ reply: expect.stringContaining("passo por aqui"), handoff: true, handoffReason: expect.stringContaining("senha do Wi-Fi") });
    });

    it("sem apoio na liberação, com a credencial cadastrada ou antes da liberação ⇒ a dúvida de informação não vai à equipe, como sempre", async () => {
      const info = (question: string, groundedOn: string[]) => says({ handoff: { needed: true, question, urgency: "normal" }, groundedOn });
      const both = ["ctx:liberacao_credenciais", "ctx:checkout_oficial"];
      for (const [t, d] of [
        [ask(PORTA), info("Qual é a voltagem da tomada?", ["ctx:checkout_oficial"])],
        [ask({ ...PORTA, wifi_password: "girassol55" }), info("Qual é a senha do Wi-Fi?", both)],
        [ask({}, "2026-12-31"), info("Qual é a senha do Wi-Fi?", both)],
      ] as const)
        expect((await attend(t, d)).r).toMatchObject({ reply: "O check-out é até as 11h.", handoff: false });
    });

    it("a IA insiste, só cala ou não leva o pedido ⇒ nada inventado sai e a equipe é chamada com urgência alta, como sempre", async () => {
      for (const second of [delivers, v6({ strategy: "silence", shouldReply: false, reply: "", groundedOn: [] }), says()]) {
        const a = await attend(ask(), [delivers, second]);
        expect(a.r).toMatchObject({ reply: "", handoff: true, handoffUrgency: "high", credentialPending: { requested: ["wifi"] } });
      }
    });

    it("Wi-Fi cadastrado ⇒ entregue de primeira", async () => {
      const a = await attend(ask({ wifi_ssid: "casa", wifi_password: "girassol55" }), delivers);
      expect(a.turn).toHaveLength(1);
      expect(a.r).toMatchObject({ reply: expect.stringContaining("girassol55"), handoff: false });
      expect(JSON.stringify(edge.requests)).not.toContain("girassol55");
    });

    it("antes da liberação, nada diz o que há ou falta no cadastro", async () => {
      const a = await attend(ask({}, "2026-12-31"), says());
      expect(release(a.data)).not.toMatch(/credenciais_liberadas|lista_completa/);
    });
  });

  it("saída tardia com outro hóspede entrando no dia ⇒ não abre pergunta com botões", async () => {
    const a = await attend(
      scene("Posso sair às 14h na quarta?", { property_reservations: [stay(), stay({ id: RES2, checkin_date: "2026-12-30", checkout_date: "2027-01-02" })] }),
      says({ reply: "Vou confirmar com a equipe e já te digo.", groundedOn: [], formalChangeRequests: ["late_checkout"], intents: ["formal_change_request"], handoff: { needed: true, question: "Hóspede pede sair às 14h", urgency: "normal" } }),
    );
    expect(a.rpc("guest_ai_decision_open")).toEqual([]);
    expect(a.r).toMatchObject({ handoff: true, handoffReason: expect.stringContaining("entrada de outro hóspede no mesmo dia") });
  });
});

it("ligação que só existe sem dependência injetada precisa de um caso aqui", () => {
  // estas partes se desligam quando um teste injeta o `store` ou as `ops`: só a montagem real mostra se funcionam
  const src = readFileSync("src/lib/guest-ai/turn/generate.server.ts", "utf8");
  const wired = [...src.matchAll(/deps\.(\w+)\s*\?\?\s*\(deps\.(?:store|ops)\s*\? null|deps\.(\w+)\s*\?\?\s*\(async \(\w+\) => \(deps\.ops \? undefined/g)].map((m) => m[1] ?? m[2]).sort();
  expect(wired).toEqual(["accessSetup", "deferredMaintenance", "entryAccessEvent", "entryReread", "opsNoAdvance", "presenceShadow", "recordStage", "recordToolUse", "recordTrace", "regionalFromSearch", "regionalUse", "undoEntryHold"]);
});
