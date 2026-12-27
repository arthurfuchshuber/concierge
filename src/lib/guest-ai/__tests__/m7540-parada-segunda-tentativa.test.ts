/**
 * M7.5.40 — caso da consulta que parou na segunda tentativa (26/12/2026): bloqueio estrutural, depois saída truncada
 * DENTRO do laço corretivo, e o turno acabava sem resposta com tempo de sobra. Turno REAL (motor + gerador) com modelo
 * falso; saídas sintéticas. O julgamento do modelo só se confirma em produção.
 */
import { describe, expect, it } from "vitest";
import { generateGuestAiTurn, type GenerationTrace, type TurnGenerateDeps } from "@/lib/guest-ai/turn/generate.server";
import type { TurnClaimInput, TurnResultInput, TurnStore } from "@/lib/guest-ai/turn/store.server";
import type { ProviderOutcome } from "@/lib/ai-core/providers/types";
import { cutKindOf, cutNote, rescueAllowed } from "@/lib/guest-ai/turn/cut-rescue";
import { dropFormalIntentWithoutReservation } from "@/lib/guest-ai/validation/reconcile";
import type { OpenCase } from "@/lib/guest-ai/types";
import { buildOccupancy, type CalendarRow } from "@/lib/guest-ai/calendar-occupancy";
import { CONV, ctx, history, turn, v6 } from "./helpers/b23-chain";
import { fakeProvider, okJson } from "./helpers/turn-provider";

const invalid = (): ProviderOutcome => ({
  kind: "ok",
  text: "",
  finishReason: "other",
  usage: { inputTokens: 40_000, outputTokens: 233, totalTokens: 40_233 },
  requestId: "r-inv",
});
const filtered = (): ProviderOutcome => ({
  kind: "ok",
  text: "",
  finishReason: "content_filter",
  usage: { inputTokens: 900, outputTokens: 0, totalTokens: 900 },
  requestId: "r-flt",
});
const truncated = (tokens = 4089): ProviderOutcome => ({
  kind: "ok",
  text: '{"reply":"Sim, ',
  finishReason: "length",
  usage: { inputTokens: 900, outputTokens: tokens, totalTokens: 900 + tokens },
  requestId: "r-cut",
});
// consulta SEM reserva com intenção formal solta (sem tipo): o bloqueio do caso de 26/12
const loose = () => v6({ reply: "Dá sim, o check-in é a partir das 15h.", intents: ["formal_change_request"], formalChangeRequests: [], groundedOn: [] });
const good = () => v6({ reply: "O check-in é a partir das 15h.", intents: ["informational_query"], formalChangeRequests: [], groundedOn: [] });
const withType = () => v6({ reply: "Posso ver.", intents: ["formal_change_request"], formalChangeRequests: ["late_checkin"], groundedOn: [] });

const NIGHT: CalendarRow = { id: "a", property_id: "p", status: "confirmed", source: "channex", checkin_date: "2026-12-28", checkout_date: "2026-12-29" };
const CALENDAR = { status: "available", ...buildOccupancy([NIGHT], { propertyId: "p", today: "2026-12-24", windowStart: "2026-12-24", windowEnd: "2027-01-31" }) };
const WARNS = "A noite de 28/12 já está ocupada por aqui";
const COLLIDES = () => v6({ reply: `No anúncio você seleciona a entrada em 27/12 e a saída em 29/12. ${WARNS}.`, groundedOn: [] });
const DECLARED = () => v6({ reply: `No anúncio você seleciona a entrada em 27/12 e a saída em 29/12. ${WARNS}.`, groundedOn: [], stayClaims: [{ says: "occupied", checkin: "2026-12-28", checkout: "2026-12-29", quote: WARNS }] });

interface Opts {
  inquiry?: boolean;
  uncertainties?: string[];
  cases?: OpenCase[];
  stayClaims?: boolean;
  /** milissegundos que cada chamada do modelo gasta no relógio falso */
  callMs?: number;
  longTurn?: boolean;
  env?: Record<string, string>;
}

