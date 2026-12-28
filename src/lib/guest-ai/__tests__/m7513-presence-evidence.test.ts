/**
 * M7.5.13 · GUEST-MATERIAL-ARRIVAL-EVIDENCE — oráculo da evidência de presença (modo sombra).
 * Determinístico, sem chamada paga: o leitor é substituído por leituras fixas. Valores sintéticos.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { StaffAgreements } from "@/lib/staff-agreement";
import {
  evaluatePresence,
  parsePresenceReading,
  presencePrecheck,
  type PresenceHistoryEntry,
  type PresenceInput,
  type PresenceItem,
  type PresenceReading,
} from "@/lib/guest-ai/ops/presence-evidence";
import { presenceMode, runPresenceShadow, type PresenceRecordArgs } from "@/lib/guest-ai/ops/presence-shadow.server";
import { buildPresenceReaderInput, readPresenceEvidence, PRESENCE_READER_SYSTEM } from "@/lib/guest-ai/turn/presence-reader.server";
import type { OpsState } from "@/lib/guest-ai/data/ops-state.server";
import type { HistoryResult } from "@/lib/guest-ai/history";
import type { ValidatedTurn } from "@/lib/guest-ai/types";

const NOW = new Date("2026-12-11T13:00:00Z");
const TZ = "America/Sao_Paulo";
type Row = { speaker: PresenceHistoryEntry["speaker"]; text: string; at: string; media?: string };
const mk = (rows: Row[]): PresenceHistoryEntry[] =>
  rows.map((r, i) => ({
    ref: `hist:${r.speaker}:h${i + 1}`,
    messageId: `m${i + 1}`,
    speaker: r.speaker,
    text: r.text,
    at: r.at,
    mediaKind: r.media ?? null,
  }));
const G = (text: string, at = "2026-12-11T12:30:00Z", media?: string): Row => ({ speaker: "guest", text, at, ...(media ? { media } : {}) });
const ref = (n: number, who = "guest") => `hist:${who}:h${n}`;
const item = (over: Partial<PresenceItem> = {}): PresenceItem => ({
  kind: "use_report",
  refs: [ref(1)],
  temporal: "past_or_present_fact",
  confidence: "high",
  provenance: "first_person_experience",
  ...over,
});
const base = (rows: Row[], items: PresenceItem[], over: Partial<PresenceInput> = {}): PresenceInput => ({
  reading: { items, contradiction: false },
  history: mk(rows),
  phase: "in_stay",
  timezone: TZ,
  now: NOW,
  reservation: { id: "r1", status: "confirmed", checkinDate: "2026-12-10", checkoutDate: "2026-12-14" },
  conversation: { status: "ai", assignedTo: null, handoffReason: null, handoffUrgency: null, aiPaused: false, pausedUntil: null },
  card: null,
  cardsLoaded: true,
  ...over,
});
const code = (i: PresenceInput) => evaluatePresence(i).code;
const outcome = (i: PresenceInput) => evaluatePresence(i).outcome;

describe("M7.5.13 · aceita (P)", () => {
  it("P01 relato de uso consumado, alta confiança, estadia em curso, card pendente ⇒ teria concluído", () => {
    const r = evaluatePresence(base([G("Tomei banho e a água estava ótima")], [item()]));
    expect(r.outcome).toBe("would_conclude");
    expect(r.evidenceMessageId).toBe("m1");
    expect(r.countedCount).toBe(1);
  });
  it("P02 problema interno consumado (alta) ⇒ teria concluído", () => {
    expect(outcome(base([G("O chuveiro desarma o disjuntor")], [item({ kind: "in_property_problem" })]))).toBe("would_conclude");
  });
  it("P03 relato (high) + foto: a foto fica registrada mas NÃO conta (a imagem não é lida); a conclusão vem do relato", () => {
    const rows = [G("Usei o fogão agora"), G("", "2026-12-11T12:31:00Z", "image")];
    const items = [item(), item({ kind: "interior_photo", refs: [ref(2)], confidence: "high", provenance: "direct_observation" })];
    const r = evaluatePresence(base(rows, items));
    expect(r.outcome).toBe("would_conclude");
    expect(r.evidenceMessageId).toBe("m1");
    expect(r.itemCount).toBe(2);
    expect(r.countedCount).toBe(1);
    expect(r.items[1]).toMatchObject({ kind: "interior_photo", counted: false, code: "presence_photo_not_verified" });
  });
  it("P03b relato (medium) + foto (high) NÃO bastam: a foto nunca completa a suficiência", () => {
    const rows = [G("Usei o fogão agora"), G("", "2026-12-11T12:31:00Z", "image")];
    const items = [item({ confidence: "medium" }), item({ kind: "interior_photo", refs: [ref(2)], confidence: "high", provenance: "direct_observation" })];
    expect(code(base(rows, items))).toBe("presence_insufficient");
  });
  it("P04 relato de uso + problema interno (tipos diferentes, medium, mensagens distintas) ⇒ teria concluído", () => {
    const rows = [G("Fiz um café"), G("A tomada da sala está solta")];
    const items = [item({ confidence: "medium" }), item({ kind: "in_property_problem", refs: [ref(2)], confidence: "medium" })];
    expect(outcome(base(rows, items))).toBe("would_conclude");
  });
  it("P05 entrada antecipada registrada pela equipe no dia (pré-estadia) vale como fase", () => {
    const rows: Row[] = [
      { speaker: "team", text: "Prontinho, é só subir!", at: "2026-12-10T20:00:00Z" },
      G("Já tomei banho aqui", "2026-12-10T21:00:00Z"),
    ];
    const over: Partial<PresenceInput> = {
      phase: "pre_stay",
      now: new Date("2026-12-10T21:05:00Z"),
      reservation: { id: "r1", status: "confirmed", checkinDate: "2026-12-10", checkoutDate: "2026-12-14" },
    };
    const run = (agreements?: StaffAgreements) =>
      outcome(base(rows, [item({ refs: [ref(2)] })], { ...over, ...(agreements ? { agreements } : {}) }));
    const entry = { messageId: "m1", verdict: "granted", code: null, time: "17:00", templated: false, worded: false } as unknown as StaffAgreements["entry_time"];
    expect(run({ entry_time: entry, exit_time: null })).toBe("would_conclude");
    // sem a leitura da IA, nada foi liberado
    expect(run({ entry_time: null, exit_time: null })).not.toBe("would_conclude");
    expect(run()).not.toBe("would_conclude");
  });
});

describe("M7.5.13 · recusa (N)", () => {
  it("N01 foto sozinha ⇒ presence_photo_not_verified", () => {
    const i = base([G("", "2026-12-11T12:30:00Z", "image")], [item({ kind: "interior_photo", provenance: "direct_observation", confidence: "high" })]);
    expect(code(i)).toBe("presence_photo_not_verified");
  });
  it.each([
    ["N02 pergunta", "question"],
    ["N03 plano", "future_or_plan"],
    ["N04 hipótese", "hypothetical"],
  ] as const)("%s ⇒ presence_not_fact", (_n, temporal) => {
    expect(code(base([G("texto")], [item({ temporal })]))).toBe("presence_not_fact");
  });
  it("N05 confiança baixa nunca conta", () => {
    expect(code(base([G("x")], [item({ confidence: "low" })]))).toBe("presence_low_confidence");
  });
  it("N06 contradição ⇒ recusa", () => {
    const i = base([G("x")], [item()]);
    i.reading = { items: [item()], contradiction: true };
    expect(code(i)).toBe("presence_contradiction");
  });
  it("N07 pré-estadia sem entrada combinada ⇒ not_in_stay", () => {
    expect(code(base([G("x")], [item()], { phase: "pre_stay" }))).toBe("not_in_stay");
  });
  it("N08 card já concluído ⇒ card_done (idempotência)", () => {
    const card = { status: "done", doneAt: "2026-12-11T10:00:00Z", arrivalTimeOverride: null, arrivalTimeSource: null, mutedUntil: null, lateCheckoutTime: null, lateCheckoutApprovedAt: null };
    expect(code(base([G("x")], [item()], { card }))).toBe("card_done");
  });
  it("N08b card silenciado ⇒ card_muted", () => {
    const card = { status: "pending", doneAt: null, arrivalTimeOverride: null, arrivalTimeSource: null, mutedUntil: "2026-12-12T00:00:00Z", lateCheckoutTime: null, lateCheckoutApprovedAt: null };
    expect(code(base([G("x")], [item()], { card }))).toBe("card_muted");
  });
  it("N09 reserva cancelada ⇒ reservation_not_active; sem reserva ⇒ no_reservation", () => {
    const r = { id: "r1", status: "cancelled", checkinDate: "2026-12-10", checkoutDate: "2026-12-14" };
    expect(code(base([G("x")], [item()], { reservation: r }))).toBe("reservation_not_active");
    expect(code(base([G("x")], [item()], { reservation: null }))).toBe("no_reservation");
  });
  it("N10 mensagem da equipe como evidência ⇒ presence_not_guest", () => {
    const rows: Row[] = [{ speaker: "team", text: "Aproveite", at: "2026-12-11T12:30:00Z" }];
    expect(code(base(rows, [item({ refs: [ref(1, "team")] })]))).toBe("presence_not_guest");
  });
  it("N11 id inexistente ⇒ presence_evidence_unknown", () => {
    expect(code(base([G("x")], [item({ refs: ["hist:guest:h99"] })]))).toBe("presence_evidence_unknown");
  });
  it("N18 informação atribuída a terceiro ⇒ presence_not_first_hand", () => {
    expect(code(base([G("x")], [item({ provenance: "reported_by_other" })]))).toBe("presence_not_first_hand");
  });
  it("N19 referência genérica ⇒ presence_not_first_hand", () => {
    expect(code(base([G("x")], [item({ provenance: "general_reference" })]))).toBe("presence_not_first_hand");
  });
  it("N20 dois itens da MESMA mensagem não são independentes", () => {
    const items = [item({ confidence: "medium" }), item({ kind: "in_property_problem", confidence: "medium" })];
    expect(code(base([G("x")], items))).toBe("presence_insufficient");
  });
  it("N21 mesma mensagem repetida em dois itens do mesmo tipo ⇒ insuficiente", () => {
    const rows = [G("Usei o chuveiro"), G("Usei o chuveiro de novo")];
    const items = [item({ confidence: "medium" }), item({ refs: [ref(2)], confidence: "medium" })];
    expect(code(base(rows, items))).toBe("presence_insufficient");
  });
  it("N22 medium sozinho (sem segundo item) ⇒ insuficiente", () => {
    expect(code(base([G("x")], [item({ confidence: "medium" })]))).toBe("presence_insufficient");
  });
  it("N23 anexo fora da janela da reserva (antes da entrada) ⇒ presence_outside_window", () => {
    const i = base([G("x", "2026-12-08T12:00:00Z")], [item()]);
    expect(code(i)).toBe("presence_outside_window");
  });
  it("N23b mensagem depois da saída ⇒ fora da janela", () => {
    const i = base([G("x", "2026-12-20T12:00:00Z")], [item()]);
    expect(code(i)).toBe("presence_outside_window");
  });
  it("N23d mensagem depois da data de saída, com 'agora' também depois ⇒ fora da janela", () => {
    const i = base([G("x", "2026-12-15T12:00:00Z")], [item()], { now: new Date("2026-12-15T13:00:00Z") });
    expect(code(i)).toBe("presence_outside_window");
  });
  it("N23c data da mensagem inválida ou futura ⇒ fora da janela", () => {
    expect(code(base([G("x", "nao-e-data")], [item()]))).toBe("presence_outside_window");
    expect(code(base([G("x", "2026-12-11T18:00:00Z")], [item()]))).toBe("presence_outside_window");
  });
  it("N24 foto sem anexo de imagem na mensagem ⇒ presence_photo_unlinked", () => {
    const i = base([G("foto da sala")], [item({ kind: "interior_photo", provenance: "direct_observation" })]);
    expect(code(i)).toBe("presence_photo_unlinked");
  });
  it("N26 leitura inválida/ausente ⇒ falha fechada", () => {
    const i = base([G("x")], []);
    i.reading = null;
    expect(code(i)).toBe("presence_invalid_output");
  });
  it("N27 lista vazia ⇒ presence_no_evidence", () => {
    expect(code(base([G("x")], []))).toBe("presence_no_evidence");
  });
  it("N28 estado do card/conversa indisponível ⇒ state_unavailable", () => {
    expect(code(base([G("x")], [item()], { cardsLoaded: false }))).toBe("state_unavailable");
    expect(code(base([G("x")], [item()], { conversation: null }))).toBe("state_unavailable");
  });
  it("N29 sem fuso ⇒ no_timezone", () => {
    expect(code(base([G("x")], [item()], { timezone: null }))).toBe("no_timezone");
  });
  it("N30 sem registro de entrada antecipada em pré-estadia ⇒ not_in_stay (mesmo com a equipe falando de outra coisa)", () => {
    const rows: Row[] = [{ speaker: "team", text: "Boa tarde, tudo bem?", at: "2026-12-10T12:00:00Z" }, G("Tomei banho", "2026-12-10T13:00:00Z")];
    const i = base(rows, [item({ refs: [ref(2)] })], { phase: "pre_stay", now: new Date("2026-12-10T13:05:00Z") });
    expect(code(i)).toBe("not_in_stay");
  });
  it("N31 duas fotos não bastam", () => {
    const rows = [G("", "2026-12-11T12:30:00Z", "image"), G("", "2026-12-11T12:31:00Z", "image")];
    const items = [
      item({ kind: "interior_photo", refs: [ref(1)], provenance: "direct_observation", confidence: "high" }),
      item({ kind: "interior_photo", refs: [ref(2)], provenance: "direct_observation", confidence: "high" }),
    ];
    expect(code(base(rows, items))).toBe("presence_photo_not_verified");
  });
  it("N32 foto (high) + item inválido ⇒ continua só foto", () => {
    const rows = [G("", "2026-12-11T12:30:00Z", "image"), G("x")];
    const items = [
      item({ kind: "interior_photo", provenance: "direct_observation", confidence: "high" }),
      item({ refs: [ref(2)], temporal: "question" }),
    ];
    expect(code(base(rows, items))).toBe("presence_photo_not_verified");
  });
  it("N37 mensagem um minuto no futuro ⇒ fora da janela", () => {
    expect(code(base([G("x", "2026-12-11T13:01:00Z")], [item()]))).toBe("presence_outside_window");
  });
  it("N38 mensagem 59 minutos no futuro ⇒ fora da janela", () => {
    expect(code(base([G("x", "2026-12-11T13:59:00Z")], [item()]))).toBe("presence_outside_window");
  });
  it("N39 mensagem exatamente em 'agora' é aceita; um segundo depois, não", () => {
    expect(outcome(base([G("x", "2026-12-11T13:00:00Z")], [item()]))).toBe("would_conclude");
    expect(code(base([G("x", "2026-12-11T13:00:01Z")], [item()]))).toBe("presence_outside_window");
  });
});

describe("M7.5.13 · contrato de saída (fail-closed)", () => {
  const ok = { contradiction: false, presenceEvidence: [{ kind: "use_report", messageIds: ["hist:guest:h1"], temporal: "past_or_present_fact", confidence: "high", provenance: "first_person_experience" }] };
  it("aceita saída bem formada e lista vazia", () => {
    expect(parsePresenceReading(ok)?.items).toHaveLength(1);
    expect(parsePresenceReading({ contradiction: false, presenceEvidence: [] })?.items).toEqual([]);
  });
  const mutate = (f: (o: any) => void) => {
    const o = JSON.parse(JSON.stringify(ok));
    f(o);
    return o;
  };
  it.each([
    ["N33 contradiction ausente", (o: any) => delete o.contradiction],
    ["N33b contradiction não booleana", (o: any) => (o.contradiction = "false")],
    ["N34 temporal ausente", (o: any) => delete o.presenceEvidence[0].temporal],
    ["N34b temporal inválido", (o: any) => (o.presenceEvidence[0].temporal = "agora")],
    ["N35 confidence inválida", (o: any) => (o.presenceEvidence[0].confidence = "very_high")],
    ["N35b provenance ausente", (o: any) => delete o.presenceEvidence[0].provenance],
    ["N36 kind inválido", (o: any) => (o.presenceEvidence[0].kind = "arrived")],
    ["ids vazios", (o: any) => (o.presenceEvidence[0].messageIds = [])],
    ["ids não string", (o: any) => (o.presenceEvidence[0].messageIds = [1])],
    ["lista ausente", (o: any) => delete o.presenceEvidence],
    ["lista grande demais", (o: any) => (o.presenceEvidence = Array.from({ length: 7 }, () => o.presenceEvidence[0] ?? {}))],
    ["item não objeto", (o: any) => (o.presenceEvidence = ["x"])],
  ])("%s ⇒ null", (_n, f) => {
    expect(parsePresenceReading(mutate(f))).toBeNull();
  });
  it("um item inválido invalida a leitura inteira", () => {
    const o = mutate((x) => x.presenceEvidence.push({ kind: "use_report" }));
    expect(parsePresenceReading(o)).toBeNull();
  });
  it("não-objeto ⇒ null", () => {
    expect(parsePresenceReading(null)).toBeNull();
    expect(parsePresenceReading([])).toBeNull();
    expect(parsePresenceReading("x")).toBeNull();
  });
});

// ───────────── modo sombra (executor) ─────────────
const TURN = {
  surface: "airbnb",
  conversationId: "c1000000-0000-4000-8000-000000000001",
  messageId: "e1000000-0000-4000-8000-000000000001",
  propertyId: "b1000000-0000-4000-8000-000000000001",
  tenantId: "a1000000-0000-4000-8000-000000000001",
  guestSessionId: "airbnb:x",
  conversationStatus: "ai",
  reservationId: "r1000000-0000-4000-8000-000000000001",
  messageCreatedAt: null,
} as unknown as ValidatedTurn;
const STATE: OpsState = {
  conversation: { status: "ai", assignedTo: null, handoffReason: null, handoffUrgency: null, aiPaused: false, pausedUntil: null },
  reservation: { id: "r1000000-0000-4000-8000-000000000001", status: "confirmed", checkinDate: "2026-12-10", checkoutDate: "2026-12-14" },
  cards: {
    checkin: { status: "pending", doneAt: null, arrivalTimeOverride: null, arrivalTimeSource: null, mutedUntil: null, lateCheckoutTime: null, lateCheckoutApprovedAt: null },
    checkout: null,
  },
  property: null,
};
const history = (): HistoryResult =>
  ({
    status: "available",
    entries: [
      { ref: "hist:guest:h1", messageId: "m1", speaker: "guest", channel: "airbnb", at: "2026-12-11T12:30:00Z", text: "SEGREDO-TEXTO-DO-HOSPEDE tomei banho", media: null, delivery: "delivered", current: true },
    ],
  }) as unknown as HistoryResult;
const run = (over: Record<string, unknown> = {}) => {
  const record = vi.fn(async (_a: PresenceRecordArgs) => ({ data: { result: "recorded" }, error: null }));
  const read = vi.fn(async (): Promise<PresenceReading | null> => ({ items: [item()], contradiction: false }));
  const loadState = vi.fn(async () => STATE);
  const p = runPresenceShadow(
    {
      turn: TURN,
      history: history(),
      phase: "in_stay",
      timezone: TZ,
      checkInAt: "2026-12-10T18:00:00Z",
      suggestionId: null,
      regularEvaluated: false,
      traceId: "t",
      remainingMs: () => 20_000,
      signal: new AbortController().signal,
      ...over,
    },
    { env: { GUEST_AI_PRESENCE_MODE: "shadow", ...((over.env as object) ?? {}) }, now: () => NOW, loadState, read, record: (over.record as typeof record) ?? record },
  );
  return { p, record, read, loadState };
};

describe("M7.5.13 · modo sombra", () => {
  it("S01 desligado por padrão: ausente ou outro valor ⇒ nada roda", async () => {
    expect(presenceMode({})).toBe("off");
    expect(presenceMode({ GUEST_AI_PRESENCE_MODE: "on" })).toBe("off");
    expect(presenceMode({ GUEST_AI_PRESENCE_MODE: "live" })).toBe("off");
    expect(presenceMode({ GUEST_AI_PRESENCE_MODE: "shadow" })).toBe("shadow");
    const record = vi.fn();
    const read = vi.fn();
    const r = await runPresenceShadow(
      { turn: TURN, history: history(), phase: "in_stay", timezone: TZ, checkInAt: null, suggestionId: null, regularEvaluated: false, traceId: "t", remainingMs: () => 9e3, signal: new AbortController().signal },
      { env: {}, read, record, loadState: async () => STATE },
    );
    expect(r.status).toBe("off");
    expect(read).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });
  it("S02 em sombra, evidência suficiente ⇒ grava would_conclude, sem texto e sem escrita em card", async () => {
    const { p, record } = run();
    const r = await p;
    expect(r.status).toBe("recorded");
    expect(record).toHaveBeenCalledTimes(1);
    const a = record.mock.calls[0]![0];
    expect(a.p_outcome).toBe("would_conclude");
    expect(a.p_code).toBeNull();
    expect(a.p_evidence_message_id).toBe("m1");
    expect(a.p_policy_version).toBe("presence-policy.1");
    expect(a.p_contract_version).toBe("presence.1");
    expect(a.p_prompt_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(a.p_prompt_hash).toBe(createHash("sha256").update(PRESENCE_READER_SYSTEM).digest("hex"));
    expect(a.p_regular_path).toBe("none");
    expect(JSON.stringify(a)).not.toContain("SEGREDO-TEXTO-DO-HOSPEDE");
    expect(Object.keys(a).some((k) => /text|quote|body/.test(k))).toBe(false);
    for (const it of a.p_items as Array<Record<string, unknown>>) expect(Object.keys(it).sort()).toEqual(["code", "confidence", "counted", "kind", "provenance", "temporal"]);
  });
  it("S03 travas objetivas falham ⇒ NÃO paga a leitura e não grava", async () => {
    const { p, read, record } = run({ phase: "pre_stay" });
    const r = await p;
    expect(r).toEqual({ status: "skipped", code: "not_in_stay" });
    expect(read).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });
  it("S04 leitor falhou (null) ⇒ grava recusa presence_invalid_output (nenhum efeito no card)", async () => {
    const record = vi.fn(async () => ({ data: { result: "recorded" }, error: null }));
    const r = await runPresenceShadow(
      { turn: TURN, history: history(), phase: "in_stay", timezone: TZ, checkInAt: null, suggestionId: null, regularEvaluated: true, traceId: "t", remainingMs: () => 9e3, signal: new AbortController().signal },
      { env: { GUEST_AI_PRESENCE_MODE: "shadow" }, now: () => NOW, loadState: async () => STATE, read: async () => null, record },
    );
    expect(r.status).toBe("recorded");
    expect((record.mock.calls[0] as unknown as [PresenceRecordArgs])[0]).toMatchObject({ p_outcome: "refused", p_code: "presence_invalid_output", p_regular_path: "evaluated" });
  });
  it("S05 falha na gravação da auditoria ⇒ record_failed (nada a desfazer: sombra não transiciona)", async () => {
    const record = vi.fn(async () => ({ data: null, error: { code: "x" } }));
    const { p } = run({ record });
    expect((await p).status).toBe("record_failed");
  });
  it("S06 mesma mensagem gravada duas vezes (concorrência) ⇒ 'exists' é aceito, uma só linha no banco", async () => {
    const record = vi.fn(async () => ({ data: { result: "exists" }, error: null }));
    const { p } = run({ record });
    expect((await p).status).toBe("recorded");
  });
  it("S07 exceção em qualquer etapa ⇒ error, nunca lança", async () => {
    const r = await runPresenceShadow(
      { turn: TURN, history: history(), phase: "in_stay", timezone: TZ, checkInAt: null, suggestionId: null, regularEvaluated: false, traceId: "t", remainingMs: () => 9e3, signal: new AbortController().signal },
      { env: { GUEST_AI_PRESENCE_MODE: "shadow" }, loadState: async () => { throw new Error("x"); } },
    );
    expect(r.status).toBe("error");
  });
  it("S08 piloto por imóvel respeitado", async () => {
    const { p, read } = run({ env: { GUEST_AI_OPS_PROPERTY_IDS: "outro-imovel" } });
    expect((await p).status).toBe("property_not_in_pilot");
    expect(read).not.toHaveBeenCalled();
  });
  it("S09 sem histórico ⇒ no_history", async () => {
    const { p } = run({ history: null });
    expect((await p).status).toBe("no_history");
  });
});

describe("M7.5.13 · isolamento (fonte)", () => {
  const ROOT = path.resolve(__dirname, "..");
  const read = (f: string) => fs.readFileSync(path.join(ROOT, f), "utf8");
  it("o módulo de sombra não tem porta de escrita em card nem usa o executor de ações", () => {
    const src = read("ops/presence-shadow.server.ts");
    expect(src).not.toMatch(/applyOpsAction|guest_ai_ops_claim|guest_ai_ops_finish|guest-ai-ops-apply|checkin_done/);
  });
  it("o módulo puro não herda a trava léxica do caminho literal", () => {
    const src = read("ops/presence-evidence.ts");
    expect(src).not.toMatch(/lexicalGuard|from "\.\/lexical"/);
  });
  it("o extrator dos marcos literais e o prompt do sistema não foram alterados por esta etapa (sem presenceEvidence)", () => {
    expect(read("turn/ops-extractor.server.ts")).not.toMatch(/presenceEvidence/);
    expect(read("system-prompt.ts")).not.toMatch(/presenceEvidence/);
  });
  it("o gancho no turno só roda sem `ops` substituído e fora do caminho de decisão", () => {
    const src = read("turn/generate.server.ts");
    expect(src).toMatch(/deps\.presenceShadow \?\? \(deps\.ops \? null/);
  });
  it("a porta de auditoria é de lista fechada (só guest_ai_presence_record) e separada da porta das ações", () => {
    const c = read("data/client.server.ts");
    expect(c).toMatch(/PRESENCE_RPC_FUNCTIONS = \["guest_ai_presence_record"\] as const/);
    expect(c).toMatch(/if \(!\(PRESENCE_RPC_FUNCTIONS as readonly string\[\]\)\.includes\(fn\)\) return/);
  });
  it("a migration confere conversa⇄reserva e guarda SHA-256 completo", () => {
    const sql = fs.readFileSync(path.resolve(__dirname, "../../../../supabase/migrations/20261219120000_guest_ai_presence_shadow.sql"), "utf8");
    expect(sql).toMatch(/c\.reservation_id = r\.id/);
    expect(sql).toMatch(/prompt_hash ~ '\^\[0-9a-f\]\{64\}\$'/);
  });
  it("a precheck é a mesma usada antes de pagar a leitura", () => {
    expect(typeof presencePrecheck).toBe("function");
  });
});

// ───────────── leitor (Gateway real, transporte falso) ─────────────
import { TEST_COST } from "@/lib/ai-cost/__tests__/test-cost";
import { GUEST_AI_RESERVE_MODEL } from "@/lib/guest-ai/orchestrator/contracts";
import type { ProviderRequest } from "@/lib/guest-ai/llm/providers/types";
import { fakeProvider, okJson } from "./helpers/turn-provider";

const readerInput = (over: Record<string, unknown> = {}) => ({
  history: {
    status: "available",
    entries: [
      { ref: "hist:guest:h1", messageId: "m1", speaker: "guest", channel: "airbnb", at: "2026-12-11T12:30:00Z", text: "A senha do wifi é Abc12345 e eu tomei banho", media: null, delivery: "delivered", current: true },
      { ref: "hist:guest:h2", messageId: "m2", speaker: "guest", channel: "airbnb", at: "2026-12-11T12:31:00Z", text: "", media: { kind: "image", durationMs: null, derivedText: { status: "missing" } }, delivery: "delivered", current: true },
    ],
  } as unknown as HistoryResult,
  phase: "in_stay" as const,
  timezone: TZ,
  checkInAt: "2026-12-10T18:00:00Z",
  now: NOW,
  traceId: "t",
  cost: TEST_COST,
  remainingMs: () => 20_000,
  signal: new AbortController().signal,
  ...over,
});
const goodBody = { contradiction: false, presenceEvidence: [{ kind: "use_report", messageIds: ["hist:guest:h1"], temporal: "past_or_present_fact", confidence: "high", provenance: "first_person_experience" }] };

describe("M7.5.13 · leitor de presença", () => {
  it("o prompt não traz lista de palavras nem regra de decisão em código: só contrato e critérios de leitura", () => {
    expect(PRESENCE_READER_SYSTEM).toMatch(/presenceEvidence/);
    expect(PRESENCE_READER_SYSTEM).not.toMatch(/regex|\|\s*"banho"|palavras-chave/i);
  });
  it("o prompt diz que a imagem não é lida e não vale como prova", () => {
    expect(PRESENCE_READER_SYSTEM).toMatch(/NÃO vê o conteúdo da imagem/);
  });
  it("a entrada marca mídia de imagem e varre segredo", () => {
    const u = buildPresenceReaderInput(readerInput())!;
    expect(u).toContain('"midia":"image"');
    expect(u).not.toContain("Abc12345");
  });
  it("sem fuso ou sem histórico ⇒ nada", () => {
    expect(buildPresenceReaderInput(readerInput({ timezone: null }))).toBeNull();
    expect(buildPresenceReaderInput(readerInput({ history: null }))).toBeNull();
  });
  it("ponta a ponta: modelo Reserva, raciocínio low, saída validada", async () => {
    let seen: ProviderRequest | null = null;
    const p = fakeProvider(() => okJson(goodBody));
    const spy = { ...p, complete: async (req: ProviderRequest, s: AbortSignal) => ((seen = req), p.complete(req, s)) };
    const r = await readPresenceEvidence(readerInput(), { provider: spy, log: () => {} });
    expect(r?.items).toHaveLength(1);
    expect(seen!.spec.id).toBe(GUEST_AI_RESERVE_MODEL);
    expect(seen!.reasoningEffort).toBe("low");
  });
  it("contrato inválido, JSON ruim, erro do provedor, prazo curto ou abortado ⇒ null", async () => {
    expect(await readPresenceEvidence(readerInput(), { provider: fakeProvider(okJson({ presenceEvidence: [] })), log: () => {} })).toBeNull();
    const bad = { kind: "ok", text: "não é json", finishReason: "stop", usage: null, requestId: null } as never;
    expect(await readPresenceEvidence(readerInput(), { provider: fakeProvider(bad), log: () => {} })).toBeNull();
    const err = { kind: "error", error: { code: "bad_request", retryable: false }, usage: null, requestId: null } as never;
    expect(await readPresenceEvidence(readerInput(), { provider: fakeProvider(err), log: () => {} })).toBeNull();
    const short = fakeProvider(okJson(goodBody));
    expect(await readPresenceEvidence(readerInput({ remainingMs: () => 800 }), { provider: short, log: () => {} })).toBeNull();
    expect(short.calls).toBe(0);
    const ac = new AbortController();
    ac.abort();
    expect(await readPresenceEvidence(readerInput({ signal: ac.signal }), { provider: short, log: () => {} })).toBeNull();
    expect(short.calls).toBe(0);
  });
});
