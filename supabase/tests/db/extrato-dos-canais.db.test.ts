import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ID, P } from "@/lib/__tests__/support/h1-profiles";
import { parseAirbnbStatementCsv } from "@/lib/channel-statement-file.server";
import { as, psql, startDb, stopDb, type Actor } from "./harness";

/**
 * Extrato dos canais (26/12/2026), contra Postgres real e efêmero: a migration como o titular a executa, o vínculo
 * automático de anúncio com imóvel (inclusive gêmeo conectado DEPOIS da carga) e quem pode ler.
 */
const MIGRATION = readFileSync(
  join(process.cwd(), "supabase/migrations/20261226180000_extrato_dos_canais.sql"),
  "utf8",
);
const POR_ANUNCIO = readFileSync(
  join(process.cwd(), "supabase/migrations/20261226200000_visoes_por_anuncio.sql"),
  "utf8",
);
const A = ID.PROP_A1;
const A2 = "a0000000-0000-4000-8000-0000000000f2";
const B = ID.PROP_B;

const SEED = `
INSERT INTO auth.users (id) VALUES ('${P.OWNER_A}'),('${P.OWNER_B}'),('${P.AGENT_NONE}'),('${P.AGENT_EDIT}');
INSERT INTO public.account_members (owner_id, member_user_id, status, role, all_properties) VALUES
  ('${P.OWNER_A}', '${P.AGENT_NONE}', 'active', 'agent', true), ('${P.OWNER_A}', '${P.AGENT_EDIT}', 'active', 'agent', true);
INSERT INTO public.account_member_permissions (owner_id, member_user_id, permission, granted) VALUES ('${P.OWNER_A}', '${P.AGENT_EDIT}', 'clients_manage', true);
ALTER TABLE public.properties ADD COLUMN owner_contact_id uuid;
INSERT INTO public.properties (id, owner_id) VALUES ('${A}', '${P.OWNER_A}'), ('${A2}', '${P.OWNER_A}'), ('${B}', '${P.OWNER_B}');
CREATE TABLE public.property_reservations (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), property_id uuid NOT NULL, source text NOT NULL,
  external_uid text NOT NULL, status text NOT NULL DEFAULT 'confirmed', guest_hint text, reservation_url text, guest_contacts jsonb, ota_reservation jsonb, raw_payload jsonb,
  created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.property_listing_raw_data (property_id uuid, airbnb_listing_id text);
CREATE TABLE public.channex_raw_records (entity_type text, channex_id text, payload jsonb);
CREATE TABLE public.channex_twin_links (property_id uuid, primary_listing_id text, primary_title text, primary_room_type_id text, primary_channex_property_id text,
  twin_listing_id text, twin_title text, twin_room_type_id text, twin_channex_property_id text, status text NOT NULL DEFAULT 'active');
GRANT ALL ON public.property_reservations, public.property_listing_raw_data, public.channex_raw_records, public.channex_twin_links TO service_role;
INSERT INTO public.property_listing_raw_data VALUES ('${A}', '1'), ('${A2}', '2');
INSERT INTO public.channex_raw_records VALUES ('channel_listing', '1', '{"title":"45 Fulano · Casa Principal"}'),
  ('channel_listing', '2', '{"title":"45 Fulano · Studio 2"}'), ('channel_listing', '9', '{"title":"45 Fulano · Casa Gêmea"}');
`;