async function run(outputs: Array<unknown | ProviderOutcome>, o: Opts = {}) {
  const stored: TurnResultInput[] = [];
  const store = {
    claim: async (_: TurnClaimInput) => ({ kind: "claimed", suggestionId: "s1", attempt: 1, reclaimed: false }),
    state: async () => ({ state: "generating", attempt: 1 }) as never,
    store: async (i: TurnResultInput) => (stored.push(i), { kind: "stored" as const }),
  } as TurnStore;
  let clock = 0;
  const seen: string[] = [];
  const provider = fakeProvider((n) => {
    clock += o.callMs ?? 1_000;
    const out = outputs[Math.min(n, outputs.length) - 1] as { kind?: string };
    return out && (out.kind === "ok" || out.kind === "error") ? (out as ProviderOutcome) : okJson(out);
  });
  const traces: GenerationTrace[] = [];
  const inner = provider.complete.bind(provider);
  (provider as { complete: unknown }).complete = async (req: unknown, ...rest: unknown[]) => {
    seen.push(JSON.stringify(req));
    return (inner as (...a: unknown[]) => unknown)(req, ...rest);
  };
  const phaseOver = o.inquiry === false ? {} : { phase: "inquiry" as const, stay: null, ...(o.uncertainties ? { uncertainties: o.uncertainties } : {}) };
  const deps = {
    db: { from: () => { throw new Error("sem banco real"); } },
    store,
    env: { ...(o.stayClaims ? { GUEST_AI_STAY_CLAIMS: "on" } : {}), ...o.env },
    provider,
    log: () => {},
    now: () => clock,
    longTurn: o.longTurn ?? true,
    extractOps: async () => null,
    recordTrace: async (t: GenerationTrace) => void traces.push(t),
    validateTurnScope: async () => turn(o.inquiry === false ? {} : { reservationId: null }),
    loadOwnership: async () => ({
      status: "identified",
      row: { id: CONV, status: "ai", assigned_to: null, handoff_reason: null, handoff_urgency: null, handoff_at: null, resolved_at: null, ai_paused: false, paused_until: null },
    }),
    ports: () => ({
      loadContext: async () => ctx({ ...(phaseOver as object), ...(o.cases ? { openCases: o.cases } : {}), ...(o.stayClaims ? { calendar: CALENDAR } : {}) } as never),
      loadHistory: async () => history("Dá para chegar até as 23h?"),
      loadDossiers: async () => null,
      loadStayAuthorizationSource: async () => { throw new Error("sem_fonte"); },
      loadSenderIdentitySource: async () => ({ lookup: "ok", conversationListingId: null, reservationListingId: null, listings: [], twins: [], prefs: [], accounts: [] }),
    }),
  } as unknown as TurnGenerateDeps;
  const result = await generateGuestAiTurn(
    { surface: "guide_chat" as const, conversationId: CONV, messageId: "m1", expectedOwnerId: "t1" },
    deps,
  );
  return { result, stored: stored[0], trace: traces[0]!, calls: provider.calls, seen };
}

describe("M7.5.40 · regra pura do resgate", () => {
  it("só truncada e timeout são corte", () => {
    expect(cutKindOf("truncated_response")).toBe("truncada");
    expect(cutKindOf("timeout")).toBe("timeout");
    expect(cutKindOf("invalid_response")).toBe("invalida");
    for (const e of [null, undefined, "rate_limited", "provider_unavailable", "content_filtered", "empty_response"]) expect(cutKindOf(e as never)).toBeNull();
  });
  it("uma por turno e só com tempo acima do limiar", () => {
    const base = { alreadyUsed: false, remainingMs: 28_000, minMs: 6_000, retryMinMs: 14_000 };
    expect(rescueAllowed(base)).toBe(true);
    expect(rescueAllowed({ ...base, alreadyUsed: true })).toBe(false);
    expect(rescueAllowed({ ...base, remainingMs: 14_000 })).toBe(false);
    expect(rescueAllowed({ ...base, remainingMs: 14_001 })).toBe(true);
  });
  it("a marca do rastro é curta e só tem código e números", () => {
    const n = cutNote({ attempt: 2, kind: "truncada", outputTokens: 4089, outcome: "falhou" });
    expect(n).toBe("corte:t2=truncada|tok4089|resgate=falhou");
    expect(n.length).toBeLessThan(60);
  });
});

describe("M7.5.40 · intenção formal solta em consulta sem reserva (reconcile)", () => {
  const d = (over: Record<string, unknown>) => loose() && (v6(over) as never);
  it("sem reserva comprovada e sem tipo ⇒ retira a intenção; vazia vira informational_query", () => {
    const r = dropFormalIntentWithoutReservation(d({ intents: ["formal_change_request"], formalChangeRequests: [] }), { noReservationKnown: true });
    expect(r.dropped).toBe(true);
    expect(r.decision.intents).toEqual(["informational_query"]);
    const r2 = dropFormalIntentWithoutReservation(d({ intents: ["acknowledgment", "formal_change_request"], formalChangeRequests: [] }), { noReservationKnown: true });
    expect(r2.decision.intents).toEqual(["acknowledgment"]);
  });
  it("com reserva, reserva desconhecida ou sem contexto ⇒ não muda (segue barrando)", () => {
    const x = d({ intents: ["formal_change_request"], formalChangeRequests: [] });
    for (const c of [{ noReservationKnown: false }, {}, undefined, null])
      expect(dropFormalIntentWithoutReservation(x, c as never)).toEqual({ decision: x, dropped: false });
  });
  it("lista COM tipo não muda, mesmo sem reserva", () => {
    const x = d({ intents: ["formal_change_request"], formalChangeRequests: ["late_checkin"], groundedOn: [] });
    expect(dropFormalIntentWithoutReservation(x, { noReservationKnown: true }).dropped).toBe(false);
  });
});

