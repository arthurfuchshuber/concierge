/**
 * BATERIA DE CENÁRIOS REAIS (01/12/2026, pedido do titular). Cada cenário prova a trava EM CÓDIGO que protege a
 * operação, sem depender do bom comportamento do modelo:
 *  1. Chegada às 02h do dia do check-in ⇒ a previsão nunca vai ao card (diária de véspera; Pilar 4.2).
 *  2. Elogio + sugestão de extensão ⇒ no máximo uma vez por conversa (Pilar 3.3).
 *  3. Foto da chave na mesa ao sair ⇒ sem trecho literal o cartão não baixa; a resposta é uma despedida curta (Pilar 2.4).
 *  4. Lâmpada queimada ⇒ pendência baixa no checklist do próximo checkout, sem prestador e sem equipe.
 */
import { describe, expect, it } from "vitest";
import { evaluateOpsSignals, type OpsHistoryEntry, type OpsPolicyInput } from "@/lib/guest-ai/ops/policy";
import {
  DEFERRED_MAINTENANCE_TITLE_PREFIX,
  evaluateDeferredMaintenance,
  type DeferredMaintenanceInput,
} from "@/lib/guest-ai/ops/deferred-maintenance";
import { runDeferredMaintenance, type DeferredMaintenanceWriteRequest } from "@/lib/guest-ai/ops/executor.server";
import { writeDeferredMaintenanceTask } from "@/lib/guest-ai-maintenance-task.server";
import {
  checkReplyAgainstDecision,
  suggestsStayExtension,
  asksToExtendStay,
} from "@/lib/guest-ai/validation/commitment-text";
import { extensionHistoryOf } from "@/lib/guest-ai/validation/semantic-validator";
import { parseDecision } from "@/lib/guest-ai/orchestrator/decision";
import { buildSystemPrompt } from "@/lib/guest-ai/system-prompt";
import type { ConversationContext, HistoryMessage, ModelDecision } from "@/lib/guest-ai/orchestrator/contracts";
import type { OpsState } from "@/lib/guest-ai/data/ops-state.server";
import type { ValidatedTurn } from "@/lib/guest-ai/types";
import { v5, v6 } from "./helpers/b23-chain";

const TZ = "America/Sao_Paulo";
type Row = { speaker: "guest" | "team"; text: string; at: string };
const entries = (r: Row[]): OpsHistoryEntry[] =>
  r.map((x, i) => ({ ref: `hist:${x.speaker}:h${i + 1}`, messageId: `m${i + 1}`, speaker: x.speaker, text: x.text, at: x.at }));
const base = (): ModelDecision =>
  ({ ...(v5() as unknown as ModelDecision), hospitalityMilestone: null, milestoneQuote: null, guestEtas: [] }) as ModelDecision;

// ───────────────────────── 1. Chegada às 02h do dia do check-in ─────────────────────────

describe("CENÁRIO 1 · hóspede chega às 02h do próprio dia do check-in (check-in às 15h)", () => {
  // Check-in 10/12 às 15h, limite 03h (janela atravessa a meia-noite: 02h está DENTRO dos limites do imóvel).
  const property = { checkinTime: "15:00", checkinTimeMax: "03:00", checkoutTime: "11:00", checkoutTimeMin: null };
  const reservation = { id: "r1", status: "confirmed", checkinDate: "2026-12-10", checkoutDate: "2026-12-13" };
  const eta = (at: string, text = "Vamos chegar às 02:00 da manhã") => {
    const rows: Row[] = [{ speaker: "guest", text, at }];
    const input: OpsPolicyInput = {
      decision: { ...base(), guestEtas: [{ card: "checkin", date: "2026-12-10", time: "02:00", evidence: ["hist:guest:h1"], quote: text }] },
      history: entries(rows),
      phase: "pre_stay",
      timezone: TZ,
      now: new Date(at),
      reservation,
      conversation: { status: "ai", assignedTo: null, handoffReason: null, handoffUrgency: null, aiPaused: false, pausedUntil: null },
      cards: { checkin: null, checkout: null },
      property,
      defaultHandoffReason: "PADRAO",
    };
    return evaluateOpsSignals(input).find((e) => e.action === "eta_checkin");
  };

  it("mensagem na véspera às 20h ⇒ 02h cai no dia da entrada, antes das 15h ⇒ RECUSADA (card intacto)", () => {
    const r = eta("2026-12-09T23:00:00Z"); // 09/12 20:00 em São Paulo
    expect(r?.outcome).toBe("refused");
    expect(r?.code).toBe("eta_madrugada_before_checkin");
  });

  it("mensagem no próprio dia da entrada à 01h ⇒ 02h de hoje, antes do check-in ⇒ RECUSADA", () => {
    expect(eta("2026-12-10T04:00:00Z")?.code).toBe("eta_madrugada_before_checkin"); // 10/12 01:00
  });

  it("mensagem no dia da entrada às 10h ⇒ 02h é a madrugada da noite de entrada (chegada tardia) ⇒ segue a política", () => {
    const r = eta("2026-12-10T13:00:00Z"); // 10/12 10:00
    expect(r?.code).not.toBe("eta_madrugada_before_checkin");
    expect(r?.outcome).not.toBe("refused");
  });

  it("mensagem dias antes (ambígua) ⇒ mantém a convenção da madrugada da noite de entrada", () => {
    expect(eta("2026-12-05T13:00:00Z")?.code).not.toBe("eta_madrugada_before_checkin");
  });

  it("o roteiro manda explicar a diária de véspera e não declarar a previsão", () => {
    const p = buildSystemPrompt("airbnb");
    expect(p).toMatch(/exige reservar também a diária de véspera/);
    expect(p).toMatch(/sem handoff e sem guestEtas/);
  });
});

