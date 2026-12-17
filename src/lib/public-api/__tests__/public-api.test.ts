/**
 * API DE LEITURA v1 (17/12/2026). Regra do titular: "leitura sobre aquilo que tem permissão para visualizar e
 * ler, e mais nada". Estes testes travam: identidade por chave, escopo, corte por conta e por imóvel, nenhum
 * dado de acesso, valores só com permissão e nenhuma escrita.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const audit = vi.hoisted(() => ({ write: vi.fn(async () => true) }));
vi.mock("@/lib/audit-log.server", () => ({ writeAuditLog: audit.write }));
const blocks = vi.hoisted(() => ({
  mode: "full" as "full" | "light",
  create: vi.fn(async (_i: Record<string, unknown>) => ({ id: "r2", merged: false, ariQueued: true })),
  update: vi.fn(async (i: Record<string, unknown>) => ({ id: String(i["id"]), merged: false, ariQueued: true })),
  remove: vi.fn(async (_i: Record<string, unknown>) => ({ ariQueued: true })),
}));
vi.mock("@/lib/manual-blocks.server", () => ({ createManualBlock: blocks.create, updateManualBlock: blocks.update, removeManualBlock: blocks.remove }));
vi.mock("@/lib/channex-mode.server", () => ({ getAccountMode: async () => ({ mode: blocks.mode }) }));

import { __resetPublicRateForTests } from "@/lib/public-rate-limit.server";
import { API_FAILED_AUTH_PER_IP, API_RATE_PER_KEY, authenticateApiRequest, type ApiDb } from "../auth.server";
import { apiHandlers, apiReadHandlers } from "../handler.server";
import { createBlock, noteField, readBlocks, removeBlock, updateBlock } from "../write.server";
import { bearerApiKey, generateApiKey, hashApiKey, isWellFormedApiKey, visiblePrefix } from "../key-format";
import {
  FORBIDDEN_PROPERTY_COLUMNS,
  PROPERTY_COLUMNS,
  RESERVATION_COLUMNS,
  cleaningStatusOf,
  guestFirstName,
  projectReservation,
} from "../projections";
import { readCalendar, readCleanings, readProperties, readReservations } from "../read.server";
import { normalizeScopes } from "../scopes";

type Row = Record<string, unknown>;

/** Banco em memória que aplica de verdade os filtros usados pelas leituras. */
function fakeDb(tables: Record<string, Row[]>) {
  const writes: string[] = [];
  const db: ApiDb = {
    from(table: string) {
      let rows = [...(tables[table] ?? [])];
      let columns: string[] | null = null;
      const pick = (r: Row) => (columns ? Object.fromEntries(columns.map((c) => [c, r[c]])) : r);
      const q: Record<string, unknown> = {
        select(cols: string) {
          columns = cols.split(",").map((c) => c.trim());
          return q;
        },
        eq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] === v)), q),
        in: (c: string, vs: unknown[]) => ((rows = rows.filter((r) => vs.includes(r[c]))), q),
        is: (c: string, v: unknown) => ((rows = rows.filter((r) => (r[c] ?? null) === v)), q),
        lt: (c: string, v: string) => ((rows = rows.filter((r) => String(r[c]) < v)), q),
        gt: (c: string, v: string) => ((rows = rows.filter((r) => String(r[c]) > v)), q),
        lte: (c: string, v: string) => ((rows = rows.filter((r) => String(r[c]) <= v)), q),
        gte: (c: string, v: string) => ((rows = rows.filter((r) => String(r[c]) >= v)), q),
        order: () => q,
        range: async (a: number, b: number) => ({ data: rows.slice(a, b + 1).map(pick), error: null }),
        maybeSingle: async () => ({ data: rows[0] ? pick(rows[0]) : null, error: null }),
        update: () => {
          writes.push(table);
          return { eq: async () => ({ error: null }) };
        },
      };
      return q;
    },
  };
  return { db, writes };
}

const OWNER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const P1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const P2 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
const P_OTHER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const P_ARCHIVED = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa9";

