// Registro no histórico SEM reexecutar uma migration que já está em produção (reconciliação de histórico, não aplicação).
// Gera UM bloco DO (uma transação): trava consultiva, confere o catálogo item a item e só então grava a versão em
// supabase_migrations.schema_migrations. Qualquer divergência aborta e nada é gravado. Só o titular executa o bloco.
// Uso: node tools/migrations/registro-sem-reexecutar.mjs <versão>   (180000 ou 200000, prefixo 20261217)
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const md5 = (s) => createHash("md5").update(s).digest("hex");
const sha256 = (s) => createHash("sha256").update(s).digest("hex");
const q = (s) => `$v$${s}$v$`; // literal por dollar quote (os valores não contêm "$v$")

/** Comandos de topo do arquivo (separação própria; não imita o CLI). Respeita strings, comentários e dollar quotes. */
export function comandosDeTopo(sql) {
  const out = [];
  const semComentario = (s) => s.replace(/--[^\n]*\n?/g, "").trim();
  let cur = "";
  let i = 0;
  while (i < sql.length) {
    const c = sql[i];
    if (c === "-" && sql[i + 1] === "-") {
      const e = sql.indexOf("\n", i);
      const j = e < 0 ? sql.length : e + 1;
      cur += sql.slice(i, j);
      i = j;
      continue;
    }
    if (c === "/" && sql[i + 1] === "*") {
      const e = sql.indexOf("*/", i + 2);
      cur += sql.slice(i, e + 2);
      i = e + 2;
      continue;
    }
    if (c === "'" || c === '"') {
      let j = i + 1;
      for (;;) {
        const e = sql.indexOf(c, j);
        if (sql[e + 1] === c) j = e + 2;
        else {
          cur += sql.slice(i, e + 1);
          i = e + 1;
          break;
        }
      }
      continue;
    }
    if (c === "$") {
      const m = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(sql.slice(i));
      if (m) {
        const e = sql.indexOf(m[0], i + m[0].length);
        cur += sql.slice(i, e + m[0].length);
        i = e + m[0].length;
        continue;
      }
    }
    if (c === ";") {
      if (semComentario(cur)) out.push(cur.trim());
      cur = "";
      i++;
      continue;
    }
    cur += c;
    i++;
  }
  if (semComentario(cur)) out.push(cur.trim());
  return out;
}

/** md5 do corpo (entre os dollar quotes) de `create or replace function public.<nome>` num arquivo. */
export function md5CorpoNoArquivo(sql, nome) {
  const re = new RegExp(
    `create or replace function public\\.${nome}\\([\\s\\S]*?\\bas\\s+(\\$\\w*\\$)([\\s\\S]*?)\\1`,
    "i",
  );
  const m = re.exec(sql);
  if (!m) throw new Error(`função ${nome} não encontrada`);
  return md5(m[2]);
}

const MIG = {
  20261217180000: "20261217180000_blindagem_divisao_coanfitriao",
  20261217200000: "20261217200000_fase49_guarda_plano_membros_convites",
};
// Corpos aceitos em produção que diferem do arquivo SÓ por comentários (comparados fora do banco, sem comentários nem
// espaços de borda: idênticos). Valores md5 do corpo exato lido em produção em 26/12/2026.
const MD5_PRODUCAO_SEM_COMENTARIOS = {
  cohost_rule_for_property: "1f239cc8de8a8c7a479a8dc19eedafeb",
  trg_reservation_payout_after: "4af14b8b63ee1e91b23358566650f7ad",
};
const PAYOUT_DEFS = {
  reservation_payout_guard:
    "CREATE TRIGGER reservation_payout_guard BEFORE INSERT OR UPDATE ON property_reservations FOR EACH ROW EXECUTE FUNCTION trg_reservation_payout_guard()",
  reservation_payout_after:
    "CREATE TRIGGER reservation_payout_after AFTER INSERT OR UPDATE ON property_reservations FOR EACH ROW EXECUTE FUNCTION trg_reservation_payout_after()",
};

