# Pacote H3-b · Relatório técnico da revisão 6 (para nova auditoria independente)

Data: 07/12/2026. Este relatório **não declara o pacote aprovado**.

## 1. O que mudou em relação à revisão 5 (ver `diff-revisao5-para-revisao6.diff`)

1. **Referências de grupo independentes de `standard_conforming_strings`.** As 7 substituições com referência de grupo agora usam literal de escape explícito, por exemplo `E'\\1[omitido]@'`, `E'\\1[omitido]\\5'` e `E'\\1\\2[omitido]'`. Num literal `E''` a barra dupla sempre vira uma barra, com ON ou com OFF, então o `regexp_replace` recebe `\1` nos dois modos. São elas: M1, M1b, M3c, M4, M5, M5e e M5b.
   - Nenhum outro literal SQL dos 4 blocos contém barra invertida. O gerador `build.py` faz essa verificação.
   - Com OFF, os 4 blocos e os testes rodam com **0 avisos** de `nonstandard use of escape`; na revisão 5 havia 9.
2. **Proteção em todos os textos dos 4 blocos.** Um motor comum, idêntico byte a byte nos 4 blocos e verificado pelo `mktest.py`, percorre **todo texto** do resultado em qualquer profundidade do JSON. Ele aplica a cadeia de máscaras e o detector residual e remonta o JSON trocando só os textos alterados. Números, booleanos, datas e nulos saem como estão.
   - Cada consulta ganhou as colunas `textos_alterados_pela_mascara` e `textos_omitidos_inteiros`.
   - Os blocos 1 e 3 precisaram mudar porque a auditoria de exposição (seção 3) achou neles campos com texto arbitrário.
   - O conteúdo das consultas não mudou: as mesmas tabelas, filtros e colunas, agora dentro do motor.
3. **Bloco 2 (Q6).** A definição completa, a configuração e os nomes passam pelo motor. Se sobrar vestígio de segredo, a definição sai omitida inteira e ficam os metadados: nome, argumentos, security definer, volatilidade e tamanho original. A coluna `tamanho_caracteres` passou a se chamar `tamanho_original_da_definicao`.
4. **Bloco 4.** Usa o mesmo motor, que agora também cobre jobname, schedule, database, username, status, nomes de papel, banco e parâmetro, e os valores de sessão de Q15c. Duas mudanças de forma:
   - Q13c inclui `jobid` e agrupa por ele.
   - Q13a e Q13b são ordenados por `jobid` e por `start_time`/`runid`, porque o `jobname` pode sair mascarado.
5. **Ajustes da cadeia exigidos por casos congelados antes:**
   - M5 aceita cast e parênteses entre o nome e o separador (`'x-api-key'::text) = 'valor'`), formato do `pg_get_expr`. Caso D08.
   - O separador `:` não é mais confundido com o cast `::`. Caso E03.
   - Um `Bearer [omitido]` já mascarado por M4 é preservado. Casos R05 e R10.
   - **M8, nova:** mascara um literal SQL opaco entre aspas simples, com 24 ou mais caracteres de letras, dígitos e `_+/=.-` e com pelo menos uma letra e um dígito, mesmo sem nome sensível ao lado. Casos D21, E04 e índice da fixture.

## 2. Testes executados e reproduzíveis

- **Casos.** `casos-teste.tsv` tem 157 casos. Os 122 primeiros são byte a byte os do commit `3c52b52`. Os 35 novos foram publicados no commit `20f12b9`, **antes** da mudança no código:
  - R01–R10: cada referência de grupo, com ON e OFF;
  - D01–D23: definições de função, políticas, gatilhos, índices, restrições e metadados;
  - E03 e E04: literal antes do nome.
- **Fixture e lista de segredos.** `fixture-local.sql` e `segredos-semeados.txt` também foram publicados em `20f12b9`.
- **Script.** `mktest.py` gera `teste-mascara.sql` copiando a cadeia e o detector do `bloco4.sql` e confere que os blocos 1 a 3 contêm exatamente o mesmo texto.
- **Matriz.** `mkmatriz.py` gera a matriz direto dos CSV do `psql --csv`.

**Resultado dos 157 casos** (PostgreSQL 16.15, banco UTF-8, `default_transaction_read_only = on`):

