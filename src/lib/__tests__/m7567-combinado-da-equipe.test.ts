/**
 * M7.5.67: o horário que a equipe combina no chat. Banco em memória com as travas reais (um evento por id, um cartão por
 * mensagem, um pendente por conversa). O modelo é falso: NÃO prova o que a IA entende nem o comportamento em produção.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { confirmable, judgeAgreement, latestAgreements, parseAgreements, type AgreementReading, type AgreementSubject } from "@/lib/staff-agreement";
import { hostReadingMessages, readHostSpeech } from "@/lib/host-milestone/reading";
import { evaluateStayAuthorizations } from "@/lib/guest-ai/policy/stay-authorizations";
import { evaluateOpsSignals, staffReleasedEntry } from "@/lib/guest-ai/ops/policy";

type Row = Record<string, any>;
const at = (hhmm: string, day = "2026-12-26") => Date.parse(`${day}T${hhmm}:00-03:00`);
const iso = (ms: number) => new Date(ms).toISOString();
const h = vi.hoisted(() => ({ db: null as any, ops: "live" }));
const chatJson = vi.fn(async (..._: any[]): Promise<{ data: unknown }> => ({ data: null }));
vi.mock("@/integrations/supabase/client.server", () => ({ get supabaseAdmin() { return h.db; } }));
vi.mock("@/lib/llm/gateway.server", () => ({ chatJson }));
vi.mock("@/lib/guest-ai/ops/executor.server", async (o) => ({ ...(await o<object>()), opsMode: () => h.ops }));
const notify = vi.hoisted(() => vi.fn(async () => true));

const { processHostMilestone } = await import("@/lib/host-milestone/host-milestone.server");
const { settleStaffAgreements } = await import("@/lib/staff-agreement-card.server");
const { loadAgreements } = await import("@/lib/staff-agreement-store.server");
const { decideHumanDecision, openHumanDecision, resolvePendingDecisionsOnHumanMessage } = await import("@/lib/guest-ai-decision.server");
const { runDecisionFollowUps } = await import("@/lib/guest-ai-decision-followup.server");

function world() {
  const t: Record<string, Row[]> = {
    properties: [{ id: "p1", owner_id: "t1", name: "Studio", checkin_time: "15:00", checkout_time: "11:00", country: "Brasil", state: "Paraná", city: "Curitiba" }],
    property_chat_conversations: [
      { id: "c1", property_id: "p1", guest_name: "Hóspede Exemplo", guest_session_id: "airbnb:x", reservation_id: "r1", status: "assigned", ai_paused: true, paused_until: null },
      { id: "c2", property_id: "p1", reservation_id: "r2", status: "ai" },
    ],
    property_reservations: [{ id: "r1", property_id: "p1", status: "confirmed", checkin_date: "2026-12-26", checkout_date: "2026-12-29" }],
    property_chat_messages: [],
    guest_ai_human_decisions: [],
    guest_arrival_status: [{ id: "k1", property_id: "p1", reservation_id: "r1", kind: "checkout", status: "pending", late_checkout_time: null, late_checkout_approved_at: null }],
    ai_system_events: [],
  };
  const official = vi.fn();
  const fail = new Set<string>();
  const db = {
    from(table: string) {
      const f: Array<(r: Row) => boolean> = [];
      let order: [string, boolean] | null = null;
      let max = Infinity;
      const run = () => {
        if (fail.has(table)) return { data: null, error: { code: "x" } };
        let rows = (t[table] ??= []).filter((r) => f.every((x) => x(r)));
        if (order) rows = [...rows].sort((a, b) => (a[order![0]] < b[order![0]] ? -1 : 1) * (order![1] ? 1 : -1));
        return { data: rows.slice(0, max).map((r) => ({ ...r })), error: null };
      };
      const q: Row = {
        select: () => q,
        order: (k: string, o?: Row) => ((order = [k, o?.["ascending"] !== false]), q),
        limit: (n: number) => ((max = n), q),
        eq: (k: string, v: unknown) => (f.push((r) => r[k] === v), q),
        neq: (k: string, v: unknown) => (f.push((r) => r[k] !== v), q),
        in: (k: string, v: unknown[]) => (f.push((r) => v.includes(r[k])), q),
        gt: (k: string, v: string) => (f.push((r) => r[k] > v), q),
        gte: (k: string, v: string) => (f.push((r) => r[k] >= v), q),
        lte: (k: string, v: string) => (f.push((r) => r[k] <= v), q),
        insert: async (r: Row) => {
          if (fail.has(`${table}:insert`)) return { error: { code: "x" } };
          if (r["id"] && t[table]!.some((x) => x["id"] === r["id"])) return { error: { code: "23505" } };
          t[table]!.push({ created_at: iso(Date.now()), ...r });
          return { error: null };
        },
        maybeSingle: async () => ({ data: run().data?.[0] ?? null, error: run().error }),
        then: (ok: (v: unknown) => unknown) => Promise.resolve(run()).then(ok),
      };
      return q;
    },
    rpc: async (fn: string, a: Row) => {
      const d = t["guest_ai_human_decisions"]!;
      const row = d.find((r) => r["id"] === a["p_decision_id"]);
      const ok = (data: Row) => ({ data, error: null });
      if (fn === "internal_set_late_checkout") {
        const refused = official(a);
        if (refused) return { data: null, error: { message: refused } };
        Object.assign(t["guest_arrival_status"]![0]!, { late_checkout_time: a["_time"], late_checkout_approved_at: a["_time"] ? iso(Date.now()) : null, late_checkout_by: a["_time"] ? a["_actor"] : null });
        return ok({});
      }
      if (fn === "guest_ai_decision_open") {
        if (d.some((r) => r["trigger_message_id"] === a["p_trigger_message_id"])) return ok({ result: "exists" });
        if (d.some((r) => r["status"] === "pending")) return ok({ result: "pending_exists" });
        d.push({ id: `d${d.length + 1}`, conversation_id: "c1", property_id: "p1", tenant_id: "t1", trigger_message_id: a["p_trigger_message_id"], kind: a["p_kind"], question_text: a["p_question_text"], options: a["p_options"], status: "pending", decided_option_id: null, decided_at: null, created_at: iso(Date.now()) });
        return ok({ result: "opened", id: `d${d.length}` });
      }
      if (fn === "guest_ai_decision_claim") {
        if (row?.["status"] !== "pending") return ok({ result: "already_decided" });
        Object.assign(row!, { status: "decided", decided_option_id: a["p_option_id"], decided_at: iso(Date.now()), decided_by: a["p_actor"] });
        return ok({ result: "claimed", option: row!["options"].find((o: Row) => o["id"] === a["p_option_id"]) });
      }
      if (fn === "guest_ai_decision_expire" && row?.["status"] === "pending") return (row!["status"] = "expired"), ok({ result: "expired" });
      return ok({ result: "marked" });
    },
  };
  h.db = db;
  return { t, db: db as any, official, fail };
}

let w: ReturnType<typeof world>;
let n = 0;
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(at("09:00", "2026-12-28"));
  vi.stubEnv("GUEST_AI_STAFF_AGREEMENT", "on");
  h.ops = "live";
  n = 0;
  w = world();
  chatJson.mockReset();
  notify.mockClear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

const agree = (o: Partial<Row>) => ({ about: "exit", verdict: "granted", time: null, now: false, quote: "", ...o });
/** A equipe escreve, a IA (falsa) lê, e o combinado segue para a operação, na ordem real. */
async function says(text: string, agreements: unknown, o: Row = {}) {
  vi.setSystemTime(Date.now() + 60_000);
  const m = { id: `s${++n}`, conversation_id: "c1", role: "assistant", sender_type: "human", content: text, is_internal_note: false, sender_user_id: null, created_at: iso(Date.now()), ...o };
  w.t["property_chat_messages"]!.push(m);
  chatJson.mockResolvedValue({ data: { milestone: "none", confidence: 0.9, agreements } });
  const code = await processHostMilestone({ conversationId: "c1", hostText: text, automated: false });
  await settleStaffAgreements("c1", { db: w.db, notify });
  return code;
}
const cards = () => w.t["guest_ai_human_decisions"]!;
const now = () => loadAgreements(w.db, { conversationId: "c1", reservationId: "r1" });
async function auth(over: Row = {}) {
  return evaluateStayAuthorizations({
    turn: { propertyId: "p1", reservationId: "r1" }, lookup: "ok", reservation: w.t["property_reservations"]![0] as never, stayReservationIds: ["r1"],
    property: { timezone: "America/Sao_Paulo", checkInTime: "15:00", checkOutTime: "11:00" }, cards: w.t["guest_arrival_status"] as never,
    history: { lookup: "ok", events: [] }, entryDecisions: { lookup: "ok", rows: w.t["guest_ai_human_decisions"]!.filter((d) => d["kind"] === "early_checkin") as never }, agreements: await now(), now: iso(Date.now()), ...over,
  });
}
const tap = (optionId: string, deliver = vi.fn(async () => "x")) => decideHumanDecision({ decisionId: "d1", optionId, userId: "u1" }, { db: w.db, now: () => new Date(), deliver, topic: async () => "answered" });
const EXIT13 = "Oi! Dá pra esticar até 13h, tá bom assim?";
const exit13 = [agree({ time: "13:00", quote: "esticar até 13h" })];

