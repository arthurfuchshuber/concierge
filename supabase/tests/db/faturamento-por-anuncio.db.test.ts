import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ID, P } from "@/lib/__tests__/support/h1-profiles";
import type { EarningsRow } from "@/lib/listing-earnings";
import { as, psql, startDb, stopDb } from "./harness";

/** Fonte única do faturamento (27/12/2026), contra Postgres real e efêmero. Dados fictícios. */
const sql = (f: string) => readFileSync(join(process.cwd(), "supabase/migrations", f), "utf8");
const MIGRATION = sql("20261227150000_faturamento_por_anuncio.sql");
const A = ID.PROP_A1;
const A2 = "a0000000-0000-4000-8000-0000000000f2";
const A3 = "a0000000-0000-4000-8000-0000000000f3";
const B = ID.PROP_B;

const SEED = `
INSERT INTO auth.users (id) VALUES ('${P.OWNER_A}'),('${P.OWNER_B}'),('${P.AGENT_NONE}');
INSERT INTO public.account_members (owner_id, member_user_id, status, role, all_properties) VALUES ('${P.OWNER_A}', '${P.AGENT_NONE}', 'active', 'agent', true);
ALTER TABLE public.properties ADD COLUMN owner_contact_id uuid;
INSERT INTO public.properties (id, owner_id) VALUES ('${A}', '${P.OWNER_A}'), ('${A2}', '${P.OWNER_A}'), ('${B}', '${P.OWNER_B}');
CREATE TABLE public.property_reservations (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), property_id uuid NOT NULL, source text NOT NULL DEFAULT 'channex',
  external_uid text NOT NULL DEFAULT gen_random_uuid()::text, status text NOT NULL DEFAULT 'confirmed', guest_hint text, reservation_url text, guest_contacts jsonb, ota_reservation jsonb, raw_payload jsonb,
  created_at timestamptz NOT NULL DEFAULT now(), checkin_date date NOT NULL DEFAULT '2026-05-10', checkout_date date NOT NULL DEFAULT '2026-05-12', currency text, ota_name text,
  net_total numeric, cohost_payout numeric, cohost_payout_estimate numeric, ota_commission numeric, cleaning_fee numeric);
CREATE TABLE public.property_listing_raw_data (property_id uuid, airbnb_listing_id text);
CREATE TABLE public.channex_raw_records (entity_type text, channex_id text, payload jsonb);
CREATE TABLE public.channex_twin_links (property_id uuid, primary_listing_id text, primary_title text, primary_room_type_id text, primary_channex_property_id text,
  twin_listing_id text, twin_title text, twin_room_type_id text, twin_channex_property_id text, status text NOT NULL DEFAULT 'active');
INSERT INTO public.property_listing_raw_data VALUES ('${A}', '1'), ('${A2}', '2'), ('${B}', '3');
INSERT INTO public.channex_raw_records VALUES ('channel_listing', '2', '{"title":"45 Fulano · Studio 2"}'), ('channel_listing', '3', '{"title":"Casa B"}');
INSERT INTO public.channex_twin_links (property_id, primary_listing_id, primary_title, primary_room_type_id, twin_listing_id, twin_title, twin_room_type_id)
  VALUES ('${A}', '1', 'Casa Principal', 'r1', '9', 'Casa Gêmea', 'r9');
`;

let n = 0;
const line = (l: Record<string, string | number | null>) => {
  const row = {
    account_owner_id: P.OWNER_A,
    channel: "airbnb",
    profile_key: "dono",
    profile_label: "Perfil",
    source: "file",
    line_key: `k${++n}`,
    entry_date: "2026-05-11",
    entry_type: "reservation",
    original_type: "x",
    ...l,
  };
  psql(
    `INSERT INTO public.channel_statement_entries (${Object.keys(row).join(",")}) VALUES (${Object.values(
      row,
    )
      .map((v) => (v === null ? "null" : `'${v}'`))
      .join(",")})`,
  );
};
const call = (from = "2026-01-01", to = "2999-12-31", ids = [A, A2, B]) =>
  `SELECT public.listing_earnings(ARRAY[${ids.map((i) => `'${i}'`).join(",")}]::uuid[], '${from}', '${to}')`;
const read = (uid: string, from?: string, to?: string, ids?: string[]) => {
  const r = as({ kind: "user", uid }, call(from, to, ids));
  expect(r.ok).toBe(true);
  return JSON.parse(r.out) as { rows: EarningsRow[]; denied: string[] };
};