/** Especificação da conferência de cada migration (valores lidos do catálogo de produção e dos arquivos do repo). */
export function especificacao(versao, dir) {
  const arq = (f) => readFileSync(join(dir, `${f}.sql`), "utf8");
  if (versao === "20261217180000") {
    const f180 = arq(MIG[versao]);
    const f190 = arq("20261225190000_cota_coanfitriao_reserva_alterada");
    const fn = (nome, args, ret, md5s, cfg = "{search_path=public}") => ({
      nome,
      args,
      ret,
      secdef: false,
      cfg,
      md5s,
    });
    return {
      funcoes: [
        fn("cohost_rule_for_property", "p_property uuid, p_exclude uuid", "jsonb", [
          md5CorpoNoArquivo(f180, "cohost_rule_for_property"),
          MD5_PRODUCAO_SEM_COMENTARIOS.cohost_rule_for_property,
        ]),
        fn(
          "cohost_estimate_apply",
          "p_rule jsonb, p_net numeric, p_cleaning numeric",
          "numeric",
          [md5CorpoNoArquivo(f180, "cohost_estimate_apply")],
          "-",
        ),
        fn(
          "cohost_rule_from_values",
          "p_net numeric, p_cleaning numeric, p_cohost numeric",
          "jsonb",
          [md5CorpoNoArquivo(f190, "cohost_rule_from_values")],
        ),
        // redefinida pela 20261225190000 (já registrada): vale o corpo de 25/12
        {
          ...fn("trg_reservation_payout_guard", "", "trigger", [
            md5CorpoNoArquivo(f190, "trg_reservation_payout_guard"),
          ]),
        },
        fn("trg_reservation_payout_after", "", "trigger", [
          md5CorpoNoArquivo(f180, "trg_reservation_payout_after"),
          MD5_PRODUCAO_SEM_COMENTARIOS.trg_reservation_payout_after,
        ]),
      ],
      gatilhos: Object.entries(PAYOUT_DEFS).map(([nome, def]) => ({ nome, def })),
      colunas: [
        ["property_reservations", "cohost_payout_estimate", "numeric"],
        ["property_reservations", "cohost_estimate_basis", "jsonb"],
        ["property_reservations", "cohost_payout_first_seen_at", "timestamp with time zone"],
        ["property_reservations", "net_total_pre_payout", "numeric"],
      ],
      eventos: {
        colunas:
          "id bigint NO nextval('reservation_payout_events_id_seq'::regclass) ; reservation_id uuid NO - ; property_id uuid NO - ; occurred_at timestamp with time zone NO now() ; kind text NO - ; old_value numeric YES - ; new_value numeric YES - ; detail jsonb YES -",
        indice:
          "CREATE INDEX reservation_payout_events_res_idx ON public.reservation_payout_events USING btree (reservation_id, occurred_at)",
      },
      semAcesso: [
        ["reservation_payout_events", "r"],
        ["reservation_payout_events_id_seq", "S"],
      ],
      execucaoRevogada: [],
    };
  }
  if (versao === "20261217200000") {
    const f200 = arq(MIG[versao]);
    return {
      funcoes: [
        {
          nome: "guard_account_membership_plan",
          args: "",
          ret: "trigger",
          secdef: true,
          cfg: '{"search_path=public, pg_temp"}',
          md5s: [md5CorpoNoArquivo(f200, "guard_account_membership_plan")],
        },
      ],
      gatilhos: [
        {
          nome: "trg_guard_account_members_plan",
          def: "CREATE TRIGGER trg_guard_account_members_plan BEFORE INSERT ON account_members FOR EACH ROW EXECUTE FUNCTION guard_account_membership_plan()",
        },
        {
          nome: "trg_guard_account_invites_plan",
          def: "CREATE TRIGGER trg_guard_account_invites_plan BEFORE INSERT ON account_member_invites FOR EACH ROW EXECUTE FUNCTION guard_account_membership_plan()",
        },
      ],
      colunas: [],
      eventos: null,
      semAcesso: [],
      execucaoRevogada: ["guard_account_membership_plan"],
    };
  }
  throw new Error(`versão sem especificação: ${versao}`);
}

const SEM_ROLES = `grantee = 0 OR grantee IN (SELECT oid FROM pg_roles WHERE rolname IN ('anon','authenticated'))`;

