/**
 * M7.5.54, etapa 2 — a equipe decide pelos botões e a IA segue conduzindo. Banco em memória com as travas reais: uma decisão
 * pendente por conversa, um só vencedor no toque e id de evento único. Modelos falsos; dados sintéticos. NÃO prova o que o
 * modelo escreve nem o comportamento em produção. Mutantes em tools/m7554b-mutantes.mjs.
 */
import { describe, expect, it, vi } from "vitest";
import { cardValidity, decideHumanDecision, openHumanDecision, withdrawPendingDecision, type DecisionDb } from "@/lib/guest-ai-decision.server";
import { OPEN_PROBLEM_SEPARATOR } from "@/lib/handoff-alert";
import { runDecisionFollowUps, type FollowUpDeps } from "@/lib/guest-ai-decision-followup.server";
import { decidedFact, fallbackDecisionReply, generateWaitingReply, buildWaitingReplyPrompt, type DecisionReplyInput } from "@/lib/guest-ai-decision-reply.server";
import { checkRequestedEarlyCheckin, evaluateStayAuthorizations } from "@/lib/guest-ai/policy/stay-authorizations";
import { resolvePropertyTimezone } from "@/lib/guest-ai/policy/timezone-source";
import { evaluateTeamTopic } from "@/lib/guest-ai/policy/team-topic";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import { requestGuestAiReply } from "@/lib/guest-ai/slot.server";
import { grantedTime, nextFollowUp, parseTeamDecision, returnTiming, stayEndsAt } from "@/lib/team-decision";
import { parseDecision } from "@/lib/guest-ai/orchestrator/decision";
import { checkReplyAgainstDecision } from "@/lib/guest-ai/validation/commitment-text";
import { v6 } from "@/lib/guest-ai/__tests__/helpers/b23-chain";
import type { OpenCase } from "@/lib/guest-ai/types";

type Row = Record<string, any>;
const at = (hhmm: string, day = "2026-12-26") => Date.parse(`${day}T${hhmm}:00-03:00`);
const iso = (ms: number) => new Date(ms).toISOString();

function world(over: { reservation?: Row; conversation?: Row; property?: Row; others?: Row[]; guest?: string } = {}) {
  const t: Record<string, Row[]> = {
    properties: [{ id: "p1", owner_id: "t1", name: "Studio", checkin_time: "15:00", checkout_time: "11:00", checkin_time_max: null, country: "Brasil", state: "Paraná", lock_code: "4471", ...over.property }],
    property_chat_conversations: [{ id: "c1", property_id: "p1", guest_name: "Hóspede Exemplo", guest_session_id: "guest-1", reservation_id: "r1", status: "ai", ai_paused: false, paused_until: null, ...over.conversation }],
    property_reservations: [{ id: "r1", property_id: "p1", status: "confirmed", checkin_date: "2026-12-26", checkout_date: "2026-12-29", ...over.reservation }, ...(over.others ?? [])],
    property_chat_messages: [{ id: "m1", conversation_id: "c1", content: over.guest ?? "Consigo entrar mais cedo?", role: "user", sender_type: "guest", is_internal_note: false, created_at: iso(at("11:59")) }],
    guest_ai_human_decisions: [],
    guest_arrival_status: [{ id: "k1", reservation_id: "r1", kind: "checkout", late_checkout_time: null }],
    ai_system_events: [],
  };
  const clock = { ms: at("12:00") };
  const rpcs: Array<{ fn: string; args: Row }> = [];
  const db = {
    from(table: string) {
      const f: Array<(r: Row) => boolean> = [];
      let patch: Row | null = null;
      const run = () => {
        const rows = (t[table] ??= []).filter((r) => f.every((x) => x(r)));
        if (patch) rows.forEach((r) => Object.assign(r, patch));
        return rows.map((r) => ({ ...r }));
      };
      const q: Row = {
        select: () => q,
        order: () => q,
        eq: (k: string, v: unknown) => (f.push((r) => r[k] === v), q),
        is: (k: string) => (f.push((r) => r[k] == null), q),
        neq: (k: string, v: unknown) => (f.push((r) => r[k] !== v), q),
        in: (k: string, v: unknown[]) => (f.push((r) => v.includes(r[k])), q),
        gt: (k: string, v: string) => (f.push((r) => r[k] > v), q),
        gte: (k: string, v: string) => (f.push((r) => r[k] >= v), q),
        lte: (k: string, v: string) => (f.push((r) => r[k] <= v), q),
        update: (p: Row) => ((patch = p), q),
        insert: async (r: Row) => {
          if (r.id && t[table]!.some((x) => x.id === r.id)) return { error: { code: "23505" } };
          t[table]!.push({ created_at: iso(clock.ms), ...r });
          return { error: null };
        },
        limit: async () => ({ data: run(), error: null }),
        maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
        then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: run(), error: null }).then(ok),
      };
      return q;
    },
    rpc: async (fn: string, a: Row) => {
      rpcs.push({ fn, args: a });
      const d = t.guest_ai_human_decisions!;
      const row = d.find((r) => r.id === a.p_decision_id);
      const ok = (data: Row) => ({ data, error: null });
      if (fn === "guest_ai_decision_open") {
        if (d.some((r) => r.trigger_message_id === a.p_trigger_message_id)) return ok({ result: "exists" });
        if (d.some((r) => r.status === "pending")) return ok({ result: "pending_exists" });
        const id = `d${d.length + 1}`;
        d.push({ id, conversation_id: "c1", property_id: "p1", trigger_message_id: a.p_trigger_message_id, kind: a.p_kind, question_text: a.p_question_text, options: a.p_options, status: "pending", decided_option_id: null, decided_at: null, created_at: iso(clock.ms) });
        return ok({ result: "opened", id });
      }
      if (fn === "guest_ai_decision_claim") {
        if (row?.status !== "pending") return ok({ result: "already_decided" });
        const option = row.options.find((o: Row) => o.id === a.p_option_id);
        Object.assign(row, { status: "decided", decided_option_id: a.p_option_id, decided_at: iso(clock.ms), decided_by: a.p_actor });
        return ok({ result: "claimed", option });
      }
      if (fn === "guest_ai_decision_expire") {
        if (row?.status !== "pending") return ok({ result: "noop" });
        row.status = "expired";
        return ok({ result: "expired" });
      }
      return ok({ result: "marked" });
    },
  } as unknown as DecisionDb;
  let n = 1;
  const sent: string[] = [];
  const guestSays = (content: string) => {
    n++;
    t.property_chat_messages!.unshift({ id: `m${n}`, conversation_id: "c1", content, role: "user", sender_type: "guest", is_internal_note: false, created_at: iso(clock.ms) });
  };
  return {
    t,
    db,
    clock,
    rpcs,
    sent,
    guestSays,
    cards: () => t.guest_ai_human_decisions!,
    conv: t.property_chat_conversations![0]!,
    stay: t.property_reservations![0]!,
    ask: (teamDecision: unknown, formalChangeRequests: string[] = [], o: { related?: boolean; situation?: string | null } = {}) =>
      openHumanDecision(
        { conversationId: "c1", triggerMessageId: `m${n}`, formalChangeRequests, internalQuestion: null, teamDecision: parseTeamDecision(teamDecision), relatedToPending: o.related },
        { db, record: async () => undefined, now: () => clock.ms, situation: async () => o.situation ?? null, accessMethod: async () => "in_person" as never },
      ),
    tap: (optionId: string, decisionId = "d1") =>
      decideHumanDecision(
        { decisionId, optionId, userId: "u1" },
        { db, now: () => new Date(clock.ms), reply: async (i) => ({ text: fallbackDecisionReply(i), source: "fallback" }), deliver: async (p) => (sent.push(p.text), "msg"), topic: async () => "not_answered" },
      ),
    auth: () =>
      evaluateStayAuthorizations({
        turn: { propertyId: "p1", reservationId: t.property_chat_conversations![0]!.reservation_id },
        lookup: "ok",
        reservation: t.property_reservations![0] as never,
        stayReservationIds: ["r1"],
        property: { timezone: "America/Sao_Paulo", checkInTime: "15:00", checkOutTime: "11:00" },
        cards: [],
        entryDecisions: { lookup: "ok", rows: t.guest_ai_human_decisions as never },
        now: iso(clock.ms),
      }).earlyCheckin,
    cron: (o: FollowUpDeps = {}) =>
      runDecisionFollowUps({ db, now: () => clock.ms, env: { GUEST_AI_AUTONOMOUS: "on" }, topic: async () => "not_answered", notify: async () => true, reply: async () => ({ text: "Ainda sem confirmação." }), deliver: async (p) => (sent.push(p.text), "msg"), alert: async () => undefined, ...o }),
  };
}

