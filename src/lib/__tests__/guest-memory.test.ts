/**
 * MEMÓRIA DO HÓSPEDE · processo pós-checkout: validação da saída (evidência, isolamento hospitalidade ×
 * avaliação interna, guard de segredos), fatos objetivos de horário, montagem dentro do limite técnico de
 * tamanho e o ciclo completo (uma chamada por ciclo, tentativas × adiamentos, posse, desligamento). Sem rede.
 */
import { OPEN_STORED_TEXT } from "@/lib/guest-ai/__tests__/helpers/open-stored-text";
import type { StoredTextGuard } from "@/lib/guest-ai/data/credentials.server";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
const pushed: Array<{ title: string; body: string }> = [];
vi.mock("@/lib/saas-admin-push.server", () => ({
  notifySaasAdmins: async (p: { title: string; body: string }) => (pushed.push(p), { sent: 1, failed: 0 }),
}));
import type { ExtractInput } from "@/lib/guest-ai-learning/extractor.server";
import {
  ASSESSMENT_DIMENSIONS,
  StayMemoryOutputError,
  hospitalityRisk,
  sanitizeHospitalityNotes,
  validateStayMemoryOutput,
  type StayMemoryResult,
} from "@/lib/guest-memory/contracts";
import {
  GUEST_MEMORY_SYSTEM_PROMPT,
  buildStayMemoryPrompt,
  deriveStayFacts,
  type StayMessage,
} from "@/lib/guest-memory/prompt";
import {
  GUEST_MEMORY_CONCURRENCY,
  GUEST_MEMORY_CONTEXT_MARGIN_TOKENS,
  GUEST_MEMORY_FETCH_LIMIT,
  GUEST_MEMORY_LEASE_SECONDS,
  GUEST_MEMORY_MAX_OUTPUT_TOKENS,
  GUEST_MEMORY_REQUEST_WAIT_MS,
  GUEST_MEMORY_START_WINDOW_MS,
  GUEST_MEMORY_TIMEOUT_MS,
  createSupabaseGuestMemoryStore,
  guestMemoryConfig,
  stayReadyAt,
  guestMemoryInputLimits,
  isCompanionSession,
  runGuestMemoryCycle,
  withinAiOn,
  type AiOnPeriod,
  type BindResult,
  type ClaimResult,
  type ProfileResult,
  type GuestMemoryStore,
  type PendingStay,
  type ProfileMemory,
  type StayMaterial,
} from "@/lib/guest-memory/worker.server";
import { modelSpec } from "@/lib/guest-ai/llm/models";
import { failure } from "@/lib/guest-ai/llm/errors";

import type {
  LlmProvider,
  ProviderOutcome,
  ProviderRequest,
} from "@/lib/guest-ai/llm/providers/types";
import { LIMITS, llmMessageText } from "@/lib/guest-ai/llm/contracts";
import { GUEST_PROFILE_COLUMNS } from "@/lib/guest-ai/data/projections";

const REFS = new Set(["msg:1", "msg:2", "msg:3", "fato:checkin_confirmado_antes_do_horario"]);
const dim = (nivel: string, resumo: string, evidencias: string[] = []) => ({
  nivel,
  resumo,
  evidencias,
});
const output = (over: Record<string, unknown> = {}) => ({
  estadia: {
    hospitalidade: [
      { categoria: "preferencia", texto: "Pediu travesseiros extras", evidencias: ["msg:1"] },
      { categoria: "rotina", texto: "Sem evidência", evidencias: [] },
      { categoria: "preferencia", texto: "Evidência inventada", evidencias: ["msg:99"] },
    ],
    avaliacao: {
      comunicacao: dim("positivo", "Respondeu rápido e com cordialidade", ["msg:2"]),
      regras_e_horarios: dim("atencao", "Check-in confirmado 2h antes do horário oficial", [
        "fato:checkin_confirmado_antes_do_horario",
      ]),
      cuidado_com_o_imovel: dim("atencao", "Sem registro da equipe", []),
      incidentes: dim("sem_dados", ""),
    },
  },
  consolidado: {
    notas_de_hospitalidade: [
      { categoria: "preferencia", texto: "Gosta de travesseiros extras" },
      {
        categoria: "orientacao_operacional",
        texto: "Costuma pedir saída tardia; reforçar gentilmente o horário oficial de saída",
      },
      { categoria: "outro", texto: "Causou dano na toalha" },
      { categoria: "outro", texto: "Chegou sem avisar antes do horário" },
    ],
    avaliacao_interna: {
      comunicacao: { nivel: "positivo", resumo: "Comunicação boa nas estadias" },
      regras_e_horarios: { nivel: "atencao", resumo: "Tende a chegar antes do horário" },
      cuidado_com_o_imovel: { nivel: "inventado", resumo: "x" },
      incidentes: { nivel: "neutro", resumo: "" },
    },
  },
  ...over,
});

describe("Memória pós-checkout · validação da saída do modelo", () => {
  it("estadia: hospitalidade só com evidência real; dimensão sem evidência vira sem_dados", () => {
    const r = validateStayMemoryOutput(output(), REFS);
    expect(r.summary.hospitalidade).toEqual([
      { categoria: "preferencia", texto: "Pediu travesseiros extras", evidencias: ["msg:1"] },
    ]);
    expect(r.summary.avaliacao.comunicacao).toEqual(
      dim("positivo", "Respondeu rápido e com cordialidade", ["msg:2"]),
    );
    expect(r.summary.avaliacao.regras_e_horarios.nivel).toBe("atencao");
    expect(r.summary.avaliacao.cuidado_com_o_imovel).toEqual(dim("sem_dados", "", []));
    expect(r.summary.fonte).toBe("modelo");
  });

  it("ISOLAMENTO: julgamento, dano ou incidente nunca entra na hospitalidade; fica só na avaliação interna", () => {
    const r = validateStayMemoryOutput(output(), REFS);
    expect(r.behavioralNotes.map((n) => n.texto)).toEqual([
      "Gosta de travesseiros extras",
      "Costuma pedir saída tardia; reforçar gentilmente o horário oficial de saída",
    ]);
    expect(r.internalAssessment.regras_e_horarios).toEqual({
      nivel: "atencao",
      resumo: "Tende a chegar antes do horário",
    });
    expect(r.internalAssessment.cuidado_com_o_imovel).toEqual({ nivel: "sem_dados", resumo: "" });
    expect(r.internalAssessment.incidentes).toEqual({ nivel: "sem_dados", resumo: "" });
    expect(JSON.stringify(r.behavioralNotes)).not.toMatch(/dano|antes do horário|Tende/);
  });

  it("guard de segredos na saída: código de acesso é saneado ou o item sai", () => {
    const notes = sanitizeHospitalityNotes([
      { categoria: "cuidado", texto: "A senha da porta é 7319-4471, usar sempre" },
    ]);
    expect(JSON.stringify(notes)).not.toContain("7319-4471");
  });

  it("estrutura inválida ⇒ erro fechado (nunca grava)", () => {
    expect(() => validateStayMemoryOutput(null, REFS)).toThrow(StayMemoryOutputError);
    expect(() => validateStayMemoryOutput({ estadia: {} }, REFS)).toThrow(StayMemoryOutputError);
    expect(() => validateStayMemoryOutput([1], REFS)).toThrow(StayMemoryOutputError);
  });

  it("o prompt do processo separa as duas partes e exige evidência", () => {
    expect(GUEST_MEMORY_SYSTEM_PROMPT).toMatch(/duas partes que nunca se misturam/);
    expect(GUEST_MEMORY_SYSTEM_PROMPT).toMatch(/só para a equipe humana/);
    expect(GUEST_MEMORY_SYSTEM_PROMPT).toMatch(/evidencias/);
  });
});