async function seed(key: string, patch: Row = {}) {
  return fakeDb({
    account_api_keys: [
      {
        id: "key-1",
        owner_id: OWNER,
        key_hash: await hashApiKey(key),
        scopes: ["properties:read", "reservations:read", "calendar:read", "cleanings:read"],
        property_ids: null,
        expires_at: null,
        revoked_at: null,
        last_used_at: null,
        ...patch,
      },
    ],
    properties: [
      { id: P1, owner_id: OWNER, name: "Studio 101", city: "Foz", archived_at: null, lock_code: "1234", wifi_password: "segredo", gate_code: "9" },
      { id: P2, owner_id: OWNER, name: "Studio 102", city: "Foz", archived_at: null, lock_code: "5678" },
      { id: P_ARCHIVED, owner_id: OWNER, name: "Antigo", archived_at: "2026-01-01T00:00:00Z" },
      { id: P_OTHER, owner_id: OTHER, name: "De outra conta", archived_at: null, lock_code: "0000" },
    ],
    property_reservations: [
      {
        id: "r1", property_id: P1, source: "channex", status: "confirmed", checkin_date: "2026-12-10", checkout_date: "2026-12-13",
        ota_name: "AirBNB", occupancy: { adults: 2, children: 1, infants: 0 },
        guest_contacts: { code: "HMABC12345", names: ["Maria Souza Lima"], phones: ["+5545999990000"], emails: ["m@x.com"] },
        amount: 900, currency: "BRL", net_total: 700, cleaning_fee: 120, ota_commission: 80,
      },
      { id: "r2", property_id: P2, source: "manual", status: "blocked", checkin_date: "2026-12-11", checkout_date: "2026-12-12", guest_contacts: {} },
      { id: "r3", property_id: P_OTHER, source: "channex", status: "confirmed", checkin_date: "2026-12-10", checkout_date: "2026-12-12", guest_contacts: { names: ["Alheio"] } },
      { id: "r4", property_id: P2, source: "channex", status: "confirmed", checkin_date: "2026-12-09", checkout_date: "2026-12-11", guest_contacts: { names: ["Ana"] } },
    ],
    guest_arrival_status: [
      { id: "c1", property_id: P1, reservation_id: "r1", kind: "checkout", status: "done", concluded_at: "2026-12-13T15:00:00Z", cleaning_type: "normal", cleaning_price_cents: 15000, manual: false },
      { id: "c4", property_id: P2, reservation_id: "r4", kind: "checkin", status: "no_show", manual: false },
    ],
    service_providers: [],
  });
}

const req = (key: string | null, path = "/api/public/v1/properties", ip = "1.1.1.1") =>
  new Request(`https://x${path}`, { headers: { ...(key ? { Authorization: `Bearer ${key}` } : {}), "cf-connecting-ip": ip } });

beforeEach(() => {
  __resetPublicRateForTests();
  audit.write.mockClear();
  blocks.mode = "full";
  blocks.create.mockClear();
  blocks.update.mockClear();
  blocks.remove.mockClear();
});

describe("formato da chave", () => {
  it("gera chave única, bem formada, e o banco só precisa do resumo", async () => {
    const a = generateApiKey();
    const b = generateApiKey();
    expect(a).not.toBe(b);
    expect(isWellFormedApiKey(a)).toBe(true);
    expect(await hashApiKey(a)).toMatch(/^[a-f0-9]{64}$/);
    expect(await hashApiKey(a)).toBe(await hashApiKey(a));
    expect(await hashApiKey(a)).not.toContain(a.slice(9));
    expect(visiblePrefix(a).length).toBeLessThan(20);
  });

  it("aceita a chave nos formatos que as ferramentas mandam, e só chave bem formada", () => {
    const k = generateApiKey();
    for (const ok of [`Bearer ${k}`, `bearer   ${k}`, k, `  ${k}  `, `Bearer "${k}"`, `'${k}'`]) expect(bearerApiKey(ok)).toBe(k);
    expect(bearerApiKey(null, k)).toBe(k);
    expect(bearerApiKey("", ` "${k}" `)).toBe(k);
    for (const bad of [null, "", `Basic ${k}`, "Bearer abc", "Bearer cia_live_xyz", `Bearer ${k}0`, k.slice(0, 15), `Bearer ${k} extra`]) {
      expect(bearerApiKey(bad)).toBeNull();
    }
    // Cabeçalho Authorization presente e errado nunca cai para o X-API-Key.
    expect(bearerApiKey("Bearer errada", k)).toBeNull();
    expect(bearerApiKey(null, "cia_live_a1e01f")).toBeNull();
  });

  it("X-API-Key identifica a chave como o Bearer", async () => {
    const key = generateApiKey();
    const { db } = await seed(key);
    const res = await authenticateApiRequest(new Request("https://x/api/public/v1/properties", { headers: { "X-API-Key": key } }), "properties:read", db);
    expect(res.ok && res.caller.ownerId).toBe(OWNER);
  });

  it("escopo desconhecido nunca vira permissão", () => {
    expect(normalizeScopes(["finance:read", "admin:*", "properties:write", "properties:read", "properties:read"])).toEqual(["properties:read", "finance:read"]);
  });
});

