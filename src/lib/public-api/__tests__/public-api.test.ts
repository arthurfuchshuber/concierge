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
const screen = vi.hoisted(() => ({
  advance: vi.fn(async (_db: unknown, _input: Record<string, unknown>, _opts: Record<string, unknown>) => ({ ok: true }) as { ok: boolean; alreadyDone?: boolean }),
  assign: vi.fn(async (_data: Record<string, unknown>, _ctx: Record<string, unknown>) => ({ ok: true })),
  createTask: vi.fn(async (_data: Record<string, unknown>, _ctx: Record<string, unknown>) => ({ id: "t-new" })),
  setTaskStatus: vi.fn(async (_data: Record<string, unknown>, _ctx: Record<string, unknown>) => ({ ok: true })),
  saveRow: vi.fn(async (_data: Record<string, unknown>, _ctx: Record<string, unknown>) => ({ ok: true })),
  saveParts: vi.fn(async (_data: Record<string, unknown>, _ctx: Record<string, unknown>) => ({ ok: true, airbnb: { ok: true, errors: [] as string[] } })),
  addRow: vi.fn(async (_data: Record<string, unknown>, _ctx: Record<string, unknown>) => ({ ok: true, rowId: "custom:new" })),
  deleteRow: vi.fn(async (_data: Record<string, unknown>, _ctx: Record<string, unknown>) => ({ ok: true })),
  pushListing: vi.fn(async (_data: Record<string, unknown>, _ctx: Record<string, unknown>, _source?: string) => ({ ok: true, sent: ["listing_fee_settings"], errors: [] as string[] })),
  createManual: vi.fn(async (_data: Record<string, unknown>, _ctx: Record<string, unknown>) => ({ ok: true, id: "ffffffff-ffff-4fff-8fff-fffffffffff1", mode: "created", scheduledFor: "2026-12-20", notified: false }) as Record<string, unknown>),
  concludeManual: vi.fn(async (_data: Record<string, unknown>, _ctx: Record<string, unknown>) => ({ ok: true })),
  setPrice: vi.fn(async (_data: Record<string, unknown>, _ctx: Record<string, unknown>) => ({ ok: true })),
  saveLedger: vi.fn(async (_data: Record<string, unknown>, _ctx: Record<string, unknown>) => ({ id: "99999999-9999-4999-8999-999999999991" })),
  deleteLedger: vi.fn(async (_data: Record<string, unknown>, _ctx: Record<string, unknown>) => ({ ok: true })),
}));
vi.mock("@/lib/dashboard.functions", () => ({ runAdvanceArrival: screen.advance }));
vi.mock("@/lib/cleaning-assign.functions", () => ({ runSetCleaningAssignment: screen.assign }));
vi.mock("@/lib/tasks.functions", () => ({ runCreateTask: screen.createTask, runSetTaskStatus: screen.setTaskStatus }));
vi.mock("@/lib/playbook.functions", () => ({ runSavePlaybookRow: screen.saveRow, runSavePlaybookParts: screen.saveParts, runAddPlaybookRow: screen.addRow, runDeletePlaybookRow: screen.deleteRow }));
vi.mock("@/lib/listing-writeback.functions", () => ({ runPushListingSettings: screen.pushListing }));
vi.mock("@/lib/manual-cleaning.functions", () => ({ runCreateManualCleaning: screen.createManual, runConcludeManualCleaning: screen.concludeManual }));
vi.mock("@/lib/cleaning-price.functions", () => ({ runSetCleaningPriceOverride: screen.setPrice }));
const acct = vi.hoisted(() => ({
  uploadDoc: vi.fn(async (_data: Record<string, unknown>, _ctx: Record<string, unknown>) => ({ id: "dddddddd-dddd-4ddd-8ddd-ddddddddddd9" })),
  deleteDoc: vi.fn(async (_data: Record<string, unknown>, _ctx: Record<string, unknown>) => ({ ok: true })),
  docFile: vi.fn(async (_data: Record<string, unknown>, _ctx: Record<string, unknown>) => ({ base64: "JVBERi0x" })),
  syncContracts: vi.fn(async (_data: Record<string, unknown>, _ctx: Record<string, unknown>) => ({ inserted: 2, updated: 1, total: 3 })),
  contractFile: vi.fn(async (_data: Record<string, unknown>, _ctx: Record<string, unknown>) => ({ base64: "JVBERi0x", contentType: "application/pdf" })),
  saveStakeholder: vi.fn(async (data: Record<string, unknown>, _ctx: Record<string, unknown>) => ({ ok: true, id: String(data["id"] ?? "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee9") })),
  sendMessage: vi.fn(async (_data: Record<string, unknown>, _ctx: Record<string, unknown>) => ({ ok: true, messageId: "m-new", channel: "airbnb" })),
}));
vi.mock("@/lib/owner-finance.functions", () => ({
  runSaveOwnerLedgerEntry: screen.saveLedger,
  runDeleteOwnerLedgerEntry: screen.deleteLedger,
  runUploadOwnerLooseDoc: acct.uploadDoc,
  runDeleteOwnerLooseDoc: acct.deleteDoc,
  runGetOwnerLooseDocFile: acct.docFile,
}));
vi.mock("@/lib/clicksign.functions", () => ({ runSyncClicksignDocuments: acct.syncContracts, runGetClicksignDocumentFile: acct.contractFile }));
vi.mock("@/lib/stakeholders.functions", () => ({ runSaveStakeholder: acct.saveStakeholder }));
vi.mock("@/lib/handoff.functions", () => ({ runSendHandoffMessage: acct.sendMessage }));

import { __resetPublicRateForTests } from "@/lib/public-rate-limit.server";
import { API_FAILED_AUTH_PER_IP, API_RATE_PER_KEY, authenticateApiRequest, type ApiDb } from "../auth.server";
import { apiHandlers, apiReadHandlers, payoutSummaryRange } from "../handler.server";
import {
  addPropertyField,
  createLedgerEntry,
  createManualCleaningViaKey,
  removeLedgerEntry,
  removePropertyField,
  setCleaningPrice,
  updateLedgerEntry,
  assignCleaning,
  completeCleaning,
  confirmStayStep,
  createBlock,
  createTaskViaKey,
  noteField,
  readBlocks,
  removeBlock,
  updateBlock,
  updatePropertyField,
  updateTaskViaKey,
} from "../write.server";
import { apiEditableFields, apiFieldColumns, apiFieldDef, isProtectedField } from "../property-fields";
import { bearerApiKey, generateApiKey, hashApiKey, isWellFormedApiKey, visiblePrefix } from "../key-format";
import {
  FORBIDDEN_PROPERTY_COLUMNS,
  PROPERTY_COLUMNS,
  RESERVATION_COLUMNS,
  cleaningStatusOf,
  guestFirstName,
  projectPayout,
  projectReservation,
} from "../projections";
import { readBankTransactions, readBanks, readCalendar, readCleanings, readLedger, readOwners, readOwnersWithProperties, readPayoutSummary, readProperties, readPropertyFields, readProviders, readReservationById, readReservations, readTasks } from "../read.server";
import { API_RESOURCES, resourcesFor, routeFileOf } from "../registry";
import { API_SCOPES, normalizeScopes } from "../scopes";

type Row = Record<string, unknown>;