describe("Memória pós-checkout · fatos objetivos (sistema, não modelo)", () => {
  const base = {
    timeZone: "America/Sao_Paulo",
    checkinDate: "2026-02-01",
    checkoutDate: "2026-02-04",
    checkinTime: "15:00",
    checkoutTime: "11:00",
    checkinCard: { status: "done", done_at: "2026-02-01T16:00:00Z", concluded_at: null },
    checkoutCard: { status: "done", done_at: "2026-02-04T14:00:00Z", concluded_at: null },
  };
  const val = (facts: ReturnType<typeof deriveStayFacts>, id: string) =>
    facts.find((f) => f.id === id)!.valor;

  it("check-in confirmado antes do horário oficial, no fuso do imóvel (13:00 local × 15:00 oficial)", () => {
    const f = deriveStayFacts(base);
    expect(val(f, "fato:checkin_oficial")).toBe("2026-02-01 15:00 (America/Sao_Paulo)");
    expect(val(f, "fato:checkin_confirmado")).toBe("2026-02-01 13:00");
    expect(val(f, "fato:checkin_confirmado_antes_do_horario")).toBe(
      "sim, 120 min antes do horário oficial",
    );
    expect(val(f, "fato:checkout_confirmado")).toBe("2026-02-04 11:00");
  });

  it("sem fuso ou sem confirmação ⇒ desconhecido; saída tardia só com autorização formal completa", () => {
    expect(
      val(deriveStayFacts({ ...base, timeZone: null }), "fato:checkin_confirmado_antes_do_horario"),
    ).toBe("desconhecido");
    expect(val(deriveStayFacts({ ...base, checkinCard: null }), "fato:checkin_confirmado")).toBe(
      "nao_registrado",
    );
    expect(val(deriveStayFacts(base), "fato:late_checkout_autorizado")).toBe("nao");
    const late = {
      ...base.checkoutCard,
      late_checkout_time: "14:00:00",
      late_checkout_approved_at: "2026-02-03T10:00:00Z",
      late_checkout_by: "u1",
    };
    expect(
      val(deriveStayFacts({ ...base, checkoutCard: late }), "fato:late_checkout_autorizado"),
    ).toBe("sim, até 14:00");
    expect(
      val(
        deriveStayFacts({ ...base, checkoutCard: { ...late, late_checkout_by: null } }),
        "fato:late_checkout_autorizado",
      ),
    ).toBe("nao");
  });
});

const msg = (i: number, speaker: StayMessage["speaker"], text: string): StayMessage => ({
  id: `msg:${i}`,
  speaker,
  channel: "airbnb",
  at: `2026-02-0${(i % 3) + 1}T10:00:00Z`,
  text,
});


describe("Memória pós-checkout · montagem dentro do limite TÉCNICO de tamanho", () => {
  const input = (messages: StayMessage[]) => ({
    previousNotes: [{ categoria: "preferencia" as const, texto: "Gosta de café" }],
    previousAssessment: {},
    previousStays: [],
    stay: { checkinDate: "2026-02-01", checkoutDate: "2026-02-04" },
    facts: deriveStayFacts({
      timeZone: null,
      checkinDate: null,
      checkoutDate: null,
      checkinTime: null,
      checkoutTime: null,
      checkinCard: null,
      checkoutCard: null,
    }),
    messages,
  });
  const opts = guestMemoryInputLimits("google/gemini-3.8-flash")!;

  it("o limite vem da janela de contexto do modelo e do Gateway: nenhum valor em dólar", () => {
    expect(opts).toEqual({
      maxInputBytes:
        modelSpec("google/gemini-3.8-flash")!.contextWindowTokens -
        GUEST_MEMORY_MAX_OUTPUT_TOKENS -
        GUEST_MEMORY_CONTEXT_MARGIN_TOKENS,
      maxInputChars: LIMITS.maxTotalChars,
    });
    expect(guestMemoryInputLimits("modelo/inexistente")).toBeNull();
  });

  it("cabe ⇒ todas as mensagens; segredos saneados; notas internas rotuladas; refs = fatos + mensagens enviadas", () => {
    const b = buildStayMemoryPrompt(
      input([
        msg(1, "hospede_titular", "Oi! A senha da porta é 7319-4471?"),
        msg(2, "nota_interna_equipe", "Toalha manchada na vistoria"),
      ]),
      opts,
    )!;
    const user = llmMessageText(b.messages[1]!.content);
    expect(user).not.toContain("7319-4471");
    expect(user).toContain('"falante":"nota_interna_equipe"');
    expect(b.refs.has("msg:1") && b.refs.has("msg:2") && b.refs.has("fato:checkin_oficial")).toBe(
      true,
    );
    expect(b.droppedMessages).toBe(0);
  });

  it("uma estadia maior que a maior real (100 mensagens, ~40 KB contra 28 KB) cabe inteira", () => {
    const many = Array.from({ length: 100 }, (_, i) => msg(i + 1, "hospede_titular", "x".repeat(250)));
    const b = buildStayMemoryPrompt(input(many), opts)!;
    expect(b.droppedMessages).toBe(0);
    expect(b.inputTokenBound).toBeGreaterThan(28_000);
  });

  it("acima do limite ⇒ saem as mensagens MAIS ANTIGAS, ficam as mais recentes (refs só das que ficaram)", () => {
    const many = Array.from({ length: 300 }, (_, i) => msg(i + 1, "hospede_titular", "x".repeat(1_100)));
    const b = buildStayMemoryPrompt(input(many), opts)!;
    expect(b.droppedMessages).toBeGreaterThan(0);
    expect(b.refs.has("msg:1")).toBe(false);
    expect(b.refs.has("msg:300")).toBe(true);
    expect(b.inputTokenBound).toBeLessThanOrEqual(opts.maxInputBytes);
    const chars = b.messages.reduce((n, m) => n + llmMessageText(m.content).length, 0);
    expect(chars).toBeLessThanOrEqual(opts.maxInputChars);
  });

  it("o limite de caracteres do Gateway também corta; nem sem mensagens cabe ⇒ null", () => {
    const some = Array.from({ length: 20 }, (_, i) => msg(i + 1, "hospede_titular", "y".repeat(1_000)));
    const b = buildStayMemoryPrompt(input(some), { maxInputBytes: 1_000_000, maxInputChars: 12_000 })!;
    expect(b.droppedMessages).toBeGreaterThan(0);
    expect(b.refs.has("msg:20")).toBe(true);
    expect(buildStayMemoryPrompt(input([]), { maxInputBytes: 100, maxInputChars: 200_000 })).toBeNull();
  });

  it("mensagens só dos períodos com a IA ligada", () => {
    const on = [
      { from: "2026-02-01T00:00:00Z", to: "2026-02-03T00:00:00Z" },
      { from: "2026-02-05T00:00:00Z", to: null },
    ];
    expect(withinAiOn("2026-02-02T10:00:00Z", on)).toBe(true);
    expect(withinAiOn("2026-02-03T00:00:00Z", on)).toBe(false); // o fim do período não entra
    expect(withinAiOn("2026-02-04T10:00:00Z", on)).toBe(false);
    expect(withinAiOn("2026-03-01T10:00:00Z", on)).toBe(true); // período em aberto
    expect(withinAiOn("2026-01-31T23:59:59Z", on)).toBe(false);
    expect(withinAiOn("data inválida", on)).toBe(false);
    expect(withinAiOn("2026-02-02T10:00:00Z", [])).toBe(false);
  });
});