describe("a leitura da IA, conferida por fato", () => {
  const moments = {
    entry_time: { subject: "entry_time" as const, day: "2026-12-26", officialTime: "15:00", timezone: "America/Sao_Paulo" },
    exit_time: { subject: "exit_time" as const, day: "2026-12-29", officialTime: "11:00", timezone: "America/Sao_Paulo" },
  };
  const judge = (subject: AgreementSubject, text: string, o: Partial<AgreementReading> = {}, said = at("10:00")) =>
    judgeAgreement({ subject, verdict: "granted", time: null, now: false, quote: text, ...o }, { text, messageAt: iso(said), reservationActive: true, moments });

  it.each([
    ["entry_time", "pode subir às 13h30", "13:30"],
    ["entry_time", "the room is yours from 1 pm", "13:00"],
    ["exit_time", "fica tranquilo até as 13", "13:00"],
    ["exit_time", "sem pressa, ao meio-dia tá ótimo", "12:00"],
    ["exit_time", "até às 2h da tarde", "14:00"],
  ] as const)("%s em qualquer redação: %s", (subject, text, time) => expect(judge(subject, text, { time })).toMatchObject({ code: null, time }));

  it.each([
    ["horário padrão da entrada", "entry_time", "liberada a partir de 15:00", { time: "15:00" }, "not_beyond_official"],
    ["horário padrão da saída", "exit_time", "saída até 11h", { time: "11:00" }, "not_beyond_official"],
    ["horário que ninguém escreveu", "exit_time", "pode ficar até 13h", { time: "14:00" }, "time_not_written"],
    ["minutos que ninguém escreveu", "exit_time", "pode ficar até 13h", { time: "13:30" }, "time_not_written"],
    ["concessão sem horário", "exit_time", "pode ficar mais um pouco", {}, "time_missing"],
    ["liberado agora não vale para saída", "exit_time", "liberado", { now: true }, "now_not_applicable"],
    ["trecho que não existe", "exit_time", "bom dia", { time: "13:00", quote: "até 13h" }, "quote_not_in_message"],
    ["condição", "exit_time", "até 13h se a limpeza deixar", { verdict: "conditional", time: "13:00" }, "conditional"],
    ["cobrança", "exit_time", "até 13h com meia diária", { verdict: "with_charge", time: "13:00" }, "with_charge"],
    ["recusa", "exit_time", "13h não dá", { verdict: "refused", time: "13:00" }, "refused"],
  ] as const)("%s não vira combinado", (_n, subject, text, o, code) => expect(judge(subject, text, o)).toMatchObject({ code, time: null }));

  it("por extenso, o horário existe mas a conversão é da IA; em algarismo, o código confere", () => {
    expect(judge("exit_time", "ao meio-dia tá ótimo", { time: "12:00" })).toMatchObject({ code: null, worded: true });
    expect(judge("exit_time", "ao meio-dia tá ótimo", { time: "15:00" })).toMatchObject({ code: null, worded: true });
    expect(judge("exit_time", "até 12h tá ótimo", { time: "12:00" })).toMatchObject({ code: null, worded: false });
  });

  it("liberado agora vale da hora da mensagem, só no dia da entrada e antes do oficial", () => {
    expect(judge("entry_time", "pode vir, já está liberado", { now: true }, at("12:40"))).toMatchObject({ code: null, time: "12:40" });
    expect(judge("entry_time", "pode vir, já está liberado", { now: true }, at("12:40", "2026-12-25"))).toMatchObject({ code: "now_not_applicable" });
    expect(judge("entry_time", "pode vir, já está liberado", { now: true }, at("16:00"))).toMatchObject({ code: "not_beyond_official" });
  });

  it("reserva encerrada ou horário oficial ausente: nada", () => {
    const a = { subject: "exit_time" as const, verdict: "granted" as const, time: "13:00", now: false, quote: "até 13h" };
    expect(judgeAgreement(a, { text: "até 13h", messageAt: iso(at("10:00")), reservationActive: false, moments }).code).toBe("reservation_not_active");
    expect(judgeAgreement(a, { text: "até 13h", messageAt: iso(at("10:00")), reservationActive: true, moments: { ...moments, exit_time: { ...moments.exit_time, officialTime: null } } }).code).toBe("official_time_invalid");
  });

  it("fora do formato é falta de leitura, não lista vazia", () => {
    expect(parseAgreements({ agreements: [] })).toEqual([]);
    for (const bad of [null, {}, { agreements: "x" }, { agreements: [{ about: "exit" }] }, { agreements: [agree({ time: "25:00" })] }, { agreements: [agree({}), agree({})] }]) expect(parseAgreements(bad)).toBeNull();
  });
});

