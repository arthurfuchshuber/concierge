/**
 * FASE 51 (18/12/2026): registro completo de atividade por pessoa da conta.
 *
 * Trava: (1) D9: senha, código, PIN, Wi-Fi e dado bancário nunca chegam ao `diff` nem ao `summary`;
 * (2) uma conta nunca lê a atividade de outra; (3) chave restrita a imóveis lê só as linhas desses imóveis;
 * (4) IA e automação não distorcem a participação humana; (5) o registro é best-effort (nunca lança) e roda
 * DEPOIS da rotina, fora da resposta; (6) a API ganhou `activity:read` com `/activity` e `/activity/summary`.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  RESTRICTED,
  isHumanOrigin,
  isSensitiveKey,
  sanitizeActivityDiff,
  sanitizeActivitySummary,
  summarizeActivities,
  type ActivityMetricRow,
} from "../activity-log";
import { ACTIVITY_CATALOG, playbookFieldInfo } from "../activity-catalog";
import { recordApiActivity, recordUserActivity } from "../activity-log.server";
import { readAccountActivities, readAccountActivitiesSummary } from "../public-api/read.server";
import { API_RESOURCES } from "../public-api/registry";
import { API_SCOPES, API_SCOPE_LABELS } from "../public-api/scopes";
import { SCREEN_COVERAGE } from "../public-api/coverage";

type Row = Record<string, unknown>;

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const U1 = "33333333-3333-4333-8333-333333333331";
const U2 = "33333333-3333-4333-8333-333333333332";
const P1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const P2 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
const PB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";

/** Banco em memória com os filtros usados pelo registro e pelas leituras. */
function fakeDb(tables: Record<string, Row[]>, opts: { insertError?: string; throwOnInsert?: boolean } = {}) {
  const inserted: Array<{ table: string; row: Row }> = [];
  const db = {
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
        gte: (c: string, v: string) => ((rows = rows.filter((r) => String(r[c]) >= v)), q),
        lt: (c: string, v: string) => ((rows = rows.filter((r) => String(r[c]) < v)), q),
        order: () => q,
        limit: async () => ({ data: rows.map(pick), error: null }),
        range: async (a: number, b: number) => ({ data: rows.slice(a, b + 1).map(pick), error: null }),
        maybeSingle: async () => ({ data: rows[0] ? pick(rows[0]) : null, error: null }),
        insert: async (row: Row) => {
          if (opts.throwOnInsert) throw new Error("rede caiu");
          if (opts.insertError) return { error: { message: opts.insertError } };
          inserted.push({ table, row });
          return { error: null };
        },
      };
      return q;
    },
  };
  return { db, inserted };
}

const caller = (ownerId: string, propertyIds: string[] | null = null) => ({ keyId: "key-1", ownerId, scopes: ["activity:read" as const], propertyIds });

