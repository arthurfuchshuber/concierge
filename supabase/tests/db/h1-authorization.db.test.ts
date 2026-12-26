import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PRODUCTION_SNAPSHOT_2026_12_07 } from "./fixtures/production-snapshot-2026-12-07";
import {
  affected,
  as,
  MIGRATIONS_DIR,
  psql,
  splitSql,
  startDb,
  stopDb,
  type Actor,
  type ExtractedRules,
} from "./harness";

/**
 * H1 — CARACTERIZAÇÃO (07/12/2026) das regras de banco que decidem o funil, o financeiro do proprietário e as
 * fotos dos imóveis, rodando as funções/políticas/gatilhos DO REPOSITÓRIO num Postgres real.
 *
 * Convenção:
 *  - `it(...)`        = contrato de segurança que já vale e precisa continuar valendo.
 *  - `it.fails(...)`  = contrato de segurança ESPERADO que hoje NÃO vale (gap conhecido, com o ID do laudo).
 *                       Passa enquanto o gap existir; quando a correção entrar, vira falha e obriga a trocar
 *                       `it.fails` por `it` — nunca o contrário.
 *  - `it.todo(...)`   = contrato que não dá para executar aqui (regra fora do repositório ou decisão pendente).
 *
 * Perfis espelham a consulta Q4 de produção (07/12/2026): titular; agente sem permissões explícitas; agente que
 * também é prestador, sem permissões explícitas e só com o imóvel atribuído; agente com operation_edit.
 */

const OWNER_A = "a0000000-0000-4000-8000-000000000001";
const AGENT_EDIT = "a0000000-0000-4000-8000-000000000002"; // operation_view + operation_edit + clients_manage
const AGENT_NONE = "a0000000-0000-4000-8000-000000000003"; // ativo, todos os imóveis, sem nenhuma linha de permissão
const AGENT_PROVIDER = "a0000000-0000-4000-8000-000000000004"; // ativo, só PROP_A1 atribuído, sem permissões
const AGENT_DENIED = "a0000000-0000-4000-8000-000000000005"; // linha operation_edit granted=false
const AGENT_INACTIVE = "a0000000-0000-4000-8000-000000000006"; // inativo, com operation_edit gravado
const OUTSIDER = "a0000000-0000-4000-8000-000000000007"; // autenticado sem vínculo
const SAAS_ADMIN = "a0000000-0000-4000-8000-000000000008"; // has_role admin, não é membro
const OWNER_B = "b0000000-0000-4000-8000-000000000001";

const PROP_A1 = "a0000000-0000-4000-8000-0000000000a1";
const PROP_A2 = "a0000000-0000-4000-8000-0000000000a2";
const PROP_B = "b0000000-0000-4000-8000-0000000000b1";
const STAKE_A = "a0000000-0000-4000-8000-00000000057a";

const CHECKIN_DONE = "a0000000-0000-4000-8000-0000000c0001"; // check-in concluído em A1
const CHECKOUT_OPEN = "a0000000-0000-4000-8000-0000000c0002"; // limpeza aberta em A1
const CHECKIN_A2 = "a0000000-0000-4000-8000-0000000c0003"; // check-in pendente em A2
const LEDGER_A = "a0000000-0000-4000-8000-00000000e001";
const LOOSE_A = "a0000000-0000-4000-8000-00000000d001";

