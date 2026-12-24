import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, psql, startDb, stopDb } from "./harness";

/**
 * M7.5.18 — lote de mensagens, fencing por `claim_epoch`, ponto sem retorno e outbox (oráculo A1–A23 do desenho,
 * parte de banco). Banco efêmero com a migration inteira (NÃO aplicada em produção); valores sintéticos.
 */
// M7518_MIGRATION: usado só pelo executor de mutantes (tools/m7518-mutantes.mjs); sem ele vale a migration do repositório.
const MIGRATION = readFileSync(process.env.M7518_MIGRATION ?? join(process.cwd(), "supabase/migrations/20261224010000_guest_ai_message_lots.sql"), "utf8");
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


// ---------------------------------------------------------------------------------------------------------------------
// Parecer GPT B1–B6: ordem de locks, dedupe de qualquer mensagem, adiadas, resolução concorrente, privilégios, imóvel.
// Sessões independentes (processos psql paralelos) contra o mesmo cluster efêmero.
// ---------------------------------------------------------------------------------------------------------------------
const pgBin = process.env.PG_BIN ?? "/usr/lib/postgresql/16/bin";
function runSession(sql: string): Promise<{ code: number | null; out: string; err: string }> {
  const sock = one("SHOW unix_socket_directories");
  const port = one("SHOW port");
  const run = process.getuid?.() === 0 ? ["runuser", "-u", "postgres", "--", `${pgBin}/psql`] : [`${pgBin}/psql`];
  return new Promise((resolve) => {
    const c = spawn(run[0]!, [...run.slice(1), "-h", sock, "-p", port, "-U", "postgres", "-d", "postgres", "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-c", sql]);
    let out = "";
    let err = "";
    c.stdout.on("data", (d) => (out += d));
    c.stderr.on("data", (d) => (err += d));
    c.on("close", (code) => resolve({ code, out: out.trim(), err: err.trim() }));
  });
}
const CONV3 = "c0000000-0000-4000-8000-000000000003";
const CONV4 = "c0000000-0000-4000-8000-000000000004";
const CONV5 = "c0000000-0000-4000-8000-000000000005";
const CONV6 = "c0000000-0000-4000-8000-000000000006";
const CONV_S2 = "c0000000-0000-4000-8000-0000000000b7";
const PROP2 = "d0000000-0000-4000-8000-000000000002";
const toSending = (conv: string, firstMsg: number) => {
  const [lot] = upsert(conv, firstMsg, 0);
  const a = claim(lot!, firstMsg, 1).split("|");
  one(`SELECT public.guest_ai_attempt_generating('${a[0]}', ${a[1]})`);
  const out = one(`SELECT public.guest_ai_attempt_to_sending('${a[0]}', ${a[1]}, 'resposta')`);
  return { lot: lot!, att: a[0]!, epoch: a[1]!, out };
};

