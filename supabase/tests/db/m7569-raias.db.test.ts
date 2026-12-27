/**
 * M7.5.69: raias de atendimento em banco efêmero, com a proposta inteira (NÃO aplicada em produção). pg_net, http e
 * pg_cron não existem na CI: aqui são imitados o bastante para exercer as decisões da fila. A prova com os três reais, no
 * PostgreSQL 17, foi feita à parte.
 */
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { as, psql, startDb, stopDb } from "./harness";

// M7569_SQL: usado só pelo executor de mutantes (tools/m7569-mutantes.mjs).
const SQL = readFileSync(process.env.M7569_SQL ?? join(process.cwd(), "supabase/propostas/004_raias_de_atendimento.sql"), "utf8")
  .replace(/^create extension.*$/m, "")
  .replace("interval '55 seconds'", "interval '3 seconds'");
const FAKES = `
create schema if not exists extensions; create schema if not exists net; create schema if not exists vault; create schema if not exists cron;
create table vault.decrypted_secrets(name text, decrypted_secret text); insert into vault.decrypted_secrets values ('cron_secret', 's');
create table net._http_response(id bigint primary key);
create table public.t_net(id bigint generated always as identity primary key, turn jsonb);
create table public.t_http(id bigint generated always as identity primary key, body jsonb, at timestamptz default clock_timestamp());
create function public.dispatch_guest_ai_turn(p_turn jsonb) returns bigint language sql as $$ insert into public.t_net(turn) values (p_turn) returning id $$;
create type extensions.http_header as (field text, value text);
create function extensions.http_header(a text, b text) returns extensions.http_header language sql as $$ select row(a, b)::extensions.http_header $$;
create type extensions.http_request as (method text, uri text, headers extensions.http_header[], content_type text, content text);
create type extensions.http_response as (status int);
create function extensions.http_set_curlopt(a text, b text) returns boolean language sql as $$ select true $$;
create function extensions.http(r extensions.http_request) returns extensions.http_response language plpgsql as $$
begin
  insert into public.t_http(body) values (r.content::jsonb);
  perform pg_sleep(coalesce(((r.content::jsonb)->>'demora')::numeric, 0));
  if (r.content::jsonb) ? 'erro' then raise exception 'conexão caiu'; end if;
  return row(200)::extensions.http_response;
end $$;
create table cron.job(jobid bigserial, jobname text, schedule text, command text);
create function cron.schedule(a text, b text, c text) returns bigint language sql as $$ insert into cron.job(jobname, schedule, command) values (a, b, c) returning jobid $$;`;