/** Constrói o bloco DO único de registro sem reexecutar. */
export function buildRegistro(versao, dir) {
  const base = MIG[versao];
  const sql = readFileSync(join(dir, `${base}.sql`), "utf8");
  const nome = base.slice(versao.length + 1);
  const comandos = comandosDeTopo(sql);
  const spec = especificacao(versao, dir);
  const itens = []; // [rótulo, condição SQL]
  for (const f of spec.funcoes) {
    const lista = f.md5s.map((m) => `'${m}'`).join(", ");
    itens.push([
      `função ${f.nome} (corpo, argumentos, retorno, SECURITY DEFINER e search_path)`,
      `(SELECT count(*) FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = ${q(f.nome)}) = 1 AND EXISTS (SELECT 1 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = ${q(f.nome)} AND pg_get_function_identity_arguments(p.oid) = ${q(f.args)} AND p.prorettype::regtype::text = ${q(f.ret)} AND p.prosecdef = ${f.secdef} AND coalesce(p.proconfig::text, '-') = ${q(f.cfg)} AND md5(p.prosrc) IN (${lista}))`,
    ]);
  }
  for (const g of spec.gatilhos) {
    itens.push([
      `gatilho ${g.nome} (definição e habilitado)`,
      `EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgname = ${q(g.nome)} AND t.tgrelid = to_regclass('public.${/ ON (\w+) FOR /.exec(g.def)[1]}') AND NOT t.tgisinternal AND t.tgenabled = 'O' AND replace(pg_get_triggerdef(t.oid), 'public.', '') = ${q(g.def)}) AND (SELECT count(*) FROM pg_trigger t WHERE t.tgname = ${q(g.nome)} AND NOT t.tgisinternal) = 1`,
    ]);
  }
  for (const [tabela, coluna, tipo] of spec.colunas) {
    itens.push([
      `coluna ${tabela}.${coluna}`,
      `EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = ${q(tabela)} AND column_name = ${q(coluna)} AND data_type = ${q(tipo)} AND is_nullable = 'YES' AND column_default IS NULL)`,
    ]);
  }
  if (spec.eventos) {
    itens.push([
      "tabela reservation_payout_events (colunas, tipos, nulabilidade e padrões)",
      `(SELECT string_agg(column_name || ' ' || data_type || ' ' || is_nullable || ' ' || coalesce(column_default, '-'), ' ; ' ORDER BY ordinal_position) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'reservation_payout_events') = ${q(spec.eventos.colunas)}`,
    ]);
    itens.push([
      "RLS ligada em reservation_payout_events",
      `(SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.reservation_payout_events'))`,
    ]);
    itens.push([
      "índice reservation_payout_events_res_idx (definição completa)",
      `(SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'reservation_payout_events_res_idx') = ${q(spec.eventos.indice)}`,
    ]);
  }
  for (const [objeto, tipo] of spec.semAcesso) {
    itens.push([
      `sem nenhum privilégio de PUBLIC, anon ou authenticated em ${objeto}`,
      `to_regclass('public.${objeto}') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM pg_class c CROSS JOIN LATERAL aclexplode(coalesce(c.relacl, acldefault('${tipo}'::"char", c.relowner))) a WHERE c.oid = to_regclass('public.${objeto}') AND (a.grantee = 0 OR a.grantee IN (SELECT oid FROM pg_roles WHERE rolname IN ('anon','authenticated'))))`,
    ]);
  }
  for (const fn of spec.execucaoRevogada) {
    itens.push([
      `EXECUTE de ${fn} negado a PUBLIC, anon e authenticated`,
      `NOT EXISTS (SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f'::"char", p.proowner))) a WHERE p.pronamespace = 'public'::regnamespace AND p.proname = ${q(fn)} AND (a.grantee = 0 OR a.grantee IN (SELECT oid FROM pg_roles WHERE rolname IN ('anon','authenticated'))))`,
    ]);
  }
  const lit = comandos.map((s, i) => `$st${i}$${s}$st${i}$`).join(",\n    ");
  const checks = itens
    .map(
      ([rotulo, cond]) =>
        `  IF (${cond}) IS NOT TRUE THEN\n    RAISE EXCEPTION 'REGISTRO: não confere: ${rotulo.replace(/'/g, "''")}; nada registrado';\n  END IF;`,
    )
    .join("\n");
  return `-- REGISTRO SEM REEXECUTAR da migration ${base}.sql (reconciliação de histórico; nenhum objeto é criado ou alterado).
-- sha256 do arquivo versionado: ${sha256(sql)}; ${comandos.length} comandos de topo gravados em "statements" (separação própria, sem imitar o CLI).
-- Confere o catálogo item a item (corpo das funções por md5, gatilhos, colunas, RLS, índice, privilégios) e só então grava a versão.
DO $reg$
DECLARE
  v_version CONSTANT text := '${versao}';
  v_name CONSTANT text := '${nome}';
  v_statements CONSTANT text[] := ARRAY[
    ${lit}];
  v_hist record;
BEGIN
  EXECUTE 'SET LOCAL lock_timeout = ''5s''';
  PERFORM pg_advisory_xact_lock(hashtextextended('registro-sem-reexecutar:' || v_version, 0));
  IF to_regclass('supabase_migrations.schema_migrations') IS NULL THEN
    RAISE EXCEPTION 'REGISTRO: tabela de histórico ausente; nada registrado';
  END IF;
  SELECT name, statements INTO v_hist FROM supabase_migrations.schema_migrations WHERE version = v_version;
  IF FOUND THEN
    IF v_hist.name IS DISTINCT FROM v_name OR v_hist.statements IS DISTINCT FROM v_statements THEN
      RAISE EXCEPTION 'REGISTRO: versão % já está no histórico com conteúdo diferente; nada alterado', v_version;
    END IF;
    RAISE NOTICE 'REGISTRO: % já registrada e compatível; nada alterado', v_version;
    RETURN;
  END IF;
${checks}
  INSERT INTO supabase_migrations.schema_migrations (version, name, statements) VALUES (v_version, v_name, v_statements);
  RAISE NOTICE 'REGISTRO: % registrada sem reexecutar', v_version;
END
$reg$;
`;
}