const SEED = `
INSERT INTO auth.users (id) VALUES ('${OWNER_A}'),('${AGENT_EDIT}'),('${AGENT_NONE}'),('${AGENT_PROVIDER}'),
  ('${AGENT_DENIED}'),('${AGENT_INACTIVE}'),('${OUTSIDER}'),('${SAAS_ADMIN}'),('${OWNER_B}');
INSERT INTO public.user_roles (user_id, role) VALUES ('${SAAS_ADMIN}', 'admin');
INSERT INTO public.properties (id, owner_id, checkout_time) VALUES
  ('${PROP_A1}', '${OWNER_A}', '11:00'), ('${PROP_A2}', '${OWNER_A}', '11:00'), ('${PROP_B}', '${OWNER_B}', '11:00');
INSERT INTO public.account_members (owner_id, member_user_id, status, role, all_properties) VALUES
  ('${OWNER_A}', '${AGENT_EDIT}', 'active', 'agent', true),
  ('${OWNER_A}', '${AGENT_NONE}', 'active', 'agent', true),
  ('${OWNER_A}', '${AGENT_PROVIDER}', 'active', 'agent', false),
  ('${OWNER_A}', '${AGENT_DENIED}', 'active', 'agent', true),
  ('${OWNER_A}', '${AGENT_INACTIVE}', 'inactive', 'agent', true);
INSERT INTO public.property_assignments (tenant_id, property_id, user_id, status) VALUES
  ('${OWNER_A}', '${PROP_A1}', '${AGENT_PROVIDER}', 'active');
INSERT INTO public.account_member_permissions (owner_id, member_user_id, permission, granted) VALUES
  ('${OWNER_A}', '${AGENT_EDIT}', 'operation_view', true),
  ('${OWNER_A}', '${AGENT_EDIT}', 'operation_edit', true),
  ('${OWNER_A}', '${AGENT_EDIT}', 'clients_manage', true),
  ('${OWNER_A}', '${AGENT_DENIED}', 'operation_edit', false),
  ('${OWNER_A}', '${AGENT_INACTIVE}', 'operation_edit', true);
INSERT INTO public.guest_arrival_status (id, property_id, kind, status, done_at, concluded_at) VALUES
  ('${CHECKIN_DONE}', '${PROP_A1}', 'checkin', 'done', now(), now()),
  ('${CHECKOUT_OPEN}', '${PROP_A1}', 'checkout', 'done', now(), NULL),
  ('${CHECKIN_A2}', '${PROP_A2}', 'checkin', 'pending', NULL, NULL);
INSERT INTO public.owner_ledger_entries (id, account_owner_id, stakeholder_id, direction, description, amount, due_date)
  VALUES ('${LEDGER_A}', '${OWNER_A}', '${STAKE_A}', 'payable', 'Limpeza', 120, '2026-12-01');
INSERT INTO public.owner_loose_documents (id, account_owner_id, stakeholder_id, name, storage_path)
  VALUES ('${LOOSE_A}', '${OWNER_A}', '${STAKE_A}', 'Contrato', '${OWNER_A}/${STAKE_A}/x.pdf');
INSERT INTO storage.objects (bucket_id, name) VALUES
  ('property-images', '${OWNER_A}/airbnb/${PROP_A1}/1.jpg'),
  ('property-images', '${OWNER_B}/airbnb/${PROP_B}/1.jpg');
`;

const user = (uid: string): Actor => ({ kind: "user", uid });
const SERVICE: Actor = { kind: "service_role" };
const scalar = (actor: Actor, sql: string) => {
  const r = as(actor, sql);
  if (!r.ok) throw new Error(r.error);
  return r.out.split("\n").pop();
};
const hmp = (caller: Actor, uid: string, owner: string, perm: string) =>
  scalar(caller, `SELECT public.has_member_permission('${uid}', '${owner}', '${perm}')`);

let rules: ExtractedRules;
beforeAll(() => {
  rules = startDb(SEED);
});
afterAll(() => stopDb());

