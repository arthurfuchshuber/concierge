import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, afterAll, beforeEach, describe, expect, it } from "vitest";

// Entirely local: no Cloud credentials, network or production data.
const A = "00000000-0000-0000-0000-000000000001";
const B = "00000000-0000-0000-0000-000000000002";
let db: PGlite;
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE authenticated; CREATE ROLE anon; CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT '${A}'::uuid $$;
    CREATE FUNCTION public.can_manage_stay_authorizations(actor uuid, property uuid) RETURNS boolean
      LANGUAGE sql AS $$ SELECT current_setting('test.manager', true) = 'yes' AND property = '${A}'::uuid $$;
    CREATE TABLE guest_arrival_status (
      id integer PRIMARY KEY, property_id uuid, cleaning_price_cents integer,
      cleaning_price_override_cents integer, cleaning_price_override_reason text,
      cleaning_price_override_by uuid, cleaning_price_override_at timestamptz,
      concluded_at timestamptz
    );
    GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
    GRANT ALL ON guest_arrival_status TO authenticated, anon;
  `);
  await db.exec(readFileSync("src/lib/__tests__/fixtures/cleaning-override-guard.sql", "utf8"));
  await db.exec(`CREATE TRIGGER trg_cleaning_override_integrity BEFORE INSERT OR UPDATE ON guest_arrival_status FOR EACH ROW EXECUTE FUNCTION guard_cleaning_override_integrity();`);
});
afterAll(async () => { await db?.close(); });
beforeEach(async () => {
  await db.exec(`RESET ROLE; SET test.manager = 'no'; DELETE FROM guest_arrival_status;
    INSERT INTO guest_arrival_status(id,property_id,cleaning_price_override_cents) VALUES (1,'${A}',15000);
    SET ROLE authenticated;`);
});
describe("live cleaning override guard in isolated PostgreSQL", () => {
  it("refuses injected override on direct insert", async () => {
    await expect(db.exec(`INSERT INTO guest_arrival_status(id,property_id,cleaning_price_override_cents) VALUES (2,'${A}',999999)`)).rejects.toThrow("Sem permissão");
  });
  it("blocks the first step of override-then-price inflation and retains 15000", async () => {
    await expect(db.exec(`UPDATE guest_arrival_status SET cleaning_price_override_cents=999999 WHERE id=1`)).rejects.toThrow("Sem permissão");
    const result = await db.query<{cleaning_price_override_cents:number}>("SELECT cleaning_price_override_cents FROM guest_arrival_status WHERE id=1");
    expect(result.rows[0]?.cleaning_price_override_cents).toBe(15000);
  });
  it.each(["cleaning_price_override_reason='forged'", `cleaning_price_override_by='${B}'`, "cleaning_price_override_at=now()"])("rejects forged attribution %s", async (set) => {
    await expect(db.exec(`UPDATE guest_arrival_status SET ${set} WHERE id=1`)).rejects.toThrow("Sem permissão");
  });
  it("refuses moving an existing override to another property", async () => {
    await db.exec("SET test.manager='yes'");
    await expect(db.exec(`UPDATE guest_arrival_status SET property_id='${B}' WHERE id=1`)).rejects.toThrow("Sem permissão");
  });
  it("permits authorized amount adjustment", async () => {
    await db.exec("SET test.manager='yes'; UPDATE guest_arrival_status SET cleaning_price_override_cents=17500 WHERE id=1");
    const result = await db.query<{cleaning_price_override_cents:number}>("SELECT cleaning_price_override_cents FROM guest_arrival_status WHERE id=1");
    expect(result.rows[0]?.cleaning_price_override_cents).toBe(17500);
  });
  it("does not block ordinary completion using an existing override", async () => {
    await db.exec("UPDATE guest_arrival_status SET cleaning_price_cents=15000,concluded_at=now() WHERE id=1");
    const result = await db.query<{cleaning_price_cents:number}>("SELECT cleaning_price_cents FROM guest_arrival_status WHERE id=1");
    expect(result.rows[0]?.cleaning_price_cents).toBe(15000);
  });
  it("allows ordinary insert without any override", async () => {
    await db.exec(`INSERT INTO guest_arrival_status(id,property_id,cleaning_price_cents) VALUES (2,'${A}',15000)`);
    expect((await db.query("SELECT id FROM guest_arrival_status WHERE id=2")).rows).toHaveLength(1);
  });
});
