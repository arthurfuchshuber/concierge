import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ID, P } from "@/lib/__tests__/support/h1-profiles";
import {
  buildPackage,
  topLevelStatementCount,
} from "../../../tools/migrations/pacote-aplicacao.mjs";
import { affected, as, psql, psqlNotices, startDb, stopDb, type Actor } from "./harness";

/**
 * H4.2: guarda `guard_funnel_transitions` em `guest_arrival_status` (migration 20261225120000, NÃO aplicada em
 * produção). Cinco regras só para sessão: regressão de etapa, entrada em no_show, DELETE, property_id imutável e
 * reserva/registro do mesmo imóvel. Parecer do GPT (25/12/2026): sem FOR SHARE; linha invisível não é vínculo
 * inválido; cascatas passam; gestor apaga (revertArrival). Perfis × operações; um mutante por regra.
 */

const FILE = "supabase/migrations/20261225120000_h4_2_guarda_transicoes_funil.sql";
const MIGRATION = readFileSync(join(process.cwd(), FILE), "utf8");

const SAAS_ADMIN = P.SAAS_ADMIN;
const RES_A1 = "a0000000-0000-4000-8000-0000000d4201";
const RES_A2 = "a0000000-0000-4000-8000-0000000d4202";
const RES_B = "b0000000-0000-4000-8000-0000000d4201";
const LOG_A1 = "a0000000-0000-4000-8000-0000000d4301";
const LOG_A2 = "a0000000-0000-4000-8000-0000000d4302";
const R = {
  DONE: "a0000000-0000-4000-8000-0000000d4401", // checkin concluído, com done_at
  CO: "a0000000-0000-4000-8000-0000000d4402", // checkout concluído, com concluded_at
  PEND: "a0000000-0000-4000-8000-0000000d4403", // checkin pendente
  NS: "a0000000-0000-4000-8000-0000000d4404", // checkin não compareceu
  CASC: "a0000000-0000-4000-8000-0000000d4405", // preso à reserva RES_A2 (cascata)
} as const;

const SEED = `
INSERT INTO auth.users (id) VALUES ('${P.OWNER_A}'),('${P.AGENT_EDIT}'),('${P.AGENT_NONE}'),('${P.OUTSIDER}'),('${SAAS_ADMIN}'),('${P.OWNER_B}');
INSERT INTO public.user_roles (user_id, role) VALUES ('${SAAS_ADMIN}', 'admin');
INSERT INTO public.properties (id, owner_id) VALUES ('${ID.PROP_A1}', '${P.OWNER_A}'), ('${ID.PROP_A2}', '${P.OWNER_A}'), ('${ID.PROP_B}', '${P.OWNER_B}');
INSERT INTO public.account_members (owner_id, member_user_id, status, role, all_properties) VALUES
  ('${P.OWNER_A}', '${P.AGENT_EDIT}', 'active', 'agent', true),
  ('${P.OWNER_A}', '${P.AGENT_NONE}', 'active', 'agent', true);
INSERT INTO public.account_member_permissions (owner_id, member_user_id, permission, granted) VALUES
  ('${P.OWNER_A}', '${P.AGENT_EDIT}', 'operation_edit', true);
-- tabelas de vínculo (colunas mínimas); a leitura delas pelo usuário passa pela RLS, como em produção
CREATE TABLE public.property_reservations (id uuid PRIMARY KEY, property_id uuid NOT NULL);
CREATE TABLE public.guide_access_logs (id uuid PRIMARY KEY, property_id uuid NOT NULL);
ALTER TABLE public.property_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guide_access_logs ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.property_reservations, public.guide_access_logs TO authenticated, anon, service_role;
CREATE POLICY pr_sel ON public.property_reservations FOR SELECT TO authenticated USING (public.user_can_access_property(auth.uid(), property_id));
CREATE POLICY gl_sel ON public.guide_access_logs FOR SELECT TO authenticated USING (public.user_can_access_property(auth.uid(), property_id));
CREATE POLICY pr_del ON public.property_reservations FOR DELETE TO authenticated USING (public.user_can_access_property(auth.uid(), property_id));
GRANT DELETE ON public.property_reservations TO authenticated;
INSERT INTO public.property_reservations (id, property_id) VALUES ('${RES_A1}','${ID.PROP_A1}'),('${RES_A2}','${ID.PROP_A2}'),('${RES_B}','${ID.PROP_B}');
INSERT INTO public.guide_access_logs (id, property_id) VALUES ('${LOG_A1}','${ID.PROP_A1}'),('${LOG_A2}','${ID.PROP_A2}');
ALTER TABLE public.guest_arrival_status
  ADD CONSTRAINT gas_res_fk FOREIGN KEY (reservation_id) REFERENCES public.property_reservations(id) ON DELETE CASCADE,
  ADD CONSTRAINT gas_log_fk FOREIGN KEY (log_id) REFERENCES public.guide_access_logs(id) ON DELETE CASCADE;
INSERT INTO public.guest_arrival_status (id, property_id, kind, status, done_at, concluded_at, reservation_id) VALUES
  ('${R.DONE}', '${ID.PROP_A1}', 'checkin', 'done', now(), NULL, '${RES_A1}'),
  ('${R.CO}', '${ID.PROP_A1}', 'checkout', 'done', now(), now(), NULL),
  ('${R.PEND}', '${ID.PROP_A1}', 'checkin', 'pending', NULL, NULL, NULL),
  ('${R.NS}', '${ID.PROP_A1}', 'checkin', 'no_show', NULL, NULL, NULL),
  ('${R.CASC}', '${ID.PROP_A2}', 'checkin', 'pending', NULL, NULL, '${RES_A2}');
`;