describe("Fase 51 · sanitização D9", () => {
  it("troca por [RESTRITO] senha, código, PIN, Wi-Fi e dados bancários, antes e depois", () => {
    const diff = sanitizeActivityDiff({
      lock_code: { before: "1234", after: "9876" },
      wifiPassword: { before: "velha", after: "nova-senha" },
      gate_code: { before: "11", after: "22" },
      pin: { before: "0000", after: "1111" },
      pix_key: { before: "a@b.com", after: "c@d.com" },
      bank: { before: "Itaú 1234-5", after: "Nubank 999" },
      "Senha do Wi-Fi": { before: "x", after: "y" },
      codigo_do_portao: { before: "1", after: "2" },
      name: { before: "Ana", after: "Ana Maria" },
    });
    const json = JSON.stringify(diff);
    for (const secret of ["1234", "9876", "velha", "nova-senha", "0000", "1111", "a@b.com", "Itaú", "Nubank"]) expect(json).not.toContain(secret);
    expect(diff["lock_code"]).toEqual({ before: RESTRICTED, after: RESTRICTED });
    expect(diff["Senha do Wi-Fi"]).toEqual({ before: RESTRICTED, after: RESTRICTED });
    expect(diff["name"]).toEqual({ before: "Ana", after: "Ana Maria" });
  });

  it("não mascara por engano palavras que só contêm o trecho (block, opinion)", () => {
    expect(isSensitiveKey("block_id")).toBe(false);
    expect(isSensitiveKey("opinion")).toBe(false);
    expect(isSensitiveKey("lockCode")).toBe(true);
    expect(isSensitiveKey("wi_fi_password")).toBe(true);
  });

  it("mascara valores sensíveis dentro de objetos e corta o que não mudou", () => {
    const diff = sanitizeActivityDiff({ acesso: { before: null, after: { lock_code: "1234", note: "porta azul" } }, city: { before: "Foz", after: "Foz" } });
    expect(JSON.stringify(diff)).not.toContain("1234");
    expect(diff["city"]).toBeUndefined();
  });

  it("o resumo nunca leva o valor digitado depois de senha/código/PIN", () => {
    const s = sanitizeActivitySummary("Criou a pendência “trocar senha: abc987 e código 5544”");
    expect(s).not.toContain("abc987");
    expect(s).not.toContain("5544");
  });

  it("acessos e Dossiê sigiloso: só o fato, nunca o valor", () => {
    const access = ACTIVITY_CATALOG["savePropertyAccess"]!.describe({
      payload: { propertyId: P1, lockCode: "4321", wifiPassword: "minha-senha" },
      result: {},
      record: null,
      before: null,
    })!;
    expect(access.area).toBe("acessos");
    expect(JSON.stringify(access)).not.toContain("4321");
    expect(JSON.stringify(access)).not.toContain("minha-senha");
    expect(access.listFields).toBe(true); // os nomes entram depois, só os que mudaram (M7.5.75)

    expect(playbookFieldInfo("f:senha_do_wi_fi").secret).toBe(true);
    const row = ACTIVITY_CATALOG["savePlaybookRow"]!.describe({
      payload: { propertyId: P1, rowId: "f:codigo_da_porta", value: "7788" },
      result: {},
      record: null,
      before: null,
    })!;
    expect(row.area).toBe("acessos");
    expect(JSON.stringify(row)).not.toContain("7788");
  });

  it("recordUserActivity grava sanitizado, com a conta e a origem", async () => {
    const { db, inserted } = fakeDb({ profiles: [{ id: U1, full_name: "Carla" }] });
    const ok = await recordUserActivity(
      {
        accountOwnerId: A,
        userId: U1,
        userEmail: "carla@x.com",
        eventType: "update",
        area: "acessos",
        action: "alterou_acessos",
        propertyId: P1,
        summary: "Atualizou a senha: 12345678 do imóvel",
        diff: { wifi_password: { before: "a", after: "b" }, lock_code: { before: "1", after: "2" } },
        origin: "web",
      },
      db as never,
    );
    expect(ok).toBe(true);
    const row = inserted[0]!.row;
    expect(inserted[0]!.table).toBe("account_user_activities");
    expect(row["account_owner_id"]).toBe(A);
    expect(row["user_name"]).toBe("Carla");
    expect(row["origin"]).toBe("web");
    expect(JSON.stringify(row)).not.toContain("12345678");
    expect((row["diff"] as Row)["wifi_password"]).toEqual({ before: RESTRICTED, after: RESTRICTED });
  });
});