describe("uma chamada só", () => {
  const input = { transcript: "", hostText: "x", automated: false, allowed: [], today: "2026-12-26", nowHm: "10:00", checkinDate: null, checkoutDate: null, agreement: { officialCheckin: "15:00", officialCheckout: "11:00" } };
  const said = (verdict: string) => ({ milestone: "none", confidence: 0.9, agreements: [agree({ verdict, time: "13:00", quote: "até 13h" })] });

  it("segunda leitura só na dúvida, e ela não muda um veredito já dado", async () => {
    const sure = vi.fn(async () => said("refused"));
    expect((await readHostSpeech(input, sure)).agreements![0]!.verdict).toBe("refused");
    expect(sure).toHaveBeenCalledTimes(1);
    const doubt = vi.fn().mockResolvedValueOnce(said("doubt")).mockResolvedValueOnce(said("granted"));
    expect((await readHostSpeech(input, doubt)).agreements![0]!.verdict).toBe("granted");
    const lost = vi.fn().mockResolvedValueOnce(said("doubt")).mockRejectedValueOnce(new Error("tempo"));
    expect((await readHostSpeech(input, lost)).agreements![0]!.verdict).toBe("doubt");
  });

  it("sem o combinado, a pergunta à IA é a mesma de antes", () => {
    const { agreement: _a, ...plain } = input;
    const text = hostReadingMessages({ ...plain, allowed: ["checkin_done"] }).map((m) => m.content).join();
    expect(text).not.toMatch(/agreements|Horários oficiais/);
    expect(text).toContain('Responda só JSON: {"milestone":"checkin_done|checkout_done|none","confidence":0..1}.');
  });
});