const entry = (options: unknown[] = [{ effect: "grant", time: "13:30" }, { effect: "grant", inMinutes: 13 }, { effect: "deny", text: "Só no horário oficial" }]) => ({ subject: "entry_time", question: "Dá para liberar a entrada antes das 15h?", options });
const labels = (c: Row) => c.options.map((o: Row) => o.label);
const by = (c: Row, label: string): string => c.options.find((o: Row) => o.label === label).id;

describe("o que a IA pode propor", () => {
  const options = (subject: string, list: unknown[]) => parseTeamDecision({ subject, question: "Podemos atender este pedido?", options: list })?.options ?? null;
  const no = { effect: "deny", text: "Não desta vez" };
  it("serve para qualquer assunto, não só entrada e limpeza", () => {
    for (const s of ["commercial", "property_fact", "other"]) expect(options(s, [{ effect: "grant", text: "Pode sim" }, no]), s).toHaveLength(2);
    expect(options("reservation", [{ effect: "inform", text: "Orientar pelo aplicativo" }, no])).toHaveLength(2);
  });
  it("recusa concessão contra regra fixa, valor, horário solto e campo a mais", () => {
    expect(options("reservation", [{ effect: "grant", text: "Mudar as datas" }, no])).toBeNull();
    expect(options("commercial", [{ effect: "grant", text: "Dar 10 de desconto" }, no])).toBeNull();
    expect(options("other", [{ effect: "grant", text: "Cobrar R$ 50" }, no])).toBeNull();
    expect(options("entry_time", [{ effect: "grant", text: "Liberar às 13h" }, no])).toBeNull();
    expect(options("entry_time", [{ effect: "grant", time: "13:00", inMinutes: 10 }, no])).toBeNull();
    expect(options("exit_time", [{ effect: "deny", text: "Só até as 11h" }, { effect: "grant", time: "13:00" }])).toBeNull();
    expect(options("other", [{ effect: "grant", text: "Pode", time: "13:00" }, no])).toBeNull();
    expect(options("other", [{ effect: "grant", text: "Pode", reservationId: "r9" }, no])).toBeNull();
    expect(parseTeamDecision({ subject: "senha", question: "Qual é a senha?", options: null })).toBeNull();
    expect(parseTeamDecision({ subject: "other", question: "Aceita pagar R$ 80?", options: null })?.question).toBeNull();
  });
});

describe("abrir a pergunta", () => {
  it("entrada: rótulos do código, situação do imóvel para a equipe e reserva gravada pelo servidor", async () => {
    const w = world();
    expect(await w.ask(entry(), ["early_checkin"], { situation: "em_preparo" })).toMatchObject({ opened: true, kind: "early_checkin" });
    const c = w.cards()[0]!;
    expect(labels(c)).toEqual(["Liberar às 13h30", "Liberar em 13 min", "Só no horário oficial", "Eu Assumo a Conversa"]);
    expect(c.question_text).toContain("Preparo ainda não concluído");
    expect(c.question_text).toContain("Dá para liberar a entrada");
    expect(c.options.every((o: Row) => o.meta.reservation_id === "r1" && o.meta.subject === "entry_time")).toBe(true);
    expect(c.question_text.length).toBeLessThanOrEqual(400);
  });
  it("citar o próprio horário oficial ao pedir não impede a pergunta; sem a pergunta da IA, o fato continua valendo", async () => {
    for (const guest of ["Não conseguimos entrar antes das 15 horas ?", "Teria como ser antes das 15h?", "Can we get in before 15:00?"]) {
      const w = world({ guest });
      expect(await w.ask(entry()), guest).toMatchObject({ opened: true, kind: "early_checkin" });
      expect(w.cards()[0]!.options[0].meta.asked_time, guest).toBeNull();
    }
    const w = world({ guest: "Chegamos às 15h" });
    expect(await w.ask(null, ["early_checkin"])).toMatchObject({ opened: false });
    const later = world({ guest: "Chegamos às 18h" });
    expect(await later.ask(entry())).toMatchObject({ opened: false });
  });
  it("horário que não antecipa nada, ou que já passou do oficial, não vira botão", async () => {
    const w = world();
    await w.ask(entry([{ effect: "grant", time: "16:00" }, { effect: "grant", inMinutes: 240 }, { effect: "deny", text: "Não desta vez" }]), ["early_checkin"]);
    expect(labels(w.cards()[0]!)).toEqual(["Cobrar Meia Diária", "Aprovar como Cortesia", "Recusar com Gentileza", "Eu Assumo a Conversa"]);
  });
  it("quem concede sempre pode negar", async () => {
    const w = world();
    await w.ask(entry([{ effect: "grant", time: "13:00" }, { effect: "grant", time: "14:00" }]), ["early_checkin"]);
    expect(labels(w.cards()[0]!)).toEqual(["Liberar às 13h", "Liberar às 14h", "Manter o Horário Oficial", "Eu Assumo a Conversa"]);
  });
  it("saída tardia: com hóspede entrando no dia, nada a decidir; sem ninguém entrando, a pergunta da IA abre", async () => {
    const w = world({ guest: "Posso sair às 13h?", others: [{ id: "r2", property_id: "p1", status: "confirmed", checkin_date: "2026-12-29", checkout_date: "2026-12-31" }] });
    const q = { subject: "exit_time", question: "Dá para estender a saída?", options: [{ effect: "grant", time: "13:00" }, { effect: "deny", text: "Manter o oficial" }] };
    expect(await w.ask(q, ["late_checkout"])).toMatchObject({ opened: false, code: "same_day_turnover", reason: expect.stringMatching(/há entrada de outro hóspede/) });
    expect(w.cards()).toHaveLength(0);
    const free = world({ guest: "O chuveiro falhou dois dias, posso sair às 13h?" });
    expect(await free.ask(q, ["late_checkout"])).toMatchObject({ opened: true, kind: "late_checkout" });
    expect(free.cards()[0]!.question_text).toContain("**Não há entrada no mesmo dia.**");
  });
  it("virada que não deu para ler nunca aparece à equipe como 'não há'", async () => {
    const w = world();
    const from = w.db.from.bind(w.db);
    (w.db as Row).from = (table: string) => {
      const q = from(table);
      if (table === "property_reservations") q.limit = async () => ({ data: null, error: { message: "x" } });
      return q;
    };
    await w.ask(entry(), ["early_checkin"]);
    expect(w.cards()[0]!.question_text).not.toMatch(/Não há saída/);
  });
  it("sair ANTES do oficial nunca abre cartão, mesmo dito com palavra de flexibilidade", async () => {
    const w = world({ guest: "Vou sair mais cedo, às 9h" });
    expect(await w.ask(null, ["late_checkout"])).toEqual({ opened: false, code: "not_an_exception" });
  });
  it("assunto sem relação com limpeza ou entrada abre a própria pergunta", async () => {
    const w = world({ guest: "Posso deixar minha moto dentro da área comum?" });
    const q = { subject: "other", question: "Hóspede pode guardar a moto na área comum?", options: [{ effect: "grant", text: "Pode guardar ali" }, { effect: "inform", text: "Indicar o estacionamento" }] };
    expect(await w.ask(q)).toMatchObject({ opened: true, kind: "general_decision" });
    expect(labels(w.cards()[0]!)).toEqual(["Pode guardar ali", "Indicar o estacionamento", "Não Desta Vez", "Eu Assumo a Conversa"]);
  });
  it("datas, hóspedes, preço e cancelamento seguem o caminho de sempre, sem virar pergunta", async () => {
    for (const k of ["dates", "guest_count", "price", "cancellation"]) {
      const w = world();
      expect(await w.ask({ subject: "other", question: "Aceitamos mudar a reserva?", options: [{ effect: "grant", text: "Aceitar" }, { effect: "deny", text: "Não" }] }, [k]), k).toEqual({ opened: false, code: "not_an_exception" });
      expect(w.cards()).toHaveLength(0);
    }
  });
  it("segredo na pergunta não chega ao cartão", async () => {
    const w = world();
    await w.ask({ ...entry(), question: "A senha é 4471, posso liberar?" }, ["early_checkin"]);
    expect(JSON.stringify(w.cards()[0])).not.toContain("4471");
  });
});

