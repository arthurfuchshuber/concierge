// M7.5.69 — mutantes das raias (o teste precisa FALHAR em cada um). Uso: PG_BIN=/usr/lib/postgresql/16/bin node tools/m7569-mutantes.mjs [S-02]
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SQL = "supabase/propostas/004_raias_de_atendimento.sql";
const CODE = "src/lib/turn-dispatch.server.ts";
const SQL_MUTANTS = [
  ["S-01 conversa ocupada fica na fila sem raia viva", "if v_busy and v_alive > 0 then return 'queued'", "if v_busy then return 'queued'"],
  ["S-02 pg_net dado como terminado em 155 s", "interval '300 seconds'", "interval '155 seconds'"],
  ["S-03 ignora a resposta do pg_net", "and not exists (select 1 from net._http_response r where r.id = q.net_request_id)", ""],
  ["S-04 a mais nova não assume a vez", "(payload->>'guestCreatedAt')::timestamptz < v_at", "false"],
  ["S-05 mensagem antiga apaga a nova", "(payload->>'guestCreatedAt')::timestamptz < v_at", "true"],
  ["S-06 a raia atende conversa em atendimento por outra", "continue when not pg_try_advisory_xact_lock(7571, hashtext(c.conversation_id::text));", "perform pg_try_advisory_xact_lock(7571, hashtext(c.conversation_id::text));"],
  ["S-07 limite cheio manda todos ao pg_net", "if v_alive > 0 and exists (select 1 from public.guest_ai_turn_queue where net_started_at is not null) then", "if false then"],
  ["S-08 pedido repetido entra duas vezes", "return 'duplicate';", "null;"],
  ["S-09 retomada repetida entra duas vezes", "payload - 'dispatchedAt' = p_turn - 'dispatchedAt'", "false"],
  ["S-10 a raia atende o que já é da M7.5.68", "where q.net_started_at is null and q.created_at > clock_timestamp() - interval '180 seconds'", "where q.net_started_at is null", "where net_started_at is null and created_at > clock_timestamp() - interval '180 seconds'", "where net_started_at is null"],
  ["S-11 linha vencida barra a retomada", "or (q.net_started_at is null and q.created_at < clock_timestamp() - interval '180 seconds')", ""],
  ["S-12 falha da chamada derruba a raia", "exception when others then", "exception when division_by_zero then"],
  ["S-13 a mesma raia abre duas vezes", "if not pg_try_advisory_lock(7570, p_lane) then return 'already_running'; end if;", "perform pg_try_advisory_lock(7570, p_lane);"],
  ["S-14 a raia ocupada conta como livre", "        perform pg_advisory_unlock(7570, p_lane);    -- deixa", "        -- deixa"],
  ["S-15 a fila não esvazia", "delete from public.guest_ai_turn_queue where id = v_id;", ""],
  ["S-16 fila legível pelo servidor", "revoke all on public.guest_ai_turn_queue from public, anon, authenticated, service_role;", "grant select on public.guest_ai_turn_queue to service_role;"],
  ["S-17 a raia atende conversa que está no pg_net", "where n.conversation_id = q.conversation_id and public.guest_ai_turn_net_live(n)", "where false"],
  ["S-18 retomada é trocada por mensagem", "         and not (payload ?| array['surface', 'credentialResumeOf', 'awaitingTeam'])\n         and (payload", "         and (payload"],
];
const CODE_MUTANTS = [
  ["C-01 raias ligadas sem a chave", '=== "on"', '!== "off"'],
  ["C-02 sem segunda tentativa", ' || (await ask("enqueue_guest_ai_turn"))', ""],
  ["C-03 sem o disparo de sempre", 'return ask("dispatch_guest_ai_turn");', "return false;"],
  ["C-04 resposta vazia conta como aceita", "!error && data !== null && data !== undefined", "!error"],
];
const once = (src, from, to, name) => {
  if (src.split(from).length !== 2) throw new Error(`${name}: trecho não é único`);
  return src.replace(from, () => to);
};
const only = process.argv[2];
const dir = mkdtempSync(join(tmpdir(), "m7569-"));
let alive = 0;
const say = (name, dead) => (console.log(dead ? "morto " : "VIVO  ", name), dead || alive++);
for (const [name, ...pairs] of SQL_MUTANTS) {
  if (only && !name.startsWith(only)) continue;
  let sql = readFileSync(SQL, "utf8");
  for (let i = 0; i < pairs.length; i += 2) sql = once(sql, pairs[i], pairs[i + 1], name);
  const file = join(dir, "mutante.sql");
  writeFileSync(file, sql);
  say(name, spawnSync("npx", ["vitest", "run", "--bail=1", "-c", "vitest.db.config.ts", "supabase/tests/db/m7569-raias.db.test.ts"], { stdio: "ignore", env: { ...process.env, M7569_SQL: file } }).status !== 0);
}
for (const [name, from, to] of CODE_MUTANTS) {
  if (only && !name.startsWith(only)) continue;
  const src = readFileSync(CODE, "utf8");
  try {
    writeFileSync(CODE, once(src, from, to, name));
    say(name, spawnSync("npx", ["vitest", "run", "--bail=1", "src/lib/__tests__/m7569-raias.test.ts"], { stdio: "ignore" }).status !== 0);
  } finally {
    writeFileSync(CODE, src);
  }
}
process.exit(alive ? 1 : 0);