// ───────────────────────── ciclo completo ─────────────────────────

const HOUR = 3_600_000;
/**
 * Store em memória que reproduz a semântica do banco: aquisição exclusiva com posse (lease) e prazo; o BANCO
 * liga a estadia ao titular; gravação só com a posse vigente, idempotente por reserva e já concluindo a estadia;
 * falha exige chamada enviada e conta tentativa; adiamento exige nenhuma chamada e não conta; nada esgota.
 */
class MemoryStore implements GuestMemoryStore {
  pendingList: PendingStay[] = [];
  materials = new Map<string, StayMaterial | null>();
  bind: BindResult = { kind: "bound" };
  memory: ProfileMemory = { reservationIds: new Set(), notes: [], assessment: {}, stays: [] };
  aiOn: AiOnPeriod[] = [{ from: "2026-01-01T00:00:00.000Z", to: null }];
  materialAiOn: AiOnPeriod[][] = [];
  records: Array<{ reservationId: string; result: StayMemoryResult; callSent: boolean }> = [];
  finishes: Array<[string, string, string, boolean]> = [];
  runs = new Map<
    string,
    { status: string; attempts: number; deferrals: number; cycles: number; token: string | null; expires: number; due: number }
  >();
  now = 1_000_000;
  seq = 0;
  materialDelay = 0;
  private live(id: string, token: string) {
    const r = this.runs.get(id);
    return r && r.status === "processing" && r.token === token && r.expires > this.now ? r : null;
  }
  private backoff(attempts: number) {
    return attempts >= 3 ? 23 * HOUR + 50 * 60_000 : 50 * 60_000;
  }
  async pending(limit: number) {
    return this.pendingList
      .filter((p) => {
        const r = this.runs.get(p.reservationId);
        return (
          !r ||
          (r.status === "waiting" && r.due <= this.now) ||
          (r.status === "processing" && r.expires <= this.now)
        );
      })
      .slice(0, limit);
  }
  stored: StoredTextGuard | null = OPEN_STORED_TEXT;
  async storedText() {
    return this.stored;
  }
  async claim(s: PendingStay, o: { leaseSeconds: number }): Promise<ClaimResult> {
    const r = this.runs.get(s.reservationId);
    if (r && (r.status === "done" || r.status === "skipped")) return { kind: "completed" as const };
    if (r && r.status === "processing" && r.expires > this.now) return { kind: "busy" as const };
    if (r && r.status === "processing") {
      // posse abandonada: conta tentativa e segue a cadência
      r.attempts += 1;
      r.status = "waiting";
      r.due = r.expires + this.backoff(r.attempts);
      r.token = null;
    }
    if (r && r.due > this.now) return { kind: "not_due" as const };
    const token = `tok-${++this.seq}`;
    const next = {
      status: "processing",
      attempts: r?.attempts ?? 0,
      deferrals: r?.deferrals ?? 0,
      cycles: (r?.cycles ?? 0) + 1,
      token,
      expires: this.now + o.leaseSeconds * 1000,
      due: 0,
    };
    this.runs.set(s.reservationId, next);
    return { kind: "claimed" as const, token, cycle: next.cycles, attempts: next.attempts, aiOn: this.aiOn };
  }
  async material(s: PendingStay, aiOn: readonly AiOnPeriod[]) {
    this.materialAiOn.push([...aiOn]);
    if (this.materialDelay) await new Promise((r) => setTimeout(r, this.materialDelay));
    return this.materials.has(s.reservationId) ? this.materials.get(s.reservationId)! : null;
  }
  async bindTitular(id: string, token: string): Promise<BindResult> {
    return this.live(id, token) ? this.bind : { kind: "lease_lost" };
  }
  async profile(id: string, token: string): Promise<ProfileResult> {
    return this.live(id, token) ? { kind: "ok", memory: this.memory } : { kind: "lease_lost" };
  }
  async record(i: { reservationId: string; token: string; result: StayMemoryResult; callSent: boolean }) {
    const r = this.live(i.reservationId, i.token);
    if (!r) return "lease_lost" as const;
    r.status = "done";
    r.token = null;
    if (this.memory.reservationIds.has(i.reservationId)) return "exists" as const;
    this.memory.reservationIds.add(i.reservationId);
    this.records.push({ reservationId: i.reservationId, result: i.result, callSent: i.callSent });
    return "recorded" as const;
  }
  async finish(id: string, token: string, status: "skipped" | "failed" | "deferred", reason: string, callSent: boolean) {
    if ((status === "failed" && !callSent) || (status === "deferred" && callSent)) return "invalid" as const;
    const r = this.runs.get(id);
    if (!r || r.status !== "processing" || r.token !== token) return "lease_lost" as const;
    if (status === "failed") r.attempts += 1;
    if (status === "deferred") r.deferrals += 1;
    r.status = status === "skipped" ? "skipped" : "waiting";
    r.due = status === "skipped" ? 0 : this.now + (status === "failed" ? this.backoff(r.attempts) : 50 * 60_000);
    r.token = null;
    this.finishes.push([id, status, reason, callSent]);
    return "finished" as const;
  }
  backlogFails = false;
  async backlog() {
    if (this.backlogFails) throw new Error("backlog_failed");
    const open = [...this.runs.values()].filter((r) => r.status === "waiting" || r.status === "processing");
    return {
      open: open.length,
      repeatedFailures: open.filter((r) => r.attempts >= 3).length,
      repeatedDeferrals: open.filter((r) => r.attempts < 3 && r.deferrals >= 24).length,
      abandonedLeases: open.filter((r) => r.attempts < 3 && r.deferrals < 24 && r.status === "processing" && r.expires <= this.now).length,
    };
  }
}
const ON = { GUEST_MEMORY_WORKER: "on" };
const stay = (id: string): PendingStay => ({
  reservationId: id,
  propertyId: "p1",
  tenantId: "t1",
  checkoutDate: "2026-02-04",
});
const material = (messages: StayMessage[]): StayMaterial => ({
  checkinDate: "2026-02-01",
  checkoutDate: "2026-02-04",
  checkinTime: "15:00",
  checkoutTime: "11:00",
  timeZone: "America/Sao_Paulo",
  checkinCard: { status: "done", done_at: "2026-02-01T16:00:00Z", concluded_at: null },
  checkoutCard: { status: "done", done_at: "2026-02-04T14:00:00Z", concluded_at: null },
  messages,
});
const okJson = (body: unknown): ProviderOutcome => ({
  kind: "ok",
  text: JSON.stringify(body),
  finishReason: "stop",
  usage: { inputTokens: 3000, outputTokens: 600, totalTokens: 3600 },
  requestId: "r",
});
const fail503: ProviderOutcome = { kind: "error", error: failure("provider_unavailable", 503), usage: null, requestId: null };
function provider(
  outcomes: Array<ProviderOutcome | "throw">,
  delayMs = 0,
  onCall?: () => void,
): LlmProvider & { calls: ProviderRequest[] } {
  const p = {
    id: "fake",
    calls: [] as ProviderRequest[],
    async complete(req: ProviderRequest) {
      p.calls.push(req);
      onCall?.();
      if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
      const o = outcomes[Math.min(p.calls.length - 1, outcomes.length - 1)]!;
      if (o === "throw") throw new Error("conexão caiu sem resposta");
      return o;
    },
  };
  return p;
}
const CONV = [
  msg(1, "hospede_titular", "Pode deixar travesseiros extras?"),
  msg(2, "equipe", "Claro!"),
  msg(3, "hospede_titular", "Obrigada"),
];
const run = (s: MemoryStore, p: LlmProvider, env: Record<string, string> = ON, modelId?: string) =>
  runGuestMemoryCycle({ store: s, provider: p, env, modelId, log: () => {}, alert: () => {} });