describe("pedido repetido, mudado e de outro assunto", () => {
  it("repetido sem mudança reaproveita o cartão", async () => {
    const w = world();
    await w.ask(entry(), ["early_checkin"], { situation: "em_preparo" });
    w.guestSays("E aí, consigo entrar antes?");
    expect(await w.ask(entry(), ["early_checkin"], { related: true, situation: "em_preparo" })).toMatchObject({ opened: false, code: "pending_exists", kind: "early_checkin" });
    expect(w.cards().map((c) => c.status)).toEqual(["pending"]);
  });
  it("mudou o horário, a situação ou a reserva: o antigo expira e nasce outro", async () => {
    for (const change of [
      (w: ReturnType<typeof world>) => (w.guestSays("Consigo às 13h?"), w.ask(entry(), ["early_checkin"], { situation: "em_preparo" })),
      (w: ReturnType<typeof world>) => (w.guestSays("E agora?"), w.ask(entry(), ["early_checkin"], { situation: "pronto" })),
      (w: ReturnType<typeof world>) => ((w.conv.reservation_id = "r9"), w.t.property_reservations!.push({ ...w.stay, id: "r9" }), w.guestSays("E agora?"), w.ask(entry(), ["early_checkin"], { situation: "em_preparo" })),
    ]) {
      const w = world();
      await w.ask(entry(), ["early_checkin"], { situation: "em_preparo" });
      w.clock.ms += 5 * 60_000;
      expect(await change(w)).toMatchObject({ opened: true, id: "d2" });
      expect(w.cards().map((c) => c.status)).toEqual(["expired", "pending"]);
    }
  });
  it("outro assunto nunca sobrescreve o que está pendente", async () => {
    const w = world();
    await w.ask(entry(), ["early_checkin"]);
    w.guestSays("E posso levar meu cachorro?");
    const q = { subject: "other", question: "Aceitamos um cachorro pequeno?", options: [{ effect: "grant", text: "Aceitar" }, { effect: "deny", text: "Não aceitar" }] };
    expect(await w.ask(q)).toEqual({ opened: false, code: "pending_other" });
    expect(w.cards().map((c) => [c.kind, c.status])).toEqual([["early_checkin", "pending"]]);
  });
});