describe("Fase 51 · best-effort (nunca quebra o fluxo)", () => {
  const base = { accountOwnerId: A, userId: U1, userName: "Carla", userEmail: "c@x.com", eventType: "conclude" as const, area: "limpezas" as const, action: "concluiu_limpeza", summary: "Concluiu a limpeza", origin: "web" as const };

  it("erro do banco devolve false, sem lançar", async () => {
    const { db } = fakeDb({}, { insertError: "permission denied" });
    await expect(recordUserActivity(base, db as never)).resolves.toBe(false);
  });

  it("exceção na gravação devolve false, sem lançar", async () => {
    const { db } = fakeDb({}, { throwOnInsert: true });
    await expect(recordUserActivity(base, db as never)).resolves.toBe(false);
  });

  it("evento fora da lista fechada não é gravado", async () => {
    const { db, inserted } = fakeDb({});
    await expect(recordUserActivity({ ...base, area: "qualquer" as never }, db as never)).resolves.toBe(false);
    expect(inserted).toHaveLength(0);
  });

  it("o middleware só registra DEPOIS do sucesso, em segundo plano e sem mudar a resposta", () => {
    const src = readFileSync("src/lib/audit-fn-middleware.ts", "utf8");
    const after = src.indexOf("const result = await next();");
    expect(src.indexOf("await scheduleActivity(name, payload, result, captured);")).toBeGreaterThan(after);
    expect(src).toContain("runInBackground(() =>");
    // falha do registro nunca chega à tela: o agendamento tem o próprio try/catch silencioso
    expect(src).toMatch(/scheduleActivity[\s\S]*catch \(e\) \{\s*\/\* silent — activity log must not break the main server action \*\//);
  });

  it("IA e relógio registram sem alterar o resultado da ação", () => {
    const ai = readFileSync("src/lib/guest-ai-ops-apply.server.ts", "utf8");
    expect(ai).toContain('origin: "ai"');
    expect(ai).toMatch(/recordAutomationActivity[\s\S]*\.catch\(\(\) => \{/);
    const cron = readFileSync("src/lib/auto-checkout.server.ts", "utf8");
    expect(cron).toContain('origin: "automation"');
  });
});

describe("Fase 51 · isolamento entre contas e corte por imóvel", () => {
  const rows: Row[] = [
    { id: "1", account_owner_id: A, user_id: U1, user_name: "Carla", user_email: "c@x.com", created_at: "2026-12-10T12:00:00.000Z", event_type: "conclude", area: "limpezas", action: "concluiu_limpeza", property_id: P1, entity_type: "cleaning", entity_id: "c1", summary: "Concluiu a limpeza", diff: { lock_code: { before: "1", after: "2" } }, origin: "web", ip: "10.0.0.1", user_agent: "Mozilla" },
    { id: "2", account_owner_id: A, user_id: U2, user_name: "Bia", user_email: "b@x.com", created_at: "2026-12-11T12:00:00.000Z", event_type: "update", area: "dossie", action: "editou_campo_dossie", property_id: P2, entity_type: null, entity_id: null, summary: "Editou", diff: {}, origin: "pwa" },
    { id: "3", account_owner_id: A, user_id: U1, user_name: "Carla", user_email: "c@x.com", created_at: "2026-12-11T13:00:00.000Z", event_type: "login", area: "auth", action: "entrou_no_sistema", property_id: null, entity_type: null, entity_id: null, summary: "Entrou no sistema", diff: {}, origin: "web" },
    { id: "4", account_owner_id: B, user_id: U2, user_name: "Outra", user_email: "o@x.com", created_at: "2026-12-11T12:00:00.000Z", event_type: "update", area: "dossie", action: "x", property_id: PB, entity_type: null, entity_id: null, summary: "De outra conta", diff: {}, origin: "web" },
  ];
  const q = { userId: null, area: null, from: "2026-12-01", to: "2026-12-31", limit: 50, offset: 0 };

  it("uma conta nunca lê a atividade de outra", async () => {
    const { db } = fakeDb({ account_user_activities: rows });
    const page = await readAccountActivities(db as never, caller(A), [P1, P2], false, q);
    expect(page.data.map((r) => r.id).sort()).toEqual(["1", "2", "3"]);
    const other = await readAccountActivities(db as never, caller(B), [PB], false, q);
    expect(other.data.map((r) => r.id)).toEqual(["4"]);
  });

  it("a projeção não devolve IP nem navegador e reaplica a máscara do diff", async () => {
    const { db } = fakeDb({ account_user_activities: rows });
    const page = await readAccountActivities(db as never, caller(A), [P1, P2], false, q);
    const first = page.data.find((r) => r.id === "1")!;
    expect(first).not.toHaveProperty("ip");
    expect(first).not.toHaveProperty("user_agent");
    expect(JSON.stringify(first.diff)).toContain(RESTRICTED);
  });

  it("chave restrita a imóveis vê só as linhas desses imóveis (sem as da conta inteira)", async () => {
    const { db } = fakeDb({ account_user_activities: rows });
    const page = await readAccountActivities(db as never, caller(A, [P1]), [P1], true, q);
    expect(page.data.map((r) => r.id)).toEqual(["1"]);
    const none = await readAccountActivities(db as never, caller(A, []), [], true, q);
    expect(none.data).toEqual([]);
  });

  it("o resumo da API também respeita a conta e o corte por imóvel", async () => {
    const { db } = fakeDb({ account_user_activities: rows });
    const all = await readAccountActivitiesSummary(db as never, caller(A), [P1, P2], false, { from: "2026-12-01", to: "2026-12-31" });
    expect(all.team_human_actions).toBe(3);
    const restricted = await readAccountActivitiesSummary(db as never, caller(A, [P2]), [P2], true, { from: "2026-12-01", to: "2026-12-31" });
    expect(restricted.team_human_actions).toBe(1);
    expect(restricted.users.map((u) => u.user_name)).toEqual(["Bia"]);
  });
});

describe("Fase 51 · IA e automação fora do esforço humano", () => {
  const r = (user: string | null, origin: string, at: string, area = "limpezas"): ActivityMetricRow => ({ user_id: user, user_name: user ? `P-${user.slice(-1)}` : null, created_at: at, area, origin });

  it("participação = ações humanas da pessoa ÷ ações humanas da equipe", () => {
    const rows = [
      r(U1, "web", "2026-12-10T12:00:00Z"),
      r(U1, "pwa", "2026-12-11T12:00:00Z", "pendencias"),
      r(U1, "api", "2026-12-11T13:00:00Z"),
      r(U2, "web", "2026-12-12T12:00:00Z"),
      ...Array.from({ length: 50 }, (_, i) => r(null, i % 2 ? "ai" : "automation", `2026-12-12T1${i % 10}:00:00Z`)),
    ];
    const s = summarizeActivities(rows);
    expect(s.team_human_actions).toBe(4);
    expect(s.team_active_days).toBe(3); // 10, 11 e 12 de dezembro; IA e automação não contam
    expect(s.automated_actions).toBe(50);
    const u1 = s.users.find((u) => u.user_id === U1)!;
    const u2 = s.users.find((u) => u.user_id === U2)!;
    expect(u1.team_share_pct).toBe(75);
    expect(u2.team_share_pct).toBe(25);
    expect(u1.active_days).toBe(2);
    expect(u1.by_area).toEqual({ limpezas: 2, pendencias: 1 });
    const ai = s.users.find((u) => !u.human && u.user_name === "IA")!;
    expect(ai.team_share_pct).toBeNull();
    expect(isHumanOrigin("ai")).toBe(false);
    expect(isHumanOrigin("automation")).toBe(false);
    expect(isHumanOrigin("api")).toBe(true);
  });

  it("dias ativos contam no fuso de Brasília", () => {
    const s = summarizeActivities([r(U1, "web", "2026-12-11T01:00:00Z"), r(U1, "web", "2026-12-10T22:00:00Z")]);
    // 01:00 UTC do dia 11 ainda é dia 10 em Brasília
    expect(s.users[0]!.active_days).toBe(1);
  });
});

describe("Fase 51 · API v1", () => {
  it("escopo activity:read com rótulo e as duas rotas no registro", () => {
    expect(API_SCOPES).toContain("activity:read");
    expect(API_SCOPE_LABELS["activity:read"].title).toBe("Atividade");
    const paths = API_RESOURCES.filter((x) => x.scope === "activity:read").map((x) => `${x.method} ${x.path}`);
    expect(paths).toEqual(["GET /activity", "GET /activity/summary"]);
    expect(SCREEN_COVERAGE["listAccountActivitiesFn"]).toBe("route:/activity");
    expect(SCREEN_COVERAGE["getAccountActivitiesSummaryFn"]).toBe("route:/activity");
  });

  it("escrita pela API vira linha com origem api e a chave; leitura do catálogo não entra", async () => {
    const { db, inserted } = fakeDb({ profiles: [{ id: A, full_name: "Titular" }] });
    const ok = await recordApiActivity({ db: db as never, caller: { keyId: "44444444-4444-4444-8444-444444444444", ownerId: A }, method: "POST", path: "/tasks", scope: "tasks:write", body: { property_id: P1, title: "x" }, pathParams: {} });
    expect(ok).toBe(true);
    const row = inserted[0]!.row;
    expect(row["origin"]).toBe("api");
    expect(row["api_key_id"]).toBe("44444444-4444-4444-8444-444444444444");
    expect(row["area"]).toBe("pendencias");
    expect(row["property_id"]).toBe(P1);

    const read = await recordApiActivity({ db: db as never, caller: { keyId: "k", ownerId: A }, method: "POST", path: "/actions/{name}", scope: null, body: {}, pathParams: { name: "listMyTeam" } });
    expect(read).toBe(false);
    expect(inserted).toHaveLength(1);
  });

  it("a ação do catálogo pela API usa a mesma frase da tela", async () => {
    const { db, inserted } = fakeDb({ profiles: [{ id: A, full_name: "Titular" }] });
    await recordApiActivity({ db: db as never, caller: { keyId: "44444444-4444-4444-8444-444444444444", ownerId: A }, method: "POST", path: "/actions/{name}", scope: null, body: { conversationId: "c" }, pathParams: { name: "resolveHandoffConversation" } });
    expect(inserted[0]!.row["area"]).toBe("atendimento");
    expect(String(inserted[0]!.row["summary"])).toContain("pela API");
  });
});