const one = (messages: StayMessage[] = CONV) => {
  const s = new MemoryStore();
  s.pendingList = [stay("r1")];
  s.materials.set("r1", material(messages));
  return s;
};

describe("Memória pós-checkout · FAIL-CLOSED (configuração validada antes de tudo)", () => {
  it.each<[string, Record<string, string>]>([
    ["variável ausente", {}],
    ["valor off", { GUEST_MEMORY_WORKER: "off" }],
    ["valor vazio", { GUEST_MEMORY_WORKER: "" }],
    ["maiúsculas (ON)", { GUEST_MEMORY_WORKER: "ON" }],
    ["true", { GUEST_MEMORY_WORKER: "true" }],
    ["espaço ( on)", { GUEST_MEMORY_WORKER: " on" }],
  ])("desligado: %s — nenhuma consulta, aquisição ou chamada", async (_, env) => {
    const s = one();
    let queried = 0;
    s.pending = async () => ((queried += 1), []);
    const p = provider([okJson(output())]);
    expect((await run(s, p, env)).status).toBe("off");
    expect(queried).toBe(0);
    expect(p.calls).toHaveLength(0);
    expect(guestMemoryConfig(env)).toBeNull();
  });

  it("habilita só com GUEST_MEMORY_WORKER=on; não existe configuração financeira nem limite de estadias por execução", () => {
    expect(guestMemoryConfig(ON)).toEqual({ enabled: true });
  });
});

describe("Memória pós-checkout · ciclo", () => {
  it("estadia no escopo ⇒ adquire, banco vincula o titular, UMA chamada, grava e conclui no mesmo passo", async () => {
    const s = one();
    const p = provider([okJson(output())]);
    const r = await run(s, p);
    expect(r).toMatchObject({ status: "ran", processed: 1, recorded: 1, failed: 0, deferred: 0, leaseLost: 0, notClaimed: 0 });
    expect(p.calls).toHaveLength(1);
    expect(p.calls[0]!.messages[0]!.content).toBe(GUEST_MEMORY_SYSTEM_PROMPT);
    const rec = s.records[0]!;
    expect(rec.callSent).toBe(true);
    expect(rec.result.behavioralNotes.every((n) => hospitalityRisk(n.texto) === null)).toBe(true);
    expect(Object.keys(rec.result.internalAssessment).sort()).toEqual([...ASSESSMENT_DIMENSIONS, "versao"].sort());
    expect(s.finishes).toEqual([]); // a gravação já conclui: não há chamada de encerramento
    expect(s.runs.get("r1")).toMatchObject({ status: "done", attempts: 0, deferrals: 0, cycles: 1 });
    expect(s.materialAiOn).toEqual([s.aiOn]); // a conversa é lida com os períodos devolvidos pelo banco
  });

  it("aprendizado: só depois da memória GRAVADA, uma vez por estadia, com o imóvel da estadia", async () => {
    const s = one();
    const learning = vi.fn(async (_: ExtractInput) => ({ status: "done" as const, reason: null, proposed: 1, approved: 0, duplicates: 0, refused: {}, costUsd: 0.001 }));
    const r = await runGuestMemoryCycle({ store: s, provider: provider([okJson(output())]), env: ON, learning, log: () => {} });
    expect(learning).toHaveBeenCalledTimes(1);
    expect(learning.mock.calls[0]![0]).toMatchObject({ trigger: "checkout_done", propertyId: "p1", reservationId: "r1" });
    expect(r.learningCostUsd).toBe(0.001);
  });

  it("aprendizado que falha nunca derruba a memória", async () => {
    const s = one();
    const learning = vi.fn(async () => { throw new Error("x"); });
    const r = await runGuestMemoryCycle({ store: s, provider: provider([okJson(output())]), env: ON, learning, log: () => {} });
    expect(r).toMatchObject({ recorded: 1, failed: 0 });
  });

  it("M7.5.61: sem a conferência com o cadastro, a estadia é adiada sem chamada e sem gravar", async () => {
    const s = one();
    s.stored = null;
    const p = provider([okJson(output())]);
    expect(await run(s, p)).toMatchObject({ processed: 1, recorded: 0, failed: 0, deferred: 1 });
    expect(p.calls).toHaveLength(0);
    expect(s.records).toEqual([]);
    expect(s.finishes[0]).toContain("secret_check_unavailable");
  });

  it("M7.5.61: o modelo lê a conversa conferida, e a frase recusada não é gravada", async () => {
    const s = one();
    s.stored = { clean: (m) => m.map(() => "fala conferida"), storable: () => false };
    const p = provider([okJson(output())]);
    expect(await run(s, p)).toMatchObject({ recorded: 1 });
    const sent = JSON.stringify(p.calls[0]!.messages);
    expect(sent).toContain("fala conferida");
    expect(sent).not.toContain(CONV[0]!.text);
    expect(s.records[0]!.result.behavioralNotes).toEqual([]);
  });

  it("idempotente: estadia já resumida ⇒ nenhuma chamada ao modelo; concluída nunca é readquirida", async () => {
    const s = one();
    s.memory.reservationIds.add("r1");
    const p = provider([okJson(output())]);
    expect(await run(s, p)).toMatchObject({ processed: 1, recorded: 1 });
    expect(p.calls).toHaveLength(0);
    expect(s.records).toHaveLength(0);
    expect(await run(s, p)).toMatchObject({ processed: 0 });
    expect(await s.claim(stay("r1"), { leaseSeconds: 300 })).toEqual({ kind: "completed" });
  });

  it("sem conversa ⇒ registra sem chamar o modelo; memória consolidada preservada", async () => {
    const s = one([]);
    s.memory.notes = [{ categoria: "preferencia", texto: "Gosta de café" }];
    const p = provider([okJson(output())]);
    const r = await run(s, p);
    expect(r).toMatchObject({ recorded: 1, costUsd: 0 });
    expect(p.calls).toHaveLength(0);
    expect(s.records[0]).toMatchObject({ callSent: false });
    expect(s.records[0]!.result.behavioralNotes).toEqual(s.memory.notes);
    expect(s.records[0]!.result.summary).toMatchObject({ fonte: "sem_conversa" });
  });

  it("titular sem âncora ⇒ pulada, sem chamada ao modelo; sem material ⇒ pulada", async () => {
    const s = one();
    s.bind = { kind: "no_anchor", reason: "no_anchor" };
    s.pendingList.push(stay("r2"));
    const p = provider([okJson(output())]);
    expect(await run(s, p)).toMatchObject({ processed: 2, skipped: 2, recorded: 0 });
    expect(p.calls).toHaveLength(0);
    expect([...s.finishes].sort()).toEqual([
      ["r1", "skipped", "titular_no_anchor", false],
      ["r2", "skipped", "material_missing", false],
    ]);
  });

  it("perfil que não é o do titular da reserva ⇒ nada é lido nem gravado; adiada sem chamada", async () => {
    const s = one();
    s.profile = async () => ({ kind: "titular_mismatch" });
    const p = provider([okJson(output())]);
    expect(await run(s, p)).toMatchObject({ deferred: 1, recorded: 0 });
    expect(p.calls).toHaveLength(0);
    expect(s.finishes).toEqual([["r1", "deferred", "profile_titular_mismatch", false]]);
  });
});