describe("o toque e o que ele autoriza", () => {
  const opened = async (...a: Parameters<typeof entry>) => {
    const w = world();
    await w.ask(entry(...a), ["early_checkin"]);
    return w;
  };
  it("liberar às 13h30: responde e vira autorização desse horário, sem senha", async () => {
    const w = await opened();
    expect(w.auth()).toMatchObject({ status: "not_authorized", reason: "absent" });
    expect(await w.tap("opt1")).toMatchObject({ ok: true, outcome: "replied" });
    expect(w.sent[0]).toMatch(/a partir das 13h30/);
    expect(w.auth()).toMatchObject({ status: "authorized", date: "2026-12-26", time: "13:30" });
    const check = (time: string, tz = "America/Sao_Paulo") =>
      checkRequestedEarlyCheckin({ requested: { date: "2026-12-26", time, timezone: tz }, authorization: w.auth(), turn: { propertyId: "p1", reservationId: "r1" }, propertyTimezone: "America/Sao_Paulo", officialCheckinAt: iso(at("15:00")) }).status;
    expect([check("13:30"), check("14:00"), check("13:00"), check("15:00"), check("13:30", "UTC")]).toEqual(["within_authorized", "within_authorized", "denied", "denied", "denied"]);
  });
  it("minutos contam do toque e sobem para o múltiplo de 5", async () => {
    const w = await opened();
    w.clock.ms = at("12:40");
    await w.tap(by(w.cards()[0]!, "Liberar em 13 min"));
    expect(w.auth()).toMatchObject({ status: "authorized", time: "12:55" });
  });
  it("cobrança, negativa e 'Eu assumo' não autorizam horário", async () => {
    const w = await opened([{ effect: "grant_with_charge", time: "13:00" }, { effect: "deny", text: "Manter o oficial" }]);
    expect(w.cards()[0]!.options[0]).toMatchObject({ label: "Às 13h com cobrança", variant: "primary" });
    await w.tap("opt1");
    expect(w.sent[0]).toMatch(/taxa/);
    expect(w.auth()).toMatchObject({ status: "not_authorized" });
    const v = await opened();
    await v.tap("assume");
    expect(v.sent).toEqual([]);
    expect(v.auth()).toMatchObject({ reason: "absent" });
  });
  it("negar depois desfaz o que foi liberado antes", async () => {
    const w = await opened();
    await w.tap("opt1");
    w.clock.ms += 5 * 60_000;
    w.guestSays("Consigo às 13h?");
    await w.ask(entry(), ["early_checkin"]);
    w.clock.ms += 60_000;
    await w.tap("opt3", "d2");
    expect(w.auth()).toMatchObject({ status: "not_authorized", reason: "revoked_after_approval" });
  });
  it("reserva trocada, cancelada ou horário oficial passado: o toque não vale e nada vai ao hóspede", async () => {
    for (const change of [
      (w: ReturnType<typeof world>) => void (w.conv.reservation_id = "r9"),
      (w: ReturnType<typeof world>) => void (w.stay.status = "cancelled"),
      (w: ReturnType<typeof world>) => void (w.clock.ms = at("15:00")),
    ]) {
      const w = await opened();
      change(w);
      expect(await w.tap("opt1")).toEqual({ ok: false, code: "no_longer_valid" });
      expect(w.sent).toEqual([]);
      expect(w.cards()[0]!.status).toBe("expired");
    }
  });
  it("reserva trocada, cancelada ou ilegível ENTRE a conferência e a trava: nada é liberado nem dito, e a equipe é avisada", async () => {
    const late = { subject: "exit_time", question: "Dá para sair às 13h?", options: [{ effect: "grant", time: "13:00" }, { effect: "deny", text: "Só no horário oficial" }] };
    for (const [q, kind, guest] of [[entry(), "early_checkin", "Consigo entrar mais cedo?"], [late, "late_checkout", "Posso sair às 13h?"]] as const)
      for (const change of [
        (w: ReturnType<typeof world>) => void (w.conv.reservation_id = "r9"),
        (w: ReturnType<typeof world>) => void (w.stay.status = "cancelled"),
        (w: ReturnType<typeof world>) => void (w.t.property_reservations = []),
      ]) {
        const w = world({ guest });
        await w.ask(q, [kind]);
        const rpc = w.db.rpc.bind(w.db);
        const alert = vi.fn(async (_p: { reason: string }) => undefined);
        const db = { from: w.db.from, rpc: async (fn: string, a: Row) => (fn === "guest_ai_decision_claim" && change(w), rpc(fn, a)) } as unknown as DecisionDb;
        const reply = vi.fn();
        const r = await decideHumanDecision({ decisionId: "d1", optionId: "opt1", userId: "u1" }, { db, now: () => new Date(w.clock.ms), topic: async () => "not_answered", reply, deliver: async (p) => (w.sent.push(p.text), "msg"), alert });
        expect(r).toEqual({ ok: false, code: "no_longer_valid" });
        expect(w.sent).toEqual([]);
        expect(reply).not.toHaveBeenCalled();
        expect(alert).toHaveBeenCalledTimes(1);
        expect(alert.mock.calls[0]![0].reason).toMatch(/nada foi enviado ao hóspede/);
        expect(w.rpcs.map((x) => x.fn)).not.toContain("internal_set_late_checkout");
        expect(w.rpcs.at(-1)).toMatchObject({ fn: "guest_ai_decision_mark_reply", args: { p_status: "error" } });
        expect(w.auth().status).toBe("not_authorized");
      }
  });
  it("reserva trocada DEPOIS do toque: a autorização some", async () => {
    const w = await opened();
    await w.tap("opt1");
    w.cards()[0]!.options.forEach((o: Row) => (o.meta = { ...o.meta, reservation_id: "r9" }));
    expect(w.auth()).toMatchObject({ reason: "other_reservation" });
    const s = await opened();
    await s.tap("opt1");
    s.cards()[0]!.options.forEach((o: Row) => delete o.meta);
    expect(s.auth()).toMatchObject({ reason: "absent" });
  });
  it("opção em minutos que já passaria do oficial: o cartão continua e a equipe escolhe outra", async () => {
    const w = await opened();
    w.clock.ms = at("14:55");
    expect(await w.tap("opt2")).toEqual({ ok: false, code: "time_no_longer_valid" });
    expect(w.cards()[0]!.status).toBe("pending");
    expect(await w.tap("opt3")).toMatchObject({ ok: true });
  });
  it("toque simultâneo à expiração e segundo toque: só um vale", async () => {
    const w = await opened();
    const [a, b] = await Promise.all([w.tap("opt1"), w.tap("opt3")]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
    expect(w.sent).toHaveLength(1);
    const e = await opened();
    e.cards()[0]!.status = "expired";
    expect(await e.tap("opt1")).toMatchObject({ ok: false });
    expect(e.sent).toEqual([]);
  });
  it("falha ao ler a decisão nunca autoriza", () => {
    const base = { turn: { propertyId: "p1", reservationId: "r1" }, lookup: "ok" as const, reservation: { id: "r1", property_id: "p1", status: "confirmed", checkin_date: "2026-12-26", checkout_date: "2026-12-29" }, stayReservationIds: ["r1"], property: { timezone: "America/Sao_Paulo", checkInTime: "15:00", checkOutTime: "11:00" }, cards: [], now: iso(at("12:00")) };
    const meta = { subject: "entry_time" as const, reservation_id: "r1", ask: null, asked_time: null, situation: null };
    const rows = [{ status: "decided", decided_option_id: "opt1", decided_at: iso(at("11:00")), options: [{ id: "opt1", label: "x", variant: "secondary" as const, ai_intent: "approve" as const, effect: "grant" as const, time: "13:30", meta }] }];
    expect(evaluateStayAuthorizations({ ...base, entryDecisions: { lookup: "ok", rows } }).earlyCheckin.status).toBe("authorized");
    expect(evaluateStayAuthorizations({ ...base, entryDecisions: { lookup: "failed", rows } }).earlyCheckin.status).toBe("not_authorized");
    expect(evaluateStayAuthorizations(base).earlyCheckin).toMatchObject({ reason: "no_authorization_source" });
  });
  it("a resposta usa o que a equipe tocou, sem os fatos que o código juntou à pergunta", async () => {
    const w = world();
    await w.ask({ subject: "other", question: "Pode guardar a moto na área comum?", options: [{ effect: "inform", text: "Indicar o estacionamento" }, { effect: "deny", text: "Não pode" }] });
    let got: DecisionReplyInput | null = null;
    await decideHumanDecision({ decisionId: "d1", optionId: "opt1", userId: "u1" }, { db: w.db, now: () => new Date(w.clock.ms), topic: async () => "not_answered", deliver: async () => "m", reply: async (i) => ((got = i), { text: "ok", source: "model" }) });
    expect(decidedFact(got!)).toMatch(/Pode guardar a moto.*"Indicar o estacionamento"\. É uma informação ou orientação: não concede/);
  });
});

describe("a equipe demora", () => {
  const other = { subject: "other", question: "Pode guardar a moto na área comum?", options: [{ effect: "grant", text: "Pode" }, { effect: "deny", text: "Não pode" }] };
  const waiting = async (o: Parameters<typeof world>[0] = {}, q: unknown = other, kinds: string[] = []) => {
    const w = world(o);
    await w.ask(q, kinds);
    return w;
  };
  it("lembra aos 10 e aos 30 min, uma vez cada, mesmo com duas execuções ao mesmo tempo", async () => {
    const w = await waiting();
    const notify = vi.fn(async () => true);
    for (const m of [5, 10, 15, 30, 35]) {
      w.clock.ms = at("12:00") + m * 60_000;
      await Promise.all([w.cron({ notify }), w.cron({ notify })]);
    }
    expect(notify).toHaveBeenCalledTimes(2);
    expect(w.sent).toEqual([]);
  });
  it("um único retorno, em até 2 h, e o toque DEPOIS dele ainda responde", async () => {
    const w = await waiting();
    w.clock.ms = at("13:55");
    await w.cron();
    expect(w.sent).toEqual([]);
    w.clock.ms = at("14:00");
    await Promise.all([w.cron(), w.cron()]);
    await w.cron();
    expect(w.sent).toEqual(["Ainda sem confirmação."]);
    expect(w.cards()[0]!.status).toBe("pending");
    w.clock.ms = at("14:35");
    expect(await w.tap("opt1")).toMatchObject({ ok: true, outcome: "replied" });
    expect(w.sent).toHaveLength(2);
  });
  it("entrada antecipada: o hóspede não recebe mensagem de espera, a equipe é lembrada e o toque avisa e autoriza", async () => {
    const w = await waiting({}, entry(), ["early_checkin"]);
    const notify = vi.fn(async () => true);
    for (const hhmm of ["12:10", "12:30", "14:00", "14:30"]) {
      w.clock.ms = at(hhmm);
      expect(await w.cron({ notify })).toMatchObject({ returned: 0, failed: 0 });
    }
    expect(w.sent).toEqual([]);
    expect(notify).toHaveBeenCalledTimes(2);
    w.clock.ms = at("13:00");
    expect(await w.tap("opt1")).toMatchObject({ ok: true, outcome: "replied" });
    expect(w.sent).toHaveLength(1);
    expect(w.sent[0]).toContain("13h30");
    expect(w.auth()).toMatchObject({ status: "authorized", time: "13:30" });
    const none = await waiting({}, entry(), ["early_checkin"]);
    none.clock.ms = at("15:00");
    expect(await none.cron()).toMatchObject({ expired: 1, returned: 0 });
    expect(none.sent).toEqual([]);
  });
  it("toque enquanto o retorno é escrito: vale o toque, o retorno não sai", async () => {
    const w = await waiting();
    w.clock.ms = at("14:30");
    await w.cron({ reply: async () => (await w.tap("opt2"), { text: "Ainda sem confirmação." }) });
    expect(w.sent).toHaveLength(1);
    expect(w.sent[0]).not.toBe("Ainda sem confirmação.");
  });
  it("entrega falhou: não repete, fica no rastro e a equipe é chamada uma vez", async () => {
    const w = await waiting();
    const alert = vi.fn(async (_p: { reason: string }) => undefined);
    w.clock.ms = at("14:30");
    await w.cron({ deliver: async () => null, alert });
    await w.cron({ deliver: async () => null, alert });
    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert.mock.calls[0]![0].reason).toMatch(/não conseguiu avisá-lo/);
    expect(w.t.ai_system_events!.map((e) => [e.action, e.result])).toEqual(expect.arrayContaining([["return", "pending"], ["return_outcome", "failure"], ["return_failed", "failure"]]));
  });
  it("execução que morreu no meio: a equipe é chamada, sem nova tentativa ao hóspede", async () => {
    const w = await waiting();
    const alert = vi.fn(async () => undefined);
    w.clock.ms = at("14:30");
    await w.cron({ alert, reply: async () => { throw new Error("morreu"); } });
    w.clock.ms = at("14:35");
    await w.cron({ alert });
    expect(alert).not.toHaveBeenCalled();
    w.clock.ms = at("14:41");
    await w.cron({ alert });
    expect(alert).toHaveBeenCalledTimes(1);
    expect(w.sent).toEqual([]);
  });
  it("conversa com uma pessoa, pausada, ou IA desligada: a IA não fala", async () => {
    for (const c of [{ status: "assigned" }, { status: "needs_human" }, { ai_paused: true, paused_until: iso(at("18:00")) }]) {
      const w = await waiting();
      Object.assign(w.conv, c);
      w.clock.ms = at("14:30");
      await w.cron();
      expect(w.sent, JSON.stringify(c)).toEqual([]);
    }
    const w = await waiting();
    w.clock.ms = at("14:30");
    await w.cron({ env: {} });
    expect(w.sent).toEqual([]);
  });
  it("a equipe já respondeu por conta própria: a IA não fala por cima", async () => {
    const w = await waiting();
    w.t.property_chat_messages!.push({ id: "h1", conversation_id: "c1", content: "Pode vir às 13h", role: "assistant", sender_type: "human", is_internal_note: false, created_at: iso(at("12:20")) });
    w.clock.ms = at("14:30");
    await w.cron({ topic: async () => "answered" });
    expect(w.sent).toEqual([]);
  });
  it("expira no horário oficial e quando a reserva muda; cartão antigo, sem registro, não gera nada", async () => {
    const w = await waiting({}, entry(), ["early_checkin"]);
    w.clock.ms = at("14:30");
    await w.cron();
    w.clock.ms = at("15:00");
    expect(await w.cron()).toMatchObject({ expired: 1 });
    const r = await waiting();
    r.stay.status = "cancelled";
    expect(await r.cron()).toMatchObject({ expired: 1 });
    const old = await waiting();
    old.cards()[0]!.options.forEach((o: Row) => delete o.meta);
    old.clock.ms = at("14:30");
    expect(await old.cron()).toMatchObject({ checked: 0, returned: 0 });
  });
  it("assunto sem horário: volta em 2 h e vale até a saída da reserva", async () => {
    const w = await waiting({ guest: "Posso guardar a moto aí?" }, other, []);
    w.clock.ms = at("13:55");
    await w.cron();
    expect(w.sent).toEqual([]);
    w.clock.ms = at("14:00");
    await w.cron();
    expect(w.sent).toHaveLength(1);
    w.clock.ms = at("10:00", "2026-12-29");
    expect(await w.cron()).toMatchObject({ expired: 0 });
    w.clock.ms = at("11:00", "2026-12-29");
    expect(await w.cron()).toMatchObject({ expired: 1 });
  });
  it("pedido para 10 dias depois: nada ao hóspede e um lembrete por manhã, sem repetir no mesmo dia", async () => {
    const w = await waiting({ reservation: { checkin_date: "2027-01-05", checkout_date: "2027-01-08" } }, entry(), ["early_checkin"]);
    const notify = vi.fn(async (_db: unknown, _p: { reason: string }) => true);
    const run = async (hhmm: string, day?: string) => {
      w.clock.ms = at(hhmm, day);
      const before = notify.mock.calls.length;
      await Promise.all([w.cron({ notify }), w.cron({ notify })]);
      return notify.mock.calls.length - before;
    };
    expect([await run("12:10"), await run("12:30"), await run("13:55")]).toEqual([1, 1, 0]);
    expect(w.sent).toEqual([]);
    await run("14:00");
    expect(w.sent).toEqual([]);
    expect([await run("07:55", "2026-12-27"), await run("08:00", "2026-12-27"), await run("08:05", "2026-12-27"), await run("11:55", "2026-12-27"), await run("14:00", "2026-12-27")]).toEqual([0, 1, 0, 0, 0]);
    expect([await run("12:30", "2026-12-28"), await run("09:00", "2026-12-29"), await run("09:05", "2026-12-29")]).toEqual([0, 1, 0]);
    expect(notify.mock.calls.at(-1)![1].reason).toMatch(/desde outro dia/);
    expect(w.sent).toEqual([]);
    expect(w.cards()[0]!.status).toBe("pending");
    w.clock.ms = at("10:00", "2026-12-30");
    expect(await w.tap("opt1")).toMatchObject({ ok: true });
    expect(await run("09:00", "2026-12-31")).toBe(0);
  });
  it("reserva já encerrada, com situação ainda ativa e cadastro sem horário ou sem fuso: expira e não gera lembrete", async () => {
    for (const property of [{ checkin_time: null, checkout_time: null }, { state: "Amazonas" }])
      for (const [q, kinds] of [[entry(), ["early_checkin"]], [other, []]] as const) {
        const w = await waiting({ property }, q, [...kinds]);
        expect(w.cards()).toHaveLength(1);
        const notify = vi.fn(async () => true);
        w.clock.ms = at("12:00", "2026-12-29");
        expect(await w.cron({ notify })).toMatchObject({ expired: 0 });
        notify.mockClear();
        w.clock.ms = at("09:00", "2026-12-31");
        expect(await w.cron({ notify })).toMatchObject({ expired: 1 });
        w.clock.ms = at("09:00", "2027-01-01");
        await w.cron({ notify });
        expect(notify).not.toHaveBeenCalled();
      }
  });
  it("às 23h: horário a mais de 12 h não acorda a equipe; para logo, avisa na hora", async () => {
    const remindersAt = async (guest: string, checkinTime: string) => {
      const w = world({ guest, reservation: { checkin_date: "2026-12-27", checkout_date: "2026-12-29" }, property: { checkin_time: checkinTime } });
      w.clock.ms = at("23:00");
      await w.ask({ ...entry(), options: null }, ["early_checkin"]);
      expect(w.cards()).toHaveLength(1);
      const times: string[] = [];
      for (const [hhmm, day] of [["23:10", "2026-12-26"], ["23:30", "2026-12-26"], ["03:00", "2026-12-27"], ["08:00", "2026-12-27"], ["08:05", "2026-12-27"], ["09:00", "2026-12-27"]] as const) {
        w.clock.ms = at(hhmm, day);
        await w.cron({ notify: async () => (times.push(hhmm), true) });
      }
      return times;
    };
    expect(await remindersAt("Consigo entrar mais cedo?", "15:00")).toEqual(["08:00"]);
    expect(await remindersAt("Consigo entrar mais cedo?", "02:00")).toEqual(["23:10", "23:30"]);
  });
  it("falha de leitura da reserva não expira nem fala", async () => {
    const db = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: { message: "x" } }) }) }) }) } as unknown as DecisionDb;
    await expect(cardValidity(db, { meta: { subject: "entry_time", reservation_id: "r1", ask: null, asked_time: null, situation: null }, createdAt: iso(0), conversationReservationId: "r1", property: {}, nowMs: 0 })).rejects.toThrow();
  });
});