| Execução | Classe esperada | Segredo ausente | Estrutura preservada |
|---|---|---|---|
| revisão 6, ON | 157/157 | 157/157 | 157/157 |
| revisão 6, OFF | 157/157 | 157/157 | 157/157 |
| revisão 5, ON (comparação) | 154/157 | 154/157 | 153/157 |
| revisão 5, OFF (comparação) | 154/157 | 154/157 | 121/157 |

Os CSV de ON e de OFF da revisão 6 são **idênticos** entre si. Na revisão 5, três casos novos vazavam o segredo: D08 (literal após cast), D21 e E04 (literal opaco).

**Blocos completos com a fixture.** Os 4 blocos rodaram no banco local `t6`, uma cópia do banco de teste anterior com `fixture-local.sql` aplicada. Os segredos fictícios foram semeados em:
- política;
- corpo de função;
- argumento de gatilho;
- default de coluna;
- índice parcial;
- CHECK;
- jobname;
- `reservation_events.kind` e `detail`;
- configurações de papel e de banco;
- comandos e retornos de cron.

Resultado, em ON e em OFF:
- **Linhas:** bloco 1 com 10, bloco 2 com 3, bloco 3 com 6 e bloco 4 com 4.
- **Erros e avisos:** nenhum.
- **Segredos:** **nenhum dos 27 segredos de `segredos-semeados.txt` aparece em nenhuma saída** (`saida-bloco*-on.csv` e `-off.csv`). Busca feita com `grep -F -f`.
- **Diferenças entre ON e OFF:** as saídas dos blocos 1, 2 e 3 são idênticas. No bloco 4, a única diferença é o próprio valor de `standard_conforming_strings` exibido em Q15c.
- **Texto legítimo:** foi preservado. A política `p_legit`, a função `merge_duplicate_stay`, a chave primária, o CHECK de status e o índice primário saíram sem alteração.

## 3. Inventário de exposição (todos os campos de texto exportados)

| Bloco · consulta | Campos de texto | Pode conter texto arbitrário? | Tratamento na revisão 6 |
|---|---|---|---|
| 1 · Q1 | policyname, roles, cmd, qual, with_check | sim (qual e with_check aceitam literais) | motor |
| 1 · Q4 | tabela, coluna, acl_explicita_texto, beneficiario, concedente, privilegio | nomes definidos por DDL | motor |
| 1 · Q5 | tabela, gatilho, estado, funcao, definicao | sim (argumentos e WHEN do gatilho) | motor |
| 1 · Q7, Q16 | funcao, argumentos, esquema | nomes e assinaturas (defaults podem ter literais) | motor |
| 1 · Q8a, Q8b | restricao, definicao, indexname, indexdef | sim (CHECK e WHERE com literais) | motor |
| 1 · Q9 | column_name, data_type, is_nullable, column_default | sim (default com literal) | motor |
| 2 · Q6 | funcao, argumentos, volatilidade, configuracao, definicao | sim (código inteiro) | motor; omissão inteira se sobrar vestígio |
| 3 · Q10, Q10b | kind, lado, de, para, categoria_ator | sim (`kind` e `detail` vêm dos dados) | motor |
| 3 · Q11, Q14, Q15 | categoria, papel, caso, fuso | rótulos fixos ou enum | motor |
| 3 · Q12 | user_id (texto do UUID) | não | motor (sai inalterado) |
| 4 · Q13a | jobname, schedule, database, username, url_sem_parametros, comando | sim | motor |
| 4 · Q13b, Q13c | jobname, status, retorno | sim | motor |
| 4 · Q15c | banco, papel, parametro, valor, valores de sessão | sim | nome sensível: valor omitido; o resto passa pelo motor |

**Fora do motor, por inspeção.**
- `consulta` e `descricao`, e as chaves do JSON, são textos fixos escritos no próprio SQL.
- As colunas numéricas, booleanas e de data não são texto.
- No bloco 2, as colunas da linha de saída são lidas do JSON já protegido.

## 4. Propriedades verificadas por inspeção (não por teste)

- O motor é o mesmo texto nos 4 blocos: verificado pelo `mktest.py` e pelo `build.py`.
- O motor cobre qualquer profundidade do JSON, porque `folhas` é recursivo. A remontagem usa `jsonb_set` só nos caminhos alterados.
- Cada bloco é um único `SELECT`/`WITH` e não tem comando de escrita fora de comentários e literais. Verificado pelo `scan.py` nos 4 blocos, no teste e na inspeção.

## 5. Inspeção do código real do repositório (falsos positivos)

