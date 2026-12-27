/**
 * M7.5.43, lado do painel: o turno do Assistente com a montagem de produção. O `m728-cadeia-real` troca por falsos a
 * lista de imóveis, a documentação, a conta do custo, o orçamento, o plano e a auditoria; aqui eles são os de verdade.
 * Só são falsos o cliente do banco e a rede. Nenhum caso avalia a qualidade da resposta.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedBreaker } from "@/lib/ai-core/router/breaker";
import { assemblyDb, turnRpcs, type Row, type Tables } from "@/lib/guest-ai/__tests__/helpers/montagem-real";

const edge = vi.hoisted(() => ({ client: null as unknown }));
// a fábrica do cliente, e não o módulo do projeto: importado em paralelo, o módulo trocado às vezes volta como o real
vi.mock("@supabase/supabase-js", async (orig) => ({
  ...(await orig<object>()),
  createClient: () => new Proxy({}, { get: (_t, k) => (edge.client as Record<PropertyKey, unknown>)[k] }),
}));
import { runAssistantTurn } from "@/lib/assistant-run.server";

const id = (p: string, n = 1) => `${p}0000000-0000-4000-8000-00000000000${n}`;
const PROP = id("b"), PROP2 = id("b", 2), RES = id("d"), THREAD = id("f");
type Step = { text: string } | { tool: string; args: Row } | { status: number };
type Sent = { url: string; body: Row };

let user = 0;
/** `only`: quem pergunta é uma pessoa da equipe que atende só este imóvel. */
async function ask(message: string, steps: Step[], tables: Tables = {}, rpcs: Parameters<typeof turnRpcs>[0] = {}, only?: string) {
  // cada caso é de uma pessoa nova: a conta de uma pessoa fica guardada por alguns minutos no processo
  const owner = `a0000000-0000-4000-8000-0000000001${String(++user).padStart(2, "0")}`;
  const asker = only ? owner.replace("0001", "0002") : owner;
  const team: Tables = only
    ? {
        account_members: [{ id: "m1", owner_id: owner, member_user_id: asker, role: "member", status: "active", all_properties: false, created_at: "2026-01-01T00:00:00Z" }],
        property_assignments: [{ id: "v1", tenant_id: owner, user_id: asker, property_id: only, status: "active" }],
      }
    : {};
  const own = (over: Row): Row => ({ owner_id: owner, owner_contact_id: null, name: "Studio Um", city: "Foz do Iguaçu", state: "PR", country: "BR", address: "Rua Um, 60 - Centro, Foz do Iguaçu - PR", max_guests: 2, lock_code: "7391", checkin_time: "15:00", checkout_time: "11:00", ...over });
  const db = assemblyDb(
    {
      properties: [own({ id: PROP }), own({ id: PROP2, name: "Studio Dois" })],
      assistant_threads: [{ id: THREAD, user_id: asker }],
      ...team,
      ...tables,
    },
    turnRpcs({ match_ai_system_docs: () => [], search_ai_system_docs_text: () => [], assistant_budget_state: () => [{ limit_usd: 5, elastic_cap_usd: 10, spent_usd: 0 }], has_role: () => false, ...rpcs }),
  );
  edge.client = db.client;
  const sent: Sent[] = [];
  const queue = [...steps];
  vi.stubGlobal("fetch", vi.fn(async (input: unknown, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    const body = JSON.parse(String(init?.body ?? "{}")) as Row;
    if (url.endsWith("/embeddings")) return Response.json({ data: [{ index: 0, embedding: [0.1, 0.2] }], usage: { prompt_tokens: 3, total_tokens: 3 } });
    if (!/\/(chat\/completions|responses)$/.test(url)) return new Response("{}", { status: 503 });
    sent.push({ url, body });
    const step = queue.shift() ?? { text: "fim" };
    if ("status" in step) return new Response("erro", { status: step.status });
    const n = sent.length;
    if (url.endsWith("/chat/completions")) {
      const message = "tool" in step
        ? { content: null, tool_calls: [{ id: `g${n}`, type: "function", function: { name: step.tool, arguments: JSON.stringify(step.args) } }] }
        : { content: step.text };
      return Response.json({ choices: [{ message, finish_reason: "tool" in step ? "tool_calls" : "stop" }], usage: { prompt_tokens: 50, completion_tokens: 5 } });
    }
    const output = "tool" in step
      ? [{ type: "function_call", name: step.tool, call_id: `c${n}`, arguments: JSON.stringify(step.args) }]
      : [{ type: "message", content: [{ type: "output_text", text: step.text }] }];
    return new Response(`data: ${JSON.stringify({ type: "response.completed", response: { output, usage: { input_tokens: 100, output_tokens: 10 } } })}\n\n`);
  }));
  const out = await runAssistantTurn({ supabase: db.client, userId: asker, data: { message, threadId: THREAD } as never });
  await new Promise((ok) => setTimeout(ok, 30));
  const answer = db.tables["assistant_messages"]!.find((m) => m["role"] === "assistant")!;
  return {
    out,
    owner,
    sent,
    gaps: [...db.gaps],
    turn: (answer["meta"] as { turn: Row & { route?: Row } }).turn,
    /** O que as ferramentas devolveram, como o modelo recebeu. */
    seen: ((sent.at(-1)?.body["messages"] ?? []) as Row[]).map((m) => String(m["content"])).join("\n"),
    rpc: (fn: string) => db.calls.filter((c) => c.fn === fn).map((c) => c.args),
    wrote: (table: string) => db.writes.filter((w) => w.table === table).map((w) => w.row),
  };
}

beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "http://banco.teste");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "teste");
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-27T15:00:00.000Z") });
  vi.stubEnv("LOVABLE_API_KEY", "teste");
  for (const k of ["ASSISTANT_AI_CORE", "ASSISTANT_AI_ROUTER", "ASSISTANT_AI_ELASTIC"]) vi.stubEnv(k, "on"); // como em produção
  for (const m of ["info", "log", "warn", "error"] as const) vi.spyOn(console, m).mockImplementation(() => undefined);
  for (const v of ["google", "openai"] as const) sharedBreaker.acquire(v)?.settle("ok");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("IA do painel com a montagem real", () => {
  it("documentação, imóveis da conta, orçamento, custo e rastro entram no turno", async () => {
    const a = await ask("Como cadastro uma limpeza?", [{ text: "Pelo quadro." }], {}, {
      search_ai_system_docs_text: () => [{ doc_key: "d1", kind: "guide", title: "Limpezas", content: "A limpeza nasce no quadro.", source_path: "x", rank: 0.2 }],
    });
    expect(a.out.message.content).toBe("Pelo quadro.");
    expect(a.seen).toContain("A limpeza nasce no quadro.");
    expect(a.rpc("assistant_budget_state")).toEqual([{ p_tenant: a.owner }]);
    expect(a.wrote("assistant_turn_costs")).toMatchObject([{ user_id: a.owner, account_id: a.owner, budget_status: "ok", input_tokens: 50 }]);
    expect(a.rpc("ai_cost_open_attempt").length).toBeGreaterThan(0);
    expect(a.rpc("ai_cost_settle_attempt").length).toBe(a.rpc("ai_cost_open_attempt").length);
    expect(a.turn.route).toMatchObject({ initial: { category: "modelo_decide" } });
    expect(a.gaps).toEqual([]);
  });

  it("orçamento esgotado: o modelo não é chamado", async () => {
    const a = await ask("Oi", [], {}, { assistant_budget_state: () => [{ limit_usd: 1, elastic_cap_usd: 2, spent_usd: 3 }] });
    expect(a.sent).toEqual([]);
    expect(a.wrote("assistant_turn_costs")).toMatchObject([{ cost_basis: "blocked", calculated_cost_usd: 0 }]);
  });

  it("o modelo principal pede o reforço: o outro modelo assume no mesmo turno", async () => {
    const a = await ask("Compare os dois studios", [{ status: 429 }, { text: "Iguais." }]);
    expect(a.out.message.content).toBe("Iguais.");
    expect(new Set(a.sent.map((s) => s.body["model"])).size).toBe(2);
  });

  it("a chegada de hoje traz a situação do imóvel (M7.5.54)", async () => {
    const a = await ask("Quem chega hoje?", [{ tool: "agenda", args: { tipo: "chegadas", periodo: "today" } }, { text: "Um hóspede." }], {
      property_reservations: [
        { id: RES, property_id: PROP, source: "airbnb", status: "confirmed", guest_name: "Pessoa Teste", checkin_date: "2026-12-27", checkout_date: "2026-12-30", created_at: "2026-12-10T10:00:00Z" },
      ],
      tasks: [{ id: "t1", property_id: PROP, category: "maintenance", status: "pending", title: "Trocar torneira", created_at: "2026-12-26T10:00:00Z", due_date: null }],
    });
    expect(a.seen).toMatch(/reparo_pendente.*Trocar torneira/);
  });

  it("o dossiê de um imóvel traz o que vale para as unidades do mesmo endereço (M7.5.51)", async () => {
    const a = await ask("Tem escada no Studio Um?", [{ tool: "consultar_dossie", args: { propertyId: PROP, secoes: null, itens: null, continuar_em: null } }, { text: "Sim." }], {
      guest_ai_learning_entries: [{ id: "l2", property_id: PROP2, status: "approved", category: "vizinhanca", statement: "O prédio tem um lance de escadas", source: "team_instruction", decided_at: "2026-12-20T10:00:00Z" }],
    });
    expect(a.seen).toContain("mesmo_local");
    expect(a.seen).toContain("lance de escadas");
  });

  it("consulta de senha deixa registro de quem viu, sem o valor", async () => {
    const a = await ask("Qual a senha do Studio Um?", [{ tool: "consultar_credenciais_imovel", args: { imovel_id: PROP } }, { text: "Está acima." }]);
    expect(a.seen).toContain("7391");
    expect(a.wrote("audit_logs")).toMatchObject([{ action: "assistant_credentials_viewed", entity_id: PROP, user_id: a.owner }]);
    expect(JSON.stringify(a.wrote("audit_logs"))).not.toContain("7391");
  });

  it("quem atende só um imóvel não alcança o outro", async () => {
    const see = (n: string) => ask("Qual a senha?", [{ tool: "consultar_credenciais_imovel", args: { imovel_id: n } }, { text: "ok" }], {}, {}, PROP);
    expect((await see(PROP)).seen).toContain("7391");
    const a = await see(PROP2);
    expect(a.sent).toHaveLength(2);
    expect(a.seen).not.toContain("7391");
  });
});