describe("Memória pós-checkout · uma chamada por ciclo, tentativas e adiamentos", () => {
  it("falha transitória do provedor (503) ⇒ UMA chamada, sem repetição automática; conta 1 tentativa", async () => {
    const s = one();
    const p = provider([fail503, okJson(output())]);
    const r = await run(s, p);
    expect(p.calls).toHaveLength(1); // o Gateway, por padrão, tentaria de novo na hora
    expect(r).toMatchObject({ failed: 1, deferred: 0, recorded: 0 });
    expect(s.finishes).toEqual([["r1", "failed", "llm_provider_unavailable", true]]);
    expect(s.runs.get("r1")).toMatchObject({ status: "waiting", attempts: 1 });
  });

  it("queda sem resposta (resultado desconhecido) ⇒ não repete; custo pelo pior caso, nunca zero", async () => {
    const s = one();
    const p = provider(["throw", okJson(output())]);
    const r = await run(s, p);
    expect(p.calls).toHaveLength(1);
    expect(r).toMatchObject({ failed: 1, recorded: 0 });
    expect(r.costUsd).toBeGreaterThan(0);
    expect(s.finishes[0]).toEqual(["r1", "failed", "llm_network", true]);
  });

  it("resposta fora do contrato ⇒ a chamada saiu: conta tentativa", async () => {
    const s = one();
    const r = await run(s, provider([okJson({ qualquer: "coisa" })]));
    expect(r).toMatchObject({ failed: 1 });
    expect(s.finishes[0]![1]).toBe("failed");
    expect(s.finishes[0]![3]).toBe(true);
  });

  it("sem chamada (modelo fora do catálogo) ⇒ ADIAMENTO: não conta tentativa e volta na próxima hora", async () => {
    const s = one();
    const p = provider([okJson(output())]);
    const r = await run(s, p, ON, "modelo/inexistente");
    expect(p.calls).toHaveLength(0);
    expect(r).toMatchObject({ deferred: 1, failed: 0, costUsd: 0 });
    expect(s.finishes).toEqual([["r1", "deferred", "model_missing", false]]);
    expect(s.runs.get("r1")).toMatchObject({ status: "waiting", attempts: 0, deferrals: 1 });
    s.now += 49 * 60_000;
    expect(await run(s, p)).toMatchObject({ processed: 0 }); // ainda não chegou a vez
    s.now += 2 * 60_000;
    expect(await run(s, p)).toMatchObject({ processed: 1, recorded: 1 });
  });

  it("três falhas seguidas ⇒ uma tentativa por dia; NUNCA esgota: grava quando o provedor volta", async () => {
    const s = one();
    const p = provider([fail503, fail503, fail503, okJson(output())]);
    await run(s, p);
    s.now += HOUR;
    await run(s, p);
    s.now += HOUR;
    await run(s, p);
    expect(s.runs.get("r1")).toMatchObject({ status: "waiting", attempts: 3 });
    s.now += HOUR;
    expect(await run(s, p)).toMatchObject({ processed: 0 }); // já não é de hora em hora
    s.now += 23 * HOUR;
    expect(await run(s, p)).toMatchObject({ processed: 1, recorded: 1 });
    expect(p.calls).toHaveLength(4);
    expect(s.runs.get("r1")).toMatchObject({ status: "done", attempts: 3, cycles: 4 });
  });
});

describe("Memória pós-checkout · concorrência e posse", () => {
  it("duas execuções simultâneas sobre as mesmas estadias ⇒ cada estadia processada UMA vez, uma chamada cada", async () => {
    const s = new MemoryStore();
    s.materialDelay = 5;
    for (const id of ["r1", "r2", "r3"]) {
      s.pendingList.push(stay(id));
      s.materials.set(id, material(CONV));
    }
    const p = provider([okJson(output())], 5);
    const [a, b] = await Promise.all([run(s, p), run(s, p)]);
    expect(a.recorded + b.recorded).toBe(3);
    expect(p.calls).toHaveLength(3);
    expect(s.records.map((x) => x.reservationId).sort()).toEqual(["r1", "r2", "r3"]);
    expect(a.processed + b.processed).toBe(3);
    expect(a.notClaimed + b.notClaimed).toBe(3);
  });

  it("posse vencida durante a chamada ⇒ este ciclo não grava; a estadia volta pela cadência e conta tentativa", async () => {
    const s = one();
    const p = provider([okJson(output())], 0, () => { s.now += 301_000; });
    const r = await run(s, p);
    expect(r).toMatchObject({ leaseLost: 1, recorded: 0, failed: 0 });
    expect(s.records).toHaveLength(0);
    expect(s.finishes).toEqual([]);
    expect(await s.claim(stay("r1"), { leaseSeconds: 300 })).toEqual({ kind: "not_due" });
    expect(s.runs.get("r1")).toMatchObject({ status: "waiting", attempts: 1 });
    s.now += HOUR;
    expect(await run(s, provider([okJson(output())]))).toMatchObject({ recorded: 1 });
  });

  it("estadia fora do escopo, ocupada ou fora da vez ⇒ não adquirida, sem chamada", async () => {
    const s = one();
    s.claim = async () => ({ kind: "out_of_scope" });
    const p = provider([okJson(output())]);
    expect(await run(s, p)).toMatchObject({ processed: 0, notClaimed: 1 });
    expect(p.calls).toHaveLength(0);
  });
});