let n = 0;
type Line = {
  type?: string;
  code?: string | null;
  title?: string | null;
  amount?: number | null;
  date?: string;
  profile?: string;
  source?: string;
  owner?: string;
  created?: string;
  prop?: string;
};
const add = (l: Line) => {
  const type = l.type ?? "reservation";
  const q = (v: string | null | undefined) => (v == null ? "null" : `'${v}'`);
  psql(`INSERT INTO public.channel_statement_entries (account_owner_id, channel, profile_key, profile_label, source, line_key, entry_date, entry_type, original_type, confirmation_code, listing_title, amount, transferred_amount, notice_property_id, created_at)
    VALUES ('${l.owner ?? P.OWNER_A}', 'airbnb', '${l.profile ?? "1"}', 'Perfil', '${l.source ?? "file"}', 'k${++n}', '${l.date ?? "2026-05-10"}', '${type}', 'x', ${q(l.code)}, ${q(l.title)},
      ${type === "bank_transfer" ? "null" : (l.amount ?? 100)}, ${type === "bank_transfer" ? 500 : "null"}, ${q(l.prop)}, ${l.created ? `'${l.created}'` : "now()"})`);
};
const where = (code: string) =>
  psql(
    `SELECT string_agg(concat_ws('|', coalesce(property_id::text,'-'), property_basis), ';') FROM public.channel_statement WHERE confirmation_code='${code}'`,
  );
const notices = (code: string) =>
  psql(
    `SELECT string_agg(notice_state || ':' || counted, ',' ORDER BY created_at) FROM public.channel_statement WHERE confirmation_code='${code}' AND source='notice'`,
  );