// ───────────────────────── 2. Elogio e extensão (uma vez só) ─────────────────────────

describe("CENÁRIO 2 · hóspede elogia a estadia e a IA sugere extensão no máximo uma vez", () => {
  const SUGGESTION = "Que bom que estão gostando! A noite de sábado está livre: se quiserem ficar mais, dá para incluir essa diária na sua reserva pela plataforma.";
  const ctxOf = (messages: HistoryMessage[]) =>
    ({ history: { status: "available", messages, omittedOlder: 0 } }) as unknown as Pick<ConversationContext, "history">;
  const check = (reply: string, messages: HistoryMessage[]) =>
    checkReplyAgainstDecision(
      { ...(v6() as unknown as ModelDecision), reply, commitments: [], commitmentKinds: [], handoff: { needed: false, question: null, urgency: null } } as ModelDecision,
      { officialCheckin: "15:00", officialCheckout: "11:00", hasStay: true, ...extensionHistoryOf(ctxOf(messages)) },
      { credentialReleaseAllowed: false, lateCheckoutAuthorizedTime: null, humanOwnershipActive: false },
    ).blocks;
  const msg = (id: string, speaker: HistoryMessage["speaker"], text: string): HistoryMessage => ({ id, speaker, text, createdAt: null });

  it("primeiro elogio ⇒ a sugestão passa", () => {
    expect(check(SUGGESTION, [msg("g1", "guest", "O apartamento é maravilhoso, estamos amando!")])).not.toContain("text_extension_repeated");
  });

  it("novo elogio depois de já termos sugerido ⇒ repetir a sugestão é BARRADO (nova tentativa sem ela)", () => {
    const h = [
      msg("g1", "guest", "O apartamento é maravilhoso!"),
      msg("a1", "previous_ai", SUGGESTION),
      msg("g2", "guest", "Sério, que vista linda, parabéns pelo lugar"),
    ];
    expect(check("Fico feliz! Se quiserem, ainda dá para incluir a diária de sábado na sua reserva.", h)).toContain("text_extension_repeated");
    // agradecer sem repetir a oferta passa
    expect(check("Fico muito feliz que estejam aproveitando a vista!", h)).not.toContain("text_extension_repeated");
  });

  it("o próprio hóspede pede para ficar mais ⇒ responder sobre a diária não é repetição", () => {
    const h = [msg("a1", "previous_ai", SUGGESTION), msg("g2", "guest", "Pensamos melhor: dá para ficar mais uma noite?")];
    expect(check("Dá sim: a noite de sábado está livre, é só incluir essa diária na sua reserva pela plataforma.", h)).not.toContain("text_extension_repeated");
  });

  it("detectores: negativa não é sugestão; diária de véspera não é extensão", () => {
    expect(suggestsStayExtension("Infelizmente não é possível estender a estadia, já há outro check-in.")).toBe(false);
    expect(suggestsStayExtension("Para chegar às 2h seria preciso incluir a diária de véspera na sua reserva.")).toBe(false);
    expect(suggestsStayExtension(SUGGESTION)).toBe(true);
    expect(asksToExtendStay("Será que conseguimos estender a estadia?")).toBe(true);
    expect(asksToExtendStay("Que lugar lindo!")).toBe(false);
  });
});