describe("Memória pós-checkout · acompanhamento e alertas operacionais", () => {
  const cycle = (s: MemoryStore, p: LlmProvider, alerts: Array<[string, Record<string, number>]>) =>
    runGuestMemoryCycle({ store: s, provider: p, env: ON, log: () => {}, alert: (code, detail) => alerts.push([code, detail]) });
  it("fila sem pendência problemática ⇒ nenhum alerta; a situação da fila volta no resultado do ciclo", async () => {
    const alerts: Array<[string, Record<string, number>]> = [];
    const r = await cycle(one(), provider([okJson(output())]), alerts);
    expect(r.backlog).toEqual({ open: 0, repeatedFailures: 0, repeatedDeferrals: 0, abandonedLeases: 0 });
    expect(alerts).toEqual([]);
  });
  it("3ª falha seguida ⇒ alerta de falhas repetidas (só código e contagens); a estadia continua na fila", async () => {
    const s = one();
    const alerts: Array<[string, Record<string, number>]> = [];
    for (let i = 0; i < 3; i += 1) {
      await cycle(s, provider([fail503]), alerts);
      s.now += 24 * HOUR;
    }
    expect(alerts).toEqual([["repeated_failures", { count: 1, open: 1 }]]);
    expect(s.runs.get("r1")).toMatchObject({ status: "waiting", attempts: 3 });
    // o provedor volta: a estadia é resumida e o alerta para
    alerts.length = 0;
    expect(await cycle(s, provider([okJson(output())]), alerts)).toMatchObject({ recorded: 1 });
    expect(alerts).toEqual([]);
  });
  it("adiamentos repetidos (24 ciclos sem chamada) e posse abandonada também alertam", async () => {
    const s = one();
    const alerts: Array<[string, Record<string, number>]> = [];
    for (let i = 0; i < 24; i += 1) {
      await runGuestMemoryCycle({ store: s, provider: provider([okJson(output())]), env: ON, modelId: "modelo/inexistente", log: () => {}, alert: (c, d) => alerts.push([c, d]) });
      s.now += HOUR;
    }
    expect(alerts).toEqual([["repeated_deferrals", { count: 1, open: 1 }]]);
    expect(s.runs.get("r1")).toMatchObject({ attempts: 0, deferrals: 24 });
    const t = new MemoryStore();
    t.runs.set("x", { status: "processing", attempts: 0, deferrals: 0, cycles: 1, token: "tok", expires: t.now - 1, due: 0 });
    alerts.length = 0;
    await cycle(t, provider([okJson(output())]), alerts);
    expect(alerts).toEqual([["abandoned_leases", { count: 1, open: 1 }]]);
  });
  it("falha ao ler a fila nunca desfaz o ciclo: o resumo fica gravado e o resultado traz backlog nulo", async () => {
    const s = one();
    s.backlogFails = true;
    const alerts: Array<[string, Record<string, number>]> = [];
    const r = await cycle(s, provider([okJson(output())]), alerts);
    expect(r).toMatchObject({ recorded: 1, backlog: null });
    expect(s.records).toHaveLength(1);
    expect(alerts).toEqual([]);
  });
});