describe("extrato dos canais", () => {
  beforeAll(() => {
    startDb(SEED);
    psql(MIGRATION);
    psql(MIGRATION); // rodar de novo não quebra nem apaga
  });
  afterAll(() => stopDb());

  it("liga a linha ao imóvel pelo anúncio conectado, ignorando prefixo interno, espaços e maiúsculas", () => {
    add({ code: "HMAAAAAAA1", title: "casa  principal" });
    expect(where("HMAAAAAAA1")).toBe(`${A}|listing`);
  });

  it("anúncio sem prova fica sem imóvel; conectar o gêmeo depois da carga ajusta o histórico sozinho", () => {
    add({ code: "HMAAAAAAA2", title: "Casa Gêmea", date: "2024-01-05" });
    expect(where("HMAAAAAAA2")).toBe("-|none");
    psql(
      `INSERT INTO public.channex_twin_links (property_id, primary_listing_id, primary_title, primary_room_type_id, twin_listing_id, twin_title, twin_room_type_id) VALUES ('${A}', '1', 'Casa Principal', 'r1', '9', 'Casa Gêmea', 'r9')`,
    );
    expect(where("HMAAAAAAA2")).toBe(`${A}|twin`);
    psql(`UPDATE public.channex_twin_links SET status='removed' WHERE twin_listing_id='9'`);
    expect(where("HMAAAAAAA2")).toBe("-|none");
    psql(`UPDATE public.channex_twin_links SET status='active' WHERE twin_listing_id='9'`);
  });

  it("a reserva com o mesmo código vale mais que o nome do anúncio e ensina o nome antigo", () => {
    psql(
      `INSERT INTO public.property_reservations (property_id, source, external_uid) VALUES ('${A2}', 'airbnb', 'airbnb-csv:HMAAAAAAA3')`,
    );
    add({ code: "HMAAAAAAA3", title: "Nome Antigo" });
    add({ code: "HMAAAAAAA4", title: "Nome Antigo" });
    expect(where("HMAAAAAAA3")).toBe(`${A2}|reservation`);
    expect(where("HMAAAAAAA4")).toBe(`${A2}|reservation`);
  });

  it("cada anúncio mantém os números dele; os gêmeos só se unem no total do proprietário, sem contar em dobro", () => {
    const owner = "a0000000-0000-4000-8000-00000000c0c0";
    psql(`UPDATE public.properties SET owner_contact_id='${owner}' WHERE id='${A}'`);
    add({ code: "HMAAAAAAC1", title: "Casa Principal", amount: 70, date: "2023-03-01" });
    add({ code: "HMAAAAAAC2", title: "Casa Gêmea", amount: 30, date: "2023-03-02" });
    add({
      code: "HMAAAAAAC2",
      title: "Casa Gêmea",
      amount: -5,
      date: "2023-03-02",
      type: "cohost_share",
    });
    const sum = (by: string) =>
      psql(
        `SELECT ${by}, sum(amount), sum(lines) FROM public.channel_statement_monthly WHERE month='2023-03-01' GROUP BY 1 ORDER BY 1`,
      );
    expect(sum("listing_id")).toBe("1|70.00|1\n9|25.00|2");
    expect(sum("property_owner_id")).toBe(`${owner}|95.00|3`);
    expect(
      psql(
        `SELECT listing_is_twin, listing_title FROM public.channel_statement WHERE confirmation_code='HMAAAAAAC1'`,
      ),
    ).toBe("f|Casa Principal");
  });

  it("diz em qual anúncio cada reserva foi feita, sem alterar a reserva", () => {
    psql(`INSERT INTO public.property_reservations (property_id, source, external_uid, raw_payload) VALUES
      ('${A}', 'channex', 'c1', '{"rooms":[{"room_type_id":"r9"}]}'), ('${A}', 'channex', 'c2', '{"attributes":{"meta":{"listing_id":"1"}}}'),
      ('${A}', 'airbnb', 'airbnb-csv:HMAAAAAAC2', null), ('${A}', 'airbnb', 'sem-pista', null), ('${A2}', 'airbnb', 'so-um-anuncio', null)`);
    const of = (uid: string) =>
      psql(
        `SELECT coalesce(l.listing_id,'-'), l.basis FROM public.channel_reservation_listing l JOIN public.property_reservations r ON r.id=l.reservation_id WHERE r.external_uid='${uid}'`,
      );
    expect(of("c1")).toBe("9|channel");
    expect(of("c2")).toBe("1|channel");
    expect(of("airbnb-csv:HMAAAAAAC2")).toBe("9|statement");
    expect(of("sem-pista")).toBe("-|none");
    expect(of("so-um-anuncio")).toBe("2|single");
  });

  it("provas de imóveis diferentes para o mesmo nome: sem imóvel, nunca chute", () => {
    psql(
      `INSERT INTO public.property_reservations (property_id, source, external_uid) VALUES ('${A}', 'airbnb', 'airbnb-csv:HMAAAAAAA5')`,
    );
    add({ code: "HMAAAAAAA5", title: "Nome Antigo" });
    expect(where("HMAAAAAAA4")).toBe("-|conflict");
    expect(where("HMAAAAAAA5")).toBe(`${A}|reservation`);
  });

  it("nada passa de uma conta para outra, nem com o mesmo anúncio e o mesmo código", () => {
    add({ owner: P.OWNER_B, code: "HMAAAAAAA3", title: "Casa Principal" });
    expect(
      psql(
        `SELECT property_basis FROM public.channel_statement WHERE account_owner_id='${P.OWNER_B}'`,
      ),
    ).toBe("none");
  });

  it("transferência bancária fica guardada e nunca entra na soma", () => {
    add({ type: "bank_transfer", date: "2025-01-02" });
    add({ code: "HMAAAAAAA6", amount: 500, date: "2025-01-02" });
    expect(
      psql(
        `SELECT sum(amount)::text FROM public.channel_statement_monthly WHERE month='2025-01-01'`,
      ),
    ).toBe("500.00");
    expect(
      psql(
        `SELECT count(*) FROM public.channel_statement WHERE entry_type='bank_transfer' AND NOT counted`,
      ),
    ).toBe("1");
    expect(() =>
      psql(`UPDATE public.channel_statement_entries SET amount=1 WHERE entry_type='bank_transfer'`),
    ).toThrow();
  });

  it("aviso vale até o arquivo confirmar e nunca soma em dobro", () => {
    add({ source: "notice", code: "HMAAAAAAB1", amount: 300, date: "2026-12-20", prop: A });
    expect(notices("HMAAAAAAB1")).toBe("pending:true");
    expect(where("HMAAAAAAB1")).toBe(`${A}|reservation`);
    add({ code: "HMAAAAAAB1", amount: 300, date: "2026-12-21" });
    expect(notices("HMAAAAAAB1")).toBe("confirmed:false");
    add({ source: "notice", code: "HMAAAAAAB2", amount: 300, date: "2026-12-20" });
    add({ code: "HMAAAAAAB2", amount: 280, date: "2026-12-20" });
    expect(notices("HMAAAAAAB2")).toBe("divergent:false");
    add({ source: "notice", code: "HMAAAAAAB3", amount: 300, created: "2026-12-20T10:00Z" });
    add({ source: "notice", code: "HMAAAAAAB3", amount: 310, created: "2026-12-20T11:00Z" });
    expect(notices("HMAAAAAAB3")).toBe("superseded:false,pending:true");
  });

  it("nenhum membro lê nem grava direto, nem o titular; só o servidor", () => {
    const tables = [
      "channel_statement_entries",
      "channel_statement_imports",
      "channel_statement",
      "channel_statement_monthly",
      "channel_reservation_listing",
    ];
    for (const uid of [P.OWNER_A, P.AGENT_EDIT, P.AGENT_NONE, P.OWNER_B])
      for (const t of tables)
        expect(as({ kind: "user", uid }, `SELECT count(*) FROM public.${t}`).ok).toBe(false);
    expect(as({ kind: "user", uid: P.OWNER_A }, `SELECT ${call("1", [])}`).ok).toBe(false);
    for (const t of tables)
      expect(as({ kind: "service_role" }, `SELECT count(*) FROM public.${t}`).ok).toBe(true);
    expect(
      psql(
        `SELECT count(*) FROM information_schema.role_table_grants WHERE (table_name LIKE 'channel_statement%' OR table_name='channel_reservation_listing') AND grantee IN ('anon','authenticated')`,
      ),
    ).toBe("0");
  });
});