describe("identidade e escopo", () => {
  it("sem chave, chave errada, revogada e vencida respondem o MESMO 401", async () => {
    const key = generateApiKey();
    const bodies = new Set<string>();
    const cases: Array<[Row, string | null]> = [
      [{}, null],
      [{}, generateApiKey()],
      [{ revoked_at: "2026-12-01T00:00:00Z" }, key],
      [{ expires_at: "2026-12-01T00:00:00Z" }, key],
    ];
    for (const [patch, sent] of cases) {
      const { db } = await seed(key, patch);
      const res = await authenticateApiRequest(req(sent), "properties:read", db, Date.parse("2026-12-17T12:00:00Z"));
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.response.status).toBe(401);
        bodies.add(await res.response.text());
      }
    }
    expect(bodies.size).toBe(1);
  });

  it("chave válida sem o escopo pedido recebe 403 e nada é lido", async () => {
    const key = generateApiKey();
    const { db } = await seed(key, { scopes: ["calendar:read"] });
    const res = await authenticateApiRequest(req(key), "reservations:read", db);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.response.status).toBe(403);
    expect(audit.write).toHaveBeenCalledWith("public-api", expect.objectContaining({ action: "api.read.denied" }));
  });

  it("a conta vem da chave e o uso é registrado sem a chave", async () => {
    const key = generateApiKey();
    const { db, writes } = await seed(key);
    const res = await authenticateApiRequest(req(key), "properties:read", db);
    expect(res.ok && res.caller.ownerId).toBe(OWNER);
    expect(writes).toEqual(["account_api_keys"]);
    expect(JSON.stringify(audit.write.mock.calls)).not.toContain(key);
  });

  it("limita chamadas por chave e tentativas erradas por IP", async () => {
    const key = generateApiKey();
    const { db } = await seed(key);
    let last = 200;
    for (let i = 0; i <= API_RATE_PER_KEY; i += 1) {
      const r = await authenticateApiRequest(req(key), "properties:read", db);
      last = r.ok ? 200 : r.response.status;
    }
    expect(last).toBe(429);
    for (let i = 0; i <= API_FAILED_AUTH_PER_IP; i += 1) {
      const r = await authenticateApiRequest(req(generateApiKey(), "/api/public/v1/properties", "9.9.9.9"), "properties:read", db);
      last = r.ok ? 200 : r.response.status;
    }
    expect(last).toBe(429);
  });
});