const C = (n: number) => `c0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const turn = (conv: number, msg: number, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ convId: C(conv), guestMessageId: `m${msg}`, guestCreatedAt: new Date(Date.UTC(2026, 11, 27, 0, 0, msg)).toISOString(), ...extra });
const enqueue = (t: string) => psql(`select public.enqueue_guest_ai_turn('${t}')`);
const queue = () => psql("select payload->>'guestMessageId' from public.guest_ai_turn_queue order by id").split("\n").filter(Boolean);
const viaNet = () => psql("select turn->>'guestMessageId' from public.t_net order by id").split("\n").filter(Boolean);
const sent = () => psql("select body->>'guestMessageId' from public.t_http order by id").split("\n").filter(Boolean);
const until = async (sql: string, want: string) => {
  for (let i = 0; i < 100; i++) {
    if (psql(sql) === want) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`não chegou a ${want}: ${sql}`);
};
const bin = `${process.env.PG_BIN ?? "/usr/lib/postgresql/16/bin"}/psql`;
const cmd = process.getuid?.() === 0 ? ["runuser", "-u", "postgres", "--", bin] : [bin];
/** Raia de verdade, em conexão própria. */
const lane = (n: number) =>
  new Promise<string>((ok, no) => {
    const p = spawn(cmd[0]!, [...cmd.slice(1), "-h", psql("show unix_socket_directories"), "-p", psql("show port"), "-U", "postgres", "-d", "postgres", "-XqAt", "-v", "ON_ERROR_STOP=1", "-c", `select public.guest_ai_turn_lane(${n})`]);
    let out = "";
    let err = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("close", (code) => (code === 0 ? ok(out.trim()) : no(new Error(err))));
  });
const idle = (n: number) => until("select count(*) from pg_locks where locktype = 'advisory' and classid = 7570", String(n));

beforeAll(() => {
  startDb("SELECT 1;");
  psql(FAKES + SQL);
}, 120_000);
afterAll(() => stopDb());
beforeEach(() => void psql("truncate public.guest_ai_turn_queue, public.t_net, public.t_http, net._http_response restart identity"));

describe("raias de atendimento", () => {
  it("raia livre: o turno sai por ela, uma vez, e a fila fica vazia", async () => {
    const l = lane(1);
    await idle(1);
    expect(enqueue(turn(1, 1))).toBe("lane");
    expect(await l).toBe("200");
    expect([sent(), viaNet(), queue()]).toEqual([["m1"], [], []]);
  });

  it("limite cheio: uma vaga no pg_net; o seguinte espera a primeira raia que vagar", async () => {
    const l = lane(1);
    await idle(1);
    expect(enqueue(turn(1, 1, { demora: 1 }))).toBe("lane");
    await until("select count(*) from public.t_http", "0").then(() => idle(0));
    expect(enqueue(turn(2, 2))).toBe("pg_net");
    expect(enqueue(turn(3, 3))).toBe("waiting");
    expect(viaNet()).toEqual(["m2"]);
    await l;
    expect(await lane(1)).toBe("200");
    expect(sent()).toEqual(["m1", "m3"]);
  });

  it("mesma conversa em atendimento: espera, e a mais nova assume a vez da que não começou", async () => {
    const l = lane(1);
    await idle(1);
    enqueue(turn(1, 1, { demora: 1.5 }));
    await idle(0);
    const other = lane(2);
    await idle(1);
    expect([enqueue(turn(1, 2)), enqueue(turn(1, 3))]).toEqual(["queued", "queued"]);
    expect(queue()).toEqual(["m1", "m3"]);
    await Promise.all([l, other]);
    expect(sent()).toEqual(["m1", "m3"]);
    // a outra raia estava livre e mesmo assim só a pegou depois de o primeiro turno (1,5 s) acabar
    expect(psql("select extract(epoch from max(at) - min(at)) >= 1.4 from public.t_http")).toBe("t");
  });

  it("mensagem antiga que chega depois não apaga a nova; retomada nunca é trocada", async () => {
    const l = lane(1);
    await idle(1);
    enqueue(turn(1, 1, { demora: 1 }));
    await idle(0);
    enqueue(turn(1, 5, { credentialResumeOf: C(9) }));
    enqueue(turn(1, 9));
    enqueue(turn(1, 3));
    expect(queue()).toEqual(["m1", "m5", "m9", "m3"]);
    await l;
  });

  it("o mesmo pedido repetido não entra duas vezes; retomada repetida também não", async () => {
    const l = lane(1);
    await idle(1);
    enqueue(turn(1, 1, { demora: 1, dispatchedAt: "1" }));
    await idle(0);
    expect(enqueue(turn(1, 1, { demora: 1, dispatchedAt: "2" }))).toBe("duplicate");
    const guide = (at: string) => JSON.stringify({ surface: "guide_chat", conversationId: C(4), messageId: "g", dispatchedAt: at });
    enqueue(guide("1"));
    expect(enqueue(guide("2"))).toBe("duplicate");
    await l;
  });

  it("raias paradas: tudo sai pelo pg_net, mesmo com a conversa ocupada por ele", () => {
    expect([enqueue(turn(1, 1)), enqueue(turn(1, 2)), enqueue(turn(2, 3))]).toEqual(["pg_net", "pg_net", "pg_net"]);
    expect(viaNet()).toEqual(["m1", "m2", "m3"]);
  });

  it("quem diz que o pg_net acabou é a resposta: 200 s depois ainda vale; sem resposta, desiste em 300 s", async () => {
    enqueue(turn(1, 1));
    psql("update public.guest_ai_turn_queue set net_started_at = clock_timestamp() - interval '200 seconds'");
    const l = lane(1);
    await idle(1);
    expect(enqueue(turn(1, 2))).toBe("queued");
    await new Promise((r) => setTimeout(r, 600));
    expect(sent()).toEqual([]);
    psql("insert into net._http_response values (1)");
    await l;
    expect(sent()).toEqual(["m2"]);
    psql("truncate public.guest_ai_turn_queue, public.t_net, public.t_http, net._http_response restart identity");
    enqueue(turn(1, 1));
    psql("update public.guest_ai_turn_queue set net_started_at = clock_timestamp() - interval '301 seconds'");
    const l2 = lane(1);
    await idle(1);
    expect(enqueue(turn(1, 2))).toBe("lane");
    await l2;
  });

  it("espera de mais de 180 s sai da fila, e a retomada da mesma mensagem entra de novo", async () => {
    psql(`insert into public.guest_ai_turn_queue(conversation_id, payload, created_at) values ('${C(1)}', '${turn(1, 1)}', clock_timestamp() - interval '181 seconds')`);
    const l = lane(1);
    await idle(1);
    await new Promise((r) => setTimeout(r, 600));
    expect(sent()).toEqual([]); // a raia não a atende: a vez é da M7.5.68
    expect(enqueue(turn(1, 1))).toBe("lane");
    await l;
    expect(sent()).toEqual(["m1"]);
  });

  it("chamada que falha não derruba a raia nem prende a conversa", async () => {
    const l = lane(1);
    await idle(1);
    enqueue(turn(1, 1, { erro: 1 }));
    expect(await l).toBe("no_response");
    expect(queue()).toEqual([]);
  });

  it("a mesma raia não abre duas vezes, e sem turno ela termina sozinha", async () => {
    const l = lane(1);
    await idle(1);
    expect(await lane(1)).toBe("already_running");
    expect(await l).toBe("idle");
  });

  it("só o servidor enfileira; ninguém lê a fila nem abre raia", () => {
    const t = turn(1, 1);
    expect(as({ kind: "service_role" }, `select public.enqueue_guest_ai_turn('${t}')`).ok).toBe(true);
    for (const kind of ["service_role", "anon"] as const) {
      expect(as({ kind }, "select * from public.guest_ai_turn_queue").ok).toBe(false);
      expect(as({ kind }, "select public.guest_ai_turn_lane(1)").ok).toBe(false);
    }
    expect(as({ kind: "anon" }, `select public.enqueue_guest_ai_turn('${t}')`).ok).toBe(false);
  });

  it("três raias agendadas, com prazo próprio acima do teto do banco", () => {
    expect(psql("select count(*) from cron.job where command like 'set statement_timeout = ''215s''; select public.guest_ai_turn_lane(%'")).toBe("3");
  });
});