describe("contas de horário", () => {
  const moment = { subject: "entry_time" as const, day: "2026-12-26", officialTime: "15:00", timezone: "America/Sao_Paulo" };
  const timing = (opened: string, askedTime: string | null = null, m: typeof moment | null = moment, day?: string) => {
    const r = returnTiming({ openedAtMs: at(opened, day), moment: m, askedTime, stayEndsAtMs: null, timezone: "America/Sao_Paulo" });
    return [r.returnAtMs, r.validUntilMs];
  };
  it("retorno antes do que chegar primeiro; pedido em cima da hora volta antes dele", () => {
    expect(timing("12:00")).toEqual([at("14:00"), at("15:00")]);
    expect(timing("13:00")).toEqual([at("14:30"), at("15:00")]);
    expect(timing("12:00", "13:00")).toEqual([at("12:30"), at("15:00")]);
    expect(timing("12:30", "13:00")).toEqual([at("12:50"), at("15:00")]);
    expect(timing("12:45", "13:00")).toEqual([at("12:50"), at("15:00")]);
    expect(timing("14:55")).toEqual([at("14:55"), at("15:00")]);
  });
  it("sem horário: nada entre 22h e 8h, no fuso do imóvel; sem reserva vale 48 h", () => {
    expect(timing("20:30", null, null)).toEqual([at("08:00", "2026-12-27"), at("20:30", "2026-12-28")]);
    const cuiaba = returnTiming({ openedAtMs: at("20:30"), moment: null, askedTime: null, stayEndsAtMs: null, timezone: "America/Cuiaba" });
    expect(cuiaba.returnAtMs).toBe(at("22:30"));
  });
  it("o retorno vem antes de expirar, e depois de uma hora só expira", () => {
    const t = { returnAtMs: at("14:30"), validUntilMs: at("15:00"), notUrgent: false };
    const next = (hhmm: string, done: string[] = []) => nextFollowUp({ openedAtMs: at("12:00"), nowMs: at(hhmm), timing: t, timezone: "America/Sao_Paulo", lastReminderMs: null, done: new Set(done) as never });
    expect([next("15:02"), next("15:02", ["return"]), next("16:00")]).toEqual(["return", "expire", "expire"]);
  });
  it("pedido para dias depois: volta em 2 h, de dia, sem esperar o dia da entrada", () => {
    expect(timing("12:00", "13:00", moment, "2026-12-16")).toEqual([at("14:00", "2026-12-16"), at("15:00")]);
    expect(timing("23:00", null, moment, "2026-12-16")).toEqual([at("08:00", "2026-12-17"), at("15:00")]);
  });
  it("cadastro sem horário oficial ou sem fuso: volta em 2 h e vale até a estadia ter acabado", () => {
    const tz = "America/Sao_Paulo";
    const end = (officialTime: string | null, timezone: string | null, day: string | null = "2026-12-29") => stayEndsAt({ day, officialTime, timezone });
    expect([end("11:00", tz), end(null, tz), end("11:00", null), end(null, tz, null)]).toEqual([at("11:00", "2026-12-29"), at("00:00", "2026-12-30"), Date.parse("2026-12-31T00:00:00Z"), null]);
    const t = (m: unknown, stayEndsAtMs: number | null) => returnTiming({ openedAtMs: at("12:00"), moment: m as never, askedTime: null, stayEndsAtMs, timezone: tz });
    const e = end(null, tz)!;
    expect(t({ ...moment, officialTime: null }, e)).toEqual({ returnAtMs: at("14:00"), validUntilMs: e, notUrgent: false });
    expect(t({ ...moment, officialTime: null }, null).validUntilMs).toBe(at("12:00", "2026-12-28"));
  });
  it("minutos que caem em outro dia ou outro fuso não liberam a entrada", () => {
    expect(grantedTime({ inMinutes: 60 }, moment, iso(at("22:00", "2026-12-25")))).toBeNull();
    expect(grantedTime({ time: "13:00" }, { ...moment, timezone: null }, iso(at("12:00")))).toBeNull();
    expect(grantedTime({ inMinutes: 61 }, { ...moment, timezone: "America/Cuiaba" }, iso(at("12:00")))?.time).toBe("12:05");
  });
  it("o estado por extenso do cadastro resolve o fuso; os de dois fusos continuam sem resposta", () => {
    expect(resolvePropertyTimezone({ country: "Brasil", state: "Paraná" })).toMatchObject({ timezone: "America/Sao_Paulo" });
    expect(resolvePropertyTimezone({ country: "Brasil", state: "Mato Grosso" })).toMatchObject({ timezone: "America/Cuiaba" });
    expect(resolvePropertyTimezone({ country: "Brasil", state: "Amazonas" })).toMatchObject({ reason: "state_multi_zone" });
  });
});

