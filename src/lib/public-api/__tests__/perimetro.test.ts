/** Perímetro da API v1 (01/01/2027): 404 em JSON, evidência declarada no check-in/out e especificação OpenAPI. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const audit = vi.hoisted(() => ({ write: vi.fn(async (_tag: string, _row: Record<string, unknown>) => true) }));
vi.mock("@/lib/audit-log.server", () => ({ writeAuditLog: audit.write }));
const screen = vi.hoisted(() => ({ advance: vi.fn(async (..._args: unknown[]) => ({ ok: true }) as { ok: boolean; alreadyDone?: boolean }) }));
vi.mock("@/lib/dashboard.functions", () => ({ runAdvanceArrival: screen.advance }));

import { API_ACTIONS } from "../actions";
import type { ApiCaller, ApiDb } from "../auth.server";
import { unknownApiRoute } from "../handler.server";
import { openApiDocument, paramNames } from "../openapi";
import { API_RESOURCES } from "../registry";
import { confirmStayStep, stayEvidenceFields } from "../write.server";

const P1 = "11111111-1111-4111-8111-111111111111";
const P2 = "22222222-2222-4222-8222-222222222222";
const RES = "33333333-3333-4333-8333-333333333333";
const FILE = "44444444-4444-4444-8444-444444444444.jpg";
const exists = vi.fn(async (_bucket: string, _folder: string, name: string) => name === FILE);
const caller = { ownerId: "owner", keyId: "key", scopes: ["reservations:write"], propertyIds: null } as unknown as ApiCaller;

function db(cards: Array<Record<string, unknown>> = []) {
  const tables: Record<string, Array<Record<string, unknown>>> = {
    property_reservations: [{ id: RES, property_id: P1, status: "confirmed", source: "channex", checkin_date: "2020-01-01", checkout_date: "2020-01-05" }],
    guest_arrival_status: cards,
  };
  return {
    from: (table: string) => {
      let rows = tables[table] ?? [];
      const q: Record<string, unknown> = {};
      const keep = (test: (r: Record<string, unknown>) => boolean) => ((rows = rows.filter(test)), q);
      Object.assign(q, {
        select: () => q,
        order: () => q,
        eq: (c: string, v: unknown) => keep((r) => r[c] === v),
        in: (c: string, v: unknown[]) => keep((r) => v.includes(r[c])),
        maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
        range: async () => ({ data: rows, error: null }),
      });
      return q;
    },
  } as unknown as ApiDb;
}

beforeEach(() => {
  audit.write.mockClear();
  screen.advance.mockClear();
  exists.mockClear();
  screen.advance.mockResolvedValue({ ok: true });
});

describe("rota que não existe", () => {
  it("responde 404 em JSON, no formato de erro da API", async () => {
    const res = await unknownApiRoute({ request: new Request("https://x.test/api/public/v1/nada", { method: "POST" }) } as never);
    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toEqual({ error: { code: "not_found", message: "Rota não encontrada na API pública v1. Consulte GET /api/public/v1/capabilities para recursos disponíveis." } });
  });
});

describe("evidência no check-in e no check-out", () => {
  it("sem campos não há declaração, e o que não veio fica nulo (nunca 'confirmed')", () => {
    expect(stayEvidenceFields({})).toBeNull();
    expect(stayEvidenceFields({ method: "facial" })).toEqual({ method: "facial", confidence: null, evidence_note: null, evidence_url: null });
  });

  it("recusa valor fora da lista, texto longo, endereço inseguro e caminho com volta de pasta", () => {
    for (const body of [
      { method: "adivinhado" },
      { confidence: "sure" },
      { evidence_note: "x".repeat(501) },
      { evidence_url: "http://exemplo.com/a.jpg" },
      { evidence_url: "https://user:senha@exemplo.com/a.jpg" },
      { evidence_url: `${P1}/../${P2}/a.jpg` },
      // fora do formato de arquivo de registro do POST /files
      { evidence_url: `${P1}/a.jpg` },
      { evidence_url: `${P1}/api/sub/${FILE}` },
      // anexo de conversa
      { evidence_url: `${P1}/${RES}/staff-${FILE}` },
    ]) expect(() => stayEvidenceFields(body), JSON.stringify(body)).toThrow();
  });

  it("confirmação nova grava a declaração no registro e a devolve marcada como declarada", async () => {
    const evidence = stayEvidenceFields({ method: "document", confidence: "estimated", evidence_note: "portaria", evidence_url: `${P1}/api/${FILE}` });
    const out = await confirmStayStep(db(), caller, [P1], RES, "checkin", evidence, exists);
    expect(exists).toHaveBeenCalledWith("reservation-records", `${P1}/api`, FILE);
    expect(out).toMatchObject({ already_done: false, evidence_recorded: true, evidence: { method: "document", confidence: "estimated", source: "declared_by_api_key" } });
    expect(audit.write.mock.calls[0]![1]).toMatchObject({ action: "stay_checkin_confirm", metadata: { key_id: "key", propertyId: P1, method: "document", evidence_note: "portaria", evidence_source: "declared_by_api_key" } });
  });

  it("sem evidência o registro continua como antes", async () => {
    const out = await confirmStayStep(db(), caller, [P1], RES, "checkin");
    expect(out).toMatchObject({ evidence_recorded: false, evidence: null });
    expect(audit.write.mock.calls[0]![1]["metadata"]).toEqual({ via: "api_key", key_id: "key", propertyId: P1 });
  });

  it("etapa já concluída não recebe nem devolve evidência", async () => {
    const done = db([{ id: "c1", reservation_id: RES, property_id: P1, kind: "checkin", status: "done" }]);
    const out = await confirmStayStep(done, caller, [P1], RES, "checkin", stayEvidenceFields({ method: "pin" }));
    expect(out).toMatchObject({ already_done: true, evidence_recorded: false, evidence: null });
    expect(screen.advance).not.toHaveBeenCalled();
    expect(audit.write).not.toHaveBeenCalled();
  });

  it("quando a rotina diz que outra pessoa concluiu primeiro, nada é gravado", async () => {
    screen.advance.mockResolvedValue({ ok: true, alreadyDone: true });
    const out = await confirmStayStep(db(), caller, [P1], RES, "checkout", stayEvidenceFields({ method: "sensor" }));
    expect(out).toMatchObject({ already_done: true, evidence_recorded: false, evidence: null });
    expect(audit.write).not.toHaveBeenCalled();
  });

  it("arquivo de outro imóvel ou que nunca foi enviado é recusado antes de confirmar a etapa", async () => {
    for (const url of [`${P2}/api/${FILE}`, `${P1}/api/55555555-5555-4555-8555-555555555555.jpg`]) {
      await expect(confirmStayStep(db(), caller, [P1], RES, "checkin", stayEvidenceFields({ evidence_url: url }), exists)).rejects.toThrow(/evidence_url/);
    }
    expect(screen.advance).not.toHaveBeenCalled();
    expect(audit.write).not.toHaveBeenCalled();
  });

  it("falha ao gravar o registro não é anunciada como gravada", async () => {
    audit.write.mockResolvedValueOnce(false);
    const out = await confirmStayStep(db(), caller, [P1], RES, "checkin", stayEvidenceFields({ method: "manual" }));
    expect(out).toMatchObject({ checkin_confirmed: false, evidence_recorded: false, evidence: null });
  });
});

describe("GET /openapi.json", () => {
  const doc = openApiDocument() as { openapi: string; paths: Record<string, Record<string, { operationId: string; parameters?: Array<{ name: string; in: string }>; responses: Record<string, unknown> }>> };
  const operations = Object.values(doc.paths).flatMap((p) => Object.values(p));

  it("traz toda rota do registro e toda ação do catálogo, com identificadores únicos", () => {
    expect(doc.openapi).toMatch(/^3\.0\./);
    for (const r of API_RESOURCES.filter((r) => r.path !== "/actions/{name}")) expect(doc.paths[r.path]?.[r.method.toLowerCase()], `${r.method} ${r.path}`).toBeDefined();
    for (const a of API_ACTIONS) expect(doc.paths[`/actions/${a.name}`]?.["post"], a.name).toBeDefined();
    expect(new Set(operations.map((o) => o.operationId)).size).toBe(operations.length);
    for (const o of operations) expect(Object.keys(o.responses)).toContain("401");
  });

  it("declara todo parâmetro de caminho e não inventa campo a partir da frase do registro", () => {
    for (const [path, methods] of Object.entries(doc.paths)) {
      const expected = [...path.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
      for (const o of Object.values(methods)) expect((o.parameters ?? []).filter((p) => p.in === "path").map((p) => p.name), path).toEqual(expected);
    }
    expect(paramNames("reservation_id ou cleaning_id, cleaning_type")).toEqual(["reservation_id", "cleaning_id", "cleaning_type"]);
    expect(paramNames("nenhum")).toEqual([]);
  });
});