`inspecao-repositorio.sql` aplica a cadeia ao corpo das 133 funções e das 307 políticas de `supabase/migrations` (main `4e55162`). Não é teste com resultado esperado: serve para medir o custo em falsos positivos. A saída completa está em `inspecao-repositorio-saida.csv`.

| Tipo | Inalterado | Mascarado (falso positivo) | Omitido |
|---|---|---|---|
| funções | 109 | 24 | 0 |
| políticas | 301 | 6 | 0 |

**Das 19 funções de Q6, 16 existem no repositório e 3 perdem trechos legítimos:**
- `can_manage_stay_authorizations`: o `'service_role'` em `('authenticated', 'service_role')` é mascarado por M5b, porque `authenticated` contém "auth".
- `guard_stay_authorizations`: 5 atribuições a `credentials_released_*`.
- `internal_set_checkin_credentials_release`: 2 atribuições.

As 6 políticas afetadas são de `sigma_city_*` (`city_key = …`), nenhuma das 5 tabelas de Q1. Esses trechos podem ser lidos no repositório, mas **diferenças de produção exatamente nesses trechos não ficam visíveis na coleta**. Esse é o custo da política "mascarar a mais".

## 6. Limitações conhecidas

1. Um segredo curto sem nome sensível, sem prefixo e fora de literal opaco de 24 ou mais caracteres não é reconhecível (E01, E03), e uma sequência longa sem dígito também não (E02).
2. Falsos positivos: os casos F01–F06, D03, D20 e D22, mais os da inspeção (seção 5). O UUID literal em código é mascarado por M8.
3. Codificações exóticas (`%uXXXX`, codificação tripla) só são cobertas pela regra de letra ou dígito codificado.
4. `textos_omitidos_inteiros` também conta os valores já trocados por `[omitido: nome de parâmetro sensível]`.
5. Os testes usam stubs de pg_cron e uma fixture local. Se o editor do Supabase negar acesso ao esquema `cron`, o bloco 4 falha inteiro.

## 7. Riscos ainda não eliminados

- **Segredo fora dos padrões.** Um segredo de formato desconhecido, curto e sem contexto (nome sensível, prefixo, URL ou literal longo) passaria. Isso não é eliminável com expressões regulares; a mitigação é o volume baixo de texto livre nas consultas.
- **Perda de visibilidade em Q6.** As 3 funções de Q6 com falso positivo têm partes da lógica escondidas. Se a auditoria quiser ver esses trechos em produção, a alternativa é uma decisão explícita do titular (por exemplo, isenções específicas para código SQL). Esta revisão não faz isso.
- **Custo em produção.** O motor reconstrói o JSON com uma iteração por texto alterado. Localmente, o pacote rodou em menos de 1 s, mas o tempo em produção não foi medido.

## 8. Motor de proteção (texto exato, igual nos 4 blocos)