type FileLine = {
  key: string;
  date: string;
  code?: string;
  amount: number;
  type?: string;
  currency?: string;
};
/** Chamada da função de importação como o servidor a faz. `totals` presente = arquivo que prova o mês de 2022-MM. */
function call(
  profile: string,
  lines: FileLine[],
  covers?: { from: string; to: string; totals: Record<string, number> },
) {
  const json = lines.map((l) => ({
    line_key: l.key,
    entry_date: l.date,
    entry_type: l.type ?? "reservation",
    original_type: "x",
    confirmation_code: l.code ?? null,
    currency: l.currency ?? "BRL",
    amount: l.type === "bank_transfer" ? null : l.amount,
    transferred_amount: null,
    raw: { Data: l.date },
  }));
  const c = covers
    ? `'${covers.from}', '${covers.to}', '${JSON.stringify(covers.totals)}'`
    : "null, null, null";
  return `public.import_channel_statement('${P.OWNER_A}', 'airbnb', '${profile}', 'Perfil', '${JSON.stringify(json)}'::jsonb, '{}'::jsonb, ${c})`;
}
const run = (...a: Parameters<typeof call>) =>
  JSON.parse(psql(`SELECT ${call(...a)}`)) as { lines_new: number; lines_superseded: number };
const total = (profile: string) =>
  psql(
    `SELECT coalesce(sum(amount) FILTER (WHERE counted), 0), count(*) FROM public.channel_statement WHERE profile_key='${profile}'`,
  );