describe("H1 · regras extraídas das migrations (o que o teste realmente roda)", () => {
  it("aplica a última definição de cada função de autorização", () => {
    expect(rules.functions.has_member_permission?.file).toMatch(/^20260818181850_/);
    expect(rules.functions.user_can_access_property?.file).toMatch(/^20260830213102_/);
    expect(rules.functions.guard_stay_authorizations?.file).toMatch(/^20261102230000_/);
    expect(rules.functions.guard_cleaning_approval?.file).toMatch(/^20260917200000_/);
  });

  const repoPolicies = () =>
    psql(
      `SELECT schemaname||'.'||tablename||' | '||policyname||' | '||cmd FROM pg_policies ORDER BY 1`,
    ).split("\n");
  const snapPolicies = [
    ...PRODUCTION_SNAPSHOT_2026_12_07.guestArrivalStatusPolicies,
    ...PRODUCTION_SNAPSHOT_2026_12_07.ownerFinancePolicies,
  ].map((p) => `${p.table} | ${p.name} | ${p.cmd}`);

  it("MIGRATIONS: políticas que o repositório declara para as tabelas-alvo", () => {
    expect(repoPolicies()).toEqual([
      "public.guest_arrival_status | SaaS admin reads all | SELECT",
      "public.guest_arrival_status | arrival_status_delete_property_access | DELETE",
      "public.guest_arrival_status | arrival_status_insert_property_access | INSERT",
      "public.guest_arrival_status | arrival_status_select_property_access | SELECT",
      "public.guest_arrival_status | arrival_status_update_property_access | UPDATE",
      // H2 (20261207180000): a política FOR ALL virou SELECT (igual à antiga) + escrita com clients_manage.
      "public.owner_ledger_entries | Account reads ledger | SELECT",
      "public.owner_ledger_entries | Clients managers delete ledger | DELETE",
      "public.owner_ledger_entries | Clients managers insert ledger | INSERT",
      "public.owner_ledger_entries | Clients managers update ledger | UPDATE",
      "public.owner_loose_documents | Account reads loose docs | SELECT",
      "public.owner_loose_documents | Clients managers delete loose docs | DELETE",
      "public.owner_loose_documents | Clients managers insert loose docs | INSERT",
      "public.owner_loose_documents | Clients managers update loose docs | UPDATE",
      "storage.objects | Authenticated delete own property-images | DELETE",
      "storage.objects | Authenticated read own property-images | SELECT",
      "storage.objects | Authenticated update own property-images | UPDATE",
      "storage.objects | Authenticated upload property-images in own folder | INSERT",
    ]);
  });

  it("'SaaS admin reads all' vem do laço dinâmico de 20260929002632 (antes o harness não o extraía)", () => {
    const loop = rules.ordered.filter((o) => o.via === "loop");
    expect(loop.map((o) => o.file)).toEqual([
      expect.stringMatching(/^20260929002632_/),
      expect.stringMatching(/^20260929002632_/),
    ]);
    expect(loop.map((o) => o.sql)).toEqual([
      'DROP POLICY IF EXISTS "SaaS admin reads all" ON public.guest_arrival_status',
      `CREATE POLICY "SaaS admin reads all" ON public.guest_arrival_status FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::app_role))`,
    ]);
  });

  it("PRODUÇÃO × MIGRATIONS: guest_arrival_status coincide (Q1); o financeiro só difere pela migration da H2, ainda não aplicada (Q8)", () => {
    const repo = repoPolicies().filter((r) => !r.startsWith("storage."));
    expect({
      soNoRepositorio: repo.filter((r) => !snapPolicies.includes(r)),
      soEmProducao: snapPolicies.filter((r) => !repo.includes(r)),
    }).toEqual({
      // 20261207180000_h2_owner_finance_write_authz.sql: o snapshot de produção é de ANTES dela.
      soNoRepositorio: [
        "public.owner_ledger_entries | Account reads ledger | SELECT",
        "public.owner_ledger_entries | Clients managers delete ledger | DELETE",
        "public.owner_ledger_entries | Clients managers insert ledger | INSERT",
        "public.owner_ledger_entries | Clients managers update ledger | UPDATE",
        "public.owner_loose_documents | Account reads loose docs | SELECT",
        "public.owner_loose_documents | Clients managers delete loose docs | DELETE",
        "public.owner_loose_documents | Clients managers insert loose docs | INSERT",
        "public.owner_loose_documents | Clients managers update loose docs | UPDATE",
      ],
      soEmProducao: [
        "public.owner_ledger_entries | Account can manage ledger | ALL",
        "public.owner_loose_documents | Account can manage loose docs | ALL",
      ],
    });
  });

  it("PRODUÇÃO × MIGRATIONS: storage property-images tem 4 políticas nos dois (Q7; nomes não relatados)", () => {
    expect(repoPolicies().filter((r) => r.startsWith("storage.")).length).toBe(
      PRODUCTION_SNAPSHOT_2026_12_07.propertyImagesStorage.policyCount,
    );
  });

  it.todo(
    "PARIDADE · comparar USING/WITH CHECK de cada política com produção (o snapshot de Q1/Q7/Q8 só trouxe nomes e comandos)",
  );
  it.todo(
    "PARIDADE · comparar os nomes das 4 políticas de storage com produção (Q7 não relatou nomes)",
  );

  /** Gatilhos que as migrations criam em guest_arrival_status (todos, não só os aplicados neste banco de teste). */
  const repoTriggers = () => {
    const live = new Set<string>();
    for (const f of readdirSync(MIGRATIONS_DIR)
      .filter((x) => x.endsWith(".sql"))
      .sort())
      for (const st of splitSql(readFileSync(join(MIGRATIONS_DIR, f), "utf8"))) {
        const c = /create\s+trigger\s+(\w+)[\s\S]*?\bon\s+public\.guest_arrival_status\b/i.exec(st);
        if (c) live.add(c[1]!);
        const d =
          /drop\s+trigger\s+if\s+exists\s+(\w+)\s+on\s+public\.guest_arrival_status\b/i.exec(st);
        if (d && !c) live.delete(d[1]!);
      }
    // H4.2: o guarda do funil existe só no repositório até o titular aplicar a migration; este teste compara com
    // PRODUÇÃO, então ele fica de fora até lá (o teste dele está em h4-2-guarda-transicoes-funil.db.test.ts).
    live.delete("trg_guard_funnel_transitions");
    // 26/12/2026: a trava de conclusão de check-in é posterior à foto de 07/12 usada aqui (teste dela: trava-conclusao-checkin.db.test.ts).
    live.delete("trg_guard_checkin_direct_write");
    return [...live].sort();
  };

  it("MIGRATIONS: 6 gatilhos em guest_arrival_status, os mesmos 6 de PRODUÇÃO (Q2): o de preço entrou na H4.1 (DRIFT-02)", () => {
    expect(repoTriggers()).toEqual([
      "guard_cleaning_price_change",
      "guest_arrival_status_guard_cleaning_approval",
      "guest_arrival_status_guard_stay_authorizations",
      "guest_arrival_status_log_stay_authorizations",
      "guest_arrival_status_touch",
      "trg_log_reservation_event",
    ]);
  });
  it("DRIFT-02 · paridade de gatilhos: as migrations criam todos os gatilhos de produção (H4.1)", () => {
    expect(repoTriggers().length).toBe(
      PRODUCTION_SNAPSHOT_2026_12_07.guestArrivalStatusTriggers.count,
    );
  });
});

