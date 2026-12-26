/**
 * M7.5.29 · o silêncio volta ao julgamento da IA. Oráculo com modelo simulado (sem rede, sem custo de IA).
 * Casos anonimizados, sem dados pessoais. A lista de frases só dá o SINAL; quem cala é a releitura.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TEST_COST } from "@/lib/ai-cost/__tests__/test-cost";
import { shouldSilenceBareAck } from "@/lib/guest-ai/ack-silence";
import type { HistoryEntry } from "@/lib/guest-ai/history";
import type { ProviderOutcome } from "@/lib/guest-ai/llm/providers/types";
import {
  SILENCE_REREAD_RESERVE_MS,
  SILENCE_REREAD_SYSTEM,
  buildSilenceRereadInput,
  decideSilence,
  parseSilenceVerdict,
  rereadSilence,
  silenceRereadTimeoutMs,
  type SilenceRereadInput,
} from "@/lib/guest-ai/turn/silence-reread.server";
import { fakeProvider, okJson } from "./helpers/turn-provider";

const T0 = Date.parse("2026-12-20T12:00:00Z");
const at = (min: number) => new Date(T0 + min * 60_000).toISOString();
let n = 0;
const entry = (speaker: HistoryEntry["speaker"], text: string, min: number): HistoryEntry => ({
  ref: `hist:${speaker}:h${n++}`,
  messageId: `m${n}`,
  speaker,
  channel: "airbnb",
  at: at(min),
  text,
  media: null,
  delivery: "sent",
  current: false,
} as unknown as HistoryEntry);

const base = (entries: HistoryEntry[], draft = "Claro, fico à disposição.", over: Partial<SilenceRereadInput> = {}): SilenceRereadInput => ({
  entries,
  draft,
  phase: "in_stay",
  reservationLinked: true,
  now: new Date(T0 + 60 * 60_000),
  traceId: "t",
  cost: TEST_COST,
  remainingMs: () => 20_000,
  signal: new AbortController().signal,
  ...over,
});

const verdict = (v: "enviar" | "calar") => fakeProvider(okJson({ decisao: v, motivo: "teste" }));

// os 8 casos com resultado definido (ver DESENHO-M7.5.29-SILENCIO.md), anonimizados
const CASES: Array<{ id: number; entries: HistoryEntry[]; draft: string; expect: "enviar" | "calar"; phase?: "pre_stay" | "in_stay" | "post_checkout" | "inquiry"; linked?: boolean }> = [
  { id: 1, expect: "enviar", draft: "Tudo ótimo por aqui! Como posso ajudar?", phase: "pre_stay", entries: [entry("legacy_ai", "Olá, boa noite! Tudo bem?", 0), entry("guest", "Tudo bem ?", 3)] },
  { id: 2, expect: "enviar", draft: "Fico no aguardo, qualquer dúvida é só falar.", phase: "inquiry", linked: false, entries: [entry("legacy_ai", "Para 7 pessoas temos um apartamento maior. Quer ver?", 0), entry("guest", "Vou avaliar e confirmo até o fim do dia", 4)] },
  { id: 3, expect: "calar", draft: "Obrigada pela estadia!", phase: "post_checkout", entries: [entry("system", "Lembrete: o check-out é às 11h.", 0), entry("guest", "fiz o checkout", 20)] },
  { id: 4, expect: "calar", draft: "Boa viagem!", phase: "post_checkout", entries: [entry("system", "Lembrete: o check-out é às 11h.", 0), entry("guest", "Acabamos de sair", 20)] },
  { id: 5, expect: "calar", draft: "Boa viagem de volta!", phase: "post_checkout", entries: [entry("legacy_ai", "Obrigada por se hospedarem conosco!", 0), entry("guest", "Acabamos de sair", 15)] },
  { id: 6, expect: "calar", draft: "Perfeito, anotado!", entries: [entry("legacy_ai", "Qual é o seu horário previsto de saída? O check-out deve acontecer até 11:00 horas.", 0), entry("guest", "11:00", 5)] },
  { id: 7, expect: "calar", draft: "Combinado!", entries: [entry("legacy_ai", "Qual é o seu horário previsto de saída? O check-out deve acontecer até 11:00 horas.", 0), entry("guest", "Ate as 9h", 5)] },
  { id: 8, expect: "calar", draft: "De nada!", entries: [entry("legacy_ai", "Aqui estão as instruções de acesso ao imóvel.", 0), entry("guest", "Gracias", 180)] },
];

describe("M7.5.29 · releitura do silêncio", () => {
  it("parse fechado: só 'enviar' ou 'calar' valem", () => {
    expect(parseSilenceVerdict({ decisao: "enviar" })).toBe("keep");
    expect(parseSilenceVerdict({ decisao: "calar" })).toBe("silence");
    for (const bad of [null, [], "calar", {}, { decisao: "talvez" }, { decisao: "CALAR" }, { decision: "calar" }]) expect(parseSilenceVerdict(bad)).toBeNull();
  });

  it("o prompt dá princípio e contexto, sem lista de frases, e manda enviar na dúvida", () => {
    expect(SILENCE_REREAD_SYSTEM).toContain("Nenhuma palavra decide sozinha");
    expect(SILENCE_REREAD_SYSTEM).toContain("Na dúvida real, ENVIAR");
    expect(SILENCE_REREAD_SYSTEM).toContain("calar não é opcional");
    expect(SILENCE_REREAD_SYSTEM).not.toMatch(/"(obrigad[oa]|gracias|ok)"/i);
  });

  it("a entrada leva fatos (fase, reserva ou consulta, quem falou por último e há quanto tempo) e varre segredo", () => {
    const secret = entry("guest", "o código é 4471 e deu certo", 10);
    const u = buildSilenceRereadInput(base([entry("legacy_ai", "A senha do cadeado é", 0), secret]))!;
    const p = JSON.parse(u.slice(u.indexOf("{")));
    expect(p.fase_da_estadia).toBe("in_stay");
    expect(p.situacao).toBe("hospede_com_reserva");
    expect(p.ultima_mensagem_nossa).toEqual({ quem: "ia", minutos_antes_da_mensagem_atual: 10 });
    expect(p.mensagens.at(-1).atual).toBe(true);
    expect(u).not.toContain("4471");
    const inq = JSON.parse(buildSilenceRereadInput(base([entry("guest", "oi", 0)], "Olá!", { reservationLinked: false, phase: "inquiry" }))!.split("\n")[1]!);
    expect(inq.situacao).toBe("consulta_sem_reserva");
    expect(inq.ultima_mensagem_nossa).toBeNull();
  });

  it("sem turno do hóspede no fim ⇒ sem releitura (failed)", async () => {
    const p = verdict("calar");
    const r = await rereadSilence(base([entry("guest", "oi", 0), entry("legacy_ai", "olá", 1)]), { provider: p, log: () => {} });
    expect(r.verdict).toBe("failed");
    expect(p.calls).toBe(0);
  });

  it("reserva de prazo: só relê se couber a releitura mais a reserva do turno, e a primeira resposta vale", async () => {
    const e = [entry("legacy_ai", "Aqui estão as instruções.", 0), entry("guest", "Gracias", 60)];
    // sem folga (resta pouco acima da reserva): não chama o modelo
    const semFolga = fakeProvider(okJson({ decisao: "calar", motivo: "x" }));
    const r = await rereadSilence(base(e, "De nada!", { remainingMs: () => SILENCE_REREAD_RESERVE_MS + 1_000 }), { provider: semFolga, log: () => {} });
    expect(r.verdict).toBe("failed");
    expect(r.reason).toBe("reread_deadline");
    expect(semFolga.calls).toBe(0);
    // o prazo da releitura é o que sobra depois da reserva, nunca o prazo todo
    expect(silenceRereadTimeoutMs(SILENCE_REREAD_RESERVE_MS + 3_000)).toBe(3_000);
    expect(silenceRereadTimeoutMs(60_000)).toBeLessThanOrEqual(6_000);
    expect(silenceRereadTimeoutMs(SILENCE_REREAD_RESERVE_MS)).toBeLessThanOrEqual(0);
    // com folga, relê normalmente
    const comFolga = fakeProvider(okJson({ decisao: "calar", motivo: "x" }));
    expect((await rereadSilence(base(e, "De nada!", { remainingMs: () => SILENCE_REREAD_RESERVE_MS + 6_000 }), { provider: comFolga, log: () => {} })).verdict).toBe("silence");
    expect(comFolga.calls).toBe(1);
    // decideSilence com releitura sem folga: a primeira resposta segue (não cala)
    expect(readFileSync("src/lib/guest-ai/turn/silence-reread.server.ts", "utf8")).toContain("SILENCE_REREAD_RESERVE_MS");
  });

  it("UMA chamada só, e o veredito do modelo é o que vale (enviar e calar)", async () => {
    const e = [entry("legacy_ai", "Aqui estão as instruções.", 0), entry("guest", "Gracias", 60)];
    const k = verdict("enviar");
    expect((await rereadSilence(base(e), { provider: k, log: () => {} })).verdict).toBe("keep");
    expect(k.calls).toBe(1);
    const s = verdict("calar");
    expect((await rereadSilence(base(e), { provider: s, log: () => {} })).verdict).toBe("silence");
    expect(s.calls).toBe(1);
  });

  it("falhas ⇒ failed com código fechado, e a primeira resposta vale (nunca cala por erro)", async () => {
    const e = [entry("legacy_ai", "Aqui estão as instruções.", 0), entry("guest", "Gracias", 60)];
    const run = (p: ReturnType<typeof fakeProvider>, over: Partial<SilenceRereadInput> = {}) => rereadSilence(base(e, "ok", over), { provider: p, log: () => {} });
    expect((await run(fakeProvider(okJson({ decisao: "talvez" })))).reason).toBe("reread_invalid_output");
    expect((await run(fakeProvider(okJson({})), { remainingMs: () => 900 })).reason).toBe("reread_deadline");
    const ac = new AbortController();
    ac.abort();
    expect((await run(fakeProvider(okJson({})), { signal: ac.signal })).reason).toBe("reread_deadline");
    const err: ProviderOutcome = { kind: "error", error: { code: "bad_request", retryable: false } as never, usage: null, requestId: null };
    const r = await run(fakeProvider(err));
    expect(r.verdict).toBe("failed");
    expect(r.reason).toBe("reread_model_failed");
  });

  describe("decideSilence", () => {
    const ok = (v: "keep" | "silence" | "failed") => async () => ({ verdict: v, reason: v === "failed" ? ("reread_timeout" as const) : v === "keep" ? ("reread_keep" as const) : ("reread_silence" as const) });
    it("sem sinal, sem resposta ou com encaminhamento/decisão: nenhuma releitura", async () => {
      let calls = 0;
      const reread = async () => { calls += 1; return ok("silence")(); };
      for (const a of [{ signal: false, hasReply: true, handoffOrDecision: false }, { signal: true, hasReply: false, handoffOrDecision: false }, { signal: true, hasReply: true, handoffOrDecision: true }]) {
        const r = await decideSilence({ ...a, reread });
        expect(r).toEqual({ silence: false, telemetry: null });
      }
      expect(calls).toBe(0);
    });
    it("com sinal: calar só se a releitura calou; manteve ou falhou ⇒ a resposta sai", async () => {
      const a = { signal: true, hasReply: true, handoffOrDecision: false };
      expect((await decideSilence({ ...a, reread: ok("silence") })).silence).toBe(true);
      expect((await decideSilence({ ...a, reread: ok("keep") })).silence).toBe(false);
      const f = await decideSilence({ ...a, reread: ok("failed") });
      expect(f.silence).toBe(false);
      expect(f.telemetry?.verdict).toBe("failed");
      const t = await decideSilence({ ...a, reread: async () => { throw new Error("x"); } });
      expect(t.silence).toBe(false);
      expect(t.telemetry?.verdict).toBe("failed");
    });
  });

  describe("os 8 casos com resultado definido (modelo simulado)", () => {
    for (const c of CASES) {
      it(`caso ${c.id}: ${c.expect === "calar" ? "calar" : "responder"}`, async () => {
        const signal = shouldSilenceBareAck(c.entries);
        // quem precisa CALAR só calará se a lista der o sinal; quem precisa RESPONDER nunca é descartado por ela
        if (c.expect === "calar") expect(signal).toBe(true);
        const p = verdict(c.expect);
        const d = await decideSilence({
          signal,
          hasReply: true,
          handoffOrDecision: false,
          reread: () => rereadSilence(base(c.entries, c.draft, { phase: c.phase ?? "in_stay", reservationLinked: c.linked ?? true }), { provider: p, log: () => {} }),
        });
        expect(d.silence).toBe(c.expect === "calar");
        if (signal) expect(p.calls).toBe(1);
        else expect(p.calls).toBe(0);
      });
    }
    it("a lista, sozinha, já NÃO descarta a resposta do caso 1 (cumprimento que é pergunta)", async () => {
      const c = CASES[0]!;
      const signal = shouldSilenceBareAck(c.entries);
      const d = await decideSilence({
        signal,
        hasReply: true,
        handoffOrDecision: false,
        reread: () => rereadSilence(base(c.entries, c.draft), { provider: verdict("enviar"), log: () => {} }),
      });
      expect(d.silence).toBe(false);
    });
  });

  describe("integração no turno (inspeção de fonte)", () => {
    const src = readFileSync("src/lib/guest-ai/turn/generate.server.ts", "utf8");
    it("a lista só alimenta o sinal; o silêncio vem de decideSilence", () => {
      expect(src).toMatch(/const silenceSignal = /);
      expect(src).toMatch(/await decideSilence\(/);
      expect(src).toMatch(/const bareAck = silenceDecision\.silence && !requestNote;/);
      expect(src).not.toMatch(/const bareAck = \(\(h/);
    });
    it("encaminhamento, alteração formal e pergunta à equipe nunca passam pela releitura", () => {
      expect(src).toMatch(/projected\.handoffNeeded \|\|/);
      expect(src).toMatch(/formalChangeRequests \?\? \[\]\)\.length > 0/);
      expect(src).toMatch(/decision\.teamDecision/);
    });
    it("a telemetria diz se a releitura manteve, calou ou falhou", () => {
      expect(src).toMatch(/silencio_releitura:\$\{silenceDecision\.telemetry\.verdict\}/);
    });
    it("o código no_question_ack só sai quando a releitura calou (a varredura pós-pausa continua tratando como silêncio decidido)", () => {
      expect(src).toMatch(/bareAck && projected\.outcomeKind === "reply" && !projected\.handoffNeeded\s*\? "no_question_ack"/);
    });
  });
});