describe("importação e conferência por período", () => {
  beforeAll(() => {
    startDb(SEED);
    psql(MIGRATION);
  });
  afterAll(() => stopDb());
  const MARCH = { from: "2022-03-01", to: "2022-03-31" };
  const a = { key: "a", date: "2022-03-02", code: "HMBBBBBBB1", amount: 100 };
  const b = { key: "b", date: "2022-03-10", code: "HMBBBBBBB2", amount: 50 };

  it("repetir o arquivo não cria nada; arquivo parcial nunca tira linha da soma", () => {
    expect(run("p1", [a, b])).toMatchObject({ lines_new: 2, lines_superseded: 0 });
    expect(run("p1", [a, b])).toMatchObject({ lines_new: 0 });
    expect(run("p1", [b])).toMatchObject({ lines_new: 0, lines_superseded: 0 });
    expect(total("p1")).toBe("150.00|2");
  });

  it("valor corrigido pelo canal: com o período provado, a antiga sai da soma, fica guardada e aponta a nova", () => {
    const fixed = { ...a, key: "a2", amount: 90 };
    expect(run("p1", [fixed, b], { ...MARCH, totals: { BRL: 140 } })).toMatchObject({
      lines_new: 1,
      lines_superseded: 1,
    });
    expect(total("p1")).toBe("140.00|3");
    expect(
      psql(
        `SELECT o.superseded_reason, n.line_key FROM public.channel_statement_entries o JOIN public.channel_statement_entries n ON n.id=o.replaced_by_entry_id WHERE o.line_key='a' AND o.profile_key='p1'`,
      ),
    ).toBe("replaced|a2");
  });

  it("arquivos sobrepostos: vale o último comprovado; reimportar o certo desfaz uma importação errada", () => {
    expect(run("p1", [a, b], { ...MARCH, totals: { BRL: 150 } })).toMatchObject({
      lines_new: 0,
      lines_superseded: 1,
    });
    expect(total("p1")).toBe("150.00|3");
    run("p1", [{ ...a, key: "a2", amount: 90 }]); // parcial antigo não ressuscita linha
    expect(total("p1")).toBe("150.00|3");
  });

  it("linha fora do período provado, transferência e outro perfil não são tocados", () => {
    run("p2", [
      a,
      { key: "t", date: "2022-03-05", amount: 0, type: "bank_transfer" },
      { ...b, key: "abr", date: "2022-04-01" },
    ]);
    expect(run("p2", [b], { ...MARCH, totals: { BRL: 50 } })).toMatchObject({
      lines_superseded: 1,
    });
    expect(
      psql(
        `SELECT string_agg(line_key, ',' ORDER BY line_key) FROM public.channel_statement_entries WHERE profile_key='p2' AND superseded_at IS NULL`,
      ),
    ).toBe("abr,b,t");
    expect(total("p1")).toBe("150.00|3");
  });

  it("total que não é o do arquivo, em qualquer moeda, ou falha no meio: nada é gravado", () => {
    const before = psql(`SELECT count(*) FROM public.channel_statement_imports`);
    const usd = { ...b, key: "u", currency: "USD" };
    expect(() => run("p3", [a, b], { ...MARCH, totals: { BRL: 151 } })).toThrow(
      /statement_total_mismatch/,
    );
    expect(() => run("p3", [a, usd], { ...MARCH, totals: { BRL: 150 } })).toThrow(
      /statement_total_mismatch/,
    );
    expect(() => run("p3", [a, b], { ...MARCH, totals: {} })).toThrow(/statement_total_mismatch/);
    expect(() => run("p3", [a, { ...b, type: "tipo_invalido" }])).toThrow();
    expect(total("p3")).toBe("0|0");
    expect(psql(`SELECT count(*) FROM public.channel_statement_imports`)).toBe(before);
    expect(run("p3", [a, usd], { ...MARCH, totals: { BRL: 100, USD: 50 } })).toMatchObject({
      lines_new: 2,
    });
  });

  it("aviso que o canal nunca confirma vence quando um arquivo comprovado passa da data", () => {
    add({ source: "notice", profile: "p4", code: "HMBBBBBBB7", amount: 376, date: "2022-03-20" });
    run("p4", [a]);
    expect(total("p4")).toBe("476.00|2");
    run("p4", [a], { ...MARCH, to: "2022-03-24", totals: { BRL: 100 } });
    expect(notices("HMBBBBBBB7")).toBe("pending:true");
    run("p4", [a], { ...MARCH, totals: { BRL: 100 } });
    expect(notices("HMBBBBBBB7")).toBe("unconfirmed:false");
    expect(total("p4")).toBe("100.00|2");
  });

  it("aviso não se confirma sozinho com duas linhas possíveis, outra moeda ou sinal trocado", () => {
    add({ source: "notice", profile: "p5", code: "HMBBBBBBB8", amount: 100, date: "2022-03-20" });
    run("p5", [
      { key: "1", date: "2022-03-20", code: "HMBBBBBBB8", amount: 60 },
      { key: "2", date: "2022-03-21", code: "HMBBBBBBB8", amount: 40 },
    ]);
    expect(notices("HMBBBBBBB8")).toBe("divergent:false");
    add({ source: "notice", profile: "p5", code: "HMBBBBBBB9", amount: 100, date: "2022-03-20" });
    run("p5", [
      { key: "3", date: "2022-03-20", code: "HMBBBBBBB9", amount: 100, currency: "USD" },
      { key: "4", date: "2022-03-20", code: "HMBBBBBBB9", amount: -100 },
    ]);
    expect(notices("HMBBBBBBB9")).toBe("pending:true");
  });

  it("aviso de perfil ainda desconhecido é confirmado pelo arquivo de qualquer perfil", () => {
    add({ source: "notice", profile: "aviso", code: "HMBBBBBBC1", amount: 80, date: "2022-03-20" });
    run("p6", [{ key: "1", date: "2022-03-21", code: "HMBBBBBBC1", amount: 80 }]);
    expect(notices("HMBBBBBBC1")).toBe("confirmed:false");
  });

  it("aviso de perfil ainda desconhecido vence com arquivo comprovado de qualquer perfil do mesmo canal e conta", () => {
    const late = { from: "2022-04-01", to: "2022-04-30" };
    const line = { key: "l", date: "2022-04-02", code: "HMBBBBBBC3", amount: 10 };
    add({ source: "notice", profile: "aviso", code: "HMBBBBBBC2", amount: 70, date: "2022-04-20" });
    add({ source: "notice", profile: "p8", code: "HMBBBBBBC4", amount: 70, date: "2022-04-20" });
    run("p7", [line]);
    run("p7", [line], { ...late, to: "2022-04-24", totals: { BRL: 10 } });
    expect(notices("HMBBBBBBC2")).toBe("pending:true");
    psql(
      `INSERT INTO public.channel_statement_imports (account_owner_id, channel, profile_key, profile_label, period_from, period_to, lines_total, lines_new, report, covers_from, covers_to)
       SELECT o, c, 'p7', 'Perfil', '${late.from}', '${late.to}', 0, 0, '{}', '${late.from}', '${late.to}' FROM (VALUES ('${P.OWNER_B}'::uuid, 'airbnb'), ('${P.OWNER_A}'::uuid, 'booking')) v(o, c)`,
    );
    expect(notices("HMBBBBBBC2")).toBe("pending:true"); // outra conta e outro canal não contam
    run("p7", [line], { ...late, totals: { BRL: 10 } });
    expect(notices("HMBBBBBBC2")).toBe("unconfirmed:false");
    expect(notices("HMBBBBBBC4")).toBe("pending:true"); // perfil conhecido só vence com arquivo do próprio perfil
  });

  it("tipo que o sistema ainda não conhece entra como veio e não se repete ao reimportar", () => {
    const csv = [
      "Data,Tipo,Código de confirmação,Anúncio,Moeda,Valor,Pago",
      "06/01/2022,Tipo Que Não Existia,HMBBBBBBC5,Casa Principal,BRL,-10.10,",
      "06/01/2022,Tipo Que Não Existia,HMBBBBBBC5,Casa Principal,BRL,-10.10,",
      "06/02/2022,Reserva,HMBBBBBBC5,Casa Principal,BRL,200.00,",
    ].join("\n");
    const send = () =>
      JSON.parse(
        psql(
          `SELECT public.import_channel_statement('${P.OWNER_A}', 'airbnb', 'p9', 'Perfil', '${JSON.stringify(parseAirbnbStatementCsv(csv))}'::jsonb, '{}'::jsonb, '2022-06-01', '2022-06-30', '{"BRL": 179.80}')`,
        ),
      );
    expect(send()).toMatchObject({ lines_new: 3, lines_superseded: 0 });
    expect(send()).toMatchObject({ lines_new: 0, lines_superseded: 0 });
    expect(total("p9")).toBe("179.80|3");
    expect(
      psql(
        `SELECT DISTINCT entry_type, original_type FROM public.channel_statement_entries WHERE profile_key='p9' AND entry_type='other'`,
      ),
    ).toBe("other|Tipo Que Não Existia");
  });
});