describe("H1 · has_member_permission (Q5)", () => {
  it("titular tem autoridade implícita", () => {
    expect(hmp(user(OWNER_A), OWNER_A, OWNER_A, "operation_edit")).toBe("t");
  });
  it("membro ativo com a permissão concedida → true", () => {
    expect(hmp(user(AGENT_EDIT), AGENT_EDIT, OWNER_A, "operation_edit")).toBe("t");
  });
  it("membro ativo SEM registro → false (sem padrão, nem para *_view)", () => {
    expect(hmp(user(AGENT_NONE), AGENT_NONE, OWNER_A, "operation_edit")).toBe("f");
    expect(hmp(user(AGENT_NONE), AGENT_NONE, OWNER_A, "operation_view")).toBe("f");
    expect(hmp(user(AGENT_NONE), AGENT_NONE, OWNER_A, "chat_view")).toBe("f");
  });
  it("permissão explicitamente negada → false", () => {
    expect(hmp(user(AGENT_DENIED), AGENT_DENIED, OWNER_A, "operation_edit")).toBe("f");
  });
  it("membro inativo com a permissão gravada → false", () => {
    expect(hmp(user(AGENT_INACTIVE), AGENT_INACTIVE, OWNER_A, "operation_edit")).toBe("f");
  });
  it("usuário sem vínculo, outra conta e admin SaaS não-membro → false", () => {
    expect(hmp(user(OUTSIDER), OUTSIDER, OWNER_A, "operation_edit")).toBe("f");
    expect(hmp(user(OWNER_B), OWNER_B, OWNER_A, "operation_edit")).toBe("f");
    expect(hmp(user(SAAS_ADMIN), SAAS_ADMIN, OWNER_A, "operation_edit")).toBe("f");
  });
  it("identificadores nulos → false", () => {
    expect(
      scalar(
        user(OWNER_A),
        `SELECT public.has_member_permission(NULL, '${OWNER_A}', 'operation_edit')`,
      ),
    ).toBe("f");
    expect(
      scalar(
        user(OWNER_A),
        `SELECT public.has_member_permission('${OWNER_A}', NULL, 'operation_edit')`,
      ),
    ).toBe("f");
  });
  // DRIFT-01: em produção a função só inspeciona OUTRO usuário para titular/admin/service role (`_may_inspect_user`,
  // conferido em 07/12/2026). Essa versão não está em nenhuma migration do repositório: a versão versionada deixa um
  // membro sondar a autoridade de colegas.
  it.fails(
    "DRIFT-01 · membro comum não sonda a permissão de outro membro (versão de produção não versionada)",
    () => {
      const r = as(
        user(AGENT_NONE),
        `SELECT public.has_member_permission('${AGENT_EDIT}', '${OWNER_A}', 'operation_edit')`,
      );
      expect(r.ok && r.out.endsWith("t")).toBe(false);
    },
  );
});

describe("H1 · user_can_access_property (base das políticas do funil)", () => {
  const ucap = (uid: string, pid: string) =>
    scalar(user(uid), `SELECT public.user_can_access_property('${uid}', '${pid}')`);
  it("titular e membro com todos os imóveis veem", () => {
    expect(ucap(OWNER_A, PROP_A1)).toBe("t");
    expect(ucap(AGENT_NONE, PROP_A2)).toBe("t");
  });
  it("membro com atribuição vê só o imóvel atribuído", () => {
    expect(ucap(AGENT_PROVIDER, PROP_A1)).toBe("t");
    expect(ucap(AGENT_PROVIDER, PROP_A2)).toBe("f");
  });
  it("inativo, sem vínculo e outra conta não veem", () => {
    expect(ucap(AGENT_INACTIVE, PROP_A1)).toBe("f");
    expect(ucap(OUTSIDER, PROP_A1)).toBe("f");
    expect(ucap(OWNER_B, PROP_A1)).toBe("f");
  });
});