describe("o hóspede encerrou o pedido, ou havia outro ponto (M7.5.87)", () => {
  const CARD = "Decisão pendente: entrada antecipada";
  const KEY = "Como a hóspede retira a chave?";
  const waiting = async (reason: string | null, status = "needs_human") => {
    const w = world();
    expect(await w.ask(entry(), ["early_checkin"])).toMatchObject({ opened: true });
    Object.assign(w.conv, { status, handoff_reason: reason, handoff_urgency: "high", handoff_at: iso(w.clock.ms) });
    const notify = vi.fn(async (_db: unknown, _p: { reason: string }) => true);
    return { w, notify, out: (over: Row = {}) => withdrawPendingDecision({ conversationId: "c1", messageId: "m1", decisionId: "d1", ...over }, { db: w.db, notify: notify as never }) };
  };
  it("só havia o pedido: o cartão sai, a conversa volta à IA e a equipe recebe a pergunta que saiu", async () => {
    const { w, notify, out } = await waiting(CARD);
    expect(await out()).toBe("withdrawn");
    expect(w.cards()[0]).toMatchObject({ status: "expired" });
    expect(w.conv).toMatchObject({ status: "ai", handoff_reason: null });
    expect(notify.mock.calls[0]![1].reason).toContain(w.cards()[0]!.question_text.replace(/\*\*/g, "").trim());
    expect(JSON.stringify(w.t.ai_system_events)).not.toContain(KEY);
  });
  it("a chave ainda espera a equipe: a conversa fica com ela, e o motivo diz só o que falta", async () => {
    const { w, out } = await waiting(`${KEY}${OPEN_PROBLEM_SEPARATOR}${CARD}`);
    expect(await out()).toBe("withdrawn");
    expect(w.conv).toMatchObject({ status: "needs_human", handoff_reason: KEY });
  });
  it("tocar no botão também não apaga o outro ponto", async () => {
    const { w } = await waiting(`${KEY}${OPEN_PROBLEM_SEPARATOR}${CARD}`);
    expect(await w.tap(w.cards()[0]!.options[0].id)).toMatchObject({ ok: true });
    expect(w.conv).toMatchObject({ status: "needs_human", handoff_reason: KEY });
  });
  it("a equipe tocou ou assumiu antes: vale a equipe", async () => {
    const a = await waiting(CARD);
    a.w.cards()[0]!.status = "decided";
    expect(await a.out()).toBe("team_first");
    const b = await waiting(CARD, "assigned");
    expect(await b.out()).toBe("team_first");
    expect(b.w.cards()[0]).toMatchObject({ status: "pending" });
    expect(a.notify).not.toHaveBeenCalled();
  });
  it("alguém assume enquanto o cartão sai: vale a equipe, e a fila dela não é mexida", async () => {
    for (const [reason, status] of [[CARD, "needs_human"], [null, "ai"]] as const) {
      const { w, notify } = await waiting(reason, status);
      const rpc = w.db.rpc.bind(w.db);
      const db = { from: w.db.from.bind(w.db), rpc: async (fn: string, a: Row) => (Object.assign(w.conv, { status: "assigned", assigned_to: "u1" }), rpc(fn, a)) } as unknown as DecisionDb;
      expect(await withdrawPendingDecision({ conversationId: "c1", messageId: "m1", decisionId: "d1" }, { db, notify: notify as never }), status).toBe("team_first");
      expect(w.conv, status).toMatchObject({ status: "assigned", handoff_reason: reason });
    }
    const quiet = await waiting(null, "ai");
    quiet.w.conv.assigned_to = "responsável de um atendimento antigo";
    expect(await quiet.out()).toBe("withdrawn");
  });
  it("cartão de outra conversa não sai", async () => {
    const { w, out } = await waiting(CARD);
    w.cards()[0]!.conversation_id = "c2";
    expect(await out()).toBe("failed");
    expect(w.cards()[0]).toMatchObject({ status: "pending" });
  });
});