describe("M7.5.18 parecer GPT: dedupe, adiadas, concorrência, isolamento, privilégios", () => {
  it("B2: mensagem ANTIGA repetida depois de outra mais nova não incrementa versão nem fenceia a tentativa", () => {
    const [lot] = upsert(CONV3, 301, 0);
    upsert(CONV3, 302, 3);
    const [, ver] = upsert(CONV3, 303, 6);
    expect(ver).toBe("3");
    const a = claim(lot!, 303, 3).split("|");
    const dup = upsert(CONV3, 301, 0); // webhook duplicado da PRIMEIRA mensagem
    expect([dup[1], dup[3]]).toEqual(["3", "false"]);
    expect(one(`SELECT attempt_state FROM public.guest_ai_lot_attempts WHERE id='${a[0]}'`)).toBe("claimed");
    expect(one(`SELECT count(*) FROM public.guest_ai_lot_messages WHERE conversation_id='${CONV3}'`)).toBe("3");
  });

  it("B3: 3 mensagens durante sending viram UM lote seguinte, com a 1ª chegada e a última mensagem corretas", () => {
    const { lot, out } = toSending(CONV4, 401);
    expect(upsert(CONV4, 402, 20)[4]).toBe("true");
    upsert(CONV4, 403, 25);
    upsert(CONV4, 404, 31);
    upsert(CONV4, 402, 20); // duplicata de mensagem adiada que não é mais a última
    expect(one(`SELECT deferred_count FROM public.guest_ai_lots WHERE id='${lot}'`)).toBe("3");
    expect(one(`SELECT public.guest_ai_outbox_resolve('${out}','sent','ext')`)).toBe("t");
    const next = one(`SELECT id||'|'||newest_message_id||'|'||first_lot_at||'|'||newest_received_at FROM public.guest_ai_lots WHERE conversation_id='${CONV4}' AND lot_state<>'closed'`).split("|");
    expect(next[1]).toBe(M(404));
    expect(next[2]).toContain("2026-12-23 21:00:20");
    expect(next[3]).toContain("2026-12-23 21:00:31");
    expect(one(`SELECT count(*) FROM public.guest_ai_lot_messages WHERE lot_id='${next[0]}' AND NOT deferred`)).toBe("3");
    expect(one(`SELECT count(*) FROM public.guest_ai_lots WHERE conversation_id='${CONV4}'`)).toBe("2");
  });

  it("S2 (GOV-1 do PR 613): o sinal de webhook atrasado fica com a mensagem; 3 adiadas, a última atrasada, o lote seguinte lê o da mais nova", () => {
    const { out } = toSending(CONV_S2, 1301);
    const up = (msg: number, sec: number, late: boolean) =>
      one(`SELECT deferred FROM public.guest_ai_lot_upsert('${CONV_S2}','${PROP}','${M(msg)}',${at(sec)}, ${late})`);
    expect(up(1302, 20, false)).toBe("t");
    expect(up(1303, 24, false)).toBe("t");
    expect(up(1304, 33, true)).toBe("t"); // a mais nova chegou com atraso do webhook acima de 8 s
    expect(one(`SELECT public.guest_ai_outbox_resolve('${out}','sent','ext')`)).toBe("t");
    const next = one(`SELECT newest_message_id FROM public.guest_ai_lots WHERE conversation_id='${CONV_S2}' AND lot_state<>'closed'`);
    expect(next).toBe(M(1304));
    expect(one(`SELECT late_webhook FROM public.guest_ai_lot_messages WHERE conversation_id='${CONV_S2}' AND message_id='${M(1304)}'`)).toBe("t");
    expect(one(`SELECT late_webhook FROM public.guest_ai_lot_messages WHERE conversation_id='${CONV_S2}' AND message_id='${M(1303)}'`)).toBe("f");
    // a chamada antiga de 4 argumentos continua válida (padrão falso)
    expect(upsert(CONV_S2, 1305, 40)[4]).toBeDefined();
    expect(one(`SELECT late_webhook FROM public.guest_ai_lot_messages WHERE conversation_id='${CONV_S2}' AND message_id='${M(1305)}'`)).toBe("f");
    // mensagens NÃO adiadas também guardam o sinal (lote novo e lote em espera)
    const C2 = "c0000000-0000-4000-8000-0000000000b8";
    one(`SELECT 1 FROM public.guest_ai_lot_upsert('${C2}','${PROP}','${M(1311)}',${at(0)}, true)`);
    one(`SELECT 1 FROM public.guest_ai_lot_upsert('${C2}','${PROP}','${M(1312)}',${at(4)}, true)`);
    expect(one(`SELECT string_agg(late_webhook::text, ',' ORDER BY message_id) FROM public.guest_ai_lot_messages WHERE conversation_id='${C2}'`)).toBe("true,true");
  });

  it("B4: ambiguous mantém o lote aberto (mensagens novas seguem adiadas); ambiguous→failed fecha UMA vez e abre o próximo sem perda", () => {
    const { lot, out } = toSending(CONV5, 501);
    expect(one(`SELECT public.guest_ai_outbox_resolve('${out}','ambiguous',null)`)).toBe("t");
    expect(one(`SELECT lot_state FROM public.guest_ai_lots WHERE id='${lot}'`)).toBe("in_progress");
    expect(upsert(CONV5, 502, 15)[4]).toBe("true"); // ainda adiada: o envio ambíguo não foi resolvido
    expect(one(`SELECT public.guest_ai_outbox_resolve('${out}','failed',null)`)).toBe("t");
    expect(one(`SELECT lot_state||'|'||close_reason FROM public.guest_ai_lots WHERE id='${lot}'`)).toBe("closed|failed");
    expect(one(`SELECT count(*) FROM public.guest_ai_lots WHERE conversation_id='${CONV5}' AND lot_state<>'closed'`)).toBe("1");
    expect(one(`SELECT public.guest_ai_outbox_resolve('${out}','sent','x')`)).toBe("f");
    expect(one(`SELECT outbox_state FROM public.guest_ai_outbox WHERE id='${out}'`)).toBe("failed");
  });

  it("B4: duas resoluções terminais simultâneas — só uma vence, o lote fecha uma vez e o próximo abre uma vez", async () => {
    const { lot, out } = toSending(CONV6, 601);
    upsert(CONV6, 602, 14);
    const [a, b] = await Promise.all([
      runSession(`SELECT public.guest_ai_outbox_resolve('${out}','sent','e1')`),
      runSession(`SELECT public.guest_ai_outbox_resolve('${out}','failed',null)`),
    ]);
    expect([a.code, b.code]).toEqual([0, 0]);
    expect([a.out, b.out].sort()).toEqual(["f", "t"]);
    expect(one(`SELECT count(*) FROM public.guest_ai_lots WHERE conversation_id='${CONV6}' AND lot_state<>'closed'`)).toBe("1");
    expect(one(`SELECT count(*) FROM public.guest_ai_lots WHERE id='${lot}' AND lot_state='closed'`)).toBe("1");
  });

  it("webhooks simultâneos da mesma conversa: 1 lote, versões 1..N sem lacuna, nenhuma mensagem perdida", async () => {
    const conv = "c0000000-0000-4000-8000-0000000000a1";
    const rs = await Promise.all([1, 2, 3, 4, 5, 6].map((n) => runSession(`SELECT content_version FROM public.guest_ai_lot_upsert('${conv}','${PROP}','${M(700 + n)}', now())`)));
    expect(rs.every((r) => r.code === 0)).toBe(true);
    expect(rs.map((r) => Number(r.out)).sort()).toEqual([1, 2, 3, 4, 5, 6]);
    expect(one(`SELECT count(*) FROM public.guest_ai_lots WHERE conversation_id='${conv}'`)).toBe("1");
    expect(one(`SELECT count(*) FROM public.guest_ai_lot_messages WHERE conversation_id='${conv}'`)).toBe("6");
  });

  it("dois workers reivindicando a mesma versão: só um tem sucesso", async () => {
    const conv = "c0000000-0000-4000-8000-0000000000a2";
    const [lot] = upsert(conv, 801, 0);
    const rs = await Promise.all([1, 2, 3, 4].map(() => runSession(`SELECT count(*) FROM public.guest_ai_attempt_claim('${lot}','${M(801)}',1,'w',120)`)));
    expect(rs.map((r) => r.out).sort()).toEqual(["0", "0", "0", "1"]);
  });

  it("B1: mistura concorrente de upsert, sending, resolução, abort e varredura termina sem deadlock", async () => {
    const jobs: Promise<{ code: number | null; out: string; err: string }>[] = [];
    for (let i = 0; i < 6; i++) {
      const conv = `c0000000-0000-4000-8000-0000000001${String(i).padStart(2, "0")}`;
      const [lot] = upsert(conv, 900 + i * 10, 0);
      const a = claim(lot!, 900 + i * 10, 1).split("|");
      one(`SELECT public.guest_ai_attempt_generating('${a[0]}', ${a[1]})`);
      jobs.push(runSession(`SELECT public.guest_ai_attempt_to_sending('${a[0]}', ${a[1]}, 'r')`));
      jobs.push(runSession(`SELECT content_version FROM public.guest_ai_lot_upsert('${conv}','${PROP}','${M(901 + i * 10)}', now())`));
      jobs.push(runSession(`SELECT public.guest_ai_attempt_abort('${a[0]}', ${a[1]}, true)`));
      jobs.push(runSession(`SELECT public.guest_ai_lot_sweep_expired()`));
    }
    const rs = await Promise.all(jobs);
    expect(rs.filter((r) => /deadlock/i.test(r.err))).toEqual([]);
    expect(rs.every((r) => r.code === 0)).toBe(true);
  }, 60_000);

  it("abort com época antiga ou lease vencido não fecha o lote nem altera a tentativa vigente", () => {
    const conv = "c0000000-0000-4000-8000-0000000000a3";
    const [lot] = upsert(conv, 1001, 0);
    const a = claim(lot!, 1001, 1).split("|");
    expect(one(`SELECT public.guest_ai_attempt_abort('${a[0]}', 99, true)`)).toBe("f");
    psql(`UPDATE public.guest_ai_lot_attempts SET lease_expires_at = now() - interval '1 second' WHERE id='${a[0]}'`);
    expect(one(`SELECT public.guest_ai_attempt_abort('${a[0]}', ${a[1]}, true)`)).toBe("f");
    expect(one(`SELECT lot_state FROM public.guest_ai_lots WHERE id='${lot}'`)).toBe("in_progress");
    expect(one(`SELECT attempt_state FROM public.guest_ai_lot_attempts WHERE id='${a[0]}'`)).toBe("claimed");
  });

  it("B6: mesma conversa com outro imóvel é rejeitada sem alteração parcial; parâmetros nulos também", () => {
    const conv = "c0000000-0000-4000-8000-0000000000a4";
    const [lot] = upsert(conv, 1101, 0);
    const r = as({ kind: "service_role" }, `SELECT * FROM public.guest_ai_lot_upsert('${conv}','${PROP2}','${M(1102)}', now())`);
    expect(r.ok).toBe(false);
    expect(one(`SELECT content_version FROM public.guest_ai_lots WHERE id='${lot}'`)).toBe("1");
    expect(one(`SELECT count(*) FROM public.guest_ai_lot_messages WHERE conversation_id='${conv}'`)).toBe("1");
    for (const args of [`NULL,'${PROP}','${M(1)}',now()`, `'${conv}',NULL,'${M(1)}',now()`, `'${conv}','${PROP}',NULL,now()`, `'${conv}','${PROP}','${M(1)}',NULL`]) {
      expect(as({ kind: "service_role" }, `SELECT * FROM public.guest_ai_lot_upsert(${args})`).ok).toBe(false);
    }
    const U = "'00000000-0000-4000-8000-0000000000f1'";
    const bad = [
      `public.guest_ai_attempt_claim(NULL,${U},1,'w',120)`, `public.guest_ai_attempt_claim(${U},NULL,1,'w',120)`,
      `public.guest_ai_attempt_claim(${U},${U},NULL,'w',120)`, `public.guest_ai_attempt_claim(${U},${U},1,NULL,120)`,
      `public.guest_ai_attempt_claim(${U},${U},1,'  ',120)`, `public.guest_ai_attempt_claim(${U},${U},1,'w',NULL)`,
      `public.guest_ai_attempt_generating(NULL,1)`, `public.guest_ai_attempt_generating(${U},NULL)`,
      `public.guest_ai_attempt_to_sending(NULL,1,'x')`, `public.guest_ai_attempt_to_sending(${U},NULL,'x')`, `public.guest_ai_attempt_to_sending(${U},1,NULL)`,
      `public.guest_ai_outbox_resolve(NULL,'sent',NULL)`, `public.guest_ai_outbox_resolve(${U},NULL,NULL)`, `public.guest_ai_outbox_resolve(${U},'bogus',NULL)`,
      `public.guest_ai_attempt_abort(NULL,1,false)`, `public.guest_ai_attempt_abort(${U},NULL,false)`, `public.guest_ai_attempt_abort(${U},1,NULL)`,
    ];
    const snap = () => one(`SELECT (SELECT count(*) FROM public.guest_ai_lots)||'|'||(SELECT count(*) FROM public.guest_ai_lot_attempts)||'|'||(SELECT count(*) FROM public.guest_ai_outbox)||'|'||(SELECT count(*) FROM public.guest_ai_lot_messages)||'|'||(SELECT coalesce(sum(content_version),0) FROM public.guest_ai_lots)`);
    const before = snap();
    for (const call of bad) expect(as({ kind: "service_role" }, `SELECT ${call}`).ok, call).toBe(false);
    expect(snap()).toBe(before); // nenhuma chamada inválida alterou estado
  });

  it("B6: depois de fechar o lote a conversa continua presa ao mesmo imóvel (rejeita sem alteração parcial)", () => {
    const conv = "c0000000-0000-4000-8000-0000000000a8";
    const { out } = toSending(conv, 1501);
    expect(one(`SELECT public.guest_ai_outbox_resolve('${out}','sent','e')`)).toBe("t");
    expect(one(`SELECT count(*) FROM public.guest_ai_lots WHERE conversation_id='${conv}' AND lot_state<>'closed'`)).toBe("0");
    expect(as({ kind: "service_role" }, `SELECT * FROM public.guest_ai_lot_upsert('${conv}','${PROP2}','${M(1502)}', now())`).ok).toBe(false);
    expect(one(`SELECT count(*) FROM public.guest_ai_lots WHERE conversation_id='${conv}'`)).toBe("1");
    expect(one(`SELECT count(*) FROM public.guest_ai_lot_messages WHERE conversation_id='${conv}'`)).toBe("1");
    expect(upsert(conv, 1503, 60)[3]).toBe("true"); // mesmo imóvel segue normal
  });

  it("B5: nem service_role apaga lote, tentativa, outbox ou mensagem; RLS ligada nas 4 tabelas; funções sem execução pública", () => {
    for (const t of ["guest_ai_lots", "guest_ai_lot_attempts", "guest_ai_outbox", "guest_ai_lot_messages"]) {
      expect(as({ kind: "service_role" }, `DELETE FROM public.${t}`).ok).toBe(false);
      expect(one(`SELECT relrowsecurity FROM pg_class WHERE oid='public.${t}'::regclass`)).toBe("t");
      expect(one(`SELECT has_table_privilege('anon','public.${t}','SELECT')::text||has_table_privilege('authenticated','public.${t}','SELECT')::text`)).toBe("falsefalse");
    }
    expect(one(`SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname LIKE 'guest_ai_%' AND p.prosecdef AND (has_function_privilege('anon',p.oid,'EXECUTE') OR has_function_privilege('authenticated',p.oid,'EXECUTE')) AND p.proname IN ('guest_ai_lot_upsert','guest_ai_attempt_claim','guest_ai_attempt_generating','guest_ai_attempt_to_sending','guest_ai_outbox_resolve','guest_ai_attempt_abort','guest_ai_lot_sweep_expired')`)).toBe("0");
    expect(one(`SELECT count(*) FROM pg_proc p WHERE p.proname IN ('guest_ai_lot_upsert','guest_ai_attempt_claim','guest_ai_attempt_generating','guest_ai_attempt_to_sending','guest_ai_outbox_resolve','guest_ai_attempt_abort','guest_ai_lot_sweep_expired') AND pg_get_userbyid(p.proowner) <> 'postgres'`)).toBe("0");
    expect(one(`SELECT count(*) FROM pg_proc p WHERE p.proname LIKE 'guest_ai_%lot%' AND (p.proconfig IS NULL OR NOT p.proconfig::text LIKE '%search_path%')`)).toBe("0");
  });

  it("claim: mensagem velha (mesma versão) e versão velha (mesma mensagem) perdem; conjunto vigente ganha", () => {
    const conv = "c0000000-0000-4000-8000-0000000000a5";
    const [lot] = upsert(conv, 1201, 0);
    upsert(conv, 1202, 4); // versão 2, newest = 1202
    expect(claim(lot!, 1201, 2)).toBe(""); // mensagem antiga, versão atual
    expect(claim(lot!, 1202, 1)).toBe(""); // mensagem atual, versão antiga
    expect(claim(lot!, 1202, 2)).toMatch(/\|1$/);
  });

  it("sending exige generating e lease válido; segunda intenção para a mesma versão é recusada mesmo com outra tentativa", () => {
    const conv = "c0000000-0000-4000-8000-0000000000a6";
    const [lot] = upsert(conv, 1301, 0);
    const a = claim(lot!, 1301, 1).split("|");
    // ainda `claimed` (sem generating): não pode enviar
    expect(one(`SELECT coalesce(public.guest_ai_attempt_to_sending('${a[0]}', ${a[1]}, 'x')::text,'null')`)).toBe("null");
    expect(one(`SELECT public.guest_ai_attempt_generating('${a[0]}', ${a[1]})`)).toBe("t");
    // lease vencido SEM varredura: não pode enviar
    psql(`UPDATE public.guest_ai_lot_attempts SET lease_expires_at = now() - interval '1 second' WHERE id='${a[0]}'`);
    expect(one(`SELECT coalesce(public.guest_ai_attempt_to_sending('${a[0]}', ${a[1]}, 'x')::text,'null')`)).toBe("null");
    // lease renovado: envia; uma 2ª tentativa da MESMA versão (época 2) nunca cria 2ª intenção
    psql(`UPDATE public.guest_ai_lot_attempts SET lease_expires_at = now() + interval '60 seconds' WHERE id='${a[0]}'`);
    const out = one(`SELECT public.guest_ai_attempt_to_sending('${a[0]}', ${a[1]}, 'resposta')`);
    expect(out).toMatch(/^[0-9a-f-]{36}$/);
    psql(`UPDATE public.guest_ai_lot_attempts SET attempt_state='expired' WHERE id='${a[0]}'; UPDATE public.guest_ai_lots SET lot_state='waiting' WHERE id='${lot}'`);
    const b = claim(lot!, 1301, 1).split("|");
    expect(b[1]).toBe("2");
    one(`SELECT public.guest_ai_attempt_generating('${b[0]}', ${b[1]})`);
    expect(one(`SELECT coalesce(public.guest_ai_attempt_to_sending('${b[0]}', ${b[1]}, 'outra')::text,'null')`)).toBe("null");
    expect(one(`SELECT count(*) FROM public.guest_ai_outbox WHERE lot_id='${lot}'`)).toBe("1");
  });

  it("B1: to_sending (tentativa→lote invertido seria deadlock) concorrente com upsert que segura o lote não trava", async () => {
    const conv = "c0000000-0000-4000-8000-0000000000a7";
    const [lot] = upsert(conv, 1401, 0);
    const a = claim(lot!, 1401, 1).split("|");
    one(`SELECT public.guest_ai_attempt_generating('${a[0]}', ${a[1]})`);
    const holder = runSession(
      `BEGIN; SELECT 1 FROM public.guest_ai_lots WHERE id='${lot}' FOR UPDATE; SELECT pg_sleep(1.2); SELECT content_version FROM public.guest_ai_lot_upsert('${conv}','${PROP}','${M(1402)}', now()); COMMIT;`,
    );
    const sender = runSession(`SELECT pg_sleep(0.4); SELECT coalesce(public.guest_ai_attempt_to_sending('${a[0]}', ${a[1]}, 'r')::text,'null')`);
    const [h, s] = await Promise.all([holder, sender]);
    expect(`${h.err}${s.err}`).not.toMatch(/deadlock/i);
    expect([h.code, s.code]).toEqual([0, 0]);
    expect(s.out.split("\n").pop()).toBe("null"); // a mensagem nova venceu: a tentativa foi fenced
  });

  it("B1: resolve trava lote → tentativa → outbox (com a tentativa presa, a outbox ainda está livre)", async () => {
    const conv = "c0000000-0000-4000-8000-0000000000a9";
    const { att, out } = toSending(conv, 1601);
    const holder = runSession(`BEGIN; SELECT 1 FROM public.guest_ai_lot_attempts WHERE id='${att}' FOR UPDATE; SELECT pg_sleep(6); COMMIT;`);
    await new Promise((r) => setTimeout(r, 300));
    const resolver = runSession(`SELECT public.guest_ai_outbox_resolve('${out}','sent','e')`);
    // sincroniza pelo estado real: só testa a outbox quando o resolve está de fato bloqueado esperando um lock
    let waiting = "0";
    for (let i = 0; i < 40 && waiting !== "1"; i++) {
      await new Promise((r) => setTimeout(r, 100));
      waiting = one(`SELECT count(*) FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE '%guest_ai_outbox_resolve%' AND query NOT LIKE '%pg_stat_activity%'`);
    }
    expect(waiting).toBe("1");
    const p = await runSession(`SELECT 1 FROM public.guest_ai_outbox WHERE id='${out}' FOR UPDATE NOWAIT`);
    const [h, r] = await Promise.all([holder, resolver]);
    expect([h.code, r.code]).toEqual([0, 0]);
    expect(p.err).toBe("");
    expect(p.code).toBe(0);
    expect(r.out.split("\n").pop()).toBe("t");
  });
});