describe("faturamento por anúncio (20261227150000)", () => {
  beforeAll(() => {
    startDb(SEED);
    psql(`ALTER TYPE public.member_permission ADD VALUE IF NOT EXISTS 'financial_view'`);
    psql(
      `INSERT INTO public.account_member_permissions (owner_id, member_user_id, permission, granted) VALUES ('${P.OWNER_A}', '${P.AGENT_NONE}', 'financial_view', false);`,
    );
    psql(sql("20261226180000_extrato_dos_canais.sql"));
    psql(sql("20261226200000_visoes_por_anuncio.sql"));
    psql(MIGRATION);
    psql(MIGRATION); // rodar de novo não quebra
    const casa = { listing_title: "Casa Principal" };
    // 1) Os dois arquivos importados: a cota sai de um perfil e entra no outro, e o valor do anúncio não dobra.
    line({
      ...casa,
      confirmation_code: "HMAAAAAAA1",
      amount: 1000,
      service_fee: 200,
      cleaning_fee: 100,
    });
    line({ ...casa, confirmation_code: "HMAAAAAAA1", entry_type: "cohost_share", amount: -300 });
    line({
      ...casa,
      confirmation_code: "HMAAAAAAA1",
      entry_type: "cohost_share",
      amount: 300,
      profile_key: "gestor",
    });
    // 2) Só o arquivo do anfitrião: o valor do anúncio não encolhe. Paga em junho.
    line({
      ...casa,
      confirmation_code: "HMAAAAAAA2",
      amount: 500,
      service_fee: 90,
      entry_date: "2026-06-01",
    });
    line({
      ...casa,
      confirmation_code: "HMAAAAAAA2",
      entry_type: "cohost_share",
      amount: -120,
      entry_date: "2026-06-01",
    });
    // 3) Só o arquivo do coanfitrião: aparece o que se conhece.
    line({
      ...casa,
      confirmation_code: "HMAAAAAAA3",
      entry_type: "cohost_share",
      amount: 80,
      profile_key: "gestor",
    });
    // 4) Dano e devolução entram à parte; transferência não.
    line({
      ...casa,
      confirmation_code: "HMAAAAAAA1",
      entry_type: "resolution_payment",
      amount: 50,
    });
    line({
      ...casa,
      confirmation_code: "HMAAAAAAA1",
      entry_type: "resolution_adjustment",
      amount: -20,
    });
    line({ entry_type: "bank_transfer", amount: null, transferred_amount: 700 });
    // 5) Gêmeo, com aviso ainda sem arquivo: comissão e limpeza vêm da reserva.
    psql(
      `INSERT INTO public.property_reservations (property_id, guest_contacts, net_total, ota_commission, cleaning_fee, cohost_payout) VALUES ('${A}', '{"code":"HMAAAAAAA5"}', 400, 80, 60, 100)`,
    );
    line({
      listing_title: "Casa Gêmea",
      confirmation_code: "HMAAAAAAA5",
      source: "notice",
      amount: 400,
    });
    line({
      listing_title: "Casa Gêmea",
      confirmation_code: "HMAAAAAAA5",
      source: "notice",
      entry_type: "cohost_share",
      amount: -100,
    });
    // 6) A receber: divisão real e estimada; cancelada, bloqueio e sem valor ficam fora.
    psql(`INSERT INTO public.property_reservations (property_id, checkin_date, checkout_date, net_total, cohost_payout, cohost_payout_estimate, status, source) VALUES
      ('${A2}', '2999-07-01', '2999-07-03', 600, 150, null, 'confirmed', 'channex'), ('${A2}', '2999-07-05', '2999-07-06', 200, null, 40, 'confirmed', 'airbnb'),
      ('${A2}', '2999-07-07', '2999-07-08', 999, null, null, 'cancelled', 'channex'), ('${A2}', '2999-07-08', '2999-07-09', 999, null, null, 'confirmed', 'manual'),
      ('${A2}', '2999-07-09', '2999-07-10', null, null, null, 'confirmed', 'channex')`);
    // 7) Estadia longa ainda em curso: o que falta da segunda parte fica a receber.
    psql(
      `INSERT INTO public.property_reservations (property_id, guest_contacts, checkin_date, checkout_date, net_total, cohost_payout) VALUES ('${A2}', '{"code":"HMAAAAAAA7"}', '2026-08-01', '2999-01-01', 1000, 200)`,
    );
    line({
      listing_title: "Studio 2",
      confirmation_code: "HMAAAAAAA7",
      amount: 600,
      entry_date: "2026-08-02",
    });
    line({
      account_owner_id: P.OWNER_B,
      listing_title: "Casa B",
      confirmation_code: "HMBBBBBBB1",
      amount: 77,
    });
  });
  afterAll(() => stopDb());

  const pick = (r: EarningsRow) => [
    r.listing_title,
    r.is_twin,
    r.month,
    r.state,
    r.codes.length,
    r.net,
    r.host,
    r.cohost,
    r.extras,
  ];

  it("cada anúncio com o valor cheio, dividido entre anfitrião e coanfitrião, sem dobrar nem encolher", () => {
    const { rows, denied } = read(P.OWNER_A);
    expect(denied).toEqual([B]);
    expect(rows.filter((r) => r.property_id === A).map(pick)).toEqual([
      ["Casa Principal", false, "2026-05", "received", 2, 1110, 730, 380, 30],
      ["Casa Gêmea", true, "2026-05", "to_confirm", 1, 400, 300, 100, 0],
      ["Casa Principal", false, "2026-06", "received", 1, 500, 380, 120, 0],
    ]);
    expect(rows[0]).toMatchObject({ channel_fee: 200, cleaning_fee: 100, currency: "BRL" });
    expect(rows[1]).toMatchObject({ channel_fee: 80, cleaning_fee: 60 });
  });

  it("o que o canal ainda não pagou fica à parte, com a divisão estimada marcada", () => {
    const due = read(P.OWNER_A).rows.filter((r) => r.property_id === A2);
    expect(due.map(pick)).toEqual([
      ["Studio 2", false, "2026-08", "received", 1, 600, 600, 0, 0],
      ["Studio 2", false, "2026-08", "scheduled", 1, 400, 320, 80, 0],
      ["Studio 2", false, "2999-07", "scheduled", 2, 800, 610, 190, 0],
    ]);
    expect(due[2]!.estimated_splits).toBe(1);
  });

  it("sem nenhuma linha no extrato: até 7 dias do check-in é a receber, depois é sem registro; só com a cota do coanfitrião não duplica", () => {
    const day = (n: number) => `(now() at time zone 'America/Sao_Paulo')::date - ${n}`;
    psql(`INSERT INTO public.properties (id, owner_id) VALUES ('${A3}', '${P.OWNER_A}');
      INSERT INTO public.property_listing_raw_data VALUES ('${A3}', '4');
      INSERT INTO public.channex_raw_records VALUES ('channel_listing', '4', '{"title":"Casa C"}');
      INSERT INTO public.property_reservations (property_id, guest_contacts, checkin_date, checkout_date, net_total) VALUES
        ('${A3}', null, ${day(7)}, ${day(5)}, 10), ('${A3}', null, ${day(8)}, ${day(5)}, 20), ('${A3}', '{"code":"HMAAAAAAA8"}', ${day(40)}, ${day(38)}, 400)`);
    line({
      listing_title: "Casa C",
      confirmation_code: "HMAAAAAAA8",
      entry_type: "cohost_share",
      amount: 90,
      profile_key: "gestor",
    });
    const rows = read(P.OWNER_A, undefined, undefined, [A3]).rows;
    const by = (state: string) =>
      rows
        .filter((r) => r.state === state)
        .map((r) => [r.net, r.host, r.cohost, r.codes.length, r.host_unknown]);
    expect(by("scheduled")).toEqual([[10, 10, 0, 1, []]]);
    expect(by("unrecorded")).toEqual([[20, 20, 0, 1, []]]);
    expect(by("received")).toEqual([[90, 0, 90, 1, ["HMAAAAAAA8"]]]);
  });

  it("o período vale pelo dia do pagamento", () => {
    expect(read(P.OWNER_A, "2026-06-01", "2026-06-30").rows.map((r) => r.net)).toEqual([500]);
  });

  it("sem permissão financeira ou de outra conta: imóvel negado, nunca valor zero; anônimo não chama", () => {
    expect(read(P.AGENT_NONE)).toEqual({ rows: [], denied: [A, A2, B] });
    expect(read(P.OWNER_B)).toMatchObject({ rows: [{ net: 77 }], denied: [A, A2] });
    expect(as({ kind: "anon" }, call()).ok).toBe(false);
  });
});