describe("M7.5.40 · turno de ponta a ponta", () => {
  it("consulta sem reserva com intenção solta responde na 1ª tentativa e registra a retirada", async () => {
    const r = await run([loose()]);
    expect(r.calls).toBe(1);
    expect(r.stored).toMatchObject({ state: "available" });
    expect(r.trace.blocked_detail ?? "").toContain("intencao_formal_retirada:sem_reserva");
  });

  it("com reserva a mesma saída continua barrada (bloqueio estrutural)", async () => {
    const r = await run([loose()], { inquiry: false });
    expect(r.calls).toBeGreaterThan(1);
    expect(r.trace.blocked_detail ?? "").not.toContain("intencao_formal_retirada");
  });

  it("pedido com tipo na consulta sem reserva não é aliviado", async () => {
    const r = await run([withType()]);
    expect(r.trace.blocked_detail ?? "").not.toContain("intencao_formal_retirada");
  });

  it("truncada DENTRO do laço, com tempo: o resgate responde (caso de 26/12)", async () => {
    // 1ª: bloqueio corrigível (com reserva), 2ª: truncada, 3ª (resgate): resposta boa
    const r = await run([loose(), truncated(), good()], { inquiry: false });
    expect(r.calls).toBe(3);
    expect(r.stored).toMatchObject({ state: "available" });
    expect(r.trace.retry_reason ?? "").toContain("resgate");
    expect(r.trace.blocked_detail ?? "").toContain("corte:t2=truncada|tok4089|resgate=ok");
  });

  it("o resgate que também trunca encerra: sem 3ª chamada além do resgate", async () => {
    const r = await run([loose(), truncated(), truncated()], { inquiry: false });
    expect(r.calls).toBe(3);
    expect(r.stored?.state).not.toBe("suggestion");
    expect(r.trace.final_kind).toBe("technical_error");
  });

  it("sem tempo (chamadas de 30 s no turno longo): não há resgate", async () => {
    const r = await run([loose(), truncated(), good()], { inquiry: false, callMs: 30_000 });
    expect(r.calls).toBe(2);
    expect(r.trace.blocked_detail ?? "").toContain("resgate=sem_tempo");
  });

  it("o resgate gasto na 1ª posição não se repete no laço", async () => {
    // 1ª truncada ⇒ resgate (2ª chamada) volta com bloqueio corrigível ⇒ laço refaz (3ª) e trunca ⇒ encerra
    const r = await run([truncated(), loose(), truncated(), good()], { inquiry: false });
    expect(r.calls).toBe(3);
    expect(r.trace.final_kind).toBe("technical_error");
  });

  it("o resgate leva a nota corretiva acumulada (o campo incoerente), não uma tentativa às cegas", async () => {
    const r = await run([loose(), truncated(), good()], { inquiry: false });
    expect(r.seen[0]).not.toContain("formal_change_inconsistent");
    expect(r.seen[2]).toContain("formal_change_inconsistent");
    expect(r.seen[2]).toContain("mantenha o restante da resposta");
  });

  it("o resgate usado dentro do laço não se repete na tentativa seguinte do laço", async () => {
    // 1ª bloqueio; laço i=0: truncada ⇒ resgate volta com bloqueio; laço i=1: trunca de novo ⇒ sem 2º resgate
    const r = await run([loose(), truncated(), loose(), truncated(), good()], { inquiry: false });
    expect(r.calls).toBe(4);
    expect(r.trace.final_kind).toBe("technical_error");
  });

  it("leitura da reserva falhou (vira inquiry com incerteza) ⇒ NÃO é ausência comprovada, segue barrando", async () => {
    const r = await run([loose()], { uncertainties: ["reservation_state_unavailable"] });
    expect(r.calls).toBeGreaterThan(1);
    expect(r.trace.blocked_detail ?? "").not.toContain("intencao_formal_retirada");
  });

  it("conversa sem reserva vinculada (no_reservation_link) é a própria ausência ⇒ a retirada vale (caso real de 26/12)", async () => {
    const r = await run([loose()], { uncertainties: ["no_reservation_link"] });
    expect(r.calls).toBe(1);
    expect(r.trace.blocked_detail ?? "").toContain("intencao_formal_retirada:sem_reserva");
  });
});

