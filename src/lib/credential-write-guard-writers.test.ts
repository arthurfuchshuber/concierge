/**
 * M7.1-CREDS-02 · escritor de risco: credenciais rápidas (savePropertyAccess). Máscara ⇒ erro explícito, NENHUM update
 * chega ao banco (valor anterior preservado); código real continua gravando; campos de outro tipo não são afetados.
 * Dados sintéticos; sem IA.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", () => {
  const make = () => {
    const b: Record<string, unknown> = {};
    b.middleware = () => b;
    b.inputValidator = (v: (i: unknown) => unknown) => ((b.validator = v), b);
    b.handler = (h: (a: unknown) => unknown) => async (input: { data: unknown }) =>
      h({ data: (b.validator as (i: unknown) => unknown)(input.data), context: ctx });
    return b;
  };
  return { createServerFn: () => make(), createServerOnlyFn: <T,>(fn: T) => fn };
});
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/audit-log.server", () => ({ writeAuditLog: vi.fn(async () => undefined) }));

let ops: Array<{ table: string; op: string; args: unknown[] }> = [];
function from(table: string) {
  const rec = { table, op: "select", args: [] as unknown[] };
  ops.push(rec);
  const b: Record<string, unknown> = {};
  for (const m of ["update", "insert", "upsert", "delete"]) b[m] = (...a: unknown[]) => ((rec.op = m), (rec.args = a), b);
  b.select = () => b;
  for (const m of ["eq", "in", "order", "limit"]) b[m] = () => b;
  b.maybeSingle = () => Promise.resolve({ data: { lock_label: null, access_mode: "public" }, error: null });
  b.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: rec.op === "update" ? [{ id: PID }] : table === "properties" ? [{ id: PID, owner_id: "u1" }] : [], error: null }).then(res);
  return b;
}
const ctx = { userId: "u1", supabase: { from, rpc: async () => ({ data: true, error: null }) } };
const PID = "11111111-1111-4111-8111-111111111111";
const updates = () => ops.filter((o) => o.table === "properties" && o.op === "update");

beforeEach(() => {
  ops = [];
});

describe("credenciais rápidas · fronteira de escrita", () => {
  it("máscara no código da fechadura ou na senha do Wi-Fi: erro explícito e nada gravado", async () => {
    const { savePropertyAccess } = await import("@/lib/property-credentials.functions");
    await expect(savePropertyAccess({ data: { propertyId: PID, lockCode: "[redacted]" } })).rejects.toThrow(/parece um texto no lugar de um código/);
    await expect(savePropertyAccess({ data: { propertyId: PID, wifiPassword: "***", wifiSsid: "Rede" } })).rejects.toThrow(/senha do Wi-Fi/);
    expect(updates()).toHaveLength(0);
  });

  it("código real e senha real continuam gravando, inclusive códigos curtos", async () => {
    const { savePropertyAccess } = await import("@/lib/property-credentials.functions");
    await savePropertyAccess({ data: { propertyId: PID, lockCode: "0000", wifiPassword: "A1", wifiSsid: "Rede" } });
    expect(updates()).toHaveLength(1);
    expect(updates()[0].args[0]).toMatchObject({ lock_code: "0000", wifi_password: "A1", wifi_ssid: "Rede" });
  });
});