const TRES = [
  ["20261217030000", "20261217030000_h2_r1_vinculo_mesma_conta"],
  ["20261217180000", MIG["20261217180000"]],
  ["20261217200000", MIG["20261217200000"]],
];
// H2-R1 (030000): as 5 restrições com a definição exata lida em produção (sem o prefixo de esquema) e as 3 FKs antigas ausentes.
const RESTRICOES_030000 = [
  ["property_owners", "property_owners_id_account_owner_id_key", "UNIQUE (id, account_owner_id)"],
  ["properties", "properties_id_owner_id_key", "UNIQUE (id, owner_id)"],
  [
    "owner_ledger_entries",
    "owner_ledger_entries_ficha_mesma_conta_fkey",
    "FOREIGN KEY (stakeholder_id, account_owner_id) REFERENCES property_owners(id, account_owner_id) ON DELETE CASCADE",
  ],
  [
    "owner_ledger_entries",
    "owner_ledger_entries_imovel_mesma_conta_fkey",
    "FOREIGN KEY (property_id, account_owner_id) REFERENCES properties(id, owner_id) ON DELETE SET NULL (property_id)",
  ],
  [
    "owner_loose_documents",
    "owner_loose_documents_ficha_mesma_conta_fkey",
    "FOREIGN KEY (stakeholder_id, account_owner_id) REFERENCES property_owners(id, account_owner_id) ON DELETE CASCADE",
  ],
];
const FKS_ANTIGAS = [
  "owner_ledger_entries_stakeholder_id_fkey",
  "owner_ledger_entries_property_id_fkey",
  "owner_loose_documents_stakeholder_id_fkey",
];

/**
 * UM bloco curto e único para as 3 versões de 17/12: mesmas conferências, e "statements" guarda só o nome do arquivo e o
 * sha256 (nada no sistema lê esse campo além da comparação do pacote GOV-MIGRATIONS-01.3 e destes blocos).
 */
