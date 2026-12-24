import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AMBIGUOUS_MAX_AGE_MS, PENDING_MAX_AGE_MS, adaptiveWaitEnabled, awaitLotClaim, lotCalls, outboxResultFor, resolveStaleAmbiguous, type LotSnapshot, type LotStore } from "../adaptive-lot.server";
import { airbnbTurnPayload, parseAirbnbTurnPayload } from "../channex-messages.server";

const T = Date.parse("2026-12-23T21:00:00Z");
const M1 = "a0000000-0000-4000-8000-000000000001";
const M2 = "a0000000-0000-4000-8000-000000000002";
const LOT = "b0000000-0000-4000-8000-000000000001";

/** Relógio e loja falsos: `sleep` avança o relógio; `script` muda o lote em instantes determinados. */
function harness(initial: LotSnapshot, script: Array<{ atMs: number; patch: Partial<LotSnapshot> }> = [], claimOk = true) {
  let t = T;
  let lot = { ...initial };
  const claims: Array<{ messageId: string; version: number }> = [];
  const store: LotStore = {
    async read() {
      for (const s of script) if (t >= s.atMs) lot = { ...lot, ...s.patch };
      return { ...lot };
    },
    async claim(_l, messageId, version) {
      claims.push({ messageId, version });
      return claimOk ? { attemptId: "att", epoch: 1 } : null;
    },
  };
  return { store, claims, now: () => t, sleep: async (ms: number) => void (t += ms), at: () => t - T };
}
const base: LotSnapshot = { lotState: "waiting", version: 1, firstLotMs: T, newestMessageId: M1, arrivalsMs: [T] };