```sql
-- ===== MOTOR DE PROTEÇÃO (idêntico nos 4 blocos) =====
-- Percorre TODO texto do resultado (qualquer profundidade do JSON), aplica a cadeia de máscaras
-- M1..M8 e o detector residual, e remonta o JSON trocando só os textos alterados.
folhas as (
  select b.id, array[]::text[] as caminho, b.resultado as valor
  from b0 b
  union all
  select f.id, f.caminho || c.chave, c.valor
  from folhas f
  cross join lateral (
    select k.key as chave, k.value as valor
    from jsonb_each(case when jsonb_typeof(f.valor) = 'object' then f.valor else '{}'::jsonb end) k
    union all
    select (e.ord - 1)::text, e.val
    from jsonb_array_elements(case when jsonb_typeof(f.valor) = 'array' then f.valor else '[]'::jsonb end)
         with ordinality as e(val, ord)
  ) c
),
textos as (
  select f.id, f.caminho, f.valor #>> '{}' as original
  from folhas f
  where jsonb_typeof(f.valor) = 'string'
),
mascarados as (
  select t.id, t.caminho, t.original,
         regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
           coalesce(t.original, ''),
           -- M1: credenciais em URL (esquema://usuario:senha@host)
           '(://)[^/@[:space:]"'']+@', E'\\1[omitido]@', 'g'),
           -- M1b: o mesmo em URL codificada, simples ou dupla (%3A%2F%2Fusuario%3Asenha%40host, %253A%252F%252F...%2540)
           '(%(25)*3[Aa]%(25)*2[Ff]%(25)*2[Ff])[^/@[:space:]"''&?#]+(%(25)*40)', E'\\1[omitido]\\5', 'g'),
           -- M2: JWT completo (cabeçalho.carga.assinatura)
           'eyJ[A-Za-z0-9_-]+[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]*', '[omitido:jwt]', 'g'),
           -- M3a: prefixos conhecidos de chaves (Supabase, Stripe, GitHub, GitLab, Slack)
           '(sb_secret_|sb_publishable_|sbp_|sk_live_|sk_test_|rk_live_|rk_test_|pk_live_|pk_test_|whsec_|ghp_|gho_|ghs_|github_pat_|glpat-|xox[abprs]-)[A-Za-z0-9_.-]+', '[omitido:chave]', 'g'),
           -- M3b: formatos com estrutura (AWS, Google, SendGrid, Resend, OpenAI/Anthropic)
           'A(KIA|SIA)[A-Z0-9]{16}|AIza[0-9A-Za-z_-]{35}|SG[.][A-Za-z0-9_-]{16,}[.][A-Za-z0-9_-]{16,}|[[:<:]]re_[A-Za-z0-9_]{16,}|[[:<:]]sk-[A-Za-z0-9_-]{20,}', '[omitido:chave]', 'g'),
           -- M3c: webhooks cujo segredo está no caminho da URL (Slack, Discord, Telegram)
           '(hooks[.]slack[.]com/services/|discord(app)?[.]com/api/webhooks/|api[.]telegram[.]org/bot)[^[:space:]"''?#&]+', E'\\1[omitido]', 'g'),
           -- M4: Bearer / Basic, com espaço literal ou codificado (%20, %2520, +) e concatenação ('Bearer ' || 'valor')
           '(bearer|basic)([[:space:]]|%(25)*20|[+])+(''[[:space:]]*[|][|][[:space:]]*'')?([^[:space:]"'',;}&%]|%(25)*(?!(2[0Cc6]|7[Dd]|22|27|3[Bb]))[0-9A-Fa-f]{2})+', E'\\1 [omitido]', 'gi'),
           -- M5: nome sensível + separador LITERAL (= : := =>, sem confundir o cast ::); o nome aceita _ - . codificados e pode vir seguido de aspas, cast (::text) e parênteses; preserva "Bearer [omitido]" já mascarado por M4
           '(^|[^A-Za-z0-9_])(([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(%(25)*22|")?''?(::[A-Za-z_]+)?[[:space:])]*(:=|=>|=|:(?!:))[[:space:]]*)(?!(bearer|basic)[[:space:]]+[[]omitido)("[^"]*"|''[^'']*''|[^[:space:],&;}"'')]+)', E'\\1\\2[omitido]', 'gi'),
           -- M5e: nome sensível + separador CODIFICADO (%3D %3A, simples ou duplo); valor entre %22...%22 ou até delimitador codificado
           '(^|[^A-Za-z0-9_])(([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(%(25)*22|")?''?(::[A-Za-z_]+)?[[:space:])]*(%(25)*3[Dd]|%(25)*3[Aa])([[:space:]]|%(25)*20)*)(?!(bearer|basic)[[:space:]]+[[]omitido)("[^"]*"|''[^'']*''|%(25)*22([^%]|%(25)*(?!22)[0-9A-Fa-f]{2})*%(25)*22|([^[:space:],&;}"'')%]|%(25)*(?!(2[0Cc6]|7[Dd]|22|27|3[Bb]))[0-9A-Fa-f]{2})+)', E'\\1\\2[omitido]', 'gi'),
           -- M6a: sequência opaca longa (40+ base64url com dígito)
           '(?=[A-Za-z0-9_+=-]*[0-9])[A-Za-z0-9_+=-]{40,}', '[omitido:longo]', 'g'),
           -- M6b: sequência opaca longa (40+ base64 com dígito)
           '(?=[A-Za-z0-9+/]*[0-9])[A-Za-z0-9+/]{40,}={0,2}', '[omitido:longo]', 'g'),
           -- M7: hexadecimal longo (32+)
           '[0-9A-Fa-f]{32,}', '[omitido:hex]', 'g'),
           -- M8: literal SQL opaco entre aspas simples (24+ caracteres, com letra e dígito), mesmo sem nome sensível
           '''(?=[A-Za-z0-9_+/=.-]*[0-9])(?=[A-Za-z0-9_+/=.-]*[A-Za-z])[A-Za-z0-9_+/=.-]{24,}''', '''[omitido:literal]''', 'g'),
           -- M5b: pares jsonb_build_object('nome', 'valor') com nome sensível
           '''([A-Za-z0-9_-]*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)[A-Za-z0-9_-]*)''[[:space:]]*,[[:space:]]*''[^'']*''', E'''\\1'', ''[omitido]''', 'gi') as mascarado
  from textos t
),
seguros as (
  select m.id, m.caminho, m.original,
         case
           when (m.mascarado ~* 'eyJ[A-Za-z0-9_-]{8,}'
            or m.mascarado ~* '(sb_secret_|sb_publishable_|sbp_|sk_live_|sk_test_|rk_live_|rk_test_|whsec_|ghp_|gho_|ghs_|github_pat_|glpat-)'
            or m.mascarado ~* '[[:<:]]sk-[A-Za-z0-9_-]{20,}'
            or m.mascarado ~* '(bearer|basic)([[:space:]]|%(25)*20|[+])+[A-Za-z0-9]'
            or m.mascarado ~* '(bearer|basic)[[:space:]]*''[[:space:]]*[|][|][[:space:]]*''[A-Za-z0-9]'
            or m.mascarado ~* '([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)([A-Za-z0-9_-]|%(25)*(5[Ff]|2[Dd]|2[Ee]))*(%(25)*22|")?''?(::[A-Za-z_]+)?[[:space:])]*(:=|=>|=|:(?!:)|%(25)*3[Dd]|%(25)*3[Aa])([[:space:]]|%(25)*20)*(%(25)*22|["''])?(?!(bearer|basic)[[:space:]]+[[]omitido)[A-Za-z0-9]'
            or m.mascarado ~* '://[^/@[:space:]]+:[^/@[:space:]]+@'
            or m.mascarado ~* '%(25)*3[Aa]%(25)*2[Ff]%(25)*2[Ff][^/@[:space:]]+%(25)*3[Aa][^/@[:space:]]+%(25)*40'
            or m.mascarado ~* '%(25)*(3[0-9]|4[1-9A-Fa-f]|5[0-9Aa]|6[1-9A-Fa-f]|7[0-9Aa])'
            or m.mascarado ~* '(hooks[.]slack[.]com/services/|discord(app)?[.]com/api/webhooks/|api[.]telegram[.]org/bot)[A-Za-z0-9]'
            or m.mascarado ~* '''[A-Za-z0-9_-]*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)[A-Za-z0-9_-]*''[[:space:]]*,[[:space:]]*''[^''[]')
             then '[omitido: possível segredo não mascarado com segurança]'
           else m.mascarado
         end as texto_seguro
  from mascarados m
),
alteradas as (
  select s.id, s.caminho, s.texto_seguro,
         row_number() over (partition by s.id order by s.caminho) as n
  from seguros s
  where s.texto_seguro is distinct from s.original
),
reconstrucao as (
  select b.id, 0::bigint as n, b.resultado as doc
  from b0 b
  union all
  select r.id, r.n + 1, jsonb_set(r.doc, a.caminho, to_jsonb(a.texto_seguro))
  from reconstrucao r
  join alteradas a on a.id = r.id and a.n = r.n + 1
),
protegido as (
  select distinct on (r.id) r.id, r.doc
  from reconstrucao r
  order by r.id, r.n desc
),
contagem as (
  select s.id,
         count(*) filter (where s.texto_seguro is distinct from s.original) as textos_alterados_pela_mascara,
         count(*) filter (where s.texto_seguro like '[omitido: %') as textos_omitidos_inteiros
  from seguros s
  group by s.id
)
-- ===== FIM DO MOTOR =====
```

## 9. Confirmações

- Todos os resultados vêm de execução real no PostgreSQL 16.15 local e descartável, com `default_transaction_read_only = on`, em ON e em OFF.
- **Nenhuma consulta foi executada em produção.** Nenhum dado real do Lovable foi acessado nem exportado, e nenhum dado ou configuração foi alterado.
- Nenhuma migration, nenhum merge, nenhuma publicação no Lovable e nenhuma mudança no código da aplicação. Os artefatos ficam só na branch órfã `auditoria/h3b-coleta`.
- H3-b.1 e H3-b.2 continuam sem início. Pacote **não declarado aprovado**.