describe("Memória pós-checkout · 23h do dia do check-out, paralelo, até a fila zerar", () => {
  const many = (n: number, checkoutDate = "2026-02-04", timeZone: string | null = null) => {
    const s = new MemoryStore();
    s.pendingList = Array.from({ length: n }, (_, i) => ({ ...stay(`r${i + 1}`), checkoutDate, timeZone }));
    for (const p of s.pendingList) s.materials.set(p.reservationId, material(CONV));
    return s;
  };
  const at = (iso: string) => Date.parse(iso);

  it("a estadia fica pronta às 23h do dia do check-out no fuso do IMÓVEL (sem fuso: Brasília)", () => {
    expect(stayReadyAt({ checkoutDate: "2026-12-05", timeZone: null })).toBe(at("2026-12-06T02:00:00Z"));
    expect(stayReadyAt({ checkoutDate: "2026-12-05", timeZone: "America/Sao_Paulo" })).toBe(at("2026-12-06T02:00:00Z"));
    expect(stayReadyAt({ checkoutDate: "2026-12-05", timeZone: "America/Manaus" })).toBe(at("2026-12-06T03:00:00Z"));
    expect(stayReadyAt({ checkoutDate: "2026-07-05", timeZone: "Europe/Lisbon" })).toBe(at("2026-07-05T22:00:00Z"));
    expect(stayReadyAt({ checkoutDate: "2026-12-05", timeZone: "Fuso/Inexistente" })).toBe(at("2026-12-06T02:00:00Z"));
    expect(stayReadyAt({ checkoutDate: "05/12/2026" })).toBeNull();
  });

  it("antes das 23h nada é adquirido nem chamado; às 23h é processada", async () => {
    const s = many(1, "2026-12-05", "America/Sao_Paulo");
    const p = provider([okJson(output())]);
    const before = await runGuestMemoryCycle({ store: s, provider: p, env: ON, log: () => {}, alert: () => {}, now: () => at("2026-12-06T01:59:00Z") });
    expect(before).toMatchObject({ processed: 0, notReady: 1, recorded: 0 });
    expect(p.calls).toHaveLength(0);
    expect(s.runs.size).toBe(0);
    const after = await runGuestMemoryCycle({ store: s, provider: p, env: ON, log: () => {}, alert: () => {}, now: () => at("2026-12-06T02:00:00Z") });
    expect(after).toMatchObject({ processed: 1, recorded: 1, notReady: 0 });
  });

  it("estadia de outro fuso respeita o horário dela: Manaus ainda não, Brasília já", async () => {
    const s = new MemoryStore();
    s.pendingList = [
      { ...stay("manaus"), checkoutDate: "2026-12-05", timeZone: "America/Manaus" },
      { ...stay("foz"), checkoutDate: "2026-12-05", timeZone: "America/Sao_Paulo" },
    ];
    for (const x of s.pendingList) s.materials.set(x.reservationId, material(CONV));
    const r = await runGuestMemoryCycle({ store: s, provider: provider([okJson(output())]), env: ON, log: () => {}, alert: () => {}, now: () => at("2026-12-06T02:30:00Z") });
    expect(r).toMatchObject({ recorded: 1, notReady: 1 });
    expect([...s.runs.keys()]).toEqual(["foz"]);
  });

  it("até 10 ao mesmo tempo, e continua na mesma execução até a fila zerar (sem teto de 10 por execução)", async () => {
    const s = many(25);
    let inFlight = 0;
    let peak = 0;
    const p = provider([okJson(output())], 5, () => { inFlight += 1; peak = Math.max(peak, inFlight); });
    const original = p.complete.bind(p);
    p.complete = async (req, signal) => {
      try { return await original(req, signal); } finally { inFlight -= 1; }
    };
    const r = await run(s, p);
    expect(r).toMatchObject({ processed: 25, recorded: 25, notStarted: 0, stoppedBy: "none" });
    expect(peak).toBe(GUEST_MEMORY_CONCURRENCY);
    expect(p.calls).toHaveLength(25);
  });

  it("execução sem tempo: para de COMEÇAR estadias; o resto nem é adquirido e fica para a próxima", async () => {
    const s = many(25);
    let clock = Date.now();
    const p = provider([okJson(output())], 0, () => { clock += 40_000; });
    const r = await runGuestMemoryCycle({ store: s, provider: p, env: ON, log: () => {}, alert: () => {}, now: () => clock });
    // a 1ª vai sozinha (40 s), as 10 seguintes começam juntas aos 40 s; quando terminam, passou da janela de 70 s
    expect(r).toMatchObject({ processed: 11, recorded: 11, notStarted: 14, stoppedBy: "time_budget", failed: 0, deferred: 0 });
    expect(s.runs.size).toBe(11);
    expect((await s.pending(200)).map((x) => x.reservationId)).toEqual(Array.from({ length: 14 }, (_, i) => `r${i + 12}`));
    const next = await run(s, provider([okJson(output())]));
    expect(next).toMatchObject({ recorded: 14, notStarted: 0 });
  });

  it("o pior caso de uma estadia iniciada no limite termina antes de a requisição do relógio ser encerrada", () => {
    // resumo (45 s) + aprendizado pós-estadia (prazo padrão do Gateway, 15 s) + folga para o banco
    expect(GUEST_MEMORY_START_WINDOW_MS + GUEST_MEMORY_TIMEOUT_MS + LIMITS.defaultTimeoutMs).toBeLessThanOrEqual(GUEST_MEMORY_REQUEST_WAIT_MS - 15_000);
    expect(GUEST_MEMORY_TIMEOUT_MS).toBeLessThan(GUEST_MEMORY_LEASE_SECONDS * 1000);
    const sql = readFileSync(path.resolve(__dirname, "../../../supabase/migrations/20261130233000_guest_memory_schedule.sql"), "utf8");
    expect(sql).toContain(`timeout_milliseconds := ${GUEST_MEMORY_REQUEST_WAIT_MS}`);
    expect(sql).toContain("'*/5 * * * *'");
    expect(sql).toMatch(new RegExp(`least\\(coalesce\\(p_limit, ${GUEST_MEMORY_FETCH_LIMIT}\\), ${GUEST_MEMORY_FETCH_LIMIT}\\)`));
  });

  it("provedor recusa por excesso de chamadas (429) ⇒ para de começar estadias, alerta, e o resto continua depois", async () => {
    const s = many(25);
    const limited: ProviderOutcome = { kind: "error", error: failure("rate_limited", 429), usage: null, requestId: null };
    const alerts: string[] = [];
    const r = await runGuestMemoryCycle({ store: s, provider: provider([limited]), env: ON, log: () => {}, alert: (c) => alerts.push(c) });
    expect(r.stoppedBy).toBe("rate_limited");
    expect(r.rateLimited).toBeGreaterThan(0);
    expect(r.processed).toBeLessThanOrEqual(GUEST_MEMORY_CONCURRENCY);
    expect(r.notStarted).toBe(25 - r.processed);
    expect(alerts).toContain("rate_limited");
    // nenhuma estadia foi perdida: as recusadas voltam pela cadência, as não iniciadas seguem na fila
    s.now += HOUR;
    const next = await run(s, provider([okJson(output())]));
    expect(r.processed + next.recorded).toBeGreaterThanOrEqual(25);
  });

  it("estadia pronta há mais de 6 h sem resumo ⇒ alerta de atraso", async () => {
    const s = many(1, "2026-12-05", null);
    s.claim = async () => ({ kind: "busy" });
    const alerts: string[] = [];
    const r = await runGuestMemoryCycle({ store: s, provider: provider([okJson(output())]), env: ON, log: () => {}, alert: (c) => alerts.push(c), now: () => at("2026-12-06T08:01:00Z") });
    expect(r.overdue).toBe(1);
    expect(alerts).toEqual(["overdue"]);
    const early = await runGuestMemoryCycle({ store: s, provider: provider([okJson(output())]), env: ON, log: () => {}, alert: () => {}, now: () => at("2026-12-06T07:59:00Z") });
    expect(early.overdue).toBe(0);
  });
});

describe("Memória pós-checkout · reserva mascarada: identificador pelo proxy da Channex", () => {
  const masked = () => {
    const s = one();
    s.bind = { kind: "no_anchor", reason: "no_anchor" };
    return s;
  };
  it("identificador encontrado ⇒ vincula de novo e grava o resumo", async () => {
    const s = masked();
    const asked: string[] = [];
    (s as GuestMemoryStore).resolveGuestIdentity = async (id) => {
      asked.push(id);
      s.bind = { kind: "bound" };
      return "found";
    };
    const p = provider([okJson(output())]);
    expect(await run(s, p)).toMatchObject({ recorded: 1, skipped: 0, deferred: 0 });
    expect(asked).toEqual(["r1"]);
  });
  it("instabilidade na busca ⇒ ADIA (volta à fila, sem tentativa, sem chamada ao modelo); nunca descarta", async () => {
    const s = masked();
    (s as GuestMemoryStore).resolveGuestIdentity = async () => "error";
    const p = provider([okJson(output())]);
    expect(await run(s, p)).toMatchObject({ deferred: 1, skipped: 0, recorded: 0 });
    expect(p.calls).toHaveLength(0);
    expect(s.finishes).toEqual([["r1", "deferred", "titular_lookup_failed", false]]);
    expect(s.runs.get("r1")).toMatchObject({ status: "waiting", attempts: 0, deferrals: 1 });
  });
  it("busca que lança também adia", async () => {
    const s = masked();
    (s as GuestMemoryStore).resolveGuestIdentity = async () => { throw new Error("x"); };
    expect(await run(s, provider([okJson(output())]))).toMatchObject({ deferred: 1, skipped: 0 });
  });
  it("o Airbnb não tem identificador ⇒ pula (definitivo), sem chamar o modelo", async () => {
    const s = masked();
    (s as GuestMemoryStore).resolveGuestIdentity = async () => "absent";
    const p = provider([okJson(output())]);
    expect(await run(s, p)).toMatchObject({ skipped: 1, deferred: 0 });
    expect(p.calls).toHaveLength(0);
  });
  it("reparo contínuo roda antes dos resumos e conta o que completou; falha no reparo não para a execução", async () => {
    const s = one();
    (s as GuestMemoryStore).repairGuestIdentities = async () => ({ checked: 3, found: 2, absent: 1, errors: 0 });
    expect(await run(s, provider([okJson(output())]))).toMatchObject({ identitiesRepaired: 2, recorded: 1 });
    const t = one();
    (t as GuestMemoryStore).repairGuestIdentities = async () => { throw new Error("rede"); };
    expect(await run(t, provider([okJson(output())]))).toMatchObject({ identitiesRepaired: 0, recorded: 1 });
  });
  it("desligado (sem GUEST_MEMORY_WORKER=on) ⇒ nem o reparo roda", async () => {
    const s = one();
    let repaired = 0;
    (s as GuestMemoryStore).repairGuestIdentities = async () => (repaired++, { checked: 0, found: 0, absent: 0, errors: 0 });
    expect((await run(s, provider([okJson(output())]), {})).status).toBe("off");
    expect(repaired).toBe(0);
  });
});