describe("H1 · guest_arrival_status — o que o banco já protege", () => {
  it("sem acesso ao imóvel: não lê, não altera, não apaga, não insere", () => {
    for (const uid of [OUTSIDER, OWNER_B, AGENT_INACTIVE]) {
      expect(scalar(user(uid), `SELECT count(*) FROM public.guest_arrival_status`)).toBe("0");
      expect(
        affected(
          user(uid),
          `UPDATE public.guest_arrival_status SET status='pending' WHERE id='${CHECKIN_DONE}'`,
        ),
      ).toBe(0);
      expect(
        affected(user(uid), `DELETE FROM public.guest_arrival_status WHERE id='${CHECKIN_DONE}'`),
      ).toBe(0);
      const ins = as(
        user(uid),
        `INSERT INTO public.guest_arrival_status (property_id, kind, status) VALUES ('${PROP_A1}','checkin','no_show')`,
      );
      expect(ins.ok).toBe(false);
    }
  });
  it("prestador atribuído não alcança o imóvel que não é dele", () => {
    expect(
      affected(
        user(AGENT_PROVIDER),
        `UPDATE public.guest_arrival_status SET status='done' WHERE id='${CHECKIN_A2}'`,
      ),
    ).toBe(0);
  });
  it("liberar credenciais (D13) exige operation_edit, mesmo para quem vê o imóvel", () => {
    const sql = `UPDATE public.guest_arrival_status SET credentials_released_at = now() WHERE id='${CHECKIN_A2}'`;
    const r = as(user(AGENT_NONE), sql);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/credentials_release_forbidden/);
    expect(affected(user(AGENT_EDIT), sql)).toBe(1);
    expect(affected(user(OWNER_A), sql)).toBe(1);
  });
  it("late checkout formal (R6) exige operation_edit", () => {
    const sql = `UPDATE public.guest_arrival_status SET late_checkout_time='13:00' WHERE id='${CHECKOUT_OPEN}'`;
    const r = as(user(AGENT_NONE), sql);
    expect(!r.ok && r.error).toMatch(/late_checkout_forbidden/);
    expect(affected(user(AGENT_EDIT), sql)).toBe(1);
  });
  it("sessão comum não grava decisão de aprovação de limpeza (volta a pendente)", () => {
    const out = scalar(
      user(AGENT_NONE),
      `UPDATE public.guest_arrival_status SET cleaning_type='completa', cleaning_approval_status='approved'
         WHERE id='${CHECKOUT_OPEN}' RETURNING cleaning_approval_status`,
    );
    expect(out).toBe("pending");
  });
  it("admin SaaS lê todos os cartões ('SaaS admin reads all') mas não escreve sem acesso ao imóvel", () => {
    expect(scalar(user(SAAS_ADMIN), `SELECT count(*) FROM public.guest_arrival_status`)).toBe("3");
    expect(
      affected(
        user(SAAS_ADMIN),
        `UPDATE public.guest_arrival_status SET status='pending' WHERE id='${CHECKIN_DONE}'`,
      ),
    ).toBe(0);
  });
  it("service role (cron, IA, guia, webhooks) segue escrevendo sem RLS", () => {
    expect(
      affected(
        SERVICE,
        `UPDATE public.guest_arrival_status SET status='pending' WHERE id='${CHECKIN_DONE}'`,
      ),
    ).toBe(1);
    expect(
      affected(SERVICE, `DELETE FROM public.guest_arrival_status WHERE id='${CHECKIN_A2}'`),
    ).toBe(1);
  });
});

/**
 * Cada comando usado num `it.fails` abaixo, rodado por quem TEM autoridade (operation_edit/clients_manage). Prova
 * que o SQL é válido e acerta a linha: assim um `it.fails` nunca "passa" por erro de digitação, só pelo gap.
 */
