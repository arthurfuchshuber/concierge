/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from "vitest";

/** FALHAS QUE PASSAVAM CALADAS (M3.39, A10): edição em massa, recusa antes do envio e gravações sem registro. */
const h = vi.hoisted(() => ({
  rows: {} as Record<string, any[]>,
  inserts: [] as Array<{ table: string; row: any }>,
  insertError: null as any,
  readError: null as any,
  pushed: [] as any[],
  push: null as null | ((a: any) => any),
}));

const db = vi.hoisted(() => ({
  rpc: async () => ({ data: true, error: null }), // quem edita tem permissão nos dois imóveis
  from: (table: string) => {
    let patch: any = null;
    let ids: string[] | null = null;
    const b: any = {
      select: () => b,
      eq: () => b,
      maybeSingle: () => b,
      update: (p: any) => ((patch = p), b),
      in: (_k: string, v: string[]) => ((ids = v), b),
      insert: async (row: any) => {
        h.inserts.push({ table, row });
        return { error: h.insertError };
      },
      then: (ok: any, no: any) => {
        if (table === "property_listing_raw_data")
          return Promise.resolve({ data: h.rows[table]?.[0] ?? null, error: h.readError }).then(
            ok,
            no,
          );
        const found = (h.rows[table] ?? []).filter((r) => !ids || ids.includes(r.id));
        if (patch) found.forEach((r) => Object.assign(r, patch));
        return Promise.resolve({ data: found.map((r) => ({ ...r })), error: null }).then(ok, no);
      },
    };
    return b;
  },
}));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: db }));
vi.mock("@/lib/airbnb-lock.server", async (orig) => ({
  ...(await orig<object>()),
  withAirbnbLock: (_k: string, _w: number, run: () => unknown) => run(),
}));
vi.mock("@/lib/permissions/permission.enforce.server", () => ({ enforce: async () => {} }));
vi.mock("@/lib/tenant-scope.server", () => ({
  tenantScopeFromContext: async () => ({}),
  assertPropertiesWritable: async () => {},
}));
vi.mock("@/lib/audit-log.server", () => ({ writeAuditLog: async () => {} }));
vi.mock("@/lib/listing-writeback.server", async (orig) => {
  const real = await orig<typeof import("@/lib/listing-writeback.server")>();
  return {
    ...real,
    pushOrRestore: (a: any) => (h.push ? (h.pushed.push(a), h.push(a)) : real.pushOrRestore(a)),
  };
});

import { channexFetch } from "@/lib/channex-call-log.server";
import { pushOrRestore } from "@/lib/listing-writeback.server";
import { runBulkUpdateProperties } from "@/lib/properties.functions";

const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const bulk = (patch: any, mode = "overwrite") =>
  runBulkUpdateProperties(
    { ids: [ID(1), ID(2)], patch, mode } as never,
    { supabase: db, userId: "U" } as never,
  );

beforeEach(() => {
  Object.assign(h, {
    rows: {},
    inserts: [],
    insertError: null,
    readError: null,
    pushed: [],
    push: null,
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.rows["properties"] = [
    { id: ID(1), checkin_time: "15:00", checkout_time: null },
    { id: ID(2), checkin_time: null, checkout_time: "11:00" },
  ];
});

describe("edição em massa", () => {
  it("a recusa de um imóvel volta para quem editou e não para os outros", async () => {
    h.push = (a) =>
      a.propertyId === ID(1)
        ? { ok: false, sent: [], errors: ["pausado"] }
        : { ok: true, sent: [], errors: [] };
    expect(await bulk({ checkin_time: "16:00" })).toEqual({
      updated: 2,
      airbnbFailures: [{ id: ID(1), errors: ["pausado"] }],
    });
    expect(h.pushed.map((p) => p.propertyId)).toEqual([ID(1), ID(2)]);
  });
  it("tudo aceito: nada de falha na resposta", async () => {
    h.push = () => ({ ok: true, sent: [], errors: [] });
    expect(await bulk({ checkin_time: "16:00" })).toEqual({ updated: 2 });
  });
  it('"só vazios": cada anúncio recebe só o que foi gravado no imóvel dele', async () => {
    h.push = () => ({ ok: true, sent: [], errors: [] });
    await bulk({ checkin_time: "16:00", checkout_time: "10:00" }, "fill-empty");
    expect(Object.fromEntries(h.pushed.map((p) => [p.propertyId, Object.keys(p.patch)]))).toEqual({
      [ID(1)]: ["checkout_time"],
      [ID(2)]: ["checkin_time"],
    });
  });
});

describe("envio ao anúncio", () => {
  const push = () =>
    pushOrRestore({
      propertyId: ID(1),
      patch: { checkin_time: "16:00" },
      userId: "U",
      source: "teste",
    });
  it("recusa antes do envio fica registrada com o motivo", async () => {
    h.rows["property_listing_raw_data"] = [{ owner_id: "O", sync_paused_at: "2026-12-01" }];
    expect((await push()).ok).toBe(false);
    expect(h.inserts).toEqual([
      {
        table: "channex_writeback_log",
        row: expect.objectContaining({
          operation: "not_sent",
          status: "refused",
          owner_id: "O",
          error: expect.stringContaining("pausada"),
        }),
      },
    ]);
  });
  it("erro no meio vira falha avisada, nunca silêncio", async () => {
    h.readError = { message: "banco fora" };
    expect(await push()).toMatchObject({
      ok: false,
      errors: [expect.stringContaining("confira o anúncio")],
    });
    expect(h.inserts[0]!.row).toMatchObject({ operation: "interrupted", status: "failed" });
  });
});

describe("registro das gravações na plataforma", () => {
  const CH = "https://app.channex.io/api/v1/channels/9f7f35ab-0000/";
  const call = (path: string, init: RequestInit, res: () => Promise<Response>) =>
    channexFetch(CH + path, init, res as never);
  it("guarda a gravação sem o texto, os arquivos e os acessos", async () => {
    const body = JSON.stringify({
      message: { message: "senha 1234" },
      channel: { settings: { tokens: "abc" } },
    });
    const res = await call(
      "mappings",
      { method: "POST", body },
      async () => new Response('{"data":{"key":"segredo"}}'),
    );
    expect(await res.text()).toContain("segredo"); // quem chamou recebe tudo
    expect(h.inserts[0]!.row).toMatchObject({
      operation: "POST /channels/:id/mappings",
      http_status: 200,
      is_ari: false,
      response: null,
    });
    expect(JSON.stringify(h.inserts)).not.toMatch(/1234|abc|segredo/);
  });
  it("guarda o erro da recusa e a queda de rede, que segue para quem chamou", async () => {
    await call(
      "mappings",
      { method: "PUT" },
      async () => new Response('{"errors":{"code":"x"}}', { status: 422 }),
    );
    await expect(
      call("mappings", { method: "DELETE" }, async () => Promise.reject(new Error("rede"))),
    ).rejects.toThrow("rede");
    expect(h.inserts.map((i) => [i.row.http_status, i.row.response, i.row.error])).toEqual([
      [422, { code: "x" }, "HTTP 422"],
      [null, null, "rede"],
    ]);
  });
  it("leitura não é registrada, e registro que falha não atrapalha a gravação", async () => {
    await call("", {}, async () => new Response("{}"));
    expect(h.inserts).toEqual([]);
    h.insertError = { message: "cheio" };
    expect((await call("mappings", { method: "POST" }, async () => new Response("{}"))).ok).toBe(
      true,
    );
  });
});