export function buildRegistroCurto(dir) {
  const s180 = especificacao("20261217180000", dir);
  const s200 = especificacao("20261217200000", dir);
  const funcoes = [...s180.funcoes, ...s200.funcoes];
  const gatilhos = [...s180.gatilhos, ...s200.gatilhos].map((g) => ({
    ...g,
    tabela: / ON (\w+) FOR /.exec(g.def)[1],
  }));
  const colunas = s180.colunas;
  const versoes = TRES.map(([v, base]) => {
    const sql = readFileSync(join(dir, `${base}.sql`), "utf8");
    return {
      v,
      nome: base.slice(v.length + 1),
      arquivo: `supabase/migrations/${base}.sql`,
      sha: sha256(sql),
    };
  });
  const tupla = (xs) => `(${xs.join(", ")})`;
  const fv = funcoes
    .map((f) =>
      tupla([
        q(f.nome),
        q(f.args),
        q(f.ret),
        f.secdef,
        q(f.cfg),
        `ARRAY[${f.md5s.map((m) => `'${m}'`).join(",")}]::text[]`,
      ]),
    )
    .join(",\n      ");
  const gv = gatilhos.map((g) => tupla([q(g.nome), q(g.tabela), q(g.def)])).join(",\n      ");
  const cv = colunas.map(([t, c, ty]) => tupla([q(t), q(c), q(ty)])).join(",\n      ");
  const rv = RESTRICOES_030000.map(([t, n, d]) => tupla([q(t), q(n), q(d)])).join(",\n      ");
  const vv = versoes
    .map((x) => tupla([q(x.v), q(x.nome), q(x.arquivo), q(x.sha)]))
    .join(",\n      ");
  const antigas = FKS_ANTIGAS.map((n) => `'${n}'`).join(",");
  const falha = (msg) => `RAISE EXCEPTION 'REGISTRO: não confere: ${msg}; nada registrado'`;
  return `-- REGISTRO SEM REEXECUTAR das 3 migrations de 17/12 (030000, 180000, 200000), já presentes em produção sem linha no histórico.
-- Reconciliação de histórico: confere o catálogo item a item e só então grava as 3 versões, juntas ou nenhuma. Nenhum objeto é criado ou alterado.
-- "statements" guarda só [nome do arquivo, sha256 do arquivo versionado].
DO $reg$
DECLARE
  r record;
  n int;
  v_pendentes int := 0;
BEGIN
  EXECUTE 'SET LOCAL lock_timeout = ''5s''';
  PERFORM pg_advisory_xact_lock(hashtextextended('registro-sem-reexecutar:3-versoes-17-12', 0));
  IF to_regclass('supabase_migrations.schema_migrations') IS NULL THEN
    RAISE EXCEPTION 'REGISTRO: tabela de histórico ausente; nada registrado';
  END IF;

  -- 1) histórico: versão já registrada com o mesmo conteúdo = nada a fazer; com conteúdo diferente = aborta
  FOR r IN SELECT * FROM (VALUES
      ${vv}
    ) AS t(versao, nome, arquivo, sha) LOOP
    PERFORM 1 FROM supabase_migrations.schema_migrations s WHERE s.version = r.versao;
    IF FOUND THEN
      IF NOT EXISTS (SELECT 1 FROM supabase_migrations.schema_migrations s WHERE s.version = r.versao AND s.name = r.nome
                     AND s.statements = ARRAY[r.arquivo, 'sha256:' || r.sha]) THEN
        RAISE EXCEPTION 'REGISTRO: versão % já está no histórico com conteúdo diferente; nada alterado', r.versao;
      END IF;
    ELSE
      v_pendentes := v_pendentes + 1;
    END IF;
  END LOOP;
  IF v_pendentes = 0 THEN
    RAISE NOTICE 'REGISTRO: as 3 versões já estão registradas e compatíveis; nada alterado';
    RETURN;
  END IF;

  -- 2) funções (corpo por md5, argumentos, retorno, SECURITY DEFINER, search_path)
  FOR r IN SELECT * FROM (VALUES
      ${fv}
    ) AS t(nome, args, ret, secdef, cfg, md5s) LOOP
    IF ((SELECT count(*) FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = r.nome) = 1 AND EXISTS (
         SELECT 1 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = r.nome
           AND pg_get_function_identity_arguments(p.oid) = r.args AND p.prorettype::regtype::text = r.ret
           AND p.prosecdef = r.secdef AND coalesce(p.proconfig::text, '-') = r.cfg AND md5(p.prosrc) = ANY (r.md5s))) IS NOT TRUE THEN
      RAISE EXCEPTION 'REGISTRO: não confere: função % (corpo, argumentos, retorno, SECURITY DEFINER ou search_path); nada registrado', r.nome;
    END IF;
  END LOOP;

  -- 3) gatilhos (preso à tabela, habilitado, definição exata)
  FOR r IN SELECT * FROM (VALUES
      ${gv}
    ) AS t(nome, tabela, def) LOOP
    IF (SELECT count(*) FROM pg_trigger x WHERE x.tgname = r.nome AND NOT x.tgisinternal) <> 1
       OR NOT EXISTS (SELECT 1 FROM pg_trigger x WHERE x.tgname = r.nome AND x.tgrelid = to_regclass('public.' || r.tabela)
            AND x.tgenabled = 'O' AND replace(pg_get_triggerdef(x.oid), 'public.', '') = r.def) THEN
      RAISE EXCEPTION 'REGISTRO: não confere: gatilho %; nada registrado', r.nome;
    END IF;
  END LOOP;

  -- 4) colunas novas de property_reservations (tipo, aceita nulo, sem padrão)
  FOR r IN SELECT * FROM (VALUES
      ${cv}
    ) AS t(tabela, coluna, tipo) LOOP
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.table_name = r.tabela
         AND c.column_name = r.coluna AND c.data_type = r.tipo AND c.is_nullable = 'YES' AND c.column_default IS NULL) THEN
      RAISE EXCEPTION 'REGISTRO: não confere: coluna %.%; nada registrado', r.tabela, r.coluna;
    END IF;
  END LOOP;

  -- 5) tabela de eventos: colunas, RLS, índice e nenhum privilégio de PUBLIC, anon ou authenticated (tabela e sequence)
  IF ((SELECT string_agg(column_name || ' ' || data_type || ' ' || is_nullable || ' ' || coalesce(column_default, '-'), ' ; ' ORDER BY ordinal_position)
         FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'reservation_payout_events') = ${q(s180.eventos.colunas)}) IS NOT TRUE THEN
    ${falha("tabela reservation_payout_events (colunas)")};
  END IF;
  IF ((SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.reservation_payout_events'))) IS NOT TRUE THEN
    ${falha("RLS ligada em reservation_payout_events")};
  END IF;
  IF ((SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'reservation_payout_events_res_idx') = ${q(s180.eventos.indice)}) IS NOT TRUE THEN
    ${falha("índice reservation_payout_events_res_idx")};
  END IF;
  FOR r IN SELECT * FROM (VALUES ('reservation_payout_events', 'r'), ('reservation_payout_events_id_seq', 's')) AS t(obj, tipo) LOOP
    IF to_regclass('public.' || r.obj) IS NULL OR EXISTS (
         SELECT 1 FROM pg_class c CROSS JOIN LATERAL aclexplode(coalesce(c.relacl, acldefault(r.tipo::"char", c.relowner))) a
          WHERE c.oid = to_regclass('public.' || r.obj)
            AND (a.grantee = 0 OR a.grantee IN (SELECT oid FROM pg_roles WHERE rolname IN ('anon','authenticated')))) THEN
      RAISE EXCEPTION 'REGISTRO: não confere: privilégios de PUBLIC, anon ou authenticated em %; nada registrado', r.obj;
    END IF;
  END LOOP;

  -- 6) EXECUTE da guarda de plano negado a PUBLIC, anon e authenticated
  IF EXISTS (SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f'::"char", p.proowner))) a
              WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'guard_account_membership_plan'
                AND (a.grantee = 0 OR a.grantee IN (SELECT oid FROM pg_roles WHERE rolname IN ('anon','authenticated')))) THEN
    ${falha("EXECUTE de guard_account_membership_plan")};
  END IF;

  -- 7) H2-R1: as 5 restrições com a definição exata e validadas; as 3 FKs simples antigas ausentes
  FOR r IN SELECT * FROM (VALUES
      ${rv}
    ) AS t(tabela, nome, def) LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conname = r.nome AND k.conrelid = to_regclass('public.' || r.tabela)
         AND k.convalidated AND replace(pg_get_constraintdef(k.oid, true), 'public.', '') = r.def) THEN
      RAISE EXCEPTION 'REGISTRO: não confere: restrição %; nada registrado', r.nome;
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conname IN (${antigas})) THEN
    RAISE EXCEPTION 'REGISTRO: não confere: ainda existe FK simples antiga; nada registrado';
  END IF;

  -- 8) grava só o que falta
  FOR r IN SELECT * FROM (VALUES
      ${vv}
    ) AS t(versao, nome, arquivo, sha) LOOP
    INSERT INTO supabase_migrations.schema_migrations (version, name, statements)
    VALUES (r.versao, r.nome, ARRAY[r.arquivo, 'sha256:' || r.sha])
    ON CONFLICT (version) DO NOTHING;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n = 1 THEN RAISE NOTICE 'REGISTRO: % registrada sem reexecutar', r.versao; END IF;
  END LOOP;
END
$reg$;
`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = join(process.cwd(), "supabase/migrations");
  process.stdout.write(
    process.argv[2] === "curto" ? buildRegistroCurto(dir) : buildRegistro(process.argv[2], dir),
  );
}