const GAP_DML = {
  revert: `UPDATE public.guest_arrival_status SET status='pending', done_at=NULL WHERE id='${CHECKIN_DONE}'`,
  noShow: `UPDATE public.guest_arrival_status SET status='no_show', concluded_at=now() WHERE id='${CHECKIN_A2}'`,
  insertNoShow: `INSERT INTO public.guest_arrival_status (property_id, kind, status) VALUES ('${PROP_A1}','checkin','no_show')`,
  reopen: `UPDATE public.guest_arrival_status SET concluded_at=NULL WHERE id='${CHECKOUT_OPEN}'`,
  remove: `DELETE FROM public.guest_arrival_status WHERE id='${CHECKIN_DONE}'`,
  skipCleaning: `UPDATE public.guest_arrival_status SET concluded_at=now(), cleaning_type=NULL, cleaning_price_cents=NULL WHERE id='${CHECKOUT_OPEN}'`,
  assign: `UPDATE public.guest_arrival_status SET assigned_provider_id='${AGENT_PROVIDER}' WHERE id='${CHECKOUT_OPEN}'`,
  ledgerInsert: `INSERT INTO public.owner_ledger_entries (account_owner_id, stakeholder_id, direction, description, amount, due_date) VALUES ('${OWNER_A}', '${STAKE_A}', 'payable', 'x', 1, '2026-12-01')`,
  ledgerPaid: `UPDATE public.owner_ledger_entries SET paid_at=now() WHERE id='${LEDGER_A}'`,
  ledgerDelete: `DELETE FROM public.owner_ledger_entries WHERE id='${LEDGER_A}'`,
  looseInsert: `INSERT INTO public.owner_loose_documents (account_owner_id, stakeholder_id, name, storage_path) VALUES ('${OWNER_A}', '${STAKE_A}', 'y', '${OWNER_A}/${STAKE_A}/y.pdf')`,
  loosePath: `UPDATE public.owner_loose_documents SET storage_path='${OWNER_A}/outro/x.pdf' WHERE id='${LOOSE_A}'`,
  looseDelete: `DELETE FROM public.owner_loose_documents WHERE id='${LOOSE_A}'`,
};

describe("H1 · controles dos gaps (quem tem autoridade executa o mesmo comando)", () => {
  it("operation_edit executa cada comando do funil usado nos gaps", () => {
    expect(affected(user(AGENT_EDIT), GAP_DML.revert)).toBe(1);
    expect(affected(user(AGENT_EDIT), GAP_DML.noShow)).toBe(1);
    expect(affected(user(AGENT_EDIT), GAP_DML.insertNoShow)).toBe(1);
    psql(`UPDATE public.guest_arrival_status SET concluded_at = now() WHERE id='${CHECKOUT_OPEN}'`);
    try {
      expect(affected(user(AGENT_EDIT), GAP_DML.reopen)).toBe(1);
    } finally {
      psql(
        `UPDATE public.guest_arrival_status SET concluded_at = NULL WHERE id='${CHECKOUT_OPEN}'`,
      );
    }
    expect(affected(user(AGENT_EDIT), GAP_DML.remove)).toBe(1);
    expect(affected(user(AGENT_EDIT), GAP_DML.skipCleaning)).toBe(1);
    expect(affected(user(AGENT_EDIT), GAP_DML.assign)).toBe(1);
  });
  it("clients_manage executa cada comando do financeiro usado nos gaps", () => {
    for (const k of [
      "ledgerInsert",
      "ledgerPaid",
      "ledgerDelete",
      "looseInsert",
      "loosePath",
      "looseDelete",
    ] as const)
      expect(affected(user(AGENT_EDIT), GAP_DML[k]), k).toBe(1);
  });
});

describe("H1 · guest_arrival_status — gaps conhecidos (F1-01 / F1-07)", () => {
  // A política só pede acesso ao imóvel: as travas de operation_edit de revertArrival/markNoShow/
  // reopenManualCleaning (servidor, ad8b93d) não existem para quem fala direto com o PostgREST.
  it.fails(
    "F1-01 · agente sem operation_edit não desfaz um check-in concluído (done → pending)",
    () => {
      expect(affected(user(AGENT_NONE), GAP_DML.revert)).toBe(0);
    },
  );
  it.fails(
    "F1-01 · agente sem operation_edit não marca não comparecimento (status no_show)",
    () => {
      expect(affected(user(AGENT_NONE), GAP_DML.noShow)).toBe(0);
    },
  );
  it.fails("F1-01 · agente sem operation_edit não cria um cartão já como no_show", () => {
    expect(as(user(AGENT_NONE), GAP_DML.insertNoShow).ok).toBe(false);
  });
  it.fails("F1-01 · agente sem operation_edit não reabre uma limpeza concluída", () => {
    psql(`UPDATE public.guest_arrival_status SET concluded_at = now() WHERE id='${CHECKOUT_OPEN}'`);
    try {
      expect(affected(user(AGENT_NONE), GAP_DML.reopen)).toBe(0);
    } finally {
      psql(
        `UPDATE public.guest_arrival_status SET concluded_at = NULL WHERE id='${CHECKOUT_OPEN}'`,
      );
    }
  });
  it.fails("F1-01 · agente sem operation_edit não apaga um cartão do funil", () => {
    expect(affected(user(AGENT_NONE), GAP_DML.remove)).toBe(0);
  });
  it.fails(
    "F1-01/F1-02 · prestador sem permissão não pula a limpeza (encerra sem tipo nem valor)",
    () => {
      expect(affected(user(AGENT_PROVIDER), GAP_DML.skipCleaning)).toBe(0);
    },
  );
  it.fails("F1-07 · prestador sem permissão não se atribui uma limpeza", () => {
    expect(affected(user(AGENT_PROVIDER), GAP_DML.assign)).toBe(0);
  });
});