// ───────────────────────── 3. Foto da chave na mesa ao sair ─────────────────────────

describe("CENÁRIO 3 · hóspede manda foto da chave na mesa ao sair", () => {
  it("foto sem trecho literal ⇒ o marco de saída é recusado e o cartão não baixa", () => {
    const rows: Row[] = [{ speaker: "guest", text: "[Foto enviada pelo hóspede]", at: "2026-12-13T13:30:00Z" }];
    const r = evaluateOpsSignals({
      decision: {
        ...base(),
        hospitalityMilestone: { kind: "checkout_confirmed", evidence: ["hist:guest:h1"] },
        milestoneQuote: null,
      } as ModelDecision,
      history: entries(rows),
      phase: "in_stay",
      timezone: TZ,
      now: new Date("2026-12-13T13:31:00Z"),
      reservation: { id: "r1", status: "confirmed", checkinDate: "2026-12-10", checkoutDate: "2026-12-13" },
      conversation: { status: "ai", assignedTo: null, handoffReason: null, handoffUrgency: null, aiPaused: false, pausedUntil: null },
      cards: { checkin: { status: "done", doneAt: "2026-12-10T18:00:00Z", arrivalTimeOverride: null, arrivalTimeSource: null, mutedUntil: null, lateCheckoutTime: null, lateCheckoutApprovedAt: null }, checkout: null },
      property: { checkinTime: "15:00", checkinTimeMax: null, checkoutTime: "11:00", checkoutTimeMin: null },
      defaultHandoffReason: "PADRAO",
    });
    const out = r.find((e) => e.action === "checkout_done");
    expect(out?.outcome).toBe("refused");
    expect(out?.code).toBe("quote_missing");
  });

  it("o roteiro trata a foto como confirmação: despedida curta e sem marco (código em foto: regra geral de fotos)", () => {
    const p = buildSystemPrompt("airbnb");
    expect(p).toMatch(/Foto das chaves, do cofre ou do imóvel no dia da saída é confirmação de check-out/);
    expect(p).toMatch(/não declare hospitalityMilestone/);
    expect(p).toMatch(/nunca repete códigos que apareçam em fotos/);
  });
});

// ───────────────────────── 4. Lâmpada queimada (detalhe menor) ─────────────────────────