/** Banco em memória que aplica de verdade os filtros usados pelas leituras. */
function fakeDb(tables: Record<string, Row[]>) {
  const writes: string[] = [];
  const db: ApiDb = {
    from(table: string) {
      let rows = [...(tables[table] ?? [])];
      let columns: string[] | null = null;
      // Aceita também o apelido com caminho JSON do PostgREST (`apelido:coluna->a->b`).
      const value = (r: Row, c: string): [string, unknown] => {
        const m = /^(\w+):(\w+)((?:->\w+)+)$/.exec(c);
        if (!m) return [c, r[c]];
        let v: unknown = r[m[2]!];
        for (const k of m[3]!.split("->").filter(Boolean)) v = v && typeof v === "object" ? (v as Row)[k] ?? null : null;
        return [m[1]!, v ?? null];
      };
      const pick = (r: Row) => (columns ? Object.fromEntries(columns.map((c) => value(r, c))) : r);
      const q: Record<string, unknown> = {
        select(cols: string) {
          columns = cols.split(",").map((c) => c.trim());
          return q;
        },
        eq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] === v)), q),
        in: (c: string, vs: unknown[]) => ((rows = rows.filter((r) => vs.includes(r[c]))), q),
        is: (c: string, v: unknown) => ((rows = rows.filter((r) => (r[c] ?? null) === v)), q),
        not: (c: string, _op: string, v: unknown) => ((rows = rows.filter((r) => (r[c] ?? null) !== v)), q),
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
    expect(normalizeScopes(["finance:read", "admin:*", "invented:write", "properties:read", "properties:read"])).toEqual(["properties:read", "finance:read"]);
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
    const res = await call(db, "properties:read", async ({ db: d, propertyIds }) => ({ data: await readProperties(d, propertyIds, OWNER) }), key, "/api/public/v1/properties");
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
    const read = async ({ db: d, propertyIds }: { db: ApiDb; propertyIds: string[] }) => ({ data: await readProperties(d, propertyIds, OWNER) });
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
    const res = await call(db, "properties:read", async ({ db: d, propertyIds }) => ({ data: await readProperties(d, propertyIds, OWNER) }), key, "/api/public/v1/properties");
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
    const semValores = JSON.stringify(await readReservations(db, [P1, P2], q, false, OWNER));
    expect(semValores).toContain("HMABC12345");
    expect(semValores).toContain('"guest_first_name":"Maria"');
    for (const hidden of ["financial", "900", "700", "Souza", "+5545999990000", "m@x.com", "Alheio"]) expect(semValores).not.toContain(hidden);
    const comValores = await readReservations(db, [P1], q, true, OWNER);
    expect(comValores.data[0]).toMatchObject({ financial: { total_amount: 900, net_payout_total: 700, currency: "BRL" } });
    expect(RESERVATION_COLUMNS).not.toMatch(/amount|net_total|raw_payload|ota_reservation/);
  });

  it("reserva por id: mesmo recorte da lista; bloqueio, outra conta e imóvel fora da chave dão 404", async () => {
    const { db } = await seed(generateApiKey());
    const q = { status: "all", from: null, to: null, limit: 100, offset: 0 } as const;
    for (const finance of [false, true]) {
      const lista = await readReservations(db, [P1, P2], q, finance, OWNER);
      expect(await readReservationById(db, [P1, P2], "r1", finance, OWNER)).toEqual(lista.data.find((r) => r.id === "r1"));
    }
    const semValores = JSON.stringify(await readReservationById(db, [P1], "r1", false, OWNER));
    for (const hidden of ["financial", "Souza", "+5545999990000", "m@x.com"]) expect(semValores).not.toContain(hidden);
    for (const [props, id] of [[[P1, P2], "r2"], [[P1, P2], "r3"], [[P2], "r1"], [[], "r1"], [[P1], "nao-existe"]] as const)
      await expect(readReservationById(db, [...props], id, false, OWNER)).rejects.toThrow("Reserva não encontrada.");
  });

  it("reservas: bloqueio manual não é reserva e a paginação avisa quando há mais", async () => {
    const { db } = await seed(generateApiKey());
    const page = await readReservations(db, [P1, P2], { status: "confirmed", from: null, to: null, limit: 1, offset: 0 }, false, OWNER);
    expect(page.data).toHaveLength(1);
    expect(page.hasMore).toBe(true);
    const all = await readReservations(db, [P1, P2], { status: "all", from: null, to: null, limit: 100, offset: 0 }, false, OWNER);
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
    expect(cleaningStatusOf({ status: "done", concluded_at: null })).toBe("pending");
    expect(cleaningStatusOf({ manual: true, status: "pending", concluded_at: null })).toBe("pending");
    // Cartão que só guarda o prestador escolhido antes da saída: a limpeza ainda não está na fila.
    expect(cleaningStatusOf({ status: "pending", concluded_at: null })).toBe("scheduled");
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

  it("toda rota v1 passa pela casca única e está no registro único, com o mesmo método e a mesma permissão", () => {
    const dirRoutes = join(process.cwd(), "src/routes/api/public");
    // `v1.$.ts` não é um recurso: é a resposta 404 em JSON de endereço que não existe (perimetro.test.ts).
    const routes = readdirSync(dirRoutes).filter((f) => f.startsWith("v1.") && f !== "v1.$.ts");
    // Elástico: rota sem registro, ou registro sem rota, quebra aqui. Não há lista escrita à mão neste teste.
    expect(routes.sort()).toEqual([...new Set(API_RESOURCES.map((r) => routeFileOf(r.path)))].sort());
    for (const f of routes) {
      const code = readFileSync(join(dirRoutes, f), "utf8");
      expect(code, f).toMatch(/handlers: api(Read)?Handlers\(/);
      expect(code, f).not.toContain("supabaseAdmin");
      const declared = [...code.matchAll(/\b(GET|POST|PATCH|DELETE): \{\s*scope: (?:"([^"]+)"|null)/g)].map((m) => `${m[1]} ${m[2] ?? "null"}`);
      const legacy = code.match(/apiReadHandlers\("([^"]+)"/);
      if (legacy) declared.push(`GET ${legacy[1]}`);
      const registered = API_RESOURCES.filter((r) => routeFileOf(r.path) === f).map((r) => `${r.method} ${r.scope ?? "null"}`);
      expect(declared.sort(), f).toEqual(registered.sort());
    }
    for (const r of API_RESOURCES) {
      // `/actions/{name}` e `/files` são as únicas escritas sem permissão na entrada: a permissão é a de cada ação
      // (actions.test.ts) e, no arquivo, a do destino (files.test.ts), conferida antes de ler o conteúdo.
      if (r.path === "/actions/{name}" || r.path === "/files") expect(r.scope).toBeNull();
      else if (r.method !== "GET") expect(r.scope, `${r.method} ${r.path}`).toMatch(/:write$/);
      else expect(r.scope === null || r.scope.endsWith(":read"), r.path).toBe(true);
      if (r.scope) expect(API_SCOPES).toContain(r.scope);
    }
  });

  it("o endereço de capacidades diz a cada chave o que ela pode fazer, a partir do mesmo registro", () => {
    const list = resourcesFor(["properties:read", "cleanings:write"]);
    expect(list).toHaveLength(API_RESOURCES.length);
    const find = (m: string, p: string) => list.find((r) => r.method === m && r.path === p)!;
    expect(find("GET", "/capabilities").allowed).toBe(true);
    expect(find("GET", "/properties").allowed).toBe(true);
    expect(find("GET", "/banks").allowed).toBe(false);
    expect(find("POST", "/cleanings")).toMatchObject({ allowed: true, values_permission: "finance:write", values_allowed: false });
    expect(find("POST", "/finance/entries").allowed).toBe(false);
  });

  it("as escritas não gravam por conta própria: só chamam as rotinas da tela", () => {
    const write = sources.find(([n]) => n === "write.server.ts")![1];
    expect(write).not.toMatch(/\.(insert|update|upsert|delete|rpc)\(/);
    for (const mod of ["manual-blocks.server", "dashboard.functions", "cleaning-assign.functions", "tasks.functions", "playbook.functions", "listing-writeback.functions", "manual-cleaning.functions", "cleaning-price.functions", "owner-finance.functions"]) {
      expect(write, mod).toContain(`import("@/lib/${mod}")`);
    }
  });

  it("os bancos só são lidos: nenhuma rota de banco escreve e a consulta não traz documento nem titular", () => {
    const proj = sources.find(([n]) => n === "projections.ts")![1];
    const bankColumns = proj.split("\n").filter((l) => l.includes("BANK_") && l.includes('"')).join(" ");
    for (const col of ["tax_number", "owner_name", "payload", "identity", "payment_data", "bank_data"]) expect(bankColumns).not.toContain(col);
  });
});

// ============================== 17/12/2026: bancos e escrita em tudo que é da conta ==============================

const RES_OK = "cccccccc-cccc-4ccc-8ccc-ccccccccccc1"; // saída confirmada, limpeza na fila
const RES_STAY = "cccccccc-cccc-4ccc-8ccc-ccccccccccc2"; // estadia em curso, sem saída
const RES_FUTURE = "cccccccc-cccc-4ccc-8ccc-ccccccccccc3";
const RES_NOSHOW = "cccccccc-cccc-4ccc-8ccc-ccccccccccc4";
const RES_DONE = "cccccccc-cccc-4ccc-8ccc-ccccccccccc5";
const RES_CANCELLED = "cccccccc-cccc-4ccc-8ccc-ccccccccccc6";
const RES_OTHER = "cccccccc-cccc-4ccc-8ccc-ccccccccccc9";
const BLOCK = "cccccccc-cccc-4ccc-8ccc-ccccccccccc8";
const T1 = "dddddddd-dddd-4ddd-8ddd-ddddddddddd1";
const T_OTHER = "dddddddd-dddd-4ddd-8ddd-ddddddddddd9";
const PROV = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1";

function opsDb(extra: Record<string, Row[]> = {}) {
  const stay = (id: string, property: string, extra: Row = {}) => ({
    id, property_id: property, source: "channex", status: "confirmed", checkin_date: "2020-01-01", checkout_date: "2020-01-05", ...extra,
  });
  const tables: Record<string, Row[]> = {
    properties: [
      { id: P1, owner_id: OWNER, archived_at: null, checkin_time: "15:00", checkin_time_max: "22:00", checkout_time: "11:00", cleaning_price_normal_cents: 15000, cleaning_price_full_cents: 30000, cleaning_duration_normal_minutes: 120, cleaning_duration_full_minutes: 240, maps_url: "https://maps.example/x", lock_code: "1234", wifi_password: "segredo" },
      { id: P2, owner_id: OWNER, archived_at: null },
      { id: P_OTHER, owner_id: OTHER, archived_at: null },
    ],
    property_reservations: [
      stay(RES_OK, P1),
      stay(RES_STAY, P1),
      stay(RES_FUTURE, P1, { checkin_date: "2999-01-01", checkout_date: "2999-01-05" }),
      stay(RES_NOSHOW, P1),
      stay(RES_DONE, P1),
      stay(RES_CANCELLED, P1, { status: "cancelled" }),
      stay(RES_OTHER, P_OTHER),
      { id: BLOCK, property_id: P1, source: "manual", status: "blocked", checkin_date: "2020-01-01", checkout_date: "2020-01-05" },
    ],
    guest_arrival_status: [
      { id: "ci-ok", property_id: P1, reservation_id: RES_OK, kind: "checkin", status: "done", done_at: "2020-01-01T18:00:00Z", concluded_at: "2020-01-05T14:00:00Z", manual: false },
      { id: "co-ok", property_id: P1, reservation_id: RES_OK, log_id: "log-1", kind: "checkout", status: "done", done_at: "2020-01-05T14:00:00Z", concluded_at: null, manual: false },
      { id: "ci-stay", property_id: P1, reservation_id: RES_STAY, kind: "checkin", status: "done", done_at: "2020-01-01T18:00:00Z", concluded_at: null, manual: false },
      // Prestador escolhido antes da saída: o cartão existe, mas a saída NÃO foi confirmada.
      { id: "co-stay", property_id: P1, reservation_id: RES_STAY, kind: "checkout", status: "pending", done_at: null, concluded_at: null, manual: false, assigned_provider_id: PROV },
      { id: "ci-ns", property_id: P1, reservation_id: RES_NOSHOW, kind: "checkin", status: "no_show", manual: false },
      { id: "co-done", property_id: P1, reservation_id: RES_DONE, kind: "checkout", status: "done", done_at: "2020-01-05T14:00:00Z", concluded_at: "2020-01-05T17:00:00Z", cleaning_type: "normal", manual: false },
      { id: "ffffffff-ffff-4fff-8fff-fffffffffff1", property_id: P1, reservation_id: null, kind: "checkout", status: "pending", concluded_at: null, manual: true },
      { id: "co-other", property_id: P_OTHER, reservation_id: RES_OTHER, kind: "checkout", status: "done", done_at: "2020-01-05T14:00:00Z", concluded_at: null, manual: false },
    ],
    tasks: [
      { id: T1, account_owner_id: OWNER, property_id: P1, title: "Trocar lâmpada", status: "pending", category: "maintenance", priority: "medium", show_in_cleaning: true, amount_spent_cents: 4500, created_at: "2026-12-01T00:00:00Z" },
      { id: "t-p2", account_owner_id: OWNER, property_id: P2, title: "Pintura", status: "done", created_at: "2026-12-02T00:00:00Z" },
      { id: T_OTHER, account_owner_id: OTHER, property_id: P_OTHER, title: "De outra conta", status: "pending" },
    ],
    service_providers: [
      { id: PROV, account_owner_id: OWNER, name: "Maria Limpeza", trade_name: null, status: "active", doc: "12345678900", phone: "+5545999990000" },
      { id: "sp-other", account_owner_id: OTHER, name: "De outra conta", status: "active" },
    ],
    malvo_items: [
      { malvo_item_id: "btg", account_owner_id: OWNER, connector_name: "BTG Empresas", status: "UPDATED", environment: "PRODUCTION", last_synced_at: "2026-12-17T14:18:24Z", deleted_at: null, identity: { document: "57.851.613/0001-50" } },
      { malvo_item_id: "nu-old", account_owner_id: OWNER, connector_name: "Nubank Empresas", status: "OUTDATED", environment: "PRODUCTION", deleted_at: "2026-10-27T22:04:52Z" },
      { malvo_item_id: "asaas", account_owner_id: OWNER, connector_name: "Asaas", status: "UPDATED", environment: "asaas_api", deleted_at: null },
      { malvo_item_id: "itau-b", account_owner_id: OTHER, connector_name: "Itaú", status: "UPDATED", environment: "PRODUCTION", deleted_at: null },
    ],
    malvo_accounts: [
      { malvo_account_id: "a1", malvo_item_id: "btg", account_owner_id: OWNER, type: "BANK", subtype: "CHECKING_ACCOUNT", name: "Conta Corrente", number: "0050/00877408-7", currency_code: "BRL", balance: 912.95, tax_number: "57.851.613/0001-50", owner_name: "EMPRESA LTDA" },
      { malvo_account_id: "a2", malvo_item_id: "btg", account_owner_id: OWNER, type: "CREDIT", subtype: "CREDIT_CARD", name: "Cartão PME GOLD", number: "xxxx9366", currency_code: "BRL", balance: -1770.38, credit_data: { creditLimit: 47000, availableCreditLimit: 41828.96 } },
      { malvo_account_id: "b1", malvo_item_id: "itau-b", account_owner_id: OTHER, type: "BANK", subtype: "CHECKING_ACCOUNT", number: "1/2", balance: 5 },
    ],
    malvo_transactions: [
      { malvo_transaction_id: "x1", malvo_account_id: "a1", account_owner_id: OWNER, date: "2026-12-16T12:00:00+00:00", amount: -150, type: "DEBIT", status: "POSTED", description: "PIX ENVIADO", category: "Transfer", currency_code: "BRL", deleted_at: null, payment_data: { receiver: { documentNumber: "x" } } },
      { malvo_transaction_id: "x2", malvo_account_id: "a1", account_owner_id: OWNER, date: "2026-11-01T12:00:00+00:00", amount: 900, type: "CREDIT", status: "POSTED", description: "AIRBNB", currency_code: "BRL", deleted_at: null },
      { malvo_transaction_id: "x3", malvo_account_id: "a1", account_owner_id: OWNER, date: "2026-12-15T12:00:00+00:00", amount: 10, type: "CREDIT", deleted_at: "2026-12-16T00:00:00Z" },
      { malvo_transaction_id: "y1", malvo_account_id: "b1", account_owner_id: OTHER, date: "2026-12-16T12:00:00+00:00", amount: 1, type: "CREDIT", deleted_at: null },
    ],
    property_playbook_entries: [{ property_id: P1, field_key: "f:descarte_de_lixo", value: "Lixeira azul" }],
    property_checkout_items: [],
    property_emergency_contacts: [],
  };
  for (const [name, rows] of Object.entries(extra)) tables[name] = [...(tables[name] ?? []), ...rows];
  return fakeDb(tables);
}

const lastAudit = () => (audit.write.mock.calls.at(-1) as unknown as [string, Row])[1];
const caller = (scopes: string[], propertyIds: string[] | null = null) => ({ keyId: "key-1", ownerId: OWNER, scopes: normalizeScopes(scopes), propertyIds });
const ALL_WRITE = ["finance:read", "finance:write", "cleanings:write", "tasks:write", "properties:write", "reservations:write"];

describe("bancos: a API reconhece o que está conectado na conta", () => {
  beforeEach(() => __resetPublicRateForTests());

  it("lista só os bancos ativos da própria conta, com saldo e só o final da conta", async () => {
    const { db } = opsDb();
    const banks = await readBanks(db, caller(["banks:read"]));
    expect(banks.map((b) => [b.id, b.source, b.status])).toEqual([
      ["btg", "open_finance", "connected"],
      ["asaas", "asaas", "connected"],
    ]);
    expect(banks[0]!.accounts).toEqual([
      { id: "a1", type: "checking", name: "Conta Corrente", number_last4: "4087", currency: "BRL", balance: 912.95, balance_updated_at: null },
      { id: "a2", type: "credit_card", name: "Cartão PME GOLD", number_last4: "9366", currency: "BRL", balance: null, balance_updated_at: null, credit_limit: 47000, available_credit_limit: 41828.96, used_credit_limit: 5171.04, bill_status: "unavailable", current_bill: null, last_closed_bill: null, open_cycle: null, reported_balance: -1770.38, current_bill_amount: null, bill_due_date: null },
    ]);
    const text = JSON.stringify(banks);
    for (const leak of ["57.851", "EMPRESA LTDA", "00877408-7", "Itaú", "nu-old"]) expect(text).not.toContain(leak);
  });

  it("extrato: só da própria conta, no período, sem lançamento apagado e sem dados de pagamento", async () => {
    const { db } = opsDb();
    const page = await readBankTransactions(db, caller(["banks:read"]), { from: "2026-12-01", to: "2026-12-17", accountId: null, limit: 100, offset: 0 });
    expect(page.data).toEqual([
      { id: "x1", account_id: "a1", date: "2026-12-16T12:00:00+00:00", amount: -150, direction: "debit", status: "posted", description: "PIX ENVIADO", category: "Transfer", currency: "BRL" },
    ]);
  });

  // Regra do titular (29/12/2026): "a API precisa liberar todo e qualquer dado que AQUELE USUÁRIO possa ter acesso".
  const PERSON = "44444444-4444-4444-8444-444444444444";
  const personalWorld = () =>
    opsDb({
      malvo_items: [
        { malvo_item_id: "pf-titular", account_owner_id: OWNER, connector_name: "Banco Pessoal do Titular", institution_type: "PERSONAL_BANK", status: "UPDATED", environment: "PRODUCTION", deleted_at: null },
        { malvo_item_id: "pf-membro", account_owner_id: PERSON, connector_name: "Banco Pessoal do Membro", institution_type: "PERSONAL_BANK", status: "UPDATED", environment: "PRODUCTION", deleted_at: null },
        { malvo_item_id: "pf-membro-off", account_owner_id: PERSON, connector_name: "Pessoal Desligado", institution_type: "PERSONAL_BANK", status: "UPDATED", environment: "PRODUCTION", deleted_at: "2026-12-01T00:00:00Z" },
        // O membro também é titular de outra conta: a empresa DELE não é desta chave.
        { malvo_item_id: "pj-do-membro", account_owner_id: PERSON, connector_name: "Empresa do Membro", institution_type: "BUSINESS_BANK", status: "UPDATED", environment: "PRODUCTION", deleted_at: null },
      ],
      malvo_accounts: [
        { malvo_account_id: "pf-a", malvo_item_id: "pf-titular", account_owner_id: OWNER, type: "BANK", subtype: "CHECKING_ACCOUNT", number: "1/999", balance: 77 },
        { malvo_account_id: "pm-a", malvo_item_id: "pf-membro", account_owner_id: PERSON, type: "BANK", subtype: "CHECKING_ACCOUNT", number: "1/555", balance: 33 },
        { malvo_account_id: "pm-off", malvo_item_id: "pf-membro-off", account_owner_id: PERSON, type: "BANK", subtype: "CHECKING_ACCOUNT", number: "1/444", balance: 1 },
        { malvo_account_id: "pjm-a", malvo_item_id: "pj-do-membro", account_owner_id: PERSON, type: "BANK", subtype: "CHECKING_ACCOUNT", number: "1/333", balance: 2 },
      ],
      malvo_transactions: [
        { malvo_transaction_id: "pf-x", malvo_account_id: "pf-a", account_owner_id: OWNER, date: "2026-12-16T13:00:00+00:00", amount: -9, type: "DEBIT", status: "POSTED", description: "MERCADO DO TITULAR", deleted_at: null },
        { malvo_transaction_id: "pm-x", malvo_account_id: "pm-a", account_owner_id: PERSON, date: "2026-12-16T14:00:00+00:00", amount: -7, type: "DEBIT", status: "POSTED", description: "MERCADO DO MEMBRO", deleted_at: null },
        { malvo_transaction_id: "pm-off-x", malvo_account_id: "pm-off", account_owner_id: PERSON, date: "2026-12-16T15:00:00+00:00", amount: -1, type: "DEBIT", status: "POSTED", description: "CONTA DESLIGADA", deleted_at: null },
        { malvo_transaction_id: "pjm-x", malvo_account_id: "pjm-a", account_owner_id: PERSON, date: "2026-12-16T16:00:00+00:00", amount: -2, type: "DEBIT", status: "POSTED", description: "EMPRESA DO MEMBRO", deleted_at: null },
      ],
    });
  const range = { from: "2026-12-01", to: "2026-12-17", accountId: null, limit: 100, offset: 0 };

  it("chave do titular: sai a empresa (pj) E a conta pessoal dele (pf), na lista e no extrato; nunca a de outra pessoa", async () => {
    const { db } = personalWorld();
    const key = caller(["banks:read"]);
    const banks = await readBanks(db, key);
    expect(banks.map((b) => [b.id, b.scope])).toEqual([["btg", "pj"], ["asaas", "pj"], ["pf-titular", "pf"]]);
    expect(banks[2]!.accounts.map((a) => [a.id, a.number_last4, a.balance])).toEqual([["pf-a", "1999", 77]]);
    const page = await readBankTransactions(db, key, range);
    expect(page.data.map((t) => t.id)).toEqual(["pf-x", "x1"]);
    expect(JSON.stringify([banks, page])).not.toMatch(/Membro|MEMBRO|DESLIGADA/);
  });

  it("chave de um membro: sai a empresa e SÓ a conta pessoal dele; a do titular, a desligada e a empresa de outra conta dele ficam fora", async () => {
    const { db } = personalWorld();
    const key = { ...caller(["banks:read"]), memberUserId: PERSON };
    const banks = await readBanks(db, key);
    expect(banks.map((b) => [b.id, b.scope])).toEqual([["btg", "pj"], ["asaas", "pj"], ["pf-membro", "pf"]]);
    const page = await readBankTransactions(db, key, range);
    expect(page.data.map((t) => t.id)).toEqual(["pm-x", "x1"]);
    for (const hidden of ["pf-a", "pm-off", "pjm-a"]) {
      expect((await readBankTransactions(db, key, { ...range, accountId: hidden })).data).toEqual([]);
    }
    expect(JSON.stringify([banks, page])).not.toMatch(/Titular|TITULAR|DESLIGADA|Empresa do Membro/);
  });

  it("membro sem a permissão dos bancos da empresa: a chave entrega só a conta pessoal dele", async () => {
    const { db } = personalWorld();
    const key = { ...caller([]), memberUserId: PERSON, personalScopes: normalizeScopes(["banks:read"]) };
    const banks = await readBanks(db, key);
    expect(banks.map((b) => [b.id, b.scope])).toEqual([["pf-membro", "pf"]]);
    const page = await readBankTransactions(db, key, range);
    expect(page.data.map((t) => t.id)).toEqual(["pm-x"]);
    expect((await readBankTransactions(db, key, { ...range, accountId: "a1" })).data).toEqual([]);
  });

  it("extrato juntando empresa e conta pessoal: a paginação segue a ordem do mais novo para o mais antigo", async () => {
    const { db } = personalWorld();
    const key = { ...caller(["banks:read"]), memberUserId: PERSON };
    const first = await readBankTransactions(db, key, { ...range, limit: 1 });
    expect([first.data.map((t) => t.id), first.hasMore]).toEqual([["pm-x"], true]);
    const second = await readBankTransactions(db, key, { ...range, limit: 1, offset: 1 });
    expect([second.data.map((t) => t.id), second.hasMore]).toEqual([["x1"], false]);
  });

  it("chave sem a permissão de bancos recebe 403; com ela, a rota responde", async () => {
    const key = generateApiKey();
    const { db } = await seed(key, { scopes: ["properties:read"] });
    const denied = await apiReadHandlers("banks:read", async () => ({ data: [] }), async () => db).GET({ request: req(key, "/api/public/v1/banks") });
    expect(denied.status).toBe(403);
  });
});

describe("escrita: check-in, check-out e limpeza pela rotina da tela", () => {
  beforeEach(() => {
    for (const f of Object.values(screen)) f.mockClear();
    audit.write.mockClear();
  });

  it("conclui a limpeza que está na fila, em nome da API, e registra a chave", async () => {
    const { db, writes } = opsDb();
    const out = await completeCleaning(db, caller(ALL_WRITE), [P1], { reservationId: RES_OK, cleaningId: null, cleaningType: "completa", performed: true });
    expect(screen.advance).toHaveBeenCalledTimes(1);
    expect(screen.advance.mock.calls[0]![1]).toEqual({ reservationId: RES_OK, logId: "log-1", from: "cleaning", cleaningType: "completa" });
    expect(screen.advance.mock.calls[0]![2]).toEqual({ byUserId: null, origin: "api" });
    expect(out.reservation_id).toBe(RES_OK);
    expect(writes).toEqual([]);
    expect(lastAudit()).toMatchObject({ action: "cleaning_complete", user_id: OWNER, metadata: { via: "api_key", key_id: "key-1" } });
  });

  it('"Limpeza não será realizada" sai sem tipo nem valor', async () => {
    const { db } = opsDb();
    await completeCleaning(db, caller(ALL_WRITE), [P1], { reservationId: RES_OK, cleaningId: null, cleaningType: "normal", performed: false });
    expect(screen.advance.mock.calls[0]![1]).toEqual({ reservationId: RES_OK, logId: "log-1", from: "cleaning", skipCleaning: true });
  });

  it("não conclui limpeza sem a saída confirmada, de não comparecimento, de reserva cancelada, bloqueio ou outra conta", async () => {
    const { db } = opsDb();
    const run = (reservationId: string | null, cleaningId: string | null = null, visible = [P1]) =>
      completeCleaning(db, caller(ALL_WRITE), visible, { reservationId, cleaningId, cleaningType: "normal", performed: true });
    await expect(run(RES_STAY)).rejects.toThrow(/saída desta reserva ainda não foi confirmada/);
    await expect(run(RES_NOSHOW)).rejects.toThrow(/Não Compareceu/);
    await expect(run(RES_CANCELLED)).rejects.toThrow(/cancelada/);
    await expect(run(BLOCK)).rejects.toThrow("Limpeza não encontrada.");
    await expect(run(RES_OTHER)).rejects.toThrow("Limpeza não encontrada.");
    await expect(run(RES_OK, null, [P2])).rejects.toThrow("Limpeza não encontrada.");
    await expect(run(null, null)).rejects.toThrow(/reservation_id/);
    expect(screen.advance).not.toHaveBeenCalled();
  });

  it("limpeza já concluída não é refeita", async () => {
    const { db } = opsDb();
    const out = await completeCleaning(db, caller(ALL_WRITE), [P1], { reservationId: RES_DONE, cleaningId: null, cleaningType: "completa", performed: true });
    expect(out).toMatchObject({ status: "done", cleaning_type: "normal", already_done: true });
    expect(screen.advance).not.toHaveBeenCalled();
  });

  it("direciona e retira o prestador pela rotina da tela, como o titular da chave", async () => {
    const { db } = opsDb();
    await assignCleaning(db, caller(ALL_WRITE), [P1], { reservationId: RES_OK, cleaningId: null, providerId: PROV });
    expect(screen.assign.mock.calls[0]![0]).toEqual({ propertyId: P1, providerId: PROV, reservationId: RES_OK, logId: "log-1" });
    expect((screen.assign.mock.calls[0]![1] as { userId: string }).userId).toBe(OWNER);
    await assignCleaning(db, caller(ALL_WRITE), [P1], { reservationId: null, cleaningId: "ffffffff-ffff-4fff-8fff-fffffffffff1", providerId: null });
    expect(screen.assign.mock.calls[1]![0]).toEqual({ propertyId: P1, providerId: null, statusId: "ffffffff-ffff-4fff-8fff-fffffffffff1" });
    await expect(assignCleaning(db, caller(ALL_WRITE), [P1], { reservationId: RES_OTHER, cleaningId: null, providerId: PROV })).rejects.toThrow("Limpeza não encontrada.");
    expect(screen.assign).toHaveBeenCalledTimes(2);
  });

  it("confirma check-in e check-out só de estadia que já começou, e não repete etapa feita", async () => {
    const { db } = opsDb();
    await expect(confirmStayStep(db, caller(ALL_WRITE), [P1], RES_FUTURE, "checkin")).rejects.toThrow(/a partir da data de entrada/);
    await expect(confirmStayStep(db, caller(ALL_WRITE), [P1], RES_NOSHOW, "checkin")).rejects.toThrow(/Não Compareceu/);
    await expect(confirmStayStep(db, caller(ALL_WRITE), [P1], RES_OTHER, "checkout")).rejects.toThrow("Reserva não encontrada.");
    await expect(confirmStayStep(db, caller(ALL_WRITE), [P1], BLOCK, "checkin")).rejects.toThrow("Reserva não encontrada.");
    expect(screen.advance).not.toHaveBeenCalled();

    const again = await confirmStayStep(db, caller(ALL_WRITE), [P1], RES_STAY, "checkin");
    expect(again).toMatchObject({ checkin_confirmed: true, checkout_confirmed: false, already_done: true });
    expect(screen.advance).not.toHaveBeenCalled();

    await confirmStayStep(db, caller(ALL_WRITE), [P1], RES_STAY, "checkout");
    expect(screen.advance.mock.calls[0]![1]).toEqual({ reservationId: RES_STAY, from: "stay" });
    expect(screen.advance.mock.calls[0]![2]).toEqual({ byUserId: null, origin: "api" });
  });

  it("recusa da rotina da tela vira 422 com o motivo", async () => {
    const ops = opsDb().db;
    const key = generateApiKey();
    const keys = (await seed(key, { scopes: ["reservations:write"] })).db;
    const db: ApiDb = { from: (t: string) => (t === "account_api_keys" || t === "properties" ? keys.from(t) : ops.from(t)) };
    screen.advance.mockRejectedValueOnce(new Error("Este imóvel ainda está em limpeza. Conclua a limpeza da estadia anterior antes de liberar o check-in."));
    const res = await apiHandlers(
      { POST: { scope: "reservations:write", run: ({ db: d, caller: c }) => confirmStayStep(d, c, [P1], RES_STAY, "checkout") } },
      async () => db,
    ).POST({ request: new Request("https://x/api/public/v1/reservations/x/checkout", { method: "POST", headers: { authorization: `Bearer ${key}` } }) });
    expect(res.status).toBe(422);
    expect(JSON.stringify(await res.json())).toContain("ainda está em limpeza");
  });
});

describe("escrita: pendências", () => {
  beforeEach(() => {
    for (const f of Object.values(screen)) f.mockClear();
  });

  it("lista só pendências dos imóveis da chave; valor só com a permissão de valores", async () => {
    const { db } = opsDb();
    const all = await readTasks(db, caller(["tasks:read"]), [P1, P2], { status: "all", limit: 50, offset: 0 }, false);
    expect(all.data.map((t) => t.id).sort()).toEqual([T1, "t-p2"].sort());
    expect(JSON.stringify(all.data)).not.toContain("amount");
    const one = await readTasks(db, caller(["tasks:read"]), [P1], { status: "pending", limit: 50, offset: 0 }, true);
    expect(one.data).toHaveLength(1);
    expect(one.data[0]).toMatchObject({ id: T1, in_cleaning_checklist: true, financial: { amount_spent: 45 } });
  });

  it("cria a pendência na conta da chave pela rotina da tela; imóvel alheio nunca", async () => {
    const { db, writes } = opsDb();
    screen.createTask.mockResolvedValueOnce({ id: T1 });
    const input = { propertyId: P1, title: "Trocar lâmpada", description: null, category: "maintenance" as const, priority: "high" as const, dueDate: "2026-12-20" };
    const out = await createTaskViaKey(db, caller(ALL_WRITE), [P1], input);
    expect(screen.createTask.mock.calls[0]![0]).toEqual({ ownerId: OWNER, ...input });
    expect((screen.createTask.mock.calls[0]![1] as { userId: string }).userId).toBe(OWNER);
    expect(out.id).toBe(T1);
    expect(writes).toEqual([]);
    await expect(createTaskViaKey(db, caller(ALL_WRITE), [P1], { ...input, propertyId: P_OTHER })).rejects.toThrow("Imóvel não encontrado.");
    await expect(createTaskViaKey(db, caller(ALL_WRITE), [P1], { ...input, propertyId: P2 })).rejects.toThrow("Imóvel não encontrado.");
    expect(screen.createTask).toHaveBeenCalledTimes(1);
  });

  it("conclui só pendência da própria conta; gasto só com a permissão de alterar valores", async () => {
    const { db } = opsDb();
    await updateTaskViaKey(db, caller(["tasks:write"]), [P1], T1, { status: "done", resolutionNote: "Feito" });
    expect(screen.setTaskStatus.mock.calls[0]![0]).toEqual({ taskId: T1, status: "done", resolutionNote: "Feito" });
    await expect(updateTaskViaKey(db, caller(["tasks:write"]), [P1], T1, { status: "done", amountSpent: 80 })).rejects.toThrow(/finance:write/);
    await updateTaskViaKey(db, caller(["tasks:write", "finance:write"]), [P1], T1, { status: "done", amountSpent: 80.5 });
    expect(screen.setTaskStatus.mock.calls[1]![0]).toEqual({ taskId: T1, status: "done", amountSpentCents: 8050 });
    await expect(updateTaskViaKey(db, caller(ALL_WRITE), [P1], T_OTHER, { status: "canceled" })).rejects.toThrow("Pendência não encontrada.");
    await expect(updateTaskViaKey(db, caller(ALL_WRITE), [P1], "t-p2", { status: "canceled" })).rejects.toThrow("Pendência não encontrada.");
    expect(screen.setTaskStatus).toHaveBeenCalledTimes(2);
  });

  it("prestadores: só id, nome e situação, só da conta", async () => {
    const { db } = opsDb();
    expect(await readProviders(db, caller(["cleanings:read"]))).toEqual([{ id: PROV, name: "Maria Limpeza", status: "active", properties: [] }]);
  });
});

describe("escrita: dados do imóvel (Dossiê), sem dados de acesso", () => {
  beforeEach(() => {
    for (const f of Object.values(screen)) f.mockClear();
    audit.write.mockClear();
  });

  it("nenhum campo de acesso ou segredo é oferecido, nem a coluna dele é lida", () => {
    const keys = apiEditableFields().map((f) => f.key);
    for (const k of ["codigo_da_porta", "codigo_do_portao", "senha_do_wi_fi", "nome_da_rede_wi_fi", "instrucoes_da_porta", "instrucoes_do_portao", "instrucoes_de_check_in", "modo_de_acesso", "ponto_da_porta", "ponto_de_acesso", "telefone_do_anfitriao", "senhas_temporarias_por_reserva"]) {
      expect(keys, k).not.toContain(k);
      expect(apiFieldDef(k), k).toBeNull();
      expect(isProtectedField(k), k).toBe(true);
    }
    for (const col of [...FORBIDDEN_PROPERTY_COLUMNS, "access_mode", "lock_label", "gate_label"]) expect(apiFieldColumns()).not.toContain(col);
    expect(keys).toEqual(expect.arrayContaining(["horario_de_check_in", "horario_de_check_out", "limpeza_operacional", "descarte_de_lixo", "link_do_mapa", "regras_adicionais_da_casa"]));
  });

  it("lê os campos sem segredo; valor em dinheiro só com a permissão de valores", async () => {
    const { db } = opsDb();
    const plain = await readPropertyFields(db, P1, false);
    const text = JSON.stringify(plain);
    expect(text).not.toContain("1234");
    expect(text).not.toContain("segredo");
    expect(plain.find((f) => f.field === "descarte_de_lixo")).toMatchObject({ type: "text", value: "Lixeira azul" });
    const money = (rows: typeof plain) => (rows.find((f) => f.field === "limpeza_operacional") as { parts: Array<{ id: string; value?: unknown }> }).parts.find((p) => p.id === "price_normal");
    expect(money(plain)).not.toHaveProperty("value");
    expect(money(await readPropertyFields(db, P1, true))).toMatchObject({ value: 150 });
  });

  it("campo de acesso responde a regra, campo desconhecido é inválido, e nada é gravado", async () => {
    const { db } = opsDb();
    const run = (field: unknown, extra: Row = { value: "x" }) => updatePropertyField(db, caller(ALL_WRITE), [P1], P1, { field, ...extra });
    for (const k of ["codigo_da_porta", "senha_do_wi_fi", "modo_de_acesso", "instrucoes_do_portao"]) await expect(run(k)).rejects.toThrow(/não são alterados pela API/);
    await expect(run("campo_inventado")).rejects.toThrow(/não existe ou não pode ser alterado/);
    await expect(run("link_do_mapa", {})).rejects.toThrow(/"value"/);
    await expect(updatePropertyField(db, caller(ALL_WRITE), [P1], P_OTHER, { field: "link_do_mapa", value: "x" })).rejects.toThrow("Imóvel não encontrado.");
    expect(screen.saveRow).not.toHaveBeenCalled();
    expect(screen.saveParts).not.toHaveBeenCalled();
  });

  it("grava texto pela rotina do Dossiê, como o titular, e a trilha guarda só o nome do campo", async () => {
    const { db, writes } = opsDb();
    await updatePropertyField(db, caller(ALL_WRITE), [P1], P1, { field: "descarte_de_lixo", value: "Lixeira verde" });
    expect(screen.saveRow.mock.calls[0]![0]).toEqual({ propertyId: P1, rowId: "f:descarte_de_lixo", value: "Lixeira verde" });
    expect((screen.saveRow.mock.calls[0]![1] as { userId: string }).userId).toBe(OWNER);
    expect(writes).toEqual([]);
    const logged = lastAudit();
    expect(logged).toMatchObject({ action: "property_field_update", metadata: { via: "api_key", key_id: "key-1", field: "descarte_de_lixo" } });
    expect(JSON.stringify(logged)).not.toContain("Lixeira verde");
  });

  it("horário: muda só a parte enviada e devolve o resultado do envio ao Airbnb", async () => {
    const { db } = opsDb();
    const out = await updatePropertyField(db, caller(["properties:write"]), [P1], P1, { field: "horario_de_check_in", parts: { checkin_time: "16:00" } });
    expect(screen.saveParts.mock.calls[0]![0]).toEqual({ propertyId: P1, rowId: "f:horario_de_check_in", parts: { checkin_time: "16:00", checkin_time_max: "22:00" } });
    expect(out).toMatchObject({ field: "horario_de_check_in", airbnb: { sent: true, errors: [] } });
    await expect(updatePropertyField(db, caller(["properties:write"]), [P1], P1, { field: "horario_de_check_in", parts: { outra: "x" } })).rejects.toThrow(/não existe neste campo/);
  });

  it("valor da limpeza do imóvel só muda com a permissão de alterar valores", async () => {
    const { db } = opsDb();
    const patch = { field: "limpeza_operacional", parts: { price_normal: 180 } };
    await expect(updatePropertyField(db, caller(["properties:write", "finance:read"]), [P1], P1, patch)).rejects.toThrow(/finance:write/);
    expect(screen.saveParts).not.toHaveBeenCalled();
    await updatePropertyField(db, caller(["properties:write", "finance:write"]), [P1], P1, patch);
    expect(screen.saveParts.mock.calls[0]![0]).toEqual({
      propertyId: P1,
      rowId: "f:limpeza_operacional",
      parts: { price_normal: "18000", dur_normal: "120", price_full: "30000", dur_full: "240" },
    });
    // Sem a permissão de valores, a duração ainda pode mudar e o valor fica como está.
    await updatePropertyField(db, caller(["properties:write"]), [P1], P1, { field: "limpeza_operacional", parts: { dur_normal: 150 } });
    expect(screen.saveParts.mock.calls[1]![0]).toMatchObject({ parts: { price_normal: "15000", dur_normal: "150" } });
  });
});

// ============================== 17/12/2026: API elástica e as escritas que faltavam ==============================

const OWNER_A = "12121212-1212-4212-8212-121212121211";
const OWNER_B = "12121212-1212-4212-8212-121212121212";
const E1 = "99999999-9999-4999-8999-999999999991";
const E_NOPROP = "99999999-9999-4999-8999-999999999992";
const E_OTHER = "99999999-9999-4999-8999-999999999999";
const MANUAL = "ffffffff-ffff-4fff-8fff-fffffffffff1";

function elasticDb(listing: Row | null = {}) {
  const base = opsDb();
  const extra = fakeDb({
    property_listing_raw_data: listing
      ? [
          {
            property_id: P1,
            channex_channel_id: "ch",
            channex_rate_plan_id: "rp",
            sync_paused_at: null,
            normalized: { facts: [{ key: "tarefas_checkout", title: "Check-out", content: "Tirar o lixo" }] },
            raw_settings: {
              access_token: "TOKEN-SECRETO",
              booking_setting: { guest_controls: { allows_pets_as_host: true } },
              availability_rule: { default_min_nights: 2 },
              pricing_setting: {
                listing_currency: "BRL",
                default_daily_price: 777,
                standard_fees: [
                  { fee_type: "PASS_THROUGH_CLEANING_FEE", amount: 160, amount_type: "flat" },
                  { fee_type: "PASS_THROUGH_TAXA_NOVA_FEE", amount: 40, amount_type: "flat" },
                ],
              },
            },
            ...listing,
          },
        ]
      : [],
    property_faqs: [{ id: "q1", property_id: P1, question: "Tem berço?", answer: "Sim", position: 0 }, { id: "q2", property_id: P1, question: "Qual a senha do cofre?", answer: "4321", position: 1 }],
    property_owners: [
      { id: OWNER_A, account_owner_id: OWNER, name: "Ana Proprietária", trade_name: null, doc: "11122233344", phone: "+5545988887777", pix_key: "ana@pix" },
      { id: OWNER_B, account_owner_id: OWNER, name: "Bruno", trade_name: "Bruno Imóveis" },
      { id: "owner-x", account_owner_id: OTHER, name: "De outra conta" },
    ],
    owner_ledger_entries: [
      { id: E1, account_owner_id: OWNER, stakeholder_id: OWNER_A, direction: "payable", description: "Repasse", amount: "1200.50", due_date: "2026-12-20", paid_at: null, property_id: P1, created_at: "2026-12-01T00:00:00Z" },
      { id: E_NOPROP, account_owner_id: OWNER, stakeholder_id: OWNER_B, direction: "receivable", description: "Taxa", amount: 80, due_date: "2026-12-10", paid_at: "2026-12-11T00:00:00Z", property_id: null, created_at: "2026-12-02T00:00:00Z" },
      { id: E_OTHER, account_owner_id: OTHER, stakeholder_id: "owner-x", direction: "payable", description: "Alheio", amount: 5, due_date: "2026-12-20", paid_at: null, property_id: P_OTHER },
    ],
  });
  const db: ApiDb = {
    from(table: string) {
      if (["property_listing_raw_data", "property_faqs", "property_owners", "owner_ledger_entries"].includes(table)) return extra.db.from(table);
      if (table === "property_playbook_entries") {
        return fakeDb({
          property_playbook_entries: [
            { property_id: P1, field_key: "f:descarte_de_lixo", value: "Lixeira azul" },
            { property_id: P1, field_key: "custom:abc", value: "Vaga 12", custom_label: "Vaga da garagem", section_num: 1 },
            { property_id: P1, field_key: "custom:cred:1", value: "9999", custom_label: "Interfone", section_num: 2 },
            { property_id: P1, field_key: "custom:sec", value: "0000", custom_label: "Senha do alarme", section_num: 2 },
          ],
        }).db.from(table);
      }
      if (table === "properties") {
        return fakeDb({
          properties: [
            { id: P1, owner_id: OWNER, archived_at: null, owner_contact_id: OWNER_A, cleaning_price_normal_cents: 15000, cleaning_price_full_cents: null, checkin_time: "15:00", lock_code: "1234" },
            { id: P2, owner_id: OWNER, archived_at: null, owner_contact_id: OWNER_B },
          ],
        }).db.from(table);
      }
      return base.db.from(table);
    },
  };
  return { db, writes: base.writes };
}

describe("campos elásticos: o que entra ou sai do Dossiê e do anúncio entra ou sai da API", () => {
  beforeEach(() => {
    for (const f of Object.values(screen)) f.mockClear();
    audit.write.mockClear();
  });

  it("lê taxas e regras do anúncio, taxa nova que o Airbnb passou a expor e linhas criadas à mão, sem segredo", async () => {
    const { db } = elasticDb();
    const fields = await readPropertyFields(db, P1, false);
    const by = (k: string) => fields.find((f) => f.field === k) as Row | undefined;
    expect(by("taxa_de_limpeza")).toMatchObject({ type: "listing", kind: "money", value: 160, editable: true, money: true });
    expect(by("animais_de_estimacao")).toMatchObject({ kind: "bool", value: true, money: false });
    expect(by("estadia_minima")).toMatchObject({ kind: "int", value: 2 });
    // Taxa que não tem linha cadastrada: aparece sozinha.
    expect(by("anuncio_taxa__pass_through_taxa_nova_fee")).toMatchObject({ type: "listing", value: 40, money: true });
    expect(by("checklist_de_saida_anuncio")).toMatchObject({ kind: "list", value: "Tirar o lixo" });
    expect(by("custom:abc")).toMatchObject({ type: "custom", label: "Vaga da garagem", value: "Vaga 12" });
    expect(by("faq:q1")).toMatchObject({ type: "faq", value: "Sim" });
    expect(by("custom:cred:1")).toBeUndefined();
    expect(by("custom:sec")).toBeUndefined();
    expect(by("faq:q2")).toBeUndefined();
    // Fase 55: limites numéricos (min/max, ex.: 100000) não são valor do imóvel; ficam fora da busca por vazamento.
    const text = JSON.stringify(fields, (k, v) => (k === "min" || k === "max" ? undefined : v));
    for (const leak of ["TOKEN-SECRETO", "9999", "0000", "4321", "1234", "777"]) expect(text, leak).not.toContain(leak);
  });

  it("quando o Airbnb deixa de expor a taxa, o campo some; imóvel sem anúncio não tem campos de anúncio", async () => {
    const gone = await readPropertyFields(elasticDb({ raw_settings: { pricing_setting: { standard_fees: [] } } }).db, P1, false);
    expect(gone.find((f) => f.field === "anuncio_taxa__pass_through_taxa_nova_fee")).toBeUndefined();
    const none = await readPropertyFields(elasticDb(null).db, P1, false);
    expect(none.some((f) => (f as Row)["type"] === "listing")).toBe(false);
    expect(none.find((f) => f.field === "custom:abc")).toBeDefined();
  });

  it("taxa do anúncio só muda com a permissão de alterar valores e vai pela rotina do Dossiê que envia ao Airbnb", async () => {
    const { db, writes } = elasticDb();
    const patch = { field: "taxa_de_limpeza", value: 180 };
    await expect(updatePropertyField(db, caller(["properties:write"]), [P1], P1, patch)).rejects.toThrow(/finance:write/);
    expect(screen.pushListing).not.toHaveBeenCalled();
    const out = await updatePropertyField(db, caller(["properties:write", "finance:write"]), [P1], P1, patch);
    expect(screen.pushListing.mock.calls[0]![0]).toEqual({ propertyId: P1, patch: { fees: [{ fee_type: "PASS_THROUGH_CLEANING_FEE", amount: 180 }] } });
    expect(screen.pushListing.mock.calls[0]![1]).toMatchObject({ userId: OWNER });
    expect(screen.pushListing.mock.calls[0]![2]).toBe("api");
    expect(out).toMatchObject({ field: "taxa_de_limpeza", airbnb: { sent: true } });
    expect(writes).toEqual([]);
    expect(lastAudit()).toMatchObject({ action: "listing_field_update", metadata: { via: "api_key", field: "taxa_de_limpeza" } });
  });

  it("regra do anúncio muda sem a permissão de valores; taxa nova usa o mesmo caminho; simulação não registra", async () => {
    const { db } = elasticDb();
    await updatePropertyField(db, caller(["properties:write"]), [P1], P1, { field: "animais_de_estimacao", value: false });
    expect(screen.pushListing.mock.calls[0]![0]).toEqual({ propertyId: P1, patch: { guest_controls: { allows_pets_as_host: false } } });
    await updatePropertyField(db, caller(["properties:write", "finance:write"]), [P1], P1, { field: "anuncio_taxa__pass_through_taxa_nova_fee", value: 55 });
    expect(screen.pushListing.mock.calls[1]![0]).toEqual({ propertyId: P1, patch: { fees: [{ fee_type: "PASS_THROUGH_TAXA_NOVA_FEE", amount: 55 }] } });
    audit.write.mockClear();
    const sim = await updatePropertyField(db, caller(["properties:write"]), [P1], P1, { field: "estadia_minima", value: 3, dryRun: true });
    expect(screen.pushListing.mock.calls[2]![0]).toEqual({ propertyId: P1, patch: { availability: { default_min_nights: 3 } }, dryRun: true });
    expect(sim).toMatchObject({ dry_run: true });
    expect(audit.write).not.toHaveBeenCalled();
  });

  it("recusa do Airbnb, valor inválido e anúncio pausado respondem com o motivo e nada é enviado a mais", async () => {
    const { db } = elasticDb();
    screen.pushListing.mockResolvedValueOnce({ ok: false, sent: [], errors: ["O Airbnb não aceitou a taxa."] });
    await expect(updatePropertyField(db, caller(ALL_WRITE), [P1], P1, { field: "taxa_de_limpeza", value: 10 })).rejects.toThrow("O Airbnb não aceitou a taxa.");
    await expect(updatePropertyField(db, caller(ALL_WRITE), [P1], P1, { field: "taxa_de_limpeza", value: "cem" })).rejects.toThrow(/número inteiro/);
    await expect(updatePropertyField(db, caller(ALL_WRITE), [P1], P1, { field: "animais_de_estimacao", value: "sim" })).rejects.toThrow(/true ou false/);
    const paused = elasticDb({ sync_paused_at: "2026-12-01T00:00:00Z" }).db;
    await expect(updatePropertyField(paused, caller(ALL_WRITE), [P1], P1, { field: "taxa_de_limpeza", value: 10 })).rejects.toThrow(/não está conectado/);
    expect(screen.pushListing).toHaveBeenCalledTimes(1);
  });

  it("tarefas de check-out do anúncio vão pela linha do Dossiê; linha manual é alterada, criada e excluída pela rotina da tela", async () => {
    const { db } = elasticDb();
    await updatePropertyField(db, caller(["properties:write"]), [P1], P1, { field: "checklist_de_saida_anuncio", value: ["Tirar o lixo", "Fechar as janelas"] });
    expect(screen.saveRow.mock.calls[0]![0]).toEqual({ propertyId: P1, rowId: "f:checklist_de_saida_anuncio", value: "Tirar o lixo\nFechar as janelas" });
    await updatePropertyField(db, caller(["properties:write"]), [P1], P1, { field: "custom:abc", value: "Vaga 14" });
    expect(screen.saveRow.mock.calls[1]![0]).toEqual({ propertyId: P1, rowId: "custom:abc", value: "Vaga 14" });
    await expect(updatePropertyField(db, caller(ALL_WRITE), [P1], P1, { field: "custom:cred:1", value: "x" })).rejects.toThrow(/não existe ou não pode/);
    await expect(updatePropertyField(db, caller(ALL_WRITE), [P1], P1, { field: "custom:sec", value: "x" })).rejects.toThrow(/não existe ou não pode/);

    await addPropertyField(db, caller(["properties:write"]), [P1], P1, { label: "Lixeira", value: "No térreo", section: 3, audience: "P" });
    expect(screen.addRow.mock.calls[0]![0]).toEqual({ propertyId: P1, label: "Lixeira", value: "No térreo", section: 3, audience: "P" });
    await expect(addPropertyField(db, caller(ALL_WRITE), [P1], P1, { label: "Senha do Wi-Fi", value: "x", section: 3, audience: "I" })).rejects.toThrow(/não são alterados pela API/);
    await expect(addPropertyField(db, caller(ALL_WRITE), [P1], P_OTHER, { label: "Lixeira", value: "x", section: 3, audience: "I" })).rejects.toThrow("Imóvel não encontrado.");
    expect(screen.addRow).toHaveBeenCalledTimes(1);

    await removePropertyField(db, caller(["properties:write"]), [P1], P1, "custom:abc");
    expect(screen.deleteRow.mock.calls[0]![0]).toEqual({ propertyId: P1, rowId: "custom:abc" });
    await removePropertyField(db, caller(["properties:write"]), [P1], P1, "descarte_de_lixo");
    expect(screen.deleteRow.mock.calls[1]![0]).toEqual({ propertyId: P1, rowId: "f:descarte_de_lixo" });
    await expect(removePropertyField(db, caller(ALL_WRITE), [P1], P1, "taxa_de_limpeza")).rejects.toThrow(/não é excluído/);
    await expect(removePropertyField(db, caller(ALL_WRITE), [P1], P1, "codigo_da_porta")).rejects.toThrow(/não são alterados pela API/);
    await expect(removePropertyField(db, caller(ALL_WRITE), [P1], P1, "custom:cred:1")).rejects.toThrow(/não existe ou não pode/);
    expect(screen.deleteRow).toHaveBeenCalledTimes(2);
  });
});

describe("escrita: limpeza manual e valor de uma limpeza", () => {
  beforeEach(() => {
    for (const f of Object.values(screen)) f.mockClear();
    audit.write.mockClear();
  });
  const input = { propertyId: P1, providerId: PROV, date: "2026-12-20", cleaningType: "normal" as const, note: null, reservationId: null, onConflict: "ask" as const };

  it("sem valor informado usa o valor cadastrado do imóvel; informar valor exige a permissão de alterar valores", async () => {
    const { db, writes } = elasticDb();
    const out = await createManualCleaningViaKey(db, caller(["cleanings:write"]), [P1], input);
    expect(screen.createManual.mock.calls[0]![0]).toMatchObject({ ownerId: OWNER, propertyId: P1, providerId: PROV, date: "2026-12-20", cleaningType: "normal", cents: 15000, onConflict: "ask" });
    expect((screen.createManual.mock.calls[0]![1] as { userId: string }).userId).toBe(OWNER);
    expect(out).toMatchObject({ id: MANUAL, property_id: P1, mode: "created", scheduled_for: "2026-12-20" });
    expect(writes).toEqual([]);
    expect(lastAudit()).toMatchObject({ action: "manual_cleaning_create", metadata: { via: "api_key", key_id: "key-1" } });

    await expect(createManualCleaningViaKey(db, caller(["cleanings:write"]), [P1], { ...input, price: 200 })).rejects.toThrow(/finance:write/);
    await createManualCleaningViaKey(db, caller(["cleanings:write", "finance:write"]), [P1], { ...input, price: 200 });
    expect(screen.createManual.mock.calls[1]![0]).toMatchObject({ cents: 20000 });
  });

  it("tipo sem valor cadastrado, imóvel alheio, reserva que já tem limpeza e substituição sem permissão são recusados", async () => {
    const { db } = elasticDb();
    await expect(createManualCleaningViaKey(db, caller(["cleanings:write"]), [P1], { ...input, cleaningType: "completa" })).rejects.toThrow(/não tem valor de limpeza cadastrado/);
    await expect(createManualCleaningViaKey(db, caller(ALL_WRITE), [P1], { ...input, propertyId: P_OTHER })).rejects.toThrow("Imóvel não encontrado.");
    await expect(createManualCleaningViaKey(db, caller(["cleanings:write"]), [P1], { ...input, onConflict: "replace" })).rejects.toThrow(/finance:write/);
    expect(screen.createManual).not.toHaveBeenCalled();
    screen.createManual.mockResolvedValueOnce({ ok: false, conflict: { statusId: "x" } });
    await expect(createManualCleaningViaKey(db, caller(["cleanings:write"]), [P1], input)).rejects.toThrow(/já tem limpeza/);
    screen.createManual.mockRejectedValueOnce(new Error("Este prestador não pertence à conta deste imóvel."));
    await expect(createManualCleaningViaKey(db, caller(["cleanings:write"]), [P1], input)).rejects.toThrow(/não pertence à conta/);
  });

  it("limpeza criada à mão é concluída pela rotina própria, sem pessoa como autora", async () => {
    const { db } = elasticDb();
    await completeCleaning(db, caller(["cleanings:write"]), [P1], { reservationId: null, cleaningId: MANUAL, cleaningType: "normal", performed: true });
    expect(screen.concludeManual.mock.calls[0]).toEqual([{ statusId: MANUAL }, { supabase: db, userId: OWNER, doneBy: null }]);
    await completeCleaning(db, caller(["cleanings:write"]), [P1], { reservationId: null, cleaningId: MANUAL, cleaningType: "normal", performed: false });
    expect(screen.concludeManual.mock.calls[1]![0]).toEqual({ statusId: MANUAL, skip: true });
    expect(screen.advance).not.toHaveBeenCalled();
  });

  it("ajusta o valor só daquela limpeza, pela rotina da tela; limpeza alheia ou fora da fila não", async () => {
    const { db, writes } = elasticDb();
    const out = await setCleaningPrice(db, caller(["finance:write"]), [P1], { reservationId: RES_OK, cleaningId: null, price: 175.5, reason: "Sujeira extra" });
    expect(screen.setPrice.mock.calls[0]![0]).toEqual({ statusId: "co-ok", cents: 17550, reason: "Sujeira extra" });
    expect((screen.setPrice.mock.calls[0]![1] as { userId: string }).userId).toBe(OWNER);
    expect(out).toMatchObject({ reservation_id: RES_OK, provider_price: 175.5 });
    expect(writes).toEqual([]);
    await expect(setCleaningPrice(db, caller(["finance:write"]), [P1], { reservationId: RES_OTHER, cleaningId: null, price: 10, reason: null })).rejects.toThrow("Limpeza não encontrada.");
    await expect(setCleaningPrice(db, caller(["finance:write"]), [P1], { reservationId: RES_FUTURE, cleaningId: null, price: 10, reason: null })).rejects.toThrow(/ainda não está na fila/);
    await expect(setCleaningPrice(db, caller(["finance:write"]), [P1], { reservationId: RES_NOSHOW, cleaningId: null, price: 10, reason: null })).rejects.toThrow(/Não Compareceu/);
    await expect(setCleaningPrice(db, caller(["finance:write"]), [P1], { reservationId: RES_OK, cleaningId: null, price: -1, reason: null })).rejects.toThrow(/valor em reais/);
    expect(screen.setPrice).toHaveBeenCalledTimes(1);
  });
});

describe("financeiro do proprietário", () => {
  beforeEach(() => {
    for (const f of Object.values(screen)) f.mockClear();
    audit.write.mockClear();
  });
  const q = { ownerId: null, status: "all" as const, from: null, to: null, limit: 50, offset: 0 };

  it("lê só os lançamentos e proprietários da própria conta; documento, telefone e Pix nunca saem", async () => {
    const { db } = elasticDb();
    const page = await readLedger(db, caller(["finance:read"]), [P1, P2], false, q);
    expect(page.data.map((e) => e.id).sort()).toEqual([E1, E_NOPROP].sort());
    expect(page.data.find((e) => e.id === E1)).toEqual({ id: E1, owner_id: OWNER_A, property_id: P1, direction: "payable", description: "Repasse", amount: 1200.5, currency: "BRL", due_date: "2026-12-20", paid: false, paid_at: null, created_at: "2026-12-01T00:00:00Z" });
    expect((await readLedger(db, caller(["finance:read"]), [P1, P2], false, { ...q, status: "paid" })).data.map((e) => e.id)).toEqual([E_NOPROP]);
    const owners = await readOwners(db, caller(["finance:read"]), [P1, P2]);
    expect(owners).toEqual([{ id: OWNER_A, name: "Ana Proprietária" }, { id: OWNER_B, name: "Bruno Imóveis" }]);
  });

  it("chave restrita a um imóvel só vê os lançamentos e o proprietário desse imóvel", async () => {
    const { db } = elasticDb();
    const restricted = caller(["finance:read", "finance:write"], [P1]);
    expect((await readLedger(db, restricted, [P1], true, q)).data.map((e) => e.id)).toEqual([E1]);
    expect(await readOwners(db, restricted, [P1])).toEqual([{ id: OWNER_A, name: "Ana Proprietária" }]);
    await expect(updateLedgerEntry(db, restricted, [P1], E_NOPROP, { paid: true })).rejects.toThrow("Lançamento não encontrado.");
    await expect(createLedgerEntry(db, restricted, [P1], { ownerId: OWNER_A, direction: "payable", description: "x", amount: 1, dueDate: "2026-12-20", propertyId: null, paid: false })).rejects.toThrow(/restrita a imóveis/);
    expect(screen.saveLedger).not.toHaveBeenCalled();
  });

  it("cria, altera e exclui pela rotina da Ficha do Proprietário, na conta da chave", async () => {
    const { db, writes } = elasticDb();
    const c = caller(["finance:read", "finance:write"]);
    await createLedgerEntry(db, c, [P1, P2], { ownerId: OWNER_A, direction: "payable", description: "Repasse", amount: 300, dueDate: "2026-12-22", propertyId: P1, paid: false });
    expect(screen.saveLedger.mock.calls[0]![0]).toEqual({ ownerId: OWNER_A, accountOwnerId: OWNER, direction: "payable", description: "Repasse", amount: 300, dueDate: "2026-12-22", propertyId: P1, paid: false });
    expect((screen.saveLedger.mock.calls[0]![1] as { userId: string }).userId).toBe(OWNER);
    expect(lastAudit()).toMatchObject({ action: "owner_ledger_entry_create", metadata: { via: "api_key", key_id: "key-1" } });

    // Só o que foi enviado muda: o resto vem do lançamento guardado.
    await updateLedgerEntry(db, c, [P1, P2], E1, { paid: true });
    expect(screen.saveLedger.mock.calls[1]![0]).toEqual({ id: E1, ownerId: OWNER_A, accountOwnerId: OWNER, direction: "payable", description: "Repasse", amount: 1200.5, dueDate: "2026-12-20", propertyId: P1, paid: true });

    await removeLedgerEntry(db, c, [P1, P2], E1);
    expect(screen.deleteLedger.mock.calls[0]![0]).toEqual({ id: E1, ownerId: OWNER_A, accountOwnerId: OWNER });
    expect(writes).toEqual([]);
  });

  it("lançamento de outra conta e imóvel alheio respondem não encontrado, sem chamar a rotina", async () => {
    const { db } = elasticDb();
    const c = caller(["finance:read", "finance:write"]);
    await expect(updateLedgerEntry(db, c, [P1], E_OTHER, { paid: true })).rejects.toThrow("Lançamento não encontrado.");
    await expect(removeLedgerEntry(db, c, [P1], E_OTHER)).rejects.toThrow("Lançamento não encontrado.");
    await expect(createLedgerEntry(db, c, [P1], { ownerId: OWNER_A, direction: "payable", description: "x", amount: 1, dueDate: "2026-12-20", propertyId: P_OTHER, paid: false })).rejects.toThrow("Imóvel não encontrado.");
    expect(screen.saveLedger).not.toHaveBeenCalled();
    expect(screen.deleteLedger).not.toHaveBeenCalled();
  });
});


// ============================== 17/12/2026: tudo que a conta permite (documentos, contratos, cadastros, atendimento, acessos) ==============================
import { apiAccessFieldDef, apiAccessFields } from "../property-fields";
import { contractById, readAccessFields, readContracts, readConversations, readDocumentFile, readDocuments, readMessages, readStakeholders, stakeholderById } from "../read-account.server";
import { removeDocument, saveStakeholderViaKey, sendConversationMessage, stakeholderPatchOf, syncContracts, updateAccessField, uploadDocument } from "../write-account.server";

describe("tudo que a conta permite: documentos, contratos, cadastros, atendimento e acessos", () => {
  const OWN1 = "dddddddd-dddd-4ddd-8ddd-ddddddddddd1"; // proprietário do imóvel P1
  const OWN2 = "dddddddd-dddd-4ddd-8ddd-ddddddddddd2"; // proprietário do imóvel P2
  const OWN_OTHER = "dddddddd-dddd-4ddd-8ddd-ddddddddddd3";
  const DOC1 = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1";
  const DOC_OTHER = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3";
  const CONV1 = "ffffffff-ffff-4fff-8fff-fffffffffff1";
  const CONV_OTHER = "ffffffff-ffff-4fff-8fff-fffffffffff3";
  const caller = (scopes: string[], propertyIds: string[] | null = null) => ({ keyId: "key-1", ownerId: OWNER, scopes: scopes as never, propertyIds });
  const world = () =>
    fakeDb({
      properties: [
        { id: P1, owner_id: OWNER, owner_contact_id: OWN1, lock_code: "4321", wifi_password: "casa123", wifi_ssid: "Studio", gate_code: "77", lock_instructions: "Gire a maçaneta" },
        { id: P2, owner_id: OWNER, owner_contact_id: OWN2 },
        { id: P_OTHER, owner_id: OTHER, owner_contact_id: OWN_OTHER, lock_code: "0000" },
      ],
      property_owners: [
        { id: OWN1, account_owner_id: OWNER, name: "Carla Dias", doc: "52998224725", doc_type: "cpf", person_type: "pf", email: "carla@x.com", status: "paused", city: "Foz", is_company: false, company: null },
        { id: OWN2, account_owner_id: OWNER, name: "Bruno Sá", status: "active" },
        { id: OWN_OTHER, account_owner_id: OTHER, name: "Alheio", status: "active" },
      ],
      service_providers: [{ id: "p-1", account_owner_id: OWNER, name: "Ana Limpezas", status: "active", categories: ["limpeza"], category: "limpeza" }],
      property_providers: [{ id: "pp-1", account_owner_id: OWNER, property_id: P1, provider_id: "p-1" }],
      owner_loose_documents: [
        { id: DOC1, account_owner_id: OWNER, stakeholder_id: OWN1, name: "Contrato", size_bytes: 1200, created_at: "2026-12-01T10:00:00Z", storage_path: "x/y/z.pdf" },
        { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2", account_owner_id: OWNER, stakeholder_id: OWN2, name: "Procuração", size_bytes: 800, created_at: "2026-12-02T10:00:00Z" },
        { id: DOC_OTHER, account_owner_id: OTHER, stakeholder_id: OWN_OTHER, name: "De outra conta", size_bytes: 1, created_at: "2026-12-03T10:00:00Z" },
      ],
      clicksign_documents: [
        { id: "c-1", account_owner_id: OWNER, property_id: P1, name: "Gestão Studio 101", status: "closed", signers: [{ name: "Carla Dias", email: "carla@x.com", key: "k1", phone_number: "45999" }], url_signed: "https://s3/x", raw: { a: 1 }, stakeholder_type: "owner", stakeholder_id: OWN1 },
        { id: "c-2", account_owner_id: OWNER, property_id: P2, name: "Gestão Studio 102", status: "draft", signers: [] },
        { id: "c-3", account_owner_id: OTHER, property_id: P_OTHER, name: "Alheio", status: "closed", signers: [] },
      ],
      property_chat_conversations: [
        { id: CONV1, property_id: P1, guest_name: "Maria", guest_session_id: "airbnb:abc", status: "needs_human", ai_paused: true, assigned_to: null, last_message_at: "2026-12-10T10:00:00Z" },
        { id: CONV_OTHER, property_id: P_OTHER, guest_name: "Alheia", guest_session_id: "wa:1", status: "ai", ai_paused: false, last_message_at: "2026-12-10T11:00:00Z" },
      ],
      property_chat_messages: [
        { id: "m1", conversation_id: CONV1, created_at: "2026-12-10T09:59:00Z", sender_type: "guest", channel: "airbnb", content: "Posso entrar mais cedo?", is_internal_note: false, sender_user_id: "u-1", ai_cost_usd: 0.01 },
        { id: "m2", conversation_id: CONV_OTHER, created_at: "2026-12-10T10:59:00Z", sender_type: "guest", channel: "whatsapp", content: "de outra conta", is_internal_note: false },
      ],
      property_playbook_entries: [{ property_id: P1, field_key: "f:fechadura_eletronica", value: "Sim, na porta principal" }],
    });
  const lastAudit = () => (audit.write.mock.calls.at(-1) as unknown as [string, Record<string, unknown>])[1];
  beforeEach(() => Object.values(acct).forEach((f) => f.mockClear()));

  it("documentos: só os da própria conta; chave restrita a um imóvel só vê os do proprietário desse imóvel", async () => {
    const { db } = world();
    const all = await readDocuments(db, caller(["documents:read"]), [P1, P2], { ownerId: null, limit: 50, offset: 0 });
    expect(all.data.map((d) => d.name).sort()).toEqual(["Contrato", "Procuração"]);
    expect(JSON.stringify(all.data)).not.toContain("storage_path");
    const one = await readDocuments(db, caller(["documents:read"], [P1]), [P1], { ownerId: null, limit: 50, offset: 0 });
    expect(one.data.map((d) => d.name)).toEqual(["Contrato"]);
    await expect(readDocumentFile(db, caller(["documents:read"]), [P1, P2], DOC_OTHER)).rejects.toThrow("Documento não encontrado.");
    expect(acct.docFile).not.toHaveBeenCalled();
    const file = await readDocumentFile(db, caller(["documents:read"]), [P1, P2], DOC1);
    expect(file).toMatchObject({ id: DOC1, content_type: "application/pdf", content_base64: "JVBERi0x" });
    expect(acct.docFile).toHaveBeenCalledWith({ id: DOC1 }, expect.objectContaining({ userId: OWNER }));
  });

  it("documentos: envia e exclui pela rotina da Ficha, na conta da chave; proprietário alheio nunca; a trilha não guarda o arquivo", async () => {
    const { db, writes } = world();
    await expect(uploadDocument(db, caller(["documents:write"]), [P1, P2], { ownerId: OWN_OTHER, name: "x", base64: "JVBERi0x" })).rejects.toThrow("Proprietário não encontrado.");
    await expect(uploadDocument(db, caller(["documents:write"], [P1]), [P1], { ownerId: OWN2, name: "x", base64: "JVBERi0x" })).rejects.toThrow("Proprietário não encontrado.");
    await expect(uploadDocument(db, caller(["documents:write"]), [P1, P2], { ownerId: OWN1, name: "x", base64: "não é base64!" })).rejects.toThrow("base64");
    expect(acct.uploadDoc).not.toHaveBeenCalled();
    await uploadDocument(db, caller(["documents:write"]), [P1, P2], { ownerId: OWN1, name: "Laudo", base64: "JVBERi0x" }).catch(() => undefined); // o falso banco não tem a linha nova
    expect(acct.uploadDoc).toHaveBeenCalledWith({ ownerId: OWN1, accountOwnerId: OWNER, name: "Laudo", base64: "JVBERi0x" }, expect.objectContaining({ userId: OWNER }));
    expect(JSON.stringify(lastAudit())).not.toContain("JVBERi0x");
    expect(lastAudit()).toMatchObject({ action: "owner_loose_doc_upload", metadata: { via: "api_key", key_id: "key-1" } });
    await expect(removeDocument(db, caller(["documents:write"]), [P1, P2], DOC_OTHER)).rejects.toThrow("Documento não encontrado.");
    expect(acct.deleteDoc).not.toHaveBeenCalled();
    expect(await removeDocument(db, caller(["documents:write"]), [P1, P2], DOC1)).toEqual({ id: DOC1, removed: true });
    expect(writes).toEqual([]);
  });

  it("contratos: situação e signatários, sem link salvo, telefone nem dado bruto; sincronizar é da conta inteira", async () => {
    const { db } = world();
    const page = await readContracts(db, caller(["contracts:read"]), [P1, P2], false, { status: null, limit: 50, offset: 0 });
    expect(page.data.map((c) => c.name).sort()).toEqual(["Gestão Studio 101", "Gestão Studio 102"]);
    const signed = page.data.find((c) => c.id === "c-1")!;
    expect(signed).toMatchObject({ status: "signed", signers: [{ name: "Carla Dias", email: "carla@x.com" }] });
    expect(JSON.stringify(page.data)).not.toMatch(/s3|45999|"raw"|"key"/);
    const restricted = await readContracts(db, caller(["contracts:read"], [P1]), [P1], true, { status: null, limit: 50, offset: 0 });
    expect(restricted.data.map((c) => c.id)).toEqual(["c-1"]);
    await expect(contractById(db, caller(["contracts:read"]), [P1, P2], "c-3")).rejects.toThrow("Contrato não encontrado.");
    await expect(syncContracts(db, caller(["contracts:write"], [P1]))).rejects.toThrow("conta inteira");
    expect(acct.syncContracts).not.toHaveBeenCalled();
    expect(await syncContracts(db, caller(["contracts:write"]))).toEqual({ synced: true, total: 3, new: 2, updated: 1 });
    expect(acct.syncContracts).toHaveBeenCalledWith({ overwriteContractStart: false }, expect.objectContaining({ userId: OWNER }));
  });

  it("cadastros: lê só os da conta; a alteração mescla com o que já existe e nunca muda a situação", async () => {
    const { db, writes } = world();
    expect((await readStakeholders(db, caller(["stakeholders:read"]), [P1, P2], "owner")).map((o) => o.name).sort()).toEqual(["Bruno Sá", "Carla Dias"]);
    expect((await readStakeholders(db, caller(["stakeholders:read"], [P1]), [P1], "owner")).map((o) => o.name)).toEqual(["Carla Dias"]);
    expect((await readStakeholders(db, caller(["stakeholders:read"]), [P1, P2], "provider"))[0]).toMatchObject({ name: "Ana Limpezas", categories: ["limpeza"] });
    // Chave restrita a imóveis: só os prestadores vinculados a esses imóveis (p-1 está no P1, não no P2).
    expect((await readStakeholders(db, caller(["stakeholders:read"], [P1]), [P1], "provider")).map((o) => o.name)).toEqual(["Ana Limpezas"]);
    expect(await readStakeholders(db, caller(["stakeholders:read"], [P2]), [P2], "provider")).toEqual([]);
    await expect(stakeholderById(db, caller(["stakeholders:read"], [P2]), [P2], "provider", "p-1")).rejects.toThrow("Cadastro não encontrado.");
    await saveStakeholderViaKey(db, caller(["stakeholders:write"]), [P1, P2], "owner", OWN1, { phone: "45999990000" });
    const [sent, ctx] = acct.saveStakeholder.mock.calls[0]!;
    expect(sent).toMatchObject({ kind: "owner", id: OWN1, accountOwnerId: OWNER, name: "Carla Dias", doc: "52998224725", email: "carla@x.com", phone: "45999990000", status: "paused" });
    expect(ctx).toMatchObject({ userId: OWNER });
    expect(lastAudit()).toMatchObject({ action: "stakeholder_update", metadata: { via: "api_key", changed: ["phone"] } });
    await expect(saveStakeholderViaKey(db, caller(["stakeholders:write"]), [P1, P2], "owner", OWN_OTHER, { phone: "1" })).rejects.toThrow("Cadastro não encontrado.");
    await expect(saveStakeholderViaKey(db, caller(["stakeholders:write"], [P1]), [P1], "owner", OWN1, { phone: "1" })).rejects.toThrow("conta inteira");
    await expect(saveStakeholderViaKey(db, caller(["stakeholders:write"]), [P1, P2], "provider", null, {})).rejects.toThrow("name");
    expect(acct.saveStakeholder).toHaveBeenCalledTimes(1);
    expect(() => stakeholderPatchOf({ status: "canceled", name: 5 })).toThrow('"name"');
    expect(stakeholderPatchOf({ status: "canceled", email: "a@b.c", notes: null })).toEqual({ email: "a@b.c", notes: null });
    expect(writes).toEqual([]);
  });

  it("atendimento: só conversas dos imóveis da chave; a mensagem sai pela rotina de envio humano, como o titular", async () => {
    const { db, writes } = world();
    const list = await readConversations(db, [P1, P2], { status: null, limit: 50, offset: 0 });
    expect(list.data).toHaveLength(1);
    expect(list.data[0]).toMatchObject({ id: CONV1, channel: "airbnb", status: "needs_human", ai_paused: true });
    const msgs = await readMessages(db, [P1, P2], CONV1, { limit: 50, offset: 0 });
    expect(msgs.data[0]).toMatchObject({ from: "guest", text: "Posso entrar mais cedo?" });
    expect(JSON.stringify(msgs.data)).not.toMatch(/sender_user_id|ai_cost/);
    await expect(readMessages(db, [P1, P2], CONV_OTHER, { limit: 50, offset: 0 })).rejects.toThrow("Conversa não encontrada.");
    await expect(sendConversationMessage(db, caller(["chat:write"]), [P1, P2], CONV_OTHER, { content: "oi", internalNote: false })).rejects.toThrow("Conversa não encontrada.");
    expect(acct.sendMessage).not.toHaveBeenCalled();
    const sent = await sendConversationMessage(db, caller(["chat:write"]), [P1, P2], CONV1, { content: "Pode sim, a partir das 13h.", internalNote: false });
    expect(sent).toMatchObject({ sent: true, message_id: "m-new", channel: "airbnb" });
    expect(acct.sendMessage).toHaveBeenCalledWith({ conversationId: CONV1, content: "Pode sim, a partir das 13h.", internalNote: false }, expect.objectContaining({ userId: OWNER }));
    expect(JSON.stringify(lastAudit())).not.toContain("13h");
    acct.sendMessage.mockRejectedValueOnce(new Error("Esta conversa está com outro atendente."));
    await expect(sendConversationMessage(db, caller(["chat:write"]), [P1, P2], CONV1, { content: "x", internalNote: false })).rejects.toThrow("outro atendente");
    expect(writes).toEqual([]);
  });

  it("acessos: os campos de acesso do Dossiê ficam fora dos campos comuns e só saem pela rota própria", async () => {
    const access = apiAccessFields().map((d) => d.key);
    const common = apiEditableFields().map((d) => d.key);
    expect(access).toEqual(expect.arrayContaining(["codigo_da_porta", "codigo_do_portao", "senha_do_wi_fi", "nome_da_rede_wi_fi", "instrucoes_da_porta"]));
    expect(access.filter((k) => common.includes(k))).toEqual([]);
    for (const col of apiAccessFields().map((d) => d.column).filter(Boolean)) expect(apiFieldColumns()).not.toContain(col);
    const { db } = world();
    const fields = await readAccessFields(db, P1);
    const value = (k: string) => fields.find((f) => f.field === k)?.value;
    expect(value("codigo_da_porta")).toBe("4321");
    expect(value("senha_do_wi_fi")).toBe("casa123");
    expect(value("fechadura_eletronica")).toBe("Sim, na porta principal");
  });

  it("acessos: altera um dado pela rotina do Dossiê; a trilha guarda só o nome do campo; campo comum e imóvel alheio são recusados", async () => {
    const { db, writes } = world();
    screen.saveRow.mockClear();
    const c = caller(["access:write"]);
    await updateAccessField(db, c, [P1, P2], P1, { field: "codigo_da_porta", value: "9911" });
    expect(screen.saveRow).toHaveBeenCalledWith({ propertyId: P1, rowId: "f:codigo_da_porta", value: "9911" }, expect.objectContaining({ userId: OWNER }));
    expect(lastAudit()).toMatchObject({ action: "property_access_update", metadata: { via: "api_key", field: "codigo_da_porta" } });
    expect(JSON.stringify(lastAudit())).not.toContain("9911");
    screen.saveRow.mockClear();
    await expect(updateAccessField(db, c, [P1, P2], P_OTHER, { field: "codigo_da_porta", value: "1" })).rejects.toThrow("Imóvel não encontrado.");
    await expect(updateAccessField(db, c, [P1, P2], P1, { field: "como_chegar", value: "x" })).rejects.toThrow("não é um dado de acesso");
    await expect(updateAccessField(db, c, [P1, P2], P1, { field: "codigo_da_porta", value: 1234 })).rejects.toThrow('"value"');
    expect(screen.saveRow).not.toHaveBeenCalled();
    expect(apiAccessFieldDef("como_chegar")).toBeNull();
    expect(writes).toEqual([]);
  });

  it("acessos e atendimento exigem a permissão própria: a chave comum recebe 403 e nada é lido", async () => {
    const key = generateApiKey();
    const { db } = await seed(key, { scopes: ["properties:read", "properties:write", "finance:read"] });
    const read = vi.fn(async () => ({ data: [] }));
    for (const scope of ["access:read", "chat:read", "documents:read", "stakeholders:read", "contracts:read"] as const) {
      const h = apiHandlers({ GET: { scope, run: read } }, async () => db);
      expect((await h.GET({ request: req(key) })).status).toBe(403);
    }
    expect(read).not.toHaveBeenCalled();
  });

  it("as leituras e escritas da conta não gravam por conta própria: só chamam as rotinas da tela", () => {
    const dir = join(process.cwd(), "src/lib/public-api");
    const read = readFileSync(join(dir, "read-account.server.ts"), "utf8");
    const write = readFileSync(join(dir, "write-account.server.ts"), "utf8");
    for (const code of [read, write]) expect(code).not.toMatch(/\.(insert|update|upsert|delete|rpc)\(/);
    for (const mod of ["owner-finance.functions", "clicksign.functions", "stakeholders.functions", "handoff.functions", "playbook.functions"]) expect(write, mod).toContain(`import("@/lib/${mod}")`);
    expect(read).not.toMatch(/api_token_encrypted|webhook_secret/);
  });
});

describe("repasses: destino e divisão anfitrião/coanfitrião, do que a Channex guardou e da estimativa marcada", () => {
  const HOST = "Anfitrião Sigma";
  const base = { id: "x", property_id: P1, status: "confirmed" };

  it("divisão conhecida: anfitrião + coanfitrião fecham com o repasse líquido total", () => {
    const p = projectPayout({ ...base, net_total: 449.84, cohost_payout: 203.56 }, HOST, null);
    expect(p.recipients).toEqual([
      { role: "host", label: HOST, amount: 246.28, percent: 54.75, destination_label: null, estimated: false },
      { role: "cohost", label: null, amount: 203.56, percent: 45.25, destination_label: null, estimated: false },
    ]);
    expect(p.recipients.reduce((s, r) => s + (r.amount ?? 0), 0)).toBeCloseTo(449.84, 2);
    expect(p.amounts_reconciled).toBe(true);
  });

  it("coanfitrião zero: tudo para o anfitrião", () => {
    const p = projectPayout({ ...base, net_total: 700, cohost_payout: 0 }, HOST, null);
    expect(p.recipients).toEqual([{ role: "host", label: HOST, amount: 700, percent: 100, destination_label: null, estimated: false }]);
    expect(p.amounts_reconciled).toBe(true);
  });

  it("Channex sem o valor do coanfitrião: divisão desconhecida, nada é presumido", () => {
    for (const row of [{ ...base, net_total: 700, cohost_payout: null }, { ...base, net_total: null, cohost_payout: 50 }, { ...base }]) {
      const p = projectPayout(row, HOST, null);
      expect(p.recipients).toEqual([]);
      expect(p.amounts_reconciled).toBeNull();
    }
  });

  it("estimativa (decisão do titular, 17/12): sem divisão real, usa a estimativa do banco, sempre marcada e separada", () => {
    const basis = { rule: "limpeza_mais_pct", pct: 23, base_reservation_id: "r-base" };
    const p = projectPayout({ ...base, net_total: 1000, cohost_payout: null, cohost_payout_estimate: 307, cohost_estimate_basis: basis }, HOST, null);
    expect(p.split_source).toBe("estimate");
    expect(p.estimate_basis).toEqual({ rule: "limpeza_mais_pct", percent: 23, base_reservation_id: "r-base" });
    expect(p.recipients).toEqual([
      { role: "host", label: HOST, amount: 693, percent: 69.3, destination_label: null, estimated: true },
      { role: "cohost", label: null, amount: 307, percent: 30.7, destination_label: null, estimated: true },
    ]);
    expect(p.amounts_reconciled).toBe(true);
    // Anúncio sem nenhuma divisão registrada: 100% anfitrião, também estimado.
    const unico = projectPayout({ ...base, net_total: 500, cohost_payout_estimate: 0, cohost_estimate_basis: { rule: "sem_registro_100_anfitriao", pct: 0, base_reservation_id: null } }, HOST, null);
    expect(unico.recipients).toEqual([{ role: "host", label: HOST, amount: 500, percent: 100, destination_label: null, estimated: true }]);
    expect(unico.estimate_basis).toEqual({ rule: "sem_registro_100_anfitriao", percent: 0, base_reservation_id: null });
    // A divisão real sempre vence a estimativa.
    const real = projectPayout({ ...base, net_total: 1000, cohost_payout: 250, cohost_payout_estimate: 307 }, HOST, null);
    expect(real.split_source).toBe("platform");
    expect(real.estimate_basis).toBeNull();
    expect(real.recipients.map((r) => [r.amount, r.estimated])).toEqual([[750, false], [250, false]]);
    // Sem nada: desconhecida.
    expect(projectPayout({ ...base, net_total: 700 }, HOST, null)).toMatchObject({ split_source: "unknown", estimate_basis: null, recipients: [] });
  });

  it("quando não fecha, não força a conta: devolve só o que está gravado", () => {
    const p = projectPayout({ ...base, net_total: 100, cohost_payout: 150 }, HOST, null);
    expect(p.recipients).toEqual([
      { role: "host", label: HOST, amount: null, percent: null, destination_label: null, estimated: false },
      { role: "cohost", label: null, amount: 150, percent: null, destination_label: null, estimated: false },
    ]);
    expect(p.amounts_reconciled).toBe(false);
  });

  it("destino, divisão empresa/proprietário e data prevista: a Channex não informa, então unknown e null", () => {
    const p = projectPayout({ ...base, net_total: 449.84, cohost_payout: 203.56, payout_meta: { paid_out_amount: "246.28", payout_notification: true } }, HOST, null);
    expect(p).toMatchObject({ destination_type: "unknown", destination_label: null, company_amount: null, owner_amount: null, company_percent: null, expected_date: null, status: "paid" });
    // Só o aviso, sem o valor pago, não prova o repasse.
    expect(projectPayout({ ...base, net_total: 10, payout_meta: { payout_notification: true } }, HOST, null).status).toBe("unknown");
    expect(projectPayout({ ...base, net_total: 10, payout_meta_attrs: { paid_out_amount: "10" } }, HOST, null).status).toBe("paid");
  });

  const EARNINGS = [
    { property_id: P1, listing_id: "1", listing_title: "Casa Principal", net: 449.84, host: 246.28, cohost: 203.56 },
    { property_id: P1, listing_id: "9", listing_title: "Casa Gêmea", is_twin: true, net: 300, host: 300 },
    { property_id: P2, listing_id: "2", listing_title: "Casa Dois", state: "to_confirm", net: 200, host: 200 },
    { property_id: P2, listing_id: "2", listing_title: "Casa Dois", state: "scheduled", net: 400, host: 300, cohost: 100, estimated_splits: 1 },
    { property_id: P_OTHER, listing_id: "77", listing_title: "Alheio", net: 5000, host: 5000 },
  ].map((r, i) => ({
    channel: "airbnb", is_twin: false, month: "2026-12", state: "received", currency: "BRL", codes: [`c${i}`], host_unknown: [], cohost: 0, channel_fee: 0, cleaning_fee: 0, extras: 0, estimated_splits: 0, ...r,
  }));

  async function payoutDb(key: string, scopes: string[]) {
    const seeded = await seed(key, { scopes });
    const tables: Record<string, Row[]> = {
      property_listing_raw_data: [
        { property_id: P1, channex_channel_id: "ch-1", normalized: { cohosts: [{ name: null, role: "co-anfitrião" }] } },
        { property_id: P2, channex_channel_id: "ch-2", normalized: { cohosts: [{ name: "Carla", role: "co-anfitrião" }] } },
        { property_id: P_OTHER, channex_channel_id: "ch-9", normalized: {} },
      ],
      airbnb_accounts: [
        { owner_id: OWNER, channex_channel_id: "ch-1", title: HOST, status: "active" },
        // Mesmo canal registrado por OUTRA conta: nunca vira rótulo desta.
        { owner_id: OTHER, channex_channel_id: "ch-2", title: "Conta Alheia", status: "active" },
        { owner_id: OTHER, channex_channel_id: "ch-9", title: "Conta Alheia", status: "active" },
      ],
      property_reservations: [
        { id: "p1", property_id: P1, source: "channex", status: "confirmed", checkin_date: "2026-12-01", checkout_date: "2026-12-03", guest_contacts: {}, net_total: 449.84, cohost_payout: 203.56, raw_payload: { meta: { paid_out_amount: "246.28" }, customer: { mail: "h@x.com" } } },
        { id: "p2", property_id: P1, source: "channex", status: "confirmed", checkin_date: "2026-12-05", checkout_date: "2026-12-07", guest_contacts: {}, net_total: 300, cohost_payout: 0 },
        { id: "p3", property_id: P2, source: "channex", status: "confirmed", checkin_date: "2026-12-06", checkout_date: "2026-12-08", guest_contacts: {}, net_total: 200, cohost_payout: null },
        { id: "p4", property_id: P2, source: "channex", status: "confirmed", checkin_date: "2026-12-07", checkout_date: "2026-12-08", guest_contacts: {}, net_total: null },
        { id: "p5", property_id: P1, source: "channex", status: "cancelled", checkin_date: "2026-12-08", checkout_date: "2026-12-09", guest_contacts: {}, net_total: 999 },
        { id: "p7", property_id: P2, source: "channex", status: "confirmed", checkin_date: "2026-12-09", checkout_date: "2026-12-10", guest_contacts: {}, net_total: 400, cohost_payout: null, cohost_payout_estimate: 100, cohost_estimate_basis: { rule: "pct_com_limpeza", pct: 25, base_reservation_id: "p-base" } },
        { id: "p6", property_id: P1, source: "channex", status: "confirmed", checkin_date: "2027-03-01", checkout_date: "2027-03-02", guest_contacts: {}, net_total: 888 },
        { id: "p9", property_id: P_OTHER, source: "channex", status: "confirmed", checkin_date: "2026-12-02", checkout_date: "2026-12-03", guest_contacts: {}, net_total: 5000, cohost_payout: 0 },
      ],
    };
    const extra = fakeDb(tables);
    // A função do banco (testada em faturamento-por-anuncio.db.test.ts): só responde pelos imóveis pedidos.
    const rpc = async (_fn: string, a: Record<string, unknown>) => ({
      data: { denied: [], rows: EARNINGS.filter((r) => (a["p_property_ids"] as string[]).includes(r.property_id)) },
      error: null,
    });
    const db: ApiDb = { from: (t: string) => (t in tables ? extra.db.from(t) : seeded.db.from(t)), rpc };
    return db;
  }

  it("imóveis: rótulo do anfitrião vem da conta do Airbnb da própria conta; coanfitrião só com nome guardado", async () => {
    const key = generateApiKey();
    const db = await payoutDb(key, ["properties:read"]);
    const list = await readProperties(db, [P1, P2], OWNER);
    expect(list.find((p) => p.id === P1)).toMatchObject({ host_label: HOST, cohost_label: null });
    expect(list.find((p) => p.id === P2)).toMatchObject({ host_label: null, cohost_label: "Carla" });
    expect(JSON.stringify(list)).not.toMatch(/Conta Alheia|@|ch-1/);
  });

  it("reservas: payout só com finance:read e com o rótulo do anfitrião em cada valor", async () => {
    const db = await payoutDb(generateApiKey(), []);
    const q = { status: "confirmed" as const, from: "2026-12-01", to: "2026-12-31", limit: 50, offset: 0 };
    const sem = await readReservations(db, [P1, P2], q, false, OWNER);
    expect(JSON.stringify(sem)).not.toMatch(/payout|recipients/);
    const com = await readReservations(db, [P1, P2], q, true, OWNER);
    const p1 = com.data.find((r) => r.id === "p1") as { financial: { net_payout_total: number; payout: ReturnType<typeof projectPayout> } };
    expect(p1.financial.net_payout_total).toBe(449.84);
    expect(p1.financial.payout).toMatchObject({ status: "paid", destination_type: "unknown", recipients: [{ role: "host", label: HOST, amount: 246.28 }, { role: "cohost", amount: 203.56 }] });
    expect(JSON.stringify(com)).not.toMatch(/h@x\.com|customer|Conta Alheia/);
  });

  it("resumo: sai da fonte única, com o que falta pagar à parte e só os imóveis da chave", async () => {
    const db = await payoutDb(generateApiKey(), []);
    const range = { from: "2026-12-01", to: "2026-12-31" };
    const out = await readPayoutSummary(db, [P1, P2], range);
    expect(out.basis).toBe("payment_date");
    expect(out.data).toEqual([{ destination_type: "unknown", destination_label: null, currency: "BRL", reservations: 3, total_amount: 949.84, to_confirm: 200, unrecorded: { reservations: 0, net: 0 }, host_unknown: 0, complete: true }]);
    expect(out.by_role).toEqual([
      { role: "host", currency: "BRL", total_amount: 746.28 },
      { role: "cohost", currency: "BRL", total_amount: 203.56 },
    ]);
    expect(out.scheduled).toEqual({
      data: [{ currency: "BRL", reservations: 1, total_amount: 400, estimated_splits: 1 }],
      by_role: [
        { role: "host", currency: "BRL", total_amount: 300 },
        { role: "cohost", currency: "BRL", total_amount: 100 },
      ],
    });
    expect(out.by_listing.map((l) => [l.listing, l.total])).toEqual([
      [{ id: "1", title: "Casa Principal", is_twin: false }, 449.84],
      [{ id: "9", title: "Casa Gêmea", is_twin: true }, 300],
      [{ id: "2", title: "Casa Dois", is_twin: false }, 200],
    ]);
    expect((await readPayoutSummary(db, [P1, P2], range, "9")).data[0]?.total_amount).toBe(300);
    // Anúncio de imóvel fora da chave não devolve nada; chave sem imóvel também não.
    expect((await readPayoutSummary(db, [P1, P2], range, "77")).data).toEqual([]);
    expect((await readPayoutSummary(db, [], range)).data).toEqual([]);
    const broken: ApiDb = { from: db.from, rpc: async () => ({ data: null, error: { message: "fora do ar" } }) };
    await expect(readPayoutSummary(broken, [P1], range)).rejects.toThrow();
  });

  it("imóveis: os anúncios de cada casa, com a nota de cada um; par desfeito não aparece", async () => {
    const base = await payoutDb(generateApiKey(), []);
    const extra = fakeDb({
      channex_twin_links: [
        { property_id: P1, primary_listing_id: "1", primary_title: "Casa Principal", twin_listing_id: "9", twin_title: "Casa Gêmea", airbnb_rating: 4.8, status: "active" },
        { property_id: P2, primary_listing_id: "2", primary_title: "X", twin_listing_id: "8", twin_title: "Desfeito", airbnb_rating: 5, status: "removed" },
      ],
      property_listing_raw_data: [{ property_id: P1, airbnb_listing_id: "1" }, { property_id: P2, airbnb_listing_id: "2" }],
      properties: [{ id: P1, name: "Casa Um", airbnb_rating: 4.95 }, { id: P2, name: "Casa Dois", airbnb_rating: null }],
    });
    const own = new Set(["channex_twin_links", "property_listing_raw_data", "properties"]);
    const db: ApiDb = { from: (t: string) => (own.has(t) ? extra.db.from(t) : base.from(t)) };
    const props = await readProperties(db, [P1, P2], OWNER);
    expect(props.find((p) => p.id === P1)?.listings).toEqual([
      { id: "1", title: "Casa Principal", is_twin: false, rating: 4.95 },
      { id: "9", title: "Casa Gêmea", is_twin: true, rating: 4.8 },
    ]);
    expect(props.find((p) => p.id === P2)?.listings).toEqual([{ id: "2", title: "Casa Dois", is_twin: false, rating: null }]);
  });

  it("período do resumo: padrão 30 dias, máximo 366, datas inválidas recusadas", () => {
    const now = Date.parse("2026-12-17T15:00:00Z");
    expect(payoutSummaryRange(new URLSearchParams(), now)).toEqual({ from: "2026-11-17", to: "2026-12-17" });
    expect(payoutSummaryRange(new URLSearchParams("from=2026-01-01&to=2027-01-02"), now)).toEqual({ from: "2026-01-01", to: "2027-01-02" });
    expect(() => payoutSummaryRange(new URLSearchParams("from=2026-01-01&to=2027-01-03"), now)).toThrow(/366/);
    expect(() => payoutSummaryRange(new URLSearchParams("from=2026-12-10&to=2026-12-01"), now)).toThrow();
    expect(() => payoutSummaryRange(new URLSearchParams("from=2026-02-30"), now)).toThrow(/AAAA-MM-DD/);
  });

  it("rota do resumo: Bearer, finance:read, no-store; chave sem a permissão recebe 403 e chave de outra conta não vê nada daqui", async () => {
    const route = (db: ApiDb) =>
      apiReadHandlers("finance:read", async ({ db: d, caller, propertyIds, params }) => {
        const range = payoutSummaryRange(params);
        return { range, ...(await readPayoutSummary(d, propertyIds, range)) };
      }, async () => db);
    const path = "/api/public/v1/payouts/summary?from=2026-12-01&to=2026-12-31";

    const okKey = generateApiKey();
    const ok = await route(await payoutDb(okKey, ["finance:read"])).GET({ request: req(okKey, path) });
    expect(ok.status).toBe(200);
    expect(ok.headers.get("Cache-Control")).toContain("no-store");
    const body = (await ok.json()) as { range: unknown; data: Array<{ total_amount: number }> };
    expect(body.range).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(body.data[0]?.total_amount).toBe(949.84);

    const noFinance = generateApiKey();
    const denied = await route(await payoutDb(noFinance, ["reservations:read"])).GET({ request: req(noFinance, path, "2.2.2.2") });
    expect(denied.status).toBe(403);

    const noKey = await route(await payoutDb(generateApiKey(), ["finance:read"])).GET({ request: req(null, path, "3.3.3.3") });
    expect(noKey.status).toBe(401);

    const otherKey = generateApiKey();
    const otherDb = await payoutDb(otherKey, ["finance:read"]);
    // Chave de outra conta: o hash correto aponta para OTHER.
    const otherHash = await hashApiKey(otherKey);
    const asOther2: ApiDb = {
      from: (t: string) =>
        t === "account_api_keys"
          ? fakeDb({ account_api_keys: [{ id: "k-o", owner_id: OTHER, key_hash: otherHash, scopes: ["finance:read"], property_ids: null, expires_at: null, revoked_at: null, last_used_at: null }] }).db.from(t)
          : otherDb.from(t),
      rpc: otherDb.rpc!,
    };
    const other = await route(asOther2).GET({ request: req(otherKey, path, "4.4.4.4") });
    expect(other.status).toBe(200);
    const otherBody = (await other.json()) as { data: Array<{ total_amount: number }> };
    // Só o imóvel de OTHER (5000); nada dos imóveis desta conta.
    expect(otherBody.data).toMatchObject([{ reservations: 1, total_amount: 5000 }]);

    const tooLong = await route(await payoutDb(okKey, ["finance:read"])).GET({ request: req(okKey, "/api/public/v1/payouts/summary?from=2025-01-01&to=2026-12-31", "5.5.5.5") });
    expect(tooLong.status).toBe(400);
  });
});

// ============================== Fase 50 (18/12/2026): ficha completa da conta para o integrador (Muse) ==============================

describe("Fase 50: proprietários, prestadores, valores de limpeza e repasse para o integrador", () => {
  const OWN_A = "f5000000-0000-4000-8000-00000000000a";
  const OWN_B = "f5000000-0000-4000-8000-00000000000b";
  const OWN_EMPTY = "f5000000-0000-4000-8000-00000000000e";
  const OWN_ALIEN = "f5000000-0000-4000-8000-00000000000f";
  const PV = "f5000000-0000-4000-8000-0000000000c1";
  const PV2 = "f5000000-0000-4000-8000-0000000000c2";
  const PV_ALIEN = "f5000000-0000-4000-8000-0000000000c9";
  const who = (scopes: string[], propertyIds: string[] | null = null) => ({ keyId: "key-1", ownerId: OWNER, scopes: normalizeScopes(scopes), propertyIds });

  const db50 = () =>
    fakeDb({
      properties: [
        { id: P1, owner_id: OWNER, archived_at: null, name: "Studio 101", owner_contact_id: OWN_A, cleaning_price_normal_cents: 15000, cleaning_price_full_cents: 30000, lock_code: "1234", wifi_password: "segredo" },
        { id: P2, owner_id: OWNER, archived_at: null, name: "Studio 102", owner_contact_id: OWN_B, cleaning_price_normal_cents: null, cleaning_price_full_cents: null },
        { id: P_OTHER, owner_id: OTHER, archived_at: null, name: "Alheio", owner_contact_id: OWN_ALIEN, cleaning_price_normal_cents: 99900 },
      ],
      property_owners: [
        { id: OWN_A, account_owner_id: OWNER, name: "Ana Souza", trade_name: "Ana Imóveis", doc: "12345678900", phone: "+5545988887777" },
        { id: OWN_B, account_owner_id: OWNER, name: "Bruno Lima", trade_name: null, doc: "98765432100" },
        { id: OWN_EMPTY, account_owner_id: OWNER, name: "Carla Sem Imóvel", trade_name: null },
        { id: OWN_ALIEN, account_owner_id: OTHER, name: "De outra conta", trade_name: null },
      ],
      property_providers: [
        { id: "pp1", account_owner_id: OWNER, property_id: P1, provider_id: PV, created_at: "2026-01-01T00:00:00Z" },
        { id: "pp2", account_owner_id: OWNER, property_id: P1, provider_id: PV2, created_at: "2026-06-01T00:00:00Z" },
        { id: "pp3", account_owner_id: OTHER, property_id: P_OTHER, provider_id: PV_ALIEN, created_at: "2026-01-01T00:00:00Z" },
      ],
      service_providers: [
        { id: PV, account_owner_id: OWNER, name: "Maria Silva", trade_name: "Maria Limpeza", status: "active", doc: "11122233344", phone: "+5545911112222" },
        { id: PV2, account_owner_id: OWNER, name: "João Faxina", trade_name: null, status: "active" },
        { id: PV_ALIEN, account_owner_id: OTHER, name: "Prestador alheio", trade_name: null, status: "active" },
      ],
      property_listing_raw_data: [
        {
          property_id: P1,
          channex_channel_id: null,
          normalized: { cohosts: [{ name: null, role: "co-anfitrião (repasse automático nas reservas)" }] },
          raw_settings: { access_token: "TOKEN-SECRETO", pricing_setting: { listing_currency: "BRL", default_daily_price: 777, standard_fees: [{ fee_type: "PASS_THROUGH_CLEANING_FEE", amount: 160, amount_type: "flat" }] } },
        },
      ],
      property_reservations: [
        { id: "z1", property_id: P1, source: "channex", status: "confirmed", checkin_date: "2026-12-10", checkout_date: "2026-12-13" },
        { id: "z2", property_id: P2, source: "channex", status: "confirmed", checkin_date: "2026-12-10", checkout_date: "2026-12-14" },
        { id: "z3", property_id: P1, source: "channex", status: "confirmed", checkin_date: "2026-12-14", checkout_date: "2026-12-15" },
        { id: "z4", property_id: P1, source: "channex", status: "confirmed", checkin_date: "2026-12-15", checkout_date: "2026-12-16" },
      ],
      guest_arrival_status: [
        // Cartão com valor gravado: vale o do cartão.
        { id: "k1", property_id: P1, reservation_id: "z1", kind: "checkout", status: "done", concluded_at: "2026-12-13T15:00:00Z", cleaning_type: "completa", cleaning_price_cents: 22000, manual: false },
        // Imóvel sem prestador vinculado e cartão sem prestador: sem valor.
        { id: "k2", property_id: P2, reservation_id: "z2", kind: "checkout", status: "done", concluded_at: null, manual: false },
        // Cartão sem valor, tipo completa, imóvel com prestador vinculado: valor da completa do imóvel.
        { id: "k3", property_id: P1, reservation_id: "z3", kind: "checkout", status: "done", concluded_at: "2026-12-15T15:00:00Z", cleaning_type: "completa", manual: false },
        // "Limpeza não será realizada": sem valor.
        { id: "k4", property_id: P1, reservation_id: "z4", kind: "checkout", status: "done", concluded_at: "2026-12-16T15:00:00Z", cleaning_type: null, manual: false },
      ],
      airbnb_accounts: [],
    });

  it("GET /properties traz proprietário, coanfitrião, prestador e valores; valores só com finance:read; nada de acesso", async () => {
    const { db } = db50();
    const sem = await readProperties(db, [P1, P2], OWNER, false);
    const p1 = sem.find((p) => p.id === P1)!;
    expect(p1).toMatchObject({ owner_id: OWN_A, owner_label: "Ana Imóveis", cohost_label: null, provider_id: PV, provider_label: "Maria Limpeza", cleaning_price_normal: null, cleaning_price_full: null, guest_cleaning_fee: null });
    expect(sem.find((p) => p.id === P2)).toMatchObject({ owner_id: OWN_B, owner_label: "Bruno Lima", provider_id: null, provider_label: null });
    const com = await readProperties(db, [P1, P2], OWNER, true);
    expect(com.find((p) => p.id === P1)).toMatchObject({ cleaning_price_normal: 150, cleaning_price_full: 300, guest_cleaning_fee: 160 });
    // Valor não cadastrado continua null (nunca vira zero).
    expect(com.find((p) => p.id === P2)).toMatchObject({ cleaning_price_normal: null, cleaning_price_full: null, guest_cleaning_fee: null });
    const text = JSON.stringify(com);
    for (const hidden of ["1234", "segredo", "TOKEN-SECRETO", "777", "12345678900", "+5545988887777", "11122233344", "Alheio"]) expect(text).not.toContain(hidden);
    // Aditivo: os campos de antes continuam lá.
    expect(Object.keys(p1)).toEqual(expect.arrayContaining(["id", "name", "city", "host_label", "cohost_label", "active", "updated_at"]));
  });

  it("GET /owners: chave irrestrita lista todos os proprietários da conta com os imóveis vinculados", async () => {
    const { db } = db50();
    const out = await readOwnersWithProperties(db, who(["properties:read"]), [P1, P2]);
    expect(out).toEqual([
      { id: OWN_A, name: "Ana Imóveis", properties: [{ id: P1, name: "Studio 101" }] },
      { id: OWN_B, name: "Bruno Lima", properties: [{ id: P2, name: "Studio 102" }] },
      { id: OWN_EMPTY, name: "Carla Sem Imóvel", properties: [] },
    ]);
    expect(JSON.stringify(out)).not.toMatch(/outra conta|Alheio|12345678900/);
  });

  it("GET /owners: chave restrita a imóveis lista só os proprietários desses imóveis e só os imóveis permitidos", async () => {
    const { db } = db50();
    expect(await readOwnersWithProperties(db, who(["properties:read"], [P2]), [P2])).toEqual([{ id: OWN_B, name: "Bruno Lima", properties: [{ id: P2, name: "Studio 102" }] }]);
    expect(await readOwnersWithProperties(db, who(["properties:read"], []), [])).toEqual([]);
  });

  it("GET /owners pela casca única: rota registrada, permissão properties:read", async () => {
    const key = generateApiKey();
    const base = db50();
    const keys = await seed(key);
    const db: ApiDb = { from: (t: string) => (t === "account_api_keys" ? keys.db.from(t) : base.db.from(t)) };
    const res = await apiReadHandlers("properties:read", async ({ db: d, caller: c, propertyIds }) => ({ data: await readOwnersWithProperties(d, c, propertyIds) }), async () => db).GET({ request: req(key, "/api/public/v1/owners") });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { data: Array<{ id: string }> }).data.map((o) => o.id)).toEqual([OWN_A, OWN_B, OWN_EMPTY]);
    expect(API_RESOURCES).toContainEqual(expect.objectContaining({ method: "GET", path: "/owners", scope: "properties:read" }));
  });

  it("GET /properties/{id}/fields devolve todo campo do catálogo, com value: null quando não há valor gravado", async () => {
    const { db } = opsDb();
    const rows = await readPropertyFields(db, P1, true);
    const fields = new Set(rows.map((r) => r.field));
    for (const def of apiEditableFields()) expect(fields.has(def.key), def.key).toBe(true);
    // Campo do catálogo sem valor gravado: a linha vem, com value: null (não é omitida).
    expect(rows.find((r) => r.field === "regras_adicionais_da_casa")).toMatchObject({ label: expect.any(String), section: expect.anything(), type: "text", value: null });
  });

  it("GET /providers traz os imóveis vinculados que a chave vê e os valores de limpeza só com finance:read", async () => {
    const { db } = db50();
    const sem = await readProviders(db, who(["cleanings:read"]), [P1, P2], false);
    expect(sem.find((p) => p.id === PV)).toEqual({ id: PV, name: "Maria Limpeza", status: "active", properties: [{ property_id: P1, property_name: "Studio 101", cleaning_price_normal: null, cleaning_price_full: null }] });
    expect(sem.map((p) => p.id)).not.toContain(PV_ALIEN);
    const com = await readProviders(db, who(["cleanings:read", "finance:read"]), [P1, P2], true);
    expect(com.find((p) => p.id === PV2)?.properties).toEqual([{ property_id: P1, property_name: "Studio 101", cleaning_price_normal: 150, cleaning_price_full: 300 }]);
    // Chave restrita a outro imóvel não vê o vínculo de P1.
    expect((await readProviders(db, who(["cleanings:read"], [P2]), [P2], true)).every((p) => p.properties.length === 0)).toBe(true);
    expect(JSON.stringify(com)).not.toMatch(/11122233344|\+5545911112222/);
  });

  it("GET /cleanings: sem valor no cartão, provider_price assume o valor do imóvel quando há prestador; o do cartão vence", async () => {
    const { db } = db50();
    const q = { from: "2026-12-01", to: "2026-12-31", status: null };
    const out = await readCleanings(db, who(["cleanings:read", "finance:read"]), [P1, P2], q, true);
    const byRes = (id: string) => out.find((c) => c.reservation_id === id) as unknown as { financial: { provider_price: number | null; provider_price_source: string | null } };
    expect(byRes("z1").financial).toEqual({ currency: "BRL", provider_price: 220, provider_price_source: "cleaning" });
    expect(byRes("z3").financial).toEqual({ currency: "BRL", provider_price: 300, provider_price_source: "property_default" });
    expect(byRes("z2").financial).toEqual({ currency: "BRL", provider_price: null, provider_price_source: null });
    expect(byRes("z4").financial).toEqual({ currency: "BRL", provider_price: null, provider_price_source: null });
    expect(JSON.stringify(await readCleanings(db, who(["cleanings:read"]), [P1, P2], q, false))).not.toMatch(/financial|provider_price/);
  });

  it("repasse: data prevista só quando a plataforma grava a data formal; nunca estimada", () => {
    const base = { id: "x", property_id: P1, status: "confirmed", net_total: 500, cohost_payout: 0 };
    expect(projectPayout(base, "Anfitrião", null).expected_date).toBeNull();
    expect(projectPayout({ ...base, payout_meta: { expected_payout_date: "2026-12-20" } }, "Anfitrião", null).expected_date).toBe("2026-12-20");
    expect(projectPayout({ ...base, payout_meta: { expected_payout_date: "amanhã" } }, "Anfitrião", null).expected_date).toBeNull();
    expect(projectPayout(base, "Anfitrião", null)).toMatchObject({ destination_label: null, recipients: [{ role: "host", label: "Anfitrião", destination_label: null }] });
  });
});