describe("H1 · guard_cleaning_price_change (Q2/Q3; versionado na H4.1 por bloco DO, fora das regras extraídas)", () => {
  it("as regras extraídas das migrations não criam gatilho de preço (a migration da H4.1 é testada em h4-1-gatilho-preco-versionado.db.test.ts)", () => {
    const n = psql(`SELECT count(*) FROM pg_trigger WHERE tgname ILIKE '%cleaning_price%'`);
    expect(n).toBe("0");
  });
  // Os 8 cenários do DRIFT-02 rodam em `h1-cleaning-price-guard.db.test.ts`, contra a fotografia de produção
  // (fixtures/guard-cleaning-price-change.production-snapshot-2026-12-07.sql), num banco efêmero separado.
});

describe("H1 · owner_ledger_entries (Q8)", () => {
  const ins = (uid: string) =>
    as(
      user(uid),
      `INSERT INTO public.owner_ledger_entries (account_owner_id, stakeholder_id, direction, description, amount, due_date)
                   VALUES ('${OWNER_A}', '${STAKE_A}', 'payable', 'x', 1, '2026-12-01')`,
    );
  it("titular lê, cria, altera e apaga", () => {
    expect(scalar(user(OWNER_A), `SELECT count(*) FROM public.owner_ledger_entries`)).toBe("1");
    expect(ins(OWNER_A).ok).toBe(true);
    expect(
      affected(
        user(OWNER_A),
        `UPDATE public.owner_ledger_entries SET paid_at=now() WHERE id='${LEDGER_A}'`,
      ),
    ).toBe(1);
    expect(
      affected(user(OWNER_A), `DELETE FROM public.owner_ledger_entries WHERE id='${LEDGER_A}'`),
    ).toBe(1);
  });
  it("sem vínculo, outra conta e membro inativo: nada", () => {
    for (const uid of [OUTSIDER, OWNER_B, AGENT_INACTIVE]) {
      expect(scalar(user(uid), `SELECT count(*) FROM public.owner_ledger_entries`)).toBe("0");
      expect(ins(uid).ok).toBe(false);
      expect(
        affected(user(uid), `DELETE FROM public.owner_ledger_entries WHERE id='${LEDGER_A}'`),
      ).toBe(0);
    }
  });
  it("membro com clients_manage escreve", () => {
    expect(ins(AGENT_EDIT).ok).toBe(true);
  });
  it("F3-05 (corrigido na H2) · membro sem clients_manage não cria lançamento", () => {
    expect(as(user(AGENT_NONE), GAP_DML.ledgerInsert).ok).toBe(false);
  });
  it("F3-05 (corrigido na H2) · membro sem clients_manage não marca como pago", () => {
    expect(affected(user(AGENT_NONE), GAP_DML.ledgerPaid)).toBe(0);
  });
  it("F3-05 (corrigido na H2) · prestador sem clients_manage não apaga lançamento", () => {
    expect(affected(user(AGENT_PROVIDER), GAP_DML.ledgerDelete)).toBe(0);
  });
  it.todo("F4-02 · leitura do financeiro por membro sem clients_manage (aguarda decisão D-F4-A)");
});

