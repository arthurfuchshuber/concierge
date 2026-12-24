// M7.5.18 — executor de mutantes da migration de lotes (oráculo: o teste de banco real precisa FALHAR em cada mutante).
// Uso: PG_BIN=/usr/lib/postgresql/16/bin node tools/m7518-mutantes.mjs
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const FILE = "supabase/migrations/20261224010000_guest_ai_message_lots.sql";
const base = readFileSync(FILE, "utf8");
const MUTANTS = [
  ["M01 claim sem checar newest_message_id", "where id = p_lot_id and newest_message_id = p_message_id and content_version", "where id = p_lot_id and content_version"],
  ["M02 claim sem checar content_version", "and content_version = p_version and lot_state = 'waiting'", "and lot_state = 'waiting'"],
  ["M03 sending sem checar claim_epoch", "if v_att.claim_epoch <> p_epoch or v_att.attempt_state <> 'generating'", "if v_att.attempt_state <> 'generating'"],
  ["M04 sending sem checar lease", "or v_att.lease_expires_at <= now() then\n    return null;", "then\n    return null;"],
  ["M05 sending sem exigir generating", "or v_att.attempt_state <> 'generating' or", "or"],
  ["M06 outbox sem unicidade por lote/versão", "constraint guest_ai_outbox_one_intent unique (lot_id, content_version)", "constraint guest_ai_outbox_one_intent unique (id)"],
  ["M07 unicidade da outbox inclui a tentativa/epoch", [["constraint guest_ai_outbox_one_intent unique (lot_id, content_version)", "constraint guest_ai_outbox_one_intent unique (lot_id, content_version, attempt_id)"], ["on conflict (lot_id, content_version) do nothing returning id into v_out;", "on conflict do nothing returning id into v_out;"]], null],
  ["M08 ambiguous fecha o lote", "if p_result = 'ambiguous' then return true; end if;", ""],
  ["M09 sent/failed alteráveis", "if v_out.outbox_state in ('sent', 'failed') then return false; end if;", ""],
  ["M10 upsert sem fencing de tentativas", "update public.guest_ai_lot_attempts set attempt_state = 'fenced', updated_at = now()\n    where lot_id = v_lot.id and attempt_state in ('claimed', 'generating');", ""],
  ["M11 claim sem exigir lote waiting", "and content_version = p_version and lot_state = 'waiting';", "and content_version = p_version;"],
  ["M12 sem deduplicação de mensagem", "where m.conversation_id = p_conversation_id and m.message_id = p_message_id;", "where m.conversation_id = p_conversation_id and m.message_id = p_message_id and false;"],
  ["M13 adiadas perdem a 1ª chegada", "deferred_first_at = coalesce(deferred_first_at, p_received_at),", "deferred_first_at = p_received_at,"],
  ["M14 sending trava tentativa antes do lote (ordem invertida)", "  select * into v_lot from public.guest_ai_lots where id = v_lot_id for update;\n  select * into v_att from public.guest_ai_lot_attempts where id = p_attempt_id for update;", "  select * into v_att from public.guest_ai_lot_attempts where id = p_attempt_id for update;\n  select * into v_lot from public.guest_ai_lots where id = v_lot_id for update;"],
  ["M15 anon executa upsert", "grant execute on function public.guest_ai_lot_upsert(uuid, uuid, uuid, timestamptz, boolean) to service_role;", "grant execute on function public.guest_ai_lot_upsert(uuid, uuid, uuid, timestamptz, boolean) to service_role, anon;"],
  ["M16 RLS desligada na outbox", "alter table public.guest_ai_outbox enable row level security;", ""],
  ["M17 sem checagem de imóvel", "h.property_id <> p_property_id) then", "false) then"],
  ["M18 service_role com DELETE", "grant select, insert, update on public.guest_ai_lots,", "grant select, insert, update, delete on public.guest_ai_lots,"],
  ["M19 abort ignora época", "where id = p_attempt_id and claim_epoch = p_epoch and attempt_state in ('claimed', 'generating')\n      and lease_expires_at > now()", "where id = p_attempt_id and attempt_state in ('claimed', 'generating')"],
  ["M20 abort ignora lease", "and attempt_state in ('claimed', 'generating')\n      and lease_expires_at > now()", "and attempt_state in ('claimed', 'generating')"],
  ["M21 resolve trava outbox antes da tentativa", "  perform 1 from public.guest_ai_lot_attempts where id = v_out.attempt_id for update;   -- tentativa antes da outbox\n  select * into v_out from public.guest_ai_outbox where id = p_outbox_id for update;", "  select * into v_out from public.guest_ai_outbox where id = p_outbox_id for update;\n  perform 1 from public.guest_ai_lot_attempts where id = v_out.attempt_id for update;"],
  ["M22 imóvel só checado contra lote aberto", "if exists (select 1 from public.guest_ai_lots h where h.conversation_id = p_conversation_id and h.property_id <> p_property_id) then", "if exists (select 1 from public.guest_ai_lots h where h.conversation_id = p_conversation_id and h.lot_state <> 'closed' and h.property_id <> p_property_id) then"],
  ["M23 claim aceita owner nulo", "or p_owner is null or btrim(p_owner) = '' then", "then"],
  ["M24 abort aceita close_lot nulo", "if p_attempt_id is null or p_epoch is null or p_close_lot is null then", "if p_attempt_id is null or p_epoch is null then"],
  ["M26 S2 da mensagem adiada não é guardado", "values (p_conversation_id, p_message_id, v_lot.id, p_received_at, true, coalesce(p_late_webhook, false));", "values (p_conversation_id, p_message_id, v_lot.id, p_received_at, true, false);"],
  ["M27 S2 da mensagem nova não é guardado", "values (p_conversation_id, p_message_id, v_lot.id, p_received_at, coalesce(p_late_webhook, false));\n  update", "values (p_conversation_id, p_message_id, v_lot.id, p_received_at, false);\n  update"],
  ["M28 S2 do lote novo não é guardado", "values (p_conversation_id, p_message_id, v_lot.id, p_received_at, coalesce(p_late_webhook, false));\n    return query", "values (p_conversation_id, p_message_id, v_lot.id, p_received_at, false);\n    return query"],
  ["M25 to_sending aceita texto nulo", "if p_attempt_id is null or p_epoch is null or p_reply_text is null then", "if p_attempt_id is null or p_epoch is null then"],
];
const dir = mkdtempSync(join(tmpdir(), "m7518-mut-"));
let survived = 0;
for (const [name, from, to] of MUTANTS) {
  const pairs = Array.isArray(from) ? from : [[from, to]];
  let mutated = base;
  let missing = false;
  for (const [a, b] of pairs) {
    if (!mutated.includes(a)) missing = true;
    mutated = mutated.replace(a, b);
  }
  if (missing) { console.log(`${name}: TRECHO NÃO ENCONTRADO`); survived++; continue; }
  const f = join(dir, "mut.sql");
  writeFileSync(f, mutated);
  const r = spawnSync("npx", ["vitest", "run", "-c", "vitest.db.config.ts", "supabase/tests/db/m7518-lotes-mensagens.db.test.ts"], {
    encoding: "utf8", env: { ...process.env, M7518_MIGRATION: f }, timeout: 180000,
  });
  const killed = r.status !== 0;
  if (!killed) survived++;
  console.log(`${name}: ${killed ? "MORTO" : "SOBREVIVEU"}`);
}
console.log(`\n${MUTANTS.length - survived}/${MUTANTS.length} mortos`);
process.exit(survived ? 1 : 0);