describe("rotas: só o que a chave pode ver", () => {
  const call = async (db: ApiDb, scope: Parameters<typeof apiReadHandlers>[0], read: Parameters<typeof apiReadHandlers>[1], key: string, path: string) =>
    apiReadHandlers(scope, read, async () => db).GET({ request: req(key, path) });

  it("lista só imóveis ativos da própria conta, sem nenhum dado de acesso", async () => {
    const key = generateApiKey();
    const { db } = await seed(key);
    const res = await call(db, "properties:read", async ({ db: d, propertyIds }) => ({ data: await readProperties(d, propertyIds) }), key, "/api/public/v1/properties");
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toContain("no-store");
    const text = await res.text();
    const ids = (JSON.parse(text) as { data: Array<{ id: string }> }).data.map((p) => p.id);
    expect(ids.sort()).toEqual([P1, P2]);
    for (const secret of ["1234", "5678", "0000", "segredo", "lock_code", "wifi_password", "gate_code"]) expect(text).not.toContain(secret);
  });

  it("chave restrita a um imóvel não enxerga os outros, nem pedindo pelo id", async () => {
    const key = generateApiKey();
    const { db } = await seed(key, { property_ids: [P1, P_OTHER] });
    const read = async ({ db: d, propertyIds }: { db: ApiDb; propertyIds: string[] }) => ({ data: await readProperties(d, propertyIds) });
    const all = await call(db, "properties:read", read, key, "/api/public/v1/properties");
    expect(((await all.json()) as { data: Array<{ id: string }> }).data.map((p) => p.id)).toEqual([P1]);
    const statuses = [];
    for (const id of [P2, P_OTHER, P_ARCHIVED, "cccccccc-cccc-4ccc-8ccc-cccccccccccc"]) {
      const res = await call(db, "properties:read", read, key, `/api/public/v1/properties?property_id=${id}`);
      statuses.push(`${res.status}:${await res.text()}`);
    }
    expect(new Set(statuses).size).toBe(1);
    expect(statuses[0]).toMatch(/^403:/);
  });

  it("lista vazia de imóveis na chave significa nenhum imóvel", async () => {
    const key = generateApiKey();
    const { db } = await seed(key, { property_ids: [] });
    const res = await call(db, "properties:read", async ({ db: d, propertyIds }) => ({ data: await readProperties(d, propertyIds) }), key, "/api/public/v1/properties");
    expect(await res.json()).toEqual({ data: [] });
  });

  it("recusa qualquer método de escrita", async () => {
    const h = apiReadHandlers("properties:read", async () => ({}), async () => fakeDb({}).db);
    for (const m of ["POST", "PUT", "PATCH", "DELETE"] as const) {
      const res = await h[m]({ request: new Request("https://x/api/public/v1/properties", { method: m }) } as never);
      expect(res.status).toBe(405);
    }
  });

  it("parâmetro inválido responde 400", async () => {
    const key = generateApiKey();
    const { db } = await seed(key);
    const res = await call(db, "properties:read", async () => ({}), key, "/api/public/v1/properties?property_id=1%20or%201=1");
    expect(res.status).toBe(400);
  });
});

describe("leituras", () => {
  it("reservas: valores só com a permissão de valores; contato do hóspede nunca sai", async () => {
    const { db } = await seed(generateApiKey());
    const q = { status: "confirmed" as const, from: null, to: null, limit: 50, offset: 0 };
    const semValores = JSON.stringify(await readReservations(db, [P1, P2], q, false));
    expect(semValores).toContain("HMABC12345");
    expect(semValores).toContain('"guest_first_name":"Maria"');
    for (const hidden of ["financial", "900", "700", "Souza", "+5545999990000", "m@x.com", "Alheio"]) expect(semValores).not.toContain(hidden);
    const comValores = await readReservations(db, [P1], q, true);
    expect(comValores.data[0]).toMatchObject({ financial: { total_amount: 900, net_payout_total: 700, currency: "BRL" } });
    expect(RESERVATION_COLUMNS).not.toMatch(/amount|net_total|raw_payload|ota_reservation/);
  });

  it("reservas: bloqueio manual não é reserva e a paginação avisa quando há mais", async () => {
    const { db } = await seed(generateApiKey());
    const page = await readReservations(db, [P1, P2], { status: "confirmed", from: null, to: null, limit: 1, offset: 0 }, false);
    expect(page.data).toHaveLength(1);
    expect(page.hasMore).toBe(true);
    const all = await readReservations(db, [P1, P2], { status: "all", from: null, to: null, limit: 100, offset: 0 }, false);
    expect(all.data.map((r) => r.id).sort()).toEqual(["r1", "r4"]);
  });

  it("calendário: só períodos, sem nome nem código", async () => {
    const { db } = await seed(generateApiKey());
    const cal = await readCalendar(db, [P1, P2], { start: "2026-12-01", end: "2026-12-31" });
    expect(cal.find((c) => c.property_id === P1)?.periods).toEqual([{ start: "2026-12-10", end: "2026-12-13", type: "reserved" }]);
    expect(cal.find((c) => c.property_id === P2)?.periods.map((p) => p.type).sort()).toEqual(["blocked", "reserved"]);
    expect(JSON.stringify(cal)).not.toMatch(/Maria|HMABC|Ana/);
  });

  it("limpezas: não compareceu fica de fora e o valor do prestador só sai com permissão", async () => {
    const { db } = await seed(generateApiKey());
    const caller = { keyId: "key-1", ownerId: OWNER, scopes: [], propertyIds: null };
    const q = { from: "2026-12-01", to: "2026-12-31", status: null };
    const sem = await readCleanings(db, caller, [P1, P2], q, false);
    expect(sem.map((c) => c.reservation_id)).toEqual(["r1"]);
    expect(sem[0]).toMatchObject({ status: "done", cleaning_type: "normal", date: "2026-12-13" });
    expect(JSON.stringify(sem)).not.toMatch(/financial|150/);
    const com = await readCleanings(db, caller, [P1], q, true);
    expect(com[0]).toMatchObject({ financial: { provider_price: 150 } });
  });

  it("situação da limpeza segue a Fila de Limpeza", () => {
    expect(cleaningStatusOf(null)).toBe("scheduled");
    expect(cleaningStatusOf({ concluded_at: null })).toBe("pending");
    expect(cleaningStatusOf({ concluded_at: "x", cleaning_type: "completa" })).toBe("done");
    expect(cleaningStatusOf({ concluded_at: "x", cleaning_type: null })).toBe("not_performed");
  });

  it("projeções toleram dados incompletos", () => {
    expect(guestFirstName(null)).toBeNull();
    expect(guestFirstName({ names: [] })).toBeNull();
    expect(projectReservation({ id: "x", property_id: "p", status: "cancelled_duplicate" }, { finance: false })).toMatchObject({ status: "cancelled", guests: { total: 0 }, nights: null });
  });
});