describe("H1 · owner_loose_documents (Q8)", () => {
  const ins = (uid: string) =>
    as(
      user(uid),
      `INSERT INTO public.owner_loose_documents (account_owner_id, stakeholder_id, name, storage_path)
                   VALUES ('${OWNER_A}', '${STAKE_A}', 'y', '${OWNER_A}/${STAKE_A}/y.pdf')`,
    );
  it("titular lê, envia, altera e apaga", () => {
    expect(scalar(user(OWNER_A), `SELECT count(*) FROM public.owner_loose_documents`)).toBe("1");
    expect(ins(OWNER_A).ok).toBe(true);
    expect(
      affected(
        user(OWNER_A),
        `UPDATE public.owner_loose_documents SET name='z' WHERE id='${LOOSE_A}'`,
      ),
    ).toBe(1);
    expect(
      affected(user(OWNER_A), `DELETE FROM public.owner_loose_documents WHERE id='${LOOSE_A}'`),
    ).toBe(1);
  });
  it("sem vínculo, outra conta e membro inativo: nada", () => {
    for (const uid of [OUTSIDER, OWNER_B, AGENT_INACTIVE]) {
      expect(scalar(user(uid), `SELECT count(*) FROM public.owner_loose_documents`)).toBe("0");
      expect(ins(uid).ok).toBe(false);
      expect(
        affected(
          user(uid),
          `UPDATE public.owner_loose_documents SET storage_path='x' WHERE id='${LOOSE_A}'`,
        ),
      ).toBe(0);
    }
  });
  it("F4-01 (corrigido na H2) · membro sem clients_manage não registra documento", () => {
    expect(as(user(AGENT_NONE), GAP_DML.looseInsert).ok).toBe(false);
  });
  it("F4-01 (corrigido na H2) · membro sem clients_manage não altera o caminho gravado do documento", () => {
    expect(affected(user(AGENT_NONE), GAP_DML.loosePath)).toBe(0);
  });
  it("F4-01 (corrigido na H2) · membro sem clients_manage não apaga documento", () => {
    expect(affected(user(AGENT_NONE), GAP_DML.looseDelete)).toBe(0);
  });
  it.todo("F4-02 · leitura dos documentos por membro sem clients_manage (aguarda decisão D-F4-A)");
});

describe("H1 · storage property-images (Q7)", () => {
  const own = `${OWNER_A}/airbnb/${PROP_A1}/1.jpg`;
  const other = `${OWNER_B}/airbnb/${PROP_B}/1.jpg`;
  it("dono lê, envia, altera e apaga na PRÓPRIA pasta", () => {
    expect(
      scalar(
        user(OWNER_A),
        `SELECT count(*) FROM storage.objects WHERE bucket_id='property-images'`,
      ),
    ).toBe("1");
    expect(
      as(
        user(OWNER_A),
        `INSERT INTO storage.objects (bucket_id, name) VALUES ('property-images', '${OWNER_A}/airbnb/novo/2.jpg')`,
      ).ok,
    ).toBe(true);
    expect(
      affected(user(OWNER_A), `UPDATE storage.objects SET owner='${OWNER_A}' WHERE name='${own}'`),
    ).toBe(1);
    expect(affected(user(OWNER_A), `DELETE FROM storage.objects WHERE name='${own}'`)).toBe(1);
  });
  it("outro titular não lê, não altera, não apaga e não envia na pasta alheia", () => {
    expect(scalar(user(OWNER_B), `SELECT count(*) FROM storage.objects WHERE name='${own}'`)).toBe(
      "0",
    );
    expect(
      affected(user(OWNER_B), `UPDATE storage.objects SET owner='${OWNER_B}' WHERE name='${own}'`),
    ).toBe(0);
    expect(affected(user(OWNER_B), `DELETE FROM storage.objects WHERE name='${own}'`)).toBe(0);
    expect(
      as(
        user(OWNER_B),
        `INSERT INTO storage.objects (bucket_id, name) VALUES ('property-images', '${OWNER_A}/airbnb/x.jpg')`,
      ).ok,
    ).toBe(false);
  });
  it("membro da conta também não acessa a pasta do titular pela própria sessão (base do F2-03)", () => {
    expect(
      scalar(user(AGENT_EDIT), `SELECT count(*) FROM storage.objects WHERE name='${own}'`),
    ).toBe("0");
    expect(
      as(
        user(AGENT_EDIT),
        `INSERT INTO storage.objects (bucket_id, name) VALUES ('property-images', '${OWNER_A}/airbnb/y.jpg')`,
      ).ok,
    ).toBe(false);
  });
  it("titular não alcança a pasta de outro titular", () => {
    expect(
      scalar(user(OWNER_A), `SELECT count(*) FROM storage.objects WHERE name='${other}'`),
    ).toBe("0");
  });
  it("service role (assinatura do guia e do espelhamento) lê tudo", () => {
    expect(
      scalar(SERVICE, `SELECT count(*) FROM storage.objects WHERE bucket_id='property-images'`),
    ).toBe("2");
  });
});