describe("a IA confirma o que a equipe escreveu", () => {
  it("saída combinada pelo canal: confirma o horário, não mexe no card e pede o registro", async () => {
    await says(EXIT13, exit13);
    expect((await auth()).lateCheckout).toMatchObject({ status: "authorized", time: "13:00", date: "2026-12-29", source: "staff_message" });
    expect((await auth()).credentialManualRelease).toBe("not_released");
    expect(w.official).not.toHaveBeenCalled();
    expect(cards()).toHaveLength(1);
    expect(cards()[0]!["question_text"]).toContain("saída às 13h");
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("vale desde antes do dia da entrada", async () => {
    vi.setSystemTime(at("10:00", "2026-12-24"));
    await says("combinamos às 13h então", [agree({ about: "entry", time: "13:00", quote: "às 13h" })]);
    expect((await auth()).earlyCheckin).toMatchObject({ status: "authorized", time: "13:00", source: "staff_message" });
  });

  it("a baixa de entrada antes do oficial aceita o que a IA leu, e não as palavras", async () => {
    vi.setSystemTime(at("12:30"));
    await says("prontinho, é só subir", [agree({ about: "entry", now: true, quote: "é só subir" })]);
    const history = [{ messageId: "x", speaker: "team", text: "entrada liberada", at: iso(Date.now()) }];
    expect(staffReleasedEntry({ agreements: await now(), history, now: new Date() })).toBe(true);
    expect(staffReleasedEntry({ agreements: { entry_time: null, exit_time: null }, history, now: new Date() })).toBe(false);
    expect(cards()).toHaveLength(0); // já está acontecendo: nada a registrar
  });

  it.each(["refused", "conditional", "with_charge", "doubt"])("fala posterior (%s) tira a confirmação e o cartão", async (verdict) => {
    await says(EXIT13, exit13);
    await says("sobre as 13h, mudou", [agree({ verdict, quote: "mudou" })]);
    expect((await auth()).lateCheckout.status).toBe("not_authorized");
    expect(cards()[0]!["status"]).toBe("expired");
  });

  it("outro assunto não mexe no combinado", async () => {
    await says(EXIT13, exit13);
    await says("a senha do wi-fi está no quadro", []);
    expect((await auth()).lateCheckout.status).toBe("authorized");
  });

  it("resposta da IA ou nota interna depois não é fala da equipe: o combinado continua", async () => {
    await says(EXIT13, exit13);
    for (const o of [{ sender_type: "ai", is_internal_note: false }, { sender_type: "human", is_internal_note: true }])
      w.t["property_chat_messages"]!.push({ id: `x${o.sender_type}`, conversation_id: "c1", role: "assistant", content: "texto", created_at: iso(Date.now() + 1), ...o });
    expect((await auth()).lateCheckout.status).toBe("authorized");
  });

  it("fala nova ainda sem leitura, ou mensagem editada: nada se confirma", async () => {
    await says(EXIT13, exit13);
    w.t["property_chat_messages"]![0]!["content"] = "Dá pra esticar até 12h";
    expect((await auth()).lateCheckout.status).toBe("not_authorized");
    w.t["property_chat_messages"]![0]!["content"] = EXIT13;
    w.t["property_chat_messages"]!.push({ id: "novo", conversation_id: "c1", role: "assistant", sender_type: "human", is_internal_note: false, content: "opa, espera", created_at: iso(Date.now() + 1) });
    expect(confirmable((await now()).exit_time)).toBe(false);
  });

  it("mensagem apagada, reserva trocada ou horário já passado: nada se confirma", async () => {
    await says(EXIT13, exit13);
    expect(await loadAgreements(w.db, { conversationId: "c1", reservationId: "outra" })).toEqual({ entry_time: null, exit_time: null });
    expect((await auth({ now: iso(at("13:30", "2026-12-29")) })).lateCheckout).toEqual({ status: "not_authorized", reason: "expired" });
    w.t["property_chat_messages"] = [];
    expect((await now()).exit_time).toBeNull();
  });

  it("mensagens fora de ordem: vale a hora da fala", () => {
    const item = (time: string) => [{ subject: "exit_time" as const, verdict: "granted" as const, code: null, time, now: false, worded: false }];
    const m = (id: string, ms: number) => ({ id, created_at: iso(ms), sender_user_id: null, textHash: id });
    const r = (id: string, time: string) => ({ messageId: id, reservationId: "r1", textHash: id, templated: false, items: item(time) });
    expect(latestAgreements([m("a", 1), m("b", 2)], [r("b", "13:00"), r("a", "12:00")], "r1").exit_time!.time).toBe("13:00");
  });

  it("hóspede, mensagem automática e nota interna nunca combinam", async () => {
    for (const o of [{ role: "user", sender_type: "guest" }, { sender_type: "system" }, { sender_type: "ai" }, { is_internal_note: true }]) {
      w = world();
      expect(await says(EXIT13, exit13, o)).toBeDefined();
      expect((await now()).exit_time).toBeNull();
      expect(w.t["ai_system_events"]).toHaveLength(0);
    }
  });

  it("sem conseguir ler ou gravar: fica para reler e nada muda", async () => {
    expect(await says(EXIT13, "x")).toBe("agreement_unread");
    expect(w.t["ai_system_events"]!.map((e) => e["event_type"])).toEqual(["guest_ai.host_milestone_unread"]);
    expect((await auth()).lateCheckout.status).toBe("not_authorized");
    w = world();
    w.fail.add("ai_system_events:insert");
    expect(await says(EXIT13, exit13)).toBe("agreement_unread");
    expect(cards()).toHaveLength(0);
  });

  it("reler a mesma fala não duplica leitura, cartão nem aviso", async () => {
    await says(EXIT13, exit13);
    await processHostMilestone({ conversationId: "c1", hostText: EXIT13, automated: false, messageId: "s1" });
    await settleStaffAgreements("c1", { db: w.db, notify });
    expect([w.t["ai_system_events"]!.length, cards().length, notify.mock.calls.length]).toEqual([1, 1, 1]);
  });

  it("o registro guarda códigos e horário, nunca o texto", async () => {
    await says(EXIT13, exit13);
    expect(JSON.stringify(w.t["ai_system_events"])).not.toMatch(/esticar/);
  });
});

describe("o card muda só pela rotina oficial ou por um toque", () => {
  it("com autor, registra em nome dele; recusado pelo banco, pergunta à equipe e a confirmação continua", async () => {
    await says(EXIT13, exit13, { sender_user_id: "ana" });
    expect(w.official).toHaveBeenCalledWith({ _arrival_status_id: "k1", _actor: "ana", _time: "13:00" });
    expect(cards()).toHaveLength(0);
    w = world();
    w.official.mockReturnValue("late_checkout_forbidden");
    await says(EXIT13, exit13, { sender_user_id: "ana" });
    expect(w.t["guest_arrival_status"]![0]!["late_checkout_time"]).toBeNull();
    expect(cards()).toHaveLength(1);
    expect((await auth()).lateCheckout).toMatchObject({ status: "authorized", source: "staff_message" });
  });

  it("o toque registra com o autor do toque e não escreve ao hóspede", async () => {
    await says(EXIT13, exit13);
    const deliver = vi.fn(async () => "x");
    expect(await tap("register", deliver)).toEqual({ ok: true, outcome: "silent" });
    expect(w.official).toHaveBeenCalledWith({ _arrival_status_id: "k1", _actor: "u1", _time: "13:00" });
    expect(deliver).not.toHaveBeenCalled();
    expect(await tap("register", deliver)).toMatchObject({ ok: false, code: "already_decided" });
    expect(w.official).toHaveBeenCalledTimes(1);
  });

  it("'não foi combinado' não registra e tira a confirmação", async () => {
    await says(EXIT13, exit13);
    vi.setSystemTime(Date.now() + 60_000);
    expect(await tap("not_agreed")).toEqual({ ok: true, outcome: "silent" });
    expect(w.official).not.toHaveBeenCalled();
    expect((await auth()).lateCheckout.status).toBe("not_authorized");
  });

  it("card alterado depois do cartão, fala superada ou reserva trocada: o toque não vale", async () => {
    await says(EXIT13, exit13);
    Object.assign(w.t["guest_arrival_status"]![0]!, { late_checkout_time: "12:00", late_checkout_approved_at: iso(Date.now()) });
    expect(await tap("register")).toEqual({ ok: false, code: "no_longer_valid" });
    w = world();
    await says(EXIT13, exit13);
    w.t["property_chat_messages"]!.push({ id: "z", conversation_id: "c1", role: "assistant", sender_type: "human", is_internal_note: false, content: "esquece", created_at: iso(Date.now() + 1) });
    expect(await tap("register")).toEqual({ ok: false, code: "no_longer_valid" });
    w = world();
    await says(EXIT13, exit13);
    w.t["property_chat_conversations"]![0]!["reservation_id"] = "r9";
    expect(await tap("register")).toEqual({ ok: false, code: "no_longer_valid" });
    expect(w.official).not.toHaveBeenCalled();
  });

  it("a equipe repetiu o horário em outra fala: o cartão antigo não vale mais, só o novo", async () => {
    await says(EXIT13, exit13);
    chatJson.mockResolvedValue({ data: { milestone: "none", confidence: 0.9, agreements: exit13 } });
    vi.setSystemTime(Date.now() + 60_000);
    w.t["property_chat_messages"]!.push({ id: "de-novo", conversation_id: "c1", role: "assistant", sender_type: "human", content: "isso, esticar até 13h", is_internal_note: false, sender_user_id: null, created_at: iso(Date.now()) });
    await processHostMilestone({ conversationId: "c1", hostText: "isso, esticar até 13h", automated: false });
    expect(await tap("register")).toEqual({ ok: false, code: "no_longer_valid" });
    await settleStaffAgreements("c1", { db: w.db, notify });
    expect(cards().map((c) => [c["trigger_message_id"], c["status"]])).toEqual([["s1", "expired"], ["de-novo", "pending"]]);
  });

  it("card que a pessoa já ajustou depois da fala não é perguntado de novo", async () => {
    Object.assign(w.t["guest_arrival_status"]![0]!, { late_checkout_time: "12:00", late_checkout_approved_at: iso(Date.now() + 3_600_000) });
    await says(EXIT13, exit13);
    expect(cards()).toHaveLength(0);
  });

  it("texto idêntico na conversa de outra reserva: não confirma, pergunta; o toque registra", async () => {
    w.t["property_chat_messages"]!.push({ id: "o1", conversation_id: "c2", role: "assistant", sender_type: "human", content: EXIT13, is_internal_note: false, created_at: iso(at("09:00")) });
    await says(EXIT13, exit13, { sender_user_id: "ana" });
    expect((await auth()).lateCheckout.status).toBe("not_authorized");
    expect(w.official).not.toHaveBeenCalled();
    expect(cards()[0]!["question_text"]).toContain("parece programada");
    expect(await tap("register")).toEqual({ ok: true, outcome: "silent" });
    expect(w.official).toHaveBeenCalledTimes(1);
  });

  it("outro cartão pendente: a equipe é avisada uma vez, e nada se perde", async () => {
    cards().push({ id: "d0", conversation_id: "c1", property_id: "p1", status: "pending", kind: "general_decision", trigger_message_id: "g", options: [], created_at: iso(Date.now()) });
    await says(EXIT13, exit13);
    await settleStaffAgreements("c1", { db: w.db, notify });
    expect(notify).toHaveBeenCalledTimes(1);
    expect((await auth()).lateCheckout.status).toBe("authorized");
  });

  it("a própria fala não encerra o cartão, o hóspede não recebe retorno dele e a equipe é lembrada", async () => {
    await says(EXIT13, exit13);
    expect(await resolvePendingDecisionsOnHumanMessage("c1", { text: EXIT13 }, { db: w.db, topic: async () => "answered" })).toBe(0);
    Object.assign(w.t["property_chat_conversations"]![0]!, { status: "ai", ai_paused: false });
    const deliver = vi.fn(async () => "x");
    for (const min of [11, 20, 180, 400]) {
      vi.setSystemTime(at("09:01", "2026-12-28") + min * 60_000);
      await runDecisionFollowUps({ db: w.db, now: () => Date.now(), env: { GUEST_AI_AUTONOMOUS: "on" }, notify, deliver, topic: async () => "not_answered", reply: async () => ({ text: "x" }), alert: async () => undefined });
    }
    expect(deliver).not.toHaveBeenCalled();
    expect(notify.mock.calls.length).toBeGreaterThan(1);
  });

  it("o hóspede pede o que já foi combinado: não abre outra decisão", async () => {
    await says(EXIT13, exit13);
    w.t["property_chat_messages"]!.push({ id: "g1", conversation_id: "c1", role: "user", sender_type: "guest", is_internal_note: false, content: "Posso sair às 13h?", created_at: iso(Date.now()) });
    const r = await openHumanDecision({ conversationId: "c1", triggerMessageId: "g1", formalChangeRequests: ["late_checkout"], internalQuestion: null }, { db: w.db, record: async () => undefined, now: () => Date.now() });
    expect(r).toEqual({ opened: false, code: "already_authorized" });
    expect(cards()).toHaveLength(1);
  });
});

const NOON = "sem pressa, ao meio-dia tá ótimo";
const noon = (time: string) => [agree({ time, quote: "ao meio-dia" })];
/** A primeira leitura e, depois, o que a segunda, independente, responde. */
async function saysWorded(first: string, second: unknown) {
  chatJson.mockImplementation(async (_k: any, m: any) => {
    if (!m[0].content.includes('{"time"')) return { data: { milestone: "none", confidence: 0.9, agreements: noon(first) } };
    if (second instanceof Error) throw second;
    return { data: { time: second } };
  });
  vi.setSystemTime(Date.now() + 60_000);
  w.t["property_chat_messages"]!.push({ id: "m1", conversation_id: "c1", role: "assistant", sender_type: "human", content: NOON, is_internal_note: false, sender_user_id: "ana", created_at: iso(Date.now()) });
  await processHostMilestone({ conversationId: "c1", hostText: NOON, automated: false });
  await settleStaffAgreements("c1", { db: w.db, notify });
}
describe("horário por extenso", () => {
  it("as duas leituras dizem o mesmo: confirma, e a segunda não vê a primeira nem o oficial", async () => {
    await saysWorded("12:00", "12:00");
    expect((await auth()).lateCheckout).toMatchObject({ status: "authorized", time: "12:00" });
    expect(chatJson).toHaveBeenCalledTimes(2);
    expect(JSON.stringify((chatJson.mock.calls[1] as unknown[])[1])).not.toMatch(/12:00|11:00/);
  });

  it.each([["12:00"], [null], [new Error("tempo")], ["25h"]])("'ao meio-dia' lido como 15:00 e a segunda leitura dá %s: não confirma, pergunta à equipe", async (second) => {
    await saysWorded("15:00", second);
    expect((await auth()).lateCheckout.status).toBe("not_authorized");
    expect(w.official).not.toHaveBeenCalled();
    expect(cards()[0]!["question_text"]).toContain("por extenso");
    expect(metaRegisters()).toMatchObject({ confirmed: false });
  });

  it("horário em algarismo não gasta outra leitura", async () => {
    await says(EXIT13, exit13);
    expect(chatJson).toHaveBeenCalledTimes(1);
  });
});
const metaRegisters = (n = 0) => cards()[n]!["options"][0]["meta"]["registers"];

const sweep = () => runDecisionFollowUps({ db: w.db, now: () => Date.now(), env: {}, notify, deliver: async () => "x", topic: async () => "not_answered", reply: async () => ({ text: "x" }), alert: async () => undefined });
const occupy = () => cards().push({ id: "d0", conversation_id: "c1", property_id: "p1", status: "pending", kind: "general_decision", trigger_message_id: "g", options: [], created_at: iso(Date.now()) });
describe("a conversa estava ocupada por outro cartão", () => {
  it.each(["decided", "expired"])("quando ele fecha (%s), o registro tem a vez dele, uma vez só", async (status) => {
    occupy();
    await says(EXIT13, exit13);
    await sweep();
    expect(cards()).toHaveLength(1);
    cards()[0]!["status"] = status;
    await sweep();
    expect(cards()[1]).toMatchObject({ trigger_message_id: "s1", status: "pending", kind: "late_checkout" });
    cards()[1]!["status"] = "expired";
    await sweep();
    await sweep();
    expect(cards()).toHaveLength(2);
  });

  it("a equipe mudou de ideia nesse meio-tempo, ou o horário já passou: não abre", async () => {
    occupy();
    await says(EXIT13, exit13);
    await says("esquece as 13h", [agree({ verdict: "refused", quote: "esquece" })]);
    cards()[0]!["status"] = "decided";
    await sweep();
    expect(cards()).toHaveLength(1);
    w = world();
    occupy();
    await says(EXIT13, exit13);
    cards()[0]!["status"] = "decided";
    vi.setSystemTime(at("20:00", "2026-12-30"));
    await sweep();
    expect(cards()).toHaveLength(1);
  });

  it("quem ocupava era o registro da saída: a entrada espera ele fechar", async () => {
    vi.setSystemTime(at("10:00", "2026-12-24"));
    await says(EXIT13, exit13);
    await says("e a entrada pode ser às 13h30", [agree({ about: "entry", time: "13:30", quote: "às 13h30" })]);
    await sweep();
    cards()[0]!["status"] = "decided";
    await sweep();
    expect(cards()[1]).toMatchObject({ trigger_message_id: "s2", kind: "early_checkin", status: "pending" });
  });

  it("outro cartão entra bem na hora da tentativa: a vez continua guardada", async () => {
    occupy();
    await says(EXIT13, exit13);
    cards()[0]!["status"] = "decided";
    const rpc = w.db.rpc;
    w.db.rpc = async (fn: string, a: Row) => (fn === "guest_ai_decision_open" && (w.db.rpc = rpc) && cards().push({ ...cards()[0]!, id: "dx", trigger_message_id: "gx", status: "pending" }), rpc(fn, a));
    await sweep();
    expect(cards()).toHaveLength(2);
    cards()[1]!["status"] = "decided";
    await sweep();
    expect(cards()[2]).toMatchObject({ trigger_message_id: "s1", status: "pending" });
  });

  it("registro oficial recusado não é tentado a cada passada", async () => {
    occupy();
    w.official.mockReturnValue("late_checkout_forbidden");
    await says(EXIT13, exit13, { sender_user_id: "ana" });
    cards()[0]!["status"] = "decided";
    await sweep();
    cards()[1]!["status"] = "expired";
    const calls = w.official.mock.calls.length;
    await sweep();
    expect(w.official).toHaveBeenCalledTimes(calls);
  });

  it("banco fora do ar na hora: a vez não se perde", async () => {
    occupy();
    await says(EXIT13, exit13);
    cards()[0]!["status"] = "decided";
    w.fail.add("properties");
    await sweep();
    w.fail.clear();
    await sweep();
    expect(cards()).toHaveLength(2);
  });

  it("uma fala combina os dois horários: o cartão é da saída, e a equipe também é avisada da entrada", async () => {
    vi.setSystemTime(at("10:00", "2026-12-24"));
    await says("entrada às 13h e saída até 14h, combinado", [agree({ about: "entry", time: "13:00", quote: "entrada às 13h" }), agree({ time: "14:00", quote: "saída até 14h" })]);
    expect(cards()).toHaveLength(1);
    expect(notify.mock.calls.map((c) => (c as any[])[1].reason).join()).toMatch(/Saída às 14h.*Entrada às 13h/);
  });
});

describe("a equipe voltou atrás no chat com a saída já registrada", () => {
  const no = [agree({ verdict: "refused", quote: "não vai dar" })];
  async function registeredThenRefused(o: Row = {}) {
    await says(EXIT13, exit13, { sender_user_id: "ana" });
    expect(w.t["guest_arrival_status"]![0]!["late_checkout_time"]).toBe("13:00");
    w.official.mockClear();
    await says("poxa, não vai dar", no, o);
  }
  const card = () => w.t["guest_arrival_status"]![0]!["late_checkout_time"];

  it.each([[null], ["ana"]])("nunca desfaz sozinho (autor %s): pergunta, e a IA já não confirma", async (sender_user_id) => {
    await registeredThenRefused({ sender_user_id });
    expect(w.official).not.toHaveBeenCalled();
    expect(card()).toBe("13:00");
    expect(cards()[0]!["question_text"]).toContain("voltou atrás");
    expect(metaRegisters()).toMatchObject({ undo: true, confirmed: false });
    expect((await auth()).lateCheckout.status).toBe("not_authorized");
  });

  it("o toque desfaz em nome de quem tocou, sem escrever ao hóspede; reler não abre outro", async () => {
    await registeredThenRefused();
    const deliver = vi.fn(async () => "x");
    vi.setSystemTime(Date.now() + 60_000);
    expect(await tap("undo", deliver)).toEqual({ ok: true, outcome: "silent" });
    expect(w.official).toHaveBeenCalledWith({ _arrival_status_id: "k1", _actor: "u1", _time: null });
    expect(deliver).not.toHaveBeenCalled();
    expect(card()).toBeNull();
    await settleStaffAgreements("c1", { db: w.db, notify });
    expect(cards()).toHaveLength(1);
    expect((await auth()).lateCheckout.status).toBe("not_authorized");
  });

  it("o banco recusou desfazer: a IA continua sem confirmar", async () => {
    await registeredThenRefused();
    w.official.mockReturnValue("late_checkout_forbidden");
    vi.setSystemTime(Date.now() + 60_000);
    expect(await tap("undo")).toEqual({ ok: false, code: "not_authorized" });
    expect((await auth()).lateCheckout.status).toBe("not_authorized");
  });

  it("'manter' preserva o registro e a confirmação", async () => {
    await registeredThenRefused();
    vi.setSystemTime(Date.now() + 60_000);
    expect(await tap("keep")).toEqual({ ok: true, outcome: "silent" });
    expect(card()).toBe("13:00");
    expect((await auth()).lateCheckout).toMatchObject({ status: "authorized", time: "13:00" });
  });

  it("card alterado depois, ou a equipe concedeu de novo: o toque não desfaz", async () => {
    await registeredThenRefused();
    Object.assign(w.t["guest_arrival_status"]![0]!, { late_checkout_time: "12:00", late_checkout_approved_at: iso(Date.now()) });
    expect(await tap("undo")).toEqual({ ok: false, code: "no_longer_valid" });
    w = world();
    await registeredThenRefused();
    await says(EXIT13, exit13);
    expect(cards()[0]!["status"]).toBe("expired");
    expect(card()).toBe("13:00");
  });

  it("o hóspede insiste depois da recusa: não se diz que já está concedido, e o cartão de desfazer fica", async () => {
    await registeredThenRefused();
    w.t["property_chat_messages"]!.push({ id: "g1", conversation_id: "c1", role: "user", sender_type: "guest", is_internal_note: false, content: "Posso sair às 13h?", created_at: iso(Date.now()) });
    const r = await openHumanDecision({ conversationId: "c1", triggerMessageId: "g1", formalChangeRequests: ["late_checkout"], internalQuestion: null }, { db: w.db, record: async () => undefined, now: () => Date.now() });
    expect(r).toMatchObject({ opened: false, code: "pending_exists" });
    expect(cards()).toHaveLength(1);
    expect(cards()[0]!["status"]).toBe("pending");
  });

  it("recusa sem nada registrado não abre cartão", async () => {
    await says("poxa, não vai dar", no);
    expect(cards()).toHaveLength(0);
  });
});

describe("a chave", () => {
  it("nasce desligada: nem lê a mais, nem grava, nem registra, e vale a detecção de antes", async () => {
    vi.stubEnv("GUEST_AI_STAFF_AGREEMENT", "");
    vi.setSystemTime(at("10:00", "2026-12-24"));
    expect(await says(EXIT13, exit13)).toBe("outside_window");
    expect(chatJson).not.toHaveBeenCalled();
    expect([w.t["ai_system_events"]!.length, cards().length]).toEqual([0, 0]);
    expect(staffReleasedEntry({ history: [{ messageId: "x", speaker: "team", text: "entrada liberada", at: iso(Date.now()) }], now: new Date() })).toBe(true);
  });

  it("desligada, o que ficou sem vez não é tentado", async () => {
    w.t["ai_system_events"]!.push({ id: "e", event_type: "guest_ai.staff_agreement_unregistered", entity_id: "s1", conversation_id: "c1", created_at: iso(Date.now()) });
    vi.stubEnv("GUEST_AI_STAFF_AGREEMENT", "");
    await sweep();
    expect(w.t["ai_system_events"]).toHaveLength(1);
  });

  it("em sombra, lê e não mexe na operação", async () => {
    h.ops = "shadow";
    await says(EXIT13, exit13, { sender_user_id: "ana" });
    expect(w.official).not.toHaveBeenCalled();
    expect(cards()).toHaveLength(0);
  });

  it("ligada, a detecção por palavra da saída não roda", () => {
    const base = {
      decision: { hospitalityMilestone: null, milestoneQuote: null, guestEtas: [] }, history: [{ ref: "a", messageId: "a", speaker: "team", text: "pode sair às 13h", at: iso(Date.now()) }], phase: "in_stay", timezone: "America/Sao_Paulo", now: new Date(Date.now() + 1),
      reservation: { id: "r1", status: "confirmed", checkinDate: "2026-12-26", checkoutDate: "2026-12-29" }, conversation: null, cards: { checkin: null, checkout: null }, property: { checkinTime: "15:00", checkinTimeMax: null, checkoutTime: "11:00", checkoutTimeMin: null }, defaultHandoffReason: "",
    } as never as Parameters<typeof evaluateOpsSignals>[0];
    expect(evaluateOpsSignals(base)).toHaveLength(1);
    expect(evaluateOpsSignals({ ...base, agreements: { entry_time: null, exit_time: null } })).toHaveLength(0);
  });
});