// ── o resgate não muda as regras do laço: as notas acumuladas são as do fluxo sem corte ──
const cancelCase = (): OpenCase => ({
  id: "d1", source: "decision", topic: "pedido de exceção no cancelamento que a equipe está conduzindo",
  status: "assumed", teamOwned: true, decisionKind: "cancellation_exception",
});
const FORMAL = { intents: ["formal_change_request"], formalChangeRequests: ["cancellation_exception"] };
const defendsIndep = () => v6({ reply: "O cancelamento segue a política da reserva.", caseRelation: "independent", groundedOn: [], ...FORMAL });
const noteOf = (req: string) => /não pôde ser usada \(([^)]*)\)/.exec(req)?.[1] ?? null;
const lastNote = (seen: string[]) => noteOf(seen[seen.length - 1]!);

describe("M7.5.40 · o resgate não muda a acumulação de notas do laço", () => {
  it("assunto da equipe (team_topic_): o resgate que volta com a recusa gera a mesma nota do fluxo sem corte", async () => {
    const semCorte = await run([defendsIndep(), defendsIndep(), defendsIndep()], { inquiry: false, cases: [cancelCase()] });
    const comCorte = await run([defendsIndep(), truncated(), defendsIndep(), defendsIndep()], { inquiry: false, cases: [cancelCase()] });
    expect(semCorte.calls).toBe(3);
    expect(comCorte.calls).toBe(4);
    expect(lastNote(semCorte.seen)).toContain("team_topic_");
    expect(lastNote(comCorte.seen)).toBe(lastNote(semCorte.seen));
    expect(comCorte.trace.blocked_detail ?? "").toContain("resgate=bloqueada");
  });

  it("colisão de calendário: o resgate que volta com a acusação gera a mesma nota, na mesma ordem, do fluxo sem corte", async () => {
    const semCorte = await run([{ resposta: "oi" }, COLLIDES(), DECLARED()], { inquiry: false, stayClaims: true });
    const comCorte = await run([{ resposta: "oi" }, truncated(), COLLIDES(), DECLARED()], { inquiry: false, stayClaims: true });
    expect(semCorte.calls).toBe(3);
    expect(comCorte.calls).toBe(4);
    expect(lastNote(semCorte.seen)).toContain("text_calendar_collision");
    expect(lastNote(comCorte.seen)).toBe(lastNote(semCorte.seen));
    expect(comCorte.trace.final_kind).toBe("reply");
  });

  it("resposta inválida do provedor na 1ª chamada ganha a chance única e responde (caso do ingresso)", async () => {
    const r = await run([invalid(), good()], { inquiry: false });
    expect(r.calls).toBe(2);
    expect(r.stored).toMatchObject({ state: "available" });
    expect(r.trace.blocked_detail ?? "").not.toContain("corte:");
  });

  it("resposta inválida DENTRO do laço também é resgatada, com a nota corretiva e o rastro do motivo", async () => {
    const r = await run([loose(), invalid(), good()], { inquiry: false });
    expect(r.calls).toBe(3);
    expect(r.stored).toMatchObject({ state: "available" });
    expect(r.seen[2]).toContain("formal_change_inconsistent");
    expect(r.trace.blocked_detail ?? "").toContain("corte:t2=invalida|tok233|resgate=ok");
  });

  it("inválida depois de inválida encerra: uma chance só por turno", async () => {
    const r = await run([invalid(), invalid(), good()], { inquiry: false });
    expect(r.calls).toBe(2);
    expect(r.trace.final_kind).toBe("technical_error");
  });

  it("bloqueio de segurança do provedor (content_filter) NUNCA ganha nova chance", async () => {
    const r = await run([filtered(), good()], { inquiry: false });
    expect(r.calls).toBe(1);
    expect(r.trace.final_kind).toBe("technical_error");
    const d = await run([loose(), filtered(), good()], { inquiry: false });
    expect(d.calls).toBe(2);
  });
});

describe("Helium como principal: o rastro do turno diz quem respondeu", () => {
  const env = { GUEST_AI_PRIMARY_MODEL: "google/gemini-helium" };
  const refused: ProviderOutcome = { kind: "error", error: { code: "bad_request", retryable: false, httpStatus: 400 }, usage: null, requestId: null };
  it("Helium recusado: o hóspede é respondido pelo 3.8 e a queda fica no rastro", async () => {
    const { stored, trace } = await run([refused, good()], { env });
    expect(stored!.state).toBe("available");
    expect(trace.blocked_detail).toContain("modelo:google/gemini-3.8-flash, queda_modelo:google/gemini-helium>google/gemini-3.8-flash:400");
  });
  it("Helium respondeu: só o modelo; sem a chave: rastro igual ao de antes", async () => {
    expect((await run([good()], { env })).trace.blocked_detail).toMatch(/^modelo:google\/gemini-helium(,|$)/);
    expect((await run([good()])).trace.blocked_detail ?? "").not.toContain("modelo:");
  });
});