describe("Memória pós-checkout · alertas chegam à equipe (push aos administradores, um por tipo a cada 6 h)", () => {
  function fakeAdmin(existing: boolean) {
    const inserted: Array<Record<string, unknown>> = [];
    const admin = {
      from(table: string) {
        expect(table).toBe("ai_alerts");
        const q = {
          select: () => q, eq: () => q, gte: () => q,
          limit: async () => ({ data: existing ? [{ id: "a" }] : [], error: null }),
          insert: async (row: Record<string, unknown>) => (inserted.push(row), { error: null }),
        };
        return q;
      },
      rpc: async () => ({ data: null, error: null }),
    };
    return { admin, inserted };
  }
  it.each(["overdue", "repeated_failures", "repeated_deferrals", "abandoned_leases", "rate_limited"] as const)("%s: registra e envia push, só com contagens", async (code) => {
    pushed.length = 0;
    const { admin, inserted } = fakeAdmin(false);
    expect(await createSupabaseGuestMemoryStore(admin).notify!(code, { count: 3, open: 5 })).toBe(true);
    expect(inserted).toHaveLength(1);
    expect(inserted[0]).toMatchObject({ kind: `guest_memory_${code}`, metric_value: 3 });
    expect(pushed).toHaveLength(1);
    expect(pushed[0]!.body).toMatch(/3/);
  });
  it("já houve alerta do mesmo tipo nas últimas 6 h ⇒ não repete", async () => {
    pushed.length = 0;
    const { admin, inserted } = fakeAdmin(true);
    expect(await createSupabaseGuestMemoryStore(admin).notify!("overdue", { count: 1 })).toBe(false);
    expect(inserted).toHaveLength(0);
    expect(pushed).toHaveLength(0);
  });
  it("sem `alert` injetado, o ciclo entrega pelo `notify` do acesso a dados", async () => {
    const s = new MemoryStore();
    s.pendingList = [{ ...stay("x"), checkoutDate: "2026-02-04" }];
    s.claim = async () => ({ kind: "busy" });
    const sent: string[] = [];
    (s as GuestMemoryStore).notify = async (code) => (sent.push(code), true);
    await runGuestMemoryCycle({ store: s, provider: provider([okJson(output())]), env: ON, log: () => {} });
    expect(sent).toEqual(["overdue"]);
  });
});

describe("Memória pós-checkout · privacidade (sanitizador conservador)", () => {
  const blocked = [
    "A toalha ficou manchada depois da estadia",
    "Deixou o sofá estragado",
    "Quebrou a taça da cozinha",
    "Houve um desentendimento com a equipe",
    "Os vizinhos reclamaram do barulho",
    "Fez uma festa no apartamento",
    "Suspeita de ter levado o controle remoto",
    "Foi grosseiro com a limpeza",
    "Insistiu muito em entrar mais cedo",
    "Chegou antes do horário sem avisar",
    "Não recomendaria hospedar de novo",
    "Pagou a taxa extra de R$ 150",
    "Pediu reembolso de 2 diárias",
    "Precisou de desconto para fechar",
    "Teve vazamento no banheiro durante a estadia",
    "O ar-condicionado não funcionou",
    "A senha do Wi-Fi é casa2026",
    "Código da porta 4471",
    "Telefone dele é 47 99999-0001",
    "The towel was stained",
    "Complained about the noise",
    "Hubo un problema con la llave",
    "Rompió la lámpara",
    "Mentiu sobre o número de hóspedes",
    "Cuidado com este hóspede",
  ];
  const kept = [
    "Prefere travesseiros extras",
    "Trabalha remoto e valoriza Wi-Fi estável",
    "Costuma pedir saída tardia; reforçar gentilmente o horário oficial de saída",
    "Viaja com um cachorro pequeno",
    "Gosta de café coado pela manhã",
    "Costuma chegar à noite; deixar as instruções de entrada bem claras com antecedência",
  ];
  it.each(blocked)("NÃO entra em behavioral_notes: %s", (texto) => {
    expect(sanitizeHospitalityNotes([{ categoria: "outro", texto }])).toEqual([]);
  });
  it.each(kept)("hospitalidade neutra entra: %s", (texto) => {
    expect(
      sanitizeHospitalityNotes([{ categoria: "preferencia", texto }]).map((n) => n.texto),
    ).toEqual([texto]);
  });
  it("também na estadia: item de hospitalidade com conteúdo de avaliação sai mesmo com evidência", () => {
    const r = validateStayMemoryOutput(
      output({
        estadia: {
          hospitalidade: [
            { categoria: "outro", texto: "Deixou o banheiro danificado", evidencias: ["msg:1"] },
          ],
          avaliacao: {},
        },
      }),
      REFS,
    );
    expect(r.summary.hospitalidade).toEqual([]);
  });
  it("acompanhante: WhatsApp de outro número nunca vira titular", () => {
    expect(isCompanionSession("wa:5547900000000", ["5547999990001"])).toBe(true);
    expect(isCompanionSession("wa:+55 47 99999-0001", ["5547999990001"])).toBe(false);
    expect(isCompanionSession("airbnb:thread", ["5547999990001"])).toBe(false);
    expect(isCompanionSession("wa:", ["5547999990001"])).toBe(true);
  });
  it("logs do ciclo só com códigos: nenhum texto de conversa, nota ou avaliação", async () => {
    const s = new MemoryStore();
    s.pendingList = [stay("r1")];
    s.materials.set("r1", material(CONV));
    const logs: string[] = [];
    await runGuestMemoryCycle({
      store: s,
      provider: provider([okJson(output())]),
      env: ON,
      log: (e) => logs.push(JSON.stringify(e)),
    });
    const all = logs.join("\n");
    expect(all).not.toMatch(/travesseiros|Respondeu|Tende|dano/);
    expect(Object.keys(JSON.parse(logs[0]!)).sort()).toEqual([
      "cycle",
      "reason",
      "reservation",
      "status",
    ]);
  });
  it("ISOLAMENTO na leitura da IA de atendimento: avaliação interna e resumos nunca são lidos", () => {
    expect(GUEST_PROFILE_COLUMNS as readonly string[]).not.toContain("internal_assessment");
    expect(GUEST_PROFILE_COLUMNS as readonly string[]).not.toContain("stay_summaries");
    expect(GUEST_PROFILE_COLUMNS as readonly string[]).toContain("behavioral_notes");
  });
});