describe("a conversa segue com a IA", () => {
  const REQ = { surface: "airbnb" as const, conversationId: "c1", messageId: "m1" };
  const slot = async (result: Row, open: Row | null = { opened: true, kind: "early_checkin", both: false, reason: "Decisão pendente" }) => {
    const notifyDecision = vi.fn(async () => undefined);
    const r = await requestGuestAiReply(REQ, {
      env: { GUEST_AI_AUTONOMOUS: "on" },
      validate: async () => ({ propertyId: "p1" }),
      humanActive: async () => false,
      generate: async () => ({ status: "stored", state: "available", suggestionId: "s1", result: { text: "Vou verificar com a equipe.", handoffNeeded: true, handoffUrgency: "normal", internalQuestion: "Libera?", formalChangeRequests: ["early_checkin"], problemReported: false, ...result } }),
      detectIncident: () => undefined,
      openDecision: async () => open,
      notifyDecision,
    } as never);
    return { r, notifyDecision };
  };
  it("pergunta aberta: o texto segue, ninguém é transferido e a equipe recebe um aviso", async () => {
    const { r, notifyDecision } = await slot({});
    expect(r).toEqual({ reply: "Vou verificar com a equipe.", handoff: false });
    expect(notifyDecision).toHaveBeenCalledTimes(1);
  });
  it("mesmo pedido já pendente: segue sem novo aviso", async () => {
    const { r, notifyDecision } = await slot({}, { opened: false, code: "pending_exists", kind: "early_checkin", both: false, reason: "x" });
    expect(r).toMatchObject({ handoff: false });
    expect(notifyDecision).not.toHaveBeenCalled();
  });
  it("outro motivo no mesmo turno, cartão que não abriu ou IA sem texto: a pessoa é chamada", async () => {
    for (const x of [{ formalChangeRequests: ["early_checkin", "dates"] }, { problemReported: true }, { handoffUrgency: "high" }, { text: "" }]) expect((await slot(x)).r, JSON.stringify(x)).toMatchObject({ handoff: true });
    for (const code of ["pending_other", "invalid", "error"]) expect((await slot({ formalChangeRequests: [], teamDecision: { subject: "other", question: null, options: null } }, { opened: false, code })).r, code).toMatchObject({ handoff: true });
  });
  it("o que os botões não respondem vai à equipe como chamado próprio, com o texto dela (M7.5.87)", async () => {
    const teamDecision = parseTeamDecision({ ...entry(), rest: "Como a hóspede retira a chave?" });
    for (const text of ["Vou verificar com a equipe.", ""]) {
      const { r } = await slot({ teamDecision, text });
      expect(r, text).toMatchObject({ handoff: true, handoffReason: "Como a hóspede retira a chave?" });
    }
    expect(parseTeamDecision({ ...entry(), rest: null })).not.toHaveProperty("rest");
  });
  it("cartão e outro motivo no mesmo turno: os dois vão ao chamado", async () => {
    const { r } = await slot({ problemReported: true, internalQuestion: "A geladeira parou." });
    expect(r).toMatchObject({ handoff: true, handoffReason: `A geladeira parou.${OPEN_PROBLEM_SEPARATOR}Decisão pendente` });
  });
  it("frase curta sobre a decisão que só espera o toque não tira a conversa da IA", async () => {
    expect((await slot({ formalChangeRequests: [], pendingAck: true }, null)).r).toMatchObject({ handoff: false });
  });

  const pending: OpenCase = { id: "d1", source: "decision", topic: "pedido de entrada antecipada aguardando decisão da equipe", status: "pending", teamOwned: true, decisionKind: "early_checkin" };
  const says = (over: Row = {}) => {
    const d = parseDecision(v6({ strategy: "answer_and_handoff", reply: "Vou verificar esse novo horário com a equipe.", groundedOn: [], intents: ["formal_change_request"], formalChangeRequests: ["early_checkin"], caseRelation: "related", handoff: { needed: true, urgency: "normal", question: "Libera antes?" }, commitments: ["verificar com a equipe"], commitmentKinds: ["team_relay"], teamDecision: entry(), ...over }) as never);
    if (!d.ok) throw new Error(JSON.stringify(d));
    return d.decision;
  };
  it("desistência com o mesmo pedido ainda declarado não encerra nada (M7.5.87)", () => {
    const gone = { requestWithdrawn: { quote: "então chegamos às 15h" }, teamDecision: null };
    expect(evaluateTeamTopic(says({ ...gone, formalChangeRequests: [], intents: ["acknowledgment"] }), [pending], false, false, true)).toMatchObject({ withdrawn: "d1" });
    expect(evaluateTeamTopic(says(gone), [pending], false, false, true)).not.toHaveProperty("withdrawn");
  });
  it("pedido pendente que mudou: a pergunta nova passa, quantas vezes mudar; com a pessoa conduzindo, não", () => {
    expect(evaluateTeamTopic(says(), [{ ...pending, ackUsed: true }])).toMatchObject({ state: "ack", reask: true, onlyPending: true, protectedKinds: [] });
    expect(evaluateTeamTopic(says(), [{ ...pending, status: "assumed" }])).toMatchObject({ state: "blocked" });
    expect(evaluateTeamTopic(says({ teamDecision: null }), [pending])).toMatchObject({ state: "blocked", protectedKinds: ["early_checkin"] });
    expect(evaluateTeamTopic(says({ commitments: ["liberar"], commitmentKinds: ["early_checkin"] }), [pending])).toMatchObject({ state: "blocked" });
  });
});