describe("visões por anúncio (20261226200000)", () => {
  const listings = () =>
    psql(
      `SELECT string_agg(concat_ws('|', r.external_uid, coalesce(l.listing_id, '-'), l.basis), ';' ORDER BY r.external_uid) FROM public.channel_reservation_listing l JOIN public.property_reservations r ON r.id = l.reservation_id`,
    );
  const mine = (uid: string, from = "2026-01-01", to = "2026-12-31") =>
    as(
      { kind: "user", uid },
      `SELECT count(*) || ':' || coalesce(string_agg(coalesce(listing_title, '-') || '|' || is_twin, ';' ORDER BY listing_title), '') FROM public.reservation_listings(ARRAY['${A}','${A2}','${B}']::uuid[], '${from}', '${to}')`,
    );
  beforeAll(() => {
    startDb(SEED);
    psql(`ALTER TABLE public.property_reservations ADD COLUMN checkin_date date NOT NULL DEFAULT '2026-05-10';
      INSERT INTO public.channex_twin_links (property_id, primary_listing_id, primary_title, primary_room_type_id, primary_channex_property_id, twin_listing_id, twin_title, twin_room_type_id, twin_channex_property_id) VALUES ('${A}', '1', 'Casa Principal', 'r1', 'c1', '9', 'Casa Gêmea', 'r9', 'c9');
      INSERT INTO public.property_reservations (property_id, source, external_uid, raw_payload, guest_contacts) VALUES
        ('${A}', 'channex', 'a-marca-gemeo', '{"attributes":{"meta":{"listing_id":"9"},"rooms":[{"room_type_id":"r1"}]}}', null),
        ('${A}', 'channex', 'b-unidade-principal', '{"rooms":[{"room_type_id":"r1"}]}', null),
        ('${A}', 'channex', 'c-propriedade-gemeo', '{"property_id":"c9"}', null),
        ('${A}', 'airbnb', 'd-pelo-extrato', null, '{"code":"HMCCCCCCC1"}'),
        ('${A}', 'airbnb', 'e-sem-prova', null, null),
        ('${A2}', 'airbnb', 'f-anuncio-unico', null, null),
        ('${A}', 'manual', 'g-bloqueio', null, null),
        ('${B}', 'airbnb', 'h-outra-conta', null, null)`);
    psql(MIGRATION);
    add({ code: "HMCCCCCCC1", title: "Casa Gêmea" });
  });
  afterAll(() => stopDb());

  it("a visão reescrita dá a mesma resposta da anterior, sem repetir reserva", () => {
    const before = listings();
    psql(POR_ANUNCIO);
    psql(POR_ANUNCIO); // rodar de novo não quebra
    expect(listings()).toBe(before);
    expect(before).toBe(
      "a-marca-gemeo|9|channel;b-unidade-principal|1|channel;c-propriedade-gemeo|9|channel;d-pelo-extrato|9|statement;e-sem-prova|-|none;f-anuncio-unico|2|single;h-outra-conta|-|none",
    );
  });

  it("a função só responde por casa com gêmeo, dentro do período e para quem vê o imóvel", () => {
    expect(mine(P.OWNER_A).out).toBe(
      "5:Casa Gêmea|true;Casa Gêmea|true;Casa Gêmea|true;Casa Principal|false;-|false",
    );
    expect(mine(P.AGENT_NONE).out).toContain("5:");
    expect(mine(P.OWNER_B).out).toBe("0:");
    expect(mine(P.OWNER_A, "2026-06-01").out).toBe("0:");
    expect(
      as(
        { kind: "anon" },
        `SELECT * FROM public.reservation_listings(ARRAY['${A}']::uuid[], '2026-01-01', '2026-12-31')`,
      ).ok,
    ).toBe(false);
    expect(
      as({ kind: "user", uid: P.OWNER_A }, "SELECT * FROM public.channel_reservation_listing").ok,
    ).toBe(false);
  });

  it("casa com vários gêmeos: cada reserva no anúncio certo, e marcas em conflito não provam nada", () => {
    psql(`INSERT INTO public.channex_twin_links (property_id, primary_listing_id, primary_title, primary_room_type_id, primary_channex_property_id, twin_listing_id, twin_title, twin_room_type_id, twin_channex_property_id) VALUES ('${A}', '1', 'Casa Principal', 'r1', 'c1', '8', 'Casa Trigêmea', 'r8', 'c8');
      INSERT INTO public.property_reservations (property_id, source, external_uid, raw_payload, guest_contacts, ota_reservation) VALUES
        ('${A}', 'channex', 't1-trigemeo', '{"rooms":[{"room_type_id":"r8"}]}', null, null),
        ('${A}', 'channex', 't2-principal-de-dois-pares', '{"meta":{"listing_id":"1"}}', null, null),
        ('${A}', 'channex', 't3-mais-forte-vence', '{"meta":{"listing_id":"8"},"rooms":[{"room_type_id":"r9"}]}', null, null),
        ('${A}', 'channex', 't4-empate', '{"meta":{"listing_id":"8"},"rooms":[{"room_type_id":"r9"}]}', null, '{"listing_id":"9"}'),
        ('${A}', 'channex', 't5-empate-com-extrato', '{"meta":{"listing_id":"8"},"ota_listing_id":"9"}', '{"code":"HMCCCCCCC1"}', null)`);
    expect(
      psql(
        `SELECT string_agg(concat_ws('|', r.external_uid, coalesce(l.listing_id, '-'), l.basis), ';' ORDER BY r.external_uid) FROM public.channel_reservation_listing l JOIN public.property_reservations r ON r.id = l.reservation_id WHERE r.external_uid ~ '^t[0-9]'`,
      ),
    ).toBe(
      "t1-trigemeo|8|channel;t2-principal-de-dois-pares|1|channel;t3-mais-forte-vence|8|channel;t4-empate|-|none;t5-empate-com-extrato|-|none",
    );
    // Uma linha por reserva, mesmo com o principal repetido nos dois pares.
    expect(
      psql(
        `SELECT count(*) = count(DISTINCT reservation_id) FROM public.channel_reservation_listing`,
      ),
    ).toBe("t");
    psql(`DELETE FROM public.channex_twin_links WHERE twin_listing_id = '8'`);
  });

  it("a nota do gêmeo fica no par e só aceita de 0 a 5", () => {
    psql(`UPDATE public.channex_twin_links SET airbnb_rating = 4.87 WHERE twin_listing_id = '9'`);
    expect(psql(`SELECT airbnb_rating FROM public.channex_twin_links`)).toBe("4.87");
    expect(() => psql(`UPDATE public.channex_twin_links SET airbnb_rating = 6`)).toThrow();
  });
});