describe("M7.5.18 PR 2: chave e fluxo anterior", () => {
  it("só o valor exato 'on' liga; ausente ou outro valor mantém o fluxo anterior", () => {
    expect(adaptiveWaitEnabled({})).toBe(false);
    for (const v of ["", "off", "true", "1", "shadow", " "]) expect(adaptiveWaitEnabled({ GUEST_AI_ADAPTIVE_WAIT: v })).toBe(false);
    expect(adaptiveWaitEnabled({ GUEST_AI_ADAPTIVE_WAIT: "on" })).toBe(true);
    expect(adaptiveWaitEnabled({ GUEST_AI_ADAPTIVE_WAIT: " ON " })).toBe(true);
  });
  it("o webhook só usa o lote com a chave ligada e cai no respiro de 4 s se o registro falhar", () => {
    const src = readFileSync("src/lib/channex-messages.server.ts", "utf8");
    expect(src).toMatch(/adaptive\.adaptiveWaitEnabled\(\) && guestRow\?\.id/);
    expect(src).toMatch(/if \(!lotId\) \{\s*const \{ AIRBNB_BURST_QUIET_MS \}/);
  });
});

describe("M7.5.18 PR 2: espera no turno despachado", () => {
  it("mensagem isolada: espera os 12 s da base e reivindica, sem extensão", async () => {
    const h = harness(base);
    const r = await awaitLotClaim(h.store, { lotId: LOT, messageId: M1, lateWebhook: false, owner: "t", now: h.now, sleep: h.sleep });
    expect(r.kind).toBe("claimed");
    expect(h.at()).toBeGreaterThanOrEqual(12_000);
    expect(h.at()).toBeLessThan(13_100);
    expect(h.claims).toEqual([{ messageId: M1, version: 1 }]);
    if (r.kind === "claimed") expect(r.reason).toBe("base");
  });
  it("S2 (webhook atrasado): estende até o teto de 20 s, nunca além", async () => {
    const h = harness(base);
    const r = await awaitLotClaim(h.store, { lotId: LOT, messageId: M1, lateWebhook: true, owner: "t", now: h.now, sleep: h.sleep });
    expect(r.kind).toBe("claimed");
    expect(h.at()).toBeGreaterThanOrEqual(20_000);
    expect(h.at()).toBeLessThan(21_100);
    if (r.kind === "claimed") expect(r.reason).toBe("ceiling");
  });
  it("S1 (outra mensagem no último terço da base): estende até o teto; a mensagem mais nova assume", async () => {
    // M2 chega aos 9 s (versão 2, newest = M2). O turno de M1 sai; o turno de M2 espera até o teto de 20 s do 1º.
    const h = harness({ ...base, version: 2, newestMessageId: M2, arrivalsMs: [T, T + 9_000] });
    const old = await awaitLotClaim(h.store, { lotId: LOT, messageId: M1, lateWebhook: false, owner: "t", now: h.now, sleep: h.sleep });
    expect(old).toEqual({ kind: "exit", reason: "newer_message_owns_lot" });
    const r = await awaitLotClaim(h.store, { lotId: LOT, messageId: M2, lateWebhook: false, owner: "t", now: h.now, sleep: h.sleep });
    expect(r.kind).toBe("claimed");
    expect(h.at()).toBeGreaterThanOrEqual(20_000);
    expect(h.at()).toBeLessThan(21_100);
    expect(h.claims).toEqual([{ messageId: M2, version: 2 }]);
  });
  it("mensagem que chega no meio da espera tira a vez do turno antigo (sem reivindicar)", async () => {
    const h = harness(base, [{ atMs: T + 5_000, patch: { version: 2, newestMessageId: M2, arrivalsMs: [T, T + 5_000] } }]);
    const r = await awaitLotClaim(h.store, { lotId: LOT, messageId: M1, lateWebhook: false, owner: "t", now: h.now, sleep: h.sleep });
    expect(r).toEqual({ kind: "exit", reason: "newer_message_owns_lot" });
    expect(h.claims).toEqual([]);
  });
  it("lote fechado, em andamento por outro turno ou ilegível: sai sem reivindicar", async () => {
    for (const [lotState, reason] of [["closed", "closed"], ["in_progress", "already_claimed"]] as const) {
      const h = harness({ ...base, lotState });
      expect(await awaitLotClaim(h.store, { lotId: LOT, messageId: M1, lateWebhook: false, owner: "t", now: h.now, sleep: h.sleep })).toEqual({ kind: "exit", reason });
      expect(h.claims).toEqual([]);
    }
    const store: LotStore = { read: async () => null, claim: async () => null };
    expect(await awaitLotClaim(store, { lotId: LOT, messageId: M1, lateWebhook: false, owner: "t" })).toEqual({ kind: "exit", reason: "lot_unreadable" });
  });
  it("perdeu a corrida da reivindicação: relê e não reivindica duas vezes a mesma versão sem mudança", async () => {
    const h = harness(base, [], false);
    const r = await awaitLotClaim(h.store, { lotId: LOT, messageId: M1, lateWebhook: false, owner: "t", now: h.now, sleep: h.sleep, maxLoops: 30 });
    expect(r).toEqual({ kind: "exit", reason: "lot_unreadable" });
    expect(h.claims.length).toBeGreaterThan(1);
  });
});

describe("M7.5.18 PR 2: entrega, outbox e payload", () => {
  it("resultado do envio → resultado da outbox: só erro de rede/servidor é ambíguo", () => {
    expect(outboxResultFor({ ok: true })).toBe("sent");
    expect(outboxResultFor({ ok: false, failure: "delivery_failed" })).toBe("ambiguous");
    for (const f of ["duplicate_suppressed", "preferred_sender_failed", "sender_mismatch", "sender_unresolved", undefined]) {
      expect(outboxResultFor({ ok: false, failure: f })).toBe("failed");
    }
  });
  it("envio ambíguo antigo vira falha; recente continua bloqueando", async () => {
    const resolved: string[] = [];
    const admin = {
      from: () => ({
        select: () => ({ eq: () => ({ in: async () => ({ data: [{ id: "old", outbox_state: "ambiguous", updated_at: new Date(T - AMBIGUOUS_MAX_AGE_MS - 1).toISOString() }, { id: "new", outbox_state: "ambiguous", updated_at: new Date(T - 1_000).toISOString() }] }) }) }),
      }),
      rpc: async (_n: string, a: { p_outbox_id: string }) => {
        resolved.push(a.p_outbox_id);
        return { data: true, error: null };
      },
    };
    expect(await resolveStaleAmbiguous(admin, "c", T)).toBe(1);
    expect(resolved).toEqual(["old"]);
  });
  it("o despacho leva o lote e o sinal S2; payload sem lote segue como antes", () => {
    const turn = { convId: LOT, threadId: "th", guestName: null, guestContent: "x", propertyId: LOT, ownerId: null, propertyName: "", guestMessageId: M1, guestCreatedAt: null };
    const withLot = parseAirbnbTurnPayload(airbnbTurnPayload({ ...turn, lotId: LOT, lateWebhook: true }));
    expect(withLot?.lotId).toBe(LOT);
    expect(withLot?.lateWebhook).toBe(true);
    const without = parseAirbnbTurnPayload(airbnbTurnPayload(turn));
    expect(without?.lotId).toBeUndefined();
    expect(without?.lateWebhook).toBeUndefined();
    expect(parseAirbnbTurnPayload({ ...airbnbTurnPayload(turn), lotId: "não-é-uuid" })).toBeNull();
  });
});

describe("M7.5.18 PR 2 · GOV-1 do GPT (rodada 1 do PR 613)", () => {
  const noSleep = async () => {};
  const adminWith = (rpcs: Array<{ data: unknown; error: unknown }>, state: string | null) => {
    let i = 0;
    const calls = { rpc: 0 };
    return {
      calls,
      from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: state ? { outbox_state: state } : null }) }) }) }),
      rpc: async () => {
        calls.rpc++;
        return rpcs[Math.min(i++, rpcs.length - 1)]!;
      },
    };
  };
  it("B2 resolução confirmada: aplicada, aplicada com resposta perdida, conflito e não confirmada", async () => {
    expect(await lotCalls.resolveConfirmed(adminWith([{ data: true, error: null }], "sent"), "o", "sent", null, noSleep)).toBe("resolved");
    // o RPC falhou mas a leitura mostra o mesmo desfecho terminal: já aplicada, sem tentar de novo
    const a = adminWith([{ data: null, error: { message: "rede" } }], "sent");
    expect(await lotCalls.resolveConfirmed(a, "o", "sent", null, noSleep)).toBe("already");
    expect(a.calls.rpc).toBe(1);
    // desfecho terminal DIFERENTE nunca é sobrescrito nem aceito como igual
    expect(await lotCalls.resolveConfirmed(adminWith([{ data: false, error: null }], "failed"), "o", "sent", null, noSleep)).toBe("conflict");
    // continua pendente: 3 tentativas e devolve não confirmada (o chamador NÃO abre o lote seguinte nem reenvia)
    const b = adminWith([{ data: null, error: { message: "rede" } }], "pending");
    expect(await lotCalls.resolveConfirmed(b, "o", "sent", null, noSleep)).toBe("unconfirmed");
    expect(b.calls.rpc).toBe(3);
  });
  it("B2 ambiguous: RPC confirmado, resposta perdida e reconciliação terminal posterior", async () => {
    expect(await lotCalls.resolveConfirmed(adminWith([{ data: true, error: null }], "ambiguous"), "o", "ambiguous", null, noSleep)).toBe("resolved");
    expect(await lotCalls.resolveConfirmed(adminWith([{ data: null, error: { message: "rede" } }], "ambiguous"), "o", "ambiguous", null, noSleep)).toBe("already");
    // depois, a reconciliação encerra como falha (terminal) e é um desfecho distinto
    expect(await lotCalls.resolveConfirmed(adminWith([{ data: true, error: null }], "ambiguous"), "o", "failed", null, noSleep)).toBe("resolved");
    // reconciliação não sobrescreve terminal diferente
    expect(await lotCalls.resolveConfirmed(adminWith([{ data: false, error: null }], "sent"), "o", "failed", null, noSleep)).toBe("conflict");
  });
  it("B2 outbox `pending` esquecida é recuperada após o lease com folga, sem reenviar; a recente fica", async () => {
    const resolved: Array<[string, string]> = [];
    const admin = {
      from: () => ({
        select: () => ({
          eq: () => ({
            in: async () => ({
              data: [
                { id: "velha", outbox_state: "pending", updated_at: new Date(T - PENDING_MAX_AGE_MS - 1).toISOString() },
                { id: "recente", outbox_state: "pending", updated_at: new Date(T - 10_000).toISOString() },
                { id: "amb", outbox_state: "ambiguous", updated_at: new Date(T - PENDING_MAX_AGE_MS - 1).toISOString() },
              ],
            }),
          }),
        }),
      }),
      rpc: async (_n: string, a: { p_outbox_id: string; p_result: string }) => {
        resolved.push([a.p_outbox_id, a.p_result]);
        return { data: true, error: null };
      },
    };
    expect(await resolveStaleAmbiguous(admin, "c", T)).toBe(1);
    expect(resolved).toEqual([["velha", "failed"]]); // ambígua só com 10 min; nunca "sent"
  });
  const src = readFileSync("src/lib/channex-messages.server.ts", "utf8");
  it("B1 contingência do despacho: sem prova de ausência de tentativa concorrente não gera nem envia", () => {
    const at = src.indexOf("CONTINGÊNCIA DO DESPACHO");
    const body = src.slice(at, src.indexOf("const w = await lotMod.awaitLotClaim"));
    expect(body).toMatch(/if \(!snap\) \{[\s\S]*?return;\s*\}/); // leitura falhou ⇒ sai
    expect(body).toMatch(/if \(!c\) \{[\s\S]*?return;\s*\}/); // claim perdido ⇒ sai
    // com o claim, roda COM a tentativa (fencing + outbox), nunca o fluxo antigo sem lote
    expect(body).toMatch(/runAirbnbAiTurnCore\(admin, p, \{ \.\.\.opts, lot: \{ attemptId: c\.attemptId, epoch: c\.epoch \} \}\)/);
    // lote FECHADO (entregue, abortado, falho) não autoriza o fluxo antigo: nenhum caminho sem lote na contingência
    expect(body).not.toMatch(/lotId: null/);
    const closed = body.slice(body.indexOf("Lote FECHADO"));
    expect(closed).toMatch(/não gera nem envia[\s\S]*?return;/);
    expect(closed).not.toMatch(/runAirbnbAiTurnCore/);
  });
  it("B2 só abre o lote seguinte com a resolução confirmada", () => {
    expect(src).toMatch(/resolveConfirmed\(admin, outboxId[\s\S]*?outcome !== "ambiguous" && \(resolved === "resolved" \|\| resolved === "already"\)[\s\S]*?dispatchNextLotTurn/);
    // ambiguous não é terminal: nunca despacha o lote seguinte
    expect(src).not.toMatch(/if \(resolved === "resolved" \|\| resolved === "already"\) await dispatchNextLotTurn/);
  });
  it("B3 S2 guardado com a mensagem e usado no lote seguinte (não reinferido)", () => {
    expect(src).toMatch(/registerLotMessage\(admin, \{[\s\S]*?lateWebhook: late,/);
    expect(src).toMatch(/from\("guest_ai_lot_messages"\)[\s\S]*?select\("late_webhook"\)/);
    expect(src).toMatch(/lateWebhook: \(lm as \{ late_webhook\?: boolean \} \| null\)\?\.late_webhook === true/);
    expect(src).not.toMatch(/lotId: next\.id,\s*lateWebhook: false/);
    const sql = readFileSync("supabase/migrations/20261224010000_guest_ai_message_lots.sql", "utf8");
    expect(sql).toMatch(/late_webhook boolean not null default false/);
    expect(sql.match(/coalesce\(p_late_webhook, false\)/g)).toHaveLength(3);
  });
});