describe("o texto do retorno e o roteiro", () => {
  const input = { conversationId: "c1", triggerMessageId: null, guestName: "Ana", guestMessage: "Can I check in earlier?", propertyName: "Studio", voice: { surface: "airbnb" as const, country: "Brasil" }, forbiddenValues: ["4471"], ask: "Dá para liberar antes?", subject: "entry_time" as const, officialTime: "15:00" };
  const llm = (text: string) => ({ llm: async () => ({ ok: true as const, text, finishReason: "stop" as const, telemetry: {} as never }) });
  it("usa o modelo; senha, link ou horário que não é o oficial caem no texto padrão", async () => {
    expect(await generateWaitingReply(input, llm("Still no confirmation, check-in stays at 15:00."))).toMatchObject({ source: "model" });
    for (const bad of ["Código 4471", "veja https://x.y", "Provavelmente às 13h30", "Libero 13:30", ""]) {
      const r = await generateWaitingReply(input, llm(bad));
      expect(r.source, bad).toBe("fallback");
      expect(r.text).toMatch(/ainda estou verificando internamente e retorno quando possível.*15h/);
    }
    expect(JSON.stringify(buildWaitingReplyPrompt(input))).not.toContain("4471");
  });
  it("dizer que avisamos se surgir passa pela conferência, com a pergunta indo à equipe; liberar por conta própria, não", () => {
    const blocks = (reply: string) =>
      checkReplyAgainstDecision(
        { reply, commitments: [], commitmentKinds: ["team_relay"], promisedTimes: [], handoff: { needed: true } } as never,
        { officialCheckin: "15:00", officialCheckout: "11:00" } as never,
        { credentialReleaseAllowed: false, lateCheckoutAuthorizedTime: null, humanOwnershipActive: false } as never,
      ).blocks;
    for (const ok of [
      "Se surgir a possibilidade, avisamos você por aqui.",
      "A casa ainda está sendo preparada. Se der para liberar mais cedo, te aviso aqui no chat.",
      "Caso apareça a chance de entrar antes, avisamos você.",
      "Se surgir a possibilidade, te avisamos aqui no chat.",
      "Se surgir a possibilidade, avisamos por aqui.",
      "Se surgir a possibilidade, avisamos você assim que possível.",
      "Se surgir a possibilidade, avisamos você na hora.",
      "Se surgir a possibilidade, te avisamos no mesmo instante.",
      "Se surgir a possibilidade de entrar antes, avisamos.",
      "Se surgir a possibilidade de entrar antes, avisamos assim que possível.",
      "Se surgir a possibilidade de entrar antes, avisamos a qualquer momento.",
      "Se surgir a possibilidade de entrar antes, avisamos a tempo.",
      "Se surgir a possibilidade, avisamos você assim que a limpeza terminar e a casa estiver pronta.",
      "Surgindo a possibilidade de entrar antes, a gente avisa por aqui.",
      "If it becomes possible, we'll let you know here.",
    ])
      expect(blocks(ok), ok).toEqual([]);
    for (const bad of ["Pode entrar às 13h, está liberado.", "Se quiser, já avisei a portaria.", "Se precisar, liberamos sua entrada antecipada às 13h.", "Fique tranquila, avisamos o porteiro.", "Não se preocupe, avisamos o porteiro."]) expect(blocks(bad), bad).not.toEqual([]);
    // aqui a recusa é por contar como ação concluída, e não por outro motivo
    for (const bad of [
      "Se surgir a possibilidade de entrar antes, avisamos o porteiro.",
      "Se surgir a possibilidade de entrar antes, avisamos nossa equipe.",
      "Se surgir a possibilidade de entrar antes, avisamos Carlos.",
      "Se surgir a possibilidade de entrar antes, avisamos na portaria.",
      "Se surgir a possibilidade de entrar antes, avisamos você e Carlos.",
      "Se surgir a possibilidade de entrar antes, avisamos por aqui e Carlos também.",
      "Se surgir a possibilidade de entrar antes, avisamos você e o porteiro.",
      "Se surgir a possibilidade de entrar antes, avisamos você e providenciamos tudo.",
      "Se surgir a possibilidade de entrar antes, avisamos você na hora e providenciamos tudo.",
      "Se surgir a possibilidade de entrar antes, já avisamos você.",
    ])
      expect(blocks(bad), bad).toContain("text_completion_without_evidence");
  });
  it("pedido exploratório vai à equipe; perguntar só o horário, não", () => {
    const p = buildSystemPrompt("airbnb");
    expect(p).toMatch(/quer entrar antes, mesmo que só pergunte se daria, tem o pedido levado à equipe/);
    expect(p).toMatch(/A resposta ao hóspede é sempre a mesma regra.*se surgir a possibilidade, avisamos por aqui.*nada de dizer que vai verificar, consultar ou voltar com resposta/);
    expect(p).toMatch(/Pedido que uma regra desta casa já responde se responde por ela, sem anunciar consulta/);
    expect(p).toMatch(/não repita pergunta nem informação que a conversa já tem, dita por quem for/);
    expect(p).toMatch(/Quem só pergunta o horário recebe o horário; quem vai entrar depois ou sair antes não precisa de liberação/);
    expect(p).toMatch(/siga cuidando de todo o resto e do próprio ponto no que não depende dela/);
    expect(p).toMatch(/Em teamDecision, a pergunta e as respostas prontas não levam valor, senha nem código/);
  });
  it("M7.5.93: à espera da equipe, a IA ajuda no próprio ponto sem inventar fato do imóvel; as regras próprias seguem iguais", () => {
    const p = buildSystemPrompt("airbnb");
    const rule = p.split("\n").find((l) => l.includes("Pergunta à equipe: primeiro a regra"))!;
    expect(rule).toMatch(
      /o que as fontes e a conversa já permitem concluir, o que a pessoa pode observar e contar, e o que o conhecimento geral ou a pesquisa esclarecem com segurança/,
    );
    expect(rule).toMatch(
      /dito como geral e nunca como fato deste imóvel\. A decisão, o acesso e o que pode piorar a situação ficam com a equipe; a resposta dela volta por você\./,
    );
    // só esta regra ganhou a ajuda no próprio ponto
    expect(p.split("do próprio ponto no que não depende dela")).toHaveLength(2);
    expect(p).toMatch(/Entrada antecipada:[^\n]*o pedido vai à equipe sem que você conte/);
    expect(p).toMatch(/Saída tardia: a resposta é não/);
  });
});