describe("CENÁRIO 4 · hóspede relata lâmpada queimada (detalhe menor)", () => {
  const TEXT = "Oi! A lâmpada do abajur do quarto queimou, mas tudo certo por aqui.";
  const signal = { item: "lâmpada do abajur do quarto queimada", evidence: ["hist:guest:h1"], quote: "A lâmpada do abajur do quarto queimou" };
  const input = (over: Partial<DeferredMaintenanceInput> = {}): DeferredMaintenanceInput => ({
    signal,
    handoffUrgency: null,
    phase: "in_stay",
    reservation: { id: "r1", status: "confirmed", checkinDate: "2026-12-10", checkoutDate: "2026-12-13" },
    history: entries([{ speaker: "guest", text: TEXT, at: "2026-12-11T15:00:00Z" }]),
    ...over,
  });

  it("vira pendência baixa presa ao checkout desta reserva", () => {
    const r = evaluateDeferredMaintenance(input());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.task).toMatchObject({ reservationId: "r1", dueDate: "2026-12-13" });
    expect(r.task.title).toBe(`${DEFERRED_MAINTENANCE_TITLE_PREFIX}Lâmpada do abajur do quarto queimada`);
  });

  it.each([
    [{ handoffUrgency: "high" as const }, "urgent_handoff"],
    [{ phase: "pre_stay" as const }, "not_in_stay"],
    [{ reservation: null }, "no_reservation"],
    [{ signal: { ...signal, quote: "o chuveiro explodiu" } }, "quote_not_in_message"],
    [{ signal: { ...signal, item: "trocar a senha 4521 do cofre" } }, "item_unsafe"],
  ])("travas: %o ⇒ %s", (over, code) => {
    expect(evaluateDeferredMaintenance(input(over as Partial<DeferredMaintenanceInput>))).toEqual({ ok: false, code });
  });

  it("decisão do modelo: chave opcional da v6 (ausente ⇒ nula; malformada ⇒ nula; nunca derruba a resposta)", () => {
    const raw = v6() as unknown as Record<string, unknown>;
    const parsed = parseDecision({ ...raw, deferredMaintenance: signal });
    expect(parsed.ok && parsed.decision.deferredMaintenance).toEqual(signal);
    const without = parseDecision(raw);
    expect(without.ok && (without.decision.deferredMaintenance ?? null)).toBeNull();
    const bad = parseDecision({ ...raw, deferredMaintenance: { item: 3 } });
    expect(bad.ok && bad.decision.deferredMaintenance).toBeNull();
  });

  const turn = { propertyId: "p1", tenantId: "owner1", conversationId: "c1", messageId: "m1" } as unknown as ValidatedTurn;
  const state: OpsState = {
    conversation: null,
    reservation: { id: "r1", status: "confirmed", checkinDate: "2026-12-10", checkoutDate: "2026-12-13" },
    cards: null,
    property: null,
  };
  const history = {
    status: "available",
    entries: [{ ref: "hist:guest:h1", messageId: "m1", speaker: "guest", text: TEXT, at: "2026-12-11T15:00:00Z" }],
  } as never;

  it("bastidores em live: grava a pendência (sem prestador, sem push, sem texto ao hóspede)", async () => {
    const writes: DeferredMaintenanceWriteRequest[] = [];
    const r = await runDeferredMaintenance(
      { turn, decision: { handoff: { needed: false, question: null, urgency: null }, deferredMaintenance: signal }, history, phase: "in_stay" },
      { env: {}, loadState: async () => state, write: async (req) => (writes.push(req), { ok: true, status: "created" }) },
    );
    expect(r).toEqual({ status: "written", result: { ok: true, status: "created" } });
    expect(writes[0]).toMatchObject({ accountOwnerId: "owner1", propertyId: "p1", task: { reservationId: "r1", dueDate: "2026-12-13" } });
  });

  it("shadow só avalia; off nem lê o estado", async () => {
    let loaded = 0;
    const deps = { loadState: async () => (loaded++, state), write: async () => { throw new Error("não deveria gravar"); } };
    const d = { turn, decision: { handoff: { needed: false, question: null, urgency: null }, deferredMaintenance: signal }, history, phase: "in_stay" as const };
    expect(await runDeferredMaintenance(d, { ...deps, env: { GUEST_AI_OPS_MODE: "shadow" } })).toEqual({ status: "shadow" });
    expect(await runDeferredMaintenance(d, { ...deps, env: { GUEST_AI_OPS_MODE: "off" } })).toEqual({ status: "off" });
    expect(loaded).toBe(1);
  });

  it("escrita: prioridade baixa, manutenção, checklist da limpeza, presa ao checkout; idempotente e com teto", async () => {
    const inserted: Array<Record<string, unknown>> = [];
    let existing: Array<{ title: string }> = [];
    const db = {
      from: () => {
        const q = {
          select: () => q,
          eq: () => q,
          like: () => Promise.resolve({ data: existing, error: null }),
          insert: (row: Record<string, unknown>) => (inserted.push(row), Promise.resolve({ error: null })),
        };
        return q;
      },
    };
    const ev = evaluateDeferredMaintenance(input());
    if (!ev.ok) throw new Error("avaliação deveria passar");
    const req = { accountOwnerId: "owner1", propertyId: "p1", task: ev.task };
    expect(await writeDeferredMaintenanceTask(req, { db })).toEqual({ ok: true, status: "created" });
    expect(inserted[0]).toMatchObject({
      category: "maintenance",
      priority: "low",
      show_in_cleaning: true,
      reservation_id: "r1",
      due_date: "2026-12-13",
      account_owner_id: "owner1",
      property_id: "p1",
    });
    existing = [{ title: ev.task.title }];
    expect(await writeDeferredMaintenanceTask(req, { db })).toEqual({ ok: true, status: "exists" });
    existing = Array.from({ length: 5 }, (_, i) => ({ title: `${DEFERRED_MAINTENANCE_TITLE_PREFIX}item ${i}` }));
    expect(await writeDeferredMaintenanceTask(req, { db })).toEqual({ ok: true, status: "limit_reached" });
    expect(inserted).toHaveLength(1);
  });

  it("o roteiro manda declarar o detalhe menor e não acionar ninguém no primeiro momento", () => {
    const p = buildSystemPrompt("airbnb");
    expect(p).toMatch(/nesse primeiro momento, sem handoff, e declare deferredMaintenance/);
    expect(p).toContain('"deferredMaintenance": null | {"item"');
  });
});