describe("escrita: bloqueios do calendário", () => {
  const WRITE = ["calendar:read", "calendar:write"];
  const routes = (db: ApiDb) => ({
    list: apiHandlers(
      {
        GET: { scope: "calendar:read", run: async ({ db: d, propertyIds }) => ({ data: await readBlocks(d, propertyIds, { start: "2026-12-01", end: "2026-12-31" }) }) },
        POST: {
          scope: "calendar:write",
          status: 201,
          run: async ({ db: d, caller, propertyIds, body }) => ({
            data: await createBlock(d, caller, propertyIds, { propertyId: String(body["property_id"]), start: String(body["start"]), end: String(body["end"]), note: noteField(body["note"]) }),
          }),
        },
      },
      async () => db,
    ),
    item: apiHandlers(
      {
        PATCH: { scope: "calendar:write", run: async ({ db: d, caller, propertyIds, body, pathParams }) => ({ data: await updateBlock(d, caller, propertyIds, pathParams["id"]!, { end: String(body["end"]) }) }) },
        DELETE: { scope: "calendar:write", run: async ({ db: d, caller, propertyIds, pathParams }) => ({ data: await removeBlock(d, caller, propertyIds, pathParams["id"]!) }) },
      },
      async () => db,
    ),
  });
  const send = (key: string, method: string, body?: unknown) =>
    new Request("https://x/api/public/v1/blocks", {
      method,
      headers: { Authorization: `Bearer ${key}`, "cf-connecting-ip": "1.1.1.1" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

  it("chave só de leitura não bloqueia, não altera e não libera", async () => {
    const key = generateApiKey();
    const { db } = await seed(key);
    const r = routes(db);
    expect((await r.list.POST({ request: send(key, "POST", { property_id: P1, start: "2026-12-20", end: "2026-12-22" }) })).status).toBe(403);
    expect((await r.item.PATCH({ request: send(key, "PATCH", { end: "2026-12-14" }), params: { id: "r2" } })).status).toBe(403);
    expect((await r.item.DELETE({ request: send(key, "DELETE"), params: { id: "r2" } })).status).toBe(403);
    expect(blocks.create).not.toHaveBeenCalled();
    expect(blocks.update).not.toHaveBeenCalled();
    expect(blocks.remove).not.toHaveBeenCalled();
    expect(audit.write).toHaveBeenCalledWith("public-api", expect.objectContaining({ action: "api.write.denied" }));
  });

  it("cria o bloqueio pela mesma função da tela, na conta da chave, e registra quem fez", async () => {
    const key = generateApiKey();
    const { db } = await seed(key, { scopes: WRITE });
    const res = await routes(db).list.POST({ request: send(key, "POST", { property_id: P2, start: "2026-12-11", end: "2026-12-12", note: "Reforma" }) });
    expect(res.status).toBe(201);
    expect(res.headers.get("Cache-Control")).toContain("no-store");
    expect(blocks.create).toHaveBeenCalledWith({ propertyId: P2, from: "2026-12-11", to: "2026-12-12", note: "Reforma", userId: OWNER, push: false });
    expect(((await res.json()) as { data: { id: string; property_id: string } }).data).toMatchObject({ id: "r2", property_id: P2, start: "2026-12-11", end: "2026-12-12" });
    expect(audit.write).toHaveBeenCalledWith(
      "public-api",
      expect.objectContaining({ action: "manual_block_create", user_id: OWNER, metadata: expect.objectContaining({ via: "api_key", key_id: "key-1" }) }),
    );
    expect(JSON.stringify(audit.write.mock.calls)).not.toContain(key);
  });

  it("imóvel de outra conta, arquivado ou fora da chave nunca é bloqueado", async () => {
    const key = generateApiKey();
    const { db } = await seed(key, { scopes: WRITE, property_ids: [P1, P_OTHER] });
    const r = routes(db);
    for (const id of [P2, P_OTHER, P_ARCHIVED]) {
      const res = await r.list.POST({ request: send(key, "POST", { property_id: id, start: "2026-12-20", end: "2026-12-22" }) });
      expect(res.status).toBe(404);
    }
    // r2 é bloqueio do imóvel P2, que esta chave não alcança: mesma resposta de um id inexistente.
    const a = await r.item.DELETE({ request: send(key, "DELETE"), params: { id: "r2" } });
    const b = await r.item.DELETE({ request: send(key, "DELETE"), params: { id: "nao-existe" } });
    expect([a.status, await a.text()]).toEqual([404, await b.text()]);
    expect(blocks.create).not.toHaveBeenCalled();
    expect(blocks.remove).not.toHaveBeenCalled();
  });

  it("reserva de hóspede nunca é alterada nem liberada como se fosse bloqueio", async () => {
    const key = generateApiKey();
    const { db } = await seed(key, { scopes: WRITE });
    const r = routes(db);
    expect((await r.item.PATCH({ request: send(key, "PATCH", { end: "2026-12-20" }), params: { id: "r1" } })).status).toBe(404);
    expect((await r.item.DELETE({ request: send(key, "DELETE"), params: { id: "r1" } })).status).toBe(404);
    expect(blocks.update).not.toHaveBeenCalled();
    expect(blocks.remove).not.toHaveBeenCalled();
  });

  it("altera e libera só o bloqueio do próprio imóvel", async () => {
    const key = generateApiKey();
    const { db } = await seed(key, { scopes: WRITE });
    const r = routes(db);
    expect((await r.item.PATCH({ request: send(key, "PATCH", { end: "2026-12-14" }), params: { id: "r2" } })).status).toBe(200);
    expect(blocks.update).toHaveBeenCalledWith({ id: "r2", propertyId: P2, from: "2026-12-11", to: "2026-12-14", note: null, userId: OWNER, push: false });
    const del = await r.item.DELETE({ request: send(key, "DELETE"), params: { id: "r2" } });
    expect(await del.json()).toEqual({ data: { id: "r2", released: true } });
    expect(blocks.remove).toHaveBeenCalledWith({ id: "r2", propertyId: P2, userId: OWNER, push: false });
  });

  it("conta no Modo Leve e data com reserva respondem 422 com o motivo; falha interna não vaza", async () => {
    const key = generateApiKey();
    const { db } = await seed(key, { scopes: WRITE });
    const r = routes(db);
    const body = { property_id: P1, start: "2026-12-20", end: "2026-12-22" };
    blocks.mode = "light";
    const light = await r.list.POST({ request: send(key, "POST", body) });
    expect(light.status).toBe(422);
    expect(blocks.create).not.toHaveBeenCalled();
    blocks.mode = "full";
    blocks.create.mockRejectedValueOnce(new Error("Não é possível bloquear — O dia 20/12 já tem reserva ativa."));
    const clash = await r.list.POST({ request: send(key, "POST", body) });
    expect([clash.status, ((await clash.json()) as { error: { message: string } }).error.message]).toEqual([422, "Não é possível bloquear — O dia 20/12 já tem reserva ativa."]);
    blocks.create.mockRejectedValueOnce(new Error("Escolha uma data a partir de hoje."));
    expect((await r.list.POST({ request: send(key, "POST", body) })).status).toBe(422);
    blocks.create.mockRejectedValueOnce(new Error("Cannot read properties of undefined (reading 'id')"));
    expect((await r.list.POST({ request: send(key, "POST", body) })).status).toBe(500);
    blocks.create.mockRejectedValueOnce(new Error('relation "property_reservations" violates check constraint'));
    const boom = await r.list.POST({ request: send(key, "POST", body) });
    expect(boom.status).toBe(500);
    expect(await boom.text()).not.toContain("constraint");
  });

  it("corpo inválido responde 400 e método não declarado responde 405", async () => {
    const key = generateApiKey();
    const { db } = await seed(key, { scopes: WRITE });
    const r = routes(db);
    const bad = new Request("https://x/api/public/v1/blocks", { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: "{nao json" });
    expect((await r.list.POST({ request: bad })).status).toBe(400);
    expect((await r.list.POST({ request: send(key, "POST", [1, 2]) })).status).toBe(400);
    expect(() => noteField("x".repeat(201))).toThrow();
    expect((await r.list.DELETE({ request: send(key, "DELETE") })).status).toBe(405);
    expect((await r.item.GET({ request: send(key, "GET"), params: { id: "r2" } })).status).toBe(405);
    expect((await r.item.PUT({ request: send(key, "PUT", {}), params: { id: "r2" } })).status).toBe(405);
  });

  it("lista os bloqueios manuais com o id, sem reservas de hóspede", async () => {
    const key = generateApiKey();
    const { db } = await seed(key);
    const res = await routes(db).list.GET({ request: send(key, "GET") });
    expect(await res.json()).toEqual({ data: [{ id: "r2", property_id: P2, start: "2026-12-11", end: "2026-12-12", note: null }] });
  });
});

describe("travas de arquitetura", () => {
  const dir = join(process.cwd(), "src/lib/public-api");
  const sources = readdirSync(dir).filter((f) => f.endsWith(".ts")).map((f) => [f, readFileSync(join(dir, f), "utf8")] as const);

  it("nenhuma coluna de acesso entra nas consultas da API", () => {
    for (const col of FORBIDDEN_PROPERTY_COLUMNS) expect(PROPERTY_COLUMNS.split(",").map((c) => c.trim())).not.toContain(col);
    for (const [name, code] of sources) {
      if (name === "projections.ts") continue;
      for (const col of FORBIDDEN_PROPERTY_COLUMNS) expect(code, `${name} cita ${col}`).not.toContain(col);
      expect(code, name).not.toMatch(/select\(\s*["'`]\*/);
    }
  });

  it("as leituras não escrevem: a única gravação é o último uso da chave", () => {
    const read = sources.find(([n]) => n === "read.server.ts")![1];
    expect(read).not.toMatch(/\.(insert|update|upsert|delete|rpc)\(/);
    const auth = sources.find(([n]) => n === "auth.server.ts")![1];
    expect(auth.match(/\.(insert|update|upsert|delete|rpc)\(/g)).toEqual([".update("]);
    expect(auth).toContain("last_used_at");
  });

  it("toda rota v1 passa pela casca única; escrita só nas rotas de bloqueio e com escopo de escrita", () => {
    const routes = readdirSync(join(process.cwd(), "src/routes/api/public")).filter((f) => f.startsWith("v1."));
    expect(routes.sort()).toEqual(["v1.blocks.$id.ts", "v1.blocks.ts", "v1.calendar.ts", "v1.cleanings.ts", "v1.properties.ts", "v1.reservations.ts"]);
    for (const f of routes) {
      const code = readFileSync(join(process.cwd(), "src/routes/api/public", f), "utf8");
      expect(code, f).toMatch(/handlers: api(Read)?Handlers\(/);
      expect(code, f).not.toContain("supabaseAdmin");
      const writes = /\b(POST|PATCH|DELETE): \{/.test(code);
      expect(writes, f).toBe(f.startsWith("v1.blocks"));
      for (const m of code.matchAll(/\b(POST|PATCH|DELETE): \{\s*scope: "([^"]+)"/g)) expect(m[2], f).toMatch(/:write$/);
    }
  });

  it("as escritas não gravam por conta própria: só chamam as funções de bloqueio da tela", () => {
    const write = sources.find(([n]) => n === "write.server.ts")![1];
    expect(write).not.toMatch(/\.(insert|update|upsert|delete|rpc)\(/);
    expect(write).toContain('import("@/lib/manual-blocks.server")');
  });
});
