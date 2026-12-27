/**
 * M7.5.19 (P0a), incidente de 24/12/2026 (consulta sem reserva): nenhuma leitura por palavras abre cartão de saída
 * tardia / entrada antecipada sozinha. Guardas no ponto único de execução (`openHumanDecision`) e plano B sem
 * autoridade. Oráculo G1–G20 do parecer do GPT; mutantes em tools/m7519-mutantes.mjs. Dados sintéticos.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { openHumanDecision, type DecisionDb } from "@/lib/guest-ai-decision.server";
import { stayTimeFact } from "@/lib/guest-ai-decision";
import { requestGuestAiReply } from "@/lib/guest-ai/slot.server";

type Rows = Record<string, Array<Record<string, unknown>>>;
function fakeDb(rows: Rows, rpcData: unknown = { result: "opened", id: "d1" }) {
  const calls: Array<{ fn: string; args: Record<string, unknown> }> = [];
  const db: DecisionDb = {
    from(table: string) {
      const filters: Array<[string, unknown]> = [];
      const match = () => (rows[table] ?? []).filter((r) => filters.every(([k, v]) => r[k] === v));
      const q: Record<string, unknown> = {
        select: () => q,
        eq: (k: string, v: unknown) => (filters.push([k, v]), q),
        neq: () => q,
        gte: () => q,
        gt: () => q,
        lte: () => q,
        in: () => q,
        order: () => q,
        limit: () => Promise.resolve({ data: match(), error: null }),
        maybeSingle: () => Promise.resolve({ data: match()[0] ?? null, error: null }),
        then: (res: (v: unknown) => unknown) => Promise.resolve({ data: match(), error: null }).then(res),
      };
      return q;
    },
    rpc(fn, args) {
      calls.push({ fn, args });
      // o banco só recusa por cartão pendente quando ele existe
      if ((rpcData as { result?: string }).result === "pending_exists") rows["guest_ai_human_decisions"] = [{ id: "d0", conversation_id: "c1", kind: args["p_kind"], options: args["p_options"], status: "pending" }];
      return Promise.resolve({ data: rpcData, error: null });
    },
  };
  return { db, calls };
}

const world = (texts: string[], opts: { reservation?: string | null; checkout?: string | null; checkin?: string | null; checkinMax?: string | null } = {}): Rows => {
  const n = texts.length;
  return {
    property_chat_conversations: [{ id: "c1", property_id: "p1", guest_name: "Hóspede Exemplo", reservation_id: opts.reservation === undefined ? "r1" : opts.reservation }],
    properties: [
      { id: "p1", name: "Studio Exemplo", owner_id: "t1", checkout_time: opts.checkout === undefined ? "11:00" : opts.checkout, checkin_time: opts.checkin === undefined ? "15:00" : opts.checkin, checkin_time_max: opts.checkinMax ?? null },
      { id: "p2", name: "Outro", owner_id: "t1", checkout_time: "09:00", checkin_time: "12:00" },
    ],
    property_reservations: [{ id: "r1", property_id: "p2" }], // reserva de OUTRO imóvel: o horário oficial é sempre o da conversa
    property_chat_messages: texts
      .map((content, i) => ({ id: `m${i + 1}`, conversation_id: "c1", content, sender_type: "guest", created_at: `2026-12-24T15:30:${String(10 + i * 5).padStart(2, "0")}Z` }))
      .reverse()
      .concat([{ id: "m0", conversation_id: "c1", content: "Olá", sender_type: "ai", created_at: "2026-12-24T15:00:00Z" }]),
  };
};
const open = (texts: string[], kinds: string[], o: Parameters<typeof world>[1] = {}, rpc?: unknown) => {
  const f = fakeDb(world(texts, o), rpc);
  return openHumanDecision({ conversationId: "c1", triggerMessageId: `m${texts.length}`, formalChangeRequests: kinds, internalQuestion: null }, { db: f.db }).then((r) => ({ r, calls: f.calls }));
};
const noCard = ({ r, calls }: Awaited<ReturnType<typeof open>>) => {
  expect(r).toEqual({ opened: false, code: "not_an_exception" });
  expect(calls.some((c) => c.fn === "guest_ai_decision_open")).toBe(false);
};

describe("P0a · guarda de consulta (sem reserva)", () => {
  it("G1 consulta + 'checkout às 10h?' (oficial 11h) ⇒ não abre", async () => {
    noCard(await open(["Alugando 27 e 28 eu faço o checkout até às 10h da manhã?"], ["late_checkout"], { reservation: null }));
  });
  it("G2 consulta + pedido explícito de saída às 14h ⇒ não abre (sem reserva não há exceção de estadia)", async () => {
    noCard(await open(["Posso sair às 14h?"], ["late_checkout"], { reservation: null }));
    noCard(await open(["Posso chegar às 10h?"], ["early_checkin"], { reservation: null }));
  });
  it("G8 as demais categorias não são tocadas pela guarda de consulta", async () => {
    const { r } = await open(["Queria mudar as datas"], ["other_conditions"], { reservation: null });
    expect(r).toMatchObject({ opened: true, kind: "operational_concession" });
  });
});

describe("P0a · guarda temporal (com reserva)", () => {
  it("G3 saída às 10h (oficial 11h) ⇒ not_an_exception", async () => noCard(await open(["Consigo sair às 10h?"], ["late_checkout"])));
  it("G13 saída exatamente no horário oficial ⇒ not_an_exception", async () => noCard(await open(["Consigo sair às 11h?"], ["late_checkout"])));
  it("G14 entrada exatamente no horário oficial ⇒ not_an_exception", async () => noCard(await open(["Posso chegar às 15h?"], ["early_checkin"])));
  it("G6 chegada às 18h (oficial 15h) não é entrada antecipada", async () => noCard(await open(["Vamos chegar às 18h"], ["early_checkin"])));
  it("G4 saída às 14h ⇒ abre (comportamento atual)", async () => {
    const { r } = await open(["Consigo sair às 14h?"], ["late_checkout"]);
    expect(r).toMatchObject({ opened: true, kind: "late_checkout" });
  });
  it("G7 entrada às 11h (oficial 15h) ⇒ abre", async () => {
    const { r } = await open(["Posso entrar às 11h?"], ["early_checkin"]);
    expect(r).toMatchObject({ opened: true, kind: "early_checkin" });
  });
  it("G5 'posso sair mais tarde?' sem horário ⇒ abre (o modelo vale)", async () => {
    const { r } = await open(["Posso sair mais tarde?"], ["late_checkout"]);
    expect(r).toMatchObject({ opened: true, kind: "late_checkout" });
  });
  it("G16 pedido de flexibilidade de saída com horário ANTES do oficial ⇒ não precisa de liberação (M7.5.54)", async () => {
    const { r } = await open(["Posso sair mais tarde, umas 10h?"], ["late_checkout"]);
    expect(r).toEqual({ opened: false, code: "not_an_exception" });
  });
  it("G15 horário oficial ausente ⇒ nenhum horário inventado; segue como antes", async () => {
    const { r } = await open(["Consigo sair às 10h?"], ["late_checkout"], { checkout: null });
    expect(r).toMatchObject({ opened: true, kind: "late_checkout" });
  });
  it("G17 rajada com pergunta informativa e pedido formal em mensagens distintas ⇒ vale o pedido formal", async () => {
    const { r } = await open(["O check-in é às 15h?", "Consigo sair às 14h?"], ["late_checkout"]);
    expect(r).toMatchObject({ opened: true, kind: "late_checkout" });
  });
  it("G20 os horários oficiais são os do imóvel da conversa, nunca de outro", async () => {
    noCard(await open(["Consigo sair às 10h?"], ["late_checkout"])); // p1 = 11h (p2 seria 09h e abriria)
  });
  it("G21 horário na 1ª mensagem e agradecimento na última (saída) ⇒ not_an_exception", async () => noCard(await open(["Consigo sair às 10h?", "Obrigado"], ["late_checkout"])));
  it("G22 horário na 1ª mensagem e agradecimento na última (entrada) ⇒ not_an_exception", async () => noCard(await open(["Chegamos às 18h", "Obrigado"], ["early_checkin"])));
  it("G23 flexibilidade em OUTRA mensagem não neutraliza a guarda do pedido", async () => noCard(await open(["Talvez eu chegue mais cedo.", "O checkout às 10h está correto?"], ["late_checkout"])));
  it("G21b pedido real na 1ª mensagem e agradecimento na última ⇒ abre (preservado)", async () => {
    const { r } = await open(["Consigo sair às 14h?", "Obrigado"], ["late_checkout"]);
    expect(r).toMatchObject({ opened: true, kind: "late_checkout" });
  });
  it("consulta (reserva nula) + chegada tardia que a IA declarou como outras condições ⇒ segue abrindo (guarda não amplia)", async () => {
    const { r } = await open(["Iremos chegar após as 23"], ["other_conditions"], { reservation: null, checkinMax: "22:00" });
    expect(r).toMatchObject({ opened: true, kind: "operational_concession" });
  });
  it("função pura: horário ausente/inválido nunca conclui", () => {
    const f = (t: string, out: string | null) => stayTimeFact("late_checkout", [t], { officialCheckout: out });
    expect(f("x", "11:00")).toEqual({ time: null, withinOfficial: false });
    expect(f("sair às 10h", null)).toEqual({ time: "10:00", withinOfficial: false });
    expect(f("sair às 11h", "11:00")).toEqual({ time: null, withinOfficial: true });
    expect(f("sair às 11h01", "11:00")).toEqual({ time: "11:01", withinOfficial: false });
  });
});

describe("P0a · plano B (sem modelo)", () => {
  const REQ = { surface: "airbnb" as const, conversationId: "c1", messageId: "m1", expectedOwnerId: "o1" };
  const run = async (texts: string[], reservationId: string | null, checkinMax: string | null = null) => {
    const f = fakeDb(world(texts, { reservation: reservationId, checkinMax }));
    const openDecision = vi.fn((i: Parameters<typeof openHumanDecision>[0]) => openHumanDecision(i, { db: f.db }));
    const r = await requestGuestAiReply(REQ, {
      env: { GUEST_AI_AUTONOMOUS: "on" },
      validate: async () => ({ propertyId: "p1", reservationId }),
      humanActive: async () => false,
      pendingDecision: async () => false,
      loadBurst: async () => texts,
      generate: async () => ({ status: "failed" }),
      openDecision,
    } as never);
    return { r, openDecision, calls: f.calls };
  };
  it("G9 consulta: nunca chama a abertura; encaminha sem cartão", async () => {
    const x = await run(["Eu faço o checkout até às 10h?", "Posso sair às 14h?"], null);
    expect(x.openDecision).not.toHaveBeenCalled();
    expect(x.calls.some((c) => c.fn === "guest_ai_decision_open")).toBe(false);
    expect(x.r).toMatchObject({ reply: "", handoff: true });
  });
  it("G10 com reserva e a leitura oficial confirma ⇒ abre", async () => {
    const x = await run(["Consigo sair às 14h?"], "r1");
    expect(x.openDecision).toHaveBeenCalledWith(expect.objectContaining({ origin: "fallback_lexical" }));
    expect(x.calls.some((c) => c.fn === "guest_ai_decision_open")).toBe(true);
    expect(x.r).toMatchObject({ handoff: true, handoffUrgency: "high" });
  });
  it("G11 com reserva e a leitura oficial NÃO confirma ⇒ não abre", async () => {
    for (const t of ["O check-in é às 15h?", "Qual horário de saída, 10h?", "Vamos chegar às 18h"]) {
      const x = await run([t], "r1");
      expect(x.calls.some((c) => c.fn === "guest_ai_decision_open"), t).toBe(false);
      expect(x.r).toMatchObject({ reply: "", handoff: true });
      expect((x.r as { handoffUrgency?: string }).handoffUrgency).not.toBe("high");
    }
  });
  it("G11b com reserva: 'chegar mais tarde' sem horário, limite do imóvel conhecido ⇒ a leitura oficial não confirma ⇒ não abre", async () => {
    const x = await run(["Vamos chegar mais tarde"], "r1", "22:00");
    expect(x.calls.some((c) => c.fn === "guest_ai_decision_open")).toBe(false);
  });
  it("chegada tardia pelo plano B com reserva segue como antes (concessão)", async () => {
    const x = await run(["Vamos chegar depois das 23h"], "r1");
    expect(x.calls.some((c) => c.fn === "guest_ai_decision_open")).toBe(true);
  });
});

describe("P0a · G18 idempotência preservada", () => {
  it("decisão já aberta ⇒ não duplica (o resultado do banco é repassado)", async () => {
    const { r } = await open(["Consigo sair às 14h?"], ["late_checkout"], {}, { result: "pending_exists" });
    expect(r).toMatchObject({ opened: false, code: "pending_exists" });
  });
});

describe("P0a · G19 ponto único de execução", () => {
  const walk = (d: string): string[] =>
    readdirSync(d).flatMap((n) => {
      const p = path.join(d, n);
      return statSync(p).isDirectory() ? (n === "__tests__" || n === "generated" || n === "node_modules" ? [] : walk(p)) : /\.(ts|tsx)$/.test(n) ? [p] : [];
    });
  it("só guest-ai-decision.server.ts chama a RPC de abertura (openHumanDecision)", () => {
    const root = path.resolve(__dirname, "../..");
    const users = walk(root).filter((f) => readFileSync(f, "utf8").includes("guest_ai_decision_open") && !f.endsWith("integrations/supabase/types.ts"));
    expect(users.map((f) => path.relative(root, f))).toEqual(["lib/guest-ai-decision.server.ts"]);
    const src = readFileSync(path.join(root, "lib/guest-ai-decision.server.ts"), "utf8");
    expect((src.match(/rpc\("guest_ai_decision_open"/g) ?? []).length).toBe(1);
  });
});
