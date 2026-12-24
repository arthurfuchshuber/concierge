import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, psql, startDb, stopDb } from "./harness";

/**
 * M7.5.18 — lote de mensagens, fencing por `claim_epoch`, ponto sem retorno e outbox (oráculo A1–A23 do desenho,
 * parte de banco). Banco efêmero com a migration inteira (NÃO aplicada em produção); valores sintéticos.
 */
const MIGRATION = readFileSync(join(process.cwd(), "supabase/migrations/20261224010000_guest_ai_message_lots.sql"), "utf8");
const CONV = "c0000000-0000-4000-8000-000000000001";
const CONV2 = "c0000000-0000-4000-8000-000000000002";
const PROP = "d0000000-0000-4000-8000-000000000001";
const M = (n: number) => `a0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const T0 = "2026-12-23 21:00:00+00";
const at = (sec: number) => `'2026-12-23 21:00:00+00'::timestamptz + interval '${sec} seconds'`;

beforeAll(() => {
  startDb("SELECT 1;");
  psql(MIGRATION);
}, 120_000);
afterAll(() => stopDb());

const one = (sql: string) => psql(sql);
const upsert = (conv: string, msg: number, sec: number) =>
  one(`SELECT lot_id||'|'||content_version||'|'||first_lot_at||'|'||is_new||'|'||deferred FROM public.guest_ai_lot_upsert('${conv}','${PROP}','${M(msg)}',${at(sec)})`).split("|");
const claim = (lot: string, msg: number, ver: number) =>
  one(`SELECT attempt_id||'|'||claim_epoch FROM public.guest_ai_attempt_claim('${lot}','${M(msg)}',${ver},'w',120)`);

describe("M7.5.18 lote e reivindicação", () => {
  it("A1/A22: mensagem isolada cria 1 lote com prazos 12 s e 20 s; webhook duplicado é idempotente", () => {
    const [lot, ver, first, isNew, def] = upsert(CONV, 1, 0);
    expect([ver, isNew, def]).toEqual(["1", "true", "false"]);
    expect(one(`SELECT (base_deadline_at - first_lot_at)||'|'||(lot_deadline_at - first_lot_at) FROM public.guest_ai_lots WHERE id='${lot}'`)).toBe("00:00:12|00:00:20");
    const again = upsert(CONV, 1, 0);
    expect([again[0], again[1], again[3]]).toEqual([lot, "1", "false"]);
    expect(one(`SELECT count(*) FROM public.guest_ai_lots WHERE conversation_id='${CONV}' AND lot_state<>'closed'`)).toBe("1");
    expect(first).toContain("2026-12-23 21:00:00");
  });

  it("A2/A5: 2ª mensagem incrementa a versão, preserva first_lot_at e só a mais nova reivindica", () => {
    const [lot, , first] = upsert(CONV, 1, 0);
    const [lot2, ver2, first2] = upsert(CONV, 2, 5);
    expect([lot2, ver2, first2]).toEqual([lot, "2", first]);
    expect(claim(lot, 1, 1)).toBe(""); // versão e mensagem velhas perdem
    const c = claim(lot, 2, 2);
    expect(c).toMatch(/\|1$/);
  });

  it("A3/A13/A18: mensagem nova durante generating faz a tentativa antiga ser fenced; ela não consegue enviar", () => {
    const [lot] = upsert(CONV, 2, 5);
    const [att] = one(`SELECT attempt_id||'|'||claim_epoch FROM public.guest_ai_attempt_claim('${lot}','${M(2)}',2,'w',120)`).split("|");
    // já reivindicada no teste anterior: pega a tentativa vigente
    const cur = one(`SELECT id||'|'||claim_epoch FROM public.guest_ai_lot_attempts WHERE lot_id='${lot}' ORDER BY claim_epoch DESC LIMIT 1`).split("|");
    expect(att ?? "").toBe("");
    expect(one(`SELECT public.guest_ai_attempt_generating('${cur[0]}', ${cur[1]})`)).toBe("t");
    upsert(CONV, 3, 9); // chega durante generating
    expect(one(`SELECT attempt_state FROM public.guest_ai_lot_attempts WHERE id='${cur[0]}'`)).toBe("fenced");
    expect(one(`SELECT coalesce(public.guest_ai_attempt_to_sending('${cur[0]}', ${cur[1]}, 'oi')::text,'null')`)).toBe("null");
    expect(one(`SELECT count(*) FROM public.guest_ai_outbox`)).toBe("0");
    // a nova assume com época 2
    const c = one(`SELECT attempt_id||'|'||claim_epoch FROM public.guest_ai_attempt_claim('${lot}','${M(3)}',3,'w',120)`).split("|");
    expect(c[1]).toBe("2");
  });

  it("A11/A21: generating→sending grava 1 única intenção; 2ª chamada não cria outra; epoch errada não envia", () => {
    const lot = one(`SELECT id FROM public.guest_ai_lots WHERE conversation_id='${CONV}' AND lot_state<>'closed'`);
    const cur = one(`SELECT id||'|'||claim_epoch FROM public.guest_ai_lot_attempts WHERE lot_id='${lot}' ORDER BY claim_epoch DESC LIMIT 1`).split("|");
    expect(one(`SELECT public.guest_ai_attempt_generating('${cur[0]}', ${cur[1]})`)).toBe("t");
    expect(one(`SELECT coalesce(public.guest_ai_attempt_to_sending('${cur[0]}', 99, 'x')::text,'null')`)).toBe("null");
    const out = one(`SELECT public.guest_ai_attempt_to_sending('${cur[0]}', ${cur[1]}, 'resposta')`);
    expect(out).toMatch(/^[0-9a-f-]{36}$/);
    expect(one(`SELECT coalesce(public.guest_ai_attempt_to_sending('${cur[0]}', ${cur[1]}, 'resposta')::text,'null')`)).toBe("null");
    expect(one(`SELECT count(*) FROM public.guest_ai_outbox WHERE lot_id='${lot}'`)).toBe("1");
    expect(one(`SELECT attempt_state FROM public.guest_ai_lot_attempts WHERE id='${cur[0]}'`)).toBe("sending");
  });

  it("A20/D5: mensagem depois do ponto sem retorno não cancela o envio e abre o lote seguinte ao fechar", () => {
    const lot = one(`SELECT id FROM public.guest_ai_lots WHERE conversation_id='${CONV}' AND lot_state<>'closed'`);
    const r = upsert(CONV, 4, 30);
    expect([r[3], r[4]]).toEqual(["false", "true"]); // adiada
    const out = one(`SELECT id FROM public.guest_ai_outbox WHERE lot_id='${lot}'`);
    expect(one(`SELECT attempt_state FROM public.guest_ai_lot_attempts WHERE lot_id='${lot}' AND attempt_state='sending'`)).toBe("sending");
    expect(one(`SELECT public.guest_ai_outbox_resolve('${out}','ambiguous',null)`)).toBe("t");
    // ambíguo: lote continua aberto, nada de novo lote
    expect(one(`SELECT count(*) FROM public.guest_ai_lots WHERE conversation_id='${CONV}' AND lot_state<>'closed'`)).toBe("1");
    expect(one(`SELECT public.guest_ai_outbox_resolve('${out}','sent','ext-1')`)).toBe("t");
    expect(one(`SELECT lot_state||'|'||close_reason FROM public.guest_ai_lots WHERE id='${lot}'`)).toBe("closed|delivered");
    const next = one(`SELECT newest_message_id||'|'||first_lot_at FROM public.guest_ai_lots WHERE conversation_id='${CONV}' AND lot_state<>'closed'`).split("|");
    expect(next[0]).toBe(M(4));
    expect(next[1]).toContain("2026-12-23 21:00:30");
    // estado monotônico: sent não volta atrás
    expect(one(`SELECT public.guest_ai_outbox_resolve('${out}','failed',null)`)).toBe("f");
    expect(one(`SELECT outbox_state FROM public.guest_ai_outbox WHERE id='${out}'`)).toBe("sent");
  });

  it("A19: lease vencido ⇒ varredura expira e reabre; 2ª tentativa assume com epoch+1 e a antiga não envia", () => {
    const [lot] = upsert(CONV2, 10, 0);
    const a1 = claim(lot, 10, 1).split("|");
    one(`SELECT public.guest_ai_attempt_generating('${a1[0]}', ${a1[1]})`);
    psql(`UPDATE public.guest_ai_lot_attempts SET lease_expires_at = now() - interval '1 second' WHERE id='${a1[0]}'`);
    expect(one(`SELECT public.guest_ai_lot_sweep_expired()`)).toBe("1");
    expect(one(`SELECT attempt_state FROM public.guest_ai_lot_attempts WHERE id='${a1[0]}'`)).toBe("expired");
    expect(one(`SELECT lot_state FROM public.guest_ai_lots WHERE id='${lot}'`)).toBe("waiting");
    expect(one(`SELECT coalesce(public.guest_ai_attempt_to_sending('${a1[0]}', ${a1[1]}, 'x')::text,'null')`)).toBe("null");
    const a2 = claim(lot, 10, 1).split("|");
    expect(a2[1]).toBe("2");
  });

  it("A14/A22: dois lotes abertos para a mesma conversa são impossíveis (índice parcial)", () => {
    const r = as({ kind: "service_role" }, `INSERT INTO public.guest_ai_lots (conversation_id, property_id, first_lot_at, base_deadline_at, lot_deadline_at, newest_message_id, newest_received_at) VALUES ('${CONV2}','${PROP}', '${T0}', '${T0}'::timestamptz + interval '12 seconds', '${T0}'::timestamptz + interval '20 seconds', '${M(99)}', '${T0}')`);
    expect(r.ok).toBe(false);
  });

  it("prazos fora de 12/20 s são recusados e o acesso é só do servidor", () => {
    const bad = as({ kind: "service_role" }, `INSERT INTO public.guest_ai_lots (conversation_id, property_id, first_lot_at, base_deadline_at, lot_deadline_at, newest_message_id, newest_received_at) VALUES ('${M(500)}','${PROP}', '${T0}', '${T0}', '${T0}', '${M(98)}', '${T0}')`);
    expect(bad.ok).toBe(false);
    for (const kind of ["anon", "user"] as const) {
      const actor = kind === "anon" ? ({ kind: "anon" } as const) : ({ kind: "user", uid: "00000000-0000-4000-8000-000000000009" } as const);
      expect(as(actor, "SELECT count(*) FROM public.guest_ai_lots").ok).toBe(false);
      expect(as(actor, `SELECT public.guest_ai_lot_sweep_expired()`).ok).toBe(false);
    }
    expect(as({ kind: "service_role" }, "SELECT count(*) FROM public.guest_ai_lots").ok).toBe(true);
  });
});
