// RESERVA DE CUSTO DA PASSAGEM ENTRE MODELOS contra PostgreSQL REAL (17.x). Sem binários do PostgreSQL 17 a suíte é pulada.
// Para rodar: `GUEST_AI_PG_BIN=/caminho/do/postgres17/bin npx vitest run <este arquivo>`.
import path from "node:path";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PG_AVAILABLE, startCluster, type PgCluster } from "@/lib/guest-ai/__tests__/pg/pg-cluster";

const REPO = path.resolve(__dirname, "..", "..", "..", "..");
const mig = (f: string) => path.join(REPO, "supabase/migrations", f);
const NEW = mig("20261226174500_guest_ai_reserva_da_passagem.sql");
const FILES = [
  path.join(REPO, "src/lib/guest-ai/__tests__/pg/budget-listing-stub.sql"),
  mig("20261117200000_guest_ai_turns.sql"),
  path.join(__dirname, "pg", "production-like.sql"),
  mig("20261129200000_ai_price_catalog.sql"),
  mig("20261130100000_ai_cost_ledger.sql"),
  mig("20261202180000_assistant_budget_governance.sql"),
];

describe.skipIf(!PG_AVAILABLE)("reserva da passagem · PostgreSQL real", () => {
  let pg: PgCluster;
  let before: PgCluster;
  beforeAll(() => {
    // a nova migration duas vezes: reaplicar não pode ter efeito
    pg = startCluster([...FILES, NEW, NEW], { bin: process.env.GUEST_AI_PG_BIN });
    before = startCluster(FILES, { bin: process.env.GUEST_AI_PG_BIN });
  }, 120_000);
  afterAll(() => {
    pg?.stop();
    before?.stop();
  });

  async function property(tenant: string, limit: number | null = null, c = pg) {
    const id = randomUUID();
    await c.sql(`insert into public.properties (id, owner_id) values ('${id}','${tenant}');
      insert into public.property_listing_raw_data (property_id, owner_id, airbnb_listing_id, airbnb_ai_enabled, ai_daily_cost_limit_usd)
      values ('${id}', '${tenant}', '${id}', true, ${limit ?? "null"})`);
    return id;
  }
  async function conversation(prop: string, c = pg) {
    const id = randomUUID();
    await c.sql(
      `insert into public.property_chat_conversations (id, property_id) values ('${id}','${prop}')`,
    );
    return id;
  }
  async function claim(tenant: string, prop: string, conv: string, daily = 2.5, c = pg) {
    const msg = randomUUID();
    await c.sql(
      `insert into public.property_chat_messages (id, conversation_id, sender_type, role) values ('${msg}','${conv}','guest','user')`,
    );
    const r = JSON.parse(
      await c.sql(
        `select public.guest_ai_claim_turn('${tenant}','${prop}','${conv}','${msg}','airbnb',${daily},1)`,
      ),
    ) as Record<string, string>;
    return { result: r["result"]!, id: r["suggestion_id"]! };
  }
  const reserve = async (
    id: string,
    o: {
      attempt?: number;
      ceiling?: number;
      conv?: number | "null";
      daily?: number;
      role?: string;
    } = {},
  ) => {
    const r = JSON.parse(
      await pg.sql(
        `select public.guest_ai_reserve_handoff('${id}',${o.attempt ?? 1},${o.ceiling ?? 2},${o.conv ?? 4},${o.daily ?? 2.5})`,
        { role: o.role ?? "service_role" },
      ),
    ) as { result: string; reason?: string };
    return r.reason ? `${r.result}:${r.reason}` : r.result;
  };
  const call = async (c: PgCluster, fn: string, payload: Record<string, unknown>) =>
    JSON.parse(
      await c.sql(`select public.${fn}('${JSON.stringify(payload)}'::jsonb)`, {
        role: "service_role",
      }),
    ) as Record<string, string>;
  /** Gasto liquidado no livro, ligado ao turno (US$ 1 por milhão de tokens). */
  async function spend(turnId: string, usd: number, c = pg) {
    const open = await call(c, "ai_cost_open_attempt", {
      ai_call_id: randomUUID(),
      attempt_no: 1,
      origin: "guest_reply.generation",
      route: "lovable-gateway",
      model_id: "m",
      wire: "chat",
      price_input: "1",
      price_output: "1",
      price_keys: {},
      reserved_cost_usd: "0.05",
      turn_id: turnId,
    });
    expect(open["result"]).toBe("opened");
    await call(c, "ai_cost_settle_attempt", {
      attempt_id: open["attempt_id"],
      outcome: "ok",
      consumption: "measured",
      usage_source: "provider",
      input_tokens: Math.round(usd * 1e6),
      output_tokens: 0,
    });
  }
  const finish = (id: string) =>
    pg.sql(
      `update public.guest_ai_turns set state = 'no_suggestion', outcome_kind = 'reply' where id = '${id}'`,
    );
  const listingSpent = async (tenant: string, prop: string, c = pg) =>
    Number(
      await c.sql(
        `select listing_spent from public.guest_ai_budget_state('${tenant}','${prop}',2.5,0.15)`,
      ),
    );

  it("sem passagem o orçamento é idêntico ao de antes", async () => {
    const values: number[] = [];
    for (const c of [before, pg]) {
      const t = randomUUID();
      const p = await property(t, null, c);
      const a = await claim(t, p, await conversation(p, c), 2.5, c);
      await spend(a.id, 0.04, c);
      values.push(await listingSpent(t, p, c));
    }
    expect(values).toEqual([0.19, 0.19]);
  });

  it("autorizada, a geração reserva o que ainda pode gastar; terminada, vale só o gasto real", async () => {
    const t = randomUUID();
    const p = await property(t);
    const a = await claim(t, p, await conversation(p));
    await spend(a.id, 0.04);
    expect(await reserve(a.id)).toBe("granted");
    expect(await listingSpent(t, p)).toBe(2);
    expect(await reserve(a.id)).toBe("granted"); // repetir o pedido não reserva duas vezes
    expect(await listingSpent(t, p)).toBe(2);
    await finish(a.id);
    expect(await listingSpent(t, p)).toBe(0.04);
  });

  it("recusa por conta, conversa, turno e anúncio; geração encerrada ou de outra tentativa não reserva", async () => {
    const t = randomUUID();
    const p = await property(t); // conta com um anúncio: teto de US$ 2,50
    const conv = await conversation(p);
    const a = await claim(t, p, conv);
    expect(await reserve(a.id, { attempt: 2 })).toBe("stale");
    await spend(a.id, 0.6);
    await finish(a.id);
    expect(await reserve(a.id)).toBe("stale");
    const b = await claim(t, p, conv);
    expect(await reserve(b.id)).toBe("refused:account"); // 0,60 + 2 passa de 2,50
    expect(await reserve(b.id, { conv: 2.5, daily: 50 })).toBe("refused:conversation");
    await spend(b.id, 1.5);
    expect(await reserve(b.id, { ceiling: 1.5 })).toBe("refused:turn");

    // anúncio com teto próprio baixo numa conta com folga: vale 3 vezes o teto dele
    const t2 = randomUUID();
    const small = await property(t2, 0.5);
    for (let i = 0; i < 3; i += 1) await property(t2);
    const c = await claim(t2, small, await conversation(small));
    expect(await reserve(c.id)).toBe("refused:listing");
  });

  it("concorrência: duas gerações da mesma conta disputam a folga e só uma passa", async () => {
    const t = randomUUID();
    const p = await property(t); // US$ 2,50 comporta uma reserva de US$ 2
    const turns = [
      await claim(t, p, await conversation(p)),
      await claim(t, p, await conversation(p)),
    ];
    const r = await Promise.all(turns.map((x) => reserve(x.id)));
    expect(r.sort()).toEqual(["granted", "refused:account"]);
  });

  it("reserva em aberto também segura a próxima reivindicação de turno", async () => {
    const t = randomUUID();
    const p = await property(t);
    const a = await claim(t, p, await conversation(p), 2);
    expect(await reserve(a.id, { daily: 2 })).toBe("granted");
    expect((await claim(t, p, await conversation(p), 2)).result).toBe("daily_budget_exceeded");
  });

  it("argumentos fora do limite e papéis sem permissão", async () => {
    const id = randomUUID();
    expect(await reserve(id, { ceiling: 2.01 })).toBe("invalid:arguments");
    expect(await reserve(id, { conv: "null" })).toBe("invalid:arguments");
    expect(await reserve(id)).toBe("stale");
    for (const role of ["anon", "authenticated"])
      await expect(reserve(id, { role })).rejects.toThrow(/permission denied/);
  });
});