const owner: Actor = { kind: "user", uid: P.OWNER_A };
const editor: Actor = { kind: "user", uid: P.AGENT_EDIT };
const viewer: Actor = { kind: "user", uid: P.AGENT_NONE };
const outsider: Actor = { kind: "user", uid: P.OUTSIDER };
const saas: Actor = { kind: "user", uid: SAAS_ADMIN };
const service: Actor = { kind: "service_role" };
const anon: Actor = { kind: "anon" };
const MANAGERS: Array<[string, Actor]> = [
  ["titular", owner],
  ["operador com edição", editor],
];
// Admin do SaaS que NÃO é membro: a autoridade do guarda (can_manage_stay_authorizations) o inclui (D4, como hoje),
// mas a RLS de escrita de guest_arrival_status só libera dono e membros: a escrita nem chega ao guarda (0 linhas).
const NOT_MANAGERS: Array<[string, Actor]> = [
  ["admin do SaaS não membro (RLS de escrita filtra)", saas],
  ["membro que só vê", viewer],
  ["outra conta", outsider],
  ["anônimo", anon],
];

/** "1" = uma linha afetada; "0" = a RLS filtrou; senão a mensagem do banco. */
function run(a: Actor, dml: string): string {
  try {
    return String(affected(a, dml));
  } catch (e) {
    const m = (e as Error).message;
    return /Sem permissão|não pertence/.test(m)
      ? (m.match(/(Sem permissão[^\n"]*|Esta reserva[^\n"]*|Este registro[^\n"]*)/)?.[1] ?? m)
      : m;
  }
}
const noChange = (r: string) =>
  r === "0" || /permission denied|row-level security|Sem permissão/.test(r);

const upd = (id: string, set: string) =>
  `UPDATE public.guest_arrival_status SET ${set} WHERE id = '${id}'`;
const del = (id: string) => `DELETE FROM public.guest_arrival_status WHERE id = '${id}'`;
const ins = (cols: string, vals: string) =>
  `INSERT INTO public.guest_arrival_status (${cols}) VALUES (${vals})`;

function install(sql = MIGRATION) {
  psql(sql);
}
function uninstall() {
  psql(
    `DROP TRIGGER IF EXISTS trg_guard_funnel_transitions ON public.guest_arrival_status; DROP FUNCTION IF EXISTS public.guard_funnel_transitions();`,
  );
}

beforeAll(() => {
  startDb(SEED);
  install();
});
afterAll(() => stopDb());

describe("H4.2 · regra 1: regressão de etapa", () => {
  const cases: Array<[string, string, string]> = [
    ["status done → pending", R.DONE, "status = 'pending'"],
    ["done_at → nulo", R.DONE, "done_at = NULL"],
    ["concluded_at → nulo", R.CO, "concluded_at = NULL"],
  ];
  for (const [nome, id, set] of cases) {
    for (const [pn, a] of MANAGERS)
      it(`${nome}: ${pn} passa`, () => expect(run(a, upd(id, set))).toBe("1"));
    it(`${nome}: membro que só vê é negado com mensagem clara`, () =>
      expect(run(viewer, upd(id, set))).toBe("Sem permissão para desfazer esta etapa."));
    for (const [pn, a] of NOT_MANAGERS.filter(([n]) => !n.startsWith("membro")))
      it(`${nome}: ${pn} não altera nada`, () => expect(noChange(run(a, upd(id, set)))).toBe(true));
    it(`${nome}: service_role passa`, () => expect(run(service, upd(id, set))).toBe("1"));
  }
  it("campos nulos que continuam nulos não são regressão (pendente ganha nota)", () => {
    expect(run(viewer, upd(R.PEND, "note = 'x'"))).toBe("1");
  });
  it("avanço para frente (pending → done) por quem só vê continua passando", () => {
    expect(run(viewer, upd(R.PEND, "status = 'done', done_at = now()"))).toBe("1");
  });
});

describe("H4.2 · regra 2: entrada em no_show", () => {
  const upNs = upd(R.PEND, "status = 'no_show'");
  for (const [pn, a] of MANAGERS) it(`UPDATE: ${pn} passa`, () => expect(run(a, upNs)).toBe("1"));
  it("UPDATE: membro que só vê é negado", () =>
    expect(run(viewer, upNs)).toBe("Sem permissão para marcar não comparecimento."));
  it("UPDATE: outra conta não altera nada", () => expect(noChange(run(outsider, upNs))).toBe(true));
  it("UPDATE: service_role passa", () => expect(run(service, upNs)).toBe("1"));
  const NEWID = "a0000000-0000-4000-8000-0000000d44ff";
  const insNs = ins(
    "id, property_id, kind, status",
    `'${NEWID}', '${ID.PROP_A1}', 'checkin', 'no_show'`,
  );
  for (const [pn, a] of MANAGERS) it(`INSERT: ${pn} passa`, () => expect(run(a, insNs)).toBe("1"));
  it("INSERT: membro que só vê é negado", () =>
    expect(run(viewer, insNs)).toBe("Sem permissão para marcar não comparecimento."));
  it("INSERT: service_role passa", () => expect(run(service, insNs)).toBe("1"));
  it("INSERT pendente por quem só vê continua passando", () =>
    expect(
      run(viewer, ins("id, property_id, kind", `'${NEWID}', '${ID.PROP_A1}', 'checkin'`)),
    ).toBe("1"));
  it("linha que já é no_show e só muda a nota não é uma entrada", () =>
    expect(run(viewer, upd(R.NS, "note = 'x'"))).toBe("1"));
});

describe("H4.2 · regra 3: DELETE", () => {
  for (const [pn, a] of MANAGERS) it(`${pn} apaga`, () => expect(run(a, del(R.PEND))).toBe("1"));
  it("membro que só vê é negado", () =>
    expect(run(viewer, del(R.PEND))).toBe("Sem permissão para apagar esta etapa."));
  it("outra conta e anônimo não apagam", () => {
    expect(noChange(run(outsider, del(R.PEND)))).toBe(true);
    expect(noChange(run(anon, del(R.PEND)))).toBe(true);
  });
  it("service_role apaga", () => expect(run(service, del(R.PEND))).toBe("1"));
  it("fluxo do revertArrival: o gestor apaga a linha do checkout e a de quem só vê é negada", () => {
    expect(run(editor, del(R.CO))).toBe("1");
    expect(run(viewer, del(R.CO))).toBe("Sem permissão para apagar esta etapa.");
  });
});

describe("H4.2 · regra 4: property_id não muda por sessão", () => {
  const mv = upd(R.PEND, `property_id = '${ID.PROP_A2}'`);
  for (const [pn, a] of MANAGERS)
    it(`${pn} é negado (até o gestor)`, () =>
      expect(run(a, mv)).toBe("Sem permissão para mudar o imóvel desta etapa."));
  it("service_role passa", () => expect(run(service, mv)).toBe("1"));
  it("UPDATE sem mudar property_id passa", () =>
    expect(run(editor, upd(R.PEND, `property_id = '${ID.PROP_A1}'`))).toBe("1"));
});

describe("H4.2 · regra 5: reserva e registro do mesmo imóvel", () => {
  it("UPDATE com reserva de outro imóvel visível é negado", () =>
    expect(run(editor, upd(R.PEND, `reservation_id = '${RES_A2}'`))).toBe(
      "Esta reserva não pertence a este imóvel.",
    ));
  it("UPDATE com registro de outro imóvel visível é negado", () =>
    expect(run(editor, upd(R.PEND, `log_id = '${LOG_A2}'`))).toBe(
      "Este registro não pertence a este imóvel.",
    ));
  it("INSERT com reserva de outro imóvel visível é negado", () =>
    expect(
      run(
        editor,
        ins(
          "id, property_id, kind, reservation_id",
          `gen_random_uuid(), '${ID.PROP_A1}', 'checkout', '${RES_A2}'`,
        ),
      ),
    ).toBe("Esta reserva não pertence a este imóvel."));
  it("vínculo coerente passa (reserva e registro do mesmo imóvel)", () => {
    expect(run(editor, upd(R.PEND, `reservation_id = '${RES_A1}'`))).toBe("1");
    expect(run(editor, upd(R.PEND, `log_id = '${LOG_A1}'`))).toBe("1");
  });
  it("vínculo nulo passa", () =>
    expect(run(editor, upd(R.DONE, "reservation_id = NULL"))).toBe("1"));
  it("vínculo que não muda não consulta (linha já ligada à reserva edita a nota)", () =>
    expect(run(editor, upd(R.DONE, "note = 'x'"))).toBe("1"));
  it("reserva INVISÍVEL ao usuário (outra conta) não é tratada como inválida (parecer do GPT)", () =>
    expect(run(editor, upd(R.PEND, `reservation_id = '${RES_B}'`))).toBe("1"));
  it("service_role não é conferido", () =>
    expect(run(service, upd(R.PEND, `reservation_id = '${RES_A2}'`))).toBe("1"));
});

describe("H4.2 · cascatas e identidade", () => {
  it("apagar a reserva apaga a etapa presa a ela, mesmo pelo gestor da conta (a cascata roda como dono da tabela)", () => {
    expect(run(editor, `DELETE FROM public.property_reservations WHERE id = '${RES_A2}'`)).toBe(
      "1",
    );
    const r = as(editor, `SELECT 1`);
    expect(r.ok).toBe(true);
    expect(psql(`SELECT count(*) FROM public.guest_arrival_status WHERE id = '${R.CASC}'`)).toBe(
      "1",
    );
  });
  it("(a consulta acima rodou com ROLLBACK: dentro de uma transação real a etapa some junto)", () => {
    const out = as(
      editor,
      `WITH d AS (DELETE FROM public.property_reservations WHERE id = '${RES_A2}' RETURNING 1) SELECT (SELECT count(*) FROM d)`,
    );
    expect(out.ok).toBe(true);
    const out2 = as(
      owner,
      `DELETE FROM public.property_reservations WHERE id = '${RES_A2}'; SELECT count(*) FROM public.guest_arrival_status WHERE id = '${R.CASC}'`,
    );
    expect(out2.ok && out2.out.split("\n").pop()).toBe("0");
  });
  it("admin do SaaS não membro: a autoridade do guarda o inclui (D4), mas a escrita é filtrada pela RLS antes", () => {
    expect(
      psql(`SELECT public.can_manage_stay_authorizations('${SAAS_ADMIN}', '${ID.PROP_A1}')::text`),
    ).toBe("true");
    expect(noChange(run(saas, del(R.PEND)))).toBe(true);
    expect(noChange(run(saas, upd(R.DONE, "status = 'pending'")))).toBe(true);
  });
  it("authenticated não é membro de service_role (não pode assumir o papel)", () => {
    expect(psql(`SELECT pg_has_role('authenticated', 'service_role', 'member')::text`)).toBe(
      "false",
    );
  });
});

describe("H4.2 · convivência e remoção", () => {
  it("função sem SECURITY DEFINER, search_path fixo, sem EXECUTE para usuários", () => {
    expect(
      psql(
        `SELECT prosecdef::text FROM pg_proc WHERE oid = 'public.guard_funnel_transitions()'::regprocedure`,
      ),
    ).toBe("false");
    expect(
      psql(
        `SELECT array_to_string(proconfig, ';') FROM pg_proc WHERE oid = 'public.guard_funnel_transitions()'::regprocedure`,
      ),
    ).toBe("search_path=public, pg_temp");
    expect(
      psql(
        `SELECT has_function_privilege('authenticated', 'public.guard_funnel_transitions()', 'EXECUTE')::text`,
      ),
    ).toBe("false");
  });
  it("coexiste com o guarda de aprovação de limpeza nas duas ordens (criação e disparo), e restaura o estado", () => {
    const OLD_TRG = "guest_arrival_status_guard_cleaning_approval";
    const NEW_TRG = "trg_guard_funnel_transitions";
    const oldDef = psql(
      `SELECT pg_get_triggerdef(oid) FROM pg_trigger WHERE tgname = '${OLD_TRG}' AND NOT tgisinternal`,
    );
    expect(oldDef).toContain("guard_cleaning_approval");
    const names = () =>
      psql(
        `SELECT string_agg(tgname, ',' ORDER BY tgname) FROM pg_trigger WHERE tgrelid = 'public.guest_arrival_status'::regclass AND tgname IN ('${OLD_TRG}','${NEW_TRG}','aa_guard_funnel_transitions')`,
      );
    // negativa do guarda NOVO: quem só vê não desfaz a etapa; do guarda ANTIGO: quem só vê não grava uma decisão de aprovação (o valor volta a nulo)
    const negNew = () => run(viewer, upd(R.DONE, "status = 'pending'"));
    const negOld = () => {
      const r = as(
        viewer,
        `UPDATE public.guest_arrival_status SET cleaning_approval_status = 'approved' WHERE id = '${R.PEND}' RETURNING coalesce(cleaning_approval_status, 'nulo')`,
      );
      return r.ok ? r.out.split("\n")[0] : r.error;
    };
    // as duas negativas na mesma instrução: o resultado é o do guarda novo (a instrução inteira é recusada)
    const juntas = () =>
      run(viewer, upd(R.DONE, "status = 'pending', cleaning_approval_status = 'approved'"));
    const provar = (rotulo: string) => {
      expect(negNew(), `${rotulo}: guarda novo`).toBe("Sem permissão para desfazer esta etapa.");
      expect(negOld(), `${rotulo}: guarda antigo`).toBe("nulo");
      expect(juntas(), `${rotulo}: juntas`).toBe("Sem permissão para desfazer esta etapa.");
    };
    try {
      expect(names()).toBe(`${OLD_TRG},${NEW_TRG}`);
      provar("antigo dispara primeiro (nome)");
      // dispara o novo primeiro: renomeia para antes do antigo na ordem alfabética
      psql(
        `ALTER TRIGGER ${NEW_TRG} ON public.guest_arrival_status RENAME TO aa_guard_funnel_transitions`,
      );
      provar("novo dispara primeiro (nome)");
      psql(
        `ALTER TRIGGER aa_guard_funnel_transitions ON public.guest_arrival_status RENAME TO ${NEW_TRG}`,
      );
      // ordem de criação invertida: antigo recriado DEPOIS do novo (mesma definição)
      psql(`DROP TRIGGER ${OLD_TRG} ON public.guest_arrival_status; ${oldDef};`);
      provar("antigo recriado depois do novo");
    } finally {
      psql(
        `DO $x$ BEGIN IF EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'aa_guard_funnel_transitions') THEN ALTER TRIGGER aa_guard_funnel_transitions ON public.guest_arrival_status RENAME TO ${NEW_TRG}; END IF; END $x$;`,
      );
      if (
        !/guard_cleaning_approval/.test(
          psql(`SELECT string_agg(tgname, ',') FROM pg_trigger WHERE tgname = '${OLD_TRG}'`),
        )
      ) {
        // não deve acontecer: se o guarda antigo sumiu, recria para os testes seguintes
        psql(`${oldDef};`);
      }
    }
    expect(names()).toBe(`${OLD_TRG},${NEW_TRG}`);
    expect(
      psql(`SELECT count(*) FROM pg_trigger WHERE tgname = '${OLD_TRG}' AND NOT tgisinternal`),
    ).toBe("1");
  });
  it("idempotente: aplicar de novo não muda nada", () => {
    install();
    install();
    expect(
      psql(`SELECT count(*) FROM pg_trigger WHERE tgname = 'trg_guard_funnel_transitions'`),
    ).toBe("1");
  });
  it("remover o gatilho volta ao comportamento de hoje", () => {
    uninstall();
    try {
      expect(run(viewer, upd(R.DONE, "status = 'pending'"))).toBe("1");
    } finally {
      install();
    }
  });
});

describe("H4.2 · mutantes (cada regra tem um teste que a mata)", () => {
  type M = {
    nome: string;
    de: string | RegExp;
    para: string;
    sonda: () => string;
    esperado: string;
  };
  const ALVO_REGRESSAO = () => run(viewer, upd(R.DONE, "status = 'pending'"));
  const mutantes: M[] = [
    {
      nome: "sem a regra 1 (regressão)",
      de: /  -- Regra 1: regressão de etapa\.[\s\S]*?\n  -- Regra 2/,
      para: "  -- Regra 2",
      sonda: ALVO_REGRESSAO,
      esperado: "Sem permissão para desfazer esta etapa.",
    },
    {
      nome: "sem a regra 2 (no_show)",
      de: /  -- Regra 2: entrada em não comparecimento\.[\s\S]*?\n  -- Regra 5/,
      para: "  -- Regra 5",
      sonda: () => run(viewer, upd(R.PEND, "status = 'no_show'")),
      esperado: "Sem permissão para marcar não comparecimento.",
    },
    {
      nome: "sem a regra 3 (DELETE)",
      de: /  -- Regra 3: apagar exige gestão\.[\s\S]*?\n  -- Regra 4/,
      para: "  -- Regra 4",
      sonda: () => run(viewer, del(R.PEND)),
      esperado: "Sem permissão para apagar esta etapa.",
    },
    {
      nome: "sem a regra 4 (property_id)",
      de: /  -- Regra 4: o imóvel[\s\S]*?\n  -- Regra 1/,
      para: "  -- Regra 1",
      sonda: () => run(editor, upd(R.PEND, `property_id = '${ID.PROP_A2}'`)),
      esperado: "Sem permissão para mudar o imóvel desta etapa.",
    },
    {
      nome: "sem a regra 5 (reserva)",
      de: "IF NEW.reservation_id IS NOT NULL",
      para: "IF false AND NEW.reservation_id IS NOT NULL",
      sonda: () => run(editor, upd(R.PEND, `reservation_id = '${RES_A2}'`)),
      esperado: "Esta reserva não pertence a este imóvel.",
    },
    {
      nome: "sem a regra 5 (registro)",
      de: "IF NEW.log_id IS NOT NULL",
      para: "IF false AND NEW.log_id IS NOT NULL",
      sonda: () => run(editor, upd(R.PEND, `log_id = '${LOG_A2}'`)),
      esperado: "Este registro não pertence a este imóvel.",
    },
    {
      nome: "gestão sempre verdadeira",
      de: /NOT public\.can_manage_stay_authorizations\(v_actor, NEW\.property_id\)/g,
      para: "false",
      sonda: ALVO_REGRESSAO,
      esperado: "Sem permissão para desfazer esta etapa.",
    },
    {
      nome: "OLD no lugar de NEW na regressão",
      de: "(OLD.status = 'done' AND NEW.status IS DISTINCT FROM 'done')",
      para: "(NEW.status = 'done' AND OLD.status IS DISTINCT FROM 'done')",
      sonda: ALVO_REGRESSAO,
      esperado: "Sem permissão para desfazer esta etapa.",
    },
    {
      nome: "sem o teste de identidade (service_role conferido)",
      de: "IF current_user NOT IN ('authenticated', 'anon') THEN",
      para: "IF false THEN",
      sonda: () => run(service, upd(R.DONE, "status = 'pending'")),
      esperado: "1",
    },
    {
      nome: "bloqueia avanço para frente",
      de: "  -- Regra 1: regressão de etapa.",
      para: "  IF TG_OP = 'UPDATE' AND NEW.status = 'done' AND OLD.status = 'pending' THEN RAISE EXCEPTION 'Sem permissão para desfazer esta etapa.' USING ERRCODE = '42501'; END IF;",
      sonda: () => run(viewer, upd(R.PEND, "status = 'done', done_at = now()")),
      esperado: "1",
    },
    {
      nome: "linha invisível tratada como inválida",
      de: "IF v_prop IS NOT NULL AND v_prop IS DISTINCT FROM NEW.property_id THEN\n      RAISE EXCEPTION 'Esta reserva",
      para: "IF v_prop IS DISTINCT FROM NEW.property_id THEN\n      RAISE EXCEPTION 'Esta reserva",
      sonda: () => run(editor, upd(R.PEND, `reservation_id = '${RES_B}'`)),
      esperado: "1",
    },
    {
      nome: "DELETE negado até ao gestor",
      de: "IF v_actor IS NULL OR NOT public.can_manage_stay_authorizations(v_actor, OLD.property_id) THEN",
      para: "IF true THEN",
      sonda: () => run(editor, del(R.PEND)),
      esperado: "1",
    },
  ];
  for (const m of mutantes) {
    it(`mata: ${m.nome}`, () => {
      const mutado = MIGRATION.replace(m.de, m.para);
      expect(mutado, "o mutante precisa mudar o texto").not.toBe(MIGRATION);
      // original: a sonda dá o resultado esperado
      expect(m.sonda()).toBe(m.esperado);
      uninstall();
      try {
        install(mutado);
        expect(m.sonda(), `o mutante '${m.nome}' sobreviveu`).not.toBe(m.esperado);
      } finally {
        uninstall();
        install();
      }
    });
  }
});

describe("H4.2 · pacote de aplicação (aplica = confere + registra, um único comando)", () => {
  const REG = `SELECT count(*) FROM supabase_migrations.schema_migrations WHERE version = '20261225120000'`;
  const TRG = `SELECT count(*) FROM pg_trigger WHERE tgname = 'trg_guard_funnel_transitions' AND NOT tgisinternal`;
  const pacote = () => buildPackage(FILE).sql;
  const falha = (sql: string) => {
    try {
      psql(sql);
      return "";
    } catch (e) {
      return (e as Error).message;
    }
  };
  it("a migration é um comando só e o pacote é montado sem recusa", () => {
    expect(topLevelStatementCount(MIGRATION)).toBe(1);
    expect(() => buildPackage(FILE)).not.toThrow();
  });
  it("aplica, registra e dispara o guarda; de novo: já registrada, nada executa", () => {
    uninstall();
    psql(`CREATE SCHEMA IF NOT EXISTS supabase_migrations;
      CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (version text PRIMARY KEY, statements text[], name text, created_by text, idempotency_key text UNIQUE, rollback text[]);`);
    try {
      expect(psql(TRG)).toBe("0");
      expect(psqlNotices(pacote())).toMatch(/20261225120000 aplicada e registrada/);
      expect(psql(REG)).toBe("1");
      expect(psql(TRG)).toBe("1");
      expect(run(viewer, upd(R.DONE, "status = 'pending'"))).toBe(
        "Sem permissão para desfazer esta etapa.",
      );
      expect(psqlNotices(pacote())).toMatch(/já registrada e compatível/);
      expect(psql(REG)).toBe("1");
    } finally {
      psql(`DELETE FROM supabase_migrations.schema_migrations WHERE version = '20261225120000'`);
      uninstall();
      install();
    }
  });
  it("tabela de vínculo ausente: aborta tudo, sem gatilho e sem registro", () => {
    uninstall();
    psql(`ALTER TABLE public.guide_access_logs RENAME TO guide_access_logs_x`);
    try {
      expect(falha(pacote())).toMatch(/H4\.2: tabela ou função de autoridade ausente/);
      expect(psql(TRG)).toBe("0");
      expect(psql(REG)).toBe("0");
    } finally {
      psql(`ALTER TABLE public.guide_access_logs_x RENAME TO guide_access_logs`);
      install();
    }
  });
});
